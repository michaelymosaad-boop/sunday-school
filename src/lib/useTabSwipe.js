import { useEffect, useRef } from 'react';

// سحب الشاشة بالإصبع بين التابات: بيتنقل للتاب اللي بعده/اللي قبله حسب الترتيب الظاهر.
// من الشمال لليمين = التالي، من اليمين لليمين = السابق. بيقف عند أول وآخر تاب.
// بيتجاهل السحب لو بدأ على حقل كتابة، أو جدول بيتحرك أفقياً، أو نافذة مفتوحة.

function isBlocked(el) {
  for (let n = el; n && n !== document.body; n = n.parentElement) {
    if (n.matches?.('input,textarea,select,[contenteditable="true"],[role="slider"]')) return true;
    if (n.scrollWidth > n.clientWidth + 2) {
      const ox = getComputedStyle(n).overflowX;
      if (ox === 'auto' || ox === 'scroll') return true;
    }
  }
  return [...document.querySelectorAll('[role="dialog"]')].some((d) => d.getClientRects().length > 0);
}

export function useTabSwipe(keys, active, onChange) {
  const latest = useRef({ keys, active, onChange });
  latest.current = { keys, active, onChange };

  useEffect(() => {
    let sx = 0;
    let sy = 0;
    let st = 0;
    let tracking = false;

    const onStart = (e) => {
      if (e.touches.length !== 1 || isBlocked(e.target)) {
        tracking = false;
        return;
      }
      tracking = true;
      sx = e.touches[0].clientX;
      sy = e.touches[0].clientY;
      st = Date.now();
    };

    const onEnd = (e) => {
      if (!tracking) return;
      tracking = false;
      const t = e.changedTouches[0];
      const dx = t.clientX - sx;
      const dy = t.clientY - sy;
      // سحبة سريعة وأفقية بوضوح بس
      if (Date.now() - st > 700 || Math.abs(dx) < 70 || Math.abs(dx) < 1.5 * Math.abs(dy)) return;
      const { keys: list, active: cur, onChange: go } = latest.current;
      const i = list.indexOf(cur);
      if (i < 0) return;
      const j = dx > 0 ? i + 1 : i - 1;
      if (j < 0 || j >= list.length) return;
      go(list[j]);
    };

    window.addEventListener('touchstart', onStart, { passive: true });
    window.addEventListener('touchend', onEnd, { passive: true });
    return () => {
      window.removeEventListener('touchstart', onStart);
      window.removeEventListener('touchend', onEnd);
    };
  }, []);
}
