import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { MeTab, BoardTab, PointsTab, DEFAULT_STAR_LEVELS } from '../components/KidProfileViews.jsx';
import RoleHeader from '../components/RoleHeader.jsx';
import WelcomeBand from '../components/WelcomeBand.jsx';
import AppFooter from '../components/AppFooter.jsx';

export default function KidPublic({ code }) {
  const [data, setData] = useState(null);
  const [board, setBoard] = useState([]);
  const [starLevels, setStarLevels] = useState(DEFAULT_STAR_LEVELS);
  const [allEvents, setAllEvents] = useState([]);
  const [boardSettings, setBoardSettings] = useState({});
  const [err, setErr] = useState('');
  const [tab, setTab] = useState('me');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [{ data: d, error }, { data: b, error: bErr }, { data: cs }, { data: evs }] = await Promise.all([
          supabase.rpc('kid_lookup', { p_code: code }),
          supabase
            .from('public_leaderboard')
            .select('kid_id,full_name,photo_url,class_name,total_points')
            .order('total_points', { ascending: false }),
          supabase.from('church_settings').select('star_levels,theme').eq('id', 1).maybeSingle(),
          supabase.from('events').select('name').eq('is_active', true).order('name'),
        ]);
        if (error) throw error;
        if (bErr) throw bErr;
        if (!cancelled) {
          setData(d);
          setBoard(b ?? []);
          setStarLevels(Array.isArray(cs?.star_levels) && cs.star_levels.length ? cs.star_levels : DEFAULT_STAR_LEVELS);
          setBoardSettings({ nameFormat: cs?.theme?.nameFormat ?? 'full', showGlobalRank: cs?.theme?.showGlobalRank ?? true });
          setAllEvents((evs ?? []).map((e) => e.name));
        }
      } catch (e) {
        console.error(e);
        if (!cancelled) setErr('حصلت مشكلة في تحميل البيانات، جرّب تاني');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [code]);

  if (err) {
    return (
      <Shell>
        <Center><p className="font-semibold text-red-600">{err}</p></Center>
      </Shell>
    );
  }
  if (!data) {
    return (
      <Shell>
        <Center><p className="text-slate-500">جاري التحميل...</p></Center>
      </Shell>
    );
  }
  if (!data.found) {
    return (
      <Shell>
        <Center>
          <div className="rounded-2xl bg-white p-6 text-center shadow">
            <h1 className="text-xl font-extrabold text-red-600">الكارت ده مش مسجل</h1>
            <p className="mt-2 text-slate-600">كلم أمين الخدمة يتأكد من الكارت.</p>
          </div>
        </Center>
      </Shell>
    );
  }

  return (
    <Shell name={data.name} nav={<BottomNav tab={tab} setTab={setTab} />}>
      <main className="mb-4 min-w-0 rounded-[1.75rem] border border-[#e9cfa3] bg-white p-4 text-[#1d2f52] shadow-2xl">
        {tab === 'me' && (
          <div className="flex flex-col gap-3">
            <h2 className="text-lg font-black text-[#1d2f52]">ملخص الخدمة</h2>
            <MeTab data={data} hideName />
            <KidMyData data={data} />
          </div>
        )}
        {tab === 'board' && <BoardTab data={data} board={board} meId={data.kid_id} boardSettings={boardSettings} />}
        {tab === 'points' && <PointsTab data={data} starLevels={starLevels} allEvents={allEvents} />}
      </main>
    </Shell>
  );
}

/* ——— بياناتي: مطوية، زي شاشة الخادم ——— */
function KidMyData({ data }) {
  const [open, setOpen] = useState(false);
  const attended = data.scans.filter((s) => s.position != null).length;
  return (
    <section aria-label="بياناتي" className="flex flex-col gap-3 border-t border-[#e9cfa3] pt-4">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex min-h-11 items-center justify-between rounded-2xl border border-[#e9cfa3] bg-[#fff8e4] px-4 py-2.5 text-start text-lg font-black text-[#1d2f52] transition hover:border-[#d4af37]"
      >
        <span>بياناتي</span>
        <span aria-hidden="true">{open ? '▴' : '▾'}</span>
      </button>
      {open && (
        <dl className="grid grid-cols-2 gap-2 rounded-2xl bg-white p-3 text-sm shadow">
          <DataRow label="الاسم" value={data.name} />
          <DataRow label="الفصل" value={data.class || '—'} />
          <DataRow label="النقاط" value={data.points} />
          <DataRow label="المركز" value={`${data.rank} من ${data.total}`} />
          <DataRow label="مرات الحضور" value={attended} />
          <DataRow label="عدد الفعاليات المسجلة" value={data.scans.length} />
        </dl>
      )}
      {open && (
        <div className="flex flex-col gap-2 rounded-2xl bg-white p-3 text-sm shadow">
          <h3 className="font-black text-[#1d2f52]">سجل الحضور والنقاط</h3>
          {data.scans.length === 0 && <p className="text-slate-500">مفيش تسجيلات لحد دلوقتي</p>}
          {data.scans.map((r, i) => (
            <div key={i} className="flex items-center justify-between gap-2 border-b border-[#f0e2c6] py-2 last:border-0">
              <div className="flex min-w-0 flex-col">
                <span className="font-bold text-[#1d2f52]">{r.event}</span>
                <span className="text-xs text-[#7a5a2e]">{r.date}</span>
              </div>
              <div className="shrink-0 text-end text-xs text-[#1d2f52]">
                <div>{r.position != null ? `المكان ${r.position}` : 'بدون مكان'}</div>
                <div className="font-bold">{r.points} نقطة</div>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function DataRow({ label, value }) {
  return (
    <div className="flex flex-col rounded-xl bg-[#fff8e4] px-3 py-2">
      <dt className="text-xs font-semibold text-[#7a5a2e]">{label}</dt>
      <dd className="font-bold text-[#1d2f52]">{value}</dd>
    </div>
  );
}

/* ——— القالب العام + التنقل السفلي ——— */
function Shell({ children, name, nav }) {
  return (
    <div className="admin-church-shell church-role-theme min-h-[100dvh] px-4 py-4">
      <div className="mx-auto flex min-h-[calc(100dvh-2rem)] max-w-md flex-col gap-3">
        <RoleHeader
          title={name ? <WelcomeBand label="صفحة المخدوم" name={name} /> : "صفحة المخدوم"}
          onSignOut={name ? () => { window.location.href = window.location.pathname; } : undefined}
        />
        {nav}
        {children}
        <AppFooter />
      </div>
    </div>
  );
}

function Center({ children }) {
  return <div className="grid flex-1 place-items-center rounded-[1.75rem] border border-[#e9cfa3] bg-white p-6 text-center shadow-2xl">{children}</div>;
}

function BottomNav({ tab, setTab }) {
  const items = [
    { id: 'me', label: 'إنت مين' },
    { id: 'board', label: 'الترتيب' },
    { id: 'points', label: 'نقاطي' },
  ];
  return (
    <nav aria-label="أقسام صفحة المخدوم" className="no-print flex w-full gap-2 rounded-2xl border border-[#e9cfa3] bg-[#3b2412] p-2 shadow-lg">
      {items.map((it) => (
        <button
          key={it.id}
          type="button"
          onClick={() => setTab(it.id)}
          aria-current={tab === it.id ? 'page' : undefined}
          className={`min-h-11 flex-1 rounded-xl px-2 py-2 text-sm font-bold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
            tab === it.id ? 'bg-[#e9cfa3] text-[#3b2412]' : 'text-[#fff8e4] hover:bg-[#684a2c]'
          }`}
        >
          {it.label}
        </button>
      ))}
    </nav>
  );
}
