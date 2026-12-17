import { useBackStep } from '../lib/useBackStep.js';
import { useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import AdminKids from './AdminKids.jsx';
import AdminEvents from './AdminEvents.jsx';
import AdminServants from './AdminServants.jsx';
import AdminSettings from './AdminSettings.jsx';
import { AttendanceConsole } from './ServantHome.jsx';
import AdminMessages from './AdminMessages.jsx';
import AdminBadges from '../components/AdminBadges.jsx';
import RankingPage from '../components/RankingPage.jsx';
import { AdminSuggestions } from '../components/ServantPages.jsx';
import PendingRequests from '../components/PendingRequests.jsx';
import { useTabOrder, orderTabs } from '../components/TabOrder.jsx';
import { ADMIN_TABS } from '../lib/tabs.js';
import { useBranding } from '../components/ChurchBranding.jsx';

export default function AdminHome({ profile }) {
  const [tab, setTab] = useState('home');
  const navRef = useRef(null);
  // لما التاب يتغيّر، نخلي التاب المختار ظاهر كامل في شريط التابات (من غير ما الصفحة تنزل)
  useEffect(() => {
    const el = navRef.current?.querySelector('[aria-current="page"]');
    el?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
  }, [tab]);
  useBackStep('tab', tab, setTab);
  const [tabOrder, setTabOrder] = useTabOrder('admin', ADMIN_TABS, profile.tab_order?.admin);
  const [openKidId, setOpenKidId] = useState(null); // مخدوم بيتفتح من الترتيب مباشرة
  const [settingsFocus, setSettingsFocus] = useState(null); // قسم بيتفتح جوه الإعدادات (مثلاً الفصول)
  const [counts, setCounts] = useState({ kids: null, classes: null, events: null });
  const [countErr, setCountErr] = useState('');
  const [isOnline, setIsOnline] = useState(() => navigator.onLine);
  const branding = useBranding('login');

  useEffect(() => {
    const goOnline = () => setIsOnline(true);
    const goOffline = () => setIsOnline(false);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  // الأرقام بتتحدث بس في الرئيسية، عشان كل تبويب ما يعملش طلب زيادة
  useEffect(() => {
    if (!isOnline || tab !== 'home') return;
    supabase.rpc('admin_counts').then(({ data, error }) => {
      if (error) setCountErr(error.message);
      else setCounts({ kids: data?.kids ?? 0, classes: data?.classes ?? 0, events: data?.events ?? 0 });
    });
  }, [tab, isOnline]);

  return (
    <div className="admin-church-shell flex min-h-[100dvh] flex-col px-4 py-4 sm:px-6 sm:py-10">
      <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-4 sm:gap-5">
        <header className="no-print flex flex-col items-center gap-4 text-center">
          <div className="flex w-full justify-end">
          <button
            type="button"
            onClick={() => supabase.auth.signOut()}
            className="rounded-xl border border-[#e9cfa3]/70 px-4 py-2 text-sm font-bold text-[#fff8e4] transition hover:bg-[#e9cfa3] hover:text-[#3b2412] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            خروج
          </button>
          </div>
          <div className="flex w-full items-center justify-between gap-3">
            <BrandLogo src={branding?.logo_url} alt={branding?.church_name || 'شعار الكنيسة'} />
            <div className="flex min-w-0 flex-1 flex-col items-center gap-1">
              <p className="text-sm font-black leading-snug text-[#f7dda6] sm:text-lg">{branding?.church_name || 'مدارس الأحد'}</p>
              {branding?.service_name && <p className="text-xs font-bold leading-snug text-[#fff8e4] sm:text-sm">{branding.service_name}</p>}
              <p className="text-lg font-black text-white sm:text-2xl">أبطال مدارس الأحد</p>
              <p className="admin-entry-script text-xl leading-none text-[#f7dda6] sm:text-3xl" dir="ltr">Sunday School Champions</p>
            </div>
            <BrandLogo src={branding?.service_logo_url} alt={branding?.service_name || 'شعار الخدمة'} />
          </div>
          <div className="flex w-full items-center justify-between gap-3 border-y border-[#e9cfa3]/40 py-3 text-right">
            <div>
              <p className="text-sm font-semibold text-[#f7dda6]">أبطال مدارس الأحد</p>
              <h1 className="text-2xl font-black text-white sm:text-3xl">لوحة الأدمن</h1>
            </div>
          </div>
        </header>

        {!isOnline && (
          <div role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900">
            أنت غير متصل بالإنترنت — البيانات مش هتتحدث لحد ما يرجع الاتصال
          </div>
        )}

        <nav ref={navRef} aria-label="أقسام لوحة الأدمن" className="no-print flex gap-2 overflow-x-auto pb-2 sm:flex-wrap sm:overflow-visible sm:pb-0">
        {orderTabs(ADMIN_TABS, tabOrder).map((t) => (
          <Tab key={t.key} active={tab === t.key} onClick={() => { setSettingsFocus(null); setTab(t.key); }}>{t.label}</Tab>
        ))}
      </nav>

        <main className="rounded-[1.75rem] border border-[#e9cfa3] bg-white p-4 text-[#1d2f52] shadow-2xl sm:p-8">
          {tab === 'home' && (
            <div className="flex flex-col gap-6">
              <PendingRequests />
              <div className="flex items-center justify-between gap-4 border-b border-[#e9cfa3] pb-5">
                <div className="flex flex-col gap-1">
                  <p className="text-sm font-bold text-[#806039]">أهلاً بيك في خدمة مدارس الأحد</p>
                  <h2 className="text-2xl font-black text-[#1d2f52] sm:text-3xl">أهلاً {profile.display_name}</h2>
                  <p className="text-sm text-slate-600">تابع الخدمة وأدر بياناتها من مكان واحد.</p>
                </div>
                <img src="/entry/david.png" alt="" aria-hidden="true" className="h-28 w-auto shrink-0 object-contain sm:h-36" />
              </div>
              <section aria-label="ملخص الخدمة" className="flex flex-col gap-3">
                <h3 className="text-lg font-black text-[#1d2f52]">ملخص الخدمة</h3>
                {countErr && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-700">{countErr}</p>}
                <div className="grid grid-cols-3 gap-2 sm:gap-4">
                  <Stat label="المخدومين" value={counts.kids} onClick={() => setTab('kids')} />
                  <Stat label="الفصول" value={counts.classes} onClick={() => { setSettingsFocus('classes'); setTab('settings'); }} />
                  <Stat label="الفعاليات" value={counts.events} onClick={() => setTab('events')} />
                </div>
              </section>
            </div>
          )}

          {tab === 'kids' && (
            <AdminKids
              section="kids"
              onGoSetup={() => { setSettingsFocus('classes'); setTab('settings'); }}
              initialKidId={openKidId}
              onKidOpened={() => setOpenKidId(null)}
            />
          )}
          {tab === 'events' && <AdminEvents />}
          {tab === 'servants' && <AdminServants />}
          {tab === 'attendance' && (
            <div className="mx-auto max-w-md space-y-4">
              <AttendanceConsole profile={profile} />
            </div>
          )}
          {tab === 'board' && (
            <RankingPage
              onOpenKid={(id) => {
                setOpenKidId(id);
                setTab('kids');
              }}
            />
          )}
          {tab === 'badges' && <AdminBadges />}
          {tab === 'messages' && <AdminMessages />}
          {tab === 'suggestions' && <AdminSuggestions />}
          {tab === 'settings' && <AdminSettings tabOrder={tabOrder} setTabOrder={setTabOrder} profile={profile} focus={settingsFocus} />}
        </main>
<footer className="no-print mt-auto border-t border-[#f7dda6]/15 py-3 text-center text-[#f7dda6]">
  <div className="mx-auto max-w-4xl space-y-1.5 px-4">
    <p className="text-sm font-medium tracking-wide">
      أسرة التربية الكنسية - خدمة ابتدائى بنين
    </p>
    <p className="text-xs font-normal text-[#f7dda6]/75">
      &copy; 2026 جميع الحقوق محفوظة
    </p>
  </div>
</footer>
      </div>
    </div>
  );
}

function BrandLogo({ src, alt }) {
  const [failed, setFailed] = useState(false);

  return (
    <div className="flex h-12 w-12 shrink-0 items-center justify-center sm:h-16 sm:w-16">
      {src && !failed && <img src={src} alt={alt} onError={() => setFailed(true)} className="h-full w-full rounded-full border-2 border-[#e9cfa3] bg-white object-cover shadow-lg" />}
    </div>
  );
}

function Tab({ active, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      className={`min-h-11 shrink-0 whitespace-nowrap rounded-xl border px-4 py-2 text-sm font-bold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${active ? 'border-[#f1dcb4] bg-[#e9cfa3] text-[#3b2412]' : 'border-[#e9cfa3]/50 bg-[#3b2412]/80 text-[#fff8e4] hover:bg-[#684a2c]'}`}
    >
      {children}
    </button>
  );
}

function Stat({ label, value, onClick }) {
  const body = (
    <>
      <div className="text-2xl font-black text-[#1d2f52] sm:text-3xl">{value ?? '…'}</div>
      <div className="text-sm font-semibold text-[#684a2c]">{label}</div>
    </>
  );
  const cls = 'flex flex-col gap-1 rounded-2xl border border-[#e9cfa3] bg-[#fff8e4] p-3 text-center sm:p-5';
  if (!onClick) return <div className={cls}>{body}</div>;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`${label}: ${value ?? ''}، افتح الصفحة`}
      className={`${cls} transition hover:border-[#d4af37] hover:bg-[#fff1d1] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#d4af37]`}
    >
      {body}
    </button>
  );
}