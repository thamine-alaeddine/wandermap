import { PostgreSqlContainer } from '@testcontainers/postgresql';
import pg from 'pg';

/** Pinned PostgreSQL and PostGIS versions; the official postgis image has no arm64 build, this one has. */
const POSTGIS_IMAGE = 'imresamu/postgis:17-3.5-bookworm';

export interface PostgisTestServer {
  /** A new database created from `template0`: no table, no extension. */
  emptyDatabase(name: string): Promise<pg.Pool>;
  stop(): Promise<void>;
}

/** Starts a throwaway PostGIS server in Docker (Testcontainers). */
export const startPostgisTestServer = async (): Promise<PostgisTestServer> => {
  const container = await new PostgreSqlContainer(POSTGIS_IMAGE).start();
  const admin = new pg.Pool({ connectionString: container.getConnectionUri() });
  const pools: pg.Pool[] = [admin];

  return {
    async emptyDatabase(name) {
      await admin.query(`CREATE DATABASE ${pg.escapeIdentifier(name)} TEMPLATE template0`);
      const url = new URL(container.getConnectionUri());
      url.pathname = `/${name}`;
      const pool = new pg.Pool({ connectionString: url.toString() });
      pools.push(pool);
      return pool;
    },
    async stop() {
      await Promise.all(pools.map((pool) => pool.end()));
      await container.stop();
    },
  };
};
