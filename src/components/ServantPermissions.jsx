import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { PERM_LABEL, PERM_LIVE, PERM_VALUES, EVENT_ACTIONS } from '../lib/permissions.js';
import CheckList from './CheckList.jsx';
import SettingsGroup, { SettingsAccordion } from './SettingsGroup.jsx';

// شاشة الصلاحيات في الإعدادات: كل صلاحية تتطبق على كل الخدام، أو على خدام معينين بس
// صلاحية الأدمن: الأدمن الأساسي بس اللي يدّيها أو يشيلها. الخادم بيها بيتعامل كأدمن داخل البرنامج
function AdminRoleCard({ servants, onReload }) {
  const [picked, setPicked] = useState(() => new Set(servants.filter((s) => s.permissions?.admin === 'direct').map((s) => s.id)));
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null);

  async function save() {
    const changed = servants.filter((s) => (s.permissions?.admin === 'direct') !== picked.has(s.id));
    if (changed.length === 0) return setNote({ ok: true, text: 'مفيش تغيير عن اللي متحفظ' });
    setBusy(true);
    setNote(null);
    try {
      const results = await Promise.all(
        changed.map((s) => {
          const next = { ...(s.permissions ?? {}) };
          if (picked.has(s.id)) next.admin = 'direct';
          else delete next.admin;
          return supabase.from('profiles').update({ permissions: next }).eq('id', s.id);
        })
      );
      const failed = results.find((r) => r.error);
      if (failed) throw failed.error;
      setNote({ ok: true, text: `اتحفظ ✓ (${changed.length} تغيير)` });
      onReload();
    } catch (e) {
      setNote({ ok: false, text: `ما قدرناش نحفظ: ${e.message}` });
    } finally {
      setBusy(false);
    }
  }

  return (
    <SettingsGroup
      id="admin_role"
      title={
        <span className="flex min-w-0 flex-1 items-center justify-between gap-2">
          <span>صلاحية الأدمن</span>
          <span className="text-xs font-normal text-slate-400">{picked.size} خادم أدمن</span>
        </span>
      }
    >
      <p className="text-xs text-slate-500">
        الخادم بصلاحية أدمن بيتعامل كأدمن داخل البرنامج، وبيغطّي كل الصلاحيات التانية. ده بيديره الأدمن الأساسي بس.
      </p>
      <CheckList
        items={servants.map((s) => ({ id: s.id, label: s.display_name }))}
        selected={picked}
        onChange={setPicked}
        emptyText="مفيش خدام بالاسم ده"
      />
      <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
        {note && <span className={`text-xs font-semibold ${note.ok ? 'text-emerald-700' : 'text-red-600'}`}>{note.text}</span>}
        <button type="button" onClick={save} disabled={busy} className="rounded-xl bg-brand-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">
          {busy ? 'جاري الحفظ...' : 'حفظ'}
        </button>
      </div>
    </SettingsGroup>
  );
}

export default function ServantPermissions({ canSetAdmin = false }) {
  const [servants, setServants] = useState(null);
  const [err, setErr] = useState('');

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
    // كل صلاحية قسم قابل للفتح والقفل، وفتح واحدة بيقفل اللي قبلها
    <SettingsAccordion level="sub">
      <div className="flex flex-col gap-2">
        {canSetAdmin && <AdminRoleCard servants={servants} onReload={load} />}
        {Object.keys(PERM_LABEL).map((key) => (
          <PermissionCard
            key={key}
            permKey={key}
            servants={servants}
            onReload={load}
          />
        ))}
      </div>
    </SettingsAccordion>
  );
}

// مجموعة أزرار واحدة مختارة (زي التبويب)
function Segment({ options, value, onChange, disabled = false }) {
  return (
    <div className="inline-flex max-w-full flex-wrap gap-1 rounded-xl bg-slate-100 p-1">
      {options.map((o) => {
        const active = value === o.value;
        return (
          <button
            key={o.value}
            type="button"
            disabled={disabled}
            aria-pressed={active}
            onClick={() => onChange(o.value)}
            className={`rounded-lg px-3 py-1.5 text-sm font-semibold transition disabled:opacity-50 ${
              active ? 'bg-white text-brand-900 shadow-sm' : 'text-slate-500'
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

function PermissionCard({ permKey, servants, onReload }) {
  // رسالة الحفظ بتظهر جوه الكارت، تحت زرار حفظ
  const [note, setNote] = useState(null); // { ok, text }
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

  const enabledCount = servants.filter((s) => (s.permissions?.[permKey] ?? 'none') !== 'none').length;
  const valueOptions = PERM_VALUES.filter((v) => v.value !== 'none');
  const scopeOptions = [
    { value: 'all', label: 'للكل' },
    { value: 'some', label: 'خدام معينين' },
  ];

  function toggleAction(v) {
    setActions((prev) => {
      const next = new Set(prev);
      next.has(v) ? next.delete(v) : next.add(v);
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
        setNote({ ok: true, text: 'مفيش تغيير عن اللي متحفظ' });
        return;
      }
      const results = await Promise.all(
        updates.map((u) => supabase.from('profiles').update({ permissions: u.permissions }).eq('id', u.id)),
      );
      const failed = results.find((r) => r.error);
      if (failed) throw failed.error;
      setNote({ ok: true, text: `اتحفظ ✓ (${updates.length} خادم)` });
      onReload();
    } catch (e) {
      setNote({ ok: false, text: `ما قدرناش نحفظ: ${e.message}` });
    } finally {
      setBusy(false);
    }
  }

  return (
    <SettingsGroup
      id={permKey}
      title={
        <span className="flex min-w-0 flex-1 items-center justify-between gap-2">
          <span className="flex flex-wrap items-center gap-2">
            {PERM_LABEL[permKey]}
            {!PERM_LIVE[permKey] && <span className="rounded-md bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-700">قريباً</span>}
          </span>
          <span className="shrink-0 text-xs font-normal text-slate-400">{enabledCount} من {servants.length}</span>
        </span>
      }
    >
      <div className="flex flex-col gap-1.5">
        <span className="text-xs font-semibold text-slate-500">الصلاحية</span>
        <Segment options={valueOptions} value={value} onChange={setValue} disabled={busy} />
      </div>

      <div className="flex flex-col gap-1.5">
        <span className="text-xs font-semibold text-slate-500">تنطبق على</span>
        <Segment options={scopeOptions} value={target} onChange={setTarget} disabled={busy} />
      </div>

      {target === 'some' && (
        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            className="self-start text-sm font-semibold text-brand-700 hover:underline"
          >
            {open ? 'إخفاء القايمة' : `اختار الخدام (${picked.size})`}
          </button>
          {open && (
            <CheckList
              items={servants.map((s) => ({ id: s.id, label: s.display_name }))}
              selected={picked}
              onChange={setPicked}
              emptyText="مفيش خدام بالاسم ده"
            />
          )}
        </div>
      )}

      {permKey === 'edit_event' && (
        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-semibold text-slate-500">الإجراءات المسموحة</span>
          <div className="flex flex-wrap gap-1.5">
            {EVENT_ACTIONS.map((a) => {
              const on = actions.has(a.value);
              return (
                <button
                  key={a.value}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggleAction(a.value)}
                  className={`rounded-full border px-3 py-1 text-sm font-semibold transition ${
                    on ? 'border-brand-700 bg-brand-700 text-white' : 'border-slate-300 bg-white text-slate-500'
                  }`}
                >
                  {a.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="flex flex-col items-end gap-2">
        <button
          type="button"
          onClick={save}
          disabled={busy}
          className="rounded-xl bg-brand-700 px-5 py-2 text-sm font-bold text-white disabled:opacity-50"
        >
          {busy ? 'جاري الحفظ...' : 'حفظ'}
        </button>
        {note && (
          <p role="status" className={`text-sm font-semibold ${note.ok ? 'text-emerald-700' : 'text-red-600'}`}>
            {note.text}
          </p>
        )}
      </div>
    </SettingsGroup>
  );
}
