// Three readings of the same cross-origin response, so we can compare them:
//   1. what the SW itself sees (headers + its own resource timing)
//   2. a navigation answered with the cross-origin response verbatim  (document ends up
//      cross-origin -> unreadable from the opener, but its timing may still be recorded)
//   3. a navigation answered with the SAME bytes re-wrapped in a same-origin Response,
//      so the opener CAN read the resulting document's PerformanceNavigationTiming --
//      which for a SW-handled navigation is derived from the SW's own fetch.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

const st = (e) => {
  try {
    const a = e && e.serverTiming;
    return a && a.length ? a.map((x) => x.name + "=" + x.description) : null;
  } catch (err) { return "err:" + err; }
};

async function tell(m) {
  for (const c of await self.clients.matchAll({ includeUncontrolled: true, type: "window" })) c.postMessage(m);
}

self.addEventListener("message", async (ev) => {
  const t = ev.data && ev.data.probe;
  if (!t) return;
  const rep = { probe: t };
  try {
    const r = await fetch(t, { credentials: "include", mode: "cors" });
    rep.status = r.status;
    rep.type = r.type;
    rep.stHeader = r.headers.get("server-timing");
    rep.hdr = [...r.headers.entries()].map((a) => a.join(": "));
    await new Promise((x) => setTimeout(x, 500));
    rep.swTiming = self.performance.getEntriesByName(t).map(st);
  } catch (e) { rep.err = String(e); }
  await tell(rep);
});

self.addEventListener("fetch", (event) => {
  const u = new URL(event.request.url);
  if (!u.pathname.endsWith("/nav-probe")) return;
  const t = u.searchParams.get("t");
  const wrap = u.searchParams.get("w") === "1";
  event.respondWith((async () => {
    try {
      const r = await fetch(t, { credentials: "include", mode: "cors" });
      await tell({ nav: t, wrap, status: r.status, stHeader: r.headers.get("server-timing"),
                   swTiming: self.performance.getEntriesByName(t).map(st) });
      if (!wrap) return r;
      const body = await r.text();
      return new Response("<!doctype html><pre>" + body.replace(/</g, "&lt;") + "</pre>",
                          { status: 200, headers: { "content-type": "text/html; charset=utf-8" } });
    } catch (e) {
      await tell({ nav: t, wrap, err: String(e) });
      return new Response("<!doctype html>err", { headers: { "content-type": "text/html" } });
    }
  })());
});
