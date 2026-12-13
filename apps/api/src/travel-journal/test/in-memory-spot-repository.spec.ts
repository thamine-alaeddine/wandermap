import { describe } from 'vitest';
import { InMemorySpotRepository } from './in-memory-spot-repository.js';
import {
  breaksCreationTiesByIdentifier,
  findsANearDuplicateBelowTenMetersOnly,
  handlesAnAreaAcrossTheAntimeridian,
  includesTheEdgesOfTheAreaOnly,
  neverOverwritesAnotherOwnersSpot,
  neverReturnsAnotherOwnersSpots,
  overwritesASpotSavedTwice,
  readsBackEverySpotField,
  returnsTheNewestSpotsFirstUpToTheLimit,
} from './spot-repository-contract.js';

describe('AC1 — SpotRepository contract: in memory', () => {
  const fresh = async () => new InMemorySpotRepository();

  readsBackEverySpotField(fresh);
  returnsTheNewestSpotsFirstUpToTheLimit(fresh);
  neverReturnsAnotherOwnersSpots(fresh);
  includesTheEdgesOfTheAreaOnly(fresh);
  handlesAnAreaAcrossTheAntimeridian(fresh);
  findsANearDuplicateBelowTenMetersOnly(fresh);
  breaksCreationTiesByIdentifier(fresh);
  overwritesASpotSavedTwice(fresh);
  neverOverwritesAnotherOwnersSpot(fresh);
});
