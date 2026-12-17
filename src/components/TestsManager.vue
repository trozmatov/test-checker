<script setup>
import { computed, ref, watch } from 'vue';
import {
  Plus,
  CheckCircle2,
  ScanLine,
  Pencil,
  Trash2,
  Users,
  ClipboardList,
  Sparkles,
  Eraser,
  Search,
  AlertTriangle,
  Wand2,
} from 'lucide-vue-next';
import { useOmrStore } from '@/composables/useOmrStore.js';
import { QUESTION_CONFIG, getOptionsForQuestion } from '@/config/sheetConfig.js';

const emit = defineEmits(['open-scanner']);

const {
  tests,
  students,
  results,
  activeTestId,
  storageMode,
  syncing,
  syncWithServer,
  setActiveTest,
  createTest,
  updateTest,
  deleteTest,
  createStudent,
  updateStudent,
  deleteStudent,
} = useOmrStore();

const subTab = ref('tests'); // 'tests' | 'students'

// --- Testlar formasi holati ---
const showTestForm = ref(false);
const editingTestId = ref(null);
const formTitle = ref('');
const formQuestionCount = ref(QUESTION_CONFIG.questionCount);
const formPoints = ref(1);
const formKeyArray = ref(Array(QUESTION_CONFIG.questionCount).fill(''));
const formError = ref('');
const savingTest = ref(false);

const keyAsText = computed(() => formKeyArray.value.join(''));
const filledKeyCount = computed(() => formKeyArray.value.filter((k) => k !== '').length);

watch(formQuestionCount, (newCount) => {
  const maxQ = QUESTION_CONFIG.questionCount;
  const count = Math.max(1, Math.min(maxQ, Number(newCount) || maxQ));
  const next = Array.from({ length: count }, (_, idx) => formKeyArray.value[idx] || '');
  formKeyArray.value = next;
});

function handleKeyTextInput(event) {
  const raw = event.target.value.toUpperCase();
  const next = Array(formQuestionCount.value).fill('');
  let writeIdx = 0;
  for (const ch of raw) {
    if (writeIdx >= formQuestionCount.value) break;
    if (getOptionsForQuestion(writeIdx + 1).includes(ch)) {
      next[writeIdx] = ch;
      writeIdx += 1;
    }
  }
  formKeyArray.value = next;
}

function setSingleKey(idx, option) {
  const next = [...formKeyArray.value];
  next[idx] = option;
  formKeyArray.value = next;
}

function fillSampleKeys() {
  formKeyArray.value = Array.from({ length: formQuestionCount.value }, (_, idx) => {
    const opts = getOptionsForQuestion(idx + 1);
    return opts[Math.floor(Math.random() * opts.length)];
  });
}

function clearAllKeys() {
  formKeyArray.value = Array(formQuestionCount.value).fill('');
}

function openCreateTest() {
  editingTestId.value = null;
  formTitle.value = '';
  formQuestionCount.value = QUESTION_CONFIG.questionCount;
  formPoints.value = 1;
  formKeyArray.value = Array(QUESTION_CONFIG.questionCount).fill('');
  formError.value = '';
  showTestForm.value = true;
}

function openEditTest(test) {
  editingTestId.value = test.id;
  formTitle.value = test.title;
  formQuestionCount.value = test.questionCount;
  formPoints.value = test.pointsPerQuestion;
  formKeyArray.value = Array.from(
    { length: test.questionCount },
    (_, idx) => test.answerKey[idx] || ''
  );
  formError.value = '';
  showTestForm.value = true;
}

async function submitTestForm() {
  formError.value = '';
  if (!formTitle.value.trim()) {
    formError.value = 'Test nomini kiriting.';
    return;
  }
  if (filledKeyCount.value !== formQuestionCount.value) {
    formError.value = `Barcha ${formQuestionCount.value} ta savol uchun javob kalitini belgilang (${filledKeyCount.value}/${formQuestionCount.value}).`;
    return;
  }
  if (!(Number(formPoints.value) > 0)) {
    formError.value = 'Har bir savol bali 0 dan katta bo‘lishi kerak.';
    return;
  }

  savingTest.value = true;
  try {
    const payload = {
      title: formTitle.value.trim(),
      questionCount: formQuestionCount.value,
      answerKey: [...formKeyArray.value],
      pointsPerQuestion: Number(formPoints.value),
    };
    if (editingTestId.value) {
      await updateTest(editingTestId.value, payload);
    } else {
      await createTest(payload);
    }
    showTestForm.value = false;
  } catch (err) {
    formError.value = err?.message || 'Testni saqlashda xatolik yuz berdi.';
  } finally {
    savingTest.value = false;
  }
}

async function handleDeleteTest(test) {
  if (tests.value.length <= 1) {
    formError.value = 'Tizimda kamida bitta test qolishi kerak.';
    return;
  }
  await deleteTest(test.id);
}

function countTestResults(testId) {
  return results.value.filter((r) => r.testId === testId).length;
}

function selectAndScan(testId) {
  setActiveTest(testId);
  emit('open-scanner');
}

// --- O‘quvchilar formasi holati ---
const studentSearch = ref('');
const editingStudentId = ref(null);
const studentFullName = ref('');
const studentGroupName = ref('');
const studentCode = ref('');
const studentError = ref('');
const savingStudent = ref(false);

const filteredStudents = computed(() => {
  const q = studentSearch.value.trim().toLowerCase();
  if (!q) return students.value;
  return students.value.filter(
    (s) =>
      s.fullName.toLowerCase().includes(q) ||
      s.groupName.toLowerCase().includes(q) ||
      s.studentCode.includes(q)
  );
});

function generateUniqueStudentCode() {
  const used = new Set(students.value.map((s) => s.studentCode));
  for (let i = 0; i < 500; i += 1) {
    const code = String(Math.floor(100 + Math.random() * 9800)).padStart(4, '0');
    if (!used.has(code)) {
      studentCode.value = code;
      return;
    }
  }
}

function handleStudentCodeInput(event) {
  studentCode.value = event.target.value.replace(/\D/g, '').slice(0, 4);
}

function startEditStudent(student) {
  editingStudentId.value = student.id;
  studentFullName.value = student.fullName;
  studentGroupName.value = student.groupName;
  studentCode.value = student.studentCode;
  studentError.value = '';
}

function resetStudentForm() {
  editingStudentId.value = null;
  studentFullName.value = '';
  studentGroupName.value = '';
  studentCode.value = '';
  studentError.value = '';
}

async function submitStudentForm() {
  studentError.value = '';
  if (!studentFullName.value.trim()) {
    studentError.value = 'O‘quvchi F.I.Sh. kiritilishi shart.';
    return;
  }
  if (!/^\d{4}$/.test(studentCode.value)) {
    studentError.value = 'ID kod aniq 4 ta raqamdan iborat bo‘lishi kerak (masalan, 0427).';
    return;
  }

  savingStudent.value = true;
  try {
    const payload = {
      fullName: studentFullName.value.trim(),
      groupName: studentGroupName.value.trim(),
      studentCode: studentCode.value,
    };
    if (editingStudentId.value) {
      await updateStudent(editingStudentId.value, payload);
    } else {
      await createStudent(payload);
    }
    resetStudentForm();
  } catch (err) {
    studentError.value = err?.message || 'O‘quvchini saqlashda xatolik yuz berdi.';
  } finally {
    savingStudent.value = false;
  }
}
</script>

<template>
  <div class="mx-auto max-w-6xl space-y-5 px-4 py-5 pb-24 sm:px-6 lg:pb-8">
    <!-- Yuqori bo‘lim va ichki tablar -->
    <section
      class="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:flex-row sm:items-center sm:justify-between sm:p-5"
    >
      <div>
        <h1 class="text-lg font-semibold tracking-tight text-slate-900 dark:text-white sm:text-xl">
          Ustoz paneli: Testlar va o‘quvchilar
        </h1>
        <p class="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Javob kalitlarini yarating, faol testni tanlang va 4 xonali o‘quvchi ID kodlarini boshqaring.
        </p>
      </div>

      <div
        class="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1 dark:border-slate-800 dark:bg-slate-800/80"
      >
        <button
          type="button"
          @click="subTab = 'tests'"
          :class="[
            'inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-sm font-medium transition',
            subTab === 'tests'
              ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
              : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white',
          ]"
        >
          <ClipboardList class="h-4 w-4" />
          <span>Testlar ({{ tests.length }})</span>
        </button>
        <button
          type="button"
          @click="subTab = 'students'"
          :class="[
            'inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-sm font-medium transition',
            subTab === 'students'
              ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
              : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white',
          ]"
        >
          <Users class="h-4 w-4" />
          <span>O‘quvchilar ({{ students.length }})</span>
        </button>
      </div>
    </section>

    <!-- Lokal rejim ogohlantirishi -->
    <div
      v-if="storageMode === 'local'"
      class="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 dark:border-amber-800/50 dark:bg-amber-950/35 dark:text-amber-200"
    >
      <div class="flex items-center gap-2">
        <AlertTriangle class="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
        <span>
          Hozir <strong>Lokal</strong> rejim faol: kiritilgan test va natijalar faqat shu qurilmada saqlanadi. Boshqa qurilmalarda ko‘rinishi uchun serverga ulaning.
        </span>
      </div>
      <button
        type="button"
        :disabled="syncing"
        @click="syncWithServer"
        class="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-500 disabled:opacity-50"
      >
        {{ syncing ? 'Ulanmoqda...' : 'Serverga ulanish' }}
      </button>
    </div>

    <!-- 1. TESTLAR VA KALITLAR BO‘LIMI -->
    <template v-if="subTab === 'tests'">
      <div class="flex items-center justify-between">
        <h2 class="text-sm font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          Mavjud testlar ro‘yxati
        </h2>
        <button
          type="button"
          @click="openCreateTest"
          class="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-500"
        >
          <Plus class="h-4 w-4" />
          <span>Yangi test</span>
        </button>
      </div>

      <!-- Yangi test / Tahrirlash oynasi -->
      <section
        v-if="showTestForm"
        class="rounded-2xl border border-emerald-200 bg-white p-4 shadow-sm dark:border-emerald-900/50 dark:bg-slate-900 sm:p-5"
      >
        <div class="flex items-center justify-between gap-3">
          <h3 class="text-base font-semibold text-slate-900 dark:text-white">
            {{ editingTestId ? 'Testni tahrirlash' : 'Yangi test yaratish' }}
          </h3>
          <button
            type="button"
            @click="showTestForm = false"
            class="text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
          >
            Bekor qilish
          </button>
        </div>

        <div
          v-if="formError"
          class="mt-3 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-200"
        >
          <AlertTriangle class="h-4 w-4 shrink-0" />
          <span>{{ formError }}</span>
        </div>

        <div class="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-4">
          <label class="block sm:col-span-2">
            <span class="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Test nomi
            </span>
            <input
              v-model="formTitle"
              type="text"
              maxlength="80"
              placeholder="Masalan: Fizika — 2-chorak nazorat"
              class="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-emerald-500 focus:bg-white focus:ring-2 focus:ring-emerald-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder:text-slate-500 dark:focus:border-emerald-400 dark:focus:bg-slate-900"
            />
          </label>

          <label class="block">
            <span class="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Savollar soni (1–{{ QUESTION_CONFIG.questionCount }})
            </span>
            <input
              v-model.number="formQuestionCount"
              type="number"
              min="1"
              :max="QUESTION_CONFIG.questionCount"
              class="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-emerald-500 focus:bg-white focus:ring-2 focus:ring-emerald-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder:text-slate-500 dark:focus:border-emerald-400 dark:focus:bg-slate-900"
            />
          </label>

          <label class="block">
            <span class="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Har bir savol bali
            </span>
            <input
              v-model.number="formPoints"
              type="number"
              min="0.5"
              step="0.5"
              class="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-emerald-500 focus:bg-white focus:ring-2 focus:ring-emerald-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder:text-slate-500 dark:focus:border-emerald-400 dark:focus:bg-slate-900"
            />
          </label>
        </div>

        <!-- Matn orqali tezkor kalit kiritish -->
        <div class="mt-4 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-800/40">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <label class="text-xs font-semibold text-slate-700 dark:text-slate-200">
              1-usul: Matn ko‘rinishida birato‘la kiritish ({{ filledKeyCount }} / {{ formQuestionCount }})
            </label>
            <div class="flex items-center gap-2">
              <button
                type="button"
                @click="fillSampleKeys"
                class="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <Sparkles class="h-3.5 w-3.5 text-amber-500" />
                <span>Namuna to‘ldirish</span>
              </button>
              <button
                type="button"
                @click="clearAllKeys"
                class="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
              >
                <Eraser class="h-3.5 w-3.5" />
                <span>Tozalash</span>
              </button>
            </div>
          </div>

          <input
            :value="keyAsText"
            @input="handleKeyTextInput"
            type="text"
            spellcheck="false"
            placeholder="Masalan: ACBDABCD..."
            class="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-sm tracking-widest text-slate-900 uppercase outline-none transition placeholder:text-slate-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:placeholder:text-slate-500 dark:focus:border-emerald-400"
          />

          <!-- Tugmalar orqali kiritish -->
          <p class="mt-3 text-xs font-semibold text-slate-700 dark:text-slate-200">
            2-usul: Variant tugmalarini bosib chiqish (1–32: A–D, 33–35: A–F)
          </p>
          <div class="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            <div
              v-for="(_, idx) in formKeyArray"
              :key="`key-row-${idx}`"
              class="flex items-center justify-between rounded-xl border border-slate-200/80 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-900"
            >
              <span class="w-7 font-mono text-xs font-bold text-slate-600 dark:text-slate-300">
                {{ idx + 1 }}.
              </span>
              <div class="flex items-center gap-1">
                <button
                  v-for="opt in getOptionsForQuestion(idx + 1)"
                  :key="`btn-${idx}-${opt}`"
                  type="button"
                  @click="setSingleKey(idx, opt)"
                  :class="[
                    'h-7 rounded-lg text-xs font-semibold transition',
                    idx + 1 >= QUESTION_CONFIG.extendedQuestionStart ? 'w-6' : 'w-7',
                    formKeyArray[idx] === opt
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700',
                  ]"
                >
                  {{ opt }}
                </button>
              </div>
            </div>
          </div>
        </div>

        <div class="mt-4 flex justify-end gap-2">
          <button
            type="button"
            @click="showTestForm = false"
            class="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            Bekor qilish
          </button>
          <button
            type="button"
            :disabled="savingTest"
            @click="submitTestForm"
            class="rounded-xl bg-emerald-600 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
          >
            {{ editingTestId ? 'O‘zgarishlarni saqlash' : 'Testni saqlash' }}
          </button>
        </div>
      </section>

      <!-- Testlar kartochkalari -->
      <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
        <article
          v-for="test in tests"
          :key="test.id"
          :class="[
            'flex flex-col justify-between rounded-2xl border p-4 shadow-sm transition sm:p-5',
            test.id === activeTestId
              ? 'border-emerald-500 bg-emerald-50/40 dark:border-emerald-500/60 dark:bg-emerald-950/20'
              : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900',
          ]"
        >
          <div>
            <div class="flex items-start justify-between gap-2">
              <div>
                <span
                  v-if="test.id === activeTestId"
                  class="mb-1.5 inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-300"
                >
                  <CheckCircle2 class="h-3 w-3" /> Faol test
                </span>
                <h3 class="text-base font-semibold text-slate-900 dark:text-white">
                  {{ test.title }}
                </h3>
              </div>

              <span class="rounded-lg bg-slate-100 px-2 py-1 text-xs font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                {{ countTestResults(test.id) }} natija
              </span>
            </div>

            <p class="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
              {{ test.questionCount }} ta savol • Har biri {{ test.pointsPerQuestion }} ball • Maksimal:
              {{ test.questionCount * test.pointsPerQuestion }} ball
            </p>

            <p class="mt-2.5 truncate rounded-lg bg-slate-100/80 px-2.5 py-1.5 font-mono text-xs text-slate-600 dark:bg-slate-800/80 dark:text-slate-300">
              Kalit: {{ test.answerKey.join('') }}
            </p>
          </div>

          <div class="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 pt-3 dark:border-slate-800">
            <div class="flex items-center gap-2">
              <button
                v-if="test.id !== activeTestId"
                type="button"
                @click="setActiveTest(test.id)"
                class="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                Faol qilish
              </button>
              <button
                type="button"
                @click="selectAndScan(test.id)"
                class="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
              >
                <ScanLine class="h-3.5 w-3.5" />
                <span>Skanerlash</span>
              </button>
            </div>

            <div class="flex items-center gap-1.5">
              <button
                type="button"
                @click="openEditTest(test)"
                title="Tahrirlash"
                class="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
              >
                <Pencil class="h-4 w-4" />
              </button>
              <button
                v-if="tests.length > 1"
                type="button"
                @click="handleDeleteTest(test)"
                title="O‘chirish"
                class="rounded-lg p-2 text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:text-slate-400 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
              >
                <Trash2 class="h-4 w-4" />
              </button>
            </div>
          </div>
        </article>
      </div>
    </template>

    <!-- 2. O‘QUVCHILAR RO‘YXATI BO‘LIMI -->
    <template v-else>
      <div class="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
        <!-- O‘quvchi qo‘shish / tahrirlash formasi -->
        <section
          class="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-5 lg:col-span-4"
        >
          <h2 class="text-base font-semibold text-slate-900 dark:text-white">
            {{ editingStudentId ? 'O‘quvchini tahrirlash' : 'Yangi o‘quvchi qo‘shish' }}
          </h2>
          <p class="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Skaner varaqdagi 4 xonali ID raqamni o‘qiganda o‘quvchi ismi avtomatik biriktiriladi.
          </p>

          <div
            v-if="studentError"
            class="mt-3 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-200"
          >
            <AlertTriangle class="h-4 w-4 shrink-0" />
            <span>{{ studentError }}</span>
          </div>

          <div class="mt-4 space-y-3">
            <label class="block">
              <span class="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                O‘quvchi F.I.Sh.
              </span>
              <input
                v-model="studentFullName"
                type="text"
                maxlength="60"
                placeholder="Masalan: Karimova Madina"
                class="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-emerald-500 focus:bg-white focus:ring-2 focus:ring-emerald-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder:text-slate-500 dark:focus:border-emerald-400 dark:focus:bg-slate-900"
              />
            </label>

            <label class="block">
              <span class="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Guruh / Sinf
              </span>
              <input
                v-model="studentGroupName"
                type="text"
                maxlength="30"
                placeholder="Masalan: 9-A sinf"
                class="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-emerald-500 focus:bg-white focus:ring-2 focus:ring-emerald-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder:text-slate-500 dark:focus:border-emerald-400 dark:focus:bg-slate-900"
              />
            </label>

            <label class="block">
              <span class="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                4 xonali ID kod
              </span>
              <div class="flex gap-2">
                <input
                  :value="studentCode"
                  @input="handleStudentCodeInput"
                  type="text"
                  inputmode="numeric"
                  maxlength="4"
                  placeholder="0427"
                  class="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-sm font-bold tracking-widest text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-emerald-500 focus:bg-white focus:ring-2 focus:ring-emerald-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder:text-slate-500 dark:focus:border-emerald-400 dark:focus:bg-slate-900"
                />
                <button
                  type="button"
                  @click="generateUniqueStudentCode"
                  class="inline-flex shrink-0 items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  <Wand2 class="h-3.5 w-3.5" />
                  <span>Avto</span>
                </button>
              </div>
            </label>

            <div class="flex gap-2 pt-2">
              <button
                v-if="editingStudentId"
                type="button"
                @click="resetStudentForm"
                class="flex-1 rounded-xl border border-slate-200 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Bekor
              </button>
              <button
                type="button"
                :disabled="savingStudent"
                @click="submitStudentForm"
                class="flex-1 rounded-xl bg-emerald-600 py-2 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
              >
                {{ editingStudentId ? 'Yangilash' : 'Qo‘shish' }}
              </button>
            </div>
          </div>
        </section>

        <!-- O‘quvchilar jadvali -->
        <section
          class="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-5 lg:col-span-8"
        >
          <div class="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <h2 class="text-base font-semibold text-slate-900 dark:text-white">
              O‘quvchilar bazasi ({{ filteredStudents.length }})
            </h2>
            <div class="relative w-full sm:w-64">
              <Search class="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                v-model="studentSearch"
                type="text"
                placeholder="Ism, sinf yoki ID..."
                class="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-3 pl-9 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-emerald-500 focus:bg-white focus:ring-2 focus:ring-emerald-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder:text-slate-500 dark:focus:border-emerald-400 dark:focus:bg-slate-900"
              />
            </div>
          </div>

          <div
            v-if="filteredStudents.length === 0"
            class="rounded-xl border border-dashed border-slate-200 py-10 text-center text-sm text-slate-500 dark:border-slate-800 dark:text-slate-400"
          >
            O‘quvchilar topilmadi.
          </div>

          <div v-else class="divide-y divide-slate-100 dark:divide-slate-800">
            <div
              v-for="student in filteredStudents"
              :key="student.id"
              class="flex items-center justify-between gap-3 py-2.5"
            >
              <div class="flex items-center gap-3">
                <span
                  class="rounded-lg bg-slate-100 px-2.5 py-1 font-mono text-xs font-bold text-slate-800 dark:bg-slate-800 dark:text-emerald-400"
                >
                  {{ student.studentCode }}
                </span>
                <div>
                  <p class="text-sm font-medium text-slate-900 dark:text-white">
                    {{ student.fullName }}
                  </p>
                  <p class="text-xs text-slate-500 dark:text-slate-400">
                    {{ student.groupName || 'Guruh ko‘rsatilmagan' }}
                  </p>
                </div>
              </div>

              <div class="flex items-center gap-1">
                <button
                  type="button"
                  @click="startEditStudent(student)"
                  title="Tahrirlash"
                  class="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                >
                  <Pencil class="h-4 w-4" />
                </button>
                <button
                  type="button"
                  @click="deleteStudent(student.id)"
                  title="O‘chirish"
                  class="rounded-lg p-2 text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:text-slate-400 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
                >
                  <Trash2 class="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>
        </section>
      </div>
    </template>
  </div>
</template>
