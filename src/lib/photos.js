import { supabase } from './supabase.js';

// bucket صور المخدومين خاص: الرابط اللي في قاعدة البيانات بيتحوّل لرابط موقّت (ساعة) للأدمن
const MARK = '/storage/v1/object/public/kid-photos/';

export async function signPhotoUrl(url) {
  if (!url || !url.includes(MARK)) return url ?? null; // لينك خارجي (درايف) زي ما هو
  const path = decodeURIComponent(url.split(MARK)[1].split('?')[0]);
  const { data, error } = await supabase.storage.from('kid-photos').createSignedUrl(path, 3600);
  return error ? null : data.signedUrl;
}
