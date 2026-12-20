import { useEntryTexts } from './ChurchBranding.jsx';
import { styleOf } from '../lib/entryTexts.js';

// الفوتر الموحّد لكل شاشات اليوزر (أدمن وخادم ومخدوم): النص والخط من إعدادات الهوية
export default function AppFooter() {
  const T = useEntryTexts();
  return (
    <footer className="no-print mt-auto border-t border-[#f7dda6]/15 py-3 text-center text-[#f7dda6]">
      <div className="mx-auto max-w-4xl space-y-1.5 px-4">
        <p className="text-[10px] font-medium tracking-wide" style={styleOf(T._style, 'footer_text')}>{T.footer_text}</p>
        <p className="text-[10px] font-normal text-[#f7dda6]/75">&copy; 2026 جميع الحقوق محفوظة</p>
      </div>
    </footer>
  );
}
