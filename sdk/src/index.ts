import maplibregl from 'maplibre-gl';
import maplibreCss from 'maplibre-gl/dist/maplibre-gl.css?inline';
import { Protocol } from 'pmtiles';
import { buildStyle } from '@rufreegis/style';

export type LngLat = [number, number];

export interface MapOptions {
  container: string | HTMLElement;
  center?: LngLat;
  zoom?: number;
  /** URL of the PMTiles archive (or TileJSON). Plain .pmtiles URLs are wrapped automatically. */
  tiles: string;
  /** Glyph PBF URL template `.../{fontstack}/{range}.pbf`. Defaults to the copy shipped on jsDelivr. */
  glyphs?: string;
  /** Base URL of the POI sprite (without .png/.json), e.g. `/sprite/sprite`. */
  sprite?: string; // defaults to the copy shipped on jsDelivr
  /** URL of the entrances PMTiles archive built by `tiles/build.sh`. Optional. */
  entrances?: string;
  /** Base URL of the Rufreegis proxy (e.g. `http://localhost:8080`). Needed for `route()`. */
  api?: string;
  lang?: string;
}

export type RouteMode = 'auto' | 'pedestrian' | 'bicycle';

export interface RouteStep {
  instruction: string;
  distance: number;
  duration: number;
  type: number;
  street: string | null;
  location: LngLat;
}

export interface Route {
  mode: RouteMode;
  from: { lat: number; lon: number; label?: string };
  /** Intermediate stops in visiting order (differs from the input order when `optimize` is on). */
  via: { lat: number; lon: number; label?: string }[];
  /** For each entry of `via`, its index in the `via` array you passed in. */
  order: number[];
  /** Distance (m) and duration (s) of each leg: from→via[0], via[0]→via[1], …, via[n-1]→to. */
  legs: { distance: number; duration: number }[];
  to: { lat: number; lon: number; label?: string };
  distance: number;
  duration: number;
  bbox: [number, number, number, number];
  geometry: { type: 'LineString'; coordinates: LngLat[] };
  steps: RouteStep[];
}

export interface Place {
  label: string;
  lat: number;
  lon: number;
  type: string;
  street: string | null;
  housenumber: string | null;
  city: string | null;
  postcode: string | null;
}

export class RouteError extends Error {
  constructor(readonly status: number, readonly code: string, message?: string, readonly candidates?: Place[]) {
    super(message ?? code);
  }
}

export interface MarkerOptions {
  /** Background colour of the marker (any CSS colour). */
  color?: string;
  /** Short text: the marker itself when there is no icon, otherwise a small badge in the corner. */
  label?: string;
  /**
   * Icon inside the marker: a built-in name (see `ICONS`), an image URL, an inline `<svg>…</svg>` string
   * or any text/emoji (e.g. `'🚚'`).
   */
  icon?: string;
  /** Diameter in pixels. Default 28. */
  size?: number;
  popup?: string;
  /** Lets the user drag the marker; listen with `marker.on('dragend', …)`. */
  draggable?: boolean;
  /** Fully custom DOM element; `color`, `label`, `icon` and `size` are ignored. */
  element?: HTMLElement;
}

const svg = (body: string) => `<svg viewBox="0 0 24 24" width="100%" height="100%" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

/** Built-in marker icons for the `icon` option. */
export const ICONS: Record<string, string> = {
  box: svg('<path d="M3 8l9-5 9 5v8l-9 5-9-5z"/><path d="M3 8l9 5 9-5M12 13v8"/>'),
  home: svg('<path d="M4 11l8-7 8 7v9H4z"/><path d="M10 20v-6h4v6"/>'),
  store: svg('<path d="M4 9l1.5-5h13L20 9"/><path d="M4 9a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0A2.7 2.7 0 0 0 20 9"/><path d="M5 12v8h14v-8M10 20v-4h4v4"/>'),
  flag: svg('<path d="M6 21V4M6 4h12l-2.5 4L18 12H6"/>'),
  person: svg('<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7"/>'),
  car: svg('<path d="M3 15v-3l2-5h14l2 5v3zM3 15v3M21 15v3"/><circle cx="7.5" cy="15" r="1" fill="#fff"/><circle cx="16.5" cy="15" r="1" fill="#fff"/>'),
  bike: svg('<circle cx="6" cy="16" r="3.5"/><circle cx="18" cy="16" r="3.5"/><path d="M6 16l4-8h5l3 8M10 8H8"/>'),
  star: svg('<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>'),
  pin: svg('<path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>'),
};

function markerElement(o: MarkerOptions): HTMLElement {
  if (o.element) return o.element;
  const size = o.size ?? 28;
  const el = document.createElement('div');
  el.style.cssText = `width:${size}px;height:${size}px;border-radius:50%;background:${o.color ?? '#e03131'};color:#fff;border:2px solid #fff;box-sizing:border-box;box-shadow:0 1px 4px #0006;display:flex;align-items:center;justify-content:center;font:700 ${Math.round(size * 0.46)}px system-ui,sans-serif;cursor:pointer`;
  const inner = Math.round(size * 0.58);
  if (o.icon) {
    const builtin = ICONS[o.icon];
    if (builtin || o.icon.trimStart().startsWith('<svg')) {
      const box = document.createElement('div');
      box.style.cssText = `width:${inner}px;height:${inner}px`;
      box.innerHTML = builtin ?? o.icon;
      el.append(box);
    } else if (/^(https?:|data:|\/|\.)/.test(o.icon)) {
      const img = document.createElement('img');
      img.src = o.icon;
      img.alt = '';
      img.style.cssText = `width:${inner}px;height:${inner}px;object-fit:contain`;
      el.append(img);
    } else {
      el.append(document.createTextNode(o.icon));
    }
    if (o.label) {
      const badge = document.createElement('span');
      badge.textContent = o.label;
      badge.style.cssText = `position:absolute;top:-7px;right:-7px;min-width:16px;height:16px;padding:0 3px;box-sizing:border-box;border-radius:8px;background:#212529;color:#fff;border:1.5px solid #fff;font:700 10px/13px system-ui,sans-serif;text-align:center`;
      el.append(badge);
    }
  } else if (o.label) {
    el.textContent = o.label;
  }
  return el;
}

// Plain <script> build: assets sit next to dist/ (works for jsDelivr and for self-hosted copies).
// ES build used through a bundler: fall back to the copy published on jsDelivr.
const scriptSrc = typeof document === 'undefined' ? undefined : (document.currentScript as HTMLScriptElement | null)?.src;
const CDN = scriptSrc
  ? new URL('../assets', scriptSrc).href
  : `https://cdn.jsdelivr.net/npm/@rufreegis/map@${__VERSION__}/assets`;

let protocolAdded = false;

const THEME_CSS = `
.maplibregl-popup-content{padding:10px 14px;border-radius:12px;box-shadow:0 6px 22px rgba(0,0,0,.2);font:14px/1.4 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;color:#212529}
.maplibregl-popup-tip{filter:drop-shadow(0 2px 2px rgba(0,0,0,.12))}
.maplibregl-popup-close-button{width:24px;height:24px;margin:4px;border-radius:50%;font-size:18px;line-height:22px;color:#868e96}
.maplibregl-popup-close-button:hover{background:#f1f3f5;color:#212529}
.maplibregl-ctrl-group{border-radius:12px;box-shadow:0 2px 10px rgba(0,0,0,.18)}
.maplibregl-ctrl-group:not(:empty){box-shadow:0 2px 10px rgba(0,0,0,.18)}
.maplibregl-ctrl-group button{width:36px;height:36px}
.maplibregl-ctrl-attrib{border-radius:8px 0 0 0;font-size:11px}
`;

function injectCss(): void {
  if (document.getElementById('rufreegis-css')) return;
  const style = document.createElement('style');
  style.id = 'rufreegis-css';
  style.textContent = maplibreCss + THEME_CSS;
  document.head.appendChild(style);
}

export class RufreegisMap {
  readonly map: maplibregl.Map;
  private readonly opts: MapOptions;
  /** Markers of the last route in visiting order: [from, ...via, to]. */
  routeMarkers: maplibregl.Marker[] = [];

  constructor(opts: MapOptions) {
    this.opts = opts;
    injectCss();
    if (!protocolAdded) {
      maplibregl.addProtocol('pmtiles', new Protocol().tile);
      protocolAdded = true;
    }
    this.map = new maplibregl.Map({
      container: opts.container,
      style: this.style(opts.lang ?? 'ru'),
      center: opts.center ?? [30.32, 59.88],
      zoom: opts.zoom ?? 11,
      attributionControl: false,
    });
    this.map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    this.map.addControl(new maplibregl.AttributionControl({ compact: true }));
  }

  private entrancesUrl(): string | undefined {
    const url = this.opts.entrances;
    if (!url) return undefined;
    return `pmtiles://${new URL(url, location.href).href}`;
  }

  private style(lang: string) {
    const url = this.opts.tiles;
    const tilesUrl = url.endsWith('.pmtiles') ? `pmtiles://${new URL(url, location.href).href}` : url;
    const spriteUrl = new URL(this.opts.sprite ?? `${CDN}/sprite/sprite`, location.href).href;
    return buildStyle({ tilesUrl, glyphsUrl: this.opts.glyphs ?? `${CDN}/glyphs/{fontstack}/{range}.pbf`, spriteUrl, entrancesUrl: this.entrancesUrl(), lang }) as maplibregl.StyleSpecification;
  }

  setLang(lang: string): void {
    this.map.setStyle(this.style(lang));
  }

  addMarker(position: LngLat, options: MarkerOptions = {}): maplibregl.Marker {
    const plain = !options.element && !options.label && !options.icon && !options.size;
    const marker = plain
      ? new maplibregl.Marker({ color: options.color ?? '#e03131', draggable: options.draggable })
      : new maplibregl.Marker({ element: markerElement(options), draggable: options.draggable });
    marker.setLngLat(position).addTo(this.map);
    if (options.popup) marker.setPopup(new maplibregl.Popup({ offset: (options.size ?? 28) / 2 + 6, closeButton: false, className: 'rufreegis-popup' }).setText(options.popup));
    return marker;
  }

  on(event: 'click', handler: (position: LngLat) => void): void {
    this.map.on(event, (e) => handler([e.lngLat.lng, e.lngLat.lat]));
  }

  /** Requests a route from the proxy and draws it. Points are [lon, lat] or an address string; `via` adds intermediate stops (up to 18); `optimize` reorders them for the shortest trip. */
  async route(from: LngLat | string, to: LngLat | string, options: { via?: (LngLat | string)[]; mode?: RouteMode; lang?: string; fit?: boolean; optimize?: boolean; markers?: boolean | MarkerOptions[] } = {}): Promise<Route> {
    const params = new URLSearchParams({
      from: typeof from === 'string' ? from : `${from[1]},${from[0]}`,
      to: typeof to === 'string' ? to : `${to[1]},${to[0]}`,
      mode: options.mode ?? 'auto',
      lang: options.lang ?? this.opts.lang ?? 'ru',
    });
    if (options.optimize) params.set('optimize', 'true');
    for (const p of options.via ?? []) params.append('via', typeof p === 'string' ? p : `${p[1]},${p[0]}`);
    const body = await this.request('/route', params);
    this.drawRoute(body as Route);
    if (options.markers !== false) this.drawRouteMarkers(body as Route, Array.isArray(options.markers) ? options.markers : []);
    if (options.fit !== false) {
      const [w, s, e, n] = (body as Route).bbox;
      this.map.fitBounds([[w, s], [e, n]], { padding: 60, duration: 0 });
    }
    return body as Route;
  }

  /** Searches places and addresses. Results are biased to the current map center. */
  async geocode(query: string, options: { limit?: number; lang?: string } = {}): Promise<Place[]> {
    const center = this.map.getCenter();
    const params = new URLSearchParams({
      q: query,
      limit: String(options.limit ?? 5),
      lang: options.lang ?? this.opts.lang ?? 'ru',
      lat: String(center.lat),
      lon: String(center.lng),
    });
    return this.request('/geocode', params) as Promise<Place[]>;
  }

  /** Finds the address nearest to a point ([lon, lat]), or null when there is none. */
  async reverse(position: LngLat, options: { lang?: string } = {}): Promise<Place | null> {
    const params = new URLSearchParams({ lat: String(position[1]), lon: String(position[0]), lang: options.lang ?? this.opts.lang ?? 'ru' });
    try {
      return (await this.request('/reverse', params)) as Place;
    } catch (e) {
      if (e instanceof RouteError && e.status === 404) return null;
      throw e;
    }
  }

  private async request(path: string, params: URLSearchParams): Promise<any> {
    if (!this.opts.api) throw new Error('Set the `api` option to use routing and search');
    const res = await fetch(`${this.opts.api.replace(/\/$/, '')}${path}?${params}`);
    const body = await res.json();
    if (!res.ok) throw new RouteError(res.status, body.error ?? 'error', body.message, body.candidates);
    return body;
  }

  private drawRouteMarkers(route: Route, styles: MarkerOptions[]): void {
    this.clearRouteMarkers();
    // styles are given in input order: [from, ...via as passed, to]; markers go in visiting order
    const ordered = styles.length ? [styles[0], ...route.order.map((i) => styles[i + 1]), styles[route.order.length + 1]] : [];
    styles = ordered;
    const stops = [
      { p: route.from, label: 'A', color: '#2f9e44' },
      ...route.via.map((p, i) => ({ p, label: String(i + 1), color: '#1c7ed6' })),
      { p: route.to, label: 'B', color: '#e03131' },
    ];
    this.routeMarkers = stops.map(({ p, label, color }, i) => this.addMarker([p.lon, p.lat], { label, color, popup: p.label, ...styles[i] }));
  }

  private clearRouteMarkers(): void {
    this.routeMarkers.forEach((m) => m.remove());
    this.routeMarkers = [];
  }

  clearRoute(): void {
    this.clearRouteMarkers();
    const source = this.map.getSource('rufreegis-route') as maplibregl.GeoJSONSource | undefined;
    source?.setData({ type: 'FeatureCollection', features: [] });
  }

  private drawRoute(route: Route): void {
    const data = { type: 'Feature', properties: {}, geometry: route.geometry } as const;
    const source = this.map.getSource('rufreegis-route') as maplibregl.GeoJSONSource | undefined;
    if (source) {
      source.setData(data);
      return;
    }
    this.map.addSource('rufreegis-route', { type: 'geojson', data });
    this.map.addLayer({ id: 'rufreegis-route-casing', type: 'line', source: 'rufreegis-route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': 9 } });
    this.map.addLayer({ id: 'rufreegis-route', type: 'line', source: 'rufreegis-route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#1c7ed6', 'line-width': 5 } });
  }

  destroy(): void {
    this.map.remove();
  }
}

export { maplibregl };
