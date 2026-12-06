import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase.js';

// بتجيب هوية الكنيسة (الاسم، اسم الخدمة، الشعار) وتعرضها بس في الأماكن
// اللي الأدمن فعّلها من شاشة الإعدادات (theme.showOn: ['login','board']).
// لو الأدمن مفعّلش حاجة، أو لسه معملش إعدادات، مفيش حاجة تتعرض (fallback بيتحط من الشاشة نفسها).
export default function ChurchBranding({ slot, fallback = null, className = '', tone = 'light-bg' }) {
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
      {settings.logo_url && !logoFailed && (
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
