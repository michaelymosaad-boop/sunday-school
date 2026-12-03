// قواعد تسجيل المخدومين المشتركة بين الأدمن والخادم والاستيراد
// (لازم تفضل متطابقة مع دالة is_full_name في SQL)

export const FULL_NAME_MIN_WORDS = 3;

// بينضف المسافات ويشيل الزيادة
export function normalizeName(s) {
  return String(s ?? '').trim().replace(/\s+/g, ' ');
}

// الاسم الثلاثي: 3 كلمات على الأقل
export function isFullName(s) {
  const n = normalizeName(s);
  return n !== '' && n.split(' ').length >= FULL_NAME_MIN_WORDS;
}

export const FULL_NAME_MSG = `الاسم لازم يكون ثلاثي على الأقل (${FULL_NAME_MIN_WORDS} كلمات)`;
