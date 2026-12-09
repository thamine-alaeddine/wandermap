import type { Spot } from '../domain/spot.js';
import type { SpotRepository } from '../domain/spot-repository.js';
import type { CallLog } from './call-log.js';

/** In-memory `SpotRepository`; reuses the domain's near-duplicate rule. */
export class InMemorySpotRepository implements SpotRepository {
  private readonly spots = new Map<string, Spot>();
  private saveFailure: Error | null = null;

  constructor(private readonly log?: CallLog) {}

  async save(spot: Spot): Promise<void> {
    if (this.saveFailure) throw this.saveFailure;
    this.spots.set(spot.id, spot);
    this.log?.push(`save ${spot.id}`);
  }

  async findNearDuplicateOf(spot: Spot): Promise<Spot | null> {
    return [...this.spots.values()].find((stored) => stored.isNearDuplicateOf(spot)) ?? null;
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
