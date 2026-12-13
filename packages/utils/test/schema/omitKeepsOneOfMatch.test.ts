import { createSchemaUtils, isObject } from '../../src/index.ts';
import type { FormFieldState, RJSFSchema } from '../../src/index.ts';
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

  it('puts back a value pruned deeper whose drop leaves the data failing the oneOf, and only that value', () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: { o: { type: 'object', properties: { p: { type: 'string' } } } },
      oneOf: [{ properties: { o: { properties: { p: {} }, additionalProperties: false } } }, {}],
    };

    expect(omitted(schema, { junk: 1, o: { p: 'x', j: 2 } })).toEqual({ o: { p: 'x', j: 2 } });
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

  it('puts back a key whose drop leaves the data failing a oneOf only a then brings in', () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: { t: { type: 'number' }, a: { type: 'string' } },
      if: { required: ['t'] },
      then: { oneOf: [{ properties: { t: {}, a: {} }, additionalProperties: false }, {}] },
    };

    expect(omitted(schema, { t: 1, a: 'x', z: 1 })).toEqual({ t: 1, a: 'x', z: 1 });
    expect(omitted(schema, { a: 'x', z: 1 })).toEqual({ a: 'x' });
  });

  it('keeps a required value a false then rejects, for validation to reject, and drops an optional one', () => {
    const schema = (required: string[]): RJSFSchema => ({
      type: 'object',
      properties: { s: { type: 'string', if: { const: 'b' }, then: false }, t: { type: 'string' } },
      required,
    });

    expect(omitted(schema(['s']), { s: 'b', t: 'y' })).toEqual({ s: 'b', t: 'y' });
    expect(omitted(schema([]), { s: 'b', t: 'y' })).toEqual({ t: 'y' });
  });

  it('puts back what an error fails on where it lies above the field the error names', () => {
    // Dropping `z` turns the `if` true, so the `then` requires a `w` the data never held
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        o: {
          type: 'object',
          properties: { a: { type: 'string' } },
          if: { not: { required: ['z'] } },
          then: { required: ['w'] },
        },
      },
    };

    expect(omitted(schema, { o: { a: 'x', z: 1 } })).toEqual({ o: { a: 'x', z: 1 } });
  });

  it('puts back a required key of a list item that an additionalProperties: false rejects, for validation to reject', () => {
    const schema: RJSFSchema = {
      type: 'array',
      items: {
        type: 'object',
        properties: { a: { type: 'string' } },
        required: ['a', 'z'],
        additionalProperties: false,
      },
    };

    expect(omitted(schema, [{ a: 'x', z: 'y', q: 1 }])).toEqual([{ a: 'x', z: 'y' }]);
  });

  it('keeps no value put back for an error only a value above it clears', () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        o: { type: 'object', properties: { p: { type: 'string' } }, additionalProperties: false },
      },
      if: { required: ['k'] },
      then: {},
      else: { properties: { o: { properties: { p: { maxLength: 1 } } } } },
    };

    expect(omitted(schema, { k: 1, o: { p: 'long', j: 2 } })).toEqual({ k: 1, o: { p: 'long' } });
  });

  it('puts back the values of many rows together, validating the form a fixed number of times', () => {
    const schema: RJSFSchema = {
      type: 'array',
      items: {
        type: 'object',
        properties: { a: { type: 'string' } },
        required: ['a', 'z'],
        additionalProperties: false,
      },
    };
    const base = miniValidator(closes);
    const validateFormData = vi.fn(base.validateFormData);
    const rows = Array.from({ length: 50 }, () => ({ a: 'x', z: 'y' }));

    const result = createSchemaUtils({ validator: { ...base, validateFormData } }, schema).omitExtraData(schema, rows);

    expect(result).toEqual(rows);
    expect(validateFormData.mock.calls.length).toBeLessThanOrEqual(3);
  });

  it('puts back every item of a tuple up to the one minItems needs, leaving no gap', () => {
    const schema: RJSFSchema = { type: 'array', items: [{ type: 'string' }, { type: 'string' }], minItems: 4 };

    expect(omitted(schema, ['a', 'b', 'c', 'd'])).toEqual(['a', 'b', 'c', 'd']);
  });

  it('puts back the first item whose key clears an error of its array, and no later one', () => {
    const item: RJSFSchema = { type: 'object', properties: { a: { type: 'string' } } };
    const schema: RJSFSchema = {
      type: 'array',
      items: item,
      oneOf: [{ items: { properties: { a: {} }, additionalProperties: false } }, {}],
    };

    expect(
      omitted(schema, [
        { a: 'x', z: 1 },
        { a: 'y', z: 2 },
      ]),
    ).toEqual([{ a: 'x', z: 1 }, { a: 'y' }]);
  });

  it('compares the errors the form reports, as fieldState hands them', () => {
    const schema: RJSFSchema = { type: 'object', properties: { a: { type: 'string' } } };
    const reportsMissingZ = (data: unknown) =>
      isObject(data) && data.z === undefined ? [{ property: '.z', message: 'needs z', stack: '.z needs z' }] : [];
    const utils = createSchemaUtils({ validator: miniValidator(closes) }, schema);
    const fieldState = (reportedErrors: FormFieldState['reportedErrors']): FormFieldState => ({
      selectedOption: () => -1,
      isExpanded: () => false,
      reportedErrors,
    });

    expect(utils.omitExtraData(schema, { a: 'x', z: 1 }, fieldState(reportsMissingZ))).toEqual({ a: 'x', z: 1 });
    expect(
      utils.omitExtraData(
        closedFirst,
        { a: 'x', z: 1 },
        fieldState(() => []),
      ),
    ).toEqual({ a: 'x' });
  });

  it('puts back values one at a time where together they would make the data match an option not shown', () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        p: closedFirst,
        q: closedFirst,
      },
      oneOf: [
        { title: 'A', properties: { p: { required: ['x'] }, q: { required: ['y'] } } },
        { title: 'B', properties: { b: { type: 'string' } } },
      ],
    };
    // B at the root; at `p` and `q`, the open option their data matches
    const showsSecond: FormFieldState = { selectedOption: () => 1, isExpanded: () => false };

    expect(
      createSchemaUtils({ validator: miniValidator(closes) }, schema).omitExtraData(
        schema,
        { p: { a: 'x', x: 1 }, q: { a: 'y', y: 2 } },
        showsSecond,
      ),
    ).toEqual({ p: { a: 'x', x: 1 }, q: { a: 'y' } });
  });

  it('reads a boolean option the field does not show as what it says', () => {
    const schema: RJSFSchema = { ...closedFirst, oneOf: [closedFirst.oneOf?.[0] ?? {}, {}, false] };

    expect(omitted(schema, { a: 'x', z: 1 })).toEqual({ a: 'x', z: 1 });
  });

  it('puts nothing back that only data of an option the field does not show would avoid', () => {
    const schema: RJSFSchema = {
      type: 'object',
      oneOf: [
        { properties: { x: { type: 'string' } }, required: ['x'], not: { required: ['y'] } },
        { properties: { y: { type: 'string' } }, required: ['y'] },
      ],
    };
    const showsSecond: FormFieldState = { selectedOption: () => 1, isExpanded: () => false };

    expect(
      createSchemaUtils({ validator: miniValidator(closes) }, schema).omitExtraData(
        schema,
        { x: 'abc', q: 1 },
        showsSecond,
      ),
    ).toEqual({});
  });

  it('drops an object a field of another type keeps nothing of, as before', () => {
    const schema: RJSFSchema = { type: 'array', items: { type: 'string' }, additionalProperties: false };

    expect(omitted(schema, { a: 'x' })).toBeUndefined();
  });

  it('puts back a key of an object whose oneOf a merge built and the root holds nowhere, as the root fails without it', () => {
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

    expect(omitted(schema, { o: { a: 'x', z: 1 } })).toEqual({ o: { a: 'x', z: 1 } });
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

  it('checks the result against the schema it omits by, where that is a subschema of the root', () => {
    const rootSchema: RJSFSchema = { type: 'object', properties: { o: closedFirst } };
    const utils = createSchemaUtils({ validator: miniValidator(closes) }, rootSchema);

    expect(utils.omitExtraData(closedFirst, { a: 'x', z: 1 })).toEqual({ a: 'x', z: 1 });
    // A schema the root holds nowhere can't be checked as a subschema of it, so its result is left as before
    expect(utils.omitExtraData({ ...closedFirst }, { a: 'x', z: 1 })).toEqual({ a: 'x' });
  });

  it('drops the key as before where the data as loaded already fails the oneOf', () => {
    const schema: RJSFSchema = { ...closedFirst, oneOf: [{}, {}] };

    expect(omitted(schema, { a: 'x', z: 1 })).toEqual({ a: 'x' });
  });
});
