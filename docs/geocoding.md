# Geocoding and address search

Rufreegis turns text into coordinates (and back) with [Photon](https://github.com/komoot/photon), an open-source geocoder built on OpenSearch and OpenStreetMap data. The browser never talks to Photon directly: the SDK calls the Rufreegis proxy, which calls Photon.

```
SDK  ──►  proxy (/geocode, /reverse, /route)  ──►  Photon :2322
                                           └────►  Valhalla :8002   (routing)
```

## What you can do

| Call | SDK | HTTP |
|------|-----|------|
| Search places and addresses | `map.geocode('Московский 168')` | `GET /geocode?q=…` |
| Address of a point | `map.reverse([lon, lat])` | `GET /reverse?lat=…&lon=…` |
| Route between addresses | `map.route('Адрес А', 'Адрес Б')` | `GET /route?from=…&to=…` |

`from` and `to` accept `lat,lon` or free text. Full parameters and responses: [openapi.yaml](openapi.yaml).

A result looks like this:

```json
{ "label": "Московский проспект, 168, Ближняя Рогатка, Санкт-Петербург",
  "lat": 59.8786, "lon": 30.3208, "type": "apartments",
  "street": "Московский проспект", "housenumber": "168", "city": "Санкт-Петербург", "postcode": null }
```

## How a query is handled

1. `lang=ru` is mapped to Photon's `default` language, which means the local OSM `name`. Photon indexes the languages `default`, `en`, `de` and `fr`, so other values are passed through and may be rejected by Photon.
2. The proxy asks Photon for up to four times the requested limit (at most 30).
3. If `GEOCODE_BBOX` is set, Photon only returns places inside that rectangle. Otherwise the whole index is searched.
4. The SDK sends the map centre as `lat`/`lon`, so places near the visible map rank higher.
5. Results that repeat the same label within 150 m (for example every shop registered at one house) are collapsed, and the building wins over the shop.
6. For `/route` the first result is used. If the top two results have the same label but lie more than 300 m apart, the proxy answers `422 address_ambiguous` with the candidates. If nothing is found, it answers `404 address_not_found`.

## Data and updates

Search runs on a prebuilt Photon index published by GraphHopper for every country (<https://download1.graphhopper.com/public/>). `scripts/photon-setup.sh` downloads the jar and the index for one country into `data/photon`:

```bash
scripts/photon-setup.sh russia                      # default
PHOTON_CONTINENT=asia scripts/photon-setup.sh japan # another country
```

Notes:

- The index version must match the Photon major version. This repository uses Photon 1.x and the `1.0` index.
- The Russia index is about 3.3 GB to download and 4.9 GB on disk. Photon needs roughly 4 GB of heap (`PHOTON_HEAP`).
- GraphHopper refreshes the dumps regularly. To update, stop Photon, delete `data/photon/photon_data` and run the script again. The script skips the download when `photon_data` already exists.
- Photon cannot be cut to a region. To keep results local, set `GEOCODE_BBOX` (see below). Without it, "Красная площадь" can match a square in another city.

## Configuration

| Variable | Default | Meaning |
|----------|---------|---------|
| `PHOTON_URL` | `http://localhost:2322` | Photon address (the compose file sets `http://photon:2322`) |
| `GEOCODE_BBOX` | empty (compose: Leningrad Oblast) | `minLon,minLat,maxLon,maxLat`, hard filter for search results |
| `PHOTON_HEAP` | `4g` | Java heap of the Photon container |

Keep `GEOCODE_BBOX` in line with the area your routing graph covers, otherwise search can return a place the router cannot reach.

## Limits to know about

- Quality is the quality of OpenStreetMap: a house without `addr:housenumber`, or with a different street spelling, will not be found.
- Entrances are drawn on the map but are not searchable.
- Photon returns centroids, not building outlines.
- There is no typo correction beyond what Photon does itself.

## Replacing the geocoder

The proxy talks to Photon only through `server/proxy/src/geocoder.mjs` (`search` and `reverse`, both returning the place format above). To use Nominatim, Pelias or your own index, implement the same two functions there; the SDK and the API contract stay unchanged.
