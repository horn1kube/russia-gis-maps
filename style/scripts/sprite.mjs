import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { Resvg } from '@resvg/resvg-js';
import { POI_ICONS } from '../src/poi.js';

const require = createRequire(import.meta.url);
const makiDir = new URL('./icons/', pathToFileURL(require.resolve('@mapbox/maki/package.json')));

const SIZE = 20;
const PAD = 2;
const COLS = 8;

const glyph = (name) => {
  const svg = readFileSync(new URL(`${name}.svg`, makiDir), 'utf8');
  return svg.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
};

const badge = (x, y, color, inner) =>
  `<g transform="translate(${x} ${y}) scale(${SIZE / 15})">` +
  (inner
    ? `<g fill="#fff" stroke="#fff" stroke-width="2.4" stroke-linejoin="round">${inner}</g><g fill="${color}">${inner}</g>`
    : `<circle cx="7.5" cy="7.5" r="3.2" fill="${color}" stroke="#fff" stroke-width="1.4"/>`) +
  '</g>';

export function buildSprite(outDir) {
  const names = [...Object.keys(POI_ICONS), 'default'];
  const cell = SIZE + PAD * 2;
  const rows = Math.ceil(names.length / COLS);
  const width = COLS * cell;
  const height = rows * cell;
  const json = {};
  let body = '';
  names.forEach((name, i) => {
    const x = (i % COLS) * cell + PAD;
    const y = Math.floor(i / COLS) * cell + PAD;
    const isDefault = name === 'default';
    body += badge(x, y, isDefault ? '#868e96' : POI_ICONS[name], isDefault ? '' : glyph(name));
    json[`poi-${name}`] = { x, y, width: SIZE, height: SIZE, pixelRatio: 1 };
  });
  mkdirSync(outDir, { recursive: true });
  for (const ratio of [1, 2]) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${body}</svg>`;
    const png = new Resvg(svg, { fitTo: { mode: 'zoom', value: ratio } }).render().asPng();
    const suffix = ratio === 1 ? '' : '@2x';
    writeFileSync(new URL(`sprite${suffix}.png`, outDir), png);
    const scaled = Object.fromEntries(
      Object.entries(json).map(([k, v]) => [k, { x: v.x * ratio, y: v.y * ratio, width: v.width * ratio, height: v.height * ratio, pixelRatio: ratio }]),
    );
    writeFileSync(new URL(`sprite${suffix}.json`, outDir), JSON.stringify(scaled));
  }
  return names.length;
}
