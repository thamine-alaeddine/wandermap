import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import type { Writable } from 'node:stream';
import Fastify from 'fastify';
import pg from 'pg';
import { DevUsers } from './identity/infrastructure/dev-users.js';
import { DevUsersTokenVerifier } from './identity/infrastructure/dev-users-token-verifier.js';
import { registerDevSignIn } from './identity/interface/dev-sign-in-app.js';
import { DomainError } from './shared-kernel/domain-error.js';
import { CreateSpot } from './travel-journal/application/create-spot.js';
import { ListMySpotsInArea } from './travel-journal/application/list-my-spots-in-area.js';
import { LogEventPublisher } from './travel-journal/infrastructure/log-event-publisher.js';
import { migrate } from './travel-journal/infrastructure/migrate.js';
import { PostgisSpotRepository } from './travel-journal/infrastructure/postgis-spot-repository.js';
import { buildTravelJournalHttpApp } from './travel-journal/interface/http-app.js';

export class DevSignInInProductionError extends DomainError {
  readonly code = 'DEV_SIGN_IN_IN_PRODUCTION';
}

export class InvalidConfigError extends DomainError {
  readonly code = 'INVALID_CONFIG';
}

const LOOPBACK = '127.0.0.1';
const DEFAULT_PORT = 3000;
const MAX_PORT = 65535;

export const parsePort = (raw: string | undefined): number => {
  if (raw === undefined) return DEFAULT_PORT;
  const port = Number(raw);
  if (!/^\d+$/.test(raw) || port < 1 || port > MAX_PORT) {
    throw new InvalidConfigError('PORT must be an integer between 1 and 65535');
  }
  return port;
};

export interface RunningServer {
  /** Base URL of the listening server, e.g. `http://127.0.0.1:3000`. */
  readonly url: string;
  readonly address: { readonly address: string; readonly port: number };
  close(): Promise<void>;
}

export interface StartServerOptions {
  /** Where the logs go (default: standard output). */
  readonly logStream?: Writable;
}

/**
 * Logger that records a request as method and path only: the query string can carry coordinates.
 * pino is only a transitive dependency, so the logger is taken from a Fastify instance
 * (never listening, nothing to close).
 */
const createRedactingLogger = (stream: Writable | undefined) =>
  Fastify({
    logger: {
      ...(stream ? { stream } : {}),
      serializers: {
        req: (request: { method: string; url: string }) => ({
          method: request.method,
          url: request.url.split('?')[0] as string,
        }),
      },
    },
  }).log;

export const startServer = async (
  env: Record<string, string | undefined>,
  options: StartServerOptions = {},
): Promise<RunningServer> => {
  if (env.NODE_ENV === 'production') {
    throw new DevSignInInProductionError('Dev sign-in cannot run with NODE_ENV=production');
  }
  const devUsers = DevUsers.parse(env.DEV_USERS);
  if (!env.DATABASE_URL) throw new InvalidConfigError('DATABASE_URL is required');
  const port = parsePort(env.PORT);
  const logger = createRedactingLogger(options.logStream);
  const pool = new pg.Pool({ connectionString: env.DATABASE_URL });
  pool.on('error', (error) => logger.error({ err: error }, 'idle PostgreSQL client error'));
  try {
    await migrate(pool);
  } catch (error) {
    await pool.end();
    throw error;
  }
  const spots = new PostgisSpotRepository(pool);
  const app = buildTravelJournalHttpApp({
    createSpot: new CreateSpot({
      spots,
      events: new LogEventPublisher(logger),
      ids: { next: () => randomUUID() },
      clock: { now: () => new Date() },
    }),
    listMySpotsInArea: new ListMySpotsInArea({ spots }),
    tokens: new DevUsersTokenVerifier(devUsers),
    logger,
    publicRoutes: (app) => registerDevSignIn(app, devUsers),
  });
  try {
    await app.listen({ host: LOOPBACK, port });
  } catch (error) {
    await pool.end();
    throw error;
  }
  const bound = app.server.address() as AddressInfo;
  return {
    address: { address: bound.address, port: bound.port },
    url: `http://${bound.address}:${bound.port}`,
    close: async () => {
      await app.close();
      await pool.end();
    },
  };
};
