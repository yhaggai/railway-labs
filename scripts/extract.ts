import { DatabaseSync } from 'node:sqlite';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createReadStream, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { extractOSM } from './osm.ts';
import { Open } from 'unzipper';
import { parse } from 'csv-parse';
import type { Coord, Station, Platform, Variant } from '../src/model.ts';

const directory = process.argv.slice(2).find(arg => !arg.startsWith('--')) || '.cache';
const output = 'public/data/v1';
const nationalURL = 'https://gtfs.mot.gov.il/gtfsfiles/israel-public-transportation.zip';
const osmURL = 'https://download.geofabrik.de/asia/israel-and-palestine-latest.osm.pbf';
const commit = '54d3cda13b513db99a5eae62c4eeb6db3ac54ff0';
await mkdir(directory, { recursive: true });
await mkdir(output, { recursive: true });
const manifest = JSON.parse(await readFile('scripts/source-manifest.json', 'utf8'));
async function artifact(name: string, url: string) {
  const path = directory + '/' + name;
  if (process.argv.includes('--download') && !existsSync(path)) {
    execFileSync('curl', ['-fLsS', '--retry', '2', '-o', path + '.partial', url], { stdio: 'inherit' });
    const { rename } = await import('node:fs/promises');
    await rename(path + '.partial', path);
  }
  return path;
}
async function sha(path: string) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest('hex');
}
const schedulePath = await artifact('schedule.gz', manifest.url);
const nationalPath = await artifact('national.zip', nationalURL);
const osmPath = await artifact('israel.pbf', osmURL);
const nationalSha256 = await sha(nationalPath);
if (nationalSha256 !== '7c0c1110861ef767839d94cd41ca53a508c5c049ab8d4bb4325765c0104012fd') {
  throw new Error('The Ministry URL rotates. Supply the pinned archive for the 2026-12-07 feed.');
}
const osmChecksum = '922c19b9a3435a3256a0bbd104d48cd06401da251c347630038d3877949ef090';
if (await sha(osmPath) !== osmChecksum) throw new Error('The Geofabrik URL rotates. Supply the pinned OSM extract.');
if (await sha(schedulePath) !== manifest.sha256) throw new Error('Unexpected SQLite artifact checksum.');
await writeFile(directory + '/schedule.sqlite', gunzipSync(await readFile(schedulePath)));
const db = new DatabaseSync(directory + '/schedule.sqlite', { readOnly: true });
const archive = await Open.file(nationalPath);
function entry(name: string) {
  const file = archive.files.find(file => file.path === name + '.txt');
  if (!file) throw new Error('Missing ' + name);
  return file;
}
const dateTime = entry('stop_times').lastModifiedDateTime;
const expected = manifest.feedDate.slice(0,16).replace(/[-T:]/g, '');
const dosDateTime = (dateTime as Date).toISOString().slice(0, 16).replace(/[-T:]/g, '');
if (dosDateTime !== expected) throw new Error(`Ministry archive date ${dosDateTime} differs from pinned release ${expected}. Use the matching archived ZIP.`);
async function* rows(name: string): AsyncGenerator<Record<string,string>> {
  yield* entry(name).stream().pipe(parse({ bom: true, columns: true, relax_quotes: true }));
}
const stations = (db.prepare('SELECT * FROM stations ORDER BY sortOrder').all() as unknown as (Omit<Station,'coordinates'> & {latitude:number;longitude:number})[]).map(
  ({ latitude, longitude, ...station }): Station => ({ ...station, coordinates: [longitude, latitude] }));
const platformRows = db.prepare('SELECT * FROM platforms').all() as unknown as Omit<Platform,'coordinates'>[];
const platformById = new Map(platformRows.map(p => [p.id, p]));
const platforms: Platform[] = [];
for await (const stop of rows('stops')) {
  const platform = platformById.get(Number(stop.stop_id));
  if (!platform) continue;
  if (platform.stationID !== Number(stop.stop_code)) throw new Error('Platform stop code differs');
  platforms.push({ ...platform, coordinates: [Number(stop.stop_lon), Number(stop.stop_lat)] });
}
if (platforms.length !== platformRows.length) throw new Error('Some platform coordinates are missing');
for (const station of stations) {
  const matching = platforms.filter(p => p.stationID === station.id);
  if (!matching.length || station.coordinates.some((value, axis) =>
    Math.abs(value - matching.reduce((sum, p) => sum + p.coordinates[axis], 0) / matching.length) > 1e-9)) {
    throw new Error('Station centroid differs from Ministry platform coordinates: ' + station.id);
  }
}
const trips = new Map(db.prepare('SELECT t.id, t.lineID, t.directionID, l.shortName FROM trips t JOIN lines l ON t.lineID=l.id').all().map(
  row => [String(row.id), { routeId:Number(row.lineID), directionId:Number(row.directionID), line:String(row.shortName) }]));
const tripShapes = new Map<string, string>();
for await (const trip of rows('trips')) {
  const known = trips.get(trip.trip_id);
  if (!known) continue;
  if (known.routeId !== Number(trip.route_id) || known.directionId !== Number(trip.direction_id) || !trip.shape_id) throw new Error('Trip differs from release');
  tripShapes.set(trip.trip_id, trip.shape_id);
}
if (tripShapes.size !== trips.size) throw new Error('Some trip shapes are missing');
const shapeIds = new Set(tripShapes.values());
const shapes = new Map<string, {sequence:number; coord:Coord}[]>();
for await (const point of rows('shapes')) {
  if (!shapeIds.has(point.shape_id)) continue;
  const points = shapes.get(point.shape_id) ?? [];
  points.push({ sequence: Number(point.shape_pt_sequence), coord: [Number(point.shape_pt_lon), Number(point.shape_pt_lat)] });
  shapes.set(point.shape_id, points);
}
const groups = new Map<string, {variant: Variant; timings: number[][]}>();
const stops = db.prepare('SELECT platformID, arrival, departure FROM stopTimes WHERE tripID=? ORDER BY sequence');
for (const [id, trip] of trips) {
  const shapeId = tripShapes.get(id)!;
  const times = stops.all(id);
  if (!times.length) throw new Error('Trip has no scheduled stops');
  const platformIds = times.map(time => Number(time.platformID));
  const groupId = [trip.routeId, trip.directionId, shapeId, ...platformIds].join('-');
  if (!groups.has(groupId)) {
    const points = shapes.get(shapeId);
    if (!points || points.length < 2) throw new Error('Missing shape ' + shapeId);
    groups.set(groupId, {
      variant: { id: String(groups.size + 1), ...trip, shapeId, platformIds,
        geometry: { type:'LineString', coordinates: points.toSorted((a,b) => a.sequence-b.sequence).map(p => p.coord) },
        tripCount: 0, schedule: [] },
      timings: platformIds.slice(1).map(() => []),
    });
  }
  const group = groups.get(groupId)!;
  group.variant.tripCount++;
  group.timings.forEach((values, i) => values.push(Number(times[i+1].arrival) - Number(times[i].departure)));
}
const variants = [...groups.values()].map(({variant,timings}) => ({
  ...variant, schedule: timings.map(values => {
    values.sort((a,b) => a-b);
    return { min: values[0], median: values[Math.floor(values.length / 2)], max: values.at(-1)! };
  }),
}));
const researchIds = [20711,20713,20715,20717,20719,36309,36313,36322,36347,36370];
const metadata = { schemaVersion: 1, extractedAt: new Date().toISOString(), release: manifest,
  repository: 'https://github.com/ofermeroz/israel-lightrail-gtfs/tree/' + commit,
  nationalURL, nationalSha256 };
await writeFile(output + '/routes.json', JSON.stringify({ metadata, stations, platforms, variants, researchIds }) + '\n');
await writeFile(output + '/routes.geojson', JSON.stringify({ type:'FeatureCollection', features: variants.map(
  ({geometry,id,line,routeId,directionId,shapeId,platformIds}) => ({ type:'Feature', geometry,
    properties:{id,line,routeId,directionId,shapeId,platformIds} })) }) + '\n');
console.log(variants.map(v => [v.id,v.line,v.routeId,v.directionId,v.shapeId,v.platformIds.length,v.geometry.coordinates.length,v.tripCount]));
await extractOSM(osmPath, osmURL, output + '/osm.json', osmChecksum);
await import('./validate.ts');
