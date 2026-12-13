import { useEffect, useRef, useState } from 'react';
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

// واجهة الإعدادات: بنسحب الصف من مقبض الشرطتين اللي على اليمين (شغال باللمس والماوس)
export function TabOrderSettings({ tabs, order, setOrder }) {
  const list = orderTabs(tabs, order);
  const rowRefs = useRef([]);
  const drag = useRef(null); // { from, over, rects, startY, step }
  const [view, setView] = useState(null); // اللي بيتعرض وقت السحب: { from, over, dy, step }

  function onPointerDown(e, i) {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const rects = rowRefs.current.map((el) => el.getBoundingClientRect());
    const step = rects[i].height + 8; // ارتفاع الصف + المسافة بين الصفوف
    drag.current = { from: i, over: i, rects, startY: e.clientY, step };
    setView({ from: i, over: i, dy: 0, step });
  }

  function onPointerMove(e) {
    const d = drag.current;
    if (!d) return;
    const y = e.clientY;
    // أول صف نص مركزه تحت الكرسور هو مكان الإسقاط
    let over = d.rects.findIndex((r) => y < r.top + r.height / 2);
    if (over === -1) over = d.rects.length - 1;
    d.over = over;
    setView({ from: d.from, over, dy: y - d.startY, step: d.step });
  }

  function onPointerUp() {
    const d = drag.current;
    drag.current = null;
    setView(null);
    if (!d || d.over === d.from) return;
    const next = [...order];
    const [item] = next.splice(d.from, 1);
    next.splice(d.over, 0, item);
    setOrder(next);
  }

  // الصفوف التانية بتتحرك عشان تفسح مكان للصف اللي بيتسحب
  function shiftFor(i) {
    if (!view) return 0;
    const { from, over, dy, step } = view;
    if (i === from) return dy;
    if (from < over && i > from && i <= over) return -step;
    if (from > over && i < from && i >= over) return step;
    return 0;
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs leading-relaxed text-slate-600">اسحب الشرطتين اللي على اليمين عشان تغيّر الترتيب. الترتيب بيتحفظ على حسابك، ويفضل معاك على أي جهاز.</p>
      <ol className="flex flex-col gap-1.5">
        {list.map((t, i) => {
          const dragging = view?.from === i;
          return (
            <li
              key={t.key}
              ref={(el) => { rowRefs.current[i] = el; }}
              style={{
                transform: `translateY(${shiftFor(i)}px)`,
                transition: dragging ? 'none' : 'transform 150ms ease',
                position: 'relative',
                zIndex: dragging ? 10 : 0,
              }}
              className={`flex items-center gap-2.5 rounded-xl border border-[#e9cfa3] bg-white px-2.5 py-1.5 ${dragging ? 'shadow-lg ring-2 ring-[#cfa878]' : ''}`}
            >
              <button
                type="button"
                aria-label={`اسحب ${t.label} لتغيير مكانه`}
                onPointerDown={(e) => onPointerDown(e, i)}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onPointerCancel={onPointerUp}
                style={{ touchAction: 'none' }}
                className="grid h-8 w-8 shrink-0 cursor-grab select-none place-items-center rounded-lg border border-[#e9cfa3] bg-white text-[#684a2c] active:cursor-grabbing"
              >
                <span className="flex flex-col gap-1.5" aria-hidden="true">
                  <span className="block h-0.5 w-4 rounded bg-current" />
                  <span className="block h-0.5 w-4 rounded bg-current" />
                </span>
              </button>
              <span className="min-w-0 flex-1 text-sm font-semibold text-[#1d2f52]">{i + 1}. {t.label}</span>
            </li>
          );
        })}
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
