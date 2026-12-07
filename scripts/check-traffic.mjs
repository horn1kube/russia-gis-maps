#!/usr/bin/env node
// End-to-end check of live traffic against a running stack (Valhalla + proxy with TRAFFIC_EXTRACT).
// Takes a road piece of about 300 m from the middle of a route and checks that a slowdown to 20 %,
// a closure and a reset change /route and Valhalla's sources_to_targets as expected.
//
//   node scripts/check-traffic.mjs [--proxy http://localhost:8090] [--valhalla http://localhost:8002]
//                                  [--from lat,lon] [--to lat,lon] [--token secret]
// Exits with code 1 if a check fails. Leaves no speeds behind (DELETE /traffic at the end).

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, all) => (a.startsWith('--') ? [...acc, [a.slice(2), all[i + 1]]] : acc), []),
);
const PROXY = args.proxy ?? 'http://localhost:8090';
const VALHALLA = args.valhalla ?? 'http://localhost:8002';
const FROM = args.from ?? '59.8400,30.3215';
const TO = args.to ?? '59.8900,30.3190';
const auth = args.token ? { authorization: `Bearer ${args.token}` } : {};

let failed = 0;
const check = (ok, message) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${message}`);
  if (!ok) failed += 1;
};

const meters = ([lon1, lat1], [lon2, lat2]) => {
  const k = Math.cos(((lat1 + lat2) / 2) * (Math.PI / 180));
  return Math.hypot((lon2 - lon1) * k, lat2 - lat1) * 111320;
};
const distanceToLine = (p, line) => {
  let best = Infinity;
  for (let i = 1; i < line.length; i += 1) {
    const [a, b] = [line[i - 1], line[i]];
    const k = Math.cos(p[1] * (Math.PI / 180));
    const [ax, ay, bx, by, px, py] = [a[0] * k, a[1], b[0] * k, b[1], p[0] * k, p[1]];
    const len2 = (bx - ax) ** 2 + (by - ay) ** 2;
    const t = len2 ? Math.max(0, Math.min(1, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / len2)) : 0;
    best = Math.min(best, Math.hypot(px - (ax + t * (bx - ax)), py - (ay + t * (by - ay))) * 111320);
  }
  return best;
};

async function route() {
  const res = await fetch(`${PROXY}/route?from=${FROM}&to=${TO}&mode=auto`);
  return res.ok ? res.json() : { status: res.status, ...(await res.json()) };
}

async function matrix(withTime) {
  const [lat1, lon1] = FROM.split(',').map(Number);
  const [lat2, lon2] = TO.split(',').map(Number);
  const res = await fetch(`${VALHALLA}/sources_to_targets`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      sources: [{ lat: lat1, lon: lon1 }],
      targets: [{ lat: lat2, lon: lon2 }],
      costing: 'auto',
      ...(withTime ? { date_time: { type: 0 } } : {}),
    }),
  });
  const body = await res.json();
  if (!res.ok) return { error: body.error ?? res.status };
  const cell = body.sources_to_targets[0][0];
  return { time: cell.time, distance: cell.distance };
}

async function traffic(method, body) {
  const started = performance.now();
  const res = await fetch(`${PROXY}/traffic`, {
    method,
    headers: { 'content-type': 'application/json', ...auth },
    body: body && JSON.stringify(body),
  });
  const reply = await res.json();
  if (!res.ok) throw new Error(`${method} /traffic: ${res.status} ${JSON.stringify(reply)}`);
  return { reply, ms: Math.round(performance.now() - started) };
}

/** Cuts at least `length` metres (whole vertices) out of the middle of a [lon, lat] line. */
function middlePiece(line, length) {
  const cum = [0];
  for (let i = 1; i < line.length; i += 1) cum.push(cum[i - 1] + meters(line[i - 1], line[i]));
  const first = Math.max(0, cum.findIndex((c) => c >= cum.at(-1) / 2 - length / 2));
  let last = first + 1;
  while (last < line.length - 1 && cum[last] - cum[first] < length) last += 1;
  return line.slice(first, last + 1);
}

async function routeBetween([lat1, lon1], [lat2, lon2]) {
  const res = await fetch(`${PROXY}/route?from=${lat1},${lon1}&to=${lat2},${lon2}&mode=auto`);
  return res.ok ? res.json() : { status: res.status };
}

async function baseTime(shape) {
  const res = await fetch(`${VALHALLA}/trace_attributes`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      shape: shape.map(([lat, lon]) => ({ lat, lon })),
      costing: 'auto',
      shape_match: 'map_snap',
      filters: { attributes: ['edge.length', 'edge.speed', 'edge.names'], action: 'include' },
    }),
  });
  const { edges = [] } = await res.json();
  const km = edges.reduce((s, e) => s + e.length, 0);
  const hours = edges.reduce((s, e) => s + e.length / e.speed, 0);
  return { km, seconds: hours * 3600, speed: km / hours, names: [...new Set(edges.flatMap((e) => e.names ?? []))] };
}

await traffic('DELETE');
const r0 = await route();
if (!r0.geometry) throw new Error(`baseline route failed: ${JSON.stringify(r0)}`);
const m0 = await matrix(true);
const m0plain = await matrix(false);
console.log(`baseline route ${r0.distance} m, ${r0.duration} s; matrix ${JSON.stringify(m0)}`);

const piece = middlePiece(r0.geometry.coordinates, 300);
const shape = piece.map(([lon, lat]) => [lat, lon]);
const mid = piece[Math.floor(piece.length / 2)];
const base = await baseTime(shape);
const along0 = await routeBetween(shape[0], shape.at(-1));
console.log(`segment: ${Math.round(base.km * 1000)} m of ${base.names.join(', ') || 'unnamed road'}, ${Math.round(base.speed)} km/h, ${base.seconds.toFixed(1)} s`);

// 2. slowdown to 20 %
const slow = Math.max(2, Math.round(base.speed * 0.2));
const put1 = await traffic('PUT', { segments: [{ id: 'jam', shape, speedKmh: slow }] });
console.log(`PUT ${slow} km/h: ${JSON.stringify(put1.reply)} in ${put1.ms} ms`);
check(put1.reply.segments[0].edges > 0, 'edges found under the segment');
const along1 = await routeBetween(shape[0], shape.at(-1));
if (along1.geometry && distanceToLine(mid, along1.geometry.coordinates) < 15) {
  const ratio = along1.duration / along0.duration;
  check(ratio > 3 && ratio < 7, `route from the start to the end of the segment: ${along0.duration} s -> ${along1.duration} s (x${ratio.toFixed(1)})`);
} else {
  console.log(`     route from the start to the end of the segment detours (${along0.duration} s -> ${along1.duration} s)`);
}
const r1 = await route();
const expectedExtra = base.seconds * 4;
const onSegment = r1.geometry && distanceToLine(mid, r1.geometry.coordinates) < 15;
if (onSegment) {
  const extra = r1.duration - r0.duration;
  check(extra > expectedExtra * 0.6 && extra < expectedExtra * 2.5,
    `route keeps the road and gets slower by ${extra} s (about ${Math.round(expectedExtra)} s expected for 5x on the segment)`);
} else {
  check(r1.duration > r0.duration && r1.duration <= r0.duration + expectedExtra * 1.2,
    `route detours: ${r0.duration} s -> ${r1.duration} s, cheaper than going through the jam`);
}
const m1 = await matrix(true);
check(m1.time > m0.time, `matrix with date_time: ${m0.time} s -> ${m1.time} s`);
const m1plain = await matrix(false);
console.log(`     matrix without date_time: ${m0plain.time} s -> ${m1plain.time} s (live speeds need date_time)`);

// 3, 4. closure
await traffic('PUT', { segments: [{ id: 'closed', shape, speedKmh: 0 }] });
const r2 = await route();
if (r2.status) {
  check(r2.error === 'no_route', `closed segment and no detour: ${r2.status} ${r2.error}`);
} else {
  check(distanceToLine(mid, r2.geometry.coordinates) > 15, `route avoids the closed segment (${r2.duration} s, ${r2.distance} m)`);
}
const m2 = await matrix(true);
check(m2.error !== undefined || m2.time > m0.time || m2.distance !== m0.distance,
  `matrix reflects the closure: ${JSON.stringify(m0)} -> ${JSON.stringify(m2)}`);
const m2plain = await matrix(false);
console.log(`     matrix without date_time: ${JSON.stringify(m2plain)} (Valhalla turns live traffic off without date_time)`);

// 5. reset
const del = await traffic('DELETE');
const r3 = await route();
check(r3.duration === r0.duration && r3.distance === r0.distance, `DELETE restores the route (${r3.duration} s, ${r3.distance} m)`);
const m3 = await matrix(true);
check(m3.time === m0.time && m3.distance === m0.distance, `DELETE restores the matrix (${JSON.stringify(m3)})`);
console.log(`     DELETE took ${del.ms} ms`);

// 6. 50 segments in under 2 s
const line = r0.geometry.coordinates;
const step = Math.max(2, Math.floor(line.length / 50));
const many = [];
for (let i = 0; i + 1 < line.length && many.length < 50; i += step) {
  const part = line.slice(i, Math.min(i + step + 1, line.length));
  if (part.length >= 2) many.push({ id: `s${many.length}`, shape: part.map(([lon, lat]) => [lat, lon]), speedKmh: 20 });
}
const bulk = await traffic('PUT', { segments: many });
const bulkEdges = bulk.reply.segments.reduce((s, x) => s + x.edges, 0);
check(bulk.ms < 2000, `PUT of ${many.length} segments (${bulkEdges} edges) took ${bulk.ms} ms`);
await traffic('DELETE');

console.log(failed ? `${failed} check(s) failed` : 'all checks passed');
process.exit(failed ? 1 : 0);
