import { createSchemaUtils } from '../../src/index.ts';
import type { RJSFSchema } from '../../src/index.ts';
import { check, miniValidator } from './graph/miniValidator.ts';

const closes = { closesObjects: true };

const omitted = (schema: RJSFSchema, formData: unknown) =>
  createSchemaUtils({ validator: miniValidator(closes) }, schema).omitExtraData(schema, formData);

/** An object whose first option, closed to `z`, the data's `z` rules out, so only the open second option matches */
const closedFirst: RJSFSchema = {
  type: 'object',
  properties: { a: { type: 'string' } },
  oneOf: [{ properties: { a: {} }, required: ['a'], additionalProperties: false }, {}],
};

describe('omitExtraData() and a oneOf the data meets as loaded (#6096)', () => {
  it('keeps a key whose drop leaves the data matching a second option of the oneOf', () => {
    const formData = { a: 'x', z: 1 };
    expect(check(closedFirst, formData, closedFirst, [], closes)).toBe(true);

    const result = omitted(closedFirst, formData);

    expect(result).toEqual({ a: 'x', z: 1 });
    expect(check(closedFirst, result, closedFirst, [], closes)).toBe(true);
  });

  it('keeps such a key of an object property, and drops the keys of other properties as before', () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: { o: closedFirst, p: { type: 'object', properties: { b: { type: 'string' } } } },
    };

    expect(omitted(schema, { o: { a: 'x', z: 1 }, p: { b: 'y', z: 2 } })).toEqual({
      o: { a: 'x', z: 1 },
      p: { b: 'y' },
    });
  });

  it('puts back only the dropped keys that narrow the options the data matches', () => {
    const schema: RJSFSchema = {
      type: 'object',
      oneOf: [
        { properties: { a: { type: 'string' }, b: { type: 'string' } }, additionalProperties: false },
        { properties: { a: { type: 'string' }, d: { type: 'string' } } },
      ],
    };

    expect(omitted(schema, { a: 'x', b: 'y', z: 1 })).toEqual({ a: 'x', z: 1 });
  });

  it('puts back each dropped key that rules out an option of its own, one after another', () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: { a: { type: 'string' } },
      oneOf: [{ not: { required: ['y'] } }, { not: { required: ['z'] } }, {}],
    };

    expect(omitted(schema, { a: 'x', w: 0, y: 1, z: 2 })).toEqual({ a: 'x', y: 1, z: 2 });
  });

  it('puts back every dropped key where only several together narrow the options', () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: { a: { type: 'string' } },
      oneOf: [{ not: { required: ['y', 'z'] } }, {}],
    };

    expect(omitted(schema, { a: 'x', y: 1, z: 2 })).toEqual({ a: 'x', y: 1, z: 2 });
  });

  it('drops a key whose drop changes no option the data matches', () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: { a: { type: 'string' }, b: { type: 'string' } },
      oneOf: [{ required: ['a'] }, { required: ['b'] }],
    };

    expect(omitted(schema, { a: 'x', z: 1 })).toEqual({ a: 'x' });
  });

  it('drops the key as before where the data as loaded already fails the oneOf', () => {
    const schema: RJSFSchema = { ...closedFirst, oneOf: [{}, {}] };

    expect(omitted(schema, { a: 'x', z: 1 })).toEqual({ a: 'x' });
  });
});
