import { createServer } from 'node:http';
import { GeocoderError, createGeocoder, isAmbiguous } from './geocoder.mjs';
import { MODES, buildValhallaRequest, normalizeRoute, parseCoordinate } from './route.mjs';
import { TrafficError, createTraffic } from './traffic.mjs';

export function loadConfig(env = process.env) {
  return {
    port: Number(env.PORT ?? 8080),
    valhallaUrl: env.VALHALLA_URL ?? 'http://localhost:8002',
    photonUrl: env.PHOTON_URL ?? 'http://localhost:2322',
    geocodeBbox: env.GEOCODE_BBOX ?? '',
    corsOrigins: (env.CORS_ORIGINS ?? '*').split(',').map((s) => s.trim()).filter(Boolean),
    rateLimitPerMinute: Number(env.RATE_LIMIT_PER_MINUTE ?? 120),
    trafficExtract: env.TRAFFIC_EXTRACT ?? '',
    trafficToken: env.TRAFFIC_TOKEN ?? '',
  };
}

const json = (res, status, body, headers = {}) => {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', ...headers });
  res.end(JSON.stringify(body));
};

const MAX_VIA = 18;
const MAX_BODY_BYTES = 2 * 1024 * 1024;

async function readJson(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw new TrafficError(413, 'body_too_large', { maxBytes: MAX_BODY_BYTES });
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new TrafficError(400, 'invalid_json');
  }
}

export function createApp(config, fetchImpl = fetch) {
  const hits = new Map();
  const geocoder = createGeocoder(config, fetchImpl);
  const traffic = config.trafficExtract
    ? createTraffic({ extractPath: config.trafficExtract, valhallaUrl: config.valhallaUrl, fetchImpl })
    : null;
  traffic?.init();

  const corsHeaders = (origin) => {
    const allowAll = config.corsOrigins.includes('*');
    if (!origin || (!allowAll && !config.corsOrigins.includes(origin))) return {};
    return { 'access-control-allow-origin': allowAll ? '*' : origin, vary: 'origin' };
  };

  const limited = (ip) => {
    if (!config.rateLimitPerMinute) return false;
    const minute = Math.floor(Date.now() / 60000);
    const entry = hits.get(ip);
    if (!entry || entry.minute !== minute) {
      hits.set(ip, { minute, count: 1 });
      return false;
    }
    entry.count += 1;
    return entry.count > config.rateLimitPerMinute;
  };

  /** Turns "lat,lon" or an address into a point; answers the request itself and returns null on failure. */
  async function resolve(text, lang, res, cors, role) {
    const point = parseCoordinate(text);
    if (point) return point;
    try {
      const places = await geocoder.search(text, { limit: 3, lang });
      if (!places.length) {
        json(res, 404, { error: 'address_not_found', role, query: text }, cors);
        return null;
      }
      if (isAmbiguous(places)) {
        json(res, 422, { error: 'address_ambiguous', role, query: text, candidates: places }, cors);
        return null;
      }
      const { lat, lon, label } = places[0];
      return { lat, lon, label };
    } catch (e) {
      json(res, e instanceof GeocoderError ? 502 : 500, { error: e.code ?? 'internal_error', role }, cors);
      return null;
    }
  }

  async function geocode(params, res, cors) {
    const q = params.get('q')?.trim();
    if (!q) return json(res, 400, { error: 'q_required' }, cors);
    const limit = Math.min(Math.max(Number(params.get('limit') ?? 5) || 5, 1), 10);
    const near = parseCoordinate(`${params.get('lat')},${params.get('lon')}`);
    try {
      const places = await geocoder.search(q, { limit, lang: params.get('lang') ?? 'ru', near: near ?? undefined });
      return json(res, 200, places, cors);
    } catch {
      return json(res, 502, { error: 'geocoder_unavailable' }, cors);
    }
  }

  async function reverse(params, res, cors) {
    const point = parseCoordinate(`${params.get('lat')},${params.get('lon')}`);
    if (!point) return json(res, 400, { error: 'lat_and_lon_required' }, cors);
    try {
      const place = await geocoder.reverse(point, { lang: params.get('lang') ?? 'ru' });
      return place ? json(res, 200, place, cors) : json(res, 404, { error: 'nothing_found' }, cors);
    } catch {
      return json(res, 502, { error: 'geocoder_unavailable' }, cors);
    }
  }

  async function route(params, res, cors) {
    const mode = params.get('mode') ?? 'auto';
    if (!MODES[mode]) return json(res, 400, { error: 'invalid_mode', modes: Object.keys(MODES) }, cors);
    const lang = params.get('lang') ?? 'ru';
    const fromText = params.get('from');
    const toText = params.get('to');
    if (!fromText || !toText) return json(res, 400, { error: 'from_and_to_required' }, cors);
    const from = await resolve(fromText, lang, res, cors, 'from');
    if (!from) return;
    const viaTexts = params.getAll('via').filter(Boolean);
    if (viaTexts.length > MAX_VIA) return json(res, 400, { error: 'too_many_via', max: MAX_VIA }, cors);
    const via = [];
    for (const [i, text] of viaTexts.entries()) {
      const point = await resolve(text, lang, res, cors, `via[${i}]`);
      if (!point) return;
      via.push(point);
    }
    const to = await resolve(toText, lang, res, cors, 'to');
    if (!to) return;
    const optimized = params.get('optimize') === 'true' || params.get('optimize') === '1';
    let upstream;
    try {
      upstream = await fetchImpl(`${config.valhallaUrl}/${optimized ? 'optimized_route' : 'route'}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(buildValhallaRequest({ from, via, to, mode, lang, liveTraffic: traffic?.active })),
      });
    } catch {
      return json(res, 502, { error: 'routing_unavailable' }, cors);
    }
    if (upstream.status === 400) {
      const detail = await upstream.json().catch(() => ({}));
      return json(res, 404, { error: 'no_route', message: detail.error ?? 'no route found' }, cors);
    }
    if (!upstream.ok) return json(res, 502, { error: 'routing_unavailable' }, cors);
    return json(res, 200, normalizeRoute(await upstream.json(), { from, via, to, mode, optimized }), cors);
  }

  async function trafficEndpoint(req, res, cors) {
    if (!traffic) return json(res, 501, { error: 'traffic_disabled' }, cors);
    if (!['GET', 'PUT', 'DELETE'].includes(req.method)) return json(res, 405, { error: 'method_not_allowed' }, cors);
    if (req.method !== 'GET' && config.trafficToken && req.headers.authorization !== `Bearer ${config.trafficToken}`) {
      return json(res, 401, { error: 'unauthorized' }, cors);
    }
    try {
      if (req.method === 'GET') return json(res, 200, await traffic.get(), cors);
      if (req.method === 'DELETE') return json(res, 200, await traffic.clear(), cors);
      return json(res, 200, await traffic.put(await readJson(req)), cors);
    } catch (e) {
      if (e instanceof TrafficError) return json(res, e.status, { error: e.code, ...e.detail }, cors);
      console.error('traffic update failed', e);
      return json(res, 500, { error: 'internal_error' }, cors);
    }
  }

  return createServer(async (req, res) => {
    const cors = corsHeaders(req.headers.origin);
    const url = new URL(req.url, 'http://localhost');
    if (req.method === 'OPTIONS') {
      res.writeHead(204, { ...cors, 'access-control-allow-methods': 'GET, PUT, DELETE, OPTIONS', 'access-control-allow-headers': 'content-type, authorization' });
      return res.end();
    }
    if (req.method !== 'GET' && url.pathname !== '/traffic') return json(res, 405, { error: 'method_not_allowed' }, cors);
    if (url.pathname === '/health') return json(res, 200, { status: 'ok' }, cors);
    if (limited(req.socket.remoteAddress ?? 'unknown')) return json(res, 429, { error: 'rate_limited' }, cors);
    if (url.pathname === '/traffic') return trafficEndpoint(req, res, cors);
    if (url.pathname === '/route') return route(url.searchParams, res, cors);
    if (url.pathname === '/geocode') return geocode(url.searchParams, res, cors);
    if (url.pathname === '/reverse') return reverse(url.searchParams, res, cors);
    return json(res, 404, { error: 'not_found' }, cors);
  });
}
