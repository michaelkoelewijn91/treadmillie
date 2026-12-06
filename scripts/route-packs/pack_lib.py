"""Shared helpers for building route packs from a course GPX (see README.md)."""

import json, math, os, re, sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))


def load(path):
    """Track points as (lat, lon, ele, metres from the start), and the file's waypoints as
    (name, lat, lon). Distance is the file's own <distance> extension when it has one,
    otherwise measured along the track."""
    text = open(path, encoding="utf-8").read()
    raw = re.findall(r"<trkpt\b([^>]*)>(.*?)</trkpt>", text, re.S)
    pts = []
    for attrs, body in raw:
        la = float(re.search(r'lat="([^"]+)"', attrs).group(1))
        lo = float(re.search(r'lon="([^"]+)"', attrs).group(1))
        e = re.search(r"<ele>([^<]+)</ele>", body)
        d = re.search(r"<distance>([^<]+)</distance>", body)
        pts.append([la, lo, float(e.group(1)), float(d.group(1)) if d else None])
    if any(p[3] is None for p in pts):
        pts[0][3] = 0.0
        for a, b in zip(pts, pts[1:]):
            b[3] = a[3] + hav(a, b)
    wpts = [
        (re.sub(r"\s+", " ", n).strip(), float(a), float(b))
        for a, b, n in re.findall(r'<wpt lat="([^"]+)" lon="([^"]+)">\s*<name>([^<]+)</name>', text)
    ]
    return [tuple(p) for p in pts], wpts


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


def to_gpx(name, pts, wpts, source):
    w = "".join(f'  <wpt lat="{fmt(la)}" lon="{fmt(lo)}"><name>{esc(n)}</name></wpt>\n' for n, la, lo in wpts)
    trk = "\n".join(f'      <trkpt lat="{fmt(la)}" lon="{fmt(lo)}"><ele>{fmt(e)}</ele></trkpt>' for la, lo, e, _ in pts)
    return (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<gpx version="1.1" creator="Inclinist route packs" xmlns="http://www.topografix.com/GPX/1/1">\n'
        f"  <metadata><name>{esc(name)}</name><desc>{esc(source)}</desc></metadata>\n"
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



def build(pts, marks, pack):
    """Cut `pts` at `marks` [(name, index, kind)] into legs ("aid" marks start and end a
    leg, "via" marks become waypoints) and write the GPX files and the TypeScript summary.
    `pack`: id, name, title, blurb, source."""
    out_gpx = os.path.join(ROOT, "public", "packs", pack["id"])
    out_ts = os.path.join(ROOT, "app", "lib", "packs", f"{pack['id']}.ts")
    os.makedirs(out_gpx, exist_ok=True)
    for f in os.listdir(out_gpx):
        if f.endswith(".gpx"):
            os.remove(os.path.join(out_gpx, f))
    os.makedirs(os.path.dirname(out_ts), exist_ok=True)
    marks = sorted(marks, key=lambda m: m[1])

    legs, start = [], 0
    for k in range(1, len(marks)):
        if marks[k][2] == "aid":
            legs.append(marks[start : k + 1])
            start = k
    legs_out, ok = [], True
    for n, leg in enumerate(legs, 1):
        (a, i0, _), (b, i1, _) = leg[0], leg[-1]
        seg = pts[i0 : i1 + 1]
        wpts = [(nm, pts[i][0], pts[i][1]) for nm, i, kind in leg[1:-1] if kind == "via"]
        name = f"{pack['name']} {n}: {a} to {b}"
        text = to_gpx(name, seg, wpts, pack["source"])
        fname = f"{n:02d}-{slug(a)}-{slug(b)}.gpx"
        open(os.path.join(out_gpx, fname), "w", encoding="utf-8").write(text)
        _, gain, loss, prof = stats(seg)
        km = (seg[-1][3] - seg[0][3]) / 1000
        flag = "" if 4 <= km <= 15.05 else "   <-- outside 4-15 km"
        ok = ok and not flag
        print(f"{fname}: {km:.1f} km +{gain:.0f} -{loss:.0f}{flag}")
        legs_out.append(
            dict(n=n, frm=a, to=b, via=[w[0] for w in wpts], file=fname, id=route_id(text), km=round(km, 1),
                 gainM=round(gain), lossM=round(loss), maxEle=round(max(p[2] for p in seg)), profile=prof)
        )
    wpts = [(nm, pts[i][0], pts[i][1]) for nm, i, _ in marks[1:-1]]
    text = to_gpx(f"{pack['name']}: the full course", pts, wpts, pack["source"])
    open(os.path.join(out_gpx, "00-full-course.gpx"), "w", encoding="utf-8").write(text)
    _, gain, loss, prof = stats(pts)
    end_km = (pts[-1][3] - pts[0][3]) / 1000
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
    const = re.sub(r"[^A-Z0-9]", "_", pack["id"].upper())
    ts = (
        f"// Generated by scripts/route-packs/{pack['script']}: don't edit by hand.\n\n"
        'import type { RoutePack } from "../packs";\n\n'
        f"export const {const}: RoutePack = {{\n"
        f"  id: {j(pack['id'])},\n  name: {j(pack['name'])},\n  title: {j(pack['title'])},\n"
        f"  blurb: {j(pack['blurb'])},\n"
        f"  dir: {j('/packs/' + pack['id'])},\n"
        f"  credit: {j(pack['source'])},\n"
        f"  full: {{ file: {j(full['file'])}, id: {j(full['id'])}, km: {full['km']}, gainM: {full['gainM']}, lossM: {full['lossM']}, profile: {j(full['profile'])} }},\n"
        "  legs: [\n" + legs_ts + "  ],\n};\n"
    )
    open(out_ts, "w", encoding="utf-8").write(ts)
    if not ok:
        sys.exit("Some legs are outside 4-15 km.")
