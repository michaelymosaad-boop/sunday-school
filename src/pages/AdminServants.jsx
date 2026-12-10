import { useEffect, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import { supabase } from '../lib/supabase.js';

// إدارة الخدام: بيانات الخادم (اسم ثلاثي + تليفون + إيميل + تاريخ ميلاد) + الفعاليات + الصلاحيات
// الخادم بيفعّل حسابه بنفسه من شاشة الدخول (بالاسم وتاريخ الميلاد) ويختار كلمة السر
const PERM_LABEL = {
  add_kid: 'إضافة مخدومين',
  adjust: 'تعديل النقط',
  edit_event: 'تعديل الفعاليات',
  reports: 'سحب بيانات المخدومين',
  edit_data: 'تعديل بيانات المخدومين والأرقام',
};
// `live` = متفعلة على السيرفر دلوقتي
const PERM_LIVE = { add_kid: true, adjust: false, edit_event: false, reports: true, edit_data: true };

// أسماء الأعمدة في إكسيل الخدام
const COL_NAME = 'الاسم الثلاثي';
const COL_PHONE = 'التليفون';
const COL_EMAIL = 'الإيميل';
const COL_BIRTH = 'تاريخ الميلاد';

const PERM_VALUES = [
  { value: 'none', label: 'ممنوع' },
  { value: 'direct', label: 'مباشرة' },
  { value: 'approve', label: 'بموافقة الأدمن' },
];

function normName(s) {
  return String(s ?? '').trim().replace(/\s+/g, ' ');
}
function normEmail(s) {
  return String(s ?? '').trim().toLowerCase();
}
function pad(n) {
  return String(n).padStart(2, '0');
}

// تاريخ الميلاد من إكسيل: بيقبل yyyy-mm-dd، أو d/m/yyyy، أو رقم تاريخ إكسيل
function parseBirthCell(v) {
  if (v === '' || v == null) return '';
  if (typeof v === 'number') {
    const d = XLSX.SSF.parse_date_code(v);
    return d ? `${d.y}-${pad(d.m)}-${pad(d.d)}` : '';
  }
  const s = String(v).trim();
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (m) return `${m[1]}-${pad(m[2])}-${pad(m[3])}`;
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (m) return `${m[3]}-${pad(m[2])}-${pad(m[1])}`;
  return '';
}

// التليفون من إكسيل: الرقم لو اتقري كرقم بيفقد الصفر الأول
function phoneCell(v) {
  const s = String(v ?? '').replace(/\s+/g, '').trim();
  if (/^1\d{9}$/.test(s)) return '0' + s;
  return s;
}

export default function AdminServants() {
  const [servants, setServants] = useState([]);
  const [events,   setEvents]   = useState([]);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  // فورم إضافة خادم جديد
  const [showForm,     setShowForm]     = useState(false);
  const [newName,      setNewName]      = useState('');
  const [newPhone,     setNewPhone]     = useState('');
  const [newEmail,     setNewEmail]     = useState('');
  const [newBirth,     setNewBirth]     = useState('');
  const [selectedEvts, setSelectedEvts] = useState(new Set());

  // تأكيد حذف
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

  // تحديد خدام لإعادة إرسال إيميل التفعيل دفعة واحدة
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [bulkProgress, setBulkProgress] = useState('');

  // توسيع بطاقة الخادم للتعديل
  const [expandedId, setExpandedId] = useState(null);
  const [editForm, setEditForm] = useState({ name: '', phone: '', email: '', birth: '' });
  const [editEvts, setEditEvts] = useState(new Set());

  // استيراد جماعي من إكسل
  const [importProgress, setImportProgress] = useState('');
  const [importReport, setImportReport] = useState(null); // { ok: [...], updated: [...], failed: [...] }
  const fileInputRef = useRef(null);

  async function load() {
    const [{ data: sData, error: sErr }, { data: eData, error: eErr }] = await Promise.all([
      supabase
        .from('profiles')
        .select('id, login_name, display_name, phone, email, birth_date, is_active, role, permissions, staff_events(event_id)')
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
  function addServant(e) {
    e.preventDefault();
    const name = normName(newName);
    const email = normEmail(newEmail);
    if (!name || !email || !newBirth) return setErr('كمّل الاسم والإيميل وتاريخ الميلاد');

    return run(async () => {
      const { data: fnData, error: fnErr } = await supabase.functions.invoke('create-servant', {
        body: {
          display_name: name,
          email,
          phone: phoneCell(newPhone),
          birth_date: newBirth,
          event_ids: [...selectedEvts],
        },
      });
      if (fnErr) throw fnErr;
      if (fnData?.error) throw new Error(fnData.error);

      setMsg(`تم إنشاء حساب "${name}" — يفعّله بنفسه من شاشة الدخول بالاسم وتاريخ الميلاد`);
      setNewName(''); setNewPhone(''); setNewEmail(''); setNewBirth(''); setSelectedEvts(new Set());
      setShowForm(false);
      await load();
    });
  }

  // ——— إعادة تعيين كلمة السر (الخادم يفعّل تاني من الإيميل) ———
  function resetPassword(s) {
    if (!window.confirm(`تعيد تعيين كلمة سر "${s.display_name}"؟ الباسورد القديم هيتلغي وهيتبعتله إيميل تفعيل جديد.`)) return;
    run(async () => {
      const { data, error } = await supabase.functions.invoke('create-servant', {
        body: { action: 'reset_activation', id: s.id },
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      setMsg(`تم إلغاء الباسورد القديم واتبعت إيميل التفعيل لـ "${s.display_name}"`);
    });
  }

  // ——— إعادة إرسال إيميل التفعيل ———
  function resendEmail(s) {
    run(async () => {
      const { data, error } = await supabase.functions.invoke('create-servant', {
        body: { action: 'resend_email', id: s.id },
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      setMsg(`اتبعت إيميل التفعيل لـ "${s.display_name}"`);
    });
  }

  function toggleSelected(id) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }

  function toggleSelectAll() {
    setSelectedIds((prev) => (prev.size === servants.length ? new Set() : new Set(servants.map((x) => x.id))));
  }

  async function bulkResend() {
    const ids = [...selectedIds];
    let ok = 0;
    const failed = [];
    setBusy(true); setErr(''); setMsg('');
    try {
      for (let i = 0; i < ids.length; i++) {
        const s = servants.find((x) => x.id === ids[i]);
        setBulkProgress(`بيبعت ${i + 1} من ${ids.length}: ${s?.display_name ?? ''}...`);
        const { data, error } = await supabase.functions.invoke('create-servant', {
          body: { action: 'resend_email', id: ids[i] },
        });
        if (error || data?.error) failed.push(s?.display_name ?? ids[i]);
        else ok++;
      }
      setMsg(`اتبعت ${ok} إيميل${failed.length ? `، وفشل ${failed.length}: ${failed.join('، ')}` : ''}`);
      setSelectedIds(new Set());
    } catch (e) {
      setErr(e.message);
    } finally {
      setBulkProgress('');
      setBusy(false);
    }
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

  // ——— فتح بطاقة الخادم للتعديل ———
  function openEdit(s) {
    setExpandedId(s.id);
    setEditForm({
      name: s.display_name ?? '',
      phone: s.phone ?? '',
      email: s.email ?? '',
      birth: s.birth_date ?? '',
    });
    setEditEvts(new Set(s.staff_events.map((se) => se.event_id)));
  }

  // ——— حفظ بيانات الخادم (اسم، تليفون، إيميل، تاريخ ميلاد) ———
  function saveDetails(s) {
    const name = normName(editForm.name);
    const email = normEmail(editForm.email);
    if (!name || !email || !editForm.birth) return setErr('الاسم والإيميل وتاريخ الميلاد مطلوبين');

    run(async () => {
      const { data, error } = await supabase.functions.invoke('create-servant', {
        body: {
          action: 'update',
          id: s.id,
          display_name: name,
          email,
          phone: phoneCell(editForm.phone),
          birth_date: editForm.birth,
        },
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      setMsg(`اتحفظت بيانات "${name}"`);
      await load();
    });
  }

  // ——— حفظ فعاليات الخادم ———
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

  function toggleEvt(id, setter) {
    setter((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }

  // ——— قالب الإكسل: الاسم الثلاثي، التليفون، الإيميل، تاريخ الميلاد ———
  function downloadTemplate() {
    const headers = [COL_NAME, COL_PHONE, COL_EMAIL, COL_BIRTH];
    const ws = XLSX.utils.aoa_to_sheet([headers]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'خدام');
    XLSX.writeFile(wb, 'قالب_الخدام.xlsx');
  }

  // ——— استيراد جماعي: الخادم اللي إيميله موجود بيتحدّث، والجديد بيتسجّل ———
  async function importFromExcel(file) {
    setErr(''); setMsg(''); setImportReport(null);
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array', cellDates: false });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json(ws, { defval: '', raw: true });

      const ok = [];
      const updated = [];
      const failed = [];
      const valid = rows.filter((r) => normName(r[COL_NAME]));
      const byEmail = new Map(servants.filter((s) => s.email).map((s) => [normEmail(s.email), s]));

      for (let i = 0; i < valid.length; i++) {
        const row = valid[i];
        const name = normName(row[COL_NAME]);
        const email = normEmail(row[COL_EMAIL]);
        const phone = phoneCell(row[COL_PHONE]);
        const birth = parseBirthCell(row[COL_BIRTH]);
        setImportProgress(`بيعالج ${i + 1} من ${valid.length}: ${name}...`);

        if (!email || !email.includes('@')) { failed.push({ name, reason: 'الإيميل ناقص أو مش صح' }); continue; }
        if (!birth) { failed.push({ name, reason: 'تاريخ الميلاد ناقص أو مش مفهوم' }); continue; }

        const existing = byEmail.get(email);
        try {
          if (existing) {
            const { data, error } = await supabase.functions.invoke('create-servant', {
              body: {
                action: 'update',
                id: existing.id,
                display_name: name,
                email,
                phone: phone || existing.phone || '',
                birth_date: birth,
              },
            });
            if (error) throw error;
            if (data?.error) throw new Error(data.error);
            updated.push(name);
          } else {
            const { data, error } = await supabase.functions.invoke('create-servant', {
              body: { display_name: name, email, phone, birth_date: birth, event_ids: [] },
            });
            if (error) throw error;
            if (data?.error) throw new Error(data.error);
            byEmail.set(email, { id: data.id });
            ok.push(name);
          }
        } catch (e) {
          failed.push({ name, reason: e.message });
        }
      }

      setImportProgress('');
      setImportReport({ ok, updated, failed });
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
      <section className="rounded-2xl bg-white p-5 shadow space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-lg font-extrabold text-brand-900">الخدام ({servants.length})</h2>
            {servants.length > 0 && (
              <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-slate-600">
                <input
                  type="checkbox"
                  className="h-4 w-4 rounded accent-brand-700"
                  checked={servants.length > 0 && selectedIds.size === servants.length}
                  onChange={toggleSelectAll}
                />
                تحديد الكل
              </label>
            )}
            {selectedIds.size > 0 && (
              <button
                type="button"
                onClick={bulkResend}
                disabled={busy}
                className="rounded-xl bg-amber-500 px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
              >
                {busy ? (bulkProgress || '...') : `إعادة إرسال إيميل التفعيل (${selectedIds.size})`}
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <button onClick={downloadTemplate} className="rounded-xl bg-slate-100 px-4 py-2 font-bold text-slate-700">
              تحميل قالب إكسل
            </button>
            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={!!importProgress}
              className="rounded-xl bg-emerald-600 px-4 py-2 font-bold text-white disabled:opacity-50"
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

        <p className="text-xs text-slate-500">
          الأعمدة: <b>{COL_NAME}</b> · <b>{COL_PHONE}</b> · <b>{COL_EMAIL}</b> · <b>{COL_BIRTH}</b>. الخادم اللي إيميله موجود بيتحدّث، والجديد بيتسجّل.
        </p>

        {importProgress && (
          <p className="rounded-xl bg-brand-50 p-3 text-sm font-semibold text-brand-700">{importProgress}</p>
        )}

        {importReport && (
          <div className="space-y-2 rounded-xl border border-slate-200 p-3">
            <p className="font-bold text-emerald-700">
              تم إنشاء {importReport.ok.length} خادم{importReport.ok.length > 0 ? `: ${importReport.ok.join('، ')}` : ''}
            </p>
            {importReport.updated.length > 0 && (
              <p className="font-bold text-brand-700">
              اتحدّث {importReport.updated.length} خادم: {importReport.updated.join('، ')}
              </p>
            )}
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
                <span className="text-sm font-semibold text-slate-600">الاسم الثلاثي</span>
                <input
                  name="servant-name"
                  autoComplete="off"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2"
                  placeholder="مثال: مرقس بطرس حنا"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  required
                  dir="rtl"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-sm font-semibold text-slate-600">الإيميل (ده هيدخل بيه)</span>
                <input
                  type="email"
                  name="servant-email"
                  autoComplete="off"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2"
                  placeholder="name@example.com"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  required
                  dir="ltr"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-sm font-semibold text-slate-600">التليفون</span>
                <input
                  name="servant-phone"
                  autoComplete="off"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2"
                  placeholder="01000000000"
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                  inputMode="tel"
                  dir="ltr"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-sm font-semibold text-slate-600">تاريخ الميلاد</span>
                <input
                  type="date"
                  name="servant-birth"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2"
                  value={newBirth}
                  onChange={(e) => setNewBirth(e.target.value)}
                  required
                />
              </label>
            </div>

            <p className="text-xs text-slate-500">
              الخادم بيفعّل حسابه بنفسه من شاشة الدخول: بيكتب اسمه الثلاثي وإيميله وتاريخ ميلاده، وبعدين يختار كلمة السر.
            </p>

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
            className={`rounded-2xl bg-white p-5 shadow space-y-3 border-r-4 ${
              s.is_active ? 'border-brand-400' : 'border-slate-300'
            }`}
          >
            {/* هيدر الخادم */}
            <div className="flex flex-wrap items-start justify-between gap-2">
              <input
                type="checkbox"
                className="mt-1 h-5 w-5 shrink-0 cursor-pointer rounded accent-brand-700"
                checked={selectedIds.has(s.id)}
                onChange={() => toggleSelected(s.id)}
                aria-label={`تحديد ${s.display_name}`}
              />
              <div>
                <h3 className="font-extrabold text-slate-800">{s.display_name}</h3>
                <p className="text-sm text-slate-500">
                  <span className="font-mono text-slate-700" dir="ltr">{s.email || s.login_name}</span>
                  {s.phone && <>{' · '}<span dir="ltr">{s.phone}</span></>}
                  {s.birth_date && <>{' · '}<span>{s.birth_date}</span></>}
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
                  {expandedId === s.id ? 'إغلاق' : 'تعديل'}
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

            {/* ——— تعديل بيانات الخادم والفعاليات والصلاحيات (قابل للطي) ——— */}
            {expandedId === s.id && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block space-y-1">
                    <span className="text-sm font-semibold text-slate-600">الاسم الثلاثي</span>
                    <input
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2"
                      value={editForm.name}
                      onChange={(e) => setEditForm((f) => ({ ...f, name: e.target.value }))}
                      dir="rtl"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-sm font-semibold text-slate-600">الإيميل</span>
                    <input
                      type="email"
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2"
                      value={editForm.email}
                      onChange={(e) => setEditForm((f) => ({ ...f, email: e.target.value }))}
                      dir="ltr"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-sm font-semibold text-slate-600">التليفون</span>
                    <input
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2"
                      value={editForm.phone}
                      onChange={(e) => setEditForm((f) => ({ ...f, phone: e.target.value }))}
                      inputMode="tel"
                      placeholder="01000000000"
                      dir="ltr"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-sm font-semibold text-slate-600">تاريخ الميلاد</span>
                    <input
                      type="date"
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2"
                      value={editForm.birth}
                      onChange={(e) => setEditForm((f) => ({ ...f, birth: e.target.value }))}
                    />
                  </label>
                </div>
                <button
                  type="button"
                  onClick={() => saveDetails(s)}
                  disabled={busy}
                  className="rounded-xl bg-brand-700 px-4 py-2 font-bold text-white disabled:opacity-50"
                >
                  حفظ البيانات
                </button>
                <button
                  type="button"
                  onClick={() => resendEmail(s)}
                  disabled={busy}
                  className="ms-2 rounded-xl bg-slate-200 px-4 py-2 font-bold text-slate-700 disabled:opacity-50"
                >
                  إعادة إرسال إيميل التفعيل
                </button>
                <button
                  type="button"
                  onClick={() => resetPassword(s)}
                  disabled={busy}
                  className="ms-2 rounded-xl bg-amber-100 px-4 py-2 font-bold text-amber-800 disabled:opacity-50"
                >
                  إعادة تعيين كلمة السر
                </button>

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
                  {busy ? '...' : 'حفظ الفعاليات'}
                </button>
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
