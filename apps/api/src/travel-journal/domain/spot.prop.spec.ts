import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { InvalidSpotNameError, SpotName } from './spot-name.js';
import { aSpot, metersEastOfOrigin } from './test/spot-fixtures.js';

// Small pools so that both near duplicates and distinct spots are generated.
const ownerId = fc.constantFrom('owner-a', 'owner-b');
const name = fc.constantFrom('Café Flore', 'cafe flore', 'CAFÉ FLORE', 'Le Dôme', 'le dome');
const metersEast = fc.double({ min: 0, max: 20, noNaN: true });
const spot = fc
  .record({ ownerId, name, metersEast })
  .map(({ ownerId, name, metersEast }) =>
    aSpot({ ownerId, name, location: metersEastOfOrigin(metersEast) }),
  );

const blank = fc.constantFrom('', ' ', '\t', '\n');
const nonBlankChar = fc.constantFrom('a', 'é', 'Z', '1', '-');

describe('Spot — properties', () => {
  it('AC11 — isNearDuplicateOf is symmetric', () => {
    fc.assert(
      fc.property(spot, spot, (a, b) => {
        // Given two spots / When compared both ways / Then same answer
        expect(a.isNearDuplicateOf(b)).toBe(b.isNearDuplicateOf(a));
      }),
    );
  });

  it('AC11 — a spot is a near duplicate of itself', () => {
    fc.assert(
      fc.property(spot, (a) => {
        expect(a.isNearDuplicateOf(a)).toBe(true);
      }),
    );
  });

  it('AC2 — any name of 1 to 80 non-blank characters, with blank padding, is accepted trimmed', () => {
    fc.assert(
      fc.property(
        fc.array(nonBlankChar, { minLength: 1, maxLength: 80 }).map((chars) => chars.join('')),
        fc.array(blank).map((s) => s.join('')),
        fc.array(blank).map((s) => s.join('')),
        (core, left, right) => {
          // Given / When
          const spotName = SpotName.create(`${left}${core}${right}`);
          // Then: trimmed, and trimming again is idempotent
          expect(spotName.value).toBe(core);
          expect(SpotName.create(spotName.value).value).toBe(core);
        },
      ),
    );
  });

  it('AC3 — any name longer than 80 non-blank characters is rejected', () => {
    fc.assert(
      fc.property(
        fc.array(nonBlankChar, { minLength: 81, maxLength: 300 }).map((chars) => chars.join('')),
        (raw) => {
          expect(() => SpotName.create(raw)).toThrow(InvalidSpotNameError);
        },
      ),
    );
  });
});
