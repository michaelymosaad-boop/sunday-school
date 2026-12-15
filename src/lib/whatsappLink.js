// لينك واتساب بيفتح التطبيق المختار (عادي أو للأعمال) برسالة جاهزة
// على أندرويد بنستخدم intent عشان نحدد الـ package، وعلى آيفون scheme مختلف لكل تطبيق

export const WA_APPS = {
  normal: { label: 'واتساب عادي', android: 'com.whatsapp', ios: 'whatsapp' },
  business: { label: 'واتساب للأعمال', android: 'com.whatsapp.w4b', ios: 'whatsapp-business' },
};

const APP_STORAGE_KEY = 'ss_wa_app';

export function getPreferredWaApp() {
  try {
    const v = localStorage.getItem(APP_STORAGE_KEY);
    return v === 'business' ? 'business' : 'normal';
  } catch {
    return 'normal';
  }
}

export function setPreferredWaApp(app) {
  try {
    localStorage.setItem(APP_STORAGE_KEY, app);
  } catch {
    // الجهاز مش مسموح له بالتخزين: الاختيار هيفضل لحد ما الصفحة تتقفل
  }
}

export function buildWhatsAppLink(phone, text, app = 'normal') {
  const cfg = WA_APPS[app] ?? WA_APPS.normal;
  const encodedText = encodeURIComponent(text);
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  if (/android/i.test(ua)) {
    return `intent://send?phone=${phone}&text=${encodedText}#Intent;scheme=whatsapp;package=${cfg.android};end`;
  }
  if (/iphone|ipad|ipod/i.test(ua)) {
    return `${cfg.ios}://send?phone=${phone}&text=${encodedText}`;
  }
  return `https://wa.me/${phone}?text=${encodedText}`;
}
