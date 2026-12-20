import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabase.js';

// جرس إشعارات المخدوم، في الهيدر.
// فتح القايمة: العداد بيصفر، والإشعارات بتظهر في شاشة منزلقة.
// قفل القايمة: الإشعارات اللي اتعرضت بتتمسح.

const VAPID_PUBLIC_KEY = import.meta.env.VITE_VAPID_PUBLIC_KEY || '';

function urlBase64ToUint8Array(base64) {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const b64 = (base64 + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(b64);
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

const timeLabel = (iso) =>
  new Date(iso).toLocaleString('ar-EG', {
    timeZone: 'Africa/Cairo',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });

export default function KidBell({ code }) {
  const [items, setItems] = useState([]);    // اللي لسه ما اتفتحش (العداد)
  const [shown, setShown] = useState([]);    // اللي اتعرض في القايمة المفتوحة
  const [open, setOpen] = useState(false);
  const [pushState, setPushState] = useState('idle'); // idle | busy | on | off | unsupported
  const [msg, setMsg] = useState('');
  const shownIds = useRef(new Set());

  const load = useCallback(async () => {
    try {
      const { data, error } = await supabase.rpc('kid_notifications_list', { p_code: code });
      if (error) throw error;
      if (data?.found) {
        // الإشعارات اللي معروضة دلوقتي مش بنحسبها في العداد
        setItems((data.items ?? []).filter((n) => !shownIds.current.has(n.id)));
      }
    } catch {
      /* الجرس مش بيوقّف الصفحة لو فشل */
    }
  }, [code]);

  useEffect(() => {
    load();
    const t = setInterval(load, 60000);
    const onVis = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [load]);

  useEffect(() => {
    const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && !!VAPID_PUBLIC_KEY;
    if (!supported) { setPushState('unsupported'); return; }
    navigator.serviceWorker.ready
      .then((reg) => reg.pushManager.getSubscription())
      .then((sub) => setPushState(sub && Notification.permission === 'granted' ? 'on' : 'off'))
      .catch(() => setPushState('unsupported'));
  }, []);

  function openList() {
    shownIds.current = new Set(items.map((n) => n.id));
    setShown(items);
    setItems([]);
    setOpen(true);
  }

  async function closeList() {
    setOpen(false);
    const ids = [...shownIds.current];
    shownIds.current = new Set();
    setShown([]);
    await Promise.all(ids.map((id) => supabase.rpc('kid_notification_dismiss', { p_code: code, p_id: id }).catch(() => null)));
    load();
  }

  async function enablePush() {
    setMsg('');
    setPushState('busy');
    try {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') {
        setPushState('off');
        setMsg('لازم تسمح بالإشعارات من إعدادات المتصفح عشان توصلك.');
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
      });
      const j = sub.toJSON();
      const { data, error } = await supabase.rpc('kid_push_subscribe', {
        p_code: code,
        p_endpoint: j.endpoint,
        p_p256dh: j.keys?.p256dh,
        p_auth: j.keys?.auth,
      });
      if (error || !data?.ok) throw error || new Error('subscribe failed');
      setPushState('on');
      setMsg('تمام، هيوصلك إشعار على الموبايل.');
    } catch {
      setPushState('off');
      setMsg('ما قدرناش نفعّل الإشعار على الجهاز ده. على الآيفون لازم تضيف الموقع للشاشة الرئيسية الأول.');
    }
  }

  const count = items.length;

  return (
    <>
      <button
        type="button"
        onClick={openList}
        aria-label="الإشعارات"
        className="relative grid h-8 w-8 place-items-center rounded-full border border-[#e9cfa3]/70 bg-[#fff8e4]/10 text-base text-white shadow"
      >
        🔔
        {count > 0 && (
          <span className="absolute -right-1 -top-1 grid h-5 min-w-[20px] place-items-center rounded-full bg-red-600 px-1 text-[11px] font-extrabold text-white">
            {count}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-end bg-black/40" onClick={closeList}>
          <div
            className="max-h-[70dvh] w-full overflow-y-auto rounded-t-3xl bg-white p-5 text-[#1d2f52] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-label="الإشعارات"
          >
            <div className="mb-3 flex items-center justify-between">
              <h3 className="font-extrabold">الإشعارات</h3>
              <button type="button" onClick={closeList} className="rounded-lg bg-slate-100 px-3 py-1 text-sm font-bold text-slate-700">
                إغلاق
              </button>
            </div>

            {shown.length === 0 ? (
              <p className="py-6 text-center text-sm text-slate-500">مفيش إشعارات جديدة.</p>
            ) : (
              <ul className="space-y-2">
                {shown.map((n) => (
                  <li key={n.id} className="rounded-xl bg-[#fff8e4] p-3 ring-1 ring-[#e9cfa3]">
                    <p className="text-sm font-bold">{n.message}</p>
                    <span className="text-[11px] text-slate-500">{timeLabel(n.created_at)}</span>
                  </li>
                ))}
              </ul>
            )}

            {pushState === 'off' && (
              <button type="button" onClick={enablePush} className="mt-4 w-full rounded-xl bg-[#1d2f52] py-2.5 text-sm font-bold text-white">
                فعّل الإشعار على الموبايل
              </button>
            )}
            {msg && <p className="mt-2 text-xs font-semibold text-[#1d2f52]">{msg}</p>}
          </div>
        </div>
      )}
    </>
  );
}
