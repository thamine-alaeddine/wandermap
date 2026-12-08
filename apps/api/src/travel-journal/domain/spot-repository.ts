import type { Spot } from './spot.js';

/** Persistence of spots (port). */
export interface SpotRepository {
  save(spot: Spot): Promise<void>;
  /** A stored spot that `spot` would be a near duplicate of, if any. */
  findNearDuplicateOf(spot: Spot): Promise<Spot | null>;
}
