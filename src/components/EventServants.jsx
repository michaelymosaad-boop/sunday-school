import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import CheckList from './CheckList.jsx';

// اختيار الخدام اللي متعينين على فعالية واحدة: تحدد من قايمة واحدة وتحفظ مرة واحدة
export default function EventServants({ eventId, eventName }) {
  const [servants, setServants] = useState(null);
  const [selected, setSelected] = useState(() => new Set());
  const [initial, setInitial] = useState(() => new Set());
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

  const items = (servants ?? []).map((s) => ({ id: s.id, label: s.display_name, sub: s.is_active ? '' : '(موقوف)' }));
  const dirty = selected.size !== initial.size || [...selected].some((id) => !initial.has(id));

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

      <CheckList
        items={items}
        selected={selected}
        onChange={setSelected}
        placeholder="ابحث باسم الخادم"
        emptyText="مفيش خدام بالاسم ده"
      />

      {msg && <p className="text-sm font-semibold text-emerald-700">{msg}</p>}
      {err && <p className="text-sm font-semibold text-red-600">{err}</p>}
    </div>
  );
}
