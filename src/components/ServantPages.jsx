import { useBackStep } from '../lib/useBackStep.js';
import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import KidFullProfile from './KidFullProfile.jsx';
import PasskeySettings from './PasskeySettings.jsx';
import { EventForm, DEFAULT_TIERS } from './EventForm.jsx';
import SettingsGroup, { SettingsAccordion } from './SettingsGroup.jsx';
import { TabOrderSettings } from './TabOrder.jsx';
import { SERVANT_TABS } from '../lib/tabs.js';

// ——— الرئيسية: نفس أرقام الأدمن، والضغط على الرقم بيفتح الصفحة ———
export function ServantSummary({ onGo }) {
  const [counts, setCounts] = useState({ kids: null, classes: null, events: null });

  useEffect(() => {
    const count = (table, filter) => {
      let q = supabase.from(table).select('id', { count: 'exact', head: true });
      if (filter) q = filter(q);
      return q.then(({ count: n }) => n ?? 0);
    };
    Promise.all([
      count('kids', (q) => q.eq('is_active', true)),
      count('classes'),
      count('events', (q) => q.eq('is_active', true)),
    ]).then(([kids, classes, events]) => setCounts({ kids, classes, events }));
  }, []);

  return (
    <div className="flex flex-col gap-3">
      <h3 className="text-lg font-black text-[#1d2f52]">ملخص الخدمة</h3>
      <div className="grid grid-cols-3 gap-2 sm:gap-4">
        <SummaryButton label="المخدومين" value={counts.kids} onClick={() => onGo('people')} />
        <SummaryButton label="الفصول" value={counts.classes} onClick={() => onGo('people')} />
        <SummaryButton label="الفعاليات" value={counts.events} onClick={() => onGo('events')} />
      </div>
    </div>
  );
}

function SummaryButton({ label, value, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`${label}: ${value ?? ''}، افتح الصفحة`}
      className="flex flex-col gap-1 rounded-2xl border border-[#e9cfa3] bg-[#fff8e4] p-3 text-center transition hover:border-[#d4af37] hover:bg-[#fff1d1] sm:p-5"
    >
      <span className="text-2xl font-black text-[#1d2f52] sm:text-3xl">{value ?? '…'}</span>
      <span className="text-sm font-semibold text-[#684a2c]">{label}</span>
    </button>
  );
}

// ——— بياناتي: الاسم والإيميل والنقط (جاري التفعيل) ———
export function ServantMyData({ profile }) {
  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-[1.5rem] border border-[#e9cfa3] bg-white p-5">
        <h3 className="text-xl font-black text-[#1d2f52]">{profile.display_name}</h3>
        <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-2 text-sm">
          <dt className="text-[#806039]">الإيميل</dt><dd dir="ltr" className="text-start font-semibold">{profile.email || '—'}</dd>
          <dt className="text-[#806039]">تاريخ الميلاد</dt><dd dir="ltr" className="text-start font-semibold">{profile.birth_date || '—'}</dd>
        </dl>
      </div>
      <div className="rounded-[1.5rem] border border-[#e9cfa3] bg-[#fff8e4] p-5 text-center">
        <p className="text-sm font-bold text-[#684a2c]">نقطك</p>
        <p className="text-lg font-black text-[#1d2f52]">جاري التفعيل</p>
      </div>
      <PasskeySettings />
    </div>
  );
}

// ——— الفعاليات: عرض للكل، والإضافة/التعديل/الحذف حسب صلاحية الخادم (بموافقة الأدمن لو الصلاحية كده) ———
// eventPerms = { add, edit, delete } (true/false)، ومعاها canAny لو فيه أي إجراء
export function ServantEvents({ eventPerms = { add: false, edit: false, delete: false } }) {
  const [events, setEvents] = useState(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState(null); // null | 'add' | { edit: eventId }
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
  const canAny = eventPerms.add || eventPerms.edit || eventPerms.delete;

  async function load() {
    const { data, error } = await supabase
      .from('events')
      .select('id,name,is_active,event_versions(*)')
      .order('name');
    if (error) return setErr(error.message);
    setEvents(data ?? []);
  }

  useEffect(() => {
    load();
  }, []);

  // النسخة السارية دلوقتي
  function currentVersion(ev) {
    const sorted = [...(ev.event_versions ?? [])].sort((a, b) => a.effective_from.localeCompare(b.effective_from));
    const past = sorted.filter((v) => v.effective_from <= today);
    return past.length ? past[past.length - 1] : sorted[0];
  }

  // نفس شكل البيانات اللي الأدمن بيبعته (بيتحول في السيرفر لنفس الحقول)
  function toPayload(f) {
    return {
      name: f.name,
      kind: f.kind,
      weekdays: f.kind === 'weekly' ? f.weekdays : [],
      dates: f.kind === 'weekly' ? [] : f.dates,
      start_time: f.start,
      end_time: f.end || null,
      end_offset: f.endOffset ?? 0,
      effective_from: f.from,
      tiers: f.tiers.map((t) => ({
        position: t.position,
        up_to_minutes: t.up_to_minutes === null || t.up_to_minutes === '' ? null : Number(t.up_to_minutes),
        points: Number(t.points),
      })),
    };
  }

  async function send(action, eventId, data, okText) {
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      const { data: res, error } = await supabase.rpc('staff_event_change', {
        p_action: action,
        p_event_id: eventId,
        p_data: data ?? {},
      });
      if (error) throw error;
      setMsg(res?.type === 'pending' ? 'اتسجل الطلب، وهيتطبق بعد موافقة الأدمن' : okText);
      setMode(null);
      await load();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  function removeEvent(ev) {
    if (!window.confirm(`نحذف فعالية "${ev.name}"؟`)) return;
    send('delete', ev.id, {}, `اتحذفت "${ev.name}"`);
  }

  if (err && !events) return <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-600">{err}</p>;
  if (!events) return <p className="text-sm text-slate-500">جاري التحميل...</p>;

  const editingEvent = mode && typeof mode === 'object' ? events.find((e) => e.id === mode.edit) : null;

  return (
    <div className="flex flex-col gap-3">
      {canAny && !mode && (
        <div className="flex justify-end">
          {eventPerms.add && (
            <button type="button" onClick={() => { setMode('add'); setMsg(''); }} className="rounded-xl bg-[#684a2c] px-4 py-2 font-bold text-white">
              + فعالية جديدة
            </button>
          )}
        </div>
      )}

      {msg && <p className="rounded-xl bg-emerald-50 p-3 text-sm font-semibold text-emerald-700">{msg}</p>}
      {err && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-600">{err}</p>}

      {mode === 'add' && (
        <div className="flex flex-col gap-2">
          <button type="button" onClick={() => setMode(null)} className="self-start rounded-lg border border-[#e9cfa3] bg-white px-3 py-1.5 text-sm font-bold text-[#684a2c]">رجوع للفعاليات</button>
          <EventForm
            title="فعالية جديدة"
            submitLabel="ضيف الفعالية"
            busy={busy}
            initial={{ name: '', kind: 'weekly', weekdays: [], dates: [], start: '', end: '', tiers: DEFAULT_TIERS }}
            onSubmit={(f) => send('add', null, toPayload(f), `اتضافت "${f.name}"`)}
          />
        </div>
      )}

      {editingEvent && (
        <div className="flex flex-col gap-2">
          <button type="button" onClick={() => setMode(null)} className="self-start rounded-lg border border-[#e9cfa3] bg-white px-3 py-1.5 text-sm font-bold text-[#684a2c]">رجوع للفعاليات</button>
          <EventForm
            title="تعديل الفعالية"
            submitLabel="حفظ التعديل"
            busy={busy}
            editing
            initial={(() => {
              const cur = currentVersion(editingEvent);
              return {
                name: editingEvent.name,
                kind: cur?.kind ?? 'weekly',
                weekdays: cur?.weekdays ?? [],
                dates: cur?.dates ?? [],
                start: cur?.start_time?.slice(0, 5) ?? '',
                end: cur?.end_time?.slice(0, 5) ?? '',
                endOffset: cur?.end_offset ?? 0,
                tiers: cur?.tiers?.length ? cur.tiers : DEFAULT_TIERS,
              };
            })()}
            onSubmit={(f) => send('edit', editingEvent.id, toPayload(f), `اتعدّلت "${f.name}"`)}
          />
        </div>
      )}

      {!mode && (events.length === 0 ? (
        <p className="text-sm text-slate-500">مفيش فعاليات لسه.</p>
      ) : (
        <ul className="divide-y divide-[#f1e4c8] overflow-hidden rounded-2xl border border-[#e9cfa3] bg-white">
          {events.map((ev) => (
            <li key={ev.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
              <div className="flex min-w-0 items-center gap-2">
                <span className="min-w-0 truncate font-bold text-[#1d2f52]">{ev.name}</span>
                <span className={`shrink-0 rounded-full px-2 py-1 text-xs font-bold ${ev.is_active ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
                  {ev.is_active ? 'متفعلة' : 'موقوفة'}
                </span>
              </div>
              <div className="flex gap-2">
                {eventPerms.edit && (
                  <button type="button" disabled={busy} onClick={() => { setMode({ edit: ev.id }); setMsg(''); }} className="rounded-lg border border-[#e9cfa3] px-3 py-1 text-sm font-bold text-[#684a2c] disabled:opacity-50">تعديل</button>
                )}
                {eventPerms.delete && (
                  <button type="button" disabled={busy} onClick={() => removeEvent(ev)} className="rounded-lg bg-red-50 px-3 py-1 text-sm font-bold text-red-600 disabled:opacity-50">حذف</button>
                )}
              </div>
            </li>
          ))}
        </ul>
      ))}
    </div>
  );
}


// ——— الإعدادات: ترتيب التابات (على الجهاز ده) ———
export function ServantSettings({ order, setOrder }) {
  return (
    <SettingsAccordion defaultOpen="ترتيب التابات">
      <div className="flex flex-col gap-4">
        <SettingsGroup title="ترتيب التابات">
          <TabOrderSettings tabs={SERVANT_TABS} order={order} setOrder={setOrder} />
        </SettingsGroup>
      </div>
    </SettingsAccordion>
  );
}

// ——— المخدومين: قايمة بحث، والضغط على الاسم بيفتح ملفه (من غير تعديل هنا) ———
export function ServantPeople({ initialKidId = null, onKidOpened, canEdit = false, menu = [] }) {
  const [kids, setKids] = useState(null);
  const [panel, setPanel] = useState(null); // أداة من علامة + مفتوحة (إضافة / تعديل / سحب)
  const [menuOpen, setMenuOpen] = useState(false);
  const [classes, setClasses] = useState({});
  const [classList, setClassList] = useState([]);
  const [query, setQuery] = useState('');
  const [openKid, setOpenKid] = useState(null);
  useBackStep('kid', openKid, setOpenKid);
  const [err, setErr] = useState('');

  useEffect(() => {
    Promise.all([
      supabase.from('kids').select('id,full_name,short_code,class_id').eq('is_active', true).order('full_name'),
      supabase.from('classes').select('id,name,family_name'),
    ]).then(([k, c]) => {
      if (k.error) return setErr(k.error.message);
      if (c.error) return setErr(c.error.message);
      const map = {};
      (c.data ?? []).forEach((x) => { map[x.id] = x; });
      setClasses(map);
      setClassList(c.data ?? []);
      setKids(k.data ?? []);
    });
  }, []);

  // جاية من الترتيب: نفتح ملف المخدوم على طول
  useEffect(() => {
    if (!initialKidId || !kids) return;
    const k = kids.find((x) => x.id === initialKidId);
    if (k) setOpenKid(k);
    onKidOpened?.();
  }, [initialKidId, kids]);

  const shown = useMemo(() => {
    if (!kids) return [];
    const q = query.trim();
    return q ? kids.filter((k) => k.full_name.includes(q) || (k.short_code ?? '').includes(q)) : kids;
  }, [kids, query]);

  if (panel) {
    const item = menu.find((m) => m.key === panel);
    return (
      <div className="flex flex-col gap-4">
        <button
          type="button"
          onClick={() => setPanel(null)}
          className="self-start rounded-lg border border-[#e9cfa3] bg-white px-3 py-1.5 text-sm font-bold text-[#684a2c]"
        >
          رجوع للمخدومين
        </button>
        {item?.node}
      </div>
    );
  }

  if (err) return <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-600">{err}</p>;

  if (openKid) {
    const cls = classes[openKid.class_id];
    return (
      <div className="flex flex-col gap-4">
        <KidFullProfile
          kid={openKid}
          qr={null}
          className={cls?.name ?? ''}
          familyName={cls?.family_name ?? ''}
          phone=""
          points={null}
          serviceRank={null}
          familyRank={null}
          onBack={() => setOpenKid(null)}
          canEdit={canEdit}
          canEditPhoto={canEdit}
          classList={classList}
          familyEditable
          birthEditable
          onSave={async (payload) => {
            const { data, error } = await supabase.rpc('staff_update_kid', {
              p_kid_id: openKid.id,
              p_full_name: payload.full_name,
              p_family_name: payload.family_name || null,
              p_class_id: Number(payload.class_id),
              p_phone: payload.phone || null,
              p_birth_date: payload.birth_date || null,
            });
            if (error) throw error;
            const { data: list } = await supabase.from('kids').select('id,full_name,short_code,class_id').eq('is_active', true).order('full_name');
            setKids(list ?? []);
            const fresh = (list ?? []).find((x) => x.id === openKid.id);
            if (fresh) setOpenKid(fresh);
            return { pending: data?.type === 'pending' };
          }}
        />
      </div>
    );
  }

  if (!kids) return <p className="text-sm text-slate-500">جاري التحميل...</p>;

  return (
    <div className="flex flex-col gap-3">
      {menu.length > 0 && (
        <div className="relative self-start">
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-expanded={menuOpen}
            aria-label="خيارات المخدومين"
            className="grid h-11 w-11 place-items-center rounded-xl border border-[#e9cfa3] bg-white text-2xl font-black text-[#684a2c] hover:bg-[#fff8e4]"
          >
            +
          </button>
          {menuOpen && (
            <ul className="absolute start-0 z-10 mt-1 min-w-52 overflow-hidden rounded-xl border border-[#e9cfa3] bg-white shadow-lg">
              {menu.map((m) => (
                <li key={m.key}>
                  <button
                    type="button"
                    onClick={() => { setMenuOpen(false); setPanel(m.key); }}
                    className="w-full px-4 py-3 text-start font-semibold text-[#1d2f52] hover:bg-[#fff8e4]"
                  >
                    {m.label}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="ابحث بالاسم أو كود الدخول"
        aria-label="بحث عن مخدوم"
        className="w-full min-w-0 rounded-xl border border-[#e9cfa3] bg-white px-4 py-3 text-base outline-none focus-visible:ring-2 focus-visible:ring-[#d4af37]"
      />
      {shown.length === 0 && <p className="text-sm text-slate-500">مفيش مخدومين.</p>}
      <ul className="divide-y divide-[#f1e4c8] overflow-hidden rounded-2xl border border-[#e9cfa3] bg-white">
        {shown.map((k) => (
          <li key={k.id}>
            <button type="button" onClick={() => setOpenKid(k)} className="flex w-full min-w-0 items-center justify-between gap-2 px-4 py-3 text-start hover:bg-[#fff8e4]">
              <span className="min-w-0 truncate font-bold text-[#1d2f52]">{k.full_name}</span>
              <span className="shrink-0 truncate text-xs text-[#806039]">{classes[k.class_id]?.name ?? ''}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ——— تعديل بيانات المخدوم من ملفه: الاسم والأسرة والفصل والتليفون والميلاد ———
// الحذف مش هنا (بيروح للأدمن للموافقة من شاشة المخدومين القديمة لحد ما نوصّله)
function ServantKidEdit({ kid, classList, onSaved }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(kid.full_name);
  const [family, setFamily] = useState('');
  const [classId, setClassId] = useState(String(kid.class_id ?? ''));
  const [phone, setPhone] = useState('');
  const [birth, setBirth] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!open) return;
    supabase.from('kids').select('family_name').eq('id', kid.id).maybeSingle().then(({ data }) => setFamily(data?.family_name ?? ''));
    supabase.from('kid_details').select('phone,birth_date').eq('kid_id', kid.id).maybeSingle().then(({ data }) => {
      setPhone(data?.phone ?? '');
      setBirth(data?.birth_date ?? '');
    });
  }, [open, kid.id]);

  async function save(e) {
    e.preventDefault();
    setErr('');
    setMsg('');
    setBusy(true);
    try {
      const { data, error } = await supabase.rpc('staff_update_kid', {
        p_kid_id: kid.id,
        p_full_name: name.trim(),
        p_family_name: family.trim() || null,
        p_class_id: Number(classId),
        p_phone: phone.trim() || null,
        p_birth_date: birth || null,
      });
      if (error) throw error;
      setMsg(data?.type === 'pending' ? 'اتبعت للأدمن للموافقة' : 'اتحفظ التعديل');
      await onSaved();
    } catch (ex) {
      setErr(ex.message ?? 'ما قدرناش نحفظ، جرّب تاني');
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="self-start rounded-xl bg-[#684a2c] px-5 py-2.5 font-bold text-white">
        تعديل البيانات
      </button>
    );
  }

  const inputCls = 'w-full rounded-xl border border-[#e9cfa3] bg-white px-4 py-2.5 outline-none focus-visible:ring-2 focus-visible:ring-[#d4af37]';
  return (
    <form onSubmit={save} className="flex flex-col gap-3 rounded-[1.5rem] border border-[#e9cfa3] bg-white p-5">
      <label className="flex flex-col gap-1 text-sm font-bold text-[#684a2c]">الاسم الثلاثي
        <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} required />
      </label>
      <label className="flex flex-col gap-1 text-sm font-bold text-[#684a2c]">الأسرة
        <input className={inputCls} value={family} onChange={(e) => setFamily(e.target.value)} />
      </label>
      <label className="flex flex-col gap-1 text-sm font-bold text-[#684a2c]">الفصل
        <select className={inputCls} value={classId} onChange={(e) => setClassId(e.target.value)} required>
          {classList.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm font-bold text-[#684a2c]">رقم ولي الأمر
        <input dir="ltr" className={inputCls} value={phone} onChange={(e) => setPhone(e.target.value)} />
      </label>
      <label className="flex flex-col gap-1 text-sm font-bold text-[#684a2c]">تاريخ الميلاد
        <input type="date" dir="ltr" className={inputCls} value={birth} onChange={(e) => setBirth(e.target.value)} />
      </label>
      {err && <p className="text-sm font-semibold text-red-600">{err}</p>}
      {msg && <p className="text-sm font-semibold text-emerald-700">{msg}</p>}
      <div className="flex gap-2">
        <button disabled={busy} className="rounded-xl bg-[#684a2c] px-5 py-2.5 font-bold text-white disabled:opacity-50">{busy ? '...' : 'احفظ'}</button>
        <button type="button" onClick={() => setOpen(false)} className="rounded-xl border border-[#e9cfa3] px-5 py-2.5 font-bold text-[#684a2c]">إلغاء</button>
      </div>
    </form>
  );
}

// ——— صفحات جاية قريب ———
export function ComingSoon({ title }) {
  return (
    <div className="rounded-2xl border border-dashed border-[#e9cfa3] bg-[#fff8e4] p-8 text-center">
      <p className="text-lg font-black text-[#1d2f52]">{title}</p>
      <p className="mt-2 text-sm font-semibold text-[#684a2c]">جاري الإضافة</p>
    </div>
  );
}

// ——— اقتراحات: الخادم بيبعت للأدمن ———
export function ServantSuggest() {
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  async function send(e) {
    e.preventDefault();
    setErr('');
    setMsg('');
    const text = body.trim();
    if (text.length < 2) return setErr('اكتب الاقتراح الأول');
    setBusy(true);
    try {
      const { error } = await supabase.from('suggestions').insert({ body: text });
      if (error) throw error;
      setBody('');
      setMsg('اتبعت الاقتراح للأدمن ✓');
    } catch (e2) {
      setErr(e2.message ?? 'ما قدرناش نبعت الاقتراح، جرّب تاني');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={send} className="flex flex-col gap-3">
      <h3 className="text-lg font-black text-[#1d2f52]">اقتراح للأدمن</h3>
      <textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        maxLength={2000}
        rows={5}
        placeholder="اكتب اقتراحك هنا"
        className="w-full rounded-xl border border-[#e9cfa3] bg-white px-4 py-3 outline-none focus-visible:ring-2 focus-visible:ring-[#d4af37]"
      />
      {err && <p className="text-sm font-semibold text-red-600">{err}</p>}
      {msg && <p className="text-sm font-semibold text-emerald-700">{msg}</p>}
      <button disabled={busy} className="self-start rounded-xl bg-[#684a2c] px-5 py-2.5 font-bold text-white disabled:opacity-50">
        {busy ? '...' : 'ابعت للأدمن'}
      </button>
    </form>
  );
}

// ——— الأدمن: قراية الاقتراحات ———
export function AdminSuggestions() {
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState('');

  async function load() {
    const { data, error } = await supabase
      .from('suggestions')
      .select('id, body, created_at, read_at, profiles:by_profile(display_name)')
      .order('created_at', { ascending: false });
    if (error) setErr(error.message);
    else setRows(data ?? []);
  }

  useEffect(() => { load(); }, []);

  async function markRead(id) {
    const { error } = await supabase.from('suggestions').update({ read_at: new Date().toISOString() }).eq('id', id);
    if (error) setErr(error.message);
    else load();
  }

  if (err) return <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-600">{err}</p>;
  if (!rows) return <p className="text-sm text-slate-500">جاري التحميل...</p>;
  if (rows.length === 0) return <p className="text-sm text-slate-500">مفيش اقتراحات لسه.</p>;

  return (
    <ul className="flex flex-col gap-3">
      {rows.map((r) => (
        <li key={r.id} className={`rounded-2xl border p-4 ${r.read_at ? 'border-slate-200 bg-white' : 'border-[#d4af37] bg-[#fff8e4]'}`}>
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <b className="text-[#1d2f52]">{r.profiles?.display_name ?? 'خادم'}</b>
            <span className="text-xs text-slate-500" dir="ltr">{new Date(r.created_at).toLocaleString('ar-EG')}</span>
          </div>
          <p className="mt-2 whitespace-pre-line text-sm leading-7 text-slate-700">{r.body}</p>
          {!r.read_at && (
            <button type="button" onClick={() => markRead(r.id)} className="mt-2 text-sm font-bold text-[#684a2c] underline">
              تعليم كمقروء
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}
