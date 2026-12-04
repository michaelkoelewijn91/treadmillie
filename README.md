# Treadmillie 🏃

Run GPX routes on your treadmill. The app connects to an FTMS treadmill (built for the Cardiostrong IT70) over Web Bluetooth, follows the route's slope and sets the incline for you, like Kinomap does. A Garmin watch in Virtual Run mode (RSC + heart rate) can be used as the distance source.

Built with React Router 8 (SPA mode), React 19, Tailwind CSS 4 and TypeScript.

## Getting started

```bash
npm install
npm run dev        # http://localhost:5173
npm run typecheck
npm run build      # static site in build/client
npm run preview    # serve the production build locally
```

## Requirements

- **Chrome or Edge** on Android, Windows, macOS or ChromeOS. Safari/iOS don't support Web Bluetooth (Bluefy is the exception).
- **HTTPS or localhost.** Host `build/client` on any static HTTPS host (GitHub Pages, Netlify, …). Configure the host to serve `index.html` for unknown paths.
- Close Kinomap/Zwift first: most treadmills accept one Bluetooth connection at a time.

## Project layout

```
app/
  lib/
    ftms.ts           FTMS UUIDs, Treadmill Data parser, control point commands
    rsc.ts            Running Speed & Cadence + Heart Rate parsers
    treadmill.ts      Treadmill connection class (data in, incline out)
    watch.ts          Garmin watch / RSC sensor connection class
    gpx.ts            GPX parsing, resampling, smoothing, grade
    trail-runner.ts   The app's behaviour as a framework-free store
    tiles.ts          Which stat tiles to show
    csv.ts, format.ts, bluetooth.ts
  hooks/useTrailRunner.ts   useSyncExternalStore binding + 1 s incline loop
  components/         Toolbar, Bubble, SettingsPanel, ElevationProfile (canvas), StatTiles, LogPanel
  routes/home.tsx     The page
  app.css             Tailwind theme: colours, sticker shadows, animations
```

`navigator.bluetooth` is only touched from click handlers, so the build-time pre-render of `index.html` is safe.
