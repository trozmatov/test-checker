function escapeCsvCell(value) {
  const str = String(value ?? '');
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Tanlangan test natijalarini Excel’da to‘g‘ri ochiladigan UTF-8 BOM CSV ko‘rinishiga o‘giradi.
 */
export function buildResultsCsv(test, testResults) {
  const questionCount = test?.questionCount || 35;
  const pointsPerQ = Number(test?.pointsPerQuestion) > 0 ? Number(test.pointsPerQuestion) : 1;
  const maxScore = questionCount * pointsPerQ;

  const questionHeaders = Array.from({ length: questionCount }, (_, idx) => `${idx + 1}-savol`);
  const headers = [
    'ID kod',
    'O‘quvchi F.I.Sh.',
    'Test nomi',
    'To‘g‘ri',
    'Xato',
    'Bo‘sh',
    'Ball',
    'Foiz (%)',
    'Skanerlangan vaqt',
    ...questionHeaders,
  ];

  const rows = [headers.map(escapeCsvCell).join(',')];

  for (const res of testResults) {
    const pct = maxScore > 0 ? Math.round((Number(res.score || 0) / maxScore) * 100) : 0;
    const answers = Array.from({ length: questionCount }, (_, idx) => {
      const val = res.studentAnswers?.[idx];
      if (!val || val === 'BLANK') return '-';
      return val;
    });

    const row = [
      res.studentCode,
      res.studentName,
      test?.title || '',
      res.correctCount,
      res.wrongCount,
      res.blankCount,
      res.score,
      `${pct}%`,
      res.scannedAt,
      ...answers,
    ];

    rows.push(row.map(escapeCsvCell).join(','));
  }

  return `\uFEFF${rows.join('\r\n')}`;
}

export function downloadCsvFile(filename, csvContent) {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
