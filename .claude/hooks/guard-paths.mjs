#!/usr/bin/env node
// PreToolUse hook (Edit|Write) of the developer agent: keeps the TDD loop one
// step per commit, so scripts/ci/check-tdd-history.mjs can replay it.
//   - no test edit while HEAD is a red commit (make it green first)
//   - never test files and production code in the same uncommitted change
// Exit code 2 = write blocked; the stderr message is sent back to the agent.
// Local safeguard only: the real check is the history replay in the workflow.

import { execFileSync } from 'node:child_process';
import { relative, resolve } from 'node:path';
import { isTestFile } from '../../scripts/lib/test-files.mjs';

const block = (message) => {
  console.error(`Blocked: ${message}`);
  process.exit(2);
};

let raw = '';
for await (const chunk of process.stdin) raw += chunk;

let input;
try {
  input = JSON.parse(raw);
} catch {
  block('unreadable hook input, write refused as a precaution.');
}

const filePath = input?.tool_input?.file_path;
if (!filePath) process.exit(0);

const root = process.env.CLAUDE_PROJECT_DIR ?? input.cwd ?? process.cwd();
const rel = relative(root, resolve(root, filePath)).replaceAll('\\', '/');
if (rel.startsWith('..')) block(`${filePath} is outside the repository.`);

const isProduction = (path) => path.startsWith('apps/') && !isTestFile(path);
if (!isTestFile(rel) && !isProduction(rel)) process.exit(0);

const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' });
const headIsRed = /^test\(/.test(git('log', '-1', '--format=%s'));
const pending = git('status', '--porcelain', '--untracked-files=all')
  .split('\n')
  .filter(Boolean)
  .map((line) => line.slice(3).split(' -> ').pop());

if (isTestFile(rel)) {
  if (headIsRed) {
    block(
      `${rel} is a test file and the last commit is red. Make it pass with production code ` +
        'and commit it as feat(…) first. To redo the red step instead: git reset --soft HEAD~1.',
    );
  }
  if (pending.some(isProduction)) {
    block(
      `${rel} is a test file but production code is uncommitted. Commit it as feat(…) or refactor(…) first.`,
    );
  }
} else if (pending.some(isTestFile)) {
  block(
    `${rel} is production code but test changes are uncommitted. Commit the failing test as test(…) first.`,
  );
}

process.exit(0);
