import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { useBranding, useEntryTexts } from '../components/ChurchBranding.jsx';
import { styleOf } from '../lib/entryTexts.js';

// كل أسطر شاشة الدخول (الترحيب، النقاط، الفعاليات، الكود) بنفس المقاس والشكل، والإعدادات بتغيّر بس لو الأدمن اختار حاجة
const LINE_CLS = 'absolute inset-x-[6%] whitespace-nowrap text-center text-[2.7cqw] font-semibold leading-snug text-stone-600';
import ServantActivate from '../components/ServantActivate.jsx';
import { ForgotPassword } from '../components/PasswordRecovery.jsx';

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


// شاشة الدخول: الصورة الكاملة للتصميم (كاتدرائية + داود + الكارت + الأيقونات + اللوجوهات)،
// والكلام والخانات والزرار فوقها بنسب ثابتة من التصميم.
// الحجم كله بوحدة cqw (نسبة من عرض التصميم)، فبيكبر ويصغر مع الشاشة.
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

// الشكل الجديد (القوس): بيتحفظ على الجهاز ده لحد ما نتأكد منه ونمسح القديم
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
  const T = useEntryTexts();
  const [code, setCode]       = useState('');
  const [err, setErr]         = useState('');
  const [scanning, setScanning] = useState(false);
  const [staffMode, setStaffMode] = useState(false);
  const [focused, setFocused] = useState(false);
  const [alt, setAlt] = useState(readAltPref);
  const codeRef = useRef(null);
  const toggleLayout = () => setAlt((v) => { writeAltPref(!v); return !v; });
  // آية اليوم المتجددة: بتتغير كل يوم من جدول الآيات (نفس الجدول اللي في الإعدادات)
  const [dayVerse, setDayVerse] = useState(null);
  useEffect(() => {
    let alive = true;
    supabase
      .from('verses')
      .select('text,reference')
      .order('sort_order', { ascending: true })
      .then(({ data }) => {
        if (!alive || !data?.length) return;
        const start = new Date(new Date().getFullYear(), 0, 0);
        const day = Math.floor((Date.now() - start) / 86400000);
        setDayVerse(data[day % data.length]);
      });
    return () => {
      alive = false;
    };
  }, []);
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

  // الشكل الجديد: صورة القوس فيها مساحات فاضية، والكلام والزراير فوقها
  if (alt) {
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
          <img src="/entry/entry-arch.jpg" alt="" draggable={false} className="pointer-events-none absolute inset-0 h-full w-full select-none object-fill" />

          {/* اسم الكنيسة والخدمة (أعلى اللوح الخشب) */}
          <p className="pointer-events-none absolute inset-x-[8%] text-center text-[3.4cqw] font-bold text-[#4b2e14]" style={{ top: '50.8%' }}>
            {churchName}
          </p>
          {serviceName && (
            <p className="pointer-events-none absolute inset-x-[8%] text-center text-[3cqw] font-semibold text-[#6b4a22]" style={{ top: '53%' }}>
              {serviceName}
            </p>
          )}

          {/* آية اليوم على الشريط الكريمي فوق */}
          {dayVerse && (
            <div className="pointer-events-none absolute inset-x-[25%] flex flex-col items-center justify-center text-center" style={{ top: '54.4%', height: '5.2%' }}>
              <p className="text-[2.4cqw] font-bold text-[#7a4a1c]">آية اليوم المتجددة</p>
              <p className="text-[2.6cqw] font-semibold leading-snug text-[#3b2412]">«{dayVerse.text}»{dayVerse.reference ? ` (${dayVerse.reference})` : ''}</p>
            </div>
          )}

          {/* عنوان التطبيق + الترحيب والنقط داخل القوس الأبيض */}
          <h2 className="pointer-events-none absolute inset-x-[12%] text-center text-[4.6cqw] font-black leading-none text-[#7a2a1c]" style={{ top: '61.2%' }}>
            {T.kid_app_title}
          </h2>
          <h3 className="pointer-events-none absolute inset-x-[14%] text-center text-[4cqw] font-black leading-tight text-[#3b2412]" style={{ top: '65%' }}>
            {T.kid_title}
          </h3>
          <p className="pointer-events-none absolute inset-x-[14%] text-center text-[3cqw] font-semibold text-[#5a3a17]" style={{ top: '68.6%' }}>
            {T.welcome_message}
          </p>
          <p className="pointer-events-none absolute inset-x-[14%] text-center text-[2.8cqw] text-[#5a3a17]" style={{ top: '70.6%' }}>
            {T.kid_points_label} {T.kid_points_list}
          </p>

          {/* بوكس الكود اليدوي */}
          <label htmlFor="kid-code-alt" className="pointer-events-none absolute inset-x-[14%] text-center text-[2.8cqw] font-bold text-[#3b2412]" style={{ top: '72.4%' }}>
            {T.kid_code_label}
          </label>
          <div
            className="absolute flex items-center rounded-[2.6cqw] border-2 border-[#c9a46a] bg-[#fffaf0] px-[1.4cqw]"
            style={{ left: '24%', width: '52%', top: '74%', height: '4%' }}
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
              id="kid-code-alt"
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

          {/* زرار الـ QR على الشريط الذهبي */}
          <button
            type="button"
            onClick={() => setScanning(true)}
            className="absolute flex items-center justify-center rounded-full bg-transparent text-[3.6cqw] font-extrabold text-[#3b2412] focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-200"
            style={{ left: '24%', width: '52%', top: '78.8%', height: '4%' }}
            aria-label={T.kid_qr_button}
          >
            <span style={styleOf(T._style, 'kid_qr_button')}>{T.kid_qr_button}</span>
          </button>

          {err && (
            <p className="absolute inset-x-[10%] text-center text-[2.6cqw] font-bold text-red-600" style={{ top: '83%' }}>
              {err}
            </p>
          )}

          {/* إعلانات وتنبيهات الخدمة: من الإعدادات، كل سطر إعلان */}
          {brand?.announcements?.trim() && (
            <div className="pointer-events-none absolute inset-x-[13%] overflow-hidden rounded-[2.4cqw] border border-[#e9cfa3] bg-[#fffaf0]/95 px-[2cqw] py-[1.2cqw] text-center" style={{ top: '85.6%', height: '6.4%' }}>
              <p className="text-[2.4cqw] font-bold text-[#7a2a1c]">إعلانات وتنبيهات الخدمة</p>
              {brand.announcements.split('\n').filter((l) => l.trim()).slice(0, 3).map((line, i) => (
                <p key={i} className="truncate text-[2.2cqw] text-[#3b2412]">{line.trim()}</p>
              ))}
            </div>
          )}

          {/* الفوتر ودخول الخدام تحت الصندوق الكريمي */}
          <p className="pointer-events-none absolute inset-x-0 text-center text-[2.6cqw] font-semibold text-[#5a3a17]" style={{ top: '93.2%' }}>
            {T.footer_text}
          </p>
          <button
            type="button"
            onClick={() => setStaffMode(true)}
            className="absolute bg-transparent text-[2.4cqw] font-semibold text-[#5a3a17] underline underline-offset-2"
            style={{ left: '34%', width: '32%', top: '96%', height: '2.4%' }}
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
        src="/entry/cathedral.jpg"
        alt=""
        aria-hidden="true"
        draggable={false}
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
        <div className="absolute inset-x-0 top-0" style={{ height: '100%' }}>
        <LayoutToggle onClick={toggleLayout} />
        {/* صورة التصميم مع قص المساحة الفارغة أسفلها */}
        {/* الطبقات: الخلفية (القوس)، وبعدين الشخصية والإنجيل والصليب، وبعدين الشعارين والأيقونات */}
        <img src="/entry/layer-bg-v3.webp" alt="" draggable={false} className="pointer-events-none absolute inset-0 h-full w-full select-none object-fill" />
        <img src="/entry/layer-boy-v2.webp" alt="" draggable={false} className="pointer-events-none absolute inset-0 h-full w-full select-none object-fill" />
        <img src="/entry/layer-icons-v2.webp" alt="" draggable={false} className="pointer-events-none absolute inset-0 h-full w-full select-none object-fill" />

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
        </div>

        {/* الكارت: بنغطي الكلام القديم اللي في الصورة وبنكتب مكانه (عشان يفضل قابل للتعديل) */}
        {/* تجربة: الكارت الأبيض اتشال (لو محتاجه رجّعه بالـ revert) */}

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

        {/* الفوتر + دخول الخدام: مسافة تحت الزرار مساوية للمسافة فوق الكارت */}
        <footer className="absolute inset-x-0 flex flex-col items-center gap-[0.6cqw] text-center" style={{ top: '93.4%' }}>
          <p className="text-xs text-amber-100/90 drop-shadow-[0_1px_2px_rgba(0,0,0,0.6)]">
            <span style={styleOf(T._style, 'footer_text')}>{T.footer_text}</span>
          </p>
          <button
            type="button"
            onClick={() => setStaffMode(true)}
            className="-m-3 p-3 text-[8px] text-white/80 underline underline-offset-2 hover:text-white"
          >
            {T.staff_open_button}
          </button>
        </footer>
        </div>
      </div>
    </div>
  );
}

/* ——— فورم الخادم/الأدمن ——— */
function StaffLogin({ onCancel, onDone }) {
  const T = useEntryTexts();
  const [email, setEmail]   = useState('');
  const [pass, setPass]     = useState('');
  const [err, setErr]       = useState('');
  const [loading, setLoading] = useState(false);
  const [activating, setActivating] = useState(false);
  const [forgot, setForgot] = useState(false);

  if (forgot) {
    return <ForgotPassword onBack={() => setForgot(false)} />;
  }

  if (activating) {
    return <ServantActivate onCancel={() => setActivating(false)} onDone={onDone} />;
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
        <header className="text-center text-[#f7dda6]">
          <p className="text-lg font-black text-[#fff8e4]" style={styleOf(T._style, 'staff_app_title')}>{T.staff_app_title}</p>
          <p className="admin-entry-script text-2xl leading-none" dir="ltr">Sunday School Champions</p>
        </header>
        <div className="flex w-full flex-col gap-4 rounded-3xl border border-[#e9cfa3] bg-white p-5 text-[#1d2f52] shadow-2xl sm:p-7">
          <h1 className="text-center text-xl font-black" style={styleOf(T._style, 'staff_title')}>{T.staff_title}</h1>

          {typeof window !== 'undefined' && window.PublicKeyCredential && (
            <div className="flex flex-col items-center gap-2">
              <button
                type="button"
                onClick={passkeyLogin}
                disabled={loading}
                aria-label="دخول بالبصمة"
                className="grid h-20 w-20 place-items-center rounded-full border-2 border-[#cfa878] bg-[#fff8e4] text-[#684a2c] shadow transition hover:bg-[#e9cfa3] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#806039] disabled:opacity-50"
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
              <span className="text-sm font-bold text-[#684a2c]" style={styleOf(T._style, 'staff_fingerprint')}>{T.staff_fingerprint}</span>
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
