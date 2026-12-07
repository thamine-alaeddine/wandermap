import { DomainError } from '../../shared-kernel/domain-error.js';

export class InvalidRecommendationError extends DomainError {
  readonly code = 'INVALID_RECOMMENDATION';
}

/** Free-text advice about a spot: at most 1000 characters. Immutable value object. */
export class Recommendation {
  static readonly MAX_LENGTH = 1000;

  private constructor(readonly value: string) {}

  static create(raw: string): Recommendation {
    if (raw.length > Recommendation.MAX_LENGTH) {
      throw new InvalidRecommendationError(
        `A recommendation has at most ${Recommendation.MAX_LENGTH} characters: ${raw.length}`,
      );
    }
    return new Recommendation(raw);
  }
}
