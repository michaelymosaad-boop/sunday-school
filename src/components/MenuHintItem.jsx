import { useState } from 'react';

// عنصر في قايمة + : بيفتح فقاعة شرح قصيرة (زي الكومنت) فيها زرار يفتح الأداة نفسها
export default function MenuHintItem({ label, hint, actionLabel = 'افتح', onOpen, icon = null }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="w-full">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-2 px-4 py-3 text-start font-semibold text-[#1d2f52] hover:bg-[#fff8e4]"
      >
        <span className="flex items-center gap-2">
          {icon}
          {label}
        </span>
        <span className="text-xs text-[#806039]" aria-hidden="true">{open ? '▲' : '▼'}</span>
      </button>

      {open && (
        <div role="note" className="relative mx-3 mb-3 rounded-xl border border-[#e9cfa3] bg-[#fffaf0] p-3 text-sm text-[#5b4422] shadow-sm">
          <span aria-hidden="true" className="absolute -top-1.5 start-6 h-3 w-3 rotate-45 border-s border-t border-[#e9cfa3] bg-[#fffaf0]" />
          <p className="leading-relaxed">{hint}</p>
          <button
            type="button"
            onClick={onOpen}
            className="mt-2 rounded-lg bg-[#684a2c] px-3 py-1.5 text-sm font-bold text-white"
          >
            {actionLabel}
          </button>
        </div>
      )}
    </div>
  );
}

export function CameraIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
      <circle cx="12" cy="13" r="3.5" />
    </svg>
  );
}
