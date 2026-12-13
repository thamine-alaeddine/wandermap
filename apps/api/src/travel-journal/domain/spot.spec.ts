import { describe, expect, it } from 'vitest';
import { Location } from './location.js';
import { Rating } from './rating.js';
import { InvalidRecommendationError } from './recommendation.js';
import { Spot } from './spot.js';
import { InvalidSpotNameError } from './spot-name.js';
import {
  aSpot,
  atLeastMetersEastOfOrigin,
  CREATED_AT,
  expectDomainError,
  metersEastOfOrigin,
  ORIGIN,
  thrownBy,
} from './test/spot-fixtures.js';

describe('Spot', () => {
  describe('creation', () => {
    it('AC1 — exposes exactly the values it was created with', () => {
      // Given
      const location = Location.create(12.5, -45.25);
      const rating = Rating.create(5);
      const createdAt = new Date('2026-03-01T08:00:00.000Z');
      // When
      const spot = Spot.create({
        id: 'spot-42',
        ownerId: 'owner-7',
        name: 'Le Dôme',
        location,
        rating,
        recommendation: 'Go at sunset.',
        createdAt,
      });
      // Then
      expect(spot.id).toBe('spot-42');
      expect(spot.ownerId).toBe('owner-7');
      expect(spot.name.value).toBe('Le Dôme');
      expect(spot.location).toBe(location);
      expect(spot.rating).toBe(rating);
      expect(spot.recommendation?.value).toBe('Go at sunset.');
      expect(spot.createdAt).toEqual(createdAt);
    });

    it('AC2 — stores the trimmed name', () => {
      // Given / When
      const spot = aSpot({ name: '  Le Dôme  ' });
      // Then
      expect(spot.name.value).toBe('Le Dôme');
    });

    it.each([
      ['empty', ''],
      ['whitespace-only', '  '],
      ['81 characters', 'n'.repeat(81)],
    ])('AC3 — refuses to create a spot with a %s name', (_label, name) => {
      // Given / When
      const error = thrownBy(() => aSpot({ name }));
      // Then
      expectDomainError(error, InvalidSpotNameError, 'INVALID_SPOT_NAME');
    });

    it('AC4 — refuses to create a spot with a 1001-character recommendation', () => {
      // Given / When
      const error = thrownBy(() => aSpot({ recommendation: 'r'.repeat(1001) }));
      // Then
      expectDomainError(error, InvalidRecommendationError, 'INVALID_RECOMMENDATION');
    });

    it('AC4 — creates a spot with a 1000-character recommendation', () => {
      // Given / When
      const spot = aSpot({ recommendation: 'r'.repeat(1000) });
      // Then
      expect(spot.recommendation?.value).toBe('r'.repeat(1000));
    });

    it.each([
      ['absent', undefined],
      ['empty', ''],
      ['whitespace-only', ' \t\n '],
    ])('AC5 — has no recommendation when it is %s', (_label, recommendation) => {
      // Given / When
      const spot = aSpot({ recommendation });
      // Then
      expect(spot.recommendation).toBeNull();
    });
  });

  describe('events', () => {
    it('AC6 — records exactly one SpotCreated with id, owner and creation instant', () => {
      // Given
      const spot = aSpot({ id: 'spot-1', ownerId: 'owner-9', createdAt: CREATED_AT });
      // When
      const events = spot.pendingEvents;
      // Then
      expect(events).toEqual([
        { type: 'SpotCreated', spotId: 'spot-1', ownerId: 'owner-9', occurredAt: CREATED_AT },
      ]);
    });

    it('AC6 — SpotCreated carries no coordinates', () => {
      // Given
      const spot = aSpot({ location: Location.create(48.85, 2.33) });
      // When
      const [event] = spot.pendingEvents;
      // Then
      expect(event).not.toHaveProperty('latitude');
      expect(event).not.toHaveProperty('longitude');
      expect(event).not.toHaveProperty('location');
      expect(JSON.stringify(event)).not.toContain('48.85');
    });
  });

  describe('near-duplicate rule', () => {
    it('AC7 — same owner, names differing by case and accents, 9.9 m apart: near duplicate', () => {
      // Given
      const a = aSpot({ name: 'Café Flore', location: ORIGIN });
      const b = aSpot({ name: 'cafe flore', location: metersEastOfOrigin(9.9) });
      // When
      const result = a.isNearDuplicateOf(b);
      // Then
      expect(result).toBe(true);
    });

    it('AC7 — upper case with accents at the same location: near duplicate', () => {
      // Given
      const a = aSpot({ name: 'Café Flore' });
      const b = aSpot({ name: 'CAFÉ FLORE' });
      // When / Then
      expect(a.isNearDuplicateOf(b)).toBe(true);
    });

    it('AC7 — compares trimmed names', () => {
      // Given
      const a = aSpot({ name: 'Café Flore' });
      const b = aSpot({ name: '  cafe flore  ' });
      // When / Then
      expect(a.isNearDuplicateOf(b)).toBe(true);
    });

    it('AC8 — same pair exactly 10 m apart: not a near duplicate', () => {
      // Given
      const tenMeters = atLeastMetersEastOfOrigin(10);
      expect(ORIGIN.distanceKmTo(tenMeters)).toBeGreaterThanOrEqual(0.01);
      expect(ORIGIN.distanceKmTo(tenMeters)).toBeLessThan(0.0100001);
      const a = aSpot({ name: 'Café Flore', location: ORIGIN });
      const b = aSpot({ name: 'cafe flore', location: tenMeters });
      // When
      const result = a.isNearDuplicateOf(b);
      // Then
      expect(result).toBe(false);
    });

    it('AC8 — same pair 10.1 m apart: not a near duplicate', () => {
      // Given
      const a = aSpot({ name: 'Café Flore', location: ORIGIN });
      const b = aSpot({ name: 'cafe flore', location: metersEastOfOrigin(10.1) });
      // When / Then
      expect(a.isNearDuplicateOf(b)).toBe(false);
    });

    it('AC8 — same pair 1 km apart: not a near duplicate', () => {
      // Given
      const a = aSpot({ name: 'Café Flore', location: ORIGIN });
      const b = aSpot({ name: 'cafe flore', location: metersEastOfOrigin(1000) });
      // When / Then
      expect(a.isNearDuplicateOf(b)).toBe(false);
    });

    it('AC9 — same name and location but different owners: not a near duplicate', () => {
      // Given
      const a = aSpot({ ownerId: 'owner-a', name: 'Café Flore' });
      const b = aSpot({ ownerId: 'owner-b', name: 'Café Flore' });
      // When / Then
      expect(a.isNearDuplicateOf(b)).toBe(false);
    });

    it('AC10 — same owner and location, different normalized names: not a near duplicate', () => {
      // Given
      const a = aSpot({ name: 'Café Flore' });
      const b = aSpot({ name: 'Café de Flore' });
      // When / Then
      expect(a.isNearDuplicateOf(b)).toBe(false);
    });

    it('AC10 — accents are ignored but letters are not (Cafe vs Cafa)', () => {
      // Given
      const a = aSpot({ name: 'Café' });
      const b = aSpot({ name: 'Cafa' });
      // When / Then
      expect(a.isNearDuplicateOf(b)).toBe(false);
    });
  });

  describe('reconstitution', () => {
    it('AC2 — a spot rebuilt from storage keeps its values and has no pending event', () => {
      // Given
      const props = {
        id: 'spot-42',
        ownerId: 'owner-7',
        name: 'Le Dôme',
        location: Location.create(12.5, -45.25),
        rating: Rating.create(5),
        recommendation: 'Go at sunset.',
        createdAt: new Date('2026-03-01T08:00:00.000Z'),
      };
      // When
      const spot = Spot.reconstitute(props);
      // Then
      expect(spot.id).toBe('spot-42');
      expect(spot.name.value).toBe('Le Dôme');
      expect(spot.recommendation?.value).toBe('Go at sunset.');
      expect(spot.createdAt).toEqual(props.createdAt);
      expect(spot.pendingEvents).toEqual([]);
    });
  });
});
