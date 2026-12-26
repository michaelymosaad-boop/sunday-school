import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import QRCode from 'qrcode';
import { BoardTab, PointsTab, DEFAULT_STAR_LEVELS } from '../components/KidProfileViews.jsx';
import RoleHeader from '../components/RoleHeader.jsx';
import WelcomeBand from '../components/WelcomeBand.jsx';
import AppFooter from '../components/AppFooter.jsx';
import KidBell from '../components/KidBell.jsx';

export default function KidPublic({ code }) {
  const [data, setData] = useState(null);
  const [board, setBoard] = useState([]);
  const [starLevels, setStarLevels] = useState(DEFAULT_STAR_LEVELS);
  const [allEvents, setAllEvents] = useState([]);
  const [boardSettings, setBoardSettings] = useState({});
  const [err, setErr] = useState('');
  const [tab, setTab] = useState('home');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [{ data: d, error }, { data: b, error: bErr }, { data: cs }, { data: evs }] = await Promise.all([
          supabase.rpc('kid_lookup', { p_code: code }),
          supabase
            .from('public_leaderboard')
            .select('kid_id,full_name,photo_url,class_name,total_points')
            .order('total_points', { ascending: false }),
          supabase.from('church_settings').select('star_levels,theme').eq('id', 1).maybeSingle(),
          supabase.from('events').select('name').eq('is_active', true).order('name'),
        ]);
        if (error) throw error;
        if (bErr) throw bErr;
        if (!cancelled) {
          setData(d);
          setBoard(b ?? []);
          // صور الترتيب بروابط موقتة (الـ bucket خاص): بنبدّل الروابط الخام لما ترجع
          supabase.functions
            .invoke('kid-photo', { body: { action: 'board' } })
            .then(({ data: res }) => {
              if (cancelled || !res?.urls) return;
              setBoard((prev) => prev.map((row) => (
                res.urls[String(row.kid_id)] ? { ...row, photo_url: res.urls[String(row.kid_id)] } : row
              )));
            })
            .catch(() => {});
          setStarLevels(Array.isArray(cs?.star_levels) && cs.star_levels.length ? cs.star_levels : DEFAULT_STAR_LEVELS);
          setBoardSettings({ nameFormat: cs?.theme?.nameFormat ?? 'full', showGlobalRank: cs?.theme?.showGlobalRank ?? true });
          setAllEvents((evs ?? []).map((e) => e.name));
        }
      } catch (e) {
        console.error(e);
        if (!cancelled) setErr('حصلت مشكلة في تحميل البيانات، جرّب تاني');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [code]);

  if (err) {
    return (
      <Shell>
        <Center><p className="font-semibold text-red-600">{err}</p></Center>
      </Shell>
    );
  }
  if (!data) {
    return (
      <Shell>
        <Center><p className="text-slate-500">جاري التحميل...</p></Center>
      </Shell>
    );
  }
  if (!data.found) {
    return (
      <Shell>
        <Center>
          <div className="rounded-2xl bg-white p-6 text-center shadow">
            <h1 className="text-xl font-extrabold text-red-600">الكارت ده مش مسجل</h1>
            <p className="mt-2 text-slate-600">كلم أمين الخدمة يتأكد من الكارت.</p>
          </div>
        </Center>
      </Shell>
    );
  }

  return (
    <Shell name={data.name} nav={<BottomNav tab={tab} setTab={setTab} />} bell={<KidBell code={code} />}>
      <main className="mb-4 min-w-0 rounded-[1.75rem] border border-[#e9cfa3] bg-white p-4 text-[#1d2f52] shadow-2xl">
        {tab === 'home' && <KidSummary data={data} code={code} />}
        {tab === 'board' && <BoardTab data={data} board={board} meId={data.kid_id} boardSettings={boardSettings} />}
        {tab === 'points' && <PointsTab data={data} starLevels={starLevels} allEvents={allEvents} />}
        {tab === 'events' && <KidEventsTab />}
      </main>
    </Shell>
  );
}

/* ——— تاب الفاعليات: الفعاليات النشطة بوصفها وميعادها وفترات النقط ——— */
const KID_WEEKDAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const KID_TIER_NAMES = ['في الموعد', 'متأخر شوية', 'متأخر'];
const cairoToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
const fmtKidTime = (t) => {
  const [h, m] = String(t).split(':').map(Number);
  return new Date(2000, 0, 1, h, m).toLocaleTimeString('ar-EG', { hour: 'numeric', minute: '2-digit' });
};
const fmtKidDate = (d) =>
  new Date(`${d}T12:00:00`).toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long' });

// النسخة السارية النهارده: آخر نسخة بدأت قبل أو في النهارده
function currentVersion(versions, today) {
  const sorted = [...(versions ?? [])].sort((a, b) => b.effective_from.localeCompare(a.effective_from));
  return sorted.find((v) => v.effective_from <= today) ?? null;
}

function KidEventsTab() {
  const [events, setEvents] = useState(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    let alive = true;
    supabase
      .from('events')
      .select('id,name,description,is_active,event_versions(effective_from,kind,weekdays,dates,start_time,end_time,tiers)')
      .eq('is_active', true)
      .order('name')
      .then(({ data, error }) => {
        if (!alive) return;
        if (error) setErr('ما قدرناش نحمّل الفاعليات دلوقتي');
        else setEvents(data ?? []);
      });
    return () => { alive = false; };
  }, []);

  if (err) return <p className="text-center text-sm font-semibold text-red-600">{err}</p>;
  if (!events) return <p className="text-center text-sm text-slate-500">جاري التحميل...</p>;

  const today = cairoToday();
  const items = events
    .map((ev) => {
      const v = currentVersion(ev.event_versions, today);
      if (!v) return null;
      if (v.kind === 'weekly') {
        const when = `كل ${[...v.weekdays].sort().map((d) => KID_WEEKDAYS[d]).join('، ')}`;
        return { ev, v, when, repeat: 'أسبوعي' };
      }
      // مرة واحدة / تواريخ محددة: بنعرض اللي جاي بس، والفاعلية اللي خلصت بتتخفي
      const upcoming = [...(v.dates ?? [])].filter((d) => d >= today).sort();
      if (upcoming.length === 0) return null;
      return {
        ev, v,
        when: upcoming.map(fmtKidDate).join(' · '),
        repeat: v.kind === 'once' ? 'مرة واحدة' : 'تواريخ محددة',
      };
    })
    .filter(Boolean);

  if (items.length === 0) {
    return <p className="text-center text-sm text-slate-500">مفيش فاعليات قادمة دلوقتي</p>;
  }

  return (
    <section aria-label="الفاعليات" className="flex flex-col gap-3">
      <h2 className="text-lg font-black text-[#1d2f52]">الفاعليات</h2>
      {items.map(({ ev, v, when, repeat }) => {
        const tiers = [...(v.tiers ?? [])].sort((a, b) => a.position - b.position);
        return (
          <article key={ev.id} className="flex flex-col gap-2 rounded-2xl border border-[#e9cfa3] bg-[#fff8e4] p-4">
            <div className="flex items-start justify-between gap-2">
              <h3 className="min-w-0 text-base font-black text-[#1d2f52]">{ev.name}</h3>
              <span className="shrink-0 rounded-full bg-[#684a2c] px-2 py-0.5 text-xs font-bold text-white">{repeat}</span>
            </div>
            {ev.description && <p className="whitespace-pre-line text-sm text-[#5a4327]">{ev.description}</p>}
            <dl className="grid grid-cols-1 gap-1 text-sm">
              <div className="flex flex-wrap gap-1">
                <dt className="font-bold text-[#7a5a2e]">الميعاد:</dt>
                <dd className="font-semibold text-[#1d2f52]">
                  {when} · {fmtKidTime(v.start_time)}
                  {v.end_time ? ` إلى ${fmtKidTime(v.end_time)}` : ''}
                </dd>
              </div>
            </dl>
            {tiers.length > 0 && (
              <div className="flex flex-col gap-1 rounded-xl bg-white p-2">
                <p className="text-xs font-bold text-[#7a5a2e]">النقط حسب ميعاد الوصول</p>
                {tiers.map((t) => (
                  <div key={t.position} className="flex items-center justify-between gap-2 text-sm">
                    <span className="font-semibold text-[#1d2f52]">
                      {KID_TIER_NAMES[t.position - 1] ?? `الفترة ${t.position}`}
                      <span className="text-xs text-[#7a5a2e]">
                        {' '}({t.up_to_minutes == null ? 'بعد كده' : `لحد ${t.up_to_minutes} دقيقة`})
                      </span>
                    </span>
                    <span className="font-black text-[#684a2c]">{t.points} نقطة</span>
                  </div>
                ))}
              </div>
            )}
          </article>
        );
      })}
    </section>
  );
}

/* ——— الرئيسية: ملخص الخدمة زي شاشة الخادم والأدمن ——— */
function KidSummary({ data, code }) {
  const [counts, setCounts] = useState(null);

  useEffect(() => {
    let alive = true;
    supabase.rpc('public_summary_counts').then(({ data, error }) => {
      if (alive) setCounts(error ? {} : data ?? {});
    });
    return () => {
      alive = false;
    };
  }, []);

  const v = (k) => (counts ? counts[k] ?? '—' : '…');
  return (
    <section aria-label="ملخص الخدمة" className="flex flex-col gap-3">
      <h2 className="text-lg font-black text-[#1d2f52]">ملخص الخدمة</h2>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-4">
        <SummaryTile label="المخدومين" value={v('kids')} />
        <SummaryTile label="الخدام" value={v('servants')} />
        <SummaryTile label="الفصول" value={v('classes')} />
        <SummaryTile label="الفعاليات" value={v('events')} />
      </div>
      <KidMyDataToggle data={data} code={code} />
    </section>
  );
}

// بياناتي مطوية تحت الملخص زي شاشة الخادم
function KidMyDataToggle({ data, code }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-col gap-3 border-t border-[#e9cfa3] pt-5">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex min-h-11 items-center justify-between rounded-2xl border border-[#e9cfa3] bg-[#fff8e4] px-4 py-2.5 text-start text-lg font-black text-[#1d2f52] transition hover:border-[#d4af37]"
      >
        <span>بياناتي</span>
        <span aria-hidden="true">{open ? '▴' : '▾'}</span>
      </button>
      {open && <KidMyData data={data} code={code} />}
    </div>
  );
}

function SummaryTile({ label, value }) {
  return (
    <div className="flex flex-col gap-1 rounded-2xl border border-[#e9cfa3] bg-[#fff8e4] p-2.5 text-center sm:p-4">
      <span className="text-xl font-black text-[#1d2f52] sm:text-2xl">{value}</span>
      <span className="text-sm font-semibold text-[#684a2c]">{label}</span>
    </div>
  );
}

/* ——— بياناتي: كل بيانات المخدوم المسجلة + الـ QR ——— */
function KidMyData({ data, code }) {
  const [qr, setQr] = useState(null);
  const link = data.short_code
    ? `${window.location.origin}${window.location.pathname}?k=${encodeURIComponent(data.short_code)}`
    : null;

  useEffect(() => {
    if (!link) return;
    let alive = true;
    QRCode.toDataURL(link, { width: 220, margin: 1 })
      .then((u) => alive && setQr(u))
      .catch(() => alive && setQr(null));
    return () => {
      alive = false;
    };
  }, [link]);

  const attended = data.scans.filter((s) => s.position != null).length;
  return (
    <section aria-label="بياناتي" className="flex flex-col gap-4">

      <div className="flex flex-col gap-4 rounded-2xl bg-white p-4 shadow">
        <div className="flex items-center gap-4">
          <KidAvatar data={data} code={code} />
          <h3 className="min-w-0 text-xl font-black leading-snug text-[#1d2f52]">{data.name}</h3>
        </div>

        <dl className="grid grid-cols-2 gap-2 text-sm">
          <DataRow label="الفصل" value={data.class || '—'} />
          <DataRow label="الأسرة" value={data.family || '—'} />
          <DataRow label="كود الدخول" value={<span dir="ltr" className="font-mono tracking-widest">{data.short_code || '—'}</span>} />
          <DataRow label="الرقم" value={<PhoneEditor code={code} current={data.phone} />} />
          <DataRow label="عدد مرات الحضور" value={attended} />
        </dl>

        <div className="flex flex-col items-center gap-2 rounded-2xl border border-[#e9cfa3] bg-[#fff8e4] p-3">
          {qr ? <img src={qr} alt="QR الكارت" className="h-40 w-40 max-w-full" /> : <div className="h-40 w-40" />}
          <span className="text-xs font-semibold text-[#7a5a2e]">QR الكارت</span>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <StatBox label="إجمالي النقاط" value={data.points} />
          <StatBox label="الترتيب في الخدمة" value={`${data.rank} / ${data.total}`} />
          <StatBox label="الترتيب في الأسرة" value={data.family_rank ?? '—'} />
        </div>
      </div>

    </section>
  );
}

function StatBox({ label, value }) {
  return (
    <div className="flex flex-col items-center gap-1 rounded-2xl border border-[#e9cfa3] bg-[#fff8e4] p-2 text-center">
      <span className="text-lg font-black text-[#1d2f52]">{value}</span>
      <span className="text-xs font-semibold text-[#684a2c]">{label}</span>
    </div>
  );
}

// صورة المخدوم: بتتعرض برابط موقت لو الـ bucket خاص، وتقدر تتغير بطلب للموافقة
const PHOTO_MARK = '/storage/v1/object/public/kid-photos/';

function KidAvatar({ data, code }) {
  const [url, setUrl] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let alive = true;
    if (!data.photo) { setUrl(null); return; }
    if (!data.photo.includes(PHOTO_MARK)) { setUrl(data.photo); return; }
    supabase.functions
      .invoke('kid-photo', { body: { action: 'view', code } })
      .then(({ data: res }) => { if (alive) setUrl(res?.url ?? null); })
      .catch(() => { if (alive) setUrl(null); });
    return () => { alive = false; };
  }, [data.photo, code]);

  async function pick(file) {
    if (!file) return;
    setBusy(true); setErr(''); setMsg('');
    try {
      const b64 = await resizeToBase64(file, 800);
      const { data: res, error } = await supabase.functions.invoke('kid-photo', {
        body: { action: 'request', code, type: 'image/jpeg', data: b64 },
      });
      if (error) {
        const status = error.context?.status ?? '';
        let text = '';
        try { const j = await error.context?.json(); text = j?.error ?? j?.message ?? ''; } catch { /* مفيش JSON */ }
        throw new Error(text || `حصلت مشكلة (${status || 'بدون كود'})، جرب تاني`);
      }
      if (res?.error) throw new Error(res.error);
      setMsg('اتبعت طلب تغيير الصورة للموافقة ✓');
    } catch (e) {
      setErr(e.message || 'حصلت مشكلة، جرب تاني');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex shrink-0 flex-col items-center gap-1">
      <button
        type="button"
        onClick={() => { setOpen(true); setMsg(''); setErr(''); }}
        aria-label="عرض صورة المخدوم وتغييرها"
        className="rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d4af37]"
      >
        {url ? (
          <img src={url} alt={data.name} className="h-20 w-20 rounded-full object-cover" />
        ) : (
          <span className="grid h-20 w-20 place-items-center rounded-full bg-[#e9cfa3] text-2xl font-black text-[#3b2412]">
            {data.name.charAt(0)}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => !busy && setOpen(false)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-label="صورة المخدوم"
            onClick={(e) => e.stopPropagation()}
            className="flex w-full max-w-sm flex-col items-center gap-4 rounded-2xl bg-white p-5 shadow-2xl"
          >
            {url ? (
              <img src={url} alt={data.name} className="aspect-square w-full max-w-[16rem] rounded-2xl object-cover" />
            ) : (
              <div className="grid aspect-square w-full max-w-[16rem] place-items-center rounded-2xl bg-[#e9cfa3] text-6xl font-black text-[#3b2412]">
                {data.name.charAt(0)}
              </div>
            )}
            <p className="text-center text-base font-black text-[#1d2f52]">{data.name}</p>

            {msg && <p className="w-full rounded-xl bg-emerald-50 p-2 text-center text-sm font-semibold text-emerald-700">{msg}</p>}
            {err && <p role="alert" className="w-full rounded-xl bg-red-50 p-2 text-center text-sm font-semibold text-red-600">{err}</p>}

            <label className={`flex h-11 w-full cursor-pointer items-center justify-center rounded-xl bg-[#684a2c] text-sm font-bold text-white ${busy ? 'pointer-events-none opacity-50' : ''}`}>
              {busy ? 'بيتبعت...' : 'تغيير الصورة'}
              <input
                type="file"
                accept="image/*"
                className="hidden"
                disabled={busy}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  pick(f);
                }}
              />
            </label>
            <button
              type="button"
              onClick={() => setOpen(false)}
              disabled={busy}
              className="h-11 w-full rounded-xl border border-[#cfa878] bg-white text-sm font-bold text-[#684a2c]"
            >
              إغلاق
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// تصغير الصورة لحد 800 بكسل JPEG وتحويلها لـ base64 (من غير البادئة)
function resizeToBase64(file, maxSide) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const src = URL.createObjectURL(file);
    img.onload = () => {
      const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(src);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
      resolve(dataUrl.split(',')[1]);
    };
    img.onerror = () => { URL.revokeObjectURL(src); reject(new Error('الصورة مش مقروءة')); };
    img.src = src;
  });
}

// تعديل الرقم من الكارت: بيبعت طلب للخادم أو الأدمن يوافق عليه
function PhoneEditor({ code, current }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  async function send() {
    setBusy(true); setErr(''); setMsg('');
    try {
      const { data, error } = await supabase.rpc('kid_request_phone', { p_code: code, p_phone: value });
      if (error) throw error;
      if (data?.type === 'unknown') throw new Error('الكود مش صح');
      setMsg('اتبعت طلب تغيير الرقم للموافقة ✓');
      setEditing(false);
      setValue('');
    } catch (e) {
      setErr(e.message || 'حصلت مشكلة، جرب تاني');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-1">
      <span dir="ltr">{current || '—'}</span>
      <button
        type="button"
        onClick={() => { setEditing(true); setMsg(''); setErr(''); setValue(current ?? ''); }}
        className="w-fit text-xs font-bold text-[#684a2c] underline"
      >
        تعديل الرقم
      </button>
      {msg && <span className="text-xs font-semibold text-emerald-700">{msg}</span>}

      {editing && (
        <div className="fixed inset-x-0 top-0 z-50 flex justify-center px-4 pt-[max(1rem,env(safe-area-inset-top))]">
          <div role="dialog" aria-label="تعديل الرقم" className="flex w-full max-w-md flex-col gap-4 rounded-2xl bg-white p-5 shadow-2xl ring-1 ring-[#e9cfa3]">
            <h3 className="text-lg font-black text-[#1d2f52]">تعديل الرقم</h3>
            <p className="text-sm font-semibold text-[#7a5a2e]">
              اكتب الرقم الجديد، والخادم أو الأدمن هيوافق عليه قبل ما يتغير.
            </p>
            <input
              dir="ltr"
              inputMode="tel"
              autoFocus
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder="01xxxxxxxxx"
              className="h-12 w-full rounded-xl border border-[#e9cfa3] bg-white px-3 text-base font-bold text-[#1d2f52] outline-none focus-visible:ring-2 focus-visible:ring-[#d4af37]"
            />
            {err && <p role="alert" className="rounded-xl bg-red-50 p-2 text-center text-sm font-semibold text-red-600">{err}</p>}
            <div className="flex gap-3">
              <button type="button" onClick={() => setEditing(false)} disabled={busy} className="h-11 flex-1 rounded-xl border border-[#cfa878] bg-white text-sm font-bold text-[#684a2c]">
                إلغاء
              </button>
              <button type="button" onClick={send} disabled={busy || !value.trim()} className="h-11 flex-1 rounded-xl bg-[#684a2c] text-sm font-bold text-white disabled:opacity-50">
                {busy ? 'بيتبعت...' : 'ابعت للموافقة'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function DataRow({ label, value }) {
  return (
    <div className="flex flex-col rounded-xl bg-[#fff8e4] px-3 py-2">
      <dt className="text-xs font-semibold text-[#7a5a2e]">{label}</dt>
      <dd className="font-bold text-[#1d2f52]">{value}</dd>
    </div>
  );
}

/* ——— القالب العام + التنقل السفلي ——— */
function Shell({ children, name, nav, bell }) {
  return (
    <div className="admin-church-shell church-role-theme min-h-[100dvh] px-4 py-4">
      <div className="mx-auto flex min-h-[calc(100dvh-2rem)] max-w-md flex-col gap-3">
        <RoleHeader
          title={name ? <WelcomeBand label="صفحة المخدوم" name={name} bell={bell} /> : "صفحة المخدوم"}
          onSignOut={name ? () => { window.location.href = window.location.pathname; } : undefined}
        />
        {nav}
        {children}
        <AppFooter />
      </div>
    </div>
  );
}

function Center({ children }) {
  return <div className="grid flex-1 place-items-center rounded-[1.75rem] border border-[#e9cfa3] bg-white p-6 text-center shadow-2xl">{children}</div>;
}

function BottomNav({ tab, setTab }) {
  const items = [
    { id: 'home', label: 'الرئيسية' },
    { id: 'board', label: 'الترتيب' },
    { id: 'points', label: 'نقاطي' },
    { id: 'events', label: 'الفاعليات' },
  ];
  return (
    <nav aria-label="أقسام صفحة المخدوم" className="no-print flex w-full gap-2 rounded-2xl border border-[#e9cfa3] bg-[#3b2412] p-2 shadow-lg">
      {items.map((it) => (
        <button
          key={it.id}
          type="button"
          onClick={() => setTab(it.id)}
          aria-current={tab === it.id ? 'page' : undefined}
          className={`min-h-11 flex-1 rounded-xl px-2 py-2 text-sm font-bold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
            tab === it.id ? 'bg-[#e9cfa3] text-[#3b2412]' : 'text-[#fff8e4] hover:bg-[#684a2c]'
          }`}
        >
          {it.label}
        </button>
      ))}
    </nav>
  );
}
