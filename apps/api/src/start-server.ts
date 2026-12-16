import { DevUsers } from './identity/infrastructure/dev-users.js';
import { DomainError } from './shared-kernel/domain-error.js';

export class DevSignInInProductionError extends DomainError {
  readonly code = 'DEV_SIGN_IN_IN_PRODUCTION';
}

export const startServer = async (env: Record<string, string | undefined>): Promise<never> => {
  if (env.NODE_ENV === 'production') {
    throw new DevSignInInProductionError('Dev sign-in cannot run with NODE_ENV=production');
  }
  DevUsers.parse(env.DEV_USERS);
  throw new Error('not implemented');
};
