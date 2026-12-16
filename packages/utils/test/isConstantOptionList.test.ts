import { isConstantOptionList } from '../src/index.ts';

describe('isConstantOptionList()', () => {
  it('accepts a list of const and single-value enum schemas', () => {
    expect(isConstantOptionList([{ const: 'a' }, { enum: ['b'] }])).toBe(true);
  });
  it('accepts an empty list', () => {
    expect(isConstantOptionList([])).toBe(true);
  });
  it('rejects a list with a non-constant option', () => {
    expect(isConstantOptionList([{ const: 'a' }, { type: 'string' }])).toBe(false);
  });
  it('rejects a list with an option whose const is an Ajv $data reference', () => {
    expect(isConstantOptionList([{ const: { $data: '1/email' } }, { const: 'none' }])).toBe(false);
  });
  // The option renders with the field's `type`, so its `const` is the object it holds
  it('reads an option with no type by the type of the schema offering the list', () => {
    const options = [{ const: { $data: '1/email' } }, { const: { a: 1 } }];
    expect(isConstantOptionList(options, { type: 'object' })).toBe(true);
    expect(isConstantOptionList(options, { type: 'string' })).toBe(false);
    expect(isConstantOptionList([{ type: 'string', const: { $data: '1/email' } }], { type: 'object' })).toBe(false);
    expect(isConstantOptionList(options, { properties: { a: { type: 'number' } } })).toBe(true);
  });
  it('rejects a list with a boolean schema', () => {
    expect(isConstantOptionList([{ const: 'a' }, true])).toBe(false);
  });
  it('rejects anything that is not an array', () => {
    expect(isConstantOptionList(undefined)).toBe(false);
    expect(isConstantOptionList({ const: 'a' })).toBe(false);
  });
});
