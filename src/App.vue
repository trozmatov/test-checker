<script setup>
import { computed, onMounted, ref, watch } from 'vue';
import {
  FileSpreadsheet,
  ScanLine,
  ClipboardCheck,
  BarChart3,
  Sun,
  Moon,
  Database,
  HardDrive,
  RefreshCw,
  AlertTriangle,
} from 'lucide-vue-next';
import AnswerSheetPrint from '@/components/AnswerSheetPrint.vue';
import ScannerView from '@/components/ScannerView.vue';
import TestsManager from '@/components/TestsManager.vue';
import ResultsDashboard from '@/components/ResultsDashboard.vue';
import { useTheme } from '@/composables/useTheme.js';
import { useOmrStore } from '@/composables/useOmrStore.js';

const { isDark, toggleTheme } = useTheme();
const {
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
} = useOmrStore();

const activeTab = ref('sheet');
const showStorageMenu = ref(false);
const showVolumeWarning = computed(
  () =>
    storageMode.value === 'sqlite' &&
    Boolean(serverHealth.value?.isRailway) &&
    serverHealth.value?.persistentVolume === false
);

const navItems = [
  { id: 'sheet', label: 'Varaqalar', icon: FileSpreadsheet },
  { id: 'scanner', label: 'Skaner', icon: ScanLine },
  { id: 'tests', label: 'Testlar', icon: ClipboardCheck },
  { id: 'results', label: 'Natijalar', icon: BarChart3 },
];

onMounted(() => {
  initStore();
});

watch(activeTab, (tab) => {
  if (tab === 'scanner' || tab === 'tests' || tab === 'results') {
    refreshFromServer();
  }
});
</script>

<template>
  <div class="min-h-screen bg-slate-50 text-slate-900 transition-colors dark:bg-slate-950 dark:text-slate-100">
    <!-- Yuqori navigatsiya paneli -->
    <header
      class="no-print sticky top-0 z-30 border-b border-slate-200/80 bg-white/85 backdrop-blur-md dark:border-slate-800/80 dark:bg-slate-950/85"
    >
      <div class="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
        <div class="flex items-center gap-2.5">
          <div
            class="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-emerald-400 shadow-sm dark:bg-emerald-500/15 dark:text-emerald-400"
          >
            <ScanLine class="h-5 w-5" />
          </div>
          <div>
            <span class="block text-sm font-bold tracking-tight text-slate-900 dark:text-white">
              OMR Tekshiruvchi
            </span>
            <span class="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
              ZipGrade uslubidagi PWA tizim
            </span>
          </div>
        </div>

        <!-- Desktop menyu -->
        <nav class="hidden items-center gap-1.5 md:flex" aria-label="Asosiy bo‘limlar">
          <button
            v-for="item in navItems"
            :key="item.id"
            type="button"
            @click="activeTab = item.id"
            :class="[
              'inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-medium transition',
              activeTab === item.id
                ? 'bg-slate-900 text-white shadow-sm dark:bg-emerald-600 dark:text-white'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/80 dark:hover:text-white',
            ]"
          >
            <component :is="item.icon" class="h-4 w-4" />
            <span>{{ item.label }}</span>
          </button>
        </nav>

        <!-- Baza holati va mavzu almashtirgich -->
        <div class="relative flex items-center gap-2">
          <button
            type="button"
            @click="showStorageMenu = !showStorageMenu"
            :class="[
              'inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition',
              storageMode === 'sqlite'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800/60 dark:bg-emerald-950/50 dark:text-emerald-300'
                : 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-300',
            ]"
            title="Ma’lumotlar bazasi holati"
          >
            <Database v-if="storageMode === 'sqlite'" class="h-3.5 w-3.5" />
            <HardDrive v-else class="h-3.5 w-3.5" />
            <span>{{ storageMode === 'sqlite' ? 'SQLite' : 'Lokal' }}</span>
            <span
              v-if="pendingCount > 0"
              class="rounded-full bg-amber-500 px-1.5 text-[10px] font-bold text-white"
            >
              {{ pendingCount }}
            </span>
          </button>

          <!-- Baza rejimi menyusi -->
          <div
            v-if="showStorageMenu"
            class="absolute right-0 top-11 z-40 w-72 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div class="flex items-center justify-between">
              <span class="text-xs font-semibold text-slate-900 dark:text-white">
                Saqlash rejimi
              </span>
              <button
                type="button"
                @click="showStorageMenu = false"
                class="text-xs text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                Yopish
              </button>
            </div>
            <p class="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              {{
                storageMode === 'sqlite'
                  ? 'Railway SQLite serveriga ulangan. Oflayn nusxa ham saqlanmoqda.'
                  : lastSyncError || 'Oflayn localStorage rejimi faol.'
              }}
            </p>
            <div
              v-if="storageMode === 'sqlite' && serverHealth"
              :class="[
                'mt-2 rounded-lg border px-2 py-1.5 text-[11px] font-medium',
                serverHealth.persistentVolume
                  ? 'border-emerald-200 bg-emerald-50/70 text-emerald-800 dark:border-emerald-800/50 dark:bg-emerald-950/35 dark:text-emerald-300'
                  : 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-800/50 dark:bg-amber-950/35 dark:text-amber-200',
              ]"
            >
              {{
                serverHealth.persistentVolume
                  ? `Doimiy disk (Volume): ${serverHealth.dbPath}`
                  : `Vaqtinchalik disk: ${serverHealth.dbPath} (Volume ulanmagan!)`
              }}
            </div>

            <div class="mt-3 grid grid-cols-2 gap-1.5">
              <button
                type="button"
                @click="setStoragePreference('auto'); showStorageMenu = false"
                :class="[
                  'rounded-xl border px-2.5 py-1.5 text-xs font-medium transition',
                  storagePreference === 'auto'
                    ? 'border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                    : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300',
                ]"
              >
                Avto (Server)
              </button>
              <button
                type="button"
                @click="setStoragePreference('local'); showStorageMenu = false"
                :class="[
                  'rounded-xl border px-2.5 py-1.5 text-xs font-medium transition',
                  storagePreference === 'local'
                    ? 'border-amber-500 bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300'
                    : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300',
                ]"
              >
                Faqat lokal
              </button>
            </div>

            <button
              v-if="storagePreference !== 'local'"
              type="button"
              :disabled="syncing"
              @click="syncWithServer"
              class="mt-2.5 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-slate-900 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-emerald-600 dark:hover:bg-emerald-500"
            >
              <RefreshCw :class="['h-3.5 w-3.5', syncing ? 'animate-spin' : '']" />
              <span>{{ syncing ? 'Sinxronlanmoqda...' : 'Server bilan sinxronlash' }}</span>
            </button>
          </div>

          <button
            type="button"
            @click="toggleTheme"
            :aria-label="isDark ? 'Yorug‘ rejimga o‘tish' : 'Tungi rejimga o‘tish'"
            class="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Sun v-if="isDark" class="h-4 w-4 text-amber-400" />
            <Moon v-else class="h-4 w-4 text-slate-700" />
          </button>
        </div>
      </div>
    </header>

    <!-- Railway Volume ulanmagan bo‘lsa ogohlantirish -->
    <div
      v-if="showVolumeWarning"
      class="no-print border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-950 dark:border-amber-800/60 dark:bg-amber-950/50 dark:text-amber-100"
    >
      <div class="mx-auto flex max-w-6xl items-start gap-2 sm:items-center">
        <AlertTriangle class="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400 sm:mt-0" />
        <p>
          <strong>Diqqat:</strong> Railway doimiy diski (Volume) ulanmagan! Qayta deploy qilinganda ma’lumotlar o‘chib ketadi. Railway panelida servisga Volume ulang (Mount Path:
          <code class="rounded bg-amber-200/70 px-1 py-0.5 font-mono dark:bg-amber-900/60">/data</code>) va
          <code class="rounded bg-amber-200/70 px-1 py-0.5 font-mono dark:bg-amber-900/60">SQLITE_PATH</code> o‘zgaruvchisi boshqa yo‘lga qaramaganini tekshiring.
        </p>
      </div>
    </div>

    <!-- Asosiy kontent -->
    <main>
      <AnswerSheetPrint v-if="activeTab === 'sheet'" />
      <ScannerView v-else-if="activeTab === 'scanner'" @open-results="activeTab = 'results'" />
      <TestsManager v-else-if="activeTab === 'tests'" @open-scanner="activeTab = 'scanner'" />
      <ResultsDashboard v-else-if="activeTab === 'results'" @open-scanner="activeTab = 'scanner'" />
    </main>

    <!-- Mobil pastki navigatsiya -->
    <nav
      class="no-print fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t border-slate-200 bg-white/95 backdrop-blur-md dark:border-slate-800 dark:bg-slate-950/95 md:hidden"
      aria-label="Mobil menyu"
    >
      <button
        v-for="item in navItems"
        :key="`mob-${item.id}`"
        type="button"
        @click="activeTab = item.id"
        :class="[
          'flex flex-col items-center justify-center gap-1 py-2 text-[11px] font-medium transition',
          activeTab === item.id
            ? 'text-emerald-600 dark:text-emerald-400'
            : 'text-slate-500 dark:text-slate-400',
        ]"
      >
        <component :is="item.icon" class="h-5 w-5" />
        <span>{{ item.label }}</span>
      </button>
    </nav>
  </div>
</template>
