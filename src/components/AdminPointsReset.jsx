import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase.js';

// تصفير النقط للأدمن بس — مش أوتوماتيك، وبيفضل الحضور والتاريخ زي ما هم
export default function AdminPointsReset() {
  const [lastReset, setLastReset] = useState(null); // ISO string | 'never'
  const [confirming, setConfirming] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  async function load() {
    const { data, error } = await supabase.rpc('last_points_reset');
    if (error) return setErr(error.message);
    const v = typeof data === 'string' ? data : null;
    setLastReset(!v || v.startsWith('-infinity') ? 'never' : v);
  }

  useEffect(() => {
    if (!navigator.onLine) { setErr('أنت offline — التصفير متاح لما يرجع الاتصال'); return; }
    load();
  }, []);

  async function doReset() {
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      const { error } = await supabase.rpc('reset_points', { p_note: note });
      if (error) throw error;
      setMsg('اتصفرت النقط ✅ — الموسم الجديد بدأ');
      setConfirming(false);
      setNote('');
      await load();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  const lastText = lastReset === null
    ? '…'
    : lastReset === 'never'
      ? 'مفيش تصفير قبل كده'
      : new Date(lastReset).toLocaleString('ar-EG', { timeZone: 'Africa/Cairo', dateStyle: 'medium', timeStyle: 'short' });

  return (
    <section className="space-y-3 rounded-2xl bg-white p-5 shadow">
      <h2 className="font-extrabold text-brand-900">🔄 تصفير النقط (موسم جديد)</h2>
      <p className="text-sm text-slate-500">
        بيصفّر نقط كل المخدومين. الحضور والشارات والتاريخ بيفضلوا زي ما هم.
      </p>
      <p className="text-sm text-slate-600">آخر تصفير: <b>{lastText}</b></p>

      {msg && <p className="rounded-xl bg-emerald-50 p-3 text-sm font-semibold text-emerald-700">{msg}</p>}
      {err && <p className="rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-600">{err}</p>}

      {!confirming ? (
        <button
          type="button"
          onClick={() => { setConfirming(true); setMsg(''); }}
          className="w-full rounded-xl bg-red-600 py-2 font-bold text-white"
        >
          تصفير النقط
        </button>
      ) : (
        <div className="space-y-3 rounded-xl border border-red-200 bg-red-50 p-4">
          <p className="text-sm font-semibold text-red-700">
            متأكد؟ النقط كلها هتبقى صفر من دلوقتي. مش هينفع ترجع تتحسب تاني.
          </p>
          <input
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2"
            placeholder="ملاحظة (مثال: بداية موسم الشتا) — اختياري"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <div className="flex gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={doReset}
              className="flex-1 rounded-xl bg-red-600 py-2 font-bold text-white disabled:opacity-50"
            >
              {busy ? '...' : 'تأكيد التصفير'}
            </button>
            <button
              type="button"
              onClick={() => setConfirming(false)}
              className="flex-1 rounded-xl bg-slate-200 py-2 font-semibold"
            >
              إلغاء
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
