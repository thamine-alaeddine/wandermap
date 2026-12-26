import { screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

beforeEach(() => {
  vi.resetModules();
  document.body.innerHTML = '';
});

it('mounts the app in the #root element', async () => {
  document.body.innerHTML = '<div id="root"></div>';

  await import('./main.js');

  expect(await screen.findByRole('main')).toBeDefined();
});

it('fails with a clear error when #root is missing', async () => {
  await expect(import('./main.js')).rejects.toThrow('Missing #root element in index.html');
});
