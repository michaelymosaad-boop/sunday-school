import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase.js';

// اختيار الخدام اللي متعينين على فعالية واحدة: تحدد من قايمة واحدة وتحفظ مرة واحدة
export default function EventServants({ eventId, eventName }) {
  const [servants, setServants] = useState(null);
  const [selected, setSelected] = useState(() => new Set());
  const [initial, setInitial] = useState(() => new Set());
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    supabase
      .from('profiles')
      .select('id, display_name, is_active, staff_events(event_id)')
      .eq('role', 'servant')
      .order('display_name')
      .then(({ data, error }) => {
        if (error) {
          setErr(error.message);
          return;
        }
        const rows = data ?? [];
        setServants(rows);
        const on = new Set(rows.filter((s) => s.staff_events.some((se) => se.event_id === eventId)).map((s) => s.id));
        setSelected(on);
        setInitial(new Set(on));
      });
  }, [eventId]);

  const shown = useMemo(() => {
    if (!servants) return [];
    const q = query.trim();
    return q ? servants.filter((s) => (s.display_name ?? '').includes(q)) : servants;
  }, [servants, query]);

  const allShownSelected = shown.length > 0 && shown.every((s) => selected.has(s.id));
  const dirty = selected.size !== initial.size || [...selected].some((id) => !initial.has(id));

  function toggle(id) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleShown() {
    setSelected((prev) => {
      const next = new Set(prev);
      if (allShownSelected) shown.forEach((s) => next.delete(s.id));
      else shown.forEach((s) => next.add(s.id));
      return next;
    });
  }

  async function save() {
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      // بنضيف للي اتحدد جديد، ونشيل بس اللي اتشال من الاختيار (من غير ما نلمس فعاليات تانية)
      const toAdd = [...selected].filter((id) => !initial.has(id)).map((id) => ({ staff_id: id, event_id: eventId }));
      const toRemove = [...initial].filter((id) => !selected.has(id));

      if (toRemove.length > 0) {
        const { error } = await supabase.from('staff_events').delete().eq('event_id', eventId).in('staff_id', toRemove);
        if (error) throw error;
      }
      if (toAdd.length > 0) {
        const { error } = await supabase.from('staff_events').insert(toAdd);
        if (error) throw error;
      }

      setInitial(new Set(selected));
      setServants((rows) =>
        rows.map((s) => {
          const has = selected.has(s.id);
          const others = s.staff_events.filter((se) => se.event_id !== eventId);
          return { ...s, staff_events: has ? [...others, { event_id: eventId }] : others };
        })
      );
      setMsg(`تم حفظ خدام "${eventName}" (${selected.size})`);
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  if (err && !servants) return <p className="rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-600">{err}</p>;
  if (!servants) return <p className="text-sm text-slate-500">جاري التحميل...</p>;

  return (
    <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="font-bold text-slate-800">الخدام المتعينين ({selected.size} من {servants.length})</h4>
        <button
          type="button"
          onClick={save}
          disabled={busy || !dirty}
          className="rounded-xl bg-brand-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
        >
          {busy ? '...' : 'حفظ الخدام'}
        </button>
      </div>

      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="ابحث باسم الخادم"
        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-brand-500"
      />

      <label className="flex items-center gap-2 text-sm font-semibold text-slate-600">
        <input type="checkbox" className="h-4 w-4 accent-brand-700" checked={allShownSelected} onChange={toggleShown} disabled={shown.length === 0} />
        {query ? 'اختار كل النتايج' : 'اختار الكل'}
      </label>

      <ul className="grid max-h-80 gap-2 overflow-y-auto sm:grid-cols-2">
        {shown.map((s) => (
          <li key={s.id}>
            <label className="flex cursor-pointer items-center gap-2 rounded-xl bg-white p-3">
              <input type="checkbox" className="h-4 w-4 accent-brand-700" checked={selected.has(s.id)} onChange={() => toggle(s.id)} />
              <span className="min-w-0 flex-1 truncate font-semibold text-slate-700">{s.display_name}</span>
              {!s.is_active && <span className="text-xs text-slate-400">(موقوف)</span>}
            </label>
          </li>
        ))}
      </ul>
      {shown.length === 0 && <p className="py-4 text-center text-sm text-slate-500">مفيش خدام بالاسم ده</p>}

      {msg && <p className="text-sm font-semibold text-emerald-700">{msg}</p>}
      {err && <p className="text-sm font-semibold text-red-600">{err}</p>}
    </div>
  );
}
