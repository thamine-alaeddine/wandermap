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
});
