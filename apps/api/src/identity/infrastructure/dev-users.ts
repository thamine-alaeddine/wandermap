import { DomainError } from '../../shared-kernel/domain-error.js';

export class DevUsersEmptyError extends DomainError {
  readonly code = 'DEV_USERS_EMPTY';
}

export class DevUsersMalformedError extends DomainError {
  readonly code = 'DEV_USERS_MALFORMED';
}

export class DevUsersDuplicateTokenError extends DomainError {
  readonly code = 'DEV_USERS_DUPLICATE_TOKEN';
}

export class DevUsersDuplicateUserError extends DomainError {
  readonly code = 'DEV_USERS_DUPLICATE_USER';
}

export interface DevUser {
  readonly name: string;
  readonly token: string;
}

const isWellFormed = (value: string): boolean =>
  value !== '' && value === value.trim() && !/[=,]/.test(value);

/** Parsed `DEV_USERS` configuration: `name=token` pairs separated by commas. */
export class DevUsers {
  private constructor(readonly users: readonly DevUser[]) {}

  static of(users: readonly DevUser[]): DevUsers {
    if (users.length === 0) {
      throw new DevUsersEmptyError('DEV_USERS is empty');
    }
    for (const { name, token } of users) {
      if (!isWellFormed(name) || !isWellFormed(token)) {
        throw new DevUsersMalformedError('Malformed DEV_USERS entry: expected name=token');
      }
    }
    const seenNames = new Set<string>();
    for (const { name } of users) {
      if (seenNames.has(name)) {
        throw new DevUsersDuplicateUserError('Duplicate DEV_USERS user');
      }
      seenNames.add(name);
    }
    const seenTokens = new Set<string>();
    for (const { token } of users) {
      if (seenTokens.has(token)) {
        throw new DevUsersDuplicateTokenError('Duplicate DEV_USERS token');
      }
      seenTokens.add(token);
    }
    return new DevUsers(users);
  }

  static parse(raw: string | undefined): DevUsers {
    if (raw === undefined || raw.trim() === '') {
      throw new DevUsersEmptyError('DEV_USERS is empty');
    }
    const users = raw.split(',').map((entry) => {
      const parts = entry.split('=').map((part) => part.trim());
      const [name, token] = parts;
      if (parts.length !== 2 || !name || !token) {
        throw new DevUsersMalformedError('Malformed DEV_USERS entry: expected name=token');
      }
      return { name, token };
    });
    return DevUsers.of(users);
  }
}
