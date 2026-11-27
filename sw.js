// The SW performs the cross-origin fetch itself and reports back everything it can see:
// its own resource-timing entry (serverTiming is the interesting part) and the response
// headers.  Reading the timing here avoids the cross-origin document problem that makes
// the SW-served navigation unreadable from the opener.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

const st = (e) => {
  try {
    const a = e && e.serverTiming;
    return a && a.length ? a.map((x) => x.name + "=" + x.description) : null;
  } catch (err) { return "err:" + err; }
};

async function tell(msg) {
  const cs = await self.clients.matchAll({ includeUncontrolled: true, type: "window" });
  for (const c of cs) c.postMessage(msg);
}

self.addEventListener("message", async (event) => {
  const target = event.data && event.data.probe;
  if (!target) return;
  const report = { target, modes: {} };
  for (const mode of ["cors", "no-cors"]) {
    try {
      const r = await fetch(target, { credentials: "include", mode });
      report.modes[mode] = {
        status: r.status, type: r.type,
        hdr: [...r.headers.entries()].map((a) => a.join(": ")),
        stHeader: r.headers.get("server-timing"),
      };
      try { report.modes[mode].body = (await r.clone().text()).slice(0, 150); } catch (e) {}
    } catch (e) { report.modes[mode] = { err: String(e) }; }
    await new Promise((r) => setTimeout(r, 400));
    const ents = self.performance.getEntriesByName(target).map((e) => ({ it: e.initiatorType, st: st(e) }));
    report.modes[mode].timing = ents;
  }
  report.allTiming = self.performance.getEntries()
    .map((e) => ({ n: String(e.name).slice(-70), st: st(e) }))
    .filter((x) => x.st);
  await tell(report);
});

self.addEventListener("fetch", (event) => {
  const u = new URL(event.request.url);
  if (!u.pathname.endsWith("/nav-probe")) return;
  const target = u.searchParams.get("t");
  event.respondWith((async () => {
    let out = { navProbe: target };
    try {
      const r = await fetch(target, { credentials: "include", mode: "cors" });
      out.status = r.status;
      out.stHeader = r.headers.get("server-timing");
      await new Promise((x) => setTimeout(x, 400));
      out.timing = self.performance.getEntriesByName(target).map((e) => st(e));
      await tell(out);
      return new Response("<!doctype html>ok", { headers: { "content-type": "text/html" } });
    } catch (e) {
      out.err = String(e);
      await tell(out);
      return new Response("<!doctype html>err", { headers: { "content-type": "text/html" } });
    }
  })());
});
