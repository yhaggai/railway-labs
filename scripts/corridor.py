"""Build ride scenery. python -m pip install osmium shapely
python scripts/corridor.py israel-and-palestine-latest.osm.pbf
Input from download.geofabrik.de/asia, © OpenStreetMap contributors, ODbL 1.0.
Local east/north metres, origin 34.8 E 32 N. Output decimetres.
"""
import sys, json, gzip
import osmium
from shapely import LineString, Polygon, prepare, intersects_xy
from shapely.ops import unary_union

def xy(lon,lat):
    return ((lon-34.8)*94450,(lat-32)*110890)

routes=json.load(open('public/data/v1/routes.json'))['variants']
lines=[LineString([xy(*p) for p in v['geometry']['coordinates']]) for v in routes]
area=unary_union([line.buffer(260) for line in lines])
prepare(area)
bounds=area.bounds
width={'motorway':11,'trunk':10,'primary':9,'secondary':8,'tertiary':7,'residential':6,'unclassified':5,'living_street':4,'service':3,'cycleway':2,'footway':1.6}
features=[]
def number(tag):
    try: return float(tag.strip(' m'))
    except (TypeError,ValueError,AttributeError): return 0

class Extract(osmium.SimpleHandler):
    def way(self,w):
        tags=w.tags
        if 'building' in tags and tags['building'] not in ('no','roof','construction'):
            kind=1
        elif tags.get('highway') in width and tags.get('tunnel')!='yes':
            kind=2
        elif tags.get('leisure') in ('park','garden','playground') or tags.get('landuse') in ('grass','forest','recreation_ground'):
            kind=3
        else: return
        if len(w.nodes)<2 or not w.nodes[0].location.valid(): return
        x,y=xy(w.nodes[0].lon,w.nodes[0].lat)
        if not bounds[0]-1000<x<bounds[2]+1000 or not bounds[1]-1000<y<bounds[3]+1000:return
        if kind==1 and not intersects_xy(area,x,y):return
        pts=[xy(p.lon,p.lat) for p in w.nodes if p.location.valid()]
        if kind==2:
            if len(pts)<2:return
            geom=LineString(pts).simplify(1)
            if not area.intersects(geom):return
            pts=geom.coords
            size=width[tags['highway']]
        else:
            if len(pts)<4 or pts[0]!=pts[-1]:return
            geom=Polygon(pts).simplify(.85)
            if geom.area<18 or not area.intersects(geom):return
            pts=list(geom.exterior.coords)[:-1]
            size=min(300,number(tags.get('height')) or 3.2*number(tags.get('building:levels'))) if kind==1 else 0
        features.append([kind,round(size*10),*[round(v*10) for p in pts for v in p]])
Extract().apply_file(sys.argv[1],locations=True,idx='sparse_mem_array')
print(len(features),'features')
with gzip.GzipFile('public/ride/corridor.gz','wb',mtime=0) as out:
    out.write(json.dumps(features,separators=(',',':')).encode())
