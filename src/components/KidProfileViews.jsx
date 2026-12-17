import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { BADGE_META } from '../lib/badges.js';

// المكوّنات دي مشتركة بين:
//  - شاشة المخدوم العامة (KidPublic.jsx): بتوصف نفسه بس، تنقل سفلي، تفاعل محدود
//  - شاشة الترتيب والنقط عند الخادم/الأدمن (StaffBoard.jsx): بتعرض أي مخدوم يدوس عليه الخادم

export const POSITION_LABEL = { 1: 'في الموعد', 2: 'متأخر قليلاً', 3: 'متأخر' };

// تقصير الاسم لأول كلمتين لو nameFormat = 'short'
export function displayName(fullName, nameFormat) {
  if (nameFormat !== 'short' || !fullName) return fullName ?? '';
  const parts = fullName.trim().split(/\s+/);
  return parts.slice(0, 2).join(' ');
}
export const MEDALS = ['🥇', '🥈', '🥉'];
export const DEFAULT_STAR_LEVELS = [
  { label: 'في الموعد', stars: 3 },
  { label: 'متأخر قليلاً', stars: 2 },
  { label: 'متأخر', stars: 1 },
];

// الترتيب: أول 3 (المنصة) كل واحد برقمه 1 و2 و3.
// من 4 وطالع: المكرر ياخد نفس الرقم، والنقط اللي بعدها ياخد الرقم اللي قبلها + 1 (من غير ما يتخطى رقم).
export function withRanks(rowsSortedDesc) {
  let rank = 0;
  let prevPoints = null;
  return rowsSortedDesc.map((r, i) => {
    if (i < 3) {
      rank = i + 1;
    } else if (r.total_points === prevPoints) {
      // نفس الرقم
    } else {
      rank += 1;
    }
    prevPoints = r.total_points;
    return { ...r, rank };
  });
}

/* ——— بيانات المخدوم (إنت مين) ——— */
export function MeTab({ data, hideName = false }) {
  return (
    <section className="flex flex-col items-center gap-2 rounded-2xl bg-white p-4 text-center shadow">
      {data.photo ? (
        <img src={data.photo} alt={data.name} className="h-20 w-20 rounded-full object-cover" />
      ) : (
        <div className="grid h-20 w-20 place-items-center rounded-full bg-brand-100 text-2xl font-extrabold text-brand-700">
          {data.name.charAt(0)}
        </div>
      )}
      {!hideName && <h1 className="text-xl font-extrabold text-brand-900">{data.name}</h1>}
      <p className="text-slate-500">{data.class}</p>
      <div className="grid w-full grid-cols-3 gap-3 pt-2">
        <Stat label="النقاط" value={data.points} />
        <Stat label="المركز" value={`${data.rank} من ${data.total}`} />
        <Stat label="الحضور" value={data.scans.filter((s) => s.position != null).length} />
      </div>
    </section>
  );
}

/* ——— الترتيب ——— */
// احتياطي بس لو جدول الآيات فاضي أو لسه ميتهيأش — الأدمن بيدير الآيات الفعلية
// من شاشة الإعدادات (جدول verses)
const FALLBACK_VERSES = [
  '«افرحوا في الرب كل حين» — فيلبي ٤:٤',
  '«فرح الرب هو قوتكم» — نحميا ٨:١٠',
  '«كل واحد منكم كما ينوي بقلبه... لأن المعطي المسرور يحبه الله» — ٢كورنثوس ٩:٧',
  '«بالمحبة اخدموا بعضكم بعضًا» — غلاطية ٥:١٣',
  '«اطلبوا أولًا ملكوت الله وبره» — متى ٦:٣٣',
];

export function VerseBanner() {
  const [verses, setVerses] = useState(null); // null = لسه بيحمّل
  const [i, setI] = useState(0);

  useEffect(() => {
    let active = true;
    supabase
      .from('verses')
      .select('text,reference')
      .order('sort_order', { ascending: true })
      .then(({ data }) => {
        if (!active) return;
        setVerses(
          data && data.length
            ? data.map((v) => (v.reference ? `«${v.text}» — ${v.reference}` : `«${v.text}»`))
            : FALLBACK_VERSES
        );
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!verses || verses.length < 2) return;
    const t = setInterval(() => setI((n) => (n + 1) % verses.length), 5000);
    return () => clearInterval(t);
  }, [verses]);

  if (!verses || verses.length === 0) return null;
  return (
    <p key={i} className="fade-in-up rounded-xl bg-brand-50 px-4 py-2 text-center text-xs font-semibold text-brand-700">
      {verses[i]}
    </p>
  );
}

export function FloatingStars({ count = 6 }) {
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

// meId: اللي بيتلوّن وتظهر له كارت "مركزه" لو مش ظاهر في القايمة (في شاشة المخدوم = نفسه، وعند الخادم = اللي بيتفرج عليه دلوقتي)
// onKidClick: لو موجودة، الصفوف بتبقى قابلة للدوس عليها (عند الخادم/الأدمن) لفتح بيانات مخدوم تاني
// boardSettings = { nameFormat: 'full'|'short', showGlobalRank: true|false }
export function BoardTab({ data, board, meId, onKidClick, showVerse = true, boardSettings = {}, classNames, classFilter, onClassChange, scope: scopeProp, onScopeChange }) {
  const nameFormat = boardSettings.nameFormat ?? 'full';
  const showGlobalRank = boardSettings.showGlobalRank ?? true;

  // لو الترتيب العام مخفي → نبدأ على الفصل تلقائي (الخادم بيتحكم في النطاق والفصل من بره)
  // المخدوم بيبدأ على "فصلي"، والخادم/الأدمن بيبدأوا على "الخدمة كلها" لو الترتيب العام ظاهر
  const isKidView = !classNames && !onKidClick;
  const [scopeLocal, setScopeLocal] = useState(() => (isKidView || !showGlobalRank) ? 'class' : 'all');
  const scope = scopeProp ?? scopeLocal;
  const setScope = onScopeChange ?? setScopeLocal;
  // المخدوم: بيشوف فصله بس (فلتر "فصلي")، مفيش قايمة فصول
  const isKid = !classNames && !onKidClick;
  const effClassNames = isKid ? null : classNames;
  // الفصل: الخادم/الأدمن بيختاره من القايمة، والمخدوم بيشوف فصله هو
  const activeClass = classNames ? classFilter : data.class;

  const rows = useMemo(() => {
    const base = scope === 'class' && activeClass ? board.filter((r) => r.class_name === activeClass) : board;
    return withRanks(base);
  }, [board, scope, activeClass]);

  const top = rows.slice(0, 3);
  // كل الأسماء مش أول 10 — والقايمة بتسكرول
  const rest = rows.slice(3);
  const me = rows.find((r) => r.kid_id === meId);
  const meShown = top.some((r) => r.kid_id === meId) || rest.some((r) => r.kid_id === meId);

  const dName = (full) => displayName(full, nameFormat);

  return (
    <div className="space-y-4">
      {showVerse && <VerseBanner />}

      {/* تاب التبديل بين الكل / الفصل — بيظهر بس لو الترتيب العام مفعّل. المخدوم: القايمة جوه البوديوم */}
      {showGlobalRank && !isKidView && (
        <div className="space-y-2">
          <div className="flex gap-2">
            <Chip active={scope === 'all'} onClick={() => setScope('all')}>الخدمة كلها</Chip>
            <Chip active={scope === 'class'} onClick={() => setScope('class')}>{onKidClick ? 'الفصل' : 'فصلي بس'}</Chip>
          </div>
          {scope === 'class' && effClassNames && (
            <select
              value={activeClass ?? ''}
              onChange={(e) => onClassChange?.(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-semibold text-brand-900"
            >
              {effClassNames.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          )}
        </div>
      )}

      <div className="relative flex items-end justify-center gap-2 overflow-hidden rounded-2xl bg-gradient-to-b from-brand-50 to-white p-4 pt-8 shadow">
        <FloatingStars />
        {/* المخدوم: نفس القايمة اللي عند الأدمن والخادم في ركن البوديوم، بس خيارين: الخدمة كلها / فصلي */}
        {isKidView && showGlobalRank && (
          <select
            aria-label="نطاق الترتيب"
            value={scope}
            onChange={(e) => setScope(e.target.value)}
            className="absolute end-3 top-3 z-10 w-auto min-w-[7.5rem] max-w-[55%] rounded-lg border border-[#e9cfa3] bg-white px-2 py-1.5 text-xs font-bold text-[#1d2f52] shadow-sm"
          >
            <option value="all">الخدمة كلها</option>
            <option value="class">فصلي</option>
          </select>
        )}
        {[1, 0, 2].map((slotIdx, i) => {
          const r = top[slotIdx];
          const place = i === 1 ? 1 : i === 0 ? 2 : 3;
          return r ? (
            <PodiumCard key={r.kid_id} row={r} place={place} isMe={r.kid_id === meId} onClick={onKidClick ? () => onKidClick(r.kid_id) : undefined} nameFormat={nameFormat} />
          ) : (
            <PlaceholderPodiumCard key={`empty-${place}`} place={place} />
          );
        })}
      </div>

      {rest.length > 0 && (
        <ol className="max-h-[60vh] divide-y divide-slate-100 overflow-y-auto rounded-2xl bg-white shadow">
          {rest.map((r) => {
            const Row = onKidClick ? 'button' : 'div';
            return (
              <li key={r.kid_id} className={r.kid_id === meId ? 'bg-amber-50' : ''}>
                <Row
                  type={onKidClick ? 'button' : undefined}
                  onClick={onKidClick ? () => onKidClick(r.kid_id) : undefined}
                  className="flex w-full items-center justify-between gap-2 px-4 py-2.5 text-start"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="w-6 shrink-0 text-center text-sm font-bold text-slate-400">{r.rank}</span>
                    <KidAvatar photo={r.photo_url} name={r.full_name} size={28} />
                    <span className={`truncate font-semibold ${r.kid_id === meId ? 'text-amber-800' : 'text-slate-700'}`}>
                      {dName(r.full_name)}
                    </span>
                  </span>
                  <span className="shrink-0 font-bold text-brand-700">{r.total_points}</span>
                </Row>
              </li>
            );
          })}
        </ol>
      )}

      {!meShown && me && (
        <div className="rounded-2xl border-2 border-dashed border-amber-300 bg-amber-50 p-3">
          <p className="mb-1 text-center text-xs text-slate-500">{onKidClick ? 'مركزه' : 'مركزك'}</p>
          <div className="flex items-center justify-between gap-2 px-2">
            <span className="flex items-center gap-2 font-bold text-amber-800">
              <KidAvatar photo={me.photo_url} name={me.full_name} size={28} />
              {me.rank}. {dName(me.full_name)}
            </span>
            <span className="shrink-0 font-bold text-brand-700">{me.total_points}</span>
          </div>
        </div>
      )}
    </div>
  );
}

export function PodiumCard({ row, place, isMe, onClick, nameFormat = 'full' }) {
  const height = place === 1 ? 'h-28' : place === 2 ? 'h-20' : 'h-16';
  const bg = place === 1 ? 'bg-amber-400' : place === 2 ? 'bg-slate-300' : 'bg-orange-300';
  const delay = place === 2 ? '0s' : place === 1 ? '0.15s' : '0.3s'; // الأول يدخل في النص شوية بعد التاني
  const Wrap = onClick ? 'button' : 'div';
  return (
    <Wrap
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className="board-pop flex w-20 flex-col items-center gap-1"
      style={{ animationDelay: delay }}
    >
      <span className={place === 1 ? 'sparkle text-2xl' : 'text-2xl'}>{MEDALS[place - 1]}</span>
      <KidAvatar photo={row.photo_url} name={row.full_name} size={place === 1 ? 44 : 36} ring={place === 1} />
      <span className={`w-full truncate text-center text-xs font-bold ${isMe ? 'text-amber-700' : 'text-slate-700'}`}>
        {displayName(row.full_name, nameFormat)}
      </span>
      <span className="text-xs font-bold text-brand-700">{row.total_points}</span>
      <div className={`w-full rounded-t-xl ${height} ${bg}`} />
    </Wrap>
  );
}

export function PlaceholderPodiumCard({ place }) {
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

export function KidAvatar({ photo, name, size = 32, ring = false }) {
  const common = `shrink-0 rounded-full object-cover ${ring ? 'ring-2 ring-amber-400' : ''}`;
  return photo ? (
    <img src={photo} alt="" className={common} style={{ height: size, width: size }} />
  ) : (
    <div
      className={`grid shrink-0 place-items-center rounded-full bg-brand-100 font-extrabold text-brand-700 ${ring ? 'ring-2 ring-amber-400' : ''}`}
      style={{ height: size, width: size, fontSize: size * 0.4 }}
    >
      {name?.charAt(0)}
    </div>
  );
}

export function Chip({ active, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex-1 rounded-xl px-3 py-2 text-sm font-bold ${
        active ? 'bg-brand-700 text-white' : 'bg-white text-slate-600 shadow-sm'
      }`}
    >
      {children}
    </button>
  );
}

/* ——— نقاطي: جدول شهري بالأعمدة الأسبوعية والنجوم ——— */
const daysInMonth = (y, m) => new Date(y, m, 0).getDate(); // m = 1..12
const weekOfMonth = (day) => Math.ceil(day / 7);

export function monthKey(d = new Date()) {
  // بتوقيت القاهرة
  const cairo = new Date(d.toLocaleString('en-US', { timeZone: 'Africa/Cairo' }));
  return `${cairo.getFullYear()}-${String(cairo.getMonth() + 1).padStart(2, '0')}`;
}

// ============================================================
// شارات المخدوم — تُعرض في أعلى شاشة نقاطي
// ============================================================
export function BadgesSection({ deviceId }) {
  const [badges, setBadges] = useState(null);

  useEffect(() => {
    if (!deviceId) return;
    supabase
      .rpc('my_badges', { p_device_id: deviceId })
      .then(({ data, error }) => {
        if (!error) setBadges(data ?? []);
      });
  }, [deviceId]);

  // لو لسه بيحمّل أو مفيش شارات — مش بيوضح section فاضي
  if (badges === null || badges.length === 0) return null;

  return (
    <section className="space-y-3 rounded-2xl bg-white p-4 shadow">
      <h2 className="font-extrabold text-brand-900">🏅 شاراتي</h2>
      <div className="flex flex-wrap gap-3">
        {badges.map((b) => {
          const m = BADGE_META[b.badge_type];
          if (!m) return null;
          return (
            <div
              key={b.id}
              className={`flex min-w-[7rem] flex-col items-center gap-1 rounded-2xl border px-4 py-3 text-center ${m.bg} ${m.border}`}
            >
              <span className="text-3xl">{m.emoji}</span>
              <span className={`text-sm font-extrabold ${m.text}`}>{b.name ?? m.label}</span>
              {b.name && <span className={`text-xs ${m.text} opacity-80`}>{m.label}</span>}
              {b.month_label && <span className={`text-xs ${m.text} opacity-70`}>{b.month_label}</span>}
            </div>
          );
        })}
      </div>
    </section>
  );
}

const ARABIC_MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

// سنين للاختيار: من ٣ سنين لحد السنة الجاية، ولو الشهر المختار خارجهم نضيفه
function yearOptions(selected) {
  const now = new Date().getFullYear();
  const set = new Set([now - 3, now - 2, now - 1, now, now + 1, Number(selected)]);
  return [...set].sort((a, b) => a - b);
}

export function PointsTab({ data, starLevels, allEvents }) {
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
      {/* شارات المخدوم — بتظهر بس لو عنده شارات */}
      {data.device_id && <BadgesSection deviceId={data.device_id} />}
      <section className="space-y-3 rounded-2xl bg-white p-4 shadow">
        <div className="flex items-center justify-between gap-2">
          <button type="button" aria-label="الشهر السابق" onClick={() => shiftMonth(-1)} className="rounded-xl bg-slate-100 px-3 py-1.5 font-bold text-slate-600">
            ‹
          </button>
          <div className="flex items-center gap-2">
            <select
              aria-label="الشهر"
              value={m}
              onChange={(e) => setMonth(`${year}-${String(e.target.value).padStart(2, '0')}`)}
              className="rounded-xl border border-slate-300 bg-white px-2 py-1.5 font-bold text-brand-900"
            >
              {ARABIC_MONTHS.map((name, i) => (
                <option key={name} value={i + 1}>{name}</option>
              ))}
            </select>
            <select
              aria-label="السنة"
              value={year}
              onChange={(e) => setMonth(`${e.target.value}-${String(m).padStart(2, '0')}`)}
              className="rounded-xl border border-slate-300 bg-white px-2 py-1.5 font-bold text-brand-900"
            >
              {yearOptions(year).map((y) => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
          </div>
          <button type="button" aria-label="الشهر التالي" onClick={() => shiftMonth(1)} className="rounded-xl bg-slate-100 px-3 py-1.5 font-bold text-slate-600">
            ›
          </button>
        </div>

        {rows.length === 0 ? (
          <p className="text-center text-slate-500">لسه مفيش حضور مسجل.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-center text-sm">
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
                      const hasPosition = scan && scan.position != null;
                      const stars = hasPosition ? starLevels[scan.position - 1]?.stars ?? 0 : 0;
                      return (
                        <td key={week} className="p-1">
                          {scan && !hasPosition ? (
                            <span className="text-emerald-600" title="فرق عدم تسجيل">🎁</span>
                          ) : scan ? (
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
        <h2 className="font-extrabold text-brand-900">سجل الحضور</h2>
        {data.scans.length === 0 && <p className="text-slate-500">لسه مفيش حضور مسجل.</p>}
        <ul className="divide-y">
          {data.scans.map((s, i) => (
            <li key={i} className="flex justify-between py-2 text-sm">
              <span>
                {new Date(s.date).toLocaleDateString('ar-EG', { day: 'numeric', month: 'short' })} · {s.event}
                <span className="text-slate-500"> · {s.position == null ? 'فرق عدم تسجيل' : POSITION_LABEL[s.position] ?? ''}</span>
              </span>
              <b className="text-brand-700">+{s.points}</b>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

export function Stat({ label, value }) {
  return (
    <div className="rounded-xl bg-slate-100 p-2">
      <div className="text-lg font-extrabold text-brand-900">{value}</div>
      <div className="text-xs text-slate-500">{label}</div>
    </div>
  );
}
