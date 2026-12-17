import assert from 'node:assert/strict';
import fs from 'node:fs';
import { decode } from 'fast-png';
import { scanAnswerSheetMat, classifyRow } from '../src/omr/omrEngine.js';

const ANSWER_KEY_35 = [
  'A', 'B', 'C', 'D', 'A', 'C', 'B', 'D', 'A', 'B',
  'C', 'A', 'D', 'B', 'C', 'A', 'D', 'C', 'B', 'A',
  'B', 'D', 'A', 'C', 'B', 'D', 'C', 'A', 'B', 'D',
  'A', 'C', 'E', 'F', 'E',
];

function pngToRgbaBuffer(filePath, { heavyShadow = false, paleInk = false } = {}) {
  const buf = fs.readFileSync(filePath);
  const png = decode(buf);
  const { width, height, channels, data } = png;
  const rgba = new Uint8Array(width * height * 4);

  for (let i = 0, p = 0; i < width * height; i += 1, p += channels) {
    let r = data[p];
    let g = channels >= 2 ? data[p + 1] : r;
    let b = channels >= 3 ? data[p + 2] : r;
    const a = channels === 4 ? data[p + 3] : 255;

    if (paleInk) {
      r = Math.round(r + (248 - r) * 0.45);
      g = Math.round(g + (248 - g) * 0.45);
      b = Math.round(b + (248 - b) * 0.45);
    }

    if (heavyShadow) {
      const x = i % width;
      const y = Math.floor(i / width);
      // Chap yarmi va diagonal bo‘ylab 45% kuchli soya + biroz kamera shovqini
      const shadowFactor = x < width * 0.52 ? 0.55 : 0.96 - 0.15 * (y / height);
      const noise = ((x * 37 + y * 17) % 11) - 5;
      r = Math.max(0, Math.min(255, Math.round(r * shadowFactor + noise)));
      g = Math.max(0, Math.min(255, Math.round(g * shadowFactor + noise)));
      b = Math.max(0, Math.min(255, Math.round(b * shadowFactor + noise)));
    }

    const out = i * 4;
    rgba[out] = r;
    rgba[out + 1] = g;
    rgba[out + 2] = b;
    rgba[out + 3] = a;
  }

  return { width, height, rgba };
}

function runScanOnFile(cv, filePath, opts = {}) {
  const { width, height, rgba } = pngToRgbaBuffer(filePath, opts);
  const mat = cv.matFromArray(height, width, cv.CV_8UC4, rgba);
  try {
    return scanAnswerSheetMat(cv, mat, ANSWER_KEY_35, 1);
  } finally {
    mat.delete();
  }
}

async function main() {
  const mod = await import('../node_modules/@techstark/opencv-js/dist/opencv.js');
  const cv = await (mod.default || mod);

  // 1. 0427 (3.5° og‘dirilgan kamera surati)
  const r1 = runScanOnFile(cv, 'samples/namuna-0427-kamera.png');
  assert.equal(r1.ok, true, r1.error || '0427 kamera skaneri xato qaytardi');
  assert.equal(r1.studentCode, '0427');
  assert.equal(r1.grading.correctCount, 30);
  assert.equal(r1.grading.wrongCount, 3);
  assert.equal(r1.grading.blankCount, 1);
  assert.equal(r1.grading.multiCount, 1);
  assert.equal(r1.studentAnswers[32], 'E');
  assert.equal(r1.studentAnswers[33], 'F');
  assert.equal(r1.studentAnswers[34], 'E');

  // 2. 0105 (-2.8° og‘dirilgan kamera surati)
  const r2 = runScanOnFile(cv, 'samples/namuna-0105-kamera.png');
  assert.equal(r2.ok, true, r2.error || '0105 kamera skaneri xato qaytardi');
  assert.equal(r2.studentCode, '0105');
  assert.equal(r2.grading.correctCount, 33);
  assert.equal(r2.grading.wrongCount, 1);
  assert.equal(r2.grading.blankCount, 1);
  assert.equal(r2.grading.multiCount, 0);

  // 3. Kuchli 45% notekis soya + shovqin ostida tekshirish
  const rShadow = runScanOnFile(cv, 'samples/namuna-0427-kamera.png', { heavyShadow: true });
  assert.equal(rShadow.ok, true, rShadow.error || 'Soya testida burchaklar topilmadi');
  assert.equal(rShadow.studentCode, '0427');
  assert.equal(rShadow.grading.correctCount, 30);
  assert.equal(rShadow.grading.wrongCount, 3);
  assert.equal(rShadow.grading.blankCount, 1);
  assert.equal(rShadow.grading.multiCount, 1);

  // 4. Och siyoh / yarim kontrast (paleInk) testi
  const rPale = runScanOnFile(cv, 'samples/namuna-0427-kamera.png', { paleInk: true });
  assert.equal(rPale.ok, true, rPale.error || 'Och siyoh testida burchaklar topilmadi');
  assert.equal(rPale.studentCode, '0427');
  assert.equal(rPale.grading.correctCount, 30);
  assert.equal(rPale.grading.wrongCount, 3);
  assert.equal(rPale.grading.blankCount, 1);
  assert.equal(rPale.grading.multiCount, 1);

  // 5. Qator-nisbiy, o‘chirilgan iz va haqiqiy qo‘sh belgi tekshiruvlari
  const lightMark = classifyRow([
    { value: 'A', fillRatio: 0.06 },
    { value: 'B', fillRatio: 0.31 },
    { value: 'C', fillRatio: 0.07 },
    { value: 'D', fillRatio: 0.05 },
  ]);
  assert.equal(lightMark.status, 'MARKED');
  assert.equal(lightMark.selected, 'B');

  const erasedSmudge = classifyRow([
    { value: 'A', fillRatio: 0.82 },
    { value: 'B', fillRatio: 0.29 },
    { value: 'C', fillRatio: 0.06 },
    { value: 'D', fillRatio: 0.05 },
  ]);
  assert.equal(erasedSmudge.status, 'MARKED');
  assert.equal(erasedSmudge.selected, 'A');

  const realMulti = classifyRow([
    { value: 'A', fillRatio: 0.71 },
    { value: 'B', fillRatio: 0.64 },
    { value: 'C', fillRatio: 0.08 },
    { value: 'D', fillRatio: 0.05 },
  ]);
  assert.equal(realMulti.status, 'MULTI');

  console.log('REAL_PNG_AND_SHADOW_SCAN_OK', {
    scan0427: { code: r1.studentCode, diag: r1.diagnostics },
    scan0105: { code: r2.studentCode, diag: r2.diagnostics },
    scanShadow: { code: rShadow.studentCode, diag: rShadow.diagnostics },
    scanPale: { code: rPale.studentCode, diag: rPale.diagnostics },
  });
}

main();
