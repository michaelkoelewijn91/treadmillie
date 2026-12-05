// Cloudflare Worker entry. The app itself is a static SPA in build/client that
// Workers static assets serves directly; this script only runs for /api/*
// (see `run_worker_first` in wrangler.jsonc). It is the place for small
// server-side endpoints, such as the route builder's /api/route.
//
// Keep browser-only code (Web Bluetooth, localStorage, app/*) out of this
// folder: it runs on the Workers runtime, not in the browser.

import { climbRoute } from "./climb";
import { generateRoute, RouteError } from "./route";
import { handleStrava, type StravaSecrets } from "./strava";

/** Secrets: `wrangler secret put ORS_API_KEY` (and .dev.vars locally); Strava's are in strava.ts. */
type Secrets = { ORS_API_KEY?: string } & StravaSecrets;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/health") {
      return Response.json({ ok: true });
    }

    if (url.pathname === "/api/route" || url.pathname === "/api/climb") {
      if (request.method !== "POST") return Response.json({ error: "Use POST" }, { status: 405 });
      const key = (env as Env & Secrets).ORS_API_KEY;
      if (!key) {
        return Response.json(
          { error: "Routing isn't set up yet: the server has no ORS_API_KEY." },
          { status: 503 },
        );
      }
      let body: unknown;
      try {
        body = await request.json();
      } catch {
        return Response.json({ error: "Send JSON" }, { status: 400 });
      }
      try {
        return Response.json(
          url.pathname === "/api/climb" ? await climbRoute(body, key) : await generateRoute(body, key),
        );
      } catch (err) {
        if (err instanceof RouteError) return Response.json({ error: err.message }, { status: err.status });
        console.error(err);
        const detail = err instanceof Error ? err.message : String(err);
        return Response.json({ error: `Couldn't make a route (${detail}). Try again in a moment.` }, { status: 502 });
      }
    }

    const strava = await handleStrava(request, env as Env & Secrets);
    if (strava) return strava;

    return Response.json({ error: "Not found" }, { status: 404 });
  },
} satisfies ExportedHandler<Env>;
