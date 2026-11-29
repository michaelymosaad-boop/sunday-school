import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase.js';

const POSITION_LABEL = { 1: 'في الموعد', 2: 'متأخر قليلاً', 3: 'متأخر' };
const MEDALS = ['🥇', '🥈', '🥉'];
const DEFAULT_STAR_LEVELS = [
  { label: 'في الموعد', stars: 3 },
  { label: 'متأخر قليلاً', stars: 2 },
  { label: 'متأخر', stars: 1 },
];

export default function KidPublic({ code }) {
  const [data, setData] = useState(null);
  const [board, setBoard] = useState([]);
  const [starLevels, setStarLevels] = useState(DEFAULT_STAR_LEVELS);
  const [allEvents, setAllEvents] = useState([]);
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
          supabase.from('church_settings').select('star_levels').eq('id', 1).maybeSingle(),
          supabase.from('events').select('name').eq('is_active', true).order('name'),
        ]);
        if (error) throw error;
        if (bErr) throw bErr;
        if (!cancelled) {
          setData(d);
          setBoard(b ?? []);
          setStarLevels(Array.isArray(cs?.star_levels) && cs.star_levels.length ? cs.star_levels : DEFAULT_STAR_LEVELS);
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
    <Shell>
      <div className="flex-1 space-y-4 overflow-y-auto pb-24 pt-4">
        {tab === 'me' && <MeTab data={data} />}
        {tab === 'board' && <BoardTab data={data} board={board} />}
        {tab === 'points' && <PointsTab data={data} starLevels={starLevels} allEvents={allEvents} />}
      </div>
      <BottomNav tab={tab} setTab={setTab} />
    </Shell>
  );
}

/* ——— إنت مين ——— */
function MeTab({ data }) {
  return (
    <section className="flex flex-col items-center gap-3 rounded-2xl bg-white p-6 text-center shadow">
      {data.photo ? (
        <img src={data.photo} alt={data.name} className="h-28 w-28 rounded-full object-cover" />
      ) : (
        <div className="grid h-28 w-28 place-items-center rounded-full bg-indigo-100 text-3xl font-extrabold text-indigo-700">
          {data.name.charAt(0)}
        </div>
      )}
      <h1 className="text-xl font-extrabold text-indigo-900">{data.name}</h1>
      <p className="text-slate-500">{data.class}</p>
      <div className="grid w-full grid-cols-3 gap-3 pt-2">
        <Stat label="النقاط" value={data.points} />
        <Stat label="المركز" value={`${data.rank} من ${data.total}`} />
        <Stat label="الحضور" value={data.scans.length} />
      </div>
    </section>
  );
}

/* ——— الترتيب ——— */
function withRanks(rowsSortedDesc) {
  let rank = 0;
  let prevPoints = null;
  let seen = 0;
  return rowsSortedDesc.map((r) => {
    seen += 1;
    if (r.total_points !== prevPoints) {
      rank = seen;
      prevPoints = r.total_points;
    }
    return { ...r, rank };
  });
}

const VERSES = [
  '«افرحوا في الرب كل حين» — فيلبي ٤:٤',
  '«فرح الرب هو قوتكم» — نحميا ٨:١٠',
  '«كل واحد منكم كما ينوي بقلبه... لأن المعطي المسرور يحبه الله» — ٢كورنثوس ٩:٧',
  '«بالمحبة اخدموا بعضكم بعضًا» — غلاطية ٥:١٣',
  '«اطلبوا أولًا ملكوت الله وبره» — متى ٦:٣٣',
];

function VerseBanner() {
  const [i, setI] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setI((n) => (n + 1) % VERSES.length), 5000);
    return () => clearInterval(t);
  }, []);
  return (
    <p key={i} className="fade-in-up rounded-xl bg-indigo-50 px-4 py-2 text-center text-xs font-semibold text-indigo-700">
      {VERSES[i]}
    </p>
  );
}

function FloatingStars({ count = 6 }) {
  const stars = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => ({
        left: `${8 + ((i * 97) % 84)}%`,
        delay: `${(i * 1.3) % 4}s`,
        duration: `${4 + (i % 3)}s`,
        size: 10 + (i % 3) * 4,
      })),
    [count]
  );
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      {stars.map((s, i) => (
        <span
          key={i}
          className="floating-star text-amber-300"
          style={{ left: s.left, animationDelay: s.delay, animationDuration: s.duration, fontSize: s.size }}
        >
          ⭐
        </span>
      ))}
    </div>
  );
}

function BoardTab({ data, board }) {
  const [scope, setScope] = useState('all'); // 'all' | 'class'

  const rows = useMemo(() => {
    const base = scope === 'class' ? board.filter((r) => r.class_name === data.class) : board;
    return withRanks(base);
  }, [board, scope, data.class]);

  const top = rows.slice(0, 3);
  const rest = rows.slice(3, 12);
  const me = rows.find((r) => r.kid_id === data.kid_id);
  const meShown = top.some((r) => r.kid_id === data.kid_id) || rest.some((r) => r.kid_id === data.kid_id);

  return (
    <div className="space-y-4">
      <VerseBanner />

      <div className="flex gap-2">
        <Chip active={scope === 'all'} onClick={() => setScope('all')}>الخدمة كلها</Chip>
        <Chip active={scope === 'class'} onClick={() => setScope('class')}>فصلي بس</Chip>
      </div>

      <div className="relative flex items-end justify-center gap-2 overflow-hidden rounded-2xl bg-gradient-to-b from-indigo-50 to-white p-4 pt-8 shadow">
        <FloatingStars />
        {[1, 0, 2].map((slotIdx, i) => {
          const r = top[slotIdx];
          const place = i === 1 ? 1 : i === 0 ? 2 : 3;
          return r ? (
            <PodiumCard key={r.kid_id} row={r} place={place} isMe={r.kid_id === data.kid_id} />
          ) : (
            <PlaceholderPodiumCard key={`empty-${place}`} place={place} />
          );
        })}
      </div>

      {rest.length > 0 && (
        <ol className="divide-y divide-slate-100 rounded-2xl bg-white shadow">
          {rest.map((r) => (
            <li
              key={r.kid_id}
              className={`flex items-center justify-between gap-2 px-4 py-2.5 ${
                r.kid_id === data.kid_id ? 'bg-amber-50' : ''
              }`}
            >
              <span className="flex min-w-0 items-center gap-2">
                <span className="w-6 shrink-0 text-center text-sm font-bold text-slate-400">{r.rank}</span>
                <KidAvatar photo={r.photo_url} name={r.full_name} size={28} />
                <span className={`truncate font-semibold ${r.kid_id === data.kid_id ? 'text-amber-800' : 'text-slate-700'}`}>
                  {r.full_name}
                </span>
              </span>
              <span className="shrink-0 font-bold text-indigo-700">{r.total_points}</span>
            </li>
          ))}
        </ol>
      )}

      {!meShown && me && (
        <div className="rounded-2xl border-2 border-dashed border-amber-300 bg-amber-50 p-3">
          <p className="mb-1 text-center text-xs text-slate-500">مركزك</p>
          <div className="flex items-center justify-between gap-2 px-2">
            <span className="flex items-center gap-2 font-bold text-amber-800">
              <KidAvatar photo={me.photo_url} name={me.full_name} size={28} />
              {me.rank}. {me.full_name}
            </span>
            <span className="shrink-0 font-bold text-indigo-700">{me.total_points}</span>
          </div>
        </div>
      )}
    </div>
  );
}

function PodiumCard({ row, place, isMe }) {
  const height = place === 1 ? 'h-28' : place === 2 ? 'h-20' : 'h-16';
  const bg = place === 1 ? 'bg-amber-400' : place === 2 ? 'bg-slate-300' : 'bg-orange-300';
  const delay = place === 2 ? '0s' : place === 1 ? '0.15s' : '0.3s'; // الأول يدخل في النص شوية بعد التاني
  return (
    <div className="board-pop flex w-20 flex-col items-center gap-1" style={{ animationDelay: delay }}>
      <span className={place === 1 ? 'sparkle text-2xl' : 'text-2xl'}>{MEDALS[place - 1]}</span>
      <KidAvatar photo={row.photo_url} name={row.full_name} size={place === 1 ? 44 : 36} ring={place === 1} />
      <span className={`w-full truncate text-center text-xs font-bold ${isMe ? 'text-amber-700' : 'text-slate-700'}`}>
        {row.full_name}
      </span>
      <span className="text-xs font-bold text-indigo-700">{row.total_points}</span>
      <div className={`w-full rounded-t-xl ${height} ${bg}`} />
    </div>
  );
}

function PlaceholderPodiumCard({ place }) {
  const height = place === 1 ? 'h-28' : place === 2 ? 'h-20' : 'h-16';
  return (
    <div className="flex w-20 flex-col items-center gap-1 opacity-40">
      <span className="text-2xl grayscale">{MEDALS[place - 1]}</span>
      <div className="grid h-9 w-9 place-items-center rounded-full bg-slate-100 text-slate-300">؟</div>
      <span className="w-full truncate text-center text-xs font-bold text-slate-400">محدش لسه</span>
      <span className="text-xs font-bold text-slate-300">—</span>
      <div className={`w-full rounded-t-xl bg-slate-200 ${height}`} />
    </div>
  );
}

function KidAvatar({ photo, name, size = 32, ring = false }) {
  const common = `shrink-0 rounded-full object-cover ${ring ? 'ring-2 ring-amber-400' : ''}`;
  return photo ? (
    <img src={photo} alt="" className={common} style={{ height: size, width: size }} />
  ) : (
    <div
      className={`grid shrink-0 place-items-center rounded-full bg-indigo-100 font-extrabold text-indigo-700 ${ring ? 'ring-2 ring-amber-400' : ''}`}
      style={{ height: size, width: size, fontSize: size * 0.4 }}
    >
      {name?.charAt(0)}
    </div>
  );
}

function Chip({ active, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex-1 rounded-xl px-3 py-2 text-sm font-bold ${
        active ? 'bg-indigo-700 text-white' : 'bg-white text-slate-600 shadow-sm'
      }`}
    >
      {children}
    </button>
  );
}

/* ——— نقاطي: جدول شهري بالأعمدة الأسبوعية والنجوم ——— */
const daysInMonth = (y, m) => new Date(y, m, 0).getDate(); // m = 1..12
const weekOfMonth = (day) => Math.ceil(day / 7);

function monthKey(d = new Date()) {
  // بتوقيت القاهرة
  const cairo = new Date(d.toLocaleString('en-US', { timeZone: 'Africa/Cairo' }));
  return `${cairo.getFullYear()}-${String(cairo.getMonth() + 1).padStart(2, '0')}`;
}

function PointsTab({ data, starLevels, allEvents }) {
  const [month, setMonth] = useState(monthKey());
  const [year, m] = month.split('-').map(Number);

  const weeksCount = Math.min(5, Math.ceil(daysInMonth(year, m) / 7));
  const maxStars = Math.max(1, ...starLevels.map((l) => l.stars ?? 0));

  const scansThisMonth = data.scans.filter((s) => s.date?.slice(0, 7) === month);
  const rows = [...new Set([...allEvents, ...data.scans.map((s) => s.event)])].sort();

  function cellFor(event, week) {
    return scansThisMonth.find((s) => s.event === event && weekOfMonth(Number(s.date.slice(8, 10))) === week);
  }

  function shiftMonth(delta) {
    const d = new Date(year, m - 1 + delta, 1);
    setMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  }

  return (
    <div className="space-y-4">
      <section className="space-y-3 rounded-2xl bg-white p-4 shadow">
        <div className="flex items-center justify-between gap-2">
          <button type="button" onClick={() => shiftMonth(-1)} className="rounded-xl bg-slate-100 px-3 py-1.5 font-bold text-slate-600">
            ‹
          </button>
          <input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="rounded-xl border border-slate-300 px-3 py-1.5 text-center font-bold text-indigo-900"
          />
          <button type="button" onClick={() => shiftMonth(1)} className="rounded-xl bg-slate-100 px-3 py-1.5 font-bold text-slate-600">
            ›
          </button>
        </div>

        {rows.length === 0 ? (
          <p className="text-center text-slate-500">لسه مفيش حضور مسجل.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[420px] border-collapse text-center text-sm">
              <thead>
                <tr>
                  <th className="p-1 text-start text-xs font-semibold text-slate-500">الفعالية</th>
                  {Array.from({ length: weeksCount }, (_, i) => (
                    <th key={i} className="p-1 text-xs font-semibold text-slate-500">أسبوع {i + 1}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((event) => (
                  <tr key={event} className="border-t border-slate-100">
                    <td className="p-1 text-start font-semibold text-slate-700">{event}</td>
                    {Array.from({ length: weeksCount }, (_, i) => {
                      const week = i + 1;
                      const scan = cellFor(event, week);
                      const stars = scan ? starLevels[scan.position - 1]?.stars ?? 0 : 0;
                      return (
                        <td key={week} className="p-1">
                          {scan ? (
                            <span className="inline-flex" title={POSITION_LABEL[scan.position] ?? ''}>
                              {Array.from({ length: maxStars }, (_, j) => (
                                <span key={j} className={j < stars ? 'text-amber-400' : 'text-slate-200'}>★</span>
                              ))}
                            </span>
                          ) : (
                            <span className="text-red-400" title="لا توجد مشاركة">✗</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {rows.length > 0 && (
          <p className="rounded-xl bg-slate-50 px-3 py-2 text-center text-xs text-slate-500">
            <span className="text-red-400">✗</span> لا توجد مشاركة — نتمنى وجودك معانا 🤍
          </p>
        )}
      </section>

      <section className="space-y-2 rounded-2xl bg-white p-5 shadow">
        <h2 className="font-extrabold text-indigo-900">كل حضورك</h2>
        {data.scans.length === 0 && <p className="text-slate-500">لسه مفيش حضور مسجل.</p>}
        <ul className="divide-y">
          {data.scans.map((s, i) => (
            <li key={i} className="flex justify-between py-2 text-sm">
              <span>
                {new Date(s.date).toLocaleDateString('ar-EG', { day: 'numeric', month: 'short' })} · {s.event}
                <span className="text-slate-500"> · {POSITION_LABEL[s.position] ?? ''}</span>
              </span>
              <b className="text-indigo-700">+{s.points}</b>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

/* ——— القالب العام + التنقل السفلي ——— */
function Shell({ children }) {
  return <div className="mx-auto flex min-h-screen max-w-md flex-col px-4">{children}</div>;
}

function Center({ children }) {
  return <div className="grid flex-1 place-items-center">{children}</div>;
}

function BottomNav({ tab, setTab }) {
  const items = [
    { id: 'me', label: 'إنت مين', icon: '🙋' },
    { id: 'board', label: 'الترتيب', icon: '🏆' },
    { id: 'points', label: 'نقاطي', icon: '⭐' },
  ];
  return (
    <nav className="fixed inset-x-0 bottom-0 mx-auto flex max-w-md border-t border-slate-200 bg-white/95 backdrop-blur">
      {items.map((it) => (
        <button
          key={it.id}
          onClick={() => setTab(it.id)}
          className={`flex flex-1 flex-col items-center gap-0.5 py-2.5 text-xs font-bold ${
            tab === it.id ? 'text-indigo-700' : 'text-slate-400'
          }`}
        >
          <span className="text-lg">{it.icon}</span>
          {it.label}
        </button>
      ))}
    </nav>
  );
}

function Stat({ label, value }) {
  return (
    <div className="rounded-xl bg-slate-100 p-2">
      <div className="text-lg font-extrabold text-indigo-900">{value}</div>
      <div className="text-xs text-slate-500">{label}</div>
    </div>
  );
}
