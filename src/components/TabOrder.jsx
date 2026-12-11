import { useState } from 'react';

// ترتيب التابات بيتخزن على الجهاز (localStorage). التابات الجديدة بتتضاف في الآخر.
function readOrder(storageKey, defaults) {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || 'null');
    if (!Array.isArray(saved)) return defaults;
    const valid = saved.filter((k) => defaults.includes(k));
    return [...valid, ...defaults.filter((k) => !valid.includes(k))];
  } catch {
    return defaults;
  }
}

export function useTabOrder(storageKey, tabs) {
  const defaults = tabs.map((t) => t.key);
  const [order, setOrderState] = useState(() => readOrder(storageKey, defaults));
  function setOrder(next) {
    setOrderState(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      // التخزين مش متاح في المتصفح ده، الترتيب هيفضل لحد ما تقفل الصفحة
    }
  }
  return [order, setOrder];
}

// التابات بالترتيب المحفوظ، عشان الـ nav يعرضها بيه
export function orderTabs(tabs, order) {
  return order.map((k) => tabs.find((t) => t.key === k)).filter(Boolean);
}

// واجهة الإعدادات: أسهم لفوق وتحت لكل تاب
export function TabOrderSettings({ storageKey, tabs }) {
  const [order, setOrder] = useTabOrder(storageKey, tabs);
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
      <p className="text-sm text-slate-600">رتّب التابات زي ما تحب. الترتيب بيتحفظ على الجهاز ده.</p>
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
