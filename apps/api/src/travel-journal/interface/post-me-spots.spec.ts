import type { FastifyBaseLogger } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import { FixedClock } from '../../shared-kernel/test/fixed-clock.js';
import { InMemoryTokenVerifier } from '../../shared-kernel/test/in-memory-token-verifier.js';
import { SequentialIdGenerator } from '../../shared-kernel/test/sequential-id-generator.js';
import { CreateSpot } from '../application/create-spot.js';
import { ListMySpotsInArea } from '../application/list-my-spots-in-area.js';
import { aSpot, ORIGIN } from '../domain/test/spot-fixtures.js';
import { InMemorySpotRepository } from '../test/in-memory-spot-repository.js';
import { RecordingEventPublisher } from '../test/recording-event-publisher.js';
import { buildTravelJournalHttpApp } from './http-app.js';

const NOW = new Date('2026-11-02T07:45:12.345Z');

const ALICE_TOKEN = 'token-alice';
const BOB_TOKEN = 'token-bob';
const ALICE = 'user-alice';
const BOB = 'user-bob';

const apps: { close(): Promise<unknown> }[] = [];

afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
});

const setUp = (logger?: FastifyBaseLogger) => {
  const spots = new InMemorySpotRepository();
  const events = new RecordingEventPublisher();
  const tokens = new InMemoryTokenVerifier({ [ALICE_TOKEN]: ALICE, [BOB_TOKEN]: BOB });
  const createSpot = new CreateSpot({
    spots,
    events,
    ids: new SequentialIdGenerator('spot'),
    clock: new FixedClock(NOW),
  });
  const app = buildTravelJournalHttpApp({
    createSpot,
    listMySpotsInArea: new ListMySpotsInArea({ spots }),
    tokens,
    ...(logger ? { logger } : {}),
  });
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
  Object.fromEntries(Object.entries(aBody()).filter(([key]) => key !== field));

describe('POST /me/spots', () => {
  it('AC1 — creates the spot, answers 201 with its id and publishes SpotCreated', async () => {
    // Given a signed-in user
    const { post, spots, events } = setUp();

    // When she posts a spot with every field
    const response = await post({
      body: aBody({
        name: 'Le Dôme',
        latitude: 12.5,
        longitude: -45.25,
        rating: 5,
        recommendation: 'Go at sunset.',
      }),
    });

    // Then 201 with the id, and the spot is saved as sent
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
    expect(events.published).toHaveLength(1);
    expect(events.published[0]?.spotId).toBe('spot-1');

    // When she posts a second spot without recommendation
    const second = await post({ body: aBody() });

    // Then it gets a new id and no recommendation
    expect(second.statusCode).toBe(201);
    expect(second.json()).toEqual({ id: 'spot-2' });
    expect(spots.all()[1]?.recommendation).toBeNull();

    // When she posts values at the limits
    const limits: Record<string, unknown>[] = [
      { latitude: 90 },
      { latitude: -90 },
      { longitude: 180 },
      { longitude: -180 },
      { rating: 1 },
      { rating: 5 },
      { name: 'n'.repeat(80) },
      { recommendation: 'r'.repeat(1000) },
    ];
    for (const [index, limit] of limits.entries()) {
      const limitResponse = await post({ body: aBody({ name: `Limit ${index}`, ...limit }) });

      // Then each one is accepted
      expect(limitResponse.statusCode).toBe(201);
    }
    expect(spots.all()).toHaveLength(2 + limits.length);
  });

  it("AC2 — ignores an ownerId in the body: the spot belongs to the token's user", async () => {
    // Given two signed-in users
    const { post, spots, events } = setUp();

    // When Alice posts a spot naming Bob as owner
    const alice = await post({
      authorization: `Bearer ${ALICE_TOKEN}`,
      body: aBody({ name: 'Le Dôme', ownerId: BOB }),
    });

    // And Bob posts a spot naming Alice as owner
    const bob = await post({
      authorization: `Bearer ${BOB_TOKEN}`,
      body: aBody({ name: 'La Rotonde', ownerId: ALICE }),
    });

    // Then each spot belongs to the user of the token
    expect(alice.statusCode).toBe(201);
    expect(bob.statusCode).toBe(201);
    expect(spots.all().map((spot) => spot.ownerId)).toEqual([ALICE, BOB]);
    expect(events.published.map((event) => event.ownerId)).toEqual([ALICE, BOB]);
  });

  it('AC3 — answers 401 UNAUTHORIZED for a missing or invalid token, without invoking the use case', async () => {
    // Given requests whose credentials are missing or invalid
    const { post, spots, events } = setUp();
    const credentials: (string | null)[] = [
      null,
      'Bearer token-mallory',
      'Bearer ',
      ALICE_TOKEN,
      `Basic ${ALICE_TOKEN}`,
      `Bearer ${ALICE_TOKEN}x`,
    ];

    for (const authorization of credentials) {
      // When the spot is posted
      const response = await post({ authorization, body: aBody() });

      // Then 401 and nothing happened
      expect(response.statusCode).toBe(401);
      expect(response.json()).toMatchObject({ code: 'UNAUTHORIZED' });
    }
    expect(spots.all()).toEqual([]);
    expect(events.published).toEqual([]);

    // And the use case never drew an id: the next valid call gets the first one
    const next = await post({ body: aBody() });
    expect(next.json()).toEqual({ id: 'spot-1' });
  });

  it('AC4 — answers 400 INVALID_REQUEST for a missing field or a wrong type, saving nothing', async () => {
    // Given a signed-in user and bodies with a missing field or a wrong type
    const { post, spots, events } = setUp();
    const bodies: [string, unknown][] = [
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
    ];

    for (const [label, body] of bodies) {
      // When the body is posted
      const response = await post({ body });

      // Then 400 INVALID_REQUEST
      expect(response.statusCode, label).toBe(400);
      expect(response.json(), label).toMatchObject({ code: 'INVALID_REQUEST' });
    }
    expect(spots.all()).toEqual([]);
    expect(events.published).toEqual([]);
  });

  it('AC3 — checks the token before the body: no token and an invalid body give 401', async () => {
    // Given a request with no token and an invalid body
    const { post } = setUp();

    // When it is posted
    const response = await post({ authorization: null, body: { name: 42 } });

    // Then 401 UNAUTHORIZED, not 400
    expect(response.statusCode).toBe(401);
    expect(response.json()).toMatchObject({ code: 'UNAUTHORIZED' });
  });

  it('AC4 — answers 400 INVALID_REQUEST when there is no body at all', async () => {
    // Given a signed-in user
    const { post, spots } = setUp();

    // When she posts without body
    const response = await post();

    // Then 400 INVALID_REQUEST
    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ code: 'INVALID_REQUEST' });
    expect(spots.all()).toEqual([]);
  });

  it('AC4 — answers 400 INVALID_REQUEST for malformed JSON', async () => {
    // Given a signed-in user
    const { post, spots } = setUp();

    // When she posts a truncated JSON document
    const response = await post({ rawBody: '{"name": "Café Flore", "latitude": ' });

    // Then 400 INVALID_REQUEST
    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ code: 'INVALID_REQUEST' });
    expect(spots.all()).toEqual([]);
  });

  it('AC5 — answers 400 with the domain error code for a business rule violation', async () => {
    // Given a signed-in user and bodies that break a domain rule
    const { post, spots, events } = setUp();
    const cases: [string, Record<string, unknown>, string][] = [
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
    ];

    for (const [label, overrides, code] of cases) {
      // When the body is posted
      const response = await post({ body: aBody(overrides) });

      // Then 400 with the domain error code
      expect(response.statusCode, label).toBe(400);
      expect(response.json(), label).toMatchObject({ code });
    }
    expect(spots.all()).toEqual([]);
    expect(events.published).toEqual([]);
  });

  it('AC6 — answers 409 DUPLICATE_SPOT for a near-duplicate of the token user, not of another user', async () => {
    // Given Alice already has a spot
    const { post, spots, events } = setUp();
    await spots.save(
      aSpot({ id: 'existing', ownerId: ALICE, name: 'Café Flore', location: ORIGIN }),
    );

    // When Alice posts the same place with the same normalized name
    const duplicate = await post({
      authorization: `Bearer ${ALICE_TOKEN}`,
      body: aBody({ name: 'CAFE flore', latitude: 0, longitude: 0 }),
    });

    // Then 409 DUPLICATE_SPOT and nothing new is saved
    expect(duplicate.statusCode).toBe(409);
    expect(duplicate.json()).toMatchObject({ code: 'DUPLICATE_SPOT' });
    expect(spots.all().map((spot) => spot.id)).toEqual(['existing']);
    expect(events.published).toEqual([]);

    // When Bob posts it, naming Alice as owner
    const other = await post({
      authorization: `Bearer ${BOB_TOKEN}`,
      body: aBody({ ownerId: ALICE, name: 'Café Flore', latitude: 0, longitude: 0 }),
    });

    // Then it is not a duplicate for him
    expect(other.statusCode).toBe(201);
    expect(spots.all().map((spot) => spot.ownerId)).toEqual([ALICE, BOB]);
  });

  it('AC7 — answers 500 without stack trace nor coordinates on an unexpected error', async () => {
    // Given fictional coordinates easy to find in a response body
    const latitude = 12.345678;
    const longitude = -98.765432;
    const expectNoLeak = (payload: string, internalMessage: string): void => {
      expect(payload).not.toContain('12.345678');
      expect(payload).not.toContain('98.765432');
      expect(payload).not.toContain(internalMessage);
      expect(payload).not.toMatch(/stack/i);
      expect(payload).not.toMatch(/\bat \S+ \(|\.ts:\d+|node_modules/);
    };

    // When the repository fails
    const failingRepository = setUp();
    const repositoryMessage = `insert failed for spot at ${latitude},${longitude}`;
    failingRepository.spots.failSavesWith(new Error(repositoryMessage));
    const repositoryResponse = await failingRepository.post({
      body: aBody({ latitude, longitude }),
    });

    // Then 500 and nothing leaks
    expect(repositoryResponse.statusCode).toBe(500);
    expectNoLeak(repositoryResponse.payload, repositoryMessage);
    expect(failingRepository.events.published).toEqual([]);

    // When the token verifier fails
    const failingVerifier = setUp();
    const verifierMessage = 'identity provider unreachable';
    failingVerifier.tokens.failVerificationsWith(new Error(verifierMessage));
    const verifierResponse = await failingVerifier.post({ body: aBody({ latitude, longitude }) });

    // Then 500, not 401, and nothing leaks
    expect(verifierResponse.statusCode).toBe(500);
    expectNoLeak(verifierResponse.payload, verifierMessage);
    expect(failingVerifier.spots.all()).toEqual([]);
  });

  it('AC3 — answers 401 before the body is parsed, whatever its content', async () => {
    // Given a request without token
    const { post, app } = setUp();

    // When its body is malformed JSON
    const malformed = await post({ authorization: null, rawBody: '{"name": ' });

    // Then 401, not 400
    expect(malformed.statusCode).toBe(401);
    expect(malformed.json()).toMatchObject({ code: 'UNAUTHORIZED' });

    // When its body has an unsupported content type
    const xml = await app.inject({
      method: 'POST',
      url: '/me/spots',
      headers: { 'content-type': 'application/xml' },
      payload: '<spot/>',
    });

    // Then 401, not 415
    expect(xml.statusCode).toBe(401);
    expect(xml.json()).toMatchObject({ code: 'UNAUTHORIZED' });
  });

  it('AC4 — answers 415 UNSUPPORTED_MEDIA_TYPE for a body that is not JSON', async () => {
    // Given a signed-in user
    const { app, spots } = setUp();

    // When she posts XML
    const response = await app.inject({
      method: 'POST',
      url: '/me/spots',
      headers: { authorization: `Bearer ${ALICE_TOKEN}`, 'content-type': 'application/xml' },
      payload: '<spot/>',
    });

    // Then a client error, not a 500
    expect(response.statusCode).toBe(415);
    expect(response.json()).toMatchObject({ code: 'UNSUPPORTED_MEDIA_TYPE' });
    expect(spots.all()).toEqual([]);
  });

  it('AC4 — answers 413 PAYLOAD_TOO_LARGE for a body over the size limit', async () => {
    // Given a signed-in user
    const { post, spots } = setUp();

    // When she posts a body of more than 1 MiB
    const response = await post({ body: aBody({ recommendation: 'r'.repeat(1024 * 1024) }) });

    // Then a client error, not a 500
    expect(response.statusCode).toBe(413);
    expect(response.json()).toMatchObject({ code: 'PAYLOAD_TOO_LARGE' });
    expect(spots.all()).toEqual([]);
  });

  it('AC7 — logs an unexpected error server-side without returning it', async () => {
    // Given a logger that records its error entries
    const logged: unknown[] = [];
    const logger: FastifyBaseLogger = {
      level: 'info',
      silent: () => {},
      info: () => {},
      debug: () => {},
      trace: () => {},
      warn: () => {},
      fatal: () => {},
      error: (...entry: unknown[]) => {
        logged.push(entry);
      },
      child: () => logger,
    };
    const { post, spots } = setUp(logger);
    spots.failSavesWith(new Error('insert failed'));

    // When the repository fails
    const response = await post({ body: aBody() });

    // Then the client gets a generic 500 and the error is in the logs
    expect(response.statusCode).toBe(500);
    expect(response.payload).not.toContain('insert failed');
    expect(
      JSON.stringify(logged, (_key, value) => (value instanceof Error ? value.message : value)),
    ).toContain('insert failed');
  });
});
