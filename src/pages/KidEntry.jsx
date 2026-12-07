import { lazy, Suspense, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { EntryHeader, EntryLogo } from '../components/ChurchBranding.jsx';
import { GoldCross, HolyBook } from '../components/EntryMascot.jsx';

// مكتبة قراءة QR تقيلة، بنأجل تحميلها لحد ما حد يدوس على "امسح بالكاميرا" فعلاً
const QrScanner = lazy(() => import('../components/QrScanner.jsx'));

// نقش هندسي خفيف بالذهبي (معين متشابك) في الخلفية
const PATTERN =
  "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='48' height='48'><path d='M24 2L46 24L24 46L2 24Z' fill='none' stroke='%23d4af37' stroke-opacity='0.14' stroke-width='1'/></svg>\")";

// الصليب القبطي: أذرع متساوية داخل دايرة رفيعة
function CopticCross() {
  return (
    <svg viewBox="0 0 48 48" className="h-14 w-14" aria-hidden="true">
      <circle cx="24" cy="24" r="22" fill="none" stroke="#d4af37" strokeWidth="1.5" />
      <path d="M21 9h6v12h7v6h-7v12h-6V27h-7v-6h7z" fill="#d4af37" />
    </svg>
  );
}

// شاشة الدخول الموحدة:
//  - المخدوم: بيمسح الـ QR أو بيكتب كوده المختصر
//  - الخادم/الأدمن: بيدوس "دخول كخادم أو أدمن" ويشوف فورم يوزر+باسورد
export default function KidEntry({ onStaff }) {
  const [code, setCode]       = useState('');
  const [err, setErr]         = useState('');
  const [scanning, setScanning] = useState(false);
  const [staffMode, setStaffMode] = useState(false);
  const [showCode, setShowCode] = useState(false);
  const [focused, setFocused] = useState(false);

  /* ——— مخدوم: دخول بالكارت / الكود ——— */
  function openKid(value) {
    const c = value.trim();
    if (c.length < 4) return setErr('اكتب الكود كامل');
    window.location.href = `${window.location.pathname}?k=${encodeURIComponent(c)}`;
  }

  function submit(e) {
    e.preventDefault();
    openKid(code);
  }

  function onScanned(text) {
    if (text.startsWith('http')) {
      window.location.href = text;
      return;
    }
    openKid(text);
  }

  /* ——— خادم / أدمن: فورم يوزر+باسورد ——— */
  if (staffMode) {
    return <StaffLogin onCancel={() => setStaffMode(false)} onDone={onStaff} />;
  }

  /* ——— الشاشة الرئيسية: دايرة شفافة بذهبي، زرار الكارت مجسم، وكتابة الكود تحت لو الكاميرا مش شغالة ——— */
  if (scanning) {
    return (
      <div className="grid min-h-screen place-items-center bg-[#0b1d3a] p-4" style={{ backgroundImage: PATTERN }}>
        <div className="w-full max-w-sm rounded-3xl border border-[#d4af37]/30 bg-[#12264d]/85 p-6 text-white shadow-2xl">
          <Suspense fallback={<p className="text-white/70">جاري فتح الكاميرا...</p>}>
            <QrScanner onResult={onScanned} onClose={() => setScanning(false)} />
          </Suspense>
        </div>
      </div>
    );
  }

  const DOME = { borderRadius: '50% 50% 24px 24px / 26% 26% 24px 24px' };

  return (
    <div className="relative grid min-h-screen place-items-center bg-[#0b1d3a] px-4 pb-8 pt-32" style={{ backgroundImage: PATTERN }}>
      {/* لوجو الخدمة على الشمال ولوجو الكنيسة على اليمين، في ركن الشاشة */}
      <div className="absolute left-4 top-4"><EntryLogo slot="login" kind="service" /></div>
      <div className="absolute right-4 top-4"><EntryLogo slot="login" kind="church" /></div>

      <div className="flex w-full max-w-sm flex-col items-center gap-2">
        <EntryHeader
          slot="login"
          fallback={
            <div className="flex flex-col items-center gap-2">
              <CopticCross />
              <h1 className="text-xl font-extrabold text-[#d4af37]">مدارس الأحد</h1>
            </div>
          }
        />
        <p className="text-sm font-bold tracking-wide text-[#d4af37]">أبطال مدارس الأحد</p>
        <p className="text-xs italic text-white/60">Sunday School Champions</p>

        <div className="relative mt-24 w-[88vw] max-w-sm">
          {/* داود فوق قبة الكارت: الكتاب على الشمال والصليب على اليمين بنفس المستوى */}
          <div className="absolute -top-28 left-1/2 z-10 flex -translate-x-1/2 items-end gap-1">
            <HolyBook className="mb-8 h-10 w-12" />
            <img src="/entry/david.png" alt="داود" className="h-40 w-auto drop-shadow-[0_6px_10px_rgba(0,0,0,.35)]" />
            <GoldCross className="mb-8 h-12 w-12" />
          </div>

          <div
            className="flex flex-col items-center gap-4 bg-white/90 px-6 pb-8 pt-14 text-center text-[#14213d] shadow-2xl"
            style={DOME}
          >
            <div className="flex flex-col items-center gap-1">
              <h2 className="text-2xl font-extrabold">أهلاً بك يا تشامبيون</h2>
              <p className="text-sm text-[#4a5572]">نقاطي لحضور فعاليات الخدمة: قداس وخدمة الخدمة وتسبحة</p>
            </div>

            <button
              type="button"
              onClick={() => setScanning(true)}
              className="w-full rounded-2xl bg-gradient-to-b from-[#e9cfa3] via-[#cfa878] to-[#a9804e] py-3.5 text-lg font-extrabold text-[#3b2412] shadow-[0_6px_0_#7a5a32,0_12px_20px_rgba(60,36,18,.25)] transition active:translate-y-1 active:shadow-[0_2px_0_#7a5a32]"
            >
              📷 دخول بالكود السريع (QR)
            </button>

            {!showCode ? (
              <button
                type="button"
                onClick={() => setShowCode(true)}
                className="text-xs font-semibold text-[#8a5a2b] underline underline-offset-4"
              >
                لو الكاميرا مش شغالة اكتب كود الدخول يدوياً
              </button>
            ) : (
              <form onSubmit={submit} className="flex w-full flex-col gap-3">
                <p className="text-sm text-[#4a5572]">أدخل كود الدخول الخاص بك المسجل على ID</p>
                <label className="relative block w-full">
                  <span className="sr-only">كود الدخول</span>
                  <span
                    dir="ltr"
                    className="flex justify-center gap-2 rounded-xl border border-[#d6c3a5] bg-[#f7f1e6] p-3"
                  >
                    {[0, 1, 2, 3].map((i) => (
                      <span
                        key={i}
                        className="grid h-12 w-12 place-items-center rounded-lg border border-[#c9b08a] bg-white text-2xl font-extrabold text-[#14213d]"
                      >
                        {code[i] ?? ''}
                      </span>
                    ))}
                  </span>
                  {!code && !focused && (
                    <span className="pointer-events-none absolute inset-0 grid place-items-center text-sm text-[#8a7a5e]">
                      اكتب الكود
                    </span>
                  )}
                  <input
                    className="absolute inset-0 h-full w-full cursor-text opacity-0"
                    value={code}
                    inputMode="numeric"
                    maxLength={4}
                    onFocus={() => setFocused(true)}
                    onBlur={() => setFocused(false)}
                    onChange={(e) => { setCode(e.target.value.replace(/\D/g, '').slice(0, 4)); setErr(''); }}
                    autoComplete="off"
                    autoFocus
                  />
                </label>
                {err && <p className="text-sm font-semibold text-red-600">{err}</p>}
                <button className="w-full rounded-2xl bg-gradient-to-b from-[#e9cfa3] via-[#cfa878] to-[#a9804e] py-2.5 font-extrabold text-[#3b2412] shadow-[0_4px_0_#7a5a32]">
                  دخول
                </button>
              </form>
            )}
          </div>
        </div>
      </div>

      <button
        type="button"
        onClick={() => setStaffMode(true)}
        className="mt-8 text-xs text-white/50 underline underline-offset-2 hover:text-white/80"
      >
        دخول الخدام والأدمن
      </button>
    </div>
  );
}

/* ——— فورم الخادم/الأدمن ——— */
function StaffLogin({ onCancel, onDone }) {
  const [email, setEmail]   = useState('');
  const [pass, setPass]     = useState('');
  const [err, setErr]       = useState('');
  const [loading, setLoading] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setErr('');
    setLoading(true);
    try {
      // لو اللي اتكتب مش إيميل (اسم خادم) نحوّله للإيميل المرتبط بيه
      let loginEmail = email.trim();
      if (!loginEmail.includes('@')) {
        const { data: resolved, error: lookupErr } = await supabase.rpc('resolve_login', { p_login: loginEmail });
        if (lookupErr) throw lookupErr;
        if (!resolved) throw new Error('Invalid login credentials');
        loginEmail = resolved;
      }
      const { error } = await supabase.auth.signInWithPassword({ email: loginEmail, password: pass });
      if (error) throw error;
      if (onDone) onDone();
    } catch (e) {
      setErr(e.message === 'Invalid login credentials' ? 'الاسم أو كلمة السر غلط' : e.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="grid min-h-screen place-items-center p-4">
      <div className="w-full max-w-sm space-y-4 rounded-2xl bg-white p-6 shadow">
        <h1 className="text-xl font-extrabold text-brand-900 text-center">دخول الخدام والأدمن</h1>

        <form onSubmit={submit} className="space-y-3">
          <input
            type="text"
            className="w-full rounded-xl border border-slate-300 px-3 py-3"
            placeholder="الاسم (للخدام) أو البريد (للأدمن)"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="username"
            required
            dir="auto"
          />
          <input
            type="password"
            className="w-full rounded-xl border border-slate-300 px-3 py-3"
            placeholder="كلمة السر"
            value={pass}
            onChange={(e) => setPass(e.target.value)}
            autoComplete="current-password"
            required
            dir="ltr"
          />
          {err && <p className="text-sm font-semibold text-red-600 text-center">{err}</p>}
          <button
            className="w-full rounded-xl bg-brand-700 py-3 font-bold text-white disabled:opacity-50"
            disabled={loading}
          >
            {loading ? '...' : 'دخول'}
          </button>
        </form>

        <button
          type="button"
          onClick={onCancel}
          className="w-full text-sm text-slate-400 underline underline-offset-2"
        >
          رجوع
        </button>
      </div>
    </div>
  );
}
