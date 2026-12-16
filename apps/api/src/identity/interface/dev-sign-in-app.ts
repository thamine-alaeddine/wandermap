import Fastify, { type FastifyBaseLogger, type FastifyError } from 'fastify';
import type { DevUsers } from '../infrastructure/dev-users.js';

export interface DevSignInDependencies {
  readonly devUsers: DevUsers;
  readonly logger?: FastifyBaseLogger;
}

export const buildDevSignInApp = ({ devUsers, logger }: DevSignInDependencies) => {
  const app = Fastify(logger ? { loggerInstance: logger } : {});
  app.removeContentTypeParser('text/plain');

  app.addHook('onRequest', async (_request, reply) => {
    reply.header('cache-control', 'no-store');
  });

  app.setErrorHandler((error: FastifyError, request, reply) => {
    if (error.statusCode === 400) return reply.status(400).send({ code: 'INVALID_REQUEST' });
    if (error.statusCode === 415) {
      return reply.status(415).send({ code: 'UNSUPPORTED_MEDIA_TYPE' });
    }
    if (error.statusCode === 413) {
      return reply.status(413).send({ code: 'PAYLOAD_TOO_LARGE' });
    }
    request.log.error(error);
    return reply.status(500).send({ code: 'INTERNAL_ERROR' });
  });

  app.post('/dev/sign-in', async (request, reply) => {
    const { username } = (request.body ?? {}) as { username?: unknown };
    if (typeof username !== 'string') return reply.status(400).send({ code: 'INVALID_REQUEST' });
    const user = devUsers.users.find((candidate) => candidate.name === username);
    if (!user) return reply.status(404).send({ code: 'UNKNOWN_USER' });
    return { token: user.token };
  });

  return app;
};
