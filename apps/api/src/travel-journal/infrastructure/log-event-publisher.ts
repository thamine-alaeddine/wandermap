import type { EventPublisher } from '../domain/event-publisher.js';
import type { SpotCreated } from '../domain/spot-created.js';

export interface EventLogger {
  info(entry: object, message: string): void;
}

/** `EventPublisher` that writes each event to the log (no event bus yet). */
export class LogEventPublisher implements EventPublisher {
  constructor(private readonly logger: EventLogger) {}

  async publish(events: readonly SpotCreated[]): Promise<void> {
    for (const event of events) {
      this.logger.info(
        {
          type: event.type,
          spotId: event.spotId,
          ownerId: event.ownerId,
          occurredAt: event.occurredAt.toISOString(),
        },
        event.type,
      );
    }
  }
}
