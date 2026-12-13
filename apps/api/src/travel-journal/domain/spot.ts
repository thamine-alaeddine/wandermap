import type { Location } from './location.js';
import type { Rating } from './rating.js';
import { Recommendation } from './recommendation.js';
import type { SpotCreated } from './spot-created.js';
import { SpotName } from './spot-name.js';

/** Two spots of the same owner closer than this, with the same normalized name, are near duplicates. */
export const NEAR_DUPLICATE_DISTANCE_M = 10;

export interface CreateSpotProps {
  readonly id: string;
  readonly ownerId: string;
  readonly name: string;
  readonly location: Location;
  readonly rating: Rating;
  readonly recommendation?: string | undefined;
  readonly createdAt: Date;
}

/** A place visited by a traveler. Aggregate root of the travel journal. */
export class Spot {
  private readonly events: SpotCreated[] = [];

  private constructor(
    readonly id: string,
    readonly ownerId: string,
    readonly name: SpotName,
    readonly location: Location,
    readonly rating: Rating,
    readonly recommendation: Recommendation | null,
    private readonly createdAtMs: number,
  ) {}

  static create(props: CreateSpotProps): Spot {
    const spot = Spot.build(props);
    spot.events.push({
      type: 'SpotCreated',
      spotId: spot.id,
      ownerId: spot.ownerId,
      occurredAt: spot.createdAt,
    });
    return spot;
  }

  /** Rebuilds a spot that already exists in storage: its creation event was published long ago. */
  static reconstitute(props: CreateSpotProps): Spot {
    return Spot.build(props);
  }

  private static build(props: CreateSpotProps): Spot {
    const recommendation = props.recommendation?.trim()
      ? Recommendation.create(props.recommendation)
      : null;
    return new Spot(
      props.id,
      props.ownerId,
      SpotName.create(props.name),
      props.location,
      props.rating,
      recommendation,
      props.createdAt.getTime(),
    );
  }

  /** A fresh copy on every read, so callers cannot mutate the spot. */
  get createdAt(): Date {
    return new Date(this.createdAtMs);
  }

  get pendingEvents(): readonly SpotCreated[] {
    return [...this.events];
  }

  /**
   * Same owner, same name ignoring case and accents, less than 10 m apart.
   * Takes the shorter of both directions: the floating-point distance is not
   * exactly symmetric, and the answer must not depend on the order (AC11).
   */
  isNearDuplicateOf(other: Spot): boolean {
    return (
      this.ownerId === other.ownerId &&
      this.name.normalized === other.name.normalized &&
      Math.min(
        this.location.distanceKmTo(other.location),
        other.location.distanceKmTo(this.location),
      ) *
        1000 <
        NEAR_DUPLICATE_DISTANCE_M
    );
  }
}
