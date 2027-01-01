"""Add crown samples outside the Tel Aviv-Yafo survey.
Run from repo root: python scripts/regional_canopy.py /tmp/ride-cache
Dependencies: numpy, scipy, shapely, rasterio, requests. See README for attribution.
"""
import gzip
import json
import sys
from pathlib import Path

import numpy as np
import rasterio
import requests
from rasterio.windows import Window
from scipy import ndimage
from shapely import box, LineString, intersects_xy, prepare, transform, union_all
from shapely.geometry import shape

cache = Path(sys.argv[1])
cache.mkdir(parents=True, exist_ok=True)
base = 'https://dataforgood-fb-data.s3.amazonaws.com/forests/v2/global/dinov3_global_chm_v2_ml3/chm'
city = 'https://gisn.tel-aviv.gov.il/arcgis/rest/services/IView2/MapServer/890/query?f=geojson&where=1%3D1&outSR=4326'


def fetch(name, url):
    path = cache / name
    if not path.exists():
        response = requests.get(url, timeout=120)
        response.raise_for_status()
        path.write_bytes(response.content)
    return path


def local(coords):
    return (coords - [34.8, 32]) * [94450, 110890]


routes = json.loads(Path('public/data/v1/routes.json').read_text())['variants']
lines = [LineString(local(np.array(r['geometry']['coordinates']))) for r in routes]
municipal = json.loads(fetch('city.json', city).read_text())
boundary = union_all([transform(shape(f['geometry']), local) for f in municipal['features']])
area = union_all([line.buffer(335) for line in lines]).difference(boundary)
prepare(area)


def samples(src):
    # Work in native Web Mercator pixels (~1 m here). A halo gives maxima
    # and crown widths the same neighbors on both sides of a block edge.
    grid = src.transform
    col = np.arange(src.width) + .5
    row = np.arange(src.height) + .5
    x = (np.degrees((grid.c + col * grid.a) / 6378137) - 34.8) * 94450
    y = (np.degrees(np.arctan(np.sinh((grid.f + row * grid.e) / 6378137))) - 32) * 110890
    for _, window in src.block_windows(1):
        i, j = window.toslices()
        if not area.intersects(box(x[j.start]-1, y[i.stop-1]-1, x[j.stop-1]+1, y[i.start]+1)):
            continue
        pad = 10
        data = src.read(1, window=Window(j.start-pad, i.start-pad, window.width+2*pad,
                                         window.height+2*pad), boundless=True)
        # Prefer the interior of each connected crown to a thin overhang.
        radius = ndimage.distance_transform_edt(data >= 3)
        score = ndimage.gaussian_filter(data.astype('f'), 1) + np.minimum(radius, 5)
        peak = (data >= 4) & (radius >= 1.4) & (score == ndimage.maximum_filter(score, 5))
        a, b = np.nonzero(peak[pad:-pad, pad:-pad])
        east, north = x[j][b], y[i][a]
        for k in np.flatnonzero(intersects_xy(area, east, north)):
            r, c = a[k]+pad, b[k]+pad
            yield [round(float(east[k])), round(float(north[k])),
                   round(min(12, 2*radius[r,c])), int(data[r,c])]


rows = []
for tile in ('1221122232.tif', '1221122233.tif'):
    with rasterio.open(fetch(tile, f'{base}/{tile}')) as src:
        rows.extend(samples(src))
# Later overhead observations give crown diameter but not height. Estimate
# the latter from local CHM samples of similar size, retaining the 4-column
# format used for the rest of the regional layer.
observations = json.loads(Path('scripts/railside-trees.json').read_text())
removed = {tuple(point) for area in observations for point in area['remove']}
rows = [row for row in rows if tuple(row[:2]) not in removed]
added = [point for area in observations for point in area['add']]
heights = {d: round(float(np.median([h for _, _, width, h in rows if abs(width-d) <= 1])))
           for d in {point[2] for point in added}}
rows.extend([x, y, d, heights[d]] for x, y, d in added)
print('Regional canopy samples:', len(rows))
with gzip.GzipFile('public/ride/regional-canopy.gz', 'wb', mtime=0) as out:
    out.write(json.dumps(rows, separators=(',', ':')).encode())
