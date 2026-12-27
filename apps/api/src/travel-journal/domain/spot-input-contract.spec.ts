import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { Rating } from './rating.js';
import { Recommendation } from './recommendation.js';
import { SpotName } from './spot-name.js';

type Expected = { valid: true; value: string | number | null } | { valid: false; code: string };
type ContractCase = {
  id: string;
  field: 'name' | 'rating' | 'recommendation';
  input: string | number | { number: 'NaN' };
  expected: Expected;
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

const run = (c: ContractCase): Expected => {
  try {
    if (c.field === 'name') return { valid: true, value: SpotName.create(String(c.input)).value };
    if (c.field === 'rating') {
      const input = typeof c.input === 'object' ? Number.NaN : Number(c.input);
      return { valid: true, value: Rating.create(input).value };
    }
    const value = Recommendation.create(String(c.input)).value;
    return { valid: true, value: value.trim() === '' ? null : value };
  } catch (error) {
    return { valid: false, code: (error as { code: string }).code };
  }
};

describe('spot input contract (API side)', () => {
  it('AC3 — every case of the contract file gives the expected result through the value objects', () => {
    // Given
    expect(cases.length).toBeGreaterThan(0);
    for (const c of cases) {
      // When
      const result = run(c);
      // Then
      expect({ id: c.id, result }).toEqual({ id: c.id, result: c.expected });
    }
  });

  it('AC2 — the contract file contains the required boundary cases', () => {
    // Given
    const required = [
      'name-1-code-point',
      'name-80-code-points',
      'name-81-code-points',
      'name-empty',
      'name-spaces-only',
      'name-surrounding-spaces',
      'name-80-emoji',
      'name-nfd',
      'name-nfc',
      'rating-1',
      'rating-5',
      'rating-0',
      'rating-6',
      'rating-2.5',
      'rating-nan',
      'recommendation-1000-code-points',
      'recommendation-1001-code-points',
      'recommendation-blank',
    ];
    // When
    const ids = cases.map((c) => c.id);
    // Then
    expect(required.filter((id) => !ids.includes(id))).toEqual([]);
  });

  it('AC1 — every case has a field, an input and a valid or error expectation', () => {
    // Given
    const codes = {
      name: 'INVALID_SPOT_NAME',
      rating: 'INVALID_RATING',
      recommendation: 'INVALID_RECOMMENDATION',
    };
    // When / Then
    for (const c of cases) {
      expect(Object.keys(codes)).toContain(c.field);
      expect(c.input).toBeDefined();
      if (c.expected.valid) expect(c.expected.value).toBeDefined();
      else expect(c.expected.code).toBe(codes[c.field]);
    }
    expect(new Set(cases.map((c) => c.id)).size).toBe(cases.length);
  });
});
