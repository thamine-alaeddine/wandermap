#!/usr/bin/env node
// Tests phase: new tests are red by design, but all OTHER tests must stay
// green (the tester must not break anything).
// Usage: node scripts/ci/run-unchanged-tests.mjs <base-ref>
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isSpecFile } from '../lib/test-files.mjs';
import { changedFiles, groupByPackage, ROOT, requireArg, vitest } from './lib.mjs';

const base = requireArg('base-ref');
const changed = groupByPackage(changedFiles(base, 'HEAD', { threeDot: true }).filter(isSpecFile));

const packages = JSON.parse(
  execFileSync('pnpm', ['-r', 'ls', '--depth', '-1', '--json'], { cwd: ROOT, encoding: 'utf8' }),
)
  .map((p) => p.path)
  .filter((p) => p !== ROOT);

let failed = false;
for (const pkgDir of packages) {
  const pkg = JSON.parse(readFileSync(join(pkgDir, 'package.json'), 'utf8'));
  if (!pkg.scripts?.test) continue;
  const excludes = (changed.get(pkgDir) ?? []).flatMap((f) => ['--exclude', f]);
  const status = vitest(pkgDir, ['--passWithNoTests', ...excludes]);
  if (status !== 0) failed = true;
}
process.exit(failed ? 1 : 0);
