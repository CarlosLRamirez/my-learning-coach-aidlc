import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Two projects: `api` (Node, DynamoDB Local for integration tests) and `web` (jsdom).
// Coverage floor: 80 % of lines over api/src and web/src (team.md, mvp scope). Never lowered.
export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'api',
          environment: 'node',
          include: ['api/test/**/*.test.ts'],
          globalSetup: ['api/test/integration/global-setup.ts'],
          // DynamoDB Local accepts any credentials; these are not secrets and only reach the
          // local emulator started by the global setup.
          env: {
            AWS_ACCESS_KEY_ID: 'localtest',
            AWS_SECRET_ACCESS_KEY: 'localtest',
            AWS_REGION: 'us-east-1',
          },
          testTimeout: 20000,
          hookTimeout: 60000,
        },
      },
      {
        plugins: [react()],
        test: {
          name: 'web',
          environment: 'jsdom',
          include: ['web/test/**/*.test.{ts,tsx}'],
          setupFiles: ['web/test/setup.ts'],
        },
      },
    ],
    coverage: {
      provider: 'v8',
      include: ['api/src/**/*.ts', 'web/src/**/*.{ts,tsx}'],
      // Bootstrap-only entry points (they only wire dependencies and start the app).
      exclude: ['web/src/main.tsx', 'api/src/handler.ts', '**/*.d.ts'],
      reporter: ['text', 'html', 'json-summary'],
      thresholds: {
        lines: 80,
      },
    },
  },
});
