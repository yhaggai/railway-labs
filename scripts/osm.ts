import { createReadStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { writeFile } from 'node:fs/promises';
import parseOSM from 'osm-pbf-parser';
import type { Coord, OSMWay, OSMData } from '../src/model.ts';

type Element = { type:string; id:number; lat:number; lon:number; refs:number[]; tags:Record<string,string> };

export async function extractOSM(path: string, source: string, output: string, sha256: string) {
  const nodes = new Map<number, Coord>();
  const ways: OSMWay[] = [];
  const platforms: OSMWay[] = [];
  const primitives = new parseOSM.PrimitivesParser();
  const parser = [new parseOSM.BlobParser(), new parseOSM.BlobDecompressor(), primitives] as const;
  await pipeline(createReadStream(path), ...parser, async function (batches) {
    for await (const batch of batches) {
      for (const item of batch as Element[]) {
        if (item.type === 'node' && item.lat >= 31.97 && item.lat <= 32.13 && item.lon >= 34.72 && item.lon <= 34.92) {
          nodes.set(item.id, [Number(item.lon.toFixed(7)), Number(item.lat.toFixed(7))]);
        }
        if (item.type !== 'way' || !['light_rail','platform'].includes(item.tags.railway)) continue;
        const coordinates = item.refs.map(id => nodes.get(id));
        if (coordinates.length < 2 || coordinates.some(coord => !coord)) continue;
        const way = { id:item.id, tags:item.tags, nodes:item.refs, coordinates:coordinates as Coord[] };
        (item.tags.railway === 'light_rail' ? ways : platforms).push(way);
      }
    }
  });
  if (!ways.length) throw new Error('No mapped light rail tracks found');
  const endpoints = new Map<number, OSMWay[]>();
  for (const way of ways) {
    for (const id of new Set([way.nodes[0], way.nodes.at(-1)!])) {
      const joined = endpoints.get(id) ?? [];
      joined.push(way);
      endpoints.set(id, joined);
    }
  }
  const tunnel = (way: OSMWay) => way.tags.tunnel === 'yes';
  const portals = [...endpoints].filter(([, joined]) => joined.some(tunnel) &&
    joined.some(way => !way.tags.tunnel || way.tags.tunnel === 'no')).map(([id, joined]) => ({
      id, coordinates:nodes.get(id)!, ways:joined.map(way => way.id),
    }));
  const timestamp = primitives._osmheader?.osmosis_replication_timestamp;
  const data: OSMData = { ways, platforms, portals, source, sha256,
    timestamp: timestamp ? new Date(timestamp * 1000).toISOString() : 'Unavailable in parser header' };
  await writeFile(output, JSON.stringify(data) + '\n');
  console.log('OSM', ways.length, 'track ways,', platforms.length, 'platform ways,', portals.length, 'portals', data.timestamp);
}
