export type Coord = [longitude: number, latitude: number];
export type LineString = { type: 'LineString'; coordinates: Coord[] };
export type Station = { id:number; nameHe:string; nameEn:string; nameAr:string; sortOrder:number; coordinates:Coord };
export type Platform = { id:number; stationID:number; code:number; coordinates:Coord };
export type Variant = {
  id:string; line:string; routeId:number; directionId:number; shapeId:string; platformIds:number[];
  geometry:LineString; tripCount:number; schedule:{min:number;median:number;max:number}[];
};
export type Snapshot = {
  metadata:{extractedAt:string; repository:string; release:{feedDate:string}};
  stations:Station[]; platforms:Platform[]; variants:Variant[]; researchIds:number[];
};
export type Level = 'underground' | 'surface' | 'unknown';
export type OSMWay = { id:number; tags:Record<string,string>; coordinates:Coord[]; nodes:number[] };
export type Portal = { id:number; coordinates:Coord; ways:number[] };
export type OSMData = { ways:OSMWay[]; platforms:OSMWay[]; portals:Portal[]; source:string; sha256:string; timestamp:string };
