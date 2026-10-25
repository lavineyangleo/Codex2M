/** Cache public installation assets only. Chats, credentials, APIs and files stay on the network. */
export const serviceWorkerSource = String.raw`
const CACHE = 'codexbridge-public-v2';
const OFFLINE = '/pwa/offline-v2.html';
const PUBLIC = [OFFLINE, '/pwa/icon-192-v2.png', '/pwa/icon-512-v2.png', '/pwa/icon-maskable-v2.png', '/pwa/codex2m-logo-v2.png'];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(PUBLIC)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('codexbridge-public-') && key !== CACHE).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(async () => {
      const offline = await caches.match(OFFLINE);
      return offline || new Response('暂时无法连接电脑，请检查网络和所选隧道后重试。', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }));
  }
});
`;
