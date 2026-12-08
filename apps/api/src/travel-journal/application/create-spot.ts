import type { Clock } from '../../shared-kernel/clock.js';
import type { IdGenerator } from '../../shared-kernel/id-generator.js';
import { DuplicateSpotError } from '../domain/duplicate-spot-error.js';
import type { EventPublisher } from '../domain/event-publisher.js';
import { Location } from '../domain/location.js';
import { Rating } from '../domain/rating.js';
import { Spot } from '../domain/spot.js';
import type { SpotRepository } from '../domain/spot-repository.js';

export interface CreateSpotInput {
  readonly ownerId: string;
  readonly name: string;
  readonly latitude: number;
  readonly longitude: number;
  readonly rating: number;
  readonly recommendation?: string | undefined;
}

export interface CreateSpotDependencies {
  readonly spots: SpotRepository;
  readonly events: EventPublisher;
  readonly ids: IdGenerator;
  readonly clock: Clock;
}

/** Command: a traveler adds a spot to their map. */
export class CreateSpot {
  constructor(private readonly deps: CreateSpotDependencies) {}

  async execute(input: CreateSpotInput): Promise<{ spotId: string }> {
    const spot = Spot.create({
      id: this.deps.ids.next(),
      ownerId: input.ownerId,
      name: input.name,
      location: Location.create(input.latitude, input.longitude),
      rating: Rating.create(input.rating),
      recommendation: input.recommendation,
      createdAt: this.deps.clock.now(),
    });

    if (await this.deps.spots.findNearDuplicateOf(spot)) {
      throw new DuplicateSpotError(
        `Owner ${spot.ownerId} already has a spot named "${spot.name.value}" nearby`,
      );
    }

    await this.deps.spots.save(spot);
    await this.deps.events.publish(spot.pendingEvents);
    return { spotId: spot.id };
  }
}
