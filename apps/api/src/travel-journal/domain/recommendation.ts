import { DomainError } from '../../shared-kernel/domain-error.js';

export class InvalidRecommendationError extends DomainError {
  readonly code = 'INVALID_RECOMMENDATION';
}

/** Free-text recommendation on a spot: at most 1000 characters. Immutable value object. */
export class Recommendation {
  static readonly MAX_LENGTH = 1000;

  private constructor(readonly value: string) {}

  static create(value: string): Recommendation {
    if (value.length > Recommendation.MAX_LENGTH) {
      throw new InvalidRecommendationError(
        `A recommendation has at most ${Recommendation.MAX_LENGTH} characters`,
      );
    }
    return new Recommendation(value);
  }
}
