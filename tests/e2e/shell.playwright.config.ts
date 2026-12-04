import { defineConfig, devices } from '@playwright/test';
export default defineConfig({
  testDir: '.',
  testMatch: 'shell.spec.ts',
  outputDir: '../../test-results/shell-e2e',
  fullyParallel: true,
  workers: 3,
  reporter: 'list',
  use: { baseURL: 'http://127.0.0.1:3100', trace: 'retain-on-failure' },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
  webServer: {
    command: 'pnpm --filter @asserta/web exec next start --port 3100 --hostname 127.0.0.1',
    env: { AUTH_TEST_CONFIGURATION_REJECTED: '1' },
    url: 'http://127.0.0.1:3100/api/v1/healthz',
    reuseExistingServer: !process.env.CI,
    timeout: 60000,
  },
});
