// Belt's service worker. It caches nothing and handles no requests: Belt always loads fresh from the web.
// It exists only so phones and computers offer "Add to home screen" / "Install".
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
