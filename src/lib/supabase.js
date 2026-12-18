import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!url || !key) {
  throw new Error('ناقص VITE_SUPABASE_URL أو VITE_SUPABASE_ANON_KEY في ملف .env.local');
}

// passkey (البصمة) لسه experimental في Supabase، فلازم نفعّلها هنا صراحةً
export const supabase = createClient(url, key, {
  auth: { experimental: { passkey: true } },
});

// تحميل بيانات الحساب الحالي (الدور وحالة الباسورد)
// لو الشبكة بطيئة أو مفيش نت، ما نفضلش مستنيين: بنرمي خطأ ونخلي App يرجع للكاش
function withTimeout(promise, ms) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error('انتهت مهلة الاتصال')), ms)),
  ]);
}

export async function loadProfile() {
  // الزائر اللي مش داخل (صفحة الدخول للمخدوم): من غير جلسة بنرجع فاضي من غير طلب شبكة ولا خطأ في الكونسول
  const { data: sess } = await supabase.auth.getSession();
  if (!sess?.session) return null;
  const { data: userData, error: userErr } = await withTimeout(supabase.auth.getUser(), 6000);
  if (userErr) throw userErr;
  if (!userData?.user) return null;
  const { data, error } = await withTimeout(
    supabase
      .from('profiles')
      .select('id, role, login_name, display_name, email, birth_date, must_change_password, is_active, permissions, tab_order')
      .eq('id', userData.user.id)
      .maybeSingle(),
    8000
  );
  if (error) throw error;
  return data;
}
