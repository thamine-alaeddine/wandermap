import { describe, expect, it } from 'vitest';
import { FixedClock } from '../../shared-kernel/test/fixed-clock.js';
import { SequentialIdGenerator } from '../../shared-kernel/test/sequential-id-generator.js';
import { DuplicateSpotError } from '../domain/duplicate-spot-error.js';
import { InvalidLocationError } from '../domain/location.js';
import { InvalidRatingError } from '../domain/rating.js';
import { InvalidRecommendationError } from '../domain/recommendation.js';
import { InvalidSpotNameError } from '../domain/spot-name.js';
import {
  aSpot,
  atLeastMetersEastOfOrigin,
  expectDomainError,
  metersEastOfOrigin,
  ORIGIN,
} from '../domain/test/spot-fixtures.js';
import type { CallLog } from '../test/call-log.js';
import { InMemorySpotRepository } from '../test/in-memory-spot-repository.js';
import { RecordingEventPublisher } from '../test/recording-event-publisher.js';
import { CreateSpot, type CreateSpotInput } from './create-spot.js';

/** Clock instant, deliberately different from the domain fixtures' `CREATED_AT`. */
const NOW = new Date('2026-11-02T07:45:12.345Z');

const setUp = () => {
  const log: CallLog = [];
  const spots = new InMemorySpotRepository(log);
  const events = new RecordingEventPublisher(log);
  const createSpot = new CreateSpot({
    spots,
    events,
    ids: new SequentialIdGenerator('spot'),
    clock: new FixedClock(NOW),
  });
  return { createSpot, spots, events, log };
};

/** Valid command on the fictional point (0, 0); override only what the test is about. */
const anInput = (overrides: Partial<CreateSpotInput> = {}): CreateSpotInput => ({
  ownerId: 'owner-a',
  name: 'Café Flore',
  latitude: 0,
  longitude: 0,
  rating: 4,
  ...overrides,
});

/** Awaits `promise` and returns its rejection reason (fails the test if it resolves). */
const rejectionOf = async (promise: Promise<unknown>): Promise<unknown> => {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  return expect.fail('expected the promise to reject');
};

describe('CreateSpot', () => {
  describe('success', () => {
    it('AC1 — saves the spot with the generated id and the clock instant, and returns its id', async () => {
      // Given
      const { createSpot, spots } = setUp();
      // When
      const result = await createSpot.execute(
        anInput({
          ownerId: 'owner-7',
          name: '  Le Dôme  ',
          latitude: 12.5,
          longitude: -45.25,
          rating: 5,
          recommendation: 'Go at sunset.',
        }),
      );
      // Then
      expect(result).toEqual({ spotId: 'spot-1' });
      const saved = spots.all();
      expect(saved).toHaveLength(1);
      const [spot] = saved;
      expect(spot?.id).toBe('spot-1');
      expect(spot?.ownerId).toBe('owner-7');
      expect(spot?.name.value).toBe('Le Dôme');
      expect(spot?.location.latitude).toBe(12.5);
      expect(spot?.location.longitude).toBe(-45.25);
      expect(spot?.rating.value).toBe(5);
      expect(spot?.recommendation?.value).toBe('Go at sunset.');
      expect(spot?.createdAt).toEqual(NOW);
    });

    it('AC1 — saves a spot without recommendation when none is given', async () => {
      // Given
      const { createSpot, spots } = setUp();
      // When
      await createSpot.execute(anInput({ recommendation: undefined }));
      // Then
      expect(spots.all()[0]?.recommendation).toBeNull();
    });

    it('AC1 — uses a new id for each creation', async () => {
      // Given
      const { createSpot, spots } = setUp();
      // When
      const first = await createSpot.execute(anInput({ name: 'Le Dôme' }));
      const second = await createSpot.execute(anInput({ name: 'La Rotonde' }));
      // Then
      expect(first).toEqual({ spotId: 'spot-1' });
      expect(second).toEqual({ spotId: 'spot-2' });
      expect(spots.all().map((spot) => spot.id)).toEqual(['spot-1', 'spot-2']);
    });
  });

  describe('events', () => {
    it('AC2 — publishes exactly one SpotCreated for the new spot', async () => {
      // Given
      const { createSpot, events } = setUp();
      // When
      await createSpot.execute(anInput({ ownerId: 'owner-9' }));
      // Then
      expect(events.published).toEqual([
        { type: 'SpotCreated', spotId: 'spot-1', ownerId: 'owner-9', occurredAt: NOW },
      ]);
    });

    it('AC2 — publishes only after the spot is saved', async () => {
      // Given
      const { createSpot, log } = setUp();
      // When
      await createSpot.execute(anInput());
      // Then
      expect(log).toEqual(['save spot-1', 'publish SpotCreated spot-1']);
    });

    it('AC2 — a second creation publishes only its own event', async () => {
      // Given
      const { createSpot, events } = setUp();
      await createSpot.execute(anInput({ name: 'Le Dôme' }));
      // When
      await createSpot.execute(anInput({ name: 'La Rotonde' }));
      // Then
      expect(events.published.map((event) => event.spotId)).toEqual(['spot-1', 'spot-2']);
    });
  });

  describe('near-duplicate rule', () => {
    it('AC3 — refuses a same-owner spot with the same normalized name 9.9 m away', async () => {
      // Given
      const { createSpot, spots, events, log } = setUp();
      await spots.save(aSpot({ id: 'existing', ownerId: 'owner-a', name: 'Café Flore' }));
      log.length = 0;
      const nearby = metersEastOfOrigin(9.9);
      // When
      const error = await rejectionOf(
        createSpot.execute(
          anInput({
            ownerId: 'owner-a',
            name: 'CAFE flore',
            latitude: nearby.latitude,
            longitude: nearby.longitude,
          }),
        ),
      );
      // Then
      expectDomainError(error, DuplicateSpotError, 'DUPLICATE_SPOT');
      expect(spots.all().map((spot) => spot.id)).toEqual(['existing']);
      expect(events.published).toEqual([]);
      expect(log).toEqual([]);
    });

    it('AC3 — accepts the same pair exactly 10 m away (limit excluded)', async () => {
      // Given
      const { createSpot, spots } = setUp();
      await spots.save(aSpot({ id: 'existing', ownerId: 'owner-a', name: 'Café Flore' }));
      const tenMeters = atLeastMetersEastOfOrigin(10);
      // When
      const result = await createSpot.execute(
        anInput({
          ownerId: 'owner-a',
          name: 'cafe flore',
          latitude: tenMeters.latitude,
          longitude: tenMeters.longitude,
        }),
      );
      // Then
      expect(result).toEqual({ spotId: 'spot-1' });
      expect(spots.all()).toHaveLength(2);
    });

    it('AC3 — accepts a same-owner spot at the same location with another name', async () => {
      // Given
      const { createSpot, spots } = setUp();
      await spots.save(aSpot({ id: 'existing', ownerId: 'owner-a', name: 'Café Flore' }));
      // When
      const result = await createSpot.execute(anInput({ ownerId: 'owner-a', name: 'Le Dôme' }));
      // Then
      expect(result).toEqual({ spotId: 'spot-1' });
      expect(spots.all()).toHaveLength(2);
    });

    it('AC4 — accepts a spot when only another owner has the same name at the same location', async () => {
      // Given
      const { createSpot, spots, events } = setUp();
      await spots.save(
        aSpot({ id: 'theirs', ownerId: 'owner-b', name: 'Café Flore', location: ORIGIN }),
      );
      // When
      const result = await createSpot.execute(
        anInput({ ownerId: 'owner-a', name: 'Café Flore', latitude: 0, longitude: 0 }),
      );
      // Then
      expect(result).toEqual({ spotId: 'spot-1' });
      expect(spots.all().map((spot) => [spot.id, spot.ownerId])).toEqual([
        ['theirs', 'owner-b'],
        ['spot-1', 'owner-a'],
      ]);
      expect(events.published).toHaveLength(1);
    });
  });

  describe('invalid input', () => {
    it.each([
      ['an empty name', { name: '' }, InvalidSpotNameError, 'INVALID_SPOT_NAME'],
      ['a whitespace-only name', { name: '   ' }, InvalidSpotNameError, 'INVALID_SPOT_NAME'],
      ['an 81-character name', { name: 'n'.repeat(81) }, InvalidSpotNameError, 'INVALID_SPOT_NAME'],
      ['a rating of 0', { rating: 0 }, InvalidRatingError, 'INVALID_RATING'],
      ['a rating of 6', { rating: 6 }, InvalidRatingError, 'INVALID_RATING'],
      ['a rating of 4.5', { rating: 4.5 }, InvalidRatingError, 'INVALID_RATING'],
      [
        'a latitude of 90.000001',
        { latitude: 90.000001 },
        InvalidLocationError,
        'INVALID_LOCATION',
      ],
      [
        'a longitude of -180.000001',
        { longitude: -180.000001 },
        InvalidLocationError,
        'INVALID_LOCATION',
      ],
      ['a NaN latitude', { latitude: Number.NaN }, InvalidLocationError, 'INVALID_LOCATION'],
      [
        'a 1001-character recommendation',
        { recommendation: 'r'.repeat(1001) },
        InvalidRecommendationError,
        'INVALID_RECOMMENDATION',
      ],
    ] as const)(
      'AC5 — refuses %s: nothing saved, nothing published',
      async (_label, overrides, type, code) => {
        // Given
        const { createSpot, spots, events, log } = setUp();
        // When
        const error = await rejectionOf(createSpot.execute(anInput(overrides)));
        // Then
        expectDomainError(error, type, code);
        expect(spots.all()).toEqual([]);
        expect(events.published).toEqual([]);
        expect(log).toEqual([]);
      },
    );
  });

  describe('repository failure', () => {
    it('AC6 — propagates the save error and publishes nothing', async () => {
      // Given
      const { createSpot, spots, events } = setUp();
      const failure = new Error('database unavailable');
      spots.failSavesWith(failure);
      // When
      const error = await rejectionOf(createSpot.execute(anInput()));
      // Then
      expect(error).toBe(failure);
      expect(events.published).toEqual([]);
    });
  });
});
