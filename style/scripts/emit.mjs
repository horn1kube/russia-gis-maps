import { mkdirSync, writeFileSync, cpSync } from 'node:fs';
import { buildStyle } from '../src/index.js';
import { buildSprite } from './sprite.mjs';

const root = new URL('../../', import.meta.url);
const dist = new URL('../dist/', import.meta.url);
mkdirSync(dist, { recursive: true });
const style = buildStyle({
  tilesUrl: 'pmtiles://./tiles/region.pmtiles',
  glyphsUrl: './glyphs/{fontstack}/{range}.pbf',
  spriteUrl: './sprite/sprite',
  entrancesUrl: 'pmtiles://./tiles/entrances.pmtiles',
});
writeFileSync(new URL('style.json', dist), JSON.stringify(style, null, 2));
const count = buildSprite(new URL('sprite/', root));
cpSync(new URL('sprite/', root), new URL('demo/public/sprite/', root), { recursive: true });
console.log(`style.json + sprite (${count} icons)`);
