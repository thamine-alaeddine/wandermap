export interface BoundingBox {
  readonly south: number;
  readonly west: number;
  readonly north: number;
  readonly east: number;
}

/** Wraps a longitude into (-180, 180]. */
const wrapEast = (longitude: number): number => 180 - ((((180 - longitude) % 360) + 360) % 360);

/** Wraps a longitude into [-180, 180). */
const wrapWest = (longitude: number): number => (((longitude + 180) % 360) + 360) % 360 - 180;

/** Area shown by the map, as reported by the map library. Immutable value object. */
export class VisibleArea {
  private constructor(private readonly area: BoundingBox) {}

  static create(area: BoundingBox): VisibleArea {
    return new VisibleArea(area);
  }

  toBoundingBox(): BoundingBox {
    const { south, west, north, east } = this.area;
    if (east - west >= 360) {
      return { south, west: -180, north, east: 180 };
    }
    return { south, west: wrapWest(west), north, east: wrapEast(east) };
  }
}
