"""Build ride scenery. python -m pip install osmium shapely
python scripts/corridor.py israel-and-palestine-latest.osm.pbf
Input from download.geofabrik.de/asia, © OpenStreetMap contributors, ODbL 1.0.
Local east/north metres, origin 34.8 E 32 N. Output decimetres.
"""
import sys, json, gzip
import osmium
from shapely import LineString, Polygon, prepare, intersects_xy
from shapely.ops import unary_union, linemerge

def xy(lon,lat):
    return ((lon-34.8)*94450,(lat-32)*110890)

routes=json.load(open('public/data/v1/routes.json'))['variants']
lines=[LineString([xy(*p) for p in v['geometry']['coordinates']]) for v in routes]
area=unary_union([line.buffer(510) for line in lines])
# Keep the full-detail inner extract stable. An independent outer band
# extends the skyline without duplicating buildings or crossing roads.
horizon=unary_union([line.buffer(2200) for line in lines])
prepare(area)
prepare(horizon)
bounds=horizon.bounds
width={'motorway':11,'trunk':10,'primary':9,'secondary':8,'tertiary':7,'residential':6,'unclassified':5,'living_street':4,'service':3.5,'cycleway':2,'footway':1.8,'path':1.4,'pedestrian':4.5,'track':2.2}
features=[]
distant=[]
coast=[]
def number(tag):
    try: return float(tag.strip(' m'))
    except (TypeError,ValueError,AttributeError): return 0

class Extract(osmium.SimpleHandler):
    def way(self,w):
        tags=w.tags
        if tags.get('natural')=='coastline':
            points=[xy(p.lon,p.lat) for p in w.nodes if p.location.valid()]
            if len(points)>1:
                coast.append(LineString(points))
            return
        street=tags.get('highway','').removesuffix('_link')
        if tags.get('tunnel')=='yes' or tags.get('location')=='underground' or number(tags.get('layer'))<0:
            return
        if 'building' in tags and tags['building'] not in ('no','roof','construction'):
            kind=1
        elif street in width and tags.get('area')!='yes':
            kind=8 if tags.get('bridge') in ('yes','viaduct') else 2
        elif tags.get('leisure') in ('park','garden','playground') or tags.get('landuse') in ('grass','forest','recreation_ground','meadow') or tags.get('natural') in ('wood','scrub','grassland'):
            kind=3
        elif tags.get('natural')=='water' or tags.get('waterway')=='riverbank':
            kind=4
        elif tags.get('railway') in ('rail','light_rail'):
            kind=5
        elif tags.get('amenity')=='parking' and tags.get('parking','surface')=='surface':
            kind=6
        elif tags.get('leisure')=='pitch':
            kind=7
        elif tags.get('landuse') in ('farmland','orchard','brownfield'):
            kind=10
        elif tags.get('waterway') in ('river','canal','drain'):
            kind=11
        elif tags.get('landuse')=='construction':
            kind=9
        else: return
        if len(w.nodes)<2 or not w.nodes[0].location.valid(): return
        x,y=xy(w.nodes[0].lon,w.nodes[0].lat)
        if not bounds[0]-1000<x<bounds[2]+1000 or not bounds[1]-1000<y<bounds[3]+1000:return
        if kind==1 and not intersects_xy(horizon,x,y):return
        pts=[xy(p.lon,p.lat) for p in w.nodes if p.location.valid()]
        if kind in (2,5,8,11):
            if len(pts)<2:return
            geom=LineString(pts).simplify(.55)
            if not horizon.intersects(geom):return
            pts=geom.coords
            if kind==11:
                size=number(tags.get('width')) or (3 if tags['waterway']=='drain' else 8)
            elif kind==5:
                size=2.7
            else:
                size=width[street]
                lanes=number(tags.get('lanes'))
                if size>=5 and 1<=lanes<=6:
                    size=lanes*3.25+1
                if tags.get('footway')=='crossing':
                    size=2.5
        else:
            if len(pts)<4 or pts[0]!=pts[-1]:return
            geom=Polygon(pts).simplify(.7)
            if geom.area<13 or not horizon.intersects(geom):return
            pts=list(geom.exterior.coords)[:-1]
            size=min(320,number(tags.get('height')) or 3.2*number(tags.get('building:levels'))) if kind==1 else 0
        close = intersects_xy(area,x,y) if kind==1 else area.intersects(geom)
        if not close:
            # Only broad streets, roofs and land cover survive at this scale.
            if kind in (2,8) and size<4:return
            if kind==1 and geom.area<40 and size<20:return
            simplified=geom.simplify(1.8)
            if kind in (2,5,8,11):
                pts=simplified.coords
            else:
                pts=list(simplified.exterior.coords)[:-1]
                if len(pts)<3:return
        (features if close else distant).append([kind,round(size*10),*[round(v*10) for p in pts for v in p]])
Extract().apply_file(sys.argv[1],locations=True,idx='sparse_mem_array')
# The Mediterranean lies west of the mainland coastline. Close the local
# section offshore so water reaches the edge of every coastal view.
from shapely import box
west,south,east,north=bounds
clip=box(west-5000,south-500,east,north+500)
for shore in linemerge(coast).geoms:
    if shore.bounds[1]>south or shore.bounds[3]<north:continue
    section=shore.intersection(clip).simplify(2)
    if section.geom_type!='LineString':continue
    points=list(section.coords)
    points.extend([(west-5000,points[-1][1]),(west-5000,points[0][1])])
    distant.append([4,0,*[round(v*10) for p in points for v in p]])
from collections import Counter
for name,rows in [('corridor',features),('horizon',distant)]:
    print(name,Counter(row[0] for row in rows))
    with gzip.GzipFile(f'public/ride/{name}.gz','wb',mtime=0) as out:
        out.write(json.dumps(rows,separators=(',',':')).encode())
