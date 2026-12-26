import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { VisibleArea } from './visible-area.js';

const finite = fc.double({ noNaN: true, noDefaultInfinity: true });

const areaArb = fc
  .tuple(finite, finite, finite, finite)
  .map(([a, b, west, east]) => ({
    south: Math.min(a, b),
    north: Math.max(a, b),
    west,
    east,
  }));

describe('VisibleArea properties', () => {
  it('AC9 — always yields a bbox accepted by the API rules', () => {
    fc.assert(
      fc.property(areaArb, (area) => {
        // Given any finite area with south <= north
        const visible = VisibleArea.create(area);

        // When
        const { south, west, north, east } = visible.toBoundingBox();

        // Then
        expect(west).toBeGreaterThanOrEqual(-180);
        expect(west).toBeLessThanOrEqual(180);
        expect(east).toBeGreaterThanOrEqual(-180);
        expect(east).toBeLessThanOrEqual(180);
        expect(south).toBeGreaterThanOrEqual(-90);
        expect(north).toBeLessThanOrEqual(90);
        expect(south).toBeLessThanOrEqual(north);
      }),
    );
  });
  it('AC10 — shifting west and east by a multiple of 360 yields the same bbox', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: -180_000, max: 180_000 }),
        fc.integer({ min: 0, max: 359_999 }),
        fc.integer({ min: -5, max: 5 }),
        (west, span, worlds) => {
          // Given an area of span below 360 and the same area shifted by whole worlds
          const base = { south: 0, north: 1, west: west / 1000, east: (west + span) / 1000 };
          const shift = worlds * 360;
          const shifted = { ...base, west: base.west + shift, east: base.east + shift };

          // When
          const expected = VisibleArea.create(base).toBoundingBox();
          const actual = VisibleArea.create(shifted).toBoundingBox();

          // Then
          expect(actual).toEqual(expected);
        },
      ),
    );
  });
});
