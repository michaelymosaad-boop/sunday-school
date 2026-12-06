import { supabase } from './supabase.js';

const BUCKET = 'church-branding';

// رفع لوجو الكنيسة أو الخدمة: بيتخزن باسم عشوائي ويرجع اللينك العام
export async function uploadBrandLogo(kind, file) {
  if (!file.type.startsWith('image/')) throw new Error('لازم يكون ملف صورة');
  if (file.size > 2 * 1024 * 1024) throw new Error('الصورة أكبر من 2 ميجا');
  const ext = ((file.name.split('.').pop() || 'png').toLowerCase().replace(/[^a-z0-9]/g, '')) || 'png';
  const path = `${kind}-${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, file, { contentType: file.type, upsert: false });
  if (error) throw error;
  return supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}
