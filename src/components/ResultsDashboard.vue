<script setup>
import { computed, ref, watch } from 'vue';
import {
  Download,
  Search,
  Trash2,
  ScanLine,
  ChevronDown,
  ChevronUp,
  BarChart3,
} from 'lucide-vue-next';
import { useOmrStore } from '@/composables/useOmrStore.js';
import { QUESTION_CONFIG, getOptionsForQuestion } from '@/config/sheetConfig.js';
import { buildResultsCsv, downloadCsvFile } from '@/utils/csvExport.js';

const emit = defineEmits(['open-scanner']);

const { tests, results, activeTestId, setActiveTest, deleteResult } = useOmrStore();

const selectedTestId = ref(activeTestId.value);
const searchQuery = ref('');
const sortBy = ref('newest'); // 'newest' | 'scoreDesc' | 'scoreAsc'
const questionSort = ref('number'); // 'number' | 'hardest'
const expandedResultId = ref(null);

watch(activeTestId, (newId) => {
  if (newId) selectedTestId.value = newId;
});

const selectedTest = computed(
  () => tests.value.find((t) => t.id === selectedTestId.value) ?? tests.value[0]
);

const maxScore = computed(() => {
  if (!selectedTest.value) return QUESTION_CONFIG.questionCount;
  return selectedTest.value.questionCount * (Number(selectedTest.value.pointsPerQuestion) || 1);
});

const testResults = computed(() => {
  if (!selectedTest.value) return [];
  return results.value.filter((r) => r.testId === selectedTest.value.id);
});

const filteredResults = computed(() => {
  const q = searchQuery.value.trim().toLowerCase();
  let list = testResults.value;
  if (q) {
    list = list.filter(
      (r) =>
        r.studentName.toLowerCase().includes(q) ||
        r.studentCode.toLowerCase().includes(q)
    );
  }

  const copy = [...list];
  if (sortBy.value === 'scoreDesc') {
    copy.sort((a, b) => b.score - a.score);
  } else if (sortBy.value === 'scoreAsc') {
    copy.sort((a, b) => a.score - b.score);
  } else {
    copy.sort((a, b) => new Date(b.scannedAt) - new Date(a.scannedAt));
  }
  return copy;
});

const summaryStats = computed(() => {
  const list = testResults.value;
  if (list.length === 0) {
    return {
      count: 0,
      avgScore: 0,
      avgPct: 0,
      bestPct: 0,
    };
  }

  const totalScore = list.reduce((sum, r) => sum + Number(r.score || 0), 0);
  const avgScore = Number((totalScore / list.length).toFixed(1));
  const avgPct = maxScore.value > 0 ? Math.round((avgScore / maxScore.value) * 100) : 0;
  const bestScore = Math.max(...list.map((r) => Number(r.score || 0)));
  const bestPct = maxScore.value > 0 ? Math.round((bestScore / maxScore.value) * 100) : 0;

  return {
    count: list.length,
    avgScore,
    avgPct,
    bestPct,
  };
});

const questionAnalytics = computed(() => {
  const test = selectedTest.value;
  const list = testResults.value;
  if (!test || list.length === 0) return [];

  const stats = Array.from({ length: test.questionCount }, (_, idx) => {
    const correctKey = test.answerKey[idx];
    let correct = 0;
    let wrong = 0;
    let blank = 0;
    const optionCounts = { A: 0, B: 0, C: 0, D: 0, E: 0, F: 0, MULTI: 0, BLANK: 0 };

    for (const res of list) {
      const ans = res.studentAnswers?.[idx] || 'BLANK';
      if (optionCounts[ans] !== undefined) {
        optionCounts[ans] += 1;
      } else {
        optionCounts.BLANK += 1;
      }

      if (ans === correctKey) {
        correct += 1;
      } else if (ans === 'BLANK') {
        blank += 1;
      } else {
        wrong += 1;
      }
    }

    const total = list.length;
    const correctPct = Math.round((correct / total) * 100);
    const errorPct = 100 - correctPct;

    return {
      questionNumber: idx + 1,
      correctKey,
      correct,
      wrong,
      blank,
      correctPct,
      errorPct,
      optionCounts,
    };
  });

  if (questionSort.value === 'hardest') {
    return [...stats].sort((a, b) => b.errorPct - a.errorPct || a.questionNumber - b.questionNumber);
  }
  return stats;
});

const hardestQuestion = computed(() => {
  if (questionAnalytics.value.length === 0) return null;
  return [...questionAnalytics.value].sort((a, b) => b.errorPct - a.errorPct)[0];
});

function formatPercentage(score) {
  if (!maxScore.value) return 0;
  return Math.round((Number(score || 0) / maxScore.value) * 100);
}

function formatDateTime(iso) {
  try {
    return new Intl.DateTimeFormat('uz-UZ', {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function handleTestChange(newId) {
  selectedTestId.value = newId;
  setActiveTest(newId);
}

function handleExportCsv() {
  if (!selectedTest.value || testResults.value.length === 0) return;
  const csv = buildResultsCsv(selectedTest.value, filteredResults.value);
  const safeSlug = selectedTest.value.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/gi, '-')
    .replace(/(^-|-$)/g, '');
  downloadCsvFile(`omr-natijalar-${safeSlug || 'test'}.csv`, csv);
}
</script>

<template>
  <div class="mx-auto max-w-6xl space-y-5 px-4 py-5 pb-24 sm:px-6 lg:pb-8">
    <!-- Yuqori filtrlar va CSV eksport -->
    <section
      class="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-5"
    >
      <div class="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 class="text-lg font-semibold tracking-tight text-slate-900 dark:text-white sm:text-xl">
            Natijalar va tahlil paneli
          </h1>
          <p class="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Skanerlangan o‘quvchilar ballari, har bir savol statistikasi va CSV eksport.
          </p>
        </div>

        <div class="flex flex-wrap items-center gap-2.5">
          <select
            :value="selectedTest?.id"
            @change="handleTestChange($event.target.value)"
            class="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-800 outline-none transition focus:border-emerald-500 focus:bg-white focus:ring-2 focus:ring-emerald-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:focus:border-emerald-400 dark:focus:bg-slate-900"
          >
            <option v-for="t in tests" :key="t.id" :value="t.id">
              {{ t.title }}
            </option>
          </select>

          <button
            type="button"
            @click="emit('open-scanner')"
            class="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <ScanLine class="h-4 w-4" />
            <span>Skanerlashni davom ettirish</span>
          </button>

          <button
            type="button"
            :disabled="testResults.length === 0"
            @click="handleExportCsv"
            class="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Download class="h-4 w-4" />
            <span>CSV yuklab olish</span>
          </button>
        </div>
      </div>
    </section>

    <!-- KPI kartochkalar -->
    <section class="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <div class="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <span class="block text-xs text-slate-500 dark:text-slate-400">Skanerlangan o‘quvchilar</span>
        <span class="mt-1 block text-2xl font-bold text-slate-900 dark:text-white">
          {{ summaryStats.count }} ta
        </span>
      </div>

      <div class="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <span class="block text-xs text-slate-500 dark:text-slate-400">O‘rtacha ball</span>
        <span class="mt-1 block text-2xl font-bold text-slate-900 dark:text-white">
          {{ summaryStats.avgScore }}
          <span class="text-sm font-medium text-emerald-600 dark:text-emerald-400">
            ({{ summaryStats.avgPct }}%)
          </span>
        </span>
      </div>

      <div class="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <span class="block text-xs text-slate-500 dark:text-slate-400">Eng yuqori ko‘rsatkich</span>
        <span class="mt-1 block text-2xl font-bold text-emerald-600 dark:text-emerald-400">
          {{ summaryStats.bestPct }}%
        </span>
      </div>

      <div class="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <span class="block text-xs text-slate-500 dark:text-slate-400">Eng qiyin savol</span>
        <span class="mt-1 block text-2xl font-bold text-rose-600 dark:text-rose-400">
          <template v-if="hardestQuestion">
            {{ hardestQuestion.questionNumber }}-savol
            <span class="text-sm font-medium">({{ hardestQuestion.errorPct }}% xato)</span>
          </template>
          <template v-else>—</template>
        </span>
      </div>
    </section>

    <!-- Bo‘sh holat -->
    <section
      v-if="testResults.length === 0"
      class="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center dark:border-slate-800 dark:bg-slate-900"
    >
      <BarChart3 class="mx-auto h-10 w-10 text-slate-400" />
      <h2 class="mt-3 text-base font-semibold text-slate-900 dark:text-white">
        Ushbu test uchun hali natijalar yo‘q
      </h2>
      <p class="mx-auto mt-1 max-w-md text-sm text-slate-500 dark:text-slate-400">
        Kamera yoki rasm yuklash orqali javoblar varaqalarini skanerlang va natijalarni shu yerda tahlil qiling.
      </p>
      <button
        type="button"
        @click="emit('open-scanner')"
        class="mt-5 inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-500"
      >
        <ScanLine class="h-4 w-4" />
        <span>Skanerni ochish</span>
      </button>
    </section>

    <template v-else>
      <!-- O‘quvchilar natijalari jadvali -->
      <section
        class="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-5"
      >
        <div class="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 class="text-base font-semibold text-slate-900 dark:text-white">
            O‘quvchilar natijalari ({{ filteredResults.length }})
          </h2>

          <div class="flex flex-wrap items-center gap-2">
            <div class="relative flex-1 sm:w-56 sm:flex-none">
              <Search class="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                v-model="searchQuery"
                type="text"
                placeholder="Ism yoki ID..."
                class="w-full rounded-xl border border-slate-200 bg-slate-50 py-1.5 pr-3 pl-9 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-emerald-500 focus:bg-white focus:ring-2 focus:ring-emerald-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder:text-slate-500 dark:focus:border-emerald-400 dark:focus:bg-slate-900"
              />
            </div>

            <select
              v-model="sortBy"
              class="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm text-slate-800 outline-none transition focus:border-emerald-500 focus:bg-white focus:ring-2 focus:ring-emerald-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:focus:border-emerald-400 dark:focus:bg-slate-900"
            >
              <option value="newest">Yangi skanerlangan</option>
              <option value="scoreDesc">Eng yuqori ball</option>
              <option value="scoreAsc">Eng past ball</option>
            </select>
          </div>
        </div>

        <div class="overflow-x-auto">
          <table class="w-full min-w-[720px] border-collapse text-left text-sm">
            <thead>
              <tr
                class="border-b border-slate-200 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:text-slate-400"
              >
                <th class="py-2.5 pr-3">№</th>
                <th class="py-2.5 pr-3">ID kod</th>
                <th class="py-2.5 pr-3">O‘quvchi F.I.Sh.</th>
                <th class="py-2.5 px-2 text-center text-emerald-700 dark:text-emerald-400">To‘g‘ri</th>
                <th class="py-2.5 px-2 text-center text-rose-700 dark:text-rose-400">Xato</th>
                <th class="py-2.5 px-2 text-center">Bo‘sh</th>
                <th class="py-2.5 px-3 text-right">Ball</th>
                <th class="py-2.5 px-3 text-right">Foiz</th>
                <th class="py-2.5 px-3">Vaqt</th>
                <th class="py-2.5 pl-2 text-right">Amallar</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100 dark:divide-slate-800">
              <template v-for="(res, rowIdx) in filteredResults" :key="res.id">
                <tr class="transition hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                  <td class="py-2.5 pr-3 font-mono text-xs text-slate-500 dark:text-slate-400">
                    {{ rowIdx + 1 }}
                  </td>
                  <td class="py-2.5 pr-3">
                    <span
                      class="rounded-lg bg-slate-100 px-2 py-0.5 font-mono text-xs font-bold text-slate-800 dark:bg-slate-800 dark:text-emerald-400"
                    >
                      {{ res.studentCode }}
                    </span>
                  </td>
                  <td class="py-2.5 pr-3 font-semibold text-slate-900 dark:text-white">
                    {{ res.studentName }}
                  </td>
                  <td class="py-2.5 px-2 text-center">
                    <span
                      class="rounded-md bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                    >
                      {{ res.correctCount }}
                    </span>
                  </td>
                  <td class="py-2.5 px-2 text-center">
                    <span
                      class="rounded-md bg-rose-50 px-2 py-0.5 text-xs font-semibold text-rose-700 dark:bg-rose-950/60 dark:text-rose-300"
                    >
                      {{ res.wrongCount }}
                    </span>
                  </td>
                  <td class="py-2.5 px-2 text-center text-xs font-medium text-slate-600 dark:text-slate-300">
                    {{ res.blankCount }}
                  </td>
                  <td class="py-2.5 px-3 text-right font-bold text-slate-900 dark:text-white">
                    {{ res.score }}
                  </td>
                  <td class="py-2.5 px-3 text-right font-semibold text-emerald-600 dark:text-emerald-400">
                    {{ formatPercentage(res.score) }}%
                  </td>
                  <td class="py-2.5 px-3 text-xs text-slate-500 dark:text-slate-400">
                    {{ formatDateTime(res.scannedAt) }}
                  </td>
                  <td class="py-2.5 pl-2 text-right">
                    <div class="inline-flex items-center gap-1">
                      <button
                        type="button"
                        @click="expandedResultId = expandedResultId === res.id ? null : res.id"
                        class="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                        title="Javoblarni ko‘rish"
                      >
                        <ChevronUp v-if="expandedResultId === res.id" class="h-4 w-4" />
                        <ChevronDown v-else class="h-4 w-4" />
                      </button>

                      <button
                        type="button"
                        @click="deleteResult(res.id)"
                        class="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
                        title="Natijani o‘chirish"
                      >
                        <Trash2 class="h-4 w-4" />
                      </button>
                    </div>
                  </td>
                </tr>

                <!-- Kengaytirilgan javoblar tahlili -->
                <tr v-if="expandedResultId === res.id && selectedTest">
                  <td colspan="10" class="bg-slate-50/70 p-3 dark:bg-slate-800/40">
                    <div class="grid grid-cols-5 gap-1.5 sm:grid-cols-10">
                      <div
                        v-for="(ans, idx) in res.studentAnswers.slice(0, selectedTest.questionCount)"
                        :key="`${res.id}-q-${idx}`"
                        :class="[
                          'rounded-lg px-2 py-1 text-center text-[11px] font-medium',
                          ans === selectedTest.answerKey[idx]
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                            : ans === 'BLANK'
                              ? 'bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300'
                              : 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300',
                        ]"
                      >
                        <span class="block text-[10px] opacity-75">{{ idx + 1 }}.</span>
                        <span class="font-bold">
                          {{ ans === 'BLANK' ? '—' : ans === 'MULTI' ? '2+' : ans }}
                        </span>
                        <span
                          v-if="ans !== selectedTest.answerKey[idx]"
                          class="block text-[9px] text-blue-700 dark:text-blue-300"
                        >
                          ({{ selectedTest.answerKey[idx] }})
                        </span>
                      </div>
                    </div>
                  </td>
                </tr>
              </template>
            </tbody>
          </table>
        </div>
      </section>

      <!-- Har bir savol bo‘yicha statistika -->
      <section
        class="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-5"
      >
        <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 class="text-base font-semibold text-slate-900 dark:text-white">
              Savollar bo‘yicha statistika
            </h2>
            <p class="text-xs text-slate-500 dark:text-slate-400">
              Qaysi savollarda o‘quvchilar eng ko‘p xato qilganini aniqlang.
            </p>
          </div>

          <div
            class="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1 text-xs dark:border-slate-800 dark:bg-slate-800"
          >
            <button
              type="button"
              @click="questionSort = 'number'"
              :class="[
                'rounded-lg px-3 py-1 font-medium transition',
                questionSort === 'number'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                  : 'text-slate-600 dark:text-slate-300',
              ]"
            >
              Tartib bo‘yicha (1–{{ selectedTest?.questionCount }})
            </button>
            <button
              type="button"
              @click="questionSort = 'hardest'"
              :class="[
                'rounded-lg px-3 py-1 font-medium transition',
                questionSort === 'hardest'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                  : 'text-slate-600 dark:text-slate-300',
              ]"
            >
              Eng ko‘p xato qilinganlar
            </button>
          </div>
        </div>

        <div class="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div
            v-for="q in questionAnalytics"
            :key="`stat-q-${q.questionNumber}`"
            class="rounded-xl border border-slate-100 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40"
          >
            <div class="flex items-center justify-between text-xs">
              <div class="flex items-center gap-2">
                <span class="font-mono text-sm font-bold text-slate-900 dark:text-white">
                  {{ q.questionNumber }}-savol
                </span>
                <span class="rounded-md bg-blue-50 px-1.5 py-0.5 font-semibold text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                  Kalit: {{ q.correctKey }}
                </span>
              </div>
              <div class="flex items-center gap-2 font-medium">
                <span class="text-emerald-600 dark:text-emerald-400">
                  To‘g‘ri: {{ q.correctPct }}%
                </span>
                <span class="text-rose-600 dark:text-rose-400">
                  Xato/bo‘sh: {{ q.errorPct }}%
                </span>
              </div>
            </div>

            <div class="mt-2 h-2 w-full overflow-hidden rounded-full bg-rose-200 dark:bg-rose-950">
              <div
                class="h-full bg-emerald-500 transition-all"
                :style="{ width: `${q.correctPct}%` }"
              />
            </div>

            <div class="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
              <span
                v-for="opt in getOptionsForQuestion(q.questionNumber)"
                :key="`opt-${q.questionNumber}-${opt}`"
              >
                {{ opt }}: <strong class="text-slate-700 dark:text-slate-200">{{ q.optionCounts[opt] }}</strong>
              </span>
              <span v-if="q.optionCounts.BLANK > 0">
                Bo‘sh: <strong class="text-slate-700 dark:text-slate-200">{{ q.optionCounts.BLANK }}</strong>
              </span>
              <span v-if="q.optionCounts.MULTI > 0">
                Ko‘p: <strong class="text-slate-700 dark:text-slate-200">{{ q.optionCounts.MULTI }}</strong>
              </span>
            </div>
          </div>
        </div>
      </section>
    </template>
  </div>
</template>
