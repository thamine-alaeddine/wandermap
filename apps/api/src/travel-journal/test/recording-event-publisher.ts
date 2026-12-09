import type { EventPublisher } from '../domain/event-publisher.js';
import type { SpotCreated } from '../domain/spot-created.js';
import type { CallLog } from './call-log.js';

/** In-memory `EventPublisher` that keeps every published event. */
export class RecordingEventPublisher implements EventPublisher {
  readonly published: SpotCreated[] = [];

  constructor(private readonly log?: CallLog) {}

  async publish(events: readonly SpotCreated[]): Promise<void> {
    for (const event of events) {
      this.published.push(event);
      this.log?.push(`publish ${event.type} ${event.spotId}`);
    }
  }
}
