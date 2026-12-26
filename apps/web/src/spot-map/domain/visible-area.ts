import { DomainError } from './domain-error.js';

export class InvalidVisibleAreaError extends DomainError {
  readonly code = 'INVALID_VISIBLE_AREA';
}

export interface BoundingBox {
  readonly south: number;
  readonly west: number;
  readonly north: number;
  readonly east: number;
}

/** Wraps a longitude into (-180, 180]. */
const wrapEast = (longitude: number): number => 180 - ((((180 - longitude) % 360) + 360) % 360);

/** Wraps a longitude into [-180, 180). */
const wrapWest = (longitude: number): number => ((((longitude + 180) % 360) + 360) % 360) - 180;

const clampLatitude = (latitude: number): number => Math.min(90, Math.max(-90, latitude));

/** Rounds to 6 decimals (about 0.1 m), which also absorbs floating-point noise. */
const round = (value: number): number => Math.round(value * 1e6) / 1e6;

/** Area shown by the map, as reported by the map library. Immutable value object. */
export class VisibleArea {
  private constructor(private readonly area: BoundingBox) {}

  static create(area: BoundingBox): VisibleArea {
    if (![area.south, area.west, area.north, area.east].every(Number.isFinite)) {
      throw new InvalidVisibleAreaError('Every edge of the visible area must be a finite number');
    }
    if (area.south > area.north) {
      throw new InvalidVisibleAreaError(`South ${area.south} is above north ${area.north}`);
    }
    return new VisibleArea(area);
  }

  toBoundingBox(): BoundingBox {
    const { west, east } = this.area;
    const south = clampLatitude(this.area.south);
    const north = clampLatitude(this.area.north);
    if (east - west >= 360) {
      return { south, west: -180, north, east: 180 };
    }
    return {
      south: round(south),
      west: round(wrapWest(west)),
      north: round(north),
      east: round(wrapEast(east)),
    };
  }

  /** The `south,west,north,east` value of the bbox query parameter. */
  toQueryValue(): string {
    const { south, west, north, east } = this.toBoundingBox();
    return [south, west, north, east].map(String).join(',');
  }
}
