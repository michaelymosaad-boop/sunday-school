// ترحيب موحّد للأدمن والخادم والمخدوم: الكلام من اليمين، وصورة الولد على الشمال
export default function WelcomeBand({ label, name, bell }) {
  // اسم ثنائي بس: أول اسمين
  const parts = (name || '').trim().split(/\s+/);
  const first = parts[0] || '';
  const rest = parts[1] || '';
  return (
    <div className="flex min-w-0 flex-1 items-center justify-between gap-3">
      <div className="min-w-0 flex-1 text-start" style={{ containerType: 'inline-size' }}>
        <p className="text-sm font-semibold text-[#f7dda6]">{label}</p>
        <p className="text-sm font-bold text-[#fff8e4]">أهلاً بيك في خدمة مدارس الأحد</p>
        {/* اسم ثنائي في سطر واحد، والخط بيصغر تلقائياً على قد عرض المساحة */}
        <h1
          className="whitespace-nowrap font-black leading-tight text-white"
          style={{ fontSize: 'min(10cqi, 1.9rem)' }}
        >
          أهلاً {first}{rest ? ` ${rest}` : ''}
        </h1>
      </div>
      {bell && <div className="relative -left-[1mm] -top-[2mm] flex shrink-0 self-start pt-1">{bell}</div>}
      <div className="relative grid h-[4.5rem] w-[4.5rem] shrink-0 place-items-center rounded-full border-2 border-[#e9cfa3] bg-white shadow-lg sm:h-24 sm:w-24">
        <img src="/entry/david.png" alt="" aria-hidden="true" className="pointer-events-none absolute bottom-0 h-[150%] w-auto max-w-none object-contain" style={{ transform: 'scaleX(-1)' }} />
      </div>
    </div>
  );
}
