import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import MessagesCenter from '../components/MessagesCenter.jsx';

const todayCairo = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
function previousFriday() {
  const date = new Date(`${todayCairo()}T12:00:00`);
  date.setDate(date.getDate() - ((date.getDay() - 5 + 7) % 7 || 7));
  return date.toLocaleDateString('en-CA');
}

const field = 'w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-800 outline-none transition focus:border-indigo-300 focus:bg-white focus:ring-4 focus:ring-indigo-100';
const primaryBtn = 'inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-indigo-700 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50';

function PrepCard({ accent, title, description, children }) {
  return (
    <section className="flex flex-col gap-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
      <div className="flex items-start gap-3">
        <span className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${accent}`} aria-hidden="true" />
        <div className="min-w-0">
          <h3 className="font-extrabold text-slate-900">{title}</h3>
          {description && <p className="mt-1 text-xs leading-relaxed text-slate-500">{description}</p>}
        </div>
      </div>
      <div className="flex flex-1 flex-col gap-3">{children}</div>
    </section>
  );
}

export default function AdminMessages() {
  const [events, setEvents] = useState([]);
  const [eventId, setEventId] = useState('');
  const [attendanceDate, setAttendanceDate] = useState(todayCairo());
  const [weekStart, setWeekStart] = useState(previousFriday());
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    supabase.from('events').select('id,name').order('name')
      .then(({ data, error: err }) => {
        if (err) return setError(err.message);
        setEvents(data ?? []);
        if (data?.length) setEventId(String(data[0].id));
      });
  }, []);

  async function run(task) {
    setBusy(true); setError(''); setNotice('');
    try { await task(); }
    catch (e) { setError(e.message ?? String(e)); }
    finally { setBusy(false); }
  }

  const prepareWelcome = () => run(async () => {
    const { data, error: callError } = await supabase.rpc('prepare_welcome_whatsapp_messages');
    if (callError) throw callError;
    const result = data?.[0] ?? {};
    setNotice(`تم تجهيز ${result.prepared_count ?? 0} رسالة ترحيب. بدون رقم واتساب: ${result.missing_phone_count ?? 0}.`);
  });

  const finalizeAttendance = () => run(async () => {
    if (!eventId) throw new Error('اختار الفعالية أولًا.');
    const { data, error: callError } = await supabase.rpc('finalize_attendance_whatsapp_messages', {
      p_event_id: Number(eventId), p_service_date: attendanceDate,
    });
    if (callError) throw callError;
    const result = data?.[0] ?? {};
    setNotice(`تم اعتماد ${result.scan_count ?? 0} حضورًا وتجهيز ${result.prepared_count ?? 0} رسالة. بدون رقم واتساب: ${result.missing_phone_count ?? 0}.${result.already_finalized ? ' كان الحضور معتمدًا من قبل؛ لم تتكرر الرسائل.' : ''}`);
  });

  const prepareWeekly = () => run(async () => {
    const { data, error: callError } = await supabase.rpc('prepare_weekly_whatsapp_messages', { p_week_start: weekStart });
    if (callError) throw callError;
    const result = data?.[0] ?? {};
    setNotice(`تم تجهيز ${result.prepared_count ?? 0} رسالة نتيجة أسبوعية. بدون رقم واتساب: ${result.missing_phone_count ?? 0}.`);
  });

  return (
    <div className="space-y-6">
      <header className="space-y-1.5">
        <h2 className="text-2xl font-extrabold tracking-tight text-slate-900">رسائل واتساب</h2>
        <p className="text-sm leading-relaxed text-slate-500">
          جهّز الرسائل من هنا، وبعدين ابعتها من واتساب الموبايل. بعد ما تبعتها اضغط "تم الإرسال" عشان تتسجّل.
        </p>
      </header>

      {notice && (
        <p className="rounded-2xl border border-emerald-100 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-700">{notice}</p>
      )}
      {error && (
        <p className="whitespace-pre-line rounded-2xl border border-rose-100 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-600">{error}</p>
      )}

      <div className="grid gap-4 md:grid-cols-3">
        <PrepCard accent="bg-sky-400" title="رسائل الترحيب" description="تتضمن كود الطفل الثابت، وتتجهز مرة واحدة لكل طفل له رقم.">
          <button onClick={prepareWelcome} disabled={busy} className={`${primaryBtn} mt-auto`}>
            تجهيز رسائل الترحيب
          </button>
        </PrepCard>

        <PrepCard accent="bg-amber-400" title="اعتماد الحضور" description="اختار الفعالية والتاريخ، وبعدين اعتمد الحضور.">
          <select value={eventId} onChange={(e) => setEventId(e.target.value)} className={field}>
            <option value="">اختار الفعالية</option>
            {events.map((event) => <option key={event.id} value={event.id}>{event.name}</option>)}
          </select>
          <input type="date" value={attendanceDate} onChange={(e) => setAttendanceDate(e.target.value)} className={field} />
          <button onClick={finalizeAttendance} disabled={busy || !eventId} className={`${primaryBtn} mt-auto`}>
            اعتماد الحضور وتجهيز الرسائل
          </button>
        </PrepCard>

        <PrepCard accent="bg-emerald-400" title="نتيجة الأسبوع" description="الأسبوع من الجمعة إلى الخميس. لازم يتعتمد حضور كل فعاليات الأسبوع الأول.">
          <input type="date" value={weekStart} onChange={(e) => setWeekStart(e.target.value)} className={field} />
          <button onClick={prepareWeekly} disabled={busy} className={`${primaryBtn} mt-auto`}>
            تجهيز رسائل النتيجة
          </button>
        </PrepCard>
      </div>

      <section className="space-y-4">
        <h3 className="text-lg font-extrabold text-slate-900">قايمة الرسائل</h3>
        <MessagesCenter />
      </section>
    </div>
  );
}
