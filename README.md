# Treadmillie 🏃

Run GPX routes on your treadmill. The app connects to an FTMS treadmill (built for the Cardiostrong IT70) over Web Bluetooth, follows the route's slope and sets the incline for you, like Kinomap does. A Garmin watch in Virtual Run mode (RSC + heart rate) can be used as the distance source.

Built with React Router 8 (SPA mode), React 19, Tailwind CSS 4 and TypeScript.

## Getting started

```bash
pnpm install
pnpm dev        # http://localhost:5173
pnpm typecheck
pnpm build      # static site in build/client
pnpm preview    # serve the production build locally
```

## Requirements

- **Chrome or Edge** on Android, Windows, macOS or ChromeOS. Safari/iOS don't support Web Bluetooth (Bluefy is the exception).
- **HTTPS or localhost.** Host `build/client` on any static HTTPS host (GitHub Pages, Netlify, …). Configure the host to serve `index.html` for unknown paths.
- Close Kinomap/Zwift first: most treadmills accept one Bluetooth connection at a time.

## What it does

1. **Setup**: load a GPX file, link the treadmill and (optionally) a Garmin watch, and tune the incline settings. The route card shows the profile, aid stations (GPX waypoints on the track) and a warning when parts of the route will be capped at your min/max incline. The last route and your settings are remembered.
2. **Run**: elapsed time and finish estimate, the route with your position, the next steep section and the next aid station, live incline (auto, or nudge it by hand with −/+), speed and pace, heart-rate zone, distance from both devices and what's left. Pause stops the belt and route progress; resume carries on.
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
    format.ts, bluetooth.ts
  hooks/useTrailRunner.ts   useSyncExternalStore binding + 1 s loop
  components/         SetupView, RunView, SummaryView, ProfileChart (SVG), scenes, ui, icons
  routes/home.tsx     Picks the screen from the run session
  app.css             Tailwind theme: the "night stage" palette
```

`navigator.bluetooth` is only touched from click handlers, so the build-time pre-render of `index.html` is safe.
