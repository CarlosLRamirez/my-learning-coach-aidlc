import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Production build of the SPA. Screens are split with React.lazy (NFR5.4); the bundle size is
// checked by scripts/check-bundle-size.mjs in CI.
export default defineConfig({
  plugins: [react()],
  // amazon-cognito-identity-js depends on `buffer@4`, which reads Node's `global`.
  define: { global: 'globalThis' },
  build: {
    target: 'es2022',
    sourcemap: false,
    outDir: 'dist',
    emptyOutDir: true,
  },
});
