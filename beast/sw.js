/* Service worker de The Golden Beast : installation iPhone/Android et mode hors ligne. */
importScripts('./sw-icons.js');
const CACHE = 'blackbeast-v2.3.1';
const SHELL = [
  '/mobile/',
  '/mobile/index.html',
  '/mobile/css/app.css',
  '/mobile/js/app.js',
  '/mobile/js/data.js',
  '/mobile/js/engine.js',
  '/mobile/js/french.js',
  '/mobile/js/icons.js',
  '/mobile/js/annotate.js',
  '/mobile/js/sounds.js',
  '/mobile/sw-icons.js',
  '/mobile/assets/youssef_avatar.png',
  '/mobile/travail.html',
  '/mobile/travail_live.json',
  '/mobile/manifest.webmanifest',
  '/mobile/assets/icon-192.png',
  '/mobile/assets/icon-512.png',
  '/mobile/version.json'
].concat(ICON_SHELL);

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;
  // Les états serveur (maintenance, version, santé) ne doivent jamais être
  // servis depuis le cache : ils changent sans changement d'asset.
  if (url.pathname.startsWith('/api/') || url.pathname === '/health') return;
  // Images de cartes : cache d'abord (économie de forfait 4G). Une fois
  // téléchargées, elles sont intégrées à l'application et ne se rechargent plus.
  if (url.pathname.startsWith('/mobile/assets/cards/')) {
    event.respondWith(
      caches.open(CACHE).then(async cache => {
        const hit = await cache.match(event.request);
        if (hit) return hit;
        const response = await fetch(event.request);
        if (response && response.status === 200) cache.put(event.request, response.clone());
        return response;
      }).catch(() => caches.match(event.request))
    );
    return;
  }
  // Réseau prioritaire pour TOUT le reste : aucun écran ni fichier périmé ne doit
  // rester affiché sur le téléphone ou le PC. Le cache sert uniquement hors ligne.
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
