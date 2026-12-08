import { BoundingBox } from '../domain/bounding-box.js';
import type { Spot } from '../domain/spot.js';
import type { SpotRepository } from '../domain/spot-repository.js';

/** Maximum number of spots returned for one area. */
const MAX_SPOTS = 500;

export interface ListMySpotsInAreaInput {
  ownerId: string;
  south: number;
  west: number;
  north: number;
  east: number;
}

/** Query: the caller's spots inside an area, newest first, capped at 500. */
export class ListMySpotsInArea {
  private readonly spots: SpotRepository;

  constructor({ spots }: { spots: SpotRepository }) {
    this.spots = spots;
  }

  async execute({ ownerId, ...area }: ListMySpotsInAreaInput): Promise<Spot[]> {
    return this.spots.findByOwnerInArea(ownerId, BoundingBox.create(area), MAX_SPOTS);
  }
}
