# Live traffic (road speeds and closures)

`PUT /traffic` sets the speed on stretches of road: a jam (for example 12 km/h on a 60 km/h road) or a closure (`speedKmh: 0`). `/route` and Valhalla's own `route` and `sources_to_targets` then use these speeds. Changes apply in well under a second, without rebuilding tiles or restarting anything. Русская версия: [traffic.ru.md](traffic.ru.md).

## How it works

Valhalla's live traffic: next to the routing tiles lies `traffic.tar`, which holds one 8-byte speed record for every directed edge of the graph. Valhalla memory-maps it and reads it on every request. For each segment the proxy finds the edges under the line with `trace_attributes` (both directions unless `bothDirections` is `false`), writes the speeds into the file, and restores the previous value of edges that left the set. The applied set and the original bytes are kept in `traffic.tar.state.json`, so `GET` and `DELETE` keep working after a proxy restart.

## Turning it on

`docker-compose.yml` already has what is needed: `traffic_name: "traffic"` for Valhalla (the file is `data/valhalla/traffic.tar`) and, for the proxy, the `data/valhalla` volume plus `TRAFFIC_EXTRACT=/valhalla-data/traffic.tar`. After the graph is built, run once:

```bash
scripts/enable-traffic.sh
```

It builds `traffic.tar` if it is missing (valhalla-scripted creates it only together with the tiles tar, so a graph built earlier has none), sets `service_limits.max_timedep_distance_matrix` in `valhalla.json` (default 0, which makes `sources_to_targets` ignore time and therefore traffic), and restarts Valhalla and the proxy. Running it again is safe.

Without `TRAFFIC_EXTRACT` the endpoint answers `501 traffic_disabled`; with the variable set but no file, `503 traffic_extract_missing`.

Set `TRAFFIC_TOKEN` in `.env` when the API is reachable by others: `PUT` and `DELETE` then require `Authorization: Bearer <token>`. `GET` stays open.

## API

```http
PUT /traffic
Content-Type: application/json

{
  "segments": [
    { "id": "any-string", "shape": [[59.8512, 30.3066], [59.8520, 30.3071]], "speedKmh": 12 },
    { "id": "closed-1", "shape": [[59.84, 30.30], [59.85, 30.31]], "speedKmh": 0, "bothDirections": false }
  ]
}
```

| Field | Meaning |
|-------|---------|
| `id` | Any unique string, returned as is |
| `shape` | Line along the road, `[lat, lon]` points, at least 2. Points along the road are enough; the line is snapped to the graph |
| `speedKmh` | 0 to 252. `0` closes the stretch. Valhalla stores speeds in 2 km/h steps, so 5 becomes 6 |
| `bothDirections` | Default `true`: both carriageway directions of the road. `false`: only in the direction of `shape` |

Answer: edges found for each segment. A segment that matched no edge gets `"edges": 0`; it is not an error.

```json
{ "segments": [{ "id": "any-string", "edges": 6 }, { "id": "closed-1", "edges": 2 }] }
```

- `PUT` replaces the whole set: edges that are not in the new set return to their normal speed. Sending the same body again changes nothing.
- `GET /traffic` returns the current set (`{"segments": [...]}`, with `bothDirections` filled in).
- `DELETE /traffic` resets every speed and returns `{"segments": []}`.
- Where segments overlap, the lower speed wins.
- Errors: `400 segments_required | invalid_segment (index, reason) | too_many_segments | too_many_edges | invalid_json`, `401 unauthorized`, `413 body_too_large`, `502 routing_unavailable`.

## Limits

| Limit | Value |
|-------|-------|
| Segments per `PUT` | 200 |
| Points per segment | 500 |
| Edges in the whole set | 20 000 |
| Request body | 2 MB |
| Apply time | about 0.35 s for 50 segments on a city graph (two `trace_attributes` calls per segment, 8 at a time) |

Whole edges are slowed down. An edge that the line only touches at its end (for example the edge beyond the last point) can be included, so draw the line from crossing to crossing or slightly inside the stretch.

## Effect on routing

- `/route` (proxy): while at least one segment is set, the proxy asks Valhalla for the current time (`date_time: {"type": 0}`); with an empty set the request is exactly as before. Response format is unchanged. A closed stretch is avoided; if there is no other way, the answer is `404 no_route`. A slow stretch costs proportionally more time, and the route takes a detour when that is faster.
- Valhalla directly (port 8002): pass `"date_time": {"type": 0}` in `route` and `sources_to_targets`. Without `date_time` Valhalla ignores live traffic completely, closures included. In a matrix the time is taken from the sources, so it applies when there are no more sources than targets; for many-to-one, swap sources and targets or send one row at a time.
- Live speeds fade out over the first hour of travel time (Valhalla blends them into the normal speed for edges reached later), so they matter most near the start of long trips.

## Checking it

```bash
node scripts/check-traffic.mjs --from 59.8400,30.3215 --to 59.8900,30.3190
```

It takes about 300 m from the middle of the route between the two points and checks: speeds land on edges; a slowdown to 20 % makes the route along the stretch about 5 times slower or sends it around; `sources_to_targets` with `date_time` changes; a closure is avoided by the route and by the matrix (or gives `no_route`); `DELETE` restores both exactly; 50 segments apply in under 2 s. Options: `--proxy`, `--valhalla`, `--token`. It leaves the set empty.

## After rebuilding the graph

Edge ids change with the graph. Delete `data/valhalla/traffic.tar` and `traffic.tar.state.json` together with the old graph, then run `scripts/enable-traffic.sh` after the new graph is built, and send the segments again.
