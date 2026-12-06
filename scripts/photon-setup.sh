#!/usr/bin/env bash
# Downloads the Photon jar and a prebuilt search index into data/photon.
# Usage: scripts/photon-setup.sh [country]   (default: russia; see https://download1.graphhopper.com/public/)
set -euo pipefail
COUNTRY="${1:-russia}"
PHOTON_VERSION="${PHOTON_VERSION:-1.3.0}"
CONTINENT="${PHOTON_CONTINENT:-europe}"
DIR="data/photon"
mkdir -p "$DIR"
[ -f "$DIR/photon.jar" ] || curl -L "https://github.com/komoot/photon/releases/download/${PHOTON_VERSION}/photon-${PHOTON_VERSION}.jar" -o "$DIR/photon.jar"
if [ ! -d "$DIR/photon_data" ]; then
  URL="https://download1.graphhopper.com/public/${CONTINENT}/${COUNTRY}/photon-db-${COUNTRY}-1.0-latest.tar.bz2"
  curl -L "$URL" -o "$DIR/index.tar.bz2"
  tar -xjf "$DIR/index.tar.bz2" -C "$DIR"
  rm "$DIR/index.tar.bz2"
fi
echo "Photon ready in $DIR"
