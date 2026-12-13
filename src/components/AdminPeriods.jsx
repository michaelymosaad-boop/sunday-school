import SettingsGroup from './SettingsGroup.jsx';
import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase.js';

// فترات النقط — الأدمن بس: يبدأ فترة، ويختار الجلسات اللي تدخلها، ويشيل اللي مايدخلش
const cairoToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
const keyOf = (r) => `${r.event_id}|${r.service_date}`;

export default function AdminPeriods() {
  const [periods, setPeriods] = useState([]);
  const [totals, setTotals] = useState({});
  const [openRows, setOpenRows] = useState([]);

  const [editName, setEditName] = useState('');
  const [editStart, setEditStart] = useState('');

  const [newName, setNewName] = useState('');
  const [newStart, setNewStart] = useState(cairoToday());
  const [newRows, setNewRows] = useState(null);       // null = لسه ماتحملتش
  const [newPicked, setNewPicked] = useState(new Set());

  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const open = periods.find((p) => !p.ends_on) ?? null;

  async function loadPeriods() {
    const { data, error } = await supabase
      .from('point_periods')
      .select('id,name,starts_on,ends_on')
      .order('starts_on', { ascending: false });
    if (error) throw error;
    setPeriods(data ?? []);
    const pairs = await Promise.all(
      (data ?? []).map(async (p) => {
        const { data: t } = await supabase.rpc('period_points_total', { p_period_id: p.id });
        return [p.id, t ?? 0];
      })
    );
    setTotals(Object.fromEntries(pairs));
  }

  async function loadOpenRows(period) {
    if (!period) { setOpenRows([]); return; }
    const { data, error } = await supabase.rpc('period_candidate_sessions', { p_from: period.starts_on });
    if (error) throw error;
    setOpenRows(data ?? []);
  }

  async function refresh() {
    try {
      await loadPeriods();
    } catch (e) {
      setErr(e.message);
    }
  }

  useEffect(() => {
    if (!navigator.onLine) { setErr('أنت offline — الفترات بتظهر لما يرجع الاتصال'); return; }
    refresh();
  }, []);

  useEffect(() => {
    if (!open) { setOpenRows([]); return; }
    setEditName(open.name);
    setEditStart(open.starts_on);
    loadOpenRows(open).catch((e) => setErr(e.message));
  }, [open?.id]);

  async function run(fn) {
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      await fn();
      await refresh();
      if (open) await loadOpenRows(open);
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  // الجلسة في الفترة المفتوحة = checked، والأدمن بيشيلها أو يرجّعها
  function toggleOpenRow(r) {
    run(async () => {
      if (r.period_id === null) {
        const { error } = await supabase.rpc('period_add_session', { p_event_id: r.event_id, p_date: r.service_date });
        if (error) throw error;
      } else if (r.period_id === open?.id) {
        const { error } = await supabase.rpc('period_set_excluded', {
          p_event_id: r.event_id, p_date: r.service_date, p_excluded: !r.excluded,
        });
        if (error) throw error;
      }
    });
  }

  function saveOpenEdit(e) {
    e.preventDefault();
    run(async () => {
      const { error } = await supabase.rpc('period_update', {
        p_id: open.id, p_name: editName, p_starts_on: editStart,
      });
      if (error) throw error;
      setMsg('اتحفظ ✅');
    });
  }

  async function loadNewRows() {
    setErr('');
    setMsg('');
    try {
      const { data, error } = await supabase.rpc('period_candidate_sessions', { p_from: newStart });
      if (error) throw error;
      setNewRows(data ?? []);
      setNewPicked(new Set((data ?? []).map(keyOf)));   // الافتراضي: كله متحدد
    } catch (e) {
      setErr(e.message);
    }
  }

  function toggleNewPick(r) {
    setNewPicked((prev) => {
      const next = new Set(prev);
      const k = keyOf(r);
      if (next.has(k)) next.delete(k); else next.add(k);
      return next;
    });
  }

  function startNew(e) {
    e.preventDefault();
    if (!newRows) return setErr('اعرض الجلسات الأول');
    const chosen = newRows
      .filter((r) => newPicked.has(keyOf(r)))
      .map((r) => ({ event_id: r.event_id, service_date: r.service_date }));
    run(async () => {
      const { error } = await supabase.rpc('period_start', {
        p_name: newName, p_starts_on: newStart, p_sessions: chosen,
      });
      if (error) throw error;
      setMsg(`بدأت فترة "${newName}" ✅`);
      setNewName('');
      setNewRows(null);
      setNewPicked(new Set());
    });
  }

  const fmtDate = (d) => (d ? new Date(d + 'T12:00:00').toLocaleDateString('ar-EG', { day: 'numeric', month: 'short', year: 'numeric' }) : 'مفتوحة');

  return (
    <SettingsGroup title="📅 فترات النقط">
      <div className="space-y-5">
      <p className="text-sm text-slate-500">
        النقط في الترتيب بتتحسب للفترة المفتوحة بس. الحضور والشارات والتاريخ مش بيتمسحوا.
      </p>

      {msg && <p className="rounded-xl bg-emerald-50 p-3 text-sm font-semibold text-emerald-700">{msg}</p>}
      {err && <p className="whitespace-pre-line rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-600">{err}</p>}

      {/* الفترة الحالية */}
      <div className="space-y-3 rounded-xl border border-slate-200 p-4">
        <h3 className="font-bold text-slate-700">الفترة الحالية</h3>
        {!open ? (
          <p className="text-sm text-slate-500">مفيش فترة مفتوحة. ابدأ فترة من تحت، ولحد ما تبدأ الترتيب هيبقى فاضي.</p>
        ) : (
          <>
            <form onSubmit={saveOpenEdit} className="grid gap-2 sm:grid-cols-3">
              <input className="rounded-xl border border-slate-300 px-3 py-2 sm:col-span-1" value={editName} onChange={(e) => setEditName(e.target.value)} />
              <input type="date" className="rounded-xl border border-slate-300 px-3 py-2" value={editStart} onChange={(e) => setEditStart(e.target.value)} />
              <button disabled={busy} className="rounded-xl bg-slate-200 py-2 font-semibold disabled:opacity-50">حفظ الاسم والتاريخ</button>
            </form>
            <p className="text-sm text-slate-600">
              من {fmtDate(open.starts_on)} · مجموع النقط: <b>{totals[open.id] ?? 0}</b>
            </p>

            <p className="text-sm font-semibold text-slate-600">الجلسات (الفعاليات) اللي في الفترة:</p>
            {openRows.length === 0 && <p className="text-sm text-slate-400">مفيش جلسات لسه.</p>}
            <ul className="max-h-80 divide-y overflow-y-auto rounded-xl border border-slate-200">
              {openRows.map((r) => {
                const inOpen = r.period_id === open.id;
                const other = r.period_id !== null && !inOpen;
                const checked = r.period_id === null ? false : inOpen && !r.excluded;
                return (
                  <li key={keyOf(r)}>
                    <label className={`flex items-center gap-3 px-3 py-2 ${other ? 'opacity-50' : 'cursor-pointer hover:bg-slate-50'}`}>
                      <input type="checkbox" disabled={busy || other} checked={checked} onChange={() => toggleOpenRow(r)} />
                      <span className="flex-1 font-medium text-slate-800">{r.event_name}</span>
                      <span className="text-xs text-slate-400">{fmtDate(r.service_date)}</span>
                      {r.period_id === null && <span className="text-xs text-amber-600">مش في فترة</span>}
                      {other && <span className="text-xs text-slate-500">فترة تانية</span>}
                      {inOpen && r.excluded && <span className="text-xs text-red-500">مستبعدة</span>}
                    </label>
                  </li>
                );
              })}
            </ul>

          </>
        )}
      </div>

      {/* بدء فترة جديدة */}
      <form onSubmit={startNew} className="space-y-3 rounded-xl border border-slate-200 p-4">
        <h3 className="font-bold text-slate-700">بدء فترة جديدة</h3>
        <div className="grid gap-2 sm:grid-cols-3">
          <input
            className="rounded-xl border border-slate-300 px-3 py-2"
            placeholder="اسم الفترة (مثال: الترم الأول ٢٠٢٦)"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
          />
          <input type="date" className="rounded-xl border border-slate-300 px-3 py-2" value={newStart} onChange={(e) => { setNewStart(e.target.value); setNewRows(null); }} />
          <button type="button" onClick={loadNewRows} className="rounded-xl bg-slate-200 py-2 font-semibold">عرض الجلسات</button>
        </div>

        {newRows && (
          <>
            <p className="text-sm text-slate-600">
              اختار الجلسات اللي تدخل الفترة ({newPicked.size} من {newRows.length}). الجلسات اللي مش متحددة مش هتتحسب.
            </p>
            <ul className="max-h-80 divide-y overflow-y-auto rounded-xl border border-slate-200">
              {newRows.map((r) => (
                <li key={keyOf(r)}>
                  <label className="flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-slate-50">
                    <input type="checkbox" checked={newPicked.has(keyOf(r))} onChange={() => toggleNewPick(r)} />
                    <span className="flex-1 font-medium text-slate-800">{r.event_name}</span>
                    <span className="text-xs text-slate-400">{fmtDate(r.service_date)}</span>
                  </label>
                </li>
              ))}
              {newRows.length === 0 && <li className="p-3 text-center text-sm text-slate-400">مفيش جلسات من التاريخ ده</li>}
            </ul>
            <button
              type="submit"
              disabled={busy || !newName.trim()}
              className="w-full rounded-xl bg-brand-700 py-2 font-bold text-white disabled:opacity-50"
            >
              {busy ? '...' : 'ابدأ الفترة'}
            </button>
            <p className="text-xs text-slate-500">لو فيه فترة مفتوحة، هتتقفل قبل التاريخ ده بيوم.</p>
          </>
        )}
      </form>

      {/* الفترات السابقة */}
      <div className="space-y-2">
        <h3 className="font-bold text-slate-700">كل الفترات</h3>
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
          {periods.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
              <span className="font-semibold text-slate-800">{p.name}</span>
              <span className="text-xs text-slate-500">{fmtDate(p.starts_on)} ← {fmtDate(p.ends_on)}</span>
              <b className="text-brand-700">{totals[p.id] ?? 0}</b>
            </li>
          ))}
          {periods.length === 0 && <li className="p-3 text-center text-sm text-slate-400">لسه مفيش فترات</li>}
        </ul>
      </div>
      </div>
    </SettingsGroup>
  );
}
