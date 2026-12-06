import { mkdirSync, writeFileSync } from 'node:fs';
import { buildStyle } from '../src/index.js';

mkdirSync(new URL('../dist/', import.meta.url), { recursive: true });
const style = buildStyle({ tilesUrl: 'pmtiles://./tiles/region.pmtiles', glyphsUrl: './glyphs/{fontstack}/{range}.pbf' });
writeFileSync(new URL('../dist/style.json', import.meta.url), JSON.stringify(style, null, 2));
