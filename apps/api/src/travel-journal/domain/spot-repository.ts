import type { BoundingBox } from './bounding-box.js';
import type { Spot } from './spot.js';

/** Persistence of spots (port). */
export interface SpotRepository {
  save(spot: Spot): Promise<void>;
  /** A stored spot that `spot` would be a near duplicate of, if any. */
  findNearDuplicateOf(spot: Spot): Promise<Spot | null>;
  /** The owner's spots inside `area` (edges included), newest first, at most `limit`. */
  findByOwnerInArea(ownerId: string, area: BoundingBox, limit: number): Promise<Spot[]>;
  /**
   * A stored spot that `spot` would be a near duplicate of, if any.
   *
   * The rule lives in the domain: implementations must decide with
   * `stored.isNearDuplicateOf(spot)` and must not re-implement it (name
   * normalization, distance). A database may only pre-filter candidates
   * (same owner, within `NEAR_DUPLICATE_DISTANCE_M` plus a safety margin,
   * using a spatial index) before that domain check.
   */
  findNearDuplicateOf(spot: Spot): Promise<Spot | null>;
}
