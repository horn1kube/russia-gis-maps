import { cpSync, rmSync, copyFileSync } from 'node:fs';

const root = new URL('../../', import.meta.url);
const out = new URL('../assets/', import.meta.url);
rmSync(out, { recursive: true, force: true });
cpSync(new URL('glyphs/', root), new URL('glyphs/', out), { recursive: true });
cpSync(new URL('sprite/', root), new URL('sprite/', out), { recursive: true });
copyFileSync(new URL('README.md', root), new URL('../README.md', import.meta.url));
