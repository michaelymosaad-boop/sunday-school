import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { friendlyError } from '../lib/errors.js';

// نوافذ صغيرة بتتفتح من ملخص اليوم: فروق النقط، ونقل الحضور
function ModalShell({ title, onClose, children }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center" onClick={onClose}>
      <div className="w-full max-w-sm space-y-4 rounded-2xl bg-white p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <h3 className="font-extrabold text-brand-900">{title}</h3>
        {children}
      </div>
    </div>
  );
}

export function BonusModal({ eventId, date, kid, onDone, onClose }) {
  const [points, setPoints] = useState(5);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  async function submit() {
    setBusy(true);
    setErr('');
    try {
      const { data, error } = await supabase.rpc('grant_missed_points', {
        p_event_id: eventId,
        p_date: date,
        p_kid_ids: [kid.id],
        p_points: points,
      });
      if (error) throw error;
      if (data?.type === 'pending') {
        onDone(`اتبعت طلب ${points} نقط لـ ${kid.full_name} للأدمن للموافقة`);
      } else if ((data?.skipped ?? []).length) {
        onDone(`${kid.full_name}: ${data.skipped.join('، ')}`);
      } else {
        onDone(`اتضاف ${points} نقط فروق لـ ${kid.full_name}`);
      }
    } catch (e) {
      setErr(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <ModalShell title={`فروق نقط — ${kid.full_name}`} onClose={onClose}>
      <div className="flex gap-2">
        {[5, 10].map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => setPoints(p)}
            className={`flex-1 rounded-xl py-3 font-bold ${points === p ? 'bg-brand-700 text-white' : 'bg-slate-100 text-slate-700'}`}
          >
            {p} نقط
          </button>
        ))}
      </div>
      {err && <p className="rounded-xl bg-red-50 p-2 text-sm font-semibold text-red-600">{err}</p>}
      <div className="flex gap-2">
        <button type="button" onClick={submit} disabled={busy} className="flex-1 rounded-xl bg-brand-700 py-2 font-bold text-white disabled:opacity-50">
          {busy ? '...' : 'تأكيد'}
        </button>
        <button type="button" onClick={onClose} className="flex-1 rounded-xl bg-slate-200 py-2 font-semibold">إلغاء</button>
      </div>
    </ModalShell>
  );
}

export function MoveModal({ scan, currentEventId, onDone, onClose }) {
  const [events, setEvents] = useState(null);
  const [target, setTarget] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    supabase.from('events').select('id,name').eq('is_active', true).order('name')
      .then(({ data, error }) => {
        if (error) setErr(friendlyError(error));
        else setEvents((data ?? []).filter((e) => e.id !== currentEventId));
      });
  }, [currentEventId]);

  async function submit() {
    if (!target) return setErr('اختار الفعالية');
    setBusy(true);
    setErr('');
    try {
      const { error } = await supabase.rpc('move_scan', { p_scan_id: scan.scan_id, p_event_id: Number(target) });
      if (error) throw error;
      const name = events.find((e) => String(e.id) === target)?.name ?? '';
      onDone(`اتنقل ${scan.full_name} لـ ${name}`);
    } catch (e) {
      setErr(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <ModalShell title={`نقل ${scan.full_name} لفعالية تانية`} onClose={onClose}>
      {events === null ? (
        <p className="text-center text-sm text-slate-400">جاري التحميل…</p>
      ) : events.length === 0 ? (
        <p className="text-center text-sm text-slate-400">مفيش فعاليات تانية</p>
      ) : (
        <ul className="max-h-64 space-y-1 overflow-y-auto">
          {events.map((ev) => (
            <li key={ev.id}>
              <label className="flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2 hover:bg-slate-50">
                <input type="radio" name="move-target" value={String(ev.id)} checked={target === String(ev.id)} onChange={(e) => setTarget(e.target.value)} />
                <span className="font-medium text-slate-800">{ev.name}</span>
              </label>
            </li>
          ))}
        </ul>
      )}
      {err && <p className="rounded-xl bg-red-50 p-2 text-sm font-semibold text-red-600">{err}</p>}
      <div className="flex gap-2">
        <button type="button" onClick={submit} disabled={busy || !target} className="flex-1 rounded-xl bg-brand-700 py-2 font-bold text-white disabled:opacity-50">
          {busy ? '...' : 'نقل'}
        </button>
        <button type="button" onClick={onClose} className="flex-1 rounded-xl bg-slate-200 py-2 font-semibold">إلغاء</button>
      </div>
    </ModalShell>
  );
}
