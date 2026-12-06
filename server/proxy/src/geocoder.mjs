const PHOTON_LANGS = { ru: 'default' };

const distanceMeters = (a, b) => {
  const k = Math.cos((a.lat * Math.PI) / 180);
  return Math.hypot((a.lon - b.lon) * k, a.lat - b.lat) * 111_320;
};

/** Builds a human readable label from Photon properties, e.g. "Московский проспект, 168, Санкт-Петербург". */
export function labelOf(p) {
  const street = p.street ?? (p.osm_key === 'highway' ? p.name : undefined);
  const parts = [];
  if (p.housenumber && street) parts.push(`${street}, ${p.housenumber}`);
  else if (p.name) parts.push(p.name);
  else if (street) parts.push(street);
  if (p.district && !parts.includes(p.district)) parts.push(p.district);
  const city = p.city ?? p.town ?? p.village;
  if (city && !parts.includes(city)) parts.push(city);
  return parts.join(', ');
}

export function toPlace(feature) {
  const p = feature.properties ?? {};
  const [lon, lat] = feature.geometry.coordinates;
  return {
    label: labelOf(p),
    lat,
    lon,
    type: p.osm_value ?? p.type ?? 'place',
    street: p.street ?? null,
    housenumber: p.housenumber ?? null,
    city: p.city ?? p.town ?? p.village ?? null,
    postcode: p.postcode ?? null,
  };
}

/** Two results with the same label that lie far apart mean the query is ambiguous. */
export function isAmbiguous(places) {
  if (places.length < 2) return false;
  const [a, b] = places;
  return a.label === b.label && distanceMeters(a, b) > 300;
}

export class GeocoderError extends Error {
  constructor(code, message) {
    super(message ?? code);
    this.code = code;
  }
}

export function createGeocoder(config, fetchImpl = fetch) {
  const call = async (path, params) => {
    let res;
    try {
      res = await fetchImpl(`${config.photonUrl}${path}?${params}`);
    } catch {
      throw new GeocoderError('geocoder_unavailable');
    }
    if (!res.ok) throw new GeocoderError('geocoder_unavailable');
    return (await res.json()).features ?? [];
  };

  return {
    async search(query, { limit = 5, lang = 'ru', near } = {}) {
      const params = new URLSearchParams({ q: query, limit: String(limit), lang: PHOTON_LANGS[lang] ?? lang });
      if (config.geocodeBbox) params.set('bbox', config.geocodeBbox);
      if (near) {
        params.set('lat', String(near.lat));
        params.set('lon', String(near.lon));
      }
      return (await call('/api', params)).map(toPlace);
    },
    async reverse(point, { lang = 'ru' } = {}) {
      const params = new URLSearchParams({ lat: String(point.lat), lon: String(point.lon), limit: '1', lang: PHOTON_LANGS[lang] ?? lang });
      const [feature] = await call('/reverse', params);
      return feature ? toPlace(feature) : null;
    },
  };
}
