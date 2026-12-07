import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';

export const ROOT = execFileSync('git', ['rev-parse', '--show-toplevel'], {
  encoding: 'utf8',
}).trim();

/** Files changed between two revisions (paths relative to the root). */
export function changedFiles(from, to = 'HEAD', { threeDot = false } = {}) {
  const range = threeDot ? `${from}...${to}` : `${from}..${to}`;
  const out = execFileSync('git', ['diff', '--name-only', '--no-renames', range], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  return out.split('\n').filter(Boolean);
}

/** Folder of the nearest pnpm package containing the file. */
export function packageDirOf(file) {
  let dir = dirname(join(ROOT, file));
  while (dir.startsWith(ROOT) && dir !== ROOT) {
    if (existsSync(join(dir, 'package.json'))) return dir;
    dir = dirname(dir);
  }
  return null;
}

/** Groups files by package: Map<packageDir, pathsRelativeToPackage[]> */
export function groupByPackage(files) {
  const groups = new Map();
  for (const file of files) {
    const pkg = packageDirOf(file);
    if (!pkg) continue;
    const list = groups.get(pkg) ?? [];
    list.push(relative(pkg, join(ROOT, file)));
    groups.set(pkg, list);
  }
  return groups;
}

export function vitest(pkgDir, args) {
  return spawnSync('pnpm', ['exec', 'vitest', 'run', ...args], {
    cwd: pkgDir,
    stdio: 'inherit',
  }).status;
}

export function fail(message) {
  console.error(`\n❌ ${message}`);
  process.exit(1);
}

export function requireArg(name) {
  const value = process.argv[2];
  if (!value) fail(`missing argument: ${name}`);
  return value;
}
