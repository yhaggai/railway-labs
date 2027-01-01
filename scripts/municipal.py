"""Extract two independent Tel Aviv-Yafo municipal GIS layers for the city view.
From repository root: python scripts/municipal.py /tmp/municipal-cache
Requires requests and shapely. Source and fields based on TLV3D tlv.fetch.ts (MIT).
The downloaded GeoJSON stays in the cache. Output coordinates are local metres.
"""
from pathlib import Path
import gzip
import json
import math
import sys
import time

import requests
from shapely import LineString, Point, Polygon, prepare
from shapely.ops import unary_union
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

ENDPOINT = 'https://gisn.tel-aviv.gov.il/arcgis/rest/services/IView2/MapServer'
cache = Path(sys.argv[1])
cache.mkdir(parents=True, exist_ok=True)
client = requests.Session()
client.mount('https://', HTTPAdapter(max_retries=Retry(total=3, backoff_factor=1, status_forcelist=[429, 502, 503, 504])))

def xy(lon, lat):
    return ((lon-34.8)*94450, (lat-32)*110890)

routes = json.load(open('public/data/v1/routes.json'))['variants']
corridor = unary_union([LineString([xy(*p) for p in r['geometry']['coordinates']]) for r in routes])
near = corridor.buffer(330)
far = corridor.buffer(550)
prepare(near)
prepare(far)

def cells(area):
    for y in range(3202, 3210):
        for x in range(3474, 3481):
            if area.intersects(Polygon([xy(i/100,j/100) for i,j in ((x,y),(x+1,y),(x+1,y+1),(x,y+1))])):
                yield (x/100, y/100, (x+1)/100, (y+1)/100)

def rings(layer, fields, area):
    seen = set()
    for cell in cells(area):
        offset = 0
        while True:
            path = cache / f'{layer}-{cell[0]}-{cell[1]}-{offset}.json'
            if path.exists():
                page = json.loads(path.read_text())
            else:
                q = dict(f='geojson', where='1=1', geometry=','.join(map(str,cell)),
                         geometryType='esriGeometryEnvelope', inSR=4326, outSR=4326,
                         spatialRel='esriSpatialRelIntersects', outFields=fields,
                         resultOffset=offset, resultRecordCount=1000, orderByFields=fields.split(',')[0],
                         maxAllowableOffset=0.000006, geometryPrecision=6)
                response = client.get(f'{ENDPOINT}/{layer}/query', params=q, timeout=80)
                response.raise_for_status()
                page = response.json()
                if 'features' not in page:
                    raise RuntimeError(page.get('error', 'Missing GeoJSON'))
                path.write_bytes(response.content)
                time.sleep(.15)
            for item in page['features']:
                key = item['properties'][fields.split(',')[0]]
                if key in seen or not item['geometry']:
                    continue
                seen.add(key)
                shape = item['geometry']
                polys = [shape['coordinates']] if shape['type']=='Polygon' else shape['coordinates']
                for rings in polys:
                    if not rings or len(rings[0]) < 4:
                        continue
                    poly = Polygon([xy(*p) for p in rings[0]], [[xy(*p) for p in hole] for hole in rings[1:] if len(hole)>=4])
                    if poly.is_valid and area.intersects(poly):
                        yield poly, item['properties']
            count = len(page['features'])
            offset += count
            if not count or (count < 1000 and not page.get('properties', {}).get('exceededTransferLimit')):
                break
        print(layer, cell, len(seen), flush=True)

def buildings():
    for poly, props in rings(513, 'oid_mivne,ms_komot,gova_simplex_2019,t_sug_mivne', far):
        if poly.area < 26 or props['t_sug_mivne'] == 'תחנת אוטובוס':
            continue
        height = props['gova_simplex_2019'] or (props['ms_komot'] or 0)*3.25
        if 2.8 <= height <= 320:
            outline = poly.simplify(.95).exterior.coords
            yield [round(height*10), *[round(n*2) for p in outline[:-1] for n in p]]

def crowns():
    # One or more representative crowns inside each measured canopy patch.
    for poly, _ in rings(574, 'OBJECTID', near):
        if poly.area < 5:
            continue
        if poly.area < 51:
            p = poly.representative_point()
            yield [round(p.x), round(p.y), round(2*math.sqrt(poly.area/math.pi))]
            continue
        xmin,ymin,xmax,ymax = poly.bounds
        prepare(poly)
        for y in range(math.ceil(ymin/5)*5,math.ceil(ymax),5):
            for x in range(math.ceil(xmin/6)*6,math.ceil(xmax),6):
                p = Point(x + (y%10)*.6, y)
                if near.contains(p) and poly.contains(p):
                    yield [round(p.x), y, min(10,round(4+poly.exterior.distance(p)))]

for name,rows in [('heights', buildings()),('canopy',crowns())]:
    data = list(rows)
    print(name, len(data), flush=True)
    with gzip.GzipFile(f'public/ride/{name}.gz','wb',mtime=0) as file:
        file.write(json.dumps(data,separators=(',',':')).encode())
