import { useLayoutEffect, useRef, useState } from 'react';

// نص بيتقص على آخر كلمة تتسع في المساحة، وبعدها "…". بيتحسب على الشاشة الفعلية فبيتعدّل مع أي مقاس
export default function FitText({ text, className = '', style }) {
  const ref = useRef(null);
  const [shown, setShown] = useState(text);
  const styleKey = JSON.stringify(style ?? {});

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const words = String(text).split(/\s+/).filter(Boolean);

    // بنقيس نسخة مخفية بنفس الستايل والعرض، ونشوف هل المحتوى دخل في ارتفاع المساحة
    const fits = (candidate) => {
      const m = el.cloneNode(false);
      m.removeAttribute('id');
      m.textContent = candidate;
      m.style.visibility = 'hidden';
      m.style.height = 'auto';
      m.style.bottom = 'auto';
      el.parentElement.appendChild(m);
      const ok = m.scrollHeight <= el.clientHeight + 1;
      m.remove();
      return ok;
    };

    const run = () => {
      if (fits(text)) return setShown(text);
      // binary search على عدد الكلمات اللي تتسع مع "…"
      let lo = 0;
      let hi = words.length - 1;
      while (lo < hi) {
        const mid = Math.ceil((lo + hi) / 2);
        if (fits(`${words.slice(0, mid).join(' ')}…`)) lo = mid;
        else hi = mid - 1;
      }
      setShown(lo > 0 ? `${words.slice(0, lo).join(' ')}…` : '…');
    };

    run();
    const ro = new ResizeObserver(run);
    ro.observe(el);
    document.fonts?.ready?.then(run);
    return () => ro.disconnect();
  }, [text, styleKey]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <p ref={ref} className={className} style={style}>
      {shown}
    </p>
  );
}
