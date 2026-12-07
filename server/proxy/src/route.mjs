import { decodePolyline } from './polyline.mjs';

export const MODES = { auto: 'auto', pedestrian: 'pedestrian', bicycle: 'bicycle' };
const LANGUAGES = { ru: 'ru-RU', en: 'en-US' };

/** Parses "lat,lon" into a point, or returns null when the text is not a coordinate pair. */
export function parseCoordinate(text) {
  const match = /^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/.exec(text ?? '');
  if (!match) return null;
  const lat = Number(match[1]);
  const lon = Number(match[2]);
  if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;
  return { lat, lon };
}

/**
 * Valhalla applies live traffic speeds only when the request carries a time, so while speeds are set
 * the route is asked for the current time (date_time type 0). Closures apply either way.
 */
export function buildValhallaRequest({ from, via = [], to, mode, lang, liveTraffic = false }) {
  return {
    ...(liveTraffic ? { date_time: { type: 0 } } : {}),
    locations: [from, ...via, to].map((p) => ({ lat: p.lat, lon: p.lon })),
    costing: MODES[mode],
    language: LANGUAGES[lang] ?? lang,
    units: 'kilometers',
    directions_type: 'instructions',
  };
}

/** Converts a Valhalla route response to the engine-independent Rufreegis format. */
export function normalizeRoute(valhalla, { from, via = [], to, mode, optimized = false }) {
  const trip = valhalla.trip;
  // optimized_route reports where each input location ended up: locations[k].original_index
  const order = optimized ? trip.locations.slice(1, -1).map((l) => l.original_index - 1) : via.map((_, i) => i);
  const orderedVia = order.map((i) => via[i]);
  const legs = trip.legs;
  const coordinates = legs.flatMap((leg, i) => {
    const points = decodePolyline(leg.shape);
    return i === 0 ? points : points.slice(1);
  });
  let offset = 0;
  const steps = [];
  for (const leg of legs) {
    const shape = decodePolyline(leg.shape);
    for (const m of leg.maneuvers) {
      steps.push({
        instruction: m.instruction,
        distance: Math.round(m.length * 1000),
        duration: Math.round(m.time),
        type: m.type,
        street: m.street_names?.[0] ?? null,
        location: coordinates[offset + m.begin_shape_index] ?? shape[m.begin_shape_index],
      });
    }
    offset += shape.length - 1;
  }
  const s = trip.summary;
  return {
    mode,
    from,
    via: orderedVia,
    order,
    to,
    distance: Math.round(s.length * 1000),
    duration: Math.round(s.time),
    bbox: [s.min_lon, s.min_lat, s.max_lon, s.max_lat],
    geometry: { type: 'LineString', coordinates },
    legs: legs.map((leg) => ({ distance: Math.round(leg.summary.length * 1000), duration: Math.round(leg.summary.time) })),
    steps,
  };
}
