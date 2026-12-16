import fs from 'node:fs';
import path from 'node:path';
import {
  PAPER,
  ANCHOR_RECT,
  ANCHOR_MARKERS,
  STUDENT_ID_CONFIG,
  QUESTION_CONFIG,
  PRINT_STYLE,
  getStudentIdRows,
  getQuestionRows,
} from '../src/config/sheetConfig.js';

const ANSWER_KEY_35 = [
  'A', 'B', 'C', 'D', 'A', 'C', 'B', 'D', 'A', 'B',
  'C', 'A', 'D', 'B', 'C', 'A', 'D', 'C', 'B', 'A',
  'B', 'D', 'A', 'C', 'B', 'D', 'C', 'A', 'B', 'D',
  'A', 'C', 'E', 'F', 'E',
];

function escapeXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderInnerSheet({ studentName, groupName, studentCode, questionMarks }) {
  const idRows = getStudentIdRows();
  const qRows = getQuestionRows();

  const idBoxX = ANCHOR_RECT.leftMm + STUDENT_ID_CONFIG.box.dx;
  const idBoxY = ANCHOR_RECT.topMm + STUDENT_ID_CONFIG.box.dy;
  const idBoxW = STUDENT_ID_CONFIG.box.widthMm;
  const idBoxH = STUDENT_ID_CONFIG.box.heightMm;

  const qBoxX = ANCHOR_RECT.leftMm + QUESTION_CONFIG.box.dx;
  const qBoxY = ANCHOR_RECT.topMm + QUESTION_CONFIG.box.dy;
  const qBoxW = QUESTION_CONFIG.box.widthMm;
  const qBoxH = QUESTION_CONFIG.box.heightMm;

  const markersXml = ANCHOR_MARKERS.map(
    (m) =>
      `<rect x="${m.rectXMm}" y="${m.rectYMm}" width="${m.sizeMm}" height="${m.sizeMm}" fill="${PRINT_STYLE.anchorFillColor}" />`
  ).join('\n    ');

  const idColHeadersXml = idRows[0].bubbles
    .map(
      (b) =>
        `<text x="${b.xMm}" y="${idBoxY + 5.3}" text-anchor="middle" font-size="2.7" font-weight="600" fill="${PRINT_STYLE.textMutedColor}">${b.value}</text>`
    )
    .join('\n    ');

  const idRowsXml = idRows
    .map((row, rIdx) => {
      const targetDigit = studentCode[rIdx];
      const wx = row.writeBoxXMm - STUDENT_ID_CONFIG.writeBoxSizeMm / 2;
      const wy = row.yMm - STUDENT_ID_CONFIG.writeBoxSizeMm / 2;

      const bubblesXml = row.bubbles
        .map((b) => {
          const isFilled = b.value === targetDigit;
          if (isFilled) {
            return `<circle cx="${b.xMm}" cy="${b.yMm}" r="${STUDENT_ID_CONFIG.radiusMm}" fill="#172554" stroke="#0f172a" stroke-width="0.25" />`;
          }
          return `<circle cx="${b.xMm}" cy="${b.yMm}" r="${STUDENT_ID_CONFIG.radiusMm}" fill="#ffffff" stroke="${PRINT_STYLE.bubbleStrokeColor}" stroke-width="${PRINT_STYLE.bubbleStrokeWidthMm}" />
      <text x="${b.xMm}" y="${b.yMm + 0.9}" text-anchor="middle" font-size="2.4" font-weight="500" fill="${PRINT_STYLE.bubbleLabelColor}">${b.value}</text>`;
        })
        .join('\n      ');

      return `<text x="${row.labelXMm}" y="${row.yMm + 0.95}" text-anchor="end" font-size="2.6" font-weight="500" fill="${PRINT_STYLE.textMutedColor}">${row.label}</text>
      <rect x="${wx}" y="${wy}" width="${STUDENT_ID_CONFIG.writeBoxSizeMm}" height="${STUDENT_ID_CONFIG.writeBoxSizeMm}" rx="0.9" fill="#ffffff" stroke="${PRINT_STYLE.bubbleStrokeColor}" stroke-width="0.35" />
      <text x="${row.writeBoxXMm}" y="${row.yMm + 1.25}" text-anchor="middle" font-size="3.8" font-weight="700" fill="#1e3a8a">${escapeXml(targetDigit)}</text>
      ${bubblesXml}`;
    })
    .join('\n    ');

  const qHeadersXml = [0, 1]
    .map((colIdx) => {
      const firstRow = qRows.find((r) => r.column === colIdx);
      const optsXml = firstRow.bubbles
        .map(
          (b) =>
            `<text x="${b.xMm}" y="${qBoxY + 5.8}" text-anchor="middle" font-size="2.95" font-weight="700" fill="${PRINT_STYLE.textPrimaryColor}">${b.option}</text>`
        )
        .join('\n      ');
      return `<text x="${firstRow.labelXMm}" y="${qBoxY + 5.8}" text-anchor="end" font-size="2.85" font-weight="700" fill="${PRINT_STYLE.textPrimaryColor}">№</text>
      ${optsXml}`;
    })
    .join('\n    ');

  const dividersXml = qRows
    .filter(
      (r) =>
        r.questionNumber % 5 === 0 &&
        r.row < QUESTION_CONFIG.rowsPerColumn - 1 &&
        r.questionNumber < QUESTION_CONFIG.questionCount
    )
    .map((r) => {
      const x1 = r.column === 0 ? qBoxX + 3 : qBoxX + qBoxW / 2 + 4;
      const x2 = r.column === 0 ? qBoxX + qBoxW / 2 - 4 : qBoxX + qBoxW - 3;
      const y = r.yMm + QUESTION_CONFIG.rowPitchMm / 2;
      return `<line x1="${x1}" y1="${y}" x2="${x2}" y2="${y}" stroke="${PRINT_STYLE.guideLineColor}" stroke-width="0.25" stroke-dasharray="1.2 1.2" />`;
    })
    .join('\n    ');

  const firstExtRow = qRows.find((r) => r.isExtended);
  const extLineY = ANCHOR_RECT.topMm + QUESTION_CONFIG.extendedSpec.headerLineDy;
  const extTextY = ANCHOR_RECT.topMm + QUESTION_CONFIG.extendedSpec.headerTextDy;
  const extHeaderXml = firstExtRow
    ? `<line x1="${qBoxX + qBoxW / 2 + 3}" y1="${extLineY}" x2="${qBoxX + qBoxW - 3}" y2="${extLineY}" stroke="${PRINT_STYLE.guideLineColor}" stroke-width="0.35" />
    <text x="${firstExtRow.labelXMm}" y="${extTextY}" text-anchor="end" font-size="2.7" font-weight="700" fill="${PRINT_STYLE.textPrimaryColor}">№</text>
    ${firstExtRow.bubbles
      .map(
        (b) =>
          `<text x="${b.xMm}" y="${extTextY}" text-anchor="middle" font-size="2.75" font-weight="700" fill="${PRINT_STYLE.textPrimaryColor}">${b.option}</text>`
      )
      .join('\n    ')}`
    : '';

  const qRowsXml = qRows
    .map((row, idx) => {
      const marked = questionMarks[idx] || [];
      const bubblesXml = row.bubbles
        .map((b) => {
          if (marked.includes(b.option)) {
            return `<circle cx="${b.xMm}" cy="${b.yMm}" r="${QUESTION_CONFIG.radiusMm}" fill="#172554" stroke="#0f172a" stroke-width="0.25" />`;
          }
          return `<circle cx="${b.xMm}" cy="${b.yMm}" r="${QUESTION_CONFIG.radiusMm}" fill="#ffffff" stroke="${PRINT_STYLE.bubbleStrokeColor}" stroke-width="${PRINT_STYLE.bubbleStrokeWidthMm}" />
      <text x="${b.xMm}" y="${b.yMm + 0.85}" text-anchor="middle" font-size="2.35" font-weight="500" fill="${PRINT_STYLE.bubbleLabelColor}">${b.option}</text>`;
        })
        .join('\n      ');

      return `<text x="${row.labelXMm}" y="${row.yMm + 0.95}" text-anchor="end" font-size="2.75" font-weight="600" fill="${PRINT_STYLE.textPrimaryColor}">${row.questionNumber}.</text>
      ${bubblesXml}`;
    })
    .join('\n    ');

  return `
  <rect x="0" y="0" width="${PAPER.widthMm}" height="${PAPER.heightMm}" fill="#ffffff" />

  <!-- Sarlavha -->
  <text x="15" y="16.5" font-size="5.6" font-weight="700" letter-spacing="0.3" fill="${PRINT_STYLE.textPrimaryColor}">OMR JAVOBLAR VARAQASI</text>
  <text x="15" y="22.2" font-size="3.6" font-weight="600" fill="${PRINT_STYLE.textPrimaryColor}">Matematika — 1-nazorat (namuna)</text>
  <text x="15" y="26.8" font-size="2.9" fill="${PRINT_STYLE.textMutedColor}">Ta’lim muassasasi  •  ${escapeXml(groupName)}  •  16.12.2026</text>

  <text x="15" y="34.5" font-size="3.1" font-weight="500" fill="${PRINT_STYLE.textPrimaryColor}">O‘quvchi F.I.Sh.:</text>
  <text x="46" y="34.2" font-size="3.4" font-weight="700" fill="#1e3a8a">${escapeXml(studentName)}</text>
  <line x1="44" y1="35" x2="132" y2="35" stroke="#64748b" stroke-width="0.3" />

  <text x="15" y="41.2" font-size="3.1" font-weight="500" fill="${PRINT_STYLE.textPrimaryColor}">Guruh / Sinf:</text>
  <text x="39" y="40.9" font-size="3.1" font-weight="600" fill="#1e3a8a">${escapeXml(groupName)}</text>
  <line x1="37" y1="41.7" x2="86" y2="41.7" stroke="#64748b" stroke-width="0.3" />

  <text x="90" y="41.2" font-size="3.1" font-weight="500" fill="${PRINT_STYLE.textPrimaryColor}">Imzo:</text>
  <line x1="100" y1="41.7" x2="132" y2="41.7" stroke="#64748b" stroke-width="0.3" />

  <rect x="137" y="12" width="58" height="30.5" rx="2" fill="#f8fafc" stroke="${PRINT_STYLE.frameStrokeColor}" stroke-width="0.35" />
  <text x="166" y="17" text-anchor="middle" font-size="2.8" font-weight="700" fill="${PRINT_STYLE.textPrimaryColor}">BO‘YASH QOIDASI</text>
  <line x1="140" y1="19" x2="192" y2="19" stroke="${PRINT_STYLE.guideLineColor}" stroke-width="0.3" />
  <circle cx="145.5" cy="25" r="2.4" fill="#0f172a" />
  <text x="151" y="25.9" font-size="2.6" font-weight="600" fill="#0f172a">To‘g‘ri (to‘liq bo‘yang)</text>
  <circle cx="143" cy="34.5" r="2.2" fill="#ffffff" stroke="${PRINT_STYLE.bubbleStrokeColor}" stroke-width="0.3" />
  <path d="M141.9 34.6 L142.8 35.6 L144.3 33.4" fill="none" stroke="#0f172a" stroke-width="0.45" />
  <circle cx="149.2" cy="34.5" r="2.2" fill="#ffffff" stroke="${PRINT_STYLE.bubbleStrokeColor}" stroke-width="0.3" />
  <path d="M148 33.3 L150.4 35.7 M150.4 33.3 L148 35.7" fill="none" stroke="#0f172a" stroke-width="0.45" />
  <circle cx="155.4" cy="34.5" r="2.2" fill="#ffffff" stroke="${PRINT_STYLE.bubbleStrokeColor}" stroke-width="0.3" />
  <circle cx="155.4" cy="34.5" r="0.9" fill="#0f172a" />
  <text x="160" y="35.4" font-size="2.5" fill="${PRINT_STYLE.textMutedColor}">Noto‘g‘ri</text>

  <!-- 4 ta tayanch marker -->
  ${markersXml}

  <!-- O‘quvchi 4 xonali ID -->
  <rect x="${idBoxX}" y="${idBoxY}" width="${idBoxW}" height="${idBoxH}" rx="2.2" fill="#ffffff" stroke="${PRINT_STYLE.frameStrokeColor}" stroke-width="0.35" />
  <text x="${idRows[0].labelXMm}" y="${idBoxY + 3.6}" text-anchor="end" font-size="2.1" font-weight="700" fill="${PRINT_STYLE.textPrimaryColor}">O‘QUVCHI ID</text>
  <text x="${idRows[0].labelXMm}" y="${idBoxY + 6.2}" text-anchor="end" font-size="1.95" font-weight="500" fill="${PRINT_STYLE.textMutedColor}">(4 xonali)</text>
  <text x="${idRows[0].writeBoxXMm}" y="${idBoxY + 5.2}" text-anchor="middle" font-size="2.2" font-weight="600" fill="${PRINT_STYLE.textMutedColor}">Yozing</text>
  ${idColHeadersXml}
  <line x1="${idBoxX + 3}" y1="${idBoxY + 7.6}" x2="${idBoxX + idBoxW - 3}" y2="${idBoxY + 7.6}" stroke="${PRINT_STYLE.guideLineColor}" stroke-width="0.3" />
  ${idRowsXml}

  <!-- 35 ta savol -->
  <rect x="${qBoxX}" y="${qBoxY}" width="${qBoxW}" height="${qBoxH}" rx="2.2" fill="#ffffff" stroke="${PRINT_STYLE.frameStrokeColor}" stroke-width="0.35" />
  ${qHeadersXml}
  <line x1="${qBoxX + 3}" y1="${qBoxY + 8.0}" x2="${qBoxX + qBoxW - 3}" y2="${qBoxY + 8.0}" stroke="${PRINT_STYLE.guideLineColor}" stroke-width="0.35" />
  <line x1="${qBoxX + qBoxW / 2}" y1="${qBoxY + 3.5}" x2="${qBoxX + qBoxW / 2}" y2="${qBoxY + qBoxH - 3.5}" stroke="${PRINT_STYLE.guideLineColor}" stroke-width="0.35" />
  ${dividersXml}
  ${extHeaderXml}
  ${qRowsXml}

  <text x="105" y="290" text-anchor="middle" font-size="2.5" fill="${PRINT_STYLE.textMutedColor}">OMR-35 v1.0 • 170×220 mm kalibrlangan shablon • Qora burchak belgilarini buklamang va ustiga yozmang</text>
  `;
}

function buildStandaloneSvg(innerXml, { angleDeg = 0 } = {}) {
  if (angleDeg === 0) {
    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1240" height="1754" viewBox="0 0 ${PAPER.widthMm} ${PAPER.heightMm}" font-family="Inter, Arial, Helvetica, sans-serif">
  ${innerXml}
</svg>`;
  }

  const sceneW = 260;
  const sceneH = 345;
  const offsetX = (sceneW - PAPER.widthMm) / 2;
  const offsetY = (sceneH - PAPER.heightMm) / 2;
  const cx = sceneW / 2;
  const cy = sceneH / 2;

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1300" height="1725" viewBox="0 0 ${sceneW} ${sceneH}" font-family="Inter, Arial, Helvetica, sans-serif">
  <defs>
    <linearGradient id="deskBg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#334155" />
      <stop offset="100%" stop-color="#1e293b" />
    </linearGradient>
    <filter id="paperShadow" x="-10%" y="-10%" width="125%" height="125%">
      <feDropShadow dx="1.5" dy="2.5" stdDeviation="3" flood-color="#000000" flood-opacity="0.4" />
    </filter>
  </defs>
  <rect x="0" y="0" width="${sceneW}" height="${sceneH}" fill="url(#deskBg)" />
  <g transform="rotate(${angleDeg} ${cx} ${cy}) translate(${offsetX} ${offsetY})" filter="url(#paperShadow)">
    ${innerXml}
  </g>
</svg>`;
}

const marks0427 = ANSWER_KEY_35.map((key, idx) => {
  const qNum = idx + 1;
  if (qNum === 4 || qNum === 13) return ['A'];
  if (qNum === 25) return ['C'];
  if (qNum === 9) return []; // BLANK
  if (qNum === 18) return ['A', 'C']; // MULTI
  return [key];
});

const marks0105 = ANSWER_KEY_35.map((key, idx) => {
  const qNum = idx + 1;
  if (qNum === 13) return ['B']; // Xato
  if (qNum === 31) return []; // BLANK
  return [key];
});

const outDir = path.resolve('samples');
fs.mkdirSync(outDir, { recursive: true });

const inner0427 = renderInnerSheet({
  studentName: 'Aliyev Vali',
  groupName: '9-A sinf',
  studentCode: '0427',
  questionMarks: marks0427,
});

const inner0105 = renderInnerSheet({
  studentName: 'Karimova Madina',
  groupName: '9-A sinf',
  studentCode: '0105',
  questionMarks: marks0105,
});

fs.writeFileSync(path.join(outDir, 'namuna-0427-tekis.svg'), buildStandaloneSvg(inner0427, { angleDeg: 0 }));
fs.writeFileSync(path.join(outDir, 'namuna-0427-kamera.svg'), buildStandaloneSvg(inner0427, { angleDeg: 3.5 }));
fs.writeFileSync(path.join(outDir, 'namuna-0105-kamera.svg'), buildStandaloneSvg(inner0105, { angleDeg: -2.8 }));

console.log('SAMPLE_SVGS_CREATED');
