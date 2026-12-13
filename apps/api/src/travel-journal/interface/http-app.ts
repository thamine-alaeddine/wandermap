import Fastify from 'fastify';
import type { TokenVerifier } from '../../shared-kernel/authenticated-user.js';
import type { CreateSpot, CreateSpotInput } from '../application/create-spot.js';

export interface TravelJournalHttpDependencies {
  readonly createSpot: CreateSpot;
  readonly tokens: TokenVerifier;
}

export const buildTravelJournalHttpApp = ({
  createSpot,
  tokens,
}: TravelJournalHttpDependencies) => {
  const app = Fastify();

  app.post('/me/spots', async (request, reply) => {
    const token = (request.headers.authorization ?? '').replace('Bearer ', '');
    const user = await tokens.verify(token);
    const body = request.body as Omit<CreateSpotInput, 'ownerId'>;
    const { spotId } = await createSpot.execute({ ...body, ownerId: user?.userId ?? '' });
    return reply.status(201).send({ id: spotId });
  });

  return app;
};
