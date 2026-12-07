import { lazy, Suspense, useRef, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { EntryHeader, EntryLogo } from '../components/ChurchBranding.jsx';
import { Candle, Chalice } from '../components/EntryMascot.jsx';

// مكتبة قراءة QR تقيلة، بنأجل تحميلها لحد ما حد يدوس على "امسح بالكاميرا" فعلاً
const QrScanner = lazy(() => import('../components/QrScanner.jsx'));

// نقش هندسي خفيف بالذهبي (معين متشابك) في الخلفية
const PATTERN =
  "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='48' height='48'><path d='M24 2L46 24L24 46L2 24Z' fill='none' stroke='%23d4af37' stroke-opacity='0.14' stroke-width='1'/></svg>\")";

// شاشة الدخول الموحدة:
//  - المخدوم: بيمسح الـ QR أو بيكتب كوده المختصر
//  - الخادم/الأدمن: بيدوس "دخول كخادم أو أدمن" ويشوف فورم يوزر+باسورد
export default function KidEntry({ onStaff }) {
  const [code, setCode]       = useState('');
  const [err, setErr]         = useState('');
  const [scanning, setScanning] = useState(false);
  const [staffMode, setStaffMode] = useState(false);
  const [focused, setFocused] = useState(false);
  const [checking, setChecking] = useState(false);
  const codeRef = useRef(null);

  /* ——— مخدوم: دخول بالكارت / الكود ——— */
  function openKid(value) {
    const c = value.trim();
    if (c.length < 4) return setErr('اكتب الكود كامل');
    window.location.href = `${window.location.pathname}?k=${encodeURIComponent(c)}`;
  }

  // الكود اليدوي 6 خانات (زي الكود القصير في الكارت). أول ما تكتمل بنتأكد منه، ولو صح بندخل علطول
  async function onCodeChange(e) {
    const v = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    setCode(v);
    setErr('');
    if (v.length !== 6) return;
    setChecking(true);
    const { data, error } = await supabase.rpc('kid_lookup', { p_code: v });
    setChecking(false);
    if (error) return setErr('حصلت مشكلة، جرّب تاني');
    if (data?.found) {
      window.location.href = `${window.location.pathname}?k=${encodeURIComponent(v)}`;
    } else {
      setErr('الكود خطأ استخدم الكاميرا');
    }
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

  // خلفية الكاتدرائية (صورة) مع طبقة دافية خفيفة عشان الكلام يفضل واضح
  const WARM_BG = {
    backgroundImage:
      'linear-gradient(rgba(61,36,17,0.18), rgba(61,36,17,0.42)), url(/entry/cathedral.jpg)',
    backgroundSize: 'cover',
    backgroundPosition: 'center',
  };
  const DOTS = {
    backgroundImage: 'radial-gradient(#ffffff15 1px, transparent 1px)',
    backgroundSize: '16px 16px',
  };
  const floatStyle = (delay) => ({ animation: `entryFloat 4s ease-in-out ${delay}s infinite alternate` });
  const btnBeige =
    'bg-gradient-to-b from-[#e9cfa3] via-[#cfa878] to-[#a9804e] text-[#3b2412] shadow-[0_6px_0_#7a5a32,0_12px_20px_rgba(60,36,18,.25)] transition active:translate-y-1 active:shadow-[0_2px_0_#7a5a32]';
  const chip = 'pointer-events-none absolute flex h-11 w-11 items-center justify-center rounded-2xl bg-white/70 shadow-md backdrop-blur-md';
  // شكل الكارت (clip-path) من الكود اللي اتفقنا عليه
  const CARD_SHAPE = {
    clipPath:
      'polygon(50% 0%, 78% 18%, 86% 36%, 86% 94%, 80% 98%, 20% 98%, 14% 94%, 14% 36%, 22% 18%)',
    WebkitClipPath:
      'polygon(50% 0%, 78% 18%, 86% 36%, 86% 94%, 80% 98%, 20% 98%, 14% 94%, 14% 36%, 22% 18%)',
  };

  return (
    <div
      className="relative mx-auto flex min-h-[100dvh] w-full max-w-[420px] flex-col items-center justify-start gap-6 overflow-hidden px-4 pb-6 pt-8"
      style={WARM_BG}
    >
      <style>{`@keyframes entryFloat{0%{transform:translateY(0)}100%{transform:translateY(-8px)}}`}</style>
      <div className="pointer-events-none absolute inset-0 opacity-40" style={DOTS} aria-hidden="true" />

      {/* الشمعة والكاس تحت على الجنبين، بعيد عن خانات الكود */}
      <div className={`${chip} bottom-28 left-3 h-12 w-12`} style={floatStyle(0.8)}>
        <Candle className="h-7 w-7" />
      </div>
      <div className={`${chip} bottom-28 right-3 h-12 w-12`} style={floatStyle(2.2)}>
        <Chalice className="h-7 w-7" />
      </div>

      {/* 1. الهيدر: لوجو الخدمة شمال، النصوص في النص، لوجو الكنيسة يمين */}
      <header className="relative z-10 flex w-full items-center justify-between px-1">
        <EntryLogo slot="login" kind="service" />
        <div className="flex-1 px-2">
          <EntryHeader
            slot="login"
            fallback={<h1 className="text-center text-sm font-black text-amber-200">مدارس الأحد</h1>}
          />
          <h3 className="mt-0.5 text-center text-xs font-semibold text-amber-300 drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)]">
            أبطال مدارس الأحد
          </h3>
          <p
            className="mt-0.5 text-center text-sm tracking-wider text-amber-100 drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)]"
            style={{ fontFamily: "'Playball', cursive" }}
          >
            Sunday School Champions
          </p>
        </div>
        <EntryLogo slot="login" kind="church" />
      </header>

      {/* 2. الكارت الأبيض الشفاف (قوس) خلف كل حاجة، وداود والكتاب والصليب والكلام فوقه */}
      <section className="relative z-10 flex w-full flex-col items-center">
        <div className="relative w-[84vw] max-w-sm px-6 pb-6 pt-44">
          {/* شكل الكارت: قوس مدبب بحدود ذهبية رفيعة (طبقة ذهبية خلف طبقة شفافة أصغر بـ2px) */}
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-0 bg-[#d4af37]" style={CARD_SHAPE} />
          <div aria-hidden="true" className="pointer-events-none absolute inset-[2px] z-0 bg-white/20" style={CARD_SHAPE} />

          {/* داود في النص، والكتاب شمال والصليب يمين في نفس السطر */}
          <img
            src="/entry/david.png"
            alt="داود النبي"
            className="pointer-events-none absolute left-1/2 top-[-4px] z-20 h-44 w-auto -translate-x-1/2 drop-shadow-[0_10px_12px_rgba(0,0,0,0.45)]"
          />
          <div className="pointer-events-none absolute inset-x-0 top-[44px] z-20 flex items-center justify-between px-1">
            <img src="/entry/bible.png" alt="" className="h-20 w-auto drop-shadow-xl" />
            <img src="/entry/cross.png" alt="" className="h-20 w-auto drop-shadow-[0_0_14px_rgba(255,214,102,0.9)]" />
          </div>

          <div className="relative z-10 flex flex-col items-center gap-3 text-center text-amber-50 drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)]">
            <h2 className="text-2xl font-black text-amber-100">أهلاً بك يا تشامبيون</h2>

            <div>
              <p className="text-xs font-bold text-amber-50">نقاطي لحضور فعاليات الخدمة:</p>
              <p className="text-xs font-semibold text-amber-100/90">قداس وخدمة وتسبحة</p>
            </div>

            <label htmlFor="kid-code" className="text-[11px] font-bold text-amber-100">
              أدخل كود الدخول الخاص بك المسجل على ID
            </label>

            {/* 6 خانات: الحقل الحقيقي شفاف فوقهم عشان الكيبورد يفتح على الموبايل */}
            <div className="relative w-full">
              <div dir="ltr" className="flex justify-center gap-2">
                {[0, 1, 2, 3, 4, 5].map((i) => (
                  <span
                    key={i}
                    className="grid h-11 w-10 place-items-center rounded-xl border-2 border-slate-200 bg-slate-50/95 text-lg font-bold text-sky-950 shadow-inner"
                  >
                    {code[i] ?? ''}
                  </span>
                ))}
              </div>
              {!code && !focused && (
                <span className="pointer-events-none absolute inset-0 grid place-items-center text-sm text-stone-700">
                  اكتب الكود
                </span>
              )}
              <input
                id="kid-code"
                ref={codeRef}
                dir="ltr"
                className="absolute inset-0 h-full w-full cursor-text opacity-0"
                value={code}
                maxLength={6}
                autoCapitalize="characters"
                autoComplete="off"
                onFocus={() => setFocused(true)}
                onBlur={() => setFocused(false)}
                onChange={onCodeChange}
                aria-label="كود الدخول"
              />
            </div>
            {err && <p className="-mt-1 text-[10px] font-bold text-red-300">{err}</p>}

            <button
              type="button"
              onClick={() => setScanning(true)}
              className={`mt-1 flex w-[88%] items-center justify-center gap-2 rounded-2xl px-4 py-3 font-extrabold ${btnBeige}`}
            >
              <svg className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2M7 7h3v3H7zM14 7h3v3h-3zM7 14h3v3H7z" />
              </svg>
              <span className="text-sm">دخول بالكود السريع (QR)</span>
            </button>
          </div>

          {/* أيقونات طافية: فوق صليب وإنجيل، تحت شمعة وكاس */}
          <div className={`${chip} -left-3 top-[30%]`} style={floatStyle(0)}>
            <img src="/entry/cross.png" alt="" className="h-6 w-auto" />
          </div>
          <div className={`${chip} -right-3 top-[32%]`} style={floatStyle(1.5)}>
            <img src="/entry/bible.png" alt="" className="h-6 w-auto" />
          </div>
        </div>
      </section>

      {/* 3. الفوتر + دخول الخدام */}
      <footer className="relative z-10 flex flex-col items-center gap-1 text-center">
        <p className="text-[10px] text-amber-200/70">أسرة التربية الكنسية - جميع الحقوق محفوظة</p>
        <button
          type="button"
          onClick={() => setStaffMode(true)}
          className="text-xs text-white/50 underline underline-offset-2 hover:text-white/80"
        >
          دخول الخدام والأدمن
        </button>
      </footer>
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
