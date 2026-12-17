// ترحيب موحّد للأدمن والخادم والمخدوم: الكلام من اليمين، وصورة الولد على الشمال
export default function WelcomeBand({ label, name }) {
  // الاسم على سطرين: أول كلمة لوحدها مع "أهلاً"، والباقي في سطر تاني
  const parts = (name || '').trim().split(/\s+/);
  const first = parts[0] || '';
  const rest = parts.slice(1).join(' ');
  return (
    <div className="flex min-w-0 flex-1 items-center justify-between gap-3">
      <div className="min-w-0 text-start">
        <p className="text-sm font-semibold text-[#f7dda6]">{label}</p>
        <p className="text-sm font-bold text-[#fff8e4]">أهلاً بيك في خدمة مدارس الأحد</p>
        <h1 className="flex flex-col text-2xl font-black leading-tight text-white sm:text-3xl">
          <span>أهلاً {first}</span>
          {rest && <span>{rest}</span>}
        </h1>
      </div>
      <div className="relative grid h-20 w-20 shrink-0 place-items-center rounded-full border-2 border-[#e9cfa3] bg-white shadow-lg sm:h-28 sm:w-28">
        <img src="/entry/david.png" alt="" aria-hidden="true" className="pointer-events-none absolute bottom-0 h-[150%] w-auto max-w-none object-contain" style={{ transform: 'scaleX(-1)' }} />
      </div>
    </div>
  );
}
