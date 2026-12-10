import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { PointsTab, DEFAULT_STAR_LEVELS } from './KidProfileViews.jsx';

// ملف المخدوم الكامل (يظهر بدل قايمة المخدومين، وفيه زرار رجوع):
// 1) البيانات: الصورة والاسم والـ QR والنقط وملخص الترتيب (الفصل / الخدمة / الأسرة)
// 2) الحضور: جدول النقط الشهري (نفس نقاطه في الترتيب) وتحته سجل الحضور
export default function KidFullProfile({
  kid,
  qr,
  className,
  familyName,
  phone,
  points,
  classRank,
  serviceRank,
  familyRank,
  onBack,
}) {
  const [profile, setProfile] = useState(null);
  const [starLevels, setStarLevels] = useState(DEFAULT_STAR_LEVELS);
  const [allEvents, setAllEvents] = useState([]);
  const [err, setErr] = useState('');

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

  const scans = profile?.scans ?? [];
  const attended = scans.filter((s) => s.position != null).length;

  return (
    <section aria-label="ملف المخدوم" className="flex flex-col gap-4">
      <button
        type="button"
        onClick={onBack}
        className="self-start rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-bold text-slate-600"
      >
        → رجوع للقايمة
      </button>

      <article className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex items-center gap-4">
          {kid.photo_url ? (
            <img src={kid.photo_url} alt={kid.full_name} className="h-20 w-20 shrink-0 rounded-full object-cover" />
          ) : (
            <div className="grid h-20 w-20 shrink-0 place-items-center rounded-full bg-brand-100 text-2xl font-bold text-brand-700" aria-hidden="true">
              {kid.full_name.charAt(0)}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <h3 className="truncate text-lg font-black text-slate-800">{kid.full_name}</h3>
            <dl className="mt-1 space-y-0.5 text-sm text-slate-600">
              <div className="flex gap-2"><dt className="text-slate-400">الفصل</dt><dd className="truncate font-semibold">{className || '—'}</dd></div>
              <div className="flex gap-2"><dt className="text-slate-400">الأسرة</dt><dd className="truncate font-semibold">{familyName || '—'}</dd></div>
              <div className="flex gap-2"><dt className="text-slate-400">الرقم</dt><dd dir="ltr" className="font-semibold">{phone || '—'}</dd></div>
            </dl>
          </div>
          <div className="flex shrink-0 flex-col items-center rounded-2xl bg-amber-50 px-4 py-3 text-center">
            <span className="text-xs font-bold text-amber-800">إجمالي النقط</span>
            <span className="text-3xl font-black text-slate-800">{points ?? 0}</span>
          </div>
        </div>

        <div className="flex items-center gap-4 rounded-xl border border-slate-200 p-3">
          {qr ? <img src={qr} alt="" className="h-20 w-20 shrink-0" /> : <div className="h-20 w-20 shrink-0" />}
          <div className="min-w-0">
            <div className="text-xs text-slate-500">كود الدخول</div>
            <div className="font-mono text-lg font-bold tracking-widest text-slate-800">{kid.short_code}</div>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <Rank label="ترتيبه في الفصل" value={classRank} />
          <Rank label="ترتيبه في الخدمة" value={serviceRank} />
          <Rank label="ترتيبه في الأسرة" value={familyName ? familyRank : null} />
        </div>
      </article>

      <section aria-label="الحضور" className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <h4 className="font-black text-slate-800">الحضور ({attended})</h4>
        {err && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm font-semibold text-red-600">{err}</p>}
        {!profile && !err && <p className="text-sm text-slate-400">جاري التحميل...</p>}
        {profile && <PointsTab data={profile} starLevels={starLevels} allEvents={allEvents} />}

        {profile && (
          <div className="space-y-2">
            <h5 className="text-sm font-bold text-slate-600">سجل الحضور</h5>
            {scans.length === 0 && <p className="text-sm text-slate-500">لسه مفيش حضور مسجل.</p>}
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
              {scans.map((s, i) => (
                <li key={i} className="flex min-w-0 items-center justify-between gap-2 px-3 py-2 text-sm">
                  <span className="min-w-0 truncate">{formatDate(s.date)} · {s.event}</span>
                  <span className="shrink-0 font-bold text-brand-700">{s.points ?? 0}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </section>
  );
}

function Rank({ label, value }) {
  return (
    <div className="flex min-w-0 flex-col items-center gap-1 rounded-xl bg-slate-50 px-2 py-2.5 text-center">
      <span className="truncate text-base font-black text-slate-800">{value ? `${value.rank} / ${value.total}` : '—'}</span>
      <span className="text-[11px] font-semibold text-slate-500">{label}</span>
    </div>
  );
}

function formatDate(value) {
  if (!value) return '';
  const [y, m, d] = String(value).slice(0, 10).split('-').map(Number);
  return y ? new Date(y, m - 1, d).toLocaleDateString('ar-EG', { day: 'numeric', month: 'short' }) : '';
}
