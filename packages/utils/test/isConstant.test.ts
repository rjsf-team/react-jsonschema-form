import { isConstant } from '../src/index.ts';

describe('isConstant', () => {
  it('should return false when neither enum nor const is defined', () => {
    const schema = {};
    expect(isConstant(schema)).toBe(false);
  });

  it('should return true when schema enum is an array of one item', () => {
    const schema = { enum: ['foo'] };
    expect(isConstant(schema)).toBe(true);
  });

  it('should return false when schema enum contains several items', () => {
    const schema = { enum: ['foo', 'bar', 'baz'] };
    expect(isConstant(schema)).toBe(false);
  });

  it('should return true when schema const is defined', () => {
    const schema = { const: 'foo' };
    expect(isConstant(schema)).toBe(true);
  });

  it('should return false when schema const is an Ajv $data reference', () => {
    expect(isConstant({ const: { $data: '1/email' } })).toBe(false);
    expect(isConstant({ type: 'string', const: { $data: '1/email' } })).toBe(false);
  });

  it('should return true for an object const shaped like a $data reference', () => {
    expect(isConstant({ type: 'object', const: { $data: '1/email' } })).toBe(true);
  });
});
