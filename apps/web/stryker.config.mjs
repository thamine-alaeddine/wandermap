// Mutation testing: Stryker injects small bugs (mutants) into the code and
// checks that the tests catch them. Blocking threshold: 80%.
// Do not lower this threshold without a human decision (file protected by CODEOWNERS).

/** @type {import('@stryker-mutator/api/core').PartialStrykerOptions} */
export default {
  testRunner: 'vitest',
  plugins: ['@stryker-mutator/vitest-runner'], // explicit: pnpm isolates packages
  vitest: { configFile: 'vitest.config.ts' },
  coverageAnalysis: 'perTest',
  mutate: [
    'src/**/*.{ts,tsx}',
    '!src/**/*.spec.{ts,tsx}',
    '!src/**/test/**',
    '!src/**/__fixtures__/**',
    '!src/spot-map/infrastructure/**', // MapLibre adapter, covered by Playwright
  ],
  reporters: ['clear-text', 'progress', 'html'],
  htmlReporter: { fileName: 'reports/mutation/index.html' },
  thresholds: { high: 90, low: 80, break: 80 },
};
