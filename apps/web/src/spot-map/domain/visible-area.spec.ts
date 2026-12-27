import { describe, expect, it } from 'vitest';
import { InvalidVisibleAreaError, VisibleArea } from './visible-area.js';

describe('VisibleArea to bounding box', () => {
  it('AC1 — converts a plain area to the south,west,north,east bbox', () => {
    // Given
    const area = VisibleArea.create({ south: 40, west: -5, north: 50, east: 10 });

    // When
    const bbox = area.toBoundingBox();

    // Then
    expect(bbox).toEqual({ south: 40, west: -5, north: 50, east: 10 });
  });

  it('AC2 — wraps an east edge past 180 so that west > east', () => {
    // Given
    const area = VisibleArea.create({ south: 0, west: 175, north: 1, east: 185 });

    // When
    const bbox = area.toBoundingBox();

    // Then
    expect(bbox).toEqual({ south: 0, west: 175, north: 1, east: -175 });
  });

  it('AC3 — wraps a west edge below -180', () => {
    // Given
    const area = VisibleArea.create({ south: 0, west: -190, north: 1, east: -170 });

    // When
    const bbox = area.toBoundingBox();

    // Then
    expect(bbox).toEqual({ south: 0, west: 170, north: 1, east: -170 });
  });

  it('AC4 — brings a repeated world copy back to the main world', () => {
    // Given
    const area = VisibleArea.create({ south: 0, west: 365, north: 1, east: 370 });

    // When
    const bbox = area.toBoundingBox();

    // Then
    expect(bbox).toEqual({ south: 0, west: 5, north: 1, east: 10 });
  });

  it('AC5 — a span of exactly 360 covers the whole world', () => {
    // Given
    const area = VisibleArea.create({ south: 0, west: -170, north: 1, east: 190 });

    // When
    const bbox = area.toBoundingBox();

    // Then
    expect(bbox).toEqual({ south: 0, west: -180, north: 1, east: 180 });
  });

  it('AC6 — clamps latitudes to -90 and 90', () => {
    // Given
    const area = VisibleArea.create({ south: -95, west: 0, north: 95, east: 10 });

    // When
    const bbox = area.toBoundingBox();

    // Then
    expect(bbox).toEqual({ south: -90, west: 0, north: 90, east: 10 });
  });

  it('AC7 — keeps longitude edges of 180 and -180 within range', () => {
    // Given
    const area = VisibleArea.create({ south: 0, west: 180, north: 1, east: -180 });

    // When
    const value = area.toQueryValue();

    // Then
    expect(value).toBe('0,-180,1,180');
  });

  it('AC11 — writes at most 6 decimals', () => {
    // Given
    const area = VisibleArea.create({
      south: 0.12345678,
      west: 1.0000004,
      north: 1.5,
      east: 2.9999996,
    });

    // When
    const value = area.toQueryValue();

    // Then
    expect(value).toBe('0.123457,1,1.5,3');
  });

  it('AC11 — rounds latitudes on a whole-world span', () => {
    // Given a zoom-0 area, as reported by MapLibre
    const area = VisibleArea.create({
      south: -85.05112877980659,
      west: -200,
      north: 85.05112877980659,
      east: 200,
    });

    // When
    const value = area.toQueryValue();

    // Then
    expect(value).toBe('-85.051129,-180,85.051129,180');
  });

  it('AC10 — treats a span within rounding distance of 360 as the whole world', () => {
    // Given a span of 360 - 1e-7, which rounds onto west
    const area = VisibleArea.create({ south: 0, west: -170, north: 1, east: 189.9999999 });

    // When
    const bbox = area.toBoundingBox();

    // Then
    expect(bbox).toEqual({ south: 0, west: -180, north: 1, east: 180 });
  });

  it('AC8 — rejects south greater than north', () => {
    // Given
    const area = { south: 10, west: 0, north: 9.999, east: 5 };

    // When
    const create = () => VisibleArea.create(area);

    // Then
    expect(create).toThrow(InvalidVisibleAreaError);
    expect(create).toThrow(expect.objectContaining({ code: 'INVALID_VISIBLE_AREA' }));
  });

  it.each([
    ['south', { south: Number.NaN, west: 0, north: 1, east: 2 }],
    ['west', { south: 0, west: Number.NEGATIVE_INFINITY, north: 1, east: 2 }],
    ['north', { south: 0, west: 0, north: Number.POSITIVE_INFINITY, east: 2 }],
    ['east', { south: 0, west: 0, north: 1, east: Number.NaN }],
  ])('AC8 — rejects a non-finite %s', (_edge, area) => {
    // Given an area with one non-finite edge

    // When
    const create = () => VisibleArea.create(area);

    // Then
    expect(create).toThrow(InvalidVisibleAreaError);
  });
});
