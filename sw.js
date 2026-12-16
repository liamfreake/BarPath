// Keeps the app working with no signal. The page itself is asked for first, so a new version shows the next time you open
// the app; the saved copy is used only when there is no connection or the reply is slow.
const CACHE = 'liftlog-4b1de1e37c';
const FILES = ['./', 'index.html', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, {cache: 'reload'})))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('liftlog-') && n !== CACHE).map(n => caches.delete(n)))).then(() => self.clients.claim())));
const saved = r => caches.match(r, {ignoreSearch: true}).then(hit => hit || caches.match('index.html'));
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET' || new URL(r.url).origin !== location.origin) return;
  if (r.mode === 'navigate'){
    const net = fetch(r, {cache: 'no-cache'}).then(res => {
      if (res.ok){ try { const a = res.clone(), b = res.clone(); caches.open(CACHE).then(c => { c.put(r, a); c.put('index.html', b); }); } catch (x) {} }
      return res;
    });
    const slow = new Promise(done => setTimeout(done, 4000)).then(() => saved(r)).then(hit => hit || net);
    e.respondWith(Promise.race([net, slow]).catch(() => saved(r)));
    return;
  }
  e.respondWith(caches.match(r, {ignoreSearch: true}).then(hit => hit || fetch(r)));
});
