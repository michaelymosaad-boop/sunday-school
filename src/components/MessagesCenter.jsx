import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { buildWhatsAppLink } from '../lib/whatsappLink.js';

// قايمة رسايل واتساب: أي خادم بصلاحية الرسائل يقدر يفتح الرسالة ويبعتها من واتساب الموبايل،
// وبعدين يضغط "تم الإرسال" عشان تتسجّل (مرة واحدة بس) باسمه.
// نصوص الرسايل بتتعدّل من هنا لو عنده صلاحية settings_page (أو أدمن).

function normalizePhone(value) {
  let phone = String(value ?? '').replace(/\D/g, '');
  if (phone.startsWith('00')) phone = phone.slice(2);
  if (phone.startsWith('0')) phone = `20${phone.slice(1)}`;
  return phone;
}

function fmtDate(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleString('ar-EG', { timeZone: 'Africa/Cairo', dateStyle: 'short', timeStyle: 'short' });
}

const TYPE_FILTERS = [
  ['all', 'الكل'],
  ['weekly', 'نتيجة الأسبوع'],
  ['attendance', 'اعتماد الحضور'],
  ['welcome', 'رسائل الترحيب'],
];

// كل نوع له لون مميز عشان العين تفرّق بسرعة
const KIND_STYLE = {
  welcome: { label: 'ترحيب', badge: 'bg-sky-50 text-sky-700 ring-sky-200' },
  attendance: { label: 'اعتماد الحضور', badge: 'bg-amber-50 text-amber-700 ring-amber-200' },
  weekly: { label: 'نتيجة الأسبوع', badge: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
};

const SENT_APP_LABEL = { normal: 'واتساب عادي', business: 'واتساب للأعمال' };

const TEMPLATE_INFO = {
  welcome: { title: 'رسالة الترحيب', hint: 'المتغيرات: {name} الاسم، {code} كود الدخول', accent: 'bg-sky-400' },
  attendance: { title: 'بعد اعتماد الحضور', hint: 'المتغيرات: {name} الاسم، {event} الفعالية، {date} التاريخ، {points} النقط', accent: 'bg-amber-400' },
  weekly_top: { title: 'نتيجة الأسبوع (من الأوائل 1-3)', hint: 'المتغيرات: {name} الاسم، {class_rank} الترتيب في الفصل، {service_rank} الترتيب في الخدمة', accent: 'bg-emerald-400' },
  weekly_rest: { title: 'نتيجة الأسبوع (باقي الخدام)', hint: 'المتغيرات: {name} الاسم، {class_rank} الترتيب في الفصل، {service_rank} الترتيب في الخدمة', accent: 'bg-teal-400' },
};

const fieldCls = 'w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-800 outline-none transition focus:border-indigo-300 focus:bg-white focus:ring-4 focus:ring-indigo-100';
const btnPrimary = 'inline-flex min-h-11 items-center justify-center rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-indigo-700 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50';
const btnWhatsapp = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-600 active:scale-[0.98]';
const btnGhost = 'inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-bold text-slate-700 transition hover:bg-slate-50 active:scale-[0.98] disabled:opacity-50';

function Templates() {
  const [open, setOpen] = useState(false);
  const [list, setList] = useState(null);
  const [drafts, setDrafts] = useState({});
  const [busyKind, setBusyKind] = useState(null);
  const [notice, setNotice] = useState('');
  const [err, setErr] = useState('');

  async function load() {
    const { data, error } = await supabase.rpc('whatsapp_templates_list');
    if (error) throw error;
    setList(data ?? []);
    setDrafts(Object.fromEntries((data ?? []).map((t) => [t.kind, t.body])));
  }

  useEffect(() => {
    if (!open || list) return;
    load().catch((e) => setErr(e.message));
  }, [open]);

  async function save(kind) {
    setBusyKind(kind);
    setErr('');
    setNotice('');
    try {
      const { error } = await supabase.rpc('save_whatsapp_template', { p_kind: kind, p_body: drafts[kind] ?? '' });
      if (error) throw error;
      setNotice(`تم حفظ ${TEMPLATE_INFO[kind].title}`);
      await load();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusyKind(null);
    }
  }

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex min-h-14 w-full items-center justify-between gap-3 px-4 py-3 text-start"
      >
        <span className="flex flex-col">
          <span className="font-extrabold text-slate-900">نصوص الرسايل</span>
          <span className="text-xs text-slate-500">عدّل الكلام اللي بيتبعت في كل نوع رسالة</span>
        </span>
        <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full bg-slate-100 text-slate-500 transition ${open ? 'rotate-180' : ''}`} aria-hidden="true">▾</span>
      </button>

      {open && (
        <div className="space-y-3 border-t border-slate-100 bg-slate-50/60 p-4">
          <p className="rounded-xl bg-white px-3 py-2 text-xs leading-relaxed text-slate-500 ring-1 ring-slate-200">
            التعديل بيطبق على الرسايل الجديدة. المسودات اللي لسه ما اتبعتتش بتتحدّث لما الأدمن يضغط زرار التجهيز.
          </p>
          {notice && <p className="rounded-xl bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-700">{notice}</p>}
          {err && <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-600">{err}</p>}

          {list === null ? (
            <p className="py-4 text-center text-sm text-slate-400">جاري التحميل...</p>
          ) : (
            list.map((t) => {
              const info = TEMPLATE_INFO[t.kind];
              const dirty = (drafts[t.kind] ?? '') !== t.body;
              return (
                <div key={t.kind} className="space-y-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200/70">
                  <div className="flex items-center gap-2">
                    <span className={`h-2 w-2 rounded-full ${info?.accent ?? 'bg-slate-300'}`} aria-hidden="true" />
                    <p className="font-bold text-slate-900">{info?.title ?? t.kind}</p>
                  </div>
                  <p className="text-xs leading-relaxed text-slate-500">{info?.hint}</p>
                  {t.can_edit ? (
                    <>
                      <textarea
                        rows={4}
                        className={fieldCls}
                        value={drafts[t.kind] ?? ''}
                        onChange={(e) => setDrafts((d) => ({ ...d, [t.kind]: e.target.value }))}
                      />
                      <div className="flex items-center justify-between gap-3">
                        <span className={`text-xs font-semibold ${dirty ? 'text-amber-600' : 'text-slate-400'}`}>
                          {dirty ? 'فيه تعديلات لسه متحفظتش' : 'كل التعديلات محفوظة'}
                        </span>
                        <button type="button" onClick={() => save(t.kind)} disabled={busyKind === t.kind || !dirty} className={btnPrimary}>
                          {busyKind === t.kind ? '...' : 'حفظ النص'}
                        </button>
                      </div>
                    </>
                  ) : (
                    <p className="whitespace-pre-line rounded-xl bg-slate-50 p-3 text-sm leading-relaxed text-slate-700">{t.body}</p>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}
    </section>
  );
}

export default function MessagesCenter() {
  const [status, setStatus] = useState('ready');
  const [rows, setRows] = useState(null);
  const [search, setSearch] = useState('');
  const [family, setFamily] = useState('');
  const [type, setType] = useState('all');
  const [busyId, setBusyId] = useState(null);
  const [notice, setNotice] = useState('');
  const [err, setErr] = useState('');
  const [openId, setOpenId] = useState(null);

  async function load() {
    const { data, error } = await supabase
      .from('whatsapp_message_outbox')
      .select('id, kind, recipient_name, recipient_phone, message, status, created_at, sent_at, sent_by_name, sent_app, kids(family_name)')
      .eq('status', status)
      .order('created_at', { ascending: false })
      .limit(500);
    if (error) throw error;
    setRows(data ?? []);
  }

  useEffect(() => {
    setRows(null);
    setErr('');
    setOpenId(null);
    load().catch((e) => setErr(e.message));
  }, [status]);

  const families = useMemo(() => {
    const set = new Set((rows ?? []).map((r) => r.kids?.family_name).filter(Boolean));
    return [...set].sort();
  }, [rows]);

  const counts = useMemo(() => {
    const c = { all: 0, weekly: 0, attendance: 0, welcome: 0 };
    for (const r of rows ?? []) {
      c.all += 1;
      if (c[r.kind] !== undefined) c[r.kind] += 1;
    }
    return c;
  }, [rows]);

  const shown = useMemo(() => {
    const q = search.trim();
    return (rows ?? []).filter((r) => {
      if (type !== 'all' && r.kind !== type) return false;
      if (family && r.kids?.family_name !== family) return false;
      if (!q) return true;
      const digits = q.replace(/\D/g, '');
      if (r.recipient_name?.includes(q)) return true;
      return digits.length > 0 && r.recipient_phone?.includes(digits);
    });
  }, [rows, search, family, type]);

  async function markSent(row) {
    setBusyId(row.id);
    setErr('');
    setNotice('');
    try {
      const { error } = await supabase.rpc('mark_whatsapp_sent', { p_id: row.id, p_app: 'unknown' });
      if (error) throw error;
      setNotice(`تم تسجيل رسالة ${row.recipient_name} كمرسلة`);
      setOpenId(null);
      await load();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-4">
      <Templates />

      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200/80 bg-white p-3 shadow-sm">
        <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
          {[['ready', 'مستنية الإرسال'], ['sent', 'اتبعتت']].map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setStatus(key)}
              aria-pressed={status === key}
              className={`min-h-10 rounded-lg px-3 text-sm font-bold transition ${status === key ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
          {TYPE_FILTERS.map(([key, label]) => {
            const active = type === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setType(key)}
                aria-pressed={active}
                className={`inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-xs font-bold transition ${active ? 'bg-indigo-600 text-white shadow-sm' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
              >
                {label}
                {rows && <span className={`rounded-full px-1.5 text-[11px] ${active ? 'bg-white/20' : 'bg-white text-slate-500'}`}>{counts[key]}</span>}
              </button>
            );
          })}
        </div>

        <div className="grid gap-2 sm:grid-cols-[1fr_200px]">
          <input
            type="search"
            className={fieldCls}
            placeholder="ابحث باسم أو رقم"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select className={fieldCls} value={family} onChange={(e) => setFamily(e.target.value)}>
            <option value="">كل الأسر</option>
            {families.map((f) => (
              <option key={f} value={f}>{f}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 px-1 text-xs text-slate-500">
        <span>{rows ? `معروض ${shown.length} من ${rows.length}` : ''}</span>
      </div>

      {notice && <p className="rounded-2xl border border-emerald-100 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-700">{notice}</p>}
      {err && <p className="rounded-2xl border border-rose-100 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-600">{err}</p>}

      {rows === null ? (
        <p className="py-10 text-center text-sm text-slate-400">جاري التحميل...</p>
      ) : shown.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white py-12 text-center">
          <p className="text-sm font-semibold text-slate-500">مفيش رسايل هنا</p>
          <p className="mt-1 text-xs text-slate-400">جرّب تغيّر الفلتر أو البحث</p>
        </div>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {shown.map((r) => {
            const link = buildWhatsAppLink(normalizePhone(r.recipient_phone), r.message);
            const open = openId === r.id;
            const kind = KIND_STYLE[r.kind] ?? { label: r.kind, badge: 'bg-slate-100 text-slate-600 ring-slate-200' };
            return (
              <li key={r.id} className="flex flex-col rounded-2xl border border-slate-200/80 bg-white shadow-sm transition hover:shadow-md">
                <button
                  type="button"
                  onClick={() => setOpenId(open ? null : r.id)}
                  aria-expanded={open}
                  className="flex min-h-16 w-full items-start justify-between gap-3 p-4 text-start"
                >
                  <span className="min-w-0 space-y-1.5">
                    <span className="block truncate text-base font-extrabold text-slate-900">{r.recipient_name}</span>
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                      {r.kids?.family_name && <span>{r.kids.family_name}</span>}
                      <span dir="ltr" className="font-mono">{r.recipient_phone}</span>
                    </span>
                    <span className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-bold ring-1 ring-inset ${kind.badge}`}>{kind.label}</span>
                  </span>
                  <span className={`mt-1 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-slate-100 text-xs text-slate-500 transition ${open ? 'rotate-180' : ''}`} aria-hidden="true">▾</span>
                </button>

                {status === 'sent' && (
                  <p className="mx-4 mb-3 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-700">
                    اتبعتت {fmtDate(r.sent_at)} بواسطة {r.sent_by_name || '—'}
                    {SENT_APP_LABEL[r.sent_app] ? ` · ${SENT_APP_LABEL[r.sent_app]}` : ''}
                  </p>
                )}

                {open && (
                  <div className="space-y-3 border-t border-slate-100 p-4">
                    <p className="whitespace-pre-line rounded-xl bg-slate-50 p-3 text-sm leading-relaxed text-slate-700">{r.message}</p>
                    {status === 'ready' && (
                      <div className="grid grid-cols-2 gap-2">
                        <a href={link} rel="noreferrer" className={btnWhatsapp}>
                          ابعت على واتساب
                        </a>
                        <button type="button" onClick={() => markSent(r)} disabled={busyId === r.id} className={btnPrimary}>
                          {busyId === r.id ? '...' : 'تم الإرسال'}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
