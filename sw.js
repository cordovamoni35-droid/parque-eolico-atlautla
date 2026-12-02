/* Service worker mínimo: red primero, caché como respaldo. No guarda mosaicos del mapa base. */
const CACHE = 'atlautla-v1.0.7';
const LOCALES = ['./', 'index.html', 'css/styles.css', 'js/datos.js', 'js/modelo.js', 'js/mapa2d.js', 'js/vista3d.js', 'js/app.js', 'manifest.json', 'icon-192.png', 'icon-512.png',
  'img/portada.jpg', 'img/teporingo.jpg', 'img/torre-medicion.jpg', 'img/impacto.jpg', 'img/modelo.jpg', 'img/datos.jpg', 'img/antes-despues.jpg',
  'video/parque-eolico.mp4', 'video/turbina.mp4',
  'data/wind_grid_11x11.csv', 'data/wind_grid_11x11.json', 'data/area.geojson', 'data/era5_2023-01-01.csv'];
const CDN = ['leaflet@1.9.4/dist/leaflet.css', 'leaflet@1.9.4/dist/leaflet.js', 'chart.js@4.4.1/dist/chart.umd.js', 'three@0.128.0/build/three.min.js', 'three@0.128.0/examples/js/controls/OrbitControls.js']
  .map(r => 'https://cdn.jsdelivr.net/npm/' + r);
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(async c => { await c.addAll(LOCALES); await Promise.allSettled(CDN.map(u => c.add(u))); }).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n !== CACHE).map(n => caches.delete(n)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || e.request.url.includes('server.arcgisonline.com')) return;
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok) { const copia = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copia)); }
    return r;
  }).catch(() => caches.match(e.request).then(r => r || Response.error())));
});
