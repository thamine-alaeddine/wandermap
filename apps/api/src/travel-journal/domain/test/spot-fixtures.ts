import { expect } from 'vitest';
import { DomainError } from '../../../shared-kernel/domain-error.js';
import { Location } from '../location.js';
import { Rating } from '../rating.js';
import { Spot } from '../spot.js';

/** Same radius as `Location`, in meters. */
const EARTH_RADIUS_M = 6371008.8;

/** Fixed creation instant: no clock in tests. */
export const CREATED_AT = new Date('2026-06-15T10:30:00.000Z');

/** Fictional reference point on the equator (not a real user's position). */
export const ORIGIN = Location.create(0, 0);

/** Location `meters` east of `ORIGIN`, along the equator. */
export const metersEastOfOrigin = (meters: number): Location =>
  Location.create(0, ((meters / EARTH_RADIUS_M) * 180) / Math.PI);

/**
 * Smallest computed location at least `meters` east of `ORIGIN`
 * (nudged past floating-point rounding so the distance is exactly at the limit).
 */
export const atLeastMetersEastOfOrigin = (meters: number): Location => {
  let longitude = ((meters / EARTH_RADIUS_M) * 180) / Math.PI;
  while (ORIGIN.distanceKmTo(Location.create(0, longitude)) * 1000 < meters) {
    longitude += longitude * Number.EPSILON;
  }
  return Location.create(0, longitude);
};

type SpotOverrides = Partial<Parameters<typeof Spot.create>[0]>;

let sequence = 0;

/** Valid spot; override only what the test is about. */
export const aSpot = (overrides: SpotOverrides = {}): Spot => {
  sequence += 1;
  return Spot.create({
    id: `spot-${sequence}`,
    ownerId: 'owner-a',
    name: 'Café Flore',
    location: ORIGIN,
    rating: Rating.create(4),
    createdAt: CREATED_AT,
    ...overrides,
  });
};

/** Runs `fn` and returns what it threw (fails the test if nothing was thrown). */
export const thrownBy = (fn: () => unknown): unknown => {
  try {
    fn();
  } catch (error) {
    return error;
  }
  expect.fail('expected an error to be thrown');
};

export const expectDomainError = (
  error: unknown,
  type: abstract new (...args: never[]) => DomainError,
  code: string,
): void => {
  expect(error).toBeInstanceOf(type);
  expect(error).toBeInstanceOf(DomainError);
  expect(error).toMatchObject({ code, name: type.name });
};
