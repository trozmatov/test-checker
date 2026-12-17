import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { createDatabase, getStorageInfo } from './db.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const distDir = path.resolve(__dirname, '../dist');
const opencvScriptPath = path.resolve(
  __dirname,
  '../node_modules/@techstark/opencv-js/dist/opencv.js'
);

const VALID_OPTIONS_STANDARD = new Set(['A', 'B', 'C', 'D']);
const VALID_OPTIONS_EXTENDED = new Set(['A', 'B', 'C', 'D', 'E', 'F']);

function validateTestPayload(body) {
  const title = typeof body?.title === 'string' ? body.title.trim() : '';
  if (!title) return { error: 'Test nomi bo‘sh bo‘lishi mumkin emas.' };

  const questionCount = Number(body?.questionCount ?? 35);
  if (!Number.isInteger(questionCount) || questionCount < 1 || questionCount > 35) {
    return { error: 'Savollar soni 1 dan 35 gacha butun son bo‘lishi kerak.' };
  }

  const answerKey = Array.isArray(body?.answerKey) ? body.answerKey : [];
  if (answerKey.length !== questionCount) {
    return { error: `Javoblar kalitida aniq ${questionCount} ta belgi bo‘lishi shart.` };
  }

  const normalizedKey = answerKey.map((k) => String(k).trim().toUpperCase());
  const validAll = normalizedKey.every((k, idx) =>
    idx >= 32 ? VALID_OPTIONS_EXTENDED.has(k) : VALID_OPTIONS_STANDARD.has(k)
  );
  if (!validAll) {
    return {
      error: 'Kalit 1–32-savollar uchun A–D, 33–35-savollar uchun esa A–F harflaridan iborat bo‘lishi kerak.',
    };
  }

  const pointsPerQuestion = Number(body?.pointsPerQuestion ?? 1);
  if (!Number.isFinite(pointsPerQuestion) || pointsPerQuestion <= 0) {
    return { error: 'Har bir savol bali 0 dan katta bo‘lishi kerak.' };
  }

  return {
    data: {
      id: body?.id,
      title,
      questionCount,
      answerKey: normalizedKey,
      pointsPerQuestion,
      createdAt: body?.createdAt,
    },
  };
}

function validateStudentPayload(body) {
  const fullName = typeof body?.fullName === 'string' ? body.fullName.trim() : '';
  if (!fullName) return { error: 'O‘quvchi F.I.Sh. kiritilishi shart.' };

  const studentCode = typeof body?.studentCode === 'string' ? body.studentCode.trim() : '';
  if (!/^\d{4}$/.test(studentCode)) {
    return { error: 'O‘quvchi ID kodi aniq 4 ta raqamdan (masalan, 0427) iborat bo‘lishi kerak.' };
  }

  const groupName = typeof body?.groupName === 'string' ? body.groupName.trim() : '';

  return {
    data: {
      id: body?.id,
      fullName,
      groupName,
      studentCode,
      createdAt: body?.createdAt,
    },
  };
}

function validateResultPayload(body) {
  const testId = typeof body?.testId === 'string' ? body.testId.trim() : '';
  if (!testId) return { error: 'testId ko‘rsatilishi shart.' };

  const studentAnswers = Array.isArray(body?.studentAnswers) ? body.studentAnswers : [];
  if (studentAnswers.length === 0) {
    return { error: 'studentAnswers massivi bo‘sh bo‘lishi mumkin emas.' };
  }

  return {
    data: {
      id: body?.id,
      testId,
      studentCode: String(body?.studentCode || '????').trim(),
      studentName: String(body?.studentName || 'O‘quvchi').trim(),
      studentAnswers,
      correctCount: Number(body?.correctCount ?? 0),
      wrongCount: Number(body?.wrongCount ?? 0),
      blankCount: Number(body?.blankCount ?? 0),
      score: Number(body?.score ?? 0),
      scannedAt: body?.scannedAt,
    },
  };
}

export function createApp({ dbPath } = {}) {
  const db = createDatabase(dbPath);
  const app = express();

  app.use(express.json({ limit: '2mb' }));

  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    next();
  });

  app.get('/api/health', (_req, res) => {
    const storageInfo = getStorageInfo(db.dbPath);
    let dbFileSizeBytes = null;
    let dbUpdatedAt = null;
    if (db.dbPath !== ':memory:') {
      try {
        const st = fs.statSync(db.dbPath);
        dbFileSizeBytes = st.size;
        dbUpdatedAt = st.mtime.toISOString();
      } catch {
        // stat best-effort
      }
    }
    res.json({
      ok: true,
      storage: 'sqlite',
      persistentVolume: storageInfo.persistentVolume,
      isRailway: storageInfo.isRailway,
      volumeMountPath: storageInfo.volumeMountPath,
      dbPath: db.dbPath,
      dbFileSizeBytes,
      dbUpdatedAt,
      counts: db.getStats(),
    });
  });

  app.get('/api/bootstrap', (_req, res) => {
    res.json({
      tests: db.listTests(),
      students: db.listStudents(),
      results: db.listResults(),
    });
  });

  // Testlar API
  app.get('/api/tests', (_req, res) => {
    res.json(db.listTests());
  });

  app.post('/api/tests', (req, res) => {
    const parsed = validateTestPayload(req.body);
    if (parsed.error) return res.status(400).json({ error: parsed.error });
    const saved = db.upsertTest(parsed.data);
    return res.status(201).json(saved);
  });

  app.put('/api/tests/:id', (req, res) => {
    const parsed = validateTestPayload({ ...req.body, id: req.params.id });
    if (parsed.error) return res.status(400).json({ error: parsed.error });
    const saved = db.upsertTest(parsed.data);
    return res.json(saved);
  });

  app.delete('/api/tests/:id', (req, res) => {
    const deleted = db.deleteTest(req.params.id);
    if (!deleted) return res.status(404).json({ error: 'Test topilmadi.' });
    return res.json({ ok: true });
  });

  // O‘quvchilar API
  app.get('/api/students', (_req, res) => {
    res.json(db.listStudents());
  });

  app.post('/api/students', (req, res) => {
    const parsed = validateStudentPayload(req.body);
    if (parsed.error) return res.status(400).json({ error: parsed.error });
    try {
      const saved = db.upsertStudent(parsed.data);
      return res.status(201).json(saved);
    } catch (err) {
      if (String(err?.message).includes('UNIQUE')) {
        return res
          .status(409)
          .json({ error: 'Bu 4 xonali ID kod boshqa o‘quvchiga biriktirilgan.' });
      }
      throw err;
    }
  });

  app.put('/api/students/:id', (req, res) => {
    const parsed = validateStudentPayload({ ...req.body, id: req.params.id });
    if (parsed.error) return res.status(400).json({ error: parsed.error });
    try {
      const saved = db.upsertStudent(parsed.data);
      return res.json(saved);
    } catch (err) {
      if (String(err?.message).includes('UNIQUE')) {
        return res
          .status(409)
          .json({ error: 'Bu 4 xonali ID kod boshqa o‘quvchiga biriktirilgan.' });
      }
      throw err;
    }
  });

  app.delete('/api/students/:id', (req, res) => {
    const deleted = db.deleteStudent(req.params.id);
    if (!deleted) return res.status(404).json({ error: 'O‘quvchi topilmadi.' });
    return res.json({ ok: true });
  });

  // Natijalar API
  app.get('/api/results', (req, res) => {
    const testId = typeof req.query.testId === 'string' ? req.query.testId : undefined;
    res.json(db.listResults(testId));
  });

  app.post('/api/results', (req, res) => {
    const parsed = validateResultPayload(req.body);
    if (parsed.error) return res.status(400).json({ error: parsed.error });
    if (!db.getTest(parsed.data.testId)) {
      return res.status(404).json({ error: 'Bog‘langan test bazada topilmadi.' });
    }
    const saved = db.upsertResult(parsed.data);
    return res.status(201).json(saved);
  });

  app.delete('/api/results/:id', (req, res) => {
    const deleted = db.deleteResult(req.params.id);
    if (!deleted) return res.status(404).json({ error: 'Natija topilmadi.' });
    return res.json({ ok: true });
  });

  // Oflayn navbatni sinxronlash API
  app.post('/api/sync/batch', (req, res) => {
    const tests = Array.isArray(req.body?.tests) ? req.body.tests : [];
    const students = Array.isArray(req.body?.students) ? req.body.students : [];
    const results = Array.isArray(req.body?.results) ? req.body.results : [];

    try {
      const snapshot = db.syncBatch({ tests, students, results });
      return res.json({ ok: true, ...snapshot });
    } catch (err) {
      return res.status(400).json({ error: err?.message || 'Sinxronlashda xatolik yuz berdi.' });
    }
  });

  // Lokal o‘rnatilgan OpenCV.js (CDN va CORS muammolarisiz, oflayn ham ishlaydi)
  app.get('/vendor/opencv.js', (_req, res) => {
    if (!fs.existsSync(opencvScriptPath)) {
      return res.status(404).send('OpenCV.js fayli topilmadi.');
    }
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    return res.sendFile(opencvScriptPath);
  });

  // Production statik fayllar va SPA marshrutlash
  if (fs.existsSync(path.join(distDir, 'index.html'))) {
    app.use(
      express.static(distDir, {
        setHeaders(res, filePath) {
          if (filePath.endsWith('.html') || filePath.endsWith('sw.js')) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          }
        },
      })
    );
    app.get(/^(?!\/api).*/, (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  return { app, db };
}

const isDirectExecution = process.argv[1] && path.resolve(process.argv[1]) === __filename;

if (isDirectExecution) {
  const port = Number(process.env.PORT) || 3000;
  const { app, db } = createApp();
  const storageInfo = getStorageInfo(db.dbPath);
  const server = app.listen(port, '0.0.0.0', () => {
    console.log(
      `OMR server http://0.0.0.0:${port} manzilida ishlamoqda (SQLite: ${db.dbPath}, persistentVolume: ${storageInfo.persistentVolume}, volumeMountPath: ${storageInfo.volumeMountPath ?? 'yo‘q'})`
    );
    if (storageInfo.isRailway && !storageInfo.persistentVolume) {
      console.warn(
        '[OGOHLANTIRISH] Railway servisida doimiy Volume ulanmagan (yoki SQLITE_PATH RAILWAY_VOLUME_MOUNT_PATH dan tashqarida). Qayta deploy qilinganda ma’lumotlar o‘chib ketadi!'
      );
    }
  });

  let shuttingDown = false;
  const shutdown = () => {
    if (shuttingDown) return;
    shuttingDown = true;
    const timer = setTimeout(() => {
      db.close();
      process.exit(0);
    }, 2500);
    timer.unref();
    server.close(() => {
      clearTimeout(timer);
      db.close();
      process.exit(0);
    });
    server.closeIdleConnections?.();
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
