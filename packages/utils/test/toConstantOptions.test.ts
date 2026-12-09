import { toConstantOptions } from '../src/index.ts';
import type { EnumOptionsType } from '../src/index.ts';

describe('toConstantOptions()', () => {
  it('values each option by its constant rather than the value optionsList() gave it', () => {
    const options: EnumOptionsType[] = [
      { value: 'a', label: 'A', schema: { const: { k: 'a' } } },
      { value: 'b', label: 'B', schema: { enum: [{ k: 'b' }] } },
    ];
    expect(toConstantOptions(options)).toEqual([
      { value: { k: 'a' }, label: 'A', schema: { const: { k: 'a' } } },
      { value: { k: 'b' }, label: 'B', schema: { enum: [{ k: 'b' }] } },
    ]);
  });
  it('keeps an option read from an enum, which has no schema, as it is', () => {
    const options: EnumOptionsType[] = [{ value: 'a', label: 'a' }];
    expect(toConstantOptions(options)).toEqual(options);
  });
  it('returns undefined for a list holding an option that is not a constant', () => {
    const options: EnumOptionsType[] = [
      { value: 'a', label: 'A', schema: { const: 'a' } },
      { value: 'b', label: 'B', schema: { type: 'string' } },
    ];
    expect(toConstantOptions(options)).toBeUndefined();
  });
  it('returns undefined for no list', () => {
    expect(toConstantOptions(undefined)).toBeUndefined();
  });
});
