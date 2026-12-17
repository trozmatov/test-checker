<script setup>
import { computed, ref } from 'vue';
import { Printer, Download, FileDown, Crosshair, Info, Loader2 } from 'lucide-vue-next';
import { jsPDF } from 'jspdf';
import {
  PAPER,
  ANCHOR_RECT,
  ANCHOR_MARKERS,
  STUDENT_ID_CONFIG,
  QUESTION_CONFIG,
  PRINT_STYLE,
  OMR_PARAMS,
  getStudentIdRows,
  getQuestionRows,
} from '@/config/sheetConfig.js';

const todayFormatted = new Intl.DateTimeFormat('uz-UZ', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
}).format(new Date());

const testTitle = ref('Matematika fanidan nazorat ishi');
const className = ref('9-A sinf');
const examDate = ref(todayFormatted);
const institutionName = ref('Ta’lim muassasasi');
const showCalibration = ref(false);
const exportingPdf = ref(false);
const sheetSvgRef = ref(null);

const studentIdRows = getStudentIdRows();
const questionRows = getQuestionRows();

const idBox = computed(() => ({
  x: ANCHOR_RECT.leftMm + STUDENT_ID_CONFIG.box.dx,
  y: ANCHOR_RECT.topMm + STUDENT_ID_CONFIG.box.dy,
  width: STUDENT_ID_CONFIG.box.widthMm,
  height: STUDENT_ID_CONFIG.box.heightMm,
}));

const questionBox = computed(() => ({
  x: ANCHOR_RECT.leftMm + QUESTION_CONFIG.box.dx,
  y: ANCHOR_RECT.topMm + QUESTION_CONFIG.box.dy,
  width: QUESTION_CONFIG.box.widthMm,
  height: QUESTION_CONFIG.box.heightMm,
}));

const idColumnHeaders = computed(() =>
  studentIdRows[0].bubbles.map((b) => ({
    label: b.value,
    xMm: b.xMm,
  }))
);

const questionColumnHeaders = computed(() => [0, 1].map((colIdx) => {
  const firstRowInCol = questionRows.find((r) => r.column === colIdx);
  return {
    column: colIdx,
    labelXMm: firstRowInCol.labelXMm,
    options: firstRowInCol.bubbles.map((b) => ({
      option: b.option,
      xMm: b.xMm,
    })),
  };
}));

const extendedHeader = computed(() => {
  const firstExtRow = questionRows.find((r) => r.isExtended);
  if (!firstExtRow) return null;
  return {
    lineY: ANCHOR_RECT.topMm + QUESTION_CONFIG.extendedSpec.headerLineDy,
    textY: ANCHOR_RECT.topMm + QUESTION_CONFIG.extendedSpec.headerTextDy,
    labelXMm: firstExtRow.labelXMm,
    options: firstExtRow.bubbles.map((b) => ({
      option: b.option,
      xMm: b.xMm,
    })),
  };
});

const groupDividerLines = computed(() => {
  const lines = [];
  for (const row of questionRows) {
    if (
      row.questionNumber % 5 === 0 &&
      row.row < QUESTION_CONFIG.rowsPerColumn - 1 &&
      row.questionNumber < QUESTION_CONFIG.questionCount
    ) {
      const x1 =
        row.column === 0
          ? questionBox.value.x + 3
          : questionBox.value.x + questionBox.value.width / 2 + 4;
      const x2 =
        row.column === 0
          ? questionBox.value.x + questionBox.value.width / 2 - 4
          : questionBox.value.x + questionBox.value.width - 3;
      lines.push({
        id: `div_${row.questionNumber}`,
        x1,
        x2,
        y: row.yMm + QUESTION_CONFIG.rowPitchMm / 2,
      });
    }
  }
  return lines;
});

function handlePrint() {
  window.print();
}

function buildCleanSvgMarkup({ widthAttr, heightAttr }) {
  const svgEl = sheetSvgRef.value;
  if (!svgEl) return null;

  const clone = svgEl.cloneNode(true);
  clone.querySelectorAll('.no-print').forEach((node) => node.remove());
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('width', widthAttr);
  clone.setAttribute('height', heightAttr);
  clone.setAttribute('font-family', 'Inter, Arial, Helvetica, sans-serif');

  const serializer = new XMLSerializer();
  return `<?xml version="1.0" encoding="UTF-8"?>\n${serializer.serializeToString(clone)}`;
}

function handleDownloadSvg() {
  const svgContent = buildCleanSvgMarkup({
    widthAttr: `${PAPER.widthMm}mm`,
    heightAttr: `${PAPER.heightMm}mm`,
  });
  if (!svgContent) return;

  const blob = new Blob([svgContent], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);

  const link = document.createElement('a');
  link.href = url;
  link.download = 'omr-javoblar-varaqasi.svg';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

async function handleDownloadPdf() {
  if (exportingPdf.value) return;
  const svgContent = buildCleanSvgMarkup({
    widthAttr: '2480',
    heightAttr: '3508',
  });
  if (!svgContent) return;

  exportingPdf.value = true;
  const blob = new Blob([svgContent], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);

  try {
    const img = await new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('SVG tasvirini PDF uchun tayyorlab bo‘lmadi.'));
      image.src = url;
    });

    const canvas = document.createElement('canvas');
    canvas.width = 2480;
    canvas.height = 3508;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    const pngDataUrl = canvas.toDataURL('image/png');
    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
      compress: true,
    });
    pdf.addImage(pngDataUrl, 'PNG', 0, 0, PAPER.widthMm, PAPER.heightMm);
    pdf.save('omr-javoblar-varaqasi.pdf');
  } finally {
    URL.revokeObjectURL(url);
    exportingPdf.value = false;
  }
}
</script>

<template>
  <div class="print-container mx-auto max-w-6xl space-y-5 px-4 py-5 pb-24 sm:px-6 lg:pb-8">
    <!-- Boshqaruv paneli (chop etishda yashirinadi) -->
    <section
      class="no-print rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-5"
    >
      <div class="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <h1 class="text-lg font-semibold tracking-tight text-slate-900 dark:text-white sm:text-xl">
            A4 Javoblar varaqasi generatori
          </h1>
          <p class="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {{ QUESTION_CONFIG.questionCount }} ta savol (1–32: A–D, 33–35: A–F) va 4 xonali o‘quvchi ID raqami uchun chop etish shabloni.
          </p>
        </div>

        <div class="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            @click="showCalibration = !showCalibration"
            :class="[
              'inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-medium transition',
              showCalibration
                ? 'border-sky-500 bg-sky-50 text-sky-700 dark:border-sky-400/50 dark:bg-sky-950/60 dark:text-sky-300'
                : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700',
            ]"
          >
            <Crosshair class="h-4 w-4" />
            <span>Kalibrlash qatlami</span>
          </button>

          <button
            type="button"
            @click="handleDownloadSvg"
            class="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <Download class="h-4 w-4" />
            <span>SVG</span>
          </button>

          <button
            type="button"
            :disabled="exportingPdf"
            @click="handleDownloadPdf"
            class="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-3.5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800 disabled:opacity-50 dark:bg-slate-700 dark:hover:bg-slate-600"
          >
            <Loader2 v-if="exportingPdf" class="h-4 w-4 animate-spin" />
            <FileDown v-else class="h-4 w-4" />
            <span>{{ exportingPdf ? 'Tayyorlanmoqda...' : 'PDF yuklab olish' }}</span>
          </button>

          <button
            type="button"
            @click="handlePrint"
            class="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-500 active:scale-[0.99]"
          >
            <Printer class="h-4 w-4" />
            <span>A4 Chop etish</span>
          </button>
        </div>
      </div>

      <!-- Sarlavha maydonlari -->
      <div class="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label class="block">
          <span class="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
            Test nomi
          </span>
          <input
            v-model="testTitle"
            type="text"
            maxlength="60"
            placeholder="Masalan: Matematika 1-nazorat"
            class="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-emerald-500 focus:bg-white focus:ring-2 focus:ring-emerald-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-emerald-400 dark:focus:bg-slate-900"
          />
        </label>

        <label class="block">
          <span class="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
            Sinf / Guruh
          </span>
          <input
            v-model="className"
            type="text"
            maxlength="30"
            placeholder="Masalan: 9-A sinf"
            class="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-emerald-500 focus:bg-white focus:ring-2 focus:ring-emerald-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-emerald-400 dark:focus:bg-slate-900"
          />
        </label>

        <label class="block">
          <span class="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
            Sana
          </span>
          <input
            v-model="examDate"
            type="text"
            maxlength="24"
            class="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-emerald-500 focus:bg-white focus:ring-2 focus:ring-emerald-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-emerald-400 dark:focus:bg-slate-900"
          />
        </label>

        <label class="block">
          <span class="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
            Muassasa nomi
          </span>
          <input
            v-model="institutionName"
            type="text"
            maxlength="40"
            placeholder="Maktab yoki o‘quv markazi"
            class="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-emerald-500 focus:bg-white focus:ring-2 focus:ring-emerald-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-emerald-400 dark:focus:bg-slate-900"
          />
        </label>
      </div>

      <!-- Chop etish bo‘yicha eslatma -->
      <div
        class="mt-4 flex items-start gap-2.5 rounded-xl border border-amber-200/80 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/30 dark:text-amber-200"
      >
        <Info class="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
        <p>
          <strong>Chop etish tavsiyasi:</strong> Printer oynasida qog‘oz formatini
          <strong>A4</strong>, chetlarni (Margins) <strong>Yo‘q (None)</strong> va masshtabni
          <strong>100% (Haqiqiy o‘lcham / Actual size)</strong> qilib belgilang. 4 ta qora burchak
          kvadrati kesilib qolmasligi shart.
        </p>
      </div>
    </section>

    <!-- A4 varaq oldindan ko‘rish va chop etish hududi -->
    <div class="flex justify-center">
      <div
        class="print-sheet-wrapper w-full max-w-[210mm] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-800"
      >
        <svg
          ref="sheetSvgRef"
          class="print-sheet-svg block h-auto w-full select-none"
          :viewBox="`0 0 ${PAPER.widthMm} ${PAPER.heightMm}`"
          role="img"
          aria-label="A4 formatdagi OMR javoblar varaqasi"
        >
          <!-- Oq A4 fon -->
          <rect x="0" y="0" :width="PAPER.widthMm" :height="PAPER.heightMm" fill="#ffffff" />

          <!-- YUQORI SARLAVHA HUDUDI (Y: 11..43 mm, top marker 51 mm dan kamida 8 mm uzoqda) -->
          <g>
            <text
              x="15"
              y="16.5"
              font-size="5.6"
              font-weight="700"
              letter-spacing="0.3"
              :fill="PRINT_STYLE.textPrimaryColor"
            >
              OMR JAVOBLAR VARAQASI
            </text>

            <text
              x="15"
              y="22.2"
              font-size="3.6"
              font-weight="600"
              :fill="PRINT_STYLE.textPrimaryColor"
            >
              {{ testTitle || 'Nazorat ishi' }}
            </text>

            <text x="15" y="26.8" font-size="2.9" :fill="PRINT_STYLE.textMutedColor">
              {{ [institutionName, className, examDate].filter(Boolean).join('  •  ') }}
            </text>

            <!-- O‘quvchi ma’lumotlari yozish chiziqlari -->
            <text x="15" y="34.5" font-size="3.1" font-weight="500" :fill="PRINT_STYLE.textPrimaryColor">
              O‘quvchi F.I.Sh.:
            </text>
            <line
              x1="44"
              y1="35"
              x2="132"
              y2="35"
              stroke="#64748b"
              stroke-width="0.3"
            />

            <text x="15" y="41.2" font-size="3.1" font-weight="500" :fill="PRINT_STYLE.textPrimaryColor">
              Guruh / Sinf:
            </text>
            <line
              x1="37"
              y1="41.7"
              x2="86"
              y2="41.7"
              stroke="#64748b"
              stroke-width="0.3"
            />

            <text x="90" y="41.2" font-size="3.1" font-weight="500" :fill="PRINT_STYLE.textPrimaryColor">
              Imzo:
            </text>
            <line
              x1="100"
              y1="41.7"
              x2="132"
              y2="41.7"
              stroke="#64748b"
              stroke-width="0.3"
            />

            <!-- Bo‘yash qoidasi bloki -->
            <rect
              x="137"
              y="12"
              width="58"
              height="30.5"
              rx="2"
              fill="#f8fafc"
              :stroke="PRINT_STYLE.frameStrokeColor"
              stroke-width="0.35"
            />
            <text
              x="166"
              y="17"
              text-anchor="middle"
              font-size="2.8"
              font-weight="700"
              :fill="PRINT_STYLE.textPrimaryColor"
            >
              BO‘YASH QOIDASI
            </text>
            <line x1="140" y1="19" x2="192" y2="19" :stroke="PRINT_STYLE.guideLineColor" stroke-width="0.3" />

            <!-- To‘g‘ri misol -->
            <circle cx="145.5" cy="25" r="2.4" fill="#0f172a" />
            <text x="151" y="25.9" font-size="2.6" font-weight="600" fill="#0f172a">
              To‘g‘ri (to‘liq bo‘yang)
            </text>

            <!-- Noto‘g‘ri misollar -->
            <circle
              cx="143"
              cy="34.5"
              r="2.2"
              fill="#ffffff"
              :stroke="PRINT_STYLE.bubbleStrokeColor"
              stroke-width="0.3"
            />
            <path
              d="M141.9 34.6 L142.8 35.6 L144.3 33.4"
              fill="none"
              stroke="#0f172a"
              stroke-width="0.45"
            />

            <circle
              cx="149.2"
              cy="34.5"
              r="2.2"
              fill="#ffffff"
              :stroke="PRINT_STYLE.bubbleStrokeColor"
              stroke-width="0.3"
            />
            <path
              d="M148 33.3 L150.4 35.7 M150.4 33.3 L148 35.7"
              fill="none"
              stroke="#0f172a"
              stroke-width="0.45"
            />

            <circle
              cx="155.4"
              cy="34.5"
              r="2.2"
              fill="#ffffff"
              :stroke="PRINT_STYLE.bubbleStrokeColor"
              stroke-width="0.3"
            />
            <circle cx="155.4" cy="34.5" r="0.9" fill="#0f172a" />

            <text x="160" y="35.4" font-size="2.5" :fill="PRINT_STYLE.textMutedColor">
              Noto‘g‘ri
            </text>
          </g>

          <!-- 4 TA BURCHAK TAYANCH MARKERLARI (10 x 10 mm qalin qora kvadrat) -->
          <g>
            <rect
              v-for="marker in ANCHOR_MARKERS"
              :key="marker.id"
              :x="marker.rectXMm"
              :y="marker.rectYMm"
              :width="marker.sizeMm"
              :height="marker.sizeMm"
              :fill="PRINT_STYLE.anchorFillColor"
            />
          </g>

          <!-- O‘QUVCHI 4 XONALI ID RAQAMI HUDUDI -->
          <g>
            <rect
              :x="idBox.x"
              :y="idBox.y"
              :width="idBox.width"
              :height="idBox.height"
              rx="2.2"
              fill="#ffffff"
              :stroke="PRINT_STYLE.frameStrokeColor"
              stroke-width="0.35"
            />

            <text
              :x="studentIdRows[0].labelXMm"
              :y="idBox.y + 3.6"
              text-anchor="end"
              font-size="2.1"
              font-weight="700"
              :fill="PRINT_STYLE.textPrimaryColor"
            >
              O‘QUVCHI ID
            </text>
            <text
              :x="studentIdRows[0].labelXMm"
              :y="idBox.y + 6.2"
              text-anchor="end"
              font-size="1.95"
              font-weight="500"
              :fill="PRINT_STYLE.textMutedColor"
            >
              (4 xonali)
            </text>

            <text
              :x="studentIdRows[0].writeBoxXMm"
              :y="idBox.y + 5.2"
              text-anchor="middle"
              font-size="2.2"
              font-weight="600"
              :fill="PRINT_STYLE.textMutedColor"
            >
              Yozing
            </text>

            <!-- Ustun raqamlari (0..9) -->
            <text
              v-for="col in idColumnHeaders"
              :key="`id-head-${col.label}`"
              :x="col.xMm"
              :y="idBox.y + 5.3"
              text-anchor="middle"
              font-size="2.7"
              font-weight="600"
              :fill="PRINT_STYLE.textMutedColor"
            >
              {{ col.label }}
            </text>

            <line
              :x1="idBox.x + 3"
              :y1="idBox.y + 7.6"
              :x2="idBox.x + idBox.width - 3"
              :y2="idBox.y + 7.6"
              :stroke="PRINT_STYLE.guideLineColor"
              stroke-width="0.3"
            />

            <!-- 4 ta ID qatori -->
            <g v-for="row in studentIdRows" :key="`id-row-${row.digitIndex}`">
              <text
                :x="row.labelXMm"
                :y="row.yMm + 0.95"
                text-anchor="end"
                font-size="2.6"
                font-weight="500"
                :fill="PRINT_STYLE.textMutedColor"
              >
                {{ row.label }}
              </text>

              <!-- Qo‘lda raqam yozish katakchasi -->
              <rect
                :x="row.writeBoxXMm - STUDENT_ID_CONFIG.writeBoxSizeMm / 2"
                :y="row.yMm - STUDENT_ID_CONFIG.writeBoxSizeMm / 2"
                :width="STUDENT_ID_CONFIG.writeBoxSizeMm"
                :height="STUDENT_ID_CONFIG.writeBoxSizeMm"
                rx="0.9"
                fill="#ffffff"
                :stroke="PRINT_STYLE.bubbleStrokeColor"
                stroke-width="0.35"
              />

              <!-- 0..9 doirachalari -->
              <g v-for="bubble in row.bubbles" :key="bubble.id">
                <circle
                  :cx="bubble.xMm"
                  :cy="bubble.yMm"
                  :r="STUDENT_ID_CONFIG.radiusMm"
                  fill="#ffffff"
                  :stroke="PRINT_STYLE.bubbleStrokeColor"
                  :stroke-width="PRINT_STYLE.bubbleStrokeWidthMm"
                />
                <text
                  :x="bubble.xMm"
                  :y="bubble.yMm + 0.9"
                  text-anchor="middle"
                  font-size="2.4"
                  font-weight="500"
                  :fill="PRINT_STYLE.bubbleLabelColor"
                >
                  {{ bubble.value }}
                </text>
              </g>
            </g>
          </g>

          <!-- 35 TA SAVOLDAN IBORAT JAVOBLAR JADVALI (2 ustun: 1–18 va 19–35) -->
          <g>
            <rect
              :x="questionBox.x"
              :y="questionBox.y"
              :width="questionBox.width"
              :height="questionBox.height"
              rx="2.2"
              fill="#ffffff"
              :stroke="PRINT_STYLE.frameStrokeColor"
              stroke-width="0.35"
            />

            <!-- Ustun sarlavhalari (№ A B C D) -->
            <g v-for="head in questionColumnHeaders" :key="`q-head-${head.column}`">
              <text
                :x="head.labelXMm"
                :y="questionBox.y + 5.8"
                text-anchor="end"
                font-size="2.85"
                font-weight="700"
                :fill="PRINT_STYLE.textPrimaryColor"
              >
                №
              </text>
              <text
                v-for="opt in head.options"
                :key="`q-head-${head.column}-${opt.option}`"
                :x="opt.xMm"
                :y="questionBox.y + 5.8"
                text-anchor="middle"
                font-size="2.95"
                font-weight="700"
                :fill="PRINT_STYLE.textPrimaryColor"
              >
                {{ opt.option }}
              </text>
            </g>

            <line
              :x1="questionBox.x + 3"
              :y1="questionBox.y + 8.0"
              :x2="questionBox.x + questionBox.width - 3"
              :y2="questionBox.y + 8.0"
              :stroke="PRINT_STYLE.guideLineColor"
              stroke-width="0.35"
            />

            <!-- Markaziy ajratuvchi chiziq -->
            <line
              :x1="questionBox.x + questionBox.width / 2"
              :y1="questionBox.y + 3.5"
              :x2="questionBox.x + questionBox.width / 2"
              :y2="questionBox.y + questionBox.height - 3.5"
              :stroke="PRINT_STYLE.guideLineColor"
              stroke-width="0.35"
            />

            <!-- Har 5 ta savoldan keyingi yengil ajratish chiziqlari -->
            <line
              v-for="line in groupDividerLines"
              :key="line.id"
              :x1="line.x1"
              :y1="line.y"
              :x2="line.x2"
              :y2="line.y"
              :stroke="PRINT_STYLE.guideLineColor"
              stroke-width="0.25"
              stroke-dasharray="1.2 1.2"
            />

            <!-- 33–35-savollar (A–F) uchun ichki bo‘lim sarlavhasi -->
            <g v-if="extendedHeader">
              <line
                :x1="questionBox.x + questionBox.width / 2 + 3"
                :y1="extendedHeader.lineY"
                :x2="questionBox.x + questionBox.width - 3"
                :y2="extendedHeader.lineY"
                :stroke="PRINT_STYLE.guideLineColor"
                stroke-width="0.35"
              />
              <text
                :x="extendedHeader.labelXMm"
                :y="extendedHeader.textY"
                text-anchor="end"
                font-size="2.7"
                font-weight="700"
                :fill="PRINT_STYLE.textPrimaryColor"
              >
                №
              </text>
              <text
                v-for="opt in extendedHeader.options"
                :key="`ext-head-${opt.option}`"
                :x="opt.xMm"
                :y="extendedHeader.textY"
                text-anchor="middle"
                font-size="2.75"
                font-weight="700"
                :fill="PRINT_STYLE.textPrimaryColor"
              >
                {{ opt.option }}
              </text>
            </g>

            <!-- 35 ta savol qatori -->
            <g v-for="row in questionRows" :key="`q-row-${row.questionNumber}`">
              <text
                :x="row.labelXMm"
                :y="row.yMm + 0.95"
                text-anchor="end"
                font-size="2.75"
                font-weight="600"
                :fill="PRINT_STYLE.textPrimaryColor"
              >
                {{ row.questionNumber }}.
              </text>

              <g v-for="bubble in row.bubbles" :key="bubble.id">
                <circle
                  :cx="bubble.xMm"
                  :cy="bubble.yMm"
                  :r="QUESTION_CONFIG.radiusMm"
                  fill="#ffffff"
                  :stroke="PRINT_STYLE.bubbleStrokeColor"
                  :stroke-width="PRINT_STYLE.bubbleStrokeWidthMm"
                />
                <text
                  :x="bubble.xMm"
                  :y="bubble.yMm + 0.85"
                  text-anchor="middle"
                  font-size="2.35"
                  font-weight="500"
                  :fill="PRINT_STYLE.bubbleLabelColor"
                >
                  {{ bubble.option }}
                </text>
              </g>
            </g>
          </g>

          <!-- PASTKI METAMA’LUMOT (Y: 290 mm, pastki marker 281 mm dan 9 mm pastda) -->
          <text
            x="105"
            y="290"
            text-anchor="middle"
            font-size="2.5"
            :fill="PRINT_STYLE.textMutedColor"
          >
            OMR-{{ QUESTION_CONFIG.questionCount }} v1.0 • 170×220 mm kalibrlangan shablon • Qora burchak belgilarini buklamang va ustiga yozmang
          </text>

          <!-- EKRANDAGI KALIBRLASH QATLAMI (chop etishda chiqmaydi) -->
          <g v-if="showCalibration" class="no-print">
            <!-- Normallashtirilgan (0.0..1.0) chegaraviy to‘rtburchak -->
            <rect
              :x="ANCHOR_RECT.leftMm"
              :y="ANCHOR_RECT.topMm"
              :width="ANCHOR_RECT.widthMm"
              :height="ANCHOR_RECT.heightMm"
              fill="none"
              stroke="#0ea5e9"
              stroke-width="0.4"
              stroke-dasharray="2 1.5"
            />

            <!-- Burchak markazlaridagi nishonlar va koordinatalar -->
            <g v-for="marker in ANCHOR_MARKERS" :key="`cal-${marker.id}`">
              <line
                :x1="marker.centerXMm - 3"
                :y1="marker.centerYMm"
                :x2="marker.centerXMm + 3"
                :y2="marker.centerYMm"
                stroke="#ef4444"
                stroke-width="0.4"
              />
              <line
                :x1="marker.centerXMm"
                :y1="marker.centerYMm - 3"
                :x2="marker.centerXMm"
                :y2="marker.centerYMm + 3"
                stroke="#ef4444"
                stroke-width="0.4"
              />
              <text
                :x="marker.nx === 0 ? marker.centerXMm + 7 : marker.centerXMm - 7"
                :y="marker.ny === 0 ? marker.centerYMm - 1.5 : marker.centerYMm + 3.5"
                :text-anchor="marker.nx === 0 ? 'start' : 'end'"
                font-size="2.6"
                font-weight="700"
                fill="#0284c7"
              >
                {{ marker.id }} ({{ marker.nx }}.0, {{ marker.ny }}.0)
              </text>
            </g>

            <!-- Namuna olish (sampling) doirasi ko‘rsatkichi (1-ID va 1-savol qatorida) -->
            <circle
              v-for="b in studentIdRows[0].bubbles"
              :key="`cal-id-${b.id}`"
              :cx="b.xMm"
              :cy="b.yMm"
              :r="STUDENT_ID_CONFIG.radiusMm * OMR_PARAMS.samplingRadiusFactor"
              fill="none"
              stroke="#0ea5e9"
              stroke-width="0.25"
              stroke-dasharray="0.6 0.6"
            />
            <circle
              v-for="b in questionRows[0].bubbles"
              :key="`cal-q-${b.id}`"
              :cx="b.xMm"
              :cy="b.yMm"
              :r="QUESTION_CONFIG.radiusMm * OMR_PARAMS.samplingRadiusFactor"
              fill="none"
              stroke="#0ea5e9"
              stroke-width="0.25"
              stroke-dasharray="0.6 0.6"
            />
          </g>
        </svg>
      </div>
    </div>
  </div>
</template>
