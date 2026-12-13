import { describe, expect, it } from 'vitest';
import { Location } from '../domain/location.js';
import { Rating } from '../domain/rating.js';
import { aSpot } from '../domain/test/spot-fixtures.js';
import { toRow } from './spot-row-mapper.js';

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
});
