import type { AuthenticatedUser, TokenVerifier } from '../authenticated-user.js';

/**
 * In-memory `TokenVerifier`: knows a fixed table `token -> userId`.
 * Any other token is invalid (`null`). Stands in for Cognito until the
 * `identity` context provides the real adapter.
 */
export class InMemoryTokenVerifier implements TokenVerifier {
  private readonly users: ReadonlyMap<string, string>;
  private failure: Error | null = null;

  constructor(usersByToken: Readonly<Record<string, string>>) {
    this.users = new Map(Object.entries(usersByToken));
  }

  async verify(token: string): Promise<AuthenticatedUser | null> {
    if (this.failure) throw this.failure;
    const userId = this.users.get(token);
    return userId === undefined ? null : { userId };
  }

  /** Test helper: every `verify` from now on rejects with `error` (e.g. identity provider down). */
  failVerificationsWith(error: Error): void {
    this.failure = error;
  }
}
