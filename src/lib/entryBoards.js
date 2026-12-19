// بوردات شاشة الدخول (آية اليوم فوق، والإعلانات تحت): الافتراضي + تنسيق كل نص
export const FONT_CHOICES = [
  { value: 'Cairo', label: 'Cairo' },
  { value: 'Amiri', label: 'Amiri (أميري)' },
  { value: 'Aref Ruqaa', label: 'Aref Ruqaa (عارف رقعة)' },
  { value: 'Tajawal', label: 'Tajawal (تجوال)' },
];
export const ALIGN_CHOICES = [
  { value: 'right', label: 'يمين' },
  { value: 'center', label: 'وسط' },
  { value: 'left', label: 'شمال' },
];
export const ICON_CHOICES = [
  { value: '', label: 'بدون' },
  { value: '🔔', label: '🔔 جرس' },
  { value: '📢', label: '📢 ميكروفون' },
  { value: '🚌', label: '🚌 باص' },
  { value: '✨', label: '✨ نجمة' },
  { value: '📖', label: '📖 كتاب مقدس' },
  { value: '✝️', label: '✝️ صليب' },
  { value: '🕯️', label: '🕯️ شمعة' },
];
export const MAX_ANN_LINES = 3;

export const DEFAULT_BOARDS = {
  verse: {
    header: 'آية اليوم',
    fallbackText: '«أَمَّا أَنَا وَبَيْتِي فَنَعْبُدُ الرَّبَّ» (يش ٢٤: ١٥)',
    header_style: { align: 'center', color: '#3B332C', font: 'Cairo', size: 100 },
    text_style: { align: 'center', color: '#2B2118', font: 'Cairo', size: 100 },
  },
  ann: {
    header: 'إعلانات وتنبيهات الخدمة',
    headerIcon: '🔔',
    lines: [
      { icon: '🚌', text: 'رحلة الخدمة الكبرى يوم الجمعة القادم - احجز مكانك مع خادم فصلك!' },
      { icon: '✨', text: 'مسابقة حفظ ألحان تسبحة كياك - الجوائز للأبطال يوم الأحد' },
    ],
    header_style: { align: 'center', color: '#3A2A1D', font: 'Cairo', size: 100 },
    line_style: { align: 'center', color: '#2F2822', font: 'Cairo', size: 100 },
  },
};

// الإعدادات المحفوظة بتتدمج على الافتراضي (أي خانة فاضية أو ناقصة بترجع للافتراضي)
export function mergeBoards(saved) {
  const s = saved && typeof saved === 'object' ? saved : {};
  const v = s.verse && typeof s.verse === 'object' ? s.verse : {};
  const a = s.ann && typeof s.ann === 'object' ? s.ann : {};
  const D = DEFAULT_BOARDS;
  const lines = Array.isArray(a.lines) ? a.lines.slice(0, MAX_ANN_LINES) : D.ann.lines;
  return {
    verse: {
      ...D.verse,
      ...v,
      header_style: { ...D.verse.header_style, ...(v.header_style || {}) },
      text_style: { ...D.verse.text_style, ...(v.text_style || {}) },
    },
    ann: {
      ...D.ann,
      ...a,
      lines,
      header_style: { ...D.ann.header_style, ...(a.header_style || {}) },
      line_style: { ...D.ann.line_style, ...(a.line_style || {}) },
    },
  };
}

// ستايل النص للشاشة: base = الحجم الأصلي بـ cqw، والإعداد بيتحسب كنسبة منه (100 = الأصلي)
export function boardTextStyle(st, base) {
  return {
    textAlign: st.align,
    color: st.color,
    fontFamily: `'${st.font}', 'Cairo', system-ui, sans-serif`,
    fontSize: `${((base * (st.size || 100)) / 100).toFixed(2)}cqw`,
  };
}
