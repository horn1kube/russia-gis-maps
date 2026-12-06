import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

export default defineConfig({
  define: { __VERSION__: JSON.stringify(version) },
  build: {
    lib: { entry: 'src/index.ts', name: 'Rufreegis', formats: ['es', 'iife'], fileName: (f) => (f === 'es' ? 'rufreegis.js' : 'rufreegis.iife.js') },
    sourcemap: true,
  },
});
