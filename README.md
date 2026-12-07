# Rufreegis

Free, self-hostable map for the web: vector tiles (OpenMapTiles schema), street names, house numbers, routing and address search. Embeds into any site with one `<script>` and one `<div>`.

> Status: early (0.1). Done: tiles, entrances layer, style, JS SDK, routing (Valhalla), address search (Photon), API proxy, CI. Russian version: [README.ru.md](README.ru.md).

## Quick start

```bash
npm install
tiles/build.sh region.osm.pbf 30.20,59.74,30.46,59.93 demo/public/tiles   # region.pmtiles + entrances.pmtiles
npm run build
npm run dev          # demo at http://localhost:5180
```

## Embed

```js
import { RufreegisMap } from '@rufreegis/map';

const map = new RufreegisMap({
  container: 'map',
  tiles: '/tiles/region.pmtiles',
  entrances: '/tiles/entrances.pmtiles', // optional: entrance numbers and flat ranges
  glyphs: '/glyphs/{fontstack}/{range}.pbf',
  sprite: '/sprite/sprite',
  center: [30.32, 59.88],
  zoom: 16,
  lang: 'ru',
});
map.addMarker([30.32, 59.88], { popup: 'Hello' });
```

## Routing

Routing runs on Valhalla behind a small proxy (`server/proxy`, API in [docs/openapi.yaml](docs/openapi.yaml)).

```bash
mkdir -p data/valhalla && cp region.osm.pbf data/valhalla/   # the graph is built on first start
docker compose up
```

```js
const map = new RufreegisMap({ /* ... */ api: 'http://localhost:8090' });
const route = await map.route([30.3195, 59.8795], [30.33, 59.89], { mode: 'pedestrian' });
```

Modes: `auto`, `pedestrian`, `bicycle`. Points are `[lon, lat]` or an address string:

```js
await map.route('Московский проспект 168', 'Заставская улица 33');
const places = await map.geocode('Московский 168');   // [{ label, lat, lon, ... }]
// several stops: from -> via... -> to
await map.route('Заставская 33', 'Московский 168', { via: ['Лиговский 50', [30.33, 59.9]] });

// marker per stop: colour, icon, size (built-in names: box, home, store, flag, person, car, bike, star, pin)
await map.route(from, to, {
  via: [stop1],
  markers: [{ icon: 'store', color: '#f08c00' }, { icon: 'box', color: '#7048e8' }, { icon: 'home', color: '#0ca678' }],
});
map.addMarker([30.32, 59.88], { icon: '🚚', color: '#495057', size: 34, draggable: true, popup: 'Courier 7' });
const here = await map.reverse([30.32, 59.88]);       // nearest address
```

Jams and closures: `PUT /traffic` with road stretches and speeds (`0` closes the road) changes `/route` and Valhalla's `sources_to_targets` within a second, no restart. Run `scripts/enable-traffic.sh` once after the graph is built; see [docs/traffic.md](docs/traffic.md).

```bash
curl -X PUT http://localhost:8090/traffic -H 'content-type: application/json' \
  -d '{"segments":[{"id":"jam-1","shape":[[59.8512,30.3066],[59.8520,30.3071]],"speedKmh":12}]}'
curl -X DELETE http://localhost:8090/traffic
```

Search runs on [Photon](https://github.com/komoot/photon) with a prebuilt index. Run `scripts/photon-setup.sh` once (downloads the jar and the Russia index, ~3.3 GB) before `docker compose up`.

## For AI agents

Install the skill with one command:

```bash
npx skills add horn1kube/russia-gis-maps          # any agent supported by the skills CLI
claude plugin marketplace add horn1kube/russia-gis-maps && claude plugin install rufreegis@rufreegis   # Claude Code
```

Agents can use the API without reading the code: [llms.txt](llms.txt), the skill in [skills/rufreegis](skills/rufreegis/SKILL.md) (copy the folder into `.claude/skills/` or your agent's skills directory), the [API reference](skills/rufreegis/reference.md) and [OpenAPI](docs/openapi.yaml). Working on the repository itself: [AGENTS.md](AGENTS.md).

## Layout

| Dir | Purpose |
|-----|---------|
| `tiles/` | OSM extract → PMTiles (Planetiler): base map + entrances layer (`entrances.yml`) |
| `style/` | map style builder, `lang` support |
| `glyphs/` | Noto Sans glyph PBFs (SIL OFL) |
| `sprite/` | POI icon sprite generated from Maki (CC0) by `npm run build -w style` |
| `server/` | Valhalla routing proxy (Node, no dependencies) |
| `sdk/` | `@rufreegis/map` (MapLibre GL JS) |
| `demo/` | example page |

## Documentation

- [Geocoding and address search](docs/geocoding.md)
- [Adding a region](docs/regions.md)
- [Self-hosting](docs/self-hosting.md)
- [Live traffic: jams and closures](docs/traffic.md)
- [API (OpenAPI)](docs/openapi.yaml)

## Licenses and attribution

Code: Apache-2.0. Map data © OpenStreetMap contributors (ODbL); schema © OpenMapTiles (CC-BY 4.0). Attribution is built into the widget and must stay visible.
