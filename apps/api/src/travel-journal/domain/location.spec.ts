import { describe, expect, it } from 'vitest';
import { DomainError } from '../../shared-kernel/domain-error.js';
import { InvalidLocationError, Location } from './location.js';

const expectInvalid = (fn: () => unknown, offending: number) => {
  let error: unknown;
  try {
    fn();
  } catch (e) {
    error = e;
  }
  expect(error).toBeInstanceOf(InvalidLocationError);
  expect(error).toBeInstanceOf(DomainError);
  expect(error).toMatchObject({ code: 'INVALID_LOCATION', name: 'InvalidLocationError' });
  expect((error as Error).message).toContain(String(offending));
};

describe('Location', () => {
  describe('creation', () => {
    it('accepts a valid position and keeps its coordinates', () => {
      // Given / When
      const paris = Location.create(48.8566, 2.3522);
      // Then
      expect(paris.latitude).toBe(48.8566);
      expect(paris.longitude).toBe(2.3522);
    });

    it.each([
      [90, 0],
      [-90, 0],
      [0, 180],
      [0, -180],
    ])('accepts the exact bounds (%d, %d)', (lat, lon) => {
      expect(() => Location.create(lat, lon)).not.toThrow();
    });

    it.each([90.000001, -90.000001, Number.NaN, Number.POSITIVE_INFINITY])(
      'rejects latitude %d',
      (lat) => {
        expectInvalid(() => Location.create(lat, 0), lat);
      },
    );

    it.each([180.000001, -180.000001, Number.NaN, Number.NEGATIVE_INFINITY])(
      'rejects longitude %d',
      (lon) => {
        expectInvalid(() => Location.create(0, lon), lon);
      },
    );

    it('names the offending coordinate in the message', () => {
      expect(() => Location.create(91, 0)).toThrow(/latitude/i);
      expect(() => Location.create(0, 181)).toThrow(/longitude/i);
    });
  });

  describe('equality', () => {
    it('compares by value', () => {
      expect(Location.create(1, 2).equals(Location.create(1, 2))).toBe(true);
      expect(Location.create(1, 2).equals(Location.create(1, 3))).toBe(false);
      expect(Location.create(1, 2).equals(Location.create(2, 2))).toBe(false);
    });
  });

  describe('distance', () => {
    it('computes the Paris – London distance (≈ 343.9 km)', () => {
      const paris = Location.create(48.8566, 2.3522);
      const london = Location.create(51.5074, -0.1278);
      expect(paris.distanceKmTo(london)).toBeCloseTo(343.9, 0);
    });

    it('computes a pure east-west distance on the equator', () => {
      // 1° of longitude at the equator ≈ 111.195 km
      expect(Location.create(0, 0).distanceKmTo(Location.create(0, 1))).toBeCloseTo(111.195, 2);
    });

    it('gives half the circumference between two antipodes', () => {
      const d = Location.create(0, 0).distanceKmTo(Location.create(0, 180));
      expect(d).toBeCloseTo(Math.PI * 6371.0088, 3);
    });
  });
});
