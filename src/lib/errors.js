// رسالة خطأ مفهومة من أخطاء الداتابيز/الدوال
export function friendlyError(e) {
  const m = e?.message ?? '';
  if (m.includes('event not allowed')) return 'الفعالية دي مش مسموحة ليك';
  if (m.includes('not your scan')) return 'ده مش تسجيلك';
  if (m.includes('event not found')) return 'الفعالية موقوفة';
  return m || 'حصلت مشكلة';
}
