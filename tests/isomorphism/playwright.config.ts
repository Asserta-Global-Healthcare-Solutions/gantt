import { defineConfig, devices } from '@playwright/test';

// PR-12 (parcial: calendario). Sin servidor web: el modulo se sirve desde el propio test.
export default defineConfig({
  testDir: '.',
  testMatch: '**/*.spec.ts',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
