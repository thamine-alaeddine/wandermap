import Fastify from 'fastify';
import type { TokenVerifier } from '../../shared-kernel/authenticated-user.js';
import type { CreateSpot, CreateSpotInput } from '../application/create-spot.js';

export interface TravelJournalHttpDependencies {
  readonly createSpot: CreateSpot;
  readonly tokens: TokenVerifier;
}

export const buildTravelJournalHttpApp = ({ createSpot }: TravelJournalHttpDependencies) => {
  const app = Fastify();

  app.post('/me/spots', async (request, reply) => {
    const { spotId } = await createSpot.execute(request.body as CreateSpotInput);
    return reply.status(201).send({ id: spotId });
  });

  return app;
};
