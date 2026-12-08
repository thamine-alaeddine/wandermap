import { DomainError } from '../../shared-kernel/domain-error.js';
import type { Location } from './location.js';

export class InvalidBoundingBoxError extends DomainError {
  readonly code = 'INVALID_BOUNDING_BOX';
}

export interface BoundingBoxProps {
  south: number;
  west: number;
  north: number;
  east: number;
}

const isInRange = (value: number, min: number, max: number): boolean =>
  Number.isFinite(value) && value >= min && value <= max;

/**
 * Geographic rectangle (WGS 84), edges included. Immutable value object.
 * When `west > east`, the box crosses the antimeridian: it spans from `west`
 * eastwards to 180 and from -180 to `east`.
 */
export class BoundingBox {
  private constructor(
    readonly south: number,
    readonly west: number,
    readonly north: number,
    readonly east: number,
  ) {}

  static create({ south, west, north, east }: BoundingBoxProps): BoundingBox {
    if (
      !isInRange(south, -90, 90) ||
      !isInRange(north, -90, 90) ||
      !isInRange(west, -180, 180) ||
      !isInRange(east, -180, 180) ||
      south > north
    ) {
      throw new InvalidBoundingBoxError(
        `Invalid bounding box: south ${south}, west ${west}, north ${north}, east ${east}`,
      );
    }
    return new BoundingBox(south, west, north, east);
  }

  contains(location: Location): boolean {
    const { latitude, longitude } = location;
    if (latitude < this.south || latitude > this.north) return false;
    if (this.west <= this.east) return this.west <= longitude && longitude <= this.east;
    return longitude >= this.west || longitude <= this.east;
  }
}
