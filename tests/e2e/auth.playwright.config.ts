import { resolve } from 'node:path';
import { defineConfig, devices } from '@playwright/test';
export default defineConfig({
  testDir: '.',
  outputDir: '../../test-results/auth-e2e',
  testMatch: 'auth.spec.ts',
  workers: 1,
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: 'list',
  timeout: 60000,
  use: { baseURL: 'http://localhost:3102', trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'node --experimental-transform-types tests/e2e/auth-harness.ts',
    cwd: resolve(import.meta.dirname, '..', '..'),
    url: 'http://localhost:3102/healthz',
    timeout: 120000,
    reuseExistingServer: false,
  },
});
