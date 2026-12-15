<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import {
  Camera,
  Upload,
  Flashlight,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  Save,
  RotateCcw,
  Loader2,
  Lock,
  Unlock,
  BarChart3,
  ArrowRight,
} from 'lucide-vue-next';
import { loadOpenCv } from '@/omr/opencvLoader.js';
import {
  StabilityTracker,
  detectAnchorMarkers,
  computeSharpnessScore,
  scanAnswerSheet,
  gradeAnswers,
  drawArOverlay,
  hitTestQuestionBubble,
} from '@/omr/omrEngine.js';
import { createDemoScannedCanvas } from '@/omr/demoSheetGenerator.js';
import { useOmrStore } from '@/composables/useOmrStore.js';
import { QUESTION_CONFIG, OMR_PARAMS } from '@/config/sheetConfig.js';

const emit = defineEmits(['open-results']);

const { tests, activeTestId, activeTest, setActiveTest, saveScanResult, results } = useOmrStore();

const mode = ref('camera'); // 'camera' | 'upload'
const cvReady = ref(false);
const cvLoading = ref(true);
const cvStatus = ref('OpenCV.js (WASM) yuklanmoqda...');
const cvError = ref('');

const videoRef = ref(null);
const overlayCanvasRef = ref(null);
const arCanvasRef = ref(null);
const fileInputRef = ref(null);

const cameraActive = ref(false);
const cameraError = ref('');
const torchSupported = ref(false);
const torchEnabled = ref(false);
const autoCapture = ref(true);
const stabilityState = ref({
  stableCount: 0,
  requiredFrames: OMR_PARAMS.stabilityFrames,
  progress: 0,
  locked: false,
});

const processing = ref(false);
const capturingBurst = ref(false);
const sharpnessHint = ref('');
const scanError = ref('');
const scanResult = ref(null);
const editableStudentCode = ref('');
const editableStudentName = ref('');
const editableAnswers = ref([]);
const selectedQuestion = ref(null);
const isSaved = ref(false);
const lastSavedToast = ref('');
const isDragOver = ref(false);

let cvInstance = null;
let mediaStream = null;
let videoTrack = null;
let rafId = null;
let lastAnalyzeAt = 0;
let analysisCanvas = null;
const stabilityTracker = new StabilityTracker({ requiredFrames: OMR_PARAMS.stabilityFrames });

const currentGrading = computed(() => {
  if (!scanResult.value) return null;
  return gradeAnswers(
    editableAnswers.value,
    activeTest.value.answerKey,
    activeTest.value.pointsPerQuestion
  );
});

const totalWrongWithMulti = computed(() => {
  if (!currentGrading.value) return 0;
  return currentGrading.value.wrongCount + currentGrading.value.multiCount;
});

const activeTestResultsCount = computed(
  () => results.value.filter((r) => r.testId === activeTest.value?.id).length
);

async function initOpenCv() {
  cvLoading.value = true;
  cvError.value = '';
  try {
    cvInstance = await loadOpenCv({
      onStatus: (msg) => {
        cvStatus.value = msg;
      },
    });
    cvReady.value = true;
    cvStatus.value = 'OpenCV.js tayyor';
  } catch (err) {
    cvError.value = err?.message || 'OpenCV.js kutubxonasini yuklab bo‘lmadi.';
  } finally {
    cvLoading.value = false;
  }
}

function stopCamera() {
  if (rafId !== null) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
  stabilityTracker.reset();
  stabilityState.value = {
    stableCount: 0,
    requiredFrames: OMR_PARAMS.stabilityFrames,
    progress: 0,
    locked: false,
  };

  if (videoTrack && torchEnabled.value) {
    videoTrack.applyConstraints({ advanced: [{ torch: false }] }).catch(() => {});
  }
  torchEnabled.value = false;
  torchSupported.value = false;
  videoTrack = null;

  if (mediaStream) {
    mediaStream.getTracks().forEach((track) => track.stop());
    mediaStream = null;
  }
  if (videoRef.value) {
    videoRef.value.srcObject = null;
  }
  cameraActive.value = false;
}

async function startCamera() {
  if (scanResult.value) return;
  cameraError.value = '';
  stopCamera();

  if (!navigator.mediaDevices?.getUserMedia) {
    cameraError.value =
      'Brauzer kameraga kirishni qo‘llab-quvvatlamaydi yoki HTTPS muhitida emas. Rasm yuklash rejimidan foydalaning.';
    return;
  }

  try {
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
        audio: false,
      });
    } catch {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
    }

    mediaStream = stream;
    const [track] = stream.getVideoTracks();
    videoTrack = track || null;

    const capabilities = track?.getCapabilities?.();
    torchSupported.value = Boolean(capabilities && 'torch' in capabilities && capabilities.torch);

    // Uzluksiz avtofokus va yorug‘lik moslashuvini yoqish (qurilma qo‘llab-quvvatlasa)
    if (track?.applyConstraints && capabilities) {
      const advanced = [];
      if (Array.isArray(capabilities.focusMode) && capabilities.focusMode.includes('continuous')) {
        advanced.push({ focusMode: 'continuous' });
      }
      if (
        Array.isArray(capabilities.exposureMode) &&
        capabilities.exposureMode.includes('continuous')
      ) {
        advanced.push({ exposureMode: 'continuous' });
      }
      if (advanced.length > 0) {
        track.applyConstraints({ advanced }).catch(() => {});
      }
    }

    await nextTick();
    if (!videoRef.value) return;
    videoRef.value.srcObject = stream;
    await videoRef.value.play();

    cameraActive.value = true;
    startLiveLoop();
  } catch (err) {
    cameraError.value =
      err?.name === 'NotAllowedError'
        ? 'Kameraga ruxsat berilmadi. Brauzer sozlamalaridan ruxsat bering yoki rasm yuklang.'
        : 'Kamerani ishga tushirib bo‘lmadi. Rasm yuklash rejimidan foydalanishingiz mumkin.';
  }
}

async function toggleTorch() {
  if (!videoTrack || !torchSupported.value) return;
  const nextVal = !torchEnabled.value;
  try {
    await videoTrack.applyConstraints({ advanced: [{ torch: nextVal }] });
    torchEnabled.value = nextVal;
  } catch {
    torchEnabled.value = false;
  }
}

function drawLiveOverlay(corners, locked, progress) {
  const canvas = overlayCanvasRef.value;
  const video = videoRef.value;
  if (!canvas || !video) return;

  const vw = video.videoWidth || 640;
  const vh = video.videoHeight || 480;
  if (canvas.width !== vw || canvas.height !== vh) {
    canvas.width = vw;
    canvas.height = vh;
  }

  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, vw, vh);

  // Yengil nishonga olish burchaklari
  const padX = vw * 0.08;
  const padY = vh * 0.06;
  const bracket = Math.min(vw, vh) * 0.06;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  // TL
  ctx.moveTo(padX, padY + bracket);
  ctx.lineTo(padX, padY);
  ctx.lineTo(padX + bracket, padY);
  // TR
  ctx.moveTo(vw - padX - bracket, padY);
  ctx.lineTo(vw - padX, padY);
  ctx.lineTo(vw - padX, padY + bracket);
  // BR
  ctx.moveTo(vw - padX, vh - padY - bracket);
  ctx.lineTo(vw - padX, vh - padY);
  ctx.lineTo(vw - padX - bracket, vh - padY);
  // BL
  ctx.moveTo(padX + bracket, vh - padY);
  ctx.lineTo(padX, vh - padY);
  ctx.lineTo(padX, vh - padY - bracket);
  ctx.stroke();

  if (!corners) return;

  const color = locked || progress >= 1 ? '#10b981' : '#f59e0b';
  ctx.beginPath();
  ctx.moveTo(corners[0].x, corners[0].y);
  ctx.lineTo(corners[1].x, corners[1].y);
  ctx.lineTo(corners[2].x, corners[2].y);
  ctx.lineTo(corners[3].x, corners[3].y);
  ctx.closePath();
  ctx.fillStyle = locked ? 'rgba(16, 185, 129, 0.14)' : 'rgba(245, 158, 11, 0.08)';
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = color;
  ctx.stroke();

  corners.forEach((pt) => {
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 9, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
  });
}

function startLiveLoop() {
  if (rafId !== null) cancelAnimationFrame(rafId);

  const step = (timestamp) => {
    if (!cameraActive.value || scanResult.value) return;
    rafId = requestAnimationFrame(step);

    if (!cvReady.value || !cvInstance || processing.value || capturingBurst.value) return;
    const video = videoRef.value;
    if (!video || video.readyState < 2 || !video.videoWidth) return;

    if (timestamp - lastAnalyzeAt < 120) return;
    lastAnalyzeAt = timestamp;

    if (!analysisCanvas) {
      analysisCanvas = document.createElement('canvas');
    }

    const scale = Math.min(1, 640 / Math.max(video.videoWidth, video.videoHeight));
    const aw = Math.max(1, Math.round(video.videoWidth * scale));
    const ah = Math.max(1, Math.round(video.videoHeight * scale));
    if (analysisCanvas.width !== aw || analysisCanvas.height !== ah) {
      analysisCanvas.width = aw;
      analysisCanvas.height = ah;
    }

    const actx = analysisCanvas.getContext('2d', { willReadFrequently: true });
    actx.drawImage(video, 0, 0, aw, ah);

    const mat = cvInstance.imread(analysisCanvas);
    let detection;
    let frameSharpness = 0;
    try {
      detection = detectAnchorMarkers(cvInstance, mat);
      if (detection.found) {
        frameSharpness = computeSharpnessScore(cvInstance, mat);
      }
    } finally {
      mat.delete();
    }

    if (detection.found) {
      const scaledCorners = detection.corners.map((p) => ({
        x: p.x / scale,
        y: p.y / scale,
      }));
      const status = stabilityTracker.update(scaledCorners, video.videoWidth, video.videoHeight);
      stabilityState.value = status;
      drawLiveOverlay(scaledCorners, status.locked, status.progress);

      if (autoCapture.value && status.locked) {
        if (frameSharpness < 26) {
          sharpnessHint.value = 'Tasvir biroz xira — telefonni barqaror tuting';
        } else {
          sharpnessHint.value = '';
          captureBestFrameFromVideo();
        }
      } else {
        sharpnessHint.value = '';
      }
    } else {
      sharpnessHint.value = '';
      stabilityState.value = stabilityTracker.update(null, video.videoWidth, video.videoHeight);
      drawLiveOverlay(null, false, 0);
    }
  };

  rafId = requestAnimationFrame(step);
}

function runOmrOnCanvas(canvas) {
  if (!cvReady.value || !cvInstance) {
    scanError.value = 'OpenCV.js hali yuklanib bo‘lmadi. Iltimos, biroz kuting.';
    return;
  }

  processing.value = true;
  scanError.value = '';

  try {
    const result = scanAnswerSheet(
      cvInstance,
      canvas,
      activeTest.value.answerKey,
      activeTest.value.pointsPerQuestion
    );

    if (!result.ok) {
      scanError.value = result.error;
      return;
    }

    stopCamera();
    scanResult.value = result;
    editableStudentCode.value = result.studentCode;
    editableStudentName.value = '';
    editableAnswers.value = [...result.studentAnswers];
    selectedQuestion.value = null;
    isSaved.value = false;
    lastSavedToast.value = '';

    nextTick(() => {
      renderArCanvas();
    });
  } catch (err) {
    scanError.value = err?.message || 'Tasvirni tahlil qilishda kutilmagan xatolik yuz berdi.';
  } finally {
    processing.value = false;
  }
}

async function captureBestFrameFromVideo() {
  const video = videoRef.value;
  if (!video || video.readyState < 2 || !video.videoWidth || capturingBurst.value) return;

  capturingBurst.value = true;
  try {
    let bestCanvas = null;
    let bestScore = -1;

    // 3 ta kadr ketma-ket olib, eng tiniq (eng yuqori fokusli) kadrni tanlash
    for (let i = 0; i < 3; i += 1) {
      if (!videoRef.value || !cameraActive.value) break;
      const frameCanvas = document.createElement('canvas');
      frameCanvas.width = video.videoWidth;
      frameCanvas.height = video.videoHeight;
      frameCanvas.getContext('2d').drawImage(video, 0, 0);

      let score = 0;
      if (cvReady.value && cvInstance) {
        const mat = cvInstance.imread(frameCanvas);
        try {
          score = computeSharpnessScore(cvInstance, mat);
        } finally {
          mat.delete();
        }
      }

      if (score >= bestScore || !bestCanvas) {
        bestScore = score;
        bestCanvas = frameCanvas;
      }

      if (i < 2) {
        await new Promise((r) => setTimeout(r, 65));
      }
    }

    if (bestCanvas) {
      runOmrOnCanvas(bestCanvas);
    }
  } finally {
    capturingBurst.value = false;
  }
}

function processImageFile(file) {
  if (!file || !file.type.startsWith('image/')) {
    scanError.value = 'Faqat rasm faylini (JPG, PNG, WEBP) yuklang.';
    return;
  }

  scanError.value = '';
  const reader = new FileReader();
  reader.onload = () => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth || img.width;
      canvas.height = img.naturalHeight || img.height;
      canvas.getContext('2d').drawImage(img, 0, 0);
      runOmrOnCanvas(canvas);
    };
    img.onerror = () => {
      scanError.value = 'Yuklangan rasmni ochib bo‘lmadi.';
    };
    img.src = reader.result;
  };
  reader.readAsDataURL(file);
}

function handleFileSelect(event) {
  const file = event.target.files?.[0];
  if (file) processImageFile(file);
  event.target.value = '';
}

function handleDrop(event) {
  isDragOver.value = false;
  const file = event.dataTransfer?.files?.[0];
  if (file) processImageFile(file);
}

function handleRunDemoSheet() {
  scanError.value = '';
  const demoCanvas = createDemoScannedCanvas({ answerKey: activeTest.value.answerKey });
  runOmrOnCanvas(demoCanvas);
}

function renderArCanvas() {
  if (!scanResult.value || !currentGrading.value || !arCanvasRef.value) return;
  drawArOverlay(
    arCanvasRef.value,
    scanResult.value.warpedImageData,
    currentGrading.value,
    scanResult.value.studentIdRowsResult,
    scanResult.value.questionRowsResult,
    { selectedQuestion: selectedQuestion.value }
  );
}

function setQuestionAnswer(questionNumber, option) {
  const idx = questionNumber - 1;
  if (idx < 0 || idx >= editableAnswers.value.length) return;
  const next = [...editableAnswers.value];
  next[idx] = option;
  editableAnswers.value = next;
  selectedQuestion.value = questionNumber;
  isSaved.value = false;
  nextTick(() => renderArCanvas());
}

function handleArCanvasClick(event) {
  const canvas = arCanvasRef.value;
  if (!canvas) return;
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return;

  const canvasX = ((event.clientX - rect.left) / rect.width) * canvas.width;
  const canvasY = ((event.clientY - rect.top) / rect.height) * canvas.height;
  const hit = hitTestQuestionBubble(canvasX, canvasY);
  if (!hit) return;

  const current = editableAnswers.value[hit.questionNumber - 1];
  const nextOpt = current === hit.option ? 'BLANK' : hit.option;
  setQuestionAnswer(hit.questionNumber, nextOpt);
}

function handleRescan() {
  scanResult.value = null;
  scanError.value = '';
  isSaved.value = false;
  selectedQuestion.value = null;
  if (mode.value === 'camera') {
    startCamera();
  }
}

async function handleSaveResult() {
  if (!currentGrading.value) return null;
  const saved = await saveScanResult({
    testId: activeTest.value.id,
    studentCode: editableStudentCode.value || '????',
    studentName: editableStudentName.value.trim(),
    studentAnswers: editableAnswers.value,
    correctCount: currentGrading.value.correctCount,
    wrongCount: currentGrading.value.wrongCount + currentGrading.value.multiCount,
    blankCount: currentGrading.value.blankCount,
    score: currentGrading.value.score,
  });
  isSaved.value = true;
  return saved;
}

async function handleSaveAndNext() {
  const saved = await handleSaveResult();
  if (!saved) return;
  lastSavedToast.value = `${saved.studentName} (${saved.studentCode}) — ${saved.score} ball saqlandi! Keyingi varaqni skanerlang.`;
  handleRescan();
}

watch(mode, (newMode) => {
  scanError.value = '';
  if (scanResult.value) return;
  if (newMode === 'camera') {
    startCamera();
  } else {
    stopCamera();
  }
});

watch(activeTestId, () => {
  if (scanResult.value) {
    isSaved.value = false;
    nextTick(() => renderArCanvas());
  }
});

onMounted(async () => {
  initOpenCv();
  if (mode.value === 'camera') {
    await startCamera();
  }
});

onUnmounted(() => {
  stopCamera();
});
</script>

<template>
  <div class="mx-auto max-w-6xl space-y-5 px-4 py-5 pb-24 sm:px-6 lg:pb-8">
    <!-- Yuqori boshqaruv va faol test paneli -->
    <section
      class="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-5"
    >
      <div class="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div class="flex flex-wrap items-center gap-2">
            <h1 class="text-lg font-semibold tracking-tight text-slate-900 dark:text-white sm:text-xl">
              OMR Skaner
            </h1>
            <span
              :class="[
                'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium',
                cvReady
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                  : cvError
                    ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                    : 'bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300',
              ]"
            >
              <Loader2 v-if="cvLoading" class="h-3.5 w-3.5 animate-spin" />
              <CheckCircle2 v-else-if="cvReady" class="h-3.5 w-3.5" />
              <AlertTriangle v-else class="h-3.5 w-3.5" />
              <span>{{ cvError ? 'OpenCV xatosi' : cvStatus }}</span>
            </span>
          </div>

          <div class="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>Faol test:</span>
            <select
              :value="activeTestId"
              @change="setActiveTest($event.target.value)"
              class="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-800 outline-none focus:border-emerald-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option v-for="t in tests" :key="t.id" :value="t.id">
                {{ t.title }} ({{ t.questionCount }} savol)
              </option>
            </select>
            <span>• Ushbu testda tekshirilgan: <strong>{{ activeTestResultsCount }} ta</strong></span>
            <button
              v-if="activeTestResultsCount > 0"
              type="button"
              @click="emit('open-results')"
              class="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:text-emerald-300"
            >
              <BarChart3 class="h-3.5 w-3.5" />
              <span>Natijalar jadvali</span>
            </button>
          </div>
        </div>

        <!-- Rejim almashtirgich -->
        <div
          v-if="!scanResult"
          class="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1 dark:border-slate-800 dark:bg-slate-800/80"
        >
          <button
            type="button"
            @click="mode = 'camera'"
            :class="[
              'inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-sm font-medium transition',
              mode === 'camera'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white',
            ]"
          >
            <Camera class="h-4 w-4" />
            <span>Jonli kamera</span>
          </button>
          <button
            type="button"
            @click="mode = 'upload'"
            :class="[
              'inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-sm font-medium transition',
              mode === 'upload'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white',
            ]"
          >
            <Upload class="h-4 w-4" />
            <span>Rasm yuklash</span>
          </button>
        </div>
      </div>

      <!-- OpenCV yuklash xatosi -->
      <div
        v-if="cvError"
        class="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-200"
      >
        <p>{{ cvError }}</p>
        <button
          type="button"
          @click="initOpenCv"
          class="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-500"
        >
          <RefreshCw class="h-3.5 w-3.5" />
          <span>Qayta yuklash</span>
        </button>
      </div>

      <!-- Skanerlash xatosi -->
      <div
        v-if="scanError"
        class="mt-4 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-800/50 dark:bg-amber-950/40 dark:text-amber-200"
      >
        <AlertTriangle class="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
        <p>{{ scanError }}</p>
      </div>

      <!-- Oldingi o‘quvchi saqlangani haqida xabar -->
      <div
        v-if="lastSavedToast && !scanResult"
        class="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-900 dark:border-emerald-800/50 dark:bg-emerald-950/40 dark:text-emerald-200"
      >
        <div class="flex items-center gap-2">
          <CheckCircle2 class="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span>{{ lastSavedToast }}</span>
        </div>
        <button
          type="button"
          @click="emit('open-results')"
          class="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-500"
        >
          <span>Jadvalni ko‘rish</span>
          <ArrowRight class="h-3.5 w-3.5" />
        </button>
      </div>
    </section>

    <!-- 1. JONLI KAMERA REJIMI -->
    <section
      v-if="!scanResult && mode === 'camera'"
      class="overflow-hidden rounded-2xl border border-slate-200 bg-slate-900 shadow-lg dark:border-slate-800"
    >
      <div v-if="cameraError" class="p-8 text-center text-white">
        <Camera class="mx-auto h-10 w-10 text-slate-400" />
        <h2 class="mt-3 text-base font-semibold">Kamerani ulab bo‘lmadi</h2>
        <p class="mx-auto mt-1.5 max-w-md text-sm text-slate-300">{{ cameraError }}</p>
        <div class="mt-5 flex flex-wrap justify-center gap-2.5">
          <button
            type="button"
            @click="startCamera"
            class="inline-flex items-center gap-2 rounded-xl bg-slate-800 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700"
          >
            <RefreshCw class="h-4 w-4" />
            <span>Qayta urinish</span>
          </button>
          <button
            type="button"
            @click="mode = 'upload'"
            class="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-500"
          >
            <Upload class="h-4 w-4" />
            <span>Rasm yuklashga o‘tish</span>
          </button>
        </div>
      </div>

      <div v-else class="relative">
        <div class="relative aspect-[3/4] max-h-[72vh] w-full overflow-hidden bg-black sm:aspect-[4/3]">
          <video
            ref="videoRef"
            playsinline
            muted
            autoplay
            class="h-full w-full object-cover"
          />
          <canvas
            ref="overlayCanvasRef"
            class="pointer-events-none absolute inset-0 h-full w-full object-cover"
          />

          <!-- Yuqori barqarorlik ko‘rsatkichi -->
          <div
            class="absolute inset-x-3 top-3 flex items-center justify-between gap-2 rounded-xl bg-slate-950/75 px-3 py-2 text-xs text-white backdrop-blur-md"
          >
            <span class="font-medium">
              <template v-if="sharpnessHint">
                {{ sharpnessHint }}
              </template>
              <template v-else-if="stabilityState.stableCount > 0">
                4 ta burchak topildi — barqarorlashtirilmoqda ({{ stabilityState.stableCount }}/{{
                  stabilityState.requiredFrames
                }})
              </template>
              <template v-else>
                4 ta qora burchak kvadratini kadrga to‘liq joylashtiring
              </template>
            </span>
            <div class="h-1.5 w-20 overflow-hidden rounded-full bg-slate-700">
              <div
                class="h-full bg-emerald-400 transition-all duration-150"
                :style="{ width: `${Math.round(stabilityState.progress * 100)}%` }"
              />
            </div>
          </div>
        </div>

        <!-- Kamera pastki boshqaruv paneli -->
        <div
          class="flex flex-wrap items-center justify-between gap-3 bg-slate-950 px-4 py-3 text-white"
        >
          <div class="flex items-center gap-2">
            <button
              v-if="torchSupported"
              type="button"
              @click="toggleTorch"
              :class="[
                'inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium transition',
                torchEnabled
                  ? 'bg-amber-500 text-slate-950'
                  : 'bg-slate-800 text-slate-200 hover:bg-slate-700',
              ]"
            >
              <Flashlight class="h-4 w-4" />
              <span>{{ torchEnabled ? 'Chiroq yoqilgan' : 'Chiroq' }}</span>
            </button>

            <button
              type="button"
              @click="autoCapture = !autoCapture"
              :class="[
                'inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium transition',
                autoCapture
                  ? 'bg-emerald-600/25 text-emerald-300 ring-1 ring-emerald-500/40'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700',
              ]"
            >
              <Lock v-if="autoCapture" class="h-3.5 w-3.5" />
              <Unlock v-else class="h-3.5 w-3.5" />
              <span>Avto-ushlash: {{ autoCapture ? 'Yoqilgan' : 'O‘chiq' }}</span>
            </button>
          </div>

          <button
            type="button"
            :disabled="!cvReady || !cameraActive || processing || capturingBurst"
            @click="captureBestFrameFromVideo"
            class="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Loader2 v-if="processing || capturingBurst" class="h-4 w-4 animate-spin" />
            <Camera v-else class="h-4 w-4" />
            <span>Qo‘lda suratga olish</span>
          </button>
        </div>
      </div>
    </section>

    <!-- 2. RASM YUKLASH REJIMI -->
    <section
      v-else-if="!scanResult && mode === 'upload'"
      class="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
    >
      <div
        @dragover.prevent="isDragOver = true"
        @dragleave.prevent="isDragOver = false"
        @drop.prevent="handleDrop"
        :class="[
          'flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-12 text-center transition',
          isDragOver
            ? 'border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/20'
            : 'border-slate-300 bg-slate-50/60 dark:border-slate-700 dark:bg-slate-800/40',
        ]"
      >
        <input
          ref="fileInputRef"
          type="file"
          accept="image/*"
          class="hidden"
          @change="handleFileSelect"
        />
        <div
          class="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
        >
          <Loader2 v-if="processing" class="h-6 w-6 animate-spin" />
          <Upload v-else class="h-6 w-6" />
        </div>
        <h2 class="mt-4 text-base font-semibold text-slate-900 dark:text-white">
          Javoblar varaqasi suratini yuklang
        </h2>
        <p class="mt-1 max-w-md text-sm text-slate-500 dark:text-slate-400">
          Rasmni shu yerga tashlang yoki qurilmadan tanlang. 4 ta qora burchak kvadrati to‘liq
          ko‘rinishi lozim.
        </p>

        <div class="mt-5 flex flex-wrap justify-center gap-3">
          <button
            type="button"
            :disabled="!cvReady || processing"
            @click="fileInputRef?.click()"
            class="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50 dark:bg-emerald-600 dark:hover:bg-emerald-500"
          >
            <Upload class="h-4 w-4" />
            <span>Rasm tanlash</span>
          </button>

          <button
            type="button"
            :disabled="!cvReady || processing"
            @click="handleRunDemoSheet"
            class="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <Sparkles class="h-4 w-4 text-amber-500" />
            <span>Namuna varaq bilan sinash</span>
          </button>
        </div>
      </div>
    </section>

    <!-- 3. AR NATIJA VA QO‘LDA TUZATISH EKRANI -->
    <section v-if="scanResult && currentGrading" class="space-y-5">
      <!-- Saqlanganlik xabari -->
      <div
        v-if="isSaved"
        class="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-200"
      >
        <div class="flex items-center gap-2">
          <CheckCircle2 class="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
          <span>
            Natija muvaffaqiyatli saqlandi! Jami saqlangan natijalar:
            <strong>{{ results.length }} ta</strong>.
          </span>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <button
            type="button"
            @click="emit('open-results')"
            class="rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-700 dark:bg-slate-900 dark:text-emerald-300"
          >
            Barcha natijalar jadvali ({{ activeTestResultsCount }})
          </button>
          <button
            type="button"
            @click="handleRescan"
            class="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
          >
            Keyingi varaqni skanerlash
          </button>
        </div>
      </div>

      <!-- KPI ko‘rsatkichlar va o‘quvchi ma’lumoti -->
      <div
        class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6"
      >
        <div
          class="col-span-2 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:col-span-1 lg:col-span-2"
        >
          <div class="grid grid-cols-2 gap-2.5">
            <label class="block">
              <span class="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                O‘quvchi ID (4 xonali)
              </span>
              <input
                v-model="editableStudentCode"
                type="text"
                maxlength="4"
                @input="isSaved = false"
                class="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-sm font-bold text-slate-900 outline-none focus:border-emerald-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </label>
            <label class="block">
              <span class="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                O‘quvchi F.I.Sh. (ixtiyoriy)
              </span>
              <input
                v-model="editableStudentName"
                type="text"
                placeholder="Masalan: Aliyev Vali"
                @input="isSaved = false"
                class="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-sm text-slate-900 outline-none focus:border-emerald-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </label>
          </div>
        </div>

        <div
          class="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
        >
          <span class="block text-xs text-slate-500 dark:text-slate-400">Umumiy ball</span>
          <span class="mt-1 block text-xl font-bold text-slate-900 dark:text-white">
            {{ currentGrading.score }} / {{ currentGrading.maxScore }}
          </span>
          <span class="text-xs font-medium text-emerald-600 dark:text-emerald-400">
            {{ currentGrading.percentage }}%
          </span>
        </div>

        <div
          class="rounded-2xl border border-emerald-200/80 bg-emerald-50/70 p-3.5 dark:border-emerald-900/50 dark:bg-emerald-950/30"
        >
          <span class="block text-xs text-emerald-700 dark:text-emerald-300">To‘g‘ri</span>
          <span class="mt-1 block text-2xl font-bold text-emerald-700 dark:text-emerald-300">
            {{ currentGrading.correctCount }}
          </span>
        </div>

        <div
          class="rounded-2xl border border-rose-200/80 bg-rose-50/70 p-3.5 dark:border-rose-900/50 dark:bg-rose-950/30"
        >
          <span class="block text-xs text-rose-700 dark:text-rose-300">Xato</span>
          <span class="mt-1 block text-2xl font-bold text-rose-700 dark:text-rose-300">
            {{ totalWrongWithMulti }}
          </span>
          <span
            v-if="currentGrading.multiCount > 0"
            class="text-[11px] text-rose-600 dark:text-rose-400"
          >
            ({{ currentGrading.multiCount }} ko‘p belgili)
          </span>
        </div>

        <div
          class="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
        >
          <span class="block text-xs text-slate-500 dark:text-slate-400">Bo‘sh</span>
          <span class="mt-1 block text-2xl font-bold text-slate-700 dark:text-slate-200">
            {{ currentGrading.blankCount }}
          </span>
        </div>
      </div>

      <!-- AR kanvas + Qo‘lda tuzatish ro‘yxati -->
      <div class="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <!-- AR tekshiruv kanvasi -->
        <div
          class="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900 lg:col-span-7"
        >
          <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 class="text-sm font-semibold text-slate-900 dark:text-white">
                AR vizual tekshiruv (tekislangan varaq)
              </h2>
              <p class="text-xs text-slate-500 dark:text-slate-400">
                Istalgan doirachani bosib javobni qo‘lda tuzatishingiz mumkin.
              </p>
            </div>
            <div class="flex flex-wrap items-center gap-3 text-xs">
              <span class="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
                <span class="h-2.5 w-2.5 rounded-full bg-emerald-500" /> To‘g‘ri
              </span>
              <span class="inline-flex items-center gap-1.5 text-rose-700 dark:text-rose-400">
                <span class="h-2.5 w-2.5 rounded-full bg-rose-500" /> Xato
              </span>
              <span class="inline-flex items-center gap-1.5 text-blue-700 dark:text-blue-400">
                <span class="h-2.5 w-2.5 rounded-full bg-blue-600" /> To‘g‘ri kalit
              </span>
            </div>
          </div>

          <div class="overflow-hidden rounded-xl border border-slate-200 bg-slate-100 dark:border-slate-800">
            <canvas
              ref="arCanvasRef"
              @click="handleArCanvasClick"
              class="block h-auto w-full cursor-pointer select-none"
            />
          </div>
        </div>

        <!-- 1–35 savollarni qo‘lda tuzatish ro‘yxati -->
        <div
          class="flex flex-col rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900 lg:col-span-5"
        >
          <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 class="text-sm font-semibold text-slate-900 dark:text-white">
              Savollar bo‘yicha tuzatish (1–{{ currentGrading.totalQuestions }})
            </h2>
            <div class="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                @click="handleRescan"
                class="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <RotateCcw class="h-3.5 w-3.5" />
                <span>Qayta</span>
              </button>
              <button
                type="button"
                @click="handleSaveResult"
                class="inline-flex items-center gap-1 rounded-xl border border-emerald-600 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 dark:border-emerald-500 dark:text-emerald-300 dark:hover:bg-emerald-950/40"
              >
                <Save class="h-3.5 w-3.5" />
                <span>{{ isSaved ? 'Saqlandi' : 'Saqlash' }}</span>
              </button>
              <button
                type="button"
                @click="handleSaveAndNext"
                class="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
              >
                <span>Saqlash va keyingisi</span>
                <ArrowRight class="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div class="max-h-[70vh] space-y-1.5 overflow-y-auto pr-1">
            <div
              v-for="item in currentGrading.items"
              :key="`edit-q-${item.questionNumber}`"
              @click="selectedQuestion = item.questionNumber; renderArCanvas()"
              :class="[
                'flex items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5 text-xs transition',
                selectedQuestion === item.questionNumber
                  ? 'border-sky-400 bg-sky-50/70 dark:border-sky-600 dark:bg-sky-950/30'
                  : 'border-slate-100 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-800/40',
              ]"
            >
              <div class="flex items-center gap-2">
                <span class="w-6 font-mono font-bold text-slate-700 dark:text-slate-200">
                  {{ item.questionNumber }}.
                </span>
                <span
                  :class="[
                    'rounded-md px-1.5 py-0.5 text-[10px] font-semibold',
                    item.status === 'CORRECT'
                      ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                      : item.status === 'BLANK'
                        ? 'bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300'
                        : 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300',
                  ]"
                >
                  {{
                    item.status === 'CORRECT'
                      ? 'To‘g‘ri'
                      : item.status === 'MULTI'
                        ? 'Ko‘p'
                        : item.status === 'BLANK'
                          ? 'Bo‘sh'
                          : 'Xato'
                  }}
                </span>
                <span class="text-[11px] text-slate-400">
                  Kalit: <strong class="text-blue-600 dark:text-blue-400">{{ item.correctAnswer }}</strong>
                </span>
              </div>

              <div class="flex items-center gap-1">
                <button
                  v-for="opt in QUESTION_CONFIG.options"
                  :key="`${item.questionNumber}-${opt}`"
                  type="button"
                  @click.stop="setQuestionAnswer(item.questionNumber, opt)"
                  :class="[
                    'h-7 w-7 rounded-lg font-semibold transition',
                    item.studentAnswer === opt
                      ? item.status === 'CORRECT'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-rose-600 text-white'
                      : opt === item.correctAnswer && item.status !== 'CORRECT'
                        ? 'border border-blue-400 text-blue-700 dark:border-blue-500 dark:text-blue-300'
                        : 'bg-white text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700',
                  ]"
                >
                  {{ opt }}
                </button>
                <button
                  type="button"
                  title="Bo‘sh qoldirish"
                  @click.stop="setQuestionAnswer(item.questionNumber, 'BLANK')"
                  :class="[
                    'h-7 rounded-lg px-2 font-medium transition',
                    item.studentAnswer === 'BLANK'
                      ? 'bg-slate-700 text-white dark:bg-slate-600'
                      : 'bg-white text-slate-500 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:hover:bg-slate-700',
                  ]"
                >
                  —
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>
