import { describe, expect, it } from 'vitest';
import { BoundingBox, type BoundingBoxProps, InvalidBoundingBoxError } from './bounding-box.js';
import { Location } from './location.js';
import { expectDomainError, thrownBy } from './test/spot-fixtures.js';

/** Fictional box: 10°S–20°N, 30°W–40°E. */
const A_BOX: BoundingBoxProps = { south: -10, west: -30, north: 20, east: 40 };

/** Box crossing the antimeridian: from 170°E eastwards to 170°W. */
const ACROSS_ANTIMERIDIAN: BoundingBoxProps = { south: -10, west: 170, north: 10, east: -170 };

const at = (latitude: number, longitude: number): Location => Location.create(latitude, longitude);

describe('BoundingBox', () => {
  describe('creation', () => {
    it('AC1 — exposes exactly the values it was created with', () => {
      // Given / When
      const box = BoundingBox.create({ south: -12.5, west: -45.25, north: 33.75, east: 101.5 });
      // Then
      expect(box.south).toBe(-12.5);
      expect(box.west).toBe(-45.25);
      expect(box.north).toBe(33.75);
      expect(box.east).toBe(101.5);
    });

    it.each<[string, BoundingBoxProps]>([
      ['the whole world', { south: -90, west: -180, north: 90, east: 180 }],
      ['south equal to north', { south: 45, west: 0, north: 45, east: 10 }],
      ['west equal to east', { south: 0, west: 5, north: 10, east: 5 }],
      ['west greater than east (antimeridian)', ACROSS_ANTIMERIDIAN],
      ['west 180 and east -180', { south: 0, west: 180, north: 10, east: -180 }],
    ])('AC1 — accepts %s', (_label, props) => {
      // Given / When
      const box = BoundingBox.create(props);
      // Then
      expect(box).toMatchObject(props);
    });
  });

  describe('invalid values', () => {
    it.each<[string, Partial<BoundingBoxProps>]>([
      ['south greater than north', { south: 20.000001, north: 20 }],
      ['south below -90', { south: -90.000001 }],
      ['north above 90', { north: 90.000001 }],
      ['south above 90', { south: 90.000001, north: 90.000001 }],
      ['north below -90', { south: -90.000001, north: -90.000001 }],
      ['west below -180', { west: -180.000001 }],
      ['west above 180', { west: 180.000001 }],
      ['east below -180', { east: -180.000001 }],
      ['east above 180', { east: 180.000001 }],
      ['a NaN south', { south: Number.NaN }],
      ['a NaN west', { west: Number.NaN }],
      ['a NaN north', { north: Number.NaN }],
      ['a NaN east', { east: Number.NaN }],
      ['an infinite south', { south: Number.NEGATIVE_INFINITY }],
      ['an infinite west', { west: Number.NEGATIVE_INFINITY }],
      ['an infinite north', { north: Number.POSITIVE_INFINITY }],
      ['an infinite east', { east: Number.POSITIVE_INFINITY }],
    ])('AC2 — refuses %s', (_label, overrides) => {
      // Given
      const props = { ...A_BOX, ...overrides };
      // When
      const error = thrownBy(() => BoundingBox.create(props));
      // Then
      expectDomainError(error, InvalidBoundingBoxError, 'INVALID_BOUNDING_BOX');
    });
  });

  describe('contains — antimeridian', () => {
    const box = BoundingBox.create(ACROSS_ANTIMERIDIAN);

    it.each([
      ['175 (east of the west edge)', 175],
      ['-175 (west of the east edge)', -175],
      ['180', 180],
      ['-180', -180],
    ])('AC3 — a point at longitude %s is inside', (_label, longitude) => {
      // Given / When / Then
      expect(box.contains(at(0, longitude))).toBe(true);
    });

    it.each([
      ['0', 0],
      ['169.999999 (just west of the west edge)', 169.999999],
      ['-169.999999 (just east of the east edge)', -169.999999],
    ])('AC3 — a point at longitude %s is outside', (_label, longitude) => {
      // Given / When / Then
      expect(box.contains(at(0, longitude))).toBe(false);
    });

    it('AC3 — a point at the right longitude but above the box is outside', () => {
      // Given / When / Then
      expect(box.contains(at(10.000001, 175))).toBe(false);
    });
  });

  describe('contains — edges', () => {
    const box = BoundingBox.create(A_BOX);

    it.each([
      ['south edge', -10, 0],
      ['north edge', 20, 0],
      ['west edge', 0, -30],
      ['east edge', 0, 40],
      ['south-west corner', -10, -30],
      ['north-east corner', 20, 40],
    ])('AC4 — a point on the %s is inside', (_label, latitude, longitude) => {
      // Given / When / Then
      expect(box.contains(at(latitude, longitude))).toBe(true);
    });

    it.each([
      ['west', 0, 170],
      ['east', 0, -170],
      ['south', -10, 175],
      ['north', 10, -175],
    ])(
      'AC4 — a point on the %s edge of an antimeridian box is inside',
      (_label, latitude, longitude) => {
        // Given
        const across = BoundingBox.create(ACROSS_ANTIMERIDIAN);
        // When / Then
        expect(across.contains(at(latitude, longitude))).toBe(true);
      },
    );

    it.each([
      ['just south', -10.000001, 0],
      ['just north', 20.000001, 0],
      ['just west', 0, -30.000001],
      ['just east', 0, 40.000001],
    ])('AC4 — a point %s of the box is outside', (_label, latitude, longitude) => {
      // Given / When / Then
      expect(box.contains(at(latitude, longitude))).toBe(false);
    });

    it('AC4 — a box reduced to one point contains only that point', () => {
      // Given
      const point = BoundingBox.create({ south: 1, west: 2, north: 1, east: 2 });
      // When / Then
      expect(point.contains(at(1, 2))).toBe(true);
      expect(point.contains(at(1, 2.000001))).toBe(false);
      expect(point.contains(at(1.000001, 2))).toBe(false);
    });
  });
});
