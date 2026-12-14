/**
 * Integration tests verifying that getFirstMatchingOption, getClosestMatchingOption, and
 * omitExtraData work correctly when given an AJV8PrecompiledValidator whose schemas were
 * compiled from a oneOf/anyOf that contains options with `additionalProperties: false`.
 *
 * The critical property under test: the compile list holds the scored form of every option the
 * schema graph names, so that precompiled validators can find them via isValid() without throwing.
 */

import { createSchemaUtils, getValidationTarget } from '@rjsf/utils';
import type { RJSFSchema, SchemaUtilsType } from '@rjsf/utils';

import { compileSchemaValidatorsCode } from '../src/compileSchemaValidators.ts';
import { createPrecompiledValidator, customizeValidator } from '../src/index.ts';
import { evalValidatorCode } from './harness/compileSuperSchema.ts';

/** Compiles `schema` to AJV standalone code in memory and wraps it in an AJV8PrecompiledValidator. */
function buildPrecompiledValidator(schema: RJSFSchema) {
  return createPrecompiledValidator(evalValidatorCode(compileSchemaValidatorsCode(schema)), schema);
}

// ─── Test schemas ─────────────────────────────────────────────────────────────

const STRICT_OPTIONS: RJSFSchema[] = [
  {
    type: 'object',
    properties: {
      kind: { const: 'a' },
      foo: { type: 'string' },
    },
    additionalProperties: false,
  },
  {
    type: 'object',
    properties: {
      kind: { const: 'b' },
      bar: { type: 'string' },
    },
    additionalProperties: false,
  },
];

/** oneOf with direct additionalProperties:false on each branch */
const STRICT_ONEOF_SCHEMA: RJSFSchema = { type: 'object', oneOf: STRICT_OPTIONS };

/** oneOf where each branch is a $ref to a definition that has additionalProperties:false */
const STRICT_ONEOF_REF_SCHEMA: RJSFSchema = {
  definitions: {
    TypeA: {
      type: 'object',
      properties: {
        kind: { const: 'a' },
        foo: { type: 'string' },
      },
      additionalProperties: false,
    },
    TypeB: {
      type: 'object',
      properties: {
        kind: { const: 'b' },
        bar: { type: 'string' },
      },
      additionalProperties: false,
    },
  },
  type: 'object',
  oneOf: [{ $ref: '#/definitions/TypeA' }, { $ref: '#/definitions/TypeB' }],
};

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('precompiled validator integration: oneOf with additionalProperties:false', () => {
  describe('direct options (no $ref)', () => {
    let schemaUtils: SchemaUtilsType;

    beforeAll(() => {
      schemaUtils = createSchemaUtils(
        { validator: buildPrecompiledValidator(STRICT_ONEOF_SCHEMA) },
        STRICT_ONEOF_SCHEMA,
      );
    });

    describe('getFirstMatchingOption()', () => {
      it('returns 0 when formData matches the first strict option exactly', () => {
        const options = STRICT_OPTIONS;
        expect(schemaUtils.getFirstMatchingOption({ kind: 'a', foo: 'hello' }, options)).toBe(0);
      });

      it('returns 1 when formData matches the second strict option exactly', () => {
        const options = STRICT_OPTIONS;
        expect(schemaUtils.getFirstMatchingOption({ kind: 'b', bar: 'world' }, options)).toBe(1);
      });
    });

    describe('getClosestMatchingOption()', () => {
      it('returns 0 for formData matching the first strict option', () => {
        const options = STRICT_OPTIONS;
        expect(schemaUtils.getClosestMatchingOption({ kind: 'a', foo: 'hello' }, options, 0)).toBe(0);
      });

      it('returns 1 for formData matching the second strict option, also with a key no option declares', () => {
        const options = STRICT_OPTIONS;
        expect(schemaUtils.getClosestMatchingOption({ kind: 'b', bar: 'world' }, options, 0)).toBe(1);
        expect(schemaUtils.getClosestMatchingOption({ kind: 'b', bar: 'hello', extra: 'ignored' }, options, 0)).toBe(1);
      });
    });

    describe('omitExtraData()', () => {
      it('filters formData to the matching branch without extra keys', () => {
        expect(
          schemaUtils.omitExtraData(STRICT_ONEOF_SCHEMA, {
            kind: 'a',
            foo: 'hello',
          }),
        ).toEqual({ kind: 'a', foo: 'hello' });
      });

      it('does not throw when formData contains a key no branch declares', () => {
        expect(() =>
          schemaUtils.omitExtraData(STRICT_ONEOF_SCHEMA, {
            kind: 'a',
            foo: 'hello',
            extra: 'drop',
          }),
        ).not.toThrow();
      });

      it('drops extra keys when formData matches the first branch', () => {
        expect(
          schemaUtils.omitExtraData(STRICT_ONEOF_SCHEMA, {
            kind: 'a',
            foo: 'hello',
            extra: 'drop',
          }),
        ).toEqual({ kind: 'a', foo: 'hello' });
      });

      it('drops extra keys when formData matches the second branch', () => {
        expect(
          schemaUtils.omitExtraData(STRICT_ONEOF_SCHEMA, {
            kind: 'b',
            bar: 'world',
            extra: 'drop',
          }),
        ).toEqual({ kind: 'b', bar: 'world' });
      });
    });
  });

  describe('an option whose additionalProperties: false forbids a key of the data', () => {
    const options: RJSFSchema[] = [
      { properties: { a: { type: 'string' }, b: { type: 'string' } }, additionalProperties: false },
      { properties: { a: { type: 'string' }, d: { type: 'string' } } },
    ];
    const schema: RJSFSchema = { type: 'object', oneOf: options };
    const formData = { a: 'x', b: 'y', z: 1 };
    it.each([
      ['precompiled', buildPrecompiledValidator(schema)],
      ['runtime', customizeValidator()],
    ])('omitExtraData() keeps the option a field shows for the data, under a %s validator', (_, validator) => {
      const schemaUtils = createSchemaUtils({ validator }, schema);
      expect(schemaUtils.getClosestMatchingOption(formData, options)).toBe(1);
      // `z` stays, since `{ a: 'x' }` alone matches both options and fails the `oneOf` the data meets (#6096)
      const omitted = schemaUtils.omitExtraData(schema, formData);
      expect(omitted).toEqual({ a: 'x', z: 1 });
      expect(validator.isValid(schema, omitted, schema)).toBe(true);
    });
  });

  describe('a oneOf whose options a merged or derived field reads (#6096)', () => {
    const string: RJSFSchema = { type: 'string' };
    it.each<[string, RJSFSchema, unknown, unknown]>([
      [
        'a oneOf inside the option a field shows',
        {
          type: 'object',
          properties: { a: string },
          oneOf: [
            {
              oneOf: [
                { type: 'object', properties: { c: string }, required: ['c'] },
                { type: 'object', properties: { d: string }, required: ['d'] },
              ],
            },
            { required: ['q'], properties: { q: string } },
          ],
        },
        { a: 'x', c: 'c' },
        { a: 'x', c: 'c' },
      ],
      [
        'a property declared in two places, each with a oneOf of its own',
        {
          type: 'object',
          properties: {
            o: {
              type: 'object',
              properties: { a: string },
              oneOf: [{ properties: { a: {} }, required: ['a'], additionalProperties: false }, {}],
            },
          },
          allOf: [{ properties: { o: { oneOf: [{ required: ['a'] }, { required: ['nope'] }] } } }],
        },
        { o: { a: 'x', z: 1 } },
        { o: { a: 'x', z: 1 } },
      ],
      [
        'an object put back whose field shows an option of a list of its own',
        {
          type: 'object',
          properties: {
            a: string,
            p: {
              type: 'object',
              oneOf: [{ not: { required: ['q'] } }, { required: ['q'] }],
            },
          },
          oneOf: [{ properties: { a: {} }, additionalProperties: false }, {}],
        },
        { a: 'x', p: { w: 1 } },
        { a: 'x', p: { w: 1 } },
      ],
    ])('omitExtraData() reads each option from the root for %s', (_, schema, formData, expected) => {
      const validator = buildPrecompiledValidator(schema);
      const omitted = createSchemaUtils({ validator }, schema).omitExtraData(schema, formData);
      expect(omitted).toEqual(expected);
      expect(validator.isValid(schema, omitted, schema)).toBe(true);
    });

    it('omitExtraData() leaves a oneOf whose options have no place in the root unchecked, rather than throwing', () => {
      // `o` is declared by an option of each of two lists, so the field merges its two `oneOf`s into one list of
      // pairs, which the root holds nowhere
      const schema: RJSFSchema = {
        type: 'object',
        oneOf: [
          {
            properties: {
              o: {
                type: 'object',
                properties: { a: string },
                oneOf: [{ properties: { a: {} }, required: ['a'], additionalProperties: false }, {}],
              },
            },
          },
          { required: ['q'] },
        ],
        allOf: [
          {
            oneOf: [
              {
                properties: { o: { properties: { b: string }, oneOf: [{ required: ['a'] }, { required: ['nope'] }] } },
              },
              { required: ['zz'] },
            ],
          },
        ],
      };
      const formData = { o: { a: 'x', z: 1 } };
      const precompiled = createSchemaUtils({ validator: buildPrecompiledValidator(schema) }, schema);
      const runtime = createSchemaUtils({ validator: customizeValidator() }, schema);

      expect(precompiled.omitExtraData(schema, formData)).toEqual({ o: { a: 'x' } });
      expect(runtime.omitExtraData(schema, formData)).toEqual({ o: { a: 'x' } });
    });
  });

  describe('$ref options (branches defined via $ref to strict definitions)', () => {
    let schemaUtils: SchemaUtilsType;

    beforeAll(() => {
      schemaUtils = createSchemaUtils(
        { validator: buildPrecompiledValidator(STRICT_ONEOF_REF_SCHEMA) },
        STRICT_ONEOF_REF_SCHEMA,
      );
    });

    describe('omitExtraData()', () => {
      it('does not throw when formData contains extra keys', () => {
        expect(() =>
          schemaUtils.omitExtraData(STRICT_ONEOF_REF_SCHEMA, {
            kind: 'a',
            foo: 'hello',
            extra: 'drop',
          }),
        ).not.toThrow();
      });

      it('drops extra keys when formData matches the first $ref branch', () => {
        expect(
          schemaUtils.omitExtraData(STRICT_ONEOF_REF_SCHEMA, {
            kind: 'a',
            foo: 'hello',
            extra: 'drop',
          }),
        ).toEqual({ kind: 'a', foo: 'hello' });
      });

      it('drops extra keys when formData matches the second $ref branch', () => {
        expect(
          schemaUtils.omitExtraData(STRICT_ONEOF_REF_SCHEMA, {
            kind: 'b',
            bar: 'world',
            extra: 'drop',
          }),
        ).toEqual({ kind: 'b', bar: 'world' });
      });
    });
  });
  describe('an option whose schema dependencies the user fills in one at a time', () => {
    /** A form applies a dependency once its key has a value, so the option is scored with whichever subset of them
     * the data has filled in, not only with none or all of them applied
     */
    const DEPENDENCY_ONEOF_SCHEMA: RJSFSchema = {
      type: 'object',
      oneOf: [
        {
          type: 'object',
          properties: { a: { type: 'string' }, b: { type: 'string' } },
          dependencies: {
            a: { properties: { a2: { type: 'string' } } },
            b: { properties: { b2: { type: 'string' } } },
          },
        },
        { type: 'object', properties: { z: { type: 'number' } } },
      ],
    };

    it.each([[{}], [{ a: 'q' }], [{ b: 'r' }], [{ a: 'q', b: 'r' }]])(
      'scores the option it retrieved for %s',
      (formData) => {
        const validator = buildPrecompiledValidator(DEPENDENCY_ONEOF_SCHEMA);
        const schemaUtils = createSchemaUtils({ validator }, DEPENDENCY_ONEOF_SCHEMA);
        const options = DEPENDENCY_ONEOF_SCHEMA.oneOf as RJSFSchema[];
        // `MultiSchemaField` scores the option it retrieved and then validates it by its place in the root, which
        // does not depend on which of the dependencies the data has filled in
        const chosen = schemaUtils.getClosestMatchingOption(formData, options, 0);
        const retrieved = schemaUtils.retrieveSchema(options[chosen], formData);
        expect(
          validator.isValid(getValidationTarget(retrieved, DEPENDENCY_ONEOF_SCHEMA), formData, DEPENDENCY_ONEOF_SCHEMA),
        ).toBe(true);
      },
    );
  });
  it('compiles the option for empty data past the limit when an `allOf` entry has `dependencies`', () => {
    const option: RJSFSchema = {
      type: 'object',
      allOf: [
        { properties: { a: {} }, dependencies: { a: { properties: { dep_a: {} } } } },
        { properties: { b: {} }, dependencies: { b: { properties: { dep_b: {} } } } },
        ...Array.from({ length: 9 }, (_, i): RJSFSchema => ({
          if: { required: [`if_k${i}`] },
          then: { properties: { [`k${i}`]: { type: 'string' } } },
        })),
      ],
    };
    const root: RJSFSchema = {
      type: 'object',
      oneOf: [option, { type: 'object', properties: { z: { type: 'number' } } }],
    };
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const validator = buildPrecompiledValidator(root);
    // The validation schemas are read off the schema graph, whose list grows with the conditions rather than with
    // their combinations, so there is no limit to warn about
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
    const retrieved = createSchemaUtils({ validator }, root).retrieveSchema(option, {});
    // The first render scores and checks the option as empty data selects it, with no dependency or `then` applied
    expect(validator.isValid(getValidationTarget(retrieved, root), {}, root)).toBe(true);
  });
  it.each<[RJSFSchema['dependencies']]>([[{ a: ['b'] }], [{ a: ['b'], b: { properties: { c: {} } } }]])(
    'compiles the option for empty data when it has a property dependency %j',
    (dependencies) => {
      const option: RJSFSchema = { type: 'object', properties: { a: {}, b: {} }, dependencies };
      const root: RJSFSchema = {
        type: 'object',
        oneOf: [option, { type: 'object', properties: { z: { type: 'number' } } }],
      };
      const validator = buildPrecompiledValidator(root);
      const retrieved = createSchemaUtils({ validator }, root).retrieveSchema(option, {});
      expect(validator.isValid(getValidationTarget(retrieved, root), {}, root)).toBe(true);
    },
  );
  describe('an option with an `if` that has no `else`', () => {
    /** Until the data satisfies the `if`, a form renders the option without its `then`, so that schema has to be
     * compiled as well as the one with `then` applied
     */
    const options: RJSFSchema[] = [
      {
        type: 'object',
        properties: { a: { type: 'string' } },
        if: { properties: { a: { const: 'x' } }, required: ['a'] },
        then: { properties: { extra: { type: 'string' } } },
      },
      { type: 'object', properties: { z: { type: 'number' } } },
    ];
    const CONDITIONAL_ONEOF_SCHEMA: RJSFSchema = { type: 'object', oneOf: options };

    it.each([[{}], [{ a: 'q' }], [{ a: 'x' }]])('scores the option it retrieved for %s', (formData) => {
      const validator = buildPrecompiledValidator(CONDITIONAL_ONEOF_SCHEMA);
      const schemaUtils = createSchemaUtils({ validator }, CONDITIONAL_ONEOF_SCHEMA);
      const chosen = schemaUtils.getClosestMatchingOption(formData, options, 0);
      const retrieved = schemaUtils.retrieveSchema(options[chosen], formData);
      // the option the data selects has a compiled validator even when the `if` doesn't hold
      expect(
        validator.isValid(getValidationTarget(retrieved, CONDITIONAL_ONEOF_SCHEMA), formData, CONDITIONAL_ONEOF_SCHEMA),
      ).toBe(true);
    });
  });
  describe.each<[string, RJSFSchema, object[]]>([
    [
      'an own `then` merged over the rest before an `allOf`',
      {
        type: 'object',
        properties: { a: { type: 'string', maxLength: 10, title: 'A' } },
        if: { properties: { b: { const: 'x' } }, required: ['b'] },
        then: { properties: { a: { maxLength: 20, title: 'A2' } } },
        allOf: [{ properties: { b: { type: 'string' } } }],
      },
      [{}, { b: 'x' }, { b: 'q' }],
    ],
    [
      'an `else: false`',
      {
        type: 'object',
        properties: { a: { type: 'string' } },
        if: { properties: { a: { const: 'x' } }, required: ['a'] },
        then: { properties: { extra: { type: 'string' } } },
        else: false,
      },
      [{ a: 'x' }, { a: 'q' }],
    ],
    [
      'a `then: false` next to an `else`',
      {
        type: 'object',
        properties: { a: { type: 'string' } },
        if: { properties: { a: { const: 'x' } }, required: ['a'] },
        then: false,
        else: { properties: { other: { type: 'number' } } },
      },
      [{ a: 'x' }, { a: 'q' }],
    ],
    [
      'a one-sided `if` next to `dependencies` in an `allOf` entry',
      {
        type: 'object',
        allOf: [
          {
            title: 'base',
            properties: { p: { type: 'string' }, q: { type: 'string' }, r: { type: 'string' } },
            dependencies: { p: { title: 'fromDep', required: ['r'] } },
            if: { properties: { p: { const: 'x' } }, required: ['p'] },
            then: { title: 'fromThen', required: ['q'] },
          },
        ],
      },
      [
        { p: 'x', q: 'a', r: 'b' },
        { p: 'y', r: 'b' },
      ],
    ],
    [
      'more one-sided conditions in an `allOf` than are combined, some of them `else`-only',
      {
        type: 'object',
        allOf: Array.from({ length: 9 }, (_, i) => ({
          if: { properties: { [`k${i}`]: { const: 'x' } }, required: [`k${i}`] },
          [i < 5 ? 'then' : 'else']: { properties: { [`v${i}`]: { type: 'string' } } },
        })),
      },
      [{}, { k0: 'x' }, { k5: 'x' }],
    ],
    [
      'more one-sided conditions in an `allOf` than are combined, some of them with an `if` empty data satisfies',
      {
        type: 'object',
        allOf: Array.from({ length: 9 }, (_, i) => ({
          if:
            i < 5
              ? { properties: { [`k${i}`]: { const: 'x' } } }
              : { properties: { [`k${i}`]: { const: 'x' } }, required: [`k${i}`] },
          then: { properties: { [`v${i}`]: { type: 'string' } } },
        })),
      },
      [{}, { k0: 'x' }, { k5: 'x' }],
    ],
    [
      'one-sided conditions in an `allOf`, some of them with an `if` empty data satisfies',
      {
        type: 'object',
        allOf: Array.from({ length: 4 }, (_, i) => ({
          if:
            i < 2
              ? { properties: { [`k${i}`]: { const: 'x' } } }
              : { properties: { [`k${i}`]: { const: 'x' } }, required: [`k${i}`] },
          then: { properties: { [`v${i}`]: { type: 'string' } } },
        })),
      },
      [{}, { k0: 'q' }, { k2: 'x' }],
    ],
    [
      'more one-sided conditions in its `dependencies` than are combined',
      {
        type: 'object',
        properties: Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`k${i}`, { type: 'string' }])),
        dependencies: Object.fromEntries(
          Array.from({ length: 9 }, (_, i) => [
            `k${i}`,
            {
              if: { properties: { [`k${i}`]: { const: 'x' } }, required: [`k${i}`] },
              then: { properties: { [`v${i}`]: { type: 'string' } } },
            },
          ]),
        ),
      },
      [{}, { k0: 'x' }, { k3: 'x' }, { k8: 'q' }],
    ],
    [
      'more schema dependencies holding a condition than are combined',
      {
        type: 'object',
        properties: Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`k${i}`, { type: 'string' }])),
        dependencies: Object.fromEntries(
          Array.from({ length: 8 }, (_, i) => [
            `k${i}`,
            {
              properties: { [`p${i}`]: { type: 'string' } },
              if: { properties: { [`k${i}`]: { const: 'x' } }, required: [`k${i}`] },
              then: { properties: { [`v${i}`]: { type: 'string' } } },
            },
          ]),
        ),
      },
      [{}, { k0: 'q' }, { k0: 'x' }],
    ],
  ])('an option with %s', (_, option, formDatas) => {
    const schema: RJSFSchema = {
      type: 'object',
      oneOf: [option, { type: 'object', properties: { z: { type: 'number' } }, required: ['z'] }],
    };
    it.each(formDatas.map((formData) => [formData]))(
      'has a compiled validator for the form it retrieves for %s',
      (formData) => {
        const validator = buildPrecompiledValidator(schema);
        const schemaUtils = createSchemaUtils({ validator }, schema);
        const retrieved = schemaUtils.retrieveSchema(option, formData);
        expect(() => validator.isValid(getValidationTarget(retrieved, schema), formData, schema)).not.toThrow();
      },
    );
  });
  describe('a retrieved option validated by its place in the root', () => {
    /** The options carry an `$id`, which is what a validator keys the function it compiles by, so a retrieved option
     * validated under it would be answered by the function compiled for the option as declared
     */
    const ID_ONEOF_SCHEMA: RJSFSchema = {
      type: 'object',
      oneOf: [
        { $id: 'http://e.com/a.json', type: 'object', properties: { a: { type: 'string' } } },
        { $id: 'http://e.com/b.json', type: 'object', properties: { b: { type: 'number' } } },
      ],
    };

    it('is compiled as the pointer MultiSchemaField validates it with, whatever $id it carries', () => {
      const validator = buildPrecompiledValidator(ID_ONEOF_SCHEMA);
      const schemaUtils = createSchemaUtils({ validator }, ID_ONEOF_SCHEMA);
      // `MultiSchemaField` keeps the chosen option while the data still fits it, which asks the validator for the
      // option it retrieved rather than for a scoring form of it
      const retrieved = schemaUtils.retrieveSchema(ID_ONEOF_SCHEMA.oneOf![0] as RJSFSchema, { a: 'x' });
      const target = getValidationTarget(retrieved, ID_ONEOF_SCHEMA);
      expect(target).toEqual({ $ref: '#/oneOf/0' });
      expect(validator.isValid(target, { a: 'x' }, ID_ONEOF_SCHEMA)).toBe(true);
      expect(validator.isValid(target, { a: 5 }, ID_ONEOF_SCHEMA)).toBe(false);
    });

    it('is compiled for an option that carries no $id of its own', () => {
      const anonymous: RJSFSchema = {
        type: 'object',
        oneOf: [
          { type: 'object', properties: { a: { type: 'string' } } },
          { type: 'object', properties: { b: { type: 'number' } } },
        ],
      };
      const validator = buildPrecompiledValidator(anonymous);
      const schemaUtils = createSchemaUtils({ validator }, anonymous);
      const retrieved = schemaUtils.retrieveSchema(anonymous.oneOf![1] as RJSFSchema, { b: 1 });
      expect(validator.isValid(getValidationTarget(retrieved, anonymous), { b: 1 }, anonymous)).toBe(true);
    });
  });

  describe('an option holding a relative $ref to a resource the root embeds', () => {
    const rootSchema: RJSFSchema = {
      $id: 'https://example.com/root.json',
      definitions: { kinds: { $id: 'kinds.json', definitions: { cat: { const: 'cat' }, dog: { const: 'dog' } } } },
      type: 'object',
      properties: {
        pet: {
          type: 'object',
          oneOf: [
            {
              properties: { kind: { $ref: 'kinds.json#/definitions/cat' }, meow: { type: 'string', default: 'm' } },
              required: ['kind'],
            },
            {
              properties: { kind: { $ref: 'kinds.json#/definitions/dog' }, bark: { type: 'string', default: 'b' } },
              required: ['kind'],
            },
          ],
        },
      },
    };
    it('picks the option the data matches, with the runtime validator and with the precompiled one', () => {
      const runtime = createSchemaUtils({ validator: customizeValidator() }, rootSchema);
      const precompiled = createSchemaUtils({ validator: buildPrecompiledValidator(rootSchema) }, rootSchema);
      for (const schemaUtils of [runtime, precompiled]) {
        expect(schemaUtils.getDefaultFormState(rootSchema, { pet: { kind: 'dog' } })).toEqual({
          pet: { kind: 'dog', bark: 'b' },
        });
      }
    });
  });

  describe('a field whose defaults cycle (#5916)', () => {
    // The `else` fills the `'e'` that selects the `then`, whose `'d'` selects the `else` again; the `then` rejects the
    // `{ a: 'e' }` the `else` fills where it requires `z`
    const takesBack: RJSFSchema = {
      type: 'object',
      properties: { a: { type: 'string' } },
      if: { properties: { a: { const: 'e' } }, required: ['a'] },
      then: { properties: { a: { default: 'd' }, t: { type: 'number', default: 1 } } },
      else: { properties: { a: { default: 'e' } } },
    };
    const requiringZ: RJSFSchema = { ...takesBack, then: { ...(takesBack.then as RJSFSchema), required: ['z'] } };
    const number = (conditional: RJSFSchema): RJSFSchema => ({
      type: 'object',
      properties: { x: { type: 'number', default: 5, ...conditional } },
    });
    it.each<[string, RJSFSchema, unknown]>([
      ['whose passes both meet their if', takesBack, { a: 'e' }],
      ['one of whose passes its then rejects', requiringZ, { a: 'd', t: 1 }],
      ['of a number whose then rejects its default', number({ if: { maximum: 7 }, then: { const: 10 } }), { x: 10 }],
      ['of a number whose else rejects its default', number({ if: { minimum: 7 }, else: { const: 10 } }), { x: 10 }],
      ['on a property', { type: 'object', properties: { p: requiringZ } }, { p: { a: 'd', t: 1 } }],
    ])('fills %s as the runtime validator does', (_, schema, expected) => {
      const precompiled = createSchemaUtils({ validator: buildPrecompiledValidator(schema) }, schema);
      const runtime = createSchemaUtils({ validator: customizeValidator() }, schema);
      expect(precompiled.getDefaultFormState(schema, {})).toEqual(expected);
      expect(runtime.getDefaultFormState(schema, {})).toEqual(expected);
    });
  });

  describe('a boolean if', () => {
    const branches: RJSFSchema = {
      then: { properties: { t: { type: 'string', default: 't' } } },
      else: { properties: { e: { type: 'string', default: 'e' } } },
    };
    it.each<[string, RJSFSchema, unknown]>([
      ['true', { type: 'object', properties: { a: { type: 'string' } }, if: true, ...branches }, { a: 'x', t: 't' }],
      ['false', { type: 'object', properties: { a: { type: 'string' } }, if: false, ...branches }, { a: 'x', e: 'e' }],
      [
        'true on a property',
        {
          type: 'object',
          properties: { p: { type: 'object', properties: { a: { type: 'string' } }, if: true, ...branches } },
        },
        { p: { a: 'x', t: 't' } },
      ],
    ])('takes the branch an if of %s takes, which needs no compiled function', (_, schema, expected) => {
      const schemaUtils = createSchemaUtils({ validator: buildPrecompiledValidator(schema) }, schema);
      const formData = 'p' in (schema.properties ?? {}) ? { p: { a: 'x' } } : { a: 'x' };
      expect(schemaUtils.getDefaultFormState(schema, formData)).toEqual(expected);
    });
  });
});

describe('an option whose patternProperties or additionalProperties take keys from the form data', () => {
  /** Retrieving an option against the data stubs each key its `patternProperties` or `additionalProperties` take into
   * its `properties`. Those stubs only render the keys: options are scored and checked without them, so the precompiled
   * and live validators validate the same schema, and the keyword that takes a key decides its value
   */
  function rootFor(options: RJSFSchema[], discriminator?: string): RJSFSchema {
    const v: RJSFSchema = { oneOf: options };
    if (discriminator) {
      v.discriminator = { propertyName: discriminator };
    }
    return { type: 'object', properties: { v } };
  }

  /** The option the precompiled and the live validator each pick for `data`, scoring the options retrieved against
   * it as `MultiSchemaField` does, through both `getFirstMatchingOption()` and `getClosestMatchingOption()`
   */
  function picks(options: RJSFSchema[], data: unknown, discriminator?: string) {
    const root = rootFor(options, discriminator);
    return [buildPrecompiledValidator(root), customizeValidator()].map((validator) => {
      const schemaUtils = createSchemaUtils({ validator }, root);
      const retrieved = options.map((option) => schemaUtils.retrieveSchema(option, data));
      return [
        schemaUtils.getFirstMatchingOption(data, retrieved, discriminator),
        schemaUtils.getClosestMatchingOption(data, retrieved, 0, discriminator),
      ];
    });
  }

  it('does not let the `{ type: "null" }` stub of a key `additionalProperties: false` forbids match it', () => {
    // Option 0 forbids `other`, which its `{ type: 'null' }` stub would accept, so option 1 is picked
    const options: RJSFSchema[] = [
      {
        type: 'object',
        properties: { id: { type: 'string' } },
        patternProperties: { '^s_': { type: 'string' } },
        additionalProperties: false,
      },
      { type: 'object', properties: { other: {} } },
    ];
    expect(picks(options, { other: null })).toEqual([
      [1, 1],
      [1, 1],
    ]);
  });
  it('applies the `not` a guessed-type stub drops', () => {
    // `{ k: 'x' }` breaks option 1's `additionalProperties`, whose `not` its stub for `k` drops, so option 2 is picked
    const options: RJSFSchema[] = [
      { type: 'object', properties: { q: { type: 'number' } } },
      { type: 'object', properties: { id: { type: 'string' } }, additionalProperties: { not: { const: 'x' } } },
      { type: 'object', properties: { k: { const: 'x' } } },
    ];
    expect(picks(options, { k: 'x' })).toEqual([
      [2, 2],
      [2, 2],
    ]);
    // No option names `k`, which option 1 takes through its `additionalProperties` alone, so no option matches and
    // `getFirstMatchingOption()` falls back to option 0, where scoring picks option 1
    expect(picks(options, { k: 'y' })).toEqual([
      [0, 1],
      [0, 1],
    ]);
  });
  it('does not count a key holding undefined as one the option takes', () => {
    const options: RJSFSchema[] = [
      { type: 'object', properties: { q: { type: 'number' } } },
      { type: 'object', properties: { a: { type: 'string' } }, additionalProperties: true },
    ];
    // A key holding undefined is no key, as `required` reads it, so `z` names nothing option 1 declares
    const [precompiled, live] = picks(options, { z: undefined });
    expect(precompiled[0]).toBe(0);
    expect(live[0]).toBe(0);
    expect(precompiled[1]).toBe(live[1]);
    // Nor does a defined `z`, which option 1 takes through its `additionalProperties` alone, so no option matches and
    // `getFirstMatchingOption()` falls back to option 0, where scoring picks option 1
    expect(picks(options, { z: 'set' })).toEqual([
      [0, 1],
      [0, 1],
    ]);
    // An option that declares no names of its own is not asked for one, so it takes data whose only key holds
    // undefined as it takes `{}`
    const mapOnly: RJSFSchema[] = [options[0], { type: 'object', additionalProperties: true }];
    const [precompiledMap, liveMap] = picks(mapOnly, { z: undefined });
    expect(precompiledMap[0]).toBe(1);
    expect(liveMap[0]).toBe(1);
    expect(precompiledMap[1]).toBe(liveMap[1]);
    expect(picks(mapOnly, { z: 'set' })).toEqual([
      [1, 1],
      [1, 1],
    ]);
  });
  it('scores an option with a `required` by the schema the parse records for a key it takes', () => {
    const options: RJSFSchema[] = [
      { type: 'number' },
      {
        type: 'object',
        properties: { id: { type: 'string' } },
        required: ['id'],
        additionalProperties: { type: 'string' },
      },
    ];
    expect(picks(options, { id: 'a', k: 'v' })).toEqual([
      [1, 1],
      [1, 1],
    ]);
  });
  it('scores an option whose discriminator is only a stub for the key of the data, rather than checking the stub', () => {
    const options: RJSFSchema[] = [
      { type: 'object', properties: { kind: { const: 'a' } } },
      { type: 'object', properties: { x: {} }, additionalProperties: { not: { const: 'zzz' } } },
    ];
    // Option 1 doesn't declare `kind`, and its `additionalProperties` rejects `'zzz'`, which the stub would accept
    const [precompiled, live] = picks(options, { kind: 'zzz' }, 'kind');
    expect(precompiled[0]).toBe(0);
    expect(live[0]).toBe(0);
    // When no option validates, `getClosestMatchingOption()` falls back to a score that still counts the stub; both
    // validators agree on it
    expect(precompiled[1]).toBe(live[1]);
    expect(picks(options, { kind: 'a' }, 'kind')).toEqual([
      [0, 0],
      [0, 0],
    ]);
  });
  it('does not take a stubbed discriminator as a simple discriminator match either', () => {
    // Option 1's stub for `kind` keeps the `enum` of its `additionalProperties` but drops the `not` that rejects 'a'
    const options: RJSFSchema[] = [
      { type: 'object', properties: { kind: { const: 'b' } } },
      { type: 'object', properties: { x: {} }, additionalProperties: { enum: ['a', 'b'], not: { const: 'a' } } },
      { type: 'object', properties: { kind: { type: 'string' } } },
    ];
    const [precompiled, live] = picks(options, { kind: 'a' }, 'kind');
    expect(precompiled[0]).toBe(2);
    expect(live[0]).toBe(2);
  });
  it('scores and checks an option without the stubs retrieved into a property a pattern also matches', () => {
    const options: RJSFSchema[] = [
      {
        type: 'object',
        properties: { s_cfg: { type: 'object' } },
        patternProperties: { '^s_': { type: 'object', additionalProperties: { type: 'string' } } },
      },
      { type: 'number' },
    ];
    const data = { s_cfg: { inner: 'x' } };
    expect(picks(options, data)).toEqual([
      [0, 0],
      [0, 0],
    ]);
    const root = rootFor(options);
    const validator = buildPrecompiledValidator(root);
    const retrieved = createSchemaUtils({ validator }, root).retrieveSchema(options[0], data);
    expect(validator.isValid(getValidationTarget(retrieved, root), data, root)).toBe(true);
  });
  it('checks a retrieved option that carries an `$id` as MultiSchemaField does when a switch is declined', () => {
    const options: RJSFSchema[] = [
      { $id: 'http://e.com/opt.json', type: 'object', additionalProperties: { type: 'string' } },
      { type: 'number' },
    ];
    const root = rootFor(options);
    const validator = buildPrecompiledValidator(root);
    const live = customizeValidator();
    for (const data of [{ k: 'v' }, { k: 1 }]) {
      const chosen = createSchemaUtils({ validator: live }, root).retrieveSchema(options[0], data);
      // Checked as `MultiSchemaField` checks it, by its place in the root, which no stub or `$id` changes
      const checked = getValidationTarget(chosen, root);
      expect(validator.isValid(checked, data, root)).toBe(live.isValid(checked, data, root));
    }
    expect(picks(options, { k: 'v' })).toEqual([
      [0, 0],
      [0, 0],
    ]);
  });
  it.each([
    [{ id: 'a', s_na: 'xx' }, 0],
    [{ name: 'a', s_na: 'x' }, 2],
    [{ kind: 'extra', n: 1 }, 1],
    [{ kind: 'extra', n: 'one', name: 'b' }, 2],
    [{ name: 'a' }, 2],
  ])('picks the same option for %j with either validator', (data, expected) => {
    const options: RJSFSchema[] = [
      {
        type: 'object',
        properties: { id: { type: 'string' } },
        patternProperties: { '^s_': { type: 'string' }, '^s_n': { minLength: 2 } },
        additionalProperties: false,
      },
      { type: 'object', properties: { kind: { const: 'extra' } }, additionalProperties: { type: 'number' } },
      { type: 'object', properties: { name: { type: 'string' } } },
      { type: 'number' },
    ];
    expect(picks(options, data)).toEqual([
      [expected, expected],
      [expected, expected],
    ]);
  });
  /** Whether the first option, retrieved against `data`, passes the check `MultiSchemaField` runs when a switch is
   * declined, answered by the precompiled and the live validator
   */
  function declineChecks(options: RJSFSchema[], data: unknown, discriminator?: string) {
    const root = rootFor(options, discriminator);
    return [buildPrecompiledValidator(root), customizeValidator()].map((validator) => {
      const retrieved = createSchemaUtils({ validator }, root).retrieveSchema(options[0], data);
      return validator.isValid(getValidationTarget(retrieved, root), data, root);
    });
  }
  it.each<[string, RJSFSchema, object]>([
    [
      'an `allOf` entry',
      {
        allOf: [
          { type: 'object', properties: { id: { type: 'string', maxLength: 2 } } },
          { patternProperties: { '^s_': { type: 'string' } } },
        ],
      },
      { id: 'abc', s_x: 'v' },
    ],
    [
      'the rest of a schema whose `then` takes extra keys',
      {
        type: 'object',
        properties: { id: { type: 'string', maxLength: 2 } },
        if: { required: ['id'] },
        then: { additionalProperties: { type: 'string' } },
      },
      { id: 'abcdef', k: 'v' },
    ],
  ])('keeps a property declared by %s, rather than taking it as a stub another part stubbed', (_, first, data) => {
    // The declared `id` is too long, so option 0 fails and option 1 is picked
    const options: RJSFSchema[] = [first, { type: 'object', properties: { id: { type: 'string' } } }];
    expect(picks(options, data)).toEqual([
      [1, 1],
      [1, 1],
    ]);
    expect(declineChecks(options, data)).toEqual([false, false]);
  });
  it('takes a discriminator declared in one `allOf` entry as declared when another entry takes extra keys', () => {
    const base: RJSFSchema = {
      type: 'object',
      properties: { name: { type: 'string' } },
      additionalProperties: { type: 'string' },
    };
    const options: RJSFSchema[] = [
      { allOf: [base, { properties: { kind: { const: 'a' } } }] },
      { allOf: [base, { properties: { kind: { const: 'b' } } }] },
    ];
    const data = { kind: 'b', name: 'x' };
    expect(picks(options, data, 'kind')).toEqual([
      [1, 1],
      [1, 1],
    ]);
    expect(declineChecks(options, data, 'kind')).toEqual([false, false]);
  });
  it('throws for a stubbed schema handed to it as it stands, as for any schema the parse never saw', () => {
    const options: RJSFSchema[] = [
      { type: 'object', properties: { id: { type: 'string' } }, patternProperties: { '^s_': { type: 'string' } } },
      { type: 'number' },
    ];
    const root = rootFor(options);
    const validator = buildPrecompiledValidator(root);
    const stubbed = createSchemaUtils({ validator }, root).retrieveSchema(options[0], { s_a: 'x' });
    expect(() => validator.isValid(stubbed, { s_a: 'x' }, root)).toThrow(/No precompiled validator function was found/);
    expect(() => validator.isValid({ type: 'string', minLength: 99 }, 'x', root)).toThrow(
      /No precompiled validator function was found/,
    );
  });
});

// `findSelectedOptionInXxxOf()` validates each option as `retrieveSchema()` hands it out, which can be a new object once
// the data gives it a stub, an `allOf` or an `if`/`then` to resolve, so the compile list has to hold what it asks for
describe('findFieldInSchema() through options with no discriminator', () => {
  const optionA: RJSFSchema = { type: 'object', properties: { a: { type: 'string', title: 'A' } }, required: ['a'] };
  const optionB: RJSFSchema = { type: 'object', properties: { b: { type: 'number', title: 'B' } }, required: ['b'] };
  const nested = (thing: RJSFSchema, rest: RJSFSchema = {}): RJSFSchema => ({
    type: 'object',
    properties: { thing },
    ...rest,
  });

  it.each<[string, RJSFSchema, string, unknown, string]>([
    ['with data', nested({ type: 'object', anyOf: [optionA, optionB] }), 'thing.b', { thing: { b: 1 } }, 'B'],
    ['with no data', nested({ type: 'object', anyOf: [optionA, optionB] }), 'thing.a', undefined, 'A'],
    [
      'written as $refs',
      nested(
        { type: 'object', anyOf: [{ $ref: '#/definitions/A' }, { $ref: '#/definitions/B' }] },
        { definitions: { A: optionA, B: optionB } },
      ),
      'thing.b',
      { thing: { b: 1 } },
      'B',
    ],
    [
      'whose extra keys the data stubs',
      nested({
        type: 'object',
        anyOf: [
          { ...optionA, additionalProperties: { type: 'string' } },
          { ...optionB, additionalProperties: { type: 'string' } },
        ],
      }),
      'thing.b',
      { thing: { b: 1, z: 'q' } },
      'B',
    ],
    [
      'with an allOf to resolve',
      nested({ type: 'object', anyOf: [{ allOf: [optionA] }, { allOf: [optionB] }] }),
      'thing.b',
      { thing: { b: 1 } },
      'B',
    ],
    [
      'with an if/then to resolve',
      nested({
        type: 'object',
        anyOf: [
          optionA,
          {
            type: 'object',
            properties: { b: { type: 'number' } },
            if: { required: ['b'] },
            then: { properties: { c: { type: 'string', title: 'C' } } },
          },
        ],
      }),
      'thing.c',
      { thing: { b: 1, c: 'x' } },
      'C',
    ],
  ])('finds the same field as a live validator, for options %s', (_, schema, path, formData, title) => {
    const live = createSchemaUtils({ validator: customizeValidator() }, schema);
    const precompiled = createSchemaUtils({ validator: buildPrecompiledValidator(schema) }, schema);

    expect(precompiled.findFieldInSchema(schema, path, formData).field?.title).toBe(title);
    expect(precompiled.findFieldInSchema(schema, path, formData)).toEqual(
      live.findFieldInSchema(schema, path, formData),
    );
  });
});

describe('the errors of a precompiled validator handed its root resolved for the data, as live validation hands it', () => {
  it('are named by the fields of the root it was built for', () => {
    const schema: RJSFSchema = {
      type: 'object',
      allOf: [
        {
          properties: {
            // Checked outside the options, so the first matches and each validator reports the error on `x`
            q: {
              type: 'object',
              oneOf: [
                { properties: { x: { type: 'string', title: 'X' } } },
                { properties: { y: { type: 'number' } }, required: ['y'] },
              ],
              patternProperties: { '^x$': { minLength: 3 } },
            },
          },
        },
      ],
    };
    const validator = buildPrecompiledValidator(schema);
    const formData = { q: { x: 'x' } };
    const { errors } = validator.validateFormData(
      formData,
      createSchemaUtils({ validator }, schema).retrieveSchema(schema, formData),
    );
    expect(errors).toContainEqual(expect.objectContaining({ property: '.q.x', title: 'X' }));
  });
});

describe('omitExtraData() checking the data a oneOf needs a dropped key back for (#6096)', () => {
  const string: RJSFSchema = { type: 'string' };

  const row: RJSFSchema = { type: 'object', properties: { a: string } };
  const list: RJSFSchema = { type: 'array', items: row };

  it.each<[string, RJSFSchema, unknown, unknown]>([
    ['the items of a property', row, { a: 'x', z: 1 }, { a: 'x' }],
    ['a property', list, [{ a: 'x', z: 1 }], [{ a: 'x' }]],
  ])('omits from %s as before, unchecked, under a precompiled validator', (_, subschema, formData, expected) => {
    const root: RJSFSchema = { type: 'object', properties: { l: list } };
    const utils = createSchemaUtils({ validator: buildPrecompiledValidator(root) }, root);

    expect(utils.omitExtraData(subschema, formData)).toEqual(expected);
  });

  it.each<[string, Record<string, unknown>, unknown]>([
    ['useDefaults', { useDefaults: true }, { age: '12', a: 'x', z: 1 }],
    ['coerceTypes', { coerceTypes: true }, { age: '12', a: 'x', z: 1 }],
    // Ajv removes `z` from both copies it checks, so it finds nothing the drop adds, and `z` is dropped as before
    ['removeAdditional', { removeAdditional: 'all' }, { age: '12', a: 'x' }],
  ])(
    'changes neither the data passed nor the result where Ajv %s writes to what it validates',
    (_, overrides, kept) => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: { age: { type: 'number' }, d: { type: 'string', default: 'dd' }, a: string },
        oneOf: [{ properties: { age: {}, d: {}, a: {} }, required: ['a'], additionalProperties: false }, {}],
      };
      const formData = { age: '12', a: 'x', z: 1 };
      const validator = customizeValidator({ ajvOptionsOverrides: overrides });

      const result = createSchemaUtils({ validator }, schema).omitExtraData(schema, formData);

      expect(result).toEqual(kept);
      expect(formData).toEqual({ age: '12', a: 'x', z: 1 });
    },
  );

  it('validates the form a constant few times, however many rows only data of a hidden option would fix', () => {
    const schema: RJSFSchema = {
      type: 'array',
      items: {
        type: 'object',
        oneOf: [
          { title: 'A', properties: { x: string }, required: ['x'], not: { required: ['y'] } },
          { title: 'B', properties: { y: string }, required: ['y'] },
        ],
      },
    };
    const validator = customizeValidator();
    const validateFormData = vi.spyOn(validator, 'validateFormData');
    const showsB = { selectedOption: () => 1, isExpanded: () => false };

    const result = createSchemaUtils({ validator }, schema).omitExtraData(
      schema,
      Array.from({ length: 60 }, () => ({ x: 'abc' })),
      showsB,
    );

    expect(result).toEqual(Array.from({ length: 60 }, () => ({})));
    expect(validateFormData.mock.calls.length).toBeLessThanOrEqual(3);
  });
});
