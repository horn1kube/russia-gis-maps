# Rufreegis API reference

Base URL: wherever the proxy runs (local default `http://localhost:8090`). `GET` everywhere, plus `PUT` and `DELETE` on `/traffic`. CORS is configurable (`CORS_ORIGINS`). All coordinates are WGS84.

Query strings use `lat,lon`; GeoJSON and the JS SDK use `[lon, lat]`.

## GET /health

`{"status":"ok"}`

## GET /geocode

| Param | Required | Notes |
|---|---|---|
| `q` | yes | Place or address, e.g. `Московский проспект 168` |
| `limit` | no | 1 to 10, default 5 |
| `lang` | no | `ru` (default), `en` |
| `lat`, `lon` | no | Bias point; results near it rank higher |

Returns an array, best first. Duplicates (several shops at one address) are collapsed and a building is preferred.

```json
[{ "label": "Московский проспект, Ближняя Рогатка, Санкт-Петербург", "lat": 59.879534, "lon": 30.3196473,
   "type": "primary", "street": null, "housenumber": null, "city": "Санкт-Петербург", "postcode": "196128" }]
```

`type` is the OSM value (`house`, `apartments`, `primary`, ...). `street`, `housenumber`, `city`, `postcode` can be `null`. Errors: `400 q_required`, `502 geocoder_unavailable`.

## GET /reverse

`lat`, `lon` required, `lang` optional. Returns one `Place` (same shape as above) or `404 nothing_found`.

## GET /route

| Param | Required | Notes |
|---|---|---|
| `from` | yes | `lat,lon` or an address |
| `to` | yes | `lat,lon` or an address |
| `via` | no | Repeat for each stop, max 18, `lat,lon` or an address |
| `optimize` | no | `true` reorders `via` for the shortest trip; `from` and `to` stay fixed |
| `mode` | no | `auto` (default), `pedestrian`, `bicycle` |
| `lang` | no | Language of instructions, `ru` default |

Response:

```json
{
  "mode": "pedestrian",
  "from": { "lat": 59.8795, "lon": 30.3195 },
  "via": [],
  "order": [],
  "to": { "lat": 59.885, "lon": 30.33 },
  "distance": 1222,
  "duration": 891,
  "bbox": [30.319164, 59.879498, 30.330013, 59.885163],
  "geometry": { "type": "LineString", "coordinates": [[30.319367, 59.879498], "..."] },
  "legs": [{ "distance": 1222, "duration": 891 }],
  "steps": [
    { "instruction": "Идите север по пешеходной дорожке.", "distance": 514, "duration": 370, "type": 2, "street": null, "location": [30.319367, 59.879498] }
  ]
}
```

- `distance` m, `duration` s, `bbox` is `[minLon, minLat, maxLon, maxLat]`.
- `via` is in visiting order. `order[k]` is the index in the request's `via` list of `via[k]`. Without `optimize` the order equals the input order.
- `legs` has `via.length + 1` entries: `from` to `via[0]`, then onward, ending at `to`.
- Addresses in `from`, `via`, `to` are resolved server side; the resolved point carries a `label`.
- `steps[].type` is the Valhalla maneuver type; `location` is `[lon, lat]`.

Errors:

- `400`: `from_and_to_required`, `invalid_mode` (with `modes`), `too_many_via` (with `max`).
- `404 address_not_found` (with `role` and `query`), `404 no_route`.
- `422 address_ambiguous` (with `role`, `query`, `candidates` array of `Place`).
- `429 rate_limited`, `502 routing_unavailable`.

## /traffic (live traffic, optional)

Sets speeds on stretches of road; `/route` then avoids jams and closures. Enabled only when the proxy has `TRAFFIC_EXTRACT` (otherwise `501 traffic_disabled`). Details: `docs/traffic.md`.

- `PUT /traffic` replaces the whole set (idempotent). Body: `{"segments":[{"id":"jam-1","shape":[[59.8512,30.3066],[59.8520,30.3071]],"speedKmh":12,"bothDirections":true}]}`. `shape` is `[lat, lon]` points along the road; `speedKmh: 0` closes it; `bothDirections` defaults to `true`. Answer: `{"segments":[{"id":"jam-1","edges":6}]}`; `edges: 0` means the line matched no road.
- `GET /traffic` returns the current set; `DELETE /traffic` resets all speeds.
- With `TRAFFIC_TOKEN` set, `PUT` and `DELETE` need `Authorization: Bearer <token>` (`401 unauthorized`).
- Errors: `400 segments_required | invalid_segment | too_many_segments | too_many_edges | invalid_json`, `413 body_too_large`, `503 traffic_extract_missing`.
- Limits: 200 segments, 500 points each, 20000 edges, applied in under a second.
- Calling Valhalla directly (`route`, `sources_to_targets`): add `"date_time": {"type": 0}`, or live traffic is ignored.

## Limits and configuration

Defaults: 120 requests per minute per IP, 18 `via` points, search limited to `GEOCODE_BBOX` (default `28.0,58.5,33.2,61.4`). Set in `.env`; see `.env.example`.
