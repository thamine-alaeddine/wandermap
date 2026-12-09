import { describe, expect, it } from 'vitest';
import { InvalidBoundingBoxError } from '../domain/bounding-box.js';
import { Location } from '../domain/location.js';
import { aSpot, CREATED_AT, expectDomainError } from '../domain/test/spot-fixtures.js';
import { InMemorySpotRepository } from '../test/in-memory-spot-repository.js';
import { ListMySpotsInArea, type ListMySpotsInAreaInput } from './list-my-spots-in-area.js';

/** Fictional area: 10°S–20°N, 30°W–40°E. */
const AREA = { south: -10, west: -30, north: 20, east: 40 };

const INSIDE = Location.create(5, 5);
const OUTSIDE = Location.create(50, 5);

const minutesAfterCreatedAt = (minutes: number): Date =>
  new Date(CREATED_AT.getTime() + minutes * 60_000);

const setUp = () => {
  const spots = new InMemorySpotRepository();
  const listMySpotsInArea = new ListMySpotsInArea({ spots });
  return { spots, listMySpotsInArea };
};

const aQuery = (overrides: Partial<ListMySpotsInAreaInput> = {}): ListMySpotsInAreaInput => ({
  ownerId: 'owner-a',
  ...AREA,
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

describe('ListMySpotsInArea', () => {
  it('AC5 — returns only the caller’s spots, never another owner’s', async () => {
    // Given
    const { spots, listMySpotsInArea } = setUp();
    await spots.save(aSpot({ id: 'mine', ownerId: 'owner-a', location: INSIDE }));
    await spots.save(aSpot({ id: 'theirs', ownerId: 'owner-b', location: INSIDE }));
    // When
    const result = await listMySpotsInArea.execute(aQuery({ ownerId: 'owner-a' }));
    // Then
    expect(result.map((spot) => spot.id)).toEqual(['mine']);
  });

  it('AC5 — returns nothing to a caller who has no spot', async () => {
    // Given
    const { spots, listMySpotsInArea } = setUp();
    await spots.save(aSpot({ id: 'theirs', ownerId: 'owner-b', location: INSIDE }));
    // When
    const result = await listMySpotsInArea.execute(aQuery({ ownerId: 'owner-a' }));
    // Then
    expect(result).toEqual([]);
  });

  it('AC6 — returns only the caller’s spots inside the area', async () => {
    // Given
    const { spots, listMySpotsInArea } = setUp();
    await spots.save(aSpot({ id: 'inside', location: INSIDE }));
    await spots.save(aSpot({ id: 'on-the-edge', location: Location.create(20, 40) }));
    await spots.save(aSpot({ id: 'outside', location: OUTSIDE }));
    // When
    const result = await listMySpotsInArea.execute(aQuery());
    // Then
    expect(result.map((spot) => spot.id).sort()).toEqual(['inside', 'on-the-edge']);
  });

  it('AC6 — uses the requested area, across the antimeridian too', async () => {
    // Given
    const { spots, listMySpotsInArea } = setUp();
    await spots.save(aSpot({ id: 'east-side', location: Location.create(0, 175) }));
    await spots.save(aSpot({ id: 'west-side', location: Location.create(0, -175) }));
    await spots.save(aSpot({ id: 'greenwich', location: Location.create(0, 0) }));
    // When
    const result = await listMySpotsInArea.execute(
      aQuery({ south: -10, west: 170, north: 10, east: -170 }),
    );
    // Then
    expect(result.map((spot) => spot.id).sort()).toEqual(['east-side', 'west-side']);
  });

  it('AC2 — refuses an invalid area with InvalidBoundingBoxError', async () => {
    // Given
    const { listMySpotsInArea } = setUp();
    // When
    const error = await rejectionOf(listMySpotsInArea.execute(aQuery({ south: 21, north: 20 })));
    // Then
    expectDomainError(error, InvalidBoundingBoxError, 'INVALID_BOUNDING_BOX');
  });

  it('AC7 — with 501 matching spots, returns the 500 newest, newest first', async () => {
    // Given 501 spots created one minute apart, saved in a scrambled order
    const { spots, listMySpotsInArea } = setUp();
    const minutes = Array.from({ length: 501 }, (_, i) => (i * 7) % 501);
    for (const minute of minutes) {
      await spots.save(
        aSpot({ id: `m${minute}`, location: INSIDE, createdAt: minutesAfterCreatedAt(minute) }),
      );
    }
    // When
    const result = await listMySpotsInArea.execute(aQuery());
    // Then
    expect(result).toHaveLength(500);
    expect(result.map((spot) => spot.id)).toEqual(
      Array.from({ length: 500 }, (_, i) => `m${500 - i}`),
    );
    expect(result.map((spot) => spot.id)).not.toContain('m0');
  });

  it('AC7 — with exactly 500 matching spots, returns all of them', async () => {
    // Given
    const { spots, listMySpotsInArea } = setUp();
    for (let minute = 0; minute < 500; minute += 1) {
      await spots.save(
        aSpot({ id: `m${minute}`, location: INSIDE, createdAt: minutesAfterCreatedAt(minute) }),
      );
    }
    // When
    const result = await listMySpotsInArea.execute(aQuery());
    // Then
    expect(result).toHaveLength(500);
    expect(result[0]?.id).toBe('m499');
    expect(result[499]?.id).toBe('m0');
  });

  it('AC7 — the 500 cap counts only the caller’s spots inside the area', async () => {
    // Given 500 of the caller's spots inside, plus spots of another owner and outside
    const { spots, listMySpotsInArea } = setUp();
    for (let minute = 0; minute < 500; minute += 1) {
      await spots.save(
        aSpot({ id: `m${minute}`, location: INSIDE, createdAt: minutesAfterCreatedAt(minute) }),
      );
    }
    await spots.save(
      aSpot({
        id: 'theirs',
        ownerId: 'owner-b',
        location: INSIDE,
        createdAt: minutesAfterCreatedAt(999),
      }),
    );
    await spots.save(
      aSpot({ id: 'outside', location: OUTSIDE, createdAt: minutesAfterCreatedAt(999) }),
    );
    // When
    const result = await listMySpotsInArea.execute(aQuery());
    // Then
    expect(result).toHaveLength(500);
    expect(result.map((spot) => spot.id)).not.toContain('theirs');
    expect(result.map((spot) => spot.id)).not.toContain('outside');
    expect(result.map((spot) => spot.id)).toContain('m0');
  });
});
