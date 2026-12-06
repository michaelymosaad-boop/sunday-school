import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import KidPhotoViewer from './KidPhotoViewer.jsx';
import { signPhotoUrl } from '../lib/photos.js';

// ملف المخدوم: صورته، بياناته، الكيو آر والكود، نقطه، وحضوره
export default function KidProfile({ kid, qr, className, points, onClose, onPhotoSaved }) {
  const [profile, setProfile] = useState(null);
  const [photo, setPhoto] = useState(kid.photo_url ?? null);
  const [viewPhoto, setViewPhoto] = useState(false);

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

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="max-h-[90vh] w-full max-w-md space-y-4 overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-extrabold text-brand-900">{kid.full_name}</h3>
          <button type="button" onClick={onClose} className="rounded-lg bg-slate-100 px-3 py-1 font-semibold text-slate-600">
            إغلاق
          </button>
        </div>

        <div className="flex items-center gap-4">
          <button type="button" onClick={() => setViewPhoto(true)} className="shrink-0 rounded-full" aria-label="عرض الصورة">
            {photo ? (
              <img src={photo} alt={kid.full_name} className="h-20 w-20 rounded-full object-cover" />
            ) : (
              <div className="grid h-20 w-20 place-items-center rounded-full bg-brand-100 text-2xl font-extrabold text-brand-700">
                {kid.full_name.charAt(0)}
              </div>
            )}
          </button>
          <div className="space-y-1 text-sm">
            <div className="text-slate-600">الفصل: <b className="text-slate-800">{className}</b></div>
            <div className="text-slate-600">النقط: <b className="text-brand-700">{points ?? 0}</b></div>
            {profile && (
              <div className="text-slate-600">المركز: <b className="text-slate-800">{profile.rank} من {profile.total}</b></div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-4 rounded-xl border border-slate-200 p-3">
          {qr ? <img src={qr} alt="" className="h-24 w-24" /> : <div className="h-24 w-24" />}
          <div>
            <div className="text-xs text-slate-500">كود الدخول</div>
            <div className="font-mono text-xl font-bold tracking-widest text-slate-800">{kid.short_code}</div>
          </div>
        </div>

        <div className="space-y-2">
          <h4 className="font-bold text-slate-700">الحضور ({scans.filter((s) => s.position != null).length})</h4>
          {!profile && <p className="text-sm text-slate-400">جاري التحميل...</p>}
          {profile && scans.length === 0 && <p className="text-sm text-slate-500">لسه مفيش حضور مسجل.</p>}
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
            {scans.map((s, i) => (
              <li key={i} className="flex justify-between px-3 py-2 text-sm">
                <span>{new Date(s.date).toLocaleDateString('ar-EG', { day: 'numeric', month: 'short' })} · {s.event}</span>
                <span className="font-bold text-brand-700">{s.points ?? 0}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {viewPhoto && (
        <KidPhotoViewer
          kid={{ ...kid, photo_url: photo }}
          onClose={() => setViewPhoto(false)}
          onSaved={(id, url) => {
            setPhoto(url);
            onPhotoSaved?.(id, url);
          }}
        />
      )}
    </div>
  );
}
