import type pg from 'pg';
import { afterAll, beforeAll, describe } from 'vitest';
import { type PostgisTestServer, startPostgisTestServer } from '../test/postgis-test-server.js';
import {
  breaksCreationTiesByIdentifier,
  findsANearDuplicateBelowTenMetersOnly,
  handlesAnAreaAcrossTheAntimeridian,
  includesTheEdgesOfTheAreaOnly,
  neverOverwritesAnotherOwnersSpot,
  neverReturnsAnotherOwnersSpots,
  overwritesASpotSavedTwice,
  readsBackEverySpotField,
  returnsTheNewestSpotsFirstUpToTheLimit,
} from '../test/spot-repository-contract.js';
import { migrate } from './migrate.js';
import { PostgisSpotRepository } from './postgis-spot-repository.js';

describe('AC1 — SpotRepository contract: PostGIS', () => {
  let server: PostgisTestServer;
  let pool: pg.Pool;

  beforeAll(async () => {
    server = await startPostgisTestServer();
    pool = await server.emptyDatabase('contract');
    await migrate(pool);
  }, 120_000);

  afterAll(async () => {
    await server.stop();
  });

  const fresh = async () => {
    await pool.query('TRUNCATE spot');
    return new PostgisSpotRepository(pool);
  };

  readsBackEverySpotField(fresh);
  returnsTheNewestSpotsFirstUpToTheLimit(fresh);
  neverReturnsAnotherOwnersSpots(fresh);
  includesTheEdgesOfTheAreaOnly(fresh);
  handlesAnAreaAcrossTheAntimeridian(fresh);
  findsANearDuplicateBelowTenMetersOnly(fresh);
  breaksCreationTiesByIdentifier(fresh);
  overwritesASpotSavedTwice(fresh);
  neverOverwritesAnotherOwnersSpot(fresh);
});
