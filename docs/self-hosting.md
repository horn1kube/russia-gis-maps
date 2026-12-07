# Self-hosting

## Parts

| Part | What | Port |
|------|------|------|
| Static files | `region.pmtiles`, `entrances.pmtiles` (and the SDK, glyphs, sprite) | any web server |
| `valhalla` | routing engine | 8002 |
| `photon` | address search | 2322 |
| `proxy` | the API the SDK talks to (`server/proxy`) | `PROXY_PORT`, default 8090 |

Only the static files are needed for a plain map. Routing and search are optional.

## Static files

PMTiles are read with HTTP range requests, so the server must support `Range` and, for another origin, CORS. nginx example:

```nginx
location /tiles/ {
    root /srv/rufreegis;
    add_header Access-Control-Allow-Origin "*";
    add_header Access-Control-Allow-Headers "Range";
    add_header Access-Control-Expose-Headers "Content-Range, Content-Length, ETag";
    add_header Cache-Control "public, max-age=86400";
}
```

Any object storage or CDN that supports range requests works as well.

## Start the API

```bash
cp .env.example .env                 # then edit
mkdir -p data/valhalla && cp region.osm.pbf data/valhalla/
scripts/photon-setup.sh russia       # skip if you do not need search
docker compose up -d
```

The graph is built on the first start; check `docker compose logs -f valhalla`. The API is ready when `http://localhost:8090/health` answers. For jams and closures (`PUT /traffic`) run `scripts/enable-traffic.sh` once after that, see [traffic.md](traffic.md).

## Settings (`.env`)

| Variable | Meaning |
|----------|---------|
| `CORS_ORIGINS` | Sites allowed to call the API, comma separated. Set it to your domains in production. `*` allows everyone |
| `RATE_LIMIT_PER_MINUTE` | Requests per IP per minute, `0` turns the limit off |
| `GEOCODE_BBOX` | Search area, see [geocoding.md](geocoding.md) |
| `PROXY_PORT` | Host port of the API |
| `TRAFFIC_TOKEN` | Bearer token for `PUT` and `DELETE /traffic`; empty means no check. Set it when the API is public |
| `PHOTON_HEAP`, `VALHALLA_THREADS` | Memory and threads |

Behind a reverse proxy or load balancer the rate limit sees the proxy's address, not the client's; limit at the edge in that case.

## Embedding

```html
<div id="map" style="height:400px"></div>
<script src="https://cdn.jsdelivr.net/npm/@rufreegis/map@0.1/dist/rufreegis.iife.js"></script>
<script>
  new Rufreegis.RufreegisMap({ container: 'map', tiles: 'https://example.com/tiles/region.pmtiles',
                               center: [30.32, 59.88], zoom: 15 });
</script>
```

Glyphs and the icon sprite are loaded from the `assets/` folder next to the script (on jsDelivr it ships with the package). If you host the files yourself, keep `dist/` and `assets/` side by side, or pass `glyphs` and `sprite` explicitly. Through a bundler, `npm i @rufreegis/map` and `import { RufreegisMap } from '@rufreegis/map'`.

## Attribution

The map shows "© OpenStreetMap contributors · OpenMapTiles". The licences (ODbL, CC-BY 4.0) require it; do not hide it.

## Updating data

| Data | How |
|------|-----|
| Tiles, entrances | rebuild with `tiles/build.sh` on a fresh extract, replace the files |
| Routing graph | replace the pbf, delete the old graph together with `traffic.tar` and `traffic.tar.state.json` (see [regions.md](regions.md)), restart `valhalla`, run `scripts/enable-traffic.sh` |
| Search index | delete `data/photon/photon_data`, run `scripts/photon-setup.sh` again |
