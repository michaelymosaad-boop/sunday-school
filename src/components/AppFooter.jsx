// الفوتر الموحّد لكل شاشات اليوزر (أدمن وخادم ومخدوم)
export default function AppFooter() {
  return (
    <footer className="no-print mt-auto border-t border-[#f7dda6]/15 py-3 text-center text-[#f7dda6]">
      <div className="mx-auto max-w-4xl space-y-1.5 px-4">
        <p className="text-sm font-medium tracking-wide">أسرة التربية الكنسية - خدمة ابتدائى بنين</p>
        <p className="text-xs font-normal text-[#f7dda6]/75">&copy; 2026 جميع الحقوق محفوظة</p>
      </div>
    </footer>
  );
}
