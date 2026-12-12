const prefix = `traco-studio:${self.registration.scope}:`;
const cacheName = `${prefix}v6`;
const shell = [
  'index.html', 'privacidade.html', 'style.css?v=11', 'studio.css?v=13', 'traco.svg',
  'manifest.webmanifest', 'traco-192.png', 'traco-512.png', 'traco-maskable.png',
  'handwriting.js?v=5', 'grid-detection.js?v=1', 'letter-variation.js?v=1',
  'math-layout.js?v=2', 'document-images.js?v=1', 'app.js?v=31', 'calibration.js?v=2', 'paper-library.js?v=1',
  'project-storage.js?v=1', 'studio.js?v=11', 'document-image-editor.js?v=1', 'math-editor.js?v=2', 'notebooks.js?v=2',
  'document-export.js?v=2', 'studio-backup.js?v=2', 'studio-install.js?v=1',
];
const scope = new URL(self.registration.scope);
const appURL = new URL('index.html', scope);
const known = new Set(shell.map(path => new URL(path, scope).href));

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    const requests = [...known].map(url => new Request(url, {cache: 'reload'}));
    await cache.addAll(requests);
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith(prefix) && name !== cacheName) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('message', event => {
  if (event.data === 'activate-studio-update') event.waitUntil(self.skipWaiting());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== scope.origin) return;
  const entry = request.mode === 'navigate' && [scope.pathname, appURL.pathname].includes(url.pathname)
    ? appURL.href : url.href;
  if (!known.has(entry)) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    return (await cache.match(entry)) ?? fetch(request);
  })());
});
