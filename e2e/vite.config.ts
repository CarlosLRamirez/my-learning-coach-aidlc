import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Separate Vite entry for end-to-end tests. It mounts the app with the fake AuthAdapter
// (e2e/main.e2e.tsx) and is never part of the production build (web/vite.config.ts).
const e2eRoot = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig({
  root: e2eRoot,
  // U3: the same static files as the app (sounds/phase.ogg).
  publicDir: fileURLToPath(new URL('../web/public', import.meta.url)),
  plugins: [react()],
  build: {
    outDir: fileURLToPath(new URL('./dist', import.meta.url)),
    emptyOutDir: true,
  },
  preview: {
    host: '127.0.0.1',
    port: 4173,
    strictPort: true,
  },
});
