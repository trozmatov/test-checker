import {
  WARP_CONFIG,
  OMR_PARAMS,
  QUESTION_CONFIG,
  QUESTION_BUBBLES,
  STUDENT_ID_CONFIG,
  getWarpDestinationPoints,
  getStudentIdRows,
  getQuestionRows,
  getOptionsForQuestion,
  normalizedToWarpPx,
} from '../config/sheetConfig.js';

/**
 * 4 ta burchak nuqtani [TL, TR, BR, BL] tartibida saralash.
 */
export function orderCorners(points) {
  if (!Array.isArray(points) || points.length !== 4) {
    throw new Error('orderCorners uchun aniq 4 ta nuqta talab qilinadi.');
  }

  const sums = points.map((p, idx) => ({ idx, val: p.x + p.y }));
  const diffs = points.map((p, idx) => ({ idx, val: p.y - p.x }));

  const tlIdx = sums.reduce((best, cur) => (cur.val < best.val ? cur : best)).idx;
  const brIdx = sums.reduce((best, cur) => (cur.val > best.val ? cur : best)).idx;
  const trIdx = diffs.reduce((best, cur) => (cur.val < best.val ? cur : best)).idx;
  const blIdx = diffs.reduce((best, cur) => (cur.val > best.val ? cur : best)).idx;

  const unique = new Set([tlIdx, trIdx, brIdx, blIdx]);
  if (unique.size === 4) {
    return [points[tlIdx], points[trIdx], points[brIdx], points[blIdx]];
  }

  // Kuchli burilish holatlari uchun markaziy burchak bo‘yicha zaxira saralash
  const cx = points.reduce((acc, p) => acc + p.x, 0) / 4;
  const cy = points.reduce((acc, p) => acc + p.y, 0) / 4;
  const sorted = [...points].sort(
    (a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx)
  );

  let startIdx = 0;
  let minSum = Infinity;
  for (let i = 0; i < sorted.length; i += 1) {
    const s = sorted[i].x + sorted[i].y;
    if (s < minSum) {
      minSum = s;
      startIdx = i;
    }
  }

  return [
    sorted[startIdx % 4],
    sorted[(startIdx + 1) % 4],
    sorted[(startIdx + 2) % 4],
    sorted[(startIdx + 3) % 4],
  ];
}

/**
 * Qator ichidagi doirachalar qoralik ulushi (fillRatio) bo‘yicha aqlli aniqlash.
 */
export function classifyRow(
  measurements,
  {
    minFillRatio = OMR_PARAMS.minFillRatio,
    minDominanceDelta = OMR_PARAMS.minDominanceDelta,
    multiMarkRatio = OMR_PARAMS.multiMarkRatio,
    multiMarkDeltaMax = OMR_PARAMS.multiMarkDeltaMax,
  } = {}
) {
  const sorted = [...measurements].sort((a, b) => b.fillRatio - a.fillRatio);
  const top1 = sorted[0] ?? { value: null, fillRatio: 0 };
  const top2 = sorted[1] ?? null;

  const lowHalf =
    sorted.length >= 4
      ? sorted.slice(Math.ceil(sorted.length / 2))
      : sorted.length > 0
        ? [sorted[sorted.length - 1]]
        : [];
  const rowBaseline =
    lowHalf.length > 0
      ? lowHalf.reduce((sum, item) => sum + item.fillRatio, 0) / lowHalf.length
      : 0;

  const netTop1 = top1.fillRatio - rowBaseline;
  const netTop2 = top2 ? top2.fillRatio - rowBaseline : 0;
  const delta = top2 ? top1.fillRatio - top2.fillRatio : top1.fillRatio;

  const isAbsoluteMarked = top1.fillRatio >= minFillRatio;
  const isRelativeMarked =
    top1.fillRatio >= 0.22 &&
    netTop1 >= 0.16 &&
    delta >= Math.max(0.11, minDominanceDelta * 0.75) &&
    netTop1 >= Math.max(0.16, netTop2 * 2.4);

  if (!isAbsoluteMarked && !isRelativeMarked) {
    return {
      status: 'BLANK',
      selected: null,
      markedValues: [],
      top1,
      top2,
      scores: measurements,
    };
  }

  const multiFilterCutoff = Math.min(multiMarkRatio, Math.max(0.22, rowBaseline + 0.15));
  const isSecondStrongAbsolute =
    Boolean(top2) && top2.fillRatio >= Math.max(0.45, multiMarkRatio) && netTop2 >= 0.28;
  const isSecondCloseCompetitor =
    Boolean(top2) &&
    top2.fillRatio >= multiFilterCutoff &&
    netTop2 >= 0.14 &&
    (top2.fillRatio >= top1.fillRatio * 0.62 ||
      delta < Math.min(minDominanceDelta, multiMarkDeltaMax + 0.04));
  const isSecondAlsoFilled = isSecondStrongAbsolute || isSecondCloseCompetitor;

  if (isSecondAlsoFilled) {
    const markedValues = measurements
      .filter((m) => m.fillRatio >= multiFilterCutoff)
      .map((m) => m.value);

    return {
      status: 'MULTI',
      selected: 'MULTI',
      markedValues: markedValues.length >= 2 ? markedValues : [top1.value, top2.value],
      top1,
      top2,
      scores: measurements,
    };
  }

  if (top2 && !(isAbsoluteMarked && delta >= minDominanceDelta) && delta < Math.max(0.1, minDominanceDelta * 0.75)) {
    return {
      status: 'BLANK',
      selected: null,
      markedValues: [],
      top1,
      top2,
      scores: measurements,
    };
  }

  return {
    status: 'MARKED',
    selected: top1.value,
    markedValues: [top1.value],
    top1,
    top2,
    scores: measurements,
  };
}

/**
 * O‘quvchi javoblarini faol test kaliti bilan solishtirib baholash.
 */
export function gradeAnswers(studentAnswers, answerKey, pointsPerQuestion = 1) {
  const totalQuestions = Math.min(
    QUESTION_CONFIG.questionCount,
    Array.isArray(answerKey) && answerKey.length > 0 ? answerKey.length : QUESTION_CONFIG.questionCount
  );

  let correctCount = 0;
  let wrongCount = 0;
  let blankCount = 0;
  let multiCount = 0;

  const items = [];

  for (let i = 0; i < totalQuestions; i += 1) {
    const rawAns = studentAnswers?.[i] ?? 'BLANK';
    const studentAnswer = rawAns || 'BLANK';
    const correctAnswer = answerKey?.[i] ?? 'A';

    let status;
    if (studentAnswer === 'BLANK') {
      status = 'BLANK';
      blankCount += 1;
    } else if (studentAnswer === 'MULTI') {
      status = 'MULTI';
      multiCount += 1;
    } else if (studentAnswer === correctAnswer) {
      status = 'CORRECT';
      correctCount += 1;
    } else {
      status = 'WRONG';
      wrongCount += 1;
    }

    items.push({
      questionNumber: i + 1,
      options: getOptionsForQuestion(i + 1),
      studentAnswer,
      correctAnswer,
      status,
    });
  }

  const pts = Number(pointsPerQuestion) > 0 ? Number(pointsPerQuestion) : 1;
  const score = Number((correctCount * pts).toFixed(2));
  const maxScore = Number((totalQuestions * pts).toFixed(2));
  const percentage = totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 0;

  return {
    items,
    correctCount,
    wrongCount,
    blankCount,
    multiCount,
    totalQuestions,
    score,
    maxScore,
    percentage,
  };
}

/**
 * Jonli kamerada 4 ta burchak ketma-ket bir necha kadrda barqaror ushlanishini nazorat qiladi.
 */
export class StabilityTracker {
  constructor({ requiredFrames = OMR_PARAMS.stabilityFrames, toleranceRatio = 0.02 } = {}) {
    this.requiredFrames = requiredFrames;
    this.toleranceRatio = toleranceRatio;
    this.stableCount = 0;
    this.lastCorners = null;
  }

  reset() {
    this.stableCount = 0;
    this.lastCorners = null;
  }

  update(corners, frameWidth, frameHeight) {
    if (!Array.isArray(corners) || corners.length !== 4) {
      this.reset();
      return {
        stableCount: 0,
        requiredFrames: this.requiredFrames,
        progress: 0,
        locked: false,
      };
    }

    const maxShiftPx = Math.max(8, Math.min(frameWidth || 640, frameHeight || 480) * this.toleranceRatio);

    if (!this.lastCorners) {
      this.lastCorners = corners.map((c) => ({ x: c.x, y: c.y }));
      this.stableCount = 1;
    } else {
      const isClose = corners.every(
        (c, idx) => Math.hypot(c.x - this.lastCorners[idx].x, c.y - this.lastCorners[idx].y) <= maxShiftPx
      );
      this.lastCorners = corners.map((c) => ({ x: c.x, y: c.y }));
      this.stableCount = isClose ? this.stableCount + 1 : 1;
    }

    const capped = Math.min(this.stableCount, this.requiredFrames);
    return {
      stableCount: capped,
      requiredFrames: this.requiredFrames,
      progress: Math.min(1, capped / this.requiredFrames),
      locked: this.stableCount >= this.requiredFrames,
    };
  }
}

function isConvexQuad(pts) {
  let sign = 0;
  for (let i = 0; i < 4; i += 1) {
    const a = pts[i];
    const b = pts[(i + 1) % 4];
    const c = pts[(i + 2) % 4];
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cross) < 1e-3) return false;
    const curSign = cross > 0 ? 1 : -1;
    if (sign === 0) sign = curSign;
    else if (sign !== curSign) return false;
  }
  return true;
}

function polygonArea(pts) {
  let sum = 0;
  for (let i = 0; i < pts.length; i += 1) {
    const p1 = pts[i];
    const p2 = pts[(i + 1) % pts.length];
    sum += p1.x * p2.y - p2.x * p1.y;
  }
  return Math.abs(sum) * 0.5;
}

function dist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function extractMarkerCandidates(cv, gray, thresh, imgWidth, imgHeight) {
  const imgArea = imgWidth * imgHeight;
  const kernel = cv.Mat.ones(3, 3, cv.CV_8U);
  const closed = new cv.Mat();
  const contours = new cv.MatVector();
  const hierarchy = new cv.Mat();

  try {
    cv.morphologyEx(thresh, closed, cv.MORPH_CLOSE, kernel);
    cv.findContours(closed, contours, hierarchy, cv.RETR_LIST, cv.CHAIN_APPROX_SIMPLE);

    const minArea = Math.max(36, imgArea * 0.0002);
    const maxArea = imgArea * 0.045;
    const rawCandidates = [];

    for (let i = 0; i < contours.size(); i += 1) {
      const contour = contours.get(i);
      const approx = new cv.Mat();
      const hull = new cv.Mat();

      try {
        const area = cv.contourArea(contour);
        if (area < minArea || area > maxArea) continue;

        const perimeter = cv.arcLength(contour, true);
        if (perimeter <= 0) continue;

        cv.approxPolyDP(contour, approx, 0.045 * perimeter, true);
        if (approx.rows < 4 || approx.rows > 6) continue;

        const rect = cv.minAreaRect(contour);
        const rw = rect.size.width;
        const rh = rect.size.height;
        if (rw < 4 || rh < 4) continue;

        const minSide = Math.min(rw, rh);
        const maxSide = Math.max(rw, rh);
        const aspect = minSide / maxSide;
        if (aspect < 0.62) continue;

        const rectangularity = area / (rw * rh);
        if (rectangularity < 0.68) continue;

        cv.convexHull(contour, hull, false, true);
        const hullArea = cv.contourArea(hull);
        const solidity = hullArea > 0 ? area / hullArea : 0;
        if (solidity < OMR_PARAMS.markerSolidityMin) continue;

        const bound = cv.boundingRect(contour);
        const roiBin = thresh.roi(bound);
        let fillMean = 0;
        try {
          fillMean = cv.mean(roiBin)[0];
        } finally {
          roiBin.delete();
        }
        if (fillMean < 155) continue;

        // Marker atrofida yorug‘ oq bo‘sh joy (quiet zone) borligini tekshirish
        const pad = Math.max(4, Math.round(Math.max(bound.width, bound.height) * 0.35));
        const ox1 = Math.max(0, bound.x - pad);
        const oy1 = Math.max(0, bound.y - pad);
        const ox2 = Math.min(imgWidth, bound.x + bound.width + pad);
        const oy2 = Math.min(imgHeight, bound.y + bound.height + pad);
        const outerRect = new cv.Rect(ox1, oy1, ox2 - ox1, oy2 - oy1);

        const innerAreaPx = bound.width * bound.height;
        const outerAreaPx = outerRect.width * outerRect.height;
        let ringContrast = 0;
        if (outerAreaPx > innerAreaPx) {
          const roiInnerGray = gray.roi(bound);
          const roiOuterGray = gray.roi(outerRect);
          try {
            const innerGrayMean = cv.mean(roiInnerGray)[0];
            const outerGrayMean = cv.mean(roiOuterGray)[0];
            const ringMean =
              (outerGrayMean * outerAreaPx - innerGrayMean * innerAreaPx) /
              (outerAreaPx - innerAreaPx);
            ringContrast = ringMean - innerGrayMean;
          } finally {
            roiInnerGray.delete();
            roiOuterGray.delete();
          }
          if (ringContrast < 26) continue;
        }

        const moments = cv.moments(contour);
        if (moments.m00 <= 0) continue;
        const cx = moments.m10 / moments.m00;
        const cy = moments.m01 / moments.m00;

        const contrastBonus = Math.min(1, ringContrast / 120) * 0.15;
        const score = aspect * 0.3 + solidity * 0.3 + rectangularity * 0.25 + contrastBonus;
        rawCandidates.push({ x: cx, y: cy, area, score, aspect, solidity });
      } finally {
        approx.delete();
        hull.delete();
        contour.delete();
      }
    }

    rawCandidates.sort((a, b) => b.score - a.score);
    const deduped = [];
    const dedupDist = Math.max(10, Math.min(imgWidth, imgHeight) * 0.015);
    for (const cand of rawCandidates) {
      const duplicate = deduped.some((existing) => dist(existing, cand) < dedupDist);
      if (!duplicate) deduped.push(cand);
    }
    return deduped;
  } finally {
    kernel.delete();
    closed.delete();
    contours.delete();
    hierarchy.delete();
  }
}

function findBestAnchorQuad(deduped, imgArea) {
  if (deduped.length < 4) {
    return { found: false, corners: null, candidateCount: deduped.length, quadAreaRatio: 0 };
  }

  const topCands = deduped.slice(0, 14);
  const idealRatio = 170 / 220; // 0.7727 (A4 tayanch to‘rtburchak nisbati)
  let bestQuad = null;
  let bestQuadScore = -Infinity;
  let bestQuadAreaRatio = 0;

  for (let a = 0; a < topCands.length - 3; a += 1) {
    for (let b = a + 1; b < topCands.length - 2; b += 1) {
      for (let c = b + 1; c < topCands.length - 1; c += 1) {
        for (let d = c + 1; d < topCands.length; d += 1) {
          const combo = [topCands[a], topCands[b], topCands[c], topCands[d]];
          const areas = combo.map((p) => p.area);
          const areaRatioMarkers = Math.max(...areas) / Math.min(...areas);
          if (areaRatioMarkers > 3.2) continue;

          const ordered = orderCorners(combo);
          if (!isConvexQuad(ordered)) continue;

          const qArea = polygonArea(ordered);
          const qAreaRatio = qArea / imgArea;
          if (qAreaRatio < 0.08) continue;

          const topLen = dist(ordered[0], ordered[1]);
          const rightLen = dist(ordered[1], ordered[2]);
          const bottomLen = dist(ordered[2], ordered[3]);
          const leftLen = dist(ordered[3], ordered[0]);

          const horizBalance = Math.min(topLen, bottomLen) / Math.max(topLen, bottomLen);
          const vertBalance = Math.min(leftLen, rightLen) / Math.max(leftLen, rightLen);
          if (horizBalance < 0.55 || vertBalance < 0.55) continue;

          const avgWidth = (topLen + bottomLen) * 0.5;
          const avgHeight = (leftLen + rightLen) * 0.5;
          const quadAspect = avgWidth / Math.max(1, avgHeight);
          if (quadAspect < 0.48 || quadAspect > 1.25) continue;

          const aspectFit = 1 - Math.min(1, Math.abs(quadAspect - idealRatio) / idealRatio);
          const avgCandScore = combo.reduce((s, p) => s + p.score, 0) / 4;
          const totalScore =
            qAreaRatio * 2.2 + horizBalance * 1.1 + vertBalance * 1.1 + aspectFit * 1.5 + avgCandScore;

          if (totalScore > bestQuadScore) {
            bestQuadScore = totalScore;
            bestQuad = ordered.map((p) => ({ x: p.x, y: p.y, area: p.area }));
            bestQuadAreaRatio = qAreaRatio;
          }
        }
      }
    }
  }

  if (!bestQuad) {
    return { found: false, corners: null, candidateCount: deduped.length, quadAreaRatio: 0 };
  }

  return {
    found: true,
    corners: bestQuad,
    candidateCount: deduped.length,
    quadAreaRatio: bestQuadAreaRatio,
  };
}

function refineCornerCentroid(grayMat, pt) {
  const r = Math.max(6, Math.round(Math.sqrt(pt.area || 400) * 0.7));
  const xMin = Math.max(0, Math.round(pt.x - r));
  const yMin = Math.max(0, Math.round(pt.y - r));
  const xMax = Math.min(grayMat.cols - 1, Math.round(pt.x + r));
  const yMax = Math.min(grayMat.rows - 1, Math.round(pt.y + r));

  let minVal = 255;
  let maxVal = 0;
  for (let y = yMin; y <= yMax; y += 1) {
    for (let x = xMin; x <= xMax; x += 1) {
      const v = grayMat.ucharAt(y, x);
      if (v < minVal) minVal = v;
      if (v > maxVal) maxVal = v;
    }
  }

  const cutoff = minVal + (maxVal - minVal) * 0.45;
  let sumW = 0;
  let sumX = 0;
  let sumY = 0;
  for (let y = yMin; y <= yMax; y += 1) {
    for (let x = xMin; x <= xMax; x += 1) {
      const v = grayMat.ucharAt(y, x);
      if (v <= cutoff) {
        const w = cutoff - v + 1;
        sumW += w;
        sumX += x * w;
        sumY += y * w;
      }
    }
  }

  if (sumW <= 0) return { x: pt.x, y: pt.y };
  return { x: sumX / sumW, y: sumY / sumW };
}

/**
 * 4 ta qora tayanch kvadrat markazini OpenCV orqali aniqlash (adaptive + Otsu zaxira + sub-pixel markaz).
 */
export function detectAnchorMarkers(cv, rgbaMat) {
  const imgWidth = rgbaMat.cols;
  const imgHeight = rgbaMat.rows;
  const imgArea = imgWidth * imgHeight;

  const gray = new cv.Mat();
  const blurred = new cv.Mat();
  const thresh = new cv.Mat();
  const otsuThresh = new cv.Mat();

  try {
    cv.cvtColor(rgbaMat, gray, cv.COLOR_RGBA2GRAY);
    cv.GaussianBlur(gray, blurred, new cv.Size(5, 5), 0);

    let blockSize = Math.round(Math.min(imgWidth, imgHeight) * 0.095);
    if (blockSize % 2 === 0) blockSize += 1;
    blockSize = Math.max(25, Math.min(131, blockSize));

    cv.adaptiveThreshold(
      blurred,
      thresh,
      255,
      cv.ADAPTIVE_THRESH_GAUSSIAN_C,
      cv.THRESH_BINARY_INV,
      blockSize,
      10
    );

    const adaptiveCands = extractMarkerCandidates(cv, gray, thresh, imgWidth, imgHeight);
    let quadResult = findBestAnchorQuad(adaptiveCands, imgArea);

    if (!quadResult.found) {
      cv.threshold(blurred, otsuThresh, 0, 255, cv.THRESH_BINARY_INV | cv.THRESH_OTSU);
      const otsuCands = extractMarkerCandidates(cv, gray, otsuThresh, imgWidth, imgHeight);
      const otsuResult = findBestAnchorQuad(otsuCands, imgArea);
      if (otsuResult.found) {
        quadResult = otsuResult;
      }
    }

    if (!quadResult.found) {
      return quadResult;
    }

    const refinedCorners = quadResult.corners.map((pt) => refineCornerCentroid(gray, pt));
    return {
      found: true,
      corners: refinedCorners,
      candidateCount: quadResult.candidateCount,
      quadAreaRatio: quadResult.quadAreaRatio,
    };
  } finally {
    gray.delete();
    blurred.delete();
    thresh.delete();
    otsuThresh.delete();
  }
}

function measureCircleFusedAt(normGrayMat, binaryMat, centerX, centerY, radiusPx) {
  const cx = Math.round(centerX);
  const cy = Math.round(centerY);
  const r = Math.max(2, Math.round(radiusPx));
  const rSq = r * r;

  const yMin = Math.max(0, cy - r);
  const yMax = Math.min(binaryMat.rows - 1, cy + r);
  const xMin = Math.max(0, cx - r);
  const xMax = Math.min(binaryMat.cols - 1, cx + r);

  let total = 0;
  let filled = 0;
  let darknessSum = 0;

  for (let y = yMin; y <= yMax; y += 1) {
    const dy = y - cy;
    const dySq = dy * dy;
    for (let x = xMin; x <= xMax; x += 1) {
      const dx = x - cx;
      if (dx * dx + dySq <= rSq) {
        total += 1;
        if (binaryMat.ucharAt(y, x) > 127) {
          filled += 1;
        }
        const g = normGrayMat.ucharAt(y, x);
        const dark = Math.max(0, Math.min(1, (240 - g) / 170));
        darknessSum += dark;
      }
    }
  }

  if (total === 0) return 0;
  const binRatio = filled / total;
  const darknessMean = darknessSum / total;
  return 0.55 * darknessMean + 0.45 * binRatio;
}

/**
 * Qog‘oz biroz egilgan yoki bosma siljish bo‘lganda doiracha markazini ±2 px
 * doirada mikro-moslashtirib kombinatsiyalangan qoralik balini o‘lchaydi.
 */
function measureBubbleFillMicroAligned(normGrayMat, binaryMat, centerX, centerY, radiusPx) {
  const offsets = [
    [0, 0],
    [-2, 0],
    [2, 0],
    [0, -2],
    [0, 2],
  ];
  let best = 0;
  for (const [ox, oy] of offsets) {
    const score = measureCircleFusedAt(normGrayMat, binaryMat, centerX + ox, centerY + oy, radiusPx);
    if (score > best) best = score;
  }
  return best;
}

/**
 * Kadr fokus keskinligini (Laplacian dispersiyasi) hisoblash.
 */
export function computeSharpnessScore(cv, rgbaMat) {
  const gray = new cv.Mat();
  let resized = null;
  const lap = new cv.Mat();
  const mean = new cv.Mat();
  const stddev = new cv.Mat();

  try {
    cv.cvtColor(rgbaMat, gray, cv.COLOR_RGBA2GRAY);
    let target = gray;
    const maxDim = Math.max(gray.cols, gray.rows);
    if (maxDim > 640) {
      const scale = 640 / maxDim;
      resized = new cv.Mat();
      cv.resize(
        gray,
        resized,
        new cv.Size(Math.max(1, Math.round(gray.cols * scale)), Math.max(1, Math.round(gray.rows * scale))),
        0,
        0,
        cv.INTER_AREA
      );
      target = resized;
    }

    cv.Laplacian(target, lap, cv.CV_64F);
    cv.meanStdDev(lap, mean, stddev);
    const std = stddev.doubleAt(0, 0);
    return Number((std * std).toFixed(2));
  } finally {
    gray.delete();
    if (resized) resized.delete();
    lap.delete();
    mean.delete();
    stddev.delete();
  }
}

/**
 * Varaq fonining bo‘sh doirachalari va bo‘yalgan siyoh darajasiga qarab
 * och ruchka/qalam uchun moslashuvchan chegara hisoblash.
 */
export function computeAdaptiveThresholds(rowsMeasurements, baseParams = OMR_PARAMS) {
  const allRatios = rowsMeasurements
    .flat()
    .map((m) => m.fillRatio)
    .filter((v) => Number.isFinite(v))
    .sort((a, b) => a - b);

  if (allRatios.length === 0) {
    return { ...baseParams, emptyBaseline: 0, inkLevel: null };
  }

  const lowCount = Math.max(1, Math.floor(allRatios.length * 0.65));
  const emptyBaseline = allRatios[Math.floor(lowCount * 0.5)];

  const markedMaxes = rowsMeasurements
    .map((row) => Math.max(...row.map((m) => m.fillRatio)))
    .filter((v) => v >= emptyBaseline + 0.18)
    .sort((a, b) => a - b);

  if (markedMaxes.length < 3) {
    return {
      ...baseParams,
      emptyBaseline: Number(emptyBaseline.toFixed(3)),
      inkLevel: null,
    };
  }

  const p80Idx = Math.min(markedMaxes.length - 1, Math.floor(markedMaxes.length * 0.8));
  const inkLevel = markedMaxes[p80Idx];
  const spread = Math.max(0.01, inkLevel - emptyBaseline);

  const rawMinFill = emptyBaseline + spread * 0.56;
  const minFillRatio = Number(Math.max(0.28, Math.min(baseParams.minFillRatio, rawMinFill)).toFixed(3));
  const minDominanceDelta = Number(
    Math.max(0.1, Math.min(baseParams.minDominanceDelta, spread * 0.32)).toFixed(3)
  );
  const multiMarkRatio = Number(
    Math.max(0.26, Math.min(baseParams.multiMarkRatio, minFillRatio - 0.03)).toFixed(3)
  );

  return {
    ...baseParams,
    minFillRatio,
    minDominanceDelta,
    multiMarkRatio,
    emptyBaseline: Number(emptyBaseline.toFixed(3)),
    inkLevel: Number(inkLevel.toFixed(3)),
  };
}

/**
 * RGBA OpenCV Mat obyektidan burchaklarni topish, tekislash va barcha 186 doirachani o‘qish.
 */
export function scanAnswerSheetMat(cv, srcMat, answerKey, pointsPerQuestion = 1) {
  let workingRgba = srcMat;
  let downscaled = null;
  let scaleFactor = 1;

  const maxDim = Math.max(srcMat.cols, srcMat.rows);
  if (maxDim > 1600) {
    scaleFactor = 1600 / maxDim;
    downscaled = new cv.Mat();
    cv.resize(
      srcMat,
      downscaled,
      new cv.Size(Math.round(srcMat.cols * scaleFactor), Math.round(srcMat.rows * scaleFactor)),
      0,
      0,
      cv.INTER_AREA
    );
    workingRgba = downscaled;
  }

  let srcTri = null;
  let dstTri = null;
  let M = null;
  let channels = null;
  let chR = null;
  let chG = null;
  let bgKernel = null;
  const warpedRgba = new cv.Mat();
  const inkGray = new cv.Mat();
  const bgClosed = new cv.Mat();
  const bgEst = new cv.Mat();
  const normGray = new cv.Mat();
  const warpedBlur = new cv.Mat();
  const warpedBin = new cv.Mat();

  try {
    const sharpness = computeSharpnessScore(cv, workingRgba);
    const detection = detectAnchorMarkers(cv, workingRgba);
    if (!detection.found) {
      return {
        ok: false,
        error:
          '4 ta burchak tayanch markeri topilmadi. Qog‘oz to‘liq kadrda, soya-yorug‘siz va tekis joylashganiga ishonch hosil qiling.',
      };
    }

    const [tl, tr, br, bl] = detection.corners;
    srcTri = cv.matFromArray(4, 1, cv.CV_32FC2, [tl.x, tl.y, tr.x, tr.y, br.x, br.y, bl.x, bl.y]);
    dstTri = cv.matFromArray(4, 1, cv.CV_32FC2, getWarpDestinationPoints().flat());
    M = cv.getPerspectiveTransform(srcTri, dstTri);

    const warpSize = new cv.Size(WARP_CONFIG.totalWidthPx, WARP_CONFIG.totalHeightPx);
    cv.warpPerspective(
      workingRgba,
      warpedRgba,
      M,
      warpSize,
      cv.INTER_LINEAR,
      cv.BORDER_CONSTANT,
      new cv.Scalar(255, 255, 255, 255)
    );

    // Ko‘k va qora ruchkani yaqqol ajratish uchun min(R, G) + morfologik oq fon baholash
    channels = new cv.MatVector();
    cv.split(warpedRgba, channels);
    chR = channels.get(0);
    chG = channels.get(1);
    cv.min(chR, chG, inkGray);

    bgKernel = cv.getStructuringElement(cv.MORPH_ELLIPSE, new cv.Size(31, 31));
    cv.morphologyEx(inkGray, bgClosed, cv.MORPH_CLOSE, bgKernel);
    cv.GaussianBlur(bgClosed, bgEst, new cv.Size(31, 31), 0);
    cv.divide(inkGray, bgEst, normGray, 255, cv.CV_8U);
    cv.GaussianBlur(normGray, warpedBlur, new cv.Size(3, 3), 0);
    cv.threshold(warpedBlur, warpedBin, 210, 255, cv.THRESH_BINARY_INV);

    // Savollar doirachalarini mikro-moslashtirish va kombinatsiyalangan qoralik bilan o‘qish
    const qSampleRadius = QUESTION_CONFIG.radiusPx * 0.6;
    const questionRows = getQuestionRows();
    const rawQuestionMeasurements = questionRows.map((row) =>
      row.bubbles.map((b) => ({
        value: b.option,
        fillRatio: measureBubbleFillMicroAligned(normGray, warpedBin, b.xPx, b.yPx, qSampleRadius),
      }))
    );

    const adaptiveParams = computeAdaptiveThresholds(rawQuestionMeasurements, OMR_PARAMS);

    // O‘quvchi 4 xonali ID raqamini o‘qish
    const idSampleRadius = STUDENT_ID_CONFIG.radiusPx * 0.6;
    const idMinFill = Math.min(OMR_PARAMS.idMinFillRatio, adaptiveParams.minFillRatio);
    const idMinDelta = Math.min(OMR_PARAMS.idMinDominanceDelta, adaptiveParams.minDominanceDelta);

    const studentIdRows = getStudentIdRows();
    const studentIdRowsResult = studentIdRows.map((row) => {
      const measurements = row.bubbles.map((b) => ({
        value: b.value,
        fillRatio: measureBubbleFillMicroAligned(normGray, warpedBin, b.xPx, b.yPx, idSampleRadius),
      }));
      const classified = classifyRow(measurements, {
        minFillRatio: idMinFill,
        minDominanceDelta: idMinDelta,
        multiMarkRatio: adaptiveParams.multiMarkRatio,
        multiMarkDeltaMax: OMR_PARAMS.multiMarkDeltaMax,
      });
      return {
        digitIndex: row.digitIndex,
        ...classified,
      };
    });

    const studentCode = studentIdRowsResult
      .map((r) => (r.status === 'MARKED' && r.selected !== null ? r.selected : '?'))
      .join('');

    const questionRowsResult = questionRows.map((row, idx) => {
      const classified = classifyRow(rawQuestionMeasurements[idx], adaptiveParams);
      return {
        questionNumber: row.questionNumber,
        ...classified,
      };
    });

    const studentAnswers = questionRowsResult.map((r) => {
      if (r.status === 'MARKED') return r.selected;
      if (r.status === 'MULTI') return 'MULTI';
      return 'BLANK';
    });

    const grading = gradeAnswers(studentAnswers, answerKey, pointsPerQuestion);

    const warpedPixels = new Uint8ClampedArray(warpedRgba.data);
    const warpedImageData =
      typeof ImageData !== 'undefined'
        ? new ImageData(warpedPixels, WARP_CONFIG.totalWidthPx, WARP_CONFIG.totalHeightPx)
        : {
            data: warpedPixels,
            width: WARP_CONFIG.totalWidthPx,
            height: WARP_CONFIG.totalHeightPx,
          };

    const originalCorners = detection.corners.map((p) => ({
      x: p.x / scaleFactor,
      y: p.y / scaleFactor,
    }));

    return {
      ok: true,
      corners: originalCorners,
      warpedImageData,
      studentCode,
      studentIdRowsResult,
      questionRowsResult,
      studentAnswers,
      grading,
      diagnostics: {
        sharpness,
        emptyBaseline: adaptiveParams.emptyBaseline,
        inkLevel: adaptiveParams.inkLevel,
        appliedMinFillRatio: adaptiveParams.minFillRatio,
      },
    };
  } finally {
    if (downscaled) downscaled.delete();
    if (srcTri) srcTri.delete();
    if (dstTri) dstTri.delete();
    if (M) M.delete();
    if (chR) chR.delete();
    if (chG) chG.delete();
    if (channels) channels.delete();
    if (bgKernel) bgKernel.delete();
    warpedRgba.delete();
    inkGray.delete();
    bgClosed.delete();
    bgEst.delete();
    normGray.delete();
    warpedBlur.delete();
    warpedBin.delete();
  }
}

/**
 * Kanvasdagi tasvirdan burchaklarni topish, tekislash va barcha 186 doirachani o‘qish.
 */
export function scanAnswerSheet(cv, sourceCanvas, answerKey, pointsPerQuestion = 1) {
  const srcMat = cv.imread(sourceCanvas);
  try {
    return scanAnswerSheetMat(cv, srcMat, answerKey, pointsPerQuestion);
  } finally {
    srcMat.delete();
  }
}

/**
 * Tekislangan varaq ustiga AR natija (yashil/qizil/ko‘k) chizish.
 */
export function drawArOverlay(
  canvas,
  warpedImageData,
  grading,
  studentIdRowsResult = [],
  questionRowsResult = [],
  { selectedQuestion = null } = {}
) {
  if (!canvas || !warpedImageData) return;

  canvas.width = WARP_CONFIG.totalWidthPx;
  canvas.height = WARP_CONFIG.totalHeightPx;

  const ctx = canvas.getContext('2d');
  ctx.putImageData(warpedImageData, 0, 0);

  // O‘quvchi ID raqamlarini belgilash
  const idRows = getStudentIdRows();
  studentIdRowsResult.forEach((res, idx) => {
    const row = idRows[idx];
    if (!row) return;
    if (res.status === 'MARKED' && res.selected !== null) {
      const bubble = row.bubbles.find((b) => b.value === res.selected);
      if (bubble) {
        ctx.beginPath();
        ctx.arc(bubble.xPx, bubble.yPx, STUDENT_ID_CONFIG.radiusPx + 2, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(6, 182, 212, 0.22)';
        ctx.fill();
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#0891b2';
        ctx.stroke();
      }
    } else if (res.status === 'MULTI') {
      res.markedValues.forEach((val) => {
        const bubble = row.bubbles.find((b) => b.value === val);
        if (bubble) {
          ctx.beginPath();
          ctx.arc(bubble.xPx, bubble.yPx, STUDENT_ID_CONFIG.radiusPx + 2, 0, Math.PI * 2);
          ctx.lineWidth = 3;
          ctx.strokeStyle = '#f59e0b';
          ctx.stroke();
        }
      });
    }
  });

  // 30 ta savol natijasini yashil/qizil/ko‘k bilan ko‘rsatish
  const qRows = getQuestionRows();
  const r = QUESTION_CONFIG.radiusPx + 2;

  grading.items.forEach((item, idx) => {
    const row = qRows[idx];
    if (!row) return;

    if (selectedQuestion === item.questionNumber) {
      const firstB = row.bubbles[0];
      const lastB = row.bubbles[row.bubbles.length - 1];
      ctx.fillStyle = 'rgba(14, 165, 233, 0.1)';
      ctx.fillRect(
        firstB.xPx - r - 8,
        firstB.yPx - r - 4,
        lastB.xPx - firstB.xPx + (r + 8) * 2,
        (r + 4) * 2
      );
    }

    if (item.status === 'CORRECT') {
      const bubble = row.bubbles.find((b) => b.option === item.studentAnswer);
      if (bubble) {
        ctx.beginPath();
        ctx.arc(bubble.xPx, bubble.yPx, r, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(16, 185, 129, 0.24)';
        ctx.fill();
        ctx.lineWidth = 4;
        ctx.strokeStyle = '#10b981';
        ctx.stroke();
      }
      return;
    }

    // Xato javob(lar)ga qizil aylana
    if (item.status === 'WRONG') {
      const wrongBubble = row.bubbles.find((b) => b.option === item.studentAnswer);
      if (wrongBubble) {
        ctx.beginPath();
        ctx.arc(wrongBubble.xPx, wrongBubble.yPx, r, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(239, 68, 68, 0.24)';
        ctx.fill();
        ctx.lineWidth = 4;
        ctx.strokeStyle = '#ef4444';
        ctx.stroke();
      }
    } else if (item.status === 'MULTI') {
      const marked = questionRowsResult[idx]?.markedValues ?? [];
      const targetBubbles =
        marked.length > 0 ? row.bubbles.filter((b) => marked.includes(b.option)) : row.bubbles;
      targetBubbles.forEach((b) => {
        ctx.beginPath();
        ctx.arc(b.xPx, b.yPx, r, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(239, 68, 68, 0.22)';
        ctx.fill();
        ctx.lineWidth = 3.5;
        ctx.strokeStyle = '#ef4444';
        ctx.stroke();
      });
    }

    // To‘g‘ri kalit turgan katakka ko‘k aylana
    const correctBubble = row.bubbles.find((b) => b.option === item.correctAnswer);
    if (correctBubble) {
      ctx.beginPath();
      ctx.arc(correctBubble.xPx, correctBubble.yPx, r + 1.5, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(37, 99, 235, 0.16)';
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#2563eb';
      ctx.stroke();
    }
  });
}

/**
 * AR kanvasdagi bosish nuqtasi qaysi savol variantiga tushganini aniqlash.
 */
export function hitTestQuestionBubble(canvasX, canvasY) {
  const maxDist = QUESTION_CONFIG.radiusPx * 1.45;
  let closest = null;
  let closestDist = Infinity;

  for (const bubble of QUESTION_BUBBLES) {
    const { xPx, yPx } = normalizedToWarpPx(bubble.nx, bubble.ny);
    const d = Math.hypot(canvasX - xPx, canvasY - yPx);
    if (d <= maxDist && d < closestDist) {
      closestDist = d;
      closest = { questionNumber: bubble.questionNumber, option: bubble.option };
    }
  }

  return closest;
}
