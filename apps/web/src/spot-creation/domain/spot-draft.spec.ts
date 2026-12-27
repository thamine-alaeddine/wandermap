// @vitest-environment node
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { type DraftFields, SpotDraft } from './spot-draft.js';

type ContractCase = {
  id: string;
  field: 'name' | 'rating' | 'recommendation';
  input: string | number | { number: 'NaN' };
  expected: { valid: true; value: string | number | null } | { valid: false; code: string };
};

/** Walks up to the repo root; works from the Stryker sandbox too. */
const findContract = (dir: string): string => {
  const candidate = join(dir, 'contracts', 'spot-input-cases.json');
  if (existsSync(candidate)) return candidate;
  return findContract(dirname(dir));
};

const cases: ContractCase[] = JSON.parse(
  readFileSync(findContract(dirname(fileURLToPath(import.meta.url))), 'utf8'),
);

const validDraft: DraftFields = {
  name: 'Louvre',
  rating: 4,
  recommendation: 'Go early',
  latitude: 48.86,
  longitude: 2.34,
};

describe('SpotDraft', () => {
  it('AC4 — every case of the contract file gives the expected result', () => {
    expect(cases.length).toBeGreaterThan(0);
    for (const c of cases) {
      // Given
      const input = typeof c.input === 'object' ? Number.NaN : c.input;
      const draft = { ...validDraft, [c.field]: input };
      // When
      const result = SpotDraft.validate(draft);
      // Then
      const actual = result.errors[c.field]
        ? { valid: false, code: result.errors[c.field] }
        : { valid: true, value: result.value?.[c.field] };
      expect({ id: c.id, actual }).toEqual({ id: c.id, actual: c.expected });
    }
  });

  it('AC5 — a valid draft has no error and exposes the normalized values to send', () => {
    // Given
    const draft = { ...validDraft, name: '  Cafe\u0301 Flore ', recommendation: ' ' };
    // When
    const result = SpotDraft.validate(draft);
    // Then
    expect(result.errors).toEqual({});
    expect(result.value).toEqual({
      name: 'Caf\u00e9 Flore',
      rating: 4,
      recommendation: null,
      latitude: 48.86,
      longitude: 2.34,
    });
  });

  it('AC6 — reports one error per invalid field, all at once', () => {
    // Given
    const draft = { ...validDraft, name: '', rating: 9, recommendation: 'y'.repeat(1001) };
    // When
    const result = SpotDraft.validate(draft);
    // Then
    expect(result.errors).toEqual({
      name: 'INVALID_SPOT_NAME',
      rating: 'INVALID_RATING',
      recommendation: 'INVALID_RECOMMENDATION',
    });
    expect(result.value).toBeUndefined();
  });

  it('AC8 — reports INVALID_LOCATION outside -90..90 / -180..180 and accepts the limits', () => {
    // Given
    const outside = [
      { latitude: 90.000001, longitude: 0 },
      { latitude: -90.000001, longitude: 0 },
      { latitude: 0, longitude: 180.000001 },
      { latitude: 0, longitude: -180.000001 },
      { latitude: Number.NaN, longitude: 0 },
      { latitude: 0, longitude: Number.POSITIVE_INFINITY },
    ];
    const limits = [
      { latitude: 90, longitude: 180 },
      { latitude: -90, longitude: -180 },
    ];
    for (const location of outside) {
      // When
      const result = SpotDraft.validate({ ...validDraft, ...location });
      // Then
      expect(result.errors).toEqual({ location: 'INVALID_LOCATION' });
    }
    for (const location of limits) {
      expect(SpotDraft.validate({ ...validDraft, ...location }).errors).toEqual({});
    }
  });

  it('AC7 — still reports an empty name even if the traveler has not typed yet', () => {
    // Given
    const draft = { ...validDraft, name: '' };
    // When
    const result = SpotDraft.validate(draft);
    // Then
    expect(result.errors).toEqual({ name: 'INVALID_SPOT_NAME' });
  });
});
