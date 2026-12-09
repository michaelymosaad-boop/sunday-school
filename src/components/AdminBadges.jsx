import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { BADGE_META, SOURCE_LABEL } from '../lib/badges.js';

// لوحة الشارات للأدمن: تعريف الشارات، والقواعد التلقائية، والإعطاء اليدوي، وكل الشارات الممنوحة
const cairoToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
const EMPTY_FORM = {
  name: '', badge_type: 'bronze', month_label: '', kind: 'manual',
  rule_mode: 'all', rule_event_id: '', rule_min_count: '', rule_from: cairoToday(), rule_to: cairoToday(),
};

export default function AdminBadges() {
  const [defs, setDefs] = useState([]);
  const [events, setEvents] = useState([]);
  const [kids, setKids] = useState([]);
  const [classes, setClasses] = useState([]);
  const [awards, setAwards] = useState(null);

  const [form, setForm] = useState(EMPTY_FORM);
  const [awardDefId, setAwardDefId] = useState('');
  const [awardPicked, setAwardPicked] = useState(new Set());
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');

  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  async function loadAll() {
    const [d, ev, k, c, a] = await Promise.all([
      supabase.from('badge_defs').select('*').order('created_at', { ascending: false }),
      supabase.from('events').select('id,name').order('name'),
      supabase.from('kids').select('id,full_name,class_id').eq('is_active', true).order('full_name'),
      supabase.from('classes').select('id,name').order('name'),
      supabase.rpc('admin_badge_awards'),
    ]);
    const firstErr = [d, ev, k, c, a].find((r) => r.error)?.error;
    if (firstErr) throw firstErr;
    setDefs(d.data ?? []);
    setEvents(ev.data ?? []);
    setKids(k.data ?? []);
    setClasses(c.data ?? []);
    setAwards(a.data ?? []);
  }

  useEffect(() => {
    if (!navigator.onLine) { setErr('أنت offline — الشارات بتظهر لما يرجع الاتصال'); return; }
    loadAll().catch((e) => setErr(e.message));
  }, []);

  async function run(fn, okText) {
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      await fn();
      if (okText) setMsg(okText);
      await loadAll();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  function createDef(e) {
    e.preventDefault();
    if (!form.name.trim()) return setErr('اكتب اسم الشارة');
    if (form.kind === 'rule') {
      if (!form.rule_from || !form.rule_to || form.rule_to < form.rule_from) return setErr('الفترة مش صحيحة');
      if (form.rule_mode === 'count' && !(Number(form.rule_min_count) >= 1)) return setErr('اكتب عدد الجلسات');
    }
    const row = {
      name: form.name.trim(),
      badge_type: form.badge_type,
      month_label: form.month_label.trim() || null,
      kind: form.kind,
    };
    if (form.kind === 'rule') {
      Object.assign(row, {
        rule_mode: form.rule_mode,
        rule_event_id: form.rule_event_id ? Number(form.rule_event_id) : null,
        rule_min_count: form.rule_mode === 'count' ? Number(form.rule_min_count) : null,
        rule_from: form.rule_from,
        rule_to: form.rule_to,
      });
    }
    run(async () => {
      const { error } = await supabase.from('badge_defs').insert(row);
      if (error) throw error;
      setForm(EMPTY_FORM);
    }, 'اتضافت الشارة ✅');
  }

  function toggleActive(d) {
    run(async () => {
      const { error } = await supabase.from('badge_defs').update({ active: !d.active }).eq('id', d.id);
      if (error) throw error;
    });
  }

  function togglePick(id) {
    setAwardPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  function giveBadge() {
    if (!awardDefId) return setErr('اختار الشارة');
    if (awardPicked.size === 0) return setErr('اختار مخدوم واحد على الأقل');
    run(async () => {
      const { data, error } = await supabase.rpc('badge_award', {
        p_def_id: Number(awardDefId), p_kid_ids: [...awardPicked],
      });
      if (error) throw error;
      setAwardPicked(new Set());
      setMsg(`اتعطت الشارة لـ ${data ?? 0} مخدوم ✅`);
    });
  }

  function revoke(a) {
    run(async () => {
      const { error } = await supabase.from('kid_badges').delete().eq('id', a.id);
      if (error) throw error;
    }, 'اتشالت الشارة');
  }

  const manualDefs = defs.filter((d) => d.kind === 'manual' && d.active);
  const classNameOf = (id) => classes.find((c) => c.id === id)?.name ?? '';
  const shownAwards = useMemo(() => {
    const q = search.trim();
    return (awards ?? []).filter((a) =>
      (filter === 'all' || a.badge_type === filter) && (!q || a.full_name.includes(q))
    );
  }, [awards, filter, search]);
  const shownKids = kids.filter((k) => !search.trim() || k.full_name.includes(search.trim()));

  const counts = {
    gold: (awards ?? []).filter((a) => a.badge_type === 'gold').length,
    silver: (awards ?? []).filter((a) => a.badge_type === 'silver').length,
    bronze: (awards ?? []).filter((a) => a.badge_type === 'bronze').length,
  };

  return (
    <div className="space-y-6">
      <h2 className="text-xl font-extrabold text-brand-900">🏅 الشارات</h2>

      {msg && <p className="rounded-xl bg-emerald-50 p-3 text-sm font-semibold text-emerald-700">{msg}</p>}
      {err && <p className="whitespace-pre-line rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-600">{err}</p>}

      {/* ملخص */}
      <div className="grid grid-cols-3 gap-3">
        {['gold', 'silver', 'bronze'].map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setFilter((f) => (f === t ? 'all' : t))}
            className={`rounded-2xl border p-4 text-center transition ${filter === t ? 'ring-2 ring-brand-500' : ''} ${BADGE_META[t].bg} ${BADGE_META[t].border}`}
          >
            <div className="text-3xl">{BADGE_META[t].emoji}</div>
            <div className="text-2xl font-extrabold">{counts[t]}</div>
            <div className="text-sm font-medium">{BADGE_META[t].label}</div>
          </button>
        ))}
      </div>

      {/* إنشاء تعريف شارة */}
      <form onSubmit={createDef} className="space-y-3 rounded-2xl bg-white p-5 shadow">
        <h3 className="font-bold text-slate-700">تعريف شارة جديدة</h3>
        <div className="grid gap-2 sm:grid-cols-2">
          <input className="rounded-xl border border-slate-300 px-3 py-2" placeholder="اسم الشارة (مثال: مواظبة)" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <input className="rounded-xl border border-slate-300 px-3 py-2" placeholder="الشهر (اختياري، مثال: نوفمبر ٢٠٢٦)" value={form.month_label} onChange={(e) => setForm({ ...form, month_label: e.target.value })} />
          <select className="rounded-xl border border-slate-300 bg-white px-3 py-2" value={form.badge_type} onChange={(e) => setForm({ ...form, badge_type: e.target.value })}>
            <option value="bronze">🥉 برونزية</option>
            <option value="silver">🥈 فضية</option>
            <option value="gold">🥇 ذهبية</option>
          </select>
          <select className="rounded-xl border border-slate-300 bg-white px-3 py-2" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
            <option value="manual">يدوية (الأدمن بيديها)</option>
            <option value="rule">تلقائية (بتتاخد بشرط)</option>
          </select>
        </div>

        {form.kind === 'rule' && (
          <div className="grid gap-2 rounded-xl bg-slate-50 p-3 sm:grid-cols-2">
            <select className="rounded-xl border border-slate-300 bg-white px-3 py-2" value={form.rule_mode} onChange={(e) => setForm({ ...form, rule_mode: e.target.value })}>
              <option value="all">يحضر كل الجلسات المجدولة</option>
              <option value="count">يحضر عدد معين من الجلسات</option>
            </select>
            {form.rule_mode === 'count' && (
              <input type="number" min="1" className="rounded-xl border border-slate-300 px-3 py-2" placeholder="عدد الجلسات" value={form.rule_min_count} onChange={(e) => setForm({ ...form, rule_min_count: e.target.value })} />
            )}
            <select className="rounded-xl border border-slate-300 bg-white px-3 py-2" value={form.rule_event_id} onChange={(e) => setForm({ ...form, rule_event_id: e.target.value })}>
              <option value="">كل الفعاليات</option>
              {events.map((ev) => <option key={ev.id} value={ev.id}>{ev.name}</option>)}
            </select>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <input type="date" className="w-full min-w-0 rounded-xl border border-slate-300 px-2 py-2" value={form.rule_from} onChange={(e) => setForm({ ...form, rule_from: e.target.value })} />
              <input type="date" className="w-full min-w-0 rounded-xl border border-slate-300 px-2 py-2" value={form.rule_to} onChange={(e) => setForm({ ...form, rule_to: e.target.value })} />
            </div>
            <p className="text-xs text-slate-500 sm:col-span-2">الشارة بتتاخد بعد ما الفترة تخلص، ولو المخدوم حقق الشرط.</p>
          </div>
        )}

        <button disabled={busy} className="w-full rounded-xl bg-brand-700 py-2 font-bold text-white disabled:opacity-50">
          {busy ? '...' : '+ إضافة الشارة'}
        </button>
      </form>

      {/* تعريفات الشارات */}
      <div className="space-y-2 rounded-2xl bg-white p-5 shadow">
        <h3 className="font-bold text-slate-700">الشارات المعرّفة</h3>
        <ul className="divide-y divide-slate-100">
          {defs.map((d) => (
            <li key={d.id} className={`flex flex-wrap items-center gap-2 py-2 text-sm ${d.active ? '' : 'opacity-50'}`}>
              <span>{BADGE_META[d.badge_type].emoji}</span>
              <span className="font-semibold text-slate-800">{d.name}</span>
              {d.month_label && <span className="text-slate-500">· {d.month_label}</span>}
              <span className="text-xs text-slate-500">
                · {d.kind === 'manual' ? 'يدوية' : `تلقائية: ${d.rule_mode === 'all' ? 'كل الجلسات' : `${d.rule_min_count} جلسة`} (${d.rule_from} ← ${d.rule_to})`}
              </span>
              <button type="button" onClick={() => toggleActive(d)} className="ms-auto text-xs font-semibold text-slate-600">
                {d.active ? 'إيقاف' : 'تفعيل'}
              </button>
            </li>
          ))}
          {defs.length === 0 && <li className="py-3 text-center text-sm text-slate-400">لسه مفيش شارات معرّفة</li>}
        </ul>
      </div>

      {/* إعطاء شارة يدوية */}
      <div className="space-y-3 rounded-2xl bg-white p-5 shadow">
        <h3 className="font-bold text-slate-700">إعطاء شارة يدوية</h3>
        <select className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2" value={awardDefId} onChange={(e) => setAwardDefId(e.target.value)}>
          <option value="">اختار الشارة</option>
          {manualDefs.map((d) => <option key={d.id} value={d.id}>{BADGE_META[d.badge_type].emoji} {d.name}{d.month_label ? ` — ${d.month_label}` : ''}</option>)}
        </select>
        <input className="w-full rounded-xl border border-slate-300 px-3 py-2" placeholder="ابحث بالاسم" value={search} onChange={(e) => setSearch(e.target.value)} />
        <ul className="max-h-72 divide-y overflow-y-auto rounded-xl border border-slate-200">
          {shownKids.map((k) => (
            <li key={k.id}>
              <label className="flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-slate-50">
                <input type="checkbox" checked={awardPicked.has(k.id)} onChange={() => togglePick(k.id)} />
                <span className="flex-1 text-slate-800">{k.full_name}</span>
                <span className="text-xs text-slate-400">{classNameOf(k.class_id)}</span>
              </label>
            </li>
          ))}
        </ul>
        <button type="button" onClick={giveBadge} disabled={busy || !awardDefId || awardPicked.size === 0} className="w-full rounded-xl bg-brand-700 py-2 font-bold text-white disabled:opacity-50">
          إعطاء الشارة لـ {awardPicked.size} مخدوم
        </button>
      </div>

      {/* كل الشارات الممنوحة */}
      <div className="space-y-2">
        <h3 className="font-bold text-slate-700">كل الشارات الممنوحة</h3>
        {awards === null ? (
          <p className="text-center text-slate-400">جاري التحميل…</p>
        ) : shownAwards.length === 0 ? (
          <p className="text-center text-slate-400">مفيش شارات مطابقة</p>
        ) : (
          <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl bg-white shadow">
            {shownAwards.map((a) => {
              const m = BADGE_META[a.badge_type];
              return (
                <li key={a.id} className="flex flex-wrap items-center gap-2 px-4 py-2 text-sm">
                  <span className="font-medium text-brand-900">{a.full_name}</span>
                  <span className="text-xs text-slate-400">{a.class_name}</span>
                  <span className={`rounded-full border px-2 py-0.5 text-xs font-bold ${m.bg} ${m.border} ${m.text}`}>
                    {m.emoji} {a.name ?? m.label}{a.name ? ` · ${m.label}` : ''}{a.month_label ? ` · ${a.month_label}` : ''}
                  </span>
                  <span className="text-xs text-slate-400">{SOURCE_LABEL[a.source]}</span>
                  {a.source !== 'auto' && (
                    <button type="button" onClick={() => revoke(a)} className="ms-auto text-xs font-semibold text-red-600">شيل</button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        <p className="text-center text-xs text-slate-400">
          المواظبة التلقائية بتتحسب من الحضور، ومش بتتشال يدوي.
        </p>
      </div>
    </div>
  );
}
