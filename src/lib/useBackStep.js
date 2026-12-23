import { useEffect, useRef } from 'react';

// زرار الرجوع في الموبايل (أو سحب الشاشة من الشمال لليمين) بيرجّع خطوة جوه التطبيق
// بدل ما يقفل الأبلكيشن. كل تغيير في القسم أو التاب أو فتح مخدوم بيتسجّل في تاريخ المتصفح.
export function useBackStep(key, value, setValue) {
  const last = useRef(value);

  // أول مرة: لو الصفحة اتعملها ريفريش، نرجّع القيمة اللي كانت محفوظة في التاريخ (من غير ما نزوّد التاريخ).
  // ولو مفيش قيمة محفوظة، نسجّل القيمة الحالية.
  useEffect(() => {
    try {
      const st = history.state ?? {};
      if (key in st) {
        last.current = st[key];
        if (st[key] !== value) setValue(st[key]);
      } else {
        history.replaceState({ ...st, [key]: value }, '');
      }
    } catch { /* مفيش تاريخ، عادي */ }

    function onPop(e) {
      const st = e.state;
      if (!st || !(key in st)) return;
      last.current = st[key];
      setValue(st[key]);
    }
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // تغيير من المستخدم: نزوّد خطوة في التاريخ عشان الرجوع يرجعه
  useEffect(() => {
    if (last.current === value) return;
    last.current = value;
    try {
      history.pushState({ ...(history.state ?? {}), [key]: value }, '');
    } catch { /* مفيش تاريخ، عادي */ }
  }, [value]);
}
