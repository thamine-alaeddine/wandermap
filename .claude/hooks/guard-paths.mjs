#!/usr/bin/env node
// PreToolUse hook (Edit|Write) attached to the tester and developer agents.
//   guard-paths.mjs tests-only  → the agent may write ONLY test files
//   guard-paths.mjs no-tests    → the agent may write NO test file
// Exit code 2 = write blocked; the stderr message is sent back to the agent.
// Local safeguard only: the real lock is CI (scripts/ci/).

import { relative, resolve } from 'node:path';
import { isTestFile } from '../../scripts/lib/test-files.mjs';

const mode = process.argv[2];
if (mode !== 'tests-only' && mode !== 'no-tests') {
  console.error(`guard-paths: unknown mode "${mode}"`);
  process.exit(2);
}

let raw = '';
for await (const chunk of process.stdin) raw += chunk;

let input;
try {
  input = JSON.parse(raw);
} catch {
  console.error('guard-paths: unreadable JSON input, write blocked as a precaution.');
  process.exit(2);
}

const filePath = input?.tool_input?.file_path;
if (!filePath) process.exit(0);

const root = process.env.CLAUDE_PROJECT_DIR ?? input.cwd ?? process.cwd();
const rel = relative(root, resolve(root, filePath)).replaceAll('\\', '/');

if (rel.startsWith('..')) {
  console.error(`Blocked: ${filePath} is outside the repository.`);
  process.exit(2);
}

const test = isTestFile(rel);

if (mode === 'tests-only' && !test) {
  console.error(
    `Blocked: ${rel} is not a test file. ` +
      'The tester role only writes *.spec.ts files or files in test/ or __fixtures__/. ' +
      'Leave production code to the developer.',
  );
  process.exit(2);
}

if (mode === 'no-tests' && test) {
  console.error(
    `Blocked: ${rel} is a test file approved by the human and locked. ` +
      'If this test looks wrong, explain it in a PR comment and stop.',
  );
  process.exit(2);
}

process.exit(0);
