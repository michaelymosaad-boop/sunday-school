import { lazy, Suspense, useEffect, useState } from 'react';
import { isAdminLike } from './lib/permissions.js';
import { supabase, loadProfile } from './lib/supabase.js';
import { loadAndApplyTheme } from './lib/theme.js';
import ChangePassword from './pages/ChangePassword.jsx';
import { SetNewPassword } from './components/PasswordRecovery.jsx';
import KidEntry from './pages/KidEntry.jsx';

// الأدمن والخادم فيهم مكتبات تقيلة (Excel، QR) مش لازمة للمخدوم لما بيسحب كارته،
// فبنأجل تحميلهم لحد ما حد فعلاً يدخل كأدمن أو خادم. كده صفحة المخدوم بتفتح بسرعة.
const KidPublic = lazy(() => import('./pages/KidPublic.jsx'));
const AdminHome = lazy(() => import('./pages/AdminHome.jsx'));
const ServantHome = lazy(() => import('./pages/ServantHome.jsx'));

function PageLoading() {
  return <div className="grid min-h-screen place-items-center text-slate-500">جاري التحميل...</div>;
}

const PROFILE_KEY = 'ss_cached_profile';

function getCachedProfile() {
  try { return JSON.parse(localStorage.getItem(PROFILE_KEY)); } catch { return null; }
}
function setCachedProfile(p) {
  try {
    if (p) localStorage.setItem(PROFILE_KEY, JSON.stringify(p));
    else localStorage.removeItem(PROFILE_KEY);
  } catch { /* ignore */ }
}

export default function App() {
  const [profile, setProfile] = useState(null);
  const [ready, setReady] = useState(false);

  async function refresh() {
    // الشاشة بتفتح على طول بآخر بروفايل محفوظ لنفس المستخدم، والتحديث بيحصل في الخلفية
    try {
      const { data: sess } = await supabase.auth.getSession();
      const cached = getCachedProfile();
      if (sess?.session && cached?.id && cached.id === sess.session.user.id) {
        setProfile(cached);
        setReady(true);
      }
    } catch { /* عادي */ }
    try {
      const p = await loadProfile();
      setProfile(p);
      setCachedProfile(p);
    } catch (e) {
      console.error(e);
      // لو offline ومعندناش session جديدة → نستخدم الـ cache
      if (!navigator.onLine) {
        const cached = getCachedProfile();
        if (cached) { setProfile(cached); setReady(true); return; }
      }
      setProfile(null);
      setCachedProfile(null);
    } finally {
      setReady(true);
    }
  }

  const [recovery, setRecovery] = useState(false);

  useEffect(() => {
    loadAndApplyTheme();
    refresh();
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      // الرابط من إيميل نسيت كلمة السر: نفتح شاشة الباسورد الجديد الأول
      if (event === 'PASSWORD_RECOVERY') setRecovery(true);
      // TOKEN_REFRESHED_FAILED أو SIGNED_OUT وانت offline → نفضل على الـ cache
      if (!session) {
        if (!navigator.onLine) {
          const cached = getCachedProfile();
          if (cached) return; // فاضل logged in من الـ cache
        }
        setProfile(null);
        setCachedProfile(null);
      } else {
        refresh();
      }
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  // دخول المخدوم: الـ QR بيفتح الموقع بالشكل ده ?k=الكود
  const kidCode = new URLSearchParams(window.location.search).get('k');
  if (kidCode) {
    return (
      <Suspense fallback={<PageLoading />}>
        <KidPublic code={kidCode} />
      </Suspense>
    );
  }

  if (recovery) {
    return <SetNewPassword onDone={() => { setRecovery(false); refresh(); }} />;
  }

  if (!ready) {
    return <div className="grid min-h-screen place-items-center text-slate-500">جاري التحميل...</div>;
  }

  if (!profile || !profile.is_active) {
    // شاشة موحدة: المخدوم بيدخل بالكود/QR، الخادم/الأدمن بيدوس "دخول كخادم أو أدمن"
    return <KidEntry onStaff={refresh} />;
  }

  if (profile.must_change_password) {
    return <ChangePassword profile={profile} onDone={refresh} />;
  }

  if (isAdminLike(profile)) {
    return (
      <Suspense fallback={<PageLoading />}>
        <AdminHome profile={profile} />
      </Suspense>
    );
  }

  return (
    <Suspense fallback={<PageLoading />}>
      <ServantHome profile={profile} />
    </Suspense>
  );
}
