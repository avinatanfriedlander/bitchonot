// מאפשר התקנה למסך הבית. קודם רשת, ורק אם אין רשת – הגרסה השמורה של קבצי האתר.
const CACHE = 'bitchonot-v2';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  // no-cache: תמיד שואלים את השרת אם יש גרסה חדשה, כדי שטלפון לא יתקע על עיצוב ישן.
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then((res) => {
    const copy = res.clone();
    caches.open(CACHE).then((c) => c.put(e.request, copy));
    return res;
  }).catch(() => caches.match(e.request)));
});
