import type pg from 'pg';

const CREATE_SPOT_TABLE = `
  CREATE EXTENSION IF NOT EXISTS postgis;
  CREATE TABLE IF NOT EXISTS spot (
    id text PRIMARY KEY,
    owner_id text NOT NULL,
    name text NOT NULL,
    location geography(Point, 4326) NOT NULL,
    rating smallint NOT NULL,
    recommendation text,
    created_at timestamptz NOT NULL
  );
  CREATE INDEX IF NOT EXISTS spot_location_gist ON spot USING gist (location);
  CREATE INDEX IF NOT EXISTS spot_owner_created_at ON spot (owner_id, created_at DESC);
`;

export const migrate = async (pool: pg.Pool): Promise<void> => {
  await pool.query(CREATE_SPOT_TABLE);
};
