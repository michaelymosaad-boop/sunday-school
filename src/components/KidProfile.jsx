import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import KidPhotoViewer from './KidPhotoViewer.jsx';
import ErrorBoundary from './ErrorBoundary.jsx';
import { signPhotoUrl } from '../lib/photos.js';

// ملف المخدوم: صورته وبياناته وترتيبه، والكود، وحضوره. الإجراءات في قايمة صغيرة (⋯)
export default function KidProfile({
  kid,
  qr,
  className,
  familyName,
  phone,
  points,
  serviceRank,
  familyRank,
  onClose,
  onPhotoSaved,
  onEdit,
  onDeactivate,
  onDelete,
}) {
  const [profile, setProfile] = useState(null);
  const [photo, setPhoto] = useState(kid.photo_url ?? null);
  const [viewPhoto, setViewPhoto] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    supabase.rpc('kid_profile', { p_kid_id: kid.id }).then(({ data }) => {
      if (data?.found) setProfile(data);
    });
  }, [kid.id]);

  // الصورة من الـ bucket الخاص، فالعرض بيتعمل بالرابط الموقّت
  useEffect(() => {
    signPhotoUrl(kid.photo_url).then(setPhoto);
  }, [kid.photo_url]);

  const scans = profile?.scans ?? [];
  const attended = scans.filter((s) => s.position != null).length;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center sm:p-4" onClick={onClose}>
      <div
        className="max-h-[90vh] w-full max-w-md space-y-4 overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="min-w-0 truncate text-base font-bold text-slate-800">{kid.full_name}</h3>
          <div className="flex shrink-0 items-center gap-2">
            <div className="relative">
              <button
                type="button"
                onClick={() => setMenuOpen((o) => !o)}
                aria-label="خيارات"
                aria-expanded={menuOpen}
                className="grid h-9 w-9 place-items-center rounded-full bg-slate-100 text-xl leading-none text-slate-600"
              >
                ⋯
              </button>
              {menuOpen && (
                <div className="absolute start-0 z-10 mt-1 w-40 overflow-hidden rounded-lg border border-slate-200 bg-white text-sm font-medium shadow-md">
                  <button type="button" onClick={() => { setMenuOpen(false); onEdit?.(kid); }} className="block w-full px-4 py-2.5 text-start hover:bg-slate-50">
                    تعديل
                  </button>
                  <button type="button" onClick={() => { setMenuOpen(false); onDeactivate?.(kid); }} className="block w-full px-4 py-2.5 text-start hover:bg-slate-50">
                    تعطيل
                  </button>
                  <button type="button" onClick={() => { setMenuOpen(false); onDelete?.(kid); }} className="block w-full px-4 py-2.5 text-start text-red-600 hover:bg-red-50">
                    مسح
                  </button>
                </div>
              )}
            </div>
            <button type="button" onClick={onClose} className="rounded-lg bg-slate-100 px-3 py-1.5 text-sm font-semibold text-slate-600">
              إغلاق
            </button>
          </div>
        </div>

        <div className="flex items-center gap-4">
          <button type="button" onClick={() => setViewPhoto(true)} className="shrink-0 rounded-full" aria-label="عرض الصورة">
            {photo ? (
              <img src={photo} alt={kid.full_name} className="h-16 w-16 rounded-full object-cover" />
            ) : (
              <div className="grid h-16 w-16 place-items-center rounded-full bg-brand-100 text-xl font-bold text-brand-700">
                {kid.full_name.charAt(0)}
              </div>
            )}
          </button>
          <dl className="min-w-0 flex-1 space-y-1 text-sm">
            <div className="flex justify-between gap-2"><dt className="text-slate-500">الفصل</dt><dd className="truncate font-semibold text-slate-800">{className || '—'}</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-slate-500">الأسرة</dt><dd className="truncate font-semibold text-slate-800">{familyName || '—'}</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-slate-500">الرقم</dt><dd dir="ltr" className="font-semibold text-slate-800">{phone || '—'}</dd></div>
          </dl>
        </div>

        <div className="space-y-2 text-sm">
          <div className="flex justify-between rounded-lg bg-slate-50 px-3 py-2.5">
            <span className="text-slate-500">النقط</span>
            <span className="font-bold text-brand-700">{points ?? 0}</span>
          </div>
          <div className="flex justify-between rounded-lg bg-slate-50 px-3 py-2.5">
            <span className="text-slate-500">الترتيب في الخدمة</span>
            <span className="font-semibold text-slate-800">{serviceRank ? `${serviceRank.rank} من ${serviceRank.total}` : '—'}</span>
          </div>
          {familyName && (
            <div className="flex justify-between rounded-lg bg-slate-50 px-3 py-2.5">
              <span className="text-slate-500">الترتيب في الأسرة</span>
              <span className="font-semibold text-slate-800">{familyRank ? `${familyRank.rank} من ${familyRank.total}` : '—'}</span>
            </div>
          )}
        </div>

        <div className="flex items-center gap-4 rounded-xl border border-slate-200 p-3">
          {qr ? <img src={qr} alt="" className="h-20 w-20" /> : <div className="h-20 w-20" />}
          <div>
            <div className="text-xs text-slate-500">كود الدخول</div>
            <div className="font-mono text-lg font-bold tracking-widest text-slate-800">{kid.short_code}</div>
          </div>
        </div>

        <div className="space-y-2">
          <h4 className="text-sm font-bold text-slate-700">الحضور ({attended})</h4>
          {!profile && <p className="text-sm text-slate-400">جاري التحميل...</p>}
          {profile && scans.length === 0 && <p className="text-sm text-slate-500">لسه مفيش حضور مسجل.</p>}
          {scans.length > 0 && (
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
              {scans.map((s, i) => (
                <li key={i} className="flex justify-between px-3 py-2 text-sm">
                  <span>{new Date(s.date).toLocaleDateString('ar-EG', { day: 'numeric', month: 'short' })} · {s.event}</span>
                  <span className="font-bold text-brand-700">{s.points ?? 0}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {viewPhoto && (
        <ErrorBoundary inline onClose={() => setViewPhoto(false)}>
          <KidPhotoViewer
            kid={{ ...kid, photo_url: photo }}
            onClose={() => setViewPhoto(false)}
            onSaved={(id, url) => {
              setPhoto(url);
              onPhotoSaved?.(id, url);
            }}
          />
        </ErrorBoundary>
      )}
    </div>
  );
}
