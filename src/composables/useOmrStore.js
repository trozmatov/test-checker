import { computed, ref } from 'vue';
import {
  checkHealth,
  fetchBootstrap,
  apiCreateTest,
  apiUpdateTest,
  apiDeleteTest,
  apiCreateStudent,
  apiUpdateStudent,
  apiDeleteStudent,
  apiCreateResult,
  apiDeleteResult,
  apiSyncBatch,
} from '@/services/apiClient.js';

const STORAGE_KEYS = {
  tests: 'omr_tests_v1',
  students: 'omr_students_v1',
  results: 'omr_results_v1',
  activeTestId: 'omr_active_test_id_v1',
  storagePref: 'omr_storage_pref_v1',
  pendingSync: 'omr_pending_sync_v1',
};

const DEFAULT_TEST = {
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
  createdAt: new Date().toISOString(),
};

const DEFAULT_PENDING = {
  tests: [],
  students: [],
  results: [],
  deletedTests: [],
  deletedStudents: [],
  deletedResults: [],
};

function readStorage(key, fallback) {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeStorage(key, value) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // localStorage cheklangan muhitda jim o‘tkazib yuboriladi
  }
}

const initialTests = readStorage(STORAGE_KEYS.tests, null);
const initialResults = readStorage(STORAGE_KEYS.results, []);
const rawTests =
  Array.isArray(initialTests) && initialTests.length > 0 ? initialTests : [DEFAULT_TEST];
const migratedTests =
  rawTests.length === 1 &&
  ((rawTests[0].id === 'demo-math-30' && !initialResults.some((r) => r.testId === 'demo-math-30')) ||
    (rawTests[0].id === 'demo-math-35' &&
      !initialResults.some((r) => r.testId === 'demo-math-35') &&
      !['E', 'F'].includes(rawTests[0].answerKey?.[32])))
    ? [DEFAULT_TEST]
    : rawTests;

const tests = ref(migratedTests);
if (!initialTests || initialTests.length === 0 || migratedTests !== rawTests) {
  writeStorage(STORAGE_KEYS.tests, tests.value);
}

const students = ref(readStorage(STORAGE_KEYS.students, []));
const results = ref(initialResults);

const savedActiveId = readStorage(STORAGE_KEYS.activeTestId, tests.value[0]?.id ?? null);
const activeTestId = ref(
  tests.value.some((t) => t.id === savedActiveId) ? savedActiveId : tests.value[0]?.id ?? null
);

const storagePreference = ref(readStorage(STORAGE_KEYS.storagePref, 'auto')); // 'auto' | 'local'
const storageMode = ref('local'); // 'sqlite' | 'local'
const syncing = ref(false);
const lastSyncError = ref('');
const serverHealth = ref(null);
const pendingSync = ref({
  ...DEFAULT_PENDING,
  ...readStorage(STORAGE_KEYS.pendingSync, DEFAULT_PENDING),
});

let initialized = false;
let lastSyncAt = 0;

function persistAllLocal() {
  writeStorage(STORAGE_KEYS.tests, tests.value);
  writeStorage(STORAGE_KEYS.students, students.value);
  writeStorage(STORAGE_KEYS.results, results.value);
  writeStorage(STORAGE_KEYS.activeTestId, activeTestId.value);
  writeStorage(STORAGE_KEYS.pendingSync, pendingSync.value);
}

function queueUpsert(collection, item) {
  const list = [...pendingSync.value[collection].filter((x) => x.id !== item.id), item];
  pendingSync.value = { ...pendingSync.value, [collection]: list };
  writeStorage(STORAGE_KEYS.pendingSync, pendingSync.value);
}

function queueDelete(collection, deleteKey, id) {
  const filteredUpserts = pendingSync.value[collection].filter((x) => x.id !== id);
  const deletedList = Array.from(new Set([...pendingSync.value[deleteKey], id]));
  pendingSync.value = {
    ...pendingSync.value,
    [collection]: filteredUpserts,
    [deleteKey]: deletedList,
  };
  writeStorage(STORAGE_KEYS.pendingSync, pendingSync.value);
}

function clearPendingSync() {
  pendingSync.value = {
    tests: [],
    students: [],
    results: [],
    deletedTests: [],
    deletedStudents: [],
    deletedResults: [],
  };
  writeStorage(STORAGE_KEYS.pendingSync, pendingSync.value);
}

async function flushPendingQueue() {
  const q = pendingSync.value;
  const hasDeletes =
    q.deletedTests.length > 0 || q.deletedStudents.length > 0 || q.deletedResults.length > 0;
  const hasUpserts = q.tests.length > 0 || q.students.length > 0 || q.results.length > 0;

  if (!hasDeletes && !hasUpserts) return;

  if (hasUpserts) {
    await apiSyncBatch({
      tests: q.tests,
      students: q.students,
      results: q.results,
    });
  }

  for (const id of q.deletedResults) {
    await apiDeleteResult(id).catch(() => {});
  }
  for (const id of q.deletedStudents) {
    await apiDeleteStudent(id).catch(() => {});
  }
  for (const id of q.deletedTests) {
    await apiDeleteTest(id).catch(() => {});
  }

  clearPendingSync();
}

export function useOmrStore() {
  const activeTest = computed(
    () => tests.value.find((t) => t.id === activeTestId.value) ?? tests.value[0] ?? DEFAULT_TEST
  );

  const pendingCount = computed(() => {
    const q = pendingSync.value;
    return (
      q.tests.length +
      q.students.length +
      q.results.length +
      q.deletedTests.length +
      q.deletedStudents.length +
      q.deletedResults.length
    );
  });

  function ensureValidActiveTest() {
    if (!tests.value.some((t) => t.id === activeTestId.value)) {
      activeTestId.value = tests.value[0]?.id ?? null;
      writeStorage(STORAGE_KEYS.activeTestId, activeTestId.value);
    }
  }

  async function syncWithServer() {
    if (storagePreference.value === 'local') {
      storageMode.value = 'local';
      return false;
    }

    syncing.value = true;
    lastSyncError.value = '';
    try {
      const health = await checkHealth();
      serverHealth.value = health;
      await flushPendingQueue();
      const snapshot = await fetchBootstrap();

      if (Array.isArray(snapshot.tests) && snapshot.tests.length > 0) {
        tests.value = snapshot.tests;
      }
      if (Array.isArray(snapshot.students)) {
        students.value = snapshot.students;
      }
      if (Array.isArray(snapshot.results)) {
        results.value = snapshot.results;
      }

      ensureValidActiveTest();
      storageMode.value = 'sqlite';
      lastSyncAt = Date.now();
      persistAllLocal();
      return true;
    } catch (err) {
      serverHealth.value = null;
      storageMode.value = 'local';
      lastSyncError.value = err?.message || 'Serverga ulanib bo‘lmadi, lokal rejim faol.';
      return false;
    } finally {
      syncing.value = false;
    }
  }

  async function refreshFromServer({ force = false } = {}) {
    if (storagePreference.value === 'local' || syncing.value) return false;
    if (!force && Date.now() - lastSyncAt < 3000) return false;
    return syncWithServer();
  }

  async function initStore() {
    if (initialized) return;
    initialized = true;
    if (typeof window !== 'undefined') {
      window.addEventListener('online', () => {
        refreshFromServer({ force: true });
      });
      window.addEventListener('focus', () => {
        refreshFromServer();
      });
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          refreshFromServer();
        }
      });
    }
    if (storagePreference.value === 'local') {
      storageMode.value = 'local';
      return;
    }
    await syncWithServer();
  }

  async function setStoragePreference(pref) {
    storagePreference.value = pref;
    writeStorage(STORAGE_KEYS.storagePref, pref);
    if (pref === 'local') {
      storageMode.value = 'local';
      lastSyncError.value = '';
      return;
    }
    await syncWithServer();
  }

  function setActiveTest(testId) {
    if (tests.value.some((t) => t.id === testId)) {
      activeTestId.value = testId;
      writeStorage(STORAGE_KEYS.activeTestId, testId);
    }
  }

  async function createTest(payload) {
    const newTest = {
      id: `test_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      title: payload.title.trim(),
      questionCount: Number(payload.questionCount) || 35,
      answerKey: [...payload.answerKey],
      pointsPerQuestion: Number(payload.pointsPerQuestion) || 1,
      createdAt: new Date().toISOString(),
    };

    tests.value = [newTest, ...tests.value];
    activeTestId.value = newTest.id;
    persistAllLocal();

    if (storagePreference.value !== 'local') {
      try {
        const saved = await apiCreateTest(newTest);
        tests.value = tests.value.map((t) => (t.id === newTest.id ? saved : t));
        storageMode.value = 'sqlite';
        persistAllLocal();
        return saved;
      } catch (err) {
        if (!err.isNetwork) throw err;
        storageMode.value = 'local';
        lastSyncError.value = 'Serverga yuborilmadi — oflayn navbatga saqlandi.';
        queueUpsert('tests', newTest);
      }
    } else {
      queueUpsert('tests', newTest);
    }
    return newTest;
  }

  async function updateTest(id, payload) {
    const existing = tests.value.find((t) => t.id === id);
    if (!existing) throw new Error('Tahrirlanayotgan test topilmadi.');

    const updated = {
      ...existing,
      title: payload.title.trim(),
      questionCount: Number(payload.questionCount) || existing.questionCount,
      answerKey: [...payload.answerKey],
      pointsPerQuestion: Number(payload.pointsPerQuestion) || existing.pointsPerQuestion,
    };

    tests.value = tests.value.map((t) => (t.id === id ? updated : t));
    persistAllLocal();

    if (storagePreference.value !== 'local') {
      try {
        const saved = await apiUpdateTest(id, updated);
        tests.value = tests.value.map((t) => (t.id === id ? saved : t));
        storageMode.value = 'sqlite';
        persistAllLocal();
        return saved;
      } catch (err) {
        if (!err.isNetwork) throw err;
        storageMode.value = 'local';
        lastSyncError.value = 'Serverga yuborilmadi — oflayn navbatga saqlandi.';
        queueUpsert('tests', updated);
      }
    } else {
      queueUpsert('tests', updated);
    }
    return updated;
  }

  async function deleteTest(id) {
    tests.value = tests.value.filter((t) => t.id !== id);
    results.value = results.value.filter((r) => r.testId !== id);
    ensureValidActiveTest();
    persistAllLocal();

    if (storagePreference.value !== 'local') {
      try {
        await apiDeleteTest(id);
        storageMode.value = 'sqlite';
      } catch (err) {
        if (!err.isNetwork && err.status !== 404) throw err;
        if (err.isNetwork) {
          storageMode.value = 'local';
          queueDelete('tests', 'deletedTests', id);
        }
      }
    } else {
      queueDelete('tests', 'deletedTests', id);
    }
  }

  async function createStudent(payload) {
    const cleanCode = String(payload.studentCode || '').trim();
    if (students.value.some((s) => s.studentCode === cleanCode)) {
      throw new Error('Bu 4 xonali ID kod boshqa o‘quvchiga biriktirilgan.');
    }

    const newStudent = {
      id: `std_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      fullName: payload.fullName.trim(),
      groupName: String(payload.groupName || '').trim(),
      studentCode: cleanCode,
      createdAt: new Date().toISOString(),
    };

    students.value = [...students.value, newStudent].sort((a, b) =>
      a.studentCode.localeCompare(b.studentCode)
    );
    persistAllLocal();

    if (storagePreference.value !== 'local') {
      try {
        const saved = await apiCreateStudent(newStudent);
        students.value = students.value.map((s) => (s.id === newStudent.id ? saved : s));
        storageMode.value = 'sqlite';
        persistAllLocal();
        return saved;
      } catch (err) {
        if (!err.isNetwork) {
          students.value = students.value.filter((s) => s.id !== newStudent.id);
          persistAllLocal();
          throw err;
        }
        storageMode.value = 'local';
        queueUpsert('students', newStudent);
      }
    } else {
      queueUpsert('students', newStudent);
    }
    return newStudent;
  }

  async function updateStudent(id, payload) {
    const cleanCode = String(payload.studentCode || '').trim();
    if (students.value.some((s) => s.studentCode === cleanCode && s.id !== id)) {
      throw new Error('Bu 4 xonali ID kod boshqa o‘quvchiga biriktirilgan.');
    }

    const prev = students.value.find((s) => s.id === id);
    if (!prev) throw new Error('O‘quvchi topilmadi.');

    const updated = {
      ...prev,
      fullName: payload.fullName.trim(),
      groupName: String(payload.groupName || '').trim(),
      studentCode: cleanCode,
    };

    students.value = students.value
      .map((s) => (s.id === id ? updated : s))
      .sort((a, b) => a.studentCode.localeCompare(b.studentCode));
    persistAllLocal();

    if (storagePreference.value !== 'local') {
      try {
        const saved = await apiUpdateStudent(id, updated);
        students.value = students.value.map((s) => (s.id === id ? saved : s));
        storageMode.value = 'sqlite';
        persistAllLocal();
        return saved;
      } catch (err) {
        if (!err.isNetwork) {
          students.value = students.value.map((s) => (s.id === id ? prev : s));
          persistAllLocal();
          throw err;
        }
        storageMode.value = 'local';
        queueUpsert('students', updated);
      }
    } else {
      queueUpsert('students', updated);
    }
    return updated;
  }

  async function deleteStudent(id) {
    students.value = students.value.filter((s) => s.id !== id);
    persistAllLocal();

    if (storagePreference.value !== 'local') {
      try {
        await apiDeleteStudent(id);
        storageMode.value = 'sqlite';
      } catch (err) {
        if (!err.isNetwork && err.status !== 404) throw err;
        if (err.isNetwork) {
          storageMode.value = 'local';
          queueDelete('students', 'deletedStudents', id);
        }
      }
    } else {
      queueDelete('students', 'deletedStudents', id);
    }
  }

  async function saveScanResult({
    testId,
    studentCode,
    studentName = '',
    studentAnswers,
    correctCount,
    wrongCount,
    blankCount,
    score,
  }) {
    const cleanCode = (studentCode || '????').trim();
    const matchedStudent = students.value.find((s) => s.studentCode === cleanCode);
    const entry = {
      id: `res_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      testId: testId || activeTest.value.id,
      studentCode: cleanCode,
      studentName: studentName || matchedStudent?.fullName || `O‘quvchi #${cleanCode}`,
      studentAnswers: [...studentAnswers],
      correctCount,
      wrongCount,
      blankCount,
      score,
      scannedAt: new Date().toISOString(),
    };

    results.value = [entry, ...results.value];
    persistAllLocal();

    if (storagePreference.value !== 'local') {
      try {
        const saved = await apiCreateResult(entry);
        results.value = results.value.map((r) => (r.id === entry.id ? saved : r));
        storageMode.value = 'sqlite';
        persistAllLocal();
        return saved;
      } catch (err) {
        if (err.isNetwork) {
          storageMode.value = 'local';
          lastSyncError.value = 'Serverga yuborilmadi — oflayn navbatga saqlandi.';
          queueUpsert('results', entry);
        }
      }
    } else {
      queueUpsert('results', entry);
    }
    return entry;
  }

  async function deleteResult(id) {
    results.value = results.value.filter((r) => r.id !== id);
    persistAllLocal();

    if (storagePreference.value !== 'local') {
      try {
        await apiDeleteResult(id);
        storageMode.value = 'sqlite';
      } catch (err) {
        if (!err.isNetwork && err.status !== 404) throw err;
        if (err.isNetwork) {
          storageMode.value = 'local';
          queueDelete('results', 'deletedResults', id);
        }
      }
    } else {
      queueDelete('results', 'deletedResults', id);
    }
  }

  return {
    tests,
    students,
    results,
    activeTestId,
    activeTest,
    storageMode,
    storagePreference,
    syncing,
    pendingCount,
    lastSyncError,
    serverHealth,
    initStore,
    syncWithServer,
    refreshFromServer,
    setStoragePreference,
    setActiveTest,
    createTest,
    updateTest,
    deleteTest,
    createStudent,
    updateStudent,
    deleteStudent,
    saveScanResult,
    deleteResult,
  };
}
