import { DomainError } from '../../shared-kernel/domain-error.js';

export class InvalidSpotNameError extends DomainError {
  readonly code = 'INVALID_SPOT_NAME';
}

/** Lower-cased, accent-free form used to compare names. */
const normalize = (value: string): string =>
  value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Name of a spot: 1 to 80 characters after trimming. Immutable value object. */
export class SpotName {
  static readonly MAX_LENGTH = 80;

  private constructor(readonly value: string) {}

  static create(raw: string): SpotName {
    const trimmed = raw.trim();
    if (trimmed.length === 0 || trimmed.length > SpotName.MAX_LENGTH) {
      throw new InvalidSpotNameError(
        `A spot name has 1 to ${SpotName.MAX_LENGTH} characters after trimming: "${raw}"`,
      );
    }
    return new SpotName(trimmed);
  }

  /** Same name, ignoring case and accents. */
  matches(other: SpotName): boolean {
    return normalize(this.value) === normalize(other.value);
  }
}
