import { useState } from 'react';

// قسم إعدادات قابل للفتح والقفل. المحتوى بيفضل متركّب (hidden) عشان الفورمات ما تتمسحش لما تقفله.
export default function SettingsGroup({ title, defaultOpen = false, children }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="rounded-2xl border border-[#e9cfa3] bg-white">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-3 rounded-2xl px-4 py-3 text-start"
      >
        <span className="text-lg font-black text-[#1d2f52]">{title}</span>
        <span aria-hidden="true" className={`text-xl text-[#806039] transition-transform ${open ? 'rotate-180' : ''}`}>⌄</span>
      </button>
      <div hidden={!open} className="space-y-4 border-t border-[#e9cfa3] p-4">
        {children}
      </div>
    </section>
  );
}
