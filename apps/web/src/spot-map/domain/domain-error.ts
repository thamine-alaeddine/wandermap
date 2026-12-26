/**
 * Error thrown when a business rule is violated.
 * Each subclass exposes a stable `code`, independent of the message.
 */
export abstract class DomainError extends Error {
  abstract readonly code: string;

  constructor(message: string) {
    super(message);
    this.name = new.target.name;
  }
}
