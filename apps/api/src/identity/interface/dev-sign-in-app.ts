import Fastify from 'fastify';
import type { DevUsers } from '../infrastructure/dev-users.js';

export interface DevSignInDependencies {
  readonly devUsers: DevUsers;
}

export const buildDevSignInApp = ({ devUsers }: DevSignInDependencies) => {
  const app = Fastify();

  app.post('/dev/sign-in', async (request, reply) => {
    const { username } = (request.body ?? {}) as { username?: unknown };
    if (typeof username !== 'string') return reply.status(400).send({ code: 'INVALID_REQUEST' });
    const user = devUsers.users.find((candidate) => candidate.name === username);
    if (!user) return reply.status(404).send({ code: 'UNKNOWN_USER' });
    return { token: user.token };
  });

  return app;
};
