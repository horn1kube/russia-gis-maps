#!/usr/bin/env bash
# Usage: tiles/build.sh <region.osm.pbf> <minLon,minLat,maxLon,maxLat> [output-dir]
# Builds from an OSM extract with Planetiler:
#   <output-dir>/region.pmtiles     base map (OpenMapTiles schema)
#   <output-dir>/entrances.pmtiles  building entrances (tiles/entrances.yml)
set -euo pipefail
PBF="${1:?path to .osm.pbf}"
BOUNDS="${2:?bounds minLon,minLat,maxLon,maxLat}"
OUT="${3:-data/tiles}"
VERSION="${PLANETILER_VERSION:-0.11.1}"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
JAR="data/tools/planetiler.jar"
mkdir -p data/tools "$OUT" data/planetiler-sources/tmp
[ -f "$JAR" ] || curl -L "https://github.com/onthegomap/planetiler/releases/download/v${VERSION}/planetiler.jar" -o "$JAR"
COMMON=(--bounds="$BOUNDS" --force --tmpdir=data/planetiler-sources/tmp --nodemap-type=sparsearray --storage=mmap)
java -Xmx${PLANETILER_HEAP:-3g} -jar "$JAR" --osm-path="$PBF" --output="$OUT/region.pmtiles" \
  --download --download_dir=data/planetiler-sources "${COMMON[@]}"
java -Xmx${PLANETILER_HEAP:-3g} -jar "$JAR" "$HERE/entrances.yml" --pbf="$PBF" --output="$OUT/entrances.pmtiles" \
  --maxzoom=14 "${COMMON[@]}"
