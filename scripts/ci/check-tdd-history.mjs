#!/usr/bin/env node
// Replays every commit of the branch to prove the TDD loop was followed, one
// test case at a time:
//   test(…)      red: test files only, exactly one new test case; the specs it
//                changes fail while every other test passes
//   feat(…)      green: right after a red commit, no test file, all tests pass
//   refactor(…)  after a green or refactor commit: production code only or
//                tests only (never fewer test cases), all tests pass
// Any other commit type may not touch apps/. The branch may not end red.
// Usage: node scripts/ci/check-tdd-history.mjs <base-ref>
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isSpecFile, isTestFile } from '../lib/test-files.mjs';
import { changedFiles, fail, groupByPackage, ROOT, requireArg, vitest } from './lib.mjs';

const TEST_CASE = /^\s*(it|test)(\.\w+)*\s*\(/;

const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).trim();

function kindOf(subject) {
  const type = subject.match(/^(\w+)\(/)?.[1];
  if (type === 'test') return 'red';
  if (type === 'feat') return 'green';
  if (type === 'refactor') return 'refactor';
  return 'other';
}

function testCaseLines(sha, tests, sign) {
  if (tests.length === 0) return 0;
  return git('show', '--format=', '--unified=0', sha, '--', ...tests)
    .split('\n')
    .filter((line) => line.startsWith(sign) && !line.startsWith(sign.repeat(3)))
    .filter((line) => TEST_CASE.test(line.slice(1))).length;
}

function testedPackages() {
  return JSON.parse(
    execFileSync('pnpm', ['-r', 'ls', '--depth', '-1', '--json'], { cwd: ROOT, encoding: 'utf8' }),
  )
    .map((p) => p.path)
    .filter((dir) => dir !== ROOT)
    .filter((dir) => JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')).scripts?.test);
}

function checkout(sha, previous) {
  git('checkout', '--quiet', sha);
  if (previous && changedFiles(previous, sha).some((f) => f.endsWith('pnpm-lock.yaml'))) {
    spawnSync('pnpm', ['install', '--frozen-lockfile'], { cwd: ROOT, stdio: 'inherit' });
  }
}

function allTestsPass() {
  return testedPackages().every((dir) => vitest(dir, ['--passWithNoTests']) === 0);
}

function onlyChangedSpecsFail(specs) {
  const changed = groupByPackage(specs);
  if (changed.size === 0) return false;
  for (const [dir, files] of changed) {
    if (vitest(dir, files) === 0) return false;
  }
  return testedPackages().every((dir) => {
    const excludes = (changed.get(dir) ?? []).flatMap((f) => ['--exclude', f]);
    return vitest(dir, ['--passWithNoTests', ...excludes]) === 0;
  });
}

function checkCommit(sha, previousKind) {
  const subject = git('log', '-1', '--format=%s', sha);
  const label = `${sha.slice(0, 7)} ${subject}`;
  const kind = kindOf(subject);
  const files = changedFiles(`${sha}^`, sha);
  const tests = files.filter(isTestFile);
  const code = files.filter((f) => f.startsWith('apps/') && !isTestFile(f));
  const added = testCaseLines(sha, tests, '+');
  const removed = testCaseLines(sha, tests, '-');
  const errors = [];
  console.log(`\n▶ ${label} [${kind}]`);

  if (kind === 'red') {
    if (previousKind === 'red') errors.push('a red commit must follow a green or refactor commit');
    if (code.length > 0) errors.push('a red commit may only change test files');
    if (added !== 1 || removed !== 0)
      errors.push(`a red commit adds exactly one test case (found +${added} −${removed})`);
    if (!onlyChangedSpecsFail(tests.filter(isSpecFile)))
      errors.push('the new test must fail and every other test must pass');
  } else if (kind === 'green') {
    if (previousKind !== 'red') errors.push('a green commit must follow a red commit');
    if (tests.length > 0) errors.push('a green commit may not change test files');
    if (!allTestsPass()) errors.push('all tests must pass');
  } else if (kind === 'refactor') {
    if (previousKind !== 'green' && previousKind !== 'refactor')
      errors.push('a refactor commit must follow a green or refactor commit');
    if (tests.length > 0 && code.length > 0)
      errors.push('refactor production code and tests in separate commits');
    if (removed > added) errors.push('a refactor may not remove test cases');
    if (!allTestsPass()) errors.push('all tests must pass');
  } else if (tests.length > 0 || code.length > 0) {
    errors.push('only test(…), feat(…) and refactor(…) commits may change apps/');
  }
  return { kind, errors: errors.map((e) => `${label}: ${e}`) };
}

const base = requireArg('base-ref');
const commits = git('rev-list', '--reverse', '--first-parent', `${base}..HEAD`)
  .split('\n')
  .filter(Boolean);
if (commits.length === 0) fail('No commit on the branch.');
if (git('rev-list', '--merges', `${base}..HEAD`))
  fail('Merge commits found: rebase the branch on main.');

const start =
  spawnSync('git', ['symbolic-ref', '--quiet', '--short', 'HEAD'], {
    cwd: ROOT,
    encoding: 'utf8',
  }).stdout.trim() || git('rev-parse', 'HEAD');
const errors = [];
const kinds = [];
let previousKind = null;
let previousSha = null;
try {
  for (const sha of commits) {
    checkout(sha, previousSha);
    const result = checkCommit(sha, previousKind);
    errors.push(...result.errors);
    kinds.push(result.kind);
    if (result.kind !== 'other') previousKind = result.kind;
    previousSha = sha;
  }
} finally {
  git('checkout', '--quiet', start);
}

if (!kinds.includes('red')) errors.push('No red commit: the story has no test.');
if (previousKind === 'red') errors.push('The branch ends on a red commit: make it green.');
if (errors.length > 0) fail(`TDD loop not followed:\n${errors.map((e) => `  - ${e}`).join('\n')}`);
console.log(`\n✅ ${commits.length} commit(s), TDD loop followed.`);
