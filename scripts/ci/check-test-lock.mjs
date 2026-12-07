#!/usr/bin/env node
// "Locked tests" gate: since the human approval (tag tests-approved/pr-<n>),
// no test file may have changed.
// Usage: node scripts/ci/check-test-lock.mjs <approved-tag-or-sha>
import { isTestFile } from '../lib/test-files.mjs';
import { changedFiles, fail, requireArg } from './lib.mjs';

const approved = requireArg('approved-tag-or-sha');
const touched = changedFiles(approved, 'HEAD').filter(isTestFile);

if (touched.length > 0) {
  fail(
    `Approved tests were modified after "tests-approved":\n` +
      touched.map((f) => `  - ${f}`).join('\n') +
      `\nTo change a test: remove the label, push the change, then set ` +
      `"tests-approved" again (which moves the lock).`,
  );
}
console.log(`✅ No test changed since ${approved}.`);
