import { useState } from 'react';
import { useBranding } from './ChurchBranding.jsx';

function BrandLogo({ src, alt }) {
  const [failed, setFailed] = useState(false);
  return (
    <div className="flex h-12 w-12 shrink-0 items-center justify-center sm:h-16 sm:w-16">
      {src && !failed && <img src={src} alt={alt} onError={() => setFailed(true)} className="h-full w-full rounded-full border-2 border-[#e9cfa3] bg-white object-cover shadow-lg" />}
    </div>
  );
}

// الهيدر الموحّد لكل شاشات اليوزر (أدمن وخادم ومخدوم)
// onSignOut: لو موجود بيظهر زرار خروج على اليمين جنب سطر "Sunday School Champions"
export default function RoleHeader({ title, onSignOut, endSlot }) {
  const branding = useBranding('login');
  return (
    <header className="no-print flex flex-col items-center gap-4 text-center">
      <div className="relative flex w-full items-center justify-between gap-3">
        <BrandLogo src={branding?.logo_url} alt={branding?.church_name || 'شعار الكنيسة'} />
        <div className="flex min-w-0 flex-1 flex-col items-center gap-1">
          <p className="text-sm font-black leading-snug text-[#f7dda6] sm:text-lg">{branding?.church_name || 'مدارس الأحد'}</p>
          {branding?.service_name && <p className="text-xs font-bold leading-snug text-[#fff8e4] sm:text-sm">{branding.service_name}</p>}
          <p className="text-lg font-black text-white sm:text-2xl">أبطال مدارس الأحد</p>
          <p className="admin-entry-script text-lg leading-none text-[#f7dda6] sm:text-3xl" dir="ltr">Sunday School Champions</p>
        </div>
        <BrandLogo src={branding?.service_logo_url} alt={branding?.service_name || 'شعار الخدمة'} />
        {onSignOut && (
          <button
            type="button"
            onClick={onSignOut}
            className="absolute bottom-0 right-0 rounded-lg border border-[#e9cfa3]/70 px-3 py-1 text-xs font-bold text-[#fff8e4] transition hover:bg-[#e9cfa3] hover:text-[#3b2412] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            خروج
          </button>
        )}
      </div>
      {title && (
        <div className="relative flex w-full items-center border-y border-[#e9cfa3]/40 py-3 text-right">
          {typeof title === 'string' ? <h1 className="text-xl font-black text-white sm:text-2xl">{title}</h1> : title}
          {endSlot && <div className="absolute left-4">{endSlot}</div>}
        </div>
      )}
    </header>
  );
}
