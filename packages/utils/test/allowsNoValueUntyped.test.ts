import { allowsNoValueUntyped } from '../src/index.ts';
import type { RJSFSchema } from '../src/index.ts';

describe('allowsNoValueUntyped()', () => {
  it.each<[string, RJSFSchema]>([
    ['not: {}', { not: {} }],
    ['not: {} beside a title', { title: 'X', not: {} }],
    ['not: {} beside an empty oneOf', { oneOf: [], not: {} }],
  ])('is true for an untyped schema that allows no value: %s', (_, schema) => {
    expect(allowsNoValueUntyped(schema)).toBe(true);
  });

  it.each<[string, RJSFSchema]>([
    ['an empty schema', {}],
    ['a not that rejects some values', { not: { type: 'string' } }],
    ['a named type', { type: 'string', not: {} }],
    ['a type its properties imply', { properties: { a: { type: 'string' } }, not: {} }],
    ['a type its enum implies', { enum: ['a'], not: {} }],
    ['oneOf options', { oneOf: [{ type: 'string' }], not: {} }],
    ['anyOf constants', { anyOf: [{ const: 'a' }, { const: 'b' }], not: {} }],
  ])('is false for %s', (_, schema) => {
    expect(allowsNoValueUntyped(schema)).toBe(false);
  });
});
