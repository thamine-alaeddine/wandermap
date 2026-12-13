import type pg from 'pg';
import type { BoundingBox } from '../domain/bounding-box.js';
import type { Spot } from '../domain/spot.js';
import type { SpotRepository } from '../domain/spot-repository.js';
import { fromRow, type SpotRow, toRow } from './spot-row-mapper.js';

const INSERT_SPOT = `
  INSERT INTO spot (id, owner_id, name, location, rating, recommendation, created_at)
  VALUES ($1, $2, $3, ST_SetSRID(ST_MakePoint($5, $4), 4326)::geography, $6, $7, $8)
`;

const SELECT_SPOTS = `
  SELECT id, owner_id, name, ST_Y(location::geometry) AS latitude,
         ST_X(location::geometry) AS longitude, rating, recommendation, created_at
  FROM spot
`;

export class PostgisSpotRepository implements SpotRepository {
  constructor(private readonly pool: pg.Pool) {}

  async save(spot: Spot): Promise<void> {
    const row = toRow(spot);
    await this.pool.query(INSERT_SPOT, [
      row.id,
      row.owner_id,
      row.name,
      row.latitude,
      row.longitude,
      row.rating,
      row.recommendation,
      row.created_at,
    ]);
  }

  async findByOwnerInArea(ownerId: string, area: BoundingBox, limit: number): Promise<Spot[]> {
    const { rows } = await this.pool.query<SpotRow>(
      `${SELECT_SPOTS}
       WHERE owner_id = $1
         AND ST_Y(location::geometry) BETWEEN $3 AND $4
         AND (
           ($5::float8 <= $6::float8 AND ST_X(location::geometry) BETWEEN $5 AND $6)
           OR ($5::float8 > $6::float8 AND (ST_X(location::geometry) >= $5 OR ST_X(location::geometry) <= $6))
         )
       ORDER BY created_at DESC LIMIT $2`,
      [ownerId, limit, area.south, area.north, area.west, area.east],
    );
    return rows.map(fromRow);
  }

  async findNearDuplicateOf(_spot: Spot): Promise<Spot | null> {
    return null;
  }
}
