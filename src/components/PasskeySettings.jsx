import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase.js';

// البصمة اختيارية: المستخدم بيسجلها من حسابه بعد ما يكون داخل بالباسورد
export default function PasskeySettings() {
  const [list, setList] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const supported = typeof window !== 'undefined' && !!window.PublicKeyCredential;

  async function load() {
    const { data, error } = await supabase.auth.passkey.list();
    if (error) return setErr('ما قدرناش نجيب البصمات المسجلة');
    setList(data ?? []);
  }

  useEffect(() => {
    load();
  }, []);

  async function add() {
    setErr('');
    setMsg('');
    setBusy(true);
    try {
      const { error } = await supabase.auth.registerPasskey();
      if (error) throw error;
      setMsg('تم تسجيل البصمة على الجهاز ده');
      await load();
    } catch (e) {
      // لو المستخدم قفل نافذة البصمة بنفسه، مش خطأ
      console.error('passkey registration failed', e);
      if (e?.name === 'NotAllowedError') setErr('اتلغى تسجيل البصمة');
      else setErr(`ما قدرناش نسجل البصمة: ${e?.name ?? ''} ${e?.message ?? ''}`.trim());
    } finally {
      setBusy(false);
    }
  }

  async function remove(id) {
    if (!window.confirm('نحذف البصمة دي؟')) return;
    setErr('');
    setMsg('');
    const { error } = await supabase.auth.passkey.delete({ passkeyId: id });
    if (error) return setErr('ما قدرناش نحذف البصمة');
    setMsg('اتحذفت البصمة');
    load();
  }

  return (
    <section className="flex flex-col gap-3 rounded-[1.5rem] border border-[#e9cfa3] bg-white p-5 text-[#1d2f52]">
      <div>
        <h3 className="font-black">الدخول بالبصمة (اختياري)</h3>
        <p className="text-sm text-[#806039]">تقدر تدخل بالبصمة أو قفل الموبايل من غير ما تكتب الباسورد. الباسورد هيفضل شغال عادي.</p>
      </div>

      {!supported ? (
        <p className="text-sm text-slate-500">الجهاز ده مش بيدعم البصمة.</p>
      ) : (
        <button
          type="button"
          onClick={add}
          disabled={busy}
          className="self-start rounded-xl bg-[#684a2c] px-4 py-2 font-bold text-white disabled:opacity-50"
        >
          {busy ? '...' : 'فعّل البصمة على الجهاز ده'}
        </button>
      )}

      {msg && <p className="text-sm font-semibold text-emerald-700">{msg}</p>}
      {err && <p role="alert" className="text-sm font-semibold text-red-600">{err}</p>}

      {list && list.length > 0 && (
        <ul className="divide-y divide-[#f1e4c8] rounded-xl border border-[#e9cfa3]">
          {list.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
              <span>بصمة مسجلة {new Date(p.created_at).toLocaleDateString('ar-EG')}</span>
              <button type="button" onClick={() => remove(p.id)} className="font-bold text-red-600">حذف</button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
