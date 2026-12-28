import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: 'tests/e2e', timeout: 90_000, fullyParallel: true, reporter: 'list',
  use: { baseURL: 'http://localhost:4173', viewport: { width: 1440, height: 900 }, locale: 'de-DE', timezoneId: 'Europe/Berlin' },
  webServer: { command: 'npx vite preview --port 4173', port: 4173, reuseExistingServer: true },
});
