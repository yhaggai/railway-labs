import geographic from 'geographiclib-geodesic';
import type { Coord, Level, LineString } from './model.ts';

const { WGS84 } = geographic.Geodesic;
export const turn = (from: number, to: number) => ((to - from + 540) % 360) - 180;
const bearing = (degrees: number) => (degrees + 360) % 360;
export const distance = (a: Coord, b: Coord) => WGS84.Inverse(a[1], a[0], b[1], b[0]).s12!;
export type Interval = { start: number; end: number; level: Level };
export type Position = { coordinates: Coord; meters: number; heading: number };

export class Track {
  readonly geometry: LineString;
  readonly cumulative: number[] = [0];
  readonly segments: { length:number; heading:number }[] = [];
  readonly length: number;
  readonly intervals: readonly Interval[];

  constructor(geometry: LineString, intervals: readonly Interval[] = []) {
    if (geometry.coordinates.some(([lon,lat]) => !Number.isFinite(lon) || !Number.isFinite(lat) || Math.abs(lon)>180 || Math.abs(lat)>90)) throw new Error('Invalid WGS84 coordinates');
    const coordinates = geometry.coordinates.filter((coord,i,all) =>
      !i || coord[0] !== all[i-1][0] || coord[1] !== all[i-1][1]);
    if (coordinates.length < 2) throw new Error('A track requires at least two distinct positions');
    this.geometry = { type:'LineString', coordinates };
    for (let i=1; i<coordinates.length; i++) {
      const [lon1,lat1] = coordinates[i-1];
      const [lon2,lat2] = coordinates[i];
      const solution = WGS84.Inverse(lat1,lon1,lat2,lon2);
      this.segments.push({ length:solution.s12!, heading:solution.azi1! });
      this.cumulative.push(this.cumulative[i-1] + solution.s12!);
    }
    this.length = this.cumulative.at(-1)!;
    this.intervals = intervals;
  }

  at(meters: number): Position {
    if (!Number.isFinite(meters)) throw new Error('Distance must be finite');
    const along = Math.max(0, Math.min(this.length,meters));
    let left=0;
    let right=this.segments.length;
    while (left+1<right) {
      const middle = (left+right) >>> 1;
      if (this.cumulative[middle] <= along) left=middle;
      else right=middle;
    }
    const [lon,lat] = this.geometry.coordinates[left];
    const result = WGS84.Direct(lat,lon,this.segments[left].heading,along-this.cumulative[left]);
    return { meters:along, coordinates:[result.lon2!,result.lat2!], heading:bearing(result.azi2!) };
  }

  project(point: Coord) {
    const coordinates = this.geometry.coordinates;
    let best = { meters:0, squared:Infinity };
    const scale = Math.cos(point[1]*Math.PI/180);
    for (let i=0; i<this.segments.length; i++) {
      const [a,b] = [coordinates[i],coordinates[i+1]];
      const ax=turn(point[0],a[0])*scale, ay=a[1]-point[1];
      const dx=turn(a[0],b[0])*scale, dy=b[1]-a[1];
      const t = Math.max(0,Math.min(1,-(ax*dx+ay*dy)/(dx*dx+dy*dy)));
      const squared = (ax+t*dx)**2+(ay+t*dy)**2;
      if (squared<best.squared) best = { meters:this.cumulative[i]+t*this.segments[i].length, squared };
    }
    const result = this.at(best.meters);
    return { ...result, offset:distance(point,result.coordinates) };
  }

  slice(start: number, end: number): Coord[] {
    const a=this.at(start), b=this.at(end);
    const low=Math.min(a.meters,b.meters), high=Math.max(a.meters,b.meters);
    const inner=this.geometry.coordinates.filter((_,i) => this.cumulative[i]>low && this.cumulative[i]<high);
    return [a.coordinates,...(start>end ? inner.reverse() : inner),b.coordinates];
  }

  curvature(meters: number, window = 20) {
    if (!Number.isFinite(window) || window<=0) throw new Error('Curvature window must be positive and finite');
    const center = this.at(meters).meters;
    const start=this.at(center-window/2), end=this.at(center+window/2);
    const headingChange=turn(start.heading,end.heading);
    return { headingChange, radiansPerMeter: headingChange*Math.PI/180/(end.meters-start.meters) };
  }

  levelAt(meters: number): Level {
    return this.intervals.find(({start,end}) => meters>=start && (meters<end || (meters===end && end===this.length)))?.level ?? 'unknown';
  }

  reverse() {
    return new Track({ type:'LineString', coordinates:this.geometry.coordinates.toReversed() },
      this.intervals.toReversed().map(({start,end,level}) => ({start:this.length-end,end:this.length-start,level})));
  }
}
