import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { signPhotoUrl } from '../lib/photos.js';
import { withRanks, displayName, PodiumCard, PlaceholderPodiumCard, FloatingStars, KidAvatar } from './KidProfileViews.jsx';

// شاشة الترتيب للأدمن: من غير تبويبات. اختيار "الخدمة كلها / الفصل" واختيار الفصل في عمود صغير جنب القايمة.
// الضغط على أي مخدوم بيفتحه في شاشة المخدومين (ملفه الكامل).
export default function RankingPage({ onOpenKid }) {
  const [board, setBoard] = useState(null);
  const [nameFormat, setNameFormat] = useState('full');
  const [err, setErr] = useState('');
  const [scope, setScope] = useState('all');
  const [classFilter, setClassFilter] = useState(null);

  useEffect(() => {
    (async () => {
      try {
        const [{ data: b, error: bErr }, { data: cs }] = await Promise.all([
          supabase
            .from('public_leaderboard')
            .select('kid_id,full_name,photo_url,class_name,total_points')
            .order('total_points', { ascending: false }),
          supabase.from('church_settings').select('theme').eq('id', 1).maybeSingle(),
        ]);
        if (bErr) throw bErr;
        const rows = await Promise.all((b ?? []).map(async (r) => ({ ...r, photo_url: await signPhotoUrl(r.photo_url) })));
        setBoard(rows);
        setNameFormat(cs?.theme?.nameFormat ?? 'full');
        if (cs?.theme?.showGlobalRank === false) setScope('class');
      } catch (e) {
        setErr(e.message);
      }
    })();
  }, []);

  const classNames = useMemo(() => [...new Set((board ?? []).map((r) => r.class_name).filter(Boolean))].sort(), [board]);
  const activeClass = classFilter ?? classNames[0] ?? null;

  const rows = useMemo(() => {
    if (!board) return [];
    const base = scope === 'class' && activeClass ? board.filter((r) => r.class_name === activeClass) : board;
    return withRanks(base);
  }, [board, scope, activeClass]);

  if (err) return <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-600">{err}</p>;
  if (!board) return <p className="text-center text-slate-500">جاري التحميل...</p>;

  const top = rows.slice(0, 3);
  const rest = rows.slice(3);
  const dName = (full) => displayName(full, nameFormat);

  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
      {/* عمود صغير: الخدمة كلها / الفصل + اختيار الفصل */}
      <aside aria-label="نطاق الترتيب" className="flex shrink-0 flex-col gap-2 sm:w-44">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-1">
          <ScopeButton active={scope === 'all'} onClick={() => setScope('all')}>الخدمة كلها</ScopeButton>
          <ScopeButton active={scope === 'class'} onClick={() => setScope('class')}>الفصل</ScopeButton>
        </div>
        {scope === 'class' && (
          <select
            aria-label="اختيار الفصل"
            value={activeClass ?? ''}
            onChange={(e) => setClassFilter(e.target.value)}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-brand-900"
          >
            {classNames.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        )}
      </aside>

      <div className="flex min-w-0 flex-1 flex-col gap-4">
        <div className="relative flex items-end justify-center gap-2 overflow-hidden rounded-2xl bg-gradient-to-b from-brand-50 to-white p-4 pt-8 shadow">
          <FloatingStars />
          {[1, 0, 2].map((slotIdx, i) => {
            const r = top[slotIdx];
            const place = i === 1 ? 1 : i === 0 ? 2 : 3;
            return r ? (
              <PodiumCard key={r.kid_id} row={r} place={place} isMe={false} onClick={() => onOpenKid?.(r.kid_id)} nameFormat={nameFormat} />
            ) : (
              <PlaceholderPodiumCard key={`empty-${place}`} place={place} />
            );
          })}
        </div>

        {rest.length > 0 && (
          <ol className="max-h-[60vh] divide-y divide-slate-100 overflow-y-auto rounded-2xl bg-white shadow">
            {rest.map((r) => (
              <li key={r.kid_id}>
                <button
                  type="button"
                  onClick={() => onOpenKid?.(r.kid_id)}
                  className="flex w-full items-center justify-between gap-2 px-4 py-2.5 text-start hover:bg-slate-50"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="w-6 shrink-0 text-center text-sm font-bold text-slate-400">{r.rank}</span>
                    <KidAvatar photo={r.photo_url} name={r.full_name} size={28} />
                    <span className="truncate font-semibold text-slate-700">{dName(r.full_name)}</span>
                  </span>
                  <span className="shrink-0 font-bold text-brand-700">{r.total_points}</span>
                </button>
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  );
}

function ScopeButton({ active, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`rounded-xl px-3 py-2 text-sm font-bold ${active ? 'bg-indigo-600 text-white' : 'border border-slate-200 bg-white text-slate-600'}`}
    >
      {children}
    </button>
  );
}
