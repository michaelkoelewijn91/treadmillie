# Trailrunner 🏃

Run GPX routes on your treadmill. The app connects to an FTMS treadmill (built for the Cardiostrong IT70) over Web Bluetooth, follows the route's slope and sets the incline for you, like Kinomap does. A Garmin watch in Virtual Run mode (RSC + heart rate) can be used as the distance source.

Built with React Router 8 (SPA mode), React 19, Tailwind CSS 4 and TypeScript, and hosted on Cloudflare Workers.

## Getting started

```bash
pnpm install
pnpm dev        # http://localhost:5173
pnpm typecheck
pnpm build      # static site in build/client
pnpm preview    # build, then serve it with the Worker locally (wrangler dev, http://localhost:8787)
pnpm run deploy # build, then deploy to Cloudflare Workers
```

## Requirements

- **Chrome or Edge** on Android, Windows, macOS or ChromeOS. Safari/iOS don't support Web Bluetooth (Bluefy is the exception).
- **HTTPS or localhost.** The app is set up for Cloudflare Workers (see below), which serves it over HTTPS. Any static HTTPS host works too: serve `build/client` and return `index.html` for unknown paths.
- Close Kinomap/Zwift first: most treadmills accept one Bluetooth connection at a time.

## Deploying to Cloudflare Workers

The app stays a client-only SPA. `react-router build` writes it to `build/client`, and [Workers static assets](https://developers.cloudflare.com/workers/static-assets/) serves those files, with `index.html` for unknown paths. A small Worker in `worker/index.ts` only runs for `/api/*`, so there is room for server endpoints later (a Strava upload, say) without touching the app. Config is in `wrangler.jsonc`.

First time:

```bash
pnpm install
pnpm exec wrangler login   # opens the browser to sign in to Cloudflare
pnpm run deploy            # builds and deploys; prints the https://trailrunner.<your-subdomain>.workers.dev URL
```

After that, `pnpm run deploy` is all you need. (Use `run`: plain `pnpm deploy` is a built-in pnpm command.) Other useful commands:

```bash
pnpm preview                        # build and run it locally on the Workers runtime
pnpm exec wrangler tail             # live logs from the deployed Worker
pnpm exec wrangler deployments list # past deploys (roll back with `wrangler rollback`)
```

To use your own domain, add it under the Worker's **Settings → Domains & Routes** in the Cloudflare dashboard, or add a `routes` entry to `wrangler.jsonc`. Secrets for future endpoints go in with `pnpm exec wrangler secret put NAME` (and in `.dev.vars` locally, which is git-ignored). After changing bindings in `wrangler.jsonc`, run `pnpm cf-typegen` to refresh the Worker's `Env` type.

Keep browser-only code (Web Bluetooth, `localStorage`, anything in `app/`) out of `worker/`: it runs on the Workers runtime, not in the browser.

## Route builder

`/builder` makes a loop to run: click a start on the map (or search a place, or use your location), pick a distance and Trails or Roads, and it finds a round trip on real paths with elevation. Download it as GPX, or press **Run this route** to load it into the setup.

- **Map:** [Leaflet](https://leafletjs.com) with the free OpenStreetMap tiles (no key), darkened with a CSS filter in `app.css`.
- **Place search:** OpenStreetMap's [Nominatim](https://nominatim.org) (no key, one request per search).
- **Routing and elevation:** [openrouteservice](https://openrouteservice.org) round trips (`foot-hiking` for trails, `foot-walking` for roads) with `elevation: true`. The Worker calls it at `api.heigit.org/openrouteservice` (the old `api.openrouteservice.org` host is shut down) from `POST /api/route` (`worker/route.ts`), so the key never reaches the browser. Round trips are approximate, so the Worker asks up to three times, scaling the length each time, and keeps the closest.

openrouteservice needs a free API key: sign up at [account.heigit.org](https://account.heigit.org), create a token, then

```bash
pnpm exec wrangler secret put ORS_API_KEY        # for the deployed Worker
echo 'ORS_API_KEY=<your key>' >> .dev.vars        # for pnpm preview (git-ignored)
```

`pnpm dev` runs only the Vite app, without the Worker, so test the builder with `pnpm preview`.

## What it does

1. **Setup**: load a GPX file, link the treadmill and (optionally) a Garmin watch, and tune the incline settings. The route card shows the profile, aid stations (GPX waypoints on the track) and a warning when parts of the route will be capped at your min/max incline. The last route and your settings are remembered.
2. **Run**: elapsed time and finish estimate, the route with your position, the next steep section and the next aid station, live incline (auto, changed at most every 10 s to spare the motor, or nudge it by hand with −/+, which applies immediately), speed and pace, heart rate (with your zone, if you entered zones), distance from both devices and what's left. Pause stops the belt and route progress; resume carries on.
3. **Recap**: finished or stopped early. Elevation with your heart rate, time, distance, climbing, pace, heart rate, energy and the route's climbs. Stopping early saves your spot so you can resume from there later.

## Project layout

```
app/
  lib/
    ftms.ts           FTMS UUIDs, Treadmill Data parser, control point commands
    rsc.ts            Running Speed & Cadence, Heart Rate and Battery parsers
    treadmill.ts      Treadmill connection class (data in, incline/pause/resume out)
    watch.ts          Garmin watch / RSC sensor connection class
    gpx.ts            GPX parsing, resampling, smoothing, grade, waypoints
    route-analysis.ts Steep sections ahead, climbs, capped stretches, estimates
    trail-runner.ts   The app's behaviour and run session as a framework-free store
    storage.ts        localStorage: last route, settings, saved spot
    gpx-write.ts      GPX text from [lat, lon, ele] points
    route-builder.ts  /api/route client, place search, GPX download
    format.ts, bluetooth.ts
  hooks/useTrailRunner.ts   useSyncExternalStore binding + 1 s loop
  components/         SetupView, RunView, SummaryView, ProfileChart (SVG), scenes, ui, icons
  routes/home.tsx     Picks the screen from the run session
  routes/builder.tsx  Route builder (BuilderView + RouteMap)
  app.css             Tailwind theme: the "night stage" palette
worker/index.ts       Cloudflare Worker: handles /api/* only, the SPA is static assets
worker/route.ts       /api/route: openrouteservice round trip with elevation
wrangler.jsonc        Cloudflare Workers config
```

`navigator.bluetooth` is only touched from click handlers, so the build-time pre-render of `index.html` is safe.
