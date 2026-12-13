// كاش بسيط في الجهاز (localStorage) لبيانات الخادم اللي محتاجها وقت الخدمة لو مفيش نت.
// كل قيمة متخزنة مع وقت حفظها، وبنقرأها بس لو لسه طازة (maxAgeMs).
// أي خطأ في localStorage (وضع خاص، مساحة ممتلئة) بنتجاهله ونكمل من غير كاش.

const PREFIX = 'ssc-cache:';
export const HOUR = 60 * 60 * 1000;

export function cacheSet(key, value) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify({ at: Date.now(), value }));
  } catch { /* مفيش كاش، عادي */ }
}

export function cacheGet(key, maxAgeMs = 7 * 24 * HOUR) {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    if (!raw) return null;
    const { at, value } = JSON.parse(raw);
    if (Date.now() - at > maxAgeMs) return null;
    return value;
  } catch {
    return null;
  }
}

// بندور على مخدوم بكود الكارت (أو الكود القصير) من آخر قايمة مخدومين اتحمّلت
export function cachedKidByCode(code) {
  const cached = cacheGet('kids.list');
  if (!cached?.kids) return null;
  return cached.kids.find((k) => k.card_code === code || k.short_code === code) ?? null;
}

// اليوم الحالي بتوقيت القاهرة بصيغة YYYY-MM-DD
export function cairoDay(offsetDays = 0) {
  const d = new Date(Date.now() + offsetDays * 86400000);
  return d.toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
}

// هل اليوم المتخزن من النهارده أو امبارح (علشان فعالية overnight)
export function isTodayOrYesterdayCairo(day) {
  return day === cairoDay(0) || day === cairoDay(-1);
}

// قايمة المخدومين والفصول: من السيرفر لو فيه نت، ولو مفيش بنرجع لآخر نسخة اتحفظت
export async function fetchKidsAndClasses(supabase) {
  try {
    const [c, k] = await Promise.all([
      supabase.from('classes').select('id,name').order('name'),
      supabase.from('kids').select('id,full_name,card_code,short_code,class_id').eq('is_active', true).order('full_name'),
    ]);
    if (!c.error && !k.error && k.data) {
      const fresh = { kids: k.data, classes: c.data ?? [] };
      cacheSet('kids.list', fresh);
      return fresh;
    }
  } catch { /* مفيش نت: نكمل بالكاش */ }
  return cacheGet('kids.list') ?? { kids: [], classes: [] };
}
