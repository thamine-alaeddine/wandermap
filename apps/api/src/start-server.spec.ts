import { describe, expect, it } from 'vitest';
import { startServer } from './start-server.js';

const VALID_ENV = {
  DEV_USERS: 'alice=tokA,bob=tokB',
  DATABASE_URL: 'postgres://user:pass@127.0.0.1:1/none',
  PORT: '3999',
};

describe('startServer configuration', () => {
  it('AC1 — refuses to start in production', async () => {
    // Given an otherwise valid environment in production
    const env = { ...VALID_ENV, NODE_ENV: 'production' };
    // When starting
    const start = startServer(env);
    // Then it refuses with DEV_SIGN_IN_IN_PRODUCTION
    await expect(start).rejects.toThrow(
      expect.objectContaining({ code: 'DEV_SIGN_IN_IN_PRODUCTION' }),
    );
  });
});
