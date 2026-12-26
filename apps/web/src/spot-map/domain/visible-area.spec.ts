import { describe, expect, it } from 'vitest';
import { VisibleArea } from './visible-area.js';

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
});
