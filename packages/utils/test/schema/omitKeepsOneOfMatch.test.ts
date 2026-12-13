import { createSchemaUtils } from '../../src/index.ts';
import type { FormFieldState, RJSFSchema, RJSFValidationError } from '../../src/index.ts';
import { check, miniValidator } from './graph/miniValidator.ts';

const closes = { closesObjects: true };

const isObjectWith = (value: unknown, key: string) => typeof value === 'object' && value !== null && key in value;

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

  it('reads the oneOf once, on what every field of the object keeps, not on what an option field keeps alone', () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: { a: { type: 'string' }, c: { type: 'string' }, d: { type: 'string' } },
      additionalProperties: false,
      anyOf: [
        {
          oneOf: [
            { properties: { c: { type: 'string' } }, additionalProperties: false },
            { properties: { c: { type: 'string' }, d: { type: 'string' } } },
          ],
        },
        { required: ['q'], properties: { q: { type: 'string' } } },
      ],
    };
    const formData = { junk: 1, a: 'x', c: 'c' };

    const result = omitted(schema, formData);

    expect(result).toEqual({ a: 'x', c: 'c' });
    expect(check(schema, result, schema, [], closes)).toBe(true);
  });

  it('puts no key back where that leaves the data failing the oneOf, as a value pruned deeper does', () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: { o: { type: 'object', properties: { p: { type: 'string' } } } },
      oneOf: [{ properties: { o: { properties: { p: {} }, additionalProperties: false } } }, {}],
    };

    expect(omitted(schema, { o: { p: 'x', j: 2 }, junk: 1 })).toEqual({ o: { p: 'x' } });
  });

  it('keeps an optional object of empty values a key was put back in, as the required key of the option shown keeps it', () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        o: {
          oneOf: [
            { type: 'object', properties: { a: { type: 'string' } }, required: ['a'], additionalProperties: false },
            { type: 'object', properties: { a: { type: 'string' } }, required: ['a'] },
          ],
        },
      },
    };

    expect(omitted(schema, { o: { a: '', z: null } })).toEqual({ o: { a: '', z: null } });
  });

  it('drops an optional object left holding only keys it has no field for, as before', () => {
    const closedObject: RJSFSchema = { ...closedFirst, additionalProperties: false };
    const schema: RJSFSchema = { type: 'object', properties: { o: closedObject } };
    const open: RJSFSchema = { type: 'object', properties: { o: closedFirst } };

    expect(omitted(schema, { o: { z: 1 } })).toEqual({});
    expect(omitted(open, { o: { a: '', z: 1 } })).toEqual({});
  });

  it('reads the oneOf of a nested object once, on what every field declaring the object keeps of it', () => {
    const string: RJSFSchema = { type: 'string' };
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        o: { type: 'object', properties: { a: string, c: string }, additionalProperties: false },
      },
      anyOf: [
        {
          properties: {
            o: {
              type: 'object',
              properties: { c: string },
              oneOf: [
                { properties: { c: string }, additionalProperties: false },
                { properties: { c: string, d: string } },
              ],
            },
          },
        },
        { required: ['q'], properties: { q: string } },
      ],
    };

    const result = omitted(schema, { o: { junk: 1, a: 'x', c: 'c' } });

    expect(result).toEqual({ o: { a: 'x', c: 'c' } });
    expect(check(schema, result, schema, [], closes)).toBe(true);
  });

  it('puts back the same keys whatever order the data holds them in', () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: { a: { type: 'string' } },
      oneOf: [{ not: { required: ['y'], not: { required: ['z'] } } }, { not: { required: ['z'] } }],
    };

    expect(omitted(schema, { a: 'x', z: 2, y: 1 })).toEqual({ a: 'x', z: 2 });
    expect(omitted(schema, { a: 'x', y: 1, z: 2 })).toEqual({ a: 'x', z: 2 });
  });

  it('keeps such a key of an object in a list, and reads a boolean option as what it says', () => {
    const schema: RJSFSchema = {
      type: 'array',
      items: { ...closedFirst, oneOf: [closedFirst.oneOf?.[0] ?? {}, true] },
    };

    expect(omitted(schema, [{ a: 'x', z: 1 }, { b: 'y' }])).toEqual([{ a: 'x', z: 1 }, {}]);
  });

  it('keeps such a key where the data fails the schema as loaded elsewhere, as dropping it adds an error', () => {
    const schema: RJSFSchema = {
      type: 'array',
      items: { ...closedFirst, oneOf: [closedFirst.oneOf?.[0] ?? {}, true] },
    };
    // `{ a: 'y' }` matches both options
    const formData = [{ a: 'x', z: 1 }, { a: 'y' }];
    expect(check(schema, formData, schema, [], closes)).toBe(false);

    expect(omitted(schema, formData)).toEqual([{ a: 'x', z: 1 }, { a: 'y' }]);
  });

  it('keeps such a key where a required field is still empty, and drops a key whose drop adds no error', () => {
    const schema: RJSFSchema = {
      ...closedFirst,
      properties: { a: { type: 'string' }, name: { type: 'string' } },
      required: ['name'],
      oneOf: [{ properties: { a: {}, name: {} }, required: ['a'], additionalProperties: false }, {}],
    };

    expect(omitted(schema, { a: 'x', z: 1 })).toEqual({ a: 'x', z: 1 });
    expect(omitted({ ...schema, oneOf: [{ required: ['a'] }, { required: ['b'] }] }, { a: 'x', z: 1 })).toEqual({
      a: 'x',
    });
  });

  it('drops an object a field of another type keeps nothing of, as before', () => {
    const schema: RJSFSchema = { type: 'array', items: { type: 'string' }, additionalProperties: false };

    expect(omitted(schema, { a: 'x' })).toBeUndefined();
  });

  it('leaves a oneOf unchecked whose options a merge built and the root holds nowhere', () => {
    const string: RJSFSchema = { type: 'string' };
    // `o` is declared by an option of each of two lists, so the field merges its two `oneOf`s into one list of pairs
    const schema: RJSFSchema = {
      type: 'object',
      oneOf: [{ properties: { o: closedFirst } }, { required: ['q'] }],
      allOf: [
        {
          oneOf: [
            { properties: { o: { properties: { b: string }, oneOf: [{ required: ['a'] }, { required: ['nope'] }] } } },
            { required: ['zz'] },
          ],
        },
      ],
    };

    expect(omitted(schema, { o: { a: 'x', z: 1 } })).toEqual({ o: { a: 'x' } });
  });

  it('puts back an object whose field shows a boolean option, which it matches as that option says', () => {
    const schema: RJSFSchema = {
      ...closedFirst,
      properties: { a: { type: 'string' }, p: { type: 'object', oneOf: [true, { required: ['q'] }] } },
    };

    expect(omitted(schema, { a: 'x', p: { w: 1 } })).toEqual({ a: 'x', p: { w: 1 } });
  });

  it('puts back an object whose field shows an option a merge of lists built, where it matches that option', () => {
    const schema: RJSFSchema = {
      ...closedFirst,
      properties: { a: { type: 'string' }, p: { type: 'object' } },
      allOf: [
        { properties: { p: { oneOf: [{ required: ['b'] }, { required: ['c'] }] } } },
        { properties: { p: { oneOf: [{ required: ['d'] }, { required: ['e'] }] } } },
      ],
    };

    expect(omitted(schema, { a: 'x', p: { b: 1, d: 1 } })).toEqual({ a: 'x', p: { b: 1, d: 1 } });
  });

  it('leaves the result of a subschema of the root unchecked, as before, since only the root is validated', () => {
    const rootSchema: RJSFSchema = { type: 'object', properties: { o: closedFirst } };
    const utils = createSchemaUtils({ validator: miniValidator(closes) }, rootSchema);

    expect(utils.omitExtraData(closedFirst, { a: 'x', z: 1 })).toEqual({ a: 'x' });
    expect(utils.omitExtraData({ ...closedFirst }, { a: 'x', z: 1 })).toEqual({ a: 'x' });
  });

  it.each<[string, RJSFSchema | boolean]>([
    ['an option', { title: 'A', properties: { o: { required: ['z'] } } }],
    ['a boolean option', true],
  ])(
    'puts no key back that makes the data above match %s its field does not show, but not the one it shows',
    (_, hidden) => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: { o: closedFirst, b: { type: 'string' } },
        anyOf: [hidden, { title: 'B', required: ['b'] }],
      };
      const showsB: FormFieldState = {
        selectedOption: (_path, options) => (options.some(({ title }) => title === 'B') ? 1 : -1),
        isExpanded: () => false,
      };

      expect(
        createSchemaUtils({ validator: miniValidator(closes) }, schema).omitExtraData(
          schema,
          { o: { a: 'x', z: 1 } },
          showsB,
        ),
      ).toEqual({ o: { a: 'x' } });
    },
  );

  it('compares the errors the form reports, as fieldState hands them', () => {
    const reports = (errors: RJSFValidationError[]): FormFieldState => ({
      selectedOption: () => -1,
      isExpanded: () => false,
      reportedErrors: (formData) => (isObjectWith(formData, 'z') ? [] : errors),
    });
    const closedUtils = createSchemaUtils({ validator: miniValidator(closes) }, closedFirst);
    // An error with no schema path is told by its message
    expect(
      closedUtils.omitExtraData(closedFirst, { a: 'x', z: 1 }, reports([{ property: '', message: 'one', stack: '' }])),
    ).toEqual({ a: 'x', z: 1 });
    // The form reporting no error, as under `noValidate`, the key is dropped
    expect(closedUtils.omitExtraData(closedFirst, { a: 'x', z: 1 }, reports([]))).toEqual({ a: 'x' });
  });

  it('drops the key as before where the data as loaded already fails the oneOf', () => {
    const schema: RJSFSchema = { ...closedFirst, oneOf: [{}, {}] };

    expect(omitted(schema, { a: 'x', z: 1 })).toEqual({ a: 'x' });
  });

  it('checks data holding a value structuredClone() can not copy, such as a function, and hands it back as held', () => {
    const fn = () => 1;
    const schema: RJSFSchema = {
      type: 'object',
      properties: { a: { type: 'string' }, f: {} },
      oneOf: [{ required: ['a'] }, { required: ['b'] }],
    };

    const result = omitted(schema, { a: 'x', f: fn, z: 1 });

    expect(result).toEqual({ a: 'x', f: fn });
    expect(result).toHaveProperty('f', fn);
    expect(omitted(closedFirst, { a: 'x', z: fn })).toEqual({ a: 'x', z: fn });
  });
});
