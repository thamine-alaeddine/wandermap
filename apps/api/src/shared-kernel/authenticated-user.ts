export interface AuthenticatedUser {
  readonly userId: string;
}

/** Port: resolves a bearer token to its user; `null` means an invalid token. */
export interface TokenVerifier {
  verify(token: string): Promise<AuthenticatedUser | null>;
}
