import { describe, expect, it } from 'vitest';
import { parsePort, startServer } from './start-server.js';

const VALID_ENV = {
  DEV_USERS: 'alice=tokA,bob=tokB',
  DATABASE_URL: 'postgres://user:pass@127.0.0.1:1/none',
  PORT: '3999',
};

describe('parsePort', () => {
  it('AC4 — defaults to 3000 when PORT is unset', () => {
    // Given no PORT
    // When parsing it
    const port = parsePort(undefined);
    // Then the default is 3000
    expect(port).toBe(3000);
  });
});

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

  it.each([undefined, '', 'alice', 'alice=a,alice=b'])(
    'AC2 — refuses a bad DEV_USERS (%j) with the error code of DevUsers',
    async (devUsers) => {
      // Given a bad DEV_USERS
      const env = { ...VALID_ENV, DEV_USERS: devUsers };
      // When starting
      const start = startServer(env);
      // Then it refuses with the DevUsers error code
      await expect(start).rejects.toThrow(
        expect.objectContaining({ code: expect.stringMatching(/^DEV_USERS_/) }),
      );
    },
  );

  it.each([undefined, ''])('AC3 — refuses a missing DATABASE_URL (%j) naming it', async (url) => {
    // Given an environment without DATABASE_URL
    const env = { ...VALID_ENV, DATABASE_URL: url };
    // When starting
    const error = (await startServer(env).catch((e: unknown) => e)) as Error;
    // Then it refuses with INVALID_CONFIG naming the variable
    expect(error).toMatchObject({ code: 'INVALID_CONFIG' });
    expect(error.message).toContain('DATABASE_URL');
  });

  it.each([
    { PORT: '0', valid: false },
    { PORT: '1', valid: true },
    { PORT: '65535', valid: true },
    { PORT: '65536', valid: false },
    { PORT: '-1', valid: false },
    { PORT: '30.5', valid: false },
    { PORT: 'abc', valid: false },
    { PORT: '', valid: false },
    { PORT: '3000abc', valid: false },
  ])('AC3 — checks the PORT bounds (%j) naming the variable, never its value', async (port) => {
    // Given an environment with this PORT
    const env = { ...VALID_ENV, PORT: port.PORT };
    // When starting (the database is unreachable)
    const error = (await startServer(env).catch((e: unknown) => e)) as Error;
    // Then an invalid PORT is refused with INVALID_CONFIG, naming it but not its value
    if (port.valid) {
      expect(error).not.toMatchObject({ code: 'INVALID_CONFIG' });
    } else {
      expect(error).toMatchObject({ code: 'INVALID_CONFIG' });
      expect(error.message).toContain('PORT');
      if (port.PORT) expect(error.message).not.toContain(port.PORT);
    }
  });
});
