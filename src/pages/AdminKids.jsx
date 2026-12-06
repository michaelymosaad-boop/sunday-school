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
      {/* الفصول */}
      <section className="space-y-3 rounded-2xl bg-white p-5 shadow">
        <h2 className="text-lg font-extrabold text-brand-900">الفصول ({classes.length})</h2>
        <form onSubmit={addClass} className="flex flex-wrap gap-2">
          <input
            className="min-w-0 basis-full rounded-xl border border-slate-300 px-3 py-2 sm:basis-auto sm:flex-1"
            placeholder="اسم الفصل، مثلاً: الصف الرابع"
            value={newClass}
            onChange={(e) => setNewClass(e.target.value)}
          />
          <input
            className="min-w-0 basis-full rounded-xl border border-slate-300 px-3 py-2 sm:basis-auto sm:flex-1"
            placeholder="اسم الأسرة، مثلاً: أسرة القديس ..."
            value={newClassFamily}
            onChange={(e) => setNewClassFamily(e.target.value)}
          />
          <button disabled={busy} className="rounded-xl bg-brand-700 px-4 font-bold text-white disabled:opacity-60">
            إضافة فصل
          </button>
        </form>

        {/* اسم أسرة فصل موجود */}
        <div className="space-y-2 border-t border-slate-100 pt-3">
          <p className="text-sm font-semibold text-slate-500">اسم أسرة الفصل (المخدومين في الفصل بياخدوه تلقائي)</p>
          <select
            className="w-full rounded-xl border border-slate-300 px-3 py-2"
            value={editClassId}
            onChange={(e) => {
              setEditClassId(e.target.value);
              setEditClassFamily(classes.find((c) => String(c.id) === e.target.value)?.family_name ?? '');
            }}
          >
            <option value="">— اختار الفصل —</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
          <div className="flex gap-2">
            <input
              className="flex-1 rounded-xl border border-slate-300 px-3 py-2"
              placeholder="اسم الأسرة"
              value={editClassFamily}
              onChange={(e) => setEditClassFamily(e.target.value)}
              disabled={!editClassId}
            />
            <button
              type="button"
              disabled={busy || !editClassId}
              onClick={saveClassFamily}
              className="rounded-xl bg-brand-700 px-4 font-bold text-white disabled:opacity-60"
            >
              حفظ
            </button>
          </div>
        </div>

        {/* حذف فصل بالقائمة */}
        <div className="border-t border-slate-100 pt-3">
          <p className="mb-2 text-sm font-semibold text-slate-500">حذف فصل (لازم يكون فاضي من المخدومين)</p>
          <div className="flex gap-2">
            <select
              className="flex-1 rounded-xl border border-slate-300 px-3 py-2"
              value={deleteClassId}
              onChange={(e) => setDeleteClassId(e.target.value)}
            >
              <option value="">— اختار الفصل —</option>
              {classes.map((c) => (
                <option key={c.id} value={String(c.id)}>{c.name}</option>
              ))}
            </select>
            <button
              type="button"
              onClick={deleteClassById}
              disabled={busy || !deleteClassId}
              className="rounded-xl bg-red-600 px-4 py-2 font-bold text-white disabled:opacity-40"
            >
              حذف
            </button>
          </div>
        </div>
      </section>


      {/* استيراد من Excel */}
      <section className="space-y-3 rounded-2xl bg-white p-5 shadow">
        <h2 className="text-lg font-extrabold text-brand-900">استيراد من Excel</h2>
        <p className="text-sm text-slate-500">
          لازم: <b>{COL.name}</b> (ثلاثي على الأقل) و<b>{COL.cls}</b> و<b>{COL.photo}</b> (لينك الصورة من Drive).
          اختياري: <b>{COL.card}</b> — لو عند المخدوم كارت QR جاهز من قبل (زي أبناء النور) حط لينك صورة الكارت هنا وهنفك
          الكود منه، ولو مفيش سيبه فاضي وهنولّد كود جديد للمخدوم تلقائي. واختياري كمان: <b>{COL.birth}</b> و<b>{COL.phone}</b>.
          العمود الأخير: <b>{COL.phone}</b> (والملفات القديمة تقبل «رقم التليفون»). المخدوم اللي موجود قبل كده بيتحدّث بالبيانات الجديدة من الملف، والخانات الفاضية مش بتمسح حاجة. الملفات في Drive لازم تكون Anyone with the link.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <button onClick={downloadTemplate} className="rounded-xl bg-slate-200 px-4 py-2 font-semibold">
            تحميل القالب
          </button>
          <input
            type="file"
            accept=".xlsx,.xls,.csv"
            disabled={busy}
            onChange={(e) => e.target.files[0] && importFile(e.target.files[0])}
            className="text-sm"
          />
        </div>
      </section>

      {/* تحميل كروت QR */}
      <section className="space-y-3 rounded-2xl bg-white p-5 shadow">
        <h2 className="text-lg font-extrabold text-brand-900">تحميل كروت QR</h2>
        <p className="text-sm text-slate-500">
          كل صورة فيها الكود تحتها واسم المخدوم، والصورة بتتسمّى باسمه جوه الملف المضغوط.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => downloadQrZip(kids, 'كل الفصول')} disabled={busy || kids.length === 0} className="rounded-xl bg-brand-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">
            كل المخدومين ({kids.length})
          </button>
          <button type="button" onClick={() => downloadQrZip(selectedKids, 'المختارين')} disabled={busy || selectedKids.length === 0} className="rounded-xl border border-brand-700 bg-white px-4 py-2 text-sm font-bold text-brand-700 disabled:opacity-50">
            المختارين ({selectedKids.length})
          </button>
          <select value={qrClassId} onChange={(e) => setQrClassId(e.target.value)} className="rounded-xl border border-slate-300 bg-white px-2 py-2 text-sm" aria-label="اختار فصل للتحميل">
            <option value="">اختار فصل...</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
          <button type="button" onClick={() => downloadQrZip(kids.filter((k) => String(k.class_id) === qrClassId), className(Number(qrClassId)))} disabled={busy || !qrClassId} className="rounded-xl border border-brand-700 bg-white px-4 py-2 text-sm font-bold text-brand-700 disabled:opacity-50">
            تحميل الفصل
          </button>
        </div>
        {downloadProgress && (
          <p className="text-sm font-semibold text-brand-700" aria-live="polite">{downloadProgress}</p>
        )}
      </section>
        </>
      )}

      {section === 'kids' && (
        <>
      {/* إضافة يدوية */}
      {showManual && (
      <section className="space-y-3 rounded-2xl bg-white p-5 shadow">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-extrabold text-brand-900">إضافة مخدوم يدوي</h2>
          <button type="button" onClick={() => setShowManual(false)} className="rounded-xl bg-slate-100 px-3 py-1.5 text-sm font-semibold text-slate-600">إغلاق</button>
        </div>
        <form onSubmit={addKid} className="grid gap-2 sm:grid-cols-[1fr_1fr_1fr_1fr_1fr_auto]">
          <input
            className="rounded-xl border border-slate-300 px-3 py-2"
            placeholder="الاسم الثلاثي"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <input
            className="rounded-xl border border-slate-300 px-3 py-2"
            placeholder="رقم واتساب ولي الأمر"
            value={addPhone}
            onChange={(e) => setAddPhone(e.target.value)}
            inputMode="tel"
          />
          <label className="flex cursor-pointer items-center justify-center truncate rounded-xl border border-dashed border-slate-300 px-3 py-2 text-sm text-slate-600">
            <input
              key={addPhotoKey}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => setAddPhoto(e.target.files?.[0] ?? null)}
            />
            {addPhoto ? `📷 ${addPhoto.name}` : '📷 صورة'}
          </label>
          <select
            className="rounded-xl border border-slate-300 px-3 py-2"
            value={classId}
            onChange={(e) => setClassId(e.target.value)}
          >
            <option value="">اختار الفصل</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <button disabled={busy} className="rounded-xl bg-brand-700 px-4 py-2 font-bold text-white disabled:opacity-60">
            إضافة
          </button>
        </form>
      </section>
      )}

      {/* طلبات إضافة من الخدام بتستنى موافقتك */}
      {pendingRequests.length > 0 && (
        <section className="space-y-3 rounded-2xl border border-amber-300 bg-amber-50 p-5 shadow">
          <h2 className="text-lg font-extrabold text-amber-900">طلبات من الخدام ({pendingRequests.length})</h2>
          <ul className="divide-y divide-amber-200">
            {pendingRequests.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div className="text-sm">
                  <div className="font-bold text-slate-800">
                    {r.kind === 'adjust_points' ? '🎁 فروق نقط: ' : r.kind === 'edit_kid' ? '✏️ تعديل: ' : '➕ إضافة: '}
                    {r.kind === 'adjust_points'
                      ? `${(r.payload.kid_ids ?? []).length} مخدوم · ${r.payload.points} نقط · ${r.payload.service_date}`
                      : r.payload.full_name ?? kids.find((k) => k.id === r.payload.kid_id)?.full_name ?? 'مخدوم'}
                  </div>
                  <div className="text-slate-500">
                    {r.payload.family_name ? `الأسرة: ${r.payload.family_name} · ` : ''}
                    {r.payload.phone ? `الرقم: ${r.payload.phone} · ` : ''}
                    {r.payload.class_id ? `${className(Number(r.payload.class_id))} · ` : ''}طلبها: {r.by}
                  </div>
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={() => decideRequest(r, true)}
                    disabled={busy}
                    className="rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-bold text-white disabled:opacity-50"
                  >
                    موافقة
                  </button>
                  <button
                    onClick={() => decideRequest(r, false)}
                    disabled={busy}
                    className="rounded-lg bg-slate-200 px-3 py-1.5 text-sm font-semibold text-slate-700 disabled:opacity-50"
                  >
                    رفض
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* قائمة المخدومين */}
      <section className="space-y-3 rounded-2xl bg-white p-5 shadow">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-extrabold text-brand-900">المخدومين ({visibleKids.length})</h2>
          <div className="no-print flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <select
              className="min-w-0 max-w-full rounded-xl border border-slate-300 px-3 py-2"
              value={filterClass}
              onChange={(e) => changeFilter(e.target.value)}
              aria-label="فلتر الفصل"
            >
              <option value="">كل الفصول</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <button onClick={() => window.print()} className="rounded-xl bg-slate-200 px-4 py-2 font-semibold">
              طباعة الكروت
            </button>
            <div className="relative">
              <button
                type="button"
                onClick={() => setMenuOpen((o) => !o)}
                aria-expanded={menuOpen}
                aria-label="إضافة وتصدير"
                className="rounded-xl bg-brand-700 px-4 py-2 text-lg font-bold leading-none text-white"
              >
                +
              </button>
              {menuOpen && (
                <div className="absolute end-0 z-20 mt-2 flex w-60 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white text-sm font-semibold shadow-lg">
                  <button type="button" onClick={() => { setMenuOpen(false); setShowManual(true); }} className="px-4 py-3 text-start hover:bg-slate-50">
                    مخدوم يدوي
                  </button>
                  <button type="button" onClick={() => { setMenuOpen(false); onGoSetup?.(); }} className="px-4 py-3 text-start hover:bg-slate-50">
                    استيراد من Excel
                  </button>
                  <button type="button" onClick={() => { setMenuOpen(false); exportKids(); }} disabled={visibleKids.length === 0} className="px-4 py-3 text-start hover:bg-slate-50 disabled:opacity-50">
                    تصدير Excel
                  </button>
                  <button type="button" onClick={() => { setMenuOpen(false); downloadQrZip(visibleKids, filterClass ? className(Number(filterClass)) : 'كل الفصول'); }} disabled={busy || visibleKids.length === 0} className="px-4 py-3 text-start hover:bg-slate-50 disabled:opacity-50">
                    تحميل QR (ملف مضغوط)
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {profileKid && (
          <KidProfile
            kid={profileKid}
            qr={qrs[profileKid.id]}
            className={className(profileKid.class_id)}
            points={points[profileKid.id]}
            onClose={() => setProfileKid(null)}
            onPhotoSaved={(id, url) => setKids((ks) => ks.map((k) => (k.id === id ? { ...k, photo_url: url } : k)))}
          />
        )}
        {visibleKids.length > 0 && (
          <div className="no-print flex flex-wrap items-center gap-3 rounded-xl bg-brand-50 p-3">
            <label className="flex cursor-pointer items-center gap-2 font-semibold text-brand-900">
              <input
                type="checkbox"
                className="h-4 w-4 accent-brand-700"
                checked={allSelected}
                onChange={toggleAll}
              />
              اختار الكل
            </label>
            <span className="text-sm text-slate-600" aria-live="polite">
              مختار {selectedKids.length} من {visibleKids.length}
            </span>
            <div className="ms-auto flex flex-wrap gap-2">
              <button
                onClick={downloadImages}
                disabled={busy || selectedKids.length === 0}
                className="rounded-xl bg-brand-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
              >
                تحميل كصور
              </button>
              <button
                onClick={downloadZip}
                disabled={busy || selectedKids.length === 0}
                className="rounded-xl border border-brand-700 bg-white px-4 py-2 text-sm font-bold text-brand-700 disabled:opacity-50"
              >
                تحميل ملف مضغوط
              </button>
              <select
                value={moveClassId}
                onChange={(e) => setMoveClassId(e.target.value)}
                className="rounded-xl border border-slate-300 bg-white px-2 py-2 text-sm"
                aria-label="اختار الفصل للنقل"
              >
                <option value="">نقل لفصل...</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
              <button
                onClick={moveSelected}
                disabled={busy || selectedKids.length === 0 || !moveClassId}
                className="rounded-xl border border-brand-700 bg-white px-4 py-2 text-sm font-bold text-brand-700 disabled:opacity-50"
              >
                نقل المختارين
              </button>
              <button
                onClick={deactivateSelected}
                disabled={busy || selectedKids.length === 0}
                className="rounded-xl bg-red-50 px-4 py-2 text-sm font-bold text-red-600 disabled:opacity-50"
              >
                تعطيل المختارين
              </button>
            </div>
            {downloadProgress && (
              <p className="w-full text-sm font-semibold text-brand-700" aria-live="polite">
                {downloadProgress}
              </p>
            )}
          </div>
        )}

        <div className="print-area grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
          {visibleKids.map((k) =>
            editingKidId === k.id ? (
              <form
                key={k.id}
                onSubmit={saveKid}
                className="no-print flex flex-col gap-2 rounded-xl border border-brand-300 bg-brand-50 p-3"
              >
                <input
                  className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                  value={editKidName}
                  onChange={(e) => setEditKidName(e.target.value)}
                  placeholder="الاسم الثلاثي"
                  autoFocus
                />
                <input
                  className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                  value={editKidPhone}
                  onChange={(e) => setEditKidPhone(e.target.value)}
                  placeholder="رقم واتساب ولي الأمر"
                  inputMode="tel"
                />
                <select
                  className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                  value={editKidClass}
                  onChange={(e) => setEditKidClass(e.target.value)}
                >
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <div className="flex gap-2">
                  <button disabled={busy} className="flex-1 rounded-lg bg-brand-700 py-1.5 text-sm font-bold text-white">
                    حفظ
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingKidId(null)}
                    className="flex-1 rounded-lg bg-slate-200 py-1.5 text-sm font-semibold"
                  >
                    إلغاء
                  </button>
                </div>
              </form>
            ) : (
              <div
                key={k.id}
                className={`kid-card relative flex flex-col items-center rounded-xl border p-3 text-center ${
                  selected.has(k.id) ? 'border-brand-500 ring-2 ring-brand-200 print:border-slate-200 print:ring-0' : 'border-slate-200'
                }`}
              >
                <input
                  type="checkbox"
                  className="no-print absolute end-2 top-2 h-4 w-4 cursor-pointer accent-brand-700"
                  checked={selected.has(k.id)}
                  onChange={() => toggleKid(k.id)}
                  aria-label={`اختيار ${k.full_name}`}
                />
                {qrs[k.id] ? <img src={qrs[k.id]} alt="" className="h-28 w-28" /> : <div className="h-28 w-28" />}
                <div className="mt-2 font-bold text-slate-800">{k.full_name}</div>
                {classFamily(k.class_id) && <div className="text-xs text-slate-500">الأسرة: {classFamily(k.class_id)}</div>}
                <div className="text-xs text-slate-500">{className(k.class_id)}</div>
                <div className="mt-1 font-mono text-xs tracking-widest text-slate-400">{k.short_code}</div>
                <button type="button" onClick={() => setProfileKid(k)} className="text-xs font-semibold text-brand-700">
                  فتح الملف
                </button>
                <div className="no-print mt-2 flex gap-3">
                  {confirmDeleteKidId === k.id ? (
                    <>
                      <button
                        onClick={() => deleteKid(k)}
                        disabled={busy}
                        className="text-xs font-bold text-red-600"
                      >
                        تأكيد المسح
                      </button>
                      <button
                        onClick={() => setConfirmDeleteKidId(null)}
                        className="text-xs font-semibold text-slate-500"
                      >
                        إلغاء
                      </button>
                    </>
                  ) : (
                    <>
                      <button onClick={() => startEditKid(k)} className="text-xs font-semibold text-brand-700">
                        تعديل
                      </button>
                      <button onClick={() => setConfirmDeleteKidId(k.id)} className="text-xs font-semibold text-red-600">
                        مسح
                      </button>
                    </>
                  )}
                </div>
              </div>
            )
          )}
        </div>
        {visibleKids.length === 0 && <p className="text-slate-500">مفيش مخدومين لسه.</p>}
      </section>
        </>
      )}
    </div>
  );
}
