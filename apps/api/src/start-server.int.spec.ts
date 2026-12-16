import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { startServer } from './start-server.js';
import {
  type PostgisTestServer,
  startPostgisTestServer,
} from './travel-journal/test/postgis-test-server.js';

describe('startServer (PostGIS)', () => {
  let postgis: PostgisTestServer;
  const running: { close(): Promise<void> }[] = [];
  let dbCount = 0;

  beforeAll(async () => {
    postgis = await startPostgisTestServer();
  }, 120_000);

  afterEach(async () => {
    await Promise.all(running.splice(0).map((server) => server.close()));
  });

  afterAll(async () => {
    await postgis.stop();
  });

  const emptyDatabase = async () => {
    const pool = await postgis.emptyDatabase(`server_${dbCount++}`);
    return { pool, url: pool.options.connectionString as string };
  };

  const start = async (env: Record<string, string | undefined>) => {
    const server = await startServer(env);
    running.push(server);
    return server;
  };

  it('AC5 — migrates an empty database, and starts again on the same one', async () => {
    // Given an empty database
    const { pool, url } = await emptyDatabase();
    const env = { DEV_USERS: 'alice=tokA,bob=tokB', DATABASE_URL: url, PORT: '3991' };
    // When the server starts
    const first = await start(env);
    // Then the spot table exists
    const { rows } = await pool.query(`SELECT to_regclass('spot') AS spot`);
    expect(rows[0].spot).toBe('spot');
    // And starting again on the same database succeeds
    await first.close();
    running.splice(running.indexOf(first), 1);
    await expect(start(env)).resolves.toBeDefined();
  });

  it('AC6 — listens on 127.0.0.1 only, on the configured port', async () => {
    // Given a valid environment
    const { url } = await emptyDatabase();
    // When the server starts
    const server = await start({ DEV_USERS: 'alice=tokA', DATABASE_URL: url, PORT: '3992' });
    // Then it is bound to the loopback address
    expect(server.address).toEqual({ address: '127.0.0.1', port: 3992 });
  });

  it('AC4 — listens on 3000 when PORT is unset', async () => {
    // Given a valid environment without PORT
    const { url } = await emptyDatabase();
    // When the server starts
    const server = await start({ DEV_USERS: 'alice=tokA', DATABASE_URL: url });
    // Then it listens on 3000 and answers
    expect(server.address.port).toBe(3000);
    const response = await fetch('http://127.0.0.1:3000/dev/sign-in', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: 'alice' }),
    });
    expect(await response.json()).toEqual({ token: 'tokA' });
  });
});
