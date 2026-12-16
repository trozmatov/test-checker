/**
 * Single Source of Truth — Yagona geometrik konfiguratsiya.
 *
 * Ham A4 chop etiladigan javoblar varaqasi (AnswerSheetPrint.vue),
 * ham OpenCV.js OMR skaneri (omrEngine.js) aynan shu fayldagi
 * normallashtirilgan (0.0 dan 1.0 gacha) koordinatalarga tayanadi.
 *
 * Koordinata tizimi:
 * - (0.0, 0.0) -> Yuqori-chap (TL) tayanch kvadrat markazi
 * - (1.0, 0.0) -> Yuqori-o‘ng (TR) tayanch kvadrat markazi
 * - (1.0, 1.0) -> Pastki-o‘ng (BR) tayanch kvadrat markazi
 * - (0.0, 1.0) -> Pastki-chap (BL) tayanch kvadrat markazi
 */

export const PAPER = Object.freeze({
  format: 'A4',
  widthMm: 210,
  heightMm: 297,
});

export const ANCHOR = Object.freeze({
  sizeMm: 10,
  halfSizeMm: 5,
  quietZoneMm: 7,
});

export const ANCHOR_RECT = Object.freeze({
  leftMm: 20,
  topMm: 56,
  rightMm: 190,
  bottomMm: 276,
  widthMm: 170,
  heightMm: 220,
});

export const ANCHOR_MARKERS = Object.freeze([
  {
    id: 'TL',
    label: 'Yuqori-chap',
    nx: 0,
    ny: 0,
    centerXMm: ANCHOR_RECT.leftMm,
    centerYMm: ANCHOR_RECT.topMm,
    rectXMm: ANCHOR_RECT.leftMm - ANCHOR.halfSizeMm,
    rectYMm: ANCHOR_RECT.topMm - ANCHOR.halfSizeMm,
    sizeMm: ANCHOR.sizeMm,
  },
  {
    id: 'TR',
    label: 'Yuqori-o‘ng',
    nx: 1,
    ny: 0,
    centerXMm: ANCHOR_RECT.rightMm,
    centerYMm: ANCHOR_RECT.topMm,
    rectXMm: ANCHOR_RECT.rightMm - ANCHOR.halfSizeMm,
    rectYMm: ANCHOR_RECT.topMm - ANCHOR.halfSizeMm,
    sizeMm: ANCHOR.sizeMm,
  },
  {
    id: 'BR',
    label: 'Pastki-o‘ng',
    nx: 1,
    ny: 1,
    centerXMm: ANCHOR_RECT.rightMm,
    centerYMm: ANCHOR_RECT.bottomMm,
    rectXMm: ANCHOR_RECT.rightMm - ANCHOR.halfSizeMm,
    rectYMm: ANCHOR_RECT.bottomMm - ANCHOR.halfSizeMm,
    sizeMm: ANCHOR.sizeMm,
  },
  {
    id: 'BL',
    label: 'Pastki-chap',
    nx: 0,
    ny: 1,
    centerXMm: ANCHOR_RECT.leftMm,
    centerYMm: ANCHOR_RECT.bottomMm,
    rectXMm: ANCHOR_RECT.leftMm - ANCHOR.halfSizeMm,
    rectYMm: ANCHOR_RECT.bottomMm - ANCHOR.halfSizeMm,
    sizeMm: ANCHOR.sizeMm,
  },
]);

/**
 * OpenCV warpPerspective uchun kanonik tekislash o‘lchamlari.
 * Har ikkala o‘qda bir xil 5 px/mm izotropik masshtab qo‘llanadi,
 * shuning uchun doirachalar tekislashdan keyin ham mukammal aylana bo‘lib qoladi.
 */
export const WARP_CONFIG = Object.freeze({
  pxPerMm: 5,
  innerWidthPx: ANCHOR_RECT.widthMm * 5, // 850 px
  innerHeightPx: ANCHOR_RECT.heightMm * 5, // 1100 px
  paddingPx: 30, // 6 mm (10x10 mm qora markerlar to‘liq ko‘rinishi uchun)
  totalWidthPx: ANCHOR_RECT.widthMm * 5 + 60, // 910 px
  totalHeightPx: ANCHOR_RECT.heightMm * 5 + 60, // 1160 px
});

/**
 * Tayanch to‘rtburchakka nisbatan millimetrni normallashtirilgan (0..1) koordinataga o‘tkazish.
 */
function relMmToNormX(dxMm) {
  return Number((dxMm / ANCHOR_RECT.widthMm).toFixed(6));
}

function relMmToNormY(dyMm) {
  return Number((dyMm / ANCHOR_RECT.heightMm).toFixed(6));
}

/**
 * Normallashtirilgan (nx, ny) koordinatani A4 qog‘ozdagi millimetrga o‘tkazish.
 */
export function normalizedToPaperMm(nx, ny) {
  return {
    xMm: ANCHOR_RECT.leftMm + nx * ANCHOR_RECT.widthMm,
    yMm: ANCHOR_RECT.topMm + ny * ANCHOR_RECT.heightMm,
  };
}

/**
 * A4 qog‘ozdagi millimetr koordinatani normallashtirilgan (nx, ny) ga o‘tkazish.
 */
export function paperMmToNormalized(xMm, yMm) {
  return {
    nx: (xMm - ANCHOR_RECT.leftMm) / ANCHOR_RECT.widthMm,
    ny: (yMm - ANCHOR_RECT.topMm) / ANCHOR_RECT.heightMm,
  };
}

/**
 * Normallashtirilgan (nx, ny) koordinatani tekislangan OpenCV kanonik pikseliga o‘tkazish.
 */
export function normalizedToWarpPx(nx, ny) {
  return {
    xPx: WARP_CONFIG.paddingPx + nx * WARP_CONFIG.innerWidthPx,
    yPx: WARP_CONFIG.paddingPx + ny * WARP_CONFIG.innerHeightPx,
  };
}

/**
 * getPerspectiveTransform uchun [TL, TR, BR, BL] tartibidagi maqsad nuqtalari.
 */
export function getWarpDestinationPoints() {
  return ANCHOR_MARKERS.map((marker) => {
    const { xPx, yPx } = normalizedToWarpPx(marker.nx, marker.ny);
    return [xPx, yPx];
  });
}

/**
 * O‘quvchining 4 xonali ID raqami bo‘limi konfiguratsiyasi.
 */
export const STUDENT_ID_CONFIG = Object.freeze({
  digitCount: 4,
  digits: Object.freeze(['0', '1', '2', '3', '4', '5', '6', '7', '8', '9']),
  radiusMm: 2.6,
  radiusPx: 2.6 * WARP_CONFIG.pxPerMm,
  radiusNormX: relMmToNormX(2.6),
  radiusNormY: relMmToNormY(2.6),
  box: Object.freeze({
    dx: 14,
    dy: 13,
    widthMm: 142,
    heightMm: 43,
  }),
  writeBoxDx: 36,
  writeBoxSizeMm: 6,
  rowLabelDx: 30,
  firstRowDy: 25.0,
  rowPitchMm: 8.0,
  firstColDx: 54.0,
  colPitchMm: 10.2,
});

export const STUDENT_ID_BUBBLES = Object.freeze(
  Array.from({ length: STUDENT_ID_CONFIG.digitCount }, (_, digitIndex) => {
    const dy = STUDENT_ID_CONFIG.firstRowDy + digitIndex * STUDENT_ID_CONFIG.rowPitchMm;
    return STUDENT_ID_CONFIG.digits.map((value, colIndex) => {
      const dx = STUDENT_ID_CONFIG.firstColDx + colIndex * STUDENT_ID_CONFIG.colPitchMm;
      return Object.freeze({
        id: `ID_${digitIndex}_${value}`,
        digitIndex,
        value,
        nx: relMmToNormX(dx),
        ny: relMmToNormY(dy),
      });
    });
  }).flat()
);

/**
 * 35 ta savoldan iborat javoblar jadvali konfiguratsiyasi:
 * - 1–32-savollar: 4 variant (A, B, C, D)
 * - 33–35-savollar: 6 variant (A, B, C, D, E, F)
 */
export const QUESTION_CONFIG = Object.freeze({
  questionCount: 35,
  columns: 2,
  rowsPerColumn: 18,
  options: Object.freeze(['A', 'B', 'C', 'D']),
  extendedOptions: Object.freeze(['A', 'B', 'C', 'D', 'E', 'F']),
  extendedQuestionStart: 33,
  radiusMm: 2.65,
  radiusPx: 2.65 * WARP_CONFIG.pxPerMm,
  radiusNormX: relMmToNormX(2.65),
  radiusNormY: relMmToNormY(2.65),
  box: Object.freeze({
    dx: 14,
    dy: 63,
    widthMm: 142,
    heightMm: 144,
  }),
  columnSpecs: Object.freeze([
    { column: 0, labelDx: 26.5, firstOptionDx: 38.0, optionPitchMm: 12.0 },
    { column: 1, labelDx: 101.5, firstOptionDx: 113.0, optionPitchMm: 12.0 },
  ]),
  extendedSpec: Object.freeze({
    labelDx: 95.0,
    firstOptionDx: 103.0,
    optionPitchMm: 9.4,
    firstRowDy: 188.7,
    headerLineDy: 178.8,
    headerTextDy: 183.2,
  }),
  firstRowDy: 76.2,
  rowPitchMm: 7.5,
});

/**
 * Berilgan savol raqami uchun mavjud variantlar ro‘yxatini qaytaradi.
 */
export function getOptionsForQuestion(questionNumber) {
  return questionNumber >= QUESTION_CONFIG.extendedQuestionStart
    ? QUESTION_CONFIG.extendedOptions
    : QUESTION_CONFIG.options;
}

export const QUESTION_BUBBLES = Object.freeze(
  Array.from({ length: QUESTION_CONFIG.questionCount }, (_, idx) => {
    const questionNumber = idx + 1;
    const isExtended = questionNumber >= QUESTION_CONFIG.extendedQuestionStart;
    const column = idx < QUESTION_CONFIG.rowsPerColumn ? 0 : 1;
    const row = idx % QUESTION_CONFIG.rowsPerColumn;
    const colSpec = QUESTION_CONFIG.columnSpecs[column];

    const opts = getOptionsForQuestion(questionNumber);
    const firstOptionDx = isExtended
      ? QUESTION_CONFIG.extendedSpec.firstOptionDx
      : colSpec.firstOptionDx;
    const optionPitchMm = isExtended
      ? QUESTION_CONFIG.extendedSpec.optionPitchMm
      : colSpec.optionPitchMm;
    const dy = isExtended
      ? QUESTION_CONFIG.extendedSpec.firstRowDy +
        (questionNumber - QUESTION_CONFIG.extendedQuestionStart) * QUESTION_CONFIG.rowPitchMm
      : QUESTION_CONFIG.firstRowDy + row * QUESTION_CONFIG.rowPitchMm;

    return opts.map((option, optIdx) => {
      const dx = firstOptionDx + optIdx * optionPitchMm;
      return Object.freeze({
        id: `Q${questionNumber}_${option}`,
        questionNumber,
        column,
        row,
        option,
        nx: relMmToNormX(dx),
        ny: relMmToNormY(dy),
      });
    });
  }).flat()
);

/**
 * Chop etish vizual uslubi (och kulrang konturlar skanerda ruchkani ajratish uchun).
 */
export const PRINT_STYLE = Object.freeze({
  bubbleStrokeColor: '#9ca3af',
  bubbleStrokeWidthMm: 0.35,
  bubbleLabelColor: '#94a3b8',
  anchorFillColor: '#000000',
  frameStrokeColor: '#cbd5e1',
  guideLineColor: '#e2e8f0',
  textPrimaryColor: '#0f172a',
  textMutedColor: '#475569',
});

/**
 * OpenCV OMR aniqlash parametrlari (3-bosqich skaner yadrosi uchun tayyor).
 */
export const OMR_PARAMS = Object.freeze({
  samplingRadiusFactor: 0.72,
  minFillRatio: 0.45,
  minDominanceDelta: 0.14,
  multiMarkRatio: 0.42,
  multiMarkDeltaMax: 0.12,
  idMinFillRatio: 0.42,
  idMinDominanceDelta: 0.12,
  stabilityFrames: 4,
  stabilityTolerancePx: 12,
  markerAspectMin: 0.75,
  markerAspectMax: 1.33,
  markerSolidityMin: 0.8,
  markerAreaMinRatio: 0.0004,
  markerAreaMaxRatio: 0.03,
});

/**
 * Chop etish va AR chizish uchun qatorlarga guruhlangan o‘quvchi ID doirachalari.
 */
export function getStudentIdRows() {
  return Array.from({ length: STUDENT_ID_CONFIG.digitCount }, (_, digitIndex) => {
    const dy = STUDENT_ID_CONFIG.firstRowDy + digitIndex * STUDENT_ID_CONFIG.rowPitchMm;
    const { yMm } = normalizedToPaperMm(0, relMmToNormY(dy));
    const writeBoxPos = normalizedToPaperMm(relMmToNormX(STUDENT_ID_CONFIG.writeBoxDx), 0);
    const labelPos = normalizedToPaperMm(relMmToNormX(STUDENT_ID_CONFIG.rowLabelDx), 0);

    return {
      digitIndex,
      label: `${digitIndex + 1}-raqam`,
      yMm,
      writeBoxXMm: writeBoxPos.xMm,
      labelXMm: labelPos.xMm,
      bubbles: STUDENT_ID_BUBBLES.filter((b) => b.digitIndex === digitIndex).map((b) => {
        const { xMm, yMm: bubbleYMm } = normalizedToPaperMm(b.nx, b.ny);
        const { xPx, yPx } = normalizedToWarpPx(b.nx, b.ny);
        return { ...b, xMm, yMm: bubbleYMm, xPx, yPx };
      }),
    };
  });
}

/**
 * Chop etish va AR chizish uchun 35 ta savol qatori ro‘yxati.
 */
export function getQuestionRows() {
  return Array.from({ length: QUESTION_CONFIG.questionCount }, (_, idx) => {
    const questionNumber = idx + 1;
    const isExtended = questionNumber >= QUESTION_CONFIG.extendedQuestionStart;
    const column = idx < QUESTION_CONFIG.rowsPerColumn ? 0 : 1;
    const row = idx % QUESTION_CONFIG.rowsPerColumn;
    const colSpec = QUESTION_CONFIG.columnSpecs[column];
    const dy = isExtended
      ? QUESTION_CONFIG.extendedSpec.firstRowDy +
        (questionNumber - QUESTION_CONFIG.extendedQuestionStart) * QUESTION_CONFIG.rowPitchMm
      : QUESTION_CONFIG.firstRowDy + row * QUESTION_CONFIG.rowPitchMm;
    const labelDx = isExtended ? QUESTION_CONFIG.extendedSpec.labelDx : colSpec.labelDx;
    const { yMm } = normalizedToPaperMm(0, relMmToNormY(dy));
    const { xMm: labelXMm } = normalizedToPaperMm(relMmToNormX(labelDx), 0);

    return {
      questionNumber,
      column,
      row,
      isExtended,
      options: getOptionsForQuestion(questionNumber),
      labelXMm,
      yMm,
      bubbles: QUESTION_BUBBLES.filter((b) => b.questionNumber === questionNumber).map((b) => {
        const { xMm, yMm: bubbleYMm } = normalizedToPaperMm(b.nx, b.ny);
        const { xPx, yPx } = normalizedToWarpPx(b.nx, b.ny);
        return { ...b, xMm, yMm: bubbleYMm, xPx, yPx };
      }),
    };
  });
}

function rectToRectDistanceMm(a, b) {
  const dx = Math.max(b.x1 - a.x2, a.x1 - b.x2, 0);
  const dy = Math.max(b.y1 - a.y2, a.y1 - b.y2, 0);
  return Math.hypot(dx, dy);
}

function pointToRectDistanceMm(px, py, rect) {
  const dx = Math.max(rect.x1 - px, px - rect.x2, 0);
  const dy = Math.max(rect.y1 - py, py - rect.y2, 0);
  return Math.hypot(dx, dy);
}

/**
 * Konfiguratsiyadagi barcha koordinatalar, bo‘sh joylar (quiet zone) va
 * doirachalar orasidagi masofani matematik tekshirish.
 */
export function validateSheetGeometry({ throwOnError = false } = {}) {
  const errors = [];

  const pxPerMmX = WARP_CONFIG.innerWidthPx / ANCHOR_RECT.widthMm;
  const pxPerMmY = WARP_CONFIG.innerHeightPx / ANCHOR_RECT.heightMm;
  const isotropic = Math.abs(pxPerMmX - pxPerMmY) < 1e-9;
  if (!isotropic) {
    errors.push(`Warp masshtabi izotropik emas: X=${pxPerMmX}, Y=${pxPerMmY}`);
  }

  const allBubbles = [
    ...STUDENT_ID_BUBBLES.map((b) => ({ ...b, radiusMm: STUDENT_ID_CONFIG.radiusMm })),
    ...QUESTION_BUBBLES.map((b) => ({ ...b, radiusMm: QUESTION_CONFIG.radiusMm })),
  ];

  const markerRects = ANCHOR_MARKERS.map((m) => ({
    id: m.id,
    x1: m.rectXMm,
    y1: m.rectYMm,
    x2: m.rectXMm + m.sizeMm,
    y2: m.rectYMm + m.sizeMm,
  }));

  let minQuietZoneMm = Infinity;

  for (const bubble of allBubbles) {
    if (!(bubble.nx > 0 && bubble.nx < 1 && bubble.ny > 0 && bubble.ny < 1)) {
      errors.push(`${bubble.id} normallashtirilgan chegaradan tashqarida: (${bubble.nx}, ${bubble.ny})`);
    }
    const { xMm, yMm } = normalizedToPaperMm(bubble.nx, bubble.ny);
    for (const rect of markerRects) {
      const dist = pointToRectDistanceMm(xMm, yMm, rect) - bubble.radiusMm;
      if (dist < minQuietZoneMm) minQuietZoneMm = dist;
      if (dist < 6.5) {
        errors.push(`${bubble.id} markerdan (${rect.id}) juda yaqin: ${dist.toFixed(2)} mm`);
      }
    }
  }

  const boxes = [
    { name: 'STUDENT_ID_BOX', ...STUDENT_ID_CONFIG.box },
    { name: 'QUESTION_BOX', ...QUESTION_CONFIG.box },
  ];

  for (const box of boxes) {
    const boxRect = {
      x1: ANCHOR_RECT.leftMm + box.dx,
      y1: ANCHOR_RECT.topMm + box.dy,
      x2: ANCHOR_RECT.leftMm + box.dx + box.widthMm,
      y2: ANCHOR_RECT.topMm + box.dy + box.heightMm,
    };
    for (const marker of markerRects) {
      const dist = rectToRectDistanceMm(boxRect, marker);
      if (dist < minQuietZoneMm) minQuietZoneMm = dist;
      if (dist < 6.5) {
        errors.push(`${box.name} markerdan (${marker.id}) juda yaqin: ${dist.toFixed(2)} mm`);
      }
    }
  }

  let minEdgeGapMm = Infinity;
  for (let i = 0; i < allBubbles.length; i += 1) {
    const a = allBubbles[i];
    const pa = normalizedToPaperMm(a.nx, a.ny);
    for (let j = i + 1; j < allBubbles.length; j += 1) {
      const b = allBubbles[j];
      const pb = normalizedToPaperMm(b.nx, b.ny);
      const centerDist = Math.hypot(pa.xMm - pb.xMm, pa.yMm - pb.yMm);
      const edgeGap = centerDist - (a.radiusMm + b.radiusMm);
      if (edgeGap < minEdgeGapMm) minEdgeGapMm = edgeGap;
      if (edgeGap < 2.0) {
        errors.push(`${a.id} va ${b.id} orasidagi masofa juda kichik: ${edgeGap.toFixed(2)} mm`);
      }
    }
  }

  const result = {
    ok: errors.length === 0,
    errors,
    stats: {
      totalBubbles: allBubbles.length,
      studentIdBubbles: STUDENT_ID_BUBBLES.length,
      questionBubbles: QUESTION_BUBBLES.length,
      minEdgeGapMm: Number(minEdgeGapMm.toFixed(2)),
      minQuietZoneMm: Number(minQuietZoneMm.toFixed(2)),
      pxPerMm: pxPerMmX,
      isotropic,
      warpTotalPx: `${WARP_CONFIG.totalWidthPx}x${WARP_CONFIG.totalHeightPx}`,
    },
  };

  if (throwOnError && !result.ok) {
    throw new Error(`Geometriya tekshiruvi muvaffaqiyatsiz:\n${errors.join('\n')}`);
  }

  return result;
}
