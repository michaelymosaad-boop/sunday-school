import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import AdminKids from './AdminKids.jsx';
import AdminEvents from './AdminEvents.jsx';
import AdminServants from './AdminServants.jsx';
import AdminSettings from './AdminSettings.jsx';
import { AttendanceConsole } from './ServantHome.jsx';
import StaffBoard from '../components/StaffBoard.jsx';
import AdminMessages from './AdminMessages.jsx';
import AdminBadges from '../components/AdminBadges.jsx';

export default function AdminHome({ profile }) {
  const [tab, setTab] = useState('home');
  const [counts, setCounts] = useState({ kids: null, classes: null, events: null });
  const [countErr, setCountErr] = useState('');
  const [isOnline, setIsOnline] = useState(() => navigator.onLine);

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

  useEffect(() => {
    if (!isOnline) return;
    supabase.rpc('admin_counts').then(({ data, error }) => {
      if (error) setCountErr(error.message);
      else setCounts({ kids: data?.kids ?? 0, classes: data?.classes ?? 0, events: data?.events ?? 0 });
    });
  }, [tab, isOnline]);

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-6">
      <header className="flex items-center justify-between">
        <h1 className="text-2xl font-extrabold text-brand-900">لوحة الأدمن</h1>
        <button
          onClick={() => supabase.auth.signOut()}
          className="rounded-xl bg-slate-200 px-4 py-2 font-semibold"
        >
          خروج
        </button>
      </header>

      {!isOnline && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-800">
          🔴 أنت offline — البيانات مش هتتحدث لحد ما يرجع الاتصال
        </div>
      )}

      <nav className="no-print flex flex-wrap gap-2">
        <Tab active={tab === 'home'} onClick={() => setTab('home')}>الرئيسية</Tab>
        <Tab active={tab === 'kids'} onClick={() => setTab('kids')}>المخدومين</Tab>
        <Tab active={tab === 'setup'} onClick={() => setTab('setup')}>الإعداد</Tab>
        <Tab active={tab === 'events'} onClick={() => setTab('events')}>الفعاليات</Tab>
        <Tab active={tab === 'servants'} onClick={() => setTab('servants')}>الخدام</Tab>
        <Tab active={tab === 'attendance'} onClick={() => setTab('attendance')}>تسجيل الحضور</Tab>
        <Tab active={tab === 'board'} onClick={() => setTab('board')}>الترتيب والنقط</Tab>
        <Tab active={tab === 'badges'} onClick={() => setTab('badges')}>🏅 الشارات</Tab>
        <Tab active={tab === 'messages'} onClick={() => setTab('messages')}>رسائل واتساب</Tab>
        <Tab active={tab === 'settings'} onClick={() => setTab('settings')}>الإعدادات</Tab>
      </nav>

      {tab === 'home' && (
        <>
          <p className="text-slate-600">أهلاً {profile.display_name}. الاتصال بقاعدة البيانات شغّال.</p>
          <div className="grid grid-cols-3 gap-4">
            {countErr && <p className="col-span-full rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-600">{countErr}</p>}
            <Stat label="المخدومين" value={counts.kids} />
            <Stat label="الفصول" value={counts.classes} />
            <Stat label="الفعاليات" value={counts.events} />
          </div>
        </>
      )}

      {(tab === 'kids' || tab === 'setup') && <AdminKids section={tab} onGoSetup={() => setTab('setup')} />}
      {tab === 'events' && <AdminEvents />}
      {tab === 'servants' && <AdminServants />}
      {tab === 'attendance' && (
        <div className="mx-auto max-w-md space-y-4">
          <AttendanceConsole profile={profile} />
        </div>
      )}
      {tab === 'board' && <StaffBoard />}
      {tab === 'badges' && <AdminBadges />}
      {tab === 'messages' && <AdminMessages />}
      {tab === 'settings' && <AdminSettings />}
    </div>
  );
}

function Tab({ active, onClick, children }) {
  return (
    <button
      onClick={onClick}
      className={`rounded-xl px-4 py-2 font-bold ${active ? 'bg-brand-700 text-white' : 'bg-white text-slate-700 shadow'}`}
    >
      {children}
    </button>
  );
}

function Stat({ label, value }) {
  return (
    <div className="rounded-2xl bg-white p-4 text-center shadow">
      <div className="text-3xl font-extrabold text-brand-900">{value ?? '…'}</div>
      <div className="text-sm text-slate-500">{label}</div>
    </div>
  );
}
