import type { SpotCreated } from './spot-created.js';

/** Publication of travel-journal domain events (port). */
export interface EventPublisher {
  publish(events: readonly SpotCreated[]): Promise<void>;
}
