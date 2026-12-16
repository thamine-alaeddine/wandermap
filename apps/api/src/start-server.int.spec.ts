import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { LogCapture } from './shared-kernel/test/log-capture.js';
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

  const start = async (env: Record<string, string | undefined>, logStream?: LogCapture) => {
    const server = await startServer(env, logStream ? { logStream } : {});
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

  it('AC12 — survives an idle PostgreSQL client error and logs it without the URL', async () => {
    // Given a started server whose pool holds an idle client
    const { pool, url } = await emptyDatabase();
    const logs = new LogCapture();
    await start({ DEV_USERS: 'alice=tokA', DATABASE_URL: url, PORT: '3994' }, logs);
    // When PostgreSQL kills that idle connection
    await pool.query(
      'SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = current_database() AND pid <> pg_backend_pid()',
    );
    // Then the error is logged, the process survives, and the URL is not leaked
    await vi.waitFor(() =>
      expect(logs.entries()).toContainEqual(
        expect.objectContaining({ msg: 'idle PostgreSQL client error' }),
      ),
    );
    expect(logs.text()).not.toContain(url);
  });

  it('AC4 — listens on 3000 when PORT is unset', async () => {
    // Given a valid environment without PORT
    const { url } = await emptyDatabase();
    // When the server starts (the default itself is unit-tested by parsePort)
    const server = await start({ DEV_USERS: 'alice=tokA', DATABASE_URL: url }).catch(
      (error: unknown) => {
        if ((error as { code?: string }).code !== 'EADDRINUSE') throw error;
        console.warn('AC4 end-to-end check skipped: port 3000 is already used on this host');
        return undefined;
      },
    );
    if (!server) return;
    // Then it listens on 3000 and answers
    expect(server.address.port).toBe(3000);
    const response = await fetch('http://127.0.0.1:3000/dev/sign-in', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: 'alice' }),
    });
    expect(await response.json()).toEqual({ token: 'tokA' });
  });

  describe('with alice and bob declared', () => {
    const AREA = 'bbox=48,2,49,3';
    const SPOT = { name: 'Chez Paul', latitude: 48.85661, longitude: 2.35222, rating: 4 };

    const begin = async () => {
      const { url } = await emptyDatabase();
      const logs = new LogCapture();
      const server = await start(
        { DEV_USERS: 'alice=tokA,bob=tokB', DATABASE_URL: url, PORT: '3993' },
        logs,
      );
      const base = server.url;
      const signIn = async (username: string) => {
        const response = await fetch(`${base}/dev/sign-in`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ username }),
        });
        return ((await response.json()) as { token: string }).token;
      };
      const createSpot = (token: string) =>
        fetch(`${base}/me/spots`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
          body: JSON.stringify(SPOT),
        });
      const listSpots = async (token: string) => {
        const response = await fetch(`${base}/me/spots?${AREA}`, {
          headers: { authorization: `Bearer ${token}` },
        });
        return (await response.json()) as { name: string }[];
      };
      return { signIn, createSpot, listSpots, logs, base };
    };

    it('AC8 — bob does not see alice’s spot', async () => {
      // Given alice's spot and bob signed in
      const { signIn, createSpot, listSpots } = await begin();
      await createSpot(await signIn('alice'));
      const bob = await signIn('bob');
      // When bob lists the same area
      const spots = await listSpots(bob);
      // Then the list is empty
      expect(spots).toEqual([]);
    });

    it('AC7 — alice creates a spot with her token and lists it', async () => {
      // Given a started server and alice signed in
      const { signIn, createSpot, listSpots, logs } = await begin();
      const token = await signIn('alice');
      // When she creates a spot, then lists the area
      const created = await createSpot(token);
      const spots = await listSpots(token);
      // Then the spot is created (201) and listed
      expect(created.status).toBe(201);
      expect(spots.map((spot) => spot.name)).toEqual(['Chez Paul']);
      // And the requests are logged
      expect(logs.entries().filter((entry) => entry.req)).toContainEqual(
        expect.objectContaining({ req: expect.objectContaining({ method: 'POST' }) }),
      );
    });

    it('AC10 — never logs the bbox, the coordinates, the query string or the body', async () => {
      // Given alice signed in and logs captured
      const { signIn, createSpot, logs, base } = await begin();
      const token = await signIn('alice');
      // When she lists an area with a precise bbox and creates a spot
      await fetch(`${base}/me/spots?bbox=12.34567,1.5,13.5,2.5`, {
        headers: { authorization: `Bearer ${token}` },
      });
      await createSpot(token);
      // Then no log line contains them, and the URL is logged as the path only
      const text = logs.text();
      for (const secret of ['12.34567', '48.85661', '2.35222', 'bbox', '?', 'Chez Paul']) {
        expect(text).not.toContain(secret);
      }
      expect(logs.entries().flatMap((entry) => (entry.req ? [entry.req] : []))).toContainEqual({
        method: 'GET',
        url: '/me/spots',
      });
    });

    it('AC11 — logs the sign-in by username, never a token or the Authorization header', async () => {
      // Given alice signed in and logs captured
      const { signIn, createSpot, listSpots, logs } = await begin();
      const token = await signIn('alice');
      // When she makes authenticated calls
      await createSpot(token);
      await listSpots(token);
      // Then the sign-in is audited by username
      expect(logs.entries()).toContainEqual(
        expect.objectContaining({ msg: 'dev sign-in', username: 'alice' }),
      );
      // And no line contains her token or the header
      expect(logs.text()).not.toContain(token);
      expect(logs.text().toLowerCase()).not.toContain('authorization');
    });

    it('AC9 — logs one SpotCreated entry without coordinates', async () => {
      // Given a started server and alice signed in
      const { signIn, createSpot, logs } = await begin();
      const token = await signIn('alice');
      // When she creates a spot
      const response = await createSpot(token);
      const { id } = (await response.json()) as { id: string };
      // Then exactly one SpotCreated entry is logged, with its identity and no coordinates
      const created = logs.entries().filter((entry) => entry.type === 'SpotCreated');
      expect(created).toHaveLength(1);
      expect(created[0]).toMatchObject({ spotId: id, ownerId: 'alice' });
      expect(Date.parse(created[0]?.occurredAt as string)).not.toBeNaN();
      expect(created[0]).not.toHaveProperty('latitude');
      expect(created[0]).not.toHaveProperty('longitude');
    });
  });
});
