import type { BoundingBox } from '../domain/bounding-box.js';
import type { Spot } from '../domain/spot.js';
import type { SpotRepository } from '../domain/spot-repository.js';
import type { CallLog } from './call-log.js';

/** In-memory `SpotRepository`; reuses the domain's near-duplicate and area rules. */
export class InMemorySpotRepository implements SpotRepository {
  private readonly spots = new Map<string, Spot>();
  private saveFailure: Error | null = null;

  constructor(private readonly log?: CallLog) {}

  async save(spot: Spot): Promise<void> {
    if (this.saveFailure) throw this.saveFailure;
    const stored = this.spots.get(spot.id);
    if (stored && stored.ownerId !== spot.ownerId) return;
    this.spots.set(spot.id, spot);
    this.log?.push(`save ${spot.id}`);
  }

  async findNearDuplicateOf(spot: Spot): Promise<Spot | null> {
    return [...this.spots.values()].find((stored) => stored.isNearDuplicateOf(spot)) ?? null;
  }

  /** The owner's spots inside `area`, newest first (ties by id), at most `limit`. */
  async findByOwnerInArea(ownerId: string, area: BoundingBox, limit: number): Promise<Spot[]> {
    return [...this.spots.values()]
      .filter((spot) => spot.ownerId === ownerId && area.contains(spot.location))
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || a.id.localeCompare(b.id))
      .slice(0, limit);
  }

  /** Test helper: every `save` from now on rejects with `error`. */
  failSavesWith(error: Error): void {
    this.saveFailure = error;
  }

  /** Test helper: stored spots, in insertion order. */
  all(): Spot[] {
    return [...this.spots.values()];
  }
}
