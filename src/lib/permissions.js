// صلاحيات الخدام الإضافية (مشتركة بين شاشة الخدام وشاشة الصلاحيات في الإعدادات)
export const PERM_LABEL = {
  adjust: 'تعديل النقط',
  attendance_edit: 'تعديل الحضور (نقل وتراجع وترتيب) زي الأدمن',
  edit_event: 'تعديل الفعاليات',
  reports: 'سحب بيانات المخدومين',
  past_scan: 'تسجيل حضور بعد انتهاء الفعالية',
  // صلاحيات أجزاء من شغل الأدمن (لسه متفعلتش: هتتفعل مع الشاشات وقاعدة البيانات)
  kids_manage: 'إدارة المخدومين والفصول (إضافة وتعديل وصور وفصول)',
  servants_add: 'عرض وإضافة الخدام',
  messages: 'إرسال الرسائل',
  settings_page: 'إعدادات الأدمن (البصمة، الآيات، ترتيب التابات، إعدادات المخدومين)',
};

// `live` = متفعلة على السيرفر دلوقتي
export const PERM_LIVE = {
  adjust: true, attendance_edit: true, edit_event: true, reports: true, past_scan: true,
  kids_manage: true, servants_add: true, messages: true, settings_page: true,
};

// إجراءات الفعاليات اللي الصلاحية بتغطيها (تعديل الفعاليات = واحدة أو أكتر منهم)
export const EVENT_ACTIONS = [
  { value: 'add', label: 'إضافة فعالية' },
  { value: 'edit', label: 'تعديل فعالية' },
  { value: 'delete', label: 'حذف فعالية' },
];

export const PERM_VALUES = [
  { value: 'none', label: 'ممنوع' },
  { value: 'direct', label: 'مباشرة' },
  { value: 'approve', label: 'بموافقة الأدمن' },
];

// الأدمن الأساسي (role = admin)
export const isPrimaryAdmin = (profile) => profile?.role === 'admin';
// الأدمن الأساسي أو خادم معاه صلاحية "أدمن" (بيتعامل كأدمن داخل البرنامج)
export const isAdminLike = (profile) => profile?.role === 'admin' || profile?.permissions?.admin === 'direct';
