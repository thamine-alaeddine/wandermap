import Fastify from 'fastify';
import type { DevUsers } from '../infrastructure/dev-users.js';

export interface DevSignInDependencies {
  readonly devUsers: DevUsers;
}

export const buildDevSignInApp = ({ devUsers }: DevSignInDependencies) => {
  const app = Fastify();

  app.post('/dev/sign-in', async (request) => {
    const { username } = request.body as { username: string };
    const user = devUsers.users.find((candidate) => candidate.name === username);
    return { token: user?.token };
  });

  return app;
};
