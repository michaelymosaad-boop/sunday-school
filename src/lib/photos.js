import { supabase } from './supabase.js';

// bucket صور المخدومين خاص: الرابط اللي في قاعدة البيانات بيتحوّل لرابط موقّت (ساعة) للأدمن
const MARK = '/storage/v1/object/public/kid-photos/';

export async function signPhotoUrl(url) {
  if (!url || !url.includes(MARK)) return url ?? null; // لينك خارجي (درايف) زي ما هو
  const path = decodeURIComponent(url.split(MARK)[1].split('?')[0]);
  const { data, error } = await supabase.storage.from('kid-photos').createSignedUrl(path, 3600);
  return error ? null : data.signedUrl;
}

// رفع صورة مخدوم من الجهاز: بتتخزن باسم عشوائي، وبتتحفظ في بيانات المخدوم (الأدمن بس)
export async function uploadKidPhoto(kidId, file) {
  if (!file.type.startsWith('image/')) throw new Error('لازم يكون ملف صورة');
  if (file.size > 5 * 1024 * 1024) throw new Error('الصورة أكبر من 5 ميجا');
  const ext = ((file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '')) || 'jpg';
  const path = `kids/${kidId}-${crypto.randomUUID()}.${ext}`;
  const { error: upErr } = await supabase.storage
    .from('kid-photos')
    .upload(path, file, { contentType: file.type, upsert: false });
  if (upErr) throw upErr;
  const { data } = supabase.storage.from('kid-photos').getPublicUrl(path);
  const { error } = await supabase.rpc('admin_set_kid_photo', { p_kid_id: kidId, p_url: data.publicUrl });
  if (error) throw error;
  return data.publicUrl;
}
