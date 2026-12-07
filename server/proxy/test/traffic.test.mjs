import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../src/app.mjs';
import { encodeSpeed, indexTrafficExtract, splitEdgeId } from '../src/traffic.mjs';

const tarMember = (name, data) => {
  const header = Buffer.alloc(512);
  header.write(name, 0);
  header.write('0000644\0', 100);
  header.write(`${data.length.toString(8).padStart(11, '0')}\0`, 124);
  header.write('0', 156);
  header.write('ustar\0' + '00', 257);
  const pad = Buffer.alloc((512 - (data.length % 512)) % 512);
  return Buffer.concat([header, data, pad]);
};

// A traffic tile as valhalla_build_extract writes it: 32-byte header, then 8 zero bytes per edge.
const trafficTile = (level, tileId, edgeCount) => {
  const header = Buffer.alloc(32);
  header.writeBigUInt64LE(BigInt(level) | (BigInt(tileId) << 3n), 0);
  header.writeUInt32LE(edgeCount, 16);
  header.writeUInt32LE(3, 20);
  return Buffer.concat([header, Buffer.alloc(8 * edgeCount)]);
};

const edgeId = (level, tileId, index) => Number(BigInt(level) | (BigInt(tileId) << 3n) | (BigInt(index) << 25n));

async function makeExtract() {
  const dir = await mkdtemp(join(tmpdir(), 'rufreegis-traffic-'));
  const path = join(dir, 'traffic.tar');
  await writeFile(path, Buffer.concat([
    tarMember('index.bin', Buffer.alloc(16)),
    tarMember('1/051/305.gph', trafficTile(1, 51305, 4)),
    tarMember('2/000/762/485.gph', trafficTile(2, 762485, 10)),
    Buffer.alloc(1024),
  ]));
  return { dir, path };
}

const speedAt = async (path, tiles, level, tileId, index) => {
  const { speeds } = tiles.get(String(BigInt(level) | (BigInt(tileId) << 3n)));
  const buf = await readFile(path);
  return buf.subarray(speeds + index * 8, speeds + index * 8 + 8);
};

// trace_attributes stub: the forward shape of "main" maps to edges 2,3 of the level-2 tile,
// the reversed shape to edge 7; "closed" maps to the level-1 tile; anything else matches nothing.
function valhallaStub(log) {
  return async (url, init) => {
    const body = JSON.parse(init.body);
    log.push({ url: String(url), body });
    if (String(url).endsWith('/trace_attributes')) {
      const first = body.shape[0];
      const key = `${first.lat},${first.lon}`;
      const edges = {
        '59.8512,30.3066': [edgeId(2, 762485, 2), edgeId(2, 762485, 3)],
        '59.852,30.3071': [edgeId(2, 762485, 7)],
        '59.84,30.3': [edgeId(1, 51305, 1)],
        '59.85,30.31': [edgeId(1, 51305, 0)],
      }[key];
      if (!edges) return new Response('{"error":"no match"}', { status: 400 });
      return new Response(JSON.stringify({ edges: edges.map((id) => ({ id })) }), { status: 200 });
    }
    return new Response(JSON.stringify({ trip: { summary: {}, legs: [] } }), { status: 500 });
  };
}

async function withTraffic(config, fn) {
  const { dir, path } = await makeExtract();
  const log = [];
  const server = createApp({ port: 0, valhallaUrl: 'http://valhalla', corsOrigins: ['*'], rateLimitPerMinute: 0, trafficExtract: path, ...config }, valhallaStub(log));
  await new Promise((r) => server.listen(0, r));
  try {
    await fn({ base: `http://localhost:${server.address().port}`, path, log });
  } finally {
    server.close();
    await rm(dir, { recursive: true, force: true });
  }
}

const put = (base, body, headers = {}) => fetch(`${base}/traffic`, { method: 'PUT', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });

const body = {
  segments: [
    { id: 'jam', shape: [[59.8512, 30.3066], [59.8520, 30.3071]], speedKmh: 12 },
    { id: 'closed-1', shape: [[59.84, 30.30], [59.85, 30.31]], speedKmh: 0, bothDirections: false },
    { id: 'nowhere', shape: [[10, 10], [10.001, 10.001]], speedKmh: 30 },
  ],
};

test('encodeSpeed packs Valhalla TrafficSpeed bitfields', () => {
  const v = encodeSpeed(12).readBigUInt64LE();
  assert.equal(Number(v & 0x7fn), 6); // overall: 12 km/h in 2 km/h steps
  assert.equal(Number((v >> 7n) & 0x7fn), 6); // subsegment 1
  assert.equal(Number((v >> 28n) & 0xffn), 255); // breakpoint1 covers the whole edge
  assert.equal(Number((v >> 44n) & 0x3fn), 0); // congestion unknown
  const closed = encodeSpeed(0).readBigUInt64LE();
  assert.equal(Number(closed & 0x7fn), 0);
  assert.equal(Number((closed >> 28n) & 0xffn), 255);
  assert.equal(Number((closed >> 44n) & 0x3fn), 63);
  assert.equal(Number(encodeSpeed(500).readBigUInt64LE() & 0x7fn), 126);
  assert.equal(Number(encodeSpeed(0.4).readBigUInt64LE() & 0x7fn), 1); // slow is not closed
});

test('splitEdgeId decodes GraphId values', () => {
  assert.deepEqual(splitEdgeId(edgeId(2, 762485, 7)), { tile: String(2n | (762485n << 3n)), index: 7 });
});

test('indexTrafficExtract finds tiles and their edge counts', async () => {
  const { dir, path } = await makeExtract();
  try {
    const tiles = await indexTrafficExtract(path);
    assert.equal(tiles.size, 2);
    assert.equal(tiles.get(String(2n | (762485n << 3n))).edgeCount, 10);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('PUT writes speeds into the extract, GET returns segments, DELETE restores', async () => {
  await withTraffic({}, async ({ base, path, log }) => {
    const res = await put(base, body);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { segments: [{ id: 'jam', edges: 3 }, { id: 'closed-1', edges: 1 }, { id: 'nowhere', edges: 0 }] });

    const traces = log.filter((l) => l.url.endsWith('/trace_attributes'));
    assert.equal(traces.length, 5); // two directions for "jam" and "nowhere", one for "closed-1"
    assert.equal(traces[0].body.costing_options.auto.ignore_closures, true);

    const tiles = await indexTrafficExtract(path);
    assert.deepEqual(await speedAt(path, tiles, 2, 762485, 2), encodeSpeed(12));
    assert.deepEqual(await speedAt(path, tiles, 2, 762485, 7), encodeSpeed(12));
    assert.deepEqual(await speedAt(path, tiles, 1, 51305, 1), encodeSpeed(0));
    assert.deepEqual(await speedAt(path, tiles, 2, 762485, 4), Buffer.alloc(8));

    const got = await (await fetch(`${base}/traffic`)).json();
    assert.equal(got.segments.length, 3);
    assert.equal(got.segments[0].bothDirections, true);

    const before = await readFile(path);
    assert.equal((await put(base, body)).status, 200);
    assert.deepEqual(await readFile(path), before, 'repeating the same PUT changes nothing');

    // a smaller set resets the edges that left it
    assert.equal((await put(base, { segments: [body.segments[1]] })).status, 200);
    assert.deepEqual(await speedAt(path, tiles, 2, 762485, 2), Buffer.alloc(8));
    assert.deepEqual(await speedAt(path, tiles, 1, 51305, 1), encodeSpeed(0));

    const del = await fetch(`${base}/traffic`, { method: 'DELETE' });
    assert.deepEqual(await del.json(), { segments: [] });
    assert.deepEqual(await speedAt(path, tiles, 1, 51305, 1), Buffer.alloc(8));
  });
});

test('routes ask Valhalla for current time only while traffic is set', async () => {
  await withTraffic({}, async ({ base, log }) => {
    const lastRoute = () => log.filter((l) => l.url.endsWith('/route')).at(-1).body;
    await fetch(`${base}/route?from=59.88,30.31&to=59.89,30.33`);
    assert.equal(lastRoute().date_time, undefined);
    await put(base, { segments: [body.segments[0]] });
    await fetch(`${base}/route?from=59.88,30.31&to=59.89,30.33`);
    assert.deepEqual(lastRoute().date_time, { type: 0 });
    await fetch(`${base}/traffic`, { method: 'DELETE' });
    await fetch(`${base}/route?from=59.88,30.31&to=59.89,30.33`);
    assert.equal(lastRoute().date_time, undefined);
  });
});

test('state survives a proxy restart', async () => {
  await withTraffic({}, async ({ base, path }) => {
    await put(base, { segments: [body.segments[0]] });
    const again = createApp({ port: 0, valhallaUrl: 'http://valhalla', corsOrigins: ['*'], rateLimitPerMinute: 0, trafficExtract: path }, valhallaStub([]));
    await new Promise((r) => again.listen(0, r));
    try {
      const other = `http://localhost:${again.address().port}`;
      assert.equal((await (await fetch(`${other}/traffic`)).json()).segments[0].id, 'jam');
      await fetch(`${other}/traffic`, { method: 'DELETE' });
      const tiles = await indexTrafficExtract(path);
      assert.deepEqual(await speedAt(path, tiles, 2, 762485, 2), Buffer.alloc(8));
    } finally {
      again.close();
    }
  });
});

test('validation, token and disabled traffic', async () => {
  await withTraffic({ trafficToken: 'secret' }, async ({ base }) => {
    assert.equal((await put(base, body)).status, 401);
    assert.equal((await put(base, body, { authorization: 'Bearer secret' })).status, 200);
    assert.equal((await fetch(`${base}/traffic`)).status, 200);
    const auth = { authorization: 'Bearer secret' };
    assert.equal((await put(base, { segments: [{ id: 'a', shape: [[1, 2]], speedKmh: 5 }] }, auth)).status, 400);
    assert.equal((await put(base, { segments: [{ id: 'a', shape: [[1, 2], [1, 3]], speedKmh: -1 }] }, auth)).status, 400);
    assert.equal((await put(base, { nope: 1 }, auth)).status, 400);
    const dup = { segments: [body.segments[0], body.segments[0]] };
    assert.equal((await (await put(base, dup, auth)).json()).error, 'invalid_segment');
    const bad = await fetch(`${base}/traffic`, { method: 'PUT', headers: auth, body: '{' });
    assert.equal((await bad.json()).error, 'invalid_json');
  });
  const server = createApp({ port: 0, valhallaUrl: 'http://valhalla', corsOrigins: ['*'], rateLimitPerMinute: 0 }, async () => new Response('{}'));
  await new Promise((r) => server.listen(0, r));
  try {
    assert.equal((await fetch(`http://localhost:${server.address().port}/traffic`)).status, 501);
  } finally {
    server.close();
  }
});

test('missing extract is a clean 503', async () => {
  const server = createApp({ port: 0, valhallaUrl: 'http://valhalla', corsOrigins: ['*'], rateLimitPerMinute: 0, trafficExtract: join(tmpdir(), 'no-such-traffic.tar') }, async () => new Response('{}'));
  await new Promise((r) => server.listen(0, r));
  try {
    const res = await fetch(`http://localhost:${server.address().port}/traffic`);
    assert.equal(res.status, 503);
    assert.equal((await res.json()).error, 'traffic_extract_missing');
  } finally {
    server.close();
  }
});
