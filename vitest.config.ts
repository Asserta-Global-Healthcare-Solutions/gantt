import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: [
      'tests/architecture/**/*.test.ts',
      'tests/golden/**/*.test.ts',
      'tests/properties/**/*.test.ts',
      'packages/*/src/**/*.test.ts',
      'apps/*/**/*.test.ts',
    ],
    exclude: ['**/node_modules/**', '**/.next/**', 'poc/**', 'tests/e2e/**'],
    environment: 'node',
  },
});
