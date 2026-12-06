"""
Builds the UTMB route pack from the official UTMB 2026 course GPX: cuts its
track into legs of 4 to 15 km at the aid stations and adds the named cols and
huts as waypoints. Track points and elevations are the file's own; nothing
else is added or changed.

    python3 scripts/route-packs/build_utmb.py path/to/UTMB_2026.gpx

Writes public/packs/utmb/*.gpx and app/lib/packs/utmb.ts.
"""

import json, math, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
OUT_GPX = os.path.join(ROOT, "public", "packs", "utmb")
OUT_TS = os.path.join(ROOT, "app", "lib", "packs", "utmb.ts")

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

SOURCE = "Official UTMB 2026 course GPX (LiveTrail), split into legs."


def load(path):
    text = open(path, encoding="utf-8").read()
    pts = re.findall(
        r'<trkpt lat="([^"]+)" lon="([^"]+)">\s*<ele>([^<]+)</ele>\s*<extensions>\s*<distance>([^<]+)</distance>', text
    )
    return [(float(a), float(b), float(c), float(d)) for a, b, c, d in pts]


def slug(s):
    import unicodedata

    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower()
    out = "".join(c if c.isalnum() else "-" for c in s)
    while "--" in out:
        out = out.replace("--", "-")
    return out.strip("-")


def esc(s):
    return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace('"', "&quot;")


def fmt(x):
    return repr(x) if not float(x).is_integer() else str(int(x))


def to_gpx(name, pts, wpts):
    w = "".join(f'  <wpt lat="{fmt(la)}" lon="{fmt(lo)}"><name>{esc(n)}</name></wpt>\n' for n, la, lo in wpts)
    trk = "\n".join(f'      <trkpt lat="{fmt(la)}" lon="{fmt(lo)}"><ele>{fmt(e)}</ele></trkpt>' for la, lo, e, _ in pts)
    return (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<gpx version="1.1" creator="Inclinist route packs" xmlns="http://www.topografix.com/GPX/1/1">\n'
        f"  <metadata><name>{esc(name)}</name><desc>{esc(SOURCE)}</desc></metadata>\n"
        f"{w}"
        f"  <trk>\n    <name>{esc(name)}</name>\n    <type>running</type>\n    <trkseg>\n{trk}\n    </trkseg>\n  </trk>\n</gpx>\n"
    )


def hav(a, b):
    p1, p2 = math.radians(a[0]), math.radians(b[0])
    h = math.sin((p2 - p1) / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(math.radians(b[1] - a[1]) / 2) ** 2
    return 2 * 6371000 * math.asin(math.sqrt(h))


def stats(pts):
    """Distance, climb and a 60-point profile, close to the app's parseGpx (10 m steps, ±40 m smoothing)."""
    d = [0.0]
    for a, b in zip(pts, pts[1:]):
        d.append(d[-1] + hav(a, b))
    n = int(d[-1] // 10) + 1
    ys, j = [], 0
    for i in range(n):
        x = i * 10
        while j < len(d) - 2 and d[j + 1] < x:
            j += 1
        f = (x - d[j]) / (d[j + 1] - d[j]) if d[j + 1] > d[j] else 0
        ys.append(pts[j][2] + (pts[j + 1][2] - pts[j][2]) * min(max(f, 0), 1))
    sm = [sum(ys[max(0, i - 4) : i + 5]) / len(ys[max(0, i - 4) : i + 5]) for i in range(len(ys))]
    gain = sum(max(0, b - a) for a, b in zip(sm, sm[1:]))
    loss = sum(max(0, a - b) for a, b in zip(sm, sm[1:]))
    prof = [round(sm[round(i * (len(sm) - 1) / 59)]) for i in range(60)]
    return d[-1], gain, loss, prof


def route_id(text):
    """app/lib/library.ts routeId(): cyrb53 over UTF-16 code units, plus the length."""
    raw = text.encode("utf-16-le")
    codes = [raw[i] | (raw[i + 1] << 8) for i in range(0, len(raw), 2)]
    M = 0xFFFFFFFF
    imul = lambda a, b: (a * b) & M  # noqa: E731
    h1, h2 = 0xDEADBEEF, 0x41C6CE57
    for c in codes:
        h1 = imul(h1 ^ c, 2654435761)
        h2 = imul(h2 ^ c, 1597334677)
    h1 = imul(h1 ^ (h1 >> 16), 2246822507) ^ imul(h2 ^ (h2 >> 13), 3266489909)
    h2 = imul(h2 ^ (h2 >> 16), 2246822507) ^ imul(h1 ^ (h1 >> 13), 3266489909)
    h = 4294967296 * (2097151 & h2) + (h1 & M)

    def b36(n):
        s = ""
        while True:
            n, r = divmod(n, 36)
            s = "0123456789abcdefghijklmnopqrstuvwxyz"[r] + s
            if n == 0:
                return s

    return b36(h) + "-" + b36(len(codes))


def main(path):
    pts = load(path)
    if len(pts) < 2:
        sys.exit("No track points with <distance> found.")
    end_km = pts[-1][3] / 1000

    def index_at(km):
        if km is None:
            return len(pts) - 1
        return min(range(len(pts)), key=lambda i: abs(pts[i][3] / 1000 - km))

    marks = [(name, index_at(km), kind) for name, km, kind in COURSE]
    os.makedirs(OUT_GPX, exist_ok=True)
    for f in os.listdir(OUT_GPX):
        if f.endswith(".gpx"):
            os.remove(os.path.join(OUT_GPX, f))
    os.makedirs(os.path.dirname(OUT_TS), exist_ok=True)

    legs, start = [], 0
    for k in range(1, len(marks)):
        if marks[k][2] == "aid":
            legs.append(marks[start : k + 1])
            start = k
    legs_out = []
    for n, leg in enumerate(legs, 1):
        (a, i0, _), (b, i1, _) = leg[0], leg[-1]
        seg = pts[i0 : i1 + 1]
        wpts = [(nm, pts[i][0], pts[i][1]) for nm, i, kind in leg[1:-1] if kind == "via"]
        name = f"UTMB {n}: {a} to {b}"
        text = to_gpx(name, seg, wpts)
        fname = f"{n:02d}-{slug(a)}-{slug(b)}.gpx"
        open(os.path.join(OUT_GPX, fname), "w", encoding="utf-8").write(text)
        dist, gain, loss, prof = stats(seg)
        km = (seg[-1][3] - seg[0][3]) / 1000
        print(f"{fname}: {km:.1f} km (file) {dist/1000:.1f} km (measured) +{gain:.0f} -{loss:.0f}")
        if not 4 <= km <= 15.05:
            print("  ^ outside 4-15 km")
        legs_out.append(
            dict(n=n, frm=a, to=b, via=[w[0] for w in wpts], file=fname, id=route_id(text), km=round(km, 1),
                 gainM=round(gain), lossM=round(loss), maxEle=round(max(p[2] for p in seg)), profile=prof)
        )
    wpts = [(nm, pts[i][0], pts[i][1]) for nm, i, _ in marks[1:-1]]
    text = to_gpx("UTMB: the full course", pts, wpts)
    open(os.path.join(OUT_GPX, "00-full-course.gpx"), "w", encoding="utf-8").write(text)
    dist, gain, loss, prof = stats(pts)
    print(f"full: {end_km:.1f} km +{gain:.0f} -{loss:.0f}")
    full = dict(file="00-full-course.gpx", id=route_id(text), km=round(end_km, 1), gainM=round(gain),
                lossM=round(loss), profile=prof)

    j = lambda v: json.dumps(v, ensure_ascii=False)  # noqa: E731
    legs_ts = "".join(
        "    {\n"
        f"      n: {l['n']},\n      from: {j(l['frm'])},\n      to: {j(l['to'])},\n      via: {j(l['via'])},\n"
        f"      file: {j(l['file'])},\n      id: {j(l['id'])},\n"
        f"      km: {l['km']},\n      gainM: {l['gainM']},\n      lossM: {l['lossM']},\n      maxEle: {l['maxEle']},\n"
        f"      profile: {j(l['profile'])},\n"
        "    },\n"
        for l in legs_out
    )
    ts = (
        "// Generated by scripts/route-packs/build_utmb.py from the official UTMB 2026 GPX: don't edit by hand.\n\n"
        'import type { RoutePack } from "../packs";\n\n'
        "export const UTMB: RoutePack = {\n"
        '  id: "utmb",\n  name: "UTMB",\n  title: "Ultra-Trail du Mont-Blanc 2026",\n'
        '  blurb: "The loop around Mont Blanc from Chamonix, through Italy and Switzerland and back, cut into legs at its aid stations, cols and huts.",\n'
        '  dir: "/packs/utmb",\n'
        f"  credit: {j(SOURCE)},\n"
        f"  full: {{ file: {j(full['file'])}, id: {j(full['id'])}, km: {full['km']}, gainM: {full['gainM']}, lossM: {full['lossM']}, profile: {j(full['profile'])} }},\n"
        "  legs: [\n" + legs_ts + "  ],\n};\n"
    )
    open(OUT_TS, "w", encoding="utf-8").write(ts)


if __name__ == "__main__":
    main(sys.argv[1])
