import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    lib: { entry: 'src/index.ts', name: 'Rufreegis', formats: ['es', 'iife'], fileName: (f) => (f === 'es' ? 'rufreegis.js' : 'rufreegis.iife.js'), cssFileName: 'rufreegis' },
    sourcemap: true,
  },
});
