import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { DEFAULT_BRAND_COLOR } from '../lib/theme.js';
import { downloadVersesTemplate, parseVersesWorkbook, todayKeyCairo } from '../lib/dailyVerses.js';
import { ALIGN_CHOICES, FONT_CHOICES, ICON_CHOICES, MAX_ANN_LINES, mergeBoards } from '../lib/entryBoards.js';
import AdminPeriods from '../components/AdminPeriods.jsx';
import AdminKids from './AdminKids.jsx';
import PasskeySettings from '../components/PasskeySettings.jsx';
import ServantPermissions from '../components/ServantPermissions.jsx';
import { isPrimaryAdmin } from '../lib/permissions.js';
import SettingsGroup, { SettingsAccordion } from '../components/SettingsGroup.jsx';
import { ENTRY_TEXT_GROUPS, FONT_OPTIONS } from '../lib/entryTexts.js';
import { TabOrderSettings } from '../components/TabOrder.jsx';
import { ADMIN_TABS } from '../lib/tabs.js';
import { uploadBrandLogo } from '../lib/branding.js';

// الخانات اللي الهوية (اسم الكنيسة والخدمة) بتظهر فيها. شاشة الترتيب شيلناها لأنها مش بتتقرأ في أي مكان
const SLOTS = [
  { id: 'login', label: 'شاشة الدخول والصفحة الرئيسية للأدمن' },
];

export default function AdminSettings({ tabOrder, setTabOrder, profile, focus = null, servant = false }) {
  const [loaded, setLoaded] = useState(false);
  const [err, setErr] = useState('');
  const [saved, setSaved] = useState('');
  const [savedWhere, setSavedWhere] = useState(''); // أنهي كارت اتحفظ (عشان الرسالة تظهر جنب زرّه)
  const [saving, setSaving] = useState(false);

  const [churchName, setChurchName] = useState('');
  const [serviceName, setServiceName] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [serviceLogoUrl, setServiceLogoUrl] = useState('');
  const [color, setColor] = useState(DEFAULT_BRAND_COLOR);
  const [showOn, setShowOn] = useState([]);
  const [nameFormat, setNameFormat] = useState('full');   // 'full' | 'short'
  const [showGlobalRank, setShowGlobalRank] = useState(true);
  const [texts, setTexts] = useState({}); // نصوص شاشة الدخول (فاضي = الافتراضي)
  const [boards, setBoards] = useState(() => mergeBoards(null)); // بوردات شاشة الدخول: آية اليوم + الإعلانات
  const [textStyles, setTextStyles] = useState({}); // حجم وخط كل نص: { key: { size, font } }
  const [entryVerses, setEntryVerses] = useState({}); // آيات شاشة الدخول اليومية: { 'YYYY-MM-DD': { text, ref } }
  const [verseMsg, setVerseMsg] = useState('');
  const [savingVerses, setSavingVerses] = useState(false);
  const [templateYear, setTemplateYear] = useState(() => Number(todayKeyCairo().slice(0, 4)) + 1);

  // الأدمن الأساسي بس: نصوص الشاشة والبوردات والهوية (خادم الأدمن يرفع الآيات بس)
  const primary = !servant && isPrimaryAdmin(profile);
  const [verses, setVerses] = useState([]);
  const [newVerseText, setNewVerseText] = useState('');
  const [newVerseRef, setNewVerseRef] = useState('');
  const [savingVerse, setSavingVerse] = useState(false);
  const [verseDesc, setVerseDesc] = useState('');
  const [findingVerse, setFindingVerse] = useState(false);
  // أخطاء إضافة الآية بتظهر جنب قسم الآيات مش فوق الصفحة. hint = توضيح مطلوب من الأدمن (مش خطأ)
  const [verseErr, setVerseErr] = useState(null);

  async function load() {
    const [{ data: cs }, { data: vs }] = await Promise.all([
      supabase.from('church_settings').select('church_name,service_name,message,logo_url,service_logo_url,theme').eq('id', 1).maybeSingle(),
      supabase.from('verses').select('id,text,reference,sort_order').order('sort_order', { ascending: true }),
    ]);
    // الإعلانات عمود مستقل: لو الـ migration لسه متشغلتش بنتجاهل الخطأ ومش بنوقف الصفحة
    // آيات الدخول: عمود مستقل برضه، ولو الـ migration لسه متشغلتش بنتجاهل الخطأ
    const { data: ev, error: evErr } = await supabase.from('church_settings').select('entry_verses').eq('id', 1).maybeSingle();
    if (!evErr && ev) setEntryVerses(ev.entry_verses && typeof ev.entry_verses === 'object' ? ev.entry_verses : {});
    if (cs) {
      setChurchName(cs.church_name ?? '');
      setServiceName(cs.service_name ?? '');
      setLogoUrl(cs.logo_url ?? '');
      setServiceLogoUrl(cs.service_logo_url ?? '');
      setColor(cs.theme?.color || DEFAULT_BRAND_COLOR);
      setShowOn(Array.isArray(cs.theme?.showOn) ? cs.theme.showOn : []);
      setNameFormat(cs.theme?.nameFormat ?? 'full');
      setShowGlobalRank(cs.theme?.showGlobalRank ?? true);
      const savedTexts = cs.theme?.texts && typeof cs.theme.texts === 'object' ? { ...cs.theme.texts } : {};
      // الرسالة الترحيبية القديمة (من بيانات الكنيسة) بتتنقل للنص الموحد أول مرة
      if (!('welcome_message' in savedTexts) && (cs.message ?? '').trim()) savedTexts.welcome_message = cs.message.trim();
      setTexts(savedTexts);
      setTextStyles(cs.theme?.textStyles && typeof cs.theme.textStyles === 'object' ? cs.theme.textStyles : {});
      setBoards(mergeBoards(cs.theme?.boards));
    }
    setVerses(vs ?? []);
    setLoaded(true);
  }

  useEffect(() => {
    if (!navigator.onLine) { setErr('أنت offline — الإعدادات بتظهر لما يرجع الاتصال'); return; }
    load();
  }, []);

  function toggleSlot(id) {
    setShowOn((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  async function save(where = '') {
    setErr('');
    setSaved('');
    setSavedWhere(where);
    setSaving(true);
    try {
      const { error } = await supabase
        .from('church_settings')
        .update({
          church_name: churchName.trim(),
          service_name: serviceName.trim(),
          message: (texts.welcome_message ?? '').trim(),
          logo_url: logoUrl || null,
          service_logo_url: serviceLogoUrl || null,
          theme: { color, showOn, nameFormat, showGlobalRank, texts, textStyles, boards },
        })
        .eq('id', 1);
      if (error) throw error;
      setSaved('اتحفظ ✅');
    } catch (e) {
      setErr(e.message);
    } finally {
      setSaving(false);
    }
  }

  async function addVerse(e) {
    e.preventDefault();
    if (!newVerseText.trim()) return;
    setSavingVerse(true);
    setVerseErr(null);
    try {
      const nextOrder = verses.length ? Math.max(...verses.map((v) => v.sort_order ?? 0)) + 1 : 1;
      const { error } = await supabase.from('verses').insert({
        text: newVerseText.trim(),
        reference: newVerseRef.trim() || null,
        sort_order: nextOrder,
      });
      if (error) throw error;
      setNewVerseText('');
      setNewVerseRef('');
      await load();
    } catch (e) {
      setVerseErr({ text: e.message });
    } finally {
      setSavingVerse(false);
    }
  }

  // الـ AI بيجيب الآية بالوصف، والأدمن بيراجعها قبل ما يضيفها
  async function findVerse() {
    if (!verseDesc.trim()) return;
    setFindingVerse(true);
    setVerseErr(null);
    try {
      const { data, error } = await supabase.functions.invoke('find-verse', { body: { description: verseDesc.trim() } });
      if (error) {
        let msg = error.message;
        try { msg = (await error.context?.json())?.error || msg; } catch { /* نكمل بالرسالة العامة */ }
        throw new Error(msg);
      }
      if (data?.error) throw new Error(data.error);
      setNewVerseText(data.text);
      setNewVerseRef(data.reference);
    } catch (e) {
      setVerseErr({ text: e.message, hint: e.message.startsWith('محتاج') });
    } finally {
      setFindingVerse(false);
    }
  }

  async function deleteVerse(id) {
    if (!window.confirm('متأكد إنك عايز تمسح الآية دي؟')) return;
    const { error } = await supabase.from('verses').delete().eq('id', id);
    if (error) setErr(error.message);
    else setVerses((prev) => prev.filter((v) => v.id !== id));
  }

  if (!loaded) return <p className="text-center text-slate-500">جاري التحميل...</p>;

  return (
    <SettingsAccordion defaultOpen={focus === 'classes' ? 'المخدومين والنقط' : null}>
    <div className="mx-auto max-w-2xl space-y-2">
      {err && <p className="rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-600">{err}</p>}

      {!servant && (
      <Group title="ترتيب التابات">
        <TabOrderSettings tabs={ADMIN_TABS} order={tabOrder} setOrder={setTabOrder} />
      </Group>
      )}

      <Group title="حسابي">
        <PasskeySettings />
      </Group>

      {!servant && (
      <Group title="صلاحيات الخدام">
        <ServantPermissions canSetAdmin={isPrimaryAdmin(profile)} />
      </Group>
      )}

      <Group title="المخدومين والنقط">
        <SettingsAccordion level="sub" defaultOpen={focus === 'classes' ? 'classes' : null}>
          <SettingsGroup id="classes" title="الفصول والأسر وكروت QR والاستيراد">
            <AdminKids section="setup" />
          </SettingsGroup>
        </SettingsAccordion>

      {!servant && (<>
      <SettingsGroup title="خصوصية شاشة الترتيب">
      <div className="space-y-4">

        <Field label="عرض اسم المخدوم">
          <div className="flex gap-3 pt-1">
            <label className="flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2 cursor-pointer">
              <input type="radio" name="nameFormat" value="full" checked={nameFormat === 'full'} onChange={() => setNameFormat('full')} />
              <span>الاسم كامل</span>
            </label>
            <label className="flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2 cursor-pointer">
              <input type="radio" name="nameFormat" value="short" checked={nameFormat === 'short'} onChange={() => setNameFormat('short')} />
              <span>أول اسمين فقط</span>
            </label>
          </div>
          <p className="mt-1 text-xs text-slate-400">مثال: "مارك جرجس ميلاد" → "مارك جرجس"</p>
        </Field>

        <label className="flex items-center gap-3 cursor-pointer">
          <input
            type="checkbox"
            checked={showGlobalRank}
            onChange={(e) => setShowGlobalRank(e.target.checked)}
            className="h-4 w-4 rounded"
          />
          <span className="text-sm font-semibold text-slate-700">إظهار الترتيب العام (على مستوى الخدمة كلها)</span>
        </label>
        <p className="text-xs text-slate-400 -mt-2">لو أُلغي، الترتيب بيظهر على مستوى الفصل بس.</p>
        <SaveRow onSave={() => save('privacy')} saving={saving} message={savedWhere === 'privacy' ? saved : ''} />
      </div>
      </SettingsGroup>

      <AdminPeriods />
      </>)}
      </Group>

      {!servant && isPrimaryAdmin(profile) && (
      <Group title="الهوية الكنسية">
      <SettingsGroup title="بيانات الكنيسة والخدمة">
      <div className="space-y-3">
        <Field label="اسم الكنيسة">
          <input
            className="w-full rounded-xl border border-slate-300 px-3 py-2"
            value={churchName}
            onChange={(e) => setChurchName(e.target.value)}
            placeholder="مثال: كنيسة ..."
          />
        </Field>
        <Field label="اسم الخدمة">
          <input
            className="w-full rounded-xl border border-slate-300 px-3 py-2"
            value={serviceName}
            onChange={(e) => setServiceName(e.target.value)}
            placeholder="مثال: مدارس الأحد"
          />
        </Field>
        <Field label="رسالة ترحيبية (تحت عنوان شاشة الدخول، نفس الخانة اللي في نصوص شاشة الدخول)">
          <textarea
            className="w-full rounded-xl border border-slate-300 px-3 py-2"
            rows={2}
            value={texts.welcome_message ?? ''}
            onChange={(e) => setTexts((t) => ({ ...t, welcome_message: e.target.value }))}
          />
        </Field>
        <LogoField label="لوجو الكنيسة" url={logoUrl} onUploaded={setLogoUrl} onRemove={() => setLogoUrl('')} kind="church" />
        <LogoField
          label="لوجو الخدمة (بيظهر فوق على الشمال في شاشة الدخول)"
          url={serviceLogoUrl}
          onUploaded={setServiceLogoUrl}
          onRemove={() => setServiceLogoUrl('')}
          kind="service"
        />
        <SaveRow onSave={() => save('church')} saving={saving} message={savedWhere === 'church' ? saved : ''} />
      </div>
      </SettingsGroup>

      <SettingsGroup title="فين تظهر الهوية؟">
      <div className="space-y-3">
        <p className="text-sm text-slate-500">لو اسم الكنيسة والشعار فاضيين، مفيش حاجة هتتعرض برضه حتى لو فعّلت الخانة. الشعارات مش بتظهر في شاشة الدخول لأنها جوه الصورة نفسها.</p>
        <div className="flex flex-wrap gap-3">
          {SLOTS.map((s) => (
            <label key={s.id} className="flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2">
              <input type="checkbox" checked={showOn.includes(s.id)} onChange={() => toggleSlot(s.id)} />
              {s.label}
            </label>
          ))}
        </div>
        <SaveRow onSave={() => save('visibility')} saving={saving} message={savedWhere === 'visibility' ? saved : ''} />
      </div>
      </SettingsGroup>


            {primary && (<>
            <SettingsGroup title="نصوص شاشة الدخول">
        <div className="space-y-4">
          <p className="text-sm text-slate-500">الخانة الفاضية معناها النص مش هيظهر على الشاشة. زرار "إيقاف" بيخفي النص من غير ما يتمسح.</p>
          <p className="text-sm text-slate-500">حجم الخط بالبيكسل (الافتراضي = المقاس الأصلي اللي في الشاشة).</p>
          {ENTRY_TEXT_GROUPS.map((g) => (
            <div key={g.title} className="space-y-2">
              <p className="text-sm font-bold text-[#684a2c]">{g.title}</p>
              {g.items.map((it) => (
                <div key={it.key} className="space-y-1 rounded-xl border border-slate-200 p-2">
                  {!it.styleOnly && (
                    <Field label={it.label}>
                      <input
                        className="w-full rounded-xl border border-slate-300 px-3 py-2"
                        value={it.key in texts ? texts[it.key] : it.def}
                        placeholder={it.def}
                        onChange={(e) => setTexts((t) => ({ ...t, [it.key]: e.target.value }))}
                      />
                    </Field>
                  )}
                  {it.styleOnly && <p className="text-xs font-semibold text-slate-600">{it.label}</p>}
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setTextStyles((ts) => ({ ...ts, [it.key]: { ...ts[it.key], off: !ts[it.key]?.off } }))}
                      className={`rounded-full px-3 py-1 text-xs font-bold ${textStyles[it.key]?.off ? 'bg-rose-100 text-rose-700' : 'bg-emerald-100 text-emerald-700'}`}
                    >
                      {textStyles[it.key]?.off ? 'موقوف (مش بيظهر)' : 'فعال'}
                    </button>
                    <label className="flex items-center gap-1 text-xs text-slate-600">
                      الحجم
                      <select
                        className="rounded-lg border border-slate-300 px-2 py-1 text-sm"
                        value={textStyles[it.key]?.size ?? ''}
                        onChange={(e) => {
                          const v = e.target.value ? Number(e.target.value) : undefined;
                          setTextStyles((ts) => ({ ...ts, [it.key]: { ...ts[it.key], size: v } }));
                        }}
                      >
                        <option value="">أصلي</option>
                        {Array.from({ length: 19 }, (_, i) => i + 6).map((n) => (
                          <option key={n} value={n}>{n}px</option>
                        ))}
                      </select>
                    </label>
                    <label className="flex items-center gap-1 text-xs text-slate-600">
                      الخط
                      <select
                        className="rounded-lg border border-slate-300 px-2 py-1 text-sm"
                        value={textStyles[it.key]?.font ?? ''}
                        onChange={(e) => {
                          const v = e.target.value || undefined;
                          setTextStyles((ts) => ({ ...ts, [it.key]: { ...ts[it.key], font: v } }));
                        }}
                      >
                        {FONT_OPTIONS.map((f) => (
                          <option key={f.value} value={f.value}>{f.label}</option>
                        ))}
                      </select>
                    </label>
                  </div>
                </div>
              ))}
            </div>
          ))}
          <SaveRow onSave={() => save('texts')} saving={saving} message={savedWhere === 'texts' ? saved : ''} />
        </div>
      </SettingsGroup>

      <SettingsGroup title="بوردات شاشة الدخول">
        <div className="space-y-3">
          <p className="text-sm text-slate-500">الكلام والتنسيق (الألوان والخطوط والمحاذاة والحجم) لكل بورد. الحجم بالنسبة للأصلي (100% = المقاس الأصلي).</p>
          <details className="rounded-xl border border-slate-200 p-3">
            <summary className="cursor-pointer font-bold text-[#684a2c]">بورد آية اليوم (فوق)</summary>
            <div className="mt-3 space-y-3">
              <Field label="الهيدر">
                <input className="w-full rounded-xl border border-slate-300 px-3 py-2" value={boards.verse.header} onChange={(e) => setBoards((b) => ({ ...b, verse: { ...b.verse, header: e.target.value } }))} />
              </Field>
              <Field label="الكلام لو مفيش آية لليوم">
                <textarea className="w-full rounded-xl border border-slate-300 px-3 py-2" rows={2} value={boards.verse.fallbackText} onChange={(e) => setBoards((b) => ({ ...b, verse: { ...b.verse, fallbackText: e.target.value } }))} />
              </Field>
              <StyleFields title="تنسيق الهيدر" value={boards.verse.header_style} onChange={(v) => setBoards((b) => ({ ...b, verse: { ...b.verse, header_style: v } }))} />
              <StyleFields title="تنسيق الآية" value={boards.verse.text_style} onChange={(v) => setBoards((b) => ({ ...b, verse: { ...b.verse, text_style: v } }))} />
            </div>
          </details>
          <details className="rounded-xl border border-slate-200 p-3">
            <summary className="cursor-pointer font-bold text-[#684a2c]">بورد الإعلانات (تحت)</summary>
            <div className="mt-3 space-y-3">
              <div className="flex flex-wrap gap-2">
                <Field label="الهيدر">
                  <input className="w-full rounded-xl border border-slate-300 px-3 py-2" value={boards.ann.header} onChange={(e) => setBoards((b) => ({ ...b, ann: { ...b.ann, header: e.target.value } }))} />
                </Field>
                <Field label="أيقونة الهيدر">
                  <IconSelect value={boards.ann.headerIcon} onChange={(v) => setBoards((b) => ({ ...b, ann: { ...b.ann, headerIcon: v } }))} />
                </Field>
              </div>
              <StyleFields title="تنسيق الهيدر" value={boards.ann.header_style} onChange={(v) => setBoards((b) => ({ ...b, ann: { ...b.ann, header_style: v } }))} />
              <div className="space-y-2">
                <p className="text-sm font-bold text-[#684a2c]">الأسطر (من 1 لـ {MAX_ANN_LINES})</p>
                {boards.ann.lines.map((ln, i) => (
                  <div key={i} className="flex flex-wrap items-end gap-2 rounded-xl border border-slate-200 p-2">
                    <IconSelect value={ln.icon} onChange={(v) => setBoards((b) => ({ ...b, ann: { ...b.ann, lines: b.ann.lines.map((x, j) => (j === i ? { ...x, icon: v } : x)) } }))} />
                    <input
                      className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3 py-2"
                      value={ln.text}
                      onChange={(e) => setBoards((b) => ({ ...b, ann: { ...b.ann, lines: b.ann.lines.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)) } }))}
                    />
                    <button type="button" className="rounded-lg border border-red-300 px-2 py-1 text-sm text-red-700" onClick={() => setBoards((b) => ({ ...b, ann: { ...b.ann, lines: b.ann.lines.filter((_, j) => j !== i) } }))}>امسح</button>
                  </div>
                ))}
                {boards.ann.lines.length < MAX_ANN_LINES && (
                  <button type="button" className="rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold text-[#684a2c]" onClick={() => setBoards((b) => ({ ...b, ann: { ...b.ann, lines: [...b.ann.lines, { icon: '', text: '' }] } }))}>+ سطر جديد</button>
                )}
              </div>
              <StyleFields title="تنسيق الأسطر" value={boards.ann.line_style} onChange={(v) => setBoards((b) => ({ ...b, ann: { ...b.ann, line_style: v } }))} />
            </div>
          </details>
          <SaveRow onSave={() => save('boards')} saving={saving} message={savedWhere === 'boards' ? saved : ''} />
        </div>
      </SettingsGroup>
      </>)}

      <SettingsGroup title="آيات شاشة الدخول اليومية">
        <div className="space-y-3">
          <p className="text-sm text-slate-500">
            حمّل القالب، املا الآية والشاهد لكل يوم (التاريخ بالشكل YYYY-MM-DD)، وارفعه تاني. الآية بتتعرض على شاشة الدخول حسب تاريخ النهارده بتوقيت مصر.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1 text-sm text-slate-600">
              السنة
              <input
                type="number"
                className="w-24 rounded-lg border border-slate-300 px-2 py-1"
                value={templateYear}
                onChange={(e) => setTemplateYear(Number(e.target.value))}
              />
            </label>
            <button
              type="button"
              onClick={() => downloadVersesTemplate(templateYear)}
              disabled={!templateYear || templateYear < 2000}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-[#684a2c] hover:bg-slate-50 disabled:opacity-50"
            >
              تحميل القالب
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-[#684a2c] hover:bg-slate-50">
              رفع ملف الآيات
              <input
                type="file"
                accept=".xlsx,.xls,.csv"
                className="sr-only"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (!f) return;
                  try {
                    const r = parseVersesWorkbook(await f.arrayBuffer());
                    if (r.count === 0) {
                      setVerseMsg('مالقيتش آيات في الملف. اتأكد إن أسماء الأعمدة: التاريخ، الآية، الشاهد.');
                      return;
                    }
                    setEntryVerses(r.map);
                    setVerseMsg(
                      `اتقرا ${r.count} يوم${r.skipped ? ` (اتتجاهل ${r.skipped} صف ناقص أو تاريخه غلط)` : ''}. اضغط "احفظ الآيات" عشان تتحفظ.`
                    );
                  } catch {
                    setVerseMsg('الملف مش مقروء، جرّب تاني.');
                  }
                }}
              />
            </label>
            <span className="text-sm text-slate-600">
              {Object.keys(entryVerses).length} يوم محفوظ
            </span>
          </div>
          {(() => {
            const today = entryVerses[todayKeyCairo()];
            return (
              <p className="rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-700">
                آية النهارده: {today ? `«${today.text}» ${today.ref ? `(${today.ref})` : ''}` : 'مفيش آية لتاريخ النهارده'}
              </p>
            );
          })()}
          {verseMsg && <p className="text-sm text-slate-600">{verseMsg}</p>}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={savingVerses}
              onClick={async () => {
                setSavingVerses(true);
                setVerseMsg('');
                try {
                  const { error } = await supabase.from('church_settings').update({ entry_verses: entryVerses }).eq('id', 1);
                  if (error) throw error;
                  setVerseMsg('اتحفظت الآيات ✅');
                } catch (e) {
                  setVerseMsg(`ما اتحفظتش: ${e.message}`);
                } finally {
                  setSavingVerses(false);
                }
              }}
              className="rounded-xl bg-[#e9cfa3] px-4 py-2 text-sm font-bold text-[#3b2412] disabled:opacity-50"
            >
              {savingVerses ? '...' : 'احفظ الآيات'}
            </button>
            <button
              type="button"
              disabled={savingVerses || Object.keys(entryVerses).length === 0}
              onClick={async () => {
                if (!window.confirm('تمسح كل آيات شاشة الدخول؟')) return;
                setEntryVerses({});
                setSavingVerses(true);
                try {
                  const { error } = await supabase.from('church_settings').update({ entry_verses: {} }).eq('id', 1);
                  if (error) throw error;
                  setVerseMsg('اتمسحت كل الآيات ✅');
                } catch (e) {
                  setVerseMsg(`ما اتمسحتش: ${e.message}`);
                } finally {
                  setSavingVerses(false);
                }
              }}
              className="rounded-xl border border-red-300 px-4 py-2 text-sm font-bold text-red-700 disabled:opacity-50"
            >
              امسح الكل
            </button>
          </div>
        </div>
      </SettingsGroup>

</Group>
      )}

      <Group title="المحتوى">
      <SettingsGroup title="الآيات">
      <div className="space-y-3">
        <p className="text-sm text-slate-500">دي الآيات اللي بتتبدّل في شاشة "الترتيب" عند المخدوم والخادم والأدمن.</p>
        <ul className="max-h-80 divide-y divide-slate-100 overflow-y-auto overscroll-contain rounded-xl border border-slate-100 px-3">
          {verses.map((v) => (
            <li key={v.id} className="flex items-center justify-between gap-2 py-2">
              <span className="text-sm text-slate-700">
                «{v.text}»{v.reference ? ` — ${v.reference}` : ''}
              </span>
              <button onClick={() => deleteVerse(v.id)} className="shrink-0 text-sm font-semibold text-red-600">
                مسح
              </button>
            </li>
          ))}
          {verses.length === 0 && <p className="py-2 text-center text-sm text-slate-400">لسه مفيش آيات.</p>}
        </ul>
        <form onSubmit={addVerse} className="space-y-2 border-t border-slate-100 pt-3">
          <div className="flex gap-2">
            <input
              className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3 py-2"
              placeholder="وصف الآية (مثال: الرب راعيّ)"
              value={verseDesc}
              onChange={(e) => setVerseDesc(e.target.value)}
            />
            <button
              type="button"
              onClick={findVerse}
              disabled={findingVerse || !verseDesc.trim()}
              className="shrink-0 rounded-xl bg-violet-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
            >
              {findingVerse ? '...' : 'AI'}
            </button>
          </div>
          {verseErr && (
            <p className={`rounded-xl p-3 text-sm font-semibold ${verseErr.hint ? 'bg-amber-50 text-amber-800' : 'bg-red-50 text-red-600'}`}>
              {verseErr.text}
            </p>
          )}
          <input
            className="w-full rounded-xl border border-slate-300 px-3 py-2"
            placeholder="نص الآية"
            value={newVerseText}
            onChange={(e) => setNewVerseText(e.target.value)}
          />
          <input
            className="w-full rounded-xl border border-slate-300 px-3 py-2"
            placeholder="المرجع (مثال: فيلبي ٤:٤) — اختياري"
            value={newVerseRef}
            onChange={(e) => setNewVerseRef(e.target.value)}
          />
          <button disabled={savingVerse} className="w-full rounded-xl bg-brand-700 py-2 font-bold text-white disabled:opacity-50">
            {savingVerse ? '...' : '+ إضافة آية'}
          </button>
        </form>
      </div>
      </SettingsGroup>

      </Group>
    </div>
    </SettingsAccordion>
  );
}

// اختيار لوجو من الجهاز ورفعه على الـ bucket العام
// تجميع الإعدادات حسب الموضوع اللي بتتحكم فيه
function Group({ title, children }) {
  // الأقسام اللي جوه المجموعة أقسام فرعية، وبتتفتح واحد في المرة
  return (
    <SettingsGroup title={title}>
      <SettingsAccordion level="sub">{children}</SettingsAccordion>
    </SettingsGroup>
  );
}

// زرار حفظ جوه كل كارت، والرسالة بتظهر جنبه
function SaveRow({ onSave, saving, message }) {
  return (
    <div className="flex items-center justify-end gap-3 border-t border-[#f1e4c8] pt-3">
      {message && <span className="text-sm font-semibold text-emerald-600">{message}</span>}
      <button
        type="button"
        onClick={onSave}
        disabled={saving}
        className="rounded-xl bg-brand-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
      >
        {saving ? 'بيتحفظ...' : 'حفظ'}
      </button>
    </div>
  );
}

function LogoField({ label, url, onUploaded, onRemove, kind }) {
  const [busy, setBusy] = useState(false);
  const [localErr, setLocalErr] = useState('');

  async function pick(file) {
    setLocalErr('');
    setBusy(true);
    try {
      onUploaded(await uploadBrandLogo(kind, file));
    } catch (e) {
      setLocalErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      <div className="text-sm font-semibold text-slate-700">{label}</div>
      <div className="flex flex-wrap items-center gap-3">
        {url ? (
          <img src={url} alt="" className="h-16 w-16 rounded-full object-cover shadow" />
        ) : (
          <div className="grid h-16 w-16 place-items-center rounded-full bg-slate-100 text-xs text-slate-400">مفيش</div>
        )}
        <label className={`cursor-pointer rounded-xl bg-slate-200 px-4 py-2 text-sm font-semibold ${busy ? 'opacity-50' : ''}`}>
          {busy ? 'بيرفع...' : 'اختار صورة'}
          <input
            type="file"
            accept="image/*"
            className="hidden"
            disabled={busy}
            onChange={(e) => e.target.files[0] && pick(e.target.files[0])}
          />
        </label>
        {url && (
          <button type="button" onClick={onRemove} className="text-sm font-semibold text-red-600">شيل</button>
        )}
      </div>
      {localErr && <p className="text-sm font-semibold text-red-600">{localErr}</p>}
    </div>
  );
}

function Field({ label, children }) {
  return (
    <label className="block space-y-1 text-sm">
      <span className="font-semibold text-slate-600">{label}</span>
      {children}
    </label>
  );
}

// تنسيق نص: محاذاة ولون وخط وحجم (نسبة من الأصلي)
function StyleFields({ title, value, onChange }) {
  const v = { align: 'center', color: '#000000', font: 'Cairo', size: 100, ...value };
  return (
    <div className="flex flex-wrap items-end gap-2 rounded-xl bg-slate-50 p-2">
      <p className="w-full text-xs font-bold text-slate-600">{title}</p>
      <label className="flex flex-col text-xs text-slate-600">
        المحاذاة
        <select className="rounded-lg border border-slate-300 px-2 py-1 text-sm" value={v.align} onChange={(e) => onChange({ ...v, align: e.target.value })}>
          {ALIGN_CHOICES.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}
        </select>
      </label>
      <label className="flex flex-col text-xs text-slate-600">
        اللون
        <input type="color" className="h-9 w-14 rounded-lg border border-slate-300" value={v.color} onChange={(e) => onChange({ ...v, color: e.target.value })} />
      </label>
      <label className="flex flex-col text-xs text-slate-600">
        الخط
        <select className="rounded-lg border border-slate-300 px-2 py-1 text-sm" value={v.font} onChange={(e) => onChange({ ...v, font: e.target.value })}>
          {FONT_CHOICES.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
        </select>
      </label>
      <label className="flex flex-col text-xs text-slate-600">
        الحجم {v.size}%
        <input type="range" min={60} max={160} step={5} className="w-32" value={v.size} onChange={(e) => onChange({ ...v, size: Number(e.target.value) })} />
      </label>
    </div>
  );
}

// اختيار أيقونة (إيموجي)
function IconSelect({ value, onChange }) {
  return (
    <select className="rounded-xl border border-slate-300 px-2 py-2 text-sm" value={value ?? ''} onChange={(e) => onChange(e.target.value)}>
      {ICON_CHOICES.map((i) => <option key={i.value} value={i.value}>{i.label}</option>)}
    </select>
  );
}
