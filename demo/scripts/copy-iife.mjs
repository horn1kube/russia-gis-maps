import { copyFileSync, existsSync } from 'node:fs';

const from = new URL('../../sdk/dist/rufreegis.iife.js', import.meta.url);
if (existsSync(from)) copyFileSync(from, new URL('../public/rufreegis.iife.js', import.meta.url));
