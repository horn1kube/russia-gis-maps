import { HIDDEN_POI, TIER_MINZOOM, poiIconExpression, poiTierExpression } from './poi.js';

export const ATTRIBUTION =
  '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a> · <a href="https://openmaptiles.org/" target="_blank" rel="noopener">OpenMapTiles</a>';

const FONT = ['Noto Sans Regular'];
const FONT_BOLD = ['Noto Sans Bold'];

const COLORS = {
  background: '#f3f1ec',
  park: '#cfe6b8',
  wood: '#d9ebc4',
  water: '#a5d3f0',
  building: '#e6e1d7',
  buildingLine: '#cfc8b9',
  text: '#2f2f2f',
  halo: '#ffffff',
};

const labelField = (lang) => [
  'coalesce',
  ['get', `name:${lang}`],
  ['get', 'name'],
  ['get', 'name:latin'],
  ['get', 'name_en'],
];

const width = (min, max) => ['interpolate', ['exponential', 1.5], ['zoom'], 10, min, 18, max];

const road = (id, classes, color, casing, w) => {
  const base = {
    source: 'omt',
    'source-layer': 'transportation',
    filter: ['all', ['in', ['get', 'class'], ['literal', classes]], ['!=', ['get', 'brunnel'], 'tunnel']],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
  };
  return [
    { ...base, id: `${id}-casing`, type: 'line', paint: { 'line-color': casing, 'line-width': width(w[0] + 0.8, w[1] + 2.5) } },
    { ...base, id, type: 'line', paint: { 'line-color': color, 'line-width': width(w[0], w[1]) } },
  ];
};

const poiLayers = (name, hidden, hiddenClass) => {
  const notEntrance = ['!', ['in', 'станция метро', ['to-string', ['coalesce', ['get', 'name'], '']]]];
  return Object.entries(TIER_MINZOOM).map(([tier, minzoom]) => ({
    id: `poi-t${tier}`, type: 'symbol', source: 'omt', 'source-layer': 'poi', minzoom,
    filter: ['all', hidden, hiddenClass, notEntrance, ['==', poiTierExpression(), Number(tier)]],
    layout: {
      'icon-image': poiIconExpression(),
      'icon-size': 0.8,
      'symbol-sort-key': ['coalesce', ['get', 'rank'], 100],
      'text-field': name,
      'text-font': Number(tier) === 1 ? FONT_BOLD : FONT,
      'text-size': Number(tier) === 1 ? 12 : 11,
      'text-variable-anchor': ['left', 'right', 'bottom', 'top'],
      'text-radial-offset': 0.9,
      'text-justify': 'auto',
      'text-max-width': 7,
    },
    paint: { 'text-color': '#3c3a46', 'text-halo-color': COLORS.halo, 'text-halo-width': 1.5 },
  }));
};

export function buildStyle({ tilesUrl, glyphsUrl, spriteUrl, entrancesUrl, lang = 'ru' }) {
  const name = labelField(lang);
  const hidden = ['!', ['in', ['get', 'subclass'], ['literal', HIDDEN_POI]]];
  const hiddenClass = ['!', ['in', ['get', 'class'], ['literal', HIDDEN_POI]]];
  const style = {
    version: 8,
    name: 'Rufreegis',
    glyphs: glyphsUrl,
    sources: {
      omt: { type: 'vector', url: tilesUrl, attribution: ATTRIBUTION },
    },
    layers: [
      { id: 'background', type: 'background', paint: { 'background-color': COLORS.background } },
      { id: 'landcover', type: 'fill', source: 'omt', 'source-layer': 'landcover', paint: { 'fill-color': COLORS.wood } },
      { id: 'park', type: 'fill', source: 'omt', 'source-layer': 'park', paint: { 'fill-color': COLORS.park } },
      {
        id: 'landuse', type: 'fill', source: 'omt', 'source-layer': 'landuse',
        filter: ['in', ['get', 'class'], ['literal', ['residential', 'industrial', 'cemetery', 'school', 'hospital', 'playground', 'pitch']]],
        paint: {
          'fill-color': ['match', ['get', 'class'],
            'industrial', '#e7e3dd', 'cemetery', '#d4e5c6', 'school', '#efe9f4', 'hospital', '#f8e8e8',
            'playground', '#dcebc8', 'pitch', '#dcebc8', 'residential', '#f0ede6', '#ece8df'],
        },
      },
      { id: 'water', type: 'fill', source: 'omt', 'source-layer': 'water', paint: { 'fill-color': COLORS.water } },
      { id: 'waterway', type: 'line', source: 'omt', 'source-layer': 'waterway', paint: { 'line-color': COLORS.water, 'line-width': width(0.6, 4) } },
      {
        id: 'rail', type: 'line', source: 'omt', 'source-layer': 'transportation', minzoom: 12,
        filter: ['==', ['get', 'class'], 'rail'],
        paint: { 'line-color': '#b8b2a6', 'line-width': 1.2, 'line-dasharray': [4, 3] },
      },
      {
        id: 'building', type: 'fill', source: 'omt', 'source-layer': 'building', minzoom: 13,
        paint: { 'fill-color': COLORS.building, 'fill-outline-color': COLORS.buildingLine },
      },
      {
        id: 'path', type: 'line', source: 'omt', 'source-layer': 'transportation', minzoom: 16.5,
        filter: ['in', ['get', 'class'], ['literal', ['path', 'track']]],
        paint: { 'line-color': '#d6d0c4', 'line-width': 0.8, 'line-dasharray': [2, 2] },
      },
      ...road('road-service', ['service'], '#ffffff', '#ddd8cc', [0.4, 2.5]),
      ...road('road-minor', ['minor'], '#ffffff', '#d6d1c4', [0.8, 4]),
      ...road('road-tertiary', ['tertiary'], '#ffffff', '#cfc9bb', [1.2, 6]),
      ...road('road-secondary', ['secondary'], '#fff4cf', '#d6c78f', [1.6, 8]),
      ...road('road-primary', ['primary'], '#ffe08a', '#d1a83f', [2, 10]),
      ...road('road-trunk', ['trunk', 'motorway'], '#ffc65c', '#c4902c', [2.4, 12]),
      {
        id: 'street-name', type: 'symbol', source: 'omt', 'source-layer': 'transportation_name', minzoom: 12,
        layout: {
          'symbol-placement': 'line', 'text-field': name, 'text-font': FONT_BOLD,
          'text-size': ['interpolate', ['linear'], ['zoom'], 12, 10, 18, 14],
          'text-letter-spacing': 0.03, 'text-max-angle': 30, 'symbol-spacing': 350,
        },
        paint: { 'text-color': COLORS.text, 'text-halo-color': COLORS.halo, 'text-halo-width': 2 },
      },
      {
        id: 'housenumber', type: 'symbol', source: 'omt', 'source-layer': 'housenumber', minzoom: 16.5,
        layout: { 'text-field': ['get', 'housenumber'], 'text-font': FONT_BOLD, 'text-size': ['interpolate', ['linear'], ['zoom'], 16.5, 10, 19, 13] },
        paint: { 'text-color': '#6b6558', 'text-halo-color': COLORS.building, 'text-halo-width': 1.5 },
      },
      ...poiLayers(name, hidden, hiddenClass),
      {
        id: 'water-name', type: 'symbol', source: 'omt', 'source-layer': 'water_name', minzoom: 10,
        layout: { 'text-field': name, 'text-font': FONT, 'text-size': 12 },
        paint: { 'text-color': '#4d8db8', 'text-halo-color': COLORS.halo, 'text-halo-width': 1.5 },
      },
      {
        id: 'place', type: 'symbol', source: 'omt', 'source-layer': 'place',
        filter: ['in', ['get', 'class'], ['literal', ['city', 'town', 'village', 'suburb', 'neighbourhood']]],
        layout: {
          'text-field': name, 'text-font': FONT_BOLD,
          'text-size': ['match', ['get', 'class'], 'city', 20, 'town', 16, 'suburb', 13, 12],
          'text-transform': ['match', ['get', 'class'], ['suburb', 'neighbourhood'], 'uppercase', 'none'],
          'text-letter-spacing': 0.05,
        },
        paint: { 'text-color': '#262626', 'text-halo-color': COLORS.halo, 'text-halo-width': 2 },
      },
    ],
  };
  if (spriteUrl) style.sprite = spriteUrl;
  if (entrancesUrl) {
    style.sources.entrances = { type: 'vector', url: entrancesUrl, attribution: ATTRIBUTION };
    const flatsPrefix = lang === 'ru' ? 'кв. ' : 'apt ';
    const hasRef = ['has', 'ref'];
    const at = (a, b) => ['interpolate', ['linear'], ['zoom'], 17, a, 20, b];
    const dotRadius = (ref, plain) => at(['case', hasRef, ref, plain], ['case', hasRef, ref * 1.5, plain * 2]);
    style.layers.push(
      {
        id: 'entrance-dot', type: 'circle', source: 'entrances', 'source-layer': 'entrance', minzoom: 17,
        paint: {
          'circle-radius': dotRadius(5, 2.5),
          'circle-color': ['case', hasRef, '#ffffff', '#1c7ed6'],
          'circle-stroke-color': '#1c7ed6',
          'circle-stroke-width': ['case', hasRef, 1.5, 1],
        },
      },
      {
        id: 'entrance-ref', type: 'symbol', source: 'entrances', 'source-layer': 'entrance', minzoom: 17,
        filter: hasRef,
        layout: { 'text-field': ['get', 'ref'], 'text-font': FONT_BOLD, 'text-size': at(8, 12), 'text-allow-overlap': true, 'text-ignore-placement': true },
        paint: { 'text-color': '#1c4f8f' },
      },
      {
        id: 'entrance-flats', type: 'symbol', source: 'entrances', 'source-layer': 'entrance', minzoom: 19,
        filter: ['has', 'flats'],
        layout: { 'text-field': ['concat', flatsPrefix, ['get', 'flats']], 'text-font': FONT, 'text-size': 10, 'text-anchor': 'top', 'text-offset': [0, 1.1], 'text-optional': true },
        paint: { 'text-color': '#1c4f8f', 'text-halo-color': COLORS.halo, 'text-halo-width': 1.5 },
      },
    );
  }
  return style;
}
