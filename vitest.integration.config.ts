import { defineConfig } from 'vitest/config';

// Pruebas de integracion contra PostgreSQL 17 REAL (AP-008): `pnpm db:up` y `.env` con
// DATABASE_URL / DATABASE_APP_URL. Sin servidor, las pruebas FALLAN (nunca pasan en falso).
export default defineConfig({
  test: {
    include: ['tests/integration/**/*.test.ts'],
    environment: 'node',
    fileParallelism: false,
    testTimeout: 60_000,
    hookTimeout: 120_000,
    setupFiles: ['tests/integration/load-env.ts'],
  },
});
