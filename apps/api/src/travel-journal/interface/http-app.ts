import Fastify, { type FastifyBaseLogger, type FastifyError, type FastifyInstance } from 'fastify';
import type { AuthenticatedUser, TokenVerifier } from '../../shared-kernel/authenticated-user.js';
import { DomainError } from '../../shared-kernel/domain-error.js';
import type { CreateSpot, CreateSpotInput } from '../application/create-spot.js';
import type { ListMySpotsInArea } from '../application/list-my-spots-in-area.js';
import { DuplicateSpotError } from '../domain/duplicate-spot-error.js';

declare module 'fastify' {
  interface FastifyRequest {
    user: AuthenticatedUser;
  }
}

export interface TravelJournalHttpDependencies {
  readonly createSpot: CreateSpot;
  readonly listMySpotsInArea: ListMySpotsInArea;
  readonly tokens: TokenVerifier;
  readonly logger?: FastifyBaseLogger;
  /** Routes served without authentication, registered before the `/me` routes. */
  readonly publicRoutes?: (app: FastifyInstance) => void;
}

export const buildTravelJournalHttpApp = ({
  createSpot,
  listMySpotsInArea,
  tokens,
  logger,
  publicRoutes,
}: TravelJournalHttpDependencies) => {
  const app = Fastify(logger ? { loggerInstance: logger } : {});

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

  app.decorateRequest('user');

  publicRoutes?.(app);

  app.register(async (authed) => {
    authed.addHook('onRequest', async (request, reply) => {
      const header = request.headers.authorization ?? '';
      const user = header.startsWith('Bearer ') ? await tokens.verify(header.slice(7)) : null;
      if (!user) return reply.status(401).send({ code: 'UNAUTHORIZED' });
      request.user = user;
    });

    authed.post('/me/spots', async (request, reply) => {
      const { user } = request;
      const body = (request.body ?? {}) as Omit<CreateSpotInput, 'ownerId'>;
      if (
        typeof body.name !== 'string' ||
        typeof body.latitude !== 'number' ||
        typeof body.longitude !== 'number' ||
        typeof body.rating !== 'number' ||
        (body.recommendation !== undefined && typeof body.recommendation !== 'string')
      ) {
        return reply.status(400).send({ code: 'INVALID_REQUEST' });
      }
      try {
        const { spotId } = await createSpot.execute({ ...body, ownerId: user.userId });
        return reply.status(201).send({ id: spotId });
      } catch (error) {
        if (error instanceof DomainError) {
          const status = error instanceof DuplicateSpotError ? 409 : 400;
          return reply.status(status).send({ code: error.code });
        }
        throw error;
      }
    });

    authed.get('/me/spots', async (request, reply) => {
      const { bbox } = request.query as { bbox?: string };
      if (typeof bbox !== 'string') return reply.status(400).send({ code: 'INVALID_REQUEST' });
      const parts = bbox.split(',');
      const values = parts.map(Number);
      if (
        values.length !== 4 ||
        !values.every(Number.isFinite) ||
        parts.some((part) => part.trim() === '')
      )
        return reply.status(400).send({ code: 'INVALID_REQUEST' });
      const [south, west, north, east] = values as [number, number, number, number];
      try {
        const spots = await listMySpotsInArea.execute({
          ownerId: request.user.userId,
          south,
          west,
          north,
          east,
        });
        return spots.map((spot) => ({
          id: spot.id,
          name: spot.name.value,
          latitude: spot.location.latitude,
          longitude: spot.location.longitude,
          rating: spot.rating.value,
          recommendation: spot.recommendation?.value ?? null,
          createdAt: spot.createdAt.toISOString(),
        }));
      } catch (error) {
        if (error instanceof DomainError) return reply.status(400).send({ code: error.code });
        throw error;
      }
    });
  });

  return app;
};
