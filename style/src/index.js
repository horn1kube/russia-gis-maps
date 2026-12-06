export const ATTRIBUTION =
  '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a> · <a href="https://openmaptiles.org/" target="_blank" rel="noopener">OpenMapTiles</a>';

const FONT = ['Noto Sans Regular'];
const FONT_BOLD = ['Noto Sans Bold'];

const labelField = (lang) => [
  'coalesce',
  ['get', `name:${lang}`],
  ['get', 'name'],
  ['get', 'name:latin'],
  ['get', 'name_en'],
];

const road = (id, classes, color, width, casing) => {
  const base = {
    source: 'omt',
    'source-layer': 'transportation',
    filter: ['in', ['get', 'class'], ['literal', classes]],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
  };
  const layers = [];
  if (casing) {
    layers.push({
      ...base,
      id: `${id}-casing`,
      type: 'line',
      paint: { 'line-color': casing, 'line-width': ['interpolate', ['exponential', 1.4], ['zoom'], 10, width * 0.4 + 1, 18, width * 3 + 2] },
    });
  }
  layers.push({
    ...base,
    id,
    type: 'line',
    paint: { 'line-color': color, 'line-width': ['interpolate', ['exponential', 1.4], ['zoom'], 10, width * 0.4, 18, width * 3] },
  });
  return layers;
};

export function buildStyle({ tilesUrl, glyphsUrl, lang = 'ru' }) {
  const name = labelField(lang);
  return {
    version: 8,
    name: 'Rufreegis',
    glyphs: glyphsUrl,
    sources: {
      omt: { type: 'vector', url: tilesUrl, attribution: ATTRIBUTION },
    },
    layers: [
      { id: 'background', type: 'background', paint: { 'background-color': '#f4f1ea' } },
      { id: 'landcover', type: 'fill', source: 'omt', 'source-layer': 'landcover', paint: { 'fill-color': '#e1ebd2' } },
      { id: 'park', type: 'fill', source: 'omt', 'source-layer': 'park', paint: { 'fill-color': '#d5e8c4' } },
      {
        id: 'landuse', type: 'fill', source: 'omt', 'source-layer': 'landuse',
        filter: ['in', ['get', 'class'], ['literal', ['residential', 'industrial', 'cemetery', 'school', 'hospital']]],
        paint: { 'fill-color': ['match', ['get', 'class'], 'industrial', '#e4e0da', 'cemetery', '#d9e6cc', 'residential', '#efebe3', '#ece8df'] },
      },
      { id: 'water', type: 'fill', source: 'omt', 'source-layer': 'water', paint: { 'fill-color': '#a9cfe8' } },
      { id: 'waterway', type: 'line', source: 'omt', 'source-layer': 'waterway', paint: { 'line-color': '#a9cfe8', 'line-width': 1.2 } },
      { id: 'building', type: 'fill', source: 'omt', 'source-layer': 'building', minzoom: 13, paint: { 'fill-color': '#e2ded5', 'fill-outline-color': '#d1ccc0' } },
      ...road('road-minor', ['minor', 'service', 'track', 'path'], '#ffffff', 1.5, '#dad5ca'),
      ...road('road-tertiary', ['tertiary'], '#ffffff', 2.5, '#d4cfc3'),
      ...road('road-secondary', ['secondary'], '#fff6d6', 3.5, '#cfc6a8'),
      ...road('road-primary', ['primary'], '#ffe49a', 4.5, '#c9b46f'),
      ...road('road-trunk', ['trunk', 'motorway'], '#ffcf6b', 5.5, '#c29a45'),
      {
        id: 'street-name', type: 'symbol', source: 'omt', 'source-layer': 'transportation_name', minzoom: 13,
        layout: {
          'symbol-placement': 'line', 'text-field': name, 'text-font': FONT,
          'text-size': ['interpolate', ['linear'], ['zoom'], 13, 10, 18, 14],
          'text-letter-spacing': 0.02, 'text-max-angle': 30,
        },
        paint: { 'text-color': '#4a4a4a', 'text-halo-color': '#ffffff', 'text-halo-width': 1.5 },
      },
      {
        id: 'housenumber', type: 'symbol', source: 'omt', 'source-layer': 'housenumber', minzoom: 17,
        layout: { 'text-field': ['get', 'housenumber'], 'text-font': FONT_BOLD, 'text-size': 12, 'text-allow-overlap': false },
        paint: { 'text-color': '#2b2b2b', 'text-halo-color': '#f4f1ea', 'text-halo-width': 1.5 },
      },
      {
        id: 'poi', type: 'symbol', source: 'omt', 'source-layer': 'poi', minzoom: 16,
        layout: { 'text-field': name, 'text-font': FONT, 'text-size': 11, 'text-anchor': 'top', 'text-offset': [0, 0.6], 'text-optional': true },
        paint: { 'text-color': '#5c4b8a', 'text-halo-color': '#ffffff', 'text-halo-width': 1.2 },
      },
      {
        id: 'place', type: 'symbol', source: 'omt', 'source-layer': 'place',
        filter: ['in', ['get', 'class'], ['literal', ['city', 'town', 'village', 'suburb', 'neighbourhood']]],
        layout: { 'text-field': name, 'text-font': FONT_BOLD, 'text-size': ['match', ['get', 'class'], 'city', 18, 'town', 15, 12] },
        paint: { 'text-color': '#222222', 'text-halo-color': '#ffffff', 'text-halo-width': 1.5 },
      },
    ],
  };
}
