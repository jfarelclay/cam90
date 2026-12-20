// CAM-90 service worker: keeps a copy of the app on the device so it opens
// instantly and works offline. The publish workflow stamps __BUILD__ with the
// version, so every publish gets a fresh cache and old ones are cleared.
const VERSION = '__BUILD__';
const CACHE = 'cam90-' + VERSION;
const SCOPE = new URL('./', self.location).href;
const SHELL = ['./', 'icon.svg', 'manifest.webmanifest', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    // 'reload' skips the browser's own cache so we store this version, not an older copy
    await Promise.all(SHELL.map(p => fetch(new Request(new URL(p, SCOPE), { cache: 'reload' }))
      .then(r => r.ok && c.put(new URL(p, SCOPE).href, r)).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k.startsWith('cam90-') && k !== CACHE).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.pathname.endsWith('/version.json')) return;          // update checks always go to the network

  // The page itself: show the saved copy at once, refresh it in the background.
  // An update tap (…?v=new) waits for the network so the new version loads.
  if (req.mode === 'navigate' && url.href.startsWith(SCOPE)) {
    e.respondWith((async () => {
      const c = await caches.open(CACHE);
      const fresh = fetch(new Request(SCOPE, { cache: 'no-cache' }))
        .then(r => { if (r.ok) c.put(SCOPE, r.clone()); return r; })
        .catch(() => null);
      const saved = await c.match(SCOPE);
      if (url.searchParams.has('v') || !saved) return (await fresh) || saved || new Response('CAM-90 is offline and has not been saved yet.', { status: 503 });
      e.waitUntil(fresh);
      return saved;
    })());
    return;
  }

  // Icons, splash images and fonts: use the saved copy, save on first use.
  const cacheable = url.href.startsWith(SCOPE) || url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com';
  if (!cacheable) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    const hit = await c.match(req);
    if (hit) return hit;
    const r = await fetch(req);
    if (r.ok || r.type === 'opaque') c.put(req, r.clone());
    return r;
  })());
});
