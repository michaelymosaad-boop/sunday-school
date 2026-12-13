import { useMemo, useState } from 'react';

// قايمة اختيار موحدة لكل الشاشات: بحث بسيط، واختار الكل / امسح الكل، وصفوف صغيرة.
// items: [{ id, label, sub? }]   selected: Set من الـ id   onChange(Set جديدة)
export default function CheckList({
  items,
  selected,
  onChange,
  placeholder = 'ابحث بالاسم',
  emptyText = 'مفيش نتايج',
  maxHeight = 'max-h-64',
  accent = 'accent-brand-700',
}) {
  const [query, setQuery] = useState('');

  const shown = useMemo(() => {
    const q = query.trim();
    return q ? items.filter((it) => (it.label ?? '').includes(q)) : items;
  }, [items, query]);

  const allShownOn = shown.length > 0 && shown.every((it) => selected.has(it.id));

  function toggle(id) {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onChange(next);
  }

  // بيختار اللي ظاهر دلوقتي (لو فيه بحث، بيختار نتايج البحث بس)
  function selectShown() {
    const next = new Set(selected);
    shown.forEach((it) => next.add(it.id));
    onChange(next);
  }

  function clearAll() {
    onChange(new Set());
  }

  return (
    <div className="flex flex-col gap-2">
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={placeholder}
        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm outline-none focus:border-brand-500"
      />

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-slate-500">متختار {selected.size} من {items.length}</span>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={selectShown}
            disabled={shown.length === 0 || allShownOn}
            className="rounded-lg bg-slate-100 px-2.5 py-1 font-bold text-slate-700 disabled:opacity-40"
          >
            {query ? 'اختار كل النتايج' : 'اختار الكل'}
          </button>
          <button
            type="button"
            onClick={clearAll}
            disabled={selected.size === 0}
            className="rounded-lg bg-slate-100 px-2.5 py-1 font-bold text-red-600 disabled:opacity-40"
          >
            امسح الكل
          </button>
        </div>
      </div>

      <ul className={`${maxHeight} grid gap-1 overflow-y-auto pe-1 sm:grid-cols-2`}>
        {shown.map((it) => (
          <li key={it.id}>
            <label className="flex cursor-pointer items-center gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5 text-sm">
              <input
                type="checkbox"
                className={`h-4 w-4 shrink-0 rounded ${accent}`}
                checked={selected.has(it.id)}
                onChange={() => toggle(it.id)}
              />
              <span className="min-w-0 flex-1 font-semibold leading-snug text-slate-700">{it.label}</span>
              {it.sub && <span className="shrink-0 text-xs text-slate-400">{it.sub}</span>}
            </label>
          </li>
        ))}
      </ul>
      {shown.length === 0 && <p className="py-3 text-center text-sm text-slate-500">{emptyText}</p>}
    </div>
  );
}
