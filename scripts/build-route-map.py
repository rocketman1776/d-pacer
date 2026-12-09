"""Builds src/recap/roadRoute.json and routeMapData.json, the road trip behind the recap's distance slides.

The route runs New York City -> I-95 -> Jacksonville -> I-10/I-8 -> San Diego -> I-5 ->
Seattle -> BC 97 / Alaska Highway -> Anchorage. Each leg's waypoints are scaled to the
leg's road mileage, so a mile count lands near the right town.

Map outlines come from two public TopoJSON files (ISC license, Natural Earth and US
Census data). Download them next to this script, then run it:

  curl -sSfLO https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/countries-50m.json
  curl -sSfLO https://cdn.jsdelivr.net/npm/us-atlas@3.0.1/states-10m.json
  python3 scripts/build-route-map.py scripts/
"""

import json
import math
import sys
from pathlib import Path

LEGS = [
    ("I-95", 1005, [
        ("New York City", -74.006, 40.713), ("Newark, NJ", -74.17, 40.73),
        ("Philadelphia", -75.165, 39.953), ("Wilmington, DE", -75.546, 39.746),
        ("Baltimore", -76.612, 39.29), ("Washington, DC", -77.037, 38.907),
        ("Fredericksburg, VA", -77.46, 38.30), ("Richmond, VA", -77.436, 37.541),
        ("Petersburg, VA", -77.40, 37.23), ("Rocky Mount, NC", -77.79, 35.94),
        ("Fayetteville, NC", -78.88, 35.05), ("Myrtle Beach", -78.89, 33.69),
        ("Charleston, SC", -79.93, 32.78), ("Savannah", -81.09, 32.08), ("Brunswick, GA", -81.49, 31.15),
        ("Jacksonville", -81.656, 30.332)]),
    ("I-10", 2067, [
        ("Jacksonville", -81.656, 30.332), ("Tallahassee", -84.28, 30.44),
        ("Pensacola", -87.22, 30.42), ("Mobile", -88.04, 30.69),
        ("New Orleans", -90.07, 29.95), ("Baton Rouge", -91.15, 30.45),
        ("Lafayette, LA", -92.02, 30.22), ("Lake Charles, LA", -93.22, 30.23),
        ("Houston", -95.37, 29.76), ("San Antonio", -98.49, 29.42),
        ("Fort Stockton, TX", -102.88, 30.89), ("Van Horn, TX", -104.83, 31.04),
        ("El Paso", -106.49, 31.76), ("Las Cruces", -106.78, 32.32),
        ("Tucson", -110.97, 32.22), ("Casa Grande, AZ", -111.76, 32.88)]),
    ("I-8", 348, [
        ("Casa Grande, AZ", -111.76, 32.88), ("Gila Bend, AZ", -112.72, 32.95),
        ("Yuma", -114.62, 32.69), ("El Centro, CA", -115.56, 32.79),
        ("San Diego", -117.16, 32.72)]),
    ("I-5", 1321, [
        ("San Diego", -117.16, 32.72), ("Los Angeles", -118.24, 34.05),
        ("Grapevine, CA", -118.9, 34.95), ("Kettleman City, CA", -119.96, 36.0),
        ("San Francisco", -122.42, 37.77), ("Sacramento", -121.49, 38.58), ("Redding, CA", -122.39, 40.59),
        ("Medford, OR", -122.87, 42.33), ("Eugene, OR", -123.09, 44.05),
        ("Portland", -122.68, 45.52), ("Seattle", -122.33, 47.61)]),
    ("Alaska Hwy", 2260, [
        ("Seattle", -122.33, 47.61), ("Vancouver", -123.12, 49.28),
        ("Cache Creek, BC", -121.32, 50.81), ("Prince George, BC", -122.75, 53.92),
        ("Dawson Creek, BC", -120.24, 55.76), ("Fort Nelson, BC", -122.70, 58.81),
        ("Watson Lake, YT", -128.71, 60.06), ("Whitehorse", -135.06, 60.72),
        ("Haines Junction, YT", -137.51, 60.75), ("Beaver Creek, YT", -140.87, 62.38),
        ("Tok, AK", -142.99, 63.34), ("Glennallen, AK", -145.55, 62.11),
        ("Palmer, AK", -149.11, 61.60), ("Anchorage", -149.90, 61.22)]),
]

# Lambert conformal conic centered on the middle of the US (98°W), so the lower 48 sit upright.
P1, P2, L0, F0 = map(math.radians, (33, 62, -98, 45))
N = math.log(math.cos(P1) / math.cos(P2)) / math.log(
    math.tan(math.pi / 4 + P2 / 2) / math.tan(math.pi / 4 + P1 / 2))
F = math.cos(P1) * math.tan(math.pi / 4 + P1 / 2) ** N / N
R0 = F / math.tan(math.pi / 4 + F0 / 2) ** N
# Map units: the route spans ROUTE_WIDTH across, with PAD units of margin on every side of it.
ROUTE_WIDTH = 750
PAD_X, PAD_Y = 80, 60
TOLERANCE = 0.45
CLIP = (-160, -160, 1200, 1200)
SKIP_STATES = {"72", "78", "66", "60", "69", "15"}  # territories and Hawaii


def lambert(lon, lat):
    lat = max(-89, min(89, lat))
    r = F / math.tan(math.pi / 4 + math.radians(lat) / 2) ** N
    t = N * (math.radians(lon) - L0)
    return r * math.sin(t), R0 - r * math.cos(t)


_raw = [lambert(lon, lat) for _, _, stops in LEGS for _, lon, lat in stops]
SCALE = ROUTE_WIDTH / (max(x for x, _ in _raw) - min(x for x, _ in _raw))
MIN_X = min(x for x, _ in _raw) - PAD_X / SCALE
MAX_Y = max(y for _, y in _raw) + PAD_Y / SCALE
# The whole trip with even margins: what the map shows once it zooms all the way out.
FRAME_W = ROUTE_WIDTH + 2 * PAD_X
FRAME_H = (max(y for _, y in _raw) - min(y for _, y in _raw)) * SCALE + 2 * PAD_Y


def project(lon, lat):
    x, y = lambert(lon, lat)
    return ((x - MIN_X) * SCALE, (MAX_Y - y) * SCALE)


def decode_arcs(topo):
    (sx, sy), (tx, ty) = topo["transform"]["scale"], topo["transform"]["translate"]
    arcs = []
    for arc in topo["arcs"]:
        x = y = 0
        points = []
        for dx, dy in arc:
            x += dx
            y += dy
            points.append((x * sx + tx, y * sy + ty))
        arcs.append(points)
    return arcs


def ring(arcs, indexes):
    points = []
    for i in indexes:
        seg = arcs[i] if i >= 0 else arcs[~i][::-1]
        points.extend(seg if not points else seg[1:])
    return points


def simplify(points, tol=TOLERANCE):
    if len(points) < 3:
        return points
    keep = [False] * len(points)
    keep[0] = keep[-1] = True
    stack = [(0, len(points) - 1)]
    while stack:
        a, b = stack.pop()
        (ax, ay), (bx, by) = points[a], points[b]
        dx, dy = bx - ax, by - ay
        length = math.hypot(dx, dy) or 1e-9
        best, best_i = -1.0, -1
        for i in range(a + 1, b):
            px, py = points[i]
            # A closed ring starts and ends on one point, so measure from that point instead.
            d = (abs(dy * px - dx * py + bx * ay - by * ax) / length
                 if dx or dy else math.hypot(px - ax, py - ay))
            if d > best:
                best, best_i = d, i
        if best > tol:
            keep[best_i] = True
            stack += [(a, best_i), (best_i, b)]
    return [p for p, k in zip(points, keep) if k]


def polygons(geom):
    return geom["arcs"] if geom["type"] == "MultiPolygon" else [geom["arcs"]]


def shared_arcs(topo, ids=None, skip=()):
    used = {}
    for geom in topo["objects"]["countries" if ids else "states"]["geometries"]:
        gid = geom.get("id")
        if (ids and gid not in ids) or gid in skip:
            continue
        for poly in polygons(geom):
            for r in poly:
                for i in r:
                    used.setdefault(i if i >= 0 else ~i, set()).add(gid)
    return [k for k, owners in used.items() if len(owners) > 1]


def to_path(rings, close):
    return " ".join(
        "M" + " L".join(f"{x:.1f} {y:.1f}" for x, y in r) + (" Z" if close else "")
        for r in rings)


def miles_between(a, b):
    la1, la2 = math.radians(a[1]), math.radians(b[1])
    h = (math.sin((la2 - la1) / 2) ** 2
         + math.cos(la1) * math.cos(la2) * math.sin(math.radians(b[0] - a[0]) / 2) ** 2)
    return 2 * 3958.8 * math.asin(math.sqrt(h))


def main(source):
    world = json.loads((source / "countries-50m.json").read_text())
    states = json.loads((source / "states-10m.json").read_text())
    warcs, sarcs = decode_arcs(world), decode_arcs(states)

    land = []
    for geom in world["objects"]["land"]["geometries"]:
        for poly in polygons(geom):
            for r in poly:
                lonlat = ring(warcs, r)
                if not any(-180 <= lo <= -45 and 8 <= la <= 80 for lo, la in lonlat):
                    continue
                pts = [project(lo, la) for lo, la in lonlat]
                if not any(CLIP[0] <= x <= CLIP[2] and CLIP[1] <= y <= CLIP[3] for x, y in pts):
                    continue
                q = simplify(pts)
                xs, ys = [x for x, _ in q], [y for _, y in q]
                if len(q) >= 4 and (max(xs) - min(xs)) * (max(ys) - min(ys)) >= 6:
                    land.append(q)

    borders = [simplify([project(*p) for p in warcs[k]])
               for k in shared_arcs(world, ids={"840", "124", "484"})]
    state_lines = [simplify([project(*p) for p in sarcs[k]])
                   for k in shared_arcs(states, skip=SKIP_STATES)]

    route, mile = [], 0.0
    for highway, road_miles, stops in LEGS:
        legs = [miles_between(stops[i][1:], stops[i + 1][1:]) for i in range(len(stops) - 1)]
        k = road_miles / sum(legs)
        if not route:
            x, y = project(*stops[0][1:])
            route.append({"name": stops[0][0], "hw": highway, "mi": 0, "x": round(x, 1), "y": round(y, 1)})
        for i, leg in enumerate(legs):
            mile += leg * k
            x, y = project(*stops[i + 1][1:])
            route.append({"name": stops[i + 1][0], "hw": highway, "mi": round(mile),
                          "x": round(x, 1), "y": round(y, 1)})

    recap = Path(__file__).resolve().parent.parent / "src/recap"
    # The towns are small and the slides need them up front; the shapes load only for the map.
    road = recap / "roadRoute.json"
    frame = {"x0": 0, "y0": 0, "x1": round(FRAME_W, 1), "y1": round(FRAME_H, 1)}
    road.write_text(json.dumps({"route": route, "total": round(mile), "frame": frame},
                               separators=(",", ":")))
    shapes = recap / "routeMapData.json"
    shapes.write_text(json.dumps({
        "land": to_path(land, True),
        "borders": to_path(borders, False),
        "states": to_path(state_lines, False),
    }, separators=(",", ":")))
    print(f"wrote {road.name} ({round(mile)} route miles) and {shapes.name} "
          f"({shapes.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main(Path(sys.argv[1] if len(sys.argv) > 1 else Path(__file__).parent))
