import { useState } from 'react';

// فورم الفعالية (إضافة / تعديل) + الثوابت المشتركة: الأدمن والخادم بيستخدموه نفس الشكل
export const DAY_NAMES = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
export const WEEK_ORDER = [6, 0, 1, 2, 3, 4, 5]; // الأسبوع عندنا بيبدأ بالسبت
export const TIER_LABELS = ['في الموعد', 'متأخر شوية', 'متأخر'];

export const DEFAULT_TIERS = [
  { position: 1, up_to_minutes: 15, points: 10 },
  { position: 2, up_to_minutes: 30, points: 7 },
  { position: 3, up_to_minutes: null, points: 5 },
];

export const todayCairo = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
export const dowOf = (dateStr) => new Date(`${dateStr}T12:00:00`).getDay();
export const fmtDate = (d) =>
  new Date(`${d}T12:00:00`).toLocaleDateString('ar-EG', { weekday: 'short', day: 'numeric', month: 'short' });


/* ——— فورم الإضافة / التعديل ——— */
export function EventForm({ title, submitLabel, initial, busy, editing, onSubmit }) {
  const [name, setName] = useState(initial.name);
  const [kind, setKind] = useState(initial.kind);
  const [weekdays, setWeekdays] = useState(initial.weekdays);
  const [dates, setDates] = useState(initial.dates);
  const [dateInput, setDateInput] = useState('');
  const [start, setStart] = useState(initial.start);
  const [end, setEnd] = useState(initial.end);
  const [tiers, setTiers] = useState(
    [...initial.tiers].sort((a, b) => a.position - b.position).map((t) => ({ ...t }))
  );
  const [from, setFrom] = useState(todayCairo());
  const [localErr, setLocalErr] = useState('');

  function toggleDay(d) {
    setWeekdays((prev) => (prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d]));
  }

  function addDate() {
    if (!dateInput) return;
    setDates((prev) => (prev.includes(dateInput) ? prev : [...prev, dateInput].sort()));
    setDateInput('');
  }

  function submit(e) {
    e.preventDefault();
    const n = name.trim();
    if (!n) return setLocalErr('اكتب اسم الفعالية');
    if (kind === 'weekly' && weekdays.length === 0) return setLocalErr('اختار يوم واحد على الأقل');
    if (kind === 'once' && dates.length !== 1) return setLocalErr('اختار تاريخ الفعالية');
    if (kind === 'dates' && dates.length === 0) return setLocalErr('أضف تاريخ واحد على الأقل');
    if (end && end <= start) return setLocalErr('وقت النهاية لازم يكون بعد وقت البداية');
    if (tiers.some((t) => Number(t.points) < 0)) return setLocalErr('النقط لازم تكون صفر أو أكتر');
    setLocalErr('');
    onSubmit({ name: n, kind, weekdays, dates, start, end, tiers, from });
  }

  const chip = (on) =>
    `rounded-xl px-3 py-1.5 text-sm font-bold ${on ? 'bg-brand-700 text-white' : 'bg-white text-slate-600 shadow-sm'}`;

  return (
    <form onSubmit={submit} className="space-y-4 rounded-xl border border-brand-100 bg-brand-50 p-4">
      <h3 className="font-bold text-brand-800">{title}</h3>

      <label className="block space-y-1">
        <span className="text-sm font-semibold text-slate-600">اسم الفعالية</span>
        <input
          className="w-full rounded-xl border border-slate-300 px-3 py-2"
          placeholder="مثال: قداس الجمعة"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />
      </label>

      {/* نوع الفعالية */}
      <div className="space-y-2">
        <p className="text-sm font-semibold text-slate-600">بتتكرر إزاي؟</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={chip(kind === 'weekly')} onClick={() => setKind('weekly')}>أسبوعي</button>
          <button type="button" className={chip(kind === 'once')} onClick={() => { setKind('once'); setDates((d) => d.slice(0, 1)); }}>مرة واحدة</button>
          <button type="button" className={chip(kind === 'dates')} onClick={() => setKind('dates')}>تواريخ محددة</button>
        </div>

        {kind === 'weekly' && (
          <div className="flex flex-wrap gap-2">
            {WEEK_ORDER.map((d) => (
              <button key={d} type="button" className={chip(weekdays.includes(d))} onClick={() => toggleDay(d)}>
                {DAY_NAMES[d]}
              </button>
            ))}
          </div>
        )}

        {kind === 'once' && (
          <input
            type="date"
            className="rounded-xl border border-slate-300 px-3 py-2"
            value={dates[0] ?? ''}
            onChange={(e) => setDates(e.target.value ? [e.target.value] : [])}
          />
        )}

        {kind === 'dates' && (
          <div className="space-y-2">
            <div className="flex gap-2">
              <input
                type="date"
                className="rounded-xl border border-slate-300 px-3 py-2"
                value={dateInput}
                onChange={(e) => setDateInput(e.target.value)}
              />
              <button type="button" onClick={addDate} className="rounded-xl bg-brand-700 px-4 py-2 font-bold text-white">
                إضافة
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {dates.length === 0 && <span className="text-xs text-slate-400">لسه مفيش تواريخ</span>}
              {dates.map((d) => (
                <span key={d} className="flex items-center gap-1 rounded-lg bg-white px-2 py-1 text-sm shadow-sm">
                  {fmtDate(d)}
                  <button type="button" onClick={() => setDates((prev) => prev.filter((x) => x !== d))} className="font-bold text-red-500">
                    ✕
                  </button>
                </span>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block space-y-1">
          <span className="text-sm font-semibold text-slate-600">وقت البداية</span>
          <input type="time" className="w-full rounded-xl border border-slate-300 px-3 py-2" value={start} onChange={(e) => setStart(e.target.value)} required />
        </label>
        <label className="block space-y-1">
          <span className="text-sm font-semibold text-slate-600">وقت النهاية (بعده مفيش تسجيل)</span>
          <input type="time" className="w-full rounded-xl border border-slate-300 px-3 py-2" value={end} onChange={(e) => setEnd(e.target.value)} />
        </label>
      </div>

      {/* مراحل النقط */}
      <div className="space-y-2">
        <p className="text-sm font-semibold text-slate-600">مراحل النقط</p>
        {tiers.map((tier, i) => (
          <div key={tier.position} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white p-3">
            <span className="min-w-0 font-semibold text-slate-700">{TIER_LABELS[i] ?? `مرحلة ${i + 1}`}</span>
            <label className="flex flex-wrap items-center gap-1 text-sm text-slate-600">
              حتى
              <input
                type="number"
                min="0"
                className="w-16 min-w-0 rounded-lg border border-slate-300 px-2 py-1 text-center disabled:bg-slate-100"
                value={tier.up_to_minutes ?? ''}
                disabled={tier.up_to_minutes === null}
                placeholder="∞"
                onChange={(e) => {
                  const next = [...tiers];
                  next[i] = { ...next[i], up_to_minutes: e.target.value === '' ? null : Number(e.target.value) };
                  setTiers(next);
                }}
              />
              دقيقة
            </label>
            <label className="flex flex-wrap items-center gap-1 text-sm text-slate-600">
              <input
                type="number"
                min="0"
                className="w-16 min-w-0 rounded-lg border border-slate-300 px-2 py-1 text-center"
                value={tier.points}
                onChange={(e) => {
                  const next = [...tiers];
                  next[i] = { ...next[i], points: e.target.value === '' ? 0 : Number(e.target.value) };
                  setTiers(next);
                }}
              />
              نقطة
            </label>
          </div>
        ))}
        <p className="text-xs text-slate-400">المرحلة الأخيرة مفتوحة: بتاخد نقطها من بعد المرحلة اللي قبلها لحد نهاية الفعالية.</p>
      </div>

      {editing && (
        <label className="block space-y-1 rounded-xl bg-amber-50 p-3">
          <span className="text-sm font-bold text-amber-800">طبّق التعديل من تاريخ</span>
          <input
            type="date"
            className="w-full rounded-xl border border-amber-300 bg-white px-3 py-2"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            required
          />
          <span className="block text-xs text-amber-700">
            التعديل بيأثر من التاريخ ده وبعده بس. اللي اتسجل قبله ونقطه مبيتغيّروش.
          </span>
        </label>
      )}

      {localErr && <p className="text-sm font-semibold text-red-600">{localErr}</p>}

      <button disabled={busy} className="w-full rounded-xl bg-brand-700 py-2 font-bold text-white disabled:opacity-50">
        {busy ? '...' : submitLabel}
      </button>
    </form>
  );
}
