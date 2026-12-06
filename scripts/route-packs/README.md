# Route packs

Built-in courses, split into legs, shipped as static GPX files in `public/packs/<pack>/` with a generated
summary in `app/lib/packs/<pack>.ts` (distance, climb, mini profile and the route library id of each file).

## UTMB

Made from the official UTMB 2026 course GPX and nothing else: its track points and elevations are
copied as they are, cut into 18 legs of 4 to 15 km at the aid stations (and a few cols and huts). The cut points
and the named waypoints are set by the file's own distance in `COURSE` in `build_utmb.py`.

```bash
python3 scripts/route-packs/build_utmb.py path/to/UTMB_2026.gpx
```

The source GPX isn't kept in the repo.

## Western States

Made from the official Western States 100 2027 course GPX and nothing else. Its own waypoints (the aid stations)
end the legs, except Green Gate and Robie Point, which would leave legs under 4 km and are shown on the way instead.
The first aid station is 16 km in, so that leg is cut at the course's highest point (the top of the Escarpment),
found from the file's elevations.

```bash
python3 scripts/route-packs/build_wser.py path/to/WSER2027.gpx
```

Both scripts share `pack_lib.py`, which writes the GPX files and the summary, and stops when a leg falls outside 4–15 km.
