import * as XLSX from 'xlsx';

// آيات شاشة الدخول اليومية: جدول Excel فيه تاريخ (YYYY-MM-DD) + الآية + الشاهد
export const VERSES_COLUMNS = ['التاريخ', 'الآية', 'الشاهد'];
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const pad = (n) => String(n).padStart(2, '0');

// تاريخ النهارده بتوقيت مصر (YYYY-MM-DD)
export function todayKeyCairo(d = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

// قالب فاضي لكل أيام السنة، والأدمن بيملا الآيات والشواهد
export function downloadVersesTemplate(year) {
  const rows = [];
  for (let d = new Date(Date.UTC(year, 0, 1)); d.getUTCFullYear() === year; d.setUTCDate(d.getUTCDate() + 1)) {
    rows.push({
      [VERSES_COLUMNS[0]]: `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`,
      [VERSES_COLUMNS[1]]: '',
      [VERSES_COLUMNS[2]]: '',
    });
  }
  const ws = XLSX.utils.json_to_sheet(rows, { header: VERSES_COLUMNS });
  ws['!cols'] = [{ wch: 12 }, { wch: 70 }, { wch: 22 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'الآيات');
  XLSX.writeFile(wb, `قالب آيات الدخول ${year}.xlsx`);
}

function toIso(v) {
  if (v instanceof Date && !Number.isNaN(v.getTime())) {
    return `${v.getUTCFullYear()}-${pad(v.getUTCMonth() + 1)}-${pad(v.getUTCDate())}`;
  }
  if (typeof v === 'number') {
    const p = XLSX.SSF.parse_date_code(v);
    return p ? `${p.y}-${pad(p.m)}-${pad(p.d)}` : null;
  }
  const s = String(v ?? '').trim();
  return ISO.test(s) ? s : null;
}

// بيقرا الملف ويرجع { map: { 'YYYY-MM-DD': {text, ref} }, count, skipped }
export function parseVersesWorkbook(buffer) {
  const wb = XLSX.read(buffer, { type: 'array', cellDates: true });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json(ws, { defval: '' });
  const map = {};
  let skipped = 0;
  for (const r of rows) {
    const date = toIso(r[VERSES_COLUMNS[0]]);
    const text = String(r[VERSES_COLUMNS[1]] ?? '').trim();
    const ref = String(r[VERSES_COLUMNS[2]] ?? '').trim();
    if (!date || !text) {
      skipped++;
      continue;
    }
    map[date] = { text, ref };
  }
  return { map, count: Object.keys(map).length, skipped };
}
