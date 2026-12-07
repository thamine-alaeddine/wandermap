import { DomainError } from '../../shared-kernel/domain-error.js';

export class InvalidRatingError extends DomainError {
  readonly code = 'INVALID_RATING';
}

/** Rating of a spot: integer from 1 to 5. Immutable value object. */
export class Rating {
  static readonly MIN = 1;
  static readonly MAX = 5;

  private constructor(readonly value: number) {}

  static create(value: number): Rating {
    if (!Number.isInteger(value) || value < Rating.MIN || value > Rating.MAX) {
      throw new InvalidRatingError(
        `A rating is an integer between ${Rating.MIN} and ${Rating.MAX}: ${value}`,
      );
    }
    return new Rating(value);
  }

  equals(other: Rating): boolean {
    return this.value === other.value;
  }
}
