import { defineConfig, devices } from '@playwright/test';

const port = 3100;

// AP-007: solo Chromium. Safari/Firefox (P-30) quedan aplazados a AP-015a y AP-052.
export default defineConfig({
  testDir: '.',
  outputDir: '../../test-results/next-e2e',
  testMatch: '**/*.spec.ts',
  testIgnore: ['**/auth.spec.ts', '**/shell.spec.ts'],
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: { baseURL: `http://127.0.0.1:${port}`, trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `pnpm --filter @asserta/web exec next start --port ${port} --hostname 127.0.0.1`,
    env: { AUTH_TEST_CONFIGURATION_REJECTED: '1' },
    url: `http://127.0.0.1:${port}/api/v1/healthz`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
