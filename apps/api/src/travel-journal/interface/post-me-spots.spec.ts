import { afterEach, describe, expect, it } from 'vitest';
import { FixedClock } from '../../shared-kernel/test/fixed-clock.js';
import { InMemoryTokenVerifier } from '../../shared-kernel/test/in-memory-token-verifier.js';
import { SequentialIdGenerator } from '../../shared-kernel/test/sequential-id-generator.js';
import { CreateSpot } from '../application/create-spot.js';
import { aSpot, ORIGIN } from '../domain/test/spot-fixtures.js';
import { InMemorySpotRepository } from '../test/in-memory-spot-repository.js';
import { RecordingEventPublisher } from '../test/recording-event-publisher.js';
import { buildTravelJournalHttpApp } from './http-app.js';

/*
 * Contract under test (to be implemented):
 *
 * - `shared-kernel/authenticated-user.ts`
 *     interface AuthenticatedUser { readonly userId: string }
 *     interface TokenVerifier { verify(token: string): Promise<AuthenticatedUser | null> }
 *   (port; `null` means "invalid token"; a rejection is an unexpected failure)
 *
 * - `travel-journal/interface/http-app.ts`
 *     buildTravelJournalHttpApp({ createSpot: CreateSpot, tokens: TokenVerifier }): FastifyInstance
 *
 * - `POST /me/spots`, header `Authorization: Bearer <token>`, JSON body
 *     { name: string, latitude: number, longitude: number, rating: number, recommendation?: string }
 *   201 { id }                    spot created for the token's user
 *   400 { code: 'INVALID_REQUEST' | <domain error code> }
 *   401 { code: 'UNAUTHORIZED' }  checked before the body
 *   409 { code: 'DUPLICATE_SPOT' }
 *   500                           no stack trace, no coordinates, no internal message
 *
 * The tests only use `app.inject()`: no real network, no real clock.
 */

const NOW = new Date('2026-11-02T07:45:12.345Z');

const ALICE_TOKEN = 'token-alice';
const BOB_TOKEN = 'token-bob';
const ALICE = 'user-alice';
const BOB = 'user-bob';

const apps: { close(): Promise<unknown> }[] = [];

afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
});

const setUp = () => {
  const spots = new InMemorySpotRepository();
  const events = new RecordingEventPublisher();
  const tokens = new InMemoryTokenVerifier({ [ALICE_TOKEN]: ALICE, [BOB_TOKEN]: BOB });
  const createSpot = new CreateSpot({
    spots,
    events,
    ids: new SequentialIdGenerator('spot'),
    clock: new FixedClock(NOW),
  });
  const app = buildTravelJournalHttpApp({ createSpot, tokens });
  apps.push(app);

  type InjectOptions = {
    body?: unknown;
    rawBody?: string;
    authorization?: string | null;
  };

  /** `POST /me/spots` as Alice by default; `authorization: null` sends no header at all. */
  const post = (options: InjectOptions = {}) => {
    const { authorization = `Bearer ${ALICE_TOKEN}` } = options;
    const headers: Record<string, string> = {};
    if (authorization !== null) headers.authorization = authorization;
    if (options.rawBody !== undefined) headers['content-type'] = 'application/json';
    const payload =
      options.rawBody !== undefined
        ? options.rawBody
        : 'body' in options
          ? (options.body as object)
          : undefined;
    return app.inject({
      method: 'POST',
      url: '/me/spots',
      headers,
      ...(payload === undefined ? {} : { payload }),
    });
  };

  return { app, post, spots, events, tokens };
};

/** Valid request body on the fictional point (0, 0); override only what the test is about. */
const aBody = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
  name: 'Café Flore',
  latitude: 0,
  longitude: 0,
  rating: 4,
  ...overrides,
});

/** `aBody()` without `field`. */
const aBodyWithout = (field: string): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(aBody({ recommendation: 'Go early.' })).filter(([key]) => key !== field),
  );

describe('POST /me/spots', () => {
  describe('success', () => {
    it('AC1 — returns 201 with the id of the created spot and saves it as sent', async () => {
      // Given
      const { post, spots } = setUp();
      // When
      const response = await post({
        body: aBody({
          name: 'Le Dôme',
          latitude: 12.5,
          longitude: -45.25,
          rating: 5,
          recommendation: 'Go at sunset.',
        }),
      });
      // Then
      expect(response.statusCode).toBe(201);
      expect(response.headers['content-type']).toMatch(/^application\/json/);
      expect(response.json()).toEqual({ id: 'spot-1' });
      const [spot] = spots.all();
      expect(spots.all()).toHaveLength(1);
      expect(spot?.id).toBe('spot-1');
      expect(spot?.name.value).toBe('Le Dôme');
      expect(spot?.location.latitude).toBe(12.5);
      expect(spot?.location.longitude).toBe(-45.25);
      expect(spot?.rating.value).toBe(5);
      expect(spot?.recommendation?.value).toBe('Go at sunset.');
      expect(spot?.createdAt).toEqual(NOW);
    });

    it('AC1 — the recommendation is optional', async () => {
      // Given
      const { post, spots } = setUp();
      // When
      const response = await post({ body: aBody() });
      // Then
      expect(response.statusCode).toBe(201);
      expect(response.json()).toEqual({ id: 'spot-1' });
      expect(spots.all()[0]?.recommendation).toBeNull();
    });

    it('AC1 — publishes SpotCreated through the use case', async () => {
      // Given
      const { post, events } = setUp();
      // When
      await post({ body: aBody() });
      // Then
      expect(events.published).toEqual([
        { type: 'SpotCreated', spotId: 'spot-1', ownerId: ALICE, occurredAt: NOW },
      ]);
    });

    it('AC1 — returns a new id for each created spot', async () => {
      // Given
      const { post } = setUp();
      // When
      const first = await post({ body: aBody({ name: 'Le Dôme' }) });
      const second = await post({ body: aBody({ name: 'La Rotonde' }) });
      // Then
      expect(first.json()).toEqual({ id: 'spot-1' });
      expect(second.json()).toEqual({ id: 'spot-2' });
    });

    it.each([
      ['latitude 90', { latitude: 90 }],
      ['latitude -90', { latitude: -90 }],
      ['longitude 180', { longitude: 180 }],
      ['longitude -180', { longitude: -180 }],
      ['rating 1', { rating: 1 }],
      ['rating 5', { rating: 5 }],
      ['an 80-character name', { name: 'n'.repeat(80) }],
      ['a 1000-character recommendation', { recommendation: 'r'.repeat(1000) }],
    ] as const)('AC1 — accepts the limit value %s', async (_label, overrides) => {
      // Given
      const { post, spots } = setUp();
      // When
      const response = await post({ body: aBody(overrides) });
      // Then
      expect(response.statusCode).toBe(201);
      expect(spots.all()).toHaveLength(1);
    });
  });

  describe('ownership', () => {
    it("AC2 — ignores an ownerId in the body: the spot belongs to the token's user", async () => {
      // Given
      const { post, spots, events } = setUp();
      // When
      const response = await post({
        authorization: `Bearer ${ALICE_TOKEN}`,
        body: aBody({ ownerId: BOB }),
      });
      // Then
      expect(response.statusCode).toBe(201);
      expect(spots.all().map((spot) => spot.ownerId)).toEqual([ALICE]);
      expect(events.published.map((event) => event.ownerId)).toEqual([ALICE]);
    });

    it("AC2 — another token creates the spot for that token's user", async () => {
      // Given
      const { post, spots } = setUp();
      // When
      const response = await post({
        authorization: `Bearer ${BOB_TOKEN}`,
        body: aBody({ ownerId: ALICE }),
      });
      // Then
      expect(response.statusCode).toBe(201);
      expect(spots.all().map((spot) => spot.ownerId)).toEqual([BOB]);
    });
  });

  describe('authentication', () => {
    it.each([
      ['no Authorization header', null],
      ['an unknown token', 'Bearer token-mallory'],
      ['an empty bearer token', 'Bearer '],
      ['a token without the Bearer scheme', ALICE_TOKEN],
      ['another scheme', `Basic ${ALICE_TOKEN}`],
      ['a known token with a suffix', `Bearer ${ALICE_TOKEN}x`],
    ] as const)('AC3 — %s: 401 and the use case is not invoked', async (_label, authorization) => {
      // Given
      const { post, spots, events } = setUp();
      // When
      const response = await post({ authorization, body: aBody() });
      // Then
      expect(response.statusCode).toBe(401);
      expect(response.json()).toMatchObject({ code: 'UNAUTHORIZED' });
      expect(spots.all()).toEqual([]);
      expect(events.published).toEqual([]);
      // The use case draws an id first thing: the next valid call still gets the first one.
      const next = await post({ body: aBody() });
      expect(next.json()).toEqual({ id: 'spot-1' });
    });

    it('AC3 — checks the token before the body: no token and an invalid body give 401', async () => {
      // Given
      const { post } = setUp();
      // When
      const response = await post({ authorization: null, body: { name: 42 } });
      // Then
      expect(response.statusCode).toBe(401);
      expect(response.json()).toMatchObject({ code: 'UNAUTHORIZED' });
    });
  });

  describe('malformed request', () => {
    it.each([
      ['a missing name', aBodyWithout('name')],
      ['a missing latitude', aBodyWithout('latitude')],
      ['a missing longitude', aBodyWithout('longitude')],
      ['a missing rating', aBodyWithout('rating')],
      ['a numeric name', aBody({ name: 42 })],
      ['a null name', aBody({ name: null })],
      ['a string latitude', aBody({ latitude: '12.5' })],
      ['a null latitude', aBody({ latitude: null })],
      ['a string longitude', aBody({ longitude: '0' })],
      ['a string rating', aBody({ rating: '4' })],
      ['a boolean rating', aBody({ rating: true })],
      ['a numeric recommendation', aBody({ recommendation: 42 })],
      ['an array body', [aBody()]],
    ] as const)('AC4 — %s: 400 INVALID_REQUEST, nothing saved', async (_label, body) => {
      // Given
      const { post, spots, events } = setUp();
      // When
      const response = await post({ body });
      // Then
      expect(response.statusCode).toBe(400);
      expect(response.json()).toMatchObject({ code: 'INVALID_REQUEST' });
      expect(spots.all()).toEqual([]);
      expect(events.published).toEqual([]);
    });

    it('AC4 — no body at all: 400 INVALID_REQUEST', async () => {
      // Given
      const { post, spots } = setUp();
      // When
      const response = await post();
      // Then
      expect(response.statusCode).toBe(400);
      expect(response.json()).toMatchObject({ code: 'INVALID_REQUEST' });
      expect(spots.all()).toEqual([]);
    });

    it('AC4 — malformed JSON: 400 INVALID_REQUEST', async () => {
      // Given
      const { post, spots } = setUp();
      // When
      const response = await post({ rawBody: '{"name": "Café Flore", "latitude": ' });
      // Then
      expect(response.statusCode).toBe(400);
      expect(response.json()).toMatchObject({ code: 'INVALID_REQUEST' });
      expect(spots.all()).toEqual([]);
    });
  });

  describe('domain rule violations', () => {
    it.each([
      ['an empty name', { name: '' }, 'INVALID_SPOT_NAME'],
      ['a whitespace-only name', { name: '   ' }, 'INVALID_SPOT_NAME'],
      ['an 81-character name', { name: 'n'.repeat(81) }, 'INVALID_SPOT_NAME'],
      ['a rating of 0', { rating: 0 }, 'INVALID_RATING'],
      ['a rating of 6', { rating: 6 }, 'INVALID_RATING'],
      ['a rating of 4.5', { rating: 4.5 }, 'INVALID_RATING'],
      ['a latitude of 90.000001', { latitude: 90.000001 }, 'INVALID_LOCATION'],
      ['a latitude of -90.000001', { latitude: -90.000001 }, 'INVALID_LOCATION'],
      ['a longitude of 180.000001', { longitude: 180.000001 }, 'INVALID_LOCATION'],
      ['a longitude of -180.000001', { longitude: -180.000001 }, 'INVALID_LOCATION'],
      [
        'a 1001-character recommendation',
        { recommendation: 'r'.repeat(1001) },
        'INVALID_RECOMMENDATION',
      ],
    ] as const)(
      'AC5 — %s: 400 with the domain error code, nothing saved',
      async (_label, overrides, code) => {
        // Given
        const { post, spots, events } = setUp();
        // When
        const response = await post({ body: aBody(overrides) });
        // Then
        expect(response.statusCode).toBe(400);
        expect(response.json()).toMatchObject({ code });
        expect(spots.all()).toEqual([]);
        expect(events.published).toEqual([]);
      },
    );
  });

  describe('near duplicate', () => {
    it('AC6 — same user, same normalized name, same place: 409 DUPLICATE_SPOT', async () => {
      // Given
      const { post, spots, events } = setUp();
      await spots.save(
        aSpot({ id: 'existing', ownerId: ALICE, name: 'Café Flore', location: ORIGIN }),
      );
      // When
      const response = await post({
        authorization: `Bearer ${ALICE_TOKEN}`,
        body: aBody({ name: 'CAFE flore', latitude: 0, longitude: 0 }),
      });
      // Then
      expect(response.statusCode).toBe(409);
      expect(response.json()).toMatchObject({ code: 'DUPLICATE_SPOT' });
      expect(spots.all().map((spot) => spot.id)).toEqual(['existing']);
      expect(events.published).toEqual([]);
    });

    it("AC6 — the duplicate check uses the token's user, not the body's ownerId", async () => {
      // Given
      const { post, spots } = setUp();
      await spots.save(
        aSpot({ id: 'existing', ownerId: ALICE, name: 'Café Flore', location: ORIGIN }),
      );
      // When
      const response = await post({
        authorization: `Bearer ${BOB_TOKEN}`,
        body: aBody({ ownerId: ALICE, name: 'Café Flore', latitude: 0, longitude: 0 }),
      });
      // Then
      expect(response.statusCode).toBe(201);
      expect(spots.all().map((spot) => spot.ownerId)).toEqual([ALICE, BOB]);
    });
  });

  describe('unexpected error', () => {
    /** Fictional coordinates, chosen to be easy to find in a response body. */
    const LATITUDE = 12.345678;
    const LONGITUDE = -98.765432;

    const expectNoLeak = (payload: string, internalMessage: string): void => {
      expect(payload).not.toContain('12.345678');
      expect(payload).not.toContain('98.765432');
      expect(payload).not.toContain(internalMessage);
      expect(payload).not.toMatch(/stack/i);
      expect(payload).not.toMatch(/\bat \S+ \(|\.ts:\d+|node_modules/);
    };

    it('AC7 — a repository failure gives 500 without stack trace nor coordinates', async () => {
      // Given
      const { post, spots, events } = setUp();
      const internalMessage = `insert failed for spot at ${LATITUDE},${LONGITUDE}`;
      spots.failSavesWith(new Error(internalMessage));
      // When
      const response = await post({
        body: aBody({ latitude: LATITUDE, longitude: LONGITUDE }),
      });
      // Then
      expect(response.statusCode).toBe(500);
      expectNoLeak(response.payload, internalMessage);
      expect(events.published).toEqual([]);
    });

    it('AC7 — a token verifier failure gives 500, not 401, without leaking anything', async () => {
      // Given
      const { post, tokens, spots } = setUp();
      const internalMessage = 'identity provider unreachable';
      tokens.failVerificationsWith(new Error(internalMessage));
      // When
      const response = await post({
        body: aBody({ latitude: LATITUDE, longitude: LONGITUDE }),
      });
      // Then
      expect(response.statusCode).toBe(500);
      expectNoLeak(response.payload, internalMessage);
      expect(spots.all()).toEqual([]);
    });
  });
});
