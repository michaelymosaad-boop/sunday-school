import { useState } from 'react';
import { supabase } from '../lib/supabase.js';

// تفعيل حساب الخادم لأول مرة: الخادم بيكتب الاسم الثلاثي والإيميل وتاريخ الميلاد اللي الأدمن سجّلهم،
// ولو مطابقين بيختار كلمة سر، وبعدها بيدخل تلقائي.
// شيل الحروف المخفية من الكيبورد والمسافات الزيادة قبل الإرسال
const clean = (v) => String(v ?? '').replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF\u00AD]/g, '').replace(/\s+/g, ' ').trim();

export default function ServantActivate({ onCancel, onDone }) {
  const [name, setName]       = useState('');
  const [email, setEmail]     = useState('');
  const [birth, setBirth]     = useState('');
  const [pass, setPass]       = useState('');
  const [pass2, setPass2]     = useState('');
  const [err, setErr]         = useState('');
  const [loading, setLoading] = useState(false);

  const inputCls =
    'w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-3 text-[#1d2f52] focus:border-[#a9804e] focus:outline-none focus:ring-2 focus:ring-[#e9cfa3]';

  async function submit(e) {
    e.preventDefault();
    setErr('');
    if (pass.length < 8) return setErr('كلمة السر لازم تكون 8 حروف على الأقل');
    if (pass !== pass2) return setErr('كلمتين السر مش متطابقين');

    setLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke('servant-activate', {
        body: { email: email.trim(), name: clean(name), birth_date: birth, password: pass },
      });
      if (error) {
        // supabase-js بيخبي رسالة السيرفر وبيرجع "non-2xx"، فبنقرا الرد نفسه
        let msg = error.message;
        const status = error.context?.status;
        try {
          const body = await error.context.json();
          if (body?.error) msg = body.error;
        } catch {
          // الرد مش JSON
        }
        if (status === 404) msg = 'خدمة التفعيل مش متاحة دلوقتي، كلم الأدمن';
        throw new Error(msg);
      }
      if (data?.error) throw new Error(data.error);

      const { error: signErr } = await supabase.auth.signInWithPassword({ email: email.trim(), password: pass });
      if (signErr) throw signErr;
      if (onDone) onDone();
    } catch (e) {
      setErr(e.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="admin-church-shell flex min-h-[100dvh] items-center justify-center px-4 py-6">
      <div className="flex w-full max-w-sm flex-col items-center gap-4">
        <header className="text-center text-[#f7dda6]">
          <p className="text-lg font-black text-[#fff8e4]">أبطال مدارس الأحد</p>
          <p className="admin-entry-script text-2xl leading-none" dir="ltr">Sunday School Champions</p>
        </header>
        <div className="flex w-full flex-col gap-4 rounded-3xl border border-[#e9cfa3] bg-white p-5 text-[#1d2f52] shadow-2xl sm:p-7">
          <h1 className="text-center text-xl font-black">تفعيل حساب الخادم</h1>
          <p className="text-center text-sm text-slate-500">
            اكتب البيانات اللي الأدمن سجّلها عنك، وبعدين اختار كلمة السر.
          </p>

          <form onSubmit={submit} className="flex flex-col gap-3" autoComplete="off">
            <label htmlFor="act-name" className="text-sm font-bold text-slate-600">الاسم الثلاثي</label>
            <input
              id="act-name"
              name="act-name"
              className={inputCls}
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              dir="rtl"
              autoComplete="off"
            />

            <label htmlFor="act-email" className="text-sm font-bold text-slate-600">الإيميل</label>
            <input
              id="act-email"
              type="email"
              name="act-email"
              className={inputCls}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              dir="ltr"
              autoComplete="off"
            />

            <label htmlFor="act-birth" className="text-sm font-bold text-slate-600">تاريخ الميلاد</label>
            <input
              id="act-birth"
              type="date"
              name="act-birth"
              className={inputCls}
              value={birth}
              onChange={(e) => setBirth(e.target.value)}
              required
            />

            <label htmlFor="act-pass" className="text-sm font-bold text-slate-600">كلمة السر الجديدة (8 حروف على الأقل)</label>
            <input
              id="act-pass"
              type="password"
              name="act-pass"
              className={inputCls}
              value={pass}
              onChange={(e) => setPass(e.target.value)}
              required
              minLength={8}
              dir="ltr"
              autoComplete="new-password"
            />

            <label htmlFor="act-pass2" className="text-sm font-bold text-slate-600">أكّد كلمة السر</label>
            <input
              id="act-pass2"
              type="password"
              name="act-pass2"
              className={inputCls}
              value={pass2}
              onChange={(e) => setPass2(e.target.value)}
              required
              minLength={8}
              dir="ltr"
              autoComplete="new-password"
            />

            {err && <p role="alert" className="text-center text-sm font-semibold text-red-600">{err}</p>}
            <button
              className="min-h-11 w-full rounded-xl border border-[#cfa878] bg-[#e9cfa3] py-3 font-extrabold text-[#3b2412] transition hover:bg-[#cfa878] disabled:opacity-50"
              disabled={loading}
            >
              {loading ? '...' : 'تفعيل والدخول'}
            </button>
          </form>

          <button
            type="button"
            onClick={onCancel}
            className="min-h-11 w-full text-sm font-bold text-[#684a2c] underline underline-offset-2"
          >
            رجوع
          </button>
        </div>
      </div>
    </div>
  );
}
