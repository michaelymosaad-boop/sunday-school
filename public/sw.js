// service worker بسيط: بيخلّي التطبيق قابل للتثبيت، من غير أي كاش.
// كل طلب بيروح للشبكة مباشرة، فالبيانات والنسخ الجديدة دايماً طازة.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (event) => {
  event.respondWith(fetch(event.request));
});
