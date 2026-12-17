// ترحيب موحّد للأدمن والخادم والمخدوم: الكلام من اليمين، وصورة الولد على الشمال
export default function WelcomeBand({ label, name }) {
  return (
    <div className="flex min-w-0 flex-1 items-center justify-between gap-3">
      <div className="min-w-0 text-start">
        <p className="text-sm font-semibold text-[#f7dda6]">{label}</p>
        <p className="text-sm font-bold text-[#fff8e4]">أهلاً بيك في خدمة مدارس الأحد</p>
        <h1 className="truncate text-2xl font-black text-white sm:text-3xl">أهلاً {name}</h1>
      </div>
      <img src="/entry/david.png" alt="" aria-hidden="true" className="h-20 w-auto shrink-0 object-contain sm:h-28" />
    </div>
  );
}
