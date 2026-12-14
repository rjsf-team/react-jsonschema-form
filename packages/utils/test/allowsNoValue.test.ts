import allowsNoValue from '../src/allowsNoValue.ts';
import type { RJSFSchema } from '../src/index.ts';

describe('allowsNoValue()', () => {
  it.each<[string, RJSFSchema]>([
    ['not: {}', { not: {} }],
    ['not: true', { not: true }],
    ['not: {} beside a type', { type: 'string', not: {} }],
  ])('is true for %s', (_, schema) => {
    expect(allowsNoValue(schema)).toBe(true);
  });

  it.each<[string, RJSFSchema]>([
    ['an empty schema', {}],
    ['a not that rejects some values', { not: { type: 'string' } }],
    ['not: false', { not: false }],
  ])('is false for %s', (_, schema) => {
    expect(allowsNoValue(schema)).toBe(false);
  });
});
