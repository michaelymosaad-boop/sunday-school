import { createContext, useContext, useState } from 'react';

// قسم إعدادات قابل للفتح والقفل. المحتوى بيفضل متركّب (hidden) عشان الفورمات ما تتمسحش لما تقفله.
// لو القسم جوه SettingsAccordion، فتح قسم بيقفل اللي قبله (قسم واحد مفتوح في المرة).

const AccordionContext = createContext(null);

export function SettingsAccordion({ defaultOpen = null, children }) {
  const [openKey, setOpenKey] = useState(defaultOpen);
  return <AccordionContext.Provider value={{ openKey, setOpenKey }}>{children}</AccordionContext.Provider>;
}

export default function SettingsGroup({ title, id, defaultOpen = false, children }) {
  const key = id ?? title;
  const accordion = useContext(AccordionContext);
  const [localOpen, setLocalOpen] = useState(defaultOpen);
  const open = accordion ? accordion.openKey === key : localOpen;

  function toggle() {
    if (accordion) accordion.setOpenKey(open ? null : key);
    else setLocalOpen((v) => !v);
  }

  return (
    <section className="rounded-2xl border border-[#e9cfa3] bg-white">
      <button
        type="button"
        onClick={toggle}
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
