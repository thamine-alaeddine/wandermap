export interface DevUser {
  readonly name: string;
  readonly token: string;
}

/** Parsed `DEV_USERS` configuration: `name=token` pairs separated by commas. */
export class DevUsers {
  private constructor(readonly users: readonly DevUser[]) {}

  static parse(raw: string | undefined): DevUsers {
    const users = (raw ?? '').split(',').map((entry) => {
      const [name = '', token = ''] = entry.split('=');
      return { name: name.trim(), token: token.trim() };
    });
    return new DevUsers(users);
  }
}
