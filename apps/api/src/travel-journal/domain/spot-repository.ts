import type { BoundingBox } from './bounding-box.js';
import type { Spot } from './spot.js';

/** Persistence of spots (port). */
export interface SpotRepository {
  save(spot: Spot): Promise<void>;
  /** A stored spot that `spot` would be a near duplicate of, if any. */
  findNearDuplicateOf(spot: Spot): Promise<Spot | null>;
  /** The owner's spots inside `area` (edges included), newest first, at most `limit`. */
  findByOwnerInArea(ownerId: string, area: BoundingBox, limit: number): Promise<Spot[]>;
}
