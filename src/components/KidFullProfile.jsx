import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { friendlyError } from '../lib/errors.js';
import { signPhotoUrl, changeKidPhoto, clearKidPhoto } from '../lib/photos.js';
import { PointsTab, DEFAULT_STAR_LEVELS } from './KidProfileViews.jsx';

// ملف المخدوم الكامل (يظهر بدل قايمة المخدومين، وفيه زرار رجوع):
// 1) البيانات: الصورة والاسم والفصل والأسرة والرقم، والـ QR، والنقط، وترتيبه في الأسرة والخدمة
// 2) سجل الحضور: جدول النقط الشهري (نفس نقاطه في الترتيب)
export default function KidFullProfile({
  kid,
  qr,
  className,
  familyName,
  phone,
  points,
  serviceRank,
  familyRank,
  onBack,
  canEdit = false,
  canEditPhoto = false,
  canDirectPhoto = false, // يقدر يغيّر فوراً (غير كده بيبعت طلب)
  classList = [],
  familyEditable = false,
  birthEditable = false,
  onSave = null, // async (payload) => { pending? } : بيحفظ التعديل في الصفحة الأم
}) {
  const [profile, setProfile] = useState(null);
  const [starLevels, setStarLevels] = useState(DEFAULT_STAR_LEVELS);
  const [allEvents, setAllEvents] = useState([]);
  const [err, setErr] = useState('');
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null); // { ok, text }
  const [rawPhoto, setRawPhoto] = useState(null); // لينك الصورة زي ما هو في قاعدة البيانات
  const [photo, setPhoto] = useState(null); // لينك للعرض (موقّت لو الـ bucket خاص)
  const [photoOpen, setPhotoOpen] = useState(false);
  // الرقم بيتقرأ مباشرة من kid_details وقت فتح الملف، عشان ما يعتمدش على قايمة اتحمّلت قبل كده
  const [livePhone, setLivePhone] = useState(null);
  useEffect(() => {
    let alive = true;
    supabase.from('kid_details').select('phone').eq('kid_id', kid.id).maybeSingle()
      .then(({ data, error }) => { if (alive) setLivePhone(error ? 'خطأ: ' + error.message : (data?.phone ?? '')); });
    return () => { alive = false; };
  }, [kid.id]);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoErr, setPhotoErr] = useState('');
  const [photoInfo, setPhotoInfo] = useState('');
  const [confirmClear, setConfirmClear] = useState(false); // تأكيد مسح الصورة قبل التنفيذ

  // لو الصفحة جاية من الخادم (من غير نقط/ترتيب في الـ props) نأخذهم من الـ RPC
  const pts = points ?? profile?.points ?? null;
  const svcRank = serviceRank ?? (profile?.rank ? { rank: profile.rank, total: profile.total } : null);
  // ترتيب الأسرة: من الـ props (الأدمن) أو من الـ RPC (الخادم)
  const famRank = familyRank ?? (profile?.family_rank ?? null);

  useEffect(() => {
    let alive = true;
    setProfile(null);
    setErr('');
    supabase.rpc('kid_profile', { p_kid_id: kid.id }).then(({ data, error }) => {
      if (!alive) return;
      if (error) setErr(error.message);
      else if (data?.found) setProfile(data);
    });
    return () => {
      alive = false;
    };
  }, [kid.id]);

  // صورة المخدوم: بنجيبها من الداتا (الصفحة ممكن تكون مفتوحة من قايمة من غير الصورة)
  useEffect(() => {
    let alive = true;
    supabase.from('kids').select('photo_url').eq('id', kid.id).maybeSingle().then(({ data }) => {
      if (!alive) return;
      const raw = data?.photo_url ?? kid.photo_url ?? null;
      setRawPhoto(raw);
      signPhotoUrl(raw).then((url) => alive && setPhoto(url));
    });
    return () => { alive = false; };
  }, [kid.id]);

  async function handlePick(file) {
    if (!file) return;
    setPhotoBusy(true);
    setPhotoErr('');
    setPhotoInfo('');
    try {
      const res = await changeKidPhoto(kid.id, file);
      if (res.type === 'pending') {
        setPhotoInfo('اتبعت طلب تغيير الصورة للموافقة ✓');
      } else {
        setRawPhoto(res.url);
        setPhoto(await signPhotoUrl(res.url));
      }
    } catch (e) {
      setPhotoErr(friendlyError(e));
    } finally {
      setPhotoBusy(false);
    }
  }

  // مسح فوري: بيشيل الصورة بس
  // تحميل الصورة لجهاز المستخدم بمجرد الضغط
  async function downloadPhoto() {
    if (!photo) return;
    try {
      const res = await fetch(photo);
      const blob = await res.blob();
      const ext = (blob.type.split('/')[1] || 'jpg').replace(/[^a-z0-9]/gi, '');
      const safeName = kid.full_name.replace(/[\\/:*?"<>|]/g, '').trim() || 'photo';
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${safeName}.${ext}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    } catch {
      window.open(photo, '_blank', 'noopener');
    }
  }

  async function handleClear() {
    setPhotoBusy(true);
    setPhotoErr('');
    try {
      await clearKidPhoto(kid.id, rawPhoto);
      setRawPhoto(null);
      setPhoto(null);
    } catch (e) {
      setPhotoErr(friendlyError(e));
    } finally {
      setPhotoBusy(false);
    }
  }

  // تحميل الصورة على الجهاز
  async function handleDownload() {
    if (!photo) return;
    setPhotoErr('');
    try {
      const res = await fetch(photo);
      const blob = await res.blob();
      const ext = (blob.type.split('/')[1] || 'jpg').replace('jpeg', 'jpg');
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${kid.full_name}.${ext}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      setPhotoErr(friendlyError(e));
    }
  }

  useEffect(() => {
    Promise.all([
      supabase.from('church_settings').select('star_levels').eq('id', 1).maybeSingle(),
      supabase.from('events').select('name').eq('is_active', true).order('name'),
    ]).then(([{ data: cs }, { data: evs }]) => {
      if (Array.isArray(cs?.star_levels) && cs.star_levels.length) setStarLevels(cs.star_levels);
      setAllEvents((evs ?? []).map((e) => e.name));
    });
  }, []);

  // تحميل البيانات الحالية (الأسرة والرقم وتاريخ الميلاد) وفتح الفورم
  async function startEdit() {
    setNote(null);
    const [{ data: k }, { data: d }] = await Promise.all([
      supabase.from('kids').select('family_name').eq('id', kid.id).maybeSingle(),
      supabase.from('kid_details').select('phone,birth_date').eq('kid_id', kid.id).maybeSingle(),
    ]);
    setDraft({
      name: kid.full_name ?? '',
      family: k?.family_name ?? '',
      classId: String(kid.class_id ?? ''),
      phone: d?.phone ?? phone ?? '',
      birth: d?.birth_date ?? '',
    });
    setEditing(true);
  }

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    setNote(null);
    try {
      const res = await onSave({
        full_name: draft.name.trim(),
        family_name: draft.family.trim(),
        class_id: draft.classId,
        phone: draft.phone.trim(),
        birth_date: draft.birth,
      });
      setNote({ ok: true, text: res?.pending ? 'اتبعت للأدمن للموافقة' : 'اتحفظ التعديل ✓' });
      setEditing(false);
    } catch (ex) {
      setNote({ ok: false, text: ex?.message || 'ما قدرناش نحفظ، جرّب تاني' });
    } finally {
      setBusy(false);
    }
  }

  const setField = (k) => (e) => setDraft((d) => ({ ...d, [k]: e.target.value }));
  const canEditNow = canEdit && !!onSave;

  return (
    <section aria-label="ملف المخدوم" className="flex flex-col gap-4 text-[#1d2f52]">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="rounded-lg border border-[#e9cfa3] bg-white px-3 py-1.5 text-sm font-bold text-[#684a2c]"
        >
          رجوع للقائمة
        </button>
        {canEditNow && !editing && (
          <button
            type="button"
            onClick={startEdit}
            className="rounded-lg border border-[#cfa878] bg-[#fff8e4] px-3 py-1.5 text-sm font-bold text-[#684a2c]"
          >
            تعديل البيانات
          </button>
        )}
      </div>

      {note && (
        <p role="status" className={`rounded-xl p-3 text-sm font-semibold ${note.ok ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-600'}`}>
          {note.text}
        </p>
      )}

      <article className="flex flex-col gap-4 rounded-[1.5rem] border border-[#e9cfa3] bg-white p-5 shadow-sm">
        {editing && draft ? (
          <form onSubmit={save} className="flex flex-col gap-3">
            <h3 className="text-base font-black text-[#1d2f52]">تعديل البيانات</h3>
            <Field label="الاسم الثلاثي">
              <input className={INPUT} value={draft.name} onChange={setField('name')} required />
            </Field>
            {familyEditable && (
              <Field label="اسم الأسرة">
                <input className={INPUT} value={draft.family} onChange={setField('family')} />
              </Field>
            )}
            <Field label="الفصل">
              <select className={INPUT} value={draft.classId} onChange={setField('classId')} required>
                {classList.map((c) => <option key={c.id} value={String(c.id)}>{c.name}</option>)}
              </select>
            </Field>
            <Field label="رقم واتساب ولي الأمر">
              <input className={INPUT} dir="ltr" inputMode="tel" value={draft.phone} onChange={setField('phone')} />
            </Field>
            {birthEditable && (
              <Field label="تاريخ الميلاد">
                <input type="date" className={INPUT} value={draft.birth} onChange={setField('birth')} />
              </Field>
            )}
            <div className="flex items-center justify-end gap-3 pt-1">
              <button type="button" onClick={() => setEditing(false)} disabled={busy} className="text-sm font-semibold text-[#806039]">
                إلغاء
              </button>
              <button type="submit" disabled={busy} className="rounded-xl bg-[#684a2c] px-5 py-2 text-sm font-bold text-white disabled:opacity-50">
                {busy ? 'جاري الحفظ...' : 'حفظ'}
              </button>
            </div>
          </form>
        ) : (
          <>
        {/* الصورة والاسم والبيانات: الاسم بياخد عرض الكارت كله */}
        <div className="flex items-center gap-4">
          <div className="min-w-0 flex-1 text-start">
            <h3 className="break-words text-xl font-black leading-snug text-[#1d2f52]">{kid.full_name}</h3>
            <dl className="mt-2 grid grid-cols-[auto_1fr] items-baseline gap-x-3 gap-y-1 text-sm">
              <dt className="text-[#806039]">الفصل</dt><dd className="min-w-0 break-words font-semibold">{className || '—'}</dd>
              <dt className="text-[#806039]">الأسرة</dt><dd className="min-w-0 break-words font-semibold leading-snug">{familyName || '—'}</dd>
              <dt className="text-[#806039]">الرقم</dt><dd dir="ltr" className="text-start font-semibold">{(livePhone ?? phone) || '—'}</dd>
            </dl>
          </div>
          <button
            type="button"
            onClick={() => { setPhotoOpen(true); setPhotoErr(''); }}
            aria-label="الصورة"
            className="shrink-0 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-[#d4af37]"
          >
            {photo ? (
              <img src={photo} alt={kid.full_name} className="h-20 w-20 rounded-full object-cover" />
            ) : (
              <span className="grid h-20 w-20 place-items-center rounded-full bg-[#e9cfa3] text-2xl font-black text-[#3b2412]" aria-hidden="true">
                {kid.full_name.charAt(0)}
              </span>
            )}
          </button>
        </div>
          </>
        )}

        {/* كود الدخول والنقط جنب بعض */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex min-w-0 items-center gap-3 rounded-2xl border border-[#e9cfa3] bg-white p-2">
            {qr ? <img src={qr} alt="" className="h-20 w-20 shrink-0" /> : <div className="h-20 w-20 shrink-0" />}
            <div className="min-w-0 text-center">
              <div className="text-xs text-[#806039]">كود الدخول</div>
              <div dir="ltr" className="font-mono text-lg font-bold tracking-widest">{kid.short_code}</div>
            </div>
          </div>
          <div className="flex flex-1 flex-col items-center rounded-2xl border border-[#e9cfa3] bg-[#fff8e4] px-5 py-3 text-center">
            <span className="text-xs font-bold text-[#684a2c]">إجمالي النقط</span>
            <span className="text-3xl font-black text-[#1d2f52]">{pts ?? 0}</span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:gap-4">
          <Rank label="الترتيب في الخدمة" value={svcRank} />
          <Rank label="الترتيب في الأسرة" value={familyName ? famRank : null} />
        </div>
      </article>

      <section aria-label="سجل الحضور" className="rounded-[1.5rem] border border-[#e9cfa3] bg-white p-5 shadow-sm">
        {err && <p role="alert" className="mb-3 rounded-lg bg-red-50 p-3 text-sm font-semibold text-red-600">{err}</p>}
        {!profile && !err && <p className="text-sm text-slate-400">جاري التحميل...</p>}
        {profile && <PointsTab data={profile} starLevels={starLevels} allEvents={allEvents} />}
      </section>

      {photoOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-6" onClick={() => setPhotoOpen(false)}>
          <div className="w-full max-w-[17rem] space-y-3 rounded-2xl bg-white p-4 text-[#1d2f52] shadow-xl" onClick={(e) => e.stopPropagation()}>
            <p className="truncate text-center text-sm font-black">{kid.full_name}</p>
            <div className="mx-auto grid aspect-square w-full max-w-[13rem] place-items-center overflow-hidden rounded-xl bg-[#fff8e4]">
              {photo ? (
                <img src={photo} alt={kid.full_name} className="h-full w-full object-cover" />
              ) : (
                <span className="text-sm text-slate-400">مفيش صورة</span>
              )}
            </div>
            {photoErr && <p className="rounded-xl bg-red-50 p-2 text-center text-xs font-semibold text-red-600">{photoErr}</p>}
            {photoInfo && <p className="rounded-xl bg-emerald-50 p-2 text-center text-xs font-semibold text-emerald-700">{photoInfo}</p>}

            {confirmClear ? (
              <div className="space-y-2">
                <p className="text-center text-sm font-semibold text-red-700">متأكد إنك عايز تمسح الصورة؟</p>
                <div className="flex gap-2">
                  <button type="button" onClick={() => setConfirmClear(false)} className="h-10 flex-1 rounded-xl bg-slate-100 text-sm font-bold text-slate-600">
                    إلغاء
                  </button>
                  <button type="button" onClick={handleClear} disabled={photoBusy} className="h-10 flex-1 rounded-xl bg-red-600 text-sm font-bold text-white disabled:opacity-50">
                    تأكيد المسح
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex gap-2">
                {photo && (
                  <button type="button" onClick={downloadPhoto} className="h-10 flex-1 rounded-xl bg-[#fff8e4] text-sm font-bold text-[#684a2c] ring-1 ring-[#e9cfa3]">
                    تحميل
                  </button>
                )}
                {canEditPhoto && (
                  <label className={`flex h-10 flex-1 cursor-pointer items-center justify-center rounded-xl bg-[#684a2c] text-sm font-bold text-white ${photoBusy ? 'pointer-events-none opacity-50' : ''}`}>
                    {photoBusy ? 'بيتحفظ...' : canDirectPhoto ? 'تغيير' : 'طلب تغيير'}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      disabled={photoBusy}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        handlePick(f);
                      }}
                    />
                  </label>
                )}
                {canDirectPhoto && photo && (
                  <button type="button" onClick={() => setConfirmClear(true)} disabled={photoBusy} className="h-10 flex-1 rounded-xl bg-red-50 text-sm font-bold text-red-600 disabled:opacity-50">
                    مسح
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

const INPUT = 'w-full rounded-xl border border-[#e9cfa3] bg-white px-3 py-2 text-sm font-semibold text-[#1d2f52] outline-none focus-visible:ring-2 focus-visible:ring-[#d4af37]';

function Field({ label, children }) {
  return <label className="flex flex-col gap-1 text-sm font-bold text-[#684a2c]">{label}{children}</label>;
}

function Rank({ label, value }) {
  return (
    <div className="flex min-w-0 flex-col items-center gap-1 rounded-2xl border border-[#e9cfa3] bg-[#fff8e4] p-3 text-center">
      {/* dir=ltr عشان الأرقام تتقرا "ترتيبه / الإجمالي" مش معكوسة في RTL */}
      <span dir="ltr" className="text-lg font-black text-[#1d2f52] sm:text-2xl">{value ? `${value.rank} / ${value.total}` : '—'}</span>
      <span className="text-xs font-semibold text-[#684a2c]">{label}</span>
    </div>
  );
}
