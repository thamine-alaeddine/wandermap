import { describe, expect, it } from 'vitest';
import { BoundingBox } from '../domain/bounding-box.js';
import { Location } from '../domain/location.js';
import { Rating } from '../domain/rating.js';
import { Spot } from '../domain/spot.js';
import type { SpotRepository } from '../domain/spot-repository.js';
import {
  aSpot,
  atLeastMetersEastOfOrigin,
  CREATED_AT,
  metersEastOfOrigin,
  ORIGIN,
} from '../domain/test/spot-fixtures.js';
import { snapshotOf } from './spot-snapshot.js';

const WHOLE_WORLD = BoundingBox.create({ south: -90, west: -180, north: 90, east: 180 });

/** Fictional area: 10°S–20°N, 30°W–40°E. */
const AREA = BoundingBox.create({ south: -10, west: -30, north: 20, east: 40 });
const INSIDE_AREA = Location.create(5, 5);

const ACROSS_ANTIMERIDIAN = BoundingBox.create({ south: -10, west: 170, north: 10, east: -170 });

const LIMIT = 500;

const minutesAfterCreatedAt = (minutes: number): Date =>
  new Date(CREATED_AT.getTime() + minutes * 60_000);

const sortedIdsOf = (spots: readonly Spot[]): string[] => spots.map((spot) => spot.id).sort();

/**
 * Behavior every `SpotRepository` adapter must honor.
 * `fresh` returns an adapter with no stored spot; it is called once per test.
 */
export const describeSpotRepositoryContract = (
  adapterName: string,
  fresh: () => Promise<SpotRepository>,
): void => {
  describe(`AC1 — SpotRepository contract: ${adapterName}`, () => {
    it('AC1 — an empty repository finds no spot in the area and no near duplicate', async () => {
      // Given
      const spots = await fresh();
      // When
      const inArea = await spots.findByOwnerInArea('owner-a', WHOLE_WORLD, LIMIT);
      const duplicate = await spots.findNearDuplicateOf(aSpot());
      // Then
      expect(inArea).toEqual([]);
      expect(duplicate).toBeNull();
    });

    it('AC1 — includes spots on the edges of the area and excludes spots just outside', async () => {
      // Given
      const spots = await fresh();
      await spots.save(aSpot({ id: 'inside', location: INSIDE_AREA }));
      await spots.save(aSpot({ id: 'north-east-corner', location: Location.create(20, 40) }));
      await spots.save(aSpot({ id: 'south-west-corner', location: Location.create(-10, -30) }));
      await spots.save(aSpot({ id: 'past-north', location: Location.create(20.000001, 5) }));
      await spots.save(aSpot({ id: 'past-south', location: Location.create(-10.000001, 5) }));
      await spots.save(aSpot({ id: 'past-east', location: Location.create(5, 40.000001) }));
      await spots.save(aSpot({ id: 'past-west', location: Location.create(5, -30.000001) }));
      // When
      const result = await spots.findByOwnerInArea('owner-a', AREA, LIMIT);
      // Then
      expect(sortedIdsOf(result)).toEqual(['inside', 'north-east-corner', 'south-west-corner']);
    });

    it('AC2 — reads back every field unchanged, coordinates without rounding', async () => {
      // Given
      const spots = await fresh();
      const saved = aSpot({
        id: 'precise',
        name: 'Crêperie du Port',
        location: Location.create(12.3456789012345, -98.7654321098765),
        rating: Rating.create(5),
        recommendation: 'Ask for the salted butter caramel.',
        createdAt: new Date('2026-06-15T10:30:00.123Z'),
      });
      await spots.save(saved);
      // When
      const result = await spots.findByOwnerInArea('owner-a', WHOLE_WORLD, LIMIT);
      // Then
      expect(result[0]).toBeInstanceOf(Spot);
      expect(result.map(snapshotOf)).toEqual([snapshotOf(saved)]);
    });

    it('AC2 — reads back an absent recommendation as absent', async () => {
      // Given
      const spots = await fresh();
      const saved = aSpot({ id: 'no-recommendation', rating: Rating.create(1) });
      await spots.save(saved);
      // When
      const result = await spots.findByOwnerInArea('owner-a', WHOLE_WORLD, LIMIT);
      // Then
      expect(result[0]?.recommendation).toBeNull();
      expect(result.map(snapshotOf)).toEqual([snapshotOf(saved)]);
    });

    it.each([
      [90, 45],
      [-90, -45],
      [10, 180],
      [10, -180],
    ])('AC2 — reads back latitude %d and longitude %d unchanged', async (latitude, longitude) => {
      // Given
      const spots = await fresh();
      const saved = aSpot({ id: 'at-the-limit', location: Location.create(latitude, longitude) });
      await spots.save(saved);
      // When
      const result = await spots.findByOwnerInArea('owner-a', WHOLE_WORLD, LIMIT);
      // Then
      expect(result.map(snapshotOf)).toEqual([snapshotOf(saved)]);
    });

    it('AC2 — the near-duplicate lookup reads back every field unchanged too', async () => {
      // Given
      const spots = await fresh();
      const saved = aSpot({
        id: 'stored',
        location: Location.create(-33.8765432109876, 151.2345678901234),
        recommendation: 'Go at sunrise.',
        createdAt: new Date('2026-06-15T10:30:00.456Z'),
      });
      await spots.save(saved);
      // When
      const duplicate = await spots.findNearDuplicateOf(
        aSpot({ id: 'candidate', location: saved.location }),
      );
      // Then
      expect(duplicate).toBeInstanceOf(Spot);
      expect(duplicate && snapshotOf(duplicate)).toEqual(snapshotOf(saved));
    });

    it('AC3 — finds a spot of the same owner 9.9 m away with the same normalized name', async () => {
      // Given
      const spots = await fresh();
      await spots.save(aSpot({ id: 'stored', name: 'Café Flore', location: ORIGIN }));
      // When
      const duplicate = await spots.findNearDuplicateOf(
        aSpot({ id: 'candidate', name: '  cafe FLORE ', location: metersEastOfOrigin(9.9) }),
      );
      // Then
      expect(duplicate?.id).toBe('stored');
    });

    it('AC3 — does not find a spot with the same normalized name 10 m away', async () => {
      // Given
      const spots = await fresh();
      await spots.save(aSpot({ id: 'stored', name: 'Café Flore', location: ORIGIN }));
      // When
      const duplicate = await spots.findNearDuplicateOf(
        aSpot({ id: 'candidate', name: 'cafe flore', location: atLeastMetersEastOfOrigin(10) }),
      );
      // Then
      expect(duplicate).toBeNull();
    });

    it('AC3 — does not find a spot with another name at the same place', async () => {
      // Given
      const spots = await fresh();
      await spots.save(aSpot({ id: 'stored', name: 'Café Flore', location: ORIGIN }));
      // When
      const duplicate = await spots.findNearDuplicateOf(
        aSpot({ id: 'candidate', name: 'Café de la Paix', location: ORIGIN }),
      );
      // Then
      expect(duplicate).toBeNull();
    });

    it('AC3 — picks the near duplicate among spots that are close on only one criterion', async () => {
      // Given
      const spots = await fresh();
      await spots.save(aSpot({ id: 'too-far', location: metersEastOfOrigin(50) }));
      await spots.save(aSpot({ id: 'other-name', name: 'Café de la Paix', location: ORIGIN }));
      await spots.save(aSpot({ id: 'other-owner', ownerId: 'owner-b', location: ORIGIN }));
      await spots.save(aSpot({ id: 'stored', location: metersEastOfOrigin(5) }));
      // When
      const duplicate = await spots.findNearDuplicateOf(aSpot({ id: 'candidate' }));
      // Then
      expect(duplicate?.id).toBe('stored');
    });

    it('AC4 — a box across the antimeridian returns spots on both sides, edges included', async () => {
      // Given
      const spots = await fresh();
      await spots.save(aSpot({ id: 'east-side', location: Location.create(0, 175) }));
      await spots.save(aSpot({ id: 'west-side', location: Location.create(0, -175) }));
      await spots.save(aSpot({ id: 'west-edge', location: Location.create(0, 170) }));
      await spots.save(aSpot({ id: 'east-edge', location: Location.create(0, -170) }));
      await spots.save(aSpot({ id: 'greenwich', location: Location.create(0, 0) }));
      await spots.save(aSpot({ id: 'past-west-edge', location: Location.create(0, 169.999999) }));
      await spots.save(aSpot({ id: 'past-east-edge', location: Location.create(0, -169.999999) }));
      // When
      const result = await spots.findByOwnerInArea('owner-a', ACROSS_ANTIMERIDIAN, LIMIT);
      // Then
      expect(sortedIdsOf(result)).toEqual(['east-edge', 'east-side', 'west-edge', 'west-side']);
    });

    it('AC5 — with 501 matching spots, returns the 500 newest, newest first', async () => {
      // Given 501 spots created one minute apart, saved in a scrambled order
      const spots = await fresh();
      const minutes = Array.from({ length: 501 }, (_, i) => (i * 7) % 501);
      for (const minute of minutes) {
        await spots.save(
          aSpot({
            id: `m${minute}`,
            location: INSIDE_AREA,
            createdAt: minutesAfterCreatedAt(minute),
          }),
        );
      }
      // When
      const result = await spots.findByOwnerInArea('owner-a', AREA, LIMIT);
      // Then
      expect(result.map((spot) => spot.id)).toEqual(
        Array.from({ length: 500 }, (_, i) => `m${500 - i}`),
      );
    });

    it('AC5 — honors the requested limit, keeping the newest', async () => {
      // Given
      const spots = await fresh();
      for (const minute of [2, 0, 4, 1, 3]) {
        await spots.save(
          aSpot({
            id: `m${minute}`,
            location: INSIDE_AREA,
            createdAt: minutesAfterCreatedAt(minute),
          }),
        );
      }
      // When
      const result = await spots.findByOwnerInArea('owner-a', AREA, 3);
      // Then
      expect(result.map((spot) => spot.id)).toEqual(['m4', 'm3', 'm2']);
    });

    it('AC6 — an owner never gets another owner’s spots from the area query', async () => {
      // Given
      const spots = await fresh();
      await spots.save(aSpot({ id: 'mine', ownerId: 'owner-a', location: INSIDE_AREA }));
      await spots.save(aSpot({ id: 'theirs', ownerId: 'owner-b', location: INSIDE_AREA }));
      // When
      const mine = await spots.findByOwnerInArea('owner-a', AREA, LIMIT);
      const theirs = await spots.findByOwnerInArea('owner-b', AREA, LIMIT);
      // Then
      expect(sortedIdsOf(mine)).toEqual(['mine']);
      expect(sortedIdsOf(theirs)).toEqual(['theirs']);
    });

    it('AC6 — an owner never gets another owner’s spot as a near duplicate', async () => {
      // Given
      const spots = await fresh();
      await spots.save(aSpot({ id: 'theirs', ownerId: 'owner-b', location: ORIGIN }));
      // When
      const duplicate = await spots.findNearDuplicateOf(
        aSpot({ id: 'candidate', ownerId: 'owner-a', location: ORIGIN }),
      );
      // Then
      expect(duplicate).toBeNull();
    });
  });
};
