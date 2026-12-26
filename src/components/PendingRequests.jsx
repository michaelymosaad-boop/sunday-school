import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { signPhotoUrls } from '../lib/photos.js';

// طلبات الخدام اللي مستنية موافقة الأدمن (مخدومين، تعديل، فروق نقط، فعاليات)
const EVENT_ACTION_LABEL = { add: 'إضافة فعالية', edit: 'تعديل فعالية', delete: 'حذف فعالية' };
const BTN = 'rounded-lg bg-[#684a2c] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50';
const BTN2 = 'rounded-lg border border-[#cfa878] bg-white px-4 py-2 text-sm font-semibold text-[#684a2c] disabled:opacity-50';

export default function PendingRequests() {
  const [items, setItems] = useState(null);
  const [classes, setClasses] = useState([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  async function load() {
    const [rq, cl] = await Promise.all([
      supabase
        .from('requests')
        .select('id,kind,payload,created_at,requested_by')
        .in('kind', ['add_kid', 'edit_kid', 'adjust_points', 'event_change', 'past_scan', 'kid_photo', 'kid_phone'])
        .eq('status', 'pending')
        .order('created_at'),
      supabase.from('classes').select('id,name'),
    ]);
    if (rq.error) return setErr(rq.error.message);
    setClasses(cl.data ?? []);
    const reqs = rq.data ?? [];
    const ids = [...new Set(reqs.map((r) => r.requested_by))];
    const names = {};
    if (ids.length) {
      const { data: profs } = await supabase.from('profiles').select('id,display_name').in('id', ids);
      (profs ?? []).forEach((p) => { names[p.id] = p.display_name; });
    }
    // طلبات المخدوم نفسه (من غير حساب) مالهاش requested_by
    const photoUrls = reqs.filter((r) => r.kind === 'kid_photo').map((r) => r.payload.url);
    const signed = photoUrls.length ? await signPhotoUrls(photoUrls) : {};
    setItems(reqs.map((r) => ({
      ...r,
      by: r.requested_by ? (names[r.requested_by] ?? 'خادم') : 'المخدوم نفسه',
      photo: r.kind === 'kid_photo' ? signed[r.payload.url] ?? null : null,
    })));
  }

  useEffect(() => {
    load();
  }, []);

  const className = (id) => classes.find((c) => c.id === id)?.name ?? '';

  async function decide(r, approve) {
    setBusy(true); setErr(''); setMsg('');
    try {
      const { error } = await supabase.rpc('decide_request', { p_id: r.id, p_approve: approve });
      if (error) throw error;
      const who = r.kind === 'adjust_points'
        ? `${(r.payload.kid_ids ?? []).length} مخدوم`
        : r.kind === 'event_change'
          ? (r.payload.data?.name ?? 'فعالية')
          : r.kind === 'past_scan'
            ? (r.payload.kid_name ?? 'مخدوم')
            : r.payload.full_name ?? r.payload.kid_name ?? className(Number(r.payload.class_id)) ?? 'مخدوم';
      const what = r.kind === 'kid_photo' ? 'الصورة' : r.kind === 'kid_phone' ? 'الرقم' : r.kind === 'edit_kid' ? 'التعديل' : r.kind === 'adjust_points' ? 'الفروق' : r.kind === 'event_change' ? 'تغيير الفعالية' : r.kind === 'past_scan' ? 'الحضور المتأخر' : 'الإضافة';
      setMsg(approve ? `تمت موافقة ${what} لـ ${who}` : `اترفض ${what} لـ ${who}`);
      await load();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  if (!items) return null;
  if (items.length === 0 && !msg && !err) return null;

  return (
    <section className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-4">
      <h2 className="text-lg font-black text-[#1d2f52]">طلبات من الخدام ({items.length})</h2>
      {msg && <p className="text-sm font-semibold text-emerald-700">{msg}</p>}
      {err && <p role="alert" className="text-sm font-semibold text-red-600">{err}</p>}
      <ul className="divide-y divide-amber-200">
        {items.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <div className="min-w-0 text-sm">
              <div className="font-semibold text-[#1d2f52]">
                {r.kind === 'adjust_points' ? '🎁 فروق نقط: '
                  : r.kind === 'edit_kid' ? '✏️ تعديل: '
                  : r.kind === 'event_change' ? `📅 ${EVENT_ACTION_LABEL[r.payload.action] ?? 'فعالية'}: `
                  : r.kind === 'past_scan' ? '🕓 حضور متأخر: '
                  : r.kind === 'kid_photo' ? '📷 صورة: '
                  : r.kind === 'kid_phone' ? '📞 رقم: '
                  : '➕ إضافة: '}
                {r.kind === 'adjust_points'
                  ? `${(r.payload.kid_ids ?? []).length} مخدوم · ${r.payload.points} نقط · ${r.payload.service_date}`
                  : r.kind === 'event_change'
                    ? (r.payload.data?.name ?? 'فعالية')
                    : r.kind === 'past_scan'
                      ? `${r.payload.kid_name ?? 'مخدوم'} · ${r.payload.event_name ?? 'فعالية'} · ${r.payload.service_date}`
                      : r.kind === 'kid_photo' || r.kind === 'kid_phone'
                        ? `${r.payload.kid_name ?? 'مخدوم'}${r.kind === 'kid_phone' ? ` · ${r.payload.phone}` : ''}`
                        : r.payload.full_name ?? 'مخدوم'}
              </div>
              <div className="text-xs text-[#806039]">
                {r.payload.class_id ? `${className(Number(r.payload.class_id))} · ` : ''}طلبها: {r.by}
              </div>
            </div>
            {r.photo && <img src={r.photo} alt="" className="h-12 w-12 rounded-full object-cover ring-2 ring-amber-300" />}
            <div className="flex gap-2">
              <button onClick={() => decide(r, true)} disabled={busy} className={BTN}>موافقة</button>
              <button onClick={() => decide(r, false)} disabled={busy} className={BTN2}>رفض</button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
