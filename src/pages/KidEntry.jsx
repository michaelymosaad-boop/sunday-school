import { lazy, Suspense, useRef, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { useBranding } from '../components/ChurchBranding.jsx';

// مكتبة قراءة QR تقيلة، بنأجل تحميلها لحد ما حد يدوس على "امسح بالكاميرا" فعلاً
const QrScanner = lazy(() => import('../components/QrScanner.jsx'));

// نقش هندسي خفيف بالذهبي (معين متشابك) في خلفية شاشة الكاميرا
const PATTERN =
  "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='48' height='48'><path d='M24 2L46 24L24 46L2 24Z' fill='none' stroke='%23d4af37' stroke-opacity='0.14' stroke-width='1'/></svg>\")";

// الخطوط اللي في تصميم الدخول (Cairo للعربي، وGreat Vibes للعنوان الإنجليزي)
const ENTRY_FONTS = `
@font-face{font-family:'CairoEntry';font-style:normal;font-weight:200 1000;font-display:swap;
  src:url(/entry/fonts/cairo-ar.woff2) format('woff2');
  unicode-range:U+0600-06FF,U+0750-077F,U+0870-0891,U+08E3-08FF,U+200C-200E,U+2010-2011,U+FB50-FDFF,U+FE70-FEFC}
@font-face{font-family:'CairoEntry';font-style:normal;font-weight:200 1000;font-display:swap;
  src:url(/entry/fonts/cairo-latin.woff2) format('woff2');
  unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+2000-206F,U+20AC,U+2122,U+2212}
@font-face{font-family:'GreatVibesEntry';font-style:normal;font-weight:400;font-display:swap;
  src:url(/entry/fonts/great-vibes.woff2) format('woff2')}
`;

const SANS = "'CairoEntry','Cairo',system-ui,sans-serif";

// الصورة اتقصت من تحت لحد ما الكارت يخلص (1760 من 2337 بكسل). المسافات اللي بالنسبة للتصميم الأصلي
// بتتحول هنا لنسبة من ارتفاع الصورة الجديد
const POSTER_H = 1760;
const POSTER_ORIG_H = 2337;
const Y = (v) => `${((v * POSTER_ORIG_H) / POSTER_H).toFixed(3)}%`;

// شاشة الدخول: الصورة الكاملة للتصميم (كاتدرائية + داود + الكارت + الأيقونات + اللوجوهات)،
// والكلام والخانات والزرار فوقها بنسب ثابتة من التصميم، فالصفحة بتتقاس مع الشاشة من غير سكرول.
// الحجم كله بوحدة cqw (نسبة من عرض التصميم)، فبيكبر ويصغر مع الشاشة.
export default function KidEntry({ onStaff }) {
  const [code, setCode]       = useState('');
  const [err, setErr]         = useState('');
  const [scanning, setScanning] = useState(false);
  const [staffMode, setStaffMode] = useState(false);
  const [focused, setFocused] = useState(false);
  const codeRef = useRef(null);
  const brand = useBranding('login');
  const churchName = brand?.church_name || 'مدارس الأحد';
  const serviceName = brand?.service_name || '';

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
    const { data, error } = await supabase.rpc('kid_lookup', { p_code: v });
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

  /* ——— الكاميرا للـ QR ——— */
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

  const goldText = {
    backgroundImage: 'linear-gradient(180deg,#fff8e4 0%,#f7dda6 40%,#e3b463 76%,#cd9440 100%)',
    WebkitBackgroundClip: 'text',
    backgroundClip: 'text',
    color: 'transparent',
    filter: 'drop-shadow(0 1.2px 1px rgba(45,18,0,.72))',
  };
  const whiteText = {
    backgroundImage: 'linear-gradient(180deg,#ffffff 0%,#fffdf4 40%,#f8ebcd 78%,#efd9ab 100%)',
    WebkitBackgroundClip: 'text',
    backgroundClip: 'text',
    color: 'transparent',
    filter: 'drop-shadow(0 1.2px 1px rgba(45,18,0,.72))',
  };

  return (
    <div className="relative flex min-h-[100dvh] items-start justify-center overflow-hidden bg-[#22150d]">
      <style>{ENTRY_FONTS}</style>
      {/* الخلفية: صورة الكاتدرائية النضيفة (من غير الكارت) مضببة وملية الشاشة كلها */}
      <img
        src="/entry/cathedral.jpg"
        alt=""
        aria-hidden="true"
        draggable={false}
        className="pointer-events-none absolute inset-0 h-full w-full scale-110 select-none object-cover opacity-70 blur-xl"
      />
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[#22150d]/30" />
      <div
        className="relative overflow-hidden"
        style={{
          width: 'min(100vw, calc(100dvh * 1080 / 2337))',
          aspectRatio: `1080 / ${POSTER_H}`,
          containerType: 'inline-size',
          fontFamily: SANS,
        }}
      >
        {/* صورة التصميم كاملة */}
        <img
          src="/entry/poster.webp"
          alt=""
          draggable={false}
          className="pointer-events-none absolute inset-0 h-full w-full select-none object-cover"
          style={{
            WebkitMaskImage: 'linear-gradient(to bottom, #000 94%, transparent 100%)',
            maskImage: 'linear-gradient(to bottom, #000 94%, transparent 100%)',
          }}
        />

        {/* العنوان فوق (اسم الكنيسة والخدمة من الإعدادات) */}
        <div className="pointer-events-none absolute inset-x-0 top-0 h-full text-center">
          <span className="absolute inset-x-0 whitespace-nowrap text-[3.25cqw] font-bold" style={{ top: Y(3.3), ...goldText }}>
            {churchName}
          </span>
          {serviceName && (
            <span className="absolute inset-x-0 whitespace-nowrap text-[3.36cqw] font-bold" style={{ top: Y(6), ...goldText }}>
              {serviceName}
            </span>
          )}
          <span className="absolute inset-x-0 whitespace-nowrap text-[4cqw] font-black" style={{ top: Y(8.7), ...whiteText }}>
            أبطال مدارس الأحد
          </span>
          <span
            className="absolute inset-x-0 whitespace-nowrap text-[5.46cqw] leading-none"
            style={{ top: Y(11.7), fontFamily: "'GreatVibesEntry', cursive", ...goldText }}
          >
            Sunday School Champions
          </span>
        </div>

        {/* الكارت: بنغطي الكلام القديم اللي في الصورة وبنكتب مكانه (عشان يفضل قابل للتعديل) */}
        <div aria-hidden="true" className="absolute left-[18%] w-[64%] rounded-[3cqw] bg-white" style={{ top: "56.4%", height: "36.8%" }} />

        <h2
          className="absolute inset-x-[10%] text-center text-[5.2cqw] font-black leading-none text-[#1d2f52]"
          style={{ top: Y(43.4) }}
        >
          أهلاً بك يا تشامبيون
        </h2>

        <div className="absolute inset-x-[10%] text-center font-bold leading-snug text-[#2c3e5c]" style={{ top: Y(47.2) }}>
          <p className="text-[3.9cqw]">نقاطي لحضور فعاليات الخدمة:</p>
          <p className="text-[3.9cqw] font-semibold">قداس وخدمة القداس وتسبحة</p>
        </div>

        <label
          htmlFor="kid-code"
          className="absolute inset-x-[6%] whitespace-nowrap text-center text-[2.7cqw] font-semibold text-stone-600"
          style={{ top: Y(54) }}
        >
          أدخل كود الدخول الخاص بك المسجل على ID
        </label>

        {/* خانات الكود: 6 خانات، الحقل الحقيقي شفاف فوقهم عشان الكيبورد يفتح على الموبايل */}
        <div
          className="absolute flex items-center rounded-[2.6cqw] border border-slate-200 bg-slate-50 px-[1.4cqw]"
          style={{ left: '24%', width: '52.3%', top: Y(56.8), height: Y(4.6) }}
        >
          <div dir="ltr" className={`grid h-full w-full grid-cols-6 gap-[1cqw] py-[1.2cqw] ${!code && !focused ? 'invisible' : ''}`}>
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <span
                key={i}
                className="grid place-items-center rounded-[1.2cqw] border border-slate-200 bg-white text-[4.2cqw] font-bold text-sky-950"
              >
                {code[i] ?? ''}
              </span>
            ))}
          </div>
          {!code && !focused && (
            <span className="pointer-events-none absolute inset-0 grid place-items-center text-[2.6cqw] text-stone-400">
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

        {err && (
          <p
            className="absolute inset-x-[10%] text-center text-[2.3cqw] font-bold text-red-600"
            style={{ top: Y(61.4) }}
          >
            {err}
          </p>
        )}

        {/* زرار الـ QR: بيفتح الكاميرا */}
        <button
          type="button"
          onClick={() => setScanning(true)}
          className="absolute flex items-center justify-center gap-[1.6cqw] rounded-full bg-gradient-to-b from-[#22bdf2] via-[#0fa6e8] to-[#0b7fd6] font-bold text-white shadow-[0_1.6cqw_4cqw_rgba(10,118,207,.38)] transition active:translate-y-[0.2cqw]"
          style={{ left: '24%', width: '52.3%', top: Y(62.9), height: Y(4.3), textShadow: '0 1px 2px rgba(0,45,90,.28)' }}
        >
          <svg className="h-[4.4cqw] w-[4.4cqw]" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2M7 7h3v3H7zM14 7h3v3h-3zM7 14h3v3H7z" />
          </svg>
          <span className="text-[3.3cqw]">دخول بالكود السريع (QR)</span>
        </button>

      </div>
      {/* الفوتر + دخول الخدام: تحت الشاشة كلها */}
      <footer className="absolute inset-x-0 bottom-0 flex flex-col items-center gap-1 px-4 pb-[max(16px,env(safe-area-inset-bottom))] pt-4 text-center">
        <p className="text-xs text-amber-100/90 drop-shadow-[0_1px_2px_rgba(0,0,0,0.6)]">
          أسرة التربية الكنسية - جميع الحقوق محفوظة
        </p>
        <button
          type="button"
          onClick={() => setStaffMode(true)}
          className="text-sm text-white/80 underline underline-offset-2 hover:text-white"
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
