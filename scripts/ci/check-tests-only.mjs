#!/usr/bin/env node
// "Tests phase" gate: the tester's PR must contain ONLY test files.
// Usage: node scripts/ci/check-tests-only.mjs <base-ref>
import { isTestFile } from '../lib/test-files.mjs';
import { changedFiles, fail, requireArg } from './lib.mjs';

const base = requireArg('base-ref');
const files = changedFiles(base, 'HEAD', { threeDot: true });
const offenders = files.filter((f) => !isTestFile(f));

if (files.length === 0) fail('No file changed: the tests PR is empty.');
if (offenders.length > 0) {
  fail(
    `The tests phase may only change test files. Extra files:\n` +
      offenders.map((f) => `  - ${f}`).join('\n'),
  );
}
console.log(`✅ ${files.length} file(s) changed, all test files.`);
