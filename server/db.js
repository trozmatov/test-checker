import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const DEFAULT_DEMO_TEST = {
  id: 'demo-math-35',
  title: 'Matematika — 1-nazorat (namuna)',
  questionCount: 35,
  answerKey: [
    'A', 'B', 'C', 'D', 'A', 'C', 'B', 'D', 'A', 'B',
    'C', 'A', 'D', 'B', 'C', 'A', 'D', 'C', 'B', 'A',
    'B', 'D', 'A', 'C', 'B', 'D', 'C', 'A', 'B', 'D',
    'A', 'C', 'E', 'F', 'E',
  ],
  pointsPerQuestion: 1,
};

const DEFAULT_STUDENTS = [
  { id: 'std-0427', fullName: 'Aliyev Vali', groupName: '9-A sinf', studentCode: '0427' },
  { id: 'std-0105', fullName: 'Karimova Madina', groupName: '9-A sinf', studentCode: '0105' },
  { id: 'std-0812', fullName: 'Toshmatov Sardor', groupName: '9-B sinf', studentCode: '0812' },
];

function isSeparateMount(dirPath) {
  try {
    const resolved = path.resolve(dirPath);
    if (!fs.existsSync(resolved)) return false;
    return fs.statSync(resolved).dev !== fs.statSync('/').dev;
  } catch {
    return false;
  }
}

export function getStorageInfo(dbPath) {
  const isRailway = Boolean(
    process.env.RAILWAY_ENVIRONMENT ||
      process.env.RAILWAY_SERVICE_ID ||
      process.env.RAILWAY_PROJECT_ID
  );
  const volumeMountPath = process.env.RAILWAY_VOLUME_MOUNT_PATH || null;
  const volumeName = process.env.RAILWAY_VOLUME_NAME || null;

  if (dbPath === ':memory:') {
    return {
      isRailway,
      volumeMountPath,
      volumeName,
      insideRailwayVolume: false,
      separateMount: false,
      persistentVolume: false,
      dbPath,
    };
  }

  const resolvedDbPath = path.resolve(dbPath);
  const resolvedVolume = volumeMountPath ? path.resolve(volumeMountPath) : null;
  const insideRailwayVolume = Boolean(
    resolvedVolume &&
      (resolvedDbPath === resolvedVolume ||
        resolvedDbPath.startsWith(resolvedVolume + path.sep))
  );
  const separateMount = isSeparateMount(path.dirname(resolvedDbPath));
  const persistentVolume = isRailway ? insideRailwayVolume || separateMount : true;

  return {
    isRailway,
    volumeMountPath,
    volumeName,
    insideRailwayVolume,
    separateMount,
    persistentVolume,
    dbPath,
  };
}

export function resolveDbPath(customPath) {
  if (customPath) return customPath;
  if (process.env.SQLITE_PATH) return process.env.SQLITE_PATH;
  if (process.env.RAILWAY_VOLUME_MOUNT_PATH) {
    return path.join(process.env.RAILWAY_VOLUME_MOUNT_PATH, 'omr.db');
  }
  if (fs.existsSync('/data') && isSeparateMount('/data')) return '/data/omr.db';
  return path.resolve('data/omr.db');
}

function mapTestRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    title: row.title,
    questionCount: row.question_count,
    answerKey: JSON.parse(row.answer_key),
    pointsPerQuestion: row.points_per_question,
    createdAt: row.created_at,
  };
}

function mapStudentRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    fullName: row.full_name,
    groupName: row.group_name,
    studentCode: row.student_code,
    createdAt: row.created_at,
  };
}

function mapResultRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    testId: row.test_id,
    studentCode: row.student_code,
    studentName: row.student_name,
    studentAnswers: JSON.parse(row.student_answers),
    correctCount: row.correct_count,
    wrongCount: row.wrong_count,
    blankCount: row.blank_count,
    score: row.score,
    scannedAt: row.scanned_at,
  };
}

export function createDatabase(customPath, { seed = true } = {}) {
  const dbPath = resolveDbPath(customPath);
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  if (dbPath !== ':memory:') {
    db.exec('PRAGMA journal_mode = DELETE;');
    db.exec('PRAGMA synchronous = FULL;');
    db.exec('PRAGMA busy_timeout = 5000;');
  }
  db.exec('PRAGMA foreign_keys = ON;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS tests (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      question_count INTEGER NOT NULL DEFAULT 35,
      answer_key TEXT NOT NULL,
      points_per_question REAL NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS students (
      id TEXT PRIMARY KEY,
      full_name TEXT NOT NULL,
      group_name TEXT NOT NULL DEFAULT '',
      student_code TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS results (
      id TEXT PRIMARY KEY,
      test_id TEXT NOT NULL REFERENCES tests(id) ON DELETE CASCADE,
      student_code TEXT NOT NULL,
      student_name TEXT NOT NULL,
      student_answers TEXT NOT NULL,
      correct_count INTEGER NOT NULL,
      wrong_count INTEGER NOT NULL,
      blank_count INTEGER NOT NULL,
      score REAL NOT NULL,
      scanned_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_results_test_id ON results(test_id);
    CREATE INDEX IF NOT EXISTS idx_results_scanned_at ON results(scanned_at DESC);
  `);

  const stmtListTests = db.prepare(
    'SELECT id, title, question_count, answer_key, points_per_question, created_at FROM tests ORDER BY created_at DESC'
  );
  const stmtGetTest = db.prepare(
    'SELECT id, title, question_count, answer_key, points_per_question, created_at FROM tests WHERE id = ?'
  );
  const stmtUpsertTest = db.prepare(`
    INSERT INTO tests (id, title, question_count, answer_key, points_per_question, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      title = excluded.title,
      question_count = excluded.question_count,
      answer_key = excluded.answer_key,
      points_per_question = excluded.points_per_question
  `);
  const stmtDeleteTest = db.prepare('DELETE FROM tests WHERE id = ?');

  const stmtListStudents = db.prepare(
    'SELECT id, full_name, group_name, student_code, created_at FROM students ORDER BY student_code ASC'
  );
  const stmtGetStudent = db.prepare(
    'SELECT id, full_name, group_name, student_code, created_at FROM students WHERE id = ?'
  );
  const stmtUpsertStudent = db.prepare(`
    INSERT INTO students (id, full_name, group_name, student_code, created_at)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      full_name = excluded.full_name,
      group_name = excluded.group_name,
      student_code = excluded.student_code
  `);
  const stmtDeleteStudent = db.prepare('DELETE FROM students WHERE id = ?');

  const stmtListAllResults = db.prepare(
    'SELECT id, test_id, student_code, student_name, student_answers, correct_count, wrong_count, blank_count, score, scanned_at FROM results ORDER BY scanned_at DESC'
  );
  const stmtListTestResults = db.prepare(
    'SELECT id, test_id, student_code, student_name, student_answers, correct_count, wrong_count, blank_count, score, scanned_at FROM results WHERE test_id = ? ORDER BY scanned_at DESC'
  );
  const stmtGetResult = db.prepare(
    'SELECT id, test_id, student_code, student_name, student_answers, correct_count, wrong_count, blank_count, score, scanned_at FROM results WHERE id = ?'
  );
  const stmtUpsertResult = db.prepare(`
    INSERT INTO results (id, test_id, student_code, student_name, student_answers, correct_count, wrong_count, blank_count, score, scanned_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      test_id = excluded.test_id,
      student_code = excluded.student_code,
      student_name = excluded.student_name,
      student_answers = excluded.student_answers,
      correct_count = excluded.correct_count,
      wrong_count = excluded.wrong_count,
      blank_count = excluded.blank_count,
      score = excluded.score,
      scanned_at = excluded.scanned_at
  `);
  const stmtDeleteResult = db.prepare('DELETE FROM results WHERE id = ?');

  function listTests() {
    return stmtListTests.all().map(mapTestRow);
  }

  function getTest(id) {
    return mapTestRow(stmtGetTest.get(id));
  }

  function upsertTest(payload) {
    const id = payload.id || `test_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const createdAt = payload.createdAt || new Date().toISOString();
    stmtUpsertTest.run(
      id,
      payload.title,
      payload.questionCount,
      JSON.stringify(payload.answerKey),
      payload.pointsPerQuestion,
      createdAt
    );
    return getTest(id);
  }

  function deleteTest(id) {
    const info = stmtDeleteTest.run(id);
    return info.changes > 0;
  }

  function listStudents() {
    return stmtListStudents.all().map(mapStudentRow);
  }

  function getStudent(id) {
    return mapStudentRow(stmtGetStudent.get(id));
  }

  function upsertStudent(payload) {
    const id = payload.id || `std_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const createdAt = payload.createdAt || new Date().toISOString();
    stmtUpsertStudent.run(
      id,
      payload.fullName,
      payload.groupName || '',
      payload.studentCode,
      createdAt
    );
    return getStudent(id);
  }

  function deleteStudent(id) {
    const info = stmtDeleteStudent.run(id);
    return info.changes > 0;
  }

  function listResults(testId) {
    const rows = testId ? stmtListTestResults.all(testId) : stmtListAllResults.all();
    return rows.map(mapResultRow);
  }

  function getResult(id) {
    return mapResultRow(stmtGetResult.get(id));
  }

  function upsertResult(payload) {
    const id = payload.id || `res_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const scannedAt = payload.scannedAt || new Date().toISOString();
    stmtUpsertResult.run(
      id,
      payload.testId,
      payload.studentCode,
      payload.studentName,
      JSON.stringify(payload.studentAnswers),
      payload.correctCount,
      payload.wrongCount,
      payload.blankCount,
      payload.score,
      scannedAt
    );
    return getResult(id);
  }

  function deleteResult(id) {
    const info = stmtDeleteResult.run(id);
    return info.changes > 0;
  }

  function syncBatch({ tests = [], students = [], results = [] } = {}) {
    db.exec('BEGIN IMMEDIATE');
    try {
      for (const t of tests) upsertTest(t);
      for (const s of students) upsertStudent(s);
      for (const r of results) {
        if (getTest(r.testId)) {
          upsertResult(r);
        }
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    return {
      tests: listTests(),
      students: listStudents(),
      results: listResults(),
    };
  }

  function getStats() {
    const testsCount = db.prepare('SELECT COUNT(*) AS cnt FROM tests').get().cnt;
    const studentsCount = db.prepare('SELECT COUNT(*) AS cnt FROM students').get().cnt;
    const resultsCount = db.prepare('SELECT COUNT(*) AS cnt FROM results').get().cnt;
    return { tests: testsCount, students: studentsCount, results: resultsCount };
  }

  if (seed) {
    const stats = getStats();
    if (stats.tests === 0) {
      upsertTest({ ...DEFAULT_DEMO_TEST, createdAt: new Date().toISOString() });
    } else {
      const existing35 = getTest('demo-math-35');
      if (
        existing35 &&
        listResults('demo-math-35').length === 0 &&
        !['E', 'F'].includes(existing35.answerKey?.[32]) &&
        !['E', 'F'].includes(existing35.answerKey?.[33])
      ) {
        upsertTest({ ...DEFAULT_DEMO_TEST, createdAt: existing35.createdAt });
      }
      const oldDemo = getTest('demo-math-30');
      if (oldDemo && listResults('demo-math-30').length === 0) {
        deleteTest('demo-math-30');
        upsertTest({ ...DEFAULT_DEMO_TEST, createdAt: oldDemo.createdAt });
      }
    }
    if (stats.students === 0) {
      for (const s of DEFAULT_STUDENTS) {
        upsertStudent({ ...s, createdAt: new Date().toISOString() });
      }
    }
  }

  return {
    dbPath,
    storageInfo: getStorageInfo(dbPath),
    listTests,
    getTest,
    upsertTest,
    deleteTest,
    listStudents,
    getStudent,
    upsertStudent,
    deleteStudent,
    listResults,
    getResult,
    upsertResult,
    deleteResult,
    syncBatch,
    getStats,
    close: () => db.close(),
  };
}
