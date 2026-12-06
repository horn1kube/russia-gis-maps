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
  color?: string;
  label?: string;
  popup?: string;
}

// Plain <script> build: assets sit next to dist/ (works for jsDelivr and for self-hosted copies).
// ES build used through a bundler: fall back to the copy published on jsDelivr.
const scriptSrc = typeof document === 'undefined' ? undefined : (document.currentScript as HTMLScriptElement | null)?.src;
const CDN = scriptSrc
  ? new URL('../assets', scriptSrc).href
  : `https://cdn.jsdelivr.net/npm/@rufreegis/map@${__VERSION__}/assets`;

let protocolAdded = false;

function injectCss(): void {
  if (document.getElementById('rufreegis-css')) return;
  const style = document.createElement('style');
  style.id = 'rufreegis-css';
  style.textContent = maplibreCss;
  document.head.appendChild(style);
}

export class RufreegisMap {
  readonly map: maplibregl.Map;
  private readonly opts: MapOptions;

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
    const marker = new maplibregl.Marker({ color: options.color ?? '#e03131' }).setLngLat(position).addTo(this.map);
    if (options.popup) marker.setPopup(new maplibregl.Popup({ offset: 24 }).setText(options.popup));
    return marker;
  }

  on(event: 'click', handler: (position: LngLat) => void): void {
    this.map.on(event, (e) => handler([e.lngLat.lng, e.lngLat.lat]));
  }

  /** Requests a route from the proxy and draws it. Points are [lon, lat] or an address string. */
  async route(from: LngLat | string, to: LngLat | string, options: { mode?: RouteMode; lang?: string; fit?: boolean } = {}): Promise<Route> {
    const params = new URLSearchParams({
      from: typeof from === 'string' ? from : `${from[1]},${from[0]}`,
      to: typeof to === 'string' ? to : `${to[1]},${to[0]}`,
      mode: options.mode ?? 'auto',
      lang: options.lang ?? this.opts.lang ?? 'ru',
    });
    const body = await this.request('/route', params);
    this.drawRoute(body as Route);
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

  clearRoute(): void {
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
