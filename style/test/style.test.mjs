import test from 'node:test';
import assert from 'node:assert/strict';
import { buildStyle } from '../src/index.js';

const style = buildStyle({ tilesUrl: 'pmtiles://x', glyphsUrl: 'g/{fontstack}/{range}.pbf', lang: 'en' });

test('style has labels for streets and house numbers', () => {
  const ids = style.layers.map((l) => l.id);
  assert.ok(ids.includes('street-name'));
  assert.ok(ids.includes('housenumber'));
});

test('label language is honoured', () => {
  const street = style.layers.find((l) => l.id === 'street-name');
  assert.deepEqual(street.layout['text-field'][1], ['get', 'name:en']);
});

test('attribution is bundled', () => {
  assert.match(style.sources.omt.attribution, /OpenStreetMap/);
});

test('every sprite name used by POI rules exists in the sprite', async () => {
  const { POI_ICONS } = await import('../src/poi.js');
  const { readFileSync } = await import('node:fs');
  const sprite = JSON.parse(readFileSync(new URL('../../sprite/sprite.json', import.meta.url), 'utf8'));
  for (const icon of Object.keys(POI_ICONS)) assert.ok(sprite[`poi-${icon}`], icon);
  assert.ok(sprite['poi-default']);
});

test('poi icon expression has unique branch labels', async () => {
  const { poiIconExpression } = await import('../src/poi.js');
  const labels = [];
  const walk = (expr) => {
    for (let i = 2; i < expr.length - 1; i += 2) labels.push(...expr[i]);
    const last = expr[expr.length - 1];
    if (Array.isArray(last)) walk(last);
  };
  const expr = poiIconExpression();
  const inner = expr[expr.length - 1];
  for (const e of [expr, inner]) {
    const keys = [];
    for (let i = 2; i < e.length - 1; i += 2) keys.push(...e[i]);
    assert.equal(new Set(keys).size, keys.length);
  }
  void walk; void labels;
});

test('entrance layers appear only when an entrances source is given', () => {
  assert.ok(!style.layers.some((l) => l.id.startsWith('entrance')));
  const withEntrances = buildStyle({ tilesUrl: 'pmtiles://x', glyphsUrl: 'g', entrancesUrl: 'pmtiles://e', lang: 'ru' });
  const ids = withEntrances.layers.map((l) => l.id);
  assert.deepEqual(ids.filter((i) => i.startsWith('entrance')), ['entrance-dot', 'entrance-ref', 'entrance-flats']);
  assert.ok(withEntrances.sources.entrances);
});
