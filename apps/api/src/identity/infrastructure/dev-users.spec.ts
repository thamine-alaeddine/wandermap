import { describe, expect, it } from 'vitest';
import { DomainError } from '../../shared-kernel/domain-error.js';
import {
  DevUsers,
  DevUsersDuplicateTokenError,
  DevUsersDuplicateUserError,
  DevUsersEmptyError,
  DevUsersMalformedError,
} from './dev-users.js';

const ALICE_AND_BOB = [
  { name: 'alice', token: 'tokA' },
  { name: 'bob', token: 'tokB' },
];

describe('DevUsers.of', () => {
  it('AC3 — rejects an empty list of users', () => {
    // Given no users
    // When building
    const build = () => DevUsers.of([]);
    // Then
    expect(build).toThrow(DevUsersEmptyError);
    expect(build).toThrow(expect.objectContaining({ code: 'DEV_USERS_EMPTY' }));
  });

  it.each([
    { name: '', token: 'tok' },
    { name: 'alice', token: '' },
    { name: ' alice', token: 'tok' },
    { name: 'alice', token: 'tok ' },
    { name: 'a=b', token: 'tok' },
    { name: 'alice', token: 'a,b' },
    { name: 'alice', token: 'a=b' },
  ])('AC4 — rejects a malformed user (%j)', (user) => {
    // Given a user with an empty, untrimmed or separator-containing field
    // When building
    const build = () => DevUsers.of([user]);
    // Then
    expect(build).toThrow(DevUsersMalformedError);
    expect(build).toThrow(expect.objectContaining({ code: 'DEV_USERS_MALFORMED' }));
  });
});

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

  it.each([undefined, '', '   '])('AC3 — rejects an empty configuration (%j)', (raw) => {
    // Given an undefined, empty or blank DEV_USERS
    // When parsing
    const parse = () => DevUsers.parse(raw);
    // Then
    expect(parse).toThrow(DevUsersEmptyError);
    expect(parse).toThrow(expect.objectContaining({ code: 'DEV_USERS_EMPTY' }));
  });

  it.each(['alice', 'alice=tokA,bob', '=tokA', 'alice=', 'alice=a=b', 'alice=tokA,,bob=tokB'])(
    'AC4 — rejects a malformed entry (%j)',
    (raw) => {
      // Given a DEV_USERS with a malformed entry
      // When parsing
      const parse = () => DevUsers.parse(raw);
      // Then
      expect(parse).toThrow(DevUsersMalformedError);
      expect(parse).toThrow(expect.objectContaining({ code: 'DEV_USERS_MALFORMED' }));
    },
  );

  it('AC5 — rejects the same token for two users', () => {
    // Given
    const raw = 'alice=t,bob=t';
    // When
    const parse = () => DevUsers.parse(raw);
    // Then
    expect(parse).toThrow(DevUsersDuplicateTokenError);
    expect(parse).toThrow(expect.objectContaining({ code: 'DEV_USERS_DUPLICATE_TOKEN' }));
  });

  it('AC6 — rejects the same user twice', () => {
    // Given
    const raw = 'alice=t1,alice=t2';
    // When
    const parse = () => DevUsers.parse(raw);
    // Then
    expect(parse).toThrow(DevUsersDuplicateUserError);
    expect(parse).toThrow(expect.objectContaining({ code: 'DEV_USERS_DUPLICATE_USER' }));
  });

  it.each([
    'alice=SECRET1,bob=SECRET1',
    'alice=SECRET1,alice=SECRET2',
    'alice=SECRET1=SECRET2',
    'alice=SECRET1,bob',
  ])('AC9 — never leaks a token in the error message (%j)', (raw) => {
    // Given a configuration that fails to parse
    // When parsing
    const parse = () => DevUsers.parse(raw);
    // Then
    expect(parse).toThrow(DomainError);
    expect(parse).not.toThrow(/SECRET/);
  });
});
