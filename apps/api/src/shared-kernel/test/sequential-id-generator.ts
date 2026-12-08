import type { IdGenerator } from '../id-generator.js';

/** Predictable ids: `<prefix>-1`, `<prefix>-2`… */
export class SequentialIdGenerator implements IdGenerator {
  private count = 0;

  constructor(private readonly prefix: string) {}

  next(): string {
    this.count += 1;
    return `${this.prefix}-${this.count}`;
  }
}
