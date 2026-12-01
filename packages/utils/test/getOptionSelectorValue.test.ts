import { getOptionSelectorValue } from '../src/index.ts';
import type { RJSFSchema } from '../src/index.ts';

describe('getOptionSelectorValue()', () => {
  it.each<[string, RJSFSchema, unknown]>([
    ['its default over its const', { default: 'd', const: 'c' }, 'd'],
    ['its const over the only enum entry', { const: 'c', enum: ['e'] }, 'c'],
    ['the only entry of its enum', { enum: ['e'] }, 'e'],
    ['a const of null', { const: null }, null],
  ])('reads %s', (_, selector, value) => {
    expect(getOptionSelectorValue(selector)).toBe(value);
  });

  it.each<[string, RJSFSchema | undefined]>([
    ['an enum of several entries', { enum: ['a', 'b'] }],
    ['a selector constraining only its type', { type: 'string' }],
    ['no selector', undefined],
  ])('gives undefined for %s', (_, selector) => {
    expect(getOptionSelectorValue(selector)).toBeUndefined();
  });
});
