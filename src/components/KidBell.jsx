import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase.js';

// جرس إشعارات المخدوم. المخدوم بيدخل بكود الكارت، فالإشعارات بتتجاب بالكود.
// "قرأت" بتمسح الإشعار. زرار التفعيل بيسجّل الموبايل للـ Push (لو المتصفح بيدعمه).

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
  const [items, setItems] = useState([]);
  const [open, setOpen] = useState(false);
  const [pushState, setPushState] = useState('idle'); // idle | busy | on | off | unsupported
  const [msg, setMsg] = useState('');

  const load = useCallback(async () => {
    try {
      const { data, error } = await supabase.rpc('kid_notifications_list', { p_code: code });
      if (error) throw error;
      if (data?.found) setItems(data.items ?? []);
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

  async function dismiss(id) {
    setItems((list) => list.filter((n) => n.id !== id));
    try {
      await supabase.rpc('kid_notification_dismiss', { p_code: code, p_id: id });
    } catch {
      load();
    }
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
    <div className="relative">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-label="الإشعارات"
          className="relative grid h-11 w-11 place-items-center rounded-full bg-[#fff8e4] text-xl shadow ring-1 ring-[#e9cfa3]"
        >
          🔔
          {count > 0 && (
            <span className="absolute -right-1 -top-1 grid h-5 min-w-[20px] place-items-center rounded-full bg-red-600 px-1 text-[11px] font-extrabold text-white">
              {count}
            </span>
          )}
        </button>
        {pushState === 'off' && (
          <button type="button" onClick={enablePush} className="rounded-full bg-[#1d2f52] px-3 py-2 text-xs font-bold text-white">
            فعّل الإشعار على الموبايل
          </button>
        )}
      </div>

      {msg && <p className="mt-2 text-xs font-semibold text-[#1d2f52]">{msg}</p>}

      {open && (
        <div className="mt-3 rounded-2xl border border-[#e9cfa3] bg-white p-3 shadow-xl">
          <h3 className="mb-2 font-extrabold text-[#1d2f52]">الإشعارات</h3>
          {count === 0 ? (
            <p className="text-sm text-slate-500">مفيش إشعارات جديدة.</p>
          ) : (
            <ul className="max-h-72 space-y-2 overflow-y-auto">
              {items.map((n) => (
                <li key={n.id} className="rounded-xl bg-[#fff8e4] p-3 ring-1 ring-[#e9cfa3]">
                  <p className="text-sm font-bold text-[#1d2f52]">{n.message}</p>
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-500">{timeLabel(n.created_at)}</span>
                    <button
                      type="button"
                      onClick={() => dismiss(n.id)}
                      className="rounded-lg bg-[#1d2f52] px-3 py-1.5 text-xs font-bold text-white"
                    >
                      قرأت
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
