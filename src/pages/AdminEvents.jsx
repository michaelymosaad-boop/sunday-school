import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import EventServants from '../components/EventServants.jsx';
import { DAY_NAMES, WEEK_ORDER, DEFAULT_TIERS, todayCairo, dowOf, fmtDate, EventForm } from '../components/EventForm.jsx';

// الفعالية = اسم + جدول (أسبوعي / مرة واحدة / تواريخ محددة) + وقت + مراحل نقط.
// الإعدادات بتتخزن في "نسخ" كل نسخة سارية من تاريخ معين،
// فتعديل الفعالية بيأثر على الأيام الجاية بس، واللي اتسجل قبل كده بيفضل زي ما هو.

// النسخة السارية دلوقتي + أول نسخة جاية (لو فيه)
function pickVersions(versions, today) {
  const sorted = [...(versions ?? [])].sort((a, b) => a.effective_from.localeCompare(b.effective_from));
  const past = sorted.filter((v) => v.effective_from <= today);
  return { current: past.length ? past[past.length - 1] : sorted[0], next: sorted.find((v) => v.effective_from > today) };
}

function occursOn(v, dateStr) {
  if (!v) return false;
  if (v.kind === 'weekly') return v.weekdays.includes(dowOf(dateStr));
  return v.dates.includes(dateStr);
}

function describeSchedule(v) {
  if (!v) return '';
  if (v.kind === 'weekly') {
    const days = WEEK_ORDER.filter((d) => v.weekdays.includes(d)).map((d) => DAY_NAMES[d]);
    if (days.length === 7) return 'كل يوم';
    return days.length ? `كل ${days.join(' و')}` : 'من غير أيام';
  }
  if (v.kind === 'once') return v.dates[0] ? `مرة واحدة — ${fmtDate(v.dates[0])}` : 'مرة واحدة';
  return `${v.dates.length} تواريخ محددة`;
}

export default function AdminEvents() {
  const [events, setEvents] = useState([]);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [servantsOpenId, setServantsOpenId] = useState(null);
  const [openId, setOpenId] = useState(null); // فعالية واحدة مفتوحة في المرة

  function toggleOpen(id) {
    setOpenId((cur) => (cur === id ? null : id));
    setConfirmDeleteId(null);
  }

  async function load() {
    const { data, error } = await supabase
      .from('events')
      .select('id,name,description,is_active,event_versions(*)')
      .order('id', { ascending: false });
    if (error) throw error;
    setEvents(data);
  }

  useEffect(() => {
    if (!navigator.onLine) { setErr('أنت offline — البيانات بتظهر لما يرجع الاتصال'); return; }
    load().catch((e) => setErr(e.message));
  }, []);

  async function run(fn) {
    setBusy(true); setErr(''); setMsg('');
    try { await fn(); }
    catch (e) { setErr(e.message); }
    finally { setBusy(false); }
  }

  function versionRow(f) {
    return {
      kind: f.kind,
      weekdays: f.kind === 'weekly' ? f.weekdays : [],
      dates: f.kind === 'weekly' ? [] : f.dates,
      start_time: f.start,
      end_time: f.end || null,
      end_offset: f.endOffset ?? 0,
      tiers: f.tiers.map((t) => ({
        position: t.position,
        up_to_minutes: t.up_to_minutes === null || t.up_to_minutes === '' ? null : Number(t.up_to_minutes),
        points: Number(t.points),
      })),
    };
  }

  // ——— إضافة فعالية ———
  function addEvent(f) {
    run(async () => {
      const { data: ev, error } = await supabase
        .from('events')
        .insert({ name: f.name, description: f.description || null, start_time: f.start, end_time: f.end || null })
        .select('id')
        .single();
      if (error) throw error;
      const { error: vErr } = await supabase
        .from('event_versions')
        .insert({ event_id: ev.id, effective_from: todayCairo(), ...versionRow(f) });
      if (vErr) {
        await supabase.from('events').delete().eq('id', ev.id); // نرجّع زي ما كان لو النسخة فشلت
        throw vErr;
      }
      setMsg(`تم إضافة فعالية "${f.name}"`);
      setShowForm(false);
      await load();
    });
  }

  // ——— تعديل فعالية: نسخة جديدة سارية من تاريخ معين ———
  function saveEdit(ev, f) {
    run(async () => {
      const { error: nErr } = await supabase.from('events').update({ name: f.name, description: f.description || null }).eq('id', ev.id);
      if (nErr) throw nErr;

      const existing = (ev.event_versions ?? []).find((v) => v.effective_from === f.from);
      const row = versionRow(f);
      const { error } = existing
        ? await supabase.from('event_versions').update(row).eq('id', existing.id)
        : await supabase.from('event_versions').insert({ event_id: ev.id, effective_from: f.from, ...row });
      if (error) throw error;

      setMsg(`تم تعديل "${f.name}" من ${fmtDate(f.from)}`);
      setEditingId(null);
      await load();
    });
  }

  function toggleActive(ev) {
    run(async () => {
      const { error } = await supabase.from('events').update({ is_active: !ev.is_active }).eq('id', ev.id);
      if (error) throw error;
      setMsg(ev.is_active ? `تم إيقاف "${ev.name}"` : `تم تفعيل "${ev.name}"`);
      await load();
    });
  }

  function deleteEvent(ev) {
    run(async () => {
      const { error } = await supabase.from('events').delete().eq('id', ev.id);
      if (error) throw error;
      setConfirmDeleteId(null);
      setMsg(`تم حذف "${ev.name}"`);
      await load();
    });
  }

  const today = todayCairo();

  return (
    <div className="space-y-6">
      {msg && <p className="rounded-xl bg-emerald-50 p-3 font-semibold text-emerald-700">{msg}</p>}
      {err && <p className="rounded-xl bg-red-50 p-3 font-semibold text-red-600">{err}</p>}

      <section className="space-y-4 rounded-2xl bg-white p-5 shadow">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-extrabold text-brand-900">الفعاليات ({events.length})</h2>
          <button
            onClick={() => { setShowForm((v) => !v); setEditingId(null); }}
            className="rounded-xl bg-brand-700 px-4 py-2 font-bold text-white"
          >
            {showForm ? 'إلغاء' : '+ فعالية جديدة'}
          </button>
        </div>

        {showForm && (
          <EventForm
            title="فعالية جديدة"
            submitLabel="إضافة الفعالية"
            busy={busy}
            onSubmit={addEvent}
            showDescription
            initial={{
              name: '', kind: 'weekly', weekdays: [5], dates: [], start: '09:00', end: '11:00', tiers: DEFAULT_TIERS,
            }}
          />
        )}
      </section>

      {events.length === 0 && (
        <p className="text-center text-slate-500">مفيش فعاليات لسه — ابدأ بإضافة فعالية.</p>
      )}

      {events.map((ev) => {
        const { current, next } = pickVersions(ev.event_versions, today);
        const runsToday = ev.is_active && occursOn(current, today) && current.effective_from <= today;
        const open = openId === ev.id;
        const btn = 'flex h-10 w-full items-center justify-center rounded-xl px-3 text-sm font-bold transition disabled:opacity-50';

        return (
          <section
            key={ev.id}
            className={`min-w-0 overflow-hidden rounded-2xl border-r-4 bg-white shadow ${
              ev.is_active ? 'border-emerald-500' : 'border-slate-300'
            }`}
          >
            {/* رأس الفعالية: بيفتح ويقفل */}
            <button
              type="button"
              onClick={() => toggleOpen(ev.id)}
              aria-expanded={open}
              className="flex w-full min-w-0 items-start justify-between gap-3 p-4 text-start"
            >
              <div className="min-w-0 flex-1 space-y-1">
                <h3 className="flex flex-wrap items-center gap-2 break-words font-extrabold text-slate-800">
                  {ev.name}
                  {runsToday && (
                    <span className="rounded-lg bg-emerald-100 px-2 py-0.5 text-xs font-bold text-emerald-700">النهارده</span>
                  )}
                </h3>
                <p className="break-words text-sm text-slate-600">
                  <span className="font-semibold">{describeSchedule(current)}</span>
                  {' · '}
                  <span className="font-mono">
                    {current?.start_time?.slice(0, 5)}
                    {current?.end_time
                      ? ` → ${current.end_time.slice(0, 5)}${current.end_offset > 0 ? ` (بعد ${current.end_offset} يوم)` : ''}`
                      : ' (من غير نهاية)'}
                  </span>
                </p>
                <p className={`text-xs font-semibold ${ev.is_active ? 'text-emerald-600' : 'text-slate-400'}`}>
                  {ev.is_active ? '🟢 نشطة' : '⚪ موقوفة'}
                </p>
              </div>
              <span
                aria-hidden="true"
                className={`mt-1 shrink-0 text-lg text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`}
              >
                ⌄
              </span>
            </button>

            {open && (
              <div className="min-w-0 space-y-4 border-t border-slate-100 p-4">
                {next && (
                  <p className="break-words text-xs font-semibold text-amber-700">
                    من {fmtDate(next.effective_from)}: {describeSchedule(next)} · {next.start_time.slice(0, 5)}
                    {next.end_time ? ` → ${next.end_time.slice(0, 5)}` : ''}
                  </p>
                )}

                {current?.tiers?.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {[...current.tiers].sort((a, b) => a.position - b.position).map((t) => (
                      <div key={t.position} className="rounded-xl bg-slate-50 px-3 py-2 text-sm">
                        <span className="font-bold text-brand-700">{t.points} نقطة</span>
                        <span className="mx-1 text-slate-400">·</span>
                        <span className="text-slate-600">
                          {t.up_to_minutes != null ? `حتى ${t.up_to_minutes} دقيقة` : 'لحد نهاية الفعالية'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {/* الأزرار: شبكة مرتبة بمسافات ثابتة، ومفيش حاجة بتطلع بره الكارت */}
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <button
                    type="button"
                    onClick={() => setServantsOpenId(servantsOpenId === ev.id ? null : ev.id)}
                    aria-expanded={servantsOpenId === ev.id}
                    className={`${btn} bg-brand-50 text-brand-700`}
                  >
                    {servantsOpenId === ev.id ? 'إخفاء الخدام' : 'الخدام'}
                  </button>
                  <button
                    type="button"
                    onClick={() => { setEditingId(editingId === ev.id ? null : ev.id); setShowForm(false); }}
                    className={`${btn} bg-brand-50 text-brand-700`}
                  >
                    {editingId === ev.id ? 'إغلاق' : 'تعديل'}
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleActive(ev)}
                    disabled={busy}
                    className={`${btn} ${ev.is_active ? 'bg-slate-200 text-slate-700' : 'bg-emerald-600 text-white'}`}
                  >
                    {ev.is_active ? 'إيقاف' : 'تفعيل'}
                  </button>
                  {confirmDeleteId === ev.id ? (
                    <>
                      <button type="button" onClick={() => deleteEvent(ev)} disabled={busy} className={`${btn} bg-red-600 text-white`}>
                        تأكيد الحذف
                      </button>
                      <button type="button" onClick={() => setConfirmDeleteId(null)} className={`${btn} bg-slate-100 text-slate-600`}>
                        إلغاء
                      </button>
                    </>
                  ) : (
                    <button type="button" onClick={() => setConfirmDeleteId(ev.id)} className={`${btn} bg-red-50 text-red-600`}>
                      حذف
                    </button>
                  )}
                </div>

                {servantsOpenId === ev.id && <EventServants eventId={ev.id} eventName={ev.name} />}

                {editingId === ev.id && current && (
                  <EventForm
                    title="تعديل الفعالية"
                    submitLabel="حفظ التعديل"
                    busy={busy}
                    editing
                    onSubmit={(f) => saveEdit(ev, f)}
                    showDescription
                    initial={{
                      name: ev.name,
                      description: ev.description ?? '',
                      kind: current.kind,
                      weekdays: current.weekdays,
                      dates: current.dates,
                      start: current.start_time.slice(0, 5),
                      end: current.end_time?.slice(0, 5) ?? '',
                      endOffset: current.end_offset ?? 0,
                      tiers: current.tiers.length ? current.tiers : DEFAULT_TIERS,
                    }}
                  />
                )}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}

