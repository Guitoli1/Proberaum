// Hält die App auf dem Gerät bereit, damit sie im Proberaum ohne Internet läuft
const V = 'proberaum-5', TEILE = ['./', 'index.html', 'app.css', 'app.js', 'audio.js', 'takt.js', 'blatt.js', 'vorlauf.js', 'klein.js', 'mp3-encoder.js', 'mp3.wasm', 'lager.js', 'engine.js', 'stretch-wasm.js', 'fonts/marker.woff2', 'fonts/barlow-500.woff2', 'fonts/barlow-700.woff2', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'Anleitung.pdf'];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(TEILE.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('proberaum-') && x !== V).map(x => caches.delete(x)))).then(() => self.clients.claim())));
// erst das Netz (damit Verbesserungen ankommen), nach 2,5 Sekunden oder ohne Netz die gespeicherte Fassung
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const c = await caches.open(V), alt = await c.match(e.request, { ignoreSearch: true }), netz = fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; });
    if (!alt) return netz; netz.catch(() => {}); return Promise.race([netz.catch(() => alt), new Promise(ok => setTimeout(() => ok(alt), 2500))]);
  })());
});
