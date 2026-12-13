import { supabase } from './supabase.js';

// bucket صور المخدومين خاص: الرابط اللي في قاعدة البيانات بيتحوّل لرابط موقّت (ساعة) للأدمن
const MARK = '/storage/v1/object/public/kid-photos/';

export async function signPhotoUrl(url) {
  if (!url || !url.includes(MARK)) return url ?? null; // لينك خارجي (درايف) زي ما هو
  const path = decodeURIComponent(url.split(MARK)[1].split('?')[0]);
  const { data, error } = await supabase.storage.from('kid-photos').createSignedUrl(path, 3600);
  return error ? null : data.signedUrl;
}

// توقيع صور كتير في طلب واحد (بدل طلب لكل مخدوم)
export async function signPhotoUrls(urls) {
  const result = {};
  const pathByUrl = {};
  for (const url of urls) {
    if (!url) continue;
    if (!url.includes(MARK)) { result[url] = url; continue; } // لينك خارجي زي ما هو
    pathByUrl[url] = decodeURIComponent(url.split(MARK)[1].split('?')[0]);
  }
  const paths = Object.values(pathByUrl);
  if (paths.length) {
    const { data, error } = await supabase.storage.from('kid-photos').createSignedUrls(paths, 3600);
    const byPath = {};
    if (!error) (data ?? []).forEach((d) => { byPath[d.path] = d.error ? null : d.signedUrl; });
    for (const [url, path] of Object.entries(pathByUrl)) result[url] = byPath[path] ?? null;
  }
  return result;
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

// مسار الملف جوه الـ bucket من اللينك (عشان نمسحه من التخزين)
function pathFromUrl(url) {
  if (!url || !url.includes(MARK)) return null;
  return decodeURIComponent(url.split(MARK)[1].split('?')[0]);
}

// تغيير صورة المخدوم (الأدمن + الخادم اللي عنده صلاحية تعديل البيانات)
export async function changeKidPhoto(kidId, file) {
  if (!file.type.startsWith('image/')) throw new Error('لازم يكون ملف صورة');
  if (file.size > 5 * 1024 * 1024) throw new Error('الصورة أكبر من 5 ميجا');
  const ext = ((file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '')) || 'jpg';
  const path = `kids/${kidId}-${crypto.randomUUID()}.${ext}`;
  const { error: upErr } = await supabase.storage
    .from('kid-photos')
    .upload(path, file, { contentType: file.type, upsert: false });
  if (upErr) throw upErr;
  const { data } = supabase.storage.from('kid-photos').getPublicUrl(path);
  const { error } = await supabase.rpc('staff_set_kid_photo', { p_kid_id: kidId, p_url: data.publicUrl });
  if (error) throw error;
  return data.publicUrl;
}

// مسح الصورة بس: بيفصل الصورة عن المخدوم، وبعدين بيشيل الملف من التخزين (المخدوم وبياناته يفضلوا)
export async function clearKidPhoto(kidId, currentUrl) {
  const { error } = await supabase.rpc('staff_clear_kid_photo', { p_kid_id: kidId });
  if (error) throw error;
  const path = pathFromUrl(currentUrl);
  if (path) await supabase.storage.from('kid-photos').remove([path]);
}
