#!/usr/bin/env node
// "Red tests" gate: every spec file added or changed by the tester must FAIL
// before the implementation. A test that is already green proves nothing.
// Usage: node scripts/ci/red-check.mjs <base-ref>
import { existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import { isSpecFile } from '../lib/test-files.mjs';
import { changedFiles, fail, groupByPackage, ROOT, requireArg, vitest } from './lib.mjs';

const base = requireArg('base-ref');
const specs = changedFiles(base, 'HEAD', { threeDot: true })
  .filter(isSpecFile)
  .filter((f) => existsSync(join(ROOT, f)));

if (specs.length === 0) fail('No spec file added or changed.');

const green = [];
for (const [pkgDir, files] of groupByPackage(specs)) {
  for (const file of files) {
    console.log(`\n▶ ${relative(ROOT, pkgDir)}/${file} (must fail)`);
    const status = vitest(pkgDir, [file]);
    if (status === 0) green.push(`${relative(ROOT, pkgDir)}/${file}`);
  }
}

if (green.length > 0) {
  fail(
    `These spec files already pass without an implementation, so they prove nothing:\n` +
      green.map((f) => `  - ${f}`).join('\n') +
      `\nAdd a test that fails as long as the expected behavior does not exist.`,
  );
}
console.log(`\n✅ ${specs.length} red spec file(s), as expected.`);
