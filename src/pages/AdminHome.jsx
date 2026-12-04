import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import AdminKids from './AdminKids.jsx';
import AdminEvents from './AdminEvents.jsx';
import AdminServants from './AdminServants.jsx';
import AdminSettings from './AdminSettings.jsx';
import { AttendanceConsole } from './ServantHome.jsx';
import StaffBoard from '../components/StaffBoard.jsx';
import AdminMessages from './AdminMessages.jsx';
import AdminMissedPoints from '../components/AdminMissedPoints.jsx';

export default function AdminHome({ profile }) {
  const [tab, setTab] = useState('home');
  const [counts, setCounts] = useState({ kids: null, classes: null, events: null });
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
    async function count(table) {
      const { count: n, error } = await supabase
        .from(table)
        .select('*', { count: 'exact', head: true });
      if (error) throw error;
      return n;
    }
    Promise.all([count('kids'), count('classes'), count('events')])
      .then(([kids, classes, events]) => setCounts({ kids, classes, events }))
      .catch((e) => console.error(e));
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
        <Tab active={tab === 'kids'} onClick={() => setTab('kids')}>المخدومين والفصول</Tab>
        <Tab active={tab === 'events'} onClick={() => setTab('events')}>الفعاليات</Tab>
        <Tab active={tab === 'servants'} onClick={() => setTab('servants')}>الخدام</Tab>
        <Tab active={tab === 'attendance'} onClick={() => setTab('attendance')}>تسجيل الحضور</Tab>
        <Tab active={tab === 'board'} onClick={() => setTab('board')}>الترتيب والنقط</Tab>
        <Tab active={tab === 'badges'} onClick={() => setTab('badges')}>🏅 الشارات</Tab>
        <Tab active={tab === 'missed'} onClick={() => setTab('missed')}>🎁 نقط الفروق</Tab>
        <Tab active={tab === 'messages'} onClick={() => setTab('messages')}>رسائل واتساب</Tab>
        <Tab active={tab === 'settings'} onClick={() => setTab('settings')}>الإعدادات</Tab>
      </nav>

      {tab === 'home' && (
        <>
          <p className="text-slate-600">أهلاً {profile.display_name}. الاتصال بقاعدة البيانات شغّال.</p>
          <div className="grid grid-cols-3 gap-4">
            <Stat label="المخدومين" value={counts.kids} />
            <Stat label="الفصول" value={counts.classes} />
            <Stat label="الفعاليات" value={counts.events} />
          </div>
        </>
      )}

      {tab === 'kids' && <AdminKids />}
      {tab === 'events' && <AdminEvents />}
      {tab === 'servants' && <AdminServants />}
      {tab === 'attendance' && (
        <div className="mx-auto max-w-md space-y-4">
          <AttendanceConsole profile={profile} />
        </div>
      )}
      {tab === 'board' && <StaffBoard />}
      {tab === 'badges' && <AdminBadges />}
      {tab === 'missed' && <AdminMissedPoints />}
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

// ============================================================
// AdminBadges — لوحة الشارات للأدمن
// ============================================================
const BADGE_META = {
  gold:   { label: 'ذهبية', emoji: '🥇', color: 'bg-yellow-50 border-yellow-300 text-yellow-800', months: 6 },
  silver: { label: 'فضية',  emoji: '🥈', color: 'bg-slate-50 border-slate-300 text-slate-700',   months: 3 },
  bronze: { label: 'برونزية', emoji: '🥉', color: 'bg-orange-50 border-orange-200 text-orange-800', months: 1 },
};

function AdminBadges() {
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState('');
  const [filter, setFilter] = useState('all'); // all | gold | silver | bronze
  const [checking, setChecking] = useState(false);

  async function load() {
    if (!navigator.onLine) { setErr('أنت offline'); return; }
    const { data, error } = await supabase.rpc('all_kid_badges');
    if (error) { setErr(error.message); return; }
    setRows(data ?? []);
  }

  async function recheck() {
    setChecking(true);
    setErr('');
    // استدعي check_and_award_badges لكل المخدومين عن طريق dummy scan — مش ممكن مباشرة من الـ frontend
    // بدل كده بنعمل reload بعد رسالة
    await load();
    setChecking(false);
  }

  useEffect(() => { load(); }, []);

  const displayed = rows
    ? rows.filter(r => filter === 'all' || r.badge_type === filter)
    : null;

  const counts = rows ? {
    gold:   rows.filter(r => r.badge_type === 'gold').length,
    silver: rows.filter(r => r.badge_type === 'silver').length,
    bronze: rows.filter(r => r.badge_type === 'bronze').length,
  } : {};

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-extrabold text-brand-900">🏅 الشارات الممنوحة</h2>
        <button
          onClick={recheck}
          disabled={checking}
          className="rounded-xl bg-brand-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
        >
          {checking ? '⏳ جاري…' : '🔄 تحديث'}
        </button>
      </div>

      {err && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{err}</p>}

      {/* ملخص */}
      <div className="grid grid-cols-3 gap-3">
        {(['gold','silver','bronze']).map(t => (
          <button
            key={t}
            onClick={() => setFilter(f => f === t ? 'all' : t)}
            className={`rounded-2xl border p-4 text-center transition ${
              filter === t ? 'ring-2 ring-brand-500' : ''
            } ${BADGE_META[t].color}`}
          >
            <div className="text-3xl">{BADGE_META[t].emoji}</div>
            <div className="text-2xl font-extrabold">{counts[t] ?? '…'}</div>
            <div className="text-sm font-medium">{BADGE_META[t].label}</div>
          </button>
        ))}
      </div>

      {/* جدول */}
      {displayed === null ? (
        <p className="text-center text-slate-400">جاري التحميل…</p>
      ) : displayed.length === 0 ? (
        <p className="text-center text-slate-400">
          {filter === 'all' ? 'مفيش شارات ممنوحة لحد دلوقتي' : `مفيش شارات ${BADGE_META[filter].label} لحد دلوقتي`}
        </p>
      ) : (
        <div className="overflow-hidden rounded-2xl bg-white shadow">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-slate-500">
              <tr>
                <th className="px-4 py-3 text-right font-semibold">المخدوم</th>
                <th className="px-4 py-3 text-right font-semibold">الفصل</th>
                <th className="px-4 py-3 text-right font-semibold">الشارة</th>
                <th className="px-4 py-3 text-right font-semibold">الفترة</th>
                <th className="px-4 py-3 text-right font-semibold">تاريخ المنح</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {displayed.map(r => {
                const m = BADGE_META[r.badge_type];
                return (
                  <tr key={`${r.kid_id}-${r.badge_type}`} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-medium text-brand-900">{r.full_name}</td>
                    <td className="px-4 py-3 text-slate-600">{r.class_name}</td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-bold ${m.color}`}>
                        {m.emoji} {m.label}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-500 text-xs">{r.note ?? '—'}</td>
                    <td className="px-4 py-3 text-slate-400 text-xs">
                      {new Date(r.awarded_at).toLocaleDateString('ar-EG')}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <p className="text-xs text-slate-400 text-center">
        الشارات بتتمنح أوتوماتيك بعد كل تسجيل حضور بناءً على اكتمال الحضور الشهري
      </p>
    </div>
  );
}
