import { createContext, useContext, useState } from 'react';

// قسم إعدادات قابل للفتح والقفل. المحتوى بيفضل متركّب (hidden) عشان الفورمات ما تتمسحش لما تقفله.
// القسم الرئيسي (main) غير القسم الفرعي (sub) في الحجم والخط، عشان العين تفرق بينهم.
// جوه SettingsAccordion: فتح قسم بيقفل اللي قبله (قسم واحد مفتوح في المرة).

const AccordionContext = createContext(null);

export function SettingsAccordion({ defaultOpen = null, level = 'main', children }) {
  const [openKey, setOpenKey] = useState(defaultOpen);
  return (
    <AccordionContext.Provider value={{ openKey, setOpenKey, level }}>
      {children}
    </AccordionContext.Provider>
  );
}

export default function SettingsGroup({ title, id, defaultOpen = false, children }) {
  const key = id ?? title;
  const accordion = useContext(AccordionContext);
  const [localOpen, setLocalOpen] = useState(defaultOpen);
  const open = accordion ? accordion.openKey === key : localOpen;
  const sub = accordion?.level === 'sub';

  function toggle() {
    if (accordion) accordion.setOpenKey(open ? null : key);
    else setLocalOpen((v) => !v);
  }

  return (
    <section className={`border border-[#e9cfa3] bg-white ${sub ? 'rounded-xl' : 'rounded-2xl'}`}>
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        className={`flex w-full items-center justify-between gap-3 text-start ${
          sub ? 'rounded-xl px-3 py-2' : 'rounded-2xl px-4 py-2.5'
        }`}
      >
        <span className={sub ? 'text-sm font-bold text-[#684a2c]' : 'text-base font-black text-[#1d2f52]'}>{title}</span>
        <span
          aria-hidden="true"
          className={`text-[#806039] transition-transform ${sub ? 'text-sm' : 'text-base'} ${open ? 'rotate-180' : ''}`}
        >
          ⌄
        </span>
      </button>
      <div hidden={!open} className={`space-y-3 border-t border-[#e9cfa3] ${sub ? 'p-3' : 'p-3'}`}>
        {children}
      </div>
    </section>
  );
}
