import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase.js';

// نقط فرق عدم التسجيل: الأدمن يختار فعالية ويوم، ويضيف 5 أو 10 نقط لمخدومين بالاسم
// اللي سجّل حضور أو اتضافله النقط قبل كده بيتقفل في القايمة
export default function AdminMissedPoints() {
  const [events, setEvents] = useState([]);
  const [eventId, setEventId] = useState('');
  const [date, setDate] = useState(todayCairo());
  const [points, setPoints] = useState(5);
  const [rows, setRows] = useState(null);
  const [picked, setPicked] = useState(new Set());
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!navigator.onLine) { setErr('أنت offline'); return; }
    supabase.from('events').select('id,name').eq('is_active', true).order('name')
      .then(({ data, error }) => {
        if (error) setErr(error.message);
        else setEvents(data ?? []);
      });
  }, []);

  useEffect(() => {
    if (!eventId || !date) { setRows(null); return; }
    setMsg(''); setErr(''); setPicked(new Set());
    supabase.rpc('missed_kids_status', { p_event_id: Number(eventId), p_date: date })
      .then(({ data, error }) => {
        if (error) setErr(error.message);
        else setRows(data ?? []);
      });
  }, [eventId, date]);

  const shown = useMemo(() => {
    if (!rows) return [];
    const q = search.trim();
    return rows.filter((r) => !q || r.full_name.includes(q));
  }, [rows, search]);

  const counts = useMemo(() => {
    const c = { registered: 0, granted: 0, open: 0 };
    (rows ?? []).forEach((r) => { c[r.status] = (c[r.status] ?? 0) + 1; });
    return c;
  }, [rows]);

  function toggle(id) {
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  function selectAllOpenShown() {
    setPicked(new Set(shown.filter((r) => r.status === 'open').map((r) => r.kid_id)));
  }

  async function submit() {
    setMsg(''); setErr('');
    if (picked.size === 0) return setErr('اختار مخدوم واحد على الأقل');
    setBusy(true);
    try {
      const { data, error } = await supabase.rpc('grant_missed_points', {
        p_event_id: Number(eventId),
        p_date: date,
        p_kid_ids: [...picked],
        p_points: points,
      });
      if (error) throw error;
      const skipped = data?.skipped ?? [];
      setMsg(`اتضاف ${points} نقطة لـ ${data?.granted ?? 0} مخدوم`);
      if (skipped.length) setErr(`اتتجاهلوا: ${skipped.join('، ')}`);
      const { data: fresh } = await supabase.rpc('missed_kids_status', { p_event_id: Number(eventId), p_date: date });
      setRows(fresh ?? []);
      setPicked(new Set());
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <h2 className="text-xl font-extrabold text-brand-900">🎁 نقط فرق عدم التسجيل</h2>

      {msg && <p className="rounded-xl bg-emerald-50 p-3 text-sm font-semibold text-emerald-700">{msg}</p>}
      {err && <p className="whitespace-pre-line rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-600">{err}</p>}

      <section className="grid gap-3 rounded-2xl bg-white p-5 shadow sm:grid-cols-3">
        <label className="space-y-1">
          <span className="text-sm font-semibold text-slate-600">الفعالية</span>
          <select className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2" value={eventId} onChange={(e) => setEventId(e.target.value)}>
            <option value="">اختار فعالية</option>
            {events.map((ev) => <option key={ev.id} value={ev.id}>{ev.name}</option>)}
          </select>
        </label>
        <label className="space-y-1">
          <span className="text-sm font-semibold text-slate-600">التاريخ</span>
          <input type="date" className="w-full rounded-xl border border-slate-300 px-3 py-2" value={date} max={todayCairo()} onChange={(e) => setDate(e.target.value)} />
        </label>
        <div className="space-y-1">
          <span className="text-sm font-semibold text-slate-600">النقط</span>
          <div className="flex gap-2">
            {[5, 10].map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPoints(p)}
                className={`flex-1 rounded-xl px-3 py-2 font-bold ${points === p ? 'bg-brand-700 text-white' : 'bg-slate-100 text-slate-700'}`}
              >
                {p} نقط
              </button>
            ))}
          </div>
        </div>
      </section>

      {rows && (
        <section className="space-y-3 rounded-2xl bg-white p-5 shadow">
          <div className="flex flex-wrap gap-3 text-sm">
            <span className="rounded-full bg-amber-50 px-3 py-1 font-semibold text-amber-800">مفتوح: {counts.open}</span>
            <span className="rounded-full bg-emerald-50 px-3 py-1 font-semibold text-emerald-700">اتضافله النقط: {counts.granted}</span>
            <span className="rounded-full bg-slate-100 px-3 py-1 font-semibold text-slate-600">سجّل حضور: {counts.registered}</span>
          </div>

          <div className="flex flex-wrap gap-2">
            <input
              className="flex-1 rounded-xl border border-slate-300 px-3 py-2"
              placeholder="ابحث بالاسم"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <button type="button" onClick={selectAllOpenShown} className="rounded-xl bg-slate-200 px-3 py-2 text-sm font-semibold">
              اختار كل المفتوحين
            </button>
          </div>

          <ul className="max-h-96 divide-y overflow-y-auto rounded-xl border border-slate-200">
            {shown.map((r) => {
              const disabled = r.status !== 'open';
              return (
                <li key={r.kid_id}>
                  <label className={`flex items-center gap-3 px-3 py-2 ${disabled ? 'opacity-50' : 'cursor-pointer hover:bg-slate-50'}`}>
                    <input
                      type="checkbox"
                      disabled={disabled}
                      checked={picked.has(r.kid_id)}
                      onChange={() => toggle(r.kid_id)}
                    />
                    <span className="flex-1 font-medium text-slate-800">{r.full_name}</span>
                    <span className="text-xs text-slate-400">{r.class_name}</span>
                    {r.status === 'registered' && <span className="text-xs text-slate-500">سجّل</span>}
                    {r.status === 'granted' && <span className="text-xs text-emerald-600">اتضافله</span>}
                  </label>
                </li>
              );
            })}
          </ul>

          <button
            type="button"
            onClick={submit}
            disabled={busy || picked.size === 0}
            className="w-full rounded-xl bg-brand-700 py-3 font-bold text-white disabled:opacity-50"
          >
            {busy ? '...' : `إضافة ${points} نقط لـ ${picked.size} مخدوم`}
          </button>
        </section>
      )}
    </div>
  );
}

function todayCairo() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
}
