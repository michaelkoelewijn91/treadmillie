"""
Builds the Western States pack from the official Western States 100 2027
course GPX: cuts its track into legs of 4 to 15 km at the aid stations named
in the file's own waypoints. Track points and elevations are the file's own;
nothing else is added or changed.

    python3 scripts/route-packs/build_wser.py path/to/WSER2027.gpx

Writes public/packs/wser/*.gpx and app/lib/packs/wser.ts.
"""

import os, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pack_lib import build, hav, load  # noqa: E402

SOURCE = "Official Western States 100 2027 course GPX, split into legs."

# The file's waypoints (aid stations) end a leg, except these, which would
# leave a leg under 4 km: they're shown as waypoints on the way instead.
ON_THE_WAY = {"Green Gate", "Robie Point"}
# The first aid station is 16 km in, so that leg is cut at the course's
# highest point (the top of the Escarpment), found from the file's elevations.
HIGH_POINT = "Escarpment"
HIGH_POINT_BEFORE = "Lyon Ridge"

PACK = dict(
    id="wser",
    name="Western States",
    title="Western States 100, 2027",
    blurb="From Olympic Valley over the Escarpment and through the canyons of the Sierra Nevada to Auburn, cut into legs at its aid stations.",
    source=SOURCE,
    script="build_wser.py",
)


def main(path):
    pts, wpts = load(path)
    nearest = lambda la, lo: min(range(len(pts)), key=lambda i: hav(pts[i], (la, lo)))  # noqa: E731
    marks = []
    for name, la, lo in wpts:
        i = nearest(la, lo)
        if hav(pts[i], (la, lo)) > 100:
            sys.exit(f"Waypoint {name} is {hav(pts[i], (la, lo)):.0f} m off the track.")
        marks.append((name, i, "via" if name in ON_THE_WAY else "aid"))
    marks.sort(key=lambda m: m[1])
    # the file's start and finish are its first and last waypoints
    marks[0] = (marks[0][0], 0, "aid")
    marks[-1] = (marks[-1][0], len(pts) - 1, "aid")
    stop = next(i for name, i, _ in marks if name == HIGH_POINT_BEFORE)
    top = max(range(stop), key=lambda i: pts[i][2])
    marks.append((HIGH_POINT, top, "aid"))
    build(pts, marks, PACK)


if __name__ == "__main__":
    main(sys.argv[1])
