import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BoundingBox } from '../domain/bounding-box.js';
import { aSpot } from '../domain/test/spot-fixtures.js';
import { InMemorySpotRepository } from '../test/in-memory-spot-repository.js';
import { type PostgisTestServer, startPostgisTestServer } from '../test/postgis-test-server.js';
import { describeSpotRepositoryContract } from '../test/spot-repository-contract.js';
import { PostgisSpotRepository } from './postgis-spot-repository.js';
import { migrate } from './postgres/migrate.js';

const CONTAINER_START_TIMEOUT_MS = 180_000;
const WHOLE_WORLD = BoundingBox.create({ south: -90, west: -180, north: 90, east: 180 });

describeSpotRepositoryContract('InMemorySpotRepository', async () => new InMemorySpotRepository());

describe('PostgisSpotRepository', () => {
  let server: PostgisTestServer;
  let journal: pg.Pool;

  beforeAll(async () => {
    server = await startPostgisTestServer();
    journal = await server.emptyDatabase('journal');
    await migrate(journal);
  }, CONTAINER_START_TIMEOUT_MS);

  afterAll(async () => {
    await server?.stop();
  });

  describeSpotRepositoryContract('PostgisSpotRepository', async () => {
    await journal.query('TRUNCATE spot');
    return new PostgisSpotRepository(journal);
  });

  describe('migration', () => {
    it('AC7 — on an empty database, creates the spot table with a GIST index on its geography location', async () => {
      // Given
      const empty = await server.emptyDatabase('fresh');
      // When
      await migrate(empty);
      // Then
      const indexes = await empty.query<{ indexdef: string }>(
        `SELECT indexdef FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'spot'`,
      );
      expect(indexes.rows.some(({ indexdef }) => /USING gist \(location\)/i.test(indexdef))).toBe(
        true,
      );
      const location = await empty.query<{ type: string }>(
        `SELECT format_type(atttypid, atttypmod) AS type FROM pg_attribute
         WHERE attrelid = 'public.spot'::regclass AND attname = 'location'`,
      );
      expect(location.rows).toEqual([{ type: 'geography(Point,4326)' }]);
    });

    it('AC7 — applying the migration again keeps the stored spots', async () => {
      // Given
      await journal.query('TRUNCATE spot');
      const spots = new PostgisSpotRepository(journal);
      await spots.save(aSpot({ id: 'kept' }));
      // When
      await migrate(journal);
      // Then
      const result = await spots.findByOwnerInArea('owner-a', WHOLE_WORLD, 500);
      expect(result.map((spot) => spot.id)).toEqual(['kept']);
    });
  });
});
