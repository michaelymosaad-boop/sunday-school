import { useEffect, useState } from 'react';
import * as XLSX from 'xlsx';
import QRCode from 'qrcode';
import { supabase } from '../lib/supabase.js';
import { renderCardBlob, downloadBlob, safeFileName, uniqueNames } from '../lib/cardImages.js';
import { renderQrBlob } from '../lib/qrImages.js';
import { isFullName, normalizeName, FULL_NAME_MSG } from '../lib/kidRules.js';
import KidProfile from '../components/KidProfile.jsx';
import { signPhotoUrl, uploadKidPhoto } from '../lib/photos.js';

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

export default function AdminKids({ section = 'kids', onGoSetup }) {
  const [classes, setClasses] = useState([]);
  const [kids, setKids] = useState([]);
  const [qrs, setQrs] = useState({});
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
  const [deleteClassId, setDeleteClassId] = useState('');
  // تأكيد حذف مخدوم (id لما بيدوس مسح، بيظهر زرار تأكيد)
  const [confirmDeleteKidId, setConfirmDeleteKidId] = useState(null);

  const [selected, setSelected] = useState(() => new Set());
  const [moveClassId, setMoveClassId] = useState('');
  const [profileKid, setProfileKid] = useState(null);
  const [points, setPoints] = useState({}); // kid_id -> مجموع النقط
  const [showManual, setShowManual] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [qrClassId, setQrClassId] = useState('');
  const [downloadProgress, setDownloadProgress] = useState('');

  async function load() {
    const [c, k] = await Promise.all([
      supabase.from('classes').select('id,name,family_name').order('name'),
      supabase.from('kids').select('id,full_name,family_name,card_code,short_code,class_id').eq('is_active', true).order('full_name'),
    ]);
    if (c.error) throw c.error;
    if (k.error) throw k.error;
    setClasses(c.data);

    // الصور بتيجي من دالة الأدمن بس (العمود نفسه مقفول على الجدول)
    const { data: photos, error: phErr } = await supabase.rpc('admin_kid_photos');
    if (phErr) throw phErr;
    const photoBy = {};
    (photos ?? []).forEach((p) => { photoBy[p.kid_id] = p.photo_url; });
    setKids(await Promise.all((k.data ?? []).map(async (x) => ({ ...x, photo_url: await signPhotoUrl(photoBy[x.id] ?? null) }))));

    const { data: board } = await supabase.from('public_leaderboard').select('kid_id,total_points');
    const map = {};
    (board ?? []).forEach((r) => { map[r.kid_id] = r.total_points; });
    setPoints(map);

    // الطلبات المعلقة + اسم اللي طلبها
    const { data: phones } = await supabase.from('kid_details').select('kid_id,phone');
    const pmap = {};
    (phones ?? []).forEach((p) => { if (p.phone) pmap[p.kid_id] = p.phone; });
    setPhoneByKid(pmap);

    const { data: reqs, error: rErr } = await supabase
      .from('requests')
      .select('id,kind,payload,created_at,requested_by')
      .in('kind', ['add_kid', 'edit_kid', 'adjust_points'])
      .eq('status', 'pending')
      .order('created_at');
    if (rErr) throw rErr;
    const ids = [...new Set((reqs ?? []).map((r) => r.requested_by))];
    const names = {};
    if (ids.length) {
      const { data: profs } = await supabase.from('profiles').select('id,display_name').in('id', ids);
      (profs ?? []).forEach((p) => { names[p.id] = p.display_name; });
    }
    setPendingRequests((reqs ?? []).map((r) => ({ ...r, by: names[r.requested_by] ?? 'خادم' })));
  }

  useEffect(() => {
    if (!navigator.onLine) {
      setErr('أنت offline — البيانات بتظهر لما يرجع الاتصال');
      return;
    }
    load().catch((e) => setErr(e.message));
  }, []);

  // كيوار الطباعة بتاعنا بيفتح الموقع مباشرة (بالكود المختصر) عشان يشتغل من أي كاميرا موبايل عادية
  // (مختلف تمامًا عن كيوار الكارت الأصلي بتاع أبناء النور، ده ما بيتلمسش خالص)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const base = `${window.location.origin}${window.location.pathname}`;
      const out = {};
      for (const k of kids) {
        const link = `${base}?k=${encodeURIComponent(k.short_code)}`;
        out[k.id] = await QRCode.toDataURL(link, { width: 220, margin: 1 });
      }
      if (!cancelled) setQrs(out);
    })();
    return () => {
      cancelled = true;
    };
  }, [kids]);

  const className = (id) => classes.find((c) => c.id === id)?.name ?? '';
  const visibleKids = filterClass ? kids.filter((k) => String(k.class_id) === filterClass) : kids;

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

  async function downloadImages() {
    const list = selectedKids;
    await run(async () => {
      const cards = await buildCards(list);
      for (let i = 0; i < cards.length; i++) {
        setDownloadProgress(`بيحمّل ${i + 1} من ${cards.length}...`);
        downloadBlob(cards[i].blob, cards[i].name);
        await new Promise((r) => setTimeout(r, 350));
      }
      setDownloadProgress('');
      setMsg(`اتحمّل ${cards.length} كارت كصور`);
    });
    setDownloadProgress('');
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
      setDeleteClassId('');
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
        : r.payload.full_name ?? className(Number(r.payload.class_id)) ?? 'مخدوم';
      const what = r.kind === 'edit_kid' ? 'التعديل' : r.kind === 'adjust_points' ? 'الفروق' : 'الإضافة';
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

  function deleteClassById() {
    const c = classes.find((x) => String(x.id) === deleteClassId);
    deleteClass(c);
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
    <div className="space-y-6">
      {msg && <p className="rounded-xl bg-emerald-50 p-3 font-semibold text-emerald-700">{msg}</p>}
      {err && <p className="whitespace-pre-line rounded-xl bg-red-50 p-3 font-semibold text-red-600">{err}</p>}

      {section === 'setup' && (
        <>
{A}{I}{QR}        </>
      )}

      {section === 'kids' && (
        <>
{M2}{P}{K}        </>
      )}
    </div>
  );
}
