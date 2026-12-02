import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { MeTab, BoardTab, PointsTab, DEFAULT_STAR_LEVELS } from './KidProfileViews.jsx';

// شاشة "الترتيب والنقط" للخادم والأدمن: نفس فكرة شاشة المخدوم، لكن تقدر تدوس على أي مخدوم
// من الترتيب فتفتح بياناته هو — مش بياناتك إنت (الخادم مش مخدوم أصلاً).
export default function StaffBoard() {
  const [board, setBoard] = useState([]);
  const [starLevels, setStarLevels] = useState(DEFAULT_STAR_LEVELS);
  const [allEvents, setAllEvents] = useState([]);
  const [boardSettings, setBoardSettings] = useState({});
  const [loaded, setLoaded] = useState(false);
  const [err, setErr] = useState('');

  const [tab, setTab] = useState('board'); // board | profile | points
  const [kidId, setKidId] = useState(null);
  const [kid, setKid] = useState(null);
  const [kidErr, setKidErr] = useState('');

  useEffect(() => {
    if (!navigator.onLine) {
      setErr('أنت offline — الترتيب بيظهر لما يرجع الاتصال');
      setLoaded(true);
      return;
    }
    (async () => {
      try {
        const [{ data: b, error: bErr }, { data: cs }, { data: evs }] = await Promise.all([
          supabase
            .from('public_leaderboard')
            .select('kid_id,full_name,photo_url,class_name,total_points')
            .order('total_points', { ascending: false }),
          supabase.from('church_settings').select('star_levels,theme').eq('id', 1).maybeSingle(),
          supabase.from('events').select('name').eq('is_active', true).order('name'),
        ]);
        if (bErr) throw bErr;
        setBoard(b ?? []);
        setStarLevels(Array.isArray(cs?.star_levels) && cs.star_levels.length ? cs.star_levels : DEFAULT_STAR_LEVELS);
        setBoardSettings({ nameFormat: cs?.theme?.nameFormat ?? 'full', showGlobalRank: cs?.theme?.showGlobalRank ?? true });
        setAllEvents((evs ?? []).map((e) => e.name));
      } catch (e) {
        setErr(e.message);
      } finally {
        setLoaded(true);
      }
    })();
  }, []);

  async function pickKid(id) {
    setKidId(id);
    setKid(null);
    setKidErr('');
    setTab('profile');
    const { data, error } = await supabase.rpc('kid_profile', { p_kid_id: id });
    if (error) setKidErr(error.message);
    else setKid(data);
  }

  if (!loaded) return <p className="text-center text-slate-500">جاري التحميل...</p>;
  if (err) return <p className="rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-600">{err}</p>;

  return (
    <div className="space-y-4">
      <nav className="flex gap-2">
        <StaffTab active={tab === 'board'} onClick={() => setTab('board')}>الترتيب</StaffTab>
        <StaffTab active={tab === 'profile'} onClick={() => kidId && setTab('profile')} disabled={!kidId}>بيانات المخدوم</StaffTab>
        <StaffTab active={tab === 'points'} onClick={() => kidId && setTab('points')} disabled={!kidId}>نقاطه</StaffTab>
      </nav>

      {tab === 'board' && (
        <BoardTab data={kid?.found ? kid : { class: null }} board={board} meId={kidId} onKidClick={pickKid} showVerse={false} boardSettings={boardSettings} />
      )}

      {tab !== 'board' && !kidId && (
        <p className="rounded-2xl bg-white p-6 text-center text-slate-400 shadow">دوس على مخدوم من الترتيب الأول.</p>
      )}

      {tab !== 'board' && kidId && (
        <>
          {kidErr && <p className="rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-600">{kidErr}</p>}
          {!kid && !kidErr && <p className="text-center text-slate-500">جاري التحميل...</p>}
          {kid?.found === false && <p className="text-center text-slate-500">المخدوم ده مش موجود.</p>}
          {kid?.found && tab === 'profile' && <MeTab data={kid} />}
          {kid?.found && tab === 'points' && <PointsTab data={kid} starLevels={starLevels} allEvents={allEvents} />}
        </>
      )}
    </div>
  );
}

function StaffTab({ active, onClick, disabled, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`flex-1 rounded-xl px-3 py-2 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-40 ${
        active ? 'bg-brand-700 text-white' : 'bg-white text-slate-600 shadow-sm'
      }`}
    >
      {children}
    </button>
  );
}
