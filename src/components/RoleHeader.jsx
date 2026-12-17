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

export default function RoleHeader({ title, action }) {
  const branding = useBranding('login');
  return (
    <header className="no-print flex flex-col items-center gap-4 text-center">
      {action && <div className="flex w-full justify-end">{action}</div>}
      <div className="flex w-full items-center justify-between gap-3">
        <BrandLogo src={branding?.logo_url} alt={branding?.church_name || 'شعار الكنيسة'} />
        <div className="flex min-w-0 flex-1 flex-col items-center gap-1">
          <p className="text-sm font-black leading-snug text-[#f7dda6] sm:text-lg">{branding?.church_name || 'مدارس الأحد'}</p>
          {branding?.service_name && <p className="text-xs font-bold leading-snug text-[#fff8e4] sm:text-sm">{branding.service_name}</p>}
          <p className="text-lg font-black text-white sm:text-2xl">أبطال مدارس الأحد</p>
          <p className="admin-entry-script text-xl leading-none text-[#f7dda6] sm:text-3xl" dir="ltr">Sunday School Champions</p>
        </div>
        <BrandLogo src={branding?.service_logo_url} alt={branding?.service_name || 'شعار الخدمة'} />
      </div>
      {title && (
        <div className="flex w-full items-center justify-between gap-3 border-y border-[#e9cfa3]/40 py-3 text-right">
          <h1 className="text-xl font-black text-white sm:text-2xl">{title}</h1>
        </div>
      )}
    </header>
  );
}
