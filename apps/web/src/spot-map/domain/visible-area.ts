export interface BoundingBox {
  readonly south: number;
  readonly west: number;
  readonly north: number;
  readonly east: number;
}

/** Area shown by the map, as reported by the map library. Immutable value object. */
export class VisibleArea {
  private constructor(private readonly area: BoundingBox) {}

  static create(area: BoundingBox): VisibleArea {
    return new VisibleArea(area);
  }

  toBoundingBox(): BoundingBox {
    return this.area;
  }
}
