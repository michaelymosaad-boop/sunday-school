import { useEffect, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import { supabase } from '../lib/supabase.js';

// إدارة الخدام: إنشاء حساب + تحديد الفعاليات + تفعيل/إيقاف + مسح
// الصلاحيات الإضافية لكل خادم. `live` = متفعلة على السيرفر دلوقتي
const PERM_LABEL = {
  add_kid: 'إضافة مخدومين',
  adjust: 'تعديل النقط',
  edit_event: 'تعديل الفعاليات',
  reports: 'سحب بيانات المخدومين',
  edit_data: 'تعديل بيانات المخدومين والأرقام',
};
const PERM_LIVE = { add_kid: true, adjust: false, edit_event: false, reports: true, edit_data: true };

// اسم العمود في إكسيل تحديث أرقام الخدام
const SERVANT_PHONE_COL = 'رقم واتساب';
const SERVANT_NAME_COL = 'اسم الخادم';
function normName(s) {
  return String(s ?? '').trim().replace(/\s+/g, ' ');
}
const PERM_VALUES = [
  { value: 'none', label: 'ممنوع' },
  { value: 'direct', label: 'مباشرة' },
  { value: 'approve', label: 'بموافقة الأدمن' },
];

export default function AdminServants() {
  const [servants, setServants] = useState([]);
  const [events,   setEvents]   = useState([]);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  // فورم إضافة خادم جديد
  const [showForm,     setShowForm]     = useState(false);
  const [loginName,    setLoginName]    = useState('');
  const [password,     setPassword]     = useState('');
  const [selectedEvts, setSelectedEvts] = useState(new Set()); // event ids المختارة

  // تأكيد حذف
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

  // توسيع بطاقة الخادم لتعديل الفعاليات
  const [expandedId, setExpandedId] = useState(null);
  // الفعاليات المعدّلة في وضع التعديل
  const [editEvts, setEditEvts] = useState(new Set());
  const [editPhone, setEditPhone] = useState('');

  // استيراد جماعي من إكسل
  const [importProgress, setImportProgress] = useState('');
  const [importReport, setImportReport] = useState(null); // { ok: [...], failed: [...] }
  const fileInputRef = useRef(null);

  async function load() {
    const [{ data: sData, error: sErr }, { data: eData, error: eErr }] = await Promise.all([
      supabase
        .from('profiles')
        .select('id, login_name, display_name, phone, is_active, role, permissions, staff_events(event_id)')
        .eq('role', 'servant')
        .order('display_name'),
      supabase
        .from('events')
        .select('id, name, is_active')
        .order('name'),
    ]);
    if (sErr) throw sErr;
    if (eErr) throw eErr;
    setServants(sData);
    setEvents(eData);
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

  // ——— إضافة خادم جديد ———
  async function addServant(e) {
    e.preventDefault();
    const login   = loginName.trim();
    const display = login; // اسم واحد بيُستخدم للدخول وللعرض
    const pass    = password.trim();
    if (!login || !display || !pass) return setErr('كمّل كل البيانات');
    if (pass.length < 8) return setErr('كلمة السر لازم تكون 8 حروف على الأقل');

    run(async () => {
      // إنشاء الحساب بيتم على السيرفر (Edge Function) لأنه محتاج service_role
      const { data: fnData, error: fnErr } = await supabase.functions.invoke('create-servant', {
        body: {
          login_name:   login,
          display_name: display,
          password:     pass,
          event_ids:    [...selectedEvts],
        },
      });
      if (fnErr) throw fnErr;
      if (fnData?.error) throw new Error(fnData.error);

      setMsg(`تم إنشاء حساب "${display}"`);
      setLoginName(''); setPassword(''); setSelectedEvts(new Set());
      setShowForm(false);
      await load();
    });
  }

  // ——— تفعيل / إيقاف خادم ———
  function toggleActive(s) {
    run(async () => {
      const { error } = await supabase
        .from('profiles')
        .update({ is_active: !s.is_active })
        .eq('id', s.id);
      if (error) throw error;
      setMsg(s.is_active ? `تم إيقاف "${s.display_name}"` : `تم تفعيل "${s.display_name}"`);
      await load();
    });
  }

  // ——— حذف خادم ———
  function deleteServant(s) {
    run(async () => {
      // الحذف بيتم من الـ Edge Function عشان يمسح حساب الدخول نفسه
      const { data, error } = await supabase.functions.invoke('create-servant', {
        body: { action: 'delete', id: s.id },
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      setConfirmDeleteId(null);
      setMsg(`تم حذف "${s.display_name}"`);
      await load();
    });
  }

  // ——— تعديل فعاليات خادم موجود ———
  function openEdit(s) {
    setExpandedId(s.id);
    setEditEvts(new Set(s.staff_events.map((se) => se.event_id)));
    setEditPhone(s.phone ?? '');
  }

  function saveEventAssignments(s) {
    run(async () => {
      // 1) امسح القديم
      const { error: delErr } = await supabase.from('staff_events').delete().eq('staff_id', s.id);
      if (delErr) throw delErr;
      // 2) اضف الجديد
      if (editEvts.size > 0) {
        const rows = [...editEvts].map((eid) => ({ staff_id: s.id, event_id: eid }));
        const { error: insErr } = await supabase.from('staff_events').insert(rows);
        if (insErr) throw insErr;
      }
      setMsg(`تم تحديث فعاليات "${s.display_name}"`);
      setExpandedId(null);
      await load();
    });
  }

  // ——— صلاحيات الخادم (none = ممنوع، direct = مباشر، approve = بموافقتك) ———
  function setPerm(s, key, value) {
    run(async () => {
      const next = { ...(s.permissions ?? {}), [key]: value };
      const { error } = await supabase.from('profiles').update({ permissions: next }).eq('id', s.id);
      if (error) throw error;
      setMsg(`اتحدّثت صلاحية "${PERM_LABEL[key]}" لـ "${s.display_name}"`);
      await load();
    });
  }

  // ——— رقم تليفون خادم (من شاشة الخادم نفسه أو من إكسيل) ———
  function savePhone(s, phone) {
    run(async () => {
      const { error } = await supabase.from('profiles').update({ phone: normName(phone) || null }).eq('id', s.id);
      if (error) throw error;
      setMsg(`اتحفظ رقم "${s.display_name}"`);
      await load();
    });
  }

  // بيحدّث أرقام الخدام من إكسيل: كل خادم بيتطابق بالاسم، والخانات الفاضية مش بتمسح حاجة
  async function updatePhonesFromExcel(file) {
    setBusy(true); setErr(''); setMsg('');
    try {
      const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
      const raw = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '', raw: false });
      const byName = new Map(servants.map((s) => [normName(s.display_name), s]));
      let updated = 0;
      const missing = [];
      for (const r of raw) {
        const nameKey = Object.keys(r).find((k) => normName(k) === SERVANT_NAME_COL);
        const phoneKey = Object.keys(r).find((k) => normName(k) === SERVANT_PHONE_COL);
        const name = nameKey ? normName(r[nameKey]) : '';
        const phone = phoneKey ? normName(r[phoneKey]) : '';
        if (!name) continue;
        const s = byName.get(name);
        if (!s) { missing.push(name); continue; }
        if (!phone) continue;
        const { error } = await supabase.from('profiles').update({ phone }).eq('id', s.id);
        if (error) throw error;
        updated++;
      }
      setMsg(`اتحدّث رقم ${updated} خادم${missing.length ? ` · مش موجودين: ${missing.join('، ')}` : ''}`);
      await load();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  function toggleEvt(id, setter) {
    setter((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }

  // ——— قالب الإكسل: عمودين ثابتين + عمود لكل فعالية مسجلة دلوقتي ———
  function downloadTemplate() {
    const headers = ['اسم الخادم', 'كلمة السر', ...events.map((ev) => ev.name)];
    const ws = XLSX.utils.aoa_to_sheet([headers]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'خدام');
    XLSX.writeFile(wb, 'قالب_الخدام.xlsx');
  }

  // ——— استيراد جماعي: صف لكل خادم، وعلامة (أي حاجة غير فاضي) في عمود الفعالية بتسندها له ———
  async function importFromExcel(file) {
    setErr(''); setMsg(''); setImportReport(null);
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json(ws, { defval: '' });

      const ok = [];
      const failed = [];
      const valid = rows.filter((r) => String(r['اسم الخادم'] ?? '').trim());

      for (let i = 0; i < valid.length; i++) {
        const row = valid[i];
        const login = String(row['اسم الخادم'] ?? '').trim();
        const pass = String(row['كلمة السر'] ?? '').trim();
        setImportProgress(`بيضيف ${i + 1} من ${valid.length}: ${login}...`);

        if (!pass || pass.length < 8) {
          failed.push({ name: login, reason: 'كلمة السر ناقصة أو أقل من 8 حروف' });
          continue;
        }

        const eventIds = events
          .filter((ev) => String(row[ev.name] ?? '').trim() && String(row[ev.name]).trim() !== '0')
          .map((ev) => ev.id);

        try {
          const { data, error } = await supabase.functions.invoke('create-servant', {
            body: { login_name: login, display_name: login, password: pass, event_ids: eventIds },
          });
          if (error) throw error;
          if (data?.error) throw new Error(data.error);
          ok.push(login);
        } catch (e) {
          failed.push({ name: login, reason: e.message });
        }
      }

      setImportProgress('');
      setImportReport({ ok, failed });
      await load();
    } catch (e) {
      setImportProgress('');
      setErr(e.message);
    }
  }

  return (
    <div className="space-y-6">
      {msg && <p className="rounded-xl bg-emerald-50 p-3 font-semibold text-emerald-700">{msg}</p>}
      {err && <p className="rounded-xl bg-red-50 p-3 font-semibold text-red-600">{err}</p>}

      {/* ——— هيدر + زرار إضافة ——— */}
      <section className="space-y-4 rounded-2xl border border-[#e9cfa3] bg-[#fff8e4] p-5 text-[#1d2f52] shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-bold text-[#684a2c]">أبطال مدارس الأحد</p>
            <h2 className="text-xl font-black text-[#1d2f52]">الخدام ({servants.length})</h2>
            <p className="text-sm text-[#684a2c]">إدارة الخدام والفعاليات والصلاحيات</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button onClick={downloadTemplate} className="rounded-xl bg-slate-100 px-4 py-2 font-bold text-slate-700">
              تحميل قالب إكسل
            </button>
            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={!!importProgress}
              className="min-h-11 rounded-xl border border-[#cfa878] bg-white px-4 py-2 font-bold text-[#3b2412] disabled:opacity-50"
            >
              استيراد من إكسل
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) importFromExcel(f);
              }}
            />
            <button
              onClick={() => setShowForm((v) => !v)}
              className="rounded-xl bg-brand-700 px-4 py-2 font-bold text-white"
            >
              {showForm ? 'إلغاء' : '+ خادم جديد'}
            </button>
          </div>
        </div>

        {importProgress && (
          <p className="rounded-xl bg-brand-50 p-3 text-sm font-semibold text-brand-700">{importProgress}</p>
        )}

        {importReport && (
          <div className="space-y-2 rounded-xl border border-slate-200 p-3">
            <p className="font-bold text-emerald-700">تم إنشاء {importReport.ok.length} خادم بنجاح{importReport.ok.length > 0 ? `: ${importReport.ok.join('، ')}` : ''}</p>
            {importReport.failed.length > 0 && (
              <div>
                <p className="font-bold text-red-600">فشل {importReport.failed.length}:</p>
                <ul className="list-inside list-disc text-sm text-red-600">
                  {importReport.failed.map((f, i) => (
                    <li key={i}>{f.name || `صف ${i + 1}`} — {f.reason}</li>
                  ))}
                </ul>
              </div>
            )}
            <button onClick={() => setImportReport(null)} className="text-sm font-semibold text-slate-500 underline">
              إخفاء
            </button>
          </div>
        )}

        {/* ——— فورم الإضافة ——— */}
        {showForm && (
          <form onSubmit={addServant} autoComplete="off" className="space-y-4 rounded-xl border border-brand-100 bg-brand-50 p-4">
            <h3 className="font-bold text-brand-800">خادم جديد</h3>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block space-y-1">
                <span className="text-sm font-semibold text-slate-600">اسم الخادم (ده اللي هيدخل بيه)</span>
                <input
                  name="servant-name"
                  autoComplete="off"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2"
                  placeholder="مثال: مرقس بطرس حنا"
                  value={loginName}
                  onChange={(e) => setLoginName(e.target.value)}
                  required
                  dir="rtl"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-sm font-semibold text-slate-600">كلمة السر (8 حروف على الأقل)</span>
                <input
                  type="password"
                  name="servant-password"
                  autoComplete="new-password"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  minLength={8}
                />
              </label>
            </div>

            {/* الفعاليات */}
            {events.length > 0 && (
              <div className="space-y-2">
                <p className="text-sm font-semibold text-slate-600">الفعاليات اللي يقدر يسجّل فيها حضور</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {events.map((ev) => (
                    <label key={ev.id} className="flex cursor-pointer items-center gap-2 rounded-xl bg-white p-3">
                      <input
                        type="checkbox"
                        className="h-4 w-4 rounded accent-brand-700"
                        checked={selectedEvts.has(ev.id)}
                        onChange={() => toggleEvt(ev.id, setSelectedEvts)}
                      />
                      <span className="font-semibold text-slate-700">{ev.name}</span>
                      {!ev.is_active && (
                        <span className="text-xs text-slate-400">(موقوفة)</span>
                      )}
                    </label>
                  ))}
                </div>
              </div>
            )}

            <button
              disabled={busy}
              className="w-full rounded-xl bg-brand-700 py-2 font-bold text-white disabled:opacity-50"
            >
              {busy ? '...' : 'إنشاء الحساب'}
            </button>
          </form>
        )}
      </section>

      {/* ——— تحديث أرقام الخدام من إكسيل ——— */}
      {servants.length > 0 && (
        <section className="space-y-2 rounded-2xl bg-white p-5 shadow">
          <h2 className="text-lg font-extrabold text-brand-900">تحديث أرقام الخدام من Excel</h2>
          <p className="text-xs text-slate-500">
            الأعمدة: <b>{SERVANT_NAME_COL}</b> (زي اسم الدخول بالظبط) و<b>{SERVANT_PHONE_COL}</b>. الخانات الفاضية مش بتمسح الرقم.
          </p>
          <input
            type="file"
            accept=".xlsx,.xls,.csv"
            disabled={busy}
            onChange={(e) => e.target.files[0] && updatePhonesFromExcel(e.target.files[0])}
            className="text-sm"
          />
        </section>
      )}

      {/* ——— قايمة الخدام ——— */}
      {servants.length === 0 && (
        <p className="text-center text-slate-500">مفيش خدام لسه — ابدأ بإضافة خادم.</p>
      )}

      {servants.map((s) => {
        const assignedIds = new Set(s.staff_events.map((se) => se.event_id));
        const assignedNames = events
          .filter((ev) => assignedIds.has(ev.id))
          .map((ev) => ev.name);

        return (
          <section
            key={s.id}
            className={`space-y-3 rounded-2xl border bg-white p-5 shadow-sm ${
              s.is_active ? 'border-[#e9cfa3]' : 'border-slate-300'
            }`}
          >
            {/* هيدر الخادم */}
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="font-extrabold text-slate-800">{s.display_name}</h3>
                <p className="text-sm text-slate-500">
                  اسم الدخول:{' '}
                  <span className="font-mono text-slate-700">{s.login_name}</span>
                  {' · '}
                  <span className={s.is_active ? 'font-semibold text-brand-600' : 'text-slate-400'}>
                    {s.is_active ? '🟢 نشط' : '⚪ موقوف'}
                  </span>
                </p>

                {/* الفعاليات المسندة */}
                <div className="mt-1 flex flex-wrap gap-1">
                  {assignedNames.length === 0 ? (
                    <span className="text-xs text-slate-400">مش مسند له فعاليات</span>
                  ) : (
                    assignedNames.map((n) => (
                      <span key={n} className="rounded-lg bg-brand-50 px-2 py-0.5 text-xs font-semibold text-brand-700">
                        {n}
                      </span>
                    ))
                  )}
                </div>
              </div>

              {/* أزرار */}
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => expandedId === s.id ? setExpandedId(null) : openEdit(s)}
                  className="rounded-xl bg-slate-100 px-3 py-1.5 text-sm font-bold text-slate-700"
                >
                  {expandedId === s.id ? 'إغلاق' : 'الفعاليات'}
                </button>

                <button
                  onClick={() => toggleActive(s)}
                  disabled={busy}
                  className={`rounded-xl px-3 py-1.5 text-sm font-bold disabled:opacity-50 ${
                    s.is_active ? 'bg-slate-200 text-slate-700' : 'bg-brand-600 text-white'
                  }`}
                >
                  {s.is_active ? 'إيقاف' : 'تفعيل'}
                </button>

                {confirmDeleteId === s.id ? (
                  <>
                    <button
                      onClick={() => deleteServant(s)}
                      disabled={busy}
                      className="rounded-xl bg-red-600 px-3 py-1.5 text-sm font-bold text-white disabled:opacity-50"
                    >
                      تأكيد الحذف
                    </button>
                    <button
                      onClick={() => setConfirmDeleteId(null)}
                      className="rounded-xl bg-slate-100 px-3 py-1.5 text-sm font-semibold text-slate-600"
                    >
                      إلغاء
                    </button>
                  </>
                ) : (
                  <button
                    onClick={() => setConfirmDeleteId(s.id)}
                    className="rounded-xl bg-red-50 px-3 py-1.5 text-sm font-bold text-red-600"
                  >
                    حذف
                  </button>
                )}
              </div>
            </div>

            {/* ——— تعديل الفعاليات (قابل للطي) ——— */}
            {expandedId === s.id && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
                <div className="flex flex-wrap items-end gap-2">
                  <label className="flex-1 space-y-1">
                    <span className="text-sm font-semibold text-slate-600">رقم واتساب الخادم</span>
                    <input
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2"
                      value={editPhone}
                      onChange={(e) => setEditPhone(e.target.value)}
                      inputMode="tel"
                      placeholder="مثال: 01000000000"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => savePhone(s, editPhone)}
                    disabled={busy}
                    className="rounded-xl bg-brand-700 px-4 py-2 font-bold text-white disabled:opacity-50"
                  >
                    حفظ الرقم
                  </button>
                </div>

                <div className="space-y-2">
                  <p className="text-sm font-semibold text-slate-600">الصلاحيات الإضافية:</p>
                  {Object.keys(PERM_LABEL).map((key) => (
                    <label key={key} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white p-3">
                      <span className="font-semibold text-slate-700">
                        {PERM_LABEL[key]}
                        {!PERM_LIVE[key] && <span className="ms-2 text-xs text-slate-400">(لسه مش متفعلة)</span>}
                      </span>
                      <select
                        className="rounded-xl border border-slate-300 bg-white px-3 py-1.5"
                        value={s.permissions?.[key] ?? 'none'}
                        onChange={(e) => setPerm(s, key, e.target.value)}
                        disabled={busy}
                      >
                        {PERM_VALUES.map((v) => (
                          <option key={v.value} value={v.value}>{v.label}</option>
                        ))}
                      </select>
                    </label>
                  ))}
                </div>

                <p className="text-sm font-semibold text-slate-600">الفعاليات اللي يقدر يسجّل فيها:</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {events.map((ev) => (
                    <label key={ev.id} className="flex cursor-pointer items-center gap-2 rounded-xl bg-white p-3">
                      <input
                        type="checkbox"
                        className="h-4 w-4 rounded accent-brand-700"
                        checked={editEvts.has(ev.id)}
                        onChange={() => toggleEvt(ev.id, setEditEvts)}
                      />
                      <span className="font-semibold text-slate-700">{ev.name}</span>
                      {!ev.is_active && (
                        <span className="text-xs text-slate-400">(موقوفة)</span>
                      )}
                    </label>
                  ))}
                </div>
                <button
                  onClick={() => saveEventAssignments(s)}
                  disabled={busy}
                  className="rounded-xl bg-brand-700 px-4 py-2 font-bold text-white disabled:opacity-50"
                >
                  {busy ? '...' : 'حفظ'}
                </button>
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
