# Route packs

Built-in courses, split into legs, shipped as static GPX files in `public/packs/<pack>/` with a generated
summary in `app/lib/packs/<pack>.ts` (distance, climb, mini profile and the route library id of each file).

## UTMB

Made from the official UTMB 2026 course GPX (LiveTrail) and nothing else: its track points and elevations are
copied as they are, cut into 18 legs of 4 to 15 km at the aid stations (and a few cols and huts). The cut points
and the named waypoints are set by the file's own distance in `COURSE` in `build_utmb.py`.

```bash
python3 scripts/route-packs/build_utmb.py path/to/UTMB_2026.gpx
```

The script prints each leg's length and warns when one falls outside 4–15 km. The source GPX isn't kept in the repo.
