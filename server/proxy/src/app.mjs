import { createServer } from 'node:http';
import { MODES, buildValhallaRequest, normalizeRoute, parseCoordinate } from './route.mjs';

export function loadConfig(env = process.env) {
  return {
    port: Number(env.PORT ?? 8080),
    valhallaUrl: env.VALHALLA_URL ?? 'http://localhost:8002',
    corsOrigins: (env.CORS_ORIGINS ?? '*').split(',').map((s) => s.trim()).filter(Boolean),
    rateLimitPerMinute: Number(env.RATE_LIMIT_PER_MINUTE ?? 120),
  };
}

const json = (res, status, body, headers = {}) => {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', ...headers });
  res.end(JSON.stringify(body));
};

export function createApp(config, fetchImpl = fetch) {
  const hits = new Map();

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

  async function route(params, res, cors) {
    const mode = params.get('mode') ?? 'auto';
    if (!MODES[mode]) return json(res, 400, { error: 'invalid_mode', modes: Object.keys(MODES) }, cors);
    const lang = params.get('lang') ?? 'ru';
    const fromText = params.get('from');
    const toText = params.get('to');
    if (!fromText || !toText) return json(res, 400, { error: 'from_and_to_required' }, cors);
    const from = parseCoordinate(fromText);
    const to = parseCoordinate(toText);
    if (!from || !to) {
      return json(res, 422, { error: 'address_geocoding_unavailable', message: 'from/to must be "lat,lon" until the geocoder is connected' }, cors);
    }
    let upstream;
    try {
      upstream = await fetchImpl(`${config.valhallaUrl}/route`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(buildValhallaRequest({ from, to, mode, lang })),
      });
    } catch {
      return json(res, 502, { error: 'routing_unavailable' }, cors);
    }
    if (upstream.status === 400) {
      const detail = await upstream.json().catch(() => ({}));
      return json(res, 404, { error: 'no_route', message: detail.error ?? 'no route found' }, cors);
    }
    if (!upstream.ok) return json(res, 502, { error: 'routing_unavailable' }, cors);
    return json(res, 200, normalizeRoute(await upstream.json(), { from, to, mode }), cors);
  }

  return createServer(async (req, res) => {
    const cors = corsHeaders(req.headers.origin);
    const url = new URL(req.url, 'http://localhost');
    if (req.method === 'OPTIONS') {
      res.writeHead(204, { ...cors, 'access-control-allow-methods': 'GET, OPTIONS', 'access-control-allow-headers': 'content-type' });
      return res.end();
    }
    if (req.method !== 'GET') return json(res, 405, { error: 'method_not_allowed' }, cors);
    if (url.pathname === '/health') return json(res, 200, { status: 'ok' }, cors);
    if (limited(req.socket.remoteAddress ?? 'unknown')) return json(res, 429, { error: 'rate_limited' }, cors);
    if (url.pathname === '/route') return route(url.searchParams, res, cors);
    return json(res, 404, { error: 'not_found' }, cors);
  });
}
