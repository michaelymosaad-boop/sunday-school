import { useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { friendlyError } from '../lib/errors.js';
import { signPhotoUrl } from '../lib/photos.js';

// عرض صورة المخدوم كبيرة + تعديلها برفع صورة جديدة (الأدمن بس)
export default function KidPhotoViewer({ kid, onClose, onSaved }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  async function upload(file) {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setErr('لازم يكون ملف صورة');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setErr('الصورة أكبر من 5 ميجا');
      return;
    }
    setBusy(true);
    setErr('');
    try {
      const ext = ((file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '')) || 'jpg';
      // اسم عشوائي (uuid) عشان الرابط ماينفعش يتخمن
      const path = `kids/${kid.id}-${crypto.randomUUID()}.${ext}`;
      const { error: upErr } = await supabase.storage
        .from('kid-photos')
        .upload(path, file, { contentType: file.type, upsert: false });
      if (upErr) throw upErr;
      const { data } = supabase.storage.from('kid-photos').getPublicUrl(path);
      const { error } = await supabase.rpc('admin_set_kid_photo', { p_kid_id: kid.id, p_url: data.publicUrl });
      if (error) throw error;
      onSaved(kid.id, await signPhotoUrl(data.publicUrl));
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
