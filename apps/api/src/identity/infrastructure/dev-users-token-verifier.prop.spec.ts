import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { InMemoryTokenVerifier } from '../../shared-kernel/test/in-memory-token-verifier.js';
import { DevUsers } from './dev-users.js';
import { DevUsersTokenVerifier } from './dev-users-token-verifier.js';

const devToken = fc.stringMatching(/^[A-Za-z0-9_-]{1,20}$/);

describe('DevUsersTokenVerifier (properties)', () => {
  it('AC10 — behaves like InMemoryTokenVerifier for known and unknown tokens', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.uniqueArray(fc.tuple(devToken, devToken), {
          minLength: 1,
          maxLength: 6,
          selector: ([name]) => name,
        }),
        fc.string(),
        async (candidates, other) => {
          // Given distinct users with distinct tokens
          const pairs = candidates.filter(
            ([, token], i) => candidates.findIndex(([, t]) => t === token) === i,
          );
          const sut = new DevUsersTokenVerifier(
            DevUsers.of(pairs.map(([name, token]) => ({ name, token }))),
          );
          const reference = new InMemoryTokenVerifier(
            Object.fromEntries(pairs.map(([name, token]) => [token, name])),
          );
          // When / Then every known token resolves to its user, like the reference
          for (const [name, token] of pairs) {
            expect(await sut.verify(token)).toEqual({ userId: name });
            expect(await sut.verify(token)).toEqual(await reference.verify(token));
          }
          // And any other string resolves like the reference (null)
          expect(await sut.verify(other)).toEqual(await reference.verify(other));
        },
      ),
    );
  });
});
