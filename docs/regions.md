# Adding or changing a region

A region needs four things: map tiles, an entrances layer, a routing graph and a search index. The first three are built from one OpenStreetMap extract (`.osm.pbf`); the search index is downloaded.

Reference setup in this repository: Saint Petersburg and Leningrad Oblast.

> Build the tiles for the same area as the routing graph and the search index. Search and routes work wherever their data reaches; the map only draws where tiles exist, so a smaller tile bounding box leaves addresses and routes on an empty background. For the reference setup use `tiles/build.sh data/osm/region.osm.pbf 28.0,58.5,33.2,61.4` (about 190 MB).

## 1. Get an extract

Download a `.osm.pbf` for your area from [Geofabrik](https://download.geofabrik.de/) or any other source. If it is bigger than you need, cut it:

```bash
scripts/extract-region.sh data/osm/big.osm.pbf 28.0,58.5,33.2,61.4 data/osm/region.osm.pbf
```

Arguments: input file, bounding box `minLon,minLat,maxLon,maxLat`, output file. The script runs osmium-tool in a Docker container.

## 2. Tiles and entrances

```bash
tiles/build.sh data/osm/region.osm.pbf 30.20,59.74,30.46,59.93 demo/public/tiles
```

This writes `region.pmtiles` (OpenMapTiles schema) and `entrances.pmtiles`. The bounding box limits the tile area: use the smallest box that covers the places people will look at. Planetiler downloads some helper data (about 1 GB) on the first run.

Serve both files as static files (see [self-hosting.md](self-hosting.md)) and point the SDK at them:

```js
new RufreegisMap({ container: 'map', tiles: '/tiles/region.pmtiles', entrances: '/tiles/entrances.pmtiles', center: [lon, lat], zoom: 12 });
```

## 3. Routing graph

Valhalla builds its graph from every `.pbf` in `data/valhalla`:

```bash
cp data/osm/region.osm.pbf data/valhalla/
docker compose up -d valhalla
```

The first start builds the graph (minutes for a region of a few hundred MB). The compose file sets `use_tiles_ignore_pbf=True`, so **an existing graph is kept even if you change the pbf**. To rebuild after adding or replacing a region:

```bash
docker compose stop valhalla
rm -rf data/valhalla/valhalla_tiles data/valhalla/valhalla_tiles.tar data/valhalla/file_hashes.txt
rm -f data/valhalla/traffic.tar data/valhalla/traffic.tar.state.json   # edge ids change with the graph
docker compose up -d valhalla
scripts/enable-traffic.sh   # after the graph is built, if you use PUT /traffic
```

Several `.pbf` files in the folder produce one graph covering all of them. Points outside the graph get `404 no_route`.

## 4. Search

```bash
rm -rf data/photon/photon_data                        # only when switching country
PHOTON_CONTINENT=europe scripts/photon-setup.sh germany
```

Photon indexes a whole country; it cannot be cut. Restrict results to your region with `GEOCODE_BBOX` in `.env` (see `.env.example`) and restart:

```bash
docker compose up -d photon proxy
```

Available countries and continents: <https://download1.graphhopper.com/public/>.

## Checklist

- [ ] `region.pmtiles` and `entrances.pmtiles` served, SDK `center` inside the region
- [ ] `data/valhalla/*.osm.pbf` covers the same area and the graph was rebuilt
- [ ] `GEOCODE_BBOX` matches that area
- [ ] A test route between two addresses works

## Rough resource needs

These are estimates, not measurements, except for the reference region.

| Size of region | Tiles build | Routing graph | Search index |
|----------------|-------------|---------------|--------------|
| Leningrad Oblast (reference, 175 MB pbf) | seconds to minutes | 248 MB, a few minutes | 4.9 GB for all of Russia |
| A country | 1–2 h, 12–16 GB RAM | tens of GB of disk, hours, 30+ GB RAM | one dump per country |

Serving tiles costs almost nothing (static files). Routing is the expensive part: build a graph per region rather than one for a whole large country.
