import type { AuthenticatedUser, TokenVerifier } from '../../shared-kernel/authenticated-user.js';
import type { DevUsers } from './dev-users.js';

/** `TokenVerifier` for local development: resolves the tokens declared in `DEV_USERS`. */
export class DevUsersTokenVerifier implements TokenVerifier {
  private readonly userIdsByToken: ReadonlyMap<string, string>;

  constructor(devUsers: DevUsers) {
    this.userIdsByToken = new Map(devUsers.users.map((user) => [user.token, user.name]));
  }

  async verify(token: string): Promise<AuthenticatedUser | null> {
    const userId = this.userIdsByToken.get(token);
    return userId === undefined ? null : { userId };
  }
}
