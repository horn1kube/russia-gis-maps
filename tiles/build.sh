#!/usr/bin/env bash
# Usage: tiles/build.sh <region.osm.pbf> <minLon,minLat,maxLon,maxLat> [output.pmtiles]
# Builds an OpenMapTiles-schema PMTiles archive from an OSM extract with Planetiler.
set -euo pipefail
PBF="${1:?path to .osm.pbf}"
BOUNDS="${2:?bounds minLon,minLat,maxLon,maxLat}"
OUT="${3:-data/tiles/region.pmtiles}"
VERSION="${PLANETILER_VERSION:-0.11.1}"
JAR="data/tools/planetiler.jar"
mkdir -p data/tools data/tiles data/planetiler-sources/tmp
[ -f "$JAR" ] || curl -L "https://github.com/onthegomap/planetiler/releases/download/v${VERSION}/planetiler.jar" -o "$JAR"
java -Xmx${PLANETILER_HEAP:-3g} -jar "$JAR" \
  --osm-path="$PBF" --bounds="$BOUNDS" --output="$OUT" \
  --download --force --tmpdir=data/planetiler-sources/tmp --download_dir=data/planetiler-sources \
  --nodemap-type=array --storage=ram
