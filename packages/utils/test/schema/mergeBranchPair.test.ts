import { createSchemaUtils } from '../../src/index.ts';
import type { RJSFSchema } from '../../src/index.ts';
import { mergeBranchPair } from '../../src/schema/shallowAllOfMerge.ts';
import { miniValidator } from './graph/miniValidator.ts';

const retrieved = (schema: RJSFSchema, formData?: unknown) =>
  createSchemaUtils({ validator: miniValidator() }, schema).retrieveSchema(schema, formData);

/** The property `key` of `schema` retrieved for `formData`, itself retrieved for its own data */
function retrievedProperty(schema: RJSFSchema, formData: Record<string, unknown>, key: string): RJSFSchema {
  const schemaUtils = createSchemaUtils({ validator: miniValidator() }, schema);
  const property = schemaUtils.retrieveSchema(schema, formData).properties?.[key];
  return schemaUtils.retrieveSchema(typeof property === 'object' ? property : {}, formData[key]);
}

const plain = (schema: unknown): unknown => JSON.parse(JSON.stringify(schema));

describe('a then, else, dependencies schema or chosen option met with the field as an allOf entry is', () => {
  describe('a tuple and a single items (#6020)', () => {
    it("meets each position of the field's tuple with a then's single items, which stays for the items past it", () => {
      const schema: RJSFSchema = {
        type: 'array',
        items: [{ type: 'string', minLength: 3 }, { type: 'number' }],
        if: true,
        then: { items: { title: 'T' } },
      };
      expect(plain(retrieved(schema, ['x']))).toMatchObject({
        items: [
          { type: 'string', minLength: 3, title: 'T' },
          { type: 'number', title: 'T' },
        ],
        additionalItems: { title: 'T' },
      });
    });

    it("meets each position of a then's tuple with the field's single items, which stays for the items past it", () => {
      const schema: RJSFSchema = {
        type: 'array',
        items: { type: 'string', minLength: 3 },
        if: true,
        then: { items: [{ title: 'T' }] },
      };
      expect(plain(retrieved(schema, ['x']))).toMatchObject({
        items: [{ type: 'string', minLength: 3, title: 'T' }],
        additionalItems: { type: 'string', minLength: 3 },
      });
    });
  });

  describe('a tuple items and a prefixItems tuple (#6021)', () => {
    it('meets the two into one tuple, under the keyword of the later draft', () => {
      const schema: RJSFSchema = {
        type: 'array',
        items: [{ type: 'string', minLength: 3 }],
        if: true,
        then: { prefixItems: [{ title: 'T' }] },
      };
      const met = plain(retrieved(schema, ['x']));
      expect(met).toMatchObject({ prefixItems: [{ type: 'string', minLength: 3, title: 'T' }] });
      expect(met).not.toHaveProperty('items');
    });
  });

  describe('a property a branch declares again (#6046)', () => {
    const under = (own: RJSFSchema, branch: RJSFSchema, data: unknown) =>
      plain(
        retrievedProperty(
          {
            type: 'object',
            properties: { k: { type: 'string' }, p: own },
            dependentSchemas: { k: { properties: { p: branch } } },
          },
          { k: '1', p: data },
          'p',
        ),
      );

    it('keeps the allOf entries of both', () => {
      expect(under({ allOf: [{ required: ['a'] }] }, { allOf: [{ required: ['b'] }] }, {})).toMatchObject({
        required: ['a', 'b'],
      });
    });

    it('keeps the not of both', () => {
      expect(under({ not: { required: ['a'] } }, { not: { required: ['b'] } }, { a: 1 })).toMatchObject({
        not: { anyOf: [{ required: ['a'] }, { required: ['b'] }] },
      });
    });

    it('joins the lists of a dependentRequired key', () => {
      expect(under({ dependentRequired: { x: ['a'] } }, { dependentRequired: { x: ['b'] } }, { x: 1 })).toMatchObject({
        required: ['a', 'b'],
      });
    });
  });

  describe("a field's own not and a branch that rejects (#6085)", () => {
    it("keeps the field's not beside a then that is false", () => {
      const schema: RJSFSchema = { enum: ['a', 'b', 'c'], not: { const: 'c' }, if: { const: 'b' }, then: false };
      expect(plain(retrieved(schema, 'b'))).toMatchObject({ not: { anyOf: [{ const: 'c' }, {}] } });
    });

    it("keeps the field's not beside a then's", () => {
      const schema: RJSFSchema = {
        enum: ['a', 'b', 'c'],
        not: { const: 'c' },
        if: { enum: ['b', 'c'] },
        then: { not: { const: 'b' } },
      };
      expect(plain(retrieved(schema, 'c'))).toMatchObject({ not: { anyOf: [{ const: 'c' }, { const: 'b' }] } });
    });
  });

  describe('a tuple an option merged beside dependencies declares (#6048)', () => {
    it("meets it with the field's own position by position, as a then's is", () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: {
          k: { type: 'string' },
          list: { type: 'array', prefixItems: [{ type: 'string' }, { type: 'number', title: 'Own' }] },
        },
        dependencies: {},
        oneOf: [{ properties: { list: { prefixItems: [{ title: 'Short' }] } } }],
      };
      expect(plain(retrievedProperty(schema, { k: 'x' }, 'list'))).toMatchObject({
        prefixItems: [
          { type: 'string', title: 'Short' },
          { type: 'number', title: 'Own' },
        ],
      });
    });
  });
});

describe('mergeBranchPair()', () => {
  it.each<[string, RJSFSchema, RJSFSchema, RJSFSchema]>([
    [
      'keeps the stricter of two bounds',
      { minimum: 5, maxLength: 3 },
      { minimum: 3, maxLength: 9 },
      { minimum: 5, maxLength: 3 },
    ],
    ['joins the required of both', { required: ['a'] }, { required: ['b'] }, { required: ['a', 'b'] }],
    [
      "takes the branch's annotations",
      { title: 'Own', readOnly: true },
      { title: 'Branch', readOnly: false },
      { title: 'Branch', readOnly: false },
    ],
    ["takes the branch's examples", { examples: ['a'] }, { examples: ['b'] }, { examples: ['b'] }],
    [
      "lays the branch's object default over the field's key by key",
      { default: { x: 1 } },
      { default: { y: 2 } },
      { default: { x: 1, y: 2 } },
    ],
    [
      "takes the branch's const and format",
      { const: 'a', format: 'email' },
      { const: 'b', format: 'uri' },
      { const: 'b', format: 'uri' },
    ],
    ['keeps the types both name', { type: ['string', 'null'] }, { type: 'string' }, { type: 'string' }],
    [
      'keeps several types both name',
      { type: ['string', 'null', 'number'] },
      { type: ['null', 'string'] },
      { type: ['null', 'string'] },
    ],
    ['reads an integer as a number', { type: 'number' }, { type: 'integer' }, { type: 'integer' }],
    [
      'reads a number beside an integer as the integers',
      { type: 'integer' },
      { type: ['number', 'null'] },
      { type: 'integer' },
    ],
    ["takes the branch's type where the two share none", { type: 'string' }, { type: 'boolean' }, { type: 'boolean' }],
    [
      "keeps the values both enums allow, in the branch's order",
      { enum: ['a', 'b', 'c'] },
      { enum: ['c', 'a', 'd'] },
      { enum: ['c', 'a'] },
    ],
    ["takes the branch's enum where the two share no value", { enum: ['a'] }, { enum: ['b'] }, { enum: ['b'] }],
    [
      "takes the branch's anyOf, which the plan merges with the field's",
      { anyOf: [{ const: 1 }] },
      { anyOf: [{ const: 2 }] },
      { anyOf: [{ const: 2 }] },
    ],
    ['keeps bounds leaving no value between them', { minimum: 5 }, { maximum: 3 }, { minimum: 5, maximum: 3 }],
    [
      'joins the lists of a dependentRequired key',
      { dependentRequired: { x: ['a'] } },
      { dependentRequired: { x: ['b'], y: ['c'] } },
      { dependentRequired: { x: ['a', 'b'], y: ['c'] } },
    ],
    [
      'meets the schemas of a dependentSchemas key',
      { dependentSchemas: { x: { required: ['a'] } } },
      { dependentSchemas: { x: { required: ['b'] } } },
      { dependentSchemas: { x: { required: ['a', 'b'] } } },
    ],
    [
      'meets two unevaluatedProperties schemas',
      { unevaluatedProperties: { minLength: 1 } },
      { unevaluatedProperties: { maxLength: 3 } },
      { unevaluatedProperties: { minLength: 1, maxLength: 3 } },
    ],
    [
      "takes a branch's boolean unevaluatedProperties",
      { unevaluatedProperties: { minLength: 1 } },
      { unevaluatedProperties: false },
      { unevaluatedProperties: false },
    ],
  ])('%s', (_, own, branch, expected) => {
    expect(mergeBranchPair(own, branch)).toEqual(expected);
  });

  it("takes the branch's value of a keyword it doesn't know", () => {
    const ranked = (rank: number) => {
      const schema: RJSFSchema = {};
      Reflect.set(schema, 'x-rank', rank);
      return schema;
    };
    expect(mergeBranchPair(ranked(1), ranked(2))).toEqual({ 'x-rank': 2 });
  });

  it('meets the properties and patterns both declare, and keeps the rest of each in order', () => {
    const own: RJSFSchema = {
      properties: { a: { type: 'string' }, b: { minLength: 1 } },
      patternProperties: { '^x': { type: 'number' } },
    };
    const branch: RJSFSchema = {
      properties: { b: { title: 'B' }, c: { type: 'number' } },
      patternProperties: { '^x': { minimum: 1 }, '^y': {} },
    };
    const met = mergeBranchPair(own, branch);
    expect(met).toEqual({
      properties: { a: { type: 'string' }, b: { minLength: 1, title: 'B' }, c: { type: 'number' } },
      patternProperties: { '^x': { type: 'number', minimum: 1 }, '^y': {} },
    });
    expect(Object.keys(typeof met === 'object' ? (met.properties ?? {}) : {})).toEqual(['a', 'b', 'c']);
  });

  it("keeps a key a branch adds where the field's additionalProperties rejects it, and an additionalProperties of true", () => {
    expect(
      mergeBranchPair(
        { properties: { a: {} }, additionalProperties: false },
        { properties: { b: { type: 'string' } }, patternProperties: { '^x': {} } },
      ),
    ).toEqual({
      properties: { a: {}, b: { type: 'string' } },
      patternProperties: { '^x': {} },
      additionalProperties: false,
    });
    expect(mergeBranchPair({ properties: { a: {} } }, { additionalProperties: true })).toEqual({
      properties: { a: {} },
      additionalProperties: true,
    });
    expect(mergeBranchPair({ additionalProperties: { minLength: 1 } }, { additionalProperties: false })).toEqual({
      additionalProperties: false,
    });
  });

  it('reads a schema that is false, true or null as the library does', () => {
    expect(mergeBranchPair({ type: 'string' }, false)).toBe(false);
    expect(mergeBranchPair(true, { type: 'string' })).toEqual({ type: 'string' });
    expect(mergeBranchPair({ type: 'string' }, {})).toEqual({ type: 'string' });
  });

  describe('items', () => {
    const string: RJSFSchema = { type: 'string' };
    it.each<[string, RJSFSchema, RJSFSchema, RJSFSchema]>([
      [
        'meets two single items',
        { items: string },
        { items: { minLength: 1 } },
        { items: { type: 'string', minLength: 1 } },
      ],
      ['keeps a single items beside one allowing any item', { items: {} }, { items: true }, { items: true }],
      [
        "takes a branch's items beside an additionalItems describing no item",
        { additionalItems: false },
        { items: string },
        { items: string },
      ],
      [
        "keeps the field's tuple beside a branch's additionalItems describing no item",
        { items: [string] },
        { additionalItems: false },
        { items: [string] },
      ],
      [
        'lines a shorter tuple up by its additionalItems',
        { items: [string], additionalItems: { minLength: 1 } },
        { items: [{}, { title: 'B' }] },
        { items: [string, { minLength: 1, title: 'B' }], additionalItems: { minLength: 1 } },
      ],
      [
        'ends the tuple at a position a false additionalItems leaves no item',
        { items: [string], additionalItems: false },
        { items: [{}, { title: 'B' }] },
        { items: [string], additionalItems: false },
      ],
      [
        'allows no item where the first position allows none',
        { items: [string], additionalItems: string },
        { items: false },
        { items: false },
      ],
      [
        'reads a true position of a draft-07 tuple as the {} it means',
        { items: [true] },
        { items: [true, string] },
        { items: [{}, string] },
      ],
      [
        'keeps a true position of a prefixItems tuple',
        { prefixItems: [true] },
        { prefixItems: [true, string] },
        { prefixItems: [true, string] },
      ],
      [
        "lines a branch's tuple up by its unevaluatedItems",
        { prefixItems: [string, string] },
        { prefixItems: [{}], unevaluatedItems: false },
        { prefixItems: [string], items: false, unevaluatedItems: false },
      ],
      [
        "takes the items past a prefixItems tuple from the other's single items",
        { prefixItems: [string] },
        { items: { minLength: 1 } },
        { prefixItems: [{ type: 'string', minLength: 1 }], items: { minLength: 1 } },
      ],
    ])('%s', (_, own, branch, expected) => {
      expect(mergeBranchPair(own, branch)).toEqual(expected);
    });

    it("reads the field's unevaluatedItems as its rest only where the branch sits in a schema of its own", () => {
      const own: RJSFSchema = { prefixItems: [string], unevaluatedItems: false };
      const branch: RJSFSchema = { prefixItems: [{}, { title: 'B' }], unevaluatedItems: { minLength: 1 } };
      expect(mergeBranchPair(own, branch)).toEqual({
        prefixItems: [string, { title: 'B' }],
        unevaluatedItems: { minLength: 1 },
      });
      expect(mergeBranchPair(own, branch, true)).toEqual({
        prefixItems: [string],
        items: false,
        unevaluatedItems: false,
      });
    });
  });
});
