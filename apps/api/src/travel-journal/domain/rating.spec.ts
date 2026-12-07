import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { InvalidRatingError, Rating } from './rating.js';

describe('Rating', () => {
  it.each([1, 2, 3, 4, 5])('accepts rating %d', (value) => {
    expect(Rating.create(value).value).toBe(value);
  });

  it.each([0, 6, -1, 2.5, Number.NaN, Number.POSITIVE_INFINITY])('rejects rating %d', (value) => {
    expect(() => Rating.create(value)).toThrow(InvalidRatingError);
  });

  it('exposes a stable error code and an explicit message', () => {
    expect(() => Rating.create(6)).toThrow(
      expect.objectContaining({
        code: 'INVALID_RATING',
        message: expect.stringContaining('between 1 and 5: 6'),
      }),
    );
  });

  it('compares by value', () => {
    expect(Rating.create(4).equals(Rating.create(4))).toBe(true);
    expect(Rating.create(4).equals(Rating.create(5))).toBe(false);
  });

  it('property: only integers from 1 to 5 are accepted', () => {
    fc.assert(
      fc.property(fc.integer({ min: -1000, max: 1000 }), (value) => {
        const valid = value >= 1 && value <= 5;
        if (valid) expect(Rating.create(value).value).toBe(value);
        else expect(() => Rating.create(value)).toThrow(InvalidRatingError);
      }),
    );
  });
});
