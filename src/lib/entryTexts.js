// نصوص شاشة الدخول: الأدمن يعدّلها من الإعدادات (الهوية > نصوص شاشة الدخول).
// القيم الافتراضية هنا، ولو الأدمن ما عدّلش حاجة بتتعرض الافتراضية.
// بتتحفظ في church_settings.theme.texts (نفس الـ JSON بتاع الهوية، من غير migration).
// سطر الرسالة الترحيبية وسطر النقاط والفعاليات بياخدوا حجم وخط سطر 'أدخل كود الدخول' (kid_code_label)
// الحجم والخط لكل نص بيتحفظوا في church_settings.theme.textStyles: { key: { size: px, font: 'system'|'serif' } }

export const ENTRY_TEXT_GROUPS = [
  {
    title: 'شاشة الكود (الأطفال)',
    items: [
      { key: 'kid_app_title', label: 'اسم التطبيق فوق الكارت', def: 'أبطال مدارس الأحد' },
      { key: 'kid_title', label: 'العنوان الرئيسي', def: 'أهلاً بك يا تشامبيون' },
      { key: 'kid_points_label', label: 'سطر النقاط (بياخد حجم وخط سطر الكود)', def: 'نقاطي لحضور فعاليات الخدمة:', noStyle: true },
      { key: 'kid_points_list', label: 'الفعاليات تحت سطر النقاط (بياخد حجم وخط سطر الكود)', def: 'قداس ومدارس الاحد والتسبحة', noStyle: true },
      { key: 'kid_code_label', label: 'تعليمات إدخال الكود', def: 'أدخل كود الدخول الخاص بك المسجل على ID' },
      { key: 'kid_code_placeholder', label: 'كلام جوه خانة الكود', def: 'اكتب الكود' },
      { key: 'kid_qr_button', label: 'زرار الدخول بالـ QR', def: 'دخول بالكود السريع (QR)' },
    ],
  },
  {
    title: 'الفوتر',
    items: [
      { key: 'footer_text', label: 'نص الفوتر', def: 'أسرة التربية الكنسية - جميع الحقوق محفوظة' },
      { key: 'staff_open_button', label: 'زرار دخول الخدام والأدمن', def: 'دخول الخدام والأدمن' },
    ],
  },
  {
    title: 'شاشة دخول الخدام والأدمن',
    items: [
      { key: 'staff_app_title', label: 'اسم التطبيق فوق', def: 'أبطال مدارس الأحد' },
      { key: 'staff_title', label: 'عنوان الكارت', def: 'دخول الخدام والأدمن' },
      { key: 'staff_fingerprint', label: 'زرار البصمة', def: 'دخول بالبصمة' },
      { key: 'staff_user_placeholder', label: 'خانة الاسم/البريد', def: 'الاسم (للخدام) أو البريد (للأدمن)' },
      { key: 'staff_password_placeholder', label: 'خانة كلمة السر', def: 'كلمة السر' },
    ],
  },
];

export const DEFAULT_ENTRY_TEXTS = Object.fromEntries(
  ENTRY_TEXT_GROUPS.flatMap((g) => g.items.map((i) => [i.key, i.def]))
);

// بيدمج اللي الأدمن حفظه مع الافتراضي: أي نص فاضي بيرجع للافتراضي
export function mergeEntryTexts(saved) {
  const out = { ...DEFAULT_ENTRY_TEXTS };
  if (saved && typeof saved === 'object') {
    for (const k of Object.keys(DEFAULT_ENTRY_TEXTS)) {
      if (typeof saved[k] === 'string' && saved[k].trim()) out[k] = saved[k];
    }
  }
  return out;
}

// الأنماط المحفوظة لكل نص (حجم بالبيكسل وخط). الفاضي = الشكل الأصلي
export function mergeEntryStyles(saved) {
  const out = {};
  if (saved && typeof saved === 'object') {
    for (const k of Object.keys(saved)) {
      const v = saved[k];
      if (v && typeof v === 'object') out[k] = v;
    }
  }
  return out;
}

export const FONT_OPTIONS = [
  { value: '', label: 'الخط الأساسي للتطبيق' },
  { value: 'system', label: 'خط بسيط (النظام)' },
  { value: 'serif', label: 'خط بأطراف (سيريف)' },
];

const FONT_FAMILY = {
  system: 'system-ui,sans-serif',
  serif: "Georgia,'Times New Roman',serif",
};

// بيرجع style جاهز للعنصر: بيحط بس اللي اتحدد، والباقي بيفضل زي ما هو
export function styleOf(styles, key) {
  const v = styles?.[key];
  if (!v) return {};
  const out = {};
  if (typeof v.size === 'number' && v.size > 0) out.fontSize = `${v.size}px`;
  if (v.font && FONT_FAMILY[v.font]) out.fontFamily = FONT_FAMILY[v.font];
  return out;
}
