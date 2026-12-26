import { useBackStep } from '../lib/useBackStep.js';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import { supabase } from '../lib/supabase.js';
import RankingPage from '../components/RankingPage.jsx';
import AdminSettings from './AdminSettings.jsx';
import { ServantSummary, ServantEvents, ServantPeople, ServantSuggest, ServantSettings, ComingSoon } from '../components/ServantPages.jsx';
import { useTabOrder, orderTabs } from '../components/TabOrder.jsx';
import { SERVANT_TABS } from '../lib/tabs.js';
import { useTabSwipe } from '../lib/useTabSwipe.js';
import ServantServantsList from '../components/ServantServantsList.jsx';
import MessagesCenter from '../components/MessagesCenter.jsx';
import { useOfflineSync } from '../lib/useOfflineSync.js';
import { cacheSet, cacheGet, cachedKidByCode, fetchKidsAndClasses, isTodayOrYesterdayCairo, cairoDay, HOUR } from '../lib/offlineCache.js';
import { isFullName, normalizeName, FULL_NAME_MSG } from '../lib/kidRules.js';
import { friendlyError } from '../lib/errors.js';
import { BonusModal, MoveModal } from '../components/SummaryModals.jsx';
import RoleHeader from '../components/RoleHeader.jsx';
import WelcomeBand from '../components/WelcomeBand.jsx';
import AppFooter from '../components/AppFooter.jsx';
import BulkKidPhotos from '../components/BulkKidPhotos.jsx';
import { CameraIcon } from '../components/MenuHintItem.jsx';
import KidsFileTools from '../components/KidsFileTools.jsx';
import PendingRequests from '../components/PendingRequests.jsx';

// مكتبة قراءة QR تقيلة، بنأجل تحميلها لحد ما الخادم يفتح الكاميرا
const QrScanner = lazy(() => import('../components/QrScanner.jsx'));

export default function ServantHome({ profile }) {
  const [section, setSection] = useState('home');
  const navRef = useRef(null);
  // لما القسم يتغيّر، التاب المختار يتحط في نص شريط التابات عشان يبان كامل
  useEffect(() => {
    const el = navRef.current?.querySelector('[aria-current="page"]');
    el?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
  }, [section]);
  useBackStep('section', section, setSection);
  const [tabOrder, setTabOrder] = useTabOrder('servant', SERVANT_TABS, profile.tab_order?.servant);
  // سحب الشاشة بين الأقسام (بنفس ترتيب الشريط الظاهر)
  useTabSwipe(orderTabs(SERVANT_TABS, tabOrder).map((t) => t.key), section, setSection);
  const [openKidId, setOpenKidId] = useState(null); // مخدوم بيتفتح من الترتيب
  const canAddKids = ['direct', 'approve'].includes(profile.permissions?.kids_manage);
  // صلاحية تعديل مباشر للمخدومين (صور وأرقام) + الموافقة على طلبات التعديل
  const canDirectKidEdit = profile.permissions?.edit_data === 'direct' || profile.permissions?.admin === 'direct';
  const canSendMessages = ['direct', 'approve'].includes(profile.permissions?.messages);
  const canExport = (profile.permissions?.reports ?? 'none') !== 'none';
  const canEdit = ['direct', 'approve'].includes(profile.permissions?.kids_manage);
  // صلاحية الفعاليات: الإجراءات المسموحة (إضافة / تعديل / حذف)
  const evManage = ['direct', 'approve'].includes(profile.permissions?.edit_event ?? 'none');
  const evActions = profile.permissions?.event_actions ?? ['add', 'edit', 'delete'];
  const eventPerms = { add: evManage && evActions.includes('add'), edit: evManage && evActions.includes('edit'), delete: evManage && evActions.includes('delete') };
  // أدوات المخدومين بتتفتح من علامة + جوه شاشة المخدومين، وكل واحدة تظهر بس لو الأدمن مدّاها صلاحية
  const peopleMenu = [
    canAddKids && { key: 'add', label: 'إضافة مخدومين', node: <ServantAddKids profile={profile} /> },
    canEdit && { key: 'edit', label: 'تعديل البيانات', node: <ServantEditKids profile={profile} /> },
    { key: 'file', label: 'ملف المخدومين (إكسيل)', node: <KidsFileTools /> },
    {
      key: 'photos',
      label: 'رفع صور المخدومين',
      node: <BulkKidPhotos />,
      icon: <CameraIcon />,
      actionLabel: 'افتح شاشة الرفع',
      hint: 'ارفع صور المخدومين مرة واحدة. اسم كل صورة لازم يكون كود الكارت أو الكود القصير، مثلاً 4821.jpg. الصورة بتتصغر تلقائياً قبل الرفع.',
    },
  ].filter(Boolean);

  return (
    <div className="admin-church-shell church-role-theme flex min-h-[100dvh] flex-col px-4 py-4 sm:px-6 sm:py-10">
      <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-4">
      <RoleHeader
        title={<WelcomeBand label="لوحة الخادم" name={profile.display_name} />}
        onSignOut={() => supabase.auth.signOut()}
      />

      <nav ref={navRef} aria-label="أقسام الخادم" className="no-print flex gap-2 overflow-x-auto pb-2 sm:flex-wrap sm:overflow-visible sm:pb-0">
        {orderTabs(SERVANT_TABS, tabOrder).map((t) => (
          <Tab key={t.key} active={section === t.key} onClick={() => setSection(t.key)}>{t.label}</Tab>
        ))}
      </nav>

      <main className="min-w-0 rounded-[1.75rem] border border-[#e9cfa3] bg-white p-4 text-[#1d2f52] shadow-2xl sm:p-8">
        {canDirectKidEdit && <div className="mb-4"><PendingRequests /></div>}
        {section === 'home' && <ServantSummary onGo={setSection} profile={profile} />}
        {section === 'events' && <ServantEvents eventPerms={eventPerms} />}
        {section === 'people' && (
          <ServantPeople initialKidId={openKidId} onKidOpened={() => setOpenKidId(null)} canEdit={canEdit} canDirectPhoto={canDirectKidEdit} menu={peopleMenu} />
        )}
        {section === 'board' && (
          <RankingPage onOpenKid={(id) => { setOpenKidId(id); setSection('people'); }} />
        )}
        {section === 'attendance' && <AttendanceConsole profile={profile} />}
        {section === 'badges' && <ComingSoon title="الشارات" />}
        {section === 'messages' && (canSendMessages ? <MessagesCenter /> : <p className="rounded-2xl bg-white p-4 text-sm text-slate-500 shadow">صلاحية الرسائل مش متفعلة ليك. اطلبها من الأدمن.</p>)}
        {section === 'settings' && (
          <>
            <ServantSettings order={tabOrder} setOrder={setTabOrder} />
            {profile.permissions?.settings_page === 'direct' && (
              <AdminSettings servant profile={profile} tabOrder={tabOrder} setTabOrder={setTabOrder} />
            )}
          </>
        )}
        {section === 'suggest' && <ServantSuggest />}
        {section === 'servants' && <ServantServantsList />}
      </main>
      <AppFooter />
      </div>
    </div>
  );
}

// ——— تعديل بيانات المخدومين (واحد واحد أو Excel) — بصلاحية kids_manage ———
const EDIT_COL = {
  code: 'الكود',
  name: 'الاسم الثلاثي',
  family: 'اسم الأسرة',
  cls: 'الفصل',
  phone: 'رقم واتساب ولي الأمر',
  birth: 'تاريخ الميلاد',
};

function ServantEditKids({ profile }) {
  const [kids, setKids] = useState(null);
  const [classes, setClasses] = useState([]);
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState(null);
  const [name, setName] = useState('');
  const [family, setFamily] = useState('');
  const [classId, setClassId] = useState('');
  const [phone, setPhone] = useState('');
  const [birth, setBirth] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [report, setReport] = useState(null); // { updated, pending, not_found: [] }

  const isApprove = profile.permissions?.kids_manage === 'approve';

  useEffect(() => {
    if (!navigator.onLine) { setErr('أنت offline — هنعدّل لما يرجع الاتصال'); return; }
    Promise.all([
      supabase.from('kids').select('id,full_name,family_name,class_id,short_code').order('full_name'),
      supabase.from('classes').select('id,name').order('name'),
    ]).then(([k, c]) => {
      if (k.error || c.error) setErr((k.error || c.error).message);
      else { setKids(k.data ?? []); setClasses(c.data ?? []); }
    });
  }, []);

  const className = (id) => classes.find((c) => c.id === id)?.name ?? '';
  const q = normalizeName(search);
  const matches = kids && q
    ? kids.filter((k) => k.full_name.includes(q) || (k.short_code ?? '').includes(q.toUpperCase())).slice(0, 30)
    : [];

  async function pick(k) {
    setSelectedId(k.id);
    setName(k.full_name);
    setFamily(k.family_name ?? '');
    setClassId(String(k.class_id));
    setPhone('');
    setBirth('');
    setMsg(''); setErr(''); setReport(null);
    const { data } = await supabase.from('kid_details').select('phone,birth_date').eq('kid_id', k.id).maybeSingle();
    setPhone(data?.phone ?? '');
    setBirth(data?.birth_date ?? '');
  }

  async function saveOne(e) {
    e.preventDefault();
    setMsg(''); setErr(''); setReport(null);
    const n = normalizeName(name);
    if (!isFullName(n)) return setErr(FULL_NAME_MSG);
    setBusy(true);
    try {
      const { data, error } = await supabase.rpc('staff_update_kid', {
        p_kid_id: selectedId,
        p_full_name: n,
        p_family_name: normalizeName(family) || null,
        p_class_id: Number(classId),
        p_phone: normalizeName(phone) || null,
        p_birth_date: birth || null,
      });
      if (error) throw new Error(error.message);
      setMsg(data?.type === 'pending' ? 'اتبعت للأدمن للموافقة' : 'اتحفظ التعديل');
      const { data: fresh } = await supabase.from('kids').select('id,full_name,family_name,class_id,short_code').order('full_name');
      setKids(fresh ?? []);
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setBusy(false);
    }
  }

  // Excel: الكود أو (الاسم + الفصل) للتطابق، وبيتحدث اللي فيه بيانات جديدة بس
  async function importExcel(file) {
    setMsg(''); setErr(''); setReport(null);
    setBusy(true);
    try {
      const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
      const raw = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '', raw: false });
      const rows = raw
        .map((r) => ({
          code: readKidCol(r, EDIT_COL.code),
          name: readKidCol(r, EDIT_COL.name),
          family: readKidCol(r, EDIT_COL.family),
          cls: readKidCol(r, EDIT_COL.cls),
          phone: readKidCol(r, EDIT_COL.phone),
          birth: readKidCol(r, EDIT_COL.birth),
        }))
        .filter((r) => r.code || r.name);
      if (!rows.length) throw new Error('الملف فاضي أو أسماء الأعمدة غلط');

      // تاريخ الميلاد لازم يكون 2014-05-12 — اللي مش بالصيغة دي بيتتجاهل ونقوله
      let badBirth = 0;
      for (const r of rows) {
        if (r.birth && !/^\d{4}-\d{2}-\d{2}$/.test(r.birth)) { r.birth = ''; badBirth++; }
      }

      const { data, error } = await supabase.rpc('staff_bulk_update_kids', { p_rows: rows });
      if (error) throw new Error(error.message);
      setReport({
        updated: data.updated ?? 0,
        pending: data.pending ?? 0,
        not_found: data.not_found ?? [],
        badBirth,
      });
      const { data: fresh } = await supabase.from('kids').select('id,full_name,family_name,class_id,short_code').order('full_name');
      setKids(fresh ?? []);
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      {msg && <p className="rounded-xl bg-emerald-50 p-3 text-sm font-semibold text-emerald-700">{msg}</p>}
      {err && <p className="whitespace-pre-line rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-600">{err}</p>}
      {isApprove && (
        <p className="rounded-xl bg-amber-50 p-3 text-sm font-semibold text-amber-800">
          التعديلات بتتبعت للأدمن للموافقة قبل ما تتسجل.
        </p>
      )}

      <section className="space-y-3 rounded-2xl bg-white p-4 shadow">
        <h2 className="font-extrabold text-brand-900">تعديل مخدوم</h2>
        <input
          className="w-full rounded-xl border border-slate-300 px-3 py-2"
          placeholder="ابحث بالاسم أو الكود"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        {matches.length > 0 && (
          <ul className="max-h-48 divide-y overflow-y-auto rounded-xl border border-slate-200">
            {matches.map((k) => (
              <li key={k.id}>
                <button type="button" onClick={() => pick(k)} className={`w-full px-3 py-2 text-start ${selectedId === k.id ? 'bg-brand-50 font-bold' : ''}`}>
                  {k.full_name} <span className="text-xs text-slate-400">· {className(k.class_id)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}

        {selectedId && (
          <form onSubmit={saveOne} className="space-y-2 border-t border-slate-100 pt-3">
            <input className="w-full rounded-xl border border-slate-300 px-3 py-2" placeholder="الاسم الثلاثي" value={name} onChange={(e) => setName(e.target.value)} />
            <input className="w-full rounded-xl border border-slate-300 px-3 py-2" placeholder="اسم الأسرة" value={family} onChange={(e) => setFamily(e.target.value)} />
            <select className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2" value={classId} onChange={(e) => setClassId(e.target.value)}>
              {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <label className="block space-y-1">
              <span className="text-sm font-semibold text-slate-600">رقم واتساب ولي الأمر</span>
              <input
                className="w-full rounded-xl border border-slate-300 px-3 py-2"
                placeholder="مثال: 01000000000"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                inputMode="tel"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-sm font-semibold text-slate-600">تاريخ الميلاد</span>
              <input
                type="date"
                className="w-full rounded-xl border border-slate-300 px-3 py-2"
                value={birth}
                onChange={(e) => setBirth(e.target.value)}
              />
            </label>
            <button disabled={busy} className="w-full rounded-xl bg-brand-700 py-2 font-bold text-white disabled:opacity-50">
              {busy ? '...' : 'حفظ التعديل'}
            </button>
          </form>
        )}
      </section>

      <section className="space-y-3 rounded-2xl bg-white p-4 shadow">
        <h2 className="font-extrabold text-brand-900">تحديث جماعي من Excel</h2>
        <p className="text-xs text-slate-500">
          الأعمدة: <b>{EDIT_COL.code}</b> أو <b>{EDIT_COL.name}</b> + <b>{EDIT_COL.cls}</b>، واختياري: <b>{EDIT_COL.family}</b>، <b>{EDIT_COL.phone}</b>.
          المخدوم بيتطابق بالكود (أو بالاسم والفصل)، والخانات الفاضية مش بتمسح حاجة.
          تقدر تصدّر الملف من «سحب البيانات» وتضيف الأرقام عليه وترفعه تاني.
        </p>
        <input
          type="file"
          accept=".xlsx,.xls,.csv"
          disabled={busy}
          onChange={(e) => e.target.files[0] && importExcel(e.target.files[0])}
          className="text-sm"
        />
        {report && (
          <div className="space-y-2 rounded-xl bg-slate-50 p-3 text-sm">
            <p className="font-bold text-emerald-700">
              اتحدّث {report.updated}{report.pending ? ` · اتبعت للموافقة ${report.pending}` : ''}
            </p>
            {report.not_found.length > 0 && (
              <p className="text-red-600">مالقيناش: {report.not_found.join('، ')}</p>
            )}
            {report.badBirth > 0 && (
              <p className="text-amber-700">تاريخ ميلاد {report.badBirth} صف مش بالصيغة الصح (2014-05-12) فاتتجاهل.</p>
            )}
          </div>
        )}
      </section>
    </div>
  );
}

// ——— سحب بيانات المخدومين لإكسيل — بصلاحية reports ———
// بيانات الأهل والتليفونات (kid_details) للأدمن بس، فمش بتتسحب هنا
function ServantKidsExport() {
  const [kids, setKids] = useState(null);
  const [classes, setClasses] = useState([]);
  const [filterClass, setFilterClass] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!navigator.onLine) { setErr('أنت offline — هنسحب البيانات لما يرجع الاتصال'); return; }
    Promise.all([
      supabase.from('kids').select('id,full_name,family_name,class_id,short_code').order('full_name'),
      supabase.from('classes').select('id,name').order('name'),
    ]).then(([k, c]) => {
      if (k.error || c.error) setErr((k.error || c.error).message);
      else { setKids(k.data ?? []); setClasses(c.data ?? []); }
    });
  }, []);

  const shown = kids ? kids.filter((k) => !filterClass || String(k.class_id) === filterClass) : [];
  const className = (id) => classes.find((c) => c.id === id)?.name ?? '';

  function exportKids() {
    const rows = shown.map((k) => ({
      [KID_COL.name]: k.full_name,
      [KID_COL.family]: k.family_name ?? '',
      [KID_COL.cls]: className(k.class_id),
      'الكود': k.short_code,
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    ws['!cols'] = [{ wch: 32 }, { wch: 22 }, { wch: 18 }, { wch: 12 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'المخدومين');
    const date = new Date().toISOString().slice(0, 10);
    XLSX.writeFile(wb, `المخدومين - ${date}.xlsx`);
  }

  return (
    <div className="space-y-4">
      {err && <p className="rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-600">{err}</p>}
      <section className="space-y-3 rounded-2xl bg-white p-4 shadow">
        <h2 className="font-extrabold text-brand-900">سحب بيانات المخدومين</h2>
        {kids === null && !err && <p className="text-slate-500">جاري التحميل...</p>}
        {kids && (
          <>
            <select
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2"
              value={filterClass}
              onChange={(e) => setFilterClass(e.target.value)}
            >
              <option value="">كل الفصول</option>
              {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <p className="text-sm text-slate-500">هيتسحب {shown.length} مخدوم (الاسم، الأسرة، الفصل، الكود)</p>
            <button
              onClick={exportKids}
              disabled={shown.length === 0}
              className="w-full rounded-xl bg-emerald-600 py-2 font-bold text-white disabled:opacity-50"
            >
              تصدير Excel
            </button>
          </>
        )}
      </section>
    </div>
  );
}

// ——— إضافة مخدومين للخادم (يدوي أو Excel) — بتتقفل بصلاحية kids_manage ———
// الصلاحية والقواعد بتتفرض على السيرفر في RPC staff_add_kid، والواجهة بس بتعرض النتيجة
const KID_COL = { name: 'الاسم الثلاثي', family: 'اسم الأسرة', cls: 'الفصل' };

function readKidCol(row, header) {
  const key = Object.keys(row).find((k) => normalizeName(k) === normalizeName(header));
  return key ? normalizeName(row[key]) : '';
}

function ServantAddKids({ profile }) {
  const [classes, setClasses] = useState([]);
  const [name, setName] = useState('');
  const [family, setFamily] = useState('');
  const [classId, setClassId] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [report, setReport] = useState(null); // { added, pending, failed: [] }

  const isApprove = profile.permissions?.kids_manage === 'approve';

  useEffect(() => {
    if (!navigator.onLine) { setErr('أنت offline — هنضيف لما يرجع الاتصال'); return; }
    supabase.from('classes').select('id,name').order('name').then(({ data, error }) => {
      if (error) setErr(error.message);
      else setClasses(data ?? []);
    });
  }, []);

  // بيرجع 'added' أو 'pending'، أو بيرمي خطأ الداتابيز بالعربي
  async function addOne({ full_name, family_name, class_id }) {
    const { data, error } = await supabase.rpc('staff_add_kid', {
      p_full_name: full_name,
      p_family_name: family_name || null,
      p_class_id: class_id,
    });
    if (error) throw new Error(error.message);
    return data?.type;
  }

  function successText(type) {
    return type === 'pending' ? 'اتبعت للأدمن للموافقة' : 'اتضاف';
  }

  async function submitManual(e) {
    e.preventDefault();
    setErr(''); setMsg(''); setReport(null);
    const n = normalizeName(name);
    if (!classId) return setErr('اختار الفصل');
    if (!isFullName(n)) return setErr(FULL_NAME_MSG);
    setBusy(true);
    try {
      const type = await addOne({ full_name: n, family_name: normalizeName(family), class_id: Number(classId) });
      setMsg(`${n} ${successText(type)}`);
      setName(''); setFamily('');
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setBusy(false);
    }
  }

  // Excel: كل صف بيتبعت لنفس الـ RPC، فنفس القواعد والصلاحية بتتطبق
  // ملاحظة: الخادم مش بيرفع صور ولا كروت QR من الإكسيل (ده للأدمن)
  async function importExcel(file) {
    setErr(''); setMsg(''); setReport(null);
    setBusy(true);
    try {
      const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
      const raw = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '', raw: false });
      const rows = raw
        .map((r) => ({
          name: readKidCol(r, KID_COL.name),
          family: readKidCol(r, KID_COL.family),
          cls: readKidCol(r, KID_COL.cls),
        }))
        .filter((r) => r.name || r.cls);
      if (!rows.length) throw new Error('الملف فاضي أو أسماء الأعمدة غلط');

      const byName = new Map(classes.map((c) => [normalizeName(c.name), c.id]));
      const out = { added: 0, pending: 0, failed: [] };
      for (const [i, r] of rows.entries()) {
        const label = `صف ${i + 1} (${r.name || '—'})`;
        const cid = byName.get(r.cls);
        if (!cid) { out.failed.push(`${label}: الفصل "${r.cls}" مش موجود`); continue; }
        if (!isFullName(r.name)) { out.failed.push(`${label}: ${FULL_NAME_MSG}`); continue; }
        try {
          const type = await addOne({ full_name: r.name, family_name: r.family, class_id: cid });
          if (type === 'pending') out.pending++; else out.added++;
        } catch (ex) {
          out.failed.push(`${label}: ${ex.message}`);
        }
      }
      setReport(out);
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      {msg && <p className="rounded-xl bg-emerald-50 p-3 text-sm font-semibold text-emerald-700">{msg}</p>}
      {err && <p className="whitespace-pre-line rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-600">{err}</p>}

      {isApprove && (
        <p className="rounded-xl bg-amber-50 p-3 text-sm font-semibold text-amber-800">
          الإضافات بتتبعت للأدمن للموافقة قبل ما تتسجل.
        </p>
      )}

      <section className="space-y-3 rounded-2xl bg-white p-4 shadow">
        <h2 className="font-extrabold text-brand-900">إضافة يدوية</h2>
        <form onSubmit={submitManual} className="space-y-2">
          <input
            className="w-full rounded-xl border border-slate-300 px-3 py-2"
            placeholder="الاسم الثلاثي"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <input
            className="w-full rounded-xl border border-slate-300 px-3 py-2"
            placeholder="اسم الأسرة"
            value={family}
            onChange={(e) => setFamily(e.target.value)}
          />
          <select
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2"
            value={classId}
            onChange={(e) => setClassId(e.target.value)}
          >
            <option value="">اختار الفصل</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
          <button disabled={busy} className="w-full rounded-xl bg-brand-700 py-2 font-bold text-white disabled:opacity-50">
            {busy ? '...' : 'إضافة'}
          </button>
        </form>
      </section>

      <section className="space-y-3 rounded-2xl bg-white p-4 shadow">
        <h2 className="font-extrabold text-brand-900">استيراد من Excel</h2>
        <p className="text-xs text-slate-500">
          الأعمدة: <b>{KID_COL.name}</b> (ثلاثي على الأقل) و<b>{KID_COL.family}</b> و<b>{KID_COL.cls}</b> (زي اسم الفصل بالظبط).
          الصور والكروت بيضيفها الأدمن.
        </p>
        <input
          type="file"
          accept=".xlsx,.xls,.csv"
          disabled={busy}
          onChange={(e) => e.target.files[0] && importExcel(e.target.files[0])}
          className="text-sm"
        />
        {report && (
          <div className="space-y-2 rounded-xl bg-slate-50 p-3 text-sm">
            <p className="font-bold text-emerald-700">
              اتضاف {report.added}{report.pending ? ` · اتبعت للموافقة ${report.pending}` : ''}
            </p>
            {report.failed.length > 0 && (
              <ul className="list-inside list-disc text-red-600">
                {report.failed.map((f, i) => <li key={i}>{f}</li>)}
              </ul>
            )}
          </div>
        )}
      </section>
    </div>
  );
}

// كونسول تسجيل الحضور: مشترك بين شاشة الخادم وتاب "تسجيل الحضور" عند الأدمن
export function AttendanceConsole({ profile }) {
  const isAdmin = profile.role === 'admin';
  const today = cairoDate();
  const [tab, setTab] = useState('camera');
  useBackStep('tab', tab, setTab);
  const [events, setEvents] = useState(null); // null = لسه بيحمّل
  const [selEvent, setSelEvent] = useState('');
  const [loadErr, setLoadErr] = useState('');
  const [selDate, setSelDate] = useState(today);      // الأدمن بس بيقدر يغيّره ليوم فات
  const [pastDates, setPastDates] = useState([]);     // المواعيد السابقة للفعالية المختارة (الأدمن)
  const [pastPosition, setPastPosition] = useState(1); // ترتيب الحضور ليوم فات (الأدمن يختاره)

  const offlineSync = useOfflineSync();
  const { isOnline, pending, syncing, lastSync } = offlineSync;

  // الخادم: فعاليات النهارده المسموحة حسب الجدول والصلاحية
  // الأدمن: كل الفعاليات النشطة، والمواعيد بتتحدد بعدين
  useEffect(() => {
    (async () => {
      const { data, error } = await supabase.rpc('my_events_today');
      let todays = error ? [] : data ?? [];
      if (!error) cacheSet('events.today', { day: cairoDay(0), rows: todays });
      if (error) {
        // مفيش نت: نستخدم آخر فعاليات اتحفظت في الجهاز (لو من النهارده أو امبارح)
        const cached = cacheGet('events.today', 30 * HOUR);
        if (cached && isTodayOrYesterdayCairo(cached.day)) todays = cached.rows ?? [];
        else setLoadErr(error.message);
      }
      // فعالية overnight ممكن تظهر مرتين (نافذة امبارح المفتوحة + نهارده): بنعرضها مرة واحدة، والسيرفر بيختار النافذة الصح
      let list = todays.filter((ev, i, arr) => arr.findIndex((x) => x.id === ev.id) === i);
      if (isAdmin) {
        const { data: all, error: allErr } = await supabase
          .from('events').select('id,name').eq('is_active', true).order('name');
        // مفيش نت: الأدمن بياخد قايمة الفعاليات الكاملة من آخر نسخة اتحفظت، ولو مفيش نسخة نعرض فعاليات النهارده
        let source = all;
        if (allErr) {
          source = cacheGet('events.all', 30 * HOUR) ?? todays.map((t) => ({ id: t.id, name: t.name }));
          if (!source.length) setLoadErr(allErr.message);
        } else {
          cacheSet('events.all', all ?? []);
        }
        const todayTimes = Object.fromEntries(todays.map((t) => [t.id, t]));
        list = (source ?? []).map((ev) => ({
          id: ev.id,
          name: ev.name,
          start_time: todayTimes[ev.id]?.start_time ?? null,
          end_time: todayTimes[ev.id]?.end_time ?? null,
          end_offset: todayTimes[ev.id]?.end_offset ?? 0,
          service_date: todayTimes[ev.id]?.service_date ?? null,
        }));
      }
      setEvents(list);
      if (list.length) setSelEvent(String(list[0].id));
    })();
  }, [isAdmin]);

  // الأدمن: المواعيد السابقة للفعالية المختارة
  useEffect(() => {
    if (!isAdmin || !selEvent) return;
    supabase.rpc('event_past_dates', { p_event_id: Number(selEvent), p_days: 120 })
      .then(({ data, error }) => {
        if (error) setLoadErr(error.message);
        else setPastDates((data ?? []).map((r) => r.service_date));
      });
  }, [isAdmin, selEvent]);

  const event = events?.find((e) => String(e.id) === selEvent);
  const isPast = selDate < today;
  const ended = isPast ? false : isEnded(event);
  // بعد انتهاء الفعالية: الأدمن، أو الخادم بصلاحية past_scan
  const canLate = isAdmin || profile.permissions?.admin === 'direct' || ['direct', 'approve'].includes(profile.permissions?.attendance_edit ?? 'none') || ['direct', 'approve'].includes(profile.permissions?.past_scan ?? 'none');
  // التسجيل المتأخر: ليوم فات، أو لفعالية النهارده اللي خلصت (لو مسموح)
  const lateMode = isPast || (ended && canLate);

  // تسجيل متأخر: الأدمن بيسجل مباشرة، والخادم بيمر على الصلاحية (مباشرة أو موافقة)
  const recordPast = useCallback(async ({ card_code, event_id }) => {
    const { data, error } = await supabase.rpc(isAdmin ? 'record_scan_past' : 'staff_record_past', {
      p_card_code: card_code,
      p_event_id: Number(event_id),
      p_date: selDate,
      p_position: pastPosition,
    });
    if (error) throw error;
    return data;
  }, [isAdmin, selDate, pastPosition]);

  // المواعيد السابقة مقسمة بالشهر والأسبوع
  const pastGroups = useMemo(() => {
    const groups = new Map();
    for (const d of pastDates) {
      const day = Number(d.slice(8, 10));
      const month = new Date(d + 'T12:00:00').toLocaleDateString('ar-EG', { month: 'long', year: 'numeric' });
      const label = `${month} — الأسبوع ${Math.ceil(day / 7)}`;
      if (!groups.has(label)) groups.set(label, []);
      groups.get(label).push(d);
    }
    return [...groups.entries()].map(([label, dates]) => ({ label, dates }));
  }, [pastDates]);

  return (
    <>
      {events === null && <p className="text-center text-slate-500">جاري التحميل...</p>}

      {events?.length === 0 && (
        <p className="rounded-2xl bg-amber-50 p-4 text-center font-semibold text-amber-800">
          {loadErr ? `حصلت مشكلة: ${loadErr}` : 'مفيش فعاليات ليك النهارده.'}
        </p>
      )}

      {events?.length > 0 && (
        <>
          {/* مؤشر الحالة: offline / sync */}
          {!isOnline && (
            <div className="flex items-center gap-2 rounded-xl bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-800">
              <span>🔴</span>
              <span>أنت offline — المسحات بتتحفظ محلياً{pending > 0 ? ` (${pending} منتظِرة)` : ''}</span>
            </div>
          )}
          {isOnline && pending > 0 && (
            <div className="flex items-center gap-2 rounded-xl bg-blue-50 px-3 py-2 text-sm font-semibold text-blue-800">
              <span>{syncing ? '⏳' : '🟢'}</span>
              <span>{syncing ? `جاري رفع ${pending} مسحة...` : `${pending} مسحة بتترفع الآن...`}</span>
            </div>
          )}
          {isOnline && !syncing && lastSync && (lastSync.ok > 0 || lastSync.failed > 0 || lastSync.dupes > 0) && (
            <div className="rounded-xl bg-green-50 px-3 py-2 text-sm font-semibold text-green-800">
              ✅ اترفعت {lastSync.ok} مسحة
              {lastSync.dupes > 0 ? ` · ${lastSync.dupes} مسجلة سابقاً` : ''}
              {lastSync.failed > 0 ? ` · فشلت ${lastSync.failed}` : ''}
            </div>
          )}

          <label className="block space-y-1">
            <span className="text-sm font-semibold text-slate-600">الفعالية</span>
            <select
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2"
              value={selEvent}
              onChange={(e) => { setSelEvent(e.target.value); setSelDate(today); }}
            >
              {events.map((ev) => (
                <option key={ev.id} value={String(ev.id)}>
                  {ev.name}
                  {ev.start_time
                    ? ` — ${ev.start_time.slice(0, 5)}${ev.end_time ? ` إلى ${ev.end_time.slice(0, 5)}` : ''}`
                    : isAdmin ? '' : ''}
                </option>
              ))}
            </select>
          </label>

          {isAdmin && (
            <label className="block space-y-1">
              <span className="text-sm font-semibold text-slate-600">اليوم</span>
              <select
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2"
                value={selDate}
                onChange={(e) => setSelDate(e.target.value)}
              >
                <option value={today}>النهارده</option>
                {pastGroups.map((g) => (
                  <optgroup key={g.label} label={g.label}>
                    {g.dates.map((d) => (
                      <option key={d} value={d}>
                        {new Date(d + 'T12:00:00').toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'numeric' })}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </label>
          )}

          {lateMode && (
            <div className="space-y-2 rounded-2xl bg-amber-50 p-3">
              <p className="text-sm font-semibold text-amber-800">
                {isPast ? 'تسجيل ليوم فات' : 'الفعالية خلصت — تسجيل متأخر'} — اختار الترتيب اللي هيتحسب بيه النقط:
              </p>
              <div className="flex gap-2">
                {[[1, 'في الموعد'], [2, 'متأخر شوية'], [3, 'متأخر']].map(([p, label]) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPastPosition(p)}
                    className={`flex-1 rounded-xl px-2 py-2 text-sm font-bold ${pastPosition === p ? 'bg-brand-700 text-white' : 'bg-white text-slate-700'}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <nav className="grid grid-cols-3 gap-2">
            <Tab className="min-w-0 truncate px-2" active={tab === 'camera'} onClick={() => setTab('camera')}>Scan</Tab>
            <Tab className="min-w-0 truncate px-2" active={tab === 'list'} onClick={() => setTab('list')}>بحث بالاسم</Tab>
            <Tab className="min-w-0 truncate px-2" active={tab === 'summary'} onClick={() => setTab('summary')}>ملخص</Tab>
          </nav>

          {ended && !canLate && tab !== 'summary' && (
            <p className="rounded-2xl bg-red-50 p-4 text-center font-bold text-red-600">
              الفعالية خلصت الساعة {event.end_time.slice(0, 5)} — مينفعش تسجيل حضور دلوقتي.
            </p>
          )}

          {tab === 'camera' && (!ended || canLate) && <CameraTab eventId={selEvent} eventName={event?.name ?? ''} recordScan={lateMode ? recordPast : offlineSync.recordScan} />}
          {tab === 'list' && (!ended || canLate) && <ListTab eventId={selEvent} recordScan={lateMode ? recordPast : offlineSync.recordScan} />}
          {tab === 'summary' && <SummaryTab event={event} profile={profile} ended={ended} date={selDate} />}
        </>
      )}
    </>
  );
}

const cairoDate = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
const cairoTime = () => new Date().toLocaleTimeString('en-GB', { timeZone: 'Africa/Cairo', hour12: false }).slice(0, 5);
// الفعالية اللي بتخلص يوم تاني: لو اتسجلت النهارده (يوم البداية)، نهايتها بكرة فمش خلصانة
const isEnded = (ev) =>
  !!ev?.end_time &&
  !(ev.end_offset > 0 && ev.service_date === cairoDate()) &&
  cairoTime() > ev.end_time.slice(0, 5);

// بيحوّل نتيجة الـ record_scan لرسالة للخادم
function describe(data, fallbackName) {
  const name = data?.kid || fallbackName || '';
  if (data?.type === 'not_today') return { ok: false, text: 'الفعالية دي مش النهارده' };
  if (data?.type === 'closed') return { ok: false, text: 'الفعالية خلصت — مينفعش تسجيل' };
  if (data?.type === 'duplicate') return { ok: false, text: `"${name}" اتسجل حضوره قبل كده` };
  if (data?.type === 'unknown') return { ok: false, text: 'الكارت ده مش معروف' };
  if (data?.type === 'pending') return { ok: true, text: `📨 ${name} — اتبعت للأدمن للموافقة` };
  return { ok: true, text: `✅ ${name} — ${data?.points ?? 0} نقطة` };
}

/* ——— مسح بالكاميرا (متواصل) ——— */
// الكاميرا بتفضل مفتوحة. كل كارت بيتسجّل فوراً، ونتيجته بتظهر لحظات فوق. تحت: قايمة اللي اتسجّل من الخادم ده في الجلسة (الأحدث الأول).
function CameraTab({ eventId, eventName, recordScan }) {
  useEffect(() => { fetchKidsAndClasses(supabase); }, []);
  const [open, setOpen] = useState(false);
  const [toast, setToast] = useState(null);
  const [session, setSession] = useState([]); // [{key, name, points}] الأحدث الأول
  const eventRef = useRef(eventId);
  eventRef.current = eventId;
  const busyRef = useRef(false);
  const toastTimer = useRef(null);
  useEffect(() => () => clearTimeout(toastTimer.current), []);

  const showToast = useCallback((t) => {
    setToast(t);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2200);
  }, []);

  const onResult = useCallback(async (text) => {
    if (busyRef.current) return;
    busyRef.current = true;
    try {
      // الـ QR فيه لينك ?k=الكود، أو الكود لوحده
      let code = text.trim();
      try {
        const k = new URL(code).searchParams.get('k');
        if (k) code = k;
      } catch { /* مش لينك، نستخدم النص زي ما هو */ }

      const kid = cachedKidByCode(code)?.full_name;
      const data = await recordScan({
        card_code: code,
        event_id: Number(eventRef.current),
        kid_name: kid,
      });
      if (data?.type === 'offline_queued') {
        showToast({ ok: true, text: '📶 محفوظ محلياً — هيتسجّل لما الاتصال يرجع' });
      } else {
        const r = describe(data, kid);
        showToast(r);
        // بنضيف للقايمة بس اللي اتسجّل فعلاً أو مستني موافقة
        if (r.ok && (data?.type === 'success' || data?.type === 'pending' || !data?.type)) {
          setSession((s) => [
            { key: `${Date.now()}-${code}`, name: data?.kid || kid || '', points: data?.points ?? 0 },
            ...s,
          ]);
        }
      }
    } catch (e) {
      showToast({ ok: false, text: friendlyError(e) });
    }
    // تهدئة قصيرة عشان نفس الكارت ما يتسجلش مرتين من غير قصد
    setTimeout(() => { busyRef.current = false; }, 1500);
  }, [recordScan, showToast]);

  if (!open) {
    return (
      <div className="space-y-3">
        <button
          onClick={() => setOpen(true)}
          className="w-full rounded-2xl bg-amber-400 py-4 text-lg font-extrabold text-amber-950 shadow"
        >
          📷 {session.length ? 'افتح الكاميرا تاني' : 'افتح الكاميرا'}
        </button>
        {session.length > 0 && <SessionList rows={session} />}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="relative">
        <Suspense fallback={<p className="text-slate-500">جاري فتح الكاميرا...</p>}>
          <QrScanner variant="servant" eventName={eventName} onResult={onResult} onClose={() => setOpen(false)}>
            <div className="flex items-center justify-between gap-2 rounded-b-2xl bg-slate-800 p-3">
              <span className="text-sm font-semibold text-slate-200">المسجّلين في الجلسة: {session.length}</span>
              <button onClick={() => setOpen(false)} className="rounded-xl bg-red-600 px-5 py-2 font-extrabold text-white">
                إنهاء
              </button>
            </div>
          </QrScanner>
        </Suspense>
        {toast && (
          <p
            className={`pointer-events-none absolute inset-x-3 top-14 z-30 rounded-2xl p-3 text-center text-base font-extrabold shadow-lg ${
              toast.ok ? 'bg-green-600 text-white' : 'bg-red-600 text-white'
            }`}
          >
            {toast.text}
          </p>
        )}
      </div>
      {session.length > 0 && <SessionList rows={session} />}
    </div>
  );
}

// قايمة الجلسة: اسم المخدوم + النقط، الأحدث الأول
function SessionList({ rows }) {
  return (
    <div className="rounded-2xl bg-white p-3 shadow-sm ring-1 ring-slate-200">
      <h3 className="mb-2 text-sm font-extrabold text-slate-700">المسجّلين من خلالك</h3>
      <ul className="max-h-64 divide-y divide-slate-100 overflow-y-auto">
        {rows.map((r) => (
          <li key={r.key} className="flex items-center justify-between py-2 text-sm">
            <span className="font-semibold text-slate-800">{r.name || 'مخدوم'}</span>
            <span className="font-extrabold text-amber-600">{r.points} نقطة</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// توحيد الكتابة العربية (ة/ه، ى/ي، أ/إ/آ/ا، التشكيل) عشان البحث يلاقي الاسم بأي شكل
function norm(str) {
  return String(str ?? '')
    .replace(/[\u064B-\u0652\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/* ——— تسجيل يدوي بالبحث بالاسم (لو الكارت ضاع) ——— */
function ListTab({ eventId, recordScan }) {
  const [classes, setClasses] = useState([]);
  const [kids, setKids] = useState([]);
  const [search, setSearch] = useState('');
  const [selClass, setSelClass] = useState('');
  const [selKid, setSelKid] = useState(null);
  const [msg, setMsg] = useState(null);
  const [loading, setLoading] = useState(false);

  // الـ 120 مخدوم تقريبًا بنحمّلهم مرة واحدة والبحث بيتم في المتصفح (لحظي)
  useEffect(() => {
    let alive = true;
    fetchKidsAndClasses(supabase).then((list) => {
      if (!alive) return;
      setClasses(list.classes);
      setKids(list.kids);
    });
    return () => { alive = false; };
  }, []);

  const className = (id) => classes.find((c) => c.id === id)?.name ?? '';
  const q = norm(search);
  const results = kids
    .filter((k) => !selClass || String(k.class_id) === selClass)
    .filter((k) => !q || norm(k.full_name).includes(q))
    .slice(0, 30);

  async function record() {
    if (!selKid) return;
    setLoading(true);
    setMsg(null);
    try {
      const data = await recordScan({
        card_code: selKid.card_code || selKid.short_code,
        event_id: Number(eventId),
        kid_name: selKid.full_name,
      });
      if (data?.type === 'offline_queued') {
        setMsg({ ok: true, text: `📶 "${selKid.full_name}" محفوظ محلياً — هيتسجّل لما الاتصال يرجع` });
        setSelKid(null);
        setSearch('');
      } else {
        setMsg(describe(data, selKid.full_name));
        if (data?.type === 'ok' || data?.type === 'pending') {
          setSelKid(null);
          setSearch('');
        }
      }
    } catch (e) {
      setMsg({ ok: false, text: friendlyError(e) });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-4 rounded-2xl bg-white p-5 shadow">
      <label className="block space-y-1">
        <span className="text-sm font-semibold text-slate-600">الفصل</span>
        <select
          className="w-full rounded-xl border border-slate-300 px-3 py-2"
          value={selClass}
          onChange={(e) => { setSelClass(e.target.value); setSelKid(null); }}
        >
          <option value="">كل الفصول</option>
          {classes.map((c) => (
            <option key={c.id} value={String(c.id)}>{c.name}</option>
          ))}
        </select>
      </label>

      <label className="block space-y-1">
        <span className="text-sm font-semibold text-slate-600">ابحث بالاسم</span>
        <input
          type="search"
          className="w-full rounded-xl border border-slate-300 px-3 py-2"
          placeholder="اكتب أي جزء من الاسم..."
          value={search}
          onChange={(e) => { setSearch(e.target.value); setSelKid(null); setMsg(null); }}
          autoComplete="off"
        />
      </label>

      <ul className="max-h-72 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200">
        {results.length === 0 && <li className="p-3 text-center text-sm text-slate-400">مفيش نتايج</li>}
        {results.map((k) => (
          <li key={k.id}>
            <button
              type="button"
              onClick={() => { setSelKid(k); setMsg(null); }}
              className={`flex w-full items-center gap-2 px-3 py-2 text-start ${
                selKid?.id === k.id ? 'bg-brand-50 font-bold text-brand-800' : 'text-slate-700'
              }`}
            >
              <KidAvatar kid={k} size={32} />
              <span className="min-w-0 flex-1 truncate">{k.full_name}</span>
              <span className="shrink-0 text-xs text-slate-400">{className(k.class_id)}</span>
            </button>
          </li>
        ))}
      </ul>

      {selKid && (
        <div className="flex items-center gap-2 rounded-xl bg-brand-50 p-2">
          <KidAvatar kid={selKid} size={40} />
          <span className="font-bold text-brand-900">{selKid.full_name}</span>
        </div>
      )}

      {msg && (
        <p className={`rounded-xl p-3 text-sm font-semibold ${msg.ok ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-600'}`}>
          {msg.text}
        </p>
      )}

      <button
        onClick={record}
        disabled={loading || !selKid}
        className="w-full rounded-xl bg-brand-700 py-3 font-bold text-white disabled:opacity-40"
      >
        {loading ? '...' : selKid ? `✓ تسجيل حضور ${selKid.full_name}` : 'اختار المخدوم من النتايج'}
      </button>
    </div>
  );
}


/* ——— ملخص النهارده للفعالية ——— */
const TIER = {
  1: { label: 'في الموعد', cls: 'bg-green-100 text-green-700' },
  2: { label: 'متأخر شوية', cls: 'bg-amber-100 text-amber-700' },
};
const tierOf = (pos) => TIER[pos] ?? { label: 'متأخر', cls: 'bg-orange-100 text-orange-700' };

function SummaryTab({ event, profile, ended, date }) {
  const day = date ?? cairoDate();
  const [scans, setScans] = useState(null);
  const [kids, setKids] = useState([]);
  const [classes, setClasses] = useState([]);
  const [mine, setMine] = useState(true);
  const [confirmId, setConfirmId] = useState(null);
  const [openClass, setOpenClass] = useState(null); // فصل واحد بس مفتوح في المرة
  const [err, setErr] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [bonusKid, setBonusKid] = useState(null);
  const [moveScan, setMoveScan] = useState(null);

  const canBonus = profile.role === 'admin' || ['direct', 'approve'].includes(profile.permissions?.adjust);
  const canAttEdit = profile.role === 'admin' || ['direct', 'approve'].includes(profile.permissions?.attendance_edit);
  const canMove = (s) => !ended && (canAttEdit || s.scanned_by === profile.id);

  const load = useCallback(async () => {
    const [sc, k, c] = await Promise.all([
      supabase.rpc('event_day_summary', { p_event_id: event.id, p_date: day }),
      supabase.from('kids').select('id,full_name,class_id').eq('is_active', true).order('full_name'),
      supabase.from('classes').select('id,name').order('name'),
    ]);
    if (sc.error) throw sc.error;
    setScans(sc.data);
    setKids(k.data ?? []);
    setClasses(c.data ?? []);
  }, [event.id, day]);

  useEffect(() => {
    load().catch((e) => setErr(e.message));
  }, [load]);

  async function undo(scan) {
    setBusy(true);
    setErr('');
    try {
      const { data, error } = await supabase.rpc('undo_scan', { p_scan_id: scan.scan_id });
      if (error) throw error;
      if (data?.type === 'closed') throw new Error('الفعالية خلصت — مينفعش تراجع');
      setConfirmId(null);
      await load();
    } catch (e) {
      setErr(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  // الأدمن بس: يغيّر ترتيب حضور مسجّل (النقط بتتحسب من الترتيب الجديد)
  async function changePosition(scan, position) {
    if (position === scan.position) return;
    setBusy(true);
    setErr('');
    setNotice('');
    try {
      const { error } = await supabase.rpc('admin_set_scan_position', { p_scan_id: scan.scan_id, p_position: position });
      if (error) throw error;
      setNotice(`اتغير ترتيب ${scan.full_name}`);
      await load();
    } catch (e) {
      setErr(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  if (!scans) return <p className="text-center text-slate-500">{err || 'جاري التحميل...'}</p>;

  // الصف ممكن يكون حضور (scan_id موجود) أو فروق لوحدها (scan_id = null، من غير رجّع)
  const attended = scans.filter((s) => s.scan_id);
  const myScans = attended.filter((s) => s.scanned_by === profile.id);
  const shown = mine ? myScans : scans;
  const scannedIds = new Set(scans.map((s) => s.kid_id));
  const missing = kids.filter((k) => !scannedIds.has(k.id));
  const className = (id) => classes.find((c) => c.id === id)?.name ?? '';

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <Stat label="سجّلت أنا" value={myScans.length} />
        <Stat label={`الكل من ${kids.length}`} value={attended.length} />
      </div>

      <div className="flex items-center gap-2">
        <Tab active={mine} onClick={() => setMine(true)}>أنا</Tab>
        <Tab active={!mine} onClick={() => setMine(false)}>الكل</Tab>
        <button onClick={() => load().catch((e) => setErr(e.message))} className="ms-auto rounded-xl bg-slate-200 px-3 py-2 text-sm font-semibold">
          ↻ تحديث
        </button>
        {profile.role === 'admin' && (
          <button
            disabled={busy}
            onClick={async () => {
              if (!window.confirm('هيتعاد حساب نقط اليوم ده بالنسخة السارية للفعالية. الحضور اليدوي مش هيتغيّر. تكمل؟')) return;
              setBusy(true);
              setErr('');
              setNotice('');
              try {
                const { data, error } = await supabase.rpc('recalc_event_day', { p_event_id: event.id, p_date: day });
                if (error) throw error;
                setNotice(`اتعاد حساب ${data?.updated ?? 0} حضور`);
                await load();
              } catch (e) {
                setErr(friendlyError(e));
              } finally {
                setBusy(false);
              }
            }}
            className="rounded-xl bg-amber-100 px-3 py-2 text-sm font-semibold text-amber-800 disabled:opacity-50"
          >
            🔄 إعادة حساب النقط
          </button>
        )}
      </div>

      {err && <p className="rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-600">{err}</p>}
      {notice && <p className="rounded-xl bg-emerald-50 p-3 text-sm font-semibold text-emerald-700">{notice}</p>}

      <ul className="divide-y divide-slate-100 rounded-2xl bg-white shadow">
        {shown.length === 0 && <li className="p-4 text-center text-sm text-slate-400">لسه مفيش تسجيلات</li>}
        {shown.map((s) => {
          const t = s.scan_id ? tierOf(s.position) : { label: 'فروق', cls: 'bg-emerald-100 text-emerald-700' };
          const isMine = s.scanned_by === profile.id || canAttEdit;
          const canUndo = !!s.scan_id && isMine && !ended;
          return (
            <li key={s.kid_id} className="flex flex-wrap items-center gap-x-2 gap-y-1 px-3 py-2">
              <div className="min-w-0 flex-1 basis-40">
                <p className="truncate font-semibold text-slate-800">{s.full_name}</p>
                <p className="text-xs text-slate-400">
                  {className(s.class_id)} · {new Date(s.scanned_at).toLocaleTimeString('ar-EG', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit' })}
                </p>
              </div>
              <span className={`shrink-0 rounded-lg px-2 py-0.5 text-xs font-bold ${t.cls}`}>
                {t.label} · {s.total_points}
              </span>
              {s.scan_id && s.bonus_points > 0 && (
                <span className="shrink-0 rounded-lg bg-emerald-50 px-2 py-0.5 text-xs font-bold text-emerald-700">
                  فروق · {s.bonus_points}
                </span>
              )}
              {s.scan_id && canAttEdit && (
                <select
                  disabled={busy}
                  value={s.position}
                  onChange={(e) => changePosition(s, Number(e.target.value))}
                  className="shrink-0 rounded-lg border border-slate-300 bg-white px-1 py-0.5 text-xs"
                  aria-label="تغيير الترتيب"
                >
                  {[1, 2, 3].map((p) => (
                    <option key={p} value={p}>{tierOf(p).label}</option>
                  ))}
                </select>
              )}
              {s.scan_id && canMove(s) && (
                <button onClick={() => setMoveScan(s)} className="shrink-0 text-xs font-semibold text-brand-700">نقل</button>
              )}
              {canUndo && (
                confirmId === s.scan_id ? (
                  <span className="flex shrink-0 gap-2">
                    <button disabled={busy} onClick={() => undo(s)} className="text-xs font-bold text-red-600">تأكيد</button>
                    <button onClick={() => setConfirmId(null)} className="text-xs font-semibold text-slate-500">إلغاء</button>
                  </span>
                ) : (
                  <button onClick={() => setConfirmId(s.scan_id)} className="shrink-0 text-xs font-semibold text-red-600">رجّع</button>
                )
              )}
            </li>
          );
        })}
      </ul>

      <section className="space-y-2">
        <h3 className="font-bold text-slate-700">لسه ماحضروش ({missing.length})</h3>
        {missing.length === 0 && <p className="rounded-2xl bg-green-50 p-4 text-center font-semibold text-green-700">كله حضر 🎉</p>}
        {classes.map((c) => {
          const list = missing.filter((k) => k.class_id === c.id);
          if (list.length === 0) return null;
          return (
            <div key={c.id} className="rounded-2xl bg-white shadow">
              <button
                type="button"
                onClick={() => setOpenClass(openClass === c.id ? null : c.id)}
                className="flex w-full items-center justify-between px-4 py-3 font-bold text-brand-800"
                aria-expanded={openClass === c.id}
              >
                <span>{c.name}</span>
                <span className="flex items-center gap-2">
                  <span className="rounded-full bg-red-50 px-2.5 py-0.5 text-sm text-red-600">{list.length} غايب</span>
                  <span className="text-slate-400">{openClass === c.id ? '▲' : '▼'}</span>
                </span>
              </button>
              {openClass === c.id && (
                <ul className="grid grid-cols-1 gap-1 border-t border-slate-100 p-3 sm:grid-cols-2">
                  {list.map((k) => (
                    <li key={k.id} className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-1.5 text-sm text-slate-700">
                      <span>{k.full_name}</span>
                      {canBonus && !ended && (
                        <button type="button" onClick={() => setBonusKid(k)} className="shrink-0 text-xs font-semibold text-emerald-700">+ فروق نقط</button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </section>

      {bonusKid && (
        <BonusModal
          eventId={event.id}
          date={day}
          kid={bonusKid}
          onClose={() => setBonusKid(null)}
          onDone={(text) => { setBonusKid(null); setNotice(text); load().catch((e) => setErr(e.message)); }}
        />
      )}
      {moveScan && (
        <MoveModal
          scan={moveScan}
          currentEventId={event.id}
          onClose={() => setMoveScan(null)}
          onDone={(text) => { setMoveScan(null); setNotice(text); load().catch((e) => setErr(e.message)); }}
        />
      )}
    </div>
  );
}

function Stat({ label, value }) {
  return (
    <div className="rounded-2xl bg-white p-4 text-center shadow">
      <div className="text-3xl font-extrabold text-brand-900">{value}</div>
      <div className="text-sm text-slate-500">{label}</div>
    </div>
  );
}

// الحجم بالبكسل مباشرة (مش كلاس Tailwind) عشان يتحسب ديناميكيًا من غير مشاكل purge
function KidAvatar({ kid, size = 32 }) {
  const px = size;
  return kid.photo_url ? (
    <img src={kid.photo_url} alt="" className="shrink-0 rounded-full object-cover" style={{ height: px, width: px }} />
  ) : (
    <span
      className="grid shrink-0 place-items-center rounded-full bg-brand-100 font-bold text-brand-700"
      style={{ height: px, width: px, fontSize: px * 0.4 }}
    >
      {kid.full_name?.charAt(0)}
    </span>
  );
}

function Tab({ active, onClick, children, className = 'shrink-0 whitespace-nowrap px-4' }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      className={`min-h-11 rounded-xl border py-2 text-sm font-bold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${className} ${active ? 'border-[#f1dcb4] bg-[#e9cfa3] text-[#3b2412]' : 'border-[#e9cfa3]/50 bg-[#3b2412]/80 text-[#fff8e4] hover:bg-[#684a2c]'}`}
    >
      {children}
    </button>
  );
}
