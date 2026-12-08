import { DomainError } from '../../shared-kernel/domain-error.js';

/** The owner already has a spot with the same normalized name less than 10 m away. */
export class DuplicateSpotError extends DomainError {
  readonly code = 'DUPLICATE_SPOT';
}
