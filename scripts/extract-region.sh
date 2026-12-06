#!/usr/bin/env bash
# Cuts a smaller region out of a big OSM extract using osmium-tool in Docker.
# Usage: scripts/extract-region.sh <input.osm.pbf> <minLon,minLat,maxLon,maxLat> <output.osm.pbf>
set -euo pipefail
IN="${1:?input .osm.pbf}"
BBOX="${2:?bbox minLon,minLat,maxLon,maxLat}"
OUT="${3:?output .osm.pbf}"
abs() { (cd "$1" && (pwd -W 2>/dev/null || pwd)); }
mkdir -p "$(dirname "$OUT")"
IN_DIR="$(abs "$(dirname "$IN")")"
OUT_DIR="$(abs "$(dirname "$OUT")")"
docker run --rm -v "$IN_DIR:/in:ro" -v "$OUT_DIR:/out" debian:stable-slim sh -c \
  "apt-get update -qq >/dev/null && apt-get install -y -qq osmium-tool >/dev/null 2>&1 && \
   osmium extract --bbox $BBOX --strategy smart --overwrite -o /out/$(basename "$OUT") /in/$(basename "$IN")"
ls -l "$OUT"
