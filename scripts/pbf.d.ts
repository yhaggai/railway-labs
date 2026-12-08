declare module 'osm-pbf-parser' {
  import type { Transform } from 'node:stream';
  const parser: {
    BlobParser: new () => Transform;
    BlobDecompressor: new () => Transform;
    PrimitivesParser: new () => Transform & { _osmheader?: { osmosis_replication_timestamp?: number } };
  };
  export default parser;
}
