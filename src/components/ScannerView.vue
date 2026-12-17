<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import {
  Camera,
  Upload,
  ImagePlus,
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
  X,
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
const cvStatus = ref('OpenCV.js yuklanmoqda...');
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
const shutterFlash = ref(false);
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
const showOnlyIssues = ref(false);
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

const SHUTTER_RING_CIRCUMFERENCE = 207.35; // 2 * PI * 33

const shutterDashOffset = computed(
  () => SHUTTER_RING_CIRCUMFERENCE * (1 - stabilityState.value.progress)
);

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

const issueCount = computed(() =>
  currentGrading.value
    ? currentGrading.value.items.filter((item) => item.status !== 'CORRECT').length
    : 0
);

const displayedGradingItems = computed(() => {
  if (!currentGrading.value) return [];
  if (!showOnlyIssues.value) return currentGrading.value.items;
  return currentGrading.value.items.filter((item) => item.status !== 'CORRECT');
});

function triggerShutterFeedback() {
  shutterFlash.value = true;
  setTimeout(() => {
    shutterFlash.value = false;
  }, 180);
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    navigator.vibrate(35);
  }
}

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
    cvStatus.value = 'Tayyor';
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
  sharpnessHint.value = '';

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
      'Brauzer kameraga kirishni qo‘llab-quvvatlamaydi yoki HTTPS muhitida emas.';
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
        ? 'Kameraga ruxsat berilmadi. Brauzer sozlamalaridan ruxsat bering yoki fayl yuklang.'
        : 'Kamerani ishga tushirib bo‘lmadi. Rasm fayli yuklab tekshirishingiz mumkin.';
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

  // ZipGrade uslubidagi 170:220 markaziy yo‘naltiruvchi ramka
  const availW = vw * 0.84;
  const availH = vh * 0.62;
  const ratio = 170 / 220;
  const guideH = Math.min(availH, availW / ratio);
  const guideW = guideH * ratio;
  const gx = (vw - guideW) / 2;
  const gy = vh * 0.14 + (availH - guideH) / 2;

  // Tashqi hududni yengil qoraytirish (evenodd teshik bilan)
  ctx.save();
  ctx.fillStyle = 'rgba(0, 0, 0, 0.30)';
  ctx.beginPath();
  ctx.rect(0, 0, vw, vh);
  ctx.rect(gx, gy, guideW, guideH);
  ctx.fill('evenodd');
  ctx.restore();

  // 4 ta burchak kvadrat nishonlari
  const markerBox = Math.max(18, Math.round(guideW * 0.068));
  const frameColor = locked || progress >= 1 ? '#10b981' : corners ? '#f59e0b' : 'rgba(255,255,255,0.65)';
  ctx.strokeStyle = frameColor;
  ctx.lineWidth = 2.5;

  const cornerBoxes = [
    [gx, gy],
    [gx + guideW - markerBox, gy],
    [gx + guideW - markerBox, gy + guideH - markerBox],
    [gx, gy + guideH - markerBox],
  ];
  cornerBoxes.forEach(([bx, by]) => {
    ctx.strokeRect(bx, by, markerBox, markerBox);
  });

  if (!corners) return;

  const polyColor = locked || progress >= 1 ? '#10b981' : '#f59e0b';
  ctx.beginPath();
  ctx.moveTo(corners[0].x, corners[0].y);
  ctx.lineTo(corners[1].x, corners[1].y);
  ctx.lineTo(corners[2].x, corners[2].y);
  ctx.lineTo(corners[3].x, corners[3].y);
  ctx.closePath();
  ctx.fillStyle = locked ? 'rgba(16, 185, 129, 0.16)' : 'rgba(245, 158, 11, 0.08)';
  ctx.fill();
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = polyColor;
  ctx.stroke();

  corners.forEach((pt) => {
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 8, 0, Math.PI * 2);
    ctx.fillStyle = polyColor;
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
          sharpnessHint.value = 'Tasvir biroz xira — qo‘lingizni barqaror tuting';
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

    triggerShutterFeedback();
    stopCamera();
    scanResult.value = result;
    editableStudentCode.value = result.studentCode;
    editableStudentName.value = '';
    editableAnswers.value = [...result.studentAnswers];
    selectedQuestion.value = null;
    showOnlyIssues.value = false;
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
  lastSavedToast.value = `${saved.studentName} (${saved.studentCode}) — ${saved.score} ball saqlandi`;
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
  <!-- Yashirin fayl tanlash inputi (kamera va fayl rejimlari uchun umumiy) -->
  <input
    ref="fileInputRef"
    type="file"
    accept="image/*"
    class="hidden"
    @change="handleFileSelect"
  />

  <!-- 1. HAQIQIY KAMERA VA FAYL YUKLASH EKRANI -->
  <div
    v-if="!scanResult"
    class="md:mx-auto md:max-w-5xl md:px-6 md:py-4"
  >
    <div
      @dragover.prevent="isDragOver = true"
      @dragleave.prevent="isDragOver = false"
      @drop.prevent="handleDrop"
      class="relative flex h-[calc(100dvh-7.1rem)] min-h-[480px] flex-col overflow-hidden bg-black text-white md:h-[calc(100dvh-5.5rem)] md:max-h-[820px] md:rounded-3xl md:shadow-2xl md:ring-1 md:ring-slate-800"
    >
      <!-- Suratga olish chog‘idagi qisqa chaqmoq effekti -->
      <div
        v-if="shutterFlash"
        class="pointer-events-none absolute inset-0 z-50 bg-white/80 transition-opacity duration-150"
      />

      <!-- Drag-and-drop ustki qatlami -->
      <div
        v-if="isDragOver"
        class="pointer-events-none absolute inset-0 z-40 flex flex-col items-center justify-center bg-emerald-950/80 backdrop-blur-sm"
      >
        <Upload class="h-12 w-12 text-emerald-400" />
        <p class="mt-3 text-base font-semibold text-white">Rasmni shu yerga tashlang</p>
      </div>

      <!-- YUQORI SHISHA HUD PANELI -->
      <div
        class="pointer-events-none absolute inset-x-0 top-0 z-20 bg-gradient-to-b from-black/80 via-black/45 to-transparent px-3 pt-3 pb-8 sm:px-4"
      >
        <div class="pointer-events-auto flex flex-wrap items-center justify-between gap-2">
          <!-- Chap: Faol test + Natijalar soni -->
          <div class="flex items-center gap-1.5">
            <select
              :value="activeTestId"
              @change="setActiveTest($event.target.value)"
              aria-label="Faol testni tanlash"
              class="max-w-[190px] truncate rounded-full border border-white/15 bg-black/55 px-3 py-1.5 text-xs font-medium text-white backdrop-blur-md outline-none focus:border-emerald-400 sm:max-w-[260px]"
            >
              <option v-for="t in tests" :key="t.id" :value="t.id" class="bg-slate-900 text-white">
                {{ t.title }} ({{ t.questionCount }})
              </option>
            </select>

            <button
              v-if="activeTestResultsCount > 0"
              type="button"
              @click="emit('open-results')"
              class="inline-flex items-center gap-1 rounded-full border border-emerald-400/35 bg-emerald-500/20 px-2.5 py-1.5 text-xs font-semibold text-emerald-300 backdrop-blur-md transition hover:bg-emerald-500/30"
              title="Natijalar jadvalini ko‘rish"
            >
              <BarChart3 class="h-3.5 w-3.5" />
              <span>{{ activeTestResultsCount }}</span>
            </button>
          </div>

          <!-- O‘ng: OpenCV holati + Avto-ushlash + Chiroq -->
          <div class="flex items-center gap-1.5">
            <button
              v-if="cvError"
              type="button"
              @click="initOpenCv"
              class="inline-flex items-center gap-1 rounded-full border border-rose-400/40 bg-rose-500/25 px-2.5 py-1.5 text-xs font-semibold text-rose-200 backdrop-blur-md"
            >
              <RefreshCw class="h-3.5 w-3.5" />
              <span>OpenCV qayta</span>
            </button>
            <span
              v-else
              class="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black/55 px-2.5 py-1.5 text-xs font-medium backdrop-blur-md"
            >
              <Loader2 v-if="cvLoading" class="h-3.5 w-3.5 animate-spin text-sky-400" />
              <span v-else class="h-2 w-2 rounded-full bg-emerald-400" />
              <span class="text-slate-100">{{ cvLoading ? 'Yuklanmoqda' : cvStatus }}</span>
            </span>

            <button
              v-if="mode === 'camera'"
              type="button"
              @click="autoCapture = !autoCapture"
              :class="[
                'inline-flex items-center gap-1 rounded-full border px-2.5 py-1.5 text-xs font-medium backdrop-blur-md transition',
                autoCapture
                  ? 'border-emerald-400/40 bg-emerald-500/20 text-emerald-200'
                  : 'border-white/15 bg-black/55 text-slate-300',
              ]"
              title="Avto-ushlash rejimi"
            >
              <Lock v-if="autoCapture" class="h-3.5 w-3.5" />
              <Unlock v-else class="h-3.5 w-3.5" />
              <span class="hidden sm:inline">{{ autoCapture ? 'Avto' : 'Qo‘lda' }}</span>
            </button>

            <button
              v-if="mode === 'camera' && torchSupported"
              type="button"
              @click="toggleTorch"
              :aria-label="torchEnabled ? 'Chiroqni o‘chirish' : 'Chiroqni yoqish'"
              :class="[
                'flex h-8 w-8 items-center justify-center rounded-full border backdrop-blur-md transition',
                torchEnabled
                  ? 'border-amber-400 bg-amber-400 text-slate-950'
                  : 'border-white/15 bg-black/55 text-white hover:bg-white/15',
              ]"
            >
              <Flashlight class="h-4 w-4" />
            </button>
          </div>
        </div>

        <!-- Markaziy holat / xato / saqlanganlik pill xabari -->
        <div class="pointer-events-auto mt-2.5 flex flex-col items-center gap-1.5">
          <div
            v-if="scanError"
            class="flex max-w-md items-center gap-2 rounded-full border border-amber-400/40 bg-amber-950/85 px-3.5 py-1.5 text-xs font-medium text-amber-200 shadow-lg backdrop-blur-md"
          >
            <AlertTriangle class="h-3.5 w-3.5 shrink-0 text-amber-400" />
            <span class="truncate">{{ scanError }}</span>
            <button type="button" @click="scanError = ''" class="text-amber-300 hover:text-white">
              <X class="h-3.5 w-3.5" />
            </button>
          </div>

          <div
            v-else-if="lastSavedToast"
            class="flex items-center gap-2 rounded-full border border-emerald-400/40 bg-emerald-950/85 px-3.5 py-1.5 text-xs font-medium text-emerald-200 shadow-lg backdrop-blur-md"
          >
            <CheckCircle2 class="h-3.5 w-3.5 shrink-0 text-emerald-400" />
            <span>{{ lastSavedToast }}</span>
            <button
              type="button"
              @click="emit('open-results')"
              class="rounded-full bg-emerald-500 px-2 py-0.5 text-[11px] font-semibold text-slate-950"
            >
              Jadval
            </button>
          </div>

          <div
            v-else-if="mode === 'camera' && cameraActive && !cameraError"
            :class="[
              'rounded-full border px-3.5 py-1 text-xs font-medium backdrop-blur-md transition',
              sharpnessHint
                ? 'border-amber-400/40 bg-amber-950/75 text-amber-200'
                : stabilityState.stableCount > 0
                  ? 'border-emerald-400/40 bg-emerald-950/75 text-emerald-200'
                  : 'border-white/15 bg-black/55 text-slate-200',
            ]"
          >
            <template v-if="sharpnessHint">{{ sharpnessHint }}</template>
            <template v-else-if="stabilityState.stableCount > 0">
              Barqarorlashtirilmoqda {{ stabilityState.stableCount }}/{{ stabilityState.requiredFrames }}
            </template>
            <template v-else>4 ta qora burchakni ramkaga moslang</template>
          </div>
        </div>
      </div>

      <!-- MARKAZIY KO‘RISH MAYDONI (JONLI KAMERA YOKI FAYL YUKLASH) -->
      <div class="relative flex-1 overflow-hidden bg-slate-950">
        <!-- Jonli video -->
        <template v-if="mode === 'camera'">
          <div
            v-if="cameraError"
            class="flex h-full flex-col items-center justify-center px-6 text-center"
          >
            <div class="flex h-16 w-16 items-center justify-center rounded-full bg-slate-900 ring-1 ring-white/10">
              <Camera class="h-8 w-8 text-slate-400" />
            </div>
            <h2 class="mt-4 text-base font-semibold text-white">Kameraga ulanib bo‘lmadi</h2>
            <p class="mt-1.5 max-w-sm text-sm text-slate-400">{{ cameraError }}</p>
            <div class="mt-5 flex flex-wrap justify-center gap-2.5">
              <button
                type="button"
                @click="startCamera"
                class="inline-flex items-center gap-2 rounded-full bg-white/10 px-4 py-2 text-sm font-medium text-white hover:bg-white/20"
              >
                <RefreshCw class="h-4 w-4" />
                <span>Qayta urinish</span>
              </button>
              <button
                type="button"
                @click="fileInputRef?.click()"
                class="inline-flex items-center gap-2 rounded-full bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400"
              >
                <ImagePlus class="h-4 w-4" />
                <span>Fayldan yuklash</span>
              </button>
            </div>
          </div>

          <template v-else>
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
          </template>
        </template>

        <!-- Fayl yuklash ko‘rinishi -->
        <div
          v-else
          class="flex h-full flex-col items-center justify-center px-6 text-center"
        >
          <div
            class="flex w-full max-w-md flex-col items-center rounded-3xl border-2 border-dashed border-white/20 bg-white/5 px-6 py-10 backdrop-blur-sm"
          >
            <div class="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/20 text-emerald-400">
              <Loader2 v-if="processing" class="h-7 w-7 animate-spin" />
              <Upload v-else class="h-7 w-7" />
            </div>
            <h2 class="mt-4 text-base font-semibold text-white">
              Javoblar varaqasi rasmini yuklang
            </h2>
            <p class="mt-1.5 text-sm text-slate-400">
              Rasmni shu yerga tashlang yoki qurilmadan tanlang. 4 ta qora burchak kvadrati to‘liq ko‘rinishi kerak.
            </p>
            <div class="mt-6 flex flex-wrap justify-center gap-3">
              <button
                type="button"
                :disabled="!cvReady || processing"
                @click="fileInputRef?.click()"
                class="inline-flex items-center gap-2 rounded-full bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
              >
                <ImagePlus class="h-4 w-4" />
                <span>Rasm tanlash</span>
              </button>
              <button
                type="button"
                :disabled="!cvReady || processing"
                @click="handleRunDemoSheet"
                class="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-white/20 disabled:opacity-50"
              >
                <Sparkles class="h-4 w-4 text-amber-400" />
                <span>Namuna bilan sinash</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- PASTKI HAQIQIY KAMERA BOSHQARUV PANELI (SHUTTER DOCK) -->
      <div
        class="pointer-events-none absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/95 via-black/75 to-transparent px-4 pt-10 pb-4"
      >
        <div class="pointer-events-auto mx-auto flex max-w-md flex-col items-center gap-3">
          <!-- iOS uslubidagi rejim tanlagich -->
          <div class="inline-flex items-center gap-5 text-[11px] font-bold tracking-widest uppercase">
            <button
              type="button"
              @click="mode = 'camera'"
              :class="[
                'pb-1 transition',
                mode === 'camera'
                  ? 'border-b-2 border-amber-400 text-amber-400'
                  : 'text-slate-400 hover:text-white',
              ]"
            >
              KAMERA
            </button>
            <button
              type="button"
              @click="mode = 'upload'"
              :class="[
                'pb-1 transition',
                mode === 'upload'
                  ? 'border-b-2 border-amber-400 text-amber-400'
                  : 'text-slate-400 hover:text-white',
              ]"
            >
              FAYL YUKLASH
            </button>
          </div>

          <!-- 3 ustunli Shutter Dock (Fayl | Katta Shutter | Namuna) -->
          <div
            v-if="mode === 'camera'"
            class="grid w-full grid-cols-3 items-center justify-items-center"
          >
            <!-- Chap: 1-bosishda galereya/fayl tanlash -->
            <button
              type="button"
              :disabled="!cvReady || processing"
              @click="fileInputRef?.click()"
              class="flex flex-col items-center gap-1 text-[11px] font-medium text-slate-200 transition hover:text-white disabled:opacity-40"
            >
              <span
                class="flex h-11 w-11 items-center justify-center rounded-2xl border border-white/20 bg-white/10 backdrop-blur-md"
              >
                <ImagePlus class="h-5 w-5" />
              </span>
              <span>Fayl</span>
            </button>

            <!-- Markaz: Doira Shutter tugmasi (barqarorlik halqasi bilan) -->
            <button
              type="button"
              aria-label="Suratga olish va skanerlash"
              :disabled="!cvReady || !cameraActive || processing || capturingBurst"
              @click="captureBestFrameFromVideo"
              class="group relative flex h-[74px] w-[74px] items-center justify-center rounded-full transition active:scale-95 disabled:opacity-45"
            >
              <!-- Tashqi halqa va jonli progress -->
              <svg class="absolute inset-0 h-full w-full -rotate-90" viewBox="0 0 74 74">
                <circle
                  cx="37"
                  cy="37"
                  r="33"
                  fill="none"
                  stroke="rgba(255,255,255,0.35)"
                  stroke-width="3.5"
                />
                <circle
                  cx="37"
                  cy="37"
                  r="33"
                  fill="none"
                  stroke="#10b981"
                  stroke-width="4"
                  stroke-linecap="round"
                  :stroke-dasharray="SHUTTER_RING_CIRCUMFERENCE"
                  :stroke-dashoffset="shutterDashOffset"
                  class="transition-all duration-150"
                />
              </svg>

              <!-- Ichki oq shutter tugma -->
              <span
                :class="[
                  'flex h-[58px] w-[58px] items-center justify-center rounded-full shadow-lg transition',
                  stabilityState.locked
                    ? 'bg-emerald-400'
                    : 'bg-white group-hover:bg-slate-100',
                ]"
              >
                <Loader2
                  v-if="processing || capturingBurst"
                  class="h-6 w-6 animate-spin text-slate-900"
                />
              </span>
            </button>

            <!-- O‘ng: Namuna varaq bilan tezkor sinov -->
            <button
              type="button"
              :disabled="!cvReady || processing"
              @click="handleRunDemoSheet"
              class="flex flex-col items-center gap-1 text-[11px] font-medium text-slate-200 transition hover:text-white disabled:opacity-40"
            >
              <span
                class="flex h-11 w-11 items-center justify-center rounded-2xl border border-white/20 bg-white/10 backdrop-blur-md"
              >
                <Sparkles class="h-5 w-5 text-amber-400" />
              </span>
              <span>Namuna</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>

  <!-- 2. AR NATIJA VA QO‘LDA TUZATISH EKRANI -->
  <div v-else-if="scanResult && currentGrading" class="mx-auto max-w-6xl space-y-4 px-4 py-4 pb-24 sm:px-6 lg:pb-8">
    <!-- Yuqori tezkor amallar paneli -->
    <section
      class="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:px-5"
    >
      <div class="flex items-center gap-3">
        <button
          type="button"
          @click="handleRescan"
          class="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          <RotateCcw class="h-3.5 w-3.5" />
          <span>Qayta</span>
        </button>

        <div>
          <p class="text-sm font-bold text-slate-900 dark:text-white">
            ID: <span class="font-mono text-emerald-600 dark:text-emerald-400">{{ editableStudentCode || '????' }}</span>
            • {{ currentGrading.score }}/{{ currentGrading.maxScore }} ball
            ({{ currentGrading.percentage }}%)
          </p>
          <p class="text-xs text-slate-500 dark:text-slate-400">
            {{ activeTest.title }}
          </p>
        </div>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <button
          type="button"
          @click="handleSaveResult"
          class="inline-flex items-center gap-1.5 rounded-xl border border-emerald-600 px-3.5 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 dark:border-emerald-500 dark:text-emerald-300 dark:hover:bg-emerald-950/40"
        >
          <Save class="h-3.5 w-3.5" />
          <span>{{ isSaved ? 'Saqlandi' : 'Saqlash' }}</span>
        </button>

        <button
          type="button"
          @click="handleSaveAndNext"
          class="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-emerald-500"
        >
          <span>Saqlash va keyingisi</span>
          <ArrowRight class="h-3.5 w-3.5" />
        </button>
      </div>
    </section>

    <!-- Saqlanganlik xabari -->
    <div
      v-if="isSaved"
      class="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-200"
    >
      <div class="flex items-center gap-2">
        <CheckCircle2 class="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
        <span>
          Natija saqlandi! Ushbu testda jami:
          <strong>{{ activeTestResultsCount }} ta</strong>.
        </span>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <button
          type="button"
          @click="emit('open-results')"
          class="rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-700 dark:bg-slate-900 dark:text-emerald-300 dark:hover:bg-slate-800"
        >
          Natijalar jadvali
        </button>
        <button
          type="button"
          @click="handleRescan"
          class="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
        >
          Keyingi varaq
        </button>
      </div>
    </div>

    <!-- KPI ko‘rsatkichlar va o‘quvchi ma’lumoti -->
    <div class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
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
              class="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-sm font-bold text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-emerald-500 focus:bg-white focus:ring-2 focus:ring-emerald-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder:text-slate-500 dark:focus:border-emerald-400 dark:focus:bg-slate-900"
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
              class="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-emerald-500 focus:bg-white focus:ring-2 focus:ring-emerald-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder:text-slate-500 dark:focus:border-emerald-400 dark:focus:bg-slate-900"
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
          <div class="flex items-center gap-1.5">
            <div class="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-[11px] dark:border-slate-700 dark:bg-slate-800">
              <button
                type="button"
                @click="showOnlyIssues = false"
                :class="[
                  'rounded-md px-2 py-0.5 font-medium transition',
                  !showOnlyIssues
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white',
                ]"
              >
                Hammasi
              </button>
              <button
                type="button"
                @click="showOnlyIssues = true"
                :class="[
                  'rounded-md px-2 py-0.5 font-medium transition',
                  showOnlyIssues
                    ? 'bg-white text-rose-700 shadow-sm dark:bg-slate-900 dark:text-rose-300'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white',
                ]"
              >
                Xato / Bo‘sh ({{ issueCount }})
              </button>
            </div>
            <span
              v-if="scanResult.diagnostics"
              class="rounded-lg bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300"
            >
              Chegara: {{ Math.round(scanResult.diagnostics.appliedMinFillRatio * 100) }}%
            </span>
          </div>
        </div>

        <div class="max-h-[70vh] space-y-1.5 overflow-y-auto pr-1">
          <div
            v-if="displayedGradingItems.length === 0"
            class="rounded-xl border border-dashed border-emerald-200 bg-emerald-50/50 py-6 text-center text-xs font-medium text-emerald-700 dark:border-emerald-800/50 dark:bg-emerald-950/20 dark:text-emerald-300"
          >
            Barcha savollar to‘g‘ri topilgan!
          </div>
          <div
            v-for="item in displayedGradingItems"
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
                v-for="opt in item.options"
                :key="`${item.questionNumber}-${opt}`"
                type="button"
                @click.stop="setQuestionAnswer(item.questionNumber, opt)"
                :class="[
                  'h-7 rounded-lg font-semibold transition',
                  item.options.length > 4 ? 'w-6 text-[11px]' : 'w-7',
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
  </div>
</template>
