import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { PERM_LABEL, PERM_LIVE, PERM_VALUES, EVENT_ACTIONS } from '../lib/permissions.js';

// شاشة الصلاحيات في الإعدادات: كل صلاحية تتطبق على كل الخدام، أو على خدام معينين بس
export default function ServantPermissions() {
  const [servants, setServants] = useState(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');

  async function load() {
    const { data, error } = await supabase
      .from('profiles')
      .select('id, display_name, permissions')
      .eq('role', 'servant')
      .order('display_name');
    if (error) return setErr(error.message);
    setServants(data ?? []);
  }

  useEffect(() => {
    load();
  }, []);

  if (err) return <p role="alert" className="text-sm font-semibold text-red-600">{err}</p>;
  if (!servants) return <p className="text-sm text-slate-500">جاري التحميل...</p>;
  if (servants.length === 0) return <p className="text-sm text-slate-500">مفيش خدام مسجلين لسه.</p>;

  return (
    <div className="flex flex-col gap-4">
      {msg && <p className="rounded-xl bg-emerald-50 p-3 text-sm font-semibold text-emerald-700">{msg}</p>}
      {Object.keys(PERM_LABEL).map((key) => (
        <PermissionCard
          key={key}
          permKey={key}
          servants={servants}
          onSaved={(text) => { setMsg(text); load(); }}
          onError={(text) => setErr(text)}
        />
      ))}
    </div>
  );
}

function PermissionCard({ permKey, servants, onSaved, onError }) {
  // القيمة اللي هتتطبق (ممنوع / مباشرة / بموافقة الأدمن)
  const [value, setValue] = useState('direct');
  // الهدف: كل الخدام، ولا خدام معينين
  const [target, setTarget] = useState('all');
  // الخدام المختارين (في وضع "خدام معينين")، مبدئياً اللي عندهم الصلاحية دي متفعلة
  const [picked, setPicked] = useState(() => new Set(servants.filter((s) => (s.permissions?.[permKey] ?? 'none') !== 'none').map((s) => s.id)));
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false); // قايمة الخدام المعينين مقفولة لحد ما تفتحها
  // إجراءات الفعاليات: مبدئياً الكل (زي الأدمن)
  const [actions, setActions] = useState(() => new Set(EVENT_ACTIONS.map((a) => a.value)));

  function toggleAction(v) {
    setActions((prev) => {
      const next = new Set(prev);
      next.has(v) ? next.delete(v) : next.add(v);
      return next;
    });
  }

  const enabledCount = servants.filter((s) => (s.permissions?.[permKey] ?? 'none') !== 'none').length;

  function togglePick(id) {
    setPicked((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }

  async function save() {
    setBusy(true);
    try {
      // نحدد الخدام اللي هيتغيروا بس عشان الكتابة تبقى أقل
      const updates = servants.flatMap((s) => {
        const wanted = target === 'all' || picked.has(s.id) ? value : 'none';
        const next = { ...(s.permissions ?? {}), [permKey]: wanted };
        // تعديل الفعاليات: نوع الإجراءات (إضافة / تعديل / حذف)، بتتحفظ مع الصلاحية
        if (permKey === 'edit_event' && wanted !== 'none') next.event_actions = EVENT_ACTIONS.filter((a) => actions.has(a.value)).map((a) => a.value);
        if (JSON.stringify(next) === JSON.stringify(s.permissions ?? {})) return [];
        return [{ id: s.id, permissions: next }];
      });
      if (updates.length === 0) {
        onSaved(`مفيش تغيير في صلاحية "${PERM_LABEL[permKey]}"`);
        return;
      }
      const results = await Promise.all(
        updates.map((u) => supabase.from('profiles').update({ permissions: u.permissions }).eq('id', u.id)),
      );
      const failed = results.find((r) => r.error);
      if (failed) throw failed.error;
      onSaved(`اتحفظت صلاحية "${PERM_LABEL[permKey]}" (${updates.length} خادم)`);
    } catch (e) {
      onError(`ما قدرناش نحفظ "${PERM_LABEL[permKey]}": ${e.message}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="flex flex-col gap-3 rounded-2xl bg-white p-5 shadow">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-extrabold text-brand-900">
          {PERM_LABEL[permKey]}
          {!PERM_LIVE[permKey] && <span className="ms-2 text-xs font-normal text-slate-400">(لسه مش متفعلة)</span>}
        </h3>
        <span className="text-xs text-slate-500">متفعلة عند {enabledCount} من {servants.length}</span>
      </div>

      {permKey === 'edit_event' && (
        <div className="flex flex-col gap-2">
          <p className="text-sm font-semibold text-slate-600">الإجراءات المسموحة:</p>
          <div className="flex flex-wrap gap-2">
            {EVENT_ACTIONS.map((a) => (
              <label key={a.value} className="flex cursor-pointer items-center gap-1.5 rounded-xl bg-slate-50 px-3 py-1.5 text-sm font-semibold text-slate-700">
                <input
                  type="checkbox"
                  className="h-4 w-4 rounded accent-brand-700"
                  checked={actions.has(a.value)}
                  onChange={() => toggleAction(a.value)}
                />
                {a.label}
              </label>
            ))}
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <select
          className="rounded-xl border border-slate-300 bg-white px-3 py-1.5"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          disabled={busy}
          aria-label="نوع الصلاحية"
        >
          {PERM_VALUES.filter((v) => v.value !== 'none').map((v) => (
            <option key={v.value} value={v.value}>{v.label}</option>
          ))}
        </select>

        <label className="flex items-center gap-1.5 text-sm font-semibold text-slate-700">
          <input type="radio" name={`target-${permKey}`} checked={target === 'all'} onChange={() => setTarget('all')} className="accent-brand-700" />
          للكل
        </label>
        <label className="flex items-center gap-1.5 text-sm font-semibold text-slate-700">
          <input type="radio" name={`target-${permKey}`} checked={target === 'some'} onChange={() => setTarget('some')} className="accent-brand-700" />
          خدام معينين
        </label>
      </div>

      {target === 'some' && (
        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            className="self-start rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm font-bold text-slate-700"
          >
            {open ? 'قفل القايمة' : `اختار الخدام (${picked.size} متختار)`}
          </button>
          {open && (
            <div className="grid max-h-72 gap-2 overflow-y-auto pe-1 sm:grid-cols-2">
              {servants.map((s) => (
                <label key={s.id} className="flex cursor-pointer items-center gap-2 rounded-xl bg-slate-50 p-2.5">
                  <input
                    type="checkbox"
                    className="h-4 w-4 rounded accent-brand-700"
                    checked={picked.has(s.id)}
                    onChange={() => togglePick(s.id)}
                  />
                  <span className="font-semibold text-slate-700">{s.display_name}</span>
                </label>
              ))}
            </div>
          )}
        </div>
      )}

      <button
        type="button"
        onClick={save}
        disabled={busy}
        className="self-start rounded-xl bg-brand-700 px-4 py-2 font-bold text-white disabled:opacity-50"
      >
        {busy ? '...' : 'احفظ'}
      </button>
    </section>
  );
}
