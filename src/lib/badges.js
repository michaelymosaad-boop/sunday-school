// تعريف أنواع الشارات — مصدر واحد للكارت (المخدوم) واللوحة (الأدمن)
export const BADGE_META = {
  gold:   { label: 'ذهبية',   emoji: '🥇', bg: 'bg-yellow-50', border: 'border-yellow-300', text: 'text-yellow-800' },
  silver: { label: 'فضية',    emoji: '🥈', bg: 'bg-slate-50',  border: 'border-slate-300',  text: 'text-slate-700' },
  bronze: { label: 'برونزية', emoji: '🥉', bg: 'bg-orange-50', border: 'border-orange-200', text: 'text-orange-800' },
};

export const BADGE_RANK = { gold: 1, silver: 2, bronze: 3 };

export const SOURCE_LABEL = {
  auto: 'مواظبة تلقائية',
  manual: 'يدوية',
  rule: 'قاعدة تلقائية',
};
