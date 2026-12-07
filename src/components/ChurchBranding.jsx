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

// قراءة الهوية لشاشة الدخول: undefined وهو بيحمّل، null لو الهوية مش مفعّلة هنا
function useBranding(slot) {
  const [data, setData] = useState(undefined);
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
  if (data === undefined) return undefined;
  const showOn = Array.isArray(data?.theme?.showOn) ? data.theme.showOn : [];
  return data && showOn.includes(slot) ? data : null;
}

const logoCls = 'h-10 w-10 shrink-0 rounded-full object-cover ring-1 ring-[#d4af37]/70';
const hideBroken = (e) => { e.currentTarget.style.display = 'none'; };

// عنوان شاشة الدخول: اسم الكنيسه، والكلمة الأخيرة في السطر التاني بين لوجو الكنيسة (يمين) ولوجو الخدمة (شمال)
export function EntryHeader({ slot, fallback = null }) {
  const s = useBranding(slot);
  if (s === undefined) return null;
  if (!s || (!s.church_name && !s.logo_url && !s.service_logo_url)) return fallback;

  const words = (s.church_name || '').trim().split(/\s+/).filter(Boolean);
  const last = words.length > 1 ? words.pop() : '';
  const head = words.join(' ') || s.church_name || '';

  return (
    <div className="flex flex-col items-center gap-2">
      {head && <h1 className="text-center text-xl font-extrabold leading-snug text-[#d4af37]">{head}</h1>}
      {(last || s.logo_url || s.service_logo_url) && (
        <div className="flex items-center justify-center gap-2">
          {s.logo_url && <img src={s.logo_url} alt={s.church_name || 'شعار الكنيسة'} className={logoCls} onError={hideBroken} />}
          {last ? <span className="text-xl font-extrabold text-[#d4af37]">{last}</span> : null}
          {s.service_logo_url && <img src={s.service_logo_url} alt={s.service_name || 'شعار الخدمة'} className={logoCls} onError={hideBroken} />}
        </div>
      )}
      {s.service_name && <p className="text-sm font-semibold text-white/70">{s.service_name}</p>}
    </div>
  );
}
