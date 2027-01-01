"""Extract OSM street furniture and rectangular sports courts along the Red Line.
After corridor.py run python scripts/street_details.py <same input.osm.pbf>.
Requires osmium and shapely. Output in decimetres and milliradians.
"""
from collections import Counter
import gzip
import json
import math
import sys

import osmium
from shapely import LineString, Point, Polygon, STRtree, intersects_xy, prepare, union_all


def xy(lon, lat):
    return (lon-34.8)*94450, (lat-32)*110890


routes = json.load(open('public/data/v1/routes.json'))['variants']
area = union_all([LineString([xy(*p) for p in r['geometry']['coordinates']]).buffer(335) for r in routes])
prepare(area)
streets, paths = [], []
for kind, width, *coords in json.load(gzip.open('public/ride/corridor.gz')):
    if kind == 2:
        line = LineString([(x/10, y/10) for x, y in zip(coords[::2], coords[1::2])])
        (streets if width >= 35 else paths).append(line)
roads, walks = STRtree(streets), STRtree(paths)
rows = []
sports = {'tennis': 4, 'basketball': 5, 'soccer': 6}


class Details(osmium.SimpleHandler):
    def node(self, n):
        tags = n.tags
        if not tags:
            return
        if tags.get('highway') == 'bus_stop':
            code = 1 if tags.get('shelter') == 'yes' else 2
        elif tags.get('amenity') == 'bench':
            code = 3
        else:
            return
        x, y = xy(n.lon, n.lat)
        if not intersects_xy(area, x, y) or tags.get('indoor') == 'yes':
            return
        p = Point(x, y)
        # Face the nearest sidewalk (benches) or carriageway (bus stops).
        tree = walks if code == 3 else roads
        line = tree.geometries[tree.nearest(p)]
        d = line.project(p)
        a, b = line.interpolate(max(0, d-2)), line.interpolate(d+2)
        angle = math.atan2(b.y-a.y, b.x-a.x)
        if (x-a.x)*math.sin(angle) - (y-a.y)*math.cos(angle) < 0:
            angle += math.pi
        rows.append([code, round(x*10), round(y*10), round(angle*1000)])

    def way(self, w):
        if w.tags.get('leisure') != 'pitch' or w.tags.get('sport') not in sports:
            return
        pts = [xy(n.lon, n.lat) for n in w.nodes if n.location.valid()]
        if len(pts) < 4 or pts[0] != pts[-1]:
            return
        poly = Polygon(pts)
        if not poly.is_valid or not area.contains(poly.centroid) or poly.area < 80:
            return
        rect = poly.minimum_rotated_rectangle
        if poly.area < .9 * rect.area:
            return
        edges = list(rect.exterior.coords)
        a, b = max(zip(edges, edges[1:]), key=lambda pair: math.dist(*pair))
        length = math.dist(a, b)
        angle = math.atan2(b[1]-a[1], b[0]-a[0])
        rows.append([sports[w.tags['sport']], round(rect.centroid.x*10), round(rect.centroid.y*10),
                     round(angle*1000), round(length*10), round(rect.area/length*10)])


Details().apply_file(sys.argv[1], locations=True, idx='sparse_mem_array')
print(Counter(row[0] for row in rows))
with gzip.GzipFile('public/ride/street-details.gz', 'wb', mtime=0) as out:
    out.write(json.dumps(rows, separators=(',', ':')).encode())
