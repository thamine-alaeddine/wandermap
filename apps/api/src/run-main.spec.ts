import { describe, expect, it } from 'vitest';
import { runMain } from './run-main.js';

describe('runMain', () => {
  it('AC1 — exits with a non-zero code and reports the error code when the server refuses to start', async () => {
    // Given a production environment
    const env = { NODE_ENV: 'production', DEV_USERS: 'alice=tokA', DATABASE_URL: 'postgres://x/y' };
    const exits: number[] = [];
    const errors: string[] = [];
    // When the entry point runs
    await runMain(env, { exit: (code) => exits.push(code), error: (line) => errors.push(line) });
    // Then it exits with code 1 and names the error code
    expect(exits).toEqual([1]);
    expect(errors).toEqual([expect.stringContaining('DEV_SIGN_IN_IN_PRODUCTION')]);
  });
});
