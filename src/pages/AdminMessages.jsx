import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase.js';

const todayCairo = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
function previousFriday() {
  const date = new Date(`${todayCairo()}T12:00:00`);
  date.setDate(date.getDate() - ((date.getDay() - 5 + 7) % 7 || 7));
  return date.toLocaleDateString('en-CA');
}
function normalizePhone(value) {
  let phone = String(value ?? '').replace(/\D/g, '');
  if (phone.startsWith('00')) phone = phone.slice(2);
  if (phone.startsWith('0')) phone = `20${phone.slice(1)}`;
  return phone;
}

export default function AdminMessages() {
  const [events, setEvents] = useState([]);
  const [messages, setMessages] = useState([]);
  const [eventId, setEventId] = useState('');
  const [attendanceDate, setAttendanceDate] = useState(todayCairo());
  const [weekStart, setWeekStart] = useState(previousFriday());
  const [status, setStatus] = useState('ready');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [queueOpen, setQueueOpen] = useState(false);

  async function load() {
    const [eventResult, messageResult] = await Promise.all([
      supabase.from('events').select('id,name').order('name'),
      supabase.from('whatsapp_message_outbox').select('*').eq('status', status).order('created_at', { ascending: false }).limit(500),
    ]);
    if (eventResult.error) throw eventResult.error;
    if (messageResult.error) throw messageResult.error;
    setEvents(eventResult.data ?? []);
    setMessages(messageResult.data ?? []);
    if (!eventId && eventResult.data?.length) setEventId(String(eventResult.data[0].id));
  }

  useEffect(() => {
    if (!navigator.onLine) { setError('أنت offline — الرسائل بتظهر لما يرجع الاتصال'); return; }
    load().catch((e) => setError(e.message));
  }, [status]);

  async function run(task) {
    setBusy(true); setError(''); setNotice('');
    try { await task(); await load(); }
    catch (e) { setError(e.message ?? String(e)); }
    finally { setBusy(false); }
  }

  async function prepareWelcome() {
    await run(async () => {
      const { data, error: callError } = await supabase.rpc('prepare_welcome_whatsapp_messages');
      if (callError) throw callError;
      const result = data?.[0] ?? {};
      setNotice(`تم تجهيز ${result.prepared_count ?? 0} رسالة ترحيب. بدون رقم واتساب: ${result.missing_phone_count ?? 0}.`);
    });
  }

  async function finalizeAttendance() {
    await run(async () => {
      if (!eventId) throw new Error('اختار الفعالية أولًا.');
      const { data, error: callError } = await supabase.rpc('finalize_attendance_whatsapp_messages', {
        p_event_id: Number(eventId), p_service_date: attendanceDate,
      });
      if (callError) throw callError;
      const result = data?.[0] ?? {};
      setNotice(`تم اعتماد ${result.scan_count ?? 0} حضورًا وتجهيز ${result.prepared_count ?? 0} رسالة. بدون رقم واتساب: ${result.missing_phone_count ?? 0}.${result.already_finalized ? ' كان الحضور معتمدًا من قبل؛ لم تتكرر الرسائل.' : ''}`);
    });
  }

  async function prepareWeekly() {
    await run(async () => {
      const { data, error: callError } = await supabase.rpc('prepare_weekly_whatsapp_messages', { p_week_start: weekStart });
      if (callError) throw callError;
      const result = data?.[0] ?? {};
      setNotice(`تم تجهيز ${result.prepared_count ?? 0} رسالة نتيجة أسبوعية. بدون رقم واتساب: ${result.missing_phone_count ?? 0}.`);
    });
  }

  async function markSent(message) {
    await run(async () => {
      const { error: updateError } = await supabase.from('whatsapp_message_outbox')
        .update({ status: 'sent', sent_at: new Date().toISOString() }).eq('id', message.id);
      if (updateError) throw updateError;
      setNotice(`تم تسجيل رسالة ${message.recipient_name} كمرسلة.`);
    });
  }

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-extrabold text-brand-900">رسائل واتساب</h2>
        <p className="mt-1 text-sm text-slate-600">الموقع يجهّز الرسالة ويفتح محادثة واتساب؛ اضغط إرسال من واتساب، ثم سجّلها هنا كمرسلة.</p>
      </div>

      {notice && <p className="rounded-xl bg-emerald-50 p-3 font-semibold text-emerald-700">{notice}</p>}
      {error && <p className="whitespace-pre-line rounded-xl bg-red-50 p-3 font-semibold text-red-600">{error}</p>}

      <section className="grid gap-4 rounded-2xl bg-white p-5 shadow md:grid-cols-3">
        <div className="space-y-3 rounded-xl bg-slate-50 p-4">
          <h3 className="font-extrabold text-slate-800">رسائل الترحيب</h3>
          <p className="text-sm text-slate-600">تتضمن كود الطفل الثابت، وتُجهّز مرة واحدة لكل طفل له رقم.</p>
          <button onClick={prepareWelcome} disabled={busy} className="rounded-xl bg-brand-700 px-4 py-2 font-bold text-white disabled:opacity-50">تجهيز رسائل الترحيب</button>
        </div>
        <div className="space-y-3 rounded-xl bg-slate-50 p-4">
          <h3 className="font-extrabold text-slate-800">اعتماد الحضور</h3>
          <select value={eventId} onChange={(e) => setEventId(e.target.value)} className="w-full rounded-lg border border-slate-300 p-2">
            <option value="">اختار الفعالية</option>{events.map((event) => <option key={event.id} value={event.id}>{event.name}</option>)}
          </select>
          <input type="date" value={attendanceDate} onChange={(e) => setAttendanceDate(e.target.value)} className="w-full rounded-lg border border-slate-300 p-2" />
          <button onClick={finalizeAttendance} disabled={busy || !eventId} className="rounded-xl bg-brand-700 px-4 py-2 font-bold text-white disabled:opacity-50">اعتماد الحضور وتجهيز الرسائل</button>
        </div>
        <div className="space-y-3 rounded-xl bg-slate-50 p-4">
          <h3 className="font-extrabold text-slate-800">نتيجة الأسبوع</h3>
          <p className="text-sm text-slate-600">الأسبوع من الجمعة إلى الخميس. لا تُجهّز النتيجة قبل اعتماد حضور فعاليات الأسبوع.</p>
          <input type="date" value={weekStart} onChange={(e) => setWeekStart(e.target.value)} className="w-full rounded-lg border border-slate-300 p-2" />
          <button onClick={prepareWeekly} disabled={busy} className="rounded-xl bg-brand-700 px-4 py-2 font-bold text-white disabled:opacity-50">تجهيز رسائل النتيجة</button>
        </div>
      </section>

      {status === 'ready' && (
        <section className="space-y-3 rounded-2xl bg-white p-5 shadow">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-lg font-extrabold text-brand-900">الإرسال المتتالي</h3>
            {messages.length > 0 && (
              <button
                type="button"
                onClick={() => setQueueOpen((o) => !o)}
                className="rounded-xl bg-brand-700 px-4 py-2 font-bold text-white"
              >
                {queueOpen ? 'إخفاء' : `ابدأ الإرسال (${messages.length})`}
              </button>
            )}
          </div>
          {messages.length === 0 && (
            <p className="text-sm text-slate-500">مفيش رسائل جاهزة للإرسال. جهّز الرسائل من الأزرار فوق الأول (ترحيب أو حضور أو نتيجة أسبوعية).</p>
          )}
          {queueOpen && messages.length > 0 && <QueueSender messages={messages} busy={busy} onSent={markSent} />}
        </section>
      )}

      <section className="space-y-3 rounded-2xl bg-white p-5 shadow">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-lg font-extrabold text-brand-900">قائمة الرسائل</h3>
          <div className="flex gap-2">
            <button onClick={() => setStatus('ready')} className={`rounded-lg px-3 py-2 text-sm font-bold ${status === 'ready' ? 'bg-brand-700 text-white' : 'bg-slate-100'}`}>جاهزة ({status === 'ready' ? messages.length : 'عرض'})</button>
            <button onClick={() => setStatus('sent')} className={`rounded-lg px-3 py-2 text-sm font-bold ${status === 'sent' ? 'bg-brand-700 text-white' : 'bg-slate-100'}`}>مرسلة ({status === 'sent' ? messages.length : 'عرض'})</button>
          </div>
        </div>
        {messages.length === 0 && <p className="text-sm text-slate-500">لا توجد رسائل في هذه القائمة.</p>}
        <div className="space-y-3">
          {messages.map((message) => {
            const phone = normalizePhone(message.recipient_phone);
            const link = `https://wa.me/${phone}?text=${encodeURIComponent(message.message)}`;
            const kind = { welcome: 'ترحيب', attendance: 'حضور', weekly: 'نتيجة أسبوعية' }[message.kind];
            return <article key={message.id} className="space-y-2 rounded-xl border border-slate-200 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div><b>{message.recipient_name}</b><span className="ms-2 rounded-full bg-brand-50 px-2 py-1 text-xs font-bold text-brand-700">{kind}</span><span className="ms-2 text-sm text-slate-500" dir="ltr">{message.recipient_phone}</span></div>
                <div className="flex gap-2">
                  <a href={link} target="_blank" rel="noreferrer" className="rounded-lg bg-emerald-600 px-3 py-2 text-sm font-bold text-white">فتح واتساب</a>
                  {status === 'ready' && <button onClick={() => markSent(message)} disabled={busy} className="rounded-lg bg-slate-200 px-3 py-2 text-sm font-bold disabled:opacity-50">تم الإرسال</button>}
                </div>
              </div>
              <p className="whitespace-pre-line text-sm leading-7 text-slate-700">{message.message}</p>
            </article>;
          })}
        </div>
      </section>
    </div>
  );
}

// رسالة واحدة في كل مرة: تفتح واتساب بالرسالة جاهزة، وبعد الإرسال تدوس "تم" فتظهر اللي بعدها
function QueueSender({ messages, busy, onSent }) {
  const [skipped, setSkipped] = useState(0);
  const pending = messages.slice(skipped);
  const current = pending[0];

  if (!current) {
    return <p className="rounded-xl bg-emerald-50 p-3 font-semibold text-emerald-700">خلصت كل الرسائل في القايمة.</p>;
  }

  const phone = normalizePhone(current.recipient_phone);
  const link = `https://wa.me/${phone}?text=${encodeURIComponent(current.message)}`;

  return (
    <div className="space-y-3 rounded-xl border border-slate-200 p-4">
      <p className="text-sm text-slate-500">باقي {pending.length} من {messages.length}</p>
      <div className="flex flex-wrap items-center gap-2">
        <b className="text-slate-800">{current.recipient_name}</b>
        <span className="text-sm text-slate-500" dir="ltr">{current.recipient_phone}</span>
      </div>
      <p className="whitespace-pre-line rounded-lg bg-slate-50 p-3 text-sm leading-7 text-slate-700">{current.message}</p>
      <div className="flex flex-wrap gap-2">
        <a href={link} target="_blank" rel="noreferrer" className="rounded-lg bg-emerald-600 px-4 py-2 font-bold text-white">فتح واتساب</a>
        <button type="button" onClick={() => onSent(current)} disabled={busy} className="rounded-lg bg-brand-700 px-4 py-2 font-bold text-white disabled:opacity-50">تم الإرسال، التالي</button>
        <button type="button" onClick={() => setSkipped((n) => n + 1)} disabled={busy} className="rounded-lg bg-slate-200 px-4 py-2 font-bold disabled:opacity-50">تخطي</button>
      </div>
    </div>
  );
}
