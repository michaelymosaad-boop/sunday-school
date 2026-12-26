import { useState } from 'react';

export const ARABIC_MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const daysInMonth = (y, m) => new Date(y, m, 0).getDate();

// تاريخ بثلاث اختيارات (يوم / شهر / سنة) بدل خانة التاريخ الإنجليزي. القيمة YYYY-MM-DD أو ''
export function DateSelect({ value, onChange, id, fromYear, toYear }) {
  const current = value ? value.split('-').map(Number) : [];
  const [parts, setParts] = useState({ y: current[0] ?? '', m: current[1] ?? '', d: current[2] ?? '' });
  const thisYear = Number(todayCairoStr().slice(0, 4));
  const years = [];
  for (let y = fromYear ?? thisYear - 1; y <= (toYear ?? thisYear + 2); y++) years.push(y);
  if (parts.y && !years.includes(parts.y)) years.push(parts.y);
  years.sort((a, b) => a - b);
  const maxDay = parts.y && parts.m ? daysInMonth(parts.y, parts.m) : 31;

  function update(next) {
    setParts(next);
    const { y, m, d } = next;
    if (y && m && d && d <= daysInMonth(y, m)) {
      onChange(`${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
    } else {
      onChange('');
    }
  }

  const sel = 'rounded-xl border border-slate-300 bg-white px-2 py-2 text-sm';
  return (
    <div id={id} className="grid grid-cols-[1fr_1.6fr_1.1fr] gap-2">
      <select aria-label="اليوم" className={sel} value={parts.d} onChange={(e) => update({ ...parts, d: Number(e.target.value) || '' })}>
        <option value="">اليوم</option>
        {Array.from({ length: maxDay }, (_, i) => i + 1).map((d) => (
          <option key={d} value={d}>{d}</option>
        ))}
      </select>
      <select aria-label="الشهر" className={sel} value={parts.m} onChange={(e) => update({ ...parts, m: Number(e.target.value) || '' })}>
        <option value="">الشهر</option>
        {ARABIC_MONTHS.map((name, i) => (
          <option key={name} value={i + 1}>{name}</option>
        ))}
      </select>
      <select aria-label="السنة" className={sel} value={parts.y} onChange={(e) => update({ ...parts, y: Number(e.target.value) || '' })}>
        <option value="">السنة</option>
        {years.map((y) => (
          <option key={y} value={y}>{y}</option>
        ))}
      </select>
    </div>
  );
}
const todayCairoStr = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });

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

// عدد الأيام بين تاريخين، وإضافة أيام لتاريخ
const daysBetween = (a, b) => Math.round((new Date(`${b}T12:00:00`) - new Date(`${a}T12:00:00`)) / 86400000);
export const addDays = (d, n) => {
  const x = new Date(`${d}T12:00:00`);
  x.setDate(x.getDate() + n);
  return x.toLocaleDateString('en-CA');
};
// أول يوم أسبوعي من الأيام المختارة (حسب ترتيب الأسبوع عندنا)
const firstWeekday = (days) => WEEK_ORDER.find((d) => days.includes(d));


/* ——— فورم الإضافة / التعديل ———
   endOffset = عدد الأيام اللي بعد يوم البداية اللي الفعالية بتخلص فيه (0 = نفس اليوم) */
export function EventForm({ title, submitLabel, initial, busy, editing, onSubmit, showDescription = false }) {
  const [name, setName] = useState(initial.name);
  const [description, setDescription] = useState(initial.description ?? '');
  const [kind, setKind] = useState(initial.kind);
  const [weekdays, setWeekdays] = useState(initial.weekdays);
  const [dates, setDates] = useState(initial.dates);
  const [dateInput, setDateInput] = useState('');
  const [dateKey, setDateKey] = useState(0);
  const [start, setStart] = useState(initial.start);
  const [end, setEnd] = useState(initial.end);
  const initOffset = initial.endOffset ?? 0;
  const initFirstWd = firstWeekday(initial.weekdays ?? []);
  const [endDay, setEndDay] = useState(
    initOffset > 0 && initFirstWd !== undefined ? String((initFirstWd + initOffset) % 7) : ''
  );
  const [endDate, setEndDate] = useState(
    initOffset > 0 && initial.dates?.[0] ? addDays(initial.dates[0], initOffset) : ''
  );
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
    setDateKey((k) => k + 1); // بيفضّي خانات التاريخ
  }

  // بنحسب كام يوم بعد البداية الفعالية بتخلص. بيرجع رسالة خطأ كنص لو الاختيار غلط
  function calcOffset() {
    if (!end) return 0;
    if (kind === 'weekly') {
      const sd = firstWeekday(weekdays);
      if (endDay === '' || sd === undefined) return 0;
      return (Number(endDay) - sd + 7) % 7;
    }
    const first = kind === 'once' ? dates[0] : [...dates].sort()[0];
    if (!endDate || !first) return 0;
    const diff = daysBetween(first, endDate);
    if (diff < 0 || diff > 6) return 'تاريخ النهاية لازم يكون في خلال أسبوع من يوم البداية';
    return diff;
  }

  function submit(e) {
    e.preventDefault();
    const n = name.trim();
    if (!n) return setLocalErr('اكتب اسم الفعالية');
    if (kind === 'weekly' && weekdays.length === 0) return setLocalErr('اختار يوم واحد على الأقل');
    if (kind === 'once' && dates.length !== 1) return setLocalErr('اختار تاريخ الفعالية');
    if (kind === 'dates' && dates.length === 0) return setLocalErr('أضف تاريخ واحد على الأقل');
    const offset = calcOffset();
    if (typeof offset === 'string') return setLocalErr(offset);
    if (offset === 0 && end && end <= start) {
      return setLocalErr('وقت النهاية لازم يكون بعد وقت البداية، أو اختار اليوم اللي بتخلص فيه');
    }
    if (editing && !from) return setLocalErr('اختار تاريخ التطبيق');
    if (tiers.some((t) => Number(t.points) < 0)) return setLocalErr('النقط لازم تكون صفر أو أكتر');
    setLocalErr('');
    onSubmit({ name: n, description: description.trim(), kind, weekdays, dates, start, end, endOffset: offset, tiers, from });
  }

  const chip = (on) =>
    `rounded-xl px-3 py-1.5 text-sm font-bold ${on ? 'bg-brand-700 text-white' : 'bg-white text-slate-600 shadow-sm'}`;
  const firstDate = kind === 'once' ? dates[0] : [...dates].sort()[0];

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

      {showDescription && (
        <label className="block space-y-1">
          <span className="text-sm font-semibold text-slate-600">وصف الفعالية (اختياري، بيظهر للمخدوم)</span>
          <textarea
            className="w-full rounded-xl border border-slate-300 px-3 py-2"
            rows={3}
            placeholder="اكتب وصف مختصر للفعالية"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </label>
      )}

      {/* نوع الفعالية */}
      <div className="space-y-2">
        <p className="text-sm font-semibold text-slate-600">بتتكرر إزاي؟</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={chip(kind === 'weekly')} onClick={() => setKind('weekly')}>أسبوعي</button>
          <button type="button" className={chip(kind === 'once')} onClick={() => { setKind('once'); setDates((d) => d.slice(0, 1)); }}>مرة واحدة</button>
          <button type="button" className={chip(kind === 'dates')} onClick={() => setKind('dates')}>تواريخ محددة</button>
        </div>

        {kind === 'weekly' && (
          <div className="grid grid-cols-4 gap-2">
            {WEEK_ORDER.map((d) => (
              <button key={d} type="button" className={`${chip(weekdays.includes(d))} w-full text-center`} onClick={() => toggleDay(d)}>
                {DAY_NAMES[d]}
              </button>
            ))}
          </div>
        )}

        {kind === 'once' && (
          <DateSelect value={dates[0] ?? ''} onChange={(v) => setDates(v ? [v] : [])} />
        )}

        {kind === 'dates' && (
          <div className="space-y-2">
            <div className="flex gap-2">
              <div className="min-w-0 flex-1">
                <DateSelect key={dateKey} value={dateInput} onChange={setDateInput} />
              </div>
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

      {/* الفعالية اللي بتخلص يوم تاني */}
      {end && kind === 'weekly' && (
        <div className="space-y-2">
          <span className="block text-sm font-semibold text-slate-600">بتخلص يوم كام؟</span>
          <div className="grid grid-cols-4 gap-2">
            <button type="button" className={`${chip(endDay === '')} w-full text-center`} onClick={() => setEndDay('')}>
              نفس اليوم
            </button>
            {WEEK_ORDER.map((d) => (
              <button
                key={d}
                type="button"
                className={`${chip(endDay === String(d))} w-full text-center`}
                onClick={() => setEndDay(String(d))}
              >
                {DAY_NAMES[d]}
              </button>
            ))}
          </div>
          <span className="block text-xs text-slate-400">
            لو بتخلص يوم تاني (مثلاً من ٩ مساءً السبت لـ ٥ الصبح الأحد) اختار اليوم اللي بتخلص فيه.
          </span>
        </div>
      )}

      {end && (kind === 'once' || kind === 'dates') && (
        <div className="space-y-2">
          <span className="block text-sm font-semibold text-slate-600">تاريخ النهاية (لو بتخلص يوم تاني)</span>
          <DateSelect value={endDate} onChange={setEndDate} />
          <span className="block text-xs text-slate-400">
            سيبه فاضي لو بتخلص في نفس اليوم. {kind === 'dates' ? 'بيتحسب من أول تاريخ في القايمة.' : ''}
          </span>
        </div>
      )}

      {/* مراحل النقط */}
      <div className="space-y-2">
        <p className="text-sm font-semibold text-slate-600">مراحل النقط</p>
        {tiers.map((tier, i) => (
          <div key={tier.position} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white p-3">
            <span className="min-w-0 font-semibold text-slate-700">{TIER_LABELS[i] ?? `مرحلة ${i + 1}`}</span>
            <label className="flex flex-wrap items-center gap-1 text-sm text-slate-600">
              حتى
              {tier.up_to_minutes === null ? (
                <span className="font-semibold text-slate-500">نهاية الفعالية</span>
              ) : (
                <>
                  <input
                    type="number"
                    min="0"
                    className="w-16 min-w-0 rounded-lg border border-slate-300 px-2 py-1 text-center"
                    value={tier.up_to_minutes ?? ''}
                    onChange={(e) => {
                      const next = [...tiers];
                      next[i] = { ...next[i], up_to_minutes: e.target.value === '' ? 0 : Number(e.target.value) };
                      setTiers(next);
                    }}
                  />
                  دقيقة
                </>
              )}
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
          <DateSelect value={from} onChange={setFrom} />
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
