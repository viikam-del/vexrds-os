// Minimal safe service worker for Company OS PWA installability.
// Does not cache authenticated HTML or API responses so RBAC & live data remain strict.
self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", () => {
  // Network pass-through by default; offline drafts are synced via localStorage client_sync_id queue.
});
