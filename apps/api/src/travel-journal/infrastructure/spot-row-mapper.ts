import { Location } from '../domain/location.js';
import { Rating } from '../domain/rating.js';
import { Spot } from '../domain/spot.js';

export interface SpotRow {
  id: string;
  owner_id: string;
  name: string;
  latitude: number;
  longitude: number;
  rating: number;
  recommendation: string | null;
  created_at: Date;
}

export const toRow = (spot: Spot): SpotRow => ({
  id: spot.id,
  owner_id: spot.ownerId,
  name: spot.name.value,
  latitude: spot.location.latitude,
  longitude: spot.location.longitude,
  rating: spot.rating.value,
  recommendation: spot.recommendation?.value ?? null,
  created_at: spot.createdAt,
});

export const fromRow = (row: SpotRow): Spot =>
  Spot.reconstitute({
    id: row.id,
    ownerId: row.owner_id,
    name: row.name,
    location: Location.create(row.latitude, row.longitude),
    rating: Rating.create(row.rating),
    recommendation: row.recommendation ?? undefined,
    createdAt: row.created_at,
  });
