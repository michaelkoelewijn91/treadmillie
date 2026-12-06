"""
Builds the UTMB route pack from the official UTMB 2026 course GPX: cuts its
track into legs of 4 to 15 km at the aid stations and adds the named cols and
huts as waypoints. Track points and elevations are the file's own; nothing
else is added or changed.

    python3 scripts/route-packs/build_utmb.py path/to/UTMB_2026.gpx

Writes public/packs/utmb/*.gpx and app/lib/packs/utmb.ts.
"""

import os, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pack_lib import build, load  # noqa: E402

# Points along the course, by the official file's own distance (km from the
# start, its <distance> extension). "aid" points start and end a leg; "via"
# points are named on the way (shown as waypoints). Legs stay within 4–15 km.
COURSE = [
    ("Chamonix", 0.0, "aid"),
    ("Les Houches", 9.0, "aid"),
    ("Le Délevret", 16.34, "via"),
    ("Saint-Gervais", 22.57, "aid"),
    ("Les Contamines", 32.7, "aid"),
    ("Notre-Dame de la Gorge", 36.8, "via"),
    ("La Balme", 41.0, "aid"),
    ("Col du Bonhomme", 44.9, "via"),
    ("Croix du Bonhomme", 47.0, "via"),
    ("Les Chapieux", 52.3, "aid"),
    ("Col de la Seigne", 62.9, "aid"),
    ("Lac Combal", 70.6, "aid"),
    ("Arête du Mont-Favre", 73.8, "via"),
    ("Courmayeur", 83.77, "aid"),
    ("Refuge Bertone", 88.6, "aid"),
    ("Refuge Bonatti", 96.1, "via"),
    ("Arnouvaz", 101.46, "aid"),
    ("Grand Col Ferret", 105.83, "via"),
    ("La Fouly", 115.4, "aid"),
    ("Praz-de-Fort", 123.95, "aid"),
    ("Champex-Lac", 130.9, "aid"),
    ("La Giète (Bovine)", 139.8, "aid"),
    ("Col de la Forclaz", 144.6, "via"),
    ("Trient", 147.1, "aid"),
    ("Catogne", 152.0, "via"),
    ("Vallorcine", 157.9, "aid"),
    ("Col des Montets", 161.8, "via"),
    ("La Flégère", 169.12, "aid"),
    ("Chamonix", None, "aid"),  # the end of the file
]

SOURCE = "Official UTMB 2026 course GPX, split into legs."


PACK = dict(
    id="utmb",
    name="UTMB",
    title="Ultra-Trail du Mont-Blanc 2026",
    blurb="The loop around Mont Blanc from Chamonix, through Italy and Switzerland and back, cut into legs at its aid stations, cols and huts.",
    source=SOURCE,
    script="build_utmb.py",
)


def main(path):
    pts, _ = load(path)

    def index_at(km):
        if km is None:
            return len(pts) - 1
        return min(range(len(pts)), key=lambda i: abs(pts[i][3] / 1000 - km))

    build(pts, [(name, index_at(km), kind) for name, km, kind in COURSE], PACK)


if __name__ == "__main__":
    main(sys.argv[1])
