import { afterEach, describe, expect, it } from 'vitest';
import { FixedClock } from '../../shared-kernel/test/fixed-clock.js';
import { InMemoryTokenVerifier } from '../../shared-kernel/test/in-memory-token-verifier.js';
import { SequentialIdGenerator } from '../../shared-kernel/test/sequential-id-generator.js';
import { CreateSpot } from '../application/create-spot.js';
import { ListMySpotsInArea } from '../application/list-my-spots-in-area.js';
import { Location } from '../domain/location.js';
import { Rating } from '../domain/rating.js';
import { aSpot, CREATED_AT } from '../domain/test/spot-fixtures.js';
import { InMemorySpotRepository } from '../test/in-memory-spot-repository.js';
import { RecordingEventPublisher } from '../test/recording-event-publisher.js';
import { buildTravelJournalHttpApp } from './http-app.js';

const ALICE_TOKEN = 'token-alice';
const BOB_TOKEN = 'token-bob';
const ALICE = 'user-alice';
const BOB = 'user-bob';

const BBOX = '-10,-30,20,40';
const INSIDE = Location.create(5, 5);

const apps: { close(): Promise<unknown> }[] = [];

afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
});

const setUp = () => {
  const spots = new InMemorySpotRepository();
  const tokens = new InMemoryTokenVerifier({ [ALICE_TOKEN]: ALICE, [BOB_TOKEN]: BOB });
  const app = buildTravelJournalHttpApp({
    createSpot: new CreateSpot({
      spots,
      events: new RecordingEventPublisher(),
      ids: new SequentialIdGenerator('spot'),
      clock: new FixedClock(CREATED_AT),
    }),
    listMySpotsInArea: new ListMySpotsInArea({ spots }),
    tokens,
  });
  apps.push(app);

  /** `GET /me/spots` as Alice by default; `authorization: null` sends no header at all. */
  const get = (
    query: string | null = `bbox=${BBOX}`,
    authorization: string | null = `Bearer ${ALICE_TOKEN}`,
  ) =>
    app.inject({
      method: 'GET',
      url: query === null ? '/me/spots' : `/me/spots?${query}`,
      headers: authorization === null ? {} : { authorization },
    });

  return { get, spots };
};

describe('GET /me/spots', () => {
  it('AC1 — returns the caller’s spots in the box with their public fields', async () => {
    // Given
    const { get, spots } = setUp();
    await spots.save(
      aSpot({
        id: 'spot-a',
        ownerId: ALICE,
        name: 'Café Flore',
        location: INSIDE,
        rating: Rating.create(4),
        recommendation: 'Try the espresso',
      }),
    );
    // When
    const response = await get();
    // Then
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual([
      {
        id: 'spot-a',
        name: 'Café Flore',
        latitude: 5,
        longitude: 5,
        rating: 4,
        recommendation: 'Try the espresso',
        createdAt: CREATED_AT.toISOString(),
      },
    ]);
  });

  it('AC4 — rejects a missing bbox with INVALID_REQUEST', async () => {
    // Given
    const { get } = setUp();
    // When
    const response = await get(null);
    // Then
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ code: 'INVALID_REQUEST' });
  });

  it('AC4 — rejects a bbox without 4 values with INVALID_REQUEST', async () => {
    // Given
    const { get } = setUp();
    // When
    const response = await get('bbox=-10,-30,20');
    // Then
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ code: 'INVALID_REQUEST' });
  });

  it('AC4 — rejects non-numeric bbox values with INVALID_REQUEST', async () => {
    // Given
    const { get } = setUp();
    // When
    const response = await get('bbox=a,-30,20,40');
    // Then
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ code: 'INVALID_REQUEST' });
  });

  it('AC4 — rejects an empty bbox value with INVALID_REQUEST', async () => {
    // Given
    const { get } = setUp();
    // When
    const response = await get('bbox=-10,,20,40');
    // Then
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ code: 'INVALID_REQUEST' });
  });

  it('AC5 — rejects south > north with INVALID_BOUNDING_BOX', async () => {
    // Given
    const { get } = setUp();
    // When
    const response = await get('bbox=20,-30,-10,40');
    // Then
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ code: 'INVALID_BOUNDING_BOX' });
  });
});
