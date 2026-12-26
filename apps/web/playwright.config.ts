import { defineConfig, devices } from '@playwright/test';

const WEB_URL = 'http://localhost:5173';
const API_URL = 'http://127.0.0.1:3000';

export default defineConfig({
  testDir: 'e2e',
  use: { baseURL: WEB_URL, trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: 'pnpm --filter @wandermap/api dev',
      // Answers 401 without a token, which Playwright accepts as "ready".
      url: `${API_URL}/me/spots`,
      reuseExistingServer: true,
    },
    { command: 'pnpm dev', url: WEB_URL, reuseExistingServer: true },
  ],
});
