import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { WA_APPS, buildWhatsAppLink, getPreferredWaApp, setPreferredWaApp } from '../lib/whatsappLink.js';

// قايمة رسايل واتساب: الخادم بيفتح الرسالة من الواتساب اللي يختاره، وبعدين يسجّل إنها اتبعتت
// الرسالة بتتسجّل مرة واحدة بس، ومعاها اسم اللي بعت والتاريخ ونوع الواتساب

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

const KIND_LABEL = { welcome: 'ترحيب', attendance: 'بعد الفعالية', weekly: 'نتيجة الأسبوع' };

export default function MessagesCenter() {
  const [status, setStatus] = useState('ready');
  const [rows, setRows] = useState(null);
  const [search, setSearch] = useState('');
  const [family, setFamily] = useState('');
  const [app, setApp] = useState(getPreferredWaApp());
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
    load().catch((e) => setErr(e.message));
  }, [status]);

  const families = useMemo(() => {
    const set = new Set((rows ?? []).map((r) => r.kids?.family_name).filter(Boolean));
    return [...set].sort();
  }, [rows]);

  const shown = useMemo(() => {
    const q = search.trim();
    return (rows ?? []).filter((r) => {
      if (family && r.kids?.family_name !== family) return false;
      if (!q) return true;
      const digits = q.replace(/\D/g, '');
      if (r.recipient_name?.includes(q)) return true;
      return digits.length > 0 && r.recipient_phone?.includes(digits);
    });
  }, [rows, search, family]);

  function chooseApp(next) {
    setApp(next);
    setPreferredWaApp(next);
  }

  async function markSent(row) {
    setBusyId(row.id);
    setErr('');
    setNotice('');
    try {
      const { error } = await supabase.rpc('mark_whatsapp_sent', { p_id: row.id, p_app: app });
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

  const input = 'w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm';

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1 rounded-xl bg-slate-100 p-1">
          {[['ready', 'مستنية الإرسال'], ['sent', 'اتبعتت']].map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setStatus(key)}
              aria-pressed={status === key}
              className={`rounded-lg px-3 py-1.5 text-sm font-bold ${status === key ? 'bg-brand-700 text-white' : 'text-slate-600'}`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1 text-xs">
          <span className="text-slate-500">أرسل من:</span>
          {Object.entries(WA_APPS).map(([key, cfg]) => (
            <button
              key={key}
              type="button"
              onClick={() => chooseApp(key)}
              aria-pressed={app === key}
              className={`rounded-lg px-2.5 py-1 font-bold ${app === key ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-600'}`}
            >
              {cfg.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
        <input
          type="search"
          className={input}
          placeholder="ابحث باسم أو رقم"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select className={input} value={family} onChange={(e) => setFamily(e.target.value)}>
          <option value="">كل الأسر</option>
          {families.map((f) => (
            <option key={f} value={f}>{f}</option>
          ))}
        </select>
      </div>

      {rows && (
        <p className="text-xs text-slate-500">
          معروض {shown.length} من {rows.length}
        </p>
      )}
      {notice && <p className="rounded-xl bg-emerald-50 p-2 text-sm font-semibold text-emerald-700">{notice}</p>}
      {err && <p className="rounded-xl bg-red-50 p-2 text-sm font-semibold text-red-600">{err}</p>}

      {rows === null ? (
        <p className="text-sm text-slate-400">جاري التحميل...</p>
      ) : shown.length === 0 ? (
        <p className="py-6 text-center text-sm text-slate-400">مفيش رسايل هنا</p>
      ) : (
        <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
          {shown.map((r) => {
            const link = buildWhatsAppLink(normalizePhone(r.recipient_phone), r.message, app);
            const open = openId === r.id;
            return (
              <li key={r.id} className="space-y-2 p-3">
                <button type="button" onClick={() => setOpenId(open ? null : r.id)} className="flex w-full items-start justify-between gap-2 text-start">
                  <span className="min-w-0">
                    <span className="block font-bold text-slate-800">{r.recipient_name}</span>
                    <span className="block text-xs text-slate-500">
                      {r.kids?.family_name ? `${r.kids.family_name} · ` : ''}{r.recipient_phone} · {KIND_LABEL[r.kind] ?? r.kind}
                    </span>
                  </span>
                  <span className="shrink-0 text-xs text-slate-400">{open ? '▲' : '▼'}</span>
                </button>

                {status === 'sent' && (
                  <p className="text-xs text-emerald-700">
                    اتبعتت {fmtDate(r.sent_at)} بواسطة {r.sent_by_name || '—'}
                    {r.sent_app ? ` · ${WA_APPS[r.sent_app]?.label ?? ''}` : ''}
                  </p>
                )}

                {open && (
                  <div className="space-y-2 rounded-xl bg-slate-50 p-3">
                    <p className="whitespace-pre-line text-sm text-slate-700">{r.message}</p>
                    {status === 'ready' && (
                      <div className="flex flex-wrap gap-2">
                        <a href={link} rel="noreferrer" className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-bold text-white">
                          افتح واتساب ({WA_APPS[app].label})
                        </a>
                        <button
                          type="button"
                          onClick={() => markSent(r)}
                          disabled={busyId === r.id}
                          className="rounded-xl bg-brand-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
                        >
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
