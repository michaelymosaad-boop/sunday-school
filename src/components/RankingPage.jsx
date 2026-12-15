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
    <div className="flex flex-col gap-4">
      <div className="flex min-w-0 flex-col gap-4">

        <div className="relative flex items-end justify-center gap-2 overflow-hidden rounded-2xl bg-gradient-to-b from-brand-50 to-white p-4 pt-8 shadow">
          <FloatingStars />
          <select
            aria-label="نطاق الترتيب"
            value={scope === 'all' ? 'all' : activeClass ?? ''}
            onChange={(e) => {
              if (e.target.value === 'all') setScope('all');
              else {
                setScope('class');
                setClassFilter(e.target.value);
              }
            }}
            className="absolute end-3 top-3 z-10 w-auto min-w-[7.5rem] max-w-[55%] rounded-lg border border-[#e9cfa3] bg-white px-2 py-1.5 text-xs font-bold text-[#1d2f52] shadow-sm"
          >
            <option value="all">الخدمة كلها</option>
            {classNames.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>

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
