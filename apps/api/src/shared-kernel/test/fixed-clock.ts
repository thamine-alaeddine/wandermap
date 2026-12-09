import type { Clock } from '../clock.js';

/** Clock frozen on one instant: no real time in tests. */
export class FixedClock implements Clock {
  constructor(private readonly instant: Date) {}

  now(): Date {
    return new Date(this.instant.getTime());
  }
}
