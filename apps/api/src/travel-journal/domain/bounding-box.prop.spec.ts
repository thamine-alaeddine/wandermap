import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { BoundingBox, type BoundingBoxProps } from './bounding-box.js';
import { Location } from './location.js';

/** Fixed seed: reproducible runs. */
const PARAMS = { seed: 20261208, numRuns: 1000 };

const latitude = fc.double({ min: -90, max: 90, noNaN: true });
const longitude = fc.double({ min: -180, max: 180, noNaN: true });

const box = fc.record({ a: latitude, b: latitude, west: longitude, east: longitude }).map(
  ({ a, b, west, east }): BoundingBoxProps => ({
    south: Math.min(a, b),
    north: Math.max(a, b),
    west,
    east,
  }),
);

/** Points biased towards the box's edges, where off-by-one bugs live. */
const boxAndPoint = box.chain((props) =>
  fc.record({
    props: fc.constant(props),
    latitude: fc.oneof(latitude, fc.constantFrom(props.south, props.north, -90, 90)),
    longitude: fc.oneof(longitude, fc.constantFrom(props.west, props.east, -180, 180, 0)),
  }),
);

/** Reference: a box crossing the antimeridian is the union of [west, 180] and [-180, east]. */
const referenceContains = (props: BoundingBoxProps, lat: number, lon: number): boolean => {
  const inLatitude = props.south <= lat && lat <= props.north;
  const inRange = (west: number, east: number) => west <= lon && lon <= east;
  if (props.west <= props.east) return inLatitude && inRange(props.west, props.east);
  return inLatitude && (inRange(props.west, 180) || inRange(-180, props.east));
};

describe('BoundingBox — properties', () => {
  it('AC8 — contains matches a reference splitting antimeridian boxes in two', () => {
    fc.assert(
      fc.property(boxAndPoint, ({ props, latitude, longitude }) => {
        // Given a valid box and point
        const area = BoundingBox.create(props);
        // When
        const inside = area.contains(Location.create(latitude, longitude));
        // Then
        expect(inside).toBe(referenceContains(props, latitude, longitude));
      }),
      PARAMS,
    );
  });

  it('AC1 — any box with south <= north inside the ranges is accepted', () => {
    fc.assert(
      fc.property(box, (props) => {
        // Given / When / Then
        expect(BoundingBox.create(props)).toMatchObject(props);
      }),
      PARAMS,
    );
  });
});
