import { expect, test } from '@playwright/test';

test('serves the app and reaches the API through the /api proxy', async ({ page, request }) => {
  await page.goto('/');

  await expect(page).toHaveTitle('Wandermap');
  await expect(page.getByRole('main')).toBeAttached();
  expect((await request.get('/api/me/spots')).status()).toBe(401);
});
