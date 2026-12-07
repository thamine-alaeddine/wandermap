import { describe, expect, it } from 'vitest';
import { InvalidRecommendationError, Recommendation } from './recommendation.js';
import { expectDomainError, thrownBy } from './test/spot-fixtures.js';

describe('Recommendation', () => {
  it('AC4 — accepts a recommendation of exactly 1000 characters and keeps it', () => {
    // Given
    const raw = 'r'.repeat(1000);
    // When
    const recommendation = Recommendation.create(raw);
    // Then
    expect(recommendation.value).toBe(raw);
  });

  it('AC4 — accepts a recommendation of 999 characters', () => {
    // Given
    const raw = 'r'.repeat(999);
    // When
    const recommendation = Recommendation.create(raw);
    // Then
    expect(recommendation.value).toBe(raw);
  });

  it('AC4 — rejects a recommendation of 1001 characters with INVALID_RECOMMENDATION', () => {
    // Given
    const raw = 'r'.repeat(1001);
    // When
    const error = thrownBy(() => Recommendation.create(raw));
    // Then
    expectDomainError(error, InvalidRecommendationError, 'INVALID_RECOMMENDATION');
  });
});
