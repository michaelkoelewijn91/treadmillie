# Inclinist ⛰️

Live at **[inclinist.com](https://inclinist.com)** (also served at `inclinist.michaelkoelewijn91.workers.dev`).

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

The app stays a client-only SPA. `react-router build` writes it to `build/client`, and [Workers static assets](https://developers.cloudflare.com/workers/static-assets/) serves those files, with `index.html` for unknown paths. A small Worker in `worker/index.ts` only runs for `/api/*`, so there is room for server endpoints later (like the Strava upload) without touching the app. Config is in `wrangler.jsonc`.

First time:

```bash
pnpm install
pnpm exec wrangler login   # opens the browser to sign in to Cloudflare
pnpm run deploy            # builds and deploys; prints the https://inclinist.<your-subdomain>.workers.dev URL
```

The Worker's `name` in `wrangler.jsonc` must match its name in Cloudflare (`inclinist`): a different name makes the next deploy create a second Worker without the custom domain or secrets. The `inclinist.com` custom domain is attached in the Cloudflare dashboard (Workers & Pages → inclinist → Settings → Domains & Routes), which is why `wrangler.jsonc` has no `routes`.

Saved data (route library, settings, boss progress) lives in the browser per site, so inclinist.com and the workers.dev address each have their own.

After that, `pnpm run deploy` is all you need. (Use `run`: plain `pnpm deploy` is a built-in pnpm command.) Other useful commands:

```bash
pnpm preview                        # build and run it locally on the Workers runtime
pnpm exec wrangler tail             # live logs from the deployed Worker
pnpm exec wrangler deployments list # past deploys (roll back with `wrangler rollback`)
```

### Automatic deploys

`.github/workflows/deploy.yml` runs `pnpm run deploy` every time something is merged into `main` (you can also start it by hand under **Actions → Deploy to Cloudflare → Run workflow**). It needs two repository secrets under **Settings → Secrets and variables → Actions**:

- `CLOUDFLARE_API_TOKEN`: in the Cloudflare dashboard, **My Profile → API Tokens → Create Token**, pick the **Edit Cloudflare Workers** template, set **Account Resources** to your account and **Zone Resources** to *All zones* (or a single zone if you use a custom domain), then create it and copy the token.
- `CLOUDFLARE_ACCOUNT_ID`: shown on the Workers & Pages overview in the dashboard, or via `pnpm exec wrangler whoami`.

Worker secrets set with `wrangler secret put` live in Cloudflare and are kept across deploys, so the workflow never needs them.

### PR previews

Add the **preview PR** label to a pull request to get its own copy of the app, a [Worker Preview](https://developers.cloudflare.com/workers/previews/) at `https://pr-<number>-inclinist.<your-subdomain>.workers.dev`. `.github/workflows/preview.yml` runs `pnpm run deploy:preview` when the label is added and on every push while it's there, and posts the link as one comment on the PR (updated each time). Removing the label, or merging or closing the PR, deletes the Preview. PRs without the label get no preview. It uses the same two repository secrets as the deploy workflow, and skips PRs from forks. Previews are public, but `workers.dev` sends `noindex`.

Previews don't share production's secrets. Set the ones they need once, for all new Previews:

```sh
pnpm exec wrangler preview base-config secret put ORS_API_KEY   # route builder
```

Strava is left off on previews on purpose (Strava only redirects back to the callback domain set on the Strava app), so the Strava button there says it isn't set up. A leftover Preview can be removed by hand with `pnpm exec wrangler preview delete --name pr-<number>`.

To use your own domain, add it under the Worker's **Settings → Domains & Routes** in the Cloudflare dashboard, or add a `routes` entry to `wrangler.jsonc`. Secrets for future endpoints go in with `pnpm exec wrangler secret put NAME` (and in `.dev.vars` locally, which is git-ignored). After changing bindings in `wrangler.jsonc`, run `pnpm cf-typegen` to refresh the Worker's `Env` type.

Keep browser-only code (Web Bluetooth, `localStorage`, anything in `app/`) out of `worker/`: it runs on the Workers runtime, not in the browser.

## Debug mode

Open the app with `?debug=1` to simulate runs without a treadmill or watch (`?debug=0` turns it off again; the choice is remembered). Runs then start without a device, and the run screen gets a debug panel: a speed slider, a time multiplier (1×, 10×, 60×, 300×), jumps (±1 km, +100 m, next aid station, next climb, next boss landmark, near the finish) and a position scrubber. The simulator moves the same route position the treadmill and watch do, so incline commands (to a connected treadmill), boss ghosts and the recap react as in a real run. Debug runs are marked DEBUG and are never saved to the route library, resume spots, boss bests or checkpoints, and can't be shared to Strava.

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

## Route library

Every GPX you load is saved in the **Route library**, and so is a builder loop when you press **Save to library** on the map page. The setup screen's **Route library** button opens it in a modal, with each route's distance, climbing and a small elevation profile. Tap a route to load it; star, rename or delete it from its row. Each finished or stopped run (over a minute or 200 m) is added to the route's stats: how many runs, the best time for a full run from the start, and the last run. Per-km split times are kept too, for a ghost runner later.

The library lives in this browser's IndexedDB (`app/lib/library.ts`: route details and GPX text in separate stores), so it stays on one device. **Export** saves the whole library, GPX files and runs included, to one JSON file; **Import** merges such a file into the library on another device (same routes are matched by their GPX content, and their runs and stars are merged).

## 3D flyover

The run screen's route stage has a **Profile / 3D / Video** switch. 3D flies a camera along the route on real terrain, with [MapLibre GL JS](https://maplibre.org) (`app/components/Flyover.tsx`, geometry and smoothing in `app/lib/flyover.ts`). It is only a picture: distance still comes from the run's source (the Garmin watch over RSC when linked, otherwise the treadmill) and the incline still follows the GPX heights.

- **Cameras:** *Chase* sits about 150 m behind and 45 m above you, low enough that ridges ahead rise above the horizon; when a slope or bump in between would hide you it first comes closer, then lifts. *Top* looks straight down, heading up. *Peak* pulls back and higher and aims at the top of the next climb, keeping you in view. Distance is extrapolated at your speed between the once-a-second readings and eased every frame, as are heading, height and tilt, so the camera glides instead of jumping.
- **No keys, no accounts.** Terrain: Mapzen's [Terrarium elevation tiles](https://registry.opendata.aws/terrain-tiles) on AWS Open Data. *Map* and *Night*: [OpenFreeMap](https://openfreemap.org) (OpenStreetMap data, no request limits).
- **Depth:** terrain is raised by the *Relief* slider (1.0–2.5×, default 1.4×, kept with the other choices), hillshaded with a low sun from the north-west fixed to the map, under a sky gradient with distance haze so far ridges fade. Night keeps a dark sky.
- **Phones** get *Lite* by default (screens up to 640 px wide): terrain tiles stop at zoom 12, a lighter hillshade that reuses the terrain tiles, no 3D buildings, 1× pixels and 30 fps. The HD/Lite button overrides it.
- **Other runners:** `Flyover` takes `markers` (`{ id, d, label, color }`, `d` in metres along the route) and glides each one like your own dot. On a boss climb, `RunView` passes the pro ghost as a gold dot.

The choices (view, camera, map, detail) are kept in `localStorage`.

## Video view

The **Video** view plays a YouTube video full-screen behind the run's numbers (`app/components/VideoStage.tsx`, `app/lib/youtube.ts`). Paste a link in setup (under the route) or on the run screen; it's kept per route in localStorage (`inclinist:videos`), and the last one pasted is offered for routes without their own. The video plays with sound (a button mutes it; if the browser refuses to autoplay with sound it plays muted with a "Tap for sound" button), pauses and resumes with the run, and loops at the end.

It uses YouTube's official [IFrame Player API](https://developers.google.com/youtube/iframe_api_reference) (on youtube-nocookie.com) stripped down to the picture: `controls=0`, `disablekb`, `rel=0`, `playsinline`, no pointer events, laid out at about 1080p and scaled up to cover the stage (YouTube picks the stream quality from the player size, so a full-size player on a big retina screen would pull 4K), cropped top and bottom so YouTube's title bar and logo stay out of view, and only shown once the first frame plays. Pulling the raw stream out of YouTube instead would break YouTube's terms and breaks whenever YouTube changes. Panels over the video drop their backdrop blur, which would otherwise be redrawn for every video frame. Videos whose owner blocks embedding show a message asking for another link.

## Share to Strava

The recap screen has **Share to Strava**. It uploads the run as a **Virtual Run** on the real route: every second of the run becomes a point on the GPX track at the distance you'd reached, with the route's elevation, your heart rate, speed and (from a watch) cadence. A run that stopped early, or was resumed part way, only covers the stretch you actually ran. Strava gets a TCX file (`app/lib/tcx.ts`), gzipped, through the Worker (`worker/strava.ts`).

The first share opens a Strava sign-in popup. The Worker keeps the tokens in an encrypted, HttpOnly cookie (nothing in `localStorage`) and refreshes the 6-hour access token with the refresh token when it runs out. **Disconnect** under the button forgets them; revoke the app fully at [strava.com/settings/apps](https://www.strava.com/settings/apps).

Setup, once:

1. Go to [strava.com/settings/api](https://www.strava.com/settings/api) and create an app. Category: anything (say *Training*). Name: *Inclinist*. Website: `https://inclinist.com`. **Authorization Callback Domain: `inclinist.com`** (domain only, no `https://` or path). Strava allows one callback domain per app (plus its subdomains, and always `localhost`, so `pnpm preview` works with the same app). With `inclinist.com` set, connecting Strava from the old workers.dev address fails with a redirect error: use inclinist.com for that.
2. Copy the **Client ID** and **Client Secret** from that page, then:

```bash
pnpm exec wrangler secret put STRAVA_CLIENT_ID       # paste the Client ID
pnpm exec wrangler secret put STRAVA_CLIENT_SECRET   # paste the Client Secret
printf 'STRAVA_CLIENT_ID=<id>\nSTRAVA_CLIENT_SECRET=<secret>\n' >> .dev.vars   # for pnpm preview
pnpm run deploy
```

The button stays hidden until both secrets are set. Changing the client secret signs everyone out (the cookie key comes from it). Notes from Strava's current API rules: Standard-tier API apps need the developer to have a Strava subscription, and a new app is limited to one connected athlete (you), which is all this needs.

## Route packs

**Route packs** on the setup screen opens ready-made courses split into legs of 4 to 15 km you run one at a time, each with the full course in one go too:

- **UTMB** (2026 course): 176 km, about +10,000 m, in 18 legs cut at the aid stations, with the cols and huts on the way as waypoints.
- **Western States** (2027 course): 161 km, about +5,100 m / −6,600 m, in 20 legs cut at the aid stations in the file (the first leg ends at the top of the Escarpment).

- **The data:** each race's official course GPX, split by the scripts in `scripts/route-packs/` without changing a point (see the README there). The legs are static files in `public/packs/<pack>/`, so they need no server or API key.
- **Progress:** a leg you load is added to the route library (marked "route pack"), so its runs and best time show up there and on the leg; a leg with a finished run gets a tick.

## Boss climbs

**Boss climbs** on the setup screen opens five towers of famous real climbs: The Classics (Cauberg, Muur, Mur de Huy, La Redoute), French Alps & Provence, Pyrenees, Dolomites & Italian Alps and Skyrunning (vertical kilometres and Zegama). Each tower is a ladder from easiest to hardest: beat a floor to open the next one, and clear the Classics to open the mountain towers.

- **The climb:** its start, top (and any via points) are in `app/lib/bosses.ts`. The first time you pick one, the Worker's `POST /api/climb` (`worker/climb.ts`) asks openrouteservice for the road or trail between them with elevation; the GPX is then kept on the device. A route that comes out much longer, shorter, flatter or steeper than the climb's published figures is rejected, which means its points need fixing. Needs the same `ORS_API_KEY` as the builder, so test with `pnpm preview`.
- **The fight:** a health bar that drains with the climbing done, "attacks" (the steepest stretches, found from the profile) announced 400 m ahead, and checkpoints at landmarks. Stop after a checkpoint and you can resume from it later, with the clock as it was there.
- **Ranks:** bronze for reaching the top, silver for beating a target time, gold for beating the pro ghost. Both times are worked out from the climb's real grades with Minetti's cost of running uphill: the ghost runs 6:00/km on the flat and the silver target 7:00/km, both slowing on the climb's grades. Tune `GHOST_FLAT_KMH` and `SILVER_FLAT_KMH` in `bosses.ts`. Progress follows the normal distance source (watch or treadmill), and there's no compensation for a treadmill's max incline.
- **Kept on the device:** every attempt, the best time and the saved checkpoint, in the same IndexedDB as the route library (`app/lib/boss-store.ts`). The recap shows the rank and can share the climb to Strava as "Boss climb: …".

## What it does

1. **Setup**: load a GPX file, link the treadmill and (optionally) a Garmin watch, and tune the incline settings. The route card shows the profile, aid stations (GPX waypoints on the track) and a warning when parts of the route will be capped at your min/max incline. The last route and your settings are remembered.
2. **Run**: elapsed time and finish estimate, the route with your position, the next steep section and the next aid station, live incline (auto, changed at most every 10 s to spare the motor, or nudge it by hand with −/+, which applies immediately), speed and pace, heart rate (with your zone, if you entered zones), distance from both devices and what's left, and the climbing still to do. Pause stops the belt and route progress; resume carries on.
3. **Recap**: finished or stopped early. Elevation with your heart rate, time, distance, climbing, pace, heart rate, energy and the route's climbs. Stopping early saves your spot so you can resume from there later. Share the run to Strava from here.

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
    inclinist.ts      The app's behaviour and run session as a framework-free store
    storage.ts        localStorage: last route, settings, saved spot
    library.ts        Route library in IndexedDB: routes, run stats, export/import
    packs.ts          Route packs (packs/*.ts are generated): legs, files, loading
    bosses.ts         Boss climbs: towers, ghost/target model, attacks, checkpoints
    boss-store.ts     Boss progress and fetched climbs in IndexedDB
    gpx-write.ts      GPX text from [lat, lon, ele] points
    tcx.ts            TCX activity file from a run's samples, on the route's real track
    strava.ts         /api/strava client: connect popup, upload, status polling
    route-builder.ts  /api/route client, place search, GPX download
    flyover.ts        3D flyover geometry: bearings, offsets, next peak, distance smoothing
    format.ts, bluetooth.ts
  hooks/useInclinist.ts     useSyncExternalStore binding + 1 s loop
  components/         SetupView, RouteLibrary (button + modal), RunView, Flyover + FlyoverStage (3D view), VideoStage (YouTube view), SummaryView, ShareToStrava, ProfileChart (SVG), scenes, ui, icons
  routes/home.tsx     Picks the screen from the run session
  routes/builder.tsx  Route builder (BuilderView + RouteMap)
  app.css             Tailwind theme: the "night stage" palette
worker/index.ts       Cloudflare Worker: handles /api/* only, the SPA is static assets
worker/route.ts       /api/route: openrouteservice round trip with elevation
worker/climb.ts       /api/climb: point-to-point climb route with elevation
worker/strava.ts      /api/strava/*: OAuth, encrypted token cookie with refresh, uploads
wrangler.jsonc        Cloudflare Workers config
```

`navigator.bluetooth` is only touched from click handlers, so the build-time pre-render of `index.html` is safe.
