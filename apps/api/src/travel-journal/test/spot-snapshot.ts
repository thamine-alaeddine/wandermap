import type { Spot } from '../domain/spot.js';

/** Every observable field of a spot as plain data, to compare a saved spot with the one read back. */
export interface SpotSnapshot {
  id: string;
  ownerId: string;
  name: string;
  latitude: number;
  longitude: number;
  rating: number;
  recommendation: string | null;
  createdAt: string;
}

export const snapshotOf = (spot: Spot): SpotSnapshot => ({
  id: spot.id,
  ownerId: spot.ownerId,
  name: spot.name.value,
  latitude: spot.location.latitude,
  longitude: spot.location.longitude,
  rating: spot.rating.value,
  recommendation: spot.recommendation?.value ?? null,
  createdAt: spot.createdAt.toISOString(),
});
