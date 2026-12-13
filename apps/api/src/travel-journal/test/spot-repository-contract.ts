import { expect, it } from 'vitest';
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

export type FreshRepository = () => Promise<SpotRepository>;

export const WHOLE_WORLD = BoundingBox.create({ south: -90, west: -180, north: 90, east: 180 });
export const LIMIT = 500;

const minutesAfterCreatedAt = (minutes: number): Date =>
  new Date(CREATED_AT.getTime() + minutes * 60_000);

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

export const returnsTheNewestSpotsFirstUpToTheLimit = (fresh: FreshRepository): void => {
  it('AC5 — with 501 matching spots, returns the 500 newest, newest first', async () => {
    // Given 501 spots created one minute apart, saved in a scrambled order
    const spots = await fresh();
    const minutes = Array.from({ length: 501 }, (_, i) => (i * 7) % 501);
    for (const minute of minutes) {
      await spots.save(aSpot({ id: `m${minute}`, createdAt: minutesAfterCreatedAt(minute) }));
    }
    // When
    const result = await spots.findByOwnerInArea('owner-a', WHOLE_WORLD, LIMIT);
    // Then
    expect(result.map((spot) => spot.id)).toEqual(
      Array.from({ length: 500 }, (_, i) => `m${500 - i}`),
    );
  });
};

export const neverReturnsAnotherOwnersSpots = (fresh: FreshRepository): void => {
  it('AC6 — an owner never gets another owner’s spots from the area query', async () => {
    // Given
    const spots = await fresh();
    await spots.save(aSpot({ id: 'mine', ownerId: 'owner-a' }));
    await spots.save(aSpot({ id: 'theirs', ownerId: 'owner-b' }));
    // When
    const mine = await spots.findByOwnerInArea('owner-a', WHOLE_WORLD, LIMIT);
    const theirs = await spots.findByOwnerInArea('owner-b', WHOLE_WORLD, LIMIT);
    // Then
    expect(mine.map((spot) => spot.id)).toEqual(['mine']);
    expect(theirs.map((spot) => spot.id)).toEqual(['theirs']);
  });
};

const AREA = BoundingBox.create({ south: -10, west: -30, north: 20, east: 40 });

export const includesTheEdgesOfTheAreaOnly = (fresh: FreshRepository): void => {
  it('AC1 — includes spots on the edges of the area and excludes spots just outside', async () => {
    // Given
    const spots = await fresh();
    await spots.save(aSpot({ id: 'inside', location: Location.create(5, 5) }));
    await spots.save(aSpot({ id: 'north-east-corner', location: Location.create(20, 40) }));
    await spots.save(aSpot({ id: 'south-west-corner', location: Location.create(-10, -30) }));
    await spots.save(aSpot({ id: 'past-north', location: Location.create(20.000001, 5) }));
    await spots.save(aSpot({ id: 'past-south', location: Location.create(-10.000001, 5) }));
    await spots.save(aSpot({ id: 'past-east', location: Location.create(5, 40.000001) }));
    await spots.save(aSpot({ id: 'past-west', location: Location.create(5, -30.000001) }));
    // When
    const result = await spots.findByOwnerInArea('owner-a', AREA, LIMIT);
    // Then
    expect(result.map((spot) => spot.id).sort()).toEqual([
      'inside',
      'north-east-corner',
      'south-west-corner',
    ]);
  });
};

const ACROSS_ANTIMERIDIAN = BoundingBox.create({ south: -10, west: 170, north: 10, east: -170 });

export const handlesAnAreaAcrossTheAntimeridian = (fresh: FreshRepository): void => {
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
    expect(result.map((spot) => spot.id).sort()).toEqual([
      'east-edge',
      'east-side',
      'west-edge',
      'west-side',
    ]);
  });
};

export const findsANearDuplicateBelowTenMetersOnly = (fresh: FreshRepository): void => {
  it('AC3 — finds a same-name spot 9.9 m away and not one 10 m away', async () => {
    // Given
    const spots = await fresh();
    await spots.save(aSpot({ id: 'stored', name: 'Café Flore', location: ORIGIN }));
    // When
    const at9point9 = await spots.findNearDuplicateOf(
      aSpot({ id: 'close', name: '  cafe FLORE ', location: metersEastOfOrigin(9.9) }),
    );
    const at10 = await spots.findNearDuplicateOf(
      aSpot({ id: 'far', name: 'cafe flore', location: atLeastMetersEastOfOrigin(10) }),
    );
    // Then
    expect(at9point9?.id).toBe('stored');
    expect(at10).toBeNull();
  });
};

export const breaksCreationTiesByIdentifier = (fresh: FreshRepository): void => {
  it('AC5 — spots created at the same instant come back ordered by id', async () => {
    // Given
    const spots = await fresh();
    for (const id of ['c', 'a', 'b']) {
      await spots.save(aSpot({ id }));
    }
    // When
    const result = await spots.findByOwnerInArea('owner-a', WHOLE_WORLD, LIMIT);
    // Then
    expect(result.map((spot) => spot.id)).toEqual(['a', 'b', 'c']);
  });
};

export const overwritesASpotSavedTwice = (fresh: FreshRepository): void => {
  it('AC2 — saving a spot again keeps one spot with the latest values', async () => {
    // Given
    const spots = await fresh();
    await spots.save(aSpot({ id: 'same', name: 'Old name', rating: Rating.create(2) }));
    const latest = aSpot({ id: 'same', name: 'New name', rating: Rating.create(5) });
    // When
    await spots.save(latest);
    // Then
    const result = await spots.findByOwnerInArea('owner-a', WHOLE_WORLD, LIMIT);
    expect(result.map(snapshotOf)).toEqual([snapshotOf(latest)]);
  });
};

export const neverOverwritesAnotherOwnersSpot = (fresh: FreshRepository): void => {
  it('AC6 — saving a spot with the id of another owner’s spot leaves that spot unchanged', async () => {
    // Given
    const spots = await fresh();
    const theirs = aSpot({ id: 'same', ownerId: 'owner-b', name: 'Their spot' });
    await spots.save(theirs);
    // When
    await spots.save(aSpot({ id: 'same', ownerId: 'owner-a', name: 'Stolen' }));
    // Then
    const result = await spots.findByOwnerInArea('owner-b', WHOLE_WORLD, LIMIT);
    expect(result.map(snapshotOf)).toEqual([snapshotOf(theirs)]);
  });
};
