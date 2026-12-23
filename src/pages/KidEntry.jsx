import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { useEntryPage } from '../components/ChurchBranding.jsx';
import { styleOf } from '../lib/entryTexts.js';
import { boardTextStyle } from '../lib/entryBoards.js';
import FitText from '../components/FitText.jsx';

// مكتبة قراءة QR تقيلة، وشاشات الخادم (تفعيل ونسيان الباسورد) بتتحمل لما تتطلب بس
const QrScanner = lazy(() => import('../components/QrScanner.jsx'));
const ServantActivate = lazy(() => import('../components/ServantActivate.jsx'));
const ForgotPassword = lazy(() =>
  import('../components/PasswordRecovery.jsx').then((m) => ({ default: m.ForgotPassword }))
);

// كل أسطر شاشة الدخول بنفس المقاس والشكل
const LINE_CLS = 'absolute inset-x-[6%] whitespace-nowrap text-center text-[2.7cqw] font-semibold leading-snug text-stone-600';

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


// زرار تبديل الشكل: أيقونة صغيرة في الزاوية تحت على الشمال
function LayoutToggle({ onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="تغيير شكل الصفحة"
      title="تغيير شكل الصفحة"
      className="absolute bottom-[1.2%] left-[2.5%] z-20 grid h-[8cqw] w-[8cqw] place-items-center rounded-full border border-[#f1dcb4]/80 bg-[#3b2412]/70 text-[#f7dda6] shadow-md backdrop-blur-sm transition active:scale-95"
    >
      <svg className="h-[4.4cqw] w-[4.4cqw]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M7 7h11l-3-3M17 17H6l3 3" />
      </svg>
    </button>
  );
}

// الشكل المختار (الأساسي أو المشهد بالحبل) بيتحفظ على الجهاز
const ENTRY_LAYOUT_KEY = 'entry_layout';
function readAltPref() {
  try {
    return window.localStorage.getItem(ENTRY_LAYOUT_KEY) === 'alt';
  } catch {
    return false;
  }
}
function writeAltPref(v) {
  try {
    window.localStorage.setItem(ENTRY_LAYOUT_KEY, v ? 'alt' : 'classic');
  } catch {
    /* مفيش تخزين: الزرار بيشتغل لحد ما الصفحة تتقفل */
  }
}

export default function KidEntry({ onStaff }) {
  const [code, setCode]       = useState('');
  const [err, setErr]         = useState('');
  const [scanning, setScanning] = useState(false);
  const [staffMode, setStaffMode] = useState(false);
  const [focused, setFocused] = useState(false);
  const codeRef = useRef(null);
  const [sceneLayout, setSceneLayout] = useState(readAltPref);
  const toggleLayout = () => setSceneLayout((v) => { writeAltPref(!v); return !v; });
  const { T, brand, verse, boards } = useEntryPage();
  // الكلام والعناصر اللي من الإعدادات بتفضل مخفية لحد ما الإعدادات تتحمّل، عشان متظهرش نسخة افتراضية وبعدين تتغير.
  // لو الشبكة بطيئة جداً (4 ثواني) بتظهر على أي حال.
  const [slowLoad, setSlowLoad] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setSlowLoad(true), 4000);
    return () => clearTimeout(t);
  }, []);
  const stageReady = brand !== undefined || slowLoad;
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
    // لو migration 0058 لسه متشغلتش، بنرجع لـ kid_lookup عشان الدخول ما يقفش
    let exists = null;
    const { data, error } = await supabase.rpc('kid_code_exists', { p_code: v });
    if (!error && typeof data === 'boolean') {
      exists = data;
    } else {
      const fallback = await supabase.rpc('kid_lookup', { p_code: v });
      if (fallback.error) return setErr('حصلت مشكلة، جرّب تاني');
      exists = !!fallback.data?.found;
    }
    if (exists) {
      window.location.href = `${window.location.pathname}?k=${encodeURIComponent(v)}`;
    } else {
      setErr('الكود خطأ استخدم الكاميرا');
    }
  }

  // الـ QR ممكن يتقري من أي حاجة: بنقبل بس لينك من نفس الموقع، أي لينك تاني بنرفضه
  function onScanned(text) {
    if (/^https?:\/\//i.test(text)) {
      try {
        const u = new URL(text);
        if (u.origin === window.location.origin) {
          window.location.href = u.href;
          return;
        }
      } catch { /* لينك مش سليم */ }
      return setErr('الكارت ده مش بتاع الخدمة دي');
    }
    openKid(text);
  }

  /* ——— خادم / أدمن: فورم يوزر+باسورد ——— */
  if (staffMode) {
    return <StaffLogin T={T} brand={brand} onCancel={() => setStaffMode(false)} onDone={onStaff} />;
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

  // الشكل الجديد: صورة القوس فيها مساحات فاضية، والكلام والزراير فوقها
  if (sceneLayout) {
    return (
      <div className="relative flex min-h-[100dvh] items-start justify-center overflow-hidden bg-[#22150d]">
        <style>{ENTRY_FONTS}</style>
        <div
          className="relative overflow-hidden"
          style={{
            width: 'min(100vw, calc(100dvh * 672 / 1475))',
            aspectRatio: '672 / 1475',
            containerType: 'inline-size',
            fontFamily: SANS,
          }}
        >
          <img src="/entry/entry-scene.jpg" alt="" draggable={false} className="pointer-events-none absolute inset-0 h-full w-full select-none object-fill" />

          {/* الشعارات من الإعدادات: الخدمة على الشمال، الكنيسة على اليمين */}
          {brand?.service_logo_url && (
            <img src={brand.service_logo_url} alt="" draggable={false} className="pointer-events-none absolute left-[2.5%] top-[7%] h-[11%] w-[17%] object-contain mix-blend-multiply" />
          )}
          {brand?.logo_url && (
            <img src={brand.logo_url} alt="" draggable={false} className="pointer-events-none absolute right-[2.5%] top-[7%] h-[11%] w-[17%] object-contain mix-blend-multiply" />
          )}

          {/* اسم الكنيسة: نص مقوس كريمي فوق اللوح، وتحته صليب خشبي صغير */}
          {churchName && (
            <>
              <svg
                viewBox="0 0 400 170"
                className="pointer-events-none absolute"
                style={{ left: '20%', width: '60%', top: '0.6%', height: 'auto', aspectRatio: '400 / 170', overflow: 'visible', filter: 'drop-shadow(0 0.3cqw 0.6cqw rgba(40,20,5,.55))' }}
                aria-label={churchName}
              >
                <defs>
                  <path id="church-arc" d="M 22 150 A 178 178 0 0 1 378 150" fill="none" />
                </defs>
                <text
                  fontFamily={SANS}
                  fontWeight="900"
                  fontSize="30"
                  fill="#fff8e4"
                  stroke="#5a3414"
                  strokeWidth="3"
                  strokeLinejoin="round"
                  paintOrder="stroke"
                  textAnchor="middle"
                >
                  <textPath href="#church-arc" startOffset="50%">{churchName}</textPath>
                </text>
              </svg>
              <svg
                viewBox="0 0 40 52"
                className="pointer-events-none absolute"
                style={{ left: '50%', top: '12%', width: '3.6%', transform: 'translateX(-50%)', filter: 'drop-shadow(0 0.2cqw 0.4cqw rgba(40,20,5,.5))' }}
                aria-hidden="true"
              >
                <defs>
                  <linearGradient id="wood-cross" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="#e2b177" />
                    <stop offset="1" stopColor="#8a5a2a" />
                  </linearGradient>
                </defs>
                <path d="M16 2h8v14h14v8H24v28h-8V24H2v-8h14z" fill="url(#wood-cross)" stroke="#5a3414" strokeWidth="1.5" strokeLinejoin="round" />
              </svg>
            </>
          )}
          {serviceName && (
            <p className="pointer-events-none absolute inset-x-[22%] text-center text-[5.4cqw] font-black leading-tight text-white [text-shadow:0_0.3cqw_0_#6b3d12,0_-0.3cqw_0_#6b3d12,0.3cqw_0_0_#6b3d12,-0.3cqw_0_0_#6b3d12,0_0.6cqw_1cqw_rgba(60,30,8,.45)]" style={{ top: '17.4%' }}>
              {serviceName}
            </p>
          )}
          {/* بوكس الكود اليدوي فوق اللوح الخشب السفلي */}
          <label htmlFor="kid-code-scene" className="pointer-events-none absolute inset-x-[22%] text-center text-[2.6cqw] font-bold text-[#3b2412] [text-shadow:0_0_0.8cqw_#fff]" style={{ top: '80.2%' }}>
            {T.kid_code_label}
          </label>
          <div
            className="absolute flex items-center rounded-[2.6cqw] border-2 border-[#8a5a2a] bg-[#fffaf0] px-[1.4cqw] shadow"
            style={{ left: '24%', width: '52%', top: '82.2%', height: '4.4%' }}
          >
            <div dir="ltr" className={`grid h-full w-full grid-cols-6 gap-[1cqw] py-[1cqw] ${!code && !focused ? 'invisible' : ''}`}>
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <span key={i} className="grid place-items-center rounded-[1.2cqw] border border-[#e9cfa3] bg-white text-[4cqw] font-bold text-[#1d2f52]">
                  {code[i] ?? ''}
                </span>
              ))}
            </div>
            {!code && !focused && (
              <span className="pointer-events-none absolute inset-0 grid place-items-center text-[2.6cqw] text-[#7a5a2e]">
                {T.kid_code_placeholder}
              </span>
            )}
            <input
              id="kid-code-scene"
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
            <p className="absolute inset-x-[10%] rounded-lg bg-white/95 text-center text-[2.6cqw] font-bold text-red-600" style={{ top: '77.4%' }}>
              {err}
            </p>
          )}

          {/* زرار الـ QR على اللوح الخشب السفلي (الحبل) */}
          <button
            type="button"
            onClick={() => setScanning(true)}
            aria-label={T.kid_qr_button}
            className="absolute flex items-center justify-center bg-transparent text-[3.4cqw] font-extrabold text-[#3b2412] focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-200"
            style={{ left: '24%', width: '52%', top: '88.6%', height: '4.8%' }}
          >
            <span style={styleOf(T._style, 'kid_qr_button')}>{T.kid_qr_button}</span>
          </button>

          {/* الفوتر ودخول الخدام تحت اللوح */}
          <p className="pointer-events-none absolute inset-x-0 text-center text-[2.6cqw] font-bold text-[#f8ecd0] [text-shadow:0_0.2cqw_0.6cqw_rgba(30,18,8,.85)]" style={{ top: '94.4%' }}>
            {T.footer_text}
          </p>
          <button
            type="button"
            onClick={() => setStaffMode(true)}
            className="absolute bg-transparent text-[2.4cqw] font-bold text-[#f8ecd0] underline underline-offset-2 [text-shadow:0_0.2cqw_0.6cqw_rgba(30,18,8,.85)]"
            style={{ left: '34%', width: '32%', top: '96.8%', height: '2.4%' }}
          >
            {T.staff_open_button}
          </button>

          <LayoutToggle onClick={toggleLayout} />
        </div>
      </div>
    );
  }

  return (
    <div className="relative flex min-h-[100dvh] items-start justify-center overflow-hidden bg-[#22150d]">
      <style>{ENTRY_FONTS}</style>
      {/* الخلفية: صورة الكاتدرائية ملية الشاشة كلها (على اللابتوب الجانبين بيتملوا بيها) */}
      <img
        src="/entry/cathedral.webp"
        alt=""
        aria-hidden="true"
        draggable={false}
        decoding="async"
        className="pointer-events-none absolute inset-0 h-full w-full select-none object-cover"
      />
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[#22150d]/15" />
      <div
        className="relative overflow-hidden"
        style={{
          width: 'min(100vw, calc(100dvh * 698 / 1439))',
          aspectRatio: '698 / 1439',
          containerType: 'inline-size',
          fontFamily: SANS,
        }}
      >
        <div className="absolute inset-x-0 top-0" style={{ height: '100%', opacity: stageReady ? 1 : 0, transition: 'opacity .25s ease' }}>
        <LayoutToggle onClick={toggleLayout} />
        {/* الصورة الكلاسيكية كاملة (القوس + الولد والإنجيل + الأيقونات + اللوجوهات)، طبقة واحدة عشان تحميل أسرع */}
        <img
          src="/entry/classic-entry-clean.webp"
          alt=""
          draggable={false}
          fetchPriority="high"
          decoding="async"
          className="pointer-events-none absolute inset-0 h-full w-full select-none object-fill"
        />

        {/* العنوان فوق (اسم الكنيسة والخدمة من الإعدادات) */}
        <div className="pointer-events-none absolute inset-x-0 top-0 h-full text-center">
          <span className="absolute inset-x-0 whitespace-nowrap text-[3.25cqw] font-bold" style={{ top: '3.3%', ...goldText }}>
            {churchName}
          </span>
          {serviceName && (
            <span className="absolute inset-x-0 whitespace-nowrap text-[3.36cqw] font-bold" style={{ top: '6%', ...goldText }}>
              {serviceName}
            </span>
          )}
          <span className="absolute inset-x-0 whitespace-nowrap text-[4cqw] font-black" style={{ top: '8.7%', ...whiteText }}>
            {T.kid_app_title}
          </span>
          <span
            className="absolute inset-x-0 whitespace-nowrap text-[5.46cqw] leading-none"
            style={{ top: '11.7%', fontFamily: "'GreatVibesEntry', cursive", ...goldText }}
          >
            Sunday School Champions
          </span>
          {/* لوجوهات الكنيسة والخدمة من الإعدادات: نفس حجم ودايرة شاشة الخادم، في النص بين اسم الكنيسة و Sunday School */}
          {brand?.logo_url && (
            <img src={brand.logo_url} alt="" draggable={false} className="pointer-events-none absolute h-[15cqw] w-[15cqw] rounded-full bg-white object-cover shadow-lg ring-2 ring-[#d4af37]" style={{ right: '4%', top: '6.5%' }} />
          )}
          {brand?.service_logo_url && (
            <img src={brand.service_logo_url} alt="" draggable={false} className="pointer-events-none absolute h-[15cqw] w-[15cqw] rounded-full bg-white object-cover shadow-lg ring-2 ring-[#d4af37]" style={{ left: '4%', top: '6.5%' }} />
          )}
        </div>

        <h2
          className="absolute inset-x-[10%] text-center text-[5.2cqw] font-black leading-none text-[#1d2f52]"
          style={{ top: '49%', ...styleOf(T._style, 'kid_title') }}
        >
          {T.kid_title}
        </h2>

        {/* كل سطر ليه حجم وخط خاصين بيه (من الإعدادات)، ومفيش سطر بيورث من سطر تاني */}
        <p
          className={LINE_CLS}
          style={{ top: '52.6%', ...styleOf(T._style, 'welcome_message') }}
        >
          {T.welcome_message}
        </p>
        <p
          className={LINE_CLS}
          style={{ top: '55.4%', ...styleOf(T._style, 'kid_points_label') }}
        >
          {T.kid_points_label}
        </p>
        <p
          className={LINE_CLS}
          style={{ top: '57.6%', ...styleOf(T._style, 'kid_points_list') }}
        >
          {T.kid_points_list}
        </p>

        {/* اللوحة الذهبي (مكان تحت النقاط وفوق الكود): إطار للكلام، فاضية لحد دلوقتي */}
        <img
          src="/entry/board.webp"
          alt=""
          aria-hidden="true"
          draggable={false}
          decoding="async"
          className="pointer-events-none absolute select-none"
          style={{ left: '22%', width: '56%', top: '59.6%' }}
        />
        {/* آية اليوم: الهيدر جوه الهامش في الركن اليمين فوق، والآية في باقي المساحة (هامش 1.5 مللي من كل الجهات) */}
        <div className="pointer-events-none absolute" style={{ left: '22%', width: '56%', top: '59.6%', height: '8.8%' }}>
          <p
            className="absolute whitespace-nowrap leading-tight"
            style={{ top: '9%', right: '17%', ...boardTextStyle(boards.verse.header_style, 2.2), fontWeight: 700 }}
          >
            {boards.verse.header}
          </p>
          <div className="absolute" style={{ top: '33%', left: '10%', right: '10%', height: '1px', background: 'linear-gradient(to left, transparent, rgba(120,84,40,0.75) 20%, rgba(120,84,40,0.75) 80%, transparent)' }} />
          <FitText
            className="absolute leading-snug"
            text={verse ? `«${verse.text}»${verse.ref ? ` (${verse.ref})` : ''}` : boards.verse.fallbackText}
            style={{
              top: '40%',
              bottom: '1.5mm',
              left: '1.5mm',
              right: '1.5mm',
              ...boardTextStyle(boards.verse.text_style, 2.4),
              fontWeight: 600,
            }}
          />
        </div>

        <label
          htmlFor="kid-code"
          className={LINE_CLS}
          style={{ top: '69.2%', ...styleOf(T._style, 'kid_code_label') }}
        >
          {T.kid_code_label}
        </label>

        {/* خانات الكود: 6 خانات، الحقل الحقيقي شفاف فوقهم عشان الكيبورد يفتح على الموبايل */}
        <div
          className="absolute flex items-center rounded-[2.6cqw] border border-slate-200 bg-slate-50 px-[1.4cqw]"
          style={{ left: '24%', width: '52.3%', top: '71.2%', height: '4.6%' }}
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
              {T.kid_code_placeholder}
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
            style={{ top: '76.2%' }}
          >
            {err}
          </p>
        )}


          {/* زرار الدخول بالكاميرا (QR): بيفتح الكاميرا، بنفس الشكل البيج اللي في الشاشة المتفق عليها */}
        <button
          type="button"
          onClick={() => setScanning(true)}
          className="absolute flex items-center justify-center gap-[1.6cqw] rounded-[3cqw] border border-[#f1dcb4]/70 bg-gradient-to-b from-[#e9cfa3] via-[#cfa878] to-[#a9804e] font-extrabold text-[#3b2412] shadow-[0_0.8cqw_0_#7a5a32,0_1.6cqw_3cqw_rgba(60,36,18,.25)] transition active:translate-y-[0.4cqw] active:shadow-[0_0.3cqw_0_#7a5a32]"
          style={{ left: '24%', width: '52.3%', top: '78.4%', height: '4.3%' }}
        >
          <svg className="h-[4.4cqw] w-[4.4cqw]" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2M7 7h3v3H7zM14 7h3v3h-3zM7 14h3v3H7z" />
          </svg>
          <span className="text-[3.3cqw]" style={styleOf(T._style, 'kid_qr_button')}>{T.kid_qr_button}</span>
        </button>

        {/* بورد الإعلانات (فوق الفوتر): الإطار الذهبي بيتمط، الهيدر جوه الهامش فوق، والأسطر تحته وبتلف عادي */}
        <div
          className="pointer-events-none absolute text-center"
          style={{
            left: '24%',
            width: '52.3%',
            top: '83.2%',
            height: '11%',
            borderStyle: 'solid',
            borderWidth: '1.6cqw',
            borderImageSource: "url('/entry/card-frame.webp')",
            borderImageSlice: '40 fill',
            borderImageWidth: '1.6cqw',
            borderImageRepeat: 'stretch',
          }}
        >
          <p
            className="absolute whitespace-nowrap leading-tight"
            style={{ top: '9%', right: '9%', ...boardTextStyle(boards.ann.header_style, 2.1), fontWeight: 700 }}
          >
            {boards.ann.headerIcon ? `${boards.ann.headerIcon} ` : ''}{boards.ann.header}
          </p>
          <div className="absolute" style={{ top: '33%', left: '10%', right: '10%', height: '1px', background: 'linear-gradient(to left, transparent, rgba(120,84,40,0.75) 20%, rgba(120,84,40,0.75) 80%, transparent)' }} />
          <div className="absolute flex flex-col justify-center" style={{ top: '40%', bottom: '1.5mm', left: '1.5mm', right: '1.5mm' }}>
            {boards.ann.lines.map((ln, i) => (
              <p key={i} className="leading-snug" style={boardTextStyle(boards.ann.line_style, 1.9)}>
                {ln.icon ? `${ln.icon} ` : ''}{ln.text}
              </p>
            ))}
          </div>
        </div>

        {/* الفوتر */}
        <footer className="absolute inset-x-0 flex flex-col items-center text-center" style={{ top: '95.6%' }}>
          <p className="text-[10px] text-amber-100/90 drop-shadow-[0_1px_2px_rgba(0,0,0,0.6)]">
            <span style={styleOf(T._style, 'footer_text')}>{T.footer_text}</span>
          </p>
          {/* نفس سطر حقوق النشر اللي في باقي الشاشات (AppFooter) */}
          <p className="text-[10px] text-amber-100/70 drop-shadow-[0_1px_2px_rgba(0,0,0,0.6)]">&copy; 2026 جميع الحقوق محفوظة</p>
        </footer>

        {/* زرار الخدام: شكل خادم واقف تحت على اليمين، والكلمة تحته */}
        <button
          type="button"
          onClick={() => setStaffMode(true)}
          aria-label="دخول الخدام والأدمن"
          title="دخول الخدام والأدمن"
          className="absolute flex flex-col items-center gap-[0.3cqw] text-[#f7dda6] transition active:scale-95"
          style={{ right: '2%', bottom: '1.2%', width: '13cqw' }}
        >
          <img
            src="/entry/servant.webp"
            alt=""
            aria-hidden="true"
            draggable={false}
            className="h-[12.36cqw] w-auto select-none drop-shadow-[0_1px_2px_rgba(45,18,0,.7)]"
          />
          <span className="whitespace-nowrap text-[2.4cqw] font-bold" style={{ textShadow: '0 1px 2px rgba(45,18,0,.9)' }}>الخدام</span>
        </button>
        </div>
      </div>
    </div>
  );
}

/* ——— فورم الخادم/الأدمن ——— */
function StaffLogin({ T, brand, onCancel, onDone }) {
  const [email, setEmail]   = useState('');
  const [pass, setPass]     = useState('');
  const [err, setErr]       = useState('');
  const [loading, setLoading] = useState(false);
  const [activating, setActivating] = useState(false);
  const [forgot, setForgot] = useState(false);

  if (forgot) {
    return (
      <Suspense fallback={null}>
        <ForgotPassword onBack={() => setForgot(false)} />
      </Suspense>
    );
  }

  if (activating) {
    return (
      <Suspense fallback={null}>
        <ServantActivate onCancel={() => setActivating(false)} onDone={onDone} />
      </Suspense>
    );
  }

  // دخول بالبصمة (اختياري): لو الخادم سجّل بصمة من حسابه قبل كده
  async function passkeyLogin() {
    setErr('');
    setLoading(true);
    try {
      const { data, error } = await supabase.auth.signInWithPasskey();
      if (error) throw error;
      if (!data?.session) throw new Error('no session');
      if (onDone) onDone();
    } catch (e) {
      console.error('passkey sign-in failed', e);
      if (e?.name === 'NotAllowedError') setErr('اتلغى الدخول بالبصمة');
      else setErr(`ما قدرناش ندخلك بالبصمة: ${e?.name ?? ''} ${e?.message ?? ''}`.trim());
    } finally {
      setLoading(false);
    }
  }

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
    <div className="admin-church-shell flex min-h-[100dvh] items-center justify-center px-4 py-6">
      <div className="flex w-full max-w-sm flex-col items-center gap-4">
        <header className="flex w-full items-center justify-between gap-3 text-center text-[#f7dda6]">
          {/* لوجو الكنيسة على اليمين، لوجو الخدمة على الشمال (زي شاشة الدخول الرئيسية) */}
          <div className="grid w-16 place-items-center">
            {brand?.logo_url && <img src={brand.logo_url} alt="" draggable={false} className="h-16 w-16 rounded-full bg-white object-cover ring-2 ring-[#d4af37] shadow-lg" />}
          </div>
          <div className="flex flex-col items-center">
            {brand?.church_name && (
              <p className="mb-1 text-sm font-black tracking-wide text-[#f7dda6] drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)]">{brand.church_name}</p>
            )}
            <p className="text-lg font-black text-[#fff8e4]" style={styleOf(T._style, 'staff_app_title')}>{T.staff_app_title}</p>
            <p className="admin-entry-script text-2xl leading-none" dir="ltr">Sunday School Champions</p>
          </div>
          <div className="grid w-16 place-items-center">
            {brand?.service_logo_url && <img src={brand.service_logo_url} alt="" draggable={false} className="h-16 w-16 rounded-full bg-white object-cover ring-2 ring-[#d4af37] shadow-lg" />}
          </div>
        </header>
        <div className="flex w-full flex-col gap-4 rounded-3xl border border-[#e9cfa3] bg-white p-5 text-[#1d2f52] shadow-2xl sm:p-7">
          <h1 className="text-center text-xl font-black" style={styleOf(T._style, 'staff_title')}>{T.staff_title}</h1>

          {typeof window !== 'undefined' && window.PublicKeyCredential && (
            <div className="flex flex-col items-center gap-2">
              {/* داود على الشمال، زرار البصمة في النص، وصورة الخادم على اليمين (dir=ltr عشان الترتيب يبقى ثابت) */}
              <div dir="ltr" className="flex items-center justify-center gap-4">
                <img src="/entry/david.png" alt="" aria-hidden="true" draggable={false} className="pointer-events-none h-20 w-auto select-none object-contain" style={{ transform: 'scaleX(-1)' }} />
              <button
                type="button"
                onClick={passkeyLogin}
                disabled={loading}
                aria-busy={loading}
                aria-label="دخول بالبصمة"
                className={`grid h-20 w-20 place-items-center rounded-full border-2 border-[#cfa878] bg-[#fff8e4] text-[#684a2c] shadow transition hover:bg-[#e9cfa3] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#806039] disabled:opacity-50 ${loading ? 'animate-pulse ring-4 ring-[#e9cfa3]' : ''}`}
              >
                <svg viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M12 10a2 2 0 0 0-2 2c0 1.02-.1 2.51-.26 4" />
                  <path d="M14 13.12c0 2.38 0 6.38-1 8.88" />
                  <path d="M17.29 21.02c.12-.6.43-2.3.5-3.02" />
                  <path d="M2 12a10 10 0 0 1 18-6" />
                  <path d="M2 16h.01" />
                  <path d="M21.8 16c.2-2 .131-5.354 0-6" />
                  <path d="M5 19.5C5.5 18 6 15 6 12a6 6 0 0 1 .34-2" />
                  <path d="M8.65 4.46A6 6 0 0 1 18 8" />
                  <path d="M9 12a3 3 0 0 1 6 0c0 .24-.009.476-.026.71" />
                </svg>
              </button>
                <img src="/entry/servant.webp" alt="" aria-hidden="true" draggable={false} className="pointer-events-none h-20 w-auto select-none object-contain" />
              </div>
              <span className="text-sm font-bold text-[#684a2c]" style={styleOf(T._style, 'staff_fingerprint')}>{loading ? 'جاري التحقق...' : T.staff_fingerprint}</span>
            </div>
          )}

          <form onSubmit={submit} className="flex flex-col gap-3">
            <label htmlFor="staff-login" className="sr-only">الاسم أو البريد الإلكتروني</label>
            <input
              id="staff-login"
              type="text"
              className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-3 text-[#1d2f52] focus:border-[#a9804e] focus:outline-none focus:ring-2 focus:ring-[#e9cfa3]"
              placeholder={T.staff_user_placeholder}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="username"
              required
              dir="auto"
            />
            <label htmlFor="staff-password" className="sr-only">كلمة السر</label>
            <input
              id="staff-password"
              type="password"
              className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-3 text-[#1d2f52] focus:border-[#a9804e] focus:outline-none focus:ring-2 focus:ring-[#e9cfa3]"
              placeholder={T.staff_password_placeholder}
              value={pass}
              onChange={(e) => setPass(e.target.value)}
              autoComplete="current-password"
              required
              dir="ltr"
            />
            {err && <p role="alert" className="text-center text-sm font-semibold text-red-600">{err}</p>}
            <button
              className="min-h-11 w-full rounded-xl border border-[#cfa878] bg-[#e9cfa3] py-3 font-extrabold text-[#3b2412] transition hover:bg-[#cfa878] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#806039] disabled:opacity-50"
              disabled={loading}
            >
              {loading ? '...' : 'دخول'}
            </button>
          </form>


          <button
            type="button"
            onClick={() => setActivating(true)}
            className="min-h-11 w-full text-sm font-bold text-[#684a2c] underline underline-offset-2"
          >
            أول مرة؟ فعّل حسابك
          </button>

          <button
            type="button"
            onClick={() => setForgot(true)}
            className="min-h-11 w-full text-sm font-bold text-[#684a2c] underline underline-offset-2"
          >
            نسيت كلمة السر؟
          </button>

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
