import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { Location } from './location.js';

const latitude = fc.double({ min: -90, max: 90, noNaN: true });
const longitude = fc.double({ min: -180, max: 180, noNaN: true });
const location = fc.tuple(latitude, longitude).map(([lat, lon]) => Location.create(lat, lon));

const HALF_CIRCUMFERENCE_KM = Math.PI * 6371.0088;

describe('Location — properties', () => {
  it('any in-range coordinate is accepted', () => {
    fc.assert(
      fc.property(latitude, longitude, (lat, lon) => {
        expect(() => Location.create(lat, lon)).not.toThrow();
      }),
    );
  });

  it('any out-of-range latitude is rejected', () => {
    const outside = fc.oneof(
      fc.double({ min: 90, noNaN: true, minExcluded: true }),
      fc.double({ max: -90, noNaN: true, maxExcluded: true }),
    );
    fc.assert(
      fc.property(outside, longitude, (lat, lon) => {
        expect(() => Location.create(lat, lon)).toThrow();
      }),
    );
  });

  it('distance to itself is zero', () => {
    fc.assert(
      fc.property(location, (a) => {
        expect(a.distanceKmTo(a)).toBe(0);
      }),
    );
  });

  it('distance is symmetric', () => {
    fc.assert(
      fc.property(location, location, (a, b) => {
        expect(a.distanceKmTo(b)).toBeCloseTo(b.distanceKmTo(a), 6);
      }),
    );
  });

  it('distance is non-negative and bounded by half the circumference', () => {
    fc.assert(
      fc.property(location, location, (a, b) => {
        const d = a.distanceKmTo(b);
        expect(d).toBeGreaterThanOrEqual(0);
        expect(d).toBeLessThanOrEqual(HALF_CIRCUMFERENCE_KM + 1e-9);
      }),
    );
  });

  it('satisfies the triangle inequality', () => {
    fc.assert(
      fc.property(location, location, location, (a, b, c) => {
        expect(a.distanceKmTo(c)).toBeLessThanOrEqual(a.distanceKmTo(b) + b.distanceKmTo(c) + 1e-6);
      }),
    );
  });
});
