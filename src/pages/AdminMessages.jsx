import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import MessagesCenter from '../components/MessagesCenter.jsx';

const todayCairo = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
function previousFriday() {
  const date = new Date(`${todayCairo()}T12:00:00`);
  date.setDate(date.getDate() - ((date.getDay() - 5 + 7) % 7 || 7));
  return date.toLocaleDateString('en-CA');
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
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-extrabold text-brand-900">رسائل واتساب</h2>
        <p className="mt-1 text-sm text-slate-600">الموقع بيجهّز الرسالة وبيفتح واتساب برسالة جاهزة. اضغط إرسال من واتساب، وبعدين "تم الإرسال" عشان تتسجّل.</p>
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

      <section className="space-y-3 rounded-2xl bg-white p-5 shadow">
        <h3 className="text-lg font-extrabold text-brand-900">قايمة الرسائل</h3>
        <MessagesCenter />
      </section>
    </div>
  );
}
