import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { DevUsers } from '../identity/infrastructure/dev-users.js';

// Walk up to the repo root; also works from Stryker's sandbox copy.
const findRoot = (dir: string): string =>
  existsSync(`${dir}/docker-compose.yml`) ? `${dir}/` : findRoot(dirname(dir));
const root = findRoot(dirname(fileURLToPath(import.meta.url)));

const run = (command: string, args: string[]): string =>
  execFileSync(command, args, { cwd: root, encoding: 'utf8' });

interface ComposeConfig {
  services: Record<
    string,
    {
      image: string;
      ports?: { host_ip?: string; published?: string; target: number }[];
      volumes?: { type: string; source: string }[];
    }
  >;
  volumes: Record<string, unknown>;
}

describe('local stack', () => {
  it('AC1 — declares one PostGIS service bound to 127.0.0.1:5432 with a named volume', () => {
    // Given the repo compose file
    // When the configuration is resolved
    const config = JSON.parse(
      run('docker', ['compose', 'config', '--format', 'json']),
    ) as ComposeConfig;

    // Then a single PostGIS service publishes 5432 on loopback only
    const services = Object.values(config.services);
    expect(services).toHaveLength(1);
    const [postgis] = services;
    expect(postgis?.image).toContain('postgis');
    expect(postgis?.ports).toHaveLength(1);
    expect(postgis?.ports?.[0]?.host_ip).toBe('127.0.0.1');
    expect(postgis?.ports?.[0]?.published).toBe('5432');
    // And its data lives in a named volume
    const volume = postgis?.volumes?.find((v) => v.type === 'volume');
    expect(volume).toBeDefined();
    expect(Object.keys(config.volumes)).toContain(volume?.source);
  });

  it('AC2 — up starts compose then waits for pg_isready with a bounded timeout', () => {
    // Given the Makefile
    // When the up target is dry-run
    const lines = run('make', ['-n', 'up']).split('\n');

    // Then compose starts first
    expect(lines[0]).toBe('docker compose up -d');
    // And a bounded wait on pg_isready follows, failing with a non-zero exit
    const wait = lines.slice(1).join('\n');
    expect(wait).toContain('pg_isready');
    expect(wait).toMatch(/seq 1 60|-lt 60|60/);
    expect(wait).toContain('exit 1');
  });

  it('AC3 — down stops compose without removing volumes', () => {
    // Given the Makefile
    // When the down target is dry-run
    const output = run('make', ['-n', 'down']).trim();

    // Then it runs docker compose down, without -v
    expect(output).toBe('docker compose down');
  });

  it('AC4 — dev runs the up target first, then pnpm dev', () => {
    // Given the Makefile
    // When the dev target is dry-run
    const lines = run('make', ['-n', 'dev']).split('\n');

    // Then up's commands come before pnpm dev, which is last
    const upLines = run('make', ['-n', 'up']).split('\n').filter(Boolean);
    const devLines = lines.filter(Boolean);
    expect(devLines.slice(0, upLines.length)).toEqual(upLines);
    expect(devLines.slice(upLines.length)).toEqual(['pnpm dev']);
  });

  it('AC5 — check runs lint, depcruise, typecheck and test in order, without mutation', () => {
    // Given the Makefile
    // When the check target is dry-run
    const lines = run('make', ['-n', 'check']).split('\n').filter(Boolean);

    // Then the four checks run in order and mutation testing is left out
    expect(lines).toEqual(['pnpm lint', 'pnpm depcruise', 'pnpm typecheck', 'pnpm test']);
  });

  it('AC6 — reset-db removes the compose volumes', () => {
    // Given the Makefile
    // When the reset-db target is dry-run
    const output = run('make', ['-n', 'reset-db']).trim();

    // Then it runs docker compose down -v
    expect(output).toBe('docker compose down -v');
  });

  it('AC7 — the root dev script runs every workspace dev in parallel', () => {
    // Given the root package.json
    const pkg = JSON.parse(readFileSync(`${root}package.json`, 'utf8')) as {
      scripts: Record<string, string>;
    };

    // Then dev runs pnpm -r --parallel dev
    expect(pkg.scripts.dev).toBe('pnpm -r --parallel dev');
  });
  it('AC8 — .env.example declares the local config and .env stays ignored', () => {
    // Given the example environment file
    const env = Object.fromEntries(
      readFileSync(`${root}.env.example`, 'utf8')
        .split('\n')
        .filter((line) => line.includes('=') && !line.startsWith('#'))
        .map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)]),
    );

    // Then it points at the loopback database and the default port
    expect(env.DATABASE_URL).toContain('@127.0.0.1:5432/');
    expect(env.PORT).toBe('3000');
    // And DEV_USERS parses with alice and bob
    const users = DevUsers.parse(env.DEV_USERS).users;
    expect(users.map((u) => u.name)).toEqual(['alice', 'bob']);
    // And .env is ignored by git
    expect(() => run('git', ['check-ignore', '.env'])).not.toThrow();
  });

  it('AC9 — the README lists the run-locally steps in order', () => {
    // Given the README
    const readme = readFileSync(`${root}README.md`, 'utf8');

    // When reading its "Run locally" section
    const section = readme.split('## Run locally')[1]?.split('\n## ')[0] ?? '';

    // Then the steps appear in order
    const positions = ['.env.example', '.env', 'make dev', 'http://localhost:5173', 'alice'].map(
      (step) => section.indexOf(step),
    );
    expect(positions.every((p) => p >= 0)).toBe(true);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
    expect(section).toContain('bob');
  });
});
