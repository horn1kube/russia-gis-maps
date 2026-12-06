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
      summary: { length: 1.234, time: 300 },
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

test('route passes via points to valhalla in order', async () => {
  let sent;
  const fetchImpl = async (url, init) => { sent = JSON.parse(init.body); return new Response(JSON.stringify(valhallaReply), { status: 200 }); };
  await withServer(fetchImpl, {}, async (base) => {
    const res = await fetch(`${base}/route?from=59.1,30.1&via=59.2,30.2&via=59.3,30.3&to=59.4,30.4`);
    assert.equal(res.status, 200);
    assert.deepEqual(sent.locations.map((l) => l.lat), [59.1, 59.2, 59.3, 59.4]);
    assert.equal((await res.json()).via.length, 2);
    const many = Array.from({ length: 19 }, () => 'via=59.2,30.2').join('&');
    assert.equal((await fetch(`${base}/route?from=59.1,30.1&${many}&to=59.4,30.4`)).status, 400);
  });
});

test('optimize uses optimized_route and returns via in visiting order', async () => {
  let url;
  const reply = { trip: { ...valhallaReply.trip, locations: [{ original_index: 0 }, { original_index: 2 }, { original_index: 1 }, { original_index: 3 }] } };
  const fetchImpl = async (u) => { url = u; return new Response(JSON.stringify(reply), { status: 200 }); };
  await withServer(fetchImpl, {}, async (base) => {
    const body = await (await fetch(`${base}/route?from=59.1,30.1&via=59.2,30.2&via=59.3,30.3&to=59.4,30.4&optimize=true`)).json();
    assert.match(url, /optimized_route$/);
    assert.deepEqual(body.order, [1, 0]);
    assert.equal(body.via[0].lat, 59.3);
    assert.deepEqual(body.legs, [{ distance: 1234, duration: 300 }]);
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

const photonHit = (name, lon, lat, extra = {}) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [lon, lat] }, properties: { name, ...extra } });
const routerAndPhoton = (features) => async (url) => {
  if (String(url).startsWith('http://photon')) return new Response(JSON.stringify({ features }), { status: 200 });
  return new Response(JSON.stringify(valhallaReply), { status: 200 });
};

test('geocode returns places with labels', async () => {
  const features = [photonHit('Дом', 30.31, 59.85, { street: 'Московский проспект', housenumber: '168', city: 'Санкт-Петербург', osm_value: 'apartments' })];
  await withServer(routerAndPhoton(features), { photonUrl: 'http://photon' }, async (base) => {
    const res = await fetch(`${base}/geocode?q=${encodeURIComponent('Московский 168')}`);
    const [place] = await res.json();
    assert.equal(place.label, 'Московский проспект, 168, Санкт-Петербург');
    assert.deepEqual([place.lat, place.lon], [59.85, 30.31]);
  });
});

test('route accepts addresses and resolves them through the geocoder', async () => {
  const features = [photonHit('Дом', 30.31, 59.88, { street: 'Заставская улица', housenumber: '33', city: 'Санкт-Петербург' })];
  await withServer(routerAndPhoton(features), { photonUrl: 'http://photon' }, async (base) => {
    const res = await fetch(`${base}/route?from=${encodeURIComponent('Заставская 33')}&to=59.89,30.33`);
    assert.equal(res.status, 200);
    assert.equal((await res.json()).distance, 1234);
  });
});

test('unknown address gives 404, ambiguous address gives 422 with candidates', async () => {
  await withServer(routerAndPhoton([]), { photonUrl: 'http://photon' }, async (base) => {
    const res = await fetch(`${base}/route?from=${encodeURIComponent('несуществующая')}&to=59.89,30.33`);
    assert.equal(res.status, 404);
    assert.equal((await res.json()).error, 'address_not_found');
  });
  const twin = (lon) => photonHit('Пушкина 1', lon, 59.9, { street: 'улица Пушкина', housenumber: '1', city: 'Город' });
  await withServer(routerAndPhoton([twin(30.0), twin(31.0)]), { photonUrl: 'http://photon' }, async (base) => {
    const res = await fetch(`${base}/route?from=${encodeURIComponent('Пушкина 1')}&to=59.89,30.33`);
    assert.equal(res.status, 422);
    assert.equal((await res.json()).candidates.length, 2);
  });
});

test('reverse geocoding and geocoder outage', async () => {
  const features = [photonHit('Дом', 30.31, 59.85, { street: 'Улица', housenumber: '1', city: 'СПб' })];
  await withServer(routerAndPhoton(features), { photonUrl: 'http://photon' }, async (base) => {
    const place = await (await fetch(`${base}/reverse?lat=59.85&lon=30.31`)).json();
    assert.equal(place.label, 'Улица, 1, СПб');
  });
  await withServer(async () => { throw new Error('down'); }, { photonUrl: 'http://photon' }, async (base) => {
    assert.equal((await fetch(`${base}/geocode?q=abc`)).status, 502);
  });
});

test('dedupe collapses shops at one address and prefers the building', async () => {
  const { dedupe } = await import('../src/geocoder.mjs');
  const place = (type, lat) => ({ label: 'Улица, 1, Город', lat, lon: 30, type });
  const result = dedupe([place('mobile_phone', 59.0), place('apartments', 59.00001), place('house', 59.5)]);
  assert.deepEqual(result.map((p) => p.type), ['apartments', 'house']);
});
