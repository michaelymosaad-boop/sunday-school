import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase.js';

// بتجيب هوية الكنيسة (الاسم، اسم الخدمة، الشعار) وتعرضها بس في الأماكن
// اللي الأدمن فعّلها من شاشة الإعدادات (theme.showOn: ['login','board']).
// لو الأدمن مفعّلش حاجة، أو لسه معملش إعدادات، مفيش حاجة تتعرض (fallback بيتحط من الشاشة نفسها).
export default function ChurchBranding({ slot, fallback = null, className = '', tone = 'light-bg', hideLogo = false }) {
  const [settings, setSettings] = useState(undefined); // undefined = لسه بيحمّل
  const [logoFailed, setLogoFailed] = useState(false);
  const dark = tone === 'dark-bg'; // الخلفية غامقة: ألوان الكلام فاتحة

  useEffect(() => {
    let active = true;
    supabase
      .from('church_settings')
      .select('church_name,service_name,logo_url,theme')
      .eq('id', 1)
      .maybeSingle()
      .then(({ data }) => {
        if (active) setSettings(data ?? null);
      });
    return () => {
      active = false;
    };
  }, []);

  if (settings === undefined) return null; // لسه بيحمّل — من غير وميض
  const showOn = Array.isArray(settings?.theme?.showOn) ? settings.theme.showOn : [];
  if (!showOn.includes(slot) || (!settings.church_name && !settings.logo_url)) {
    return fallback;
  }

  return (
    <div className={`flex flex-col items-center gap-1.5 ${className}`}>
      {settings.logo_url && !logoFailed && !hideLogo && (
        <img
          src={settings.logo_url}
          alt={settings.church_name || 'شعار الكنيسة'}
          onError={() => setLogoFailed(true)}
          className="h-16 w-16 rounded-full object-cover shadow"
        />
      )}
      {settings.church_name && (
        <h1 className={`text-xl font-extrabold ${dark ? 'text-[#d4af37]' : 'text-brand-900'}`}>{settings.church_name}</h1>
      )}
      {settings.service_name && (
        <p className={`text-sm font-semibold ${dark ? 'text-white/70' : 'text-slate-500'}`}>{settings.service_name}</p>
      )}
    </div>
  );
}

// قراءة الهوية للأماكن اللي بتعرض اللوجو في مكان منفصل (زي شاشة الدخول)
function useBranding(slot) {
  const [data, setData] = useState(null);
  useEffect(() => {
    let active = true;
    supabase
      .from('church_settings')
      .select('church_name,service_name,logo_url,service_logo_url,theme')
      .eq('id', 1)
      .maybeSingle()
      .then(({ data: row }) => {
        if (active) setData(row ?? null);
      });
    return () => {
      active = false;
    };
  }, []);
  const showOn = Array.isArray(data?.theme?.showOn) ? data.theme.showOn : [];
  return data && showOn.includes(slot) ? data : null;
}

// لوجو الخدمة صغير فوق على الشمال
export function ServiceLogoCorner({ slot }) {
  const s = useBranding(slot);
  if (!s?.service_logo_url) return null;
  return (
    <img
      src={s.service_logo_url}
      alt={s.service_name || 'شعار الخدمة'}
      className="absolute end-4 top-4 h-12 w-12 rounded-full object-cover ring-2 ring-[#d4af37]/60"
    />
  );
}

// لوجو الكنيسة خلفية باهتة ورا الكارت
export function ChurchLogoBackdrop({ slot }) {
  const s = useBranding(slot);
  if (!s?.logo_url) return null;
  return (
    <div className="pointer-events-none absolute inset-0 grid place-items-center overflow-hidden">
      <img src={s.logo_url} alt="" className="w-[90vw] max-w-lg select-none rounded-full opacity-[0.22]" />
    </div>
  );
}
