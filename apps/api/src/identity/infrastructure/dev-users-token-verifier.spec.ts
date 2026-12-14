import { describe, expect, it } from 'vitest';
import { DevUsers } from './dev-users.js';
import { DevUsersTokenVerifier } from './dev-users-token-verifier.js';

const verifier = () => new DevUsersTokenVerifier(DevUsers.parse('alice=tokA,bob=tokB'));

describe('DevUsersTokenVerifier', () => {
  it('AC7 — resolves each known token to its user', async () => {
    // Given the verifier built from alice=tokA,bob=tokB
    const sut = verifier();
    // When / Then
    expect(await sut.verify('tokA')).toEqual({ userId: 'alice' });
    expect(await sut.verify('tokB')).toEqual({ userId: 'bob' });
  });

  it.each(['unknown', '', 'TOKA'])(
    'AC8 — resolves null for an invalid token (%j)',
    async (token) => {
      // Given the verifier built from alice=tokA,bob=tokB
      const sut = verifier();
      // When
      const result = await sut.verify(token);
      // Then
      expect(result).toBeNull();
    },
  );
});
