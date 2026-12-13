import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase.js';

// ترتيب التابات بيتحفظ على الحساب (profiles.tab_order) عشان يبقى هو نفسه على أي جهاز.
// الحفظ بيتم بالـ RPC set_my_tab_order، والتابات الجديدة بتتضاف في الآخر.
function normalize(saved, defaults) {
  if (!Array.isArray(saved)) return defaults;
  const valid = saved.filter((k) => defaults.includes(k));
  return [...valid, ...defaults.filter((k) => !valid.includes(k))];
}

export function useTabOrder(area, tabs, saved) {
  const defaults = tabs.map((t) => t.key);
  const savedKey = JSON.stringify(saved ?? null);
  const [order, setOrderState] = useState(() => normalize(saved, defaults));

  // لو البروفايل اتحدّث (مثلاً بعد التحميل)، نطابق الترتيب
  useEffect(() => {
    setOrderState(normalize(JSON.parse(savedKey), defaults));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedKey]);

  function setOrder(next) {
    setOrderState(next);
    supabase.rpc('set_my_tab_order', { p_area: area, p_order: next }).then(({ error }) => {
      if (error) console.warn('ترتيب التابات ما اتحفظش:', error.message);
    });
  }

  return [order, setOrder];
}

// التابات بالترتيب المحفوظ، عشان الـ nav يعرضها بيه
export function orderTabs(tabs, order) {
  return order.map((k) => tabs.find((t) => t.key === k)).filter(Boolean);
}

// واجهة الإعدادات: أسهم لفوق وتحت لكل تاب (الترتيب بيجي من الصفحة الأم)
export function TabOrderSettings({ tabs, order, setOrder }) {
  const list = orderTabs(tabs, order);

  function move(i, dir) {
    const j = i + dir;
    if (j < 0 || j >= order.length) return;
    const next = [...order];
    [next[i], next[j]] = [next[j], next[i]];
    setOrder(next);
  }

  const arrowBtn = 'grid h-9 w-9 place-items-center rounded-lg border border-[#e9cfa3] bg-white text-[#684a2c] disabled:opacity-30';

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-slate-600">رتّب التابات زي ما تحب. الترتيب بيتحفظ على حسابك، ويفضل معاك على أي جهاز.</p>
      <ol className="flex flex-col gap-2">
        {list.map((t, i) => (
          <li key={t.key} className="flex items-center justify-between gap-2 rounded-xl border border-[#e9cfa3] bg-white px-3 py-2">
            <span className="font-semibold text-[#1d2f52]">{i + 1}. {t.label}</span>
            <span className="flex gap-1">
              <button type="button" aria-label="طلّع لفوق" className={arrowBtn} disabled={i === 0} onClick={() => move(i, -1)}>▲</button>
              <button type="button" aria-label="نزّل لتحت" className={arrowBtn} disabled={i === list.length - 1} onClick={() => move(i, 1)}>▼</button>
            </span>
          </li>
        ))}
      </ol>
      <button
        type="button"
        onClick={() => setOrder(tabs.map((t) => t.key))}
        className="self-start rounded-lg border border-[#cfa878] bg-white px-3 py-1.5 text-sm font-bold text-[#684a2c]"
      >
        رجّع الترتيب الأصلي
      </button>
    </div>
  );
}
