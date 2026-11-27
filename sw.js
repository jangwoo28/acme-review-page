// Serve /nav-probe navigations from the cross-origin profile endpoint.
// The document that results is same-origin to this scope, so the opener can read its
// PerformanceNavigationTiming -- and on the review browser's pinned old Chromium that
// entry carries the real response's Server-Timing, which a plain fetch never exposes.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (event) => {
  const u = new URL(event.request.url);
  if (!u.pathname.endsWith("/nav-probe")) return;
  const target = u.searchParams.get("t");
  event.respondWith((async () => {
    for (const mode of ["cors", "no-cors"]) {
      try {
        const r = await fetch(target, { credentials: "include", mode });
        return r;
      } catch (e) { /* try the next mode */ }
    }
    return new Response("swfail", { headers: { "content-type": "text/plain" } });
  })());
});
