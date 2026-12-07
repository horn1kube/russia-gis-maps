#!/usr/bin/env bash
# Turns on live traffic (PUT /traffic) for a running stack. Run once after the graph is built; safe to repeat.
#  1. Builds data/valhalla/traffic.tar if it is missing. valhalla-scripted creates it only together with
#     the tiles tar, so a graph built before traffic_name was set has none. The served tiles tar is not touched.
#  2. Sets service_limits.max_timedep_distance_matrix (default 0), otherwise sources_to_targets never uses
#     time and ignores live speeds.
#  3. Restarts Valhalla and the proxy so both map the file.
set -euo pipefail
cd "$(dirname "$0")/.."
MATRIX_LIMIT="${MATRIX_LIMIT:-500000}"

if ! docker compose exec -T valhalla test -f /custom_files/traffic.tar; then
  echo "Building traffic.tar..."
  docker compose exec -T valhalla valhalla_build_extract -v -O -t -i '{"mjolnir":{
    "tile_dir":"/custom_files/valhalla_tiles",
    "tile_extract":"/tmp/tiles-for-traffic.tar",
    "traffic_extract":"/custom_files/traffic.tar"}}'
  docker compose exec -T valhalla rm -f /tmp/tiles-for-traffic.tar /custom_files/traffic.tar.state.json
fi

echo "Setting service_limits.max_timedep_distance_matrix=${MATRIX_LIMIT}..."
docker compose exec -T valhalla sh -c "jq '.service_limits.max_timedep_distance_matrix = ${MATRIX_LIMIT}' \
  /custom_files/valhalla.json > /tmp/valhalla.json && cat /tmp/valhalla.json > /custom_files/valhalla.json"

docker compose restart valhalla proxy
for _ in $(seq 1 60); do
  if curl -sf "http://localhost:8002/status" >/dev/null; then break; fi
  sleep 2
done
echo "Live traffic is on: PUT/GET/DELETE ${PROXY_URL:-http://localhost:${PROXY_PORT:-8090}}/traffic"
