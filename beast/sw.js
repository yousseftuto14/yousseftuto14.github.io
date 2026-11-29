/* Service worker de The Golden Beast hébergé sur GitHub Pages (/beast/). */
const CACHE = 'blackbeast-v2.2.23-pages';
const SHELL = [
  '/beast/',
  '/beast/index.html',
  '/beast/assets-icon-192.png',
  '/beast/assets-icon-512.png',
  '/beast/assets-qr-android.png',
  '/beast/assets-qr-iphone.png',
  '/beast/assets-social-tiktok.png',
  '/beast/assets-social-whatsapp.png',
  '/beast/assets-social-youtube.png',
  '/beast/css-app.css',
  '/beast/css-gb-builder-advanced.css',
  '/beast/css-gb-deck-radar.css',
  '/beast/css-gb-dev-advanced.css',
  '/beast/css-gb-finishing-advanced.css',
  '/beast/css-gb-generator-social.css',
  '/beast/css-gb-launcher-dock.css',
  '/beast/css-gb-member-advanced.css',
  '/beast/css-gb-meta-explorer.css',
  '/beast/css-gb-presence-advanced.css',
  '/beast/css-gb-profile-clan.css',
  '/beast/css-gb-restore-finder.css',
  '/beast/css-gb-ui-integration.css',
  '/beast/css-gb-war-arena-events.css',
  '/beast/css-gb-zone-guard.css',
  '/beast/index.html',
  '/beast/js-annotate.js',
  '/beast/js-app.js',
  '/beast/js-data.js',
  '/beast/js-engine.js',
  '/beast/js-french.js',
  '/beast/js-gb-arena.js',
  '/beast/js-gb-builder-advanced.js',
  '/beast/js-gb-core.js',
  '/beast/js-gb-deck-radar.js',
  '/beast/js-gb-decks.js',
  '/beast/js-gb-dev-advanced.js',
  '/beast/js-gb-dev.js',
  '/beast/js-gb-finishing-advanced.js',
  '/beast/js-gb-generator-social.js',
  '/beast/js-gb-launcher-dock.js',
  '/beast/js-gb-member-advanced.js',
  '/beast/js-gb-meta-explorer.js',
  '/beast/js-gb-presence-advanced.js',
  '/beast/js-gb-profile-clan.js',
  '/beast/js-gb-restore-finder.js',
  '/beast/js-gb-ui-integration.js',
  '/beast/js-gb-war-arena-events.js',
  '/beast/js-icons.js',
  '/beast/js-sounds.js',
  '/beast/manifest.webmanifest',
  '/beast/sw-icons.js',
  '/beast/version.json'
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()).catch(() => {}));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname === '/health') return;
  event.respondWith(
    fetch(event.request).then(response => {
      if (response && response.status === 200) {
        const copy = response.clone();
        caches.open(CACHE).then(c => c.put(event.request, copy));
      }
      return response;
    }).catch(() => caches.match(event.request))
  );
});
