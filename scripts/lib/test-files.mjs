// Single source of truth for what a "test file" is.
// Used by the developer's hook (.claude/hooks/guard-paths.mjs)
// and by the TDD history check (scripts/ci/check-tdd-history.mjs).

const TEST_FILE = /\.spec\.tsx?$/;
const TEST_DIR = /(^|\/)(test|__fixtures__)\//;

/** @param {string} path path relative to the repository root, `/` separators */
export function isTestFile(path) {
  const p = path.replaceAll('\\', '/');
  return TEST_FILE.test(p) || TEST_DIR.test(p);
}

/** Runnable test files (excludes fixtures and helpers). */
export function isSpecFile(path) {
  return TEST_FILE.test(path.replaceAll('\\', '/'));
}
