---
name: rufreegis
description: Use the Rufreegis map API for geocoding addresses, reverse geocoding, and routing (A to B, multi-stop, optimized delivery order) in Russia (Saint Petersburg and Leningrad Oblast by default), and embed the Rufreegis web map with custom markers. Use when a task needs addresses turned into coordinates, a route between points, the best visiting order for several stops, or a map on a web page without Google/Yandex/2GIS keys.
---

# Rufreegis map API

Free, self-hosted map stack: OpenStreetMap tiles, Valhalla routing, Photon address search, behind one small HTTP API. No API keys. Responses are JSON.

Full endpoint reference with example responses: [reference.md](reference.md). Machine-readable spec: `docs/openapi.yaml` in the repository.

## Before you start

1. Find the API base URL. Default for local `docker compose up` is `http://localhost:8090`. If you do not know it, ask the user. Do not guess a public host.
2. Check it is alive: `GET {base}/health` returns `{"status":"ok"}`.
3. The data only covers the configured region (default Saint Petersburg and Leningrad Oblast, bbox `28.0,58.5,33.2,61.4`). Points outside give `404 no_route`.

## Rules that prevent most mistakes

- **Coordinate order differs by place.** In query strings points are `lat,lon` (`59.8795,30.3195`). In GeoJSON and in the JS SDK they are `[lon, lat]`. Mixing them puts the point in the ocean.
- **Never invent coordinates.** Turn addresses into points with `/geocode` or pass the address string straight to `/route`, which geocodes it for you.
- **Send addresses with the city when possible** (`Московский проспект 168, Санкт-Петербург`). Short queries can match the wrong place. URL-encode query values.
- **Ambiguity is a normal answer, not a failure.** `/route` returns `422 address_ambiguous` with `candidates` when one address exists in several places. Show the candidates to the user or pick by context, then retry with the chosen `lat,lon`.
- **Routes between several points: use `via`, not many calls.** Repeat the parameter: `via=lat,lon&via=lat,lon` (max 18). Add `optimize=true` to let the engine reorder the stops. `from` and `to` stay first and last; for a round trip from a depot set `to` equal to `from`.
- After `optimize=true`, read `via` (already in visiting order) and `order` (original index of each stop). Do not assume the input order.
- `legs[k]` is the distance (m) and duration (s) from stop k-1 to stop k. Sum `legs[0..k]` for the arrival offset at stop k. Service time at stops is not included.
- Rate limit is 120 requests per minute per IP by default (`429 rate_limited`). Batch with `via` instead of looping.
- Distances are meters, durations are seconds. `mode` is `auto`, `pedestrian` or `bicycle`.

## Recipes

Address to coordinates:

```bash
curl -G "$BASE/geocode" --data-urlencode "q=Московский проспект 168, Санкт-Петербург" --data-urlencode "limit=3"
# [{ "label": "...", "lat": 59.87, "lon": 30.31, "type": "house", ... }]
```

Coordinates to address:

```bash
curl "$BASE/reverse?lat=59.8795&lon=30.3195"
```

Route between two points or addresses:

```bash
curl -G "$BASE/route" --data-urlencode "from=Заставская улица 33, Санкт-Петербург" --data-urlencode "to=59.885,30.33" --data-urlencode "mode=auto"
```

Delivery round: depot, several orders, best order, back to the depot:

```bash
curl -G "$BASE/route" \
  --data-urlencode "from=59.8795,30.3195" --data-urlencode "to=59.8795,30.3195" \
  --data-urlencode "via=59.89,30.35" --data-urlencode "via=59.882,30.30" --data-urlencode "via=59.87,30.34" \
  --data-urlencode "optimize=true"
```

Use the response like this: `order` tells which order each `via[k]` was, `legs` gives per-leg time, `distance` and `duration` are totals, `geometry` is a GeoJSON LineString to draw, `steps` are turn-by-turn instructions in the requested `lang` (`ru` default, `en` supported).

## Embedding the map in a web page

```html
<div id="map" style="height:400px"></div>
<script src="https://cdn.jsdelivr.net/npm/@rufreegis/map/dist/rufreegis.iife.js"></script>
<script>
  const map = new Rufreegis.RufreegisMap({
    container: 'map',
    tiles: '/tiles/region.pmtiles',        // your PMTiles file
    entrances: '/tiles/entrances.pmtiles', // optional
    api: 'http://localhost:8090',          // for route/geocode/reverse
    center: [30.32, 59.88], zoom: 14,      // [lon, lat]
  });
  map.route('Заставская 33', 'Московский 168', {
    via: ['Лиговский 50'],
    optimize: true,
    markers: [{ icon: 'store', color: '#f08c00' }, { icon: 'box', color: '#7048e8' }, { icon: 'home', color: '#0ca678' }],
  });
</script>
```

SDK methods: `route(from, to, { via, optimize, mode, markers, fit, lang })`, `clearRoute()`, `geocode(q, { limit })`, `reverse([lon, lat])`, `addMarker([lon, lat], { color, icon, label, size, popup, draggable, element })`, `on('click', ([lon, lat]) => …)`, `setLang(lang)`, `routeMarkers`, `map` (the MapLibre GL instance). Built-in icons: `box home store flag person car bike star pin`; `icon` also accepts an image URL, inline `<svg>` or an emoji. `markers` in `route()` are listed in input order: from, each via as you passed it, to.

The map draws only where tiles exist. Build tiles for the same region as the routing graph, otherwise routes appear on an empty background.

## Errors

| Status | `error` | What to do |
|---|---|---|
| 400 | `from_and_to_required`, `invalid_mode`, `too_many_via`, `q_required`, `lat_and_lon_required` | Fix the request |
| 404 | `address_not_found` (has `role`: from, to, via[i]) | Ask for a clearer address or add the city |
| 404 | `no_route` | A point is outside the region or not reachable on the chosen mode; try another `mode` or point |
| 404 | `nothing_found` (`/reverse`) | No address near that point |
| 422 | `address_ambiguous` | Use `candidates`; retry with coordinates |
| 429 | `rate_limited` | Wait a minute, batch with `via` |
| 502 | `routing_unavailable`, `geocoder_unavailable` | Service is down; report it, do not retry in a tight loop |

## Jams and closures (only if the user manages traffic)

`PUT {base}/traffic` with `{"segments":[{"id":"…","shape":[[lat,lon],…],"speedKmh":12}]}` sets road speeds (`0` closes the road) for every later `/route`; it replaces the previous set, `DELETE {base}/traffic` clears it, `GET` shows it. Shape points are `[lat, lon]`. It changes routing for all users of the API, so do it only when asked. See `/traffic` in [reference.md](reference.md).

## Self-hosting (only if asked)

`docker compose up` starts Valhalla, Photon and the proxy; see `docs/self-hosting.md` and `docs/regions.md` in the repository.
