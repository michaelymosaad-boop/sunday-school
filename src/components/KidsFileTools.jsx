import { useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { downloadKidsTemplate, exportKidsFile, readKidsFile, importKidsRows } from '../lib/kidsExcel.js';
import { friendlyError } from '../lib/errors.js';

// أدوات ملف المخدومين للخادم والأدمن: نموذج، سحب، استيراد. نفس الملف للاتنين.
export default function KidsFileTools() {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  async function exportAll() {
    setBusy(true); setErr(''); setMsg('');
    try {
      const [{ data: kids, error: kErr }, { data: det, error: dErr }] = await Promise.all([
        supabase.from('kids').select('full_name,family_name,short_code,class_id,classes(name)').eq('is_active', true).order('full_name'),
        supabase.from('kid_details').select('kid_id,phone,birth_date'),
      ]);
      if (kErr) throw kErr;
      if (dErr) throw dErr;
      // kid_details مش بتتجاب مع kids، فبنربطهم بالـ id
      const byKid = new Map((det ?? []).map((d) => [d.kid_id, d]));
      const list = (kids ?? []).map((k) => ({ ...k, class_name: k.classes?.name ?? '', phone: byKid.get(k.id)?.phone ?? '', birth_date: byKid.get(k.id)?.birth_date ?? '' }));
      exportKidsFile(list, `المخدومين - ${new Date().toISOString().slice(0, 10)}.xlsx`);
      setMsg(`اتصدّر ${list.length} مخدوم`);
    } catch (e) {
      setErr(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  async function importFile(file) {
    if (!file) return;
    setBusy(true); setErr(''); setMsg('');
    try {
      const rows = await readKidsFile(file);
      if (!rows.length) throw new Error('الملف فاضي أو أسماء الأعمدة غلط');
      const total = await importKidsRows(rows, setMsg);
      setMsg(`تم إضافة ${total.added} مخدوم وتحديث ${total.updated}. تم تجاهل ${total.skipped.length}.`);
      const problems = [...total.errors, ...total.warnings];
      if (problems.length) setErr(`ملاحظات (${problems.length}):\n` + problems.join('\n'));
    } catch (e) {
      setErr(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  const btn = 'h-11 rounded-xl px-4 text-sm font-bold disabled:opacity-50';

  return (
    <section className="space-y-3 rounded-[1.5rem] border border-[#e9cfa3] bg-white p-4 shadow-sm">
      <h2 className="font-extrabold text-[#1d2f52]">ملف المخدومين (إكسيل)</h2>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <button type="button" onClick={downloadKidsTemplate} disabled={busy} className={`${btn} bg-slate-100 text-slate-800`}>تحميل النموذج</button>
        <button type="button" onClick={exportAll} disabled={busy} className={`${btn} bg-slate-100 text-slate-800`}>سحب البيانات</button>
        <label className={`${btn} flex cursor-pointer items-center justify-center bg-[#684a2c] text-white ${busy ? 'pointer-events-none opacity-50' : ''}`}>
          {busy ? 'بيتم...' : 'استيراد ملف'}
          <input type="file" accept=".xlsx,.xls,.csv" className="hidden" disabled={busy} onChange={(e) => { importFile(e.target.files?.[0]); e.target.value = ''; }} />
        </label>
      </div>
      {msg && <p className="rounded-lg bg-emerald-50 p-2 text-sm font-semibold text-emerald-700">{msg}</p>}
      {err && <p className="whitespace-pre-line rounded-lg bg-red-50 p-2 text-sm font-semibold text-red-600">{err}</p>}
    </section>
  );
}
