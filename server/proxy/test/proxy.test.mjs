import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.mjs';
import { decodePolyline } from '../src/polyline.mjs';
import { parseCoordinate } from '../src/route.mjs';

const encode = (points, precision = 6) => {
  const f = 10 ** precision;
  let pl = 0;
  let pn = 0;
  let out = '';
  const put = (v) => {
    let n = v < 0 ? ~(v << 1) : v << 1;
    while (n >= 0x20) { out += String.fromCharCode((0x20 | (n & 0x1f)) + 63); n >>= 5; }
    out += String.fromCharCode(n + 63);
  };
  for (const [lon, lat] of points) {
    const la = Math.round(lat * f);
    const lo = Math.round(lon * f);
    put(la - pl);
    put(lo - pn);
    pl = la;
    pn = lo;
  }
  return out;
};

const valhallaReply = {
  trip: {
    summary: { length: 1.234, time: 300, min_lat: 59.88, min_lon: 30.31, max_lat: 59.89, max_lon: 30.33 },
    legs: [{
      shape: encode([[30.31, 59.88], [30.32, 59.885], [30.33, 59.89]]),
      maneuvers: [
        { instruction: 'Двигайтесь на север.', length: 0.6, time: 150, type: 1, street_names: ['Московский проспект'], begin_shape_index: 0 },
        { instruction: 'Вы прибыли.', length: 0.634, time: 150, type: 4, begin_shape_index: 2 },
      ],
    }],
  },
};

async function withServer(fetchImpl, config, fn) {
  const server = createApp({ port: 0, valhallaUrl: 'http://valhalla', corsOrigins: ['*'], rateLimitPerMinute: 0, ...config }, fetchImpl);
  await new Promise((r) => server.listen(0, r));
  try {
    await fn(`http://localhost:${server.address().port}`);
  } finally {
    server.close();
  }
}

test('polyline6 decoding round-trips', () => {
  const pts = [[30.31, 59.88], [30.3201, 59.8851]];
  assert.deepEqual(decodePolyline(encode(pts)), pts);
});

test('parseCoordinate accepts lat,lon and rejects addresses', () => {
  assert.deepEqual(parseCoordinate('59.88, 30.32'), { lat: 59.88, lon: 30.32 });
  assert.equal(parseCoordinate('Невский проспект 1'), null);
  assert.equal(parseCoordinate('95,30'), null);
});

test('route returns normalised response', async () => {
  let sent;
  const fetchImpl = async (url, init) => { sent = JSON.parse(init.body); return new Response(JSON.stringify(valhallaReply), { status: 200 }); };
  await withServer(fetchImpl, {}, async (base) => {
    const res = await fetch(`${base}/route?from=59.88,30.31&to=59.89,30.33&mode=pedestrian&lang=ru`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(sent.costing, 'pedestrian');
    assert.equal(sent.language, 'ru-RU');
    assert.equal(body.distance, 1234);
    assert.equal(body.duration, 300);
    assert.equal(body.geometry.coordinates.length, 3);
    assert.deepEqual(body.steps[1].location, [30.33, 59.89]);
    assert.equal(body.steps[0].street, 'Московский проспект');
  });
});

test('addresses are rejected with 422 until geocoder is connected', async () => {
  await withServer(async () => { throw new Error('should not call'); }, {}, async (base) => {
    const res = await fetch(`${base}/route?from=${encodeURIComponent('Невский 1')}&to=59.89,30.33`);
    assert.equal(res.status, 422);
  });
});

test('valhalla 400 becomes 404 no_route, outage becomes 502', async () => {
  await withServer(async () => new Response('{"error":"No suitable edges"}', { status: 400 }), {}, async (base) => {
    assert.equal((await fetch(`${base}/route?from=1,1&to=2,2`)).status, 404);
  });
  await withServer(async () => { throw new Error('down'); }, {}, async (base) => {
    assert.equal((await fetch(`${base}/route?from=1,1&to=2,2`)).status, 502);
  });
});

test('CORS allowlist and rate limit', async () => {
  await withServer(async () => new Response('{}'), { corsOrigins: ['https://a.example'], rateLimitPerMinute: 2 }, async (base) => {
    const ok = await fetch(`${base}/health`, { headers: { origin: 'https://a.example' } });
    assert.equal(ok.headers.get('access-control-allow-origin'), 'https://a.example');
    const bad = await fetch(`${base}/health`, { headers: { origin: 'https://evil.example' } });
    assert.equal(bad.headers.get('access-control-allow-origin'), null);
    await fetch(`${base}/nope`);
    await fetch(`${base}/nope`);
    assert.equal((await fetch(`${base}/nope`)).status, 429);
  });
});
