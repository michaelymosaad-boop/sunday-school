import { useState } from 'react';
import { supabase } from '../lib/supabase.js';

const RULE = /^(?=.*[A-Za-z؀-ۿ])(?=.*\d).{8,}$/;

// ١) الخادم بيكتب إيميله بس، ويوصله رابط يختار منه باسورد جديد
export function ForgotPassword({ onBack }) {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setErr('');
    setBusy(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: window.location.origin,
      });
      if (error) throw error;
      setSent(true);
    } catch {
      setErr('ما قدرناش نبعت الرابط، جرّب تاني بعد شوية');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="admin-church-shell grid min-h-[100dvh] place-items-center p-4">
      <form onSubmit={submit} className="w-full max-w-sm space-y-4 rounded-3xl border border-[#e9cfa3] bg-white p-6 text-[#1d2f52] shadow-2xl">
        <h1 className="text-center text-xl font-extrabold">نسيت كلمة السر؟</h1>
        {sent ? (
          <p className="rounded-xl bg-emerald-50 p-3 text-center text-sm font-semibold text-emerald-700">
            لو الإيميل ده مسجل عندنا، هيوصلك رابط تختار منه كلمة سر جديدة. افتح الإيميل (وشوف الـ Spam لو مش لاقيه).
          </p>
        ) : (
          <>
            <p className="text-center text-sm text-slate-600">اكتب الإيميل اللي مسجل بيه، وهيوصلك رابط تغيّر منه كلمة السر.</p>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="الإيميل"
              dir="ltr"
              className="w-full rounded-xl border border-[#e9cfa3] bg-white px-4 py-3 outline-none"
            />
            {err && <p className="text-center text-sm font-semibold text-red-600">{err}</p>}
            <button disabled={busy} className="w-full rounded-xl bg-[#684a2c] py-3 font-bold text-white disabled:opacity-50">
              {busy ? '...' : 'ابعت الرابط'}
            </button>
          </>
        )}
        <button type="button" onClick={onBack} className="w-full text-sm font-bold text-[#684a2c] underline underline-offset-2">
          رجوع
        </button>
      </form>
    </div>
  );
}

// ٢) الرابط من الإيميل بيفتح الموقع وهو مسجل دخول مؤقتاً: يكتب الباسورد الجديد على طول
export function SetNewPassword({ onDone }) {
  const [pw1, setPw1] = useState('');
  const [pw2, setPw2] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setErr('');
    if (pw1 !== pw2) return setErr('الرقمين مش متطابقين');
    if (!RULE.test(pw1)) return setErr('لازم 8 حروف على الأقل، فيها حروف وأرقام');
    setBusy(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: pw1 });
      if (error) throw error;
      onDone();
    } catch {
      setErr('ما قدرناش نحفظ كلمة السر، الرابط ممكن يكون انتهى. اطلب رابط جديد');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="admin-church-shell grid min-h-[100dvh] place-items-center p-4">
      <form onSubmit={submit} className="w-full max-w-sm space-y-4 rounded-3xl border border-[#e9cfa3] bg-white p-6 text-[#1d2f52] shadow-2xl">
        <h1 className="text-center text-xl font-extrabold">كلمة سر جديدة</h1>
        <input type="password" required value={pw1} onChange={(e) => setPw1(e.target.value)} placeholder="كلمة السر الجديدة (8 حروف على الأقل، حروف وأرقام)" className="w-full rounded-xl border border-[#e9cfa3] bg-white px-4 py-3 outline-none" />
        <input type="password" required value={pw2} onChange={(e) => setPw2(e.target.value)} placeholder="أكّد كلمة السر" className="w-full rounded-xl border border-[#e9cfa3] bg-white px-4 py-3 outline-none" />
        {err && <p className="text-center text-sm font-semibold text-red-600">{err}</p>}
        <button disabled={busy} className="w-full rounded-xl bg-[#684a2c] py-3 font-bold text-white disabled:opacity-50">
          {busy ? '...' : 'احفظ وادخل'}
        </button>
      </form>
    </div>
  );
}
