import type { Location } from './location.js';
import type { Rating } from './rating.js';
import { Recommendation } from './recommendation.js';
import { SpotName } from './spot-name.js';

/** Emitted when a spot is created; carries no coordinates (location privacy). */
export type SpotCreated = {
  readonly type: 'SpotCreated';
  readonly spotId: string;
  readonly ownerId: string;
  readonly occurredAt: Date;
};

export type CreateSpotProps = {
  id: string;
  ownerId: string;
  name: string;
  location: Location;
  rating: Rating;
  recommendation?: string | undefined;
  createdAt: Date;
};

/** Two spots of the same owner closer than this (10 m) may be duplicates. */
const NEAR_DUPLICATE_MAX_DISTANCE_KM = 0.01;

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
    readonly createdAt: Date,
  ) {}

  static create(props: CreateSpotProps): Spot {
    const recommendation = props.recommendation?.trim();
    const spot = new Spot(
      props.id,
      props.ownerId,
      SpotName.create(props.name),
      props.location,
      props.rating,
      recommendation ? Recommendation.create(recommendation) : null,
      props.createdAt,
    );
    spot.events.push({
      type: 'SpotCreated',
      spotId: spot.id,
      ownerId: spot.ownerId,
      occurredAt: spot.createdAt,
    });
    return spot;
  }

  get pendingEvents(): readonly SpotCreated[] {
    return [...this.events];
  }

  /** Same owner, same name ignoring case and accents, less than 10 m apart. */
  isNearDuplicateOf(other: Spot): boolean {
    return (
      this.ownerId === other.ownerId &&
      this.name.matches(other.name) &&
      this.location.distanceKmTo(other.location) < NEAR_DUPLICATE_MAX_DISTANCE_KM
    );
  }
}
