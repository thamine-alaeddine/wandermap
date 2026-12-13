import { expect, it } from 'vitest';
import { BoundingBox } from '../domain/bounding-box.js';
import { Location } from '../domain/location.js';
import { Rating } from '../domain/rating.js';
import { Spot } from '../domain/spot.js';
import type { SpotRepository } from '../domain/spot-repository.js';
import { aSpot } from '../domain/test/spot-fixtures.js';
import { snapshotOf } from './spot-snapshot.js';

export type FreshRepository = () => Promise<SpotRepository>;

export const WHOLE_WORLD = BoundingBox.create({ south: -90, west: -180, north: 90, east: 180 });
export const LIMIT = 500;

/** Each function registers one case every `SpotRepository` adapter must honor; `fresh` is called once per case. */

export const readsBackEverySpotField = (fresh: FreshRepository): void => {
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
};
