import { describe, expect, it } from 'vitest';
import { InvalidSpotNameError, SpotName } from './spot-name.js';
import { expectDomainError, thrownBy } from './test/spot-fixtures.js';

describe('SpotName', () => {
  it('AC2 — accepts a name of exactly 1 character', () => {
    // Given
    const raw = 'A';
    // When
    const name = SpotName.create(raw);
    // Then
    expect(name.value).toBe('A');
  });

  it('AC2 — accepts a name of exactly 80 characters', () => {
    // Given
    const raw = 'x'.repeat(80);
    // When
    const name = SpotName.create(raw);
    // Then
    expect(name.value).toBe(raw);
  });

  it('AC2 — stores the trimmed value', () => {
    // Given
    const raw = '  \tCafé Flore \n';
    // When
    const name = SpotName.create(raw);
    // Then
    expect(name.value).toBe('Café Flore');
  });

  it('AC2 — measures the length after trimming (80 characters surrounded by spaces)', () => {
    // Given
    const core = 'y'.repeat(80);
    // When
    const name = SpotName.create(`   ${core}   `);
    // Then
    expect(name.value).toBe(core);
  });

  it('AC2 — accepts 1 character surrounded by spaces', () => {
    // Given / When
    const name = SpotName.create('  B  ');
    // Then
    expect(name.value).toBe('B');
  });

  it.each([
    ['an empty name', ''],
    ['a whitespace-only name', '   '],
    ['a tab and newline only name', '\t\n'],
    ['a name of 81 characters', 'z'.repeat(81)],
    ['a name of 81 characters surrounded by spaces', ` ${'z'.repeat(81)} `],
  ])('AC3 — rejects %s with INVALID_SPOT_NAME', (_label, raw) => {
    // Given / When
    const error = thrownBy(() => SpotName.create(raw));
    // Then
    expectDomainError(error, InvalidSpotNameError, 'INVALID_SPOT_NAME');
  });
});
