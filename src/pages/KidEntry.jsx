import { lazy, Suspense, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import ChurchBranding, { ServiceLogoCorner, ChurchLogoBackdrop } from '../components/ChurchBranding.jsx';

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

  /* ——— الشاشة الرئيسية: زرار الكارت الكبير أول حاجة، والكود تحت لو احتاجه ——— */
  return (
    <div className="relative grid min-h-screen place-items-center overflow-hidden bg-[#0b1d3a] p-4" style={{ backgroundImage: PATTERN }}>
      <ChurchLogoBackdrop slot="login" />
      <ServiceLogoCorner slot="login" />
      <div className="relative z-10 w-full max-w-sm space-y-6 rounded-3xl border border-[#d4af37]/30 bg-[#12264d]/70 p-6 text-center text-white shadow-2xl backdrop-blur">
        {scanning ? (
          <Suspense fallback={<p className="text-white/70">جاري فتح الكاميرا...</p>}>
            <QrScanner onResult={onScanned} onClose={() => setScanning(false)} />
          </Suspense>
        ) : (
          <>
            <ChurchBranding
              slot="login"
              tone="dark-bg"
              hideLogo
              fallback={
                <div className="flex flex-col items-center gap-2">
                  <CopticCross />
                  <h1 className="text-xl font-extrabold text-[#d4af37]">مدارس الأحد</h1>
                </div>
              }
            />

            <div className="space-y-1">
              <p className="text-2xl font-extrabold text-[#d4af37]">أهلاً بيك يا بطل</p>
              <p className="text-sm text-white/70">امسح الكارت اللي معاك</p>
            </div>

            <button
              type="button"
              onClick={() => setScanning(true)}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#d4af37] py-4 text-lg font-extrabold text-[#0b1d3a] shadow-lg transition active:scale-[0.98]"
            >
              📷 امسح الكارت
            </button>

            {!showCode ? (
              <button
                type="button"
                onClick={() => setShowCode(true)}
                className="text-sm font-semibold text-[#d4af37] underline underline-offset-4"
              >
                الكارت مش شغال؟ اكتب الكود
              </button>
            ) : (
              <form onSubmit={submit} className="space-y-3">
                <input
                  className="w-full rounded-xl border border-[#d4af37]/40 bg-white/10 px-3 py-3 text-center text-lg tracking-widest text-white placeholder:text-white/40 focus:border-[#d4af37] focus:outline-none"
                  placeholder="الكود"
                  value={code}
                  onChange={(e) => { setCode(e.target.value); setErr(''); }}
                  autoCapitalize="characters"
                  autoComplete="off"
                  autoFocus
                />
                {err && <p className="text-sm font-semibold text-red-300">{err}</p>}
                <button className="w-full rounded-2xl border border-[#d4af37] py-3 font-bold text-[#d4af37]">دخول</button>
              </form>
            )}

            <div className="border-t border-white/10 pt-4">
              <button
                type="button"
                onClick={() => setStaffMode(true)}
                className="text-xs text-white/50 underline underline-offset-2 hover:text-white/80"
              >
                دخول الخدام والأدمن
              </button>
            </div>
          </>
        )}
      </div>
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
