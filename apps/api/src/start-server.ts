import pg from 'pg';
import { DevUsers } from './identity/infrastructure/dev-users.js';
import { DomainError } from './shared-kernel/domain-error.js';
import { migrate } from './travel-journal/infrastructure/migrate.js';

export class DevSignInInProductionError extends DomainError {
  readonly code = 'DEV_SIGN_IN_IN_PRODUCTION';
}

export class InvalidConfigError extends DomainError {
  readonly code = 'INVALID_CONFIG';
}

const DEFAULT_PORT = 3000;
const MAX_PORT = 65535;

const parsePort = (raw: string | undefined): number => {
  if (raw === undefined) return DEFAULT_PORT;
  const port = Number(raw);
  if (!/^\d+$/.test(raw) || port < 1 || port > MAX_PORT) {
    throw new InvalidConfigError('PORT must be an integer between 1 and 65535');
  }
  return port;
};

export interface RunningServer {
  close(): Promise<void>;
}

export const startServer = async (
  env: Record<string, string | undefined>,
): Promise<RunningServer> => {
  if (env.NODE_ENV === 'production') {
    throw new DevSignInInProductionError('Dev sign-in cannot run with NODE_ENV=production');
  }
  DevUsers.parse(env.DEV_USERS);
  if (!env.DATABASE_URL) throw new InvalidConfigError('DATABASE_URL is required');
  parsePort(env.PORT);
  const pool = new pg.Pool({ connectionString: env.DATABASE_URL });
  try {
    await migrate(pool);
  } catch (error) {
    await pool.end();
    throw error;
  }
  return { close: () => pool.end() };
};
