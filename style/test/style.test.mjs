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
