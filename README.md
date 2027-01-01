# Railway Lab

Railway Lab is a tracker and explorer for the Tel Aviv Red Line. It loads a versioned geographic snapshot in the browser and uses Leaflet and OpenStreetMap for the map. The train slider moves a marker along the selected directional GTFS shape. Position estimation runs in the browser.

## Run locally

Use Node.js 24 or later and npm.

```sh
npm ci
npm test
npm run build
npm run dev
```

Vite serves the app on port 3000. It can also serve the production build with `npm exec vite preview`. The snapshot remains usable without an Internet connection once the application is served locally. Basemap tiles require connectivity to OpenStreetMap.

Use **Full Red Line** to see the network and **Research segment** for the ten-stop journey. The active service variant determines station order, platform locations, and distance zero. Click a station or the track to inspect it. The distance slider is relative to the current view, and the inspection details use cumulative distance from the beginning of the service shape. The OSM overlay shows the mapped parallel rails and nearby platform ways at close zoom.

## Data sources and versioning

- The primary project provides the schema v2 SQLite release, including station translations, platform IDs, service patterns, and scheduled arrivals and departures. The release manifest pins the exact artifact and checksum. Upstream `linePaths` simplifies one shape per route to about 4 m, so the app uses the original Ministry shape points. [Upstream source and schema](https://github.com/ofermeroz/israel-lightrail-gtfs/tree/54d3cda13b513db99a5eae62c4eeb6db3ac54ff0)
- The Ministry national GTFS ZIP provides every shape point in sequence and the original platform coordinates. Its archive timestamp agrees with the SQLite feed date, 2026-12-07 at 19:39 Israel time. The release covers 2026-12-08 to 2027-01-07. Use of the GTFS data is subject to Ministry terms. [Ministry GTFS documentation and terms](https://www.gov.il/he/pages/gtfs_general_transit_feed_specifications)
- The regional OpenStreetMap extract published by Geofabrik has a replication timestamp of 2026-12-07 21:21:35 UTC. OSM data is © OpenStreetMap contributors and available under the ODbL. Application tiles are attributed on the map. [Geofabrik extract](https://download.geofabrik.de/asia/israel-and-palestine.html) · [OSM copyright and license](https://www.openstreetmap.org/copyright)

The files under `public/data/v1` were extracted on 2026-12-08. The normalized JSON includes the full extraction timestamp, upstream commit, manifest and Ministry ZIP hash. The OSM JSON includes the URL, replication timestamp and PBF hash.

| File | Contents |
| --- | --- |
| `routes.json` | 34 stations, 68 platforms, six service/direction patterns, raw GTFS geometry and scheduled travel-time summaries |
| `routes.geojson` | One WGS84 LineString per observed service/direction pattern |
| `osm.json` | OSM rail ways, platform ways, track tags, and nodes where mapped tunnel and open ways meet |
| `comparison.json` | Per-direction offsets, flags, platform proximity checks and classified GTFS distance intervals |

## Rebuild the snapshot

```sh
npm run extract -- .cache --download
npm run validate
```

The extraction is TypeScript and runs directly in Node.js. It uses `curl` for downloads and streams the ZIP tables required for the join. To use archived inputs, put `schedule.gz`, `national.zip`, and `israel.pbf` in one directory and pass that directory to `npm run extract`. The Ministry and Geofabrik download URLs rotate, so rebuilding v1 after a feed change requires archived copies matching the pinned checksums. Extraction rejects newer artifacts instead of combining feeds. The versioned normalized snapshot is included for setup and everyday use.

The script joins release trips to the original `shape_id` and release platform IDs to Ministry `stop_id`. Station IDs in the release are GTFS `stop_code`. Every station centroid is checked against the mean of its Ministry platform coordinates. Trips are grouped by route ID, direction ID, shape ID and ordered platform IDs. Travel times use scheduled arrival at the next stop minus scheduled departure at the current stop, summarized as minimum, upper median and maximum. R2 had 15 trips in one direction and one in the other in this snapshot.

## Research journey

This is a contiguous R1 stop sequence in the eastbound release trips, with the reverse sequence in westbound trips. It measures about 8.00 km along GTFS shape 136681. The English spellings below are from the source. Coordinates are station centroids. The app uses the platform coordinates for map markers and station distance projections.

| Station | Hebrew | Station code | Latitude | Longitude | GTFS platform IDs |
| --- | --- | ---: | ---: | ---: | --- |
| Arlozorov | ארלוזורוב | 20711 | 32.081554 | 34.796524 | 49093, 49110 |
| Abba Hillel | אבא הלל | 20713 | 32.082911 | 34.802729 | 49101, 49150 |
| Bialik | ביאליק | 20715 | 32.087285 | 34.812850 | 49094, 49145 |
| Ben Gurion | בן גוריון | 20717 | 32.091009 | 34.823592 | 49146, 49151 |
| Aharonovich | אהרונוביץ׳ | 20719 | 32.092685 | 34.838868 | 49095, 49117 |
| Shenkar | שנקר | 36309 | 32.092669 | 34.853254 | 49097, 49128 |
| Shaham | שחם | 36313 | 32.091952 | 34.861300 | 49129, 49140 |
| Beilinson | בלינסון | 36322 | 32.091462 | 34.866804 | 49107, 49141 |
| Dankner | דנקנר | 36347 | 32.090949 | 34.872167 | 49130, 49142 |
| Kroll | קרול | 36370 | 32.091913 | 34.877506 | 49098, 49120 |

## Geographic validation

The validator samples each GTFS shape every 10 m and measures horizontal offsets to the nearest OSM way tagged as Red Line. In the table, the values are ranges across both directions. Samples beyond 20 m retain their coordinates and chainage in `comparison.json`.

| Service | Median GTFS → OSM | 95th percentile | Maximum |
| --- | ---: | ---: | ---: |
| R1 | 2.13–2.14 m | 4.09–4.10 m | 9.73–9.77 m |
| R2 | 2.32 m | 5.20–5.23 m | 26.31–26.35 m |
| R3 | 2.44–2.45 m | 8.48 m | 26.35–26.40 m |

- Closest alignment is within a few meters along most tagged tracks, including many curves. The largest local disagreements occur on R2 and R3 near the Kiriyat Arieh terminal and the curve north from Aharonovich toward the branch. GTFS vertices can be up to about 644 m apart. Curvature describes the digitized polyline, so it cannot resolve bends between those points.
- GTFS has direction-specific shape IDs, station platform IDs and stop order. The 95th-percentile separation of opposite GTFS shapes is 0 m to centimeter precision in every variant, even where OSM maps separate rails. The app retains GTFS service shapes as the distance reference and uses the overlay to expose the physical track separation.
- A GTFS interval takes its level from a nearby OSM way when its sample is within 18 m, local headings differ by at most 35° modulo 180°, and no candidate with a conflicting level is within 4 m of the best match. Underground evidence is `tunnel=yes`. Open track is based on mapped light-rail geometry without tunnel or negative-layer tags. Other samples are labeled unknown. This is a 10 m sampled classification, with about 40–60 m of unknown coverage per R1 direction and roughly 299–310 m per R2/R3 direction.
- Ten mapped transition nodes come from shared endpoints of open and `tunnel=yes` track ways. They include the western portal at Elifelet, northeastern portals on the two branches, and transitions at the short mapped tunnel east of Beilinson. The markers are drawn at the original OSM nodes for each track. Classified GTFS intervals are a horizontal map comparison and can shift relative to those markers. Tunnel depth, surveyed boundary chainage and independent verification of portal accuracy are unavailable.
- Every scheduled platform projects to within 3.31 m of its GTFS shape. The OSM platform overlay shows nearby `railway=platform` ways. Some GTFS platforms have no nearby platform way in this extract, especially underground. The comparison reports geometric proximity to the nearest extracted platform way, which can be unrelated. Station-platform identity is derived from GTFS.

## Architecture

- `src/model.ts` declares data shapes and keeps coordinate order explicit. GeoJSON positions are `[longitude, latitude]`.
- `src/track.ts` provides WGS84 ellipsoidal segment lengths, geodesic interpolation and headings via GeographicLib. Closest-track selection uses a local tangent approximation for the short segments, then evaluates the selected chainage geodesically. Curvature is signed heading change in radians per meter over a configurable window. Reversal remaps cumulative distances and level intervals.
- `src/routes.ts` associates projected directional platforms, schedules, and the research range with a track.
- `src/Map.tsx` and `src/main.tsx` render the map and inspection controls. The geographic engine and model can be imported without a browser or Leaflet. Future recordings can refer to the snapshot, route ID, shape ID and chainage.

### Passenger tracker (experimental)

Use HTTPS in Android Chrome, grant precise location and motion, and keep the screen on. Live starts collecting on page load. **Save recording JSON** downloads a local snapshot containing raw GPS, acceleration, rotation, gravity, manual markers and the exact filter input sequence. Save before closing or refreshing. A short same-tab reload can warm up the engine from up to five minutes of sessionStorage observations, but does not restore unsaved raw samples. No cloud upload is configured in this checkout. Location files are sensitive. Keep them outside Git.

Replay accepts saved snapshots and legacy Sensor Recorder exports. Generic Sensors can have an uptime clock. For clearly incompatible clocks the importer estimates a common offset from the first co-started samples, with DeviceMotion preferred when available. Legacy GPS beyond session end is excluded, not shifted to match annotations. Detection confidence is heuristic. A parallel road can resemble rail travel. Shared track can identify a direction without resolving the service. The displayed variant is a geometry reference until branches separate.

Run Node 24 commands from the project root.

- `npm test` runs unit and controlled tracking regressions.
- `node scripts/benchmark.ts` runs synthetic journeys on the GTFS shapes.
- `node scripts/benchmark.ts /path/to/recording.json 1 23` additionally evaluates the Bialik to Kiriyat Arieh journey assuming consecutive arrivals starting at Ben Gurion (zero-based stop 23 in variant 1). Supply the reference variant and first marked stop for other files. Labels never enter the filter. The report compares next-station calls 10 s before taps, arrival delays within ±45 s and along-track distance errors at taps including uncertain estimates. Reset times measure delay to any station prediction, not necessarily a correct one.

For missing arrival taps, pass explicit zero-based stop indices in marker order. Example for the westbound recording with only a departure tap at Ben Gurion, inferred from the location sequence, is `node scripts/benchmark.ts /path/to/ride.json 6 2,4,5,6,7,8,9,10,11`. The tracker uses no manual labels. During station dwell the large title shows the current station. Amber progress estimates travel from motion and elapsed running time after departure. It stays below 100% until the engine detects arrival. The green bar then holds at 100% for the completed leg until departure. GPS progress uses distance along the route.

## The city above the ride

Open `/#ride` for an explicit moving demo without a location request, or `/#follow` to track live. Use Chrome with WebGL 2. Drag to orbit, pinch or scroll to zoom. Use the four-corner button for an unobstructed view and tap again to restore the overlays. The presets reset the viewing angle relative to the direction of travel. The camera stays above ground through tunnels. A dot marks the surface projection of the estimated position. A dashed line indicates the route ahead. Labels show nearby mapped streets and landmarks in Hebrew. The camera follows the active tracking state, including marked estimates during GPS loss, and waits if that state has no fix. Demo movement and stops are simulated independently and never enter sensor logs. To inspect a JSON recording, load it in Replay, open the 3D camera, then play or seek. Closing the camera leaves the tracker mounted.

The perspective controls and sunlight setup adapt [TLV3D's interactive lab](https://github.com/yhaggai/tlv3d/tree/interactive-city-lab) (Isometric City, MIT, © Dmytro Krasun). See [license](public/ride/TLV3D-LICENSE.txt) and [upstream credits](public/ride/TLV3D-ATTRIBUTION.md). No painted tiles or private archives are required.

The [corridor](public/ride/corridor.gz) and [places](public/ride/places.gz) datasets are © OpenStreetMap contributors, distributed under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Source is the [Geofabrik Israel and Palestine extract](https://download.geofabrik.de/asia/israel-and-palestine.html), replication timestamp 2026-12-31T21:24:20Z. Rebuild by running [scripts/corridor.py](scripts/corridor.py) and [scripts/places.py](scripts/places.py) from the repository root, each with the same PBF path as its argument.

The 3D corridor follows all six GTFS variants, including Kiryat Aryeh. It extends approximately 510 m to either side of the tracks. The renderer draws a local patch and reuses its shadow map as the camera moves. Roads, pedestrian bridges, paths, parks, parking lots, tracks and waterways use simplified OSM geometry. The camera follows the directional GTFS shapes at ground level. All assets for the default local scene ship with the app and must finish loading before losing connectivity.

### Optional municipal 3D scan

Open `/#scan` for a moving demo at Azrieli with the experimental scan enabled. This demo requests tiles for a simulated position without requesting GPS. In `/#ride`, `/#follow` or Replay, select **סריקה עירונית** and then **הפעלת סריקה** to opt in. Switching from the demo to the tracker disables the scan. Tap the same layer button to turn it off. **HD** requests more detailed nearby surfaces and increases rendering resolution on high-density screens. It can use significantly more mobile data and GPU memory.

The [Tel Aviv-Yafo Municipality scene](https://www.arcgis.com/home/item.html?id=802250617f91428790041def04b96183) is a textured 3D mesh created with ContextCapture. Coverage is partial even in central Tel Aviv. Imagery may be older than the map, with visible seams and incomplete façades. Only the camera position follows the journey in real time. The app streams native I3S geometry and JPEG textures directly from ArcGIS. It draws the local scene under gaps and continues locally outside coverage or if loading fails. Requests omit credentials and referrer, but the tile IDs and client IP may reveal the approximate location to the provider.

This is a noncommercial viewing experiment. See [Esri terms](https://www.esri.com/content/dam/esrisites/en-us/media/legal/terms-and-conditions/website-terms.pdf), especially sections 2.2, 2.3 and 2.6. The item has no specific redistribution or commercial license listed. Check with the rights holders before any such use. The repository and build contain no municipal scan tiles. The viewer does not export them or send them to AI services.

### Local sources and visual accuracy

The [building survey](public/ride/heights.gz) and [canopy samples](public/ride/canopy.gz) are separate extracts from the [Tel Aviv-Yafo Municipality](https://opendatasource.tel-aviv.gov.il/). Source layers are [513, buildings](https://gisn.tel-aviv.gov.il/arcgis/rest/services/IView2/MapServer/513) and [574, 2024 tree canopy](https://gisn.tel-aviv.gov.il/arcgis/rest/services/IView2/MapServer/574). To refresh these, install Python packages `requests` and `shapely`, then run `python scripts/municipal.py /tmp/tlv-cache` with an empty cache. The extractor uses the 2019 height field where available and storey counts elsewhere. Canopy polygons supply representative crown positions and diameters. They do not count individual trees.

The viewer prefers separate OSM podium and tower geometry and fills gaps with municipal data where available. It rejects some implausible heights and estimates the heights of unmeasured buildings. Façades, windows, equipment, planting outside surveyed areas, vehicles and the lighting are illustrative. Terrain is flat. Glass reflections approximate the neighboring roofs and streets using the local height field. This scene uses no photogrammetry or live street imagery.

Surface textures are [Aerial Asphalt 01](https://polyhaven.com/a/aerial_asphalt_01), [Concrete Floor Worn 02](https://polyhaven.com/a/concrete_floor_worn_02) and [Aerial Grass Rock](https://polyhaven.com/a/aerial_grass_rock) from [Poly Haven, CC0](https://polyhaven.com/license), packaged locally as WebP from the 1K diffuse maps.
