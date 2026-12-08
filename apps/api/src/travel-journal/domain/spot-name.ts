import { DomainError } from '../../shared-kernel/domain-error.js';

export class InvalidSpotNameError extends DomainError {
  readonly code = 'INVALID_SPOT_NAME';
}

/**
 * Name of a spot: 1 to 80 characters after trimming. Immutable value object.
 * Stored in NFC; length counted in Unicode code points.
 */
export class SpotName {
  static readonly MAX_LENGTH = 80;

  private constructor(readonly value: string) {}

  static create(raw: string): SpotName {
    const value = raw.trim().normalize('NFC');
    const length = [...value].length;
    if (length === 0 || length > SpotName.MAX_LENGTH) {
      throw new InvalidSpotNameError(
        `A spot name has between 1 and ${SpotName.MAX_LENGTH} characters after trimming`,
      );
    }
    return new SpotName(value);
  }

  /** Comparison key ignoring case and accents ("Café Flore" ~ "cafe flore"). */
  get normalized(): string {
    return this.value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  }
}
