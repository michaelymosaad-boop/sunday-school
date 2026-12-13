import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { PointsTab, DEFAULT_STAR_LEVELS } from './KidProfileViews.jsx';

// ملف المخدوم الكامل (يظهر بدل قايمة المخدومين، وفيه زرار رجوع):
// 1) البيانات: الصورة والاسم والفصل والأسرة والرقم، والـ QR، والنقط، وترتيبه في الأسرة والخدمة
// 2) سجل الحضور: جدول النقط الشهري (نفس نقاطه في الترتيب)
export default function KidFullProfile({
  kid,
  qr,
  className,
  familyName,
  phone,
  points,
  serviceRank,
  familyRank,
  onBack,
}) {
  const [profile, setProfile] = useState(null);
  const [starLevels, setStarLevels] = useState(DEFAULT_STAR_LEVELS);
  const [allEvents, setAllEvents] = useState([]);
  const [err, setErr] = useState('');

  // لو الصفحة جاية من الخادم (من غير نقط/ترتيب في الـ props) نأخذهم من الـ RPC
  const pts = points ?? profile?.points ?? null;
  const svcRank = serviceRank ?? (profile?.rank ? { rank: profile.rank, total: profile.total } : null);

  useEffect(() => {
    let alive = true;
    setProfile(null);
    setErr('');
    supabase.rpc('kid_profile', { p_kid_id: kid.id }).then(({ data, error }) => {
      if (!alive) return;
      if (error) setErr(error.message);
      else if (data?.found) setProfile(data);
    });
    return () => {
      alive = false;
    };
  }, [kid.id]);

  useEffect(() => {
    Promise.all([
      supabase.from('church_settings').select('star_levels').eq('id', 1).maybeSingle(),
      supabase.from('events').select('name').eq('is_active', true).order('name'),
    ]).then(([{ data: cs }, { data: evs }]) => {
      if (Array.isArray(cs?.star_levels) && cs.star_levels.length) setStarLevels(cs.star_levels);
      setAllEvents((evs ?? []).map((e) => e.name));
    });
  }, []);

  return (
    <section aria-label="ملف المخدوم" className="flex flex-col gap-4 text-[#1d2f52]">
      <button
        type="button"
        onClick={onBack}
        className="self-start rounded-lg border border-[#e9cfa3] bg-white px-3 py-1.5 text-sm font-bold text-[#684a2c]"
      >
        رجوع للقائمة
      </button>

      <article className="flex flex-col gap-4 rounded-[1.5rem] border border-[#e9cfa3] bg-white p-5 shadow-sm">
        {/* الصورة والاسم والبيانات: الاسم بياخد عرض الكارت كله */}
        <div className="flex items-center gap-4">
          <div className="min-w-0 flex-1 text-start">
            <h3 className="break-words text-xl font-black leading-snug text-[#1d2f52]">{kid.full_name}</h3>
            <dl className="mt-2 grid grid-cols-[auto_1fr] items-baseline gap-x-3 gap-y-1 text-sm">
              <dt className="text-[#806039]">الفصل</dt><dd className="min-w-0 break-words font-semibold">{className || '—'}</dd>
              <dt className="text-[#806039]">الأسرة</dt><dd className="min-w-0 break-words font-semibold leading-snug">{familyName || '—'}</dd>
              <dt className="text-[#806039]">الرقم</dt><dd dir="ltr" className="text-start font-semibold">{phone || '—'}</dd>
            </dl>
          </div>
          {kid.photo_url ? (
            <img src={kid.photo_url} alt={kid.full_name} className="h-20 w-20 shrink-0 rounded-full object-cover" />
          ) : (
            <div className="grid h-20 w-20 shrink-0 place-items-center rounded-full bg-[#e9cfa3] text-2xl font-black text-[#3b2412]" aria-hidden="true">
              {kid.full_name.charAt(0)}
            </div>
          )}
        </div>

        {/* كود الدخول والنقط جنب بعض */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex min-w-0 items-center gap-3 rounded-2xl border border-[#e9cfa3] bg-white p-2">
            {qr ? <img src={qr} alt="" className="h-20 w-20 shrink-0" /> : <div className="h-20 w-20 shrink-0" />}
            <div className="min-w-0 text-center">
              <div className="text-xs text-[#806039]">كود الدخول</div>
              <div dir="ltr" className="font-mono text-lg font-bold tracking-widest">{kid.short_code}</div>
            </div>
          </div>
          <div className="flex flex-1 flex-col items-center rounded-2xl border border-[#e9cfa3] bg-[#fff8e4] px-5 py-3 text-center">
            <span className="text-xs font-bold text-[#684a2c]">إجمالي النقط</span>
            <span className="text-3xl font-black text-[#1d2f52]">{pts ?? 0}</span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:gap-4">
          <Rank label="الترتيب في الخدمة" value={svcRank} />
          <Rank label="الترتيب في الأسرة" value={familyName ? familyRank : null} />
        </div>
      </article>

      <section aria-label="سجل الحضور" className="rounded-[1.5rem] border border-[#e9cfa3] bg-white p-5 shadow-sm">
        {err && <p role="alert" className="mb-3 rounded-lg bg-red-50 p-3 text-sm font-semibold text-red-600">{err}</p>}
        {!profile && !err && <p className="text-sm text-slate-400">جاري التحميل...</p>}
        {profile && <PointsTab data={profile} starLevels={starLevels} allEvents={allEvents} />}
      </section>
    </section>
  );
}

function Rank({ label, value }) {
  return (
    <div className="flex min-w-0 flex-col items-center gap-1 rounded-2xl border border-[#e9cfa3] bg-[#fff8e4] p-3 text-center">
      {/* dir=ltr عشان الأرقام تتقرا "ترتيبه / الإجمالي" مش معكوسة في RTL */}
      <span dir="ltr" className="text-lg font-black text-[#1d2f52] sm:text-2xl">{value ? `${value.rank} / ${value.total}` : '—'}</span>
      <span className="text-xs font-semibold text-[#684a2c]">{label}</span>
    </div>
  );
}
