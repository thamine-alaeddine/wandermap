import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type PostgisTestServer, startPostgisTestServer } from '../test/postgis-test-server.js';
import { migrate } from './migrate.js';

describe('spot table migration', () => {
  let server: PostgisTestServer;

  beforeAll(async () => {
    server = await startPostgisTestServer();
  }, 120_000);

  afterAll(async () => {
    await server.stop();
  });

  it('AC7 — creates a GIST index on the location column of an empty database', async () => {
    // Given
    const pool = await server.emptyDatabase('empty_for_migration');
    // When
    await migrate(pool);
    // Then
    const { rows } = await pool.query<{ indexdef: string }>(
      `SELECT indexdef FROM pg_indexes WHERE tablename = 'spot'`,
    );
    expect(rows.map((row) => row.indexdef)).toContainEqual(
      expect.stringMatching(/USING gist \(location\)/),
    );
  });
});
