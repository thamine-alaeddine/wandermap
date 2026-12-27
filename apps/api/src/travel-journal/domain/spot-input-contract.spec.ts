import { readFileSync } from 'node:fs';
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

const cases: ContractCase[] = JSON.parse(
  readFileSync(
    fileURLToPath(new URL('../../../../../contracts/spot-input-cases.json', import.meta.url)),
    'utf8',
  ),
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
});
