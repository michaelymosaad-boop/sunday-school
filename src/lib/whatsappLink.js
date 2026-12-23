// لينك واتساب برسالة جاهزة.
// على أندرويد: intent من غير package، فالموبايل بيفتح قايمة التطبيقات اللي بتفتح واتساب
// (عادي أو للأعمال) ويختار اليوزر. على آيفون والكمبيوتر: wa.me.

export function buildWhatsAppLink(phone, text) {
  const encodedText = encodeURIComponent(text);
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  if (/android/i.test(ua)) {
    return `intent://send?phone=${phone}&text=${encodedText}#Intent;scheme=whatsapp;end`;
  }
  return `https://wa.me/${phone}?text=${encodedText}`;
}
