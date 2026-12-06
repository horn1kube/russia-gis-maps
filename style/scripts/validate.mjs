import { readFileSync } from 'node:fs';
import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec';

const style = JSON.parse(readFileSync(new URL('../dist/style.json', import.meta.url), 'utf8'));
const errors = validateStyleMin(style);
errors.forEach((e) => console.error(e.message));
process.exit(errors.length ? 1 : 0);
