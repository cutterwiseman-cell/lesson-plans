const CACHE = 'lesson-plans-v2';
const SHELL = ['./', 'index.html', 'styles.css', 'app.js', 'culture-default.js', 'vendor/jszip.min.js', 'vendor/supabase.min.js', 'manifest.webmanifest', 'icon.svg', 'icon-180.png', 'icon-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
// Fresh copy when the connection is good; the saved copy when offline or the connection stalls.
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  const fresh = fetch(req.url, { cache: 'no-cache' }).then(async res => { if (res.ok) await (await caches.open(CACHE)).put(req, res.clone()); return res; });
  const saved = () => caches.match(req, { ignoreSearch: true }).then(r => r || (req.mode === 'navigate' ? caches.match('index.html') : undefined));
  e.waitUntil(fresh.catch(() => {}));
  e.respondWith(new Promise((resolve, reject) => {
    const t = setTimeout(() => saved().then(r => { if (r) resolve(r); }), 3000);
    fresh.then(r => { clearTimeout(t); resolve(r); }, err => { clearTimeout(t); saved().then(r => r ? resolve(r) : reject(err)); });
  }));
});
