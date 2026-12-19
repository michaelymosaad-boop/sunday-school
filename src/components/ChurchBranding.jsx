import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { mergeEntryTexts, mergeEntryStyles } from '../lib/entryTexts.js';
import { todayKeyCairo } from '../lib/dailyVerses.js';
import { mergeBoards } from '../lib/entryBoards.js';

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
export function useBranding(slot) {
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

const hideBroken = (e) => { e.currentTarget.style.display = 'none'; };

// اسم الكنيسة والخدمة فوق الكارت (من غير لوجوهات)
export function EntryHeader({ slot, fallback = null }) {
  const s = useBranding(slot);
  if (s === undefined) return null;
  if (!s || !s.church_name) return fallback;
  return (
    <div className="flex flex-col items-center gap-1 text-center">
      <h1 className="text-sm font-black leading-snug tracking-wide text-amber-200 drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)]">{s.church_name}</h1>
      {s.service_name && <p className="text-xs font-bold text-stone-100 drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)]">{s.service_name}</p>}
    </div>
  );
}

// لوجو دايري في ركن الشاشة: kind = 'church' (يمين) أو 'service' (شمال)
export function EntryLogo({ slot, kind }) {
  const s = useBranding(slot);
  const src = kind === 'church' ? s?.logo_url : s?.service_logo_url;
  const label = kind === 'church' ? (s?.church_name || 'شعار الكنيسة') : (s?.service_name || 'شعار الخدمة');
  if (!src) return null;
  return (
    <img
      src={src}
      alt={label}
      onError={hideBroken}
      className="h-16 w-16 rounded-full bg-white object-cover ring-2 ring-[#d4af37] shadow-lg"
    />
  );
}

// نصوص شاشة الدخول: بتتقرأ من theme.texts، ولو مفيش حاجة بترجع الافتراضي
export function useEntryTexts() {
  const [row, setRow] = useState(undefined);
  useEffect(() => {
    let active = true;
    supabase
      .from('church_settings')
      .select('message,theme')
      .eq('id', 1)
      .maybeSingle()
      .then(({ data }) => {
        if (active) setRow(data ?? {});
      });
    return () => {
      active = false;
    };
  }, []);
  const texts = mergeEntryTexts(row?.theme?.texts);
  // الرسالة الترحيبية: لو الأدمن كاتبها في الهوية (رسالة ترحيبية) بتتعرض هي، ولو فاضية بيتعرض نص الشاشة
  const identityMsg = (row?.message ?? '').trim();
  if (identityMsg) texts.welcome_message = identityMsg;
  // _style: أحجام وخطوط كل نص
  return { ...texts, _style: mergeEntryStyles(row?.theme?.textStyles) };
}

// شاشة الدخول كلها: الإعدادات في طلب، والآيات اليومية في طلب مستقل (عمود جديد، والخطأ فيه ما يوقفش الصفحة)
// brand: undefined وهو بيحمّل، null لو الهوية مش مفعّلة في شاشة الدخول. verse: آية النهارده أو null
// آخر إعدادات اتحمّلت على الجهاز دا: بتتعرض فوراً عند الزيارة الجاية، والشبكة بتحدّثها بعد كدا.
// (localStorage ممكن يفشل في بعض المتصفحات، فكل قراءة/كتابة جوه try)
const ROW_CACHE = 'entry_page_row_v1';
const VERSES_CACHE = 'entry_page_verses_v1';
function readCache(key) {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : undefined;
  } catch {
    return undefined;
  }
}
function writeCache(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* تجاهل */
  }
}

export function useEntryPage() {
  const [row, setRow] = useState(() => readCache(ROW_CACHE));
  const [verses, setVerses] = useState(() => readCache(VERSES_CACHE));
  useEffect(() => {
    let active = true;
    supabase
      .from('church_settings')
      .select('church_name,service_name,logo_url,service_logo_url,message,theme')
      .eq('id', 1)
      .maybeSingle()
      .then(({ data }) => {
        const next = data ?? {};
        writeCache(ROW_CACHE, next);
        if (active) setRow(next);
      });
    supabase
      .from('church_settings')
      .select('entry_verses')
      .eq('id', 1)
      .maybeSingle()
      .then(({ data, error }) => {
        const next = !error && data?.entry_verses && typeof data.entry_verses === 'object' ? data.entry_verses : {};
        if (!error) writeCache(VERSES_CACHE, next);
        if (active) setVerses(next);
      });
    return () => {
      active = false;
    };
  }, []);
  if (row === undefined) return { T: mergeEntryTexts(undefined), brand: undefined, verse: null, boards: mergeBoards(null) };
  const texts = mergeEntryTexts(row?.theme?.texts);
  const identityMsg = (row?.message ?? '').trim();
  if (identityMsg) texts.welcome_message = identityMsg;
  const T = { ...texts, _style: mergeEntryStyles(row?.theme?.textStyles) };
  const showOn = Array.isArray(row?.theme?.showOn) ? row.theme.showOn : [];
  const brand = showOn.includes('login') ? row : null;
  const verse = verses?.[todayKeyCairo()] ?? null;
  const boards = mergeBoards(row?.theme?.boards);
  return { T, brand, verse, boards };
}
