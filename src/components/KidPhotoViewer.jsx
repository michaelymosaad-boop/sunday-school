import { useState } from 'react';
import { friendlyError } from '../lib/errors.js';
import { signPhotoUrl, uploadKidPhoto } from '../lib/photos.js';

// عرض صورة المخدوم كبيرة + تعديلها برفع صورة جديدة (الأدمن بس)
export default function KidPhotoViewer({ kid, onClose, onSaved }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  async function upload(file) {
    if (!file) return;
    setBusy(true);
    setErr('');
    try {
      const url = await uploadKidPhoto(kid.id, file);
      onSaved(kid.id, await signPhotoUrl(url));
      onClose();
    } catch (e) {
      setErr(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={onClose}>
      <div className="w-full max-w-sm space-y-4 rounded-2xl bg-white p-4 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="text-center font-bold text-slate-800">{kid.full_name}</div>
        {kid.photo_url ? (
          <img src={kid.photo_url} alt={kid.full_name} className="mx-auto max-h-[60vh] w-full rounded-xl object-contain" />
        ) : (
          <p className="py-10 text-center text-slate-400">مفيش صورة</p>
        )}
        {err && <p className="rounded-xl bg-red-50 p-2 text-sm font-semibold text-red-600">{err}</p>}
        <label
          className={`block w-full cursor-pointer rounded-xl bg-brand-700 py-3 text-center font-bold text-white ${busy ? 'opacity-50' : ''}`}
        >
          {busy ? 'بيترفع...' : 'تعديل صورة'}
          <input type="file" accept="image/*" className="hidden" disabled={busy} onChange={(e) => upload(e.target.files?.[0])} />
        </label>
        <button type="button" onClick={onClose} className="w-full rounded-xl bg-slate-100 py-2 font-semibold text-slate-700">
          إغلاق
        </button>
      </div>
    </div>
  );
}
