import { useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { friendlyError } from '../lib/errors.js';

// رفع صور المخدومين دفعة واحدة. اسم كل ملف = كود الكارت (مثلاً 4821.jpg).
// الأول بنتأكد من الأكواد، وبعدين بنصغّر كل صورة ونرفعها ونربطها بالمخدوم.

const MAX_SIDE = 900;      // أقصى طول للصورة بعد التصغير
const JPEG_QUALITY = 0.85;

// اسم الملف من غير الامتداد، ومتنضف من المسافات
function codeFromFile(name) {
  return name.replace(/\.[^.]+$/, '').trim().toLowerCase();
}

// تصغير الصورة لأقصى MAX_SIDE وتحويلها JPEG
async function shrink(file) {
  const img = await new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const i = new Image();
    i.onload = () => { URL.revokeObjectURL(url); resolve(i); };
    i.onerror = () => { URL.revokeObjectURL(url); reject(new Error('الصورة مش مقروءة')); };
    i.src = url;
  });
  const scale = Math.min(1, MAX_SIDE / Math.max(img.width, img.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.width * scale);
  canvas.height = Math.round(img.height * scale);
  canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY));
  if (!blob) throw new Error('ما قدرناش نجهز الصورة');
  return blob;
}

export default function BulkKidPhotos() {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState([]); // [{ file, code, status, name, id, hasPhoto, msg }]
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(false);
  const [done, setDone] = useState(null);
  const [err, setErr] = useState('');

  async function onPick(e) {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    setErr('');
    setDone(null);
    if (!files.length) return;
    setChecking(true);
    try {
      const withCodes = files.map((file) => ({ file, code: codeFromFile(file.name), status: 'checking', msg: '' }));
      const codes = [...new Set(withCodes.map((r) => r.code).filter(Boolean))];
      const { data, error } = await supabase.rpc('staff_find_kids_by_codes', { p_codes: codes });
      if (error) throw error;
      const found = new Map((data ?? []).map((d) => [String(d.code).toLowerCase(), d]));
      setRows(withCodes.map((r) => {
        const kid = found.get(r.code);
        const tooBig = r.file.size > 5 * 1024 * 1024;
        const notImage = !r.file.type.startsWith('image/');
        if (!r.code) return { ...r, status: 'skip', msg: 'الاسم فاضي' };
        if (notImage) return { ...r, status: 'skip', msg: 'مش صورة' };
        if (tooBig) return { ...r, status: 'skip', msg: 'أكبر من 5 ميجا' };
        if (!kid) return { ...r, status: 'skip', msg: 'الكود ده مش لمخدوم' };
        return { ...r, status: 'ready', id: kid.id, name: kid.name, hasPhoto: kid.has_photo };
      }));
    } catch (e2) {
      setErr(friendlyError(e2));
    } finally {
      setChecking(false);
    }
  }

  async function uploadAll() {
    const ready = rows.filter((r) => r.status === 'ready');
    if (!ready.length) return;
    setBusy(true);
    setErr('');
    let ok = 0;
    let failed = 0;
    for (const r of ready) {
      try {
        const blob = await shrink(r.file);
        const path = `kids/${r.id}-${crypto.randomUUID()}.jpg`;
        const { error: upErr } = await supabase.storage
          .from('kid-photos')
          .upload(path, blob, { contentType: 'image/jpeg', upsert: false });
        if (upErr) throw upErr;
        const { data: pub } = supabase.storage.from('kid-photos').getPublicUrl(path);
        const { data, error } = await supabase.rpc('staff_set_kid_photo_by_code', {
          p_code: r.code,
          p_url: pub.publicUrl,
        });
        if (error) throw error;
        if (!data?.ok) throw new Error('المخدوم اتشال');
        ok++;
        setRows((list) => list.map((x) => (x === r ? { ...x, status: 'done' } : x)));
      } catch (e) {
        failed++;
        setRows((list) => list.map((x) => (x === r ? { ...x, status: 'failed', msg: friendlyError(e) } : x)));
      }
    }
    setDone({ ok, failed });
    setBusy(false);
  }

  function reset() {
    setRows([]);
    setDone(null);
    setErr('');
  }

  const readyCount = rows.filter((r) => r.status === 'ready').length;
  const replacing = rows.filter((r) => r.status === 'ready' && r.hasPhoto).length;

  return (
    <section className="space-y-3 rounded-[1.5rem] border border-[#e9cfa3] bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-extrabold text-[#1d2f52]">صور المخدومين</h2>
        <button type="button" onClick={() => setOpen((o) => !o)} className="rounded-xl bg-[#684a2c] px-3 py-2 text-sm font-bold text-white">
          {open ? 'إغلاق' : 'رفع صور دفعة واحدة'}
        </button>
      </div>

      {open && (
        <div className="space-y-3">
          <p className="text-xs text-slate-600">
            سمّي كل صورة بكود الكارت بتاع المخدوم، مثلاً <b dir="ltr">4821.jpg</b>، وبعدين اختار كل الصور مرة واحدة.
            الصورة لازم تكون أقل من 5 ميجا.
          </p>

          <label className={`block w-full cursor-pointer rounded-xl bg-[#1d2f52] py-3 text-center font-bold text-white ${busy || checking ? 'pointer-events-none opacity-50' : ''}`}>
            {checking ? 'بنتأكد من الأكواد...' : 'اختار الصور'}
            <input type="file" accept="image/jpeg,image/png,image/webp" multiple className="hidden" onChange={onPick} />
          </label>

          {err && <p className="rounded-lg bg-red-50 p-2 text-sm font-semibold text-red-600">{err}</p>}

          {rows.length > 0 && (
            <>
              <p className="text-sm font-semibold text-slate-700">
                جاهزة: {readyCount} · هتتغيّر صورتها: {replacing} · مش هتترفع: {rows.filter((r) => r.status === 'skip').length}
              </p>
              <ul className="max-h-72 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200 text-sm">
                {rows.map((r, i) => (
                  <li key={i} className="flex items-center justify-between gap-2 px-3 py-2">
                    <span className="min-w-0 truncate" dir="ltr">{r.file.name}</span>
                    <span className="shrink-0 text-xs font-semibold">
                      {r.status === 'ready' && <span className="text-green-700">{r.name}</span>}
                      {r.status === 'skip' && <span className="text-red-600">{r.msg}</span>}
                      {r.status === 'done' && <span className="text-green-700">✓ اتحفظت</span>}
                      {r.status === 'failed' && <span className="text-red-600">{r.msg}</span>}
                    </span>
                  </li>
                ))}
              </ul>

              {done ? (
                <p className="rounded-lg bg-green-50 p-3 text-center font-bold text-green-700">
                  اتحفظ {done.ok} صورة{done.failed ? ` · فشل ${done.failed}` : ''}
                </p>
              ) : (
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={uploadAll}
                    disabled={busy || readyCount === 0}
                    className="h-11 flex-1 rounded-xl bg-[#684a2c] font-bold text-white disabled:opacity-50"
                  >
                    {busy ? 'بيترفع...' : `ارفع ${readyCount} صورة`}
                  </button>
                  <button type="button" onClick={reset} disabled={busy} className="h-11 rounded-xl bg-slate-100 px-4 font-bold text-slate-700 disabled:opacity-50">
                    إلغاء
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </section>
  );
}
