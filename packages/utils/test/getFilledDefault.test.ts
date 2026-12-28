import {
  ADDITIONAL_PROPERTY_FLAG,
  getByPath,
  getRenderedOptionSchema,
  mergeSchemas,
  RJSF_PLAN_KEY,
} from '../src/index.ts';
import type { FieldFill, RJSFSchema, SchemaContext } from '../src/index.ts';
import {
  childFillOf,
  getDefaultFormState,
  getFieldDefault,
  getFilledDefault,
  retrieveSchema,
} from '../src/schema/index.ts';
import { check } from './schema/graph/miniValidator.ts';
import getTestValidator from './testUtils/getTestValidator.ts';

/** A validator answering as a real one does, which the fill asks to pick the option a default matches */
const answering = () => getTestValidator({ isValid: (schema, data, root) => check(schema, data, root) });

const descendantWins: SchemaContext = { validator: answering() };
const ancestorWins: SchemaContext = {
  ...descendantWins,
  defaultFormStateBehavior: { nestedDefaultsPrecedence: 'ancestorWins' },
};

/** Where a field sits as a property of an object: whether the object lists it in `required`, and is required itself */
interface Placement {
  isRequired?: boolean;
  isParentRequired?: boolean;
}

/** The fill of a field handed `inheritedDefault`, as a property at `placement` where one is given */
const fillOf = (inheritedDefault: unknown, placement?: Placement): FieldFill =>
  placement ? { inheritedDefault, isProperty: true, ...placement } : { inheritedDefault };

describe('getFilledDefault()', () => {
  it('reads whichever of the two defaults is declared', () => {
    expect(getFilledDefault(descendantWins, { type: 'string', default: 'own' }, {}, fillOf(undefined))).toBe('own');
    expect(getFilledDefault(ancestorWins, { type: 'string' }, {}, fillOf('inherited'))).toBe('inherited');
    expect(getFilledDefault(descendantWins, { type: 'string' }, {}, fillOf(undefined))).toBeUndefined();
  });

  it.each([
    { context: descendantWins, expected: null },
    { context: ancestorWins, expected: 'inherited' },
  ])('reads a null default of its own by nestedDefaultsPrecedence', ({ context, expected }) => {
    expect(getFilledDefault(context, { type: ['string', 'null'], default: null }, {}, fillOf('inherited'))).toBe(
      expected,
    );
  });

  it('reads its own default under ancestorWins where its type cannot hold the inherited one', () => {
    expect(getFilledDefault(ancestorWins, { type: 'string', default: 'own' }, {}, fillOf(null))).toBe('own');
  });

  it.each([
    { context: descendantWins, expected: { a: 'own', b: 'inherited', c: 'own' } },
    { context: ancestorWins, expected: { a: 'inherited', b: 'inherited', c: 'own' } },
  ])('merges two object defaults, the winner over the other', ({ context, expected }) => {
    const properties = { a: { type: 'string' }, b: { type: 'string' }, c: { type: 'string' } } as const;
    const schema: RJSFSchema = { type: 'object', properties, default: { a: 'own', c: 'own' } };

    expect(getFilledDefault(context, schema, {}, fillOf({ a: 'inherited', b: 'inherited' }))).toEqual(expected);
  });

  it('takes one object default whole for a select over object constants', () => {
    const schema: RJSFSchema = { type: 'object', enum: [{ a: 1 }, { b: 2 }], default: { a: 1 } };

    expect(getFilledDefault(descendantWins, schema, {}, fillOf({ b: 2 }))).toEqual({ a: 1 });
    expect(getFilledDefault(ancestorWins, schema, {}, fillOf({ b: 2 }))).toEqual({ b: 2 });
  });

  it('merges in the default of the option its own default picks, not the first option', () => {
    // The discriminator picks the second option
    const schema: RJSFSchema = {
      type: 'object',
      discriminator: { propertyName: 'k' },
      properties: { k: { type: 'string' }, a: { type: 'number' }, b: { type: 'number' } },
      default: { k: 'B' },
      oneOf: [
        { properties: { k: { const: 'A' } }, default: { a: 1 } },
        { properties: { k: { const: 'B' } }, default: { b: 2 } },
      ],
    };

    expect(getFilledDefault(descendantWins, schema, {}, fillOf(undefined))).toEqual({ k: 'B', b: 2 });
  });

  it.each([
    { context: descendantWins, expected: { a: 'option', b: 'inherited' } },
    { context: ancestorWins, expected: { a: 'inherited', b: 'inherited' } },
  ])(
    'merges the default of the option it picks over its own, and only the inherited one is an ancestor',
    ({ context, expected }) => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: { a: { type: 'string' }, b: { type: 'string' } },
        default: { a: 'own' },
        oneOf: [{ default: { a: 'option' } }],
      };

      expect(getFilledDefault(context, schema, {}, fillOf({ a: 'inherited', b: 'inherited' }))).toEqual(expected);
      expect(getFilledDefault(context, schema, {}, fillOf(undefined))).toEqual({ a: 'option' });
    },
  );

  it('reads a select over constants as the constant its default names', () => {
    const schema: RJSFSchema = { type: 'string', default: 'b', oneOf: [{ const: 'a' }, { const: 'b' }] };

    expect(getFilledDefault(descendantWins, schema, {}, fillOf(undefined, { isRequired: true }))).toBe('b');
  });

  it("reads a key that is a select over constants, or a $ref to one, by its own default over its object's", () => {
    const context = descendantWins;
    const schema: RJSFSchema = {
      type: 'object',
      definitions: { color: { type: 'string', default: 'x', oneOf: [{ const: 'x' }, { const: 'y' }] } },
      properties: {
        d: { type: 'string', oneOf: [{ const: 'x' }, { const: 'y' }] },
        e: { $ref: '#/definitions/color' },
      },
      default: { d: 'y', e: 'y' },
    };

    expect(getFilledDefault(context, schema, schema, fillOf(undefined, { isRequired: true }))).toEqual({
      d: 'y',
      e: 'x',
    });
  });

  it('stops picking at an option list it has picked from, as an option leads back to it', () => {
    const rootSchema: RJSFSchema = {
      definitions: {
        v: { anyOf: [{ $ref: '#/definitions/w' }, { type: 'string' }] },
        w: { oneOf: [{ $ref: '#/definitions/v' }] },
      },
    };

    expect(
      getFilledDefault(descendantWins, rootSchema.definitions!.v as RJSFSchema, rootSchema, fillOf(undefined)),
    ).toBe(undefined);
  });

  it("reads no default for a property under emptyObjectFields: 'skipDefaults', and its own for the root or an item", () => {
    const skipDefaults: SchemaContext = {
      ...descendantWins,
      defaultFormStateBehavior: { emptyObjectFields: 'skipDefaults' },
    };
    const schema: RJSFSchema = { type: 'string', default: 'own' };

    expect(getFilledDefault(skipDefaults, schema, {}, fillOf('inherited', { isRequired: true }))).toBeUndefined();
    expect(getFilledDefault(skipDefaults, schema, {}, fillOf(undefined))).toBe('own');
  });

  it.each([
    { placement: { isRequired: false }, expected: undefined },
    { placement: { isRequired: true }, expected: 'own' },
    { placement: { isRequired: true, isParentRequired: false }, expected: undefined },
    { placement: { isRequired: true, isParentRequired: true }, expected: 'own' },
  ])(
    "reads a property's default under emptyObjectFields: 'populateRequiredDefaults' only where it is written, at $placement",
    ({ placement, expected }) => {
      const populateRequired: SchemaContext = {
        ...descendantWins,
        defaultFormStateBehavior: { emptyObjectFields: 'populateRequiredDefaults' },
      };

      expect(
        getFilledDefault(populateRequired, { type: 'string', default: 'own' }, {}, fillOf(undefined, placement)),
      ).toBe(expected);
    },
  );
});

describe('getFilledDefault() writes an object default key by key, as the fill builds it', () => {
  const populateRequired: SchemaContext = {
    ...descendantWins,
    defaultFormStateBehavior: { emptyObjectFields: 'populateRequiredDefaults' },
  };
  const optional = { isRequired: false, isParentRequired: true };
  const required = { isRequired: true, isParentRequired: true };

  it.each<{
    name: string;
    context: SchemaContext;
    schema: RJSFSchema;
    placement: Placement;
    expected: unknown;
  }>([
    {
      name: 'an optional key under populateRequiredDefaults leaves an optional object nothing to write',
      context: populateRequired,
      schema: { type: 'object', properties: { a: { type: 'number' } }, default: { a: 1 } },
      placement: optional,
      expected: undefined,
    },
    {
      name: 'an optional key under populateRequiredDefaults leaves a required object empty',
      context: populateRequired,
      schema: { type: 'object', properties: { a: { type: 'number' } }, default: { a: 1 } },
      placement: required,
      expected: {},
    },
    {
      name: 'a required key of a required object is written',
      context: populateRequired,
      schema: { type: 'object', properties: { a: { type: 'number' } }, required: ['a'], default: { a: 1 } },
      placement: required,
      expected: { a: 1 },
    },
    {
      name: "a key's own default is written over the one its object hands it",
      context: descendantWins,
      schema: {
        type: 'object',
        properties: {
          a: { type: 'string', default: 'own' },
          c: { type: 'object', default: { x: 'own' }, properties: { x: { type: 'string' }, y: { type: 'string' } } },
        },
        default: { a: 'object', c: { x: 'object', y: 'object' } },
      },
      placement: optional,
      expected: { a: 'own', c: { x: 'own', y: 'object' } },
    },
    {
      // The fill reads a scalar key's own default through the option it picks, a `$ref` or an `if`, and through an
      // `allOf` only under `allOf: 'populateDefaults'`. A select over constants is left as it is (see the shortcut in
      // `withFilledOptions()`)
      name: "a scalar key's own default read through its option, its $ref or its if is written over its object's",
      context: descendantWins,
      schema: {
        type: 'object',
        definitions: { own: { type: 'string', default: 'ref' } },
        properties: {
          a: { type: 'string', oneOf: [{ default: 'option' }, { maxLength: 0 }] },
          b: { $ref: '#/definitions/own' },
          c: { allOf: [{ type: 'string', default: 'all' }] },
          d: { type: 'string', oneOf: [{ const: 'x' }, { const: 'y' }] },
          e: { type: 'string', if: { maxLength: 100 }, then: { default: 'then' } },
        },
        default: { a: 'object', b: 'object', c: 'object', d: 'y', e: 'object' },
      },
      placement: optional,
      expected: { a: 'option', b: 'ref', c: 'object', d: 'y', e: 'then' },
    },
    {
      name: "a scalar key's own default read through its allOf is written under allOf: 'populateDefaults'",
      context: { ...descendantWins, defaultFormStateBehavior: { allOf: 'populateDefaults' } },
      schema: {
        type: 'object',
        properties: { c: { allOf: [{ type: 'string', default: 'all' }] } },
        default: { c: 'object' },
      },
      placement: optional,
      expected: { c: 'all' },
    },
    {
      name: "a scalar key's own default read through its if is not written under skipEmptyDefaults",
      context: { ...descendantWins, defaultFormStateBehavior: { emptyObjectFields: 'skipEmptyDefaults' } },
      schema: {
        type: 'object',
        properties: { e: { type: 'string', if: { maxLength: 100 }, then: { default: 'then' } } },
        default: { e: 'object' },
      },
      placement: optional,
      expected: { e: 'object' },
    },
    {
      // The fill merges an `allOf` only under `allOf: 'populateDefaults'`, and an `if` not under `skipEmptyDefaults`,
      // wherever it sits: behind a `$ref`, inside an option or beside either
      name: "a scalar key's allOf or if behind its $ref or option is read as the fill's settings say",
      context: descendantWins,
      schema: {
        type: 'object',
        definitions: { A: { allOf: [{ type: 'string' }, { default: 'own' }] }, P: { type: 'string' } },
        properties: {
          a: { $ref: '#/definitions/A' },
          b: { type: 'string', oneOf: [{ allOf: [{ default: 'own' }] }, { maxLength: 0 }] },
          c: { $ref: '#/definitions/P', allOf: [{ default: 'own' }] },
        },
        default: { a: 'object', b: 'object', c: 'object' },
      },
      placement: optional,
      expected: { a: 'object', b: 'object', c: 'object' },
    },
    {
      name: "a scalar key's if behind its $ref or option is not read under skipEmptyDefaults",
      context: { ...descendantWins, defaultFormStateBehavior: { emptyObjectFields: 'skipEmptyDefaults' } },
      schema: {
        type: 'object',
        definitions: { I: { type: 'string', if: { maxLength: 100 }, then: { default: 'own' } } },
        properties: {
          a: { $ref: '#/definitions/I' },
          b: { type: 'string', oneOf: [{ if: { maxLength: 100 }, then: { default: 'own' } }, { maxLength: 0 }] },
        },
        default: { a: 'object', b: 'object' },
      },
      placement: optional,
      expected: { a: 'object', b: 'object' },
    },
    {
      // The fill writes a `const` over a default, fills an array up to its `minItems` with its items' default, and
      // fills a required one only under `requiredOnly`, behind a `$ref` or not
      name: "a key's const and array items are read as the fill writes them",
      context: { ...descendantWins, defaultFormStateBehavior: { arrayMinItems: { populate: 'requiredOnly' } } },
      schema: {
        type: 'object',
        definitions: { L: { type: 'array', minItems: 2, items: { type: 'string', default: 'z' } } },
        properties: {
          k: { type: 'string', const: 'k' },
          l: { type: 'array', minItems: 2, items: { type: 'string', default: 'z' } },
          r: { $ref: '#/definitions/L' },
        },
        required: ['l', 'r'],
        default: { k: 'object', l: [], r: [] },
      },
      placement: optional,
      expected: { k: 'k', l: ['z', 'z'], r: ['z', 'z'] },
    },
    {
      // The fill reads a `$ref`'s own keywords over the definition's, and a `const` a definition it chains through holds
      name: "a key's $ref to a select over constants is read with its own keywords and its chain's const",
      context: descendantWins,
      schema: {
        type: 'object',
        definitions: {
          E: { type: 'string', enum: ['a', 'b'], default: 'a' },
          C: { $ref: '#/definitions/E', const: 'b' },
        },
        properties: { s: { $ref: '#/definitions/E', default: 'b' }, c: { $ref: '#/definitions/C' } },
        default: { s: 'q', c: 'q' },
      },
      placement: optional,
      expected: { s: 'b', c: 'b' },
    },
    {
      // The fill builds an object over a value that is none, and fills an array without `items` up to its `minItems`
      name: 'a key typed object or array is read as the fill writes it over a value that is no object',
      context: descendantWins,
      schema: {
        type: 'object',
        properties: {
          o: { type: 'object', properties: { x: { type: 'string', default: 'd' } } },
          l: { type: 'array', minItems: 2 },
        },
        required: ['l'],
        default: { o: null, l: [] },
      },
      placement: optional,
      expected: { o: { x: 'd' }, l: [undefined, undefined] },
    },
    {
      // The fill reads a tuple's defaults from its items whether or not it declares a `type`
      name: "a key's tuple without a type is read from its items' defaults",
      context: descendantWins,
      schema: {
        type: 'object',
        properties: { t: { items: [{ type: 'string', default: 'a' }] } },
        default: { t: ['z'] },
      },
      placement: optional,
      expected: { t: ['a'] },
    },
    {
      // The fill merges the option a field holding no data matches by its default into the field
      name: 'a key its option requires of a property the object declares too is written',
      context: populateRequired,
      schema: {
        type: 'object',
        properties: { c: { type: 'object', properties: { a: { type: 'number' }, b: { type: 'number' } } } },
        oneOf: [{ properties: { c: { type: 'object', required: ['a'] } } }],
        default: { c: { a: 1 } },
      },
      placement: required,
      expected: { c: { a: 1 } },
    },
    {
      // The discriminator picks the second option, whose `const` is written whatever `emptyObjectFields` says
      name: 'a key the option its default discriminates requires is written, beside its const',
      context: populateRequired,
      schema: {
        type: 'object',
        discriminator: { propertyName: 'k' },
        properties: { k: { type: 'string' }, a: { type: 'number' } },
        oneOf: [{ properties: { k: { const: 'A' } } }, { properties: { k: { const: 'B' } }, required: ['a'] }],
        default: { k: 'B', a: 1 },
      },
      placement: required,
      expected: { k: 'B', a: 1 },
    },
    {
      name: 'a property typed by its option is cut by that option',
      context: populateRequired,
      schema: {
        type: 'object',
        properties: { c: { anyOf: [{ type: 'object', properties: { a: { type: 'number' } } }] } },
        default: { c: { a: 1 } },
      },
      placement: required,
      expected: {},
    },
    {
      name: 'a true option leaves the object to its own properties',
      context: populateRequired,
      schema: { type: 'object', properties: { a: { type: 'number' } }, oneOf: [true], default: { a: 1 } },
      placement: required,
      expected: {},
    },
    {
      name: 'a true property is a key like any other',
      context: populateRequired,
      schema: { type: 'object', properties: { a: true }, default: { a: 1 } },
      placement: required,
      expected: {},
    },
    {
      // The fill hands such an object no `required`, so its required keys are written as the root's
      name: "a required key of an object listing no required for it is written as the root's",
      context: populateRequired,
      schema: {
        type: 'object',
        properties: { c: { type: 'object', required: ['g'], properties: { g: { type: 'string' } } } },
        default: { c: { g: 'x' } },
      },
      placement: required,
      expected: { c: { g: 'x' } },
    },
    {
      name: "a required key of a property whose object lists no required is written as the root's",
      context: populateRequired,
      schema: { type: 'object', required: ['a'], properties: { a: { type: 'number' } }, default: { a: 1 } },
      placement: { isRequired: undefined, isParentRequired: true },
      expected: { a: 1 },
    },
    {
      // The fill seeds an extra key whatever `emptyObjectFields` says, one level down as at the top
      name: 'an extra key of an object property taking extra keys is seeded under populateRequiredDefaults',
      context: populateRequired,
      schema: {
        type: 'object',
        properties: {
          c: { type: 'object', additionalProperties: { type: 'string' }, properties: { a: { type: 'number' } } },
        },
        default: { c: { x: 'e' } },
      },
      placement: required,
      expected: { c: { x: 'e' } },
    },
    // The fill merges a nested `allOf` only under `allOf: 'populateDefaults'`, so a property declared through one keeps
    // its object default whole, as the fill writes it
    ...[
      { name: 'a $ref', c: { $ref: '#/definitions/C' }, expected: {} },
      { name: 'an allOf', c: { allOf: [{ $ref: '#/definitions/C' }] }, expected: { c: { a: 1 } } },
    ].map(({ name, c, expected }) => ({
      name: `an object property declared through ${name} is cut down as the fill reads it`,
      context: populateRequired,
      schema: {
        type: 'object',
        definitions: { C: { type: 'object', properties: { a: { type: 'number' }, b: { type: 'string' } } } },
        properties: { c },
        default: { c: { a: 1 } },
      } satisfies RJSFSchema,
      placement: required,
      expected,
    })),
    {
      name: 'an empty optional object below leaves an optional object nothing to write',
      context: descendantWins,
      schema: { type: 'object', properties: { b: { type: 'object', properties: {} } }, default: { b: {} } },
      placement: optional,
      expected: undefined,
    },
    {
      name: 'a key no property declares is dropped',
      context: descendantWins,
      schema: { type: 'object', default: { a: 1 } },
      placement: required,
      expected: {},
    },
    {
      name: 'a key additionalProperties seeds is kept, whatever emptyObjectFields says',
      context: populateRequired,
      schema: {
        type: 'object',
        properties: { a: { type: 'number' } },
        additionalProperties: true,
        default: { a: 1, x: 2 },
      },
      placement: optional,
      expected: { x: 2 },
    },
    {
      name: 'an untyped field with no properties is written whole',
      context: populateRequired,
      schema: { default: { a: 1 } },
      placement: required,
      expected: { a: 1 },
    },
  ])('$name', ({ context, schema, placement, expected }) => {
    expect(getFilledDefault(context, schema, schema, fillOf(undefined, placement))).toEqual(expected);
  });

  // The fill seeds the keys an object `const` that closes the object names, whatever `emptyObjectFields` says, as on
  // the issue's own schema (#5644), and no other undeclared key
  it.each<{ inherited: Record<string, number>; expected: unknown }>([
    { inherited: { a: 2 }, expected: { a: 2 } },
    { inherited: { a: 2, b: 3 }, expected: { a: 2 } },
  ])('keeps the keys of an object const that closes the object, from $inherited', ({ inherited, expected }) => {
    const x: RJSFSchema = { type: 'object', const: { a: 2 } };
    const root: RJSFSchema = { type: 'object', default: { x: inherited }, properties: { x } };

    expect(getDefaultFormState(descendantWins, { schema: root, rootSchema: root })).toEqual({ x: expected });
    expect(getFilledDefault(descendantWins, x, root, fillOf(inherited, optional))).toEqual(expected);
    expect(getFilledDefault(populateRequired, x, root, fillOf(inherited, required))).toEqual(expected);
  });

  it('fills the root as the fill fills it, its optional keys left out under populateRequiredDefaults', () => {
    const schema: RJSFSchema = { type: 'object', properties: { a: { type: 'number' } }, default: { a: 1 } };

    expect(getFilledDefault(populateRequired, schema, {}, fillOf(undefined))).toEqual({});
    expect(getFilledDefault(descendantWins, schema, {}, fillOf(undefined))).toEqual({ a: 1 });
  });

  // The fill matches a field holding no data and no default of its own by the one it inherits
  it.each([
    { name: 'descendantWins', context: descendantWins },
    { name: 'ancestorWins', context: ancestorWins },
  ])('picks the option the inherited default matches under $name', ({ context }) => {
    const schema: RJSFSchema = {
      type: 'object',
      additionalProperties: false,
      oneOf: [{ properties: { x: { type: 'number' } } }, { properties: { y: { type: 'number' } } }],
    };

    expect(getFilledDefault(context, schema, schema, fillOf({ y: 1 }, optional))).toEqual({ y: 1 });
  });
});

describe('getFilledDefault() reads what the fill writes', () => {
  /** An object whose own `k` decides from data, so `getFilledDefault()` fills it by itself, beside options */
  const withOptions: RJSFSchema = {
    type: 'object',
    properties: { k: { type: 'string', const: 'b', if: { minLength: 1 }, then: {} } },
    anyOf: [{ properties: { q: { default: 'Q' } } }, { properties: { r: { default: 'R' } } }],
  };
  /** An object whose own `k` has a `const` and decides from data, so `getFilledDefault()` fills it by itself */
  const decidingKey: RJSFSchema = {
    type: 'object',
    properties: { k: { type: 'string', const: 'b', if: { minLength: 1 }, then: {} } },
  };
  const besideDependencies: RJSFSchema = {
    type: 'object',
    required: ['p'],
    properties: {
      p: {
        type: 'object',
        const: { k: 'a' },
        anyOf: [
          { properties: { k: { type: 'string', const: 'b', if: { minLength: 1 }, then: {} } } },
          { properties: { r: { default: 'R' } } },
        ],
        dependencies: { zz: ['k'] },
      },
    },
  };
  /** The value `getDefaultFormState()` writes at `path` of `root` holding no data */
  const filledAt = (context: SchemaContext, root: RJSFSchema, path: (string | number)[]): unknown =>
    path.reduce<unknown>(
      (value, key) =>
        value === null || typeof value !== 'object' ? undefined : (value as Record<string, unknown>)[key],
      getDefaultFormState(context, { schema: root, rootSchema: root }),
    );
  /** What `getFilledDefault()` reads at `path` of `root`, through the fills `childFillOf()` hands each field */
  const readAt = (context: SchemaContext, root: RJSFSchema, path: (string | number)[]): unknown => {
    let schema = root;
    let fill: FieldFill = {};
    for (const key of path) {
      fill = childFillOf(context, schema, root, fill, key);
      const raw = typeof key === 'number' ? (schema.items as RJSFSchema) : (schema.properties![key] as RJSFSchema);
      schema = retrieveSchema(context, raw, root);
    }
    return getFilledDefault(context, schema, root, fill);
  };

  it.each<{ name: string; context?: SchemaContext; root: RJSFSchema; path: (string | number)[] }>([
    {
      name: "an ancestor's const over a key's own default (#5819)",
      root: {
        type: 'object',
        properties: {
          o: {
            type: 'object',
            const: { a: 'c' },
            default: { a: 'd' },
            properties: { a: { type: 'string', default: 'e' } },
          },
        },
      },
      path: ['o', 'a'],
    },
    {
      name: 'a default its own properties declare, for an object declaring none (#5839)',
      root: {
        type: 'object',
        properties: { o: { type: 'object', properties: { a: { type: 'number', default: 1 } } } },
      },
      path: ['o'],
    },
    {
      name: "a key the object's default doesn't name, beside one it does (#5839)",
      root: {
        type: 'object',
        properties: {
          o: {
            type: 'object',
            default: { x: 1 },
            properties: {
              x: { type: 'number' },
              c: { type: 'object', default: { a: 1 }, properties: { a: { type: 'number' } } },
            },
          },
        },
      },
      path: ['o'],
    },
    {
      name: 'an array default padded to minItems (#5825)',
      root: {
        type: 'object',
        required: ['v'],
        properties: { v: { type: 'array', minItems: 2, items: { type: 'string', default: 'z' }, default: ['x'] } },
      },
      path: ['v'],
    },
    {
      name: "an item at its index of its array's default (#5826)",
      root: { type: 'object', properties: { list: { type: 'array', items: { type: 'string' }, default: ['x', 'w'] } } },
      path: ['list', 0],
    },
    {
      name: "an extra key a pattern describes, by the pattern's own default (#5819)",
      context: { ...descendantWins, additionalPropertiesWhenAbsent: 'allow' },
      root: {
        type: 'object',
        properties: {
          o: { type: 'object', patternProperties: { '^x': { type: 'number', default: 7 } }, default: { x1: 1 } },
        },
      },
      path: ['o'],
    },
    {
      name: 'a oneOf of constants whose default names none of them, which the fill takes as it stands (#5898)',
      root: {
        type: 'object',
        properties: { s: { type: 'string', default: 'z', oneOf: [{ const: 'a' }, { const: 'b' }] } },
      },
      path: ['s'],
    },
    ...(
      [
        ['its own', { required: ['p'], properties: { p: { ...withOptions, const: { k: 'a' } } } }],
        ["an ancestor's", { const: { p: { k: 'a' } }, properties: { p: withOptions } }],
      ] satisfies [string, RJSFSchema][]
    ).map(([whose, root]) => ({
      name: `a property's own const that ${whose} object const wins over beside its options, read by itself (#6144)`,
      root: { type: 'object', ...root } satisfies RJSFSchema,
      path: ['p', 'k'],
    })),
    {
      name: "an option's own const that its object const wins over beside dependencies, read by itself (#6140, #6144)",
      root: besideDependencies,
      path: ['p', 'k'],
    },
    ...(
      [
        ['its own', { required: ['p'], properties: { p: { ...decidingKey, const: { k: 'a' } } } }],
        ['the root', { ...decidingKey, const: { k: 'a' } }],
      ] satisfies [string, RJSFSchema][]
    ).map(([whose, root]) => ({
      name: `a property's own const that ${whose} object const wins over under constAsDefaults: 'always', read by itself (#6154)`,
      context: { ...descendantWins, defaultFormStateBehavior: { constAsDefaults: 'always' as const } },
      root: { type: 'object', ...root } satisfies RJSFSchema,
      path: whose === 'the root' ? ['k'] : ['p', 'k'],
    })),
    {
      name: "an option's own const that its object const wins over where a draft-07 dependencies entry picks the option by a key the const names, read by itself (#6160)",
      root: {
        type: 'object',
        required: ['p'],
        properties: {
          p: {
            type: 'object',
            const: { t: 'x', k: 'a' },
            properties: { t: { type: 'string', enum: ['x', 'y'] }, k: { type: 'string' } },
            dependencies: {
              t: {
                oneOf: [
                  { properties: { t: { const: 'x' }, k: { const: 'b', if: { minLength: 1 }, then: {} } } },
                  { properties: { t: { const: 'y' } } },
                ],
              },
            },
          },
        },
      },
      path: ['p', 'k'],
    },
    ...(
      [
        ['its own', { required: ['p'], properties: { p: { ...withOptions, const: { k: 'a' } } } }, ['p', 'k']],
        ["an ancestor's", { const: { p: { k: 'a' } }, properties: { p: withOptions } }, ['p', 'k']],
        [
          'its own, beside an option list in a dependencies entry whose key the const names,',
          {
            required: ['p'],
            properties: {
              p: {
                ...decidingKey,
                const: { k: 'a', zz: 'z' },
                properties: { ...decidingKey.properties, zz: { type: 'string' } },
                dependencies: { zz: { anyOf: [{ properties: { q: { default: 'Q' } } }] } },
              },
            },
          },
          ['p', 'k'],
        ],
        [
          "an ancestor's, for a select the data picks no option of,",
          {
            const: { f: 'a' },
            properties: {
              f: { type: 'string', oneOf: [{ const: 'b' }, { const: 'c' }], if: { minLength: 1 }, then: {} },
            },
          },
          ['f'],
        ],
      ] satisfies [string, RJSFSchema, string[]][]
    ).map(([whose, root, path]) => ({
      name: `a const that ${whose} object const wins over under constAsDefaults: 'always', where no data picks an option, read by itself (#6158)`,
      context: { ...descendantWins, defaultFormStateBehavior: { constAsDefaults: 'always' as const } },
      root: { type: 'object', ...root } satisfies RJSFSchema,
      path,
    })),
  ])('reads $name as the fill writes it', ({ context = descendantWins, root, path }) => {
    const filled = filledAt(context, root, path);
    expect(filled).not.toBeUndefined();
    expect(readAt(context, root, path)).toEqual(filled);
  });

  it("reads an option's own const that its object const wins over beside dependencies through a copy of the object's schema", () => {
    const fill = childFillOf(descendantWins, besideDependencies, besideDependencies, {}, 'p');
    const p = retrieveSchema(descendantWins, besideDependencies.properties!.p as RJSFSchema, besideDependencies);
    const copy = { ...p, title: 'P' };
    const k = retrieveSchema(descendantWins, copy.properties!.k as RJSFSchema, besideDependencies);
    expect(
      getFilledDefault(
        descendantWins,
        k,
        besideDependencies,
        childFillOf(descendantWins, copy, besideDependencies, fill, 'k'),
      ),
    ).toBe('a');
  });

  it.each<[string, RJSFSchema]>([
    [
      'an anyOf',
      {
        anyOf: [
          { properties: { k: { type: 'string', const: 'b', if: { minLength: 1 }, then: {} } } },
          { properties: { r: { default: 'R' } } },
        ],
      },
    ],
    [
      'a oneOf keyed on the entry',
      {
        oneOf: [
          { properties: { d: { const: 'x' }, k: { type: 'string', const: 'b', if: { minLength: 1 }, then: {} } } },
          { properties: { d: { const: 'y' }, k: { type: 'string', const: 'c', if: { minLength: 1 }, then: {} } } },
        ],
      },
    ],
  ])(
    "reads an option's own const that its object const wins over through a copy of a schema whose option %s in a draft-07 dependencies entry merged for its data (#6155)",
    (_case, entry) => {
      const root: RJSFSchema = {
        type: 'object',
        properties: {
          p: {
            type: 'object',
            const: { k: 'a', d: 'x' },
            properties: { d: { type: 'string' } },
            dependencies: { d: entry },
          },
        },
      };
      const data = { d: 'x' };
      const fill = childFillOf(descendantWins, root, root, {}, 'p');
      const p = retrieveSchema(descendantWins, root.properties!.p as RJSFSchema, root, data);
      const read = (schema: RJSFSchema) =>
        getFilledDefault(
          descendantWins,
          retrieveSchema(descendantWins, schema.properties!.k as RJSFSchema, root),
          root,
          childFillOf(descendantWins, schema, root, fill, 'k'),
        );
      expect(
        getByPath(getDefaultFormState(descendantWins, { schema: root, rootSchema: root, formData: { p: data } }), [
          'p',
          'k',
        ]),
      ).toBe('a');
      expect(read(p)).toBe('a');
      expect(read({ ...p, title: 'P' })).toBe('a');
    },
  );

  it('fills a schema handed out for one root and written into another from its keywords, not the plan it carries (#6155)', () => {
    const root: RJSFSchema = {
      type: 'object',
      properties: {
        p: {
          type: 'object',
          const: { k: 'a', d: 'x' },
          properties: { d: { type: 'string' } },
          dependencies: {
            d: {
              anyOf: [
                { properties: { k: { type: 'string', const: 'b', if: { minLength: 1 }, then: {} } } },
                { properties: { r: { default: 'R' } } },
              ],
            },
          },
        },
      },
    };
    const data = { d: 'x' };
    const outer: RJSFSchema = {
      type: 'object',
      properties: { p: { ...retrieveSchema(descendantWins, root.properties!.p as RJSFSchema, root, data) } },
    };
    const p = retrieveSchema(descendantWins, outer, outer, { p: data }).properties!.p as RJSFSchema;
    const read = (schema: RJSFSchema) =>
      getFilledDefault(
        descendantWins,
        retrieveSchema(descendantWins, schema.properties!.k as RJSFSchema, outer),
        outer,
        childFillOf(descendantWins, schema, outer, childFillOf(descendantWins, outer, outer, {}, 'p'), 'k'),
      );
    expect(
      getByPath(getDefaultFormState(descendantWins, { schema: outer, rootSchema: outer, formData: { p: data } }), [
        'p',
        'k',
      ]),
    ).toBe('b');
    expect(RJSF_PLAN_KEY in p).toBe(false);
    expect(read(p)).toBe('b');
    expect(read({ ...p })).toBe('b');
    expect(read(outer.properties!.p as RJSFSchema)).toBe('b');
  });

  it('fills a schema handed out for one root and written as it is into another from its keywords (#6155)', () => {
    const root: RJSFSchema = {
      type: 'object',
      properties: {
        p: {
          type: 'object',
          const: { k: 'a', d: 'x' },
          properties: { d: { type: 'string' } },
          dependencies: {
            d: {
              anyOf: [
                { properties: { k: { type: 'string', const: 'b', if: { minLength: 1 }, then: {} } } },
                { properties: { r: { default: 'R' } } },
              ],
            },
          },
        },
      },
    };
    const data = { d: 'x' };
    const view = retrieveSchema(descendantWins, root.properties!.p as RJSFSchema, root, data);
    const outer: RJSFSchema = { type: 'object', properties: { p: view } };
    expect(
      getByPath(getDefaultFormState(descendantWins, { schema: outer, rootSchema: outer, formData: { p: data } }), [
        'p',
        'k',
      ]),
    ).toBe('b');
    expect(
      getFilledDefault(
        descendantWins,
        retrieveSchema(descendantWins, view.properties!.k as RJSFSchema, outer),
        outer,
        childFillOf(descendantWins, view, outer, childFillOf(descendantWins, outer, outer, {}, 'p'), 'k'),
      ),
    ).toBe('b');
  });

  it('fills a copied view written into another outside schema of the same root from its keywords (#6229)', () => {
    const root: RJSFSchema = { type: 'object' };
    const p: RJSFSchema = {
      type: 'object',
      const: { k: 'a', d: 'x' },
      properties: { d: { type: 'string' } },
      dependencies: {
        d: {
          anyOf: [
            { properties: { k: { type: 'string', const: 'b', if: { minLength: 1 }, then: {} } } },
            { properties: { r: { default: 'R' } } },
          ],
        },
      },
    };
    const formData = { p: { d: 'x' } };
    const outsideA: RJSFSchema = { type: 'object', properties: { p } };
    const retrievedA = retrieveSchema(descendantWins, outsideA, root, formData);
    const view = retrieveSchema(descendantWins, retrievedA.properties!.p as RJSFSchema, root, formData.p);
    const copy = { ...view };
    const outsideB: RJSFSchema = { type: 'object', properties: { p: copy } };
    const read = (holder: RJSFSchema) =>
      getFilledDefault(
        descendantWins,
        retrieveSchema(descendantWins, copy.properties!.k as RJSFSchema, root),
        root,
        childFillOf(descendantWins, copy, root, childFillOf(descendantWins, holder, root, {}, 'p'), 'k'),
      );

    expect(RJSF_PLAN_KEY in copy).toBe(true);
    expect(read(outsideA)).toBe('a');
    expect(read(retrievedA)).toBe('a');
    expect(read({ ...retrievedA })).toBe('a');
    expect(
      getByPath(getDefaultFormState(descendantWins, { schema: outsideB, rootSchema: root, formData }), ['p', 'k']),
    ).toBe('b');
    expect(read(outsideB)).toBe('b');

    const wrapped = { ...retrievedA, properties: { p: copy } };
    const nestedB: RJSFSchema = { type: 'object', properties: { w: wrapped } };
    const wFill = childFillOf(descendantWins, nestedB, root, {}, 'w');
    const pFill = childFillOf(descendantWins, wrapped, root, wFill, 'p');
    const kFill = childFillOf(descendantWins, copy, root, pFill, 'k');
    expect(
      getByPath(getDefaultFormState(descendantWins, { schema: nestedB, rootSchema: root, formData: { w: formData } }), [
        'w',
        'p',
        'k',
      ]),
    ).toBe('b');
    expect(
      getFilledDefault(
        descendantWins,
        retrieveSchema(descendantWins, copy.properties!.k as RJSFSchema, root),
        root,
        kFill,
      ),
    ).toBe('b');
  });

  it('fills the stub of an extra key retrieved for its data as the defaults fill it (#6155)', () => {
    const root: RJSFSchema = {
      type: 'object',
      definitions: {
        P: {
          type: 'object',
          const: { k: 'a', d: 'x' },
          properties: { d: { type: 'string' } },
          dependencies: {
            d: {
              anyOf: [
                { properties: { k: { type: 'string', const: 'b', if: { minLength: 1 }, then: {} } } },
                { properties: { r: { default: 'R' } } },
              ],
            },
          },
        },
      },
      additionalProperties: { $ref: '#/definitions/P' },
    };
    const formData = { e: { d: 'x' } };
    const top = retrieveSchema(descendantWins, root, root, formData);
    const e = top.properties!.e as RJSFSchema;
    const read = (schema: RJSFSchema) =>
      getFilledDefault(
        descendantWins,
        retrieveSchema(descendantWins, schema.properties!.k as RJSFSchema, root),
        root,
        childFillOf(descendantWins, schema, root, childFillOf(descendantWins, top, root, {}, 'e'), 'k'),
      );
    expect(
      getByPath(getDefaultFormState(descendantWins, { schema: root, rootSchema: root, formData }), ['e', 'k']),
    ).toBe('a');
    expect(read(e)).toBe('a');
    expect(read({ ...e })).toBe('a');
  });

  it('carries RJSF_PLAN_KEY only on a schema it merged an anyOf/oneOf option into (#6155)', () => {
    const root: RJSFSchema = {
      type: 'object',
      properties: { d: { type: 'string' } },
      dependencies: { d: { anyOf: [{ properties: { k: { type: 'string' } } }] } },
    };
    const merged = retrieveSchema(descendantWins, root, root, { d: 'x' });
    expect(RJSF_PLAN_KEY in merged).toBe(true);
    expect(RJSF_PLAN_KEY in retrieveSchema(descendantWins, root, root, {})).toBe(false);
    expect(RJSF_PLAN_KEY in retrieveSchema(descendantWins, { ...merged, title: 'T' }, root, {})).toBe(false);
  });

  it("drops the plan a copy carries where retrieving it for the same data merges no option beside dependencies, so a copy's fill differs from its view's (#6155)", () => {
    const root: RJSFSchema = {
      type: 'object',
      properties: {
        p: {
          type: 'object',
          const: { k: 'a', d: 'x' },
          properties: { d: { type: 'string' } },
          dependencies: {
            d: {
              anyOf: [
                { properties: { k: { type: 'string', const: 'b', if: { minLength: 1 }, then: {} } } },
                { properties: { r: { default: 'R' } } },
              ],
            },
          },
        },
      },
    };
    const data = { d: 'x' };
    const fill = childFillOf(descendantWins, root, root, {}, 'p');
    const copy = { ...retrieveSchema(descendantWins, root.properties!.p as RJSFSchema, root, data), title: 'T' };
    const view = retrieveSchema(descendantWins, copy, root, data);
    const read = (schema: RJSFSchema) =>
      getFilledDefault(
        descendantWins,
        retrieveSchema(descendantWins, schema.properties!.k as RJSFSchema, root),
        root,
        childFillOf(descendantWins, schema, root, fill, 'k'),
      );
    expect(RJSF_PLAN_KEY in view).toBe(false);
    expect(read(copy)).toBe('a');
    expect(read(view)).toBe('b');
  });

  it.each<[string, RJSFSchema, Record<string, unknown>]>([
    [
      'offered beside draft-07 dependencies with no data',
      {
        type: 'object',
        anyOf: [{ properties: { a: { type: 'string' } } }],
        dependencies: { x: { properties: { y: {} } } },
      },
      {},
    ],
    [
      'of a dependentSchemas entry',
      {
        type: 'object',
        properties: { d: { type: 'string' } },
        dependentSchemas: { d: { anyOf: [{ properties: { k: { type: 'string' } } }] } },
      },
      { d: 'x' },
    ],
  ])('carries RJSF_PLAN_KEY on a schema it merged an option %s into (#6155)', (_case, root, data) => {
    expect(RJSF_PLAN_KEY in retrieveSchema(descendantWins, root, root, data)).toBe(true);
  });

  it.each<[string, Record<string, unknown>, string]>([
    ["the const's value picks", { t: 'x' }, 'a'],
    ['data holding another value at the key picks', { t: 'y' }, 'c'],
  ])(
    'reads the const of the option a draft-07 dependencies entry merged into a retrieved schema where %s (#6160)',
    (_case, data, expected) => {
      const root: RJSFSchema = {
        type: 'object',
        required: ['p'],
        properties: {
          p: {
            type: 'object',
            const: { t: 'x', k: 'a' },
            properties: { t: { type: 'string', enum: ['x', 'y'] }, k: { type: 'string' } },
            dependencies: {
              t: {
                oneOf: [
                  { properties: { t: { const: 'x' }, k: { const: 'b', if: { minLength: 1 }, then: {} } } },
                  { properties: { t: { const: 'y' }, k: { const: 'c', if: { minLength: 1 }, then: {} } } },
                ],
              },
            },
          },
        },
      };
      const p = retrieveSchema(descendantWins, root.properties!.p as RJSFSchema, root, data);
      const fill = childFillOf(descendantWins, p, root, childFillOf(descendantWins, root, root, {}, 'p'), 'k');
      const k = retrieveSchema(descendantWins, p.properties!.k as RJSFSchema, root);
      expect(getFilledDefault(descendantWins, k, root, fill)).toBe(expected);
    },
  );

  it("reads the const of a then the data picks for a key the option a draft-07 dependencies entry merged into a retrieved schema doesn't declare (#6160)", () => {
    const p: RJSFSchema = {
      type: 'object',
      const: { t: 'x', m: '1', j: 'jj' },
      properties: { t: { type: 'string', enum: ['x', 'y'] }, m: { type: 'string' }, j: { type: 'string' } },
      dependencies: { t: { oneOf: [{ properties: { t: { const: 'x' } } }, { properties: { t: { const: 'y' } } }] } },
      if: { required: ['m'], properties: { m: { const: '2' } } },
      then: { properties: { j: { const: 'j2', if: { minLength: 1 }, then: {} } } },
    };
    const root: RJSFSchema = { type: 'object', required: ['p'], properties: { p } };
    const retrieved = retrieveSchema(descendantWins, p, root, { t: 'x', m: '2' });
    const fill = childFillOf(descendantWins, retrieved, root, childFillOf(descendantWins, root, root, {}, 'p'), 'j');
    const j = retrieveSchema(descendantWins, getByPath(retrieved.properties, ['j']), root);
    expect(getFilledDefault(descendantWins, j, root, fill)).toBe('j2');
  });

  it("reads an option's own const that an ancestor's object const wins over through the option merged into its field", () => {
    const root: RJSFSchema = {
      type: 'object',
      const: { p: { k: 'a' } },
      properties: {
        p: {
          type: 'object',
          properties: { k: { type: 'string' } },
          anyOf: [
            { title: 'B', properties: { k: { const: 'b' }, q: { default: 'Q' } } },
            { title: 'R', properties: { r: { default: 'R' } } },
          ],
        },
      },
    };
    const p = retrieveSchema(descendantWins, root.properties!.p as RJSFSchema, root);
    const option = getRenderedOptionSchema(p, (p.anyOf as RJSFSchema[])[0]);
    // As a form merges the option it shows into its field, see `sanitizeFieldTree()`
    const shown: RJSFSchema = {
      ...option,
      properties: mergeSchemas(p.properties!, option.properties!) as RJSFSchema['properties'],
    };
    const fill = childFillOf(descendantWins, shown, root, childFillOf(descendantWins, root, root, {}, 'p'), 'k');
    const k = retrieveSchema(descendantWins, shown.properties!.k as RJSFSchema, root);
    expect(filledAt(descendantWins, root, ['p', 'k'])).toBe('a');
    expect(getFilledDefault(descendantWins, k, root, fill)).toBe('a');
  });

  it("reads the const's value for the own const of the option an object's data picked, which only the data that picked it keeps (#6158)", () => {
    const always: SchemaContext = { ...descendantWins, defaultFormStateBehavior: { constAsDefaults: 'always' } };
    const root: RJSFSchema = {
      type: 'object',
      const: { p: { k: 'a' } },
      properties: {
        p: {
          type: 'object',
          properties: { k: { type: 'string' } },
          oneOf: [
            { title: 'B', properties: { k: { const: 'b' } } },
            { title: 'C', properties: { k: { const: 'c' } } },
          ],
        },
      },
    };
    const formData = { p: { k: 'c' } };
    const p = retrieveSchema(always, root.properties!.p as RJSFSchema, root, formData.p);
    const option = getRenderedOptionSchema(p, (p.oneOf as RJSFSchema[])[1]);
    // As a form merges the option it shows into its field, see `sanitizeFieldTree()`
    const shown: RJSFSchema = {
      ...option,
      properties: mergeSchemas(p.properties!, option.properties!) as RJSFSchema['properties'],
    };
    const fill = childFillOf(always, shown, root, childFillOf(always, root, root, {}, 'p'), 'k');
    const k = retrieveSchema(always, shown.properties!.k as RJSFSchema, root, formData.p.k);
    expect(getDefaultFormState(always, { schema: root, rootSchema: root, formData })).toEqual(formData);
    expect(getFilledDefault(always, k, root, fill)).toBe('a');
  });

  it('reads nothing for a value the fill only computes for a field no default reaches', () => {
    const root: RJSFSchema = {
      type: 'object',
      required: ['b', 'l'],
      properties: {
        b: { type: 'boolean' },
        l: { type: 'array', minItems: 2, items: { type: 'string', default: 'z' } },
      },
    };
    expect(filledAt(descendantWins, root, ['b'])).toBe(false);
    expect(readAt(descendantWins, root, ['b'])).toBeUndefined();
    expect(filledAt(descendantWins, root, ['l'])).toEqual(['z', 'z']);
    expect(readAt(descendantWins, root, ['l'])).toBeUndefined();
  });

  it.each<{ name: string; root: RJSFSchema; path: (string | number)[] }>([
    {
      name: 'an object whose only default sits in a oneOf option the fill did not pick',
      root: {
        type: 'object',
        required: ['o'],
        properties: { o: { type: 'object', oneOf: [{}, { properties: { b: { type: 'string', default: 'z' } } }] } },
      },
      path: ['o'],
    },
    {
      name: 'an object whose only default sits in an else while its then applies',
      root: {
        type: 'object',
        required: ['o'],
        properties: {
          o: { type: 'object', if: true, then: {}, else: { properties: { b: { type: 'string', default: 'z' } } } },
        },
      },
      path: ['o'],
    },
    {
      name: 'a required array beside a dependencies entry declaring a default',
      root: {
        type: 'object',
        required: ['arr'],
        properties: { arr: { type: 'array', items: { type: 'string' } }, k: { type: 'string' } },
        dependencies: { k: { properties: { m: { type: 'string', default: 'z' } } } },
      },
      path: ['arr'],
    },
    {
      name: 'a required boolean beside a property declaring a default',
      root: {
        type: 'object',
        required: ['b'],
        properties: { a: { type: 'number', default: 1 }, b: { type: 'boolean' } },
      },
      path: ['b'],
    },
  ])('reads nothing for $name, which no default reaches', ({ root, path }) => {
    expect(filledAt(descendantWins, root, path)).not.toBeUndefined();
    expect(readAt(descendantWins, root, path)).toBeUndefined();
  });

  it.each<{ name: string; other: RJSFSchema }>([
    { name: 'inline', other: { type: 'string', default: 'O' } },
    { name: 'through a $ref', other: { $ref: '#/definitions/O' } },
    { name: 'through an allOf', other: { allOf: [{ type: 'string', default: 'O' }] } },
  ])("reads nothing for a key an object const doesn't name, $name, as the fill leaves it out (#6116)", ({ other }) => {
    const root: RJSFSchema = {
      definitions: { O: { type: 'string', default: 'O' } },
      type: 'object',
      properties: {
        p: { type: 'object', const: { k: 'a' }, properties: { k: { type: 'string' }, other } },
        q: { type: 'object', const: { p: { k: 'a' } }, properties: { p: { $ref: '#/properties/p' } } },
      },
    };
    expect(filledAt(descendantWins, root, ['p'])).toEqual({ k: 'a' });
    expect(readAt(descendantWins, root, ['p', 'other'])).toBeUndefined();
    expect(filledAt(descendantWins, root, ['q', 'p'])).toEqual({ k: 'a' });
    expect(readAt(descendantWins, root, ['q', 'p', 'other'])).toBeUndefined();
  });

  it("reads nothing for a field an else's const fills, though the option it shows declares a default", () => {
    for (const fill of [{}, { isRequired: true }]) {
      for (const otherwise of [2, 3]) {
        const schema: RJSFSchema = {
          type: ['number', 'null'],
          oneOf: [{ type: 'number', default: 2 }],
          if: { type: 'null' },
          then: { const: null },
          else: { const: otherwise },
        };
        expect(getDefaultFormState(descendantWins, { schema, rootSchema: schema })).toBe(otherwise);
        expect(getFilledDefault(descendantWins, schema, schema, fill)).toBeUndefined();
      }
    }
  });

  it('hands the children of an object const beside options the const, not the option fold', () => {
    const root: RJSFSchema = {
      type: 'object',
      properties: { a: { type: 'string' } },
      const: { a: 'c' },
      oneOf: [{ properties: { b: { type: 'string', default: 'b' } } }],
    };
    expect(childFillOf(descendantWins, root, root, {}, 'a').inheritedConst).toBe('c');
  });

  it("hands a field's children the default its own fill combines, before it is filled out", () => {
    const array: RJSFSchema = { type: 'array', minItems: 2, items: { type: 'string', default: 'z' }, default: ['x'] };
    expect(getFieldDefault(descendantWins, array, array, { isRequired: true })).toEqual(['x']);
    expect(getFilledDefault(descendantWins, array, array, { isRequired: true })).toEqual(['x', 'z']);
  });

  it('fills a reused fill anew under another root schema or context', () => {
    const field: RJSFSchema = { type: 'object', properties: { a: { $ref: '#/definitions/a' } } };
    const rootOf = (d: string): RJSFSchema => ({ definitions: { a: { type: 'string', default: d } }, ...field });
    const ROOT: FieldFill = {};
    expect(getFilledDefault(descendantWins, field, rootOf('one'), ROOT)).toEqual({ a: 'one' });
    expect(getFilledDefault(descendantWins, field, rootOf('two'), ROOT)).toEqual({ a: 'two' });

    const own: RJSFSchema = { type: 'object', properties: { a: { type: 'string', default: 'own' } } };
    const inheriting: FieldFill = { inheritedDefault: { a: 'p' } };
    expect(getFilledDefault(descendantWins, own, own, inheriting)).toEqual({ a: 'own' });
    expect(getFilledDefault(ancestorWins, own, own, inheriting)).toEqual({ a: 'p' });

    const parent: RJSFSchema = { type: 'object', default: { a: 'p' }, properties: own.properties };
    const child = childFillOf(descendantWins, parent, parent, ROOT, 'a');
    expect(getFilledDefault(descendantWins, { type: 'string', default: 'own' }, parent, child)).toBe('own');
    expect(getFilledDefault(ancestorWins, { type: 'string', default: 'own' }, parent, child)).toBe('p');
  });

  it('hands the same fill for the same child, so its parent is filled once', () => {
    const root: RJSFSchema = { type: 'object', properties: { a: { type: 'string', default: 'x' } } };
    const fill: FieldFill = {};
    expect(childFillOf(descendantWins, root, root, fill, 'a')).toBe(childFillOf(descendantWins, root, root, fill, 'a'));
  });

  it.each<{ name: string; child: RJSFSchema }>([
    {
      name: 'an if',
      child: { type: 'string', if: { minLength: 1 }, then: { default: 'then' }, else: { default: 'else' } },
    },
    { name: 'an option list', child: { type: 'string', oneOf: [{ default: 'one' }, { default: 'two' }] } },
    { name: 'an option list an allOf offers', child: { type: 'string', allOf: [{ oneOf: [{ default: 'one' }] }] } },
  ])("fills a child reading $name by itself, not off its parent's fill", ({ child }) => {
    const root: RJSFSchema = { type: 'object', properties: { c: child }, default: { c: 'object' } };
    const context: SchemaContext = { validator: answering() };
    const fill = childFillOf(context, root, root, {}, 'c');
    // A schema the caller resolved otherwise than the parent's fill read it, which a child reading data may be
    const resolved: RJSFSchema = { type: 'string', default: 'resolved' };
    expect(getFilledDefault(context, resolved, root, fill)).toBe('resolved');
  });

  it("fills a child whose name a pattern reading data matches by itself, not off its parent's fill", () => {
    const root: RJSFSchema = {
      type: 'object',
      properties: { c: { type: 'string' } },
      patternProperties: { '^c': { if: { minLength: 1 }, then: { default: 'then' } } },
      default: { c: 'object' },
    };
    const context: SchemaContext = { validator: answering() };
    const fill = childFillOf(context, root, root, {}, 'c');
    expect(getFilledDefault(context, { type: 'string', default: 'resolved' }, root, fill)).toBe('resolved');
  });

  it.each(['additionalProperties', 'unevaluatedProperties'] as const)(
    "fills an extra key its parent's %s reading data fills by itself, not off its parent's fill",
    (keyword) => {
      const root: RJSFSchema = {
        type: 'object',
        properties: { c: { type: 'string', [ADDITIONAL_PROPERTY_FLAG]: true } as RJSFSchema },
        [keyword]: { if: { minLength: 1 }, then: { default: 'then' } },
        default: { c: 'object' },
      };
      const context: SchemaContext = { validator: answering() };
      const fill = childFillOf(context, root, root, {}, 'c');
      expect(getFilledDefault(context, { type: 'string', default: 'resolved' }, root, fill)).toBe('resolved');
    },
  );

  it.each(['additionalProperties', 'unevaluatedProperties'] as const)(
    "reads a declared property off its parent's fill though the parent's %s reads data",
    (keyword) => {
      const root: RJSFSchema = {
        type: 'object',
        properties: { c: { allOf: [{ type: 'string' }, { default: 'a' }] } },
        [keyword]: { if: { minLength: 1 }, then: { default: 'then' } },
        default: { c: 'p' },
      };
      const context: SchemaContext = { validator: answering() };
      const fill = childFillOf(context, root, root, {}, 'c');
      expect(getDefaultFormState(context, { schema: root, rootSchema: root })).toEqual({ c: 'p' });
      expect(
        getFilledDefault(context, retrieveSchema(context, root.properties!.c as RJSFSchema, root), root, fill),
      ).toBe('p');
    },
  );

  it.each<{ name: string; root: RJSFSchema; key: string }>([
    {
      name: 'an extra key a pattern matches, beside an additionalProperties',
      root: {
        type: 'object',
        patternProperties: { '^x': { allOf: [{ type: 'string' }, { default: 'a' }] } },
        additionalProperties: { if: { minLength: 1 }, then: { default: 'then' } },
        default: { x1: 'p' },
      },
      key: 'x1',
    },
    {
      name: 'an extra key a pattern matches, beside an unevaluatedProperties',
      root: {
        type: 'object',
        patternProperties: { '^x': { allOf: [{ type: 'string' }, { default: 'a' }] } },
        unevaluatedProperties: { if: { minLength: 1 }, then: { default: 'then' } },
        default: { x1: 'p' },
      },
      key: 'x1',
    },
    {
      name: 'an extra key beside an additionalProperties, with an unevaluatedProperties',
      root: {
        type: 'object',
        additionalProperties: { allOf: [{ type: 'string' }, { default: 'a' }] },
        unevaluatedProperties: { if: { minLength: 1 }, then: { default: 'then' } },
        default: { x1: 'p' },
      },
      key: 'x1',
    },
    {
      name: 'a declared property beside a pattern its name does not match',
      root: {
        type: 'object',
        properties: { c: { allOf: [{ type: 'string' }, { default: 'a' }] } },
        patternProperties: { '^z': { if: { minLength: 1 }, then: { default: 'then' } } },
        default: { c: 'p' },
      },
      key: 'c',
    },
  ])("reads $name reading data off its parent's fill", ({ root, key }) => {
    const context: SchemaContext = { validator: answering() };
    const fill = childFillOf(context, root, root, {}, key);
    const child = (root.properties?.[key] ?? root.patternProperties?.['^x'] ?? root.additionalProperties) as RJSFSchema;
    expect(getDefaultFormState(context, { schema: root, rootSchema: root })).toEqual({ [key]: 'p' });
    expect(getFilledDefault(context, retrieveSchema(context, child, root), root, fill)).toBe('p');
  });

  it("reads a child an ancestor's const or option default gives a value off its parent's fill", () => {
    const constRoot: RJSFSchema = { type: 'object', properties: { a: { type: 'string' } }, const: { a: 'c' } };
    const constFill = childFillOf(descendantWins, constRoot, constRoot, {}, 'a');
    expect(getFilledDefault(descendantWins, { type: 'string' }, constRoot, constFill)).toBe('c');
    const optionRoot: RJSFSchema = {
      type: 'object',
      properties: { a: { type: 'string' } },
      oneOf: [{ default: { a: 'o' } }],
    };
    const optionFill = childFillOf(descendantWins, optionRoot, optionRoot, {}, 'a');
    expect(getFilledDefault(descendantWins, { type: 'string' }, optionRoot, optionFill)).toBe('o');
    const refRoot: RJSFSchema = {
      type: 'object',
      definitions: { option: { default: { a: 'r' } } },
      properties: { a: { type: 'string' } },
      oneOf: [{ $ref: '#/definitions/option' }],
    };
    const refFill = childFillOf(descendantWins, refRoot, refRoot, {}, 'a');
    expect(getFilledDefault(descendantWins, { type: 'string' }, refRoot, refFill)).toBe('r');
  });

  it.each<{ name: string; tuple: RJSFSchema }>([
    { name: 'prefixItems', tuple: { type: 'array', prefixItems: [{ type: 'string', default: 'a' }] } },
    { name: 'an items list', tuple: { type: 'array', items: [{ type: 'string', default: 'a' }] } },
  ])('reads the item defaults a tuple declares through $name as its default, as the fill writes them', ({ tuple }) => {
    expect(getFilledDefault(descendantWins, tuple, tuple)).toEqual(['a']);
  });

  it("reads a child deciding nothing from data off its parent's fill", () => {
    const root: RJSFSchema = { type: 'object', properties: { c: { type: 'string' } }, default: { c: 'object' } };
    const fill = childFillOf(descendantWins, root, root, {}, 'c');
    expect(getFilledDefault(descendantWins, { type: 'string', default: 'resolved' }, root, fill)).toBe('object');
  });

  it('reads a child of a fill the caller made by what that fill hands down', () => {
    const root: RJSFSchema = { type: 'object', properties: { a: { type: 'string' } } };
    const fill = childFillOf(descendantWins, root, root, { inheritedDefault: { a: 'x' } }, 'a');
    expect(getFilledDefault(descendantWins, { type: 'string' }, root, fill)).toBe('x');
    const constFill = childFillOf(descendantWins, root, root, { inheritedConst: { a: 'c' } }, 'a');
    expect(getFilledDefault(descendantWins, { type: 'string' }, root, constFill)).toBe('c');
  });

  it('reads no default for a tuple item no default reaches, though an ancestor declares one', () => {
    const tuple: RJSFSchema = {
      type: 'array',
      prefixItems: [{ type: 'object', properties: { a: { type: 'string' } } }, { type: 'boolean' }],
    };
    const root: RJSFSchema = { type: 'object', default: {}, required: ['t'], properties: { t: tuple } };
    const tupleFill = childFillOf(descendantWins, root, root, {}, 't');
    expect(childFillOf(descendantWins, tuple, root, tupleFill, 0).inheritedDefault).toBeUndefined();
    expect(
      getFilledDefault(
        descendantWins,
        { type: 'boolean' },
        root,
        childFillOf(descendantWins, tuple, root, tupleFill, 1),
      ),
    ).toBeUndefined();
  });

  it.each(
    (
      [
        {
          name: 'additionalProperties',
          keywords: { additionalProperties: { allOf: [{ type: 'string' }, { default: 'a' }] } },
        },
        {
          name: 'patternProperties',
          keywords: { patternProperties: { '^c': { allOf: [{ type: 'string' }, { default: 'a' }] } } },
        },
        {
          name: 'unevaluatedProperties',
          keywords: { unevaluatedProperties: { allOf: [{ type: 'string' }, { default: 'a' }] } },
        },
        {
          name: 'additionalProperties naming a $ref to an allOf',
          keywords: {
            $defs: { Extra: { allOf: [{ type: 'string' }, { default: 'a' }] } },
            additionalProperties: { $ref: '#/$defs/Extra' },
          },
        },
      ] satisfies { name: string; keywords: RJSFSchema }[]
    ).flatMap((entry) => (['skipDefaults', 'populateDefaults'] as const).map((allOf) => ({ ...entry, allOf }))),
  )(
    "reads an extra key its object's retrieved schema stubs as the fill writes it, its $name holding an allOf, under $allOf (#5954)",
    ({ keywords, allOf }) => {
      const root: RJSFSchema = { type: 'object', default: { c: 'p' }, ...keywords };
      const context: SchemaContext = { validator: answering(), defaultFormStateBehavior: { allOf } };
      const filled = getDefaultFormState(context, { schema: root, rootSchema: root });
      // `populateDefaults` merges the key's own `default` over the object's, as for a property the object declares
      expect(filled).toEqual({ c: allOf === 'populateDefaults' ? 'a' : 'p' });
      const retrieved = retrieveSchema(context, root, root, filled);
      const stub = retrieveSchema(
        context,
        getByPath<RJSFSchema>(retrieved, ['properties', 'c']),
        root,
        getByPath(filled, ['c']),
      );
      expect(getFilledDefault(context, stub, root, childFillOf(context, retrieved, root, {}, 'c'))).toBe(
        getByPath(filled, ['c']),
      );
    },
  );

  it("reads an extra key its object's default doesn't name by the default its stub declares, as the add button writes it (#5954)", () => {
    const root: RJSFSchema = { type: 'object', additionalProperties: { type: 'string', default: 'x' } };
    const formData = { d: 'u' };
    const retrieved = retrieveSchema(descendantWins, root, root, formData);
    const stub = getByPath<RJSFSchema>(retrieved, ['properties', 'd']);
    expect(getFilledDefault(descendantWins, stub, root, childFillOf(descendantWins, retrieved, root, {}, 'd'))).toBe(
      'x',
    );
  });

  it("fills an object holding only extra keys its default doesn't name with none of them, as it holds no data (#5954)", () => {
    const root: RJSFSchema = { type: 'object', additionalProperties: { type: 'string', default: 'x' } };
    const retrieved = retrieveSchema(descendantWins, root, root, { d: 'x' });
    expect(getFilledDefault(descendantWins, retrieved, root)).toBeUndefined();
    expect(
      getFilledDefault(
        descendantWins,
        getByPath<RJSFSchema>(retrieved, ['properties', 'd']),
        root,
        childFillOf(descendantWins, retrieved, root, {}, 'd'),
      ),
    ).toBe('x');
  });
});
