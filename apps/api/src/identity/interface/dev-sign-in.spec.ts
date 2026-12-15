import type { FastifyBaseLogger } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import { DevUsers } from '../infrastructure/dev-users.js';
import { DevUsersTokenVerifier } from '../infrastructure/dev-users-token-verifier.js';
import { buildDevSignInApp } from './dev-sign-in-app.js';

const apps: { close(): Promise<unknown> }[] = [];

afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
});

const devUsers = DevUsers.parse('alice=tokA,bob=tokB');

const setUp = () => {
  const app = buildDevSignInApp({ devUsers });
  apps.push(app);
  const signIn = (payload: unknown, headers: Record<string, string> = {}) =>
    app.inject({
      method: 'POST',
      url: '/dev/sign-in',
      payload: JSON.stringify(payload),
      headers: { 'content-type': 'application/json', ...headers },
    });
  const raw = (payload: string, contentType: string) =>
    app.inject({
      method: 'POST',
      url: '/dev/sign-in',
      payload,
      headers: { 'content-type': contentType },
    });
  return { signIn, raw };
};

describe('POST /dev/sign-in', () => {
  it('AC1 — answers 200 with only alice’s token', async () => {
    // Given alice and bob declared
    const { signIn } = setUp();
    // When
    const response = await signIn({ username: 'alice' });
    // Then
    expect(response.statusCode).toBe(200);
    expect(response.json()).toStrictEqual({ token: 'tokA' });
  });

  it('AC3 — answers 404 UNKNOWN_USER for an undeclared username', async () => {
    // Given alice and bob declared
    const { signIn } = setUp();
    // When
    const response = await signIn({ username: 'carol' });
    // Then
    expect(response.statusCode).toBe(404);
    expect(response.json()).toStrictEqual({ code: 'UNKNOWN_USER' });
  });

  it('AC2 — answers bob’s token, different from alice’s', async () => {
    // Given alice and bob declared
    const { signIn } = setUp();
    // When
    const response = await signIn({ username: 'bob' });
    // Then
    expect(response.statusCode).toBe(200);
    expect(response.json()).toStrictEqual({ token: 'tokB' });
  });

  it.each(['Alice', ' alice ', 'ALICE'])(
    'AC4 — answers 404 for %j (exact match only)',
    async (username) => {
      // Given alice and bob declared
      const { signIn } = setUp();
      // When
      const response = await signIn({ username });
      // Then
      expect(response.statusCode).toBe(404);
      expect(response.json()).toStrictEqual({ code: 'UNKNOWN_USER' });
    },
  );

  it('AC5 — answers 404 UNKNOWN_USER for an empty username', async () => {
    // Given alice and bob declared
    const { signIn } = setUp();
    // When
    const response = await signIn({ username: '' });
    // Then
    expect(response.statusCode).toBe(404);
    expect(response.json()).toStrictEqual({ code: 'UNKNOWN_USER' });
  });

  it.each([
    ['missing username', {}],
    ['number', { username: 1 }],
    ['null', { username: null }],
    ['array', { username: ['alice'] }],
    ['null body', null],
  ])('AC6 — answers 400 INVALID_REQUEST for %s', async (_label, payload) => {
    // Given alice and bob declared
    const { signIn } = setUp();
    // When
    const response = await signIn(payload);
    // Then
    expect(response.statusCode).toBe(400);
    expect(response.json()).toStrictEqual({ code: 'INVALID_REQUEST' });
  });

  it('AC6 — answers 400 INVALID_REQUEST for a non-JSON body', async () => {
    // Given a JSON content type with a malformed body
    const { raw } = setUp();
    // When
    const response = await raw('{not json', 'application/json');
    // Then
    expect(response.statusCode).toBe(400);
    expect(response.json()).toStrictEqual({ code: 'INVALID_REQUEST' });
  });

  it('AC7 — answers 415 UNSUPPORTED_MEDIA_TYPE for a non-JSON content type', async () => {
    // Given alice and bob declared
    const { raw } = setUp();
    // When
    const response = await raw('username=alice', 'text/plain');
    // Then
    expect(response.statusCode).toBe(415);
    expect(response.json()).toStrictEqual({ code: 'UNSUPPORTED_MEDIA_TYPE' });
  });

  it('AC6 — answers 413 PAYLOAD_TOO_LARGE for a body over 1 MiB', async () => {
    // Given a JSON body larger than Fastify's default body limit
    const { signIn } = setUp();
    // When
    const response = await signIn({ username: 'a'.repeat(1024 * 1024 + 1) });
    // Then
    expect(response.statusCode).toBe(413);
    expect(response.json()).toStrictEqual({ code: 'PAYLOAD_TOO_LARGE' });
  });

  it('AC6 — logs an unexpected error server-side without returning it', async () => {
    // Given a logger that records its error entries and users that fail to load
    const logged: unknown[] = [];
    const logger: FastifyBaseLogger = {
      level: 'info',
      silent: () => {},
      info: () => {},
      debug: () => {},
      trace: () => {},
      warn: () => {},
      fatal: () => {},
      error: (...entry: unknown[]) => {
        logged.push(entry);
      },
      child: () => logger,
    };
    const failingUsers = {
      get users(): never {
        throw new Error('boom');
      },
    } as unknown as DevUsers;
    const app = buildDevSignInApp({ devUsers: failingUsers, logger });
    apps.push(app);
    // When
    const response = await app.inject({
      method: 'POST',
      url: '/dev/sign-in',
      payload: JSON.stringify({ username: 'alice' }),
      headers: { 'content-type': 'application/json' },
    });
    // Then
    expect(response.statusCode).toBe(500);
    expect(response.json()).toStrictEqual({ code: 'INTERNAL_ERROR' });
    expect(logged).toHaveLength(1);
  });

  it.each([
    ['200', { username: 'alice' }, 'application/json'],
    ['404', { username: 'carol' }, 'application/json'],
    ['400', {}, 'application/json'],
    ['415', 'x', 'text/plain'],
  ])('AC10 — carries Cache-Control: no-store on a %s', async (_status, payload, contentType) => {
    // Given alice and bob declared
    const { raw } = setUp();
    // When
    const response = await raw(JSON.stringify(payload), contentType);
    // Then
    expect(response.headers['cache-control']).toBe('no-store');
  });

  it('AC8 — answers 200 without an Authorization header', async () => {
    // Given no Authorization header
    const { signIn } = setUp();
    // When
    const response = await signIn({ username: 'alice' });
    // Then
    expect(response.headers.authorization).toBeUndefined();
    expect(response.statusCode).toBe(200);
  });

  it('AC9 — the returned token resolves to the user with the token verifier', async () => {
    // Given a token obtained by signing in as alice
    const { signIn } = setUp();
    const { token } = (await signIn({ username: 'alice' })).json();
    // When verified by the verifier built from the same users
    const user = await new DevUsersTokenVerifier(devUsers).verify(token);
    // Then
    expect(user).toStrictEqual({ userId: 'alice' });
  });
});
