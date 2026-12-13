import { describe, expect, it } from 'vitest';
import { Location } from '../domain/location.js';
import { Rating } from '../domain/rating.js';
import { aSpot } from '../domain/test/spot-fixtures.js';
import { snapshotOf } from '../test/spot-snapshot.js';
import { fromRow, toRow } from './spot-row-mapper.js';

describe('spot row mapper', () => {
  it('maps a spot to the columns of the spot table', () => {
    // Given
    const spot = aSpot({
      id: 'spot-1',
      ownerId: 'owner-a',
      name: '  Crêperie du Port ',
      location: Location.create(12.3456789012345, -98.7654321098765),
      rating: Rating.create(5),
      recommendation: 'Ask for the salted butter caramel.',
      createdAt: new Date('2026-06-15T10:30:00.123Z'),
    });
    // When
    const row = toRow(spot);
    // Then
    expect(row).toEqual({
      id: 'spot-1',
      owner_id: 'owner-a',
      name: 'Crêperie du Port',
      latitude: 12.3456789012345,
      longitude: -98.7654321098765,
      rating: 5,
      recommendation: 'Ask for the salted butter caramel.',
      created_at: new Date('2026-06-15T10:30:00.123Z'),
    });
  });

  it('maps a row back to an equal spot, an absent recommendation staying absent', () => {
    // Given
    const spot = aSpot({
      location: Location.create(-33.8765432109876, 151.2345678901234),
      createdAt: new Date('2026-06-15T10:30:00.456Z'),
    });
    // When
    const restored = fromRow(toRow(spot));
    // Then
    expect(snapshotOf(restored)).toEqual(snapshotOf(spot));
    expect(restored.recommendation).toBeNull();
  });

  it('maps a row to a spot that has no pending event', () => {
    // Given
    const row = toRow(aSpot());
    // When
    const restored = fromRow(row);
    // Then
    expect(restored.pendingEvents).toEqual([]);
  });
});
