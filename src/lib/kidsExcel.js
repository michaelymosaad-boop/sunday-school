// ملف المخدومين الموحّد: نفس الأعمدة في النموذج والسحب والاستيراد.
// الأدمن والخادم بيستخدموا نفس الملف. التليفون وتاريخ الميلاد جوّه الملف، والكود القصير هو اللي المخدوم بيكتبه.
import * as XLSX from 'xlsx';
import { supabase } from './supabase.js';

export const KIDS_HEADERS = {
  code: 'الكود',
  name: 'الاسم الثلاثي',
  family: 'اسم الأسرة',
  cls: 'الفصل',
  birth: 'تاريخ الميلاد',
  phone: 'رقم واتساب ولي الأمر',
};

const ORDER = [KIDS_HEADERS.code, KIDS_HEADERS.name, KIDS_HEADERS.family, KIDS_HEADERS.cls, KIDS_HEADERS.birth, KIDS_HEADERS.phone];
const WIDTHS = [{ wch: 12 }, { wch: 32 }, { wch: 22 }, { wch: 18 }, { wch: 14 }, { wch: 22 }];

const norm = (s) => String(s ?? '').replace(/[\u064B-\u0652\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').trim().replace(/\s+/g, ' ').toLowerCase();

function readCol(row, header) {
  const want = norm(header);
  const key = Object.keys(row).find((k) => norm(k) === want);
  return key ? String(row[key] ?? '').trim().replace(/\s+/g, ' ') : '';
}

function saveBook(rows, fileName) {
  const ws = XLSX.utils.aoa_to_sheet([ORDER, ...rows.map((r) => ORDER.map((h) => r[h] ?? ''))]);
  ws['!cols'] = WIDTHS;
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'المخدومين');
  XLSX.writeFile(wb, fileName);
}

// نموذج فاضي بمثالين (الكود بيتكتب بس لو المخدوم موجود، والجديد يسيبه فاضي)
export function downloadKidsTemplate() {
  saveBook(
    [
      { [KIDS_HEADERS.code]: '', [KIDS_HEADERS.name]: 'مينا جورج إبراهيم', [KIDS_HEADERS.family]: 'عائلة إبراهيم', [KIDS_HEADERS.cls]: 'الصف الرابع', [KIDS_HEADERS.birth]: '2014-05-12', [KIDS_HEADERS.phone]: '01000000000' },
      { [KIDS_HEADERS.code]: 'A3F9C1', [KIDS_HEADERS.name]: 'فادي سمير نجيب', [KIDS_HEADERS.family]: '', [KIDS_HEADERS.cls]: 'الصف الرابع', [KIDS_HEADERS.birth]: '', [KIDS_HEADERS.phone]: '' },
    ],
    'قالب-المخدومين.xlsx',
  );
}

// سحب المخدومين: الفلتر بيتطبق قبل ما يتبعت للدالة
export function exportKidsFile(list, fileName) {
  saveBook(
    list.map((k) => ({
      [KIDS_HEADERS.code]: k.short_code ?? '',
      [KIDS_HEADERS.name]: k.full_name ?? '',
      [KIDS_HEADERS.family]: k.family_name ?? '',
      [KIDS_HEADERS.cls]: k.class_name ?? '',
      [KIDS_HEADERS.birth]: k.birth_date ?? '',
      [KIDS_HEADERS.phone]: k.phone ?? '',
    })),
    fileName,
  );
}

// قراءة ملف الاستيراد (أي نسخة قديمة أو جديدة من الأعمدة)
export async function readKidsFile(file) {
  const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
  const raw = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '', raw: false });
  return raw
    .map((r) => ({
      code: readCol(r, KIDS_HEADERS.code),
      name: readCol(r, KIDS_HEADERS.name),
      family: readCol(r, KIDS_HEADERS.family),
      cls: readCol(r, KIDS_HEADERS.cls),
      birth: readCol(r, KIDS_HEADERS.birth),
      phone: readCol(r, KIDS_HEADERS.phone) || readCol(r, 'رقم التليفون'),
      cardUrl: readCol(r, 'رابط الكارت'),
      photoUrl: readCol(r, 'رابط الصورة'),
    }))
    .filter((r) => r.code || r.name || r.cls || r.cardUrl);
}

// الاستيراد على دفعات من 10 عشان الدالة ما تتعبش
export async function importKidsRows(rows, onProgress) {
  const total = { added: 0, updated: 0, skipped: [], errors: [], warnings: [] };
  for (let i = 0; i < rows.length; i += 10) {
    onProgress?.(`بيتم الاستيراد... ${Math.min(i + 10, rows.length)} من ${rows.length}`);
    const { data, error } = await supabase.functions.invoke('import-kids', { body: { rows: rows.slice(i, i + 10) } });
    if (error) throw error;
    total.added += data.added;
    total.updated += data.updated ?? 0;
    total.skipped.push(...(data.skipped ?? []));
    total.errors.push(...(data.errors ?? []));
    total.warnings.push(...(data.warnings ?? []));
  }
  return total;
}
