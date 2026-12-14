import { describe, expect, it } from 'vitest';
import { DevUsers } from './dev-users.js';

const ALICE_AND_BOB = [
  { name: 'alice', token: 'tokA' },
  { name: 'bob', token: 'tokB' },
];

describe('DevUsers.parse', () => {
  it('AC1 — parses two users with their tokens', () => {
    // Given
    const raw = 'alice=tokA,bob=tokB';
    // When
    const devUsers = DevUsers.parse(raw);
    // Then
    expect(devUsers.users).toEqual(ALICE_AND_BOB);
  });

  it('AC2 — trims names and tokens', () => {
    // Given
    const raw = ' alice = tokA , bob=tokB ';
    // When
    const devUsers = DevUsers.parse(raw);
    // Then
    expect(devUsers.users).toEqual(ALICE_AND_BOB);
  });
});
