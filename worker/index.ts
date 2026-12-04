// Cloudflare Worker entry. The app itself is a static SPA in build/client that
// Workers static assets serves directly; this script only runs for /api/*
// (see `run_worker_first` in wrangler.jsonc). It is the place for small
// server-side endpoints later, such as a Strava upload.
//
// Keep browser-only code (Web Bluetooth, localStorage, app/*) out of this
// folder: it runs on the Workers runtime, not in the browser.

export default {
  async fetch(request) {
    const url = new URL(request.url);

    if (url.pathname === "/api/health") {
      return Response.json({ ok: true });
    }

    return Response.json({ error: "Not found" }, { status: 404 });
  },
} satisfies ExportedHandler<Env>;
