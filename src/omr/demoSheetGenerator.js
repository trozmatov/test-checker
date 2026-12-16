import {
  PAPER,
  ANCHOR_MARKERS,
  STUDENT_ID_CONFIG,
  QUESTION_CONFIG,
  PRINT_STYLE,
  getStudentIdRows,
  getQuestionRows,
} from '@/config/sheetConfig.js';

/**
 * Kompyuterda OpenCV skanerini tez sinab ko‘rish uchun biroz og‘dirilgan (3.2°)
 * va tabiiy soyali realistik A4 varaq tasvirini kanvasga chizadi.
 */
export function createDemoScannedCanvas({ answerKey = [] } = {}) {
  const pxPerMm = 5;
  const sheetW = PAPER.widthMm * pxPerMm; // 1050
  const sheetH = PAPER.heightMm * pxPerMm; // 1485

  const sheetCanvas = document.createElement('canvas');
  sheetCanvas.width = sheetW;
  sheetCanvas.height = sheetH;
  const ctx = sheetCanvas.getContext('2d');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, sheetW, sheetH);

  // Sarlavha matnlari
  ctx.fillStyle = PRINT_STYLE.textPrimaryColor;
  ctx.font = `bold ${Math.round(5.4 * pxPerMm)}px sans-serif`;
  ctx.fillText('OMR JAVOBLAR VARAQASI', 15 * pxPerMm, 17 * pxPerMm);
  ctx.font = `${Math.round(3.1 * pxPerMm)}px sans-serif`;
  ctx.fillStyle = PRINT_STYLE.textMutedColor;
  ctx.fillText('Namuna skanerlash varag‘i • O‘quvchi ID: 0427', 15 * pxPerMm, 25 * pxPerMm);

  // 4 ta burchak tayanch markerlari
  ctx.fillStyle = PRINT_STYLE.anchorFillColor;
  ANCHOR_MARKERS.forEach((m) => {
    ctx.fillRect(
      m.rectXMm * pxPerMm,
      m.rectYMm * pxPerMm,
      m.sizeMm * pxPerMm,
      m.sizeMm * pxPerMm
    );
  });

  // O‘quvchi ID: 0427 ni bo‘yash
  const demoId = ['0', '4', '2', '7'];
  const idRows = getStudentIdRows();
  idRows.forEach((row, idx) => {
    row.bubbles.forEach((b) => {
      const cx = b.xMm * pxPerMm;
      const cy = b.yMm * pxPerMm;
      const r = STUDENT_ID_CONFIG.radiusMm * pxPerMm;

      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      if (b.value === demoId[idx]) {
        ctx.fillStyle = '#111827';
        ctx.fill();
      } else {
        ctx.strokeStyle = PRINT_STYLE.bubbleStrokeColor;
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
    });
  });

  // 35 ta savolni bo‘yash (1–32: A–D, 33–35: A–F)
  const qRows = getQuestionRows();

  qRows.forEach((row, idx) => {
    const rowOpts = row.options || QUESTION_CONFIG.options;
    const keyOpt = answerKey[idx] || rowOpts[idx % rowOpts.length];
    const qNum = row.questionNumber;
    let chosen = [keyOpt];

    if (qNum === 4 || qNum === 13 || qNum === 25 || qNum === 33) {
      const wrongIdx = (Math.max(0, rowOpts.indexOf(keyOpt)) + 1) % rowOpts.length;
      chosen = [rowOpts[wrongIdx]];
    } else if (qNum === 9) {
      chosen = []; // Bo‘sh qoldirilgan
    } else if (qNum === 18) {
      chosen = ['A', 'C']; // Ikki variant belgilangan (MULTI)
    }

    row.bubbles.forEach((b) => {
      const cx = b.xMm * pxPerMm;
      const cy = b.yMm * pxPerMm;
      const r = QUESTION_CONFIG.radiusMm * pxPerMm;

      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      if (chosen.includes(b.option)) {
        ctx.fillStyle = '#0f172a';
        ctx.fill();
      } else {
        ctx.strokeStyle = PRINT_STYLE.bubbleStrokeColor;
        ctx.lineWidth = 1.8;
        ctx.stroke();
      }
    });
  });

  // Stol ustida biroz burilgan (3.2°) kamera kadrini yaratish
  const outCanvas = document.createElement('canvas');
  outCanvas.width = 1280;
  outCanvas.height = 1650;
  const octx = outCanvas.getContext('2d');

  // Yog‘och/kulrang stol foni + yengil gradient yorug‘lik
  const grad = octx.createLinearGradient(0, 0, outCanvas.width, outCanvas.height);
  grad.addColorStop(0, '#334155');
  grad.addColorStop(1, '#1e293b');
  octx.fillStyle = grad;
  octx.fillRect(0, 0, outCanvas.width, outCanvas.height);

  octx.save();
  octx.translate(outCanvas.width / 2, outCanvas.height / 2);
  octx.rotate((3.2 * Math.PI) / 180);
  octx.shadowColor = 'rgba(0, 0, 0, 0.35)';
  octx.shadowBlur = 24;
  octx.drawImage(sheetCanvas, -sheetW / 2, -sheetH / 2);
  octx.restore();

  return outCanvas;
}
