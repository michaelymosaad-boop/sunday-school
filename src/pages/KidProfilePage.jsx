import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { signPhotoUrl } from '../lib/photos.js';

// صفحة "ملف المخدوم" الجديدة (تجريبية، منفصلة عن الشاشات القديمة):
// قايمة بحث بالمخدومين، وعند الاختيار كارت واحد فيه البيانات والنقط والترتيب والحضور.

export default function KidProfilePage() {
  const [kids, setKids] = useState(null);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState(null);

  useEffect(() => {
    supabase
      .from('kids')
      // photo_url مقفول على الجدول (للأدمن بس عن طريق الدالة)، فمش بنطلبه هنا؛ القايمة بتعرض الحرف الأول
      .select('id,full_name,family_name,short_code')
      .eq('is_active', true)
      .order('full_name')
      .then(({ data, error: err }) => {
        if (err) setError(err.message);
        else setKids(data ?? []);
      });
  }, []);

  const filtered = useMemo(() => {
    if (!kids) return [];
    const q = normalize(query);
    if (!q) return kids;
    return kids.filter(
      (k) => normalize(k.full_name).includes(q) || normalize(k.family_name ?? '').includes(q) || (k.short_code ?? '').includes(q.trim())
    );
  }, [kids, query]);

  if (selectedId) {
    return <KidCard kidId={selectedId} onBack={() => setSelectedId(null)} />;
  }

  return (
    <section aria-label="ملف المخدوم" className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 className="text-xl font-black text-[#1d2f52]">ملف المخدوم <span className="text-sm font-bold text-[#806039]">(صفحة جديدة)</span></h2>
        <p className="text-sm text-slate-600">ابحث عن المخدوم واختاره عشان تشوف بياناته ونقطه وحضوره.</p>
      </div>

      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="ابحث بالاسم أو الأسرة أو كود الدخول"
        aria-label="بحث عن مخدوم"
        className="w-full min-w-0 rounded-xl border border-[#e9cfa3] bg-white px-4 py-3 text-base outline-none focus-visible:ring-2 focus-visible:ring-[#d4af37]"
      />

      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-700">{error}</p>}
      {!kids && !error && <p className="text-sm text-slate-500">جاري التحميل...</p>}
      {kids && filtered.length === 0 && <p className="text-sm text-slate-500">مفيش نتايج.</p>}

      <ul className="divide-y divide-[#f1e4c8] overflow-hidden rounded-2xl border border-[#e9cfa3] bg-white">
        {filtered.map((k) => (
          <li key={k.id}>
            <button
              type="button"
              onClick={() => setSelectedId(k.id)}
              className="flex w-full min-w-0 items-center gap-3 px-4 py-3 text-start transition hover:bg-[#fff8e4] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#d4af37]"
            >
              <Avatar name={k.full_name} size={40} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-bold text-[#1d2f52]">{k.full_name}</span>
                {k.family_name && <span className="block truncate text-xs text-slate-500">{k.family_name}</span>}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function KidCard({ kidId, onBack }) {
  const [data, setData] = useState(null);
  const [status, setStatus] = useState('loading');
  const [photo, setPhoto] = useState(null);

  useEffect(() => {
    let alive = true;
    setStatus('loading');
    supabase.rpc('kid_profile', { p_kid_id: kidId }).then(({ data: res, error }) => {
      if (!alive) return;
      if (error || !res?.found) {
        setStatus('error');
        return;
      }
      setData(res);
      setStatus('ready');
      signPhotoUrl(res.photo).then((url) => alive && setPhoto(url));
    });
    return () => {
      alive = false;
    };
  }, [kidId]);

  const scans = data?.scans ?? [];
  const attended = scans.filter((s) => s.position != null).length;
  const weeks = useMemo(() => groupByWeek(scans), [scans]);
  const maxWeek = Math.max(1, ...weeks.map((w) => w.points));

  return (
    <section aria-label="ملف المخدوم" className="flex flex-col gap-4">
      <button type="button" onClick={onBack} className="self-start rounded-lg bg-white px-3 py-1.5 text-sm font-bold text-[#684a2c] border border-[#e9cfa3]">
        → رجوع للقايمة
      </button>

      {status === 'loading' && <p className="text-sm text-slate-500">جاري التحميل...</p>}
      {status === 'error' && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-700">تعذر تحميل ملف المخدوم</p>}

      {status === 'ready' && data && (
        <>
          <article className="flex flex-col gap-5 rounded-[1.5rem] border border-[#e9cfa3] bg-white p-5 shadow-sm sm:flex-row sm:items-center">
            <div className="flex min-w-0 flex-1 items-center gap-4">
              <Avatar photoUrl={photo} name={data.name} size={80} />
              <div className="min-w-0">
                <h3 className="truncate text-xl font-black text-[#1d2f52]">{data.name}</h3>
                <p className="truncate text-sm font-semibold text-[#806039]">{data.class || 'بدون فصل'}</p>
                <p className="mt-1 font-mono text-sm tracking-widest text-slate-500" dir="ltr">{data.short_code ?? ''}</p>
              </div>
            </div>
            <div className="flex shrink-0 flex-col items-center gap-1 rounded-2xl bg-[#fff8e4] px-6 py-4 text-center">
              <span className="text-xs font-bold text-[#684a2c]">إجمالي النقط</span>
              <span className="text-4xl font-black text-[#1d2f52]">{data.points ?? 0}</span>
            </div>
          </article>

          <div className="grid grid-cols-3 gap-2 sm:gap-4">
            <MiniStat label="الترتيب" value={data.rank ? `${data.rank} / ${data.total}` : '—'} />
            <MiniStat label="الحضور" value={attended} />
            <MiniStat label="الخدمات" value={scans.length} />
          </div>

          <section aria-label="النقط أسبوعياً" className="flex flex-col gap-3 rounded-2xl border border-[#e9cfa3] bg-white p-4">
            <h4 className="font-black text-[#1d2f52]">النقط أسبوعياً</h4>
            {weeks.length === 0 && <p className="text-sm text-slate-500">لسه مفيش نقط مسجلة.</p>}
            <ul className="flex flex-col gap-2">
              {weeks.map((w) => (
                <li key={w.key} className="flex items-center gap-3 text-sm">
                  <span className="w-24 shrink-0 text-slate-600">{w.label}</span>
                  <span className="relative h-3 min-w-0 flex-1 overflow-hidden rounded-full bg-[#f5ead2]">
                    <span className="absolute inset-y-0 start-0 rounded-full bg-[#d4af37]" style={{ width: `${(w.points / maxWeek) * 100}%` }} />
                  </span>
                  <span className="w-10 shrink-0 text-end font-bold text-[#684a2c]">{w.points}</span>
                </li>
              ))}
            </ul>
          </section>

          <section aria-label="سجل الحضور" className="flex flex-col gap-3 rounded-2xl border border-[#e9cfa3] bg-white p-4">
            <h4 className="font-black text-[#1d2f52]">سجل الحضور</h4>
            {scans.length === 0 && <p className="text-sm text-slate-500">لسه مفيش حضور مسجل.</p>}
            <ul className="divide-y divide-[#f1e4c8]">
              {scans.map((s, i) => (
                <li key={i} className="flex min-w-0 items-center justify-between gap-2 py-2 text-sm">
                  <span className="min-w-0 truncate">
                    {formatDate(s.date)} · {s.event}
                  </span>
                  <span className="shrink-0 font-bold text-[#684a2c]">{s.points ?? 0}</span>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </section>
  );
}

function Avatar({ photoUrl, name, size }) {
  const [src, setSrc] = useState(null);
  const style = { width: size, height: size };

  // الصورة في bucket خاص، فبنوقعها هنا لو جت لينك خام (ولو already signed بتفضل زي ما هي)
  useEffect(() => {
    let alive = true;
    signPhotoUrl(photoUrl).then((url) => alive && setSrc(url));
    return () => {
      alive = false;
    };
  }, [photoUrl]);

  if (src) {
    return <img src={src} alt={name} style={style} className="shrink-0 rounded-full object-cover" />;
  }
  return (
    <div style={style} className="grid shrink-0 place-items-center rounded-full bg-[#e9cfa3] text-lg font-black text-[#3b2412]" aria-hidden="true">
      {(name ?? '?').charAt(0)}
    </div>
  );
}

function MiniStat({ label, value }) {
  return (
    <div className="flex min-w-0 flex-col items-center gap-1 rounded-2xl border border-[#e9cfa3] bg-[#fff8e4] p-3 text-center">
      <span className="truncate text-lg font-black text-[#1d2f52] sm:text-2xl">{value}</span>
      <span className="text-xs font-semibold text-[#684a2c]">{label}</span>
    </div>
  );
}

// تجميع النقط حسب أسبوع (السبت/الأحد حسب تقويم المتصفح)، آخر 8 أسابيع
function groupByWeek(scans) {
  const map = new Map();
  for (const s of scans) {
    const d = parseLocalDate(s.date);
    if (!d) continue;
    const start = new Date(d);
    start.setDate(d.getDate() - d.getDay());
    const key = ymd(start);
    const prev = map.get(key) ?? { key, start, points: 0 };
    prev.points += Number(s.points) || 0;
    map.set(key, prev);
  }
  return [...map.values()]
    .sort((a, b) => b.start - a.start)
    .slice(0, 8)
    .map((w) => ({
      key: w.key,
      points: w.points,
      label: `أسبوع ${w.start.toLocaleDateString('ar-EG', { day: 'numeric', month: 'short' })}`,
    }));
}

function parseLocalDate(value) {
  if (!value) return null;
  const [y, m, d] = String(value).slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d);
}

function ymd(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function formatDate(value) {
  const d = parseLocalDate(value);
  return d ? d.toLocaleDateString('ar-EG', { day: 'numeric', month: 'short' }) : '';
}

function normalize(text) {
  return String(text ?? '')
    .toLowerCase()
    .replace(/[ً-ْ]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
    .trim();
}
