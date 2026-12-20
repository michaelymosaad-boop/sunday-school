// service worker: بيخلي التطبيق يفتح من غير نت.
// - الصفحة الرئيسية: من النت الأول، ولو مفيش نت نرجع للنسخة المحفوظة.
// - ملفات الكود والأيقونات والصور: من الكاش الأول (أسرع، وأسماؤها بتتغير مع كل نسخة).
// - أي طلب لـ Supabase (أو أي موقع تاني) مش بيتكاش أبداً: البيانات دايماً من السيرفر، والكاش بتاعها في التطبيق نفسه.
const CACHE = 'ssc-shell-v2';
const SHELL = ['/', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function putCopy(request, response) {
  if (response && response.ok) {
    const copy = response.clone();
    caches.open(CACHE).then((c) => c.put(request, copy));
  }
  return response;
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // Supabase وغيره: مش بنتدخل فيه

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).then((res) => putCopy('/', res)).catch(() => caches.match('/'))
    );
    return;
  }

  if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/icons/') || url.pathname.startsWith('/entry/')) {
    event.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => putCopy(req, res)))
    );
  }
});

// ——— إشعارات الـ Push للمخدوم ———
self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { body: event.data?.text() }; }
  const title = data.title || 'أبطال مدارس الأحد';
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || '',
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      tag: data.tag || 'ssc-notif',
      dir: 'rtl',
      lang: 'ar',
      data: { url: data.url || '/' },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = event.notification.data?.url || '/';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if ('focus' in c) return c.focus();
      }
      return self.clients.openWindow(url);
    })
  );
});
