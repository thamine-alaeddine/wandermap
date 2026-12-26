import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { App } from './App.js';

it('renders the main area', () => {
  render(<App />);

  expect(screen.getByRole('main')).toBeDefined();
});
