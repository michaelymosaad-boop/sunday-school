import { useEffect, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import QRCode from 'qrcode';
import { supabase } from '../lib/supabase.js';
import { renderCardBlob, downloadBlob, safeFileName, uniqueNames } from '../lib/cardImages.js';
import { renderQrBlob } from '../lib/qrImages.js';
import { withRanks } from '../components/KidProfileViews.jsx';
import { isFullName, normalizeName, FULL_NAME_MSG } from '../lib/kidRules.js';
import KidFullProfile from '../components/KidFullProfile.jsx';
import { signPhotoUrls, uploadKidPhoto } from '../lib/photos.js';

const EVENT_ACTION_LABEL = { add: 'إضافة فعالية', edit: 'تعديل فعالية', delete: 'حذف فعالية' };

const COL = {
  name: 'الاسم الثلاثي',
  family: 'اسم الأسرة',
  cls: 'الفصل',
  card: 'رابط الكارت',
  photo: 'رابط الصورة',
  birth: 'تاريخ الميلاد',
  phone: 'رقم واتساب ولي الأمر',
};

// توحيد كتابة العربي (ة/ه، ى/ي، أ/ا) والمسافات، عشان "الصوره" و"الصورة" يبقوا نفس العمود
function norm(s) {
  return String(s ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[أإآ]/g, 'ا');
}

// بيقرا الصف بأي مسافات أو اختلاف في كتابة اسم العمود
function readCol(row, header) {
  const want = norm(header);
  const key = Object.keys(row).find((k) => norm(k) === want);
  return key ? String(row[key] ?? '').trim().replace(/\s+/g, ' ') : '';
}

const CARD = 'space-y-3 rounded-xl border border-slate-200 bg-white p-4';
const H2 = 'text-base font-bold text-slate-800';
const INPUT = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-brand-500';
const BTN_PRIMARY = 'rounded-lg bg-brand-700 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50';
const BTN_SECONDARY = 'rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 disabled:opacity-50';
const BTN_LINK = 'px-2 py-1 text-sm font-semibold text-brand-700';
const CARD_BEIGE = 'space-y-3 rounded-[1.5rem] border border-[#e9cfa3] bg-white p-4';
const INPUT_BEIGE = 'w-full rounded-lg border border-[#e9cfa3] bg-white px-3 py-2.5 text-sm text-[#1d2f52] outline-none focus:border-[#d4af37]';
const BTN_BEIGE = 'rounded-lg bg-[#684a2c] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50';
const BTN_BEIGE_SECONDARY = 'rounded-lg border border-[#e9cfa3] bg-[#fff8e4] px-4 py-2.5 text-sm font-semibold text-[#684a2c] disabled:opacity-50';
const BTN_DANGER = 'rounded-lg bg-red-600 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50';

// قسم قابل للطي: واحد بس مفتوح في نفس الوقت، والكل مقفول من الأول
function Panel({ id, title, openId, setOpenId, children }) {
  const open = openId === id;
  return (
    <div className="rounded-xl border border-slate-200 bg-white">
      <button
        type="button"
        onClick={() => setOpenId(open ? null : id)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-2 px-4 py-3.5 text-start text-base font-bold text-slate-800"
      >
        {title}
        <span className={`text-sm text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`}>▼</span>
      </button>
      {open && <div className="space-y-3 px-4 pb-4">{children}</div>}
    </div>
  );
}

function Avatar({ src, name }) {
  if (src) return <img src={src} alt="" className="h-10 w-10 shrink-0 rounded-full object-cover" />;
  return (
    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#e9cfa3] text-sm font-bold text-[#3b2412]">
      {(name ?? '?').charAt(0)}
    </span>
  );
}

export default function AdminKids({ section = 'kids', onGoSetup, initialKidId = null, onKidOpened }) {
  const [classes, setClasses] = useState([]);
  const [kids, setKids] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const [newClass, setNewClass] = useState('');
  const [newClassFamily, setNewClassFamily] = useState('');
  const [editClassId, setEditClassId] = useState('');
  const [editClassFamily, setEditClassFamily] = useState('');
  const classFamily = (id) => classes.find((c) => c.id === id)?.family_name ?? '';
  const [name, setName] = useState('');
  const [classId, setClassId] = useState('');
  const [filterClass, setFilterClass] = useState('');
  const [search, setSearch] = useState('');
  const [setupOpen, setSetupOpen] = useState(null);
  const [profileQr, setProfileQr] = useState(null);

  const [editingKidId, setEditingKidId] = useState(null);
  const [editKidName, setEditKidName] = useState('');
  const [editKidClass, setEditKidClass] = useState('');
  const [editKidPhone, setEditKidPhone] = useState('');
  const [phoneByKid, setPhoneByKid] = useState({}); // kid_id -> رقم ولي الأمر
  const [addPhone, setAddPhone] = useState('');
  const [addPhoto, setAddPhoto] = useState(null);
  const [addPhotoKey, setAddPhotoKey] = useState(0);

  // طلبات من الخدام (إضافة أو تعديل) بتستنى موافقة
  const [pendingRequests, setPendingRequests] = useState([]);

  // حذف الفصل بالقائمة
  // تأكيد حذف مخدوم (id لما بيدوس مسح، بيظهر زرار تأكيد)
  const [confirmDeleteKidId, setConfirmDeleteKidId] = useState(null);

  const [selected, setSelected] = useState(() => new Set());
  const [moveClassId, setMoveClassId] = useState('');
  const [profileKid, setProfileKid] = useState(null);
  const [points, setPoints] = useState({}); // kid_id -> مجموع النقط
  const [showManual, setShowManual] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  // المنيو بيقفل لما المستخدم يدوس في أي حتة تانية في الشاشة، أو يضغط Escape
  const menuRef = useRef(null);
  useEffect(() => {
    if (!menuOpen) return;
    const onPointer = (e) => { if (menuRef.current && !menuRef.current.contains(e.target)) setMenuOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') setMenuOpen(false); };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);
  const [qrClassId, setQrClassId] = useState('');
  const [downloadProgress, setDownloadProgress] = useState('');

  // صور المخدومين من دالة الأدمن (العمود نفسه مقفول على الجدول)، بتتحمل في الخلفية
  async function loadPhotos() {
    const { data, error } = await supabase.rpc('admin_kid_photos');
    if (error) return;
    const photoBy = {};
    (data ?? []).forEach((p) => { photoBy[p.kid_id] = p.photo_url; });
    const signed = await signPhotoUrls(Object.values(photoBy).filter(Boolean));
    setKids((ks) => ks.map((x) => ({ ...x, photo_url: photoBy[x.id] ? (signed[photoBy[x.id]] ?? null) : null })));
  }

  async function load() {
    const [c, k, bd, pn, rq] = await Promise.all([
      supabase.from('classes').select('id,name,family_name').order('name'),
      supabase.from('kids').select('id,full_name,family_name,card_code,short_code,class_id').eq('is_active', true).order('full_name'),
      supabase.from('public_leaderboard').select('kid_id,total_points'),
      supabase.from('kid_details').select('kid_id,phone'),
      supabase
        .from('requests')
        .select('id,kind,payload,created_at,requested_by')
        .in('kind', ['add_kid', 'edit_kid', 'adjust_points', 'event_change'])
        .eq('status', 'pending')
        .order('created_at'),
    ]);
    if (c.error) throw c.error;
    if (k.error) throw k.error;
    if (rq.error) throw rq.error;

    setClasses(c.data);

    // القايمة بتظهر فوراً، والصور بتيجي بعدها من غير ما تأخر الشاشة
    setKids((prev) => (k.data ?? []).map((x) => ({ ...x, photo_url: prev.find((p) => p.id === x.id)?.photo_url ?? null })));
    loadPhotos();

    const map = {};
    (bd.data ?? []).forEach((r) => { map[r.kid_id] = r.total_points; });
    setPoints(map);

    const pmap = {};
    (pn.data ?? []).forEach((p) => { if (p.phone) pmap[p.kid_id] = p.phone; });
    setPhoneByKid(pmap);

    // الطلبات المعلقة + اسم اللي طلبها
    const reqs = rq.data ?? [];
    const ids = [...new Set(reqs.map((r) => r.requested_by))];
    const names = {};
    if (ids.length) {
      const { data: profs } = await supabase.from('profiles').select('id,display_name').in('id', ids);
      (profs ?? []).forEach((p) => { names[p.id] = p.display_name; });
    }
    setPendingRequests(reqs.map((r) => ({ ...r, by: names[r.requested_by] ?? 'خادم' })));
  }

  useEffect(() => {
    if (!navigator.onLine) {
      setErr('أنت offline — البيانات بتظهر لما يرجع الاتصال');
      return;
    }
    load().catch((e) => setErr(e.message)).finally(() => setLoaded(true));
  }, []);

  // مخدوم جاي من شاشة الترتيب: نفتح ملفه مباشرة لما القايمة تتحمل
  useEffect(() => {
    if (!initialKidId || kids.length === 0) return;
    const k = kids.find((x) => x.id === initialKidId);
    if (k) setProfileKid(k);
    onKidOpened?.();
  }, [initialKidId, kids]);

  useEffect(() => {
    if (!profileKid) return;
    let cancelled = false;
    const base = `${window.location.origin}${window.location.pathname}`;
    QRCode.toDataURL(`${base}?k=${encodeURIComponent(profileKid.short_code)}`, { width: 220, margin: 1 })
      .then((u) => { if (!cancelled) setProfileQr(u); });
    return () => { cancelled = true; };
  }, [profileKid]);

  const className = (id) => classes.find((c) => c.id === id)?.name ?? '';
  const q = normalizeName(search);
  const visibleKids = kids.filter(
    (k) => (!filterClass || String(k.class_id) === filterClass) && (!q || k.full_name.includes(q))
  );

  const selectedKids = visibleKids.filter((k) => selected.has(k.id));
  const allSelected = visibleKids.length > 0 && selectedKids.length === visibleKids.length;

  function changeFilter(value) {
    setFilterClass(value);
    setSelected(new Set());
  }

  function toggleKid(id) {
    setSelected((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }

  function toggleAll() {
    setSelected(allSelected ? new Set() : new Set(visibleKids.map((k) => k.id)));
  }

  async function buildCards(list) {
    const base = `${window.location.origin}${window.location.pathname}`;
    const names = uniqueNames(
      list.map((k) => `${safeFileName(k.full_name) || 'مخدوم'} - ${safeFileName(k.short_code)}.png`)
    );
    const out = [];
    for (let i = 0; i < list.length; i++) {
      const k = list[i];
      setDownloadProgress(`بيجهز ${i + 1} من ${list.length}...`);
      const blob = await renderCardBlob({
        link: `${base}?k=${encodeURIComponent(k.short_code)}`,
        name: k.full_name,
        className: className(k.class_id),
        code: k.short_code,
      });
      out.push({ name: names[i], blob });
    }
    return out;
  }

  async function downloadZip() {
    const list = selectedKids;
    await run(async () => {
      const cards = await buildCards(list);
      setDownloadProgress('بيعمل الملف المضغوط...');
      const { default: JSZip } = await import('jszip');
      const zip = new JSZip();
      cards.forEach((c) => zip.file(c.name, c.blob));
      const blob = await zip.generateAsync({ type: 'blob' });
      const scope = filterClass ? safeFileName(className(Number(filterClass))) : 'كل الفصول';
      const date = new Date().toISOString().slice(0, 10);
      downloadBlob(blob, `كروت - ${scope} - ${date}.zip`);
      setDownloadProgress('');
      setMsg(`اتحمّل ملف مضغوط فيه ${cards.length} كارت`);
    });
    setDownloadProgress('');
  }

  async function downloadQrZip(list, scopeName) {
    if (list.length === 0) return;
    await run(async () => {
      const base = `${window.location.origin}${window.location.pathname}`;
      const names = uniqueNames(list.map((k) => `${safeFileName(k.full_name) || 'مخدوم'}.png`));
      const { default: JSZip } = await import('jszip');
      const zip = new JSZip();
      for (let i = 0; i < list.length; i++) {
        const k = list[i];
        setDownloadProgress(`بيجهز ${i + 1} من ${list.length}...`);
        const blob = await renderQrBlob({
          link: `${base}?k=${encodeURIComponent(k.short_code)}`,
          name: k.full_name,
          code: k.short_code,
        });
        zip.file(names[i], blob);
      }
      setDownloadProgress('بيعمل الملف المضغوط...');
      const zipBlob = await zip.generateAsync({ type: 'blob' });
      const date = new Date().toISOString().slice(0, 10);
      downloadBlob(zipBlob, `QR - ${safeFileName(scopeName) || 'الكل'} - ${date}.zip`);
      setMsg(`اتحمّل ${list.length} كود QR`);
    });
    setDownloadProgress('');
  }

  async function run(fn) {
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      await fn();
    } catch (e) {
      setErr(e.code === '23505' ? 'الاسم ده موجود قبل كده' : e.message);
    } finally {
      setBusy(false);
    }
  }

  function addClass(e) {
    e.preventDefault();
    const n = newClass.trim();
    if (!n) return;
    run(async () => {
      const { error } = await supabase.from('classes').insert({ name: n, family_name: normalizeName(newClassFamily) || null });
      if (error) throw error;
      setNewClass('');
      setNewClassFamily('');
      setMsg('تم إضافة الفصل');
      await load();
    });
  }

  // اسم أسرة الصف: المخدومين اللي في الصف بياخدوه تلقائي
  function saveClassFamily() {
    const c = classes.find((x) => String(x.id) === editClassId);
    if (!c) return;
    run(async () => {
      const { error } = await supabase
        .from('classes')
        .update({ family_name: normalizeName(editClassFamily) || null })
        .eq('id', c.id);
      if (error) throw error;
      setMsg(`اتحفظ اسم أسرة "${c.name}"`);
      await load();
    });
  }

  function deleteClass(c) {
    if (!c) return;
    const inClass = kids.filter((k) => k.class_id === c.id).length;
    if (inClass > 0) {
      setErr(`مينفعش تمسح "${c.name}" — لسه فيه ${inClass} مخدوم فيه. انقلهم لفصل تاني أو امسحهم الأول.`);
      return;
    }
    run(async () => {
      const { error } = await supabase.from('classes').delete().eq('id', c.id);
      if (error) throw error;
      setMsg(`تم مسح فصل "${c.name}"`);
      await load();
    });
  }

  function startEditKid(k) {
    setEditingKidId(k.id);
    setEditKidName(k.full_name);
    setEditKidClass(String(k.class_id));
    setEditKidPhone(phoneByKid[k.id] ?? '');
  }

  function saveKid(e) {
    e.preventDefault();
    const n = normalizeName(editKidName);
    if (!editKidClass) return setErr('اختار الفصل');
    if (!isFullName(n)) return setErr(FULL_NAME_MSG);
    run(async () => {
      const { error } = await supabase
        .from('kids')
        .update({ full_name: n, class_id: Number(editKidClass) })
        .eq('id', editingKidId);
      if (error) throw error;
      const phone = normalizeName(editKidPhone) || null;
      const { error: pErr } = await supabase
        .from('kid_details')
        .upsert({ kid_id: editingKidId, phone }, { onConflict: 'kid_id' });
      if (pErr) throw pErr;
      setEditingKidId(null);
      setMsg('تم التعديل');
      await load();
    });
  }

  // الأدمن بيضيف مباشرة، بنفس قاعدة الاسم الثلاثي اللي الخادم بيتقيد بيها
  function addKid(e) {
    e.preventDefault();
    const n = normalizeName(name);
    if (!classId) return setErr('اختار الفصل');
    if (!isFullName(n)) return setErr(FULL_NAME_MSG);
    run(async () => {
      const { data: created, error } = await supabase.from('kids').insert({
        full_name: n,
        class_id: Number(classId),
      }).select('id').single();
      if (error) throw error;
      const phone = normalizeName(addPhone) || null;
      if (phone) {
        const { error: pErr } = await supabase.from('kid_details').insert({ kid_id: created.id, phone });
        if (pErr) throw pErr;
      }
      if (addPhoto) await uploadKidPhoto(created.id, addPhoto);
      setName('');
      setAddPhone('');
      setAddPhoto(null);
      setAddPhotoKey((k) => k + 1);
      setMsg(`تم إضافة ${n}`);
      await load();
    });
  }

  // الموافقة أو الرفض على طلب إضافة من خادم
  function decideRequest(r, approve) {
    run(async () => {
      const { error } = await supabase.rpc('decide_request', { p_id: r.id, p_approve: approve });
      if (error) throw error;
      const who = r.kind === 'adjust_points'
        ? `${(r.payload.kid_ids ?? []).length} مخدوم`
        : r.kind === 'event_change'
          ? (r.payload.data?.name ?? 'فعالية')
          : r.payload.full_name ?? className(Number(r.payload.class_id)) ?? 'مخدوم';
      const what = r.kind === 'edit_kid' ? 'التعديل' : r.kind === 'adjust_points' ? 'الفروق' : r.kind === 'event_change' ? 'تغيير الفعالية' : 'الإضافة';
      setMsg(approve ? `تمت موافقة ${what} لـ ${who}` : `اترفض ${what} لـ ${who}`);
      await load();
    });
  }

  // تصدير المخدومين اللي ظاهرين (حسب الفلتر) لإكسيل: الاسم + الأسرة + الفصل + الكود
  function exportKids() {
    const rows = visibleKids.map((k) => ({
      [COL.name]: k.full_name,
      [COL.cls]: className(k.class_id),
      'الكود': k.short_code,
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    ws['!cols'] = [{ wch: 32 }, { wch: 22 }, { wch: 18 }, { wch: 12 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'المخدومين');
    const scope = filterClass ? safeFileName(className(Number(filterClass))) : 'كل الفصول';
    const date = new Date().toISOString().slice(0, 10);
    XLSX.writeFile(wb, `المخدومين - ${scope} - ${date}.xlsx`);
    setMsg(`اتصدّر ${rows.length} مخدوم`);
  }

  // عمليات جماعية على المختارين
  function moveSelected() {
    if (!moveClassId || selectedKids.length === 0) return;
    run(async () => {
      const { error } = await supabase.rpc('admin_move_kids', {
        p_kid_ids: selectedKids.map((k) => k.id),
        p_class_id: Number(moveClassId),
      });
      if (error) throw error;
      setMsg(`اتنقل ${selectedKids.length} مخدوم`);
      setSelected(new Set());
      await load();
    });
  }

  function deactivateSelected() {
    if (selectedKids.length === 0) return;
    if (!window.confirm(`هيتعطّل ${selectedKids.length} مخدوم ويختفوا من القوايم. بياناتهم ونقطهم بتفضل. تكمل؟`)) return;
    run(async () => {
      const { error } = await supabase.rpc('admin_set_kids_active', {
        p_kid_ids: selectedKids.map((k) => k.id),
        p_active: false,
      });
      if (error) throw error;
      setMsg(`اتعطّل ${selectedKids.length} مخدوم`);
      setSelected(new Set());
      await load();
    });
  }

  function deleteKid(k) {
    if (!k) return;
    run(async () => {
      const { error } = await supabase.from('kids').delete().eq('id', k.id);
      if (error) throw error;
      setEditingKidId(null);
      setConfirmDeleteKidId(null);
      setMsg(`تم مسح "${k.full_name}"`);
      await load();
    });
  }

  // ترتيب المخدوم داخل قايمة (نفس قاعدة الترتيب في باقي الشاشات)
  function rankIn(list, id) {
    const rows = withRanks(
      list.map((x) => ({ kid_id: x.id, total_points: points[x.id] ?? 0 })).sort((a, b) => b.total_points - a.total_points)
    );
    const me = rows.find((r) => r.kid_id === id);
    return me ? { rank: me.rank, total: rows.length } : null;
  }

  function deactivateFromProfile(k) {
    if (!window.confirm(`تعطيل ${k.full_name}؟ هيختفي من القوايم، وبياناته ونقطه بتفضل.`)) return;
    setProfileKid(null);
    run(async () => {
      const { error } = await supabase.rpc('admin_set_kids_active', { p_kid_ids: [k.id], p_active: false });
      if (error) throw error;
      setMsg(`اتعطّل ${k.full_name}`);
      await load();
    });
  }

  function deleteFromProfile(k) {
    if (!window.confirm(`مسح ${k.full_name} نهائي؟ مش هينفع يرجع.`)) return;
    setProfileKid(null);
    deleteKid(k);
  }

  // الاستيراد: الملف بيتقري هنا، وكل صف بيتبعت للسيرفر يفك الـ QR من لينك الكارت
  function importFile(file) {
    run(async () => {
      const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
      const raw = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '', raw: false });
      const rows = raw
        .map((r) => ({
          name: readCol(r, COL.name),
          family: readCol(r, COL.family),
          cls: readCol(r, COL.cls),
          cardUrl: readCol(r, COL.card),
          photoUrl: readCol(r, COL.photo),
          birth: readCol(r, COL.birth),
          phone: readCol(r, COL.phone) || readCol(r, 'رقم التليفون'),
          phoneColumnPresent: Object.keys(r).some((key) => [norm(COL.phone), norm('رقم التليفون'), norm('رقم واتساب')].includes(norm(key))),
        }))
        .filter((r) => r.name || r.cls || r.cardUrl);
      if (!rows.length) throw new Error('الملف فاضي أو أسماء الأعمدة غلط');

      const total = { added: 0, updated: 0, skipped: [], errors: [], warnings: [] };
      for (let i = 0; i < rows.length; i += 10) {
        setMsg(`بيتم الاستيراد... ${Math.min(i + 10, rows.length)} من ${rows.length}`);
        const { data, error } = await supabase.functions.invoke('import-kids', {
          body: { rows: rows.slice(i, i + 10) },
        });
        if (error) throw error;
        total.added += data.added;
        total.updated += data.updated ?? 0;
        total.skipped.push(...data.skipped);
        total.errors.push(...data.errors);
        total.warnings.push(...(data.warnings ?? []));
      }

      setMsg(`تم إضافة ${total.added} مخدوم وتحديث بيانات ${total.updated} موجودين. تم تجاهل ${total.skipped.length}.`);
      const problems = [...total.errors, ...total.warnings];
      if (problems.length) setErr(`ملاحظات (${problems.length}):\n` + problems.join('\n'));
      await load();
    });
  }

  function downloadTemplate() {
    const ws = XLSX.utils.aoa_to_sheet([
      [COL.name, COL.cls, COL.card, COL.photo, COL.birth, COL.phone],
      ['مينا جورج إبراهيم', 'الصف الرابع', 'https://drive.google.com/file/d/ID-الكارت/view', 'https://drive.google.com/file/d/ID-الصورة/view', '2014-05-12', '01000000000'],
      ['فادي سمير نجيب', 'الصف الرابع', '', 'https://drive.google.com/file/d/ID-الصورة/view', '', ''],
    ]);
    ws['!cols'] = [{ wch: 30 }, { wch: 18 }, { wch: 18 }, { wch: 55 }, { wch: 55 }, { wch: 14 }, { wch: 16 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'المخدومين');
    XLSX.writeFile(wb, 'قالب-المخدومين.xlsx');
  }

  return (
    <div className="space-y-4">
      {msg && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-700">{msg}</p>}
      {err && <p className="whitespace-pre-line rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-600">{err}</p>}
      {downloadProgress && <p className="text-sm font-semibold text-brand-700" aria-live="polite">{downloadProgress}</p>}

      {section === 'setup' && (
        <>
          <Panel id="classes" title={`الفصول (${classes.length})`} openId={setupOpen} setOpenId={setSetupOpen}>
            <form onSubmit={addClass} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
              <input className={INPUT} placeholder="اسم الفصل، مثلاً: الصف الرابع" value={newClass} onChange={(e) => setNewClass(e.target.value)} />
              <input className={INPUT} placeholder="اسم الأسرة (اختياري)" value={newClassFamily} onChange={(e) => setNewClassFamily(e.target.value)} />
              <button disabled={busy} className={BTN_PRIMARY}>إضافة فصل</button>
            </form>

            <ul className="divide-y divide-slate-100 border-t border-slate-100">
              {classes.map((c) => (
                <li key={c.id} className="py-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-slate-800">{c.name}</div>
                      <div className="truncate text-xs text-slate-500">{c.family_name ? `أسرة: ${c.family_name}` : 'من غير اسم أسرة'}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setEditClassId(editClassId === String(c.id) ? '' : String(c.id));
                        setEditClassFamily(c.family_name ?? '');
                      }}
                      className={BTN_LINK}
                    >
                      {editClassId === String(c.id) ? 'إغلاق' : 'تعديل'}
                    </button>
                  </div>
                  {editClassId === String(c.id) && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      <input className={`${INPUT} min-w-0 flex-1`} placeholder="اسم الأسرة" value={editClassFamily} onChange={(e) => setEditClassFamily(e.target.value)} />
                      <button type="button" disabled={busy} onClick={saveClassFamily} className={BTN_PRIMARY}>حفظ</button>
                      <button type="button" disabled={busy} onClick={() => deleteClass(c)} className={BTN_SECONDARY}>مسح الفصل</button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </Panel>

          <Panel id="qr" title="كروت QR" openId={setupOpen} setOpenId={setSetupOpen}>
            <p className="text-sm text-slate-500">صورة لكل مخدوم فيها الكود واسمه، في ملف مضغوط.</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => downloadQrZip(kids, 'كل الفصول')} disabled={busy || kids.length === 0} className={BTN_PRIMARY}>
                كل المخدومين ({kids.length})
              </button>
              <button type="button" onClick={() => downloadQrZip(selectedKids, 'المختارين')} disabled={busy || selectedKids.length === 0} className={BTN_SECONDARY}>
                المختارين ({selectedKids.length})
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              <select value={qrClassId} onChange={(e) => setQrClassId(e.target.value)} className={`${INPUT} w-auto min-w-0 flex-1`} aria-label="اختار فصل للتحميل">
                <option value="">اختار فصل...</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => downloadQrZip(kids.filter((k) => String(k.class_id) === qrClassId), className(Number(qrClassId)))}
                disabled={busy || !qrClassId}
                className={BTN_SECONDARY}
              >
                تحميل الفصل
              </button>
            </div>
          </Panel>

          <Panel id="excel" title="استيراد من Excel" openId={setupOpen} setOpenId={setSetupOpen}>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={downloadTemplate} className={BTN_SECONDARY}>تحميل القالب</button>
              <label className={`${BTN_SECONDARY} cursor-pointer ${busy ? 'opacity-50' : ''}`}>
                اختار ملف
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  disabled={busy}
                  className="hidden"
                  onChange={(e) => e.target.files[0] && importFile(e.target.files[0])}
                />
              </label>
            </div>
            <details className="text-sm text-slate-600">
              <summary className="cursor-pointer font-semibold text-slate-700">الأعمدة المطلوبة</summary>
              <div className="mt-2 space-y-2 leading-relaxed">
                <p>
                  لازم: <b>{COL.name}</b> (ثلاثي على الأقل) و<b>{COL.cls}</b> و<b>{COL.photo}</b> (لينك الصورة من Drive).
                </p>
                <p>
                  اختياري: <b>{COL.card}</b> لو عند المخدوم كارت QR جاهز، و<b>{COL.birth}</b> و<b>{COL.phone}</b>.
                </p>
                <p>المخدوم اللي موجود قبل كده بيتحدّث بالبيانات الجديدة، والخانات الفاضية مش بتمسح حاجة. الملفات في Drive لازم تكون Anyone with the link.</p>
              </div>
            </details>
          </Panel>
        </>
      )}

      {section === 'kids' && profileKid && (
        <KidFullProfile
          kid={profileKid}
          qr={profileQr}
          className={className(profileKid.class_id)}
          familyName={classFamily(profileKid.class_id)}
          phone={phoneByKid[profileKid.id] ?? ''}
          points={points[profileKid.id]}
          classRank={rankIn(kids.filter((x) => x.class_id === profileKid.class_id), profileKid.id)}
          serviceRank={rankIn(kids, profileKid.id)}
          familyRank={classFamily(profileKid.class_id) ? rankIn(kids.filter((x) => classFamily(x.class_id) === classFamily(profileKid.class_id)), profileKid.id) : null}
          onBack={() => setProfileKid(null)}
        />
      )}

      {section === 'kids' && !profileKid && (
        <>
          {showManual && (
            <section className={CARD_BEIGE}>
              <div className="flex items-center justify-between">
                <h2 className={H2}>إضافة مخدوم</h2>
                <button type="button" onClick={() => setShowManual(false)} className={BTN_LINK}>إغلاق</button>
              </div>
              <form onSubmit={addKid} className="grid gap-2 sm:grid-cols-2">
                <input className={INPUT} placeholder="الاسم الثلاثي" value={name} onChange={(e) => setName(e.target.value)} />
                <input className={INPUT} placeholder="رقم واتساب ولي الأمر" value={addPhone} onChange={(e) => setAddPhone(e.target.value)} inputMode="tel" />
                <select className={INPUT} value={classId} onChange={(e) => setClassId(e.target.value)}>
                  <option value="">اختار الفصل</option>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
                <label className={`${INPUT_BEIGE} flex cursor-pointer items-center text-[#806039]`}>
                  <input key={addPhotoKey} type="file" accept="image/*" className="hidden" onChange={(e) => setAddPhoto(e.target.files?.[0] ?? null)} />
                  <span className="truncate">{addPhoto ? addPhoto.name : 'اختار صورة (اختياري)'}</span>
                </label>
                <button disabled={busy} className={`${BTN_PRIMARY} sm:col-span-2`}>إضافة</button>
              </form>
            </section>
          )}

          {pendingRequests.length > 0 && (
            <section className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-4">
              <h2 className={H2}>طلبات من الخدام ({pendingRequests.length})</h2>
              <ul className="divide-y divide-amber-200">
                {pendingRequests.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <div className="min-w-0 text-sm">
                      <div className="font-semibold text-[#1d2f52]">
                        {r.kind === 'adjust_points' ? '🎁 فروق نقط: ' : r.kind === 'edit_kid' ? '✏️ تعديل: ' : r.kind === 'event_change' ? `📅 ${EVENT_ACTION_LABEL[r.payload.action] ?? 'فعالية'}: ` : '➕ إضافة: '}
                        {r.kind === 'adjust_points'
                          ? `${(r.payload.kid_ids ?? []).length} مخدوم · ${r.payload.points} نقط · ${r.payload.service_date}`
                          : r.kind === 'event_change'
                            ? (r.payload.data?.name ?? 'فعالية')
                            : r.payload.full_name ?? kids.find((k) => k.id === r.payload.kid_id)?.full_name ?? 'مخدوم'}
                      </div>
                      <div className="text-xs text-[#806039]">
                        {r.payload.class_id ? `${className(Number(r.payload.class_id))} · ` : ''}طلبها: {r.by}
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <button onClick={() => decideRequest(r, true)} disabled={busy} className={BTN_BEIGE}>موافقة</button>
                      <button onClick={() => decideRequest(r, false)} disabled={busy} className={BTN_BEIGE_SECONDARY}>رفض</button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className={CARD_BEIGE}>
            <div className="flex items-center gap-2">
              <div className="relative min-w-0 flex-1">
                <input
                  className={`${INPUT_BEIGE} h-11 py-0 leading-normal pe-10`}
                  placeholder="ابحث بالاسم"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  aria-label="بحث بالاسم"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    aria-label="مسح البحث"
                    className="absolute end-2 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-full text-[#806039] hover:bg-slate-100"
                  >
                    ✕
                  </button>
                )}
              </div>
              <div ref={menuRef} className="relative shrink-0">
                <button
                  type="button"
                  onClick={() => setMenuOpen((o) => !o)}
                  aria-expanded={menuOpen}
                  aria-label="إضافة وتصدير"
                  className="grid h-11 w-11 place-items-center rounded-lg bg-[#684a2c] text-xl font-bold leading-none text-white"
                >
                  +
                </button>
                {menuOpen && (
                  <div className="absolute end-0 z-20 mt-1 flex w-56 max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-lg border border-[#e9cfa3] bg-white text-sm font-medium shadow-md">
                    <button type="button" onClick={() => { setMenuOpen(false); setShowManual(true); }} className="px-4 py-3 text-start hover:bg-[#fff8e4]">
                      مخدوم يدوي
                    </button>
                    <button type="button" onClick={() => { setMenuOpen(false); onGoSetup?.(); }} className="px-4 py-3 text-start hover:bg-[#fff8e4]">
                      استيراد من Excel
                    </button>
                    <button type="button" onClick={() => { setMenuOpen(false); exportKids(); }} disabled={visibleKids.length === 0} className="px-4 py-3 text-start hover:bg-[#fff8e4] disabled:opacity-50">
                      تصدير Excel
                    </button>
                    <button
                      type="button"
                      onClick={() => { setMenuOpen(false); downloadQrZip(visibleKids, filterClass ? className(Number(filterClass)) : 'كل الفصول'); }}
                      disabled={busy || visibleKids.length === 0}
                      className="px-4 py-3 text-start hover:bg-[#fff8e4] disabled:opacity-50"
                    >
                      تحميل QR (ملف مضغوط)
                    </button>
                  </div>
                )}
              </div>
            </div>
            <div className="relative">
              <select
                className={`${INPUT_BEIGE} h-11 appearance-none py-1 ps-9 leading-relaxed`}
                value={filterClass}
                onChange={(e) => changeFilter(e.target.value)}
                aria-label="فلتر الفصل"
              >
                <option value="">كل الفصول</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
              <span className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-xs text-[#806039]">▼</span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-[#806039]">
              <label className="flex items-center gap-2">
                <input type="checkbox" className="h-4 w-4 accent-[#684a2c]" checked={allSelected} onChange={toggleAll} disabled={visibleKids.length === 0} />
                اختار الكل
              </label>
              <span>
                {visibleKids.length} مخدوم{selectedKids.length > 0 ? ` · مختار ${selectedKids.length}` : ''}
              </span>
            </div>

            {selectedKids.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 rounded-lg bg-[#fff8e4] p-2.5">
                <select value={moveClassId} onChange={(e) => setMoveClassId(e.target.value)} className={`${INPUT_BEIGE} w-auto`} aria-label="اختار الفصل للنقل">
                  <option value="">نقل لفصل...</option>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
                <button onClick={moveSelected} disabled={busy || !moveClassId} className={BTN_BEIGE}>نقل</button>
                <button onClick={downloadZip} disabled={busy} className={BTN_BEIGE_SECONDARY}>تحميل الكروت</button>
                <button onClick={deactivateSelected} disabled={busy} className={BTN_DANGER}>تعطيل</button>
              </div>
            )}

            <ul className="max-h-[60vh] divide-y divide-[#f1e4c8] overflow-y-auto">
              {visibleKids.map((k) => (
                <li key={k.id} className="py-2">
                  {editingKidId === k.id ? (
                    <form onSubmit={saveKid} className="space-y-2">
                      <input className={INPUT} value={editKidName} onChange={(e) => setEditKidName(e.target.value)} placeholder="الاسم الثلاثي" autoFocus />
                      <input className={INPUT} value={editKidPhone} onChange={(e) => setEditKidPhone(e.target.value)} placeholder="رقم واتساب ولي الأمر" inputMode="tel" />
                      <select className={INPUT} value={editKidClass} onChange={(e) => setEditKidClass(e.target.value)}>
                        {classes.map((c) => (
                          <option key={c.id} value={c.id}>{c.name}</option>
                        ))}
                      </select>
                      <div className="flex flex-wrap items-center gap-2">
                        <button disabled={busy} className={BTN_BEIGE}>حفظ</button>
                        <button type="button" onClick={() => setEditingKidId(null)} className={BTN_BEIGE_SECONDARY}>إلغاء</button>
                        {confirmDeleteKidId === k.id ? (
                          <button type="button" onClick={() => deleteKid(k)} disabled={busy} className={BTN_DANGER}>تأكيد المسح</button>
                        ) : (
                          <button type="button" onClick={() => setConfirmDeleteKidId(k.id)} className="px-2 py-1 text-sm font-semibold text-red-600">مسح</button>
                        )}
                      </div>
                    </form>
                  ) : (
                    <div className="flex items-center gap-3">
                      <input
                        type="checkbox"
                        className="h-4 w-4 shrink-0 accent-[#684a2c]"
                        checked={selected.has(k.id)}
                        onChange={() => toggleKid(k.id)}
                        aria-label={`اختيار ${k.full_name}`}
                      />
                      <button type="button" onClick={() => setProfileKid(k)} className="flex min-w-0 flex-1 items-center gap-3 text-start">
                        <Avatar src={k.photo_url} name={k.full_name} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold text-[#1d2f52]">{k.full_name}</span>
                          <span className="block truncate text-xs text-[#806039]">{className(k.class_id)}</span>
                        </span>
                      </button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
            {!loaded && <p className="py-6 text-center text-sm text-[#806039]">جاري التحميل...</p>}
            {loaded && visibleKids.length === 0 && <p className="py-6 text-center text-sm text-[#806039]">مفيش مخدومين</p>}
          </section>

        </>
      )}
    </div>
  );
}
