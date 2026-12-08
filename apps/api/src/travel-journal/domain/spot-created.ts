/** Emitted when a spot is created. Carries no coordinates (location privacy). */
export interface SpotCreated {
  readonly type: 'SpotCreated';
  readonly spotId: string;
  readonly ownerId: string;
  readonly occurredAt: Date;
}
