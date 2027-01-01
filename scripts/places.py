"""Supplement the OSM corridor with Hebrew road names, landmarks and trees.
Use the same Geofabrik PBF and dependencies as corridor.py. © OSM contributors, ODbL.
"""
import sys,json,gzip,osmium
from shapely import LineString,prepare,intersects_xy
from shapely.ops import unary_union
def xy(lon,lat):return ((lon-34.8)*94450,(lat-32)*110890)
routes=json.load(open('public/data/v1/routes.json'))['variants']
area=unary_union([LineString([xy(*p) for p in v['geometry']['coordinates']]).buffer(320) for v in routes])
prepare(area)
def inside(x,y):return -8000<x<12000 and -3500<y<14200 and intersects_xy(area,x,y)
out=[]
def name(t):
    s=t.get('name:he') or t.get('name','')
    return s if any('א'<=c<='ת' for c in s) and len(s)<=42 else ''
def place(t):
    return t.get('tourism') in ('museum','attraction','gallery') or t.get('amenity') in ('theatre','marketplace','arts_centre','hospital','university','townhall','cinema','library') or t.get('leisure') in ('park','stadium','garden') or t.get('shop')=='mall' or t.get('historic') in ('monument','castle','ruins') or t.get('place') in ('square','neighbourhood') or t.get('railway')=='station' and t.get('station')!='light_rail'
class Extract(osmium.SimpleHandler):
    def node(self,n):
        if not n.tags:return
        x,y=xy(n.lon,n.lat)
        if not inside(x,y):return
        if n.tags.get('natural')=='tree':out.append(['t','',round(x),round(y)])
        elif place(n.tags) and name(n.tags):out.append(['p',name(n.tags),round(x),round(y)])
    def way(self,w):
        if len(w.nodes)<2 or not w.nodes[0].location.valid():return
        x,y=xy(w.nodes[0].lon,w.nodes[0].lat)
        if not inside(x,y):return
        t=w.tags
        if not name(t) or t.get('tunnel')=='yes' or t.get('layer','').startswith('-') or name(t).startswith('מנהרת'):return
        pts=[xy(n.lon,n.lat) for n in w.nodes if n.location.valid()]
        if len(pts)<2:return
        line=LineString(pts)
        if t.get('highway') in ('motorway','trunk','primary','secondary','tertiary','residential','living_street','pedestrian','unclassified'):
            k='r' if t['highway'] in ('residential','living_street','unclassified') else 'R'
            out.append([k,name(t),*[round(v) for p in line.simplify(2).coords for v in p]])
        elif place(t) or ('building' in t and ('מגדל' in name(t) or 'מרכז' in name(t) or 'קניון' in name(t))):
            p=line.centroid
            out.append(['p',name(t),round(p.x),round(p.y)])
Extract().apply_file(sys.argv[1],locations=True,idx='sparse_mem_array')
from collections import Counter
print(Counter(r[0] for r in out))
with gzip.GzipFile('public/ride/places.gz','wb',mtime=0) as f:f.write(json.dumps(out,ensure_ascii=False,separators=(',',':')).encode())
