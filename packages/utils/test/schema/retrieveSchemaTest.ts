import type { MockInstance } from 'vitest';

import { EXTRA_KEYS_ELSEWHERE_FLAG } from '../../src/constants.ts';
import {
  ADDITIONAL_PROPERTY_FLAG,
  EXTRA_KEY_OPTION_KEY,
  GUESSED_TYPE_FLAG,
  getAdditionalPropertySchema,
  createSchemaUtils,
  definitionDisputes,
  definitionRefs,
  englishStringTranslator,
  getByPath,
  getPropertySchema,
  getRenderedOptionSchema,
  hasSchemaMarker,
  isObject,
  isSchemaObject,
  isTupleSchema,
  JSON_SCHEMA_DRAFT_2019_09,
  JSON_SCHEMA_DRAFT_2020_12,
  OPTION_VALUES_FLAG,
  PROPERTIES_KEY,
  RJSF_PROVENANCE_KEY,
  RJSF_REF_CYCLE_KEY,
  RJSF_REF_KEY,
  noop,
  renderedOptionTitles,
  renderedOptionsUiSchema,
} from '../../src/index.ts';
import type { CustomMergeAllOf, RJSFMarkedSchema, RJSFSchema } from '../../src/index.ts';
import parseSchemaGraph from '../../src/schema/graph/parseSchemaGraph.ts';
import { retrieveSchema } from '../../src/schema/index.ts';
import {
  expandRefCycle,
  fieldOf,
  getAdditionalPropertyType,
  getScoringTarget,
  getValidationTarget,
  resolveMergedOwnRef,
  resolveOwnRef,
  retrieveFieldFor,
  stubExistingAdditionalProperties,
} from '../../src/schema/retrieveSchema.ts';
import shallowAllOfMerge, { mergedPair, mergeOptionLists } from '../../src/schema/shallowAllOfMerge.ts';
import { DEPENDENCY_SPELLINGS } from '../testUtils/dependencySpellings.ts';
import {
  PROPERTY_DEPENDENCIES,
  RECURSIVE_REF,
  RECURSIVE_REF_ALLOF,
  SCHEMA_AND_ONEOF_REF_DEPENDENCIES,
  SCHEMA_AND_REQUIRED_DEPENDENCIES,
  SCHEMA_DEPENDENCIES,
  SCHEMA_WITH_MULTIPLE_CONDITIONS,
  SCHEMA_WITH_NESTED_CONDITIONS,
  SCHEMA_WITH_ONEOF_NESTED_DEPENDENCIES,
  SCHEMA_WITH_SINGLE_CONDITION,
  SUPER_SCHEMA,
} from '../testUtils/testData.ts';
import looseSchema from './graph/looseSchema.ts';
import { check, miniValidator } from './graph/miniValidator.ts';
import type { TestValidatorType } from './types.ts';

/** Reads a subschema handed out by `retrieveSchema()` as the schema it is, or the empty schema for any other value */
function schemaOf(value: unknown): RJSFSchema {
  return isObject(value) && !Array.isArray(value) ? value : {};
}

/** Retrieves the subschema a retrieved `schema` holds at `key`, as the field rendering it does: `retrieveSchema()`
 * hands out a `$ref` below the schema it retrieves as it stands, for the field holding it to resolve
 */
function retrieveProperty(
  testValidator: TestValidatorType,
  schema: RJSFSchema,
  key: string,
  rootSchema: RJSFSchema,
  formData?: unknown,
): RJSFSchema {
  return retrieveSchema({ validator: testValidator }, schemaOf(schema.properties?.[key]), rootSchema, formData);
}

export default function retrieveSchemaTest(testValidator: TestValidatorType) {
  describe('getAdditionalPropertyType()', () => {
    it('returns the type the schema names, resolving a nullable one', () => {
      expect(getAdditionalPropertyType({ type: 'string' })).toBe('string');
      expect(getAdditionalPropertyType({ type: ['integer', 'null'] })).toBe('integer');
      expect(getAdditionalPropertyType({ type: ['null'] })).toBe('null');
    });
    it('returns the type the schema implies', () => {
      expect(getAdditionalPropertyType({ properties: { foo: { type: 'string' } } })).toBe('object');
    });
    it('returns the type the values of a typeless enum have', () => {
      // `getSchemaType()` answers `string` for any typeless `enum`, which would seed one of numbers with a string it
      // rejects
      expect(getAdditionalPropertyType({ enum: [1, 2] })).toBe('number');
      expect(getAdditionalPropertyType({ enum: [null, 1] })).toBe('number');
      expect(getAdditionalPropertyType({ enum: [null] })).toBe('null');
      expect(getAdditionalPropertyType({ type: 'string', enum: ['a'] })).toBe('string');
    });
    it('returns the type anyOf or oneOf options agree on', () => {
      expect(getAdditionalPropertyType({ anyOf: [{ properties: {} }, { type: 'object' }] })).toBe('object');
      expect(getAdditionalPropertyType({ oneOf: [{ type: 'number', minimum: 0 }, { type: 'number' }] })).toBe('number');
      // Each option is read the same way the schema itself is, so an option's own typeless `enum` speaks for it rather
      // than answering the `string` `getSchemaType()` gives any of them
      expect(getAdditionalPropertyType({ anyOf: [{ enum: [1] }, { enum: [2, 3] }] })).toBe('number');
    });
    it('returns undefined for anyOf or oneOf options that disagree about the type', () => {
      expect(getAdditionalPropertyType({ anyOf: [{ type: 'string' }, { type: 'number' }] })).toBeUndefined();
      expect(getAdditionalPropertyType({ oneOf: [{ type: 'string' }, true] })).toBeUndefined();
      expect(getAdditionalPropertyType({ anyOf: [{ minLength: 2 }] })).toBeUndefined();
    });
    it('returns the type an allOf entry names, since the merge holds the value to every entry at once', () => {
      expect(getAdditionalPropertyType({ allOf: [{ type: 'number' }] })).toBe('number');
      // An entry naming no type adds nothing to the one that does, whichever order they come in
      expect(getAdditionalPropertyType({ allOf: [{ minimum: 0 }, { type: 'number' }] })).toBe('number');
      expect(getAdditionalPropertyType({ allOf: [true, { enum: [1, 2] }] })).toBe('number');
      expect(getAdditionalPropertyType({ allOf: [{ minimum: 0 }] })).toBeUndefined();
    });
    it('reads the allOf entries beside options that name no type between them', () => {
      expect(getAdditionalPropertyType({ allOf: [{ type: 'number' }], anyOf: [{ minimum: 1 }, { maximum: 5 }] })).toBe(
        'number',
      );
      expect(
        getAdditionalPropertyType({ allOf: [{ type: 'number' }], anyOf: [{ type: 'number' }, { type: 'string' }] }),
      ).toBe('number');
    });
    it('reads the schema as it stands, and the options retrieveSchema() resolved for it', () => {
      const rootSchema: RJSFSchema = {
        definitions: {
          cat: { type: 'object', properties: { meow: { type: 'string' } } },
          dog: { properties: { woof: { type: 'string' } } },
        },
      };
      const subSchema: RJSFSchema = { oneOf: [{ $ref: '#/definitions/cat' }, { $ref: '#/definitions/dog' }] };
      expect(getAdditionalPropertyType(subSchema)).toBeUndefined();
      expect(getAdditionalPropertyType({ $ref: '#/definitions/cat' })).toBeUndefined();
      expect(
        getAdditionalPropertyType(retrieveSchema({ validator: testValidator }, subSchema, rootSchema, undefined, true)),
      ).toBe('object');
    });
    it('returns undefined for a schema that says nothing about the type', () => {
      expect(getAdditionalPropertyType({})).toBeUndefined();
      expect(getAdditionalPropertyType({ minLength: 2 })).toBeUndefined();
    });
  });
  describe('getValidationTarget()', () => {
    it('names a subschema of the root by its place, and hands any other schema over itself', () => {
      const a: RJSFSchema = { type: 'string' };
      const rootSchema: RJSFSchema = { definitions: { a } };
      expect(getValidationTarget(a, rootSchema)).toEqual({
        $ref: '#/definitions/a',
      });
      expect(getValidationTarget({ type: 'number' }, rootSchema)).toEqual({ type: 'number' });
    });
  });
  describe('getScoringTarget()', () => {
    it('names an option by its place, and leaves out the required lists of one stating any, as matching scores it', () => {
      const plain: RJSFSchema = { properties: { x: { type: 'string' } } };
      const requiring: RJSFSchema = { properties: { x: { type: 'string', minLength: 3 } }, required: ['x'] };
      const rootSchema: RJSFSchema = { oneOf: [plain, requiring] };
      expect(getScoringTarget(plain, rootSchema)).toEqual({ $ref: '#/oneOf/0' });
      // The copy keeps the option's property by its place, and drops the `required` beside it
      expect(getScoringTarget(requiring, rootSchema)).toEqual({
        properties: { x: { $ref: '#/oneOf/1/properties/x' } },
      });
    });
  });
  describe('resolveOwnRef()', () => {
    const components = {
      schemas: {
        M: { $ref: '#/components/schemas/O', properties: { b: { type: 'string' } } },
        O: { type: 'object', properties: { a: { type: 'string' } } },
      },
    };
    const option: RJSFSchema = { $ref: '#/components/schemas/M' };

    it('reads a definition no $ref of the root reaches as the form reads it, the keywords beside a chained $ref merged in', () => {
      const unreached: RJSFSchema = { components };
      const reached: RJSFSchema = { components, properties: { x: { $ref: '#/components/schemas/M' } } };
      const expected = {
        type: 'object',
        properties: { b: { type: 'string' }, a: { type: 'string' } },
        [RJSF_REF_KEY]: '#/components/schemas/M',
      };

      expect(resolveOwnRef(option, unreached)).toEqual(expected);
      expect(resolveOwnRef(option, reached)).toEqual(expected);
      expect(retrieveSchema({ validator: testValidator }, option, unreached).properties).toEqual(expected.properties);
    });
    it('resolves the $ref of a property two allOf entries declare from the entry holding it', () => {
      const root: RJSFSchema = {
        definitions: {
          D: { title: 'D title', oneOf: [{ $ref: '#/definitions/A' }, { type: 'number' }] },
          A: { type: 'string' },
        },
        type: 'object',
        allOf: [
          { properties: { x: { description: 'from entry 1' } } },
          { properties: { x: true } },
          { properties: { x: { $ref: '#/definitions/D' } } },
        ],
      };
      const x = retrieveSchema({ validator: testValidator }, root, root, {}).properties?.x;
      expect(isSchemaObject(x) && resolveOwnRef(x, root)).toEqual({
        description: 'from entry 1',
        title: 'D title',
        oneOf: [{ $ref: '#/definitions/A' }, { type: 'number' }],
        [RJSF_REF_KEY]: '#/definitions/D',
      });
    });
    it('throws for a $ref that names no definition', () => {
      expect(() => resolveOwnRef({ $ref: '#/components/schemas/missing' }, { components })).toThrow(
        'Could not find a definition for #/components/schemas/missing.',
      );
    });
  });
  describe('the view of data that is no object, under an if', () => {
    const schema: RJSFSchema = {
      type: ['string', 'number', 'object'],
      oneOf: [{ const: 'a' }, { const: 'b' }, { const: 'c' }],
      if: { const: 'a' },
      then: { title: 'met' },
      else: { title: 'unmet' },
    };
    const validator = miniValidator();
    const viewOf = (formData: unknown, customMergeAllOf?: CustomMergeAllOf) =>
      retrieveSchema({ validator, customMergeAllOf }, schema, schema, formData);

    it('is one object for every value taking the same branch, whatever value came between', () => {
      const unmet = viewOf('b');
      const met = viewOf('a');

      expect(unmet.title).toBe('unmet');
      expect(met.title).toBe('met');
      expect(viewOf('c')).toBe(unmet);
      expect(viewOf(1)).toBe(unmet);
      expect(viewOf('a')).toBe(met);
    });
    it('is the view an object deciding the branch alike gets afresh, and not shared with another merge of allOf', () => {
      viewOf('b');

      expect(viewOf({})).toEqual(retrieveSchema({ validator: miniValidator() }, schema, schema, {}));
      expect(viewOf('b', (merged) => merged)).not.toBe(viewOf('b'));
    });
    it('is not shared with a field whose dependencies another object qualified', () => {
      const dependent: RJSFSchema = {
        properties: { a: {}, b: {} },
        dependencies: { a: { required: ['x'] }, b: { required: ['y'] } },
      };
      const root = parseSchemaGraph(dependent);
      const field = fieldOf(root, dependent);
      const requiredBeside = (depData: unknown) =>
        retrieveFieldFor({ validator }, root, field, undefined, depData).schema.required;

      expect(requiredBeside({ a: 1 })).toEqual(['x']);
      expect(requiredBeside({ b: 1 })).toEqual(['y']);
    });
  });
  describe('a field that allows no value (#6085)', () => {
    const rootSchema: RJSFSchema = {
      $defs: { Never: false, Alias: { $ref: '#/$defs/Never' } },
      type: 'object',
      properties: { gone: false },
    };
    const retrieve = (schema: RJSFSchema) => retrieveSchema({ validator: testValidator }, schema, rootSchema);

    it('is read as not: {} where it is false, as a false branch reads', () => {
      // The property as a parent's field hands it on, `false` itself
      expect(retrieve(getPropertySchema(rootSchema, 'gone'))).toEqual({ not: {} });
    });
    it.each<[string, RJSFSchema, RJSFMarkedSchema]>([
      ['a $ref to false', { $ref: '#/$defs/Never' }, { not: {}, [RJSF_REF_KEY]: '#/$defs/Never' }],
      ['a chain of $refs to false', { $ref: '#/$defs/Alias' }, { not: {}, [RJSF_REF_KEY]: '#/$defs/Alias' }],
      [
        'a $ref to false beside a title',
        { $ref: '#/$defs/Never', title: 't' },
        { title: 't', not: {}, [RJSF_REF_KEY]: '#/$defs/Never' },
      ],
    ])('is read with not: {} where it is %s', (_, schema, expected) => {
      expect(retrieve(schema)).toEqual(expected);
    });
  });
  describe('resolveMergedOwnRef()', () => {
    it('resolves a $ref none of the seeds declares as resolveOwnRef() resolves it', () => {
      const rootSchema: RJSFSchema = { definitions: { a: { type: 'string', title: 'A' } } };
      const schema: RJSFSchema = { $ref: '#/definitions/a', description: 'D' };
      const resolved = resolveMergedOwnRef(parseSchemaGraph(rootSchema), [], schema);
      expect(resolved).toBe(resolveOwnRef(schema, rootSchema));
      expect(resolved).toMatchObject({ type: 'string', title: 'A', description: 'D' });
    });
  });
  describe('the extra-key keywords the merge of an allOf keeps (#5886)', () => {
    // JSON Schema reads an absent keyword as `true`, where the form reads it as `additionalPropertiesWhenAbsent` says
    it.each<[string, RJSFSchema]>([
      ['additionalProperties: true', { additionalProperties: true }],
      ['additionalProperties: {}', { additionalProperties: {} }],
    ])('keeps %s through the merge, which it would drop as saying nothing', (_, keyword) => {
      const schema: RJSFSchema = { type: 'object', ...keyword, allOf: [{ properties: { a: { type: 'string' } } }] };
      expect(retrieveSchema({ validator: testValidator }, schema, schema)).toEqual({
        type: 'object',
        ...keyword,
        properties: { a: { type: 'string' } },
      });
    });
    it("keeps an allOf entry's additionalProperties: true, which the merged object takes", () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: { a: { type: 'string' } },
        allOf: [{ additionalProperties: true }],
      };
      expect(retrieveSchema({ validator: testValidator }, schema, schema).additionalProperties).toBe(true);
    });
    // `shallowAllOfMerge()` sets it aside and puts it back, so this catches a merge that stops putting it back
    it('keeps an unevaluatedProperties: true, which the merge keeps as it stands', () => {
      const schema: RJSFSchema = {
        type: 'object',
        unevaluatedProperties: true,
        allOf: [{ properties: { a: { type: 'string' } } }],
      };
      expect(retrieveSchema({ validator: testValidator }, schema, schema)).toHaveProperty(
        'unevaluatedProperties',
        true,
      );
    });
    // An entry's `unevaluatedProperties` sees only that entry's annotations, where the object's own sees its entries'
    it.each<[string, RJSFSchema, boolean | undefined]>([
      [
        "closes an additionalProperties: true a sibling entry's unevaluatedProperties: false closes",
        {
          allOf: [
            { additionalProperties: true },
            { properties: { a: { type: 'string' } }, unevaluatedProperties: false },
          ],
        },
        false,
      ],
      [
        "closes an additionalProperties: true a sibling entry's unevaluatedProperties: false closes beside no properties",
        { allOf: [{ additionalProperties: true }, { unevaluatedProperties: false }] },
        false,
      ],
      [
        "closes an additionalProperties: true a sibling entry's unevaluatedProperties: false closes beside dependencies naming keys",
        {
          allOf: [
            { additionalProperties: true },
            { properties: { a: { type: 'string' } }, dependencies: { a: ['b'] }, unevaluatedProperties: false },
          ],
        },
        false,
      ],
      [
        "closes the object's own additionalProperties: true an entry's unevaluatedProperties: false closes",
        {
          additionalProperties: true,
          allOf: [{ properties: { a: { type: 'string' } }, unevaluatedProperties: false }],
        },
        false,
      ],
      [
        "keeps an entry's additionalProperties: true the object's own unevaluatedProperties: false sees",
        {
          properties: { a: { type: 'string' } },
          unevaluatedProperties: false,
          allOf: [{ additionalProperties: true }],
        },
        true,
      ],
      ...[true, {}].map((unevaluated): [string, RJSFSchema, boolean] => [
        `keeps an additionalProperties: true beside a sibling entry's unevaluatedProperties: ${JSON.stringify(unevaluated)}`,
        {
          allOf: [
            { additionalProperties: true },
            { properties: { a: { type: 'string' } }, unevaluatedProperties: unevaluated },
          ],
        },
        true,
      ]),
      [
        "keeps an additionalProperties: true beside the entry's own unevaluatedProperties: false, which it opens",
        {
          allOf: [
            { additionalProperties: true },
            { properties: { a: { type: 'string' } }, additionalProperties: true, unevaluatedProperties: false },
          ],
        },
        true,
      ],
    ])('%s', (_, keywords, expected) => {
      const schema: RJSFSchema = { type: 'object', ...keywords };
      expect(retrieveSchema({ validator: testValidator }, schema, schema).additionalProperties).toBe(expected);
    });
    it("leaves out an additionalProperties: true a sibling entry's unevaluatedProperties: false closes beside a subschema it sees", () => {
      const closer: RJSFSchema = {
        properties: { a: { type: 'string' } },
        dependencies: { a: { properties: { b: { type: 'string' } } } },
        unevaluatedProperties: false,
      };
      expect(shallowAllOfMerge({ allOf: [{ additionalProperties: true }, closer] })).toEqual(closer);
    });
    it("keeps the properties of an entry's own allOf, which the entry's unevaluatedProperties: false sees", () => {
      const string: RJSFSchema = { type: 'string' };
      expect(
        shallowAllOfMerge({
          type: 'object',
          allOf: [
            { properties: { x: string }, unevaluatedProperties: false, allOf: [{ properties: { name: string } }] },
            { properties: { sibling: string }, additionalProperties: true },
          ],
        }),
      ).toEqual({ type: 'object', properties: { x: string, name: string }, additionalProperties: false });
    });
    it("rejects only the property a sibling entry's unevaluatedProperties schema can't be met by", () => {
      const schema: RJSFSchema = {
        type: 'object',
        allOf: [
          { properties: { a: { type: 'string' } }, unevaluatedProperties: { type: 'string' } },
          { properties: { b: { type: 'number' } } },
        ],
      };
      expect(retrieveSchema({ validator: testValidator }, schema, schema)).toEqual({
        type: 'object',
        properties: { a: { type: 'string' }, b: false },
        additionalProperties: { type: 'string' },
      });
    });
    it.each<[string, (closer: RJSFSchema, rest: RJSFSchema[]) => RJSFSchema[]]>([
      ['before', (closer, rest) => [closer, ...rest]],
      ['after', (closer, rest) => [...rest, closer]],
    ])(
      'rejects a merge whose conflict no unevaluatedProperties schema is part of, with an entry holding the keyword %s it',
      (_, ordered) => {
        const closer: RJSFSchema = { properties: { a: { minLength: 1 } }, unevaluatedProperties: false };
        const allOf = ordered(closer, [
          { properties: { a: { type: 'string' } } },
          { properties: { a: { type: 'number' } } },
        ]);
        expect(() => shallowAllOfMerge({ allOf })).toThrow('incompatible types');
      },
    );
    it('reads an additionalProperties: null beside an unevaluatedProperties as an absent one', () => {
      const a: RJSFSchema = { type: 'string' };
      const nulled = { properties: { a }, additionalProperties: null } as unknown as RJSFSchema;
      expect(
        shallowAllOfMerge({
          allOf: [
            { ...nulled, unevaluatedProperties: false },
            { properties: { b: a }, additionalProperties: true },
          ],
        }),
      ).toEqual({ properties: { a }, additionalProperties: false });
      expect(shallowAllOfMerge({ unevaluatedProperties: false, allOf: [nulled] })).toEqual({
        ...nulled,
        unevaluatedProperties: false,
      });
    });
    it('reads an else: null beside an unevaluatedProperties: false kept as a keyword as an absent one', () => {
      const a: RJSFSchema = { type: 'string' };
      const entry = {
        properties: { a },
        anyOf: [{}],
        else: null,
        unevaluatedProperties: false,
      } as unknown as RJSFSchema;
      const schema: RJSFSchema = { type: 'object', properties: { own: a }, allOf: [entry] };
      expect(retrieveSchema({ validator: testValidator }, schema, schema).properties).toEqual({ a });
    });
    it('merges an additionalProperties: null with the schema another entry names, as an absent one', () => {
      const named: RJSFSchema = { additionalProperties: { type: 'string' } };
      const nulled = { additionalProperties: null } as unknown as RJSFSchema;
      expect(shallowAllOfMerge({ allOf: [nulled, named] })).toEqual(named);
    });
    it("keeps an entry's unevaluatedProperties: false a keyword beside a $recursiveRef, whose subschema it sees", () => {
      const own: RJSFSchema = { properties: { own: { type: 'string' } } };
      const entry: RJSFSchema = { $recursiveRef: '#', unevaluatedProperties: false };
      expect(shallowAllOfMerge({ ...own, allOf: [entry] })).toEqual({ ...own, ...entry });
    });
    it('keeps an unevaluatedProperties: false a keyword where it sees an allOf or list merged apart from its schema', () => {
      const name: RJSFSchema = { type: 'string' };
      const root: RJSFSchema = {
        definitions: {
          Base: { type: 'object', properties: { name } },
          Ext: { allOf: [{ $ref: '#/definitions/Base' }], properties: { x: name }, unevaluatedProperties: false },
        },
      };
      const site: RJSFSchema = { $ref: '#/definitions/Ext', required: ['name'] };
      expect(resolveOwnRef(site, root)).toEqual({
        required: ['name'],
        properties: { x: name },
        unevaluatedProperties: false,
        allOf: [{ $ref: '#/definitions/Base' }],
        [RJSF_REF_KEY]: '#/definitions/Ext',
      });
      const lists: RJSFSchema = {
        type: 'object',
        allOf: [
          { unevaluatedProperties: false, oneOf: [{ properties: { a: name }, additionalProperties: true }] },
          { oneOf: [{ title: 'X' }] },
        ],
      };
      expect(retrieveSchema({ validator: testValidator }, lists, lists, { a: 'x', extra: 'y' })).toEqual({
        type: 'object',
        unevaluatedProperties: false,
        oneOf: [{ properties: { a: name }, additionalProperties: true, title: 'X' }],
      });
    });
    it("rejects a later entry's property that can't meet an unevaluatedProperties schema merged with an additionalProperties", () => {
      const schema: RJSFSchema = {
        type: 'object',
        allOf: [
          { properties: { a: { type: 'string' } }, unevaluatedProperties: { type: 'string' } },
          { additionalProperties: { minLength: 1 } },
          { properties: { b: { type: 'number' } } },
        ],
      };
      expect(retrieveSchema({ validator: testValidator }, schema, schema)).toEqual({
        type: 'object',
        properties: { a: { type: 'string', minLength: 1 }, b: false },
        additionalProperties: { type: 'string', minLength: 1 },
      });
    });
    it.each<[string, RJSFSchema | boolean, RJSFSchema | boolean]>([
      ['the false of either', false, false],
      ['the merge of two schemas', { minLength: 1 }, { type: 'string', minLength: 1 }],
    ])('merges two unevaluatedProperties kept as keywords to %s', (_, second, expected) => {
      const schema: RJSFSchema = {
        type: 'object',
        allOf: [
          { unevaluatedProperties: { type: 'string' }, anyOf: [{ required: ['a'] }] },
          { unevaluatedProperties: second, anyOf: [{ required: ['b'] }] },
        ],
      };
      expect(retrieveSchema({ validator: testValidator }, schema, schema).unevaluatedProperties).toEqual(expected);
    });
    describe("an entry's unevaluatedProperties: false kept as a keyword beside its options", () => {
      const string: RJSFSchema = { type: 'string' };
      const properties = (schema: RJSFSchema) =>
        Object.keys(retrieveSchema({ validator: testValidator }, schema, schema).properties ?? {});
      it.each<[string, RJSFSchema]>([
        ['the entry alone holds a list', {}],
        ['the merge rebuilds the list', { oneOf: [{ title: 'X' }] }],
      ])('leaves out a property of the schema none of its options declare, where %s', (_, beside) => {
        expect(
          properties({
            type: 'object',
            properties: { own: string, a: { title: 'A' } },
            ...beside,
            allOf: [{ oneOf: [{ properties: { a: string } }], unevaluatedProperties: false }],
          }),
        ).toEqual(['a']);
      });
      it('keeps a property one of its options declares where the entry is the first schema the merge meets', () => {
        expect(
          properties({
            allOf: [
              { oneOf: [{ properties: { a: string } }], unevaluatedProperties: false },
              { type: 'object', properties: { own: string, a: { title: 'A' } }, oneOf: [{ title: 'X' }] },
            ],
          }),
        ).toEqual(['a']);
      });
      it.each<[string, RJSFSchema]>([
        ['a $ref, which may declare it', { oneOf: [{ $ref: '#/definitions/D' }] }],
        ['an additionalProperties', { oneOf: [{ additionalProperties: string }] }],
        ['an unevaluatedProperties of its own', { oneOf: [{ unevaluatedProperties: string }] }],
        ['a pattern matching it', { anyOf: [{ patternProperties: { '^o': string } }] }],
        ['an if declaring it', { anyOf: [{ if: { properties: { own: string } } }] }],
        ['an if whose option declares it', { anyOf: [{ if: { anyOf: [{ properties: { own: string } }] } }] }],
      ])('keeps a property of the schema beside an option holding %s', (_, entry) => {
        expect(
          properties({
            type: 'object',
            definitions: { D: { properties: { own: string } } },
            properties: { own: string },
            allOf: [{ ...entry, unevaluatedProperties: false }],
          }),
        ).toEqual(['own']);
      });
    });
    it('drops an additionalProperties: true under a pattern the merge builds from two, which a then may close', () => {
      const closing: RJSFSchema = {
        properties: { x: { type: 'string' } },
        if: { required: ['x'] },
        then: { unevaluatedProperties: false },
      };
      const schema: RJSFSchema = {
        type: 'object',
        allOf: [
          { patternProperties: { '^a': { type: 'object', additionalProperties: true } } },
          { patternProperties: { b$: closing }, additionalProperties: false },
        ],
      };
      const { b$, ...built } = retrieveSchema({ validator: testValidator }, schema, schema).patternProperties ?? {};
      expect(b$).toEqual(closing);
      expect(Object.values(built)).toEqual([{ type: 'object', ...closing }]);
    });
    describe("keeps the properties an entry's unevaluatedProperties: false sees, which the plan resolves before the merge", () => {
      const condition: RJSFSchema = {
        if: { properties: { kind: { const: 'a' } }, required: ['kind'] },
        then: { properties: { x: { type: 'string' } } },
      };
      const dependency: RJSFSchema = { properties: { kind: {}, x: { type: 'string' } } };
      it.each<[string, RJSFSchema, string[]]>([
        ['an if and its then', condition, ['kind', 'x']],
        ['a schema of its dependencies', { dependencies: { kind: dependency } }, ['kind', 'x']],
        [
          'a schema of its dependencies beside one naming keys',
          { dependencies: { flag: ['kind'], kind: dependency } },
          ['kind', 'x'],
        ],
        [
          'an if beside an allOf of its own',
          { ...condition, allOf: [{ properties: { y: { type: 'string' } } }] },
          ['kind', 'x', 'y'],
        ],
        ['an if beside a $ref', { ...condition, $ref: '#/definitions/D' }, ['kind', 'x', 'y']],
      ])('in %s', (_, entry, expected) => {
        testValidator.reset?.();
        const schema: RJSFSchema = {
          type: 'object',
          definitions: { D: { properties: { y: { type: 'string' } } } },
          properties: { kind: { type: 'string' }, own: { type: 'string' } },
          allOf: [{ ...entry, unevaluatedProperties: false }],
        };
        const retrieved = retrieveSchema({ validator: testValidator }, schema, schema, { kind: 'a', flag: 'y' });
        expect(Object.keys(retrieved.properties ?? {})).toEqual(expected);
        expect(retrieved).toHaveProperty('unevaluatedProperties', false);
      });
    });
    it("leaves out the patterns and the additionalProperties an entry's kept unevaluatedProperties: false rejects", () => {
      const string: RJSFSchema = { type: 'string' };
      const schema: RJSFSchema = {
        type: 'object',
        properties: { own: string },
        patternProperties: { '^x': string, '^y': string },
        additionalProperties: { type: 'number' },
        allOf: [
          { anyOf: [{ properties: { a: string }, patternProperties: { '^y': string } }], unevaluatedProperties: false },
        ],
      };
      expect(shallowAllOfMerge(schema)).toEqual({
        type: 'object',
        patternProperties: { '(?=[\\s\\S]*(?:^x))(?=[\\s\\S]*(?:^y))': string, '^y': string },
        anyOf: [{ properties: { a: string }, patternProperties: { '^y': string } }],
        unevaluatedProperties: false,
      });
    });
    it("keeps the pattern the merge builds from a sibling's and that of an entry whose unevaluatedProperties: false it reads as an additionalProperties", () => {
      const merged = (keyword: string) =>
        shallowAllOfMerge({
          allOf: [
            { patternProperties: { '^a': { type: 'string' } }, [keyword]: false },
            { patternProperties: { b$: { minLength: 1 } } },
          ],
        });
      const closed = merged('unevaluatedProperties');
      expect(closed).toEqual(merged('additionalProperties'));
      expect(Object.values(typeof closed === 'object' ? (closed.patternProperties ?? {}) : {})).toEqual([
        { type: 'string', minLength: 1 },
        { type: 'string' },
      ]);
    });
    it('reads a schema written once and used as an unevaluatedProperties as that only where it is one', () => {
      const shared: RJSFSchema = { type: 'string' };
      const number: RJSFSchema = { type: 'number' };
      expect(
        shallowAllOfMerge({
          allOf: [{ properties: { a: shared }, unevaluatedProperties: shared }, { properties: { b: number } }],
        }),
      ).toEqual({ properties: { a: shared, b: false }, additionalProperties: shared });
      expect(mergedPair({ properties: { kind: shared } }, { properties: { kind: number } })).toBeUndefined();
    });
    it('drops a pair of options whose properties conflict, though one was merged with an unevaluatedProperties schema', () => {
      const a: RJSFSchema = { properties: { kind: { enum: ['a'] } } };
      const b: RJSFSchema = { properties: { kind: { enum: ['b'] } } };
      const options = mergeOptionLists([{ unevaluatedProperties: { minLength: 1 } }], [[a], [a, b]], []);
      expect(options?.map(({ option }) => option)).toEqual([
        { properties: { kind: { enum: ['a'], minLength: 1 } }, additionalProperties: { minLength: 1 } },
      ]);
    });
    it('reads a list whose options were built from different numbers of lists as written', () => {
      const s = (key: string): RJSFSchema => ({ properties: { [key]: { type: 'string' } } });
      const [two] = mergeOptionLists([s('a')], [[s('b')]], []) ?? [];
      const [three] = mergeOptionLists([s('c')], [[s('d')], [s('e')]], []) ?? [];
      const options = mergeOptionLists([two.option, three.option], [[s('a')]], []);
      expect(options?.map(({ option }) => Object.keys((option as RJSFSchema).properties ?? {}))).toEqual([
        ['a', 'b'],
        ['c', 'd', 'e', 'a'],
      ]);
    });
    it('reads a list whose options were built from options built from different numbers of lists as written', () => {
      const s = (key: string): RJSFSchema => ({ properties: { [key]: { type: 'string' } } });
      const [two] = mergeOptionLists([s('a')], [[s('b')]], []) ?? [];
      const [three] = mergeOptionLists([s('c')], [[s('d')], [s('e')]], []) ?? [];
      const [twoX] = mergeOptionLists([two.option], [[s('x')]], []) ?? [];
      const [threeX] = mergeOptionLists([three.option], [[s('x')]], []) ?? [];
      const options = mergeOptionLists([twoX.option, threeX.option], [[s('a')]], []);
      expect(options?.map(({ option }) => Object.keys((option as RJSFSchema).properties ?? {}))).toEqual([
        ['a', 'b', 'x'],
        ['c', 'd', 'e', 'x', 'a'],
      ]);
    });
    it('offers no option for a list holding none', () => {
      expect(mergeOptionLists([], [[{}]], [])).toBeUndefined();
    });
    describe("an entry's unevaluatedProperties holding a schema, which the keys the entry doesn't declare have to meet", () => {
      const string: RJSFSchema = { type: 'string' };
      const number: RJSFSchema = { type: 'number' };
      it('reaches the options a merge of lists builds', () => {
        const schema: RJSFSchema = {
          type: 'object',
          oneOf: [{ properties: { b: number }, additionalProperties: true }],
          allOf: [{ oneOf: [{ properties: { c: string } }] }, { properties: { c: {} }, unevaluatedProperties: string }],
        };
        expect(retrieveSchema({ validator: testValidator }, schema, schema).oneOf).toEqual([
          { properties: { b: false, c: string }, additionalProperties: string },
        ]);
      });
      it('reaches the properties and patterns of the other schemas where it stays a keyword', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { b: number, d: string },
          patternProperties: { '^n': number },
          allOf: [{ anyOf: [{ properties: { c: string } }], unevaluatedProperties: string }],
        };
        expect(shallowAllOfMerge(schema)).toEqual({
          type: 'object',
          properties: { b: false, d: string },
          patternProperties: { '^n': false },
          anyOf: [{ properties: { c: string } }],
          unevaluatedProperties: string,
        });
      });
      it('leaves an option that is a boolean as it is', () => {
        const schema: RJSFSchema = {
          type: 'object',
          oneOf: [false, { properties: { b: number } }],
          allOf: [{ oneOf: [{}] }, { unevaluatedProperties: string }],
        };
        expect(retrieveSchema({ validator: testValidator }, schema, schema).oneOf).toEqual([
          false,
          { properties: { b: false } },
        ]);
      });
      it('reaches no key where an option of the entry sees every key', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { b: number },
          allOf: [{ anyOf: [{ additionalProperties: true }], unevaluatedProperties: string }],
        };
        expect(shallowAllOfMerge(schema)).toHaveProperty('properties', { b: number });
      });
      it('reaches the keys of a pattern outside the patterns of the entry that overlap it', () => {
        const schema: RJSFSchema = {
          type: 'object',
          patternProperties: { '^x': number },
          allOf: [{ anyOf: [{}], patternProperties: { '^x-': {} }, unevaluatedProperties: string }],
        };
        // As a plain merge of the two leaves them, the keys `^x` matches outside `^x-` can't be numbers
        expect(shallowAllOfMerge(schema)).toHaveProperty('patternProperties', {
          '^x': number,
          '(?=[\\s\\S]*(?:^x))(?=[\\s\\S]*(?:^(?!(?:[\\s\\S]*(?:^x-)))))': false,
          '^x-': true,
        });
      });
    });
    it.each<[string, RJSFSchema]>([
      ['an additionalProperties: false', { properties: { x: {} }, additionalProperties: false }],
      ['an unevaluatedProperties: false of its own', { properties: { x: {} }, unevaluatedProperties: false }],
    ])(
      "leaves out a key an entry's kept unevaluatedProperties: false rejects beside an option holding %s",
      (_, option) => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { x: { type: 'string' }, z: { type: 'string' } },
          allOf: [{ anyOf: [option], unevaluatedProperties: false }],
        };
        expect(shallowAllOfMerge(schema)).toHaveProperty('properties', { x: { type: 'string' } });
      },
    );
    it("keeps a pattern's schema for the keys an entry's kept unevaluatedProperties: false sees through a pattern overlapping it", () => {
      const enumerated: RJSFSchema = { type: 'string', enum: ['p', 'q'] };
      const schema: RJSFSchema = {
        type: 'object',
        patternProperties: { '^x': enumerated },
        allOf: [{ anyOf: [{}], patternProperties: { '^x-': {} }, unevaluatedProperties: false }],
      };
      // As a plain merge of the two leaves them, the keys both patterns match keep `^x`'s schema
      expect(shallowAllOfMerge(schema)).toHaveProperty('patternProperties', {
        '(?=[\\s\\S]*(?:^x))(?=[\\s\\S]*(?:^x-))': enumerated,
        '^x-': true,
      });
    });
    it("leaves out every pattern where an entry's kept unevaluatedProperties: false sees no pattern", () => {
      const schema: RJSFSchema = {
        type: 'object',
        patternProperties: { '^x': { type: 'number' } },
        allOf: [{ anyOf: [{}], properties: { a: {} }, unevaluatedProperties: false }],
      };
      expect(shallowAllOfMerge(schema)).not.toHaveProperty('patternProperties');
    });
    it('rejects the pairs of a merge of lists beside a closer holding a pattern that is no regular expression', () => {
      const own: RJSFSchema[] = [{ properties: { b: { type: 'number' } }, additionalProperties: true }];
      const schema: RJSFSchema = {
        type: 'object',
        oneOf: own,
        allOf: [
          { oneOf: [{ properties: { c: {} } }] },
          { properties: { c: {} }, patternProperties: { '(': {} }, unevaluatedProperties: false },
        ],
      };
      expect(retrieveSchema({ validator: testValidator }, schema, schema).oneOf).toEqual(own);
    });
    it('keeps the false or schema another entry names, which the merge keeps', () => {
      const schema: RJSFSchema = {
        type: 'object',
        additionalProperties: true,
        allOf: [{ additionalProperties: { type: 'number' } }],
      };
      expect(retrieveSchema({ validator: testValidator }, schema, schema).additionalProperties).toEqual({
        type: 'number',
      });
    });
    // A `$ref` applies its definition in place, so the keywords beside it are the object's own, not a sibling entry
    it.each<[string, RJSFSchema, RJSFSchema, boolean | undefined]>([
      [
        "keeps a definition's additionalProperties: true the unevaluatedProperties: false beside its $ref sees",
        { additionalProperties: true },
        { properties: { a: { type: 'string' } }, unevaluatedProperties: false },
        true,
      ],
      [
        "closes an additionalProperties: true beside a $ref the definition's unevaluatedProperties: false closes",
        { properties: { a: { type: 'string' } }, unevaluatedProperties: false },
        { additionalProperties: true },
        false,
      ],
    ])('%s', (_, definition, beside, expected) => {
      const site: RJSFSchema = { $ref: '#/definitions/open', ...beside };
      const schema: RJSFSchema = { type: 'object', definitions: { open: definition, site } };
      const chained: RJSFSchema = { $ref: '#/definitions/site' };
      expect(retrieveSchema({ validator: testValidator }, site, schema).additionalProperties).toBe(expected);
      expect(retrieveSchema({ validator: testValidator }, chained, schema).additionalProperties).toBe(expected);
      expect(resolveOwnRef(site, schema).additionalProperties).toBe(expected);
      expect(resolveOwnRef(chained, schema).additionalProperties).toBe(expected);
    });
    it('keeps the keywords beside a $ref, as the object keeps its own, where the definition cannot be merged in', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const site: RJSFSchema = { $ref: '#/definitions/str', type: 'number', title: 'P' };
      const schema: RJSFSchema = { definitions: { str: { type: 'string', minLength: 2 } } };
      const retrieved = retrieveSchema({ validator: testValidator }, site, schema);
      expect(Object.fromEntries(Object.entries(retrieved))).toEqual({ type: 'number', title: 'P' });
      expect(warn).toHaveBeenCalledWith('could not merge subschemas in allOf:\n', expect.any(Error));
      warn.mockRestore();
    });
    it('hands a customMergeAllOf the keywords beside a $ref as the object, the definition as its allOf entry', () => {
      const site: RJSFSchema = { $ref: '#/definitions/open', properties: { a: { type: 'string' } } };
      const schema: RJSFSchema = { definitions: { open: { additionalProperties: true } } };
      const customMergeAllOf = vi.fn((merged: RJSFSchema) => shallowAllOfMerge(merged) as RJSFSchema);
      const handed = () => customMergeAllOf.mock.calls.map(([merged]) => Object.fromEntries(Object.entries(merged)));
      const properties = { a: { type: 'string' } };
      retrieveSchema({ validator: testValidator, customMergeAllOf }, site, schema);
      expect(handed()).toEqual([
        { properties, allOf: [{ additionalProperties: true, [RJSF_REF_KEY]: '#/definitions/open' }] },
      ]);
      customMergeAllOf.mockClear();
      resolveOwnRef(site, schema, customMergeAllOf);
      expect(handed()).toEqual([{ properties, allOf: [{ additionalProperties: true }] }]);
    });
    describe('in a property merged from several declarations of it (#5958)', () => {
      const a: RJSFSchema = { type: 'string' };
      const merged = (...declarations: (RJSFSchema | boolean)[]) => {
        const schema: RJSFSchema = {
          type: 'object',
          allOf: declarations.map((p) => ({ properties: { p } })),
        };
        return retrieveSchema({ validator: testValidator }, schema, schema).properties?.p;
      };
      it.each<[string, RJSFSchema]>([
        ['additionalProperties: true', { additionalProperties: true }],
        ['additionalProperties: {}', { additionalProperties: {} }],
      ])('keeps %s, which the merge would drop as saying nothing', (_, keyword) => {
        expect(merged({ type: 'object', ...keyword }, { properties: { a } })).toEqual({
          type: 'object',
          ...keyword,
          properties: { a },
        });
      });
      it('keeps it in a property of a property', () => {
        expect(
          merged(
            { properties: { q: { type: 'object', additionalProperties: true } } },
            { properties: { q: { properties: { a } } } },
          ),
        ).toEqual({ properties: { q: { type: 'object', additionalProperties: true, properties: { a } } } });
      });
      it.each<[string, (RJSFSchema | boolean)[], boolean | undefined]>([
        [
          "closes it where another declaration's unevaluatedProperties: false closes",
          [{ additionalProperties: true }, { properties: { a }, unevaluatedProperties: false }],
          false,
        ],
        [
          "keeps it beside another declaration's unevaluatedProperties: false that its own additionalProperties opens",
          [
            { additionalProperties: true },
            { properties: { a }, additionalProperties: true, unevaluatedProperties: false },
          ],
          true,
        ],
        [
          'keeps it beside a declaration that is a boolean, which closes nothing',
          [{ additionalProperties: true }, true, { properties: { a } }],
          true,
        ],
      ])('%s', (_, declarations, expected) => {
        const p = merged(...declarations);
        expect(typeof p === 'object' ? p.additionalProperties : p).toBe(expected);
      });
      it("closes it where the object's own declaration of the property closes", () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { p: { properties: { a }, unevaluatedProperties: false } },
          allOf: [{ properties: { p: { additionalProperties: true } } }],
        };
        expect(retrieveSchema({ validator: testValidator }, schema, schema).properties?.p).toEqual({
          properties: { a },
          additionalProperties: false,
        });
      });
      it('closes it in a property of a property another declaration closes', () => {
        expect(
          merged(
            { properties: { q: { additionalProperties: true } } },
            { properties: { q: { properties: { a }, unevaluatedProperties: false } } },
          ),
        ).toEqual({ properties: { q: { properties: { a }, additionalProperties: false } } });
      });
      const closer: RJSFSchema = { properties: { a }, unevaluatedProperties: false };
      it.each<[string, RJSFSchema, boolean | undefined]>([
        [
          "closes it where another entry's additionalProperties reaches the property",
          { additionalProperties: closer },
          false,
        ],
        [
          "closes it where another entry's patternProperties may reach the property",
          { patternProperties: { '^p': closer } },
          false,
        ],
        ["keeps it beside another entry's additionalProperties: true", { additionalProperties: true }, true],
        [
          "keeps it beside another entry's additionalProperties that doesn't close",
          { additionalProperties: { type: 'object' } },
          true,
        ],
        [
          "keeps it beside another entry's patternProperties that can't match the property",
          { patternProperties: { '^q': closer } },
          true,
        ],
      ])('%s', (_, other, expected) => {
        const schema: RJSFSchema = {
          type: 'object',
          allOf: [
            { properties: { p: { type: 'object', additionalProperties: true } } },
            { properties: { p: { properties: { a } } } },
            other,
          ],
        };
        const p = retrieveSchema({ validator: testValidator }, schema, schema).properties?.p;
        expect(typeof p === 'object' ? p.additionalProperties : p).toBe(expected);
      });
      it("closes it in a property named after an Object.prototype key that another entry's additionalProperties closes", () => {
        const key = 'constructor' as string;
        const schema: RJSFSchema = {
          type: 'object',
          allOf: [
            { properties: { [key]: { type: 'object', additionalProperties: true } } },
            { properties: { [key]: { properties: { a } } } },
            { properties: { b: a }, additionalProperties: closer },
          ],
        };
        const p = retrieveSchema({ validator: testValidator }, schema, schema).properties?.[key];
        expect(typeof p === 'object' ? p.additionalProperties : p).toBe(false);
      });
      it('closes it in a patternProperties subschema another declaration of it closes', () => {
        const schema: RJSFSchema = {
          type: 'object',
          allOf: [
            { patternProperties: { '^p': { type: 'object', additionalProperties: true } } },
            { patternProperties: { '^p': closer } },
          ],
        };
        expect(retrieveSchema({ validator: testValidator }, schema, schema).patternProperties).toEqual({
          '^p': { type: 'object', properties: { a }, additionalProperties: false },
        });
      });
      describe.each<[string, (subschema: RJSFSchema) => RJSFSchema, (merged: RJSFSchema) => unknown]>([
        [
          'a patternProperties subschema',
          (p) => ({ patternProperties: { '^p': p } }),
          (m) => m.patternProperties?.['^p'],
        ],
        ['an additionalProperties subschema', (p) => ({ additionalProperties: p }), (m) => m.additionalProperties],
        ['an items describing every item', (p) => ({ items: p }), (m) => m.items],
      ])('in %s merged from several declarations of it', (_, holding, held) => {
        const additional = (...declarations: RJSFSchema[]) => {
          const schema: RJSFSchema = { allOf: declarations.map(holding) };
          const subschema = held(retrieveSchema({ validator: testValidator }, schema, schema)) as RJSFSchema;
          return subschema.additionalProperties;
        };
        const open: RJSFSchema = { type: 'object', additionalProperties: true };
        it('keeps it', () => {
          expect(additional(open, { properties: { a } })).toBe(true);
        });
        it("closes it where another declaration's unevaluatedProperties: false closes", () => {
          expect(additional(open, closer)).toBe(false);
        });
        it("leaves it out where another declaration's then closes", () => {
          expect(
            additional(open, { properties: { a }, if: { required: ['a'] }, then: { unevaluatedProperties: false } }),
          ).toBeUndefined();
        });
      });
      it('drops it from a tuple item and from a subschema under any other keyword, as the merge does', () => {
        const open: RJSFSchema = { type: 'object', additionalProperties: true };
        const merged = { type: 'object', properties: { a } };
        expect(
          shallowAllOfMerge({
            allOf: [
              { items: [open], dependencies: { k: open } },
              { items: [{ properties: { a } }], dependencies: { k: { properties: { a } } } },
            ],
          }),
        ).toEqual({ items: [merged], dependencies: { k: merged } });
      });
      const strings: RJSFSchema = { type: 'object', additionalProperties: a };
      const beside: RJSFSchema = { unevaluatedProperties: false, anyOf: [{ properties: { a } }] };
      it.each<[string, RJSFSchema[], RJSFSchema]>([
        [
          'a tuple of another entry',
          [{ items: strings }, { items: strings }, { items: [{ type: 'object' }] }],
          { items: [strings], additionalItems: strings },
        ],
        [
          'no items beside the prefixItems of another entry',
          [{ items: {} }, { items: {} }, { prefixItems: [a] }],
          { prefixItems: [a] },
        ],
        [
          'an additionalProperties another entry closes',
          [{ additionalProperties: {} }, { additionalProperties: {} }, beside],
          beside,
        ],
      ])('merges several declarations of a value that merge to %s', (_, allOf, expected) => {
        expect(shallowAllOfMerge({ allOf })).toEqual(expected);
      });
    });
  });

  describe('the options an allOf holding options of its own rebuilds (#5886)', () => {
    const retrieved = (schema: RJSFSchema) => retrieveSchema({ validator: testValidator }, schema, schema).oneOf;
    it("keeps each option's additionalProperties: true, which merged with the allOf's option it would drop", () => {
      expect(
        retrieved({
          type: 'object',
          oneOf: [
            { properties: { a: { type: 'number' } } },
            { properties: { b: { type: 'number' } }, additionalProperties: true },
          ],
          allOf: [{ oneOf: [{ properties: { c: { type: 'string' } } }, { properties: { d: { type: 'string' } } }] }],
        }),
      ).toEqual([
        { properties: { a: { type: 'number' }, c: { type: 'string' } } },
        { properties: { a: { type: 'number' }, d: { type: 'string' } } },
        { properties: { b: { type: 'number' }, c: { type: 'string' } }, additionalProperties: true },
        { properties: { b: { type: 'number' }, d: { type: 'string' } }, additionalProperties: true },
      ]);
    });
    it('keeps the additionalProperties: true of a property both options of a pair declare (#5958)', () => {
      expect(
        retrieved({
          type: 'object',
          oneOf: [{ properties: { p: { type: 'object', additionalProperties: true } } }],
          allOf: [{ oneOf: [{ properties: { p: { properties: { a: { type: 'string' } } } } }] }],
        }),
      ).toEqual([
        { properties: { p: { type: 'object', additionalProperties: true, properties: { a: { type: 'string' } } } } },
      ]);
    });
    it("closes a property's additionalProperties: true the pair's other option closes (#5958)", () => {
      expect(
        retrieved({
          type: 'object',
          oneOf: [{ properties: { p: { additionalProperties: true } } }],
          allOf: [
            { oneOf: [{ properties: { p: { properties: { a: { type: 'string' } }, unevaluatedProperties: false } } }] },
          ],
        }),
      ).toEqual([{ properties: { p: { properties: { a: { type: 'string' } }, additionalProperties: false } } }]);
    });
    describe("leaves out a property's additionalProperties: true the pair's other option closes under a choice or condition (#5958)", () => {
      const a: RJSFSchema = { type: 'string' };
      const closed: RJSFSchema = { properties: { a }, unevaluatedProperties: false };
      const p = (other: RJSFSchema) => {
        const option = retrieved({
          type: 'object',
          oneOf: [{ properties: { p: { type: 'object', additionalProperties: true } } }],
          allOf: [{ oneOf: [other] }],
        })?.[0];
        const property = typeof option === 'object' ? option.properties?.p : undefined;
        return typeof property === 'object' ? property.additionalProperties : property;
      };
      it.each<[string, RJSFSchema]>([
        ["the property's own then", { properties: { a }, if: { required: ['a'] }, then: closed }],
        ["the property's own else", { properties: { a }, if: { required: ['b'] }, else: closed }],
        ["the property's own dependencies", { properties: { a }, dependencies: { a: closed } }],
        ["one of the property's own oneOf options", { properties: { a }, oneOf: [closed, { required: ['a'] }] }],
      ])('in %s', (_, declaration) => {
        expect(p({ properties: { p: declaration } })).toBeUndefined();
      });
      it.each<[string, RJSFSchema]>([
        ["the option's then", { if: { required: ['p'] }, then: { properties: { p: closed } } }],
        ["the option's dependencies", { dependencies: { p: { properties: { p: closed } } } }],
        ["the option's dependentSchemas", { dependentSchemas: { p: { properties: { p: closed } } } }],
        [
          "the allOf of the option's then",
          { if: { required: ['p'] }, then: { allOf: [{ properties: { p: closed } }] } },
        ],
        ["one of the option's anyOf options", { anyOf: [{ properties: { p: closed } }, { required: ['p'] }] }],
      ])('in %s', (_, conditional) => {
        expect(p({ properties: { p: { properties: { a } } }, ...conditional })).toBeUndefined();
      });
      it("keeps it beside a then that doesn't close it", () => {
        expect(
          p({ properties: { p: { properties: { a } } }, if: { required: ['p'] }, then: { required: ['p'] } }),
        ).toBe(true);
      });
    });
    describe("leaves out a property's additionalProperties: true a schema outside the pair closes (#5958)", () => {
      const a: RJSFSchema = { type: 'string' };
      const closed: RJSFSchema = { properties: { a }, unevaluatedProperties: false };
      const list: RJSFSchema = { oneOf: [{ properties: { p: { properties: { a } } } }] };
      const base: RJSFSchema = {
        type: 'object',
        oneOf: [{ properties: { p: { type: 'object', additionalProperties: true } } }],
        allOf: [list],
      };
      it.each<[string, RJSFSchema]>([
        ["the root's own declaration", { ...base, properties: { p: closed } }],
        ['the entry holding the other list', { ...base, allOf: [{ ...list, properties: { p: closed } }] }],
        ['another entry', { ...base, allOf: [list, { properties: { p: { unevaluatedProperties: false } } }] }],
        ["the root's matching pattern", { ...base, patternProperties: { '^p': closed } }],
        ["the root's additionalProperties", { ...base, additionalProperties: closed }],
        ["the root's then", { ...base, if: { required: ['p'] }, then: { properties: { p: closed } } }],
        ["the root's anyOf", { ...base, anyOf: [{ properties: { p: closed } }] }],
        [
          "another entry's $ref, which isn't resolved there",
          { ...base, $defs: { closed }, allOf: [list, { properties: { p: { $ref: '#/$defs/closed' } } }] },
        ],
        [
          "the definition a $ref in the root's anyOf names, describing the object",
          { ...base, $defs: { A: { properties: { p: closed } } }, anyOf: [{ $ref: '#/$defs/A' }] },
        ],
        [
          "the definition the root's own $ref names, applied beside the lists",
          { ...base, $defs: { D: { properties: { p: closed } } }, $ref: '#/$defs/D' },
        ],
        [
          'the definition a $ref names in an option a merge of lists built',
          {
            ...base,
            $defs: { A: { properties: { p: closed } } },
            // The inner list differs by a `title`, since a list repeating another isn't paired with it
            allOf: [list, { anyOf: [{ $ref: '#/$defs/A' }], allOf: [{ anyOf: [{ $ref: '#/$defs/A', title: 'A' }] }] }],
          },
        ],
        [
          'the definition a $ref names for it in the definition of a $ref in the root',
          {
            ...base,
            $defs: { A: { properties: { p: { $ref: '#/$defs/P' } } }, P: closed },
            anyOf: [{ $ref: '#/$defs/A' }],
          },
        ],
        [
          'the declaration of the root holding the entry whose own allOf holds the other list',
          { type: 'object', properties: { p: closed }, allOf: [{ oneOf: base.oneOf, allOf: [list] }] },
        ],
        [
          'an option of the root holding the entry whose own allOf holds the other list',
          { type: 'object', anyOf: [{ properties: { p: closed } }], allOf: [{ oneOf: base.oneOf, allOf: [list] }] },
        ],
        [
          'another entry, beside the entry whose then holds the other list',
          {
            type: 'object',
            allOf: [{ oneOf: base.oneOf, if: { required: ['p'] }, then: list }, { properties: { p: closed } }],
          },
        ],
      ])('in %s', (_, schema) => {
        const option = retrieveSchema({ validator: testValidator }, schema, schema, { p: { a: 'x', extra: 'y' } })
          .oneOf?.[0];
        const property = typeof option === 'object' ? option.properties?.p : undefined;
        expect(typeof property === 'object' ? property.additionalProperties : property).toBeUndefined();
      });
      it("in another entry's $ref a level deeper", () => {
        const q = (declaration: RJSFSchema): RJSFSchema => ({ properties: { p: { properties: { q: declaration } } } });
        const schema: RJSFSchema = {
          type: 'object',
          $defs: { closed },
          oneOf: [q({ type: 'object', additionalProperties: true })],
          allOf: [{ oneOf: [q({ properties: { a } })] }, q({ $ref: '#/$defs/closed' })],
        };
        const option = retrieveSchema({ validator: testValidator }, schema, schema).oneOf?.[0];
        expect(typeof option === 'object' && option.properties?.p).toEqual({
          properties: { q: { type: 'object', properties: { a } } },
        });
      });
      describe('below a $ref outside the pair, which closes every level beneath it', () => {
        const nested = (declaration: RJSFSchema): RJSFSchema => ({
          properties: { p: { type: 'object', properties: { q: { type: 'object', properties: { r: declaration } } } } },
        });
        const $defs = { P: { properties: { q: { properties: { r: closed } } } } };
        it.each<[string, RJSFSchema]>([
          ["the root's own declaration", { properties: { p: { $ref: '#/$defs/P' } } }],
          [
            'another entry',
            { allOf: [{ oneOf: [nested({ properties: { a } })] }, { properties: { p: { $ref: '#/$defs/P' } } }] },
          ],
          ["an allOf at the root's declaration", { properties: { p: { allOf: [{ $ref: '#/$defs/P' }] } } }],
        ])('in %s', (_, outside) => {
          const schema: RJSFSchema = {
            type: 'object',
            $defs,
            oneOf: [nested({ type: 'object', additionalProperties: true })],
            allOf: [{ oneOf: [nested({ properties: { a } })] }],
            ...outside,
          };
          const option = retrieveSchema({ validator: testValidator }, schema, schema).oneOf?.[0];
          const p = typeof option === 'object' ? option.properties?.p : undefined;
          const q = typeof p === 'object' ? p.properties?.q : undefined;
          expect(typeof q === 'object' && q.properties?.r).toEqual({ type: 'object', properties: { a } });
        });
      });
      it.each<[string, RJSFSchema['$defs'], string]>([
        ["whose definition doesn't describe it", { A: { properties: { z: { type: 'string' } } } }, '#/$defs/A'],
        ['naming a boolean definition', { A: true }, '#/$defs/A'],
        ['naming nothing', {}, '#/$defs/missing'],
      ])("keeps it beside a $ref in the root's anyOf %s", (_, $defs, $ref) => {
        const schema: RJSFSchema = { ...base, $defs, anyOf: [{ $ref }] };
        const option = retrieveSchema({ validator: testValidator }, schema, schema).oneOf?.[0];
        const property = typeof option === 'object' ? option.properties?.p : undefined;
        expect(typeof property === 'object' && property.additionalProperties).toBe(true);
      });
      it("keeps it beside a $ref in the root's anyOf whose definition declares it with a $ref of its own", () => {
        const schema: RJSFSchema = {
          ...base,
          $defs: { A: { properties: { p: { $ref: '#/$defs/P' } } }, P: { type: 'object' } },
          anyOf: [{ $ref: '#/$defs/A' }],
        };
        const option = retrieveSchema({ validator: testValidator }, schema, schema).oneOf?.[0];
        const property = typeof option === 'object' ? option.properties?.p : undefined;
        expect(typeof property === 'object' && property.additionalProperties).toBe(true);
      });
      it("in the root's own declaration, beside the options a then merges with the root's", () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { p: closed, k: { type: 'string' } },
          oneOf: [{ properties: { p: { type: 'object', additionalProperties: true } } }],
          if: { required: ['k'] },
          then: { oneOf: [{ properties: { p: { properties: { a } } } }] },
        };
        const option = retrieveSchema({ validator: testValidator }, schema, schema, { k: 'x', p: { a: 'x' } })
          .oneOf?.[0];
        const property = typeof option === 'object' ? option.properties?.p : undefined;
        expect(typeof property === 'object' ? property.additionalProperties : property).toBeUndefined();
      });
      it("keeps it beside the root's own $ref, whose definition doesn't describe it", () => {
        const schema: RJSFSchema = { ...base, $defs: { D: { type: 'object' } }, $ref: '#/$defs/D' };
        const option = retrieveSchema({ validator: testValidator }, schema, schema).oneOf?.[0];
        const property = typeof option === 'object' ? option.properties?.p : undefined;
        expect(typeof property === 'object' && property.additionalProperties).toBe(true);
      });
      it("keeps it beside another entry's declaration that doesn't close it", () => {
        const schema: RJSFSchema = { ...base, allOf: [list, { properties: { p: { required: ['a'] } } }] };
        const option = retrieveSchema({ validator: testValidator }, schema, schema).oneOf?.[0];
        const property = typeof option === 'object' ? option.properties?.p : undefined;
        expect(typeof property === 'object' && property.additionalProperties).toBe(true);
      });
      it.each<[string, (lists: RJSFSchema) => RJSFSchema]>([
        ['its own', (lists) => lists],
        ["an allOf entry's", (lists) => ({ allOf: [true, lists] })],
        ["a then's", (lists) => ({ if: { required: ['p'] }, then: lists })],
        ['one beside a $ref', (lists) => ({ $ref: '#/$defs/D', ...lists })],
      ])(
        "only in the outer pairs with the option that closes it, where an enclosing allOf's other entry holds it in %s list",
        (_, entry) => {
          const schema: RJSFSchema = {
            type: 'object',
            $defs: { D: { type: 'object' } },
            allOf: [
              base,
              entry({ oneOf: [{ properties: { p: { unevaluatedProperties: false } } }, { properties: { q: a } }] }),
            ],
          };
          // Data a then's `if` holds on, for a validator that checks it
          const options = retrieveSchema({ validator: testValidator }, schema, schema, { p: { a: 'x' } }).oneOf ?? [];
          const additional = options.map((option) => {
            const property = typeof option === 'object' ? option.properties?.p : undefined;
            return typeof property === 'object' ? property.additionalProperties : property;
          });
          expect(additional).toEqual([false, true]);
        },
      );
      it("in an allOf's other entry, beside the options a then of an entry merges with the entry's", () => {
        const schema: RJSFSchema = {
          type: 'object',
          allOf: [
            { properties: { p: closed, k: { type: 'string' } } },
            {
              oneOf: [{ properties: { p: { type: 'object', additionalProperties: true } } }],
              if: { required: ['k'] },
              then: { oneOf: [{ properties: { p: { properties: { a } } } }] },
            },
          ],
        };
        const option = retrieveSchema({ validator: testValidator }, schema, schema, { k: 'x', p: { a: 'x' } })
          .oneOf?.[0];
        const property = typeof option === 'object' ? option.properties?.p : undefined;
        expect(typeof property === 'object' ? property.additionalProperties : property).toBeUndefined();
      });
    });
    it("leaves out a property's additionalProperties: true a pattern beside the other option's declaration closes (#5958)", () => {
      const a: RJSFSchema = { type: 'string' };
      const schema: RJSFSchema = {
        type: 'object',
        oneOf: [{ properties: { p: { type: 'object', additionalProperties: true } } }],
        allOf: [
          {
            oneOf: [
              {
                properties: { p: { properties: { a } } },
                patternProperties: { '^p': { properties: { a }, unevaluatedProperties: false } },
              },
            ],
          },
        ],
      };
      const option = retrieveSchema({ validator: testValidator }, schema, schema, { p: { a: 'x', extra: 'y' } })
        .oneOf?.[0];
      expect(typeof option === 'object' && option.properties?.p).toEqual({ type: 'object', properties: { a } });
    });
    it('offers an option two pairs merge to once', () => {
      const option: RJSFSchema = { properties: { a: { type: 'string' } } };
      expect(retrieved({ type: 'object', oneOf: [option, { ...option }], allOf: [{ oneOf: [{}] }] })).toEqual([option]);
    });
    it('keeps an option merged to a boolean, which records nothing it was built from', () => {
      const option: RJSFSchema = { properties: { a: { type: 'string' } } };
      expect(retrieved({ type: 'object', oneOf: [false, option], allOf: [{ oneOf: [{}] }] })).toEqual([false, option]);
    });
    it("closes an option's additionalProperties: true, and drops the property the allOf option's unevaluatedProperties: false rejects", () => {
      expect(
        retrieved({
          type: 'object',
          oneOf: [{ properties: { b: { type: 'number' } }, additionalProperties: true }],
          allOf: [{ oneOf: [{ properties: { c: { type: 'string' } }, unevaluatedProperties: false }] }],
        }),
      ).toEqual([{ properties: { c: { type: 'string' } }, additionalProperties: false }]);
    });
    it('drops a pair of options whose property no value meets where the options hold unevaluatedProperties: false', () => {
      const a: RJSFSchema = { properties: { kind: { enum: ['a'] } } };
      const b: RJSFSchema = { properties: { kind: { enum: ['b'] } } };
      expect(
        retrieved({
          type: 'object',
          oneOf: [
            { ...a, unevaluatedProperties: false },
            { ...b, unevaluatedProperties: false },
          ],
          allOf: [{ oneOf: [a, b] }],
        }),
      ).toEqual([
        { ...a, additionalProperties: false },
        { ...b, additionalProperties: false },
      ]);
    });
    describe("an option's additionalProperties: true beside a schema outside the pair whose unevaluatedProperties: false, which sees only its own keys (#5967)", () => {
      const a: RJSFSchema = { properties: { a: { type: 'string' } } };
      const open: RJSFSchema = { properties: { b: { type: 'string' } }, additionalProperties: true };
      const merged = { properties: { a: { type: 'string' }, b: { type: 'string' } } };
      it('is left out, with each key the closer rejects, where the allOf entry holding the other list closes the object', () => {
        expect(
          retrieved({ type: 'object', oneOf: [open], allOf: [{ oneOf: [a], unevaluatedProperties: false }] }),
        ).toEqual([{ properties: { a: { type: 'string' } } }]);
      });
      it('is left out, with each key the closer rejects, where an allOf entry holding no list closes the object', () => {
        expect(
          retrieved({ type: 'object', oneOf: [open], allOf: [{ oneOf: [a] }, { unevaluatedProperties: false }] }),
        ).toEqual([{}]);
      });
      it('is left out, with each key the closer rejects, where another entry of an enclosing allOf closes the object', () => {
        expect(
          retrieved({
            type: 'object',
            allOf: [{ oneOf: [open], allOf: [{ oneOf: [a] }] }, { unevaluatedProperties: false }],
          }),
        ).toEqual([{}]);
      });
      it('is left out, with each key the closer rejects, where the definition a $ref entry of an enclosing allOf names closes the object', () => {
        expect(
          retrieved({
            type: 'object',
            $defs: { Closed: { unevaluatedProperties: false } },
            allOf: [{ oneOf: [open], allOf: [{ oneOf: [a] }] }, { $ref: '#/$defs/Closed' }],
          }),
        ).toEqual([{}]);
      });
      it('is kept where the definition a $ref entry of an enclosing allOf names leaves the object open', () => {
        expect(
          retrieved({
            type: 'object',
            $defs: { Open: { properties: {} } },
            allOf: [{ oneOf: [open], allOf: [{ oneOf: [a] }] }, { $ref: '#/$defs/Open' }],
          }),
        ).toEqual([{ ...merged, additionalProperties: true }]);
      });
      it('is kept where the definition an entry closing the object names opens every key, which the entry sees', () => {
        expect(
          retrieved({
            type: 'object',
            $defs: { Open: { additionalProperties: true } },
            allOf: [
              { oneOf: [open], allOf: [{ oneOf: [a] }] },
              { $ref: '#/$defs/Open', unevaluatedProperties: false },
            ],
          }),
        ).toEqual([{ ...merged, additionalProperties: true }]);
      });
      it('is kept where a list of the entry closing the object opens every key, which the entry sees', () => {
        expect(
          retrieved({
            type: 'object',
            allOf: [
              { oneOf: [open], allOf: [{ oneOf: [a] }] },
              { anyOf: [{ additionalProperties: true }], unevaluatedProperties: false },
            ],
          }),
        ).toEqual([{ ...merged, additionalProperties: true }]);
      });
      it('is kept where the allOf entry closing the object holds the option, whose keys its unevaluatedProperties sees', () => {
        expect(
          retrieved({ type: 'object', oneOf: [a], allOf: [{ oneOf: [open], unevaluatedProperties: false }] }),
        ).toEqual([{ ...merged, additionalProperties: true }]);
      });
      it('is kept where an enclosing entry closing the object holds the option object in a list of its own, which it sees', () => {
        const other: RJSFSchema = { properties: { d: { type: 'string' } }, additionalProperties: true };
        const c: RJSFSchema = { properties: { c: { type: 'string' } } };
        expect(
          retrieved({
            type: 'object',
            allOf: [
              { oneOf: [open, other], allOf: [{ oneOf: [c] }] },
              { anyOf: [open], unevaluatedProperties: false },
            ],
          }),
        ).toEqual([
          { properties: { b: { type: 'string' }, c: { type: 'string' } }, additionalProperties: true },
          { properties: { d: { type: 'string' }, c: { type: 'string' } }, additionalProperties: true },
        ]);
      });
      it("is kept where the object's own unevaluatedProperties closes it, which sees every option's keys", () => {
        expect(
          retrieved({ type: 'object', unevaluatedProperties: false, oneOf: [a], allOf: [{ oneOf: [open] }] }),
        ).toEqual([{ ...merged, additionalProperties: true }]);
      });
      it("is left out, with each key the closer rejects, where the definition a $ref beside the lists names closes the object, which doesn't see the site's keys", () => {
        expect(
          retrieved({
            type: 'object',
            $defs: { Closed: { oneOf: [a], unevaluatedProperties: false } },
            $ref: '#/$defs/Closed',
            oneOf: [open],
          }),
        ).toEqual([{ properties: { a: { type: 'string' } } }]);
      });
      it("is kept where the keywords beside a $ref close the object, which see its definition's keys", () => {
        expect(
          retrieved({
            type: 'object',
            $defs: { Open: { oneOf: [open] } },
            $ref: '#/$defs/Open',
            oneOf: [a],
            unevaluatedProperties: false,
          }),
        ).toEqual([{ ...merged, additionalProperties: true }]);
      });
      describe('beside the list of a then the data meets', () => {
        const branched = (then: RJSFSchema, own: RJSFSchema, beside: RJSFSchema = {}) => {
          const schema: RJSFSchema = { type: 'object', oneOf: [own], if: { required: ['a'] }, then, ...beside };
          return retrieveSchema({ validator: testValidator }, schema, schema, { a: 'x' }).oneOf;
        };
        it("is left out, with each key the closer rejects, where an entry of the object's own allOf closes the object", () => {
          expect(branched({ oneOf: [a] }, open, { allOf: [{ unevaluatedProperties: false }] })).toEqual([{}]);
        });
        it("is left out, with each key the closer rejects, where the definition a $ref entry of the object's own allOf names closes the object", () => {
          expect(
            branched({ oneOf: [a] }, open, {
              $defs: { Closed: { unevaluatedProperties: false } },
              allOf: [{ $ref: '#/$defs/Closed' }],
            }),
          ).toEqual([{}]);
        });
        it("is kept where the object's own allOf leaves the object open", () => {
          expect(branched({ oneOf: [a] }, open, { allOf: [{ properties: {} }] })).toEqual([
            { ...merged, additionalProperties: true },
          ]);
        });
        it('is left out, with each key the closer rejects, where the then closes the object', () => {
          expect(branched({ oneOf: [a], unevaluatedProperties: false }, open)).toEqual([
            { properties: { a: { type: 'string' } } },
          ]);
        });
        it('is kept where the then closing the object holds the option, whose keys its unevaluatedProperties sees', () => {
          expect(branched({ oneOf: [open], unevaluatedProperties: false }, a)).toEqual([
            { ...merged, additionalProperties: true },
          ]);
        });
      });
    });
    describe('an option or property a closer the merge of lists never reads rejects the keys of (#5973)', () => {
      const string: RJSFSchema = { type: 'string' };
      const a: RJSFSchema = { properties: { a: string } };
      const open: RJSFSchema = { properties: { b: string }, additionalProperties: true };
      const A: RJSFSchema = { title: 'A', ...a };
      const closed: RJSFSchema = { unevaluatedProperties: false };
      const field = (schema: RJSFSchema, formData?: unknown) =>
        retrieveSchema({ validator: testValidator }, schema, schema, formData);
      const property = (schema: RJSFSchema) =>
        retrieveSchema({ validator: testValidator }, schemaOf(field(schema).properties?.p), schema, {}).oneOf;
      it.each<[string, RJSFSchema, unknown?, RJSFSchema[]?]>([
        [
          'a then holding no list closes the object',
          { oneOf: [open], allOf: [{ oneOf: [a] }], if: true, then: { unevaluatedProperties: false } },
        ],
        [
          "an entry of the object's own allOf closes it beside a pair a then's allOf builds",
          { if: true, then: { oneOf: [open], allOf: [{ oneOf: [a] }] }, allOf: [{ unevaluatedProperties: false }] },
        ],
        // The dependency's own key stays, so the user can clear it and leave the dependency
        [
          'a dependency closes the object',
          { oneOf: [open], allOf: [{ oneOf: [a] }], dependencies: { a: { unevaluatedProperties: false } } },
          { a: 'x' },
          [a],
        ],
        [
          'an allOf entry closes the object beside a single list',
          { oneOf: [open], allOf: [{ unevaluatedProperties: false }] },
        ],
      ])('leaves an option each key the closer rejects, where %s', (_, schema, formData, expected = [{}]) => {
        expect(field({ type: 'object', ...schema }, formData).oneOf).toEqual(expected);
      });
      // The data that took the branch has to stay editable, or the form can't leave it
      it.each<[string, RJSFSchema, unknown, string[]]>([
        [
          "keeps the key a closing then's if reads",
          { properties: { a: string, b: string }, if: { required: ['a'] }, then: { unevaluatedProperties: false } },
          { a: 'x' },
          ['a'],
        ],
        [
          "keeps the key a closing else's if reads",
          {
            properties: { kind: { type: 'string', enum: ['simple', 'advanced'] }, extra: string },
            if: { properties: { kind: { const: 'advanced' } }, required: ['kind'] },
            then: { required: ['extra'] },
            else: { unevaluatedProperties: false },
          },
          {},
          ['kind'],
        ],
        [
          "keeps a closing dependency's own key",
          { properties: { a: string, b: string }, dependencies: { a: { unevaluatedProperties: false } } },
          { a: 'x' },
          ['a'],
        ],
        [
          "keeps the key a closing then's if reads beside an annotation",
          {
            properties: { a: string, b: string },
            if: { title: 'has a', required: ['a'] },
            then: { unevaluatedProperties: false },
          },
          { a: 'x' },
          ['a'],
        ],
        [
          "keeps the key a closing then's if reads through a $ref",
          {
            definitions: { hasA: { required: ['a'] } },
            properties: { a: string, b: string },
            if: { $ref: '#/definitions/hasA' },
            then: { unevaluatedProperties: false },
          },
          { a: 'x' },
          ['a'],
        ],
      ])('%s, and leaves out the rest', (_, schema, formData, expected) => {
        testValidator.setReturnValues({ isValid: (subschema, data, root) => check(subschema, data, root) });
        try {
          expect(Object.keys(field({ type: 'object', ...schema }, formData).properties ?? {})).toEqual(expected);
        } finally {
          testValidator.reset?.();
        }
      });
      it("keeps the key a closing then's if reads in each pair its own list builds with the field's", () => {
        testValidator.setReturnValues({ isValid: (subschema, data, root) => check(subschema, data, root) });
        try {
          const schema: RJSFSchema = {
            type: 'object',
            oneOf: [
              { properties: { kind: { const: 'a' }, x: string } },
              { properties: { kind: { const: 'b' }, y: string } },
            ],
            if: { properties: { kind: { const: 'a' } }, required: ['kind'] },
            then: { oneOf: [{ properties: { z: string } }], unevaluatedProperties: false },
          };
          const pairs = field(schema, { kind: 'a' }).oneOf as RJSFSchema[];
          expect(pairs.map((pair) => Object.keys(pair.properties ?? {}))).toEqual([
            ['kind', 'z'],
            ['kind', 'z'],
          ]);
        } finally {
          testValidator.reset?.();
        }
      });
      describe('with the validator checking each condition', () => {
        beforeEach(() => {
          testValidator.setReturnValues({ isValid: (subschema, data, root) => check(subschema, data, root) });
        });
        afterEach(() => {
          testValidator.reset?.();
        });
        const keysOf = (schema: RJSFSchema) => Object.keys(schema.properties ?? {});
        const propertyKeys = (schema: RJSFSchema, key: string, formData: Record<string, unknown>) =>
          keysOf(
            retrieveSchema(
              { validator: testValidator },
              schemaOf(field(schema, formData).properties?.[key]),
              schema,
              formData[key] ?? {},
            ),
          );
        it.each<[string, RJSFSchema, Record<string, unknown>, string[]]>([
          [
            'else',
            {
              properties: {
                p: {
                  type: 'object',
                  properties: { kind: { type: 'string', enum: ['simple', 'advanced'] }, extra: string },
                },
              },
              if: {
                properties: { p: { properties: { kind: { const: 'advanced' } }, required: ['kind'] } },
                required: ['p'],
              },
              then: { properties: { p: { required: ['extra'] } } },
              else: { properties: { p: { unevaluatedProperties: false } } },
            },
            {},
            ['kind'],
          ],
          [
            'then',
            {
              properties: { p: { type: 'object', properties: { locked: { type: 'boolean' }, note: string } } },
              if: {
                properties: { p: { properties: { locked: { const: true } }, required: ['locked'] } },
                required: ['p'],
              },
              then: { properties: { p: { unevaluatedProperties: false } } },
            },
            { p: { locked: true } },
            ['locked'],
          ],
          [
            "then's pattern",
            {
              properties: { p: { type: 'object', properties: { locked: { type: 'boolean' }, note: string } } },
              if: {
                properties: { p: { properties: { locked: { const: true } }, required: ['locked'] } },
                required: ['p'],
              },
              then: { patternProperties: { '^p$': { unevaluatedProperties: false } } },
            },
            { p: { locked: true } },
            ['locked'],
          ],
          [
            'nested then',
            {
              properties: { p: { type: 'object', properties: { locked: { type: 'boolean' }, note: string } } },
              if: {
                properties: { p: { properties: { locked: { const: true } }, required: ['locked'] } },
                required: ['p'],
              },
              then: { if: true, then: { properties: { p: { unevaluatedProperties: false } } } },
            },
            { p: { locked: true } },
            ['locked'],
          ],
          [
            "else's allOf entry",
            {
              properties: {
                p: {
                  type: 'object',
                  properties: { kind: { type: 'string', enum: ['simple', 'advanced'] }, extra: string },
                },
              },
              if: {
                properties: { p: { properties: { kind: { const: 'advanced' } }, required: ['kind'] } },
                required: ['p'],
              },
              then: { properties: { p: { required: ['extra'] } } },
              else: { properties: { p: { allOf: [{ unevaluatedProperties: false }] } } },
            },
            {},
            ['kind'],
          ],
        ])(
          "keeps the key a parent's closing %s's if reads under the property it closes",
          (_, schema, formData, expected) => {
            expect(propertyKeys({ type: 'object', ...schema }, 'p', formData)).toEqual(expected);
          },
        );
        it.each<[string, RJSFSchema, unknown, string[]]>([
          [
            "two closing elses keep the key each other's if reads",
            {
              allOf: [
                { if: { required: ['a'] }, else: { unevaluatedProperties: false } },
                { if: { required: ['b'] }, else: { unevaluatedProperties: false } },
              ],
            },
            {},
            ['a', 'b'],
          ],
          [
            'two closing thens naming one definition keep the key each if reads',
            {
              definitions: { closed: { unevaluatedProperties: false } },
              allOf: [
                { if: { required: ['a'] }, then: { $ref: '#/definitions/closed' } },
                { if: { required: ['b'] }, then: { $ref: '#/definitions/closed' } },
              ],
            },
            { a: 'x', b: 'y' },
            ['a', 'b'],
          ],
          [
            "a closing then keeps the keys its if's anyOf and not read",
            {
              if: { anyOf: [{ required: ['a'] }, { not: { required: ['b'] } }] },
              then: { unevaluatedProperties: false },
            },
            { a: 'x' },
            ['a', 'b'],
          ],
          [
            "a closing then's own allOf entry keeps the key its if reads",
            { if: { required: ['a'] }, then: { allOf: [{ unevaluatedProperties: false }] } },
            { a: 'x' },
            ['a'],
          ],
          [
            "a dependency's own allOf entry closing the object keeps its key",
            { dependencies: { a: { allOf: [{ unevaluatedProperties: false }] } } },
            { a: 'x' },
            ['a'],
          ],
          [
            "a dependency's anyOf option closing the object keeps the keys another option takes, which leaves it open",
            {
              dependencies: {
                a: {
                  anyOf: [{ properties: { a: {}, b: {} }, unevaluatedProperties: false }, { properties: { c: {} } }],
                },
              },
            },
            { a: 'x' },
            ['a', 'b', 'c'],
          ],
          [
            "a dependency's keyless oneOf option closing the object keeps the keys another option the data can switch to takes",
            {
              dependencies: {
                a: {
                  oneOf: [
                    // A pattern, not a property, evaluates the key, which leaves the list keyless
                    { properties: { b: {} }, patternProperties: { '^a$': {} }, unevaluatedProperties: false },
                    { properties: { c: {} }, required: ['c'] },
                  ],
                },
              },
            },
            { a: 'x' },
            ['a', 'b', 'c'],
          ],
          [
            "a dependency's anyOf option closing the object, every other closing too, keeps the keys they declare",
            {
              dependencies: {
                a: {
                  anyOf: [
                    { properties: { a: {}, b: {} }, unevaluatedProperties: false },
                    { properties: { c: {} }, unevaluatedProperties: false },
                  ],
                },
              },
            },
            { a: 'x' },
            ['a', 'b', 'c'],
          ],
          [
            "a dependency's anyOf option closing the object, every other closing too, drops a key they name only in a required or not",
            {
              dependencies: {
                a: {
                  anyOf: [
                    { properties: { a: {}, b: {} }, unevaluatedProperties: false },
                    { required: ['c'], not: { required: ['c'] }, unevaluatedProperties: false },
                  ],
                },
              },
            },
            { a: 'x' },
            ['a', 'b'],
          ],
          [
            "a dependency's anyOf option closing the object keeps the keys another closing option the data can switch to takes through its additionalProperties",
            {
              dependencies: {
                a: {
                  anyOf: [
                    { properties: { a: {}, b: {} }, unevaluatedProperties: false },
                    { required: ['c'], additionalProperties: true, unevaluatedProperties: false },
                  ],
                },
              },
            },
            { a: 'x' },
            ['a', 'b', 'c'],
          ],
          [
            "a dependency's anyOf option closing the object, the other false, drops the keys it rejects",
            { dependencies: { a: { anyOf: [{ properties: { a: {}, b: {} }, unevaluatedProperties: false }, false] } } },
            { a: 'x' },
            ['a', 'b'],
          ],
          [
            "a dependency's anyOf option closing the object keeps the keys another option takes from no other closer, as a closing then",
            {
              properties: { a: string, b: string, c: string, d: string },
              dependencies: {
                a: {
                  anyOf: [
                    { properties: { a: {}, b: {}, d: {} }, unevaluatedProperties: false },
                    { properties: { a: {}, c: {}, d: {} }, unevaluatedProperties: false },
                  ],
                },
              },
              if: { required: ['d'] },
              then: { properties: { a: {}, d: {} }, unevaluatedProperties: false },
            },
            { a: 'x', d: 'y' },
            ['a', 'd'],
          ],
          [
            "a definition two dependencies' anyOf options name keeps only the keys both lists can switch to",
            {
              $defs: { S: { properties: { a: {}, e: {}, b: {} }, unevaluatedProperties: false } },
              properties: { a: string, e: string, b: string, c: string, f: string },
              dependencies: {
                a: {
                  anyOf: [{ $ref: '#/$defs/S' }, { properties: { a: {}, e: {}, c: {} }, unevaluatedProperties: false }],
                },
                e: {
                  anyOf: [{ $ref: '#/$defs/S' }, { properties: { a: {}, e: {}, f: {} }, unevaluatedProperties: false }],
                },
              },
            },
            { a: 'x', e: 'y' },
            ['a', 'e', 'b'],
          ],
          [
            "a definition an allOf entry and a dependency's anyOf option both name drops the keys the other option declares",
            {
              $defs: { S: { properties: { a: {}, b: {} }, unevaluatedProperties: false } },
              allOf: [{ $ref: '#/$defs/S' }],
              dependencies: {
                a: { anyOf: [{ $ref: '#/$defs/S' }, { properties: { a: {}, c: {} }, unevaluatedProperties: false }] },
              },
            },
            { a: 'x' },
            ['a', 'b'],
          ],
          [
            "a definition a then and a dependency's anyOf option both name drops the keys the other option declares",
            {
              $defs: { S: { properties: { a: {}, b: {}, d: {} }, unevaluatedProperties: false } },
              properties: { a: string, b: string, c: string, d: string },
              dependencies: {
                a: {
                  anyOf: [{ $ref: '#/$defs/S' }, { properties: { a: {}, c: {}, d: {} }, unevaluatedProperties: false }],
                },
              },
              if: { required: ['d'] },
              then: { $ref: '#/$defs/S' },
            },
            { a: 'x', d: 'y' },
            ['a', 'b', 'd'],
          ],
          [
            "an allOf entry closing the object drops the key a closing branch's if reads",
            {
              allOf: [
                { if: { required: ['a'] }, else: { unevaluatedProperties: false } },
                { unevaluatedProperties: false },
              ],
            },
            {},
            [],
          ],
        ])('%s, and leave out the rest', (_, schema, formData, expected) => {
          const fields = { a: string, b: string, c: string };
          expect(keysOf(field({ type: 'object', properties: fields, ...schema }, formData))).toEqual(expected);
        });
        it("keeps the additionalProperties that alone takes the key a closing then's if reads", () => {
          const additional: RJSFSchema = { type: 'string' };
          const schema: RJSFSchema = {
            type: 'object',
            properties: { name: string },
            additionalProperties: additional,
            if: { required: ['flag'] },
            then: { unevaluatedProperties: false },
          };
          const retrieved = field(schema, { flag: 'x' });
          expect(retrieved.properties?.name).toBeUndefined();
          expect(retrieved.additionalProperties).toEqual(additional);
          // A key a property or pattern takes keeps no additionalProperties
          expect(field({ ...schema, if: { required: ['name'] } }, { name: 'x' }).additionalProperties).toBeUndefined();
          expect(
            field({ ...schema, patternProperties: { '^fl': string } }, { flag: 'x' }).additionalProperties,
          ).toBeUndefined();
        });
        it("keeps the pattern that alone takes the key a closing then's if reads", () => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: { b: string },
            patternProperties: { '^x': string, '^y': string },
            if: { required: ['x1'] },
            then: { properties: { b: {} }, unevaluatedProperties: false },
          };
          const retrieved = field(schema, { x1: 'v' });
          // The data's key renders from the pattern kept for it
          expect(Object.keys(retrieved.properties ?? {})).toEqual(['b', 'x1']);
          expect(retrieved.patternProperties).toEqual({ '^x': string });
        });
        it("keeps an option's pattern taking the key a closing then's if reads where the field's own pattern takes it", () => {
          const pattern: RJSFSchema = { patternProperties: { '^x': { minLength: 1 } } };
          const schema: RJSFSchema = {
            type: 'object',
            properties: { b: string },
            patternProperties: { '^x': string },
            anyOf: [pattern, { properties: { b: {} } }],
            if: { required: ['x1'] },
            then: { properties: { b: {} }, unevaluatedProperties: false },
          };
          expect((field(schema, { x1: 'v' }).anyOf as RJSFSchema[])[0]).toEqual(pattern);
        });
        it("keeps an option's additionalProperties only where it alone takes the key a closing then's if reads", () => {
          const option: RJSFSchema = { properties: { x: string }, additionalProperties: string };
          const schema: RJSFSchema = {
            type: 'object',
            anyOf: [option, { properties: { y: string } }],
            if: { required: ['flag'] },
            then: { unevaluatedProperties: false },
          };
          expect((field(schema, { flag: 'v' }).anyOf as RJSFSchema[])[0]).toEqual({ additionalProperties: string });
          // The field's own property takes it
          const owned = field({ ...schema, properties: { flag: string } }, { flag: 'v' });
          expect((owned.anyOf as RJSFSchema[])[0]).toEqual({});
          // A pair the then's own list builds is read the same way
          const paired = field(
            { ...schema, then: { anyOf: [{ properties: { z: string } }], unevaluatedProperties: false } },
            { flag: 'v' },
          );
          expect((paired.anyOf as RJSFSchema[])[0]).toEqual({
            properties: { z: string },
            additionalProperties: string,
          });
        });
        it('keeps open in one field only the keys its own plan reads, where a closing definition is shared', () => {
          const fields = { name: string, a: string, b: string };
          const schema: RJSFSchema = {
            type: 'object',
            definitions: { strict: { properties: { name: {} }, unevaluatedProperties: false } },
            properties: {
              mode: { type: 'string', enum: ['open', 'strict'] },
              x: {
                type: 'object',
                properties: fields,
                if: { required: ['a'] },
                then: { $ref: '#/definitions/strict' },
              },
              y: { type: 'object', properties: fields },
            },
            if: { properties: { mode: { const: 'strict' } }, required: ['mode'] },
            then: { properties: { y: { $ref: '#/definitions/strict' } } },
          };
          // `x`'s plan, keeping `a` where its then closes it, is built first
          expect(propertyKeys(schema, 'x', { mode: 'strict', x: { a: 'v' } })).toEqual(['name', 'a']);
          expect(propertyKeys(schema, 'y', { mode: 'strict' })).toEqual(['name']);
        });
      });
      it("leaves out the object's own property a taken then's unevaluatedProperties: false rejects", () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { own: string },
          allOf: [{ if: true, then: { properties: { t: string }, unevaluatedProperties: false } }],
        };
        expect(field(schema).properties).toEqual({ t: string });
      });
      it.each<[string, unknown, string[]]>([
        ['leaves out a property the option the data matches rejects', 'x', ['k']],
        ['keeps a property where the data matches no option, whose first stands in', 'y', ['own', 'k']],
      ])("of a dependency's anyOf option closing the object, %s", (_, value, expected) => {
        testValidator.setReturnValues({ isValid: (schema, data, root) => check(schema, data, root) });
        try {
          const schema: RJSFSchema = {
            type: 'object',
            properties: { own: string, k: string },
            dependencies: { k: { anyOf: [{ properties: { k: { const: 'x' } }, unevaluatedProperties: false }] } },
          };
          expect(Object.keys(field(schema, { k: value }).properties ?? {})).toEqual(expected);
        } finally {
          testValidator.reset?.();
        }
      });
      it('meets a property with the schema an allOf entry holds under unevaluatedProperties once', () => {
        const closer: RJSFSchema = { unevaluatedProperties: { anyOf: [{ minLength: 1 }, { maxLength: 3 }] } };
        const c: RJSFSchema = { properties: { c: string } };
        const met = (schema: RJSFSchema) => schemaOf(schema.properties?.a).anyOf;
        expect(met(field({ type: 'object', properties: { a: string }, allOf: [closer] }))).toHaveLength(2);
        expect(
          met(schemaOf(field({ type: 'object', oneOf: [a], allOf: [{ oneOf: [c] }, closer] }).oneOf?.[0])),
        ).toHaveLength(2);
      });
      it.each<[string, RJSFSchema]>([
        [
          'the then is on the property',
          {
            properties: { p: { type: 'object', oneOf: [open], if: true, then: { oneOf: [A] } } },
            allOf: [{ properties: { p: { unevaluatedProperties: false } } }],
          },
        ],
        [
          'the then is on the parent',
          {
            properties: { p: { type: 'object', oneOf: [open] } },
            allOf: [{ properties: { p: { unevaluatedProperties: false } } }],
            if: true,
            then: { properties: { p: { oneOf: [A] } } },
          },
        ],
      ])("leaves a property's option each key a parent's allOf entry declaring it rejects, where %s", (_, schema) => {
        expect(property({ type: 'object', ...schema })).toEqual([{ title: 'A' }]);
      });
      // The expanded dependency drops `k`, which its chosen option declares
      it.each<[string, RJSFSchema]>([
        ['the chosen option closes it', { oneOf: [{ properties: { k: { const: 'x' }, extra: string }, ...closed }] }],
        ['the dependency closes it', { oneOf: [{ properties: { k: { const: 'x' }, extra: string } }], ...closed }],
      ])("keeps the property a dependency's oneOf is chosen by, where %s", (_, dependency) => {
        const schema: RJSFSchema = { type: 'object', properties: { k: string }, dependencies: { k: dependency } };
        expect(field(schema, { k: 'x' }).properties).toEqual({ k: string, extra: string });
      });
      it("leaves the schema as it is where a closer's pattern is no regular expression", () => {
        const schema: RJSFSchema = {
          type: 'object',
          oneOf: [open],
          if: true,
          then: { patternProperties: { '(': {} }, unevaluatedProperties: false },
        };
        expect(field(schema).oneOf).toEqual([open]);
      });
    });
    it("leaves the field's own list as written where the rest of the allOf fails to merge", () => {
      const field: RJSFSchema = {
        type: 'object',
        oneOf: [{ properties: { a: { type: 'string' } } }, { properties: { b: { type: 'number', default: 5 } } }],
        allOf: [{ type: 'string', oneOf: [{ properties: { c: { type: 'string' } } }] }],
      };
      expect(retrieveSchema({ validator: testValidator }, field, field, { b: 1 }).oneOf).toEqual(field.oneOf);
    });
    it('leaves lists no pair of which merges to the merge, which drops the allOf', () => {
      expect(
        retrieved({ type: 'object', oneOf: [{ type: 'string' }], allOf: [{ oneOf: [{ type: 'number' }] }] }),
      ).toEqual([{ type: 'string' }]);
    });
    // A list repeating the field's own adds no constraint, and its mixed pairs would need both options of a `oneOf`
    describe('an allOf entry repeating a list', () => {
      const A: RJSFSchema = { properties: { a: { type: 'string' } } };
      const B: RJSFSchema = { properties: { b: { type: 'string' } } };
      const C: RJSFSchema = { properties: { c: { type: 'string' } } };
      it("leaves the field's own list as it is where an entry repeats it", () => {
        expect(retrieved({ type: 'object', oneOf: [A, B], allOf: [{ oneOf: [A, B] }] })).toEqual([A, B]);
      });
      // Recording a written option as built from itself would send every trace of it round in a loop
      it("traces the field's own options to themselves where an entry repeats its list", () => {
        const schema: RJSFSchema = { type: 'object', oneOf: [A, B], allOf: [{ oneOf: [A, B] }] };
        const view = retrieveSchema({ validator: testValidator }, schema, schema);
        expect(renderedOptionsUiSchema({ oneOf: [{ 'ui:title': 'A' }, {}] }, view, schema)).toEqual([
          { 'ui:title': 'A' },
          {},
        ]);
      });
      it('pairs the list only with the other lists where an entry repeats it beside another', () => {
        expect(retrieved({ type: 'object', oneOf: [A, B], allOf: [{ oneOf: [A, B] }, { oneOf: [C] }] })).toEqual([
          { properties: { a: { type: 'string' }, c: { type: 'string' } } },
          { properties: { b: { type: 'string' }, c: { type: 'string' } } },
        ]);
      });
    });
  });
  describe('two lists whose options each name a definition by $ref (#6033)', () => {
    const string: RJSFSchema = { type: 'string' };
    const definitions: Record<string, RJSFSchema | boolean> = {
      A: { title: 'A', properties: { kind: { const: 'a' }, a: string }, required: ['kind'] },
      B: { title: 'B', properties: { kind: { const: 'b' }, b: string }, required: ['kind'] },
      X: { title: 'X', properties: { x: string }, required: ['x'] },
      Y: { title: 'Y', properties: { y: string }, required: ['y'] },
      A2: { title: 'A2', properties: { kind: { const: 'a' }, a2: string }, required: ['kind'] },
      B2: { title: 'B2', properties: { kind: { const: 'b' }, b2: string }, required: ['kind'] },
      Alias: { $ref: '#/definitions/X' },
      Text: { title: 'Text', type: 'string' },
      Num: { title: 'Num', type: 'number' },
      Code: { title: 'Code', type: 'string', maxLength: 3 },
      Size: { title: 'Size', type: 'object', properties: { size: string } },
      Never: false,
      Anything: true,
      OnlyX: { patternProperties: { '^x': {} }, additionalProperties: false },
      Tree: { title: 'Tree', properties: { next: { $ref: '#/definitions/Tree' }, leaf: string } },
      Chain: { title: 'Chain', properties: { next: { $ref: '#/definitions/Chain' }, link: string } },
    };
    const named = (...names: string[]): RJSFSchema[] => names.map((name) => ({ $ref: `#/definitions/${name}` }));
    const under = {
      then: (own: RJSFSchema[], other: RJSFSchema[]): RJSFSchema => ({
        oneOf: own,
        if: true,
        then: { oneOf: other },
      }),
      allOf: (own: RJSFSchema[], other: RJSFSchema[]): RJSFSchema => ({ oneOf: own, allOf: [{ oneOf: other }] }),
    };
    // Compared without the markers the form's own readers follow
    const optionsOf = (field: RJSFSchema) => {
      const retrieved = retrieveSchema({ validator: testValidator }, field, { definitions, properties: { p: field } });
      return (JSON.parse(JSON.stringify(retrieved)) as RJSFSchema).oneOf;
    };

    it("offers each pair, keeping the field's $ref beside the keywords of the branch's definition", () => {
      expect(optionsOf(under.then(named('A', 'B'), named('X', 'Y')))).toEqual([
        { $ref: '#/definitions/A', title: 'X', properties: { x: string }, required: ['x'] },
        { $ref: '#/definitions/A', title: 'Y', properties: { y: string }, required: ['y'] },
        { $ref: '#/definitions/B', title: 'X', properties: { x: string }, required: ['x'] },
        { $ref: '#/definitions/B', title: 'Y', properties: { y: string }, required: ['y'] },
      ]);
    });
    it("lays the annotations of a then's definition over those beside the field's $ref (#6033)", () => {
      const beside = { ...named('A')[0], title: 'Own', properties: { x: { title: 'Own x' } } };
      const X: RJSFSchema = { title: 'X', properties: { x: { title: 'X x' } } };
      const field = under.then([beside], named('X'));
      const root: RJSFSchema = { definitions: { ...definitions, X }, properties: { p: field } };
      expect(retrieveSchema({ validator: testValidator }, field, root).oneOf).toMatchObject([
        { $ref: '#/definitions/A', title: 'X', properties: { x: { title: 'X x' } } },
      ]);
    });
    it("keeps an allOf entry's $ref beside the keywords of the field's definition, whose annotations win", () => {
      const { title, properties, required } = definitions.A as RJSFSchema;
      expect(optionsOf(under.allOf(named('A'), named('X', 'Y')))).toEqual([
        { $ref: '#/definitions/X', title, properties, required },
        { $ref: '#/definitions/Y', title, properties, required },
      ]);
    });
    it.each([
      ['then', 'Code'],
      ['allOf', 'Text'],
    ] as const)('titles a property both definitions declare by $ref under %s as its %s', (key, title) => {
      const holding = (name: string): RJSFSchema => ({ properties: { p: named(name)[0] } });
      const root: RJSFSchema = {
        definitions: { ...definitions, A: holding('Text'), X: holding('Code') },
        properties: { p: { type: 'object', ...under[key](named('A'), named('X')) } },
      };
      const context = { validator: testValidator };
      const [option] = retrieveSchema(context, root.properties!.p as RJSFSchema, root).oneOf as RJSFSchema[];
      const p = retrieveSchema(context, option, root).properties!.p as RJSFSchema;
      expect(retrieveSchema(context, p, root)).toMatchObject({ title, maxLength: 3 });
    });
    it("keeps an allOf entry's pair whose definitions conflict over a property data can leave out, with the field's", () => {
      const typed = (type: 'string' | 'number', name: string): RJSFSchema => ({
        properties: { b: { type: 'object', properties: { k: { type }, [name]: string } }, [name]: string },
      });
      const root: RJSFSchema = {
        definitions: { A: typed('string', 'a'), X: typed('number', 'x') },
        properties: { p: { type: 'object', ...under.allOf(named('A'), named('X')) } },
      };
      const context = { validator: testValidator };
      const { oneOf } = retrieveSchema({ validator: testValidator }, root.properties!.p as RJSFSchema, root);
      expect(definitionRefs(oneOf![0])).toEqual(['#/definitions/A', '#/definitions/X']);
      const { properties } = retrieveSchema(context, oneOf![0] as RJSFSchema, root);
      expect(Object.keys(properties!).sort()).toEqual(['a', 'b', 'x']);
      expect(retrieveSchema(context, properties!.b as RJSFSchema, root).properties).toEqual({
        k: string,
        a: string,
        x: string,
      });
    });
    it.each([
      ['inline', 'a $ref'],
      ['a $ref', 'inline'],
      ['inline', 'inline'],
    ])(
      "renders the fields of both options of a conflicting pair, the field's %s and an allOf entry's %s",
      (own, other) => {
        const typed = (type: 'string' | 'number', name: string): RJSFSchema => ({
          properties: { k: { type }, [name]: string },
        });
        const defs = { A: typed('string', 'a'), X: typed('number', 'x') };
        const spelled = (name: 'A' | 'X', spelling: string) => (spelling === 'inline' ? [defs[name]] : named(name));
        const field: RJSFSchema = { type: 'object', ...under.allOf(spelled('A', own), spelled('X', other)) };
        const root: RJSFSchema = { definitions: defs, properties: { p: field } };
        const context = { validator: testValidator };
        const [option] = retrieveSchema(context, field, root).oneOf as RJSFSchema[];
        expect(retrieveSchema(context, option, root).properties).toEqual({ k: string, a: string, x: string });
      },
    );
    it.each([
      ['inline', 'a $ref'],
      ['a $ref', 'inline'],
      ['a $ref', 'a $ref'],
    ])(
      "keeps the field's version of a property its definition gives %s and an allOf entry's gives %s, its type another",
      (own, other) => {
        const spelled = (type: 'string' | 'number', spelling: string): RJSFSchema =>
          spelling === 'inline' ? { type } : { $ref: `#/definitions/${type}` };
        const defs = {
          string,
          number: { type: 'number' },
          A: { properties: { k: spelled('string', own), a: string } },
          X: { properties: { k: spelled('number', other), x: string } },
        } as RJSFSchema['definitions'];
        const field: RJSFSchema = { type: 'object', ...under.allOf(named('A'), named('X')) };
        const root: RJSFSchema = { definitions: defs, properties: { p: field } };
        const context = { validator: testValidator };
        const [option] = retrieveSchema(context, field, root).oneOf as RJSFSchema[];
        const { properties } = retrieveSchema(context, option, root);
        expect(Object.keys(properties!).sort()).toEqual(['a', 'k', 'x']);
        const k = retrieveSchema(context, properties!.k as RJSFSchema, root);
        expect(JSON.parse(JSON.stringify(k))).toEqual(string);
      },
    );
    it.each<[string, RJSFSchema, RJSFSchema, boolean, RJSFSchema?]>([
      ['items an array can be empty of', { items: string }, { items: { type: 'number' } }, true],
      ['items an array has to hold', { items: string, minItems: 1 }, { items: { type: 'number' } }, false],
      ['a position past minItems', { items: [{}, string], minItems: 1 }, { items: [{}, { type: 'number' }] }, true],
      ['a position within minItems', { items: [string], minItems: 1 }, { items: [{ type: 'number' }] }, false],
      [
        'items past a tuple minItems ends in',
        { items: [{}], additionalItems: string, minItems: 1 },
        { items: [{}], additionalItems: { type: 'number' } },
        true,
      ],
      ['extra keys', { additionalProperties: string }, { additionalProperties: { type: 'number' } }, true],
      [
        'extra keys an object has to hold',
        { additionalProperties: string, required: ['z'] },
        { additionalProperties: { type: 'number' } },
        false,
      ],
      [
        'a pattern a key an object has to hold matches',
        { patternProperties: { '^p': string }, required: ['pa'] },
        { patternProperties: { '^p': { type: 'number' } } },
        false,
      ],
      [
        'a property an object has to hold',
        { properties: { p: { type: 'array', items: string, minItems: 1 } }, required: ['p'] },
        { properties: { p: { type: 'array', items: { type: 'number' } } } },
        false,
      ],
      ['lists sharing no type', { anyOf: [string] }, { anyOf: [{ type: 'number' }] }, false],
      ['items an array has to contain', { items: string, contains: {} }, { items: { type: 'number' } }, false],
      [
        'items an array can contain none of',
        { items: string, contains: {}, minContains: 0 },
        { items: { type: 'number' } },
        true,
      ],
      [
        'extra keys an object has to hold some of',
        { additionalProperties: string, minProperties: 1 },
        { additionalProperties: { type: 'number' } },
        false,
      ],
      [
        'a property a dependencies array names',
        { properties: { a: string, k: string }, required: ['a'], dependencies: { a: ['k'] } },
        { properties: { k: { type: 'number' } } },
        false,
      ],
      [
        'a property a dependentRequired array names',
        { properties: { a: string, k: string }, required: ['a'], dependentRequired: { a: ['k'] } },
        { properties: { k: { type: 'number' } } },
        false,
      ],
      [
        'items behind a $ref an array can be empty of',
        { properties: { l: { type: 'array', items: { $ref: '#/definitions/Text' } } } },
        { properties: { l: { type: 'array', items: { $ref: '#/definitions/Num' } } } },
        true,
      ],
      [
        'items behind a $ref an array has to hold',
        { properties: { l: { type: 'array', items: { $ref: '#/definitions/Text' }, minItems: 1 } }, required: ['l'] },
        { properties: { l: { type: 'array', items: { $ref: '#/definitions/Num' } } } },
        false,
      ],
      [
        'a property behind a $ref an object has to hold',
        { properties: { b: { properties: { k: { $ref: '#/definitions/Text' } }, required: ['k'] } }, required: ['b'] },
        { properties: { b: { properties: { k: { $ref: '#/definitions/Num' } } } } },
        false,
      ],
      [
        'a property one of an anyOf of required lists names',
        { properties: { a: string, b: string }, anyOf: [{ required: ['a'] }, { required: ['b'] }] },
        { properties: { a: { type: 'number' }, b: { type: 'number' } } },
        false,
      ],
      [
        'a property an allOf member requires',
        { properties: { k: string }, allOf: [{ required: ['k'] }] },
        { properties: { k: { type: 'number' } } },
        false,
      ],
      [
        'the only property of a closed object that has to hold a key',
        { properties: { k: string }, additionalProperties: false, minProperties: 1 },
        { properties: { k: { type: 'number' } } },
        false,
      ],
      [
        'the only property of a closed object beside one declared false that has to hold a key',
        { properties: { k: string, a: false }, additionalProperties: false, minProperties: 1 },
        { properties: { k: { type: 'number' } } },
        false,
      ],
      [
        'a property an anyOf of required lists can go without',
        { properties: { a: string, b: string }, anyOf: [{ required: ['a'] }, { required: ['b'] }] },
        { properties: { a: { type: 'number' } } },
        true,
      ],
      [
        'a property every member of an anyOf requires',
        { properties: { k: string, a: string }, anyOf: [{ required: ['k'] }, { required: ['k', 'a'] }] },
        { properties: { k: { type: 'number' } } },
        false,
      ],
      [
        'a property of a closed object left another to hold',
        { properties: { k: string, a: string }, additionalProperties: false, minProperties: 1 },
        { properties: { k: { type: 'number' } } },
        true,
      ],
      [
        'the properties of a closed object that has to hold two keys',
        { properties: { k: string, a: string }, additionalProperties: false, minProperties: 2 },
        { properties: { k: { type: 'number' } } },
        false,
      ],
      [
        'the properties an anyOf of required lists names, one behind a $ref',
        {
          properties: { a: { $ref: '#/definitions/Text' }, b: string },
          anyOf: [{ required: ['a'] }, { required: ['b'] }],
        },
        { properties: { a: { $ref: '#/definitions/Num' }, b: { type: 'number' } } },
        false,
      ],
      [
        'a property an anyOf beside a false member requires',
        { properties: { a: string }, anyOf: [false, { required: ['a'] }] },
        { properties: { a: { type: 'number' } } },
        false,
      ],
      [
        'extra keys taking a required property the other option declares',
        { properties: { x: string }, additionalProperties: string },
        { additionalProperties: { type: 'number' }, required: ['x'] },
        false,
      ],
      [
        'extra keys taking a required property the other option declares alike',
        { properties: { x: { type: 'number' } }, additionalProperties: string },
        { additionalProperties: { type: 'number' }, required: ['x'] },
        true,
      ],
      [
        'extra keys beside a required property one option declares',
        { properties: { id: { type: 'number' } }, required: ['id'], additionalProperties: string },
        { additionalProperties: { type: 'number' } },
        true,
      ],
      [
        'extra keys behind a $ref beside a required property one option declares',
        {
          properties: { id: { type: 'number' } },
          required: ['id'],
          additionalProperties: { $ref: '#/definitions/Text' },
        },
        { additionalProperties: { $ref: '#/definitions/Num' } },
        true,
      ],
      [
        'extra keys behind a $ref taking a required property the other option declares',
        { properties: { x: string }, additionalProperties: string },
        { additionalProperties: { $ref: '#/definitions/Num' }, required: ['x'] },
        false,
      ],
      [
        'extra keys taking a required property the other option declares behind a $ref',
        { properties: { x: { $ref: '#/definitions/Text' } }, additionalProperties: string },
        { additionalProperties: { type: 'number' }, required: ['x'] },
        false,
      ],
      [
        'extra keys taking a required object property the other option declares but for an optional key',
        { properties: { x: { type: 'object', properties: { a: string } } }, additionalProperties: string },
        { additionalProperties: { type: 'object', properties: { a: { type: 'number' } } }, required: ['x'] },
        true,
      ],
      [
        'extra keys taking a required array property the other option declares but for its items',
        { properties: { x: { type: 'array', items: string } }, additionalProperties: string },
        { additionalProperties: { type: 'array', items: { type: 'number' } }, required: ['x'] },
        true,
      ],
      [
        'extra keys taking a required property the other option declares behind a $ref but for an optional key',
        { properties: { x: { $ref: '#/definitions/Size' } }, additionalProperties: string },
        { additionalProperties: { type: 'object', properties: { size: { type: 'number' } } }, required: ['x'] },
        true,
      ],
      [
        'extra keys taking a required property the other option declares false',
        { properties: { x: false }, additionalProperties: string },
        { additionalProperties: { type: 'number' }, required: ['x'] },
        false,
      ],
      [
        'extra keys taking a required property the other option declares beside a pattern conflicting with it',
        { properties: { x: string }, patternProperties: { '^x': { type: 'number' } }, additionalProperties: string },
        { additionalProperties: { type: 'number' }, required: ['x'] },
        false,
      ],
      [
        'items the field beside them has to hold',
        { properties: { l: { type: 'array', items: string } } },
        { properties: { l: { type: 'array', items: { type: 'number' } } } },
        false,
        { properties: { l: { type: 'array', minItems: 1 } }, required: ['l'] },
      ],
      [
        'a property the field beside it has to hold',
        { properties: { b: { type: 'object', properties: { k: string } } } },
        { properties: { b: { type: 'object', properties: { k: { type: 'number' } } } } },
        false,
        { properties: { b: { type: 'object', required: ['k'] } }, required: ['b'] },
      ],
      [
        'extra keys beside a property both options declare under minProperties',
        { properties: { a: string }, additionalProperties: string, minProperties: 1 },
        { properties: { a: string }, additionalProperties: { type: 'number' } },
        true,
      ],
      [
        "extra keys beside a property both options declare under the field's minProperties",
        { properties: { a: string }, additionalProperties: string },
        { properties: { a: string }, additionalProperties: { type: 'number' } },
        true,
        { minProperties: 1 },
      ],
      [
        'a pattern beside a property both options declare under minProperties',
        { properties: { a: string }, patternProperties: { '^x': string }, minProperties: 1 },
        { properties: { a: string }, patternProperties: { '^x': { type: 'number' } } },
        true,
      ],
      [
        'a tuple position the field beside it has to hold',
        { items: [{ type: 'object', properties: { k: string } }] },
        { items: [{ type: 'object', properties: { k: { type: 'number' } } }] },
        false,
        { items: [{ type: 'object', required: ['k'] }], minItems: 1 },
      ],
      [
        'a tuple position the items of the field beside it have to hold',
        { items: [{ type: 'object', properties: { k: string } }] },
        { items: [{ type: 'object', properties: { k: { type: 'number' } } }] },
        false,
        { items: { type: 'object', required: ['k'] }, minItems: 1 },
      ],
      [
        'a tuple position the items past the tuple of the field beside it have to hold',
        { items: [{}, { type: 'object', properties: { k: string } }] },
        { items: [{}, { type: 'object', properties: { k: { type: 'number' } } }] },
        false,
        { items: [{}], additionalItems: { type: 'object', required: ['k'] }, minItems: 2 },
      ],
      [
        "a pattern the field's extra keys beside it have to hold",
        { patternProperties: { '^b': { type: 'object', properties: { k: string } } } },
        { patternProperties: { '^b': { type: 'object', properties: { k: { type: 'number' } } } } },
        false,
        { additionalProperties: { type: 'object', required: ['k'] }, required: ['b'] },
      ],
      [
        'extra keys beside a property one option declares false under minProperties',
        { properties: { a: false }, additionalProperties: string, minProperties: 1 },
        { properties: { a: string }, additionalProperties: { type: 'number' } },
        false,
      ],
      [
        'extra keys beside fewer properties both options declare than minProperties',
        { properties: { a: string }, additionalProperties: string, minProperties: 2 },
        { properties: { a: string }, additionalProperties: { type: 'number' } },
        false,
      ],
      [
        "extra keys beside a property one option declares that meets the other's under minProperties",
        { properties: { a: {} }, additionalProperties: string, minProperties: 1 },
        { additionalProperties: { type: 'number' } },
        true,
      ],
      [
        'extra keys beside a property one option declares that conflicts with the other’s under minProperties',
        { properties: { a: string }, additionalProperties: string, minProperties: 1 },
        { additionalProperties: { type: 'number' } },
        false,
      ],
      [
        'a pattern beside a property one option declares under minProperties',
        { properties: { a: string }, patternProperties: { '^x': string }, minProperties: 1 },
        { patternProperties: { '^x': { type: 'number' } } },
        true,
      ],
      [
        "a pattern beside a property one option declares that the other's unevaluatedProperties closes",
        { properties: { a: string }, patternProperties: { '^x': string }, minProperties: 1 },
        { patternProperties: { '^x': { type: 'number' } }, unevaluatedProperties: false },
        false,
      ],
      [
        "a pattern beside a property one option declares that the other's unevaluatedProperties closes beside a $ref to true",
        { properties: { a: string }, patternProperties: { '^x': string }, minProperties: 1 },
        { allOf: named('Anything'), patternProperties: { '^x': { type: 'number' } }, unevaluatedProperties: false },
        false,
      ],
      [
        'a pattern beside a property an allOf member declares under minProperties',
        { allOf: [{ properties: { a: string } }], patternProperties: { '^x': string }, minProperties: 1 },
        { patternProperties: { '^x': { type: 'number' } } },
        true,
      ],
      [
        "a pattern beside a property an allOf member's $ref declares under minProperties",
        { allOf: named('Size'), patternProperties: { '^x': string }, minProperties: 1 },
        { patternProperties: { '^x': { type: 'number' } } },
        true,
      ],
      [
        'the extra keys of an option taking a required property only its allOf member declares',
        { properties: { a: string }, additionalProperties: string, required: ['a'] },
        { additionalProperties: { type: 'number' }, allOf: [{ properties: { a: {} } }] },
        false,
      ],
      [
        'a property beside one an allOf member declares under unevaluatedProperties: false and minProperties',
        {
          properties: { k: string },
          allOf: [{ properties: { b: string } }],
          unevaluatedProperties: false,
          minProperties: 1,
        },
        { properties: { k: { type: 'number' } } },
        true,
      ],
      [
        "a pattern beside properties only an anyOf member each closes leaves to the other's data",
        {
          properties: { a: string, y: string },
          patternProperties: { '^x': string },
          minProperties: 1,
          anyOf: [
            { properties: { a: {} }, additionalProperties: false },
            { properties: { y: {} }, additionalProperties: false },
          ],
        },
        { patternProperties: { '^x': { type: 'number' } } },
        true,
      ],
      [
        "a pattern beside properties only a oneOf member each closes and requires leaves to the other's data",
        {
          properties: { a: string, y: string },
          patternProperties: { '^x': string },
          minProperties: 1,
          oneOf: [
            { properties: { a: {} }, required: ['a'], additionalProperties: false },
            { properties: { y: {} }, required: ['y'], additionalProperties: false },
          ],
        },
        { patternProperties: { '^x': { type: 'number' } } },
        true,
      ],
      [
        'a property beside others only an anyOf member each closes under unevaluatedProperties: false and minProperties',
        {
          properties: { k: string, a: string, b: string },
          unevaluatedProperties: false,
          minProperties: 1,
          anyOf: [
            { properties: { a: {}, k: {} }, additionalProperties: false },
            { properties: { b: {}, k: {} }, additionalProperties: false },
          ],
        },
        { properties: { k: { type: 'number' } } },
        true,
      ],
      [
        'a property only both anyOf members each closing the rest let data hold its minProperties with',
        {
          properties: { k: string, a: string, b: string },
          unevaluatedProperties: false,
          minProperties: 2,
          anyOf: [
            { properties: { a: {}, k: {} }, additionalProperties: false },
            { properties: { b: {}, k: {} }, additionalProperties: false },
          ],
        },
        { properties: { k: { type: 'number' } } },
        false,
      ],
      [
        'a property both anyOf members closing the rest let data go without beside a true member',
        {
          properties: { k: string, a: string, b: string },
          unevaluatedProperties: false,
          minProperties: 2,
          anyOf: [
            { properties: { a: {}, k: {} }, additionalProperties: false },
            { properties: { b: {}, k: {} }, additionalProperties: false },
            false,
            true,
          ],
        },
        { properties: { k: { type: 'number' } } },
        true,
      ],
      [
        'a property both anyOf members closing the rest need, past 64 choices of anyOf members',
        {
          properties: { k: string, a: string, b: string },
          unevaluatedProperties: false,
          minProperties: 2,
          anyOf: [
            { properties: { a: {}, k: {} }, additionalProperties: false },
            { properties: { b: {}, k: {} }, additionalProperties: false },
          ],
          allOf: [1, 2, 3].map(() => ({ anyOf: [{}, {}, {}, {}, {}] })),
        },
        { properties: { k: { type: 'number' } } },
        true,
      ],
      [
        "the extra keys of an option taking a property its allOf member declares beside the option's own extra keys",
        { allOf: [{ properties: { a: {} } }], additionalProperties: { type: 'number' }, minProperties: 1 },
        { additionalProperties: string },
        false,
      ],
      [
        'a property under unevaluatedProperties: false and minProperties beside extra keys of its own',
        { properties: { k: string }, additionalProperties: string, unevaluatedProperties: false, minProperties: 2 },
        { properties: { k: { type: 'number' } } },
        true,
      ],
      [
        "a property under unevaluatedProperties: false and minProperties beside an allOf member's extra keys",
        {
          properties: { k: string },
          allOf: [{ additionalProperties: string }],
          unevaluatedProperties: false,
          minProperties: 2,
        },
        { properties: { k: { type: 'number' } } },
        true,
      ],
      [
        "a property under unevaluatedProperties: false and minProperties beside an allOf member's unevaluatedProperties",
        {
          properties: { k: string },
          allOf: [{ unevaluatedProperties: {} }],
          unevaluatedProperties: false,
          minProperties: 2,
        },
        { properties: { k: { type: 'number' } } },
        true,
      ],
      [
        'a pattern beside a property each anyOf member closes the rest with, both naming one definition',
        {
          type: 'object',
          properties: { a: string },
          patternProperties: { '^x': string },
          minProperties: 1,
          anyOf: [{ $ref: '#/definitions/OnlyX' }, { $ref: '#/definitions/OnlyX', title: 'again' }],
        },
        { type: 'object', patternProperties: { '^x': { type: 'number' } } },
        false,
      ],
      [
        'a pattern beside a property the only anyOf member data can meet closes the rest with',
        {
          type: 'object',
          properties: { a: string },
          patternProperties: { '^x': string },
          minProperties: 1,
          anyOf: [{ $ref: '#/definitions/Never' }, { patternProperties: { '^x': {} }, additionalProperties: false }],
        },
        { type: 'object', patternProperties: { '^x': { type: 'number' } } },
        false,
      ],
      [
        "extra keys and a pattern taking a property beside an allOf member's extra keys",
        {
          type: 'object',
          properties: { a: {} },
          allOf: [{ additionalProperties: { type: 'number' } }],
          patternProperties: { '^x': string },
          minProperties: 1,
        },
        { type: 'object', patternProperties: { '^x': { type: 'number' } }, additionalProperties: string },
        false,
      ],
      [
        "extra keys and a pattern taking a property one allOf member declares beside another's extra keys",
        {
          type: 'object',
          allOf: [{ properties: { a: {} } }, { additionalProperties: { type: 'number' } }],
          patternProperties: { '^x': string },
          minProperties: 1,
        },
        { type: 'object', patternProperties: { '^x': { type: 'number' } }, additionalProperties: string },
        false,
      ],
      [
        'a property beside keys oneOf members declare that unevaluatedProperties closes under minProperties',
        {
          properties: { x: string },
          unevaluatedProperties: false,
          minProperties: 2,
          oneOf: [
            { properties: { a: {} }, required: ['a'] },
            { properties: { b: {} }, required: ['b'] },
          ],
        },
        { properties: { x: { type: 'number' } } },
        false,
      ],
      [
        'a property beside keys anyOf members declare that unevaluatedProperties closes under minProperties',
        {
          properties: { x: string },
          unevaluatedProperties: false,
          minProperties: 2,
          anyOf: [
            { properties: { a: {} }, required: ['a'] },
            { properties: { b: {} }, required: ['b'] },
          ],
        },
        { properties: { x: { type: 'number' } } },
        true,
      ],
      [
        'a pattern beside a property each option declares under minProperties',
        { properties: { a: string }, patternProperties: { '^x': string }, minProperties: 1 },
        { properties: { b: string }, patternProperties: { '^x': { type: 'number' } } },
        true,
      ],
      [
        'extra keys beside a property an anyOf member requires instead of minProperties',
        { properties: { a: string }, additionalProperties: string, anyOf: [{ required: ['a'] }, { minProperties: 2 }] },
        { properties: { a: string }, additionalProperties: { type: 'number' } },
        true,
      ],
      [
        'extra keys an anyOf member asks for where another asks for none',
        { additionalProperties: string, anyOf: [{ minProperties: 1 }, { maxProperties: 0 }] },
        { additionalProperties: { type: 'number' } },
        true,
      ],
      [
        'items an anyOf member asks for where another asks for none',
        {
          properties: { l: { type: 'array', items: string, anyOf: [{ minItems: 1 }, { maxItems: 0 }] } },
          required: ['l'],
        },
        { properties: { l: { type: 'array', items: { type: 'number' } } } },
        true,
      ],
      [
        'items every anyOf member asks for',
        { properties: { l: { type: 'array', items: string, anyOf: [false, { minItems: 1 }] } }, required: ['l'] },
        { properties: { l: { type: 'array', items: { type: 'number' } } } },
        false,
      ],
      [
        'a pattern taking a property the field beside it declares',
        { patternProperties: { '^x': { type: 'object', properties: { k: string } } }, required: ['xa'] },
        { patternProperties: { '^x': { type: 'object', properties: { k: { type: 'number' } } } } },
        true,
        { properties: { xa: { type: 'object' } }, additionalProperties: { type: 'object', required: ['k'] } },
      ],
      [
        'a pattern beside another pattern of the field',
        { patternProperties: { '^x': { type: 'object', properties: { k: string } } }, required: ['xa'] },
        { patternProperties: { '^x': { type: 'object', properties: { k: { type: 'number' } } } } },
        true,
        {
          patternProperties: { '^xa$': { type: 'object' } },
          additionalProperties: { type: 'object', required: ['k'] },
        },
      ],
      ...(
        [
          ['an anyOf', { anyOf: [{ properties: { a: {} } }, { properties: { b: {} } }] }],
          ['a dependencies schema', { properties: { a: {} }, dependencies: { a: { properties: { b: {} } } } }],
        ] as [string, RJSFSchema][]
      ).map(([inside, member]): [string, RJSFSchema, RJSFSchema, boolean] => [
        `a property beside keys ${inside} inside a oneOf member declares under unevaluatedProperties: false and minProperties`,
        { properties: { x: string }, unevaluatedProperties: false, minProperties: 2, oneOf: [member] },
        { properties: { x: { type: 'number' } } },
        true,
      ]),
      [
        'a property beside keys an anyOf inside another oneOf member declares under unevaluatedProperties: false',
        {
          properties: { x: string },
          unevaluatedProperties: false,
          minProperties: 2,
          oneOf: [
            { properties: { a: false, c: false }, anyOf: [{ properties: { a: {}, c: {} } }] },
            { properties: { b: {} } },
          ],
        },
        { properties: { x: { type: 'number' } } },
        false,
      ],
      [
        'a property beside keys more oneOf members than are read declare under unevaluatedProperties: false',
        {
          properties: { x: string },
          unevaluatedProperties: false,
          minProperties: 1,
          oneOf: Array.from({ length: 65 }, (_, i) => ({ properties: { [`a${i}`]: {} }, required: [`a${i}`] })),
        },
        { properties: { x: { type: 'number' } } },
        true,
      ],
      ...(['allOf', 'anyOf'] as const).map((keyword): [string, RJSFSchema, RJSFSchema, boolean] => [
        `a property beside keys a oneOf inside an ${keyword} member lets data hold one of under unevaluatedProperties: false and minProperties`,
        {
          properties: { x: string },
          unevaluatedProperties: false,
          minProperties: 2,
          [keyword]: [
            {
              oneOf: [
                { properties: { a: {} }, required: ['a'] },
                { properties: { b: {} }, required: ['b'] },
              ],
            },
          ],
        },
        { properties: { x: { type: 'number' } } },
        false,
      ]),
      [
        'a property beside keys a oneOf applied twice lets data hold one of under unevaluatedProperties: false and minProperties',
        {
          properties: { x: string },
          unevaluatedProperties: false,
          minProperties: 2,
          allOf: Array(2).fill({
            oneOf: [
              { properties: { a: {} }, required: ['a'] },
              { properties: { b: {} }, required: ['b'] },
            ],
          }),
        },
        { properties: { x: { type: 'number' } } },
        false,
      ],
      [
        'a property beside keys a oneOf written out twice lets data hold one of under unevaluatedProperties: false and minProperties',
        {
          properties: { x: string },
          unevaluatedProperties: false,
          minProperties: 2,
          allOf: [0, 1].map(() => ({
            oneOf: [
              { properties: { a: {} }, required: ['a'] },
              { properties: { b: {} }, required: ['b'] },
            ],
          })),
        },
        { properties: { x: { type: 'number' } } },
        false,
      ],
      ...(
        [
          ['an anyOf of $refs', { anyOf: named('Size', 'Y') }],
          ['a dependencies $ref', { properties: { size: {} }, dependencies: { size: named('Y')[0] } }],
        ] as [string, RJSFSchema][]
      ).map(([inside, member]): [string, RJSFSchema, RJSFSchema, boolean] => [
        `a property beside keys ${inside} inside a oneOf member declares under unevaluatedProperties: false and minProperties`,
        { properties: { x: string }, unevaluatedProperties: false, minProperties: 2, oneOf: [member] },
        { properties: { x: { type: 'number' } } },
        true,
      ]),
      [
        'a pattern beside keys more oneOf members than are read declare under minProperties',
        {
          patternProperties: { '^x': string },
          minProperties: 1,
          oneOf: Array.from({ length: 65 }, (_, i) => ({ properties: { [`a${i}`]: {} }, required: [`a${i}`] })),
        },
        { patternProperties: { '^x': { type: 'number' } } },
        true,
      ],
      [
        'items every anyOf member asks for, one a $ref to false',
        {
          properties: { l: { type: 'array', items: string, anyOf: [named('Never')[0], { minItems: 1 }] } },
          required: ['l'],
        },
        { properties: { l: { type: 'array', items: { type: 'number' } } } },
        false,
      ],
      [
        'a property every anyOf member requires, one a $ref to false',
        { properties: { k: string }, anyOf: [named('Never')[0], { required: ['k'] }] },
        { properties: { k: { type: 'number' } } },
        false,
      ],
      [
        'a pattern every anyOf member asks a key of, one a $ref to false',
        { patternProperties: { '^x': string }, anyOf: [named('Never')[0], { minProperties: 1 }] },
        { patternProperties: { '^x': { type: 'number' } }, additionalProperties: false },
        false,
      ],
      [
        "a property the other's allOf member takes with its additionalProperties under minProperties",
        {
          properties: { a: string },
          patternProperties: { '^x': string },
          additionalProperties: false,
          minProperties: 1,
        },
        { allOf: [{ additionalProperties: { type: 'number' } }], patternProperties: { '^x': { type: 'number' } } },
        false,
      ],
      ...(
        [
          ['an allOf member', { allOf: [{ properties: { a: {} } }, { additionalProperties: { type: 'number' } }] }],
          ['the other itself', { properties: { a: {} }, allOf: [{ additionalProperties: { type: 'number' } }] }],
        ] as [string, RJSFSchema][]
      ).map(([declarer, other]): [string, RJSFSchema, RJSFSchema, boolean] => [
        `a property ${declarer} declares beside an allOf member taking it with its additionalProperties under minProperties`,
        {
          properties: { a: string },
          patternProperties: { '^x': string },
          additionalProperties: false,
          minProperties: 1,
        },
        { ...other, patternProperties: { '^x': { type: 'number' } } },
        false,
      ]),
      [
        "a property both declare beside the field's allOf member taking it with its additionalProperties under minProperties",
        {
          properties: { a: {} },
          allOf: [{ additionalProperties: { type: 'number' } }],
          patternProperties: { '^x': string },
          minProperties: 1,
        },
        { properties: { a: string }, patternProperties: { '^x': { type: 'number' } }, additionalProperties: false },
        false,
      ],
      [
        'a property beside keys oneOf members declare beside a true member under unevaluatedProperties: false and minProperties',
        {
          properties: { x: string },
          unevaluatedProperties: false,
          minProperties: 2,
          oneOf: [true, { properties: { a: {} }, required: ['a'] }, { properties: { b: {} }, required: ['b'] }],
        },
        { properties: { x: { type: 'number' } } },
        false,
      ],
      ...(
        [
          ['an anyOf member', { anyOf: [{ properties: { a: { type: 'number' } } }, { properties: { b: {} } }] }],
          [
            'a then',
            { properties: { b: {} }, if: { required: ['z'] }, then: { properties: { a: { type: 'number' } } } },
          ],
        ] as [string, RJSFSchema][]
      ).map(([declarer, other]): [string, RJSFSchema, RJSFSchema, boolean] => [
        `a pattern beside a property only ${declarer} of the other declares against the extra keys under minProperties`,
        { patternProperties: { '^x': string }, additionalProperties: string, minProperties: 2 },
        { ...other, patternProperties: { '^x': { type: 'number' } } },
        true,
      ]),
      [
        'a pattern beside a property only an anyOf member of the other declares, its unevaluatedProperties taking it elsewhere, against the extra keys under minProperties',
        { patternProperties: { '^x': string }, additionalProperties: string, minProperties: 2 },
        {
          anyOf: [{ properties: { a: { type: 'number' } } }, { properties: { b: {} } }],
          unevaluatedProperties: { type: 'number' },
          patternProperties: { '^x': { type: 'number' } },
        },
        false,
      ],
      ...[false, { type: 'number' }].map((unevaluatedProperties): [string, RJSFSchema, RJSFSchema, boolean] => [
        `a pattern beside properties the other and an anyOf member of it declare, beside its unevaluatedProperties: ${JSON.stringify(unevaluatedProperties)}, against the extra keys under minProperties`,
        { patternProperties: { '^x': string }, additionalProperties: string, minProperties: 2 },
        {
          properties: { a: {}, b: {} },
          anyOf: [{ properties: { a: { type: 'number' } } }, { properties: { b: {} } }],
          patternProperties: { '^x': { type: 'number' } },
          unevaluatedProperties,
        } as RJSFSchema,
        true,
      ]),
      ...(
        [
          ['a then', { if: { required: ['z'] }, then: { properties: { a: {} } } }, false],
          ['a dependency schema', { dependencies: { z: { properties: { a: {} } } } }, false],
          [
            'an anyOf member requiring a key the field forbids',
            { anyOf: [{ properties: { a: {} }, required: ['z'] }, { properties: { b: {} } }] },
            false,
          ],
          ['an anyOf member', { anyOf: [{ properties: { a: {} } }, { properties: { b: {} } }] }, true],
          ['a dependency schema it triggers', { dependencies: { a: { properties: { a: {} } } } }, true],
          ['a then of an if every object meets', { if: {}, then: { properties: { a: {} } } }, true],
          ['a then of an if: true', { if: true, then: { properties: { a: {} } } }, true],
          ['an else', { if: { required: ['z'] }, else: { properties: { a: {} } } }, true],
        ] as [string, RJSFSchema, boolean][]
      ).map(([declarer, other, isKept]): [string, RJSFSchema, RJSFSchema, boolean] => [
        `a pattern beside a property ${declarer} of the other declares, its unevaluatedProperties taking it elsewhere, under minProperties`,
        {
          properties: { a: string },
          patternProperties: { '^x': string },
          additionalProperties: false,
          minProperties: 1,
        },
        { ...other, patternProperties: { '^x': { type: 'number' } }, unevaluatedProperties: { type: 'number' } },
        isKept,
      ]),
      [
        'a pattern beside a property a then of the other declares beside more anyOf members than are read, under minProperties',
        {
          properties: { a: string },
          patternProperties: { '^x': string },
          additionalProperties: false,
          minProperties: 1,
        },
        {
          if: { required: ['z'] },
          then: { properties: { a: {} } },
          anyOf: Array.from({ length: 65 }, () => ({})),
          patternProperties: { '^x': { type: 'number' } },
          unevaluatedProperties: { type: 'number' },
        },
        true,
      ],
    ])(
      "keeps an allOf entry's pair conflicting over %s only where data can go without",
      (_, own, other, isKept, beside) => {
        const any: RJSFSchema = { title: 'any' };
        expect(optionsOf({ ...beside, ...under.allOf([own], [other, any]) })).toHaveLength(isKept ? 2 : 1);
        const root: RJSFSchema = { definitions: { ...definitions, A: own, X: other, any }, properties: {} };
        const field = { ...beside, ...under.allOf(named('A'), named('X', 'any')) };
        expect(retrieveSchema({ validator: testValidator }, field, root).oneOf).toHaveLength(isKept ? 2 : 1);
      },
    );
    it("reads an allOf entry's pair beside a required that isn't a list", () => {
      const own = { required: true, properties: { q: string } } as unknown as RJSFSchema;
      const other: RJSFSchema = { properties: { q: { type: 'number' } } };
      expect(optionsOf(under.allOf([own], [other, { title: 'any' }]))).toHaveLength(2);
    });
    it("keeps an allOf entry's pair where two oneOfs written alike name different definitions in their own resources", () => {
      const resource = (id: string, a: RJSFSchema, b: RJSFSchema): RJSFSchema => ({
        $id: `https://example.com/${id}/root.json`,
        definitions: { M: a, N: b },
        oneOf: named('M', 'N'),
      });
      const own: RJSFSchema = {
        properties: { x: string },
        unevaluatedProperties: false,
        minProperties: 2,
        allOf: named('RA', 'RB'),
      };
      const other: RJSFSchema = { properties: { x: { type: 'number' } } };
      const any: RJSFSchema = { title: 'any' };
      const root: RJSFSchema = {
        definitions: {
          ...definitions,
          RA: resource('a', { properties: { a: {} }, required: ['a'] }, { maxProperties: 0 }),
          RB: resource('b', { maxProperties: 0 }, { properties: { c: {} }, required: ['c'] }),
          A: own,
          X: other,
          any,
        },
        properties: {},
      };
      for (const field of [under.allOf([own], [other, any]), under.allOf(named('A'), named('X', 'any'))]) {
        expect(retrieveSchema({ validator: testValidator }, field, root).oneOf).toHaveLength(2);
      }
    });
    it("reads an allOf entry's pair where a oneOf written out twice holds a member built with a cycle", () => {
      const cyclic: RJSFSchema = { properties: { a: {} }, required: ['a'] };
      cyclic.properties!.next = cyclic;
      const own: RJSFSchema = {
        properties: { x: string },
        unevaluatedProperties: false,
        minProperties: 2,
        allOf: [0, 1].map(() => ({ oneOf: structuredClone([cyclic, { properties: { b: {} }, required: ['b'] }]) })),
      };
      const field = under.allOf([own], [{ properties: { x: { type: 'number' } } }, { title: 'any' }]);
      expect(retrieveSchema({ validator: testValidator }, field, { properties: { p: field } }).oneOf).toHaveLength(2);
    });
    it.each([
      ['items', (item: RJSFSchema): RJSFSchema => ({ items: item }), ({ items }: RJSFSchema) => items],
      [
        'a tuple',
        (item: RJSFSchema): RJSFSchema => ({ items: [item] }),
        ({ items }: RJSFSchema) => (items as unknown[])[0],
      ],
      [
        'additionalItems',
        (item: RJSFSchema): RJSFSchema => ({ items: [{}], additionalItems: item }),
        ({ additionalItems }: RJSFSchema) => additionalItems,
      ],
      [
        'additionalProperties',
        (item: RJSFSchema): RJSFSchema => ({ additionalProperties: item }),
        ({ additionalProperties }: RJSFSchema) => additionalProperties,
      ],
      [
        'patternProperties',
        (item: RJSFSchema): RJSFSchema => ({ patternProperties: { '^p': item } }),
        ({ patternProperties }: RJSFSchema) => patternProperties!['^p'],
      ],
    ] as const)('keeps both definitions two options name different ones of for %s (#6212)', (_, holding, held) => {
      const context = { validator: testValidator };
      for (const key of ['then', 'allOf'] as const) {
        const field = under[key]([holding(named('X')[0])], [holding(named('Y')[0])]);
        const root: RJSFSchema = { definitions, properties: { p: field } };
        const [option] = retrieveSchema(context, field, root).oneOf as RJSFSchema[];
        const pair = retrieveSchema(context, held(option) as RJSFSchema, root);
        expect(pair).toMatchObject({ title: key === 'then' ? 'Y' : 'X', properties: { x: string, y: string } });
      }
    });
    it.each([
      ['items', (item: RJSFSchema): RJSFSchema => ({ type: 'array', items: item }), ({ items }: RJSFSchema) => items],
      [
        'additionalProperties',
        (item: RJSFSchema): RJSFSchema => ({ type: 'object', additionalProperties: item }),
        ({ additionalProperties }: RJSFSchema) => additionalProperties,
      ],
    ] as const)(
      "keeps the fields of both %s objects of an allOf entry's pair conflicting over a key data can leave out",
      (_, holding, held) => {
        const item = (type: 'string' | 'number', name: string): RJSFSchema => ({
          type: 'object',
          properties: { k: { type }, [name]: string },
        });
        const own: RJSFSchema = { properties: { l: holding(item('string', 'a')) } };
        const other: RJSFSchema = { properties: { l: holding(item('number', 'x')) } };
        const root: RJSFSchema = { definitions: { ...definitions, A: own, X: other }, properties: {} };
        const context = { validator: testValidator };
        for (const field of [under.allOf([own], [other]), under.allOf(named('A'), named('X'))]) {
          const [option] = retrieveSchema(context, field, root).oneOf as RJSFSchema[];
          const l = retrieveSchema(context, retrieveSchema(context, option, root).properties!.l as RJSFSchema, root);
          const { properties } = retrieveSchema(context, held(l) as RJSFSchema, root);
          expect(JSON.parse(JSON.stringify(properties))).toEqual({ k: string, a: string, x: string });
        }
      },
    );
    it("keeps the field's definition of a property where an allOf entry's conflicts with all of it", () => {
      const own: RJSFSchema = { properties: { p: named('Text')[0], q: string } };
      const other: RJSFSchema = { properties: { p: named('Size')[0], r: string } };
      const [option] = optionsOf(under.allOf([own], [other])) as RJSFSchema[];
      expect(option.properties).toEqual({ p: named('Text')[0], q: string, r: string });
      expect(optionsOf(under.then([own], [other]))).toEqual([other]);
      const listing = (name: string, type: 'string' | 'number'): RJSFSchema => ({
        properties: { [name]: { anyOf: [{ type }] } },
      });
      const root: RJSFSchema = {
        definitions: { ...definitions, S: listing('s', 'string'), N: listing('s', 'number') },
        properties: {},
      };
      const listed = (name: string): RJSFSchema[] => [{ properties: { p: named(name)[0] } }];
      // A then's pair is rejected, so its list replaces the field's
      for (const [key, kept] of [
        ['then', 'N'],
        ['allOf', 'S'],
      ] as const) {
        const { oneOf } = retrieveSchema({ validator: testValidator }, under[key](listed('S'), listed('N')), root);
        expect(oneOf).toHaveLength(1);
        expect((oneOf![0] as RJSFSchema).properties!.p).toMatchObject(named(kept)[0]);
      }
    });
    it("keeps the field's property where one beside an allOf entry's $ref conflicts with it", () => {
      const beside: RJSFSchema = { ...named('X')[0], properties: { a: { type: 'number' } } };
      const field = under.allOf(named('A', 'B'), [beside]);
      const root: RJSFSchema = { definitions, properties: { p: field } };
      const context = { validator: testValidator };
      const [option] = retrieveSchema(context, field, root).oneOf as RJSFSchema[];
      expect(retrieveSchema(context, option, root).properties).toEqual({ kind: { const: 'a' }, a: string, x: string });
    });
    it('keeps the $refs of a pair whose definitions conflict where a third list adds to it', () => {
      const X: RJSFSchema = { properties: { a: { type: 'number' } } };
      const beside: RJSFSchema = { ...named('X')[0], description: 'Beside' };
      const field: RJSFSchema = { oneOf: named('A'), allOf: [{ oneOf: [beside] }, { oneOf: named('Y') }] };
      const root: RJSFSchema = { definitions: { ...definitions, X }, properties: { p: field } };
      const [option] = retrieveSchema({ validator: testValidator }, field, root).oneOf as RJSFSchema[];
      expect(definitionRefs(option)).toEqual(['#/definitions/A', '#/definitions/X', '#/definitions/Y']);
    });
    it.each(['then', 'allOf'] as const)(
      'leaves out a pair whose definitions no data meets both of, under %s',
      (key) => {
        const pairs = (own: RJSFSchema[], other: RJSFSchema[]) =>
          optionsOf({ type: 'object', ...under[key](own, other) })?.map((option) => (option as RJSFSchema).$ref);
        const kept = key === 'then' ? ['A', 'B'] : ['A2', 'B2'];
        expect(pairs(named('A', 'B'), named('A2', 'B2'))).toEqual(kept.map((name) => `#/definitions/${name}`));
        expect(pairs(named('Text', 'Size'), named('Code'))).toHaveLength(1);
      },
    );
    it.each(['then', 'allOf'] as const)('leaves out a pair whose definitions the merge rejects, under %s', (key) => {
      const kind = (value: string, name: string): RJSFSchema => ({
        properties: { kind: { enum: [value] }, [name]: string },
        required: ['kind'],
      });
      const field: RJSFSchema = { type: 'object', ...under[key](named('A', 'B'), named('X', 'Y')) };
      const root: RJSFSchema = {
        definitions: { A: kind('a', 'a1'), B: kind('b', 'b1'), X: kind('a', 'a2'), Y: kind('b', 'b2') },
        properties: { p: field },
      };
      const context = { validator: testValidator };
      const options = retrieveSchema(context, field, root).oneOf as RJSFSchema[];
      expect(options.map((option) => Object.keys(retrieveSchema(context, option, root).properties!).sort())).toEqual([
        ['a1', 'a2', 'kind'],
        ['b1', 'b2', 'kind'],
      ]);
    });
    it.each([
      ['then', 'its $id', 'https://example.com/x'],
      ['then', 'a pointer', '#/definitions/X'],
      ['allOf', 'its $id', 'https://example.com/x'],
      ['allOf', 'a pointer', '#/definitions/X'],
    ] as const)(
      "resolves the $refs of a %s's definition with an $id of its own, named by %s, inside that definition",
      (key, _, ref) => {
        const X: RJSFSchema = {
          $id: 'https://example.com/x',
          title: 'X',
          properties: { a: { title: 'X a', $ref: '#/definitions/L' }, x: { $ref: '#/definitions/L' } },
          definitions: { L: { type: 'string', maxLength: 3 } },
        };
        const A: RJSFSchema = { title: 'A', properties: { kind: { const: 'a' }, a: { title: 'A a' } } };
        const field: RJSFSchema = { type: 'object', ...under[key](named('A'), [{ $ref: ref }]) };
        const root: RJSFSchema = { definitions: { ...definitions, A, X }, properties: { p: field } };
        const context = { validator: testValidator };
        const [option] = retrieveSchema(context, field, root).oneOf as RJSFSchema[];
        const { properties = {} } = retrieveSchema(context, option, root);
        expect(Object.keys(properties).sort()).toEqual(['a', 'kind', 'x']);
        expect(retrieveSchema(context, properties.a as RJSFSchema, root)).toMatchObject({ maxLength: 3 });
        expect(retrieveSchema(context, properties.x as RJSFSchema, root)).toMatchObject({ maxLength: 3 });
      },
    );
    it.each([
      ['an option', (option: RJSFSchema) => option, (option: RJSFSchema) => option],
      [
        'a property of an option',
        (option: RJSFSchema): RJSFSchema => ({ properties: { k: option } }),
        (option: RJSFSchema) => option.properties!.k as RJSFSchema,
      ],
    ])(
      'reads the $ref of %s an allOf entry with an $id of its own lists inside that entry, not from the root',
      (_, holding, held) => {
        const Entry: RJSFSchema = {
          $id: 'https://example.com/entry',
          oneOf: [holding({ $ref: '#/definitions/Inner' })],
          definitions: { Inner: { title: 'Inner', properties: { a: { title: 'Inner a' }, inner: string } } },
        };
        const field: RJSFSchema = {
          type: 'object',
          oneOf: [holding(named('A')[0])],
          allOf: [{ $ref: '#/definitions/Entry' }],
        };
        const root: RJSFSchema = { definitions: { ...definitions, Entry }, properties: { p: field } };
        const context = { validator: testValidator };
        const [option] = retrieveSchema(context, field, root).oneOf as RJSFSchema[];
        const pair = retrieveSchema(context, held(retrieveSchema(context, option, root)), root);
        expect(pair.title).toBe('A');
        expect(Object.keys(pair.properties!).sort()).toEqual(['a', 'inner', 'kind']);
      },
    );
    it('resolves a relative $ref of a property both definitions title, in an allOf entry with an $id of its own', () => {
      const Entry: RJSFSchema = {
        $id: 'https://example.com/entry',
        oneOf: named('Inner'),
        definitions: {
          Inner: { properties: { q: { title: 'Inner q', ...named('Short')[0] } } },
          Short: { type: 'string', maxLength: 3 },
        },
      };
      const A: RJSFSchema = { properties: { q: { title: 'A q' } } };
      const field: RJSFSchema = { oneOf: named('A'), allOf: named('Entry') };
      const root: RJSFSchema = { definitions: { A, Entry }, properties: { p: field } };
      const context = { validator: testValidator };
      const [option] = retrieveSchema(context, field, root).oneOf as RJSFSchema[];
      const { q } = retrieveSchema(context, option, root).properties!;
      expect(retrieveSchema(context, q as RJSFSchema, root)).toMatchObject({ type: 'string', maxLength: 3 });
    });
    it("keeps the field's property where that of an allOf entry with an $id of its own conflicts with it", () => {
      const Entry: RJSFSchema = {
        $id: 'https://example.com/entry',
        oneOf: named('Inner'),
        definitions: { Inner: { properties: { a: { type: 'number' } } } },
      };
      const field: RJSFSchema = { oneOf: named('A'), allOf: [{ $ref: '#/definitions/Entry' }, { oneOf: named('Y') }] };
      const root: RJSFSchema = { definitions: { ...definitions, Entry }, properties: { p: field } };
      const context = { validator: testValidator };
      const [option] = retrieveSchema(context, field, root).oneOf as RJSFSchema[];
      const pair = retrieveSchema(context, option, root);
      expect(Object.keys(pair.properties!).sort()).toEqual(['a', 'kind', 'y']);
      expect(pair.properties!.a).toEqual(string);
    });
    it("keeps a then's pair where an ajv $data reference gives the enum of one option", () => {
      const listing = (values: unknown, name: string): RJSFSchema =>
        ({ properties: { k: { enum: values }, [name]: string } }) as RJSFSchema;
      const field = under.then([listing(['a'], 'a')], [listing({ $data: '1/allowed' }, 'x')]);
      expect(optionsOf(field)).toHaveLength(1);
    });
    it("leaves out a then's pair naming a definition that is false, and keeps the branch's list where each does", () => {
      expect(optionsOf(under.then(named('Never', 'A'), named('X')))).toHaveLength(1);
      expect(optionsOf(under.then(named('A'), named('Never')))).toEqual(named('Never'));
    });
    it("keeps a then's list where only the merge finds its definition and the field's in conflict", () => {
      const listing = (type: 'string' | 'number'): RJSFSchema => ({ type: 'array', items: { type } });
      const root: RJSFSchema = {
        definitions: { A: listing('string'), X: listing('number') },
        properties: { p: under.then(named('A'), named('X')) },
      };
      const { oneOf } = retrieveSchema({ validator: testValidator }, root.properties!.p as RJSFSchema, root);
      expect(oneOf).toEqual(named('X'));
    });
    it("keeps the false an allOf entry's pair merges to, as for an option that is false", () => {
      expect(optionsOf(under.allOf(named('A'), named('Never')))).toEqual([false]);
      expect(optionsOf(under.allOf(named('Never'), named('X')))).toEqual([false]);
      // An inline option keeps the `$ref`, which rejects every value where it is read
      expect(optionsOf(under.allOf([definitions.A as RJSFSchema], named('Never')))).toEqual([
        { ...(definitions.A as RJSFSchema), ...named('Never')[0] },
      ]);
    });
    it('reads a chain of $refs, the keywords beside each before its definition, and a definition that is true', () => {
      const beside = { ...named('Alias')[0], title: 'Own', properties: { z: string }, required: ['z'] };
      expect(optionsOf(under.then(named('A'), [beside]))).toEqual([
        { $ref: '#/definitions/A', title: 'Own', properties: { z: string, x: string }, required: ['z', 'x'] },
      ]);
      expect(optionsOf(under.then(named('A'), named('Anything')))).toEqual(named('A'));
    });
    it("keeps the branch's list where the merge rejects each pair, and a property one option of a pair forbids", () => {
      const disjoint: RJSFSchema[] = [{ enum: [2] }];
      expect(optionsOf(under.then([{ enum: [1] }], disjoint))).toEqual(disjoint);
      expect(optionsOf(under.then([{ properties: { a: false } }], [{ properties: { a: string } }]))).toEqual([
        { properties: { a: { ...string, not: {} } } },
      ]);
    });
    it('reads two definitions each naming itself one level deep', () => {
      expect(optionsOf(under.then(named('Tree'), named('Chain')))).toEqual([
        {
          $ref: '#/definitions/Tree',
          title: 'Chain',
          properties: { next: { $ref: '#/definitions/Chain' }, link: string },
        },
      ]);
    });
    it("renders the field's definition below where two conflicting allOf definitions name themselves", () => {
      const recursive = (name: string, type: 'string' | 'number'): RJSFSchema => ({
        properties: { child: { $ref: `#/definitions/${name}` }, v: { type } },
      });
      const root: RJSFSchema = {
        definitions: { ...definitions, Y: recursive('Y', 'number'), X: recursive('X', 'string') },
      };
      const field = under.allOf(named('Y'), named('X', 'any'));
      const [pair] = retrieveSchema({ validator: testValidator }, field, root).oneOf as RJSFSchema[];
      const option = retrieveSchema({ validator: testValidator }, pair, root);
      const child = retrieveSchema({ validator: testValidator }, option.properties!.child as RJSFSchema, root);
      expect(child.properties!.v).toEqual({ type: 'number' });
      expect(definitionDisputes(pair)).toEqual([{ refs: ['#/definitions/X'], paths: [['child'], ['v']] }]);
      const [met] = retrieveSchema({ validator: testValidator }, under.allOf(named('Tree'), named('Chain', 'any')), {
        definitions,
      }).oneOf as RJSFSchema[];
      expect(definitionDisputes(met)).toEqual([]);
    });
    it("leaves the allOf entry's items entry describing a tuple's positions where only the items past it conflict", () => {
      const array = (type: 'string' | 'number'): RJSFSchema => ({
        type: 'array',
        items: [string],
        additionalItems: { type },
      });
      const root: RJSFSchema = { definitions: { ...definitions, A: array('string'), B: array('number') } };
      const [pair] = retrieveSchema({ validator: testValidator }, under.allOf(named('A'), named('B')), root)
        .oneOf as RJSFSchema[];
      expect(definitionDisputes(pair)).toEqual([{ refs: ['#/definitions/B'], paths: [['additionalItems']] }]);
    });
    it("leaves the allOf entry's items entry describing a tuple's positions where only its unevaluatedItems conflict", () => {
      const array = (ref: string): RJSFSchema => ({ type: 'array', items: [string], unevaluatedItems: { $ref: ref } });
      const root: RJSFSchema = {
        definitions: {
          ...definitions,
          A: array('#/definitions/C'),
          B: array('#/definitions/D'),
          C: string,
          D: { type: 'number' },
        },
      };
      const [pair] = retrieveSchema({ validator: testValidator }, under.allOf(named('A'), named('B')), root)
        .oneOf as RJSFSchema[];
      expect(definitionDisputes(pair)).toEqual([{ refs: ['#/definitions/B'], paths: [['additionalItems']] }]);
    });
    it.each([
      ['a property', {}],
      ['a pattern under minProperties', { patternProperties: { '^x': string }, minProperties: 1 }],
    ])('reads a declared $ref against extra keys naming themselves below a conflict over %s once', (_, conflict) => {
      const own: RJSFSchema = { ...conflict, properties: { a: { $ref: '#/definitions/Own' }, b: string } };
      const other: RJSFSchema = {
        patternProperties: { '^x': { type: 'number' } },
        properties: { b: { type: 'number' } },
        additionalProperties: { $ref: '#/definitions/Other' },
      };
      const root: RJSFSchema = { definitions: { ...definitions, Own: own, Other: other } };
      const field: RJSFSchema = { oneOf: [own], allOf: [{ oneOf: [other, { title: 'any' }] }] };
      expect(retrieveSchema({ validator: testValidator }, field, root).oneOf).toHaveLength(2);
    });
    it.each<[string, RJSFSchema]>([
      ['minProperties', { patternProperties: { '^x': { type: 'object' } }, minProperties: 1 }],
      ['required', { patternProperties: { '^x': { type: 'object' } }, required: ['x'] }],
      ['an exact pattern', { patternProperties: { '^x$': { description: 'child' } }, minProperties: 1 }],
    ])(
      'reads a declared $ref beside an inline pattern against extra keys naming themselves once under %s',
      (_, rest) => {
        const own: RJSFSchema = {
          type: 'object',
          properties: { x: { $ref: '#/definitions/Own' } },
          additionalProperties: string,
          ...rest,
        };
        const other: RJSFSchema = {
          type: 'object',
          additionalProperties: { $ref: '#/definitions/Other', type: 'object' },
        };
        const root: RJSFSchema = { definitions: { ...definitions, Own: own, Other: other } };
        const field: RJSFSchema = { type: 'object', oneOf: [own], allOf: [{ oneOf: [other, { title: 'any' }] }] };
        expect(() => retrieveSchema({ validator: testValidator }, field, root)).not.toThrow();
      },
    );
    it.each([
      ['a $ref', named('Base')[0]],
      ['an inline member', { type: 'object', properties: { a: string } }],
    ])("keeps a pair whose key %s evaluates for the other's unevaluatedProperties: false", (_, base) => {
      const root: RJSFSchema = {
        definitions: {
          ...definitions,
          Own: { type: 'object', properties: { a: string }, patternProperties: { '^x': string }, minProperties: 1 },
          Other: {
            type: 'object',
            allOf: [base as RJSFSchema],
            patternProperties: { '^x': { type: 'number' } },
            unevaluatedProperties: false,
          } as RJSFSchema,
          Base: { type: 'object', properties: { a: string } },
        },
      };
      const field: RJSFSchema = { type: 'object', ...under.allOf(named('Own'), named('Other', 'any')) };
      expect(retrieveSchema({ validator: testValidator }, field, root).oneOf).toHaveLength(2);
    });
    it("keeps a pair whose key the $ref of an if evaluates for the other's unevaluatedProperties: false", () => {
      const root: RJSFSchema = {
        definitions: {
          ...definitions,
          Own: { type: 'object', properties: { a: string }, patternProperties: { '^x': string }, minProperties: 1 },
          Other: {
            type: 'object',
            if: named('Base')[0],
            then: {},
            patternProperties: { '^x': { type: 'number' } },
            unevaluatedProperties: false,
          } as RJSFSchema,
          Base: { properties: { a: string } },
        },
      };
      const field: RJSFSchema = { type: 'object', ...under.allOf(named('Own'), named('Other', 'any')) };
      expect(retrieveSchema({ validator: testValidator }, field, root).oneOf).toHaveLength(2);
    });
    it.each<[string, RJSFSchema]>([
      ['a $ref', named('Empty')[0]],
      ['an inline member', { type: 'object' }],
    ])(
      "leaves out a pair whose key nothing evaluates for the other's unevaluatedProperties: false, beside %s",
      (_, base) => {
        const root: RJSFSchema = {
          definitions: {
            ...definitions,
            Own: { type: 'object', properties: { a: string }, patternProperties: { '^x': string }, minProperties: 1 },
            Other: {
              type: 'object',
              allOf: [base],
              patternProperties: { '^x': { type: 'number' } },
              unevaluatedProperties: false,
            } as RJSFSchema,
            Empty: { type: 'object' },
          },
        };
        const field: RJSFSchema = { type: 'object', ...under.allOf(named('Own'), named('Other', 'any')) };
        expect(retrieveSchema({ validator: testValidator }, field, root).oneOf).toHaveLength(1);
      },
    );
    it('reads inline subschemas below a conflicting allOf definition naming itself as their $ref spelling', () => {
      const inner: RJSFSchema = { type: 'object', properties: { v: string } };
      const X: RJSFSchema = {
        type: 'object',
        properties: { v: { type: 'number' }, w: string, child: { $ref: '#/definitions/X' } },
      };
      const grandchild = (C1: RJSFSchema) => {
        const root: RJSFSchema = {
          definitions: {
            ...definitions,
            C1,
            C2: inner,
            Own: { type: 'object', properties: { child: C1 } },
            Other: { type: 'object', properties: { child: { $ref: '#/definitions/X' } } },
            X,
          },
        };
        const [pair] = retrieveSchema(
          { validator: testValidator },
          under.allOf(named('Own'), named('Other', 'any')),
          root,
        ).oneOf as RJSFSchema[];
        const read = (schema: RJSFSchema) => retrieveSchema({ validator: testValidator }, schema, root);
        return read(read(read(pair).properties!.child as RJSFSchema).properties!.child as RJSFSchema);
      };
      const byRef = grandchild({ type: 'object', properties: { child: { $ref: '#/definitions/C2' } } });
      expect(byRef.properties).toMatchObject({ v: string, w: string });
      expect(grandchild({ type: 'object', properties: { child: inner } }).properties).toEqual(byRef.properties);
    });
    it('keeps both definitions of a property two options name different ones for', () => {
      const own: RJSFSchema = { properties: { p: { $ref: '#/definitions/Text' }, q: string } };
      const other: RJSFSchema = { properties: { p: { $ref: '#/definitions/Code' }, q: string } };
      expect(optionsOf(under.then([own], [other]))).toEqual([
        {
          properties: {
            p: { $ref: '#/definitions/Text', title: 'Code', type: 'string', maxLength: 3 },
            q: string,
          },
        },
      ]);
    });
    it("reads the definition a property names that a branch's own lists merged first", () => {
      const declaring = (name: string): RJSFSchema[] => [{ properties: { p: named(name)[0] } }];
      const then: RJSFSchema = { oneOf: declaring('X'), allOf: [{ oneOf: declaring('Y') }] };
      expect(optionsOf({ oneOf: declaring('Size'), if: true, then })).toMatchObject([
        { properties: { p: { $ref: '#/definitions/Size', properties: { x: string, y: string } } } },
      ]);
    });
    it('compares two definitions naming themselves under many properties without trying each order of them', () => {
      const naming = (name: string): RJSFSchema => ({
        properties: Object.fromEntries(
          Array.from({ length: 14 }, (_, at) => [`k${at}`, { $ref: `#/definitions/${name}` }]),
        ),
      });
      const field: RJSFSchema = under.then(named('L'), named('R'));
      const root: RJSFSchema = { definitions: { L: naming('L'), R: naming('R') }, properties: { p: field } };
      expect(retrieveSchema({ validator: testValidator }, field, root).oneOf).toHaveLength(1);
    });
    it('leaves the pairs below past a budget of paths where two definitions name others under many properties', () => {
      const definitions: Record<string, RJSFSchema> = { S0: string, N0: { type: 'number' } };
      for (let level = 1; level <= 8; level++) {
        for (const name of ['S', 'N']) {
          const below = (): RJSFSchema => ({ $ref: `#/definitions/${name}${level - 1}` });
          definitions[`${name}${level}`] = {
            type: 'object',
            properties: { a: below(), b: below(), c: below(), d: below() },
            additionalProperties: below(),
          };
        }
      }
      const field: RJSFSchema = under.allOf(named('S8'), named('N8'));
      const { oneOf } = retrieveSchema({ validator: testValidator }, field, { definitions });
      expect(oneOf).toHaveLength(1);
      // Each of the 5 ** 8 paths read would be merged into the option apart
      expect(JSON.stringify(oneOf).length).toBeLessThan(100_000);
    });
    it.each(Object.entries(under))(
      'keeps a pair that has to hold past the budget of paths, where its definitions agree, under %s',
      (_, beside) => {
        const wide = (name: string): RJSFSchema => ({
          type: 'object',
          properties: Object.fromEntries(Array.from({ length: 1100 }, (_, at) => [`k${at}`, named(name)[0]])),
          required: ['k1099'],
        });
        const field: RJSFSchema = beside(named('Own'), [...named('Other'), {}]);
        const root: RJSFSchema = { definitions: { ...definitions, Own: wide('Text'), Other: wide('Code') } };
        expect(retrieveSchema({ validator: testValidator }, field, root).oneOf).toHaveLength(2);
      },
    );
    it('reads every inline pair below two options sharing more than the budget of paths', () => {
      const wide = (last: RJSFSchema): RJSFSchema => {
        const fields = (leaf: RJSFSchema) =>
          Object.fromEntries(Array.from({ length: 40 }, (_, at) => [`b${at}`, at === 39 ? leaf : string]));
        return {
          type: 'object',
          properties: Object.fromEntries(
            Array.from({ length: 40 }, (_, at) => [
              `a${at}`,
              { type: 'object', properties: fields(at === 39 ? last : string) },
            ]),
          ),
        };
      };
      const field: RJSFSchema = { type: 'object', ...under.allOf([wide(string)], [wide({ type: 'number' }), {}]) };
      const [pair] = retrieveSchema({ validator: testValidator }, field, { definitions }).oneOf as RJSFSchema[];
      expect(Object.keys((pair.properties!.a39 as RJSFSchema).properties!)).toHaveLength(40);
    });
  });
  describe('the constants two lists an allOf conjoins hold (#6033)', () => {
    const retrieved = (schema: RJSFSchema, formData?: unknown) =>
      retrieveSchema({ validator: testValidator }, schema, schema, formData);
    it('leaves out a pair of different constants, and one whose enum leaves the constant out', () => {
      const conjoined = (other: RJSFSchema[]) =>
        retrieved({ oneOf: [{ const: 1 }, { const: 2 }], allOf: [{ oneOf: other }] });
      expect(conjoined([{ const: 2 }, { const: 3 }])).toEqual({ oneOf: [{ const: 2 }] });
      expect(conjoined([{ enum: [2, 3] }]).oneOf).toHaveLength(1);
    });
    it('keeps the first list, and no value, where the lists share no constant', () => {
      const oneOf: RJSFSchema[] = [{ const: { k: 'x' } }, { const: { k: 'z' } }];
      expect(retrieved({ type: 'object', allOf: [{ oneOf }, { oneOf: [{ const: { k: 'y' } }] }] })).toEqual({
        type: 'object',
        oneOf,
        not: {},
      });
    });
    it('leaves a constant out of a list two options hold, and one of three lists that only two share', () => {
      const nested = (...values: number[]): RJSFSchema => ({ oneOf: values.map((value) => ({ const: value })) });
      expect(retrieved({ oneOf: [nested(1, 2)], allOf: [{ oneOf: [nested(2, 3)] }] })).toEqual({ oneOf: [nested(2)] });
      expect(retrieved({ oneOf: [nested(1)], allOf: [{ oneOf: [nested(3)] }] })).toEqual({ oneOf: [nested(1)] });
      expect(retrieved({ allOf: [nested(1, 2), nested(2, 3), nested(1, 3)] })).toEqual({ ...nested(1, 2), not: {} });
    });
    it('takes no value for lists sharing none, without pairing every option of each', () => {
      const listed = (from: number): RJSFSchema => ({
        oneOf: Array.from({ length: 15 }, (_, at) => ({ enum: [from + at] })),
      });
      const allOf = Array.from({ length: 7 }, (_, at) => listed(at * 15));
      expect(retrieved({ allOf })).toHaveProperty('not', {});
    });
    it('takes values where the merge alone rejects each pair, over a property data can leave out', () => {
      const typed = (type: 'string' | 'number'): RJSFSchema => ({ oneOf: [{ properties: { p: { type } } }] });
      expect(retrieved({ type: 'object', allOf: [typed('string'), typed('number')] })).not.toHaveProperty('not');
    });
    it('keeps a pair whose property takes different constants unless an object has to hold the property', () => {
      const kind = (value: string, required?: string[]): RJSFSchema => ({
        properties: { kind: { const: value } },
        ...(required && { required }),
      });
      const conjoined = (type: RJSFSchema, own: RJSFSchema) =>
        retrieved({ ...type, oneOf: [own], allOf: [{ oneOf: [kind('b')] }] });
      expect(conjoined({ type: 'object' }, kind('a'))).not.toHaveProperty('not');
      expect(conjoined({}, kind('a', ['kind']))).not.toHaveProperty('not');
      expect(conjoined({ type: 'object' }, kind('a', ['kind']))).toHaveProperty('not', {});
      expect(conjoined({ type: 'object', required: ['kind'] }, kind('a'))).toHaveProperty('not', {});
    });
  });
  describe("the options a then, else or dependencies schema holding a list beside the field's own offers (#5930)", () => {
    const A: RJSFSchema = { properties: { a: { type: 'string' } } };
    const B: RJSFSchema = { properties: { b: { type: 'string' } } };
    const C: RJSFSchema = { properties: { c: { type: 'string' } } };
    const D: RJSFSchema = { properties: { d: { type: 'string' } } };
    const product = [
      { properties: { a: { type: 'string' }, c: { type: 'string' } } },
      { properties: { a: { type: 'string' }, d: { type: 'string' } } },
      { properties: { b: { type: 'string' }, c: { type: 'string' } } },
      { properties: { b: { type: 'string' }, d: { type: 'string' } } },
    ];
    const strings = (...keys: string[]): RJSFSchema => ({
      properties: Object.fromEntries(keys.map((key) => [key, { type: 'string' }])),
    });
    const retrieved = (schema: RJSFSchema, formData?: unknown, customMergeAllOf?: CustomMergeAllOf) =>
      retrieveSchema({ validator: testValidator, customMergeAllOf }, schema, schema, formData);
    // The data meets both lists, so the field offers each option of its own merged with each of the branch's, as for
    // an `allOf` entry holding the second list
    it.each<[string, RJSFSchema]>([
      ['a then', { if: true, then: { oneOf: [C, D] } }],
      ['an else', { if: false, else: { oneOf: [C, D] } }],
    ])('offers the options of the field and of %s merged', (_, branch) => {
      expect(retrieved({ type: 'object', oneOf: [A, B], ...branch }).oneOf).toEqual(product);
    });
    // `mergeSchemas()` would let the parent's branch replace the property's own list (#5953)
    it.each<[string, RJSFSchema]>([
      ["a parent's then", { if: true, then: { properties: { p: { oneOf: [C, D] } } } }],
      ["a parent's else", { if: false, else: { properties: { p: { oneOf: [C, D] } } } }],
    ])("offers the options of a property and of %s declaring the property's list merged", (_, branch) => {
      const schema: RJSFSchema = { type: 'object', properties: { p: { type: 'object', oneOf: [A, B] } }, ...branch };
      expect(retrieved(schema).properties?.p).toEqual({ type: 'object', oneOf: product });
    });
    // Pairing a list with itself would offer A×B and B×A, which no data meeting the `oneOf` once can match
    it.each<[string, RJSFSchema]>([
      [
        "a parent's then repeating the property's declaration",
        {
          properties: { p: { oneOf: [A, B] } },
          if: true,
          then: { properties: { p: { oneOf: [{ ...A }, { ...B }] } } },
        },
      ],
      [
        "the property's own then",
        { properties: { p: { oneOf: [A, B], if: true, then: { oneOf: [{ ...A }, { ...B }] } } } },
      ],
    ])('keeps the list as it is where %s repeats it', (_, schema) => {
      expect(retrieved({ type: 'object', ...schema }).properties?.p).toHaveProperty('oneOf', [A, B]);
    });
    it("offers the options of a nested property and of a parent's then declaring its list merged", () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: { q: { type: 'object', properties: { p: { oneOf: [A, B] } } } },
        if: true,
        then: { properties: { q: { properties: { p: { oneOf: [C, D] } } } } },
      };
      expect(retrieved(schema).properties?.q).toEqual({ type: 'object', properties: { p: { oneOf: product } } });
    });
    // The branch's declaration of the property sees only its own option, so it rejects `b` and every extra key (#5967)
    it("leaves a property's pair without the keys a parent's then declaring its list closes", () => {
      const open: RJSFSchema = { properties: { b: { type: 'string' } }, additionalProperties: true };
      const schema: RJSFSchema = {
        type: 'object',
        properties: { p: { type: 'object', oneOf: [open] } },
        if: true,
        then: { properties: { p: { oneOf: [C], unevaluatedProperties: false } } },
      };
      expect(retrieved(schema).properties?.p).toHaveProperty('oneOf', [{ properties: { c: { type: 'string' } } }]);
    });
    // The property's own `allOf` entry sees only its own keys, so it rejects every key of the pair
    it("leaves a property's pair without the keys its own allOf closes, beside a parent's then declaring its list", () => {
      const open: RJSFSchema = { properties: { b: { type: 'string' } }, additionalProperties: true };
      const schema: RJSFSchema = {
        type: 'object',
        properties: { p: { type: 'object', oneOf: [open], allOf: [{ unevaluatedProperties: false }] } },
        if: true,
        then: { properties: { p: { oneOf: [C] } } },
      };
      expect(retrieved(schema).properties?.p).toHaveProperty('oneOf', [{}]);
    });
    // The `allOf` entry of the branch's declaration sees only `c` and `d`, so it rejects the field's option's `a`
    it("leaves a property's pair without the keys the allOf of a parent's then declaring its list closes", () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: { p: { type: 'object', oneOf: [A, B] } },
        if: true,
        then: {
          properties: {
            p: { oneOf: [C, D], allOf: [{ properties: { c: {}, d: {} }, unevaluatedProperties: false }] },
          },
        },
      };
      expect(retrieved(schema).properties?.p).toHaveProperty('oneOf', [
        { properties: { c: { type: 'string' } } },
        { properties: { d: { type: 'string' } } },
        { properties: { c: { type: 'string' } } },
        { properties: { d: { type: 'string' } } },
      ]);
    });
    it("offers the options of an array's items and of a parent's then declaring their list merged", () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: { arr: { type: 'array', items: { type: 'object', oneOf: [A, B] } } },
        if: true,
        then: { properties: { arr: { items: { oneOf: [C, D] } } } },
      };
      expect(retrieved(schema).properties?.arr).toEqual({ type: 'array', items: { type: 'object', oneOf: product } });
    });
    // An extra key is rendered from what the merge leaves here, which has to offer the pairs its defaults are filled from
    it.each<[string, (list: RJSFSchema) => RJSFSchema]>([
      ['an additionalProperties', (list) => ({ additionalProperties: list })],
      ['an unevaluatedProperties', (list) => ({ unevaluatedProperties: list })],
      ['a pattern', (list) => ({ patternProperties: { '^k': list } })],
    ])("offers the options of %s and of a parent's then declaring its list merged", (_, holding) => {
      const schema: RJSFSchema = {
        type: 'object',
        ...holding({ type: 'object', oneOf: [A, B] }),
        if: true,
        then: holding({ oneOf: [C, D] }),
      };
      expect(retrieved(schema, { k: {} }).properties?.k).toHaveProperty('oneOf', product);
    });
    it("offers the options of a property and of a parent's dependencies schema declaring its list merged", () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: { x: { type: 'string' }, p: { type: 'object', oneOf: [A, B] } },
        dependencies: { x: { properties: { p: { oneOf: [C, D] } } } },
      };
      expect(retrieved(schema, { x: '1' }).properties?.p).toEqual({ type: 'object', oneOf: product });
    });
    // The parent's merge reads a `$ref` as written, so the key is merged from its declarations, as a property is
    it.each<[string, (list: RJSFSchema) => RJSFSchema]>([
      ['an additionalProperties', (list) => ({ additionalProperties: list })],
      ['a pattern', (list) => ({ patternProperties: { '^k': list } })],
    ])("offers the options of %s and of a parent's then declaring its list merged through $refs", (_, holding) => {
      const own: RJSFSchema = {
        $defs: { P: { type: 'object', oneOf: [A, B] }, Q: { type: 'object', oneOf: [C, D] } },
        type: 'object',
        ...holding({ $ref: '#/$defs/P' }),
        if: true,
      };
      for (const then of [holding({ $ref: '#/$defs/Q' }), holding({ oneOf: [C, D] })]) {
        const schema = { ...own, then };
        const key = retrieveProperty(testValidator, retrieved(schema, { k: {} }), 'k', schema, {});
        expect(key).toHaveProperty('oneOf', product);
        expect(Reflect.get(key, ADDITIONAL_PROPERTY_FLAG)).toBe(true);
      }
    });
    // The data picks the dependency's option, so it is merged as the dependency is, rather than replacing the list
    it("offers the options of a property and of the anyOf option of a parent's dependencies schema declaring its list merged", () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: { x: { type: 'string' }, p: { type: 'object', oneOf: [A, B] } },
        dependencies: { x: { anyOf: [{ properties: { p: { oneOf: [C, D] } } }] } },
      };
      const view = retrieved(schema, { x: '1', p: {} });
      expect(retrieveProperty(testValidator, view, 'p', schema, {})).toEqual({ type: 'object', oneOf: product });
    });
    it("meets a parent's then tuple with a property's own position by position (#6000)", () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: { p: { type: 'array', items: [{ type: 'string', minLength: 3 }, { type: 'number' }] } },
        if: true,
        then: { properties: { p: { items: [{ title: 'T' }] } } },
      };
      const p = retrieveProperty(testValidator, retrieved(schema, { p: ['x'] }), 'p', schema, ['x']);
      expect(p.items).toEqual([{ type: 'string', minLength: 3, title: 'T' }, { type: 'number' }]);
    });
    const tupleString: RJSFSchema = { type: 'string' };
    const tupleNumber: RJSFSchema = { type: 'number' };
    const titledString: RJSFSchema = { ...tupleString, title: 'T' };
    // The own tuple and its rest, then the then's, met under `items` unless `prefixItems` is named
    it.each<[string, RJSFSchema, RJSFSchema, unknown[], ('items' | 'prefixItems')?]>([
      [
        'a boolean position on either side',
        { items: [true, tupleString, false, tupleString, tupleString] },
        { items: [{ title: 'T' }, true, tupleString, false] },
        [{ title: 'T' }, tupleString],
      ],
      [
        'a position only the then declares',
        { items: [tupleString] },
        { items: [{ title: 'T' }, tupleString] },
        [titledString, tupleString],
      ],
      [
        'a true position only the field declares, which a tuple items holds as {}',
        { items: [tupleString, true] },
        { items: [{ title: 'T' }] },
        [titledString, {}],
      ],
      [
        'a true position of a prefixItems tuple, which holds it as written',
        { prefixItems: [tupleString, true] },
        { prefixItems: [{ title: 'T' }] },
        [titledString, true],
        'prefixItems',
      ],
      [
        "the then's additionalItems past its tuple",
        { items: [tupleString, tupleNumber] },
        { items: [{ title: 'T' }], additionalItems: { minimum: 5 } },
        [titledString, { ...tupleNumber, minimum: 5 }],
      ],
      [
        "the then's additionalItems: false",
        { items: [tupleString, tupleNumber] },
        { items: [{ title: 'T' }], additionalItems: false },
        [titledString],
      ],
      [
        "the field's additionalItems: false",
        { items: [tupleString], additionalItems: false },
        { items: [{ title: 'T' }, tupleNumber] },
        [titledString],
      ],
      [
        "the then's items: false past prefixItems",
        { prefixItems: [tupleString, tupleNumber] },
        { prefixItems: [{ title: 'T' }], items: false },
        [titledString],
        'prefixItems',
      ],
      [
        'a tuple items beside prefixItems, which describes no item past it',
        { prefixItems: [tupleString] },
        { prefixItems: [{ title: 'T' }, tupleNumber], items: [tupleString] },
        [titledString, tupleNumber],
        'prefixItems',
      ],
      [
        "the then's unevaluatedItems past its tuple",
        { prefixItems: [tupleString, tupleNumber] },
        { prefixItems: [{ title: 'T' }], unevaluatedItems: { minimum: 5 } },
        [titledString, { ...tupleNumber, minimum: 5 }],
        'prefixItems',
      ],
      [
        "the field's unevaluatedItems, which leaves the positions the then's tuple evaluates to it",
        { prefixItems: [tupleString], unevaluatedItems: tupleNumber },
        { prefixItems: [{ title: 'T' }, { title: 'U' }] },
        [titledString, { title: 'U' }],
        'prefixItems',
      ],
    ])(
      "meets a then's tuple with the field's own position by position, through %s",
      (_, own, then, expected, keyword = 'items') => {
        expect(Reflect.get(retrieved({ type: 'array', ...own, if: true, then }, []), keyword)).toEqual(expected);
      },
    );
    // A parent's then declares the property in a schema of its own, whose tuple the property's unevaluatedItems doesn't see
    it.each<[string, RJSFSchema | false, unknown[]]>([
      ['a schema', tupleNumber, [titledString, { ...tupleNumber, title: 'U' }]],
      ['false', false, [titledString]],
    ])(
      "meets a parent's then tuple with a property's own unevaluatedItems holding %s past its tuple",
      (_, rest, expected) => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { p: { type: 'array', prefixItems: [tupleString], unevaluatedItems: rest } },
          if: true,
          then: { properties: { p: { prefixItems: [{ title: 'T' }, { title: 'U' }] } } },
        };
        const p = retrieveProperty(testValidator, retrieved(schema, { p: [] }), 'p', schema, []);
        expect(p.prefixItems).toEqual(expected);
      },
    );
    it("ends a property's own tuple at a parent's then tuple closed by unevaluatedItems: false", () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: { p: { type: 'array', prefixItems: [tupleString, tupleNumber] } },
        if: true,
        then: { properties: { p: { prefixItems: [{ title: 'T' }], unevaluatedItems: false } } },
      };
      const p = retrieveProperty(testValidator, retrieved(schema, { p: [] }), 'p', schema, []);
      expect(p.prefixItems).toEqual([titledString]);
    });
    it("retrieves a position a parent's then adds past a property's own tuple from its own unevaluatedItems", () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: { p: { type: 'array', prefixItems: [tupleString], unevaluatedItems: tupleNumber } },
        if: true,
        then: { properties: { p: { prefixItems: [{ title: 'T' }, { title: 'U' }] } } },
      };
      const p = retrieveProperty(testValidator, retrieved(schema, { p: ['', 1] }), 'p', schema, ['', 1]);
      const position = schemaOf((p.prefixItems as unknown[])[1]);
      expect(retrieveSchema({ validator: testValidator }, position, schema, 1)).toEqual({ ...tupleNumber, title: 'U' });
    });
    it.each([
      ['additionalItems', 'items'],
      ['items', 'prefixItems'],
    ])("keeps the field's %s: false past a %s tuple a then extends and allows more past", (restKey, keyword) => {
      const schema: RJSFSchema = {
        type: 'array',
        [keyword]: [tupleString],
        [restKey]: false,
        if: true,
        then: { [keyword]: [{ title: 'T' }, tupleNumber], [restKey]: { minimum: 5 } },
      };
      expect(retrieved(schema, [])).toMatchObject({ [keyword]: [titledString], [restKey]: false });
    });
    it.each([
      ['additionalItems', 'items'],
      ['items', 'prefixItems'],
    ])('closes with %s: false a met %s tuple it ends at its first false position (#6022)', (restKey, keyword) => {
      const schema: RJSFSchema = {
        type: 'array',
        [keyword]: [tupleString, tupleString, tupleString],
        if: true,
        then: { [keyword]: [true, false, { title: 'T' }], [restKey]: tupleNumber },
      };
      const met = retrieved(schema, ['x', 'y']);
      expect(met).toMatchObject({ [keyword]: [tupleString], [restKey]: false });
      expect(isTupleSchema(met)).toBe(true);
    });
    it('keeps a met items tuple holding a true position a tuple the form renders by position', () => {
      const schema: RJSFSchema = {
        type: 'array',
        items: [tupleString],
        if: true,
        then: { items: [{ title: 'T' }, true] },
      };
      const met = retrieved(schema, ['x', 1]);
      expect(met.items).toEqual([titledString, {}]);
      expect(isTupleSchema(met)).toBe(true);
    });
    it.each(['items', 'prefixItems'])(
      'allows no item where a met %s tuple is false at its first position',
      (keyword) => {
        const schema: RJSFSchema = {
          type: 'array',
          [keyword]: [tupleString, tupleString],
          if: true,
          then: { [keyword]: [false] },
        };
        const met = retrieved(schema, []);
        expect(met.items).toBe(false);
        expect(met).not.toHaveProperty('prefixItems');
        expect(met).not.toHaveProperty('additionalItems');
      },
    );
    // The own rest, the then's, and the rest they meet in, under both tuple keywords (#6023)
    it.each<[string, RJSFSchema | boolean, RJSFSchema | boolean, RJSFSchema | boolean]>([
      ["keeps the field's schema where the then's is true", { minimum: 5 }, true, { minimum: 5 }],
      ["takes the then's schema where the field's is true", true, { minimum: 5 }, { minimum: 5 }],
      ["keeps the field's false where the then's is a schema", false, { minimum: 5 }, false],
      ["takes the then's false where the field's is a schema", { minimum: 5 }, false, false],
      ['keeps false where the other is true', true, false, false],
    ])('%s for the items past a tuple both declare', (_, ownRest, thenRest, expected) => {
      for (const [keyword, restKey] of [
        ['items', 'additionalItems'],
        ['prefixItems', 'items'],
      ]) {
        const schema: RJSFSchema = {
          type: 'array',
          [keyword]: [tupleString],
          [restKey]: ownRest,
          if: true,
          then: { [keyword]: [{ title: 'T' }], [restKey]: thenRest },
        };
        expect(Reflect.get(retrieved(schema, ['x']), restKey)).toEqual(expected);
      }
    });
    it.each([
      ['additionalItems', 'items'],
      ['items', 'prefixItems'],
    ])("keeps the field's %s: false past its %s tuple where a then declares no tuple (#6023)", (restKey, keyword) => {
      const schema: RJSFSchema = {
        type: 'array',
        [keyword]: [tupleString],
        [restKey]: false,
        if: true,
        then: { [restKey]: { minimum: 5 } },
      };
      expect(retrieved(schema, ['x'])).toMatchObject({ [keyword]: [tupleString], [restKey]: false });
    });
    it.each([
      ['additionalItems', 'items'],
      ['items', 'prefixItems'],
    ])(
      "keeps the field's %s schema past its %s tuple where a then declaring no tuple declares true",
      (restKey, keyword) => {
        const schema: RJSFSchema = {
          type: 'array',
          [keyword]: [tupleString],
          [restKey]: tupleNumber,
          if: true,
          then: { [restKey]: true },
        };
        expect(retrieved(schema, ['x'])).toMatchObject({ [keyword]: [tupleString], [restKey]: tupleNumber });
      },
    );
    it("keeps a parent's then from opening the rest of a property's closed tuple (#6023)", () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: { p: { type: 'array', items: [tupleString], additionalItems: false } },
        if: true,
        then: { properties: { p: { additionalItems: { minimum: 5 } } } },
      };
      const p = retrieveProperty(testValidator, retrieved(schema, { p: ['x'] }), 'p', schema, ['x']);
      expect(p).toMatchObject({ items: [tupleString], additionalItems: false });
    });
    it.each<[string, RJSFSchema | boolean, RJSFSchema | boolean, RJSFSchema | boolean]>([
      [
        "keeps a property's unevaluatedItems: false where a parent's then declares a schema",
        false,
        { minimum: 5 },
        false,
      ],
      [
        "keeps a property's unevaluatedItems schema where a parent's then declares true",
        { minimum: 5 },
        true,
        { minimum: 5 },
      ],
    ])('%s', (_, ownRest, thenRest, expected) => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: { p: { type: 'array', prefixItems: [tupleString], unevaluatedItems: ownRest } },
        if: true,
        then: { properties: { p: { unevaluatedItems: thenRest } } },
      };
      const p = retrieveProperty(testValidator, retrieved(schema, { p: ['x'] }), 'p', schema, ['x']);
      expect(p.unevaluatedItems).toEqual(expected);
    });
    it('lets a then on the field itself replace its unevaluatedItems, which sees what the then evaluates', () => {
      const schema: RJSFSchema = {
        type: 'array',
        prefixItems: [tupleString],
        unevaluatedItems: false,
        if: true,
        then: { unevaluatedItems: { minimum: 5 } },
      };
      expect(retrieved(schema, ['x']).unevaluatedItems).toEqual({ minimum: 5 });
    });
    it("keeps a single items schema where a then's items is true (#6023)", () => {
      const schema: RJSFSchema = { type: 'array', items: tupleString, if: true, then: { items: true } };
      expect(retrieved(schema, ['x']).items).toEqual(tupleString);
    });
    it("keeps a tuple items where a then's items is true", () => {
      const schema: RJSFSchema = { type: 'array', items: [tupleString], if: true, then: { items: true } };
      expect(retrieved(schema, ['x']).items).toEqual([tupleString]);
    });
    // The item field is retrieved from the seeds of its position, so the rest that fills it seeds it as it fills it
    it.each<[string, 'items' | 'prefixItems', 'additionalItems' | 'items', RJSFSchema, RJSFSchema, RJSFSchema]>([
      [
        "the then's",
        'items',
        'additionalItems',
        { items: [tupleString, { ...tupleString, title: 'First' }] },
        { items: [{}], additionalItems: { enum: ['S', 'M'] } },
        { ...tupleString, title: 'First', enum: ['S', 'M'] },
      ],
      [
        "the then's",
        'prefixItems',
        'items',
        { prefixItems: [tupleString, { ...tupleString, title: 'First' }] },
        { prefixItems: [{}], items: { enum: ['S', 'M'] } },
        { ...tupleString, title: 'First', enum: ['S', 'M'] },
      ],
      [
        "the field's",
        'items',
        'additionalItems',
        { items: [tupleString], additionalItems: tupleNumber },
        { items: [{}, { title: 'Width' }] },
        { ...tupleNumber, title: 'Width' },
      ],
      [
        "the field's",
        'prefixItems',
        'items',
        { prefixItems: [tupleString], items: tupleNumber },
        { prefixItems: [{}, { title: 'Width' }] },
        { ...tupleNumber, title: 'Width' },
      ],
    ])(
      'retrieves the item at a position %s %s tuple leaves to its %s from that rest',
      (_, keyword, __, own, then, expected) => {
        const schema: RJSFSchema = { type: 'array', ...own, if: true, then };
        const position = schemaOf((Reflect.get(retrieved(schema, ['', 'M']), keyword) as unknown[])[1]);
        expect(position).toEqual(expected);
        expect(retrieveSchema({ validator: testValidator }, position, schema, 'M')).toEqual(expected);
      },
    );
    it("retrieves the item at a position an allOf entry's tuple leaves to its additionalItems from that rest", () => {
      const schema: RJSFSchema = {
        type: 'array',
        items: [tupleString, { ...tupleString, title: 'First' }],
        allOf: [{ items: [{}], additionalItems: { enum: ['S', 'M'] } }],
      };
      const position = schemaOf((retrieved(schema, ['', 'M']).items as unknown[])[1]);
      expect(retrieveSchema({ validator: testValidator }, position, schema, 'M')).toEqual({
        ...tupleString,
        title: 'First',
        enum: ['S', 'M'],
      });
    });
    it.each<[string, RJSFSchema | boolean, RJSFSchema]>([
      ['schema', { maxLength: 3 }, { ...tupleString, maxLength: 3 }],
      ['true', true, tupleString],
    ])(
      "meets a then's additionalItems %s past its tuple with the field's single items, whose false beside no tuple describes no item (#6020)",
      (_, rest, expected) => {
        const schema: RJSFSchema = {
          type: 'array',
          items: tupleString,
          additionalItems: false,
          if: true,
          then: { items: [{ title: 'A' }, { title: 'B' }], additionalItems: rest },
        };
        expect(retrieved(schema, ['x'])).toMatchObject({
          items: [
            { ...tupleString, title: 'A' },
            { ...tupleString, title: 'B' },
          ],
          additionalItems: expected,
        });
      },
    );
    it("keeps the field's additionalItems past its tuple where a then's false sits beside an items that is no tuple", () => {
      const schema: RJSFSchema = {
        type: 'array',
        items: [tupleString],
        additionalItems: tupleNumber,
        if: true,
        then: { items: true, additionalItems: false },
      };
      expect(retrieved(schema, ['x'])).toMatchObject({ items: [tupleString], additionalItems: tupleNumber });
    });
    it.each<[string, RJSFSchema, RJSFSchema]>([
      [
        "a then's false beside an items that is no tuple",
        { items: [tupleString], if: true, then: { items: true, additionalItems: false } },
        { items: [tupleString] },
      ],
      [
        "a then's false beside no items",
        { items: [tupleString], if: true, then: { additionalItems: false } },
        { items: [tupleString] },
      ],
    ])('leaves out an additionalItems only one side declares where it is %s', (_, declared, expected) => {
      const met = retrieved({ type: 'array', ...declared }, ['x']);
      expect(met).toMatchObject(expected);
      expect(met).not.toHaveProperty('additionalItems');
    });
    it("keeps the field's additionalItems past its tuple where a then's false sits beside no items", () => {
      const schema: RJSFSchema = {
        type: 'array',
        items: [tupleString],
        additionalItems: tupleNumber,
        if: true,
        then: { additionalItems: false },
      };
      expect(retrieved(schema, ['x']).additionalItems).toEqual(tupleNumber);
    });
    it("keeps a property's additionalItems past its tuple where a parent's then's false sits beside no items", () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: { p: { type: 'array', items: [tupleString], additionalItems: tupleNumber } },
        if: true,
        then: { properties: { p: { additionalItems: false } } },
      };
      const p = retrieveProperty(testValidator, retrieved(schema, { p: ['x'] }), 'p', schema, ['x']);
      expect(p).toMatchObject({ items: [tupleString], additionalItems: tupleNumber });
    });
    it("keeps a field's single items past a then's tuple, where its own false beside no tuple describes no item (#6020)", () => {
      const schema: RJSFSchema = {
        type: 'array',
        items: tupleString,
        additionalItems: false,
        if: true,
        then: { items: [{}] },
      };
      expect(retrieved(schema, ['x'])).toMatchObject({ items: [tupleString], additionalItems: tupleString });
    });
    it("meets a then's additionalItems schema with the field's single items, whose own beside no tuple describes no item (#6020)", () => {
      const schema: RJSFSchema = {
        type: 'array',
        items: tupleString,
        additionalItems: { minimum: 5 },
        if: true,
        then: { items: [{ title: 'A' }], additionalItems: { maximum: 9 } },
      };
      expect(retrieved(schema, ['x']).additionalItems).toEqual({ ...tupleString, maximum: 9 });
    });
    it("keeps a field's single items past a then's tuple whose additionalItems is true (#6020)", () => {
      const schema: RJSFSchema = {
        type: 'array',
        items: tupleString,
        additionalItems: { minimum: 5 },
        if: true,
        then: { items: [{ title: 'A' }, { title: 'B' }], additionalItems: true },
      };
      expect(retrieved(schema, ['x']).additionalItems).toEqual(tupleString);
    });
    // A custom merge leaves the lists unpaired, while a tuple's positions are met all the same
    it("meets a then's tuple with the field's own position by position under a customMergeAllOf", () => {
      const schema: RJSFSchema = {
        type: 'array',
        items: [{ type: 'string', oneOf: [A, B] }],
        if: true,
        then: { items: [{ title: 'T', oneOf: [C, D] }] },
      };
      expect(retrieved(schema, [], (merged) => merged).items).toEqual([{ type: 'string', title: 'T', oneOf: [C, D] }]);
    });
    it.each(['items', 'prefixItems'])(
      "offers the options of a %s position's list and of a then's list for it merged (#6000, #5976)",
      (keyword) => {
        const schema: RJSFSchema = {
          type: 'array',
          [keyword]: [{ type: 'object', oneOf: [A, B] }],
          if: true,
          then: { [keyword]: [{ oneOf: [C, D] }] },
        };
        expect(Reflect.get(retrieved(schema, [{}]), keyword)).toEqual([{ type: 'object', oneOf: product }]);
      },
    );
    it.each<[string, string, (tuple: RJSFSchema[]) => RJSFSchema]>([
      ['a tuple', 'additionalItems', (items) => ({ items })],
      ['a tuple', 'unevaluatedItems', (items) => ({ items })],
      ['a prefixItems tuple', 'unevaluatedItems', (prefixItems) => ({ prefixItems })],
    ])("offers the options of %s's %s and of a then declaring their list merged", (_, rest, tuple) => {
      const own: RJSFSchema = { type: 'object', oneOf: [A, B] };
      const schema: RJSFSchema = {
        type: 'array',
        ...tuple([own]),
        [rest]: own,
        if: true,
        then: { [rest]: { oneOf: [C, D] } },
      };
      expect(retrieved(schema, [{}, {}])).toHaveProperty(rest, { type: 'object', oneOf: product });
    });
    it("merges a branch's list with a discriminated field's own where two pairs pin its discriminator alike (#5979)", () => {
      const kind = (value: string, option: RJSFSchema): RJSFSchema => ({
        ...option,
        properties: { kind: { const: value }, ...option.properties },
      });
      const schema: RJSFSchema = {
        type: 'object',
        discriminator: { propertyName: 'kind' },
        oneOf: [kind('a', A), kind('b', B)],
        if: true,
        then: { oneOf: [C, D] },
      };
      const pairs = [
        kind('a', strings('a', 'c')),
        kind('a', strings('a', 'd')),
        kind('b', strings('b', 'c')),
        kind('b', strings('b', 'd')),
      ];
      expect(retrieved(schema).oneOf).toEqual(pairs);
      const { if: _if, then: _then, ...p } = schema;
      const parent: RJSFSchema = {
        type: 'object',
        properties: { p },
        if: true,
        then: { properties: { p: { oneOf: [C, D] } } },
      };
      expect(retrieved(parent).properties?.p).toEqual({ ...p, oneOf: pairs });
      // A pair whose options pin the discriminator to different values is dropped
      const pinned = { ...schema, then: { oneOf: [kind('a', C), kind('b', D)] } };
      expect(retrieved(pinned).oneOf).toEqual([kind('a', strings('a', 'c')), kind('b', strings('b', 'd'))]);
    });
    // A list beside `dependencies` is read as the validator reads it, so the option the data matches is merged in
    it("offers a dependencies schema's list in place of the field's own, which the data chose an option of", () => {
      const schema: RJSFSchema = {
        type: 'object',
        anyOf: [A, B],
        dependencies: { k: { if: true, then: { anyOf: [C, D] } } },
      };
      const { properties, anyOf } = retrieved(schema, { k: 1 });
      expect(properties).toEqual(A.properties);
      expect(anyOf).toEqual([C, D]);
    });
    // A `then` holding `dependencies` reads its own list as the validator reads it, so the option the data matches is
    // merged in, rather than merged with each of the field's
    it("merges in the option of a then's list the data chose, rather than merging the list with the field's own", () => {
      const schema: RJSFSchema = {
        type: 'object',
        oneOf: [A, B],
        if: true,
        then: { oneOf: [C, D], dependencies: { k: ['k'] } },
      };
      const view = retrieved(schema, { k: 1 });
      expect(view.properties).toEqual(C.properties);
      expect(view.oneOf).toBeUndefined();
    });
    // A `dependencies` entry's `oneOf` whose options declare no key of the data is read as the validator reads it: the
    // option the data matches is merged in, and the list dropped before the entry merges into the field, so it never
    // meets the field's own list as a list to merge each option with
    it.each<[string, RJSFSchema, RJSFSchema['properties']]>([
      [
        "beside a list of the field's own, which the data also chose from",
        { oneOf: [A, B] },
        { ...B.properties, ...D.properties },
      ],
      [
        'on a field offering no list of its own',
        { properties: { k: { type: 'number' } } },
        { k: { type: 'number' }, ...D.properties },
      ],
    ])("merges in the option the data matches of a dependencies entry's unkeyed oneOf %s", (_, field, properties) => {
      testValidator.setReturnValues({ isValid: (schema, data, root) => check(schema, data, root) });
      const schema: RJSFSchema = { type: 'object', ...field, dependencies: { k: { oneOf: [C, D] } } };
      const view = retrieved(schema, { k: 1, b: 'x', d: 'x' });
      expect(view.properties).toEqual(properties);
      expect(view.oneOf).toBeUndefined();
    });
    it("leaves the branch's list in place of the field's under a customMergeAllOf, which reads its first entry as winning", () => {
      const customMergeAllOf = vi.fn((schema: RJSFSchema) => shallowAllOfMerge(schema) as RJSFSchema);
      expect(
        retrieved({ type: 'object', oneOf: [A, B], if: true, then: { oneOf: [C, D] } }, undefined, customMergeAllOf)
          .oneOf,
      ).toEqual([C, D]);
      expect(customMergeAllOf).not.toHaveBeenCalled();
    });
    // A `dependencies` entry's `oneOf` whose options declare the key is a dynamic dependency: the one option whose
    // `properties[k]` the data satisfies is merged in, less that property
    describe("a dependencies entry's keyed oneOf", () => {
      beforeEach(() => {
        testValidator.setReturnValues({ isValid: (schema, data, root) => check(schema, data, root) });
      });
      const keyed = (one: RJSFSchema): RJSFSchema => ({
        oneOf: [
          { ...one, properties: { k: { const: 1 }, ...one.properties } },
          { properties: { k: { const: 2 }, ...D.properties } },
        ],
      });
      it.each<[number, RJSFSchema['properties']]>([
        [1, { ...B.properties, ...C.properties }],
        [2, { ...B.properties, ...D.properties }],
      ])(
        "merges in the option k: %i names beside the option of the field's own list the data chose",
        (k, properties) => {
          const schema: RJSFSchema = { type: 'object', oneOf: [A, B], dependencies: { k: keyed(C) } };
          const view = retrieved(schema, { k, b: 'x' });
          expect(view.properties).toEqual(properties);
          expect(view.oneOf).toBeUndefined();
        },
      );
      // The field's own list is one the data chose an option of, B, so the option's list is offered as it stands rather
      // than merged with the field's, which would offer A's options again
      it("offers the list of the option it names in place of the field's own, which the data chose an option of", () => {
        const schema: RJSFSchema = { type: 'object', oneOf: [A, B], dependencies: { k: keyed({ oneOf: [C, D] }) } };
        const view = retrieved(schema, { k: 1, b: 'x' });
        expect(view.properties).toEqual(B.properties);
        expect(view.oneOf).toEqual([C, D]);
      });
      it('offers the list of the option it names on a field offering no list of its own', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { k: { type: 'number' } },
          dependencies: { k: keyed({ oneOf: [C, D] }) },
        };
        expect(retrieved(schema, { k: 1 }).oneOf).toEqual([C, D]);
      });
    });
    // The data meets both options of a pair, so a pair no data meets is left out, and the branch's annotations win,
    // so a `then` narrows or relabels the field's options as it does a field offering none
    it.each<[string, RJSFSchema[], RJSFSchema[], RJSFSchema[]]>([
      [
        'relabels',
        [
          { const: 'a', title: 'A' },
          { const: 'b', title: 'B' },
        ],
        [{ const: 'a', title: 'Only A' }],
        [{ const: 'a', title: 'Only A' }],
      ],
      ['narrows', [{ const: 'a' }, { const: 'b' }], [{ const: 'c' }], [{ const: 'c' }]],
      ['retypes', [{ type: 'string' }], [{ type: 'number' }], [{ type: 'number' }]],
    ])("%s the field's options with the branch's, whose annotations win each pair", (_, own, then, expected) => {
      expect(retrieved({ oneOf: own, if: true, then: { oneOf: then } }).oneOf).toEqual(expected);
    });
    it.each<[string, RJSFSchema, RJSFSchema]>([
      ["the field's const", { const: 'a' }, { enum: ['b'] }],
      ["the branch's const", { enum: ['b'] }, { const: 'a' }],
    ])("leaves out a pair whose other option's enum leaves out %s, which no data meets", (_, one, other) => {
      const any: RJSFSchema = { title: 'Any' };
      expect(retrieved({ oneOf: [one, any], if: true, then: { oneOf: [other] } }).oneOf).toEqual([
        { ...any, ...other },
      ]);
    });
    const size = (title: string, value: number): RJSFSchema => ({ title, properties: { s: { default: value } } });
    // A field option whose echoes the others took is left out, as a branch narrowing the list leaves it out
    it.each<[string, RJSFSchema[], RJSFSchema[]]>([
      ['one option', [size('M', 5)], [size('M', 5)]],
      ['fewer options', [size('S2', 1), size('L2', 3)], [size('S2', 1), size('L2', 3)]],
      ['option equal to one of the field’s', [size('Large', 10)], [size('Large', 10)]],
    ])(
      "offers each pair the branch's %s relabelling field options differing only in their annotations makes once",
      (_, branch, expected) => {
        expect(
          retrieved({
            type: 'object',
            anyOf: [size('Small', 1), size('Medium', 2), size('Large', 10)],
            if: true,
            then: { anyOf: branch },
          }).anyOf,
        ).toEqual(expected);
      },
    );
    it("pairs each field option with the branch's repeat of it, where the repeat writes its required in another order", () => {
      const sized = (title: string, value: number, required: string[]): RJSFSchema => ({
        ...size(title, value),
        required,
      });
      expect(
        retrieved({
          type: 'object',
          anyOf: [sized('Small', 1, ['a', 'b']), sized('Large', 10, ['a', 'b'])],
          if: true,
          then: { anyOf: [sized('Large', 10, ['b', 'a']), sized('Small', 1, ['b', 'a'])] },
        }).anyOf?.map((option) => (option as RJSFSchema).title),
      ).toEqual(['Small', 'Large']);
    });
    it("offers the branch's option alone where it narrows options differing only in their titles to one of them", () => {
      const email: RJSFSchema = { title: 'Email', type: 'string' };
      expect(
        retrieved({ anyOf: [{ title: 'Phone', type: 'string' }, email], if: true, then: { anyOf: [email] } }).anyOf,
      ).toEqual([email]);
    });
    // Each option built from the field's option shares the echo it takes, so each pairs with each relabelled option
    it.each<[string, RJSFSchema, RJSFSchema[]]>([
      [
        'the field’s list merged with an allOf entry’s',
        {
          anyOf: [size('Small', 1), size('Large', 10)],
          allOf: [{ anyOf: [C, D] }],
          if: true,
          then: { anyOf: [size('Small', 2), size('Large', 20)] },
        },
        [
          { ...size('Small', 2), properties: { ...C.properties, s: { default: 2 } } },
          { ...size('Small', 2), properties: { ...D.properties, s: { default: 2 } } },
          { ...size('Large', 20), properties: { ...C.properties, s: { default: 20 } } },
          { ...size('Large', 20), properties: { ...D.properties, s: { default: 20 } } },
        ],
      ],
      [
        'two allOf entries',
        {
          anyOf: [{ title: 'Any', properties: { s: {} } }],
          allOf: [{ anyOf: [C, D] }, { anyOf: [size('Small', 1), size('Large', 10)] }],
        },
        [
          { title: 'Any', properties: { ...C.properties, s: { default: 1 } } },
          { title: 'Any', properties: { ...C.properties, s: { default: 10 } } },
          { title: 'Any', properties: { ...D.properties, s: { default: 1 } } },
          { title: 'Any', properties: { ...D.properties, s: { default: 10 } } },
        ],
      ],
    ])('pairs each option built from %s with each option relabelling it', (_, schema, expected) => {
      expect(retrieved({ type: 'object', ...schema }).anyOf).toEqual(expected);
    });
    it("pairs each option a property's list merged with an allOf entry's builds with each option a parent's then relabels", () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: { p: { type: 'object', anyOf: [size('Small', 1), size('Large', 10)], allOf: [{ anyOf: [C, D] }] } },
        if: true,
        then: { properties: { p: { anyOf: [size('Small', 2), size('Large', 20)] } } },
      };
      const options = retrieveProperty(testValidator, retrieved(schema, { p: {} }), 'p', schema, {}).anyOf;
      expect(
        options?.map((option) => [(option as RJSFSchema).title, Object.keys((option as RJSFSchema).properties ?? {})]),
      ).toEqual([
        ['Small', ['s', 'c']],
        ['Small', ['s', 'd']],
        ['Large', ['s', 'c']],
        ['Large', ['s', 'd']],
      ]);
    });
    describe('options a list matches against those built from earlier lists (#5977 review 5)', () => {
      const req = (key: string): RJSFSchema => ({ title: key.toUpperCase(), ...strings(key), required: [key] });
      const [rA, rB, rC, rD] = ['a', 'b', 'c', 'd'].map(req);
      const w = (title: string, value?: number): RJSFSchema => ({
        title,
        properties: { w: value === undefined ? { type: 'number' } : { type: 'number', default: value } },
      });
      const parsed = (schema: RJSFSchema) => JSON.parse(JSON.stringify(schema)) as RJSFSchema;
      // Each option as `title:keys=default`, the parts a pick of it shows and fills
      const read = (options: unknown) =>
        (options as RJSFSchema[]).map(({ title, properties = {} }) => {
          const value = (properties.w as RJSFSchema | undefined)?.default;
          return `${title}:${Object.keys(properties).sort().join('')}${value === undefined ? '' : `=${JSON.stringify(value)}`}`;
        });
      const property = (schema: RJSFSchema) =>
        retrieveProperty(testValidator, retrieved(schema, { p: {} }), 'p', schema, {});
      // An option none of whose echoes another took alone stays, so no data loses the option it needs
      it("keeps an anyOf option a later list's option echoes through another of its written options", () => {
        const B2 = { ...rB, title: 'B2' };
        expect(
          read(
            retrieved({
              type: 'object',
              anyOf: [rA, rB],
              allOf: [{ anyOf: [rA, rC] }, { anyOf: [B2] }, { anyOf: [B2] }],
            }).anyOf,
          ),
        ).toEqual(['A:ab', 'B:bc']);
      });
      it.each<[string, RJSFSchema[], string[], (string | undefined)[]]>([
        [
          'reorders',
          [rC, w('L2', 200), w('S2', 20)],
          ['C:c', 'Small:w=20', 'Large:w=200'],
          [undefined, 'Small', 'Large'],
        ],
        ['narrows', [rC, w('L2', 200)], ['C:c', 'Large:w=200'], [undefined, 'Large']],
        [
          'repeats',
          [rC, w('S2', 20), w('L2', 200)],
          ['C:c', 'Small:w=20', 'Large:w=200'],
          [undefined, 'Small', 'Large'],
        ],
      ])('matches a third list that %s the second to the options it repeats exactly', (_, third, expected, titles) => {
        const schema = parsed({
          type: 'object',
          properties: {
            p: {
              type: 'object',
              anyOf: [rC, w('Small'), w('Large')],
              allOf: [{ anyOf: [rC, w('S2', 20), w('L2', 200)] }, { anyOf: third }],
            },
          },
        });
        const view = property(schema);
        expect(read(view.anyOf)).toEqual(expected);
        expect(renderedOptionTitles(undefined, view, schema, englishStringTranslator)).toEqual(titles);
      });
      it('matches a list two allOf entries repeat to the options the first built', () => {
        const sizes = [w('Small', 10), w('Large', 100)];
        const p: RJSFSchema = { type: 'object', anyOf: [w('Any')], allOf: [{ anyOf: sizes }, { anyOf: sizes }] };
        const schema = parsed({ type: 'object', properties: { p } });
        const view = property(schema);
        expect(read(view.anyOf)).toEqual(['Any:w=10', 'Any:w=100']);
        expect(renderedOptionTitles(undefined, view, schema, englishStringTranslator)).toEqual(['Small', 'Large']);
      });
      // Each option the earlier merge built comes down to its own pair of written options
      const X: RJSFSchema = { type: 'object', anyOf: [w('Small', 10), w('Large', 100)], allOf: [{ anyOf: [rC, rD] }] };
      it.each<[string, RJSFSchema]>([
        [
          'an allOf entry',
          { properties: { p: { allOf: [{ $ref: '#/definitions/X' }, { $ref: '#/definitions/Y' }] } } },
        ],
        ["a parent's then", { properties: { p: X }, if: true, then: { properties: { p: X } } }],
      ])('matches a list merged from two lists to one %s built alike', (_, rest) => {
        const schema = parsed({ type: 'object', definitions: { X, Y: X }, ...rest });
        expect(read(property(schema).anyOf)).toEqual(['Small:cw=10', 'Small:dw=10', 'Large:cw=100', 'Large:dw=100']);
      });
      it("keeps each field option an allOf entry's more general option echoes", () => {
        expect(
          read(
            retrieved({ type: 'object', anyOf: [w('Small', 10), w('Large', 100)], allOf: [{ anyOf: [w('Any')] }] })
              .anyOf,
          ),
        ).toEqual(['Small:w=10', 'Large:w=100']);
      });
      it("pairs an option a branch's list echoes twice over through different options with one of them", () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { p: { type: 'object', anyOf: [rA, rB], allOf: [{ anyOf: [rC, rD] }] } },
          if: true,
          then: { properties: { p: { anyOf: [rA, rC] } } },
        };
        expect(read(property(schema).anyOf)).toEqual(['A:ac', 'A:ad', 'C:bc']);
      });
      // The option that took the echo alone has constraints the other doesn't, so the other wasn't narrowed away
      const B2 = { ...rB, title: 'B2' };
      it.each<[string, RJSFSchema, string[]]>([
        [
          'an allOf entry',
          {
            properties: {
              p: { type: 'object', anyOf: [rA, rD], allOf: [{ anyOf: [rB] }, { anyOf: [rD, B2] }, { anyOf: [B2] }] },
            },
          },
          ['A:ab', 'D:bd'],
        ],
        [
          "a parent's then",
          {
            properties: { p: { type: 'object', anyOf: [rA, rD], allOf: [{ anyOf: [rB] }, { anyOf: [rD, B2] }] } },
            if: true,
            then: { properties: { p: { anyOf: [B2] } } },
          },
          ['B2:ab', 'B2:bd'],
        ],
      ])('keeps an option %s echoes only through an option another holds itself', (_, rest, expected) => {
        expect(read(property(parsed({ type: 'object', ...rest })).anyOf)).toEqual(expected);
      });
      // `Small` takes the then's `Small` alone and `Large` claims `Any` first, which `Medium` still echoes
      it("pairs an option with an echo another claimed where it has no other a parent's then's list leaves it", () => {
        const schema = parsed({
          type: 'object',
          properties: { p: { type: 'object', anyOf: [w('Small', 10), w('Large', 100), w('Medium', 50)] } },
          if: true,
          then: { properties: { p: { anyOf: [w('Small', 10), w('Any')] } } },
        });
        const view = property(schema);
        expect(read(view.anyOf)).toEqual(['Small:w=10', 'Any:w=100', 'Any:w=50']);
        expect(renderedOptionTitles(undefined, view, schema, englishStringTranslator)).toEqual([
          undefined,
          'Large',
          'Medium',
        ]);
      });
      it("titles a list a parent's then repeats by the field's names over an allOf entry's relabel", () => {
        const x = (key: string, title: string, value: string): RJSFSchema => ({
          title,
          properties: { [key]: { type: 'string', default: value } },
          required: [key],
        });
        const schema = parsed({
          type: 'object',
          properties: {
            p: {
              type: 'object',
              oneOf: [x('a', 'A', 'own'), x('b', 'B', 'own')],
              allOf: [{ oneOf: [x('a', 'A2', 'all'), x('b', 'B2', 'all')] }],
            },
          },
          if: true,
          then: { properties: { p: { oneOf: [x('a', 'A', 'own'), x('b', 'B', 'own')] } } },
        });
        expect(renderedOptionTitles(undefined, property(schema), schema, englishStringTranslator)).toEqual(['A', 'B']);
      });
      it("titles a pair a then's list relabels by the then's name where a parent's closing allOf entry closes it", () => {
        const x = (title: string, key: string): RJSFSchema => ({
          title,
          properties: { [key]: { type: 'string' }, x: { type: 'string' } },
        });
        const schema = parsed({
          type: 'object',
          properties: {
            p: { type: 'object', anyOf: [x('P', 'p'), x('Q', 'q')], if: true, then: { anyOf: [x('P2', 'p')] } },
          },
          allOf: [{ properties: { p: { properties: { p: {}, q: {} }, unevaluatedProperties: false } } }],
        });
        const view = property(schema);
        expect(read(view.anyOf)).toEqual(['P2:p']);
        expect(renderedOptionTitles(undefined, view, schema, englishStringTranslator)?.[0]).toBe('P2');
      });
      // A parent's then is merged over the parent's own declaration of the field, and the parent's allOf entries are
      // conjoined after it, as the parent's allOf is merged into it after its then
      it.each<[string, RJSFSchema]>([
        ['on the parent', { properties: { p: { type: 'number', minimum: 1 } } }],
        ["in a parent's allOf entry", { allOf: [{ properties: { p: { type: 'number', minimum: 1 } } }] }],
        [
          "on the parent and in a parent's allOf entry",
          { properties: { p: { type: 'number' } }, allOf: [{ properties: { p: { type: 'number', minimum: 1 } } }] },
        ],
      ])("merges a parent's then over a field declared %s", (_, declared) => {
        const schema = parsed({
          type: 'object',
          ...declared,
          if: true,
          then: { properties: { p: { type: 'integer' } } },
        });
        expect(parsed(property(schema))).toEqual({ type: 'integer', minimum: 1 });
      });
      it.each<[string, RJSFSchema]>([
        ['then', { if: true, then: { properties: { p: { enum: ['b', 'c'] } } } }],
        ['dependencies', { dependencies: { p: { properties: { p: { enum: ['b', 'c'] } } } } }],
      ])("keeps the enum of a parent's allOf entry its %s narrows, as the validator meets both", (_, branch) => {
        const schema = parsed({
          type: 'object',
          allOf: [{ properties: { p: { type: 'string', enum: ['a', 'b'] } } }],
          ...branch,
        });
        expect(parsed(property(schema))).toEqual({ type: 'string', enum: ['b'] });
      });
      // The entry is conjoined with the then's tuple position by position, so neither the entry's nor the then's
      // constraints are lost
      it("keeps the constraints of a parent's allOf entry's tuple items its then narrows", () => {
        const schema: RJSFSchema = {
          type: 'object',
          allOf: [
            {
              properties: {
                p: {
                  type: 'array',
                  items: [
                    { type: 'string', enum: ['a', 'b'] },
                    { type: 'object', properties: { q: { type: 'string', minLength: 3 } }, required: ['q'] },
                  ],
                },
              },
            },
          ],
          if: true,
          then: { properties: { p: { items: [{ enum: ['b', 'c'] }, { title: 'X' }] } } },
        };
        const parent = retrieveSchema({ validator: testValidator }, schema, schema, { p: ['b'] });
        const p = parent.properties?.p as RJSFSchema;
        expect(parsed(retrieveSchema({ validator: testValidator }, p, schema, ['b'])).items).toEqual([
          { type: 'string', enum: ['b'] },
          { title: 'X', type: 'object', properties: { q: { type: 'string', minLength: 3 } }, required: ['q'] },
        ]);
      });
      it("keeps the constraints of a parent's allOf entry's items for every item where its then meets a tuple", () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { p: { type: 'array', items: [{ type: 'string' }] } },
          allOf: [{ properties: { p: { items: { minLength: 3 } } } }],
          if: true,
          then: { properties: { p: { items: [{ title: 'T' }] } } },
        };
        const parent = retrieveSchema({ validator: testValidator }, schema, schema, { p: ['x'] });
        const p = parent.properties?.p as RJSFSchema;
        expect(parsed(retrieveSchema({ validator: testValidator }, p, schema, ['x'])).items).toEqual([
          { type: 'string', title: 'T', minLength: 3 },
        ]);
      });
      // The entries are conjoined once, after the then, so a nested list of an entry is offered once where the then
      // leaves it alone, and in the parent's view is conjoined with the then's as the shallow merge conjoins it: the
      // field holding the list merges it from its own declarations, pairing each option with itself, see core's tests
      it.each<[string, RJSFSchema | undefined, RJSFSchema[]]>([
        [
          'that the then also declares',
          {
            anyOf: [
              { minimum: 0, title: 'X' },
              { maximum: 10, title: 'Y' },
            ],
          },
          [
            { minimum: 0, title: 'X' },
            { maximum: 10, minimum: 0, title: 'X' },
            { maximum: 10, minimum: 0, title: 'Y' },
            { maximum: 10, title: 'Y' },
          ],
        ],
        ['that the then leaves alone', undefined, [{ minimum: 0 }, { maximum: 10 }]],
      ])("reads a nested list of a parent's allOf entry %s in the parent's view", (_, thenQ, expected) => {
        const q: RJSFSchema = { anyOf: [{ minimum: 0 }, { maximum: 10 }] };
        const schema = parsed({
          type: 'object',
          allOf: [{ properties: { p: { type: 'object', properties: { q, s: true } } } }],
          if: true,
          then: { properties: { p: { properties: thenQ ? { q: thenQ } : { r: { type: 'string' } } } } },
        });
        expect(parsed(property(schema)).properties?.q).toEqual({ anyOf: expected });
      });
      it("offers the lists of a parent's allOf entry's items once", () => {
        const q: RJSFSchema = { anyOf: [{ minimum: 0 }, { maximum: 10 }] };
        const schema = parsed({
          type: 'object',
          allOf: [{ properties: { p: { type: 'array', items: [q], additionalItems: q } } }],
          if: true,
          then: { properties: { p: { title: 'T' } } },
        });
        expect(parsed(property(schema))).toEqual({ type: 'array', items: [q], additionalItems: q, title: 'T' });
      });
      it("keeps an allOf entry's unevaluatedProperties seeing its own list's keys beside a parent's then", () => {
        const p = {
          type: 'object',
          properties: { c: { type: 'string' } },
          anyOf: [{ properties: { a: { type: 'string' } } }],
          unevaluatedProperties: false,
        } as RJSFSchema;
        const schema = parsed({
          type: 'object',
          allOf: [{ properties: { p } }],
          if: true,
          then: { properties: { p: { title: 'T' } } },
        });
        expect(parsed(property(schema))).toEqual({ ...p, title: 'T' });
      });
      it("reads an allOf entry's unevaluatedProperties beside no list as closing beside a parent's then", () => {
        const schema = parsed({
          type: 'object',
          allOf: [
            {
              properties: {
                p: { type: 'object', properties: { a: { type: 'string' } }, unevaluatedProperties: false },
              },
            },
          ],
          if: true,
          then: { properties: { p: { title: 'T' } } },
        });
        expect(parsed(property(schema))).toEqual({
          type: 'object',
          properties: { a: { type: 'string' } },
          additionalProperties: false,
          title: 'T',
        });
      });
      // Conjoined again, an entry's enum would be sorted and lose its null, so only what a branch changed is conjoined
      it.each<[string, (schema: RJSFSchema) => RJSFSchema]>([
        ['the field', (schema) => schema],
        ["the field's items", (schema) => ({ type: 'array', items: schema })],
      ])("keeps an unsorted enum holding null of a parent's allOf entry as written in %s beside a then", (_, at) => {
        const level: RJSFSchema = { type: 'string', enum: ['low', 'high', 'mid'] };
        const n: RJSFSchema = { enum: [1, null, 2] };
        const schema = parsed({
          type: 'object',
          $defs: { Base: { properties: { p: at({ type: 'object', properties: { level, n } }) } } },
          allOf: [{ $ref: '#/$defs/Base' }],
          if: true,
          then: { properties: { p: at({ properties: { level: { title: 'Priority' }, n: { title: 'N' } } }) } },
        });
        expect(parsed(property(schema))).toEqual(
          at({ type: 'object', properties: { level: { ...level, title: 'Priority' }, n: { ...n, title: 'N' } } }),
        );
      });
      // A branch's list taken over as it stands replaced the field's, so the entry's list is paired with it after
      it("pairs a discriminated list of a parent's allOf entry with the list a then declares for the field", () => {
        const o = (key: string, extra: RJSFSchema['properties'] = {}): RJSFSchema => ({
          title: key.toUpperCase(),
          properties: { [key]: { type: 'string' }, ...extra },
          required: [key, ...Object.keys(extra)],
        });
        const schema = parsed({
          type: 'object',
          $defs: {
            Base: {
              properties: {
                p: {
                  type: 'object',
                  discriminator: { propertyName: 't' },
                  required: ['t'],
                  oneOf: [o('a', { t: { const: 'a' } }), o('b', { t: { const: 'b' } })],
                },
              },
            },
          },
          allOf: [{ $ref: '#/$defs/Base' }],
          if: true,
          then: { properties: { p: { oneOf: [o('c'), o('d')] } } },
        });
        expect(property(schema).oneOf?.map((option) => (option as RJSFSchema).required)).toEqual([
          ['a', 't', 'c'],
          ['b', 't', 'c'],
          ['a', 't', 'd'],
          ['b', 't', 'd'],
        ]);
      });
      it("hands a customMergeAllOf a parent's allOf entries after its then, lists and all", () => {
        const customMergeAllOf = vi.fn<CustomMergeAllOf>(({ allOf = [], ...rest }) => ({
          ...rest,
          oneOf: [...(rest.oneOf ?? []), ...allOf.flatMap((entry) => (entry as RJSFSchema).oneOf ?? [])],
        }));
        const schema = parsed({
          type: 'object',
          allOf: [{ properties: { p: { type: 'object', items: { oneOf: [A] }, oneOf: [B] } } }],
          if: true,
          then: { properties: { p: { oneOf: [C] } } },
        });
        const view = retrieved(schema, { p: {} }, customMergeAllOf);
        const field = retrieveSchema(
          { validator: testValidator, customMergeAllOf },
          schemaOf(view.properties?.p),
          schema,
          {},
        );
        expect(customMergeAllOf).toHaveBeenCalledWith(
          expect.objectContaining({
            allOf: [{ properties: { p: { type: 'object', items: { oneOf: [A] }, oneOf: [B] } } }],
          }),
        );
        expect(field.oneOf).toEqual([C, B]);
      });
    });
    it("keeps the required of the field's option beside the branch's, so pairs built from different options stay apart", () => {
      expect(
        retrieved({
          type: 'object',
          oneOf: [
            { title: 'A', required: ['a'] },
            { title: 'B', required: ['b'] },
          ],
          if: true,
          then: {
            oneOf: [
              { title: 'C', required: ['c'] },
              { title: 'D', required: ['d'] },
            ],
          },
        }).oneOf,
      ).toEqual([
        { title: 'C', required: ['a', 'c'] },
        { title: 'D', required: ['a', 'd'] },
        { title: 'C', required: ['b', 'c'] },
        { title: 'D', required: ['b', 'd'] },
      ]);
    });
    it("keeps a key's constraints of both options, an integer among them", () => {
      expect(
        retrieved({
          type: 'object',
          oneOf: [{ properties: { n: { type: 'integer', minimum: 0 } } }],
          if: true,
          then: { oneOf: [{ properties: { n: { type: 'number', maximum: 10 } } }] },
        }).oneOf,
      ).toEqual([{ properties: { n: { type: 'integer', minimum: 0, maximum: 10 } } }]);
    });
    it('leaves out a pair whose options give a key different consts, which no data meets', () => {
      const k = (value: string): RJSFSchema => ({ properties: { k: { const: value } } });
      expect(
        retrieved({ type: 'object', oneOf: [k('a'), k('b')], if: true, then: { oneOf: [k('c'), k('a'), D] } }).oneOf,
      ).toEqual([k('a'), { properties: { k: { const: 'b' }, d: { type: 'string' } } }]);
    });
    it("keeps the keys of the field's option first, and the branch's default of a key both declare", () => {
      const options = retrieved({
        type: 'object',
        oneOf: [{ properties: { a: { type: 'string', default: 'own' } } }, B],
        if: true,
        then: { oneOf: [{ properties: { a: { type: 'string', default: 'then' }, c: { type: 'string' } } }] },
      }).oneOf;
      expect(options).toEqual([
        { properties: { a: { type: 'string', default: 'then' }, c: { type: 'string' } } },
        { properties: { b: { type: 'string' }, a: { type: 'string', default: 'then' }, c: { type: 'string' } } },
      ]);
      expect(options?.map((option) => (isSchemaObject(option) ? Object.keys(option.properties ?? {}) : []))).toEqual([
        ['a', 'c'],
        ['b', 'a', 'c'],
      ]);
    });
    it("leaves the branch's list in place of the field's where every pair holds a false option", () => {
      expect(retrieved({ oneOf: [false], if: true, then: { oneOf: [C] } }).oneOf).toEqual([C]);
    });
    it('leaves out each pair holding a false option, and takes the other option of a pair holding a true one', () => {
      expect(retrieved({ oneOf: [false, true, A], if: true, then: { oneOf: [C] } }).oneOf).toEqual([
        C,
        { properties: { ...A.properties, ...C.properties } },
      ]);
    });
    // `oneOf` fails for data matching two of its options, and an `anyOf` is met by the repeated option alone
    it.each([
      ['narrows', [A], [A]],
      ['reorders', [B, A], [A, B]],
      ['repeats', [A, B], [A, B]],
      // A branch relabels an option it keeps, so options equal but for their annotations are one option
      ['relabels', [{ ...A, title: 'New A' }], [{ ...A, title: 'New A' }]],
      [
        'describes',
        [
          { ...A, description: 'x' },
          { ...B, description: 'x' },
        ],
        [
          { ...A, description: 'x' },
          { ...B, description: 'x' },
        ],
      ],
      [
        'relabels a property of',
        [{ properties: { a: { type: 'string', title: 'Aa' } } }],
        [{ properties: { a: { type: 'string', title: 'Aa' } } }],
      ],
    ])(
      'pairs an option both lists hold only with itself, where the branch %s the field’s list',
      (_, branch, expected) => {
        for (const keyword of ['oneOf', 'anyOf'] as const) {
          expect(retrieved({ [keyword]: [A, B], if: true, then: { [keyword]: branch } })[keyword]).toEqual(expected);
        }
      },
    );
    it('keeps the label of each option of a repeated list equal to another but for its annotations', () => {
      const phone: RJSFSchema = { title: 'Phone', type: 'string' };
      const email: RJSFSchema = { title: 'Email', type: 'string' };
      for (const keyword of ['oneOf', 'anyOf'] as const) {
        for (const schema of [
          { [keyword]: [phone, email], if: true, then: { [keyword]: [phone, email] } },
          { [keyword]: [phone, email], allOf: [{ [keyword]: [phone, email] }] },
        ]) {
          expect(retrieved(schema)[keyword]).toEqual([phone, email]);
        }
      }
    });
    // An option a repeated list holds as written is the written option, so a tie keeps the pick of it
    it('keeps a tied pick of an option a repeated list holds', () => {
      // The data meets both and takes as many keys of each, but holds no `y`, which ranks `Z` above `Y`
      const Y: RJSFSchema = { properties: { a: { type: 'string' }, y: { type: 'string' } }, required: ['y'] };
      const Z: RJSFSchema = { properties: { a: { type: 'string' }, z: { type: 'string' } } };
      for (const keyword of ['oneOf', 'anyOf'] as const) {
        const schema: RJSFSchema = { type: 'object', [keyword]: [Z, Y], allOf: [{ [keyword]: [Z, Y] }] };
        const options = retrieved(schema, {})[keyword] as RJSFSchema[];
        expect(
          createSchemaUtils({ validator: testValidator }, schema).getClosestMatchingOption({ a: 'x' }, options, 1),
        ).toBe(1);
      }
    });
    // Merging an option with itself again would sort its `enum`, drop a `null` from it and multiply a list it holds
    it.each<[string, RJSFSchema]>([
      ['an unsorted enum', { properties: { q: { type: 'string', enum: ['low', 'high', 'mid'] } }, required: ['q'] }],
      ['an enum holding null', { properties: { q: { enum: [1, null, 2] } }, required: ['q'] }],
      ['a oneOf in a property', { properties: { q: { oneOf: [A, B] } }, required: ['q'] }],
      ['a oneOf of its own', { title: 'Q', oneOf: [A, B] }],
      [
        'an unsorted enum of items',
        { properties: { q: { type: 'array', items: { enum: ['low', 'high'] } } }, required: ['q'] },
      ],
    ])('keeps an option both lists hold holding %s as written', (_, X) => {
      for (const keyword of ['oneOf', 'anyOf'] as const) {
        expect(retrieved({ type: 'object', [keyword]: [X, B], if: true, then: { [keyword]: [X] } })[keyword]).toEqual([
          X,
        ]);
        const parent: RJSFSchema = {
          type: 'object',
          properties: { p: { type: 'object', [keyword]: [X, B] } },
          if: true,
          then: { properties: { p: { [keyword]: [{ ...X, title: 'New' }] } } },
        };
        expect(retrieveProperty(testValidator, retrieved(parent, {}), 'p', parent, {})).toHaveProperty(keyword, [
          { ...X, title: 'New' },
        ]);
      }
    });
    // Options equal but for their annotations each pair with one of the other list, the first left unclaimed
    it.each<[string, number[], number[], number[]]>([
      ['every default', [10, 100], [20, 200], [20, 200]],
      ['the second default', [10, 100], [10, 200], [10, 200]],
    ])(
      'pairs options of one list differing in their defaults each with its own, where a then relabels %s',
      (_, own, branch, expected) => {
        const w = (title: string, value: number): RJSFSchema => ({
          title,
          properties: { w: { type: 'number', default: value } },
        });
        const options = retrieved({
          type: 'object',
          anyOf: [w('Small', own[0]), w('Large', own[1])],
          if: true,
          then: { anyOf: [w('Small', branch[0]), w('Large', branch[1])] },
        }).anyOf;
        expect(options).toEqual([w('Small', expected[0]), w('Large', expected[1])]);
      },
    );
    // An option of the then no other takes pairs with the first it echoes, though that one took another by its title
    const weighted = (title: string, value: number): RJSFSchema => ({
      title,
      properties: { w: { type: 'number', default: value } },
    });
    const anyWeight = (title: string): RJSFSchema => ({ title, properties: { w: { type: 'number' } } });
    it.each<[string, RJSFSchema[], RJSFSchema[], [string, unknown][]]>([
      [
        'adds an option between',
        [weighted('S', 10), weighted('L', 100)],
        [weighted('S', 20), weighted('M', 50), weighted('L', 200)],
        [
          ['S', 20],
          ['M', 50],
          ['L', 200],
        ],
      ],
      [
        'repeats two of',
        [weighted('S', 10), weighted('S', 50), weighted('L', 100)],
        [weighted('S', 20), weighted('S', 60), weighted('L', 200)],
        [
          ['S', 20],
          ['S', 60],
          ['L', 200],
        ],
      ],
      [
        'keeps the annotations of',
        [weighted('S', 10), weighted('L', 100)],
        [weighted('S', 10), weighted('M', 50), weighted('L', 100)],
        [
          ['S', 10],
          ['M', 50],
          ['L', 100],
        ],
      ],
    ])('offers each option of a then that %s options equal but for their defaults', (_, own, branch, expected) => {
      const options = retrieved({ type: 'object', anyOf: own, if: true, then: { anyOf: branch } })
        .anyOf as RJSFSchema[];
      expect(
        options.map((option) => [option.title, (option.properties as Record<string, RJSFSchema>).w.default]),
      ).toEqual(expected);
    });
    it("offers an option a then adds beside one relabelling the field's by its title", () => {
      const phone: RJSFSchema = { title: 'Phone', type: 'string' };
      const num: RJSFSchema = { title: 'Num', type: 'number' };
      const options = retrieved({
        anyOf: [phone, num],
        if: true,
        then: { anyOf: [{ ...phone, description: 'x' }, { title: 'Email', type: 'string' }, num] },
      }).anyOf as RJSFSchema[];
      expect(options.map(({ title }) => title)).toEqual(['Phone', 'Email', 'Num']);
    });
    it.each<[string, string[], string[]]>([
      ['repeats', ['Email', 'Phone'], ['Email', 'Phone']],
      ['narrows', ['Phone'], ['Phone']],
      ['extends', ['Email', 'Phone', 'Fax'], ['Email', 'Phone']],
    ])("offers each option of a list of $refs an allOf entry's list %s", (_, entry, expected) => {
      const ref = (name: string): RJSFSchema => ({ $ref: `#/$defs/${name}` });
      const pinned = (name: string): RJSFSchema => ({
        title: name,
        properties: { [name]: { type: 'string' } },
        required: [name],
      });
      const root: RJSFSchema = {
        $defs: { Email: pinned('Email'), Phone: pinned('Phone'), Fax: pinned('Fax') },
        type: 'object',
        anyOf: [ref('Email'), ref('Phone')],
        allOf: [{ anyOf: entry.map(ref) }],
      };
      expect(retrieveSchema({ validator: testValidator }, root, root).anyOf).toEqual(expected.map(ref));
    });
    it.each<['anyOf' | 'oneOf', RJSFSchema]>([
      ['anyOf', { allOf: [{ anyOf: [{ $ref: '#/$defs/L' }] }] }],
      ['oneOf', { if: true, then: { oneOf: [{ $ref: '#/$defs/L' }] } }],
    ])('narrows a %s of $refs naming definitions equal but for their annotations', (keyword, rest) => {
      const weighted = (title: string, value: number): RJSFSchema => ({
        title,
        properties: { w: { type: 'number', default: value } },
      });
      const root: RJSFSchema = {
        $defs: { S: weighted('S', 10), L: weighted('L', 100) },
        type: 'object',
        [keyword]: [{ $ref: '#/$defs/S' }, { $ref: '#/$defs/L' }],
        ...rest,
      };
      expect(retrieveSchema({ validator: testValidator }, root, root)[keyword]).toEqual([{ $ref: '#/$defs/L' }]);
    });
    it.each(
      (['anyOf', 'oneOf'] as const).flatMap((keyword) =>
        (
          [
            [
              'relabels',
              ['S', 'L'],
              ['S2', 'L2'],
              [
                ['S2', 20],
                ['L2', 200],
              ],
            ],
            [
              'adds to',
              ['S', 'L'],
              ['S2', 'M', 'L2'],
              [
                ['S2', 20],
                ['L2', 200],
                ['M', 50],
              ],
            ],
            [
              'narrows',
              ['Any'],
              ['S', 'L'],
              [
                ['S', 10],
                ['L', 100],
              ],
            ],
            [
              'relabels inline',
              [weighted('S', 10), weighted('L', 100)],
              ['S2', 'L2'],
              [
                ['S2', 20],
                ['L2', 200],
              ],
            ],
            [
              'repeats one of',
              ['S', 'L'],
              ['S', 'L2'],
              [
                ['S', 10],
                ['L2', 200],
              ],
            ],
            ['narrows to one', ['S', 'L'], ['M'], [['M', 50]]],
            [
              'narrows to two',
              ['S', 'M', 'L'],
              ['S2', 'L2'],
              [
                ['S2', 20],
                ['L2', 200],
              ],
            ],
            ['narrows inline to one', ['S', 'L'], [weighted('M', 50)], [['M', 50]]],
            [
              'narrows inline to two',
              ['S', 'M', 'L'],
              [weighted('S2', 20), weighted('L2', 200)],
              [
                ['S2', 20],
                ['L2', 200],
              ],
            ],
          ] as [string, (string | RJSFSchema)[], (string | RJSFSchema)[], [string, unknown][]][]
        ).map(([name, own, branch, expected]) => [keyword, name, own, branch, expected] as const),
      ),
    )(
      "relabels an %s by the definitions a then's list of $refs names where it %s options equal but for their annotations",
      (keyword, _, own, branch, expected) => {
        const ref = (option: string | RJSFSchema): RJSFSchema =>
          typeof option === 'string' ? { $ref: `#/$defs/${option}` } : option;
        const root: RJSFSchema = {
          $defs: {
            S: weighted('S', 10),
            L: weighted('L', 100),
            S2: weighted('S2', 20),
            M: weighted('M', 50),
            L2: weighted('L2', 200),
            Any: anyWeight('Any'),
          },
          type: 'object',
          [keyword]: own.map(ref),
          if: true,
          then: { [keyword]: branch.map(ref) },
        };
        const options = retrieveSchema({ validator: testValidator }, root, root)[keyword] as RJSFSchema[];
        expect(
          options
            .map((option) => retrieveSchema({ validator: testValidator }, option, root))
            .map((option) => [option.title, (option.properties as Record<string, RJSFSchema>).w.default]),
        ).toEqual(expected);
      },
    );
    it.each<[string, string[], [string, unknown][]]>([
      [
        "repeats the field's $refs",
        ['S', 'L'],
        [
          ['S', 10],
          ['L', 100],
        ],
      ],
      [
        "repeats one of the field's $refs",
        ['S2', 'L'],
        [
          ['S2', 20],
          ['L', 100],
        ],
      ],
      ["narrows the field's $refs", ['L'], [['L', 100]]],
    ])(
      "reads a parent's then after its dependencies relabelled a field's anyOf of $refs where the then %s",
      (_, branch, expected) => {
        const ref = (name: string): RJSFSchema => ({ $ref: `#/$defs/${name}` });
        const root: RJSFSchema = {
          $defs: { S: weighted('S', 10), L: weighted('L', 100), S2: weighted('S2', 20), L2: weighted('L2', 200) },
          type: 'object',
          properties: { x: { type: 'string' }, p: { type: 'object', anyOf: [ref('S'), ref('L')] } },
          dependencies: { x: { properties: { p: { anyOf: [ref('S2'), ref('L2')] } } } },
          if: { properties: { x: { const: 'on' } }, required: ['x'] },
          then: { properties: { p: { anyOf: branch.map(ref) } } },
        };
        const field = retrieveSchema({ validator: testValidator }, root, root, { x: 'on', p: {} }).properties
          ?.p as RJSFSchema;
        expect(
          (field.anyOf as RJSFSchema[])
            .map((option) => retrieveSchema({ validator: testValidator }, option, root))
            .map((option) => [option.title, (option.properties as Record<string, RJSFSchema>).w.default]),
        ).toEqual(expected);
      },
    );
    it("keeps each of a field's $ref options where two dependencies list one option without a default", () => {
      const any = (): RJSFSchema => ({ properties: { p: { anyOf: [{ $ref: '#/$defs/Any' }] } } });
      const root: RJSFSchema = {
        $defs: { S: weighted('S', 10), L: weighted('L', 100), Any: anyWeight('Any') },
        type: 'object',
        properties: {
          x: { type: 'string' },
          y: { type: 'string' },
          p: { type: 'object', anyOf: [{ $ref: '#/$defs/S' }, { $ref: '#/$defs/L' }] },
        },
        dependencies: { x: any(), y: any() },
      };
      const field = retrieveSchema({ validator: testValidator }, root, root, { x: 'on', y: 'on', p: {} }).properties
        ?.p as RJSFSchema;
      expect(
        (field.anyOf as RJSFSchema[])
          .map((option) => retrieveSchema({ validator: testValidator }, option, root))
          .map((option) => (option.properties as Record<string, RJSFSchema>).w.default),
      ).toEqual([10, 100]);
    });
    it.each<[string, RJSFSchema, [string, unknown][]]>([
      [
        "beside an allOf entry's list of $refs from the field's, as inline lists",
        {
          oneOf: [{ $ref: '#/$defs/S' }, { $ref: '#/$defs/L' }],
          allOf: [{ oneOf: [{ $ref: '#/$defs/S2' }, { $ref: '#/$defs/L2' }] }],
        },
        [
          ['S', 10],
          ['L', 100],
        ],
      ],
      [
        "only in an allOf entry from a parent then's list of $refs",
        {
          allOf: [{ oneOf: [{ $ref: '#/$defs/S' }, { $ref: '#/$defs/L' }] }],
          if: true,
          then: { oneOf: [{ $ref: '#/$defs/S2' }, { $ref: '#/$defs/L2' }] },
        },
        [
          ['S2', 20],
          ['L2', 200],
        ],
      ],
      [
        'titled beside a $ref a then repeats bare from the title written there',
        {
          oneOf: [{ $ref: '#/$defs/S', title: 'Mine' }, { $ref: '#/$defs/L' }],
          if: true,
          then: { oneOf: [{ $ref: '#/$defs/S' }, { $ref: '#/$defs/L2' }] },
        },
        [
          ['Mine', 10],
          ['L2', 200],
        ],
      ],
    ])('reads the titles and defaults of a oneOf of $refs %s', (_, lists, expected) => {
      const root: RJSFSchema = {
        $defs: { S: weighted('S', 10), L: weighted('L', 100), S2: weighted('S2', 20), L2: weighted('L2', 200) },
        type: 'object',
        ...lists,
      };
      const options = retrieveSchema({ validator: testValidator }, root, root).oneOf as RJSFSchema[];
      expect(
        options
          .map((option) => retrieveSchema({ validator: testValidator }, option, root))
          .map((option) => [option.title, (option.properties as Record<string, RJSFSchema>).w.default]),
      ).toEqual(expected);
    });
    it.each<[string, RJSFSchema, RJSFSchema[], [string, unknown][]]>([
      [
        "an allOf entry's list",
        { allOf: [{ anyOf: [weighted('Small', 10), weighted('Large', 100), weighted('Medium', 50)] }] },
        [weighted('Small', 10), anyWeight('Any')],
        [
          ['Small', 10],
          ['Any', 100],
          ['Any', 50],
        ],
      ],
      [
        'the field list',
        { anyOf: [weighted('Small', 10), anyWeight('Other')] },
        [weighted('Small', 10), anyWeight('Medium'), anyWeight('Own size')],
        [
          ['Small', 10],
          ['Medium', undefined],
          ['Own size', undefined],
        ],
      ],
    ])(
      'leaves the echoes a then repeating one option of %s holds to the options without an exact match',
      (_, field, branch, expected) => {
        const options = retrieved({ type: 'object', ...field, if: true, then: { anyOf: branch } })
          .anyOf as RJSFSchema[];
        expect(
          options.map((option) => [option.title, (option.properties as Record<string, RJSFSchema>).w.default]),
        ).toEqual(expected);
      },
    );
    it('pairs an option with each option of an allOf entry differing only in its annotations, which none other claims', () => {
      const options = retrieved({
        type: 'object',
        anyOf: [{ title: 'Any', properties: { w: { type: 'number' } } }],
        allOf: [
          {
            anyOf: [
              { title: 'Small', properties: { w: { type: 'number', default: 10 } } },
              { title: 'Large', properties: { w: { type: 'number', default: 100 } } },
            ],
          },
        ],
      }).anyOf as RJSFSchema[];
      expect(options.map((option) => (option.properties as Record<string, RJSFSchema>).w.default)).toEqual([10, 100]);
    });
    it('strips an additionalProperties: true under a pattern from an option a then repeats, which an allOf entry closes', () => {
      const X: RJSFSchema = { title: 'X', patternProperties: { '^x': { type: 'object', additionalProperties: true } } };
      const options = retrieved({
        type: 'object',
        oneOf: [X, C],
        allOf: [{ patternProperties: { '^x': { properties: { k: {} }, unevaluatedProperties: false } } }],
        if: true,
        then: { oneOf: [{ ...X, title: 'New X' }] },
      }).oneOf;
      expect(options).toEqual([{ title: 'New X', patternProperties: { '^x': { type: 'object' } } }]);
    });
    it('reads an option declaring an undefined property', () => {
      const U = { properties: { a: { type: 'string' }, b: undefined } } as unknown as RJSFSchema;
      expect(retrieved({ type: 'object', oneOf: [U, B], allOf: [{ oneOf: [C, D] }] }).oneOf).toHaveLength(4);
    });
    // Parsed JSON holds each option as its own object, so the branch's repeats the field's rather than being it
    it.each([
      ['itself', (schema: RJSFSchema) => schema],
      ['a copy', (schema: RJSFSchema) => JSON.parse(JSON.stringify(schema)) as RJSFSchema],
    ])('reads an option declaring a null property both lists hold as %s', (_, written) => {
      const U = { title: 'U', properties: { a: { type: 'string' }, b: null } } as unknown as RJSFSchema;
      const schema = written({ type: 'object', oneOf: [U, B], if: true, then: { oneOf: [U] } });
      expect(retrieved(schema).oneOf).toEqual([U]);
    });
    it('leaves out a false option both lists hold, as it does any pair holding one', () => {
      expect(retrieved({ type: 'object', oneOf: [A, false], if: true, then: { oneOf: [C, false] } }).oneOf).toEqual([
        { properties: { ...A.properties, ...C.properties } },
      ]);
    });
    it('leaves an option both lists hold without the extra keys a schema beside the lists closes', () => {
      const O: RJSFSchema = {
        title: 'O',
        properties: { o: { type: 'object', properties: { q: { type: 'string' } }, additionalProperties: true } },
      };
      const closer: RJSFSchema = {
        properties: { o: { type: 'object', properties: { q: {} }, unevaluatedProperties: false } },
      };
      const [option] = retrieved({ type: 'object', anyOf: [O, C], allOf: [{ anyOf: [O, C] }, closer] }).anyOf ?? [];
      expect(option).toEqual({
        title: 'O',
        properties: { o: { type: 'object', properties: { q: { type: 'string' } } } },
      });
    });
    // The pair follows the branch's `$ref` to the definition, whose unevaluatedProperties: false closes the property
    it("leaves a pair without the additionalProperties: true a then's option closes through a $ref", () => {
      const root: RJSFSchema = {
        type: 'object',
        definitions: { closed: { type: 'object', properties: { q: {} }, unevaluatedProperties: false } },
        oneOf: [
          { properties: { o: { type: 'object', properties: { q: { type: 'string' } }, additionalProperties: true } } },
        ],
        if: true,
        then: { oneOf: [{ properties: { o: { $ref: '#/definitions/closed' } } }] },
      };
      const [option] = retrieved(root).oneOf ?? [];
      expect(option).toEqual({
        properties: { o: { type: 'object', properties: { q: { type: 'string' } }, $ref: '#/definitions/closed' } },
      });
    });
    // Each list's option has to be met, so an `anyOf` drops only an option built from every option another was built
    // from and more, and a `oneOf` each pair whose data would meet two options of one list
    it.each<[string, RJSFSchema, RJSFSchema[]]>([
      [
        'anyOf',
        { anyOf: [A, B], allOf: [{ anyOf: [C, D] }, { anyOf: [A, C] }] },
        [strings('a', 'c'), strings('a', 'd'), strings('b', 'c')],
      ],
      [
        'anyOf',
        { anyOf: [A, B], allOf: [{ anyOf: [B, C] }, { anyOf: [C, A] }] },
        [strings('a', 'c'), strings('b', 'c'), strings('b', 'a')],
      ],
      [
        'oneOf',
        { oneOf: [A, B], allOf: [{ oneOf: [C, D] }, { oneOf: [A, C] }] },
        [strings('a', 'd'), strings('b', 'c')],
      ],
    ])('offers the options of three %s lists holding options in common merged', (keyword, schema, expected) => {
      expect(retrieved({ type: 'object', ...schema })[keyword as 'anyOf']).toEqual(expected);
    });
    // An earlier merge built the property's options, so the branch narrowing them reads each by what it was built from
    it.each<[string, RJSFSchema, RJSFSchema]>([
      ['an allOf entry', { allOf: [{ oneOf: [C, D] }] }, {}],
      ['its own then', { if: true, then: { oneOf: [C, D] } }, {}],
      ["a parent's dependencies schema", {}, { dependencies: { x: { properties: { p: { oneOf: [C, D] } } } } }],
    ])("narrows a property's list merged with that of %s by a parent's then", (_, own, parent) => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: { x: { type: 'string' }, p: { type: 'object', oneOf: [A, B], ...own } },
        ...parent,
        if: true,
        then: { properties: { p: { oneOf: [A] } } },
      };
      const view = retrieved(schema, { x: '1', p: {} });
      expect(retrieveProperty(testValidator, view, 'p', schema, {})).toHaveProperty('oneOf', product.slice(0, 2));
    });
    // The earlier merge hands `A` back as written, which stands for itself in both lists it was built from
    it.each([[C], [B]])(
      "narrows a property's list merged with an allOf entry's sharing an option by a parent's then",
      (narrowed) => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { p: { type: 'object', oneOf: [A, B], allOf: [{ oneOf: [A, C] }] } },
          if: true,
          then: { properties: { p: { oneOf: [narrowed] } } },
        };
        expect(retrieveProperty(testValidator, retrieved(schema, { p: {} }), 'p', schema, {})).toHaveProperty('oneOf', [
          strings('b', 'c'),
        ]);
      },
    );
    // `A` stands for itself in the field's list and the allOf entry's, under the pairs its own then built
    it.each<[RJSFSchema, RJSFSchema[]]>([
      [D, [strings('a', 'd'), strings('b', 'c', 'd')]],
      [A, [strings('a', 'd'), strings('a', 'e')]],
      [B, [strings('b', 'c', 'd'), strings('b', 'c', 'e')]],
    ])(
      "narrows a property's list merged with an allOf entry's sharing an option and its own then's by a parent's then",
      (narrowed, expected) => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            p: {
              type: 'object',
              oneOf: [A, B],
              allOf: [{ oneOf: [A, C] }],
              if: true,
              then: { oneOf: [D, strings('e')] },
            },
          },
          if: true,
          then: { properties: { p: { oneOf: [narrowed] } } },
        };
        expect(retrieveProperty(testValidator, retrieved(schema, { p: {} }), 'p', schema, {})).toHaveProperty(
          'oneOf',
          expected,
        );
      },
    );
    it("keeps a pair merged to false beside an allOf entry's unevaluatedProperties schema", () => {
      const schema: RJSFSchema = {
        type: 'object',
        oneOf: [A],
        allOf: [{ oneOf: [C, false] }, { unevaluatedProperties: { type: 'string' } }],
      };
      expect(retrieved(schema).oneOf).toEqual([{ properties: { ...A.properties, ...C.properties } }, false]);
    });
    // The pair merged to false is no option the merge records, so it stands for itself in both lists
    it("narrows a property's list a merge built a false option in by a parent's then", () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: {
          p: {
            type: 'object',
            oneOf: [A],
            allOf: [{ oneOf: [C, false] }, { unevaluatedProperties: { type: 'string' } }],
          },
        },
        if: true,
        then: { properties: { p: { oneOf: [C] } } },
      };
      const view = retrieved(schema, { p: {} });
      expect(retrieveProperty(testValidator, view, 'p', schema, {})).toHaveProperty('oneOf', [strings('a', 'c')]);
    });
    it('keeps the pairs of the options only one list holds beside an option both hold', () => {
      expect(retrieved({ oneOf: [A, B], if: true, then: { oneOf: [A, C] } }).oneOf).toEqual([
        A,
        { properties: { ...B.properties, ...C.properties } },
      ]);
    });
    it("leaves an option both lists hold as an allOf entry's unevaluatedProperties: false closes it", () => {
      const closer: RJSFSchema = { properties: { z: { type: 'string' } }, unevaluatedProperties: false };
      expect(retrieved({ type: 'object', anyOf: [A, B], allOf: [{ anyOf: [A, C] }, closer] }).anyOf).toEqual([{}]);
    });
  });

  describe('the options retrieveSchema() hands out for a list a merge rebuilt', () => {
    it("resolves the $refs an option holds in the resource of the lists merged into it, not the root's", () => {
      const s: RJSFSchema = { type: 'string', default: 's' };
      const option = (key: string, beside: RJSFSchema = { $ref: '#/$defs/s' }): RJSFSchema => ({
        properties: { [key]: beside },
      });
      // The root's own `s` is a number, which an option resolved against the root would read
      const rootSchema: RJSFSchema = {
        $schema: 'https://json-schema.org/draft/2020-12/schema',
        $id: 'https://example.com/root.json',
        $defs: {
          s: { type: 'number' },
          res: {
            $id: 'res.json',
            $defs: {
              s,
              o: {
                type: 'object',
                allOf: [{ anyOf: [option('a'), option('b')] }, { anyOf: [option('a', { title: 'A' }), option('c')] }],
              },
            },
          },
        },
        type: 'object',
        properties: { p: { $ref: 'res.json#/$defs/o' } },
      };
      const schemaUtils = createSchemaUtils({ validator: testValidator }, rootSchema);
      const field = schemaUtils.retrieveSchema(rootSchema).properties?.p;
      const options = schemaUtils.retrieveSchema(isObject(field) ? field : {}).anyOf ?? [];
      expect(options).toHaveLength(4);
      const [first] = options;
      const a = schemaUtils.retrieveSchema(isObject(first) ? first : {}).properties?.a;
      expect(schemaUtils.retrieveSchema(isObject(a) ? a : {})).toMatchObject({ ...s, title: 'A' });
    });
    it('hands out an option rebuilt from lists in two resources, which no one resource holds, as a call root', () => {
      const list = (id: string, key: string): RJSFSchema => ({
        $id: id,
        anyOf: [{ properties: { [key]: { type: 'string' } } }, { properties: { [`${key}2`]: { type: 'number' } } }],
      });
      const rootSchema: RJSFSchema = {
        $schema: 'https://json-schema.org/draft/2020-12/schema',
        $id: 'https://example.com/root.json',
        $defs: { a: list('a.json', 'a'), b: list('b.json', 'b') },
        type: 'object',
        properties: { p: { type: 'object', allOf: [{ $ref: 'a.json' }, { $ref: 'b.json' }] } },
      };
      const schemaUtils = createSchemaUtils({ validator: testValidator }, rootSchema);
      const field = schemaUtils.retrieveSchema(rootSchema).properties?.p;
      const [first] = schemaUtils.retrieveSchema(isObject(field) ? field : {}).anyOf ?? [];
      expect(schemaUtils.retrieveSchema(isObject(first) ? first : {}).properties).toEqual({
        a: { type: 'string' },
        b: { type: 'string' },
      });
    });
  });

  describe('resolveMergedOwnRef()', () => {
    it('resolves a $ref none of the seeds declares as resolveOwnRef() resolves it', () => {
      const rootSchema: RJSFSchema = { definitions: { a: { type: 'string', title: 'A' } } };
      const schema: RJSFSchema = { $ref: '#/definitions/a', description: 'D' };
      const resolved = resolveMergedOwnRef(parseSchemaGraph(rootSchema), [], schema);
      expect(resolved).toBe(resolveOwnRef(schema, rootSchema));
      expect(resolved).toMatchObject({ type: 'string', title: 'A', description: 'D' });
    });
  });
  describe('retrieveSchema()', () => {
    let consoleWarnSpy: MockInstance;
    beforeAll(() => {
      consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(noop); // mock this to avoid actually warning in the tests
    });
    afterAll(() => {
      consoleWarnSpy.mockRestore();
    });
    afterEach(() => {
      consoleWarnSpy.mockClear();
      testValidator.reset?.();
    });
    it('resolves the constant options of a select written as $refs, and leaves a list holding a boolean option as written', () => {
      const definitions = { red: { const: 'red', title: 'Red' }, blue: { const: 'blue', title: 'Blue' } };
      const select: RJSFSchema = {
        definitions,
        type: 'string',
        oneOf: [{ $ref: '#/definitions/red' }, { $ref: '#/definitions/blue' }],
      };
      expect(retrieveSchema({ validator: testValidator }, select, select).oneOf).toMatchObject([
        { const: 'red', title: 'Red' },
        { const: 'blue', title: 'Blue' },
      ]);
      const withBoolean: RJSFSchema = { definitions, type: 'string', oneOf: [{ $ref: '#/definitions/red' }, true] };
      const retrieved = retrieveSchema({ validator: testValidator }, withBoolean, withBoolean);
      expect(retrieved.oneOf?.[0]).toMatchObject({ $ref: '#/definitions/red' });
      expect(retrieved.oneOf?.[1]).toBe(true);
    });
    it('returns empty object when schema is not an object', () => {
      expect(retrieveSchema({ validator: testValidator }, [] as RJSFSchema)).toEqual({});
    });
    it('tolerates a schema with an explicitly undefined `properties`', () => {
      const schema = { type: 'object', properties: undefined } as RJSFSchema;
      expect(retrieveSchema({ validator: testValidator }, schema)).toEqual({
        type: 'object',
        properties: {},
      });
    });
    it('should `resolve` a schema which contains definitions', () => {
      const schema: RJSFSchema = { $ref: '#/definitions/address' };
      const address: RJSFSchema = {
        type: 'object',
        properties: {
          street_address: { type: 'string' },
          city: { type: 'string' },
          state: { type: 'string' },
        },
        required: ['street_address', 'city', 'state'],
      };
      const rootSchema: RJSFSchema = { definitions: { address } };

      expect(retrieveSchema({ validator: testValidator }, schema, rootSchema)).toEqual({
        ...address,
        [RJSF_REF_KEY]: '#/definitions/address',
      });
    });
    it('should `resolve` a schema which contains definitions not in `#/definitions`', () => {
      const address: RJSFSchema = {
        type: 'object',
        properties: {
          street_address: { type: 'string' },
          city: { type: 'string' },
          state: { type: 'string' },
        },
        required: ['street_address', 'city', 'state'],
      };
      const schema: RJSFSchema = {
        $ref: '#/definitions/address',
        definitions: { address },
      };

      expect(retrieveSchema({ validator: testValidator }, schema, schema)).toEqual({
        definitions: { address },
        ...address,
        [RJSF_REF_KEY]: '#/definitions/address',
      });
    });
    it('should give an error when JSON pointer is not in a URI encoded format', () => {
      const address: RJSFSchema = {
        type: 'object',
        properties: {
          street_address: { type: 'string' },
          city: { type: 'string' },
          state: { type: 'string' },
        },
        required: ['street_address', 'city', 'state'],
      };
      const schema: RJSFSchema = {
        $ref: '/definitions/schemas/address',
        definitions: { address },
      };

      expect(() => retrieveSchema({ validator: testValidator }, schema, schema)).toThrow('Could not find a definition');
    });
    it('should give an error when JSON pointer does not point to anything', () => {
      const schema: RJSFSchema = {
        $ref: '#/definitions/schemas/address',
        definitions: { schemas: {} },
      };

      expect(() => retrieveSchema({ validator: testValidator }, schema, schema)).toThrow('Could not find a definition');
    });
    describe('a $ref to an $anchor', () => {
      const named: RJSFSchema = { $anchor: 'name', type: 'string', title: 'Anchored' };
      const resolved = { type: 'string', title: 'Anchored', $anchor: 'name', [RJSF_REF_KEY]: '#name' };
      const retrieveA = (schema: RJSFSchema, formData?: unknown) =>
        retrieveProperty(testValidator, schema, 'a', schema, formData);
      it.each<[string, RJSFSchema]>([
        ['$defs', { $defs: { n: named } }],
        ['definitions', { definitions: { n: named } }],
        ['a nested $defs', { $defs: { outer: { $defs: { n: named } } } }],
        ['a property', { properties: { other: named } }],
      ])('resolves to the subschema declaring it in %s, under a root declaring no $schema', (_, holder) => {
        const schema: RJSFSchema = {
          type: 'object',
          ...holder,
          properties: { ...holder.properties, a: { $ref: '#name' } },
        };
        expect(retrieveA(schema)).toEqual(resolved);
      });
      it.each([JSON_SCHEMA_DRAFT_2019_09, JSON_SCHEMA_DRAFT_2020_12])('resolves under a %s root', ($schema) => {
        const schema: RJSFSchema = {
          $schema,
          type: 'object',
          $defs: { n: named },
          properties: { a: { $ref: '#name' } },
        };
        expect(retrieveA(schema)).toEqual(resolved);
      });
      it('resolves the option of an anyOf that names it, which the data is matched against', () => {
        const schema: RJSFSchema = {
          type: 'object',
          $defs: { n: named },
          properties: { a: { anyOf: [{ type: 'number', title: 'Number' }, { $ref: '#name' }] } },
        };
        const a = retrieveA(schema, 'text');
        expect(a.anyOf).toEqual([{ type: 'number', title: 'Number' }, { $ref: '#name' }]);
        const schemaUtils = createSchemaUtils({ validator: testValidator }, schema);
        expect(schemaUtils.getClosestMatchingOption('text', a.anyOf as RJSFSchema[])).toBe(1);
        expect(retrieveSchema({ validator: testValidator }, schemaOf(a.anyOf?.[1]), schema)).toEqual(resolved);
      });
      it('reads it against the resource holding the $ref, rather than one the root holds beside it', () => {
        const schema: RJSFSchema = {
          type: 'object',
          $defs: {
            other: { $id: 'https://example.com/other', $defs: { n: { $anchor: 'name', type: 'number' } } },
            n: named,
          },
          properties: { a: { $ref: '#name' }, b: { $ref: 'https://example.com/other#name' } },
        };
        expect(retrieveA(schema)).toEqual(resolved);
        expect(retrieveProperty(testValidator, schema, 'b', schema)).toMatchObject({ type: 'number' });
      });
      it('still throws under a root declaring draft-07, which has no $anchor', () => {
        const schema: RJSFSchema = {
          $schema: 'http://json-schema.org/draft-07/schema#',
          type: 'object',
          definitions: { n: named },
          properties: { a: { $ref: '#name' } },
        };
        expect(() => retrieveA(schema)).toThrow('Could not find a definition for #name.');
      });
      it('still throws for a name no subschema declares', () => {
        const schema: RJSFSchema = { type: 'object', $defs: { n: named }, properties: { a: { $ref: '#other' } } };
        expect(() => retrieveA(schema)).toThrow('Could not find a definition for #other.');
      });
    });
    it('should `resolve` escaped JSON Pointers', () => {
      const schema: RJSFSchema = { $ref: '#/definitions/a~0complex~1name' };
      const address: RJSFSchema = { type: 'string' };
      const rootSchema: RJSFSchema = {
        definitions: { 'a~complex/name': address },
      };

      expect(retrieveSchema({ validator: testValidator }, schema, rootSchema)).toEqual({
        ...address,
        [RJSF_REF_KEY]: '#/definitions/a~0complex~1name',
      });
    });
    it('should `resolve` and stub out a schema which contains an `additionalProperties` with a definition', () => {
      const schema: RJSFSchema = {
        type: 'object',
        additionalProperties: {
          $ref: '#/definitions/address',
        },
      };

      const address: RJSFSchema = {
        type: 'object',
        properties: {
          street_address: { type: 'string' },
          city: { type: 'string' },
          state: { type: 'string' },
        },
        required: ['street_address', 'city', 'state'],
      };

      const rootSchema: RJSFSchema = { definitions: { address } };
      const formData = { newKey: {} };

      expect(retrieveSchema({ validator: testValidator }, schema, rootSchema, formData)).toEqual({
        ...schema,
        properties: {
          newKey: {
            ...address,
            [RJSF_REF_KEY]: '#/definitions/address',
            [ADDITIONAL_PROPERTY_FLAG]: true,
          },
        },
      });
    });
    it('should resolve conditions in additionalProperties $ref using the additional property value', () => {
      const schema: RJSFSchema = {
        type: 'object',
        additionalProperties: {
          $ref: '#/definitions/property',
        },
      };

      const property: RJSFSchema = {
        type: 'object',
        properties: {
          type: {
            type: 'string',
            enum: ['string', 'object'],
          },
        },
        if: {
          required: ['type'],
          properties: {
            type: {
              const: 'object',
            },
          },
        },
        then: {
          properties: {
            properties: {
              type: 'object',
              additionalProperties: {
                $ref: '#/definitions/property',
              },
            },
          },
        },
      };

      const rootSchema: RJSFSchema = { definitions: { property } };
      const formData = {
        newKey: {
          type: 'object',
        },
      };

      expect(retrieveSchema({ validator: testValidator }, schema, rootSchema, formData)).toEqual({
        ...schema,
        properties: {
          newKey: {
            type: 'object',
            properties: {
              type: {
                type: 'string',
                enum: ['string', 'object'],
              },
              properties: {
                type: 'object',
                additionalProperties: {
                  $ref: '#/definitions/property',
                },
              },
            },
            [RJSF_REF_KEY]: '#/definitions/property',
            [ADDITIONAL_PROPERTY_FLAG]: true,
          },
        },
      });
    });
    it('should `resolve` and stub out a schema which contains an `additionalProperties` with a type and definition', () => {
      const schema: RJSFSchema = {
        type: 'string',
        additionalProperties: {
          $ref: '#/definitions/number',
        },
      };

      const number: RJSFSchema = {
        type: 'number',
      };

      const rootSchema: RJSFSchema = { definitions: { number } };
      const formData = { newKey: {} };

      expect(retrieveSchema({ validator: testValidator }, schema, rootSchema, formData)).toEqual({
        ...schema,
        properties: {
          newKey: {
            ...number,
            [RJSF_REF_KEY]: '#/definitions/number',
            [ADDITIONAL_PROPERTY_FLAG]: true,
          },
        },
      });
    });
    it('should `resolve` and stub out a schema which contains an `additionalProperties` with oneOf', () => {
      const oneOf: RJSFSchema[] = [
        {
          type: 'object',
          properties: { foo: { type: 'string' } },
        },
        {
          type: 'object',
          properties: { bar: { type: 'number' } },
        },
      ];
      const schema: RJSFSchema = {
        additionalProperties: {
          oneOf,
        },
        type: 'object',
      };

      const formData = { newKey: {} };
      // The options agree the property is an object, so the stub names that type and the field for it renders the
      // shared properties beside the option selector
      expect(retrieveSchema({ validator: testValidator }, schema, {}, formData)).toEqual({
        ...schema,
        properties: {
          newKey: {
            type: 'object',
            oneOf,
            [ADDITIONAL_PROPERTY_FLAG]: true,
          },
        },
      });
    });
    it('should `resolve` and stub out a schema which contains an `additionalProperties` with anyOf', () => {
      const anyOf: RJSFSchema[] = [
        {
          type: 'string',
        },
        {
          type: 'number',
        },
      ];
      const schema: RJSFSchema = {
        additionalProperties: {
          anyOf,
        },
        type: 'object',
      };

      const formData = { newKey: {} };
      // The options disagree about the type, so the stub names none: choosing an option is what settles it, and a type
      // of its own would render a field for that type beside the options
      expect(retrieveSchema({ validator: testValidator }, schema, {}, formData)).toEqual({
        ...schema,
        properties: {
          newKey: {
            anyOf,
            [ADDITIONAL_PROPERTY_FLAG]: true,
          },
        },
      });
    });
    it('should handle null formData for schema which contains additionalProperties', () => {
      const schema: RJSFSchema = {
        additionalProperties: {
          type: 'string',
        },
        type: 'object',
      };

      const formData = null;
      expect(retrieveSchema({ validator: testValidator }, schema, {}, formData)).toEqual({
        ...schema,
        properties: {},
      });
    });
    it('should stub out a key only an unevaluatedProperties describes', () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: { a: { type: 'string' } },
        unevaluatedProperties: { type: 'number' },
      };

      const formData = { a: 'q', b: 2 };
      // The keyword describes the keys the `properties` leave over, so an object naming it takes extra keys as much as
      // one naming `additionalProperties` does, and the key it describes renders as the field that description calls
      // for
      expect(retrieveSchema({ validator: testValidator }, schema, {}, formData)).toEqual({
        ...schema,
        properties: {
          a: { type: 'string' },
          b: { type: 'number', [ADDITIONAL_PROPERTY_FLAG]: true },
        },
      });
    });
    it('should prioritize local definitions over foreign ones', () => {
      const schema: RJSFSchema = {
        $ref: '#/definitions/address',
        title: 'foo',
      };
      const address: RJSFSchema = {
        type: 'string',
        title: 'bar',
      };
      const rootSchema: RJSFSchema = { definitions: { address } };

      expect(retrieveSchema({ validator: testValidator }, schema, rootSchema)).toEqual({
        ...address,
        title: 'foo',
        [RJSF_REF_KEY]: '#/definitions/address',
      });
    });
    it('recursive ref should resolve once', () => {
      const result = retrieveSchema({ validator: testValidator }, RECURSIVE_REF, RECURSIVE_REF);
      const enumDef = RECURSIVE_REF.definitions!['@enum'] as RJSFSchema;
      expect(result).toEqual({
        definitions: RECURSIVE_REF.definitions,
        ...enumDef,
        [RJSF_REF_KEY]: '#/definitions/@enum',
        // children is a circular object-property $ref — retrieveSchema marks it to stop infinite renders
        properties: {
          ...enumDef.properties,
          children: { $ref: '#/definitions/@enum', [RJSF_REF_CYCLE_KEY]: true },
        },
      });
    });
    it('recursive array-items ref resolves without cycle flag (items are data-driven, not infinite)', () => {
      // A tree schema where children is an array of the same type.
      // Array items are only rendered when data exists, so no __rjsf_ref_cycle flag should be added.
      const treeSchema: RJSFSchema = {
        definitions: {
          node: {
            type: 'object',
            properties: {
              name: { type: 'string' },
              children: {
                type: 'array',
                items: { $ref: '#/definitions/node' },
              },
            },
          },
        },
        $ref: '#/definitions/node',
      };
      const result = retrieveSchema({ validator: testValidator }, treeSchema, treeSchema);
      const nodeDef = treeSchema.definitions!.node as RJSFSchema;
      // children.items stays as the original $ref (no __rjsf_ref_cycle) because it's an array context
      expect(result).toEqual({
        definitions: treeSchema.definitions,
        ...nodeDef,
        [RJSF_REF_KEY]: '#/definitions/node',
      });
    });
    it('recursive allof ref should resolve once', () => {
      const result = retrieveSchema(
        { validator: testValidator },
        getByPath(RECURSIVE_REF_ALLOF, [PROPERTIES_KEY, 'value', 'items']),
        RECURSIVE_REF_ALLOF,
      );
      expect(result).toEqual({
        ...(RECURSIVE_REF_ALLOF.definitions!['@enum'] as RJSFSchema),
        [RJSF_REF_KEY]: '#/definitions/@enum',
      });
    });
    it('should `resolve` refs inside of a properties key with bad property', () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: {
          firstName: 'some mame' as unknown as RJSFSchema,
        },
      };
      const rootSchema: RJSFSchema = {
        type: 'object',
      };
      expect(retrieveSchema({ validator: testValidator }, schema, rootSchema)).toEqual(schema);
    });
    it('hands out a `$ref` inside of a properties key for the property to resolve', () => {
      const entity: RJSFSchema = {
        type: 'string',
        title: 'Entity',
      };
      const schema: RJSFSchema = {
        type: 'object',
        properties: {
          entity: {
            $ref: '#/definitions/entity',
          },
        },
      };
      const rootSchema: RJSFSchema = {
        type: 'object',
        definitions: {
          entity,
        },
      };
      const retrieved = retrieveSchema({ validator: testValidator }, schema, rootSchema);
      expect(retrieved).toEqual({ type: 'object', properties: { entity: { $ref: '#/definitions/entity' } } });
      expect(retrieveProperty(testValidator, retrieved, 'entity', rootSchema)).toEqual({
        ...entity,
        [RJSF_REF_KEY]: '#/definitions/entity',
      });
    });
    it('hands out a `$ref` inside of an items key for the item to resolve', () => {
      const entity: RJSFSchema = {
        type: 'string',
        title: 'Entity',
      };
      const schema: RJSFSchema = {
        type: 'array',
        items: {
          $ref: '#/definitions/entity',
        },
      };
      const rootSchema: RJSFSchema = {
        type: 'object',
        definitions: {
          entity,
        },
      };
      const { items } = retrieveSchema({ validator: testValidator }, schema, rootSchema);
      expect(items).toEqual({ $ref: '#/definitions/entity' });
      expect(retrieveSchema({ validator: testValidator }, schemaOf(items), rootSchema)).toEqual({
        ...entity,
        [RJSF_REF_KEY]: '#/definitions/entity',
      });
    });
    it('should `resolve` a bundled draft 2020-12 JSON Schema', () => {
      const definitions: Record<string, RJSFSchema> = {
        'https://jsonschema.dev/schemas/mixins/integer': {
          $schema: 'https://json-schema.org/draft/2020-12/schema',
          $id: 'https://jsonschema.dev/schemas/mixins/integer',
          type: 'integer',
        },
        'https://jsonschema.dev/schemas/mixins/non-negative-integer': {
          $schema: 'https://json-schema.org/draft/2020-12/schema',
          $id: 'https://jsonschema.dev/schemas/mixins/non-negative-integer',
          $ref: 'integer',
          minimum: 0,
        },
      };
      const schema: RJSFSchema = {
        $id: 'https://jsonschema.dev/schemas/examples/non-negative-integer-bundle',
        $schema: 'https://json-schema.org/draft/2020-12/schema',
        $defs: definitions,
        $ref: 'https://jsonschema.dev/schemas/mixins/non-negative-integer',
      };
      expect(retrieveSchema({ validator: testValidator }, schema, schema)).toEqual({
        $id: 'https://jsonschema.dev/schemas/examples/non-negative-integer-bundle',
        $schema: 'https://json-schema.org/draft/2020-12/schema',
        $defs: definitions,
        minimum: 0,
        type: 'integer',
        [RJSF_REF_KEY]: 'https://jsonschema.dev/schemas/mixins/non-negative-integer',
      });
    });
    describe('dependentRequired and dependentSchemas, read as the two forms of dependencies (#2241)', () => {
      const string = { type: 'string' } as const;
      it('applies the entry of each keyword that names a key', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { a: string },
          dependencies: { a: { properties: { b: string } } },
          dependentRequired: { a: ['b'] },
          dependentSchemas: { a: { properties: { c: string } } },
        };
        expect(retrieveSchema({ validator: testValidator }, schema, schema, { a: 'x' })).toEqual({
          type: 'object',
          properties: { a: string, b: string, c: string },
          required: ['b'],
        });
        expect(retrieveSchema({ validator: testValidator }, schema, schema, {})).toEqual({
          type: 'object',
          properties: { a: string },
        });
      });
      it('reads no list under dependentSchemas and no schema under dependentRequired', () => {
        const schema = looseSchema({
          type: 'object',
          properties: { a: string },
          dependentRequired: { a: { properties: { b: string } } },
          dependentSchemas: { a: ['b'] },
        });
        expect(retrieveSchema({ validator: testValidator }, schema, schema, { a: 'x' })).toEqual({
          type: 'object',
          properties: { a: string },
        });
      });
      it('leaves an entry of either keyword whose key the data holds and the object does not declare under its keyword', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { a: string, b: string },
          additionalProperties: string,
          dependentRequired: { x: ['a'], b: ['a'], y: ['a'] },
          dependentSchemas: { x: { required: ['b'] }, b: { properties: { c: string } }, y: { required: ['b'] } },
        };
        expect(retrieveSchema({ validator: testValidator }, schema, schema, { x: '1', b: '2' })).toEqual({
          type: 'object',
          properties: { a: string, b: string, c: string, x: { type: 'string', [ADDITIONAL_PROPERTY_FLAG]: true } },
          additionalProperties: string,
          required: ['a'],
          dependentRequired: { x: ['a'] },
          dependentSchemas: { x: { required: ['b'] } },
        });
      });
      it('applies every entry whose key the data holds where the object declares no properties, leaving neither keyword', () => {
        const schema: RJSFSchema = {
          type: 'object',
          additionalProperties: string,
          dependentRequired: { x: ['a'] },
          dependentSchemas: { x: { properties: { c: string } } },
        };
        expect(retrieveSchema({ validator: testValidator }, schema, schema, { x: '1' })).toEqual({
          type: 'object',
          properties: { c: string, x: { type: 'string', [ADDITIONAL_PROPERTY_FLAG]: true } },
          additionalProperties: string,
          required: ['a'],
        });
      });
      it('leaves no dependencies entry on the schema, whether or not the object declares its key', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { a: string, b: string },
          additionalProperties: string,
          dependencies: { x: ['a'], y: { required: ['b'] } },
        };
        expect(retrieveSchema({ validator: testValidator }, schema, schema, { x: '1', y: '2' })).toEqual({
          type: 'object',
          properties: {
            a: string,
            b: string,
            x: { type: 'string', [ADDITIONAL_PROPERTY_FLAG]: true },
            y: { type: 'string', [ADDITIONAL_PROPERTY_FLAG]: true },
          },
          additionalProperties: string,
        });
      });
      it.each<[string, RJSFSchema]>([
        ['a dependencies entry', { dependencies: { k: { required: ['o'] } } }],
        ['a dependentSchemas entry', { dependentSchemas: { k: { required: ['o'] } } }],
        ['a then', { if: {}, then: { required: ['o'] } }],
        ['an option merged beside dependencies', { dependencies: {}, oneOf: [{ required: ['o'] }] }],
      ])(
        'joins the required of %s with that of a schema naming no type, on its own and as an allOf entry',
        (_, applied) => {
          const untyped: RJSFSchema = { required: ['p'], ...applied };
          expect(retrieveSchema({ validator: testValidator }, untyped, untyped, { k: '1' })).toEqual({
            required: ['p', 'o'],
          });
          const schema: RJSFSchema = { type: 'object', properties: { k: string }, allOf: [untyped] };
          expect(retrieveSchema({ validator: testValidator }, schema, schema, { k: '1' })).toEqual({
            type: 'object',
            properties: { k: string },
            required: ['p', 'o'],
          });
        },
      );
      it.each<[string, (required: RJSFSchema) => RJSFSchema]>([
        ['a property', (required) => ({ properties: { k: string, addr: required } })],
        [
          'a property of a property',
          (required) => ({ properties: { k: string, addr: { properties: { home: required } } } }),
        ],
        ['the items of a property', (required) => ({ properties: { k: string, addr: { items: required } } })],
        [
          'the unevaluatedItems of a property',
          (required) => ({ properties: { k: string, list: { unevaluatedItems: required } } }),
        ],
        [
          'the dependentSchemas entry of a property',
          (required) => ({ properties: { k: string, addr: { dependentSchemas: { x: required } } } }),
        ],
        [
          'the dependencies entry of a property',
          (required) => ({ properties: { k: string, addr: { dependencies: { x: required } } } }),
        ],
        ['a pattern', (required) => ({ patternProperties: { '^a': required } })],
        ['the additionalProperties', (required) => ({ additionalProperties: required })],
      ])('joins the required of %s naming no type with that of a branch declaring it too', (_, declare) => {
        const merged = { type: 'object', ...declare({ required: ['street', 'zip'] }) };
        const branches: RJSFSchema[] = [
          { dependencies: { k: declare({ required: ['zip'] }) } },
          { dependentSchemas: { k: declare({ required: ['zip'] }) } },
          { if: {}, then: declare({ required: ['zip'] }) },
          { dependencies: {}, oneOf: [declare({ required: ['zip'] })] },
        ];
        for (const branch of branches) {
          const schema: RJSFSchema = { type: 'object', ...declare({ required: ['street'] }), ...branch };
          expect(retrieveSchema({ validator: testValidator }, schema, schema, { k: 'x' })).toMatchObject(merged);
        }
      });
      describe('a schema a branch redeclares', () => {
        type ApplyBranch = (branch: RJSFSchema) => RJSFSchema;
        const branchCases: [string, ApplyBranch, boolean | undefined][] = [
          ['a dependencies entry', (branch) => ({ dependencies: { k: { properties: { p: branch } } } }), undefined],
          [
            'a dependentSchemas entry',
            (branch) => ({ dependentSchemas: { k: { properties: { p: branch } } } }),
            undefined,
          ],
          ['a then', (branch) => ({ if: { required: ['k'] }, then: { properties: { p: branch } } }), true],
          ['an else', (branch) => ({ if: { required: ['q'] }, else: { properties: { p: branch } } }), false],
          ['a chosen oneOf option', (branch) => ({ dependencies: {}, oneOf: [{ properties: { p: branch } }] }), true],
        ];
        const propertyOf = (
          own: RJSFSchema,
          branch: RJSFSchema,
          apply: ApplyBranch,
          conditionAnswer: boolean | undefined,
        ) => {
          if (conditionAnswer !== undefined) {
            testValidator.setReturnValues({ isValid: [conditionAnswer] });
          }
          try {
            const schema: RJSFSchema = {
              type: 'object',
              properties: { k: string, p: own },
              ...apply(branch),
            };
            return retrieveSchema({ validator: testValidator }, schema, schema, { k: '1', p: {} }).properties?.p;
          } finally {
            if (conditionAnswer !== undefined) {
              testValidator.reset?.();
            }
          }
        };

        const fieldBranchCases: [string, ApplyBranch, boolean | undefined][] = [
          ['a dependencies entry', (branch) => ({ dependencies: { k: branch } }), undefined],
          ['a dependentSchemas entry', (branch) => ({ dependentSchemas: { k: branch } }), undefined],
          ['a then', (branch) => ({ if: { required: ['k'] }, then: branch }), true],
        ];
        const retrievedField = (apply: ApplyBranch, conditionAnswer: boolean | undefined) => {
          if (conditionAnswer !== undefined) {
            testValidator.setReturnValues({ isValid: [conditionAnswer] });
          }
          try {
            const schema: RJSFSchema = {
              type: 'object',
              properties: { k: string, a: {}, b: {} },
              not: { required: ['a'] },
              allOf: [{ properties: { c: {} } }],
              ...apply({ not: { required: ['b'] } }),
            };
            return retrieveSchema({ validator: testValidator }, schema, schema, { k: '1' });
          } finally {
            if (conditionAnswer !== undefined) {
              testValidator.reset?.();
            }
          }
        };

        it.each(fieldBranchCases)(
          'keeps both not schemas of a field with allOf under %s',
          (_, apply, conditionAnswer) => {
            const retrieved = retrievedField(apply, conditionAnswer);
            expect(retrieved).toMatchObject({ not: { anyOf: [{ required: ['a'] }, { required: ['b'] }] } });
            for (const data of [
              { k: '1', a: 1 },
              { k: '1', b: 1 },
              { k: '1', a: 1, b: 1 },
            ]) {
              expect(check(retrieved, data, retrieved)).toBe(false);
            }
          },
        );

        it.each(branchCases)('keeps both nested allOf lists of %s', (_, apply, conditionAnswer) => {
          expect(
            propertyOf({ allOf: [{ required: ['a'] }] }, { allOf: [{ required: ['b'] }] }, apply, conditionAnswer),
          ).toMatchObject({ allOf: [{ required: ['b'] }, { required: ['a'] }] });
        });

        it("lets a branch allOf entry's annotations win over the field's own", () => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              k: string,
              p: {
                type: 'object',
                allOf: [{ properties: { c: { type: 'number', title: 'Own', default: 1 } } }],
              },
            },
            dependencies: {
              k: {
                properties: {
                  p: { allOf: [{ properties: { c: { type: 'number', title: 'Branch', default: 2 } } }] },
                },
              },
            },
          };
          const context = { validator: testValidator };
          const retrieved = retrieveSchema(context, schema, schema, { k: '1', p: {} });
          const nested = retrieveSchema(context, schemaOf(retrieved.properties?.p), {});

          expect(retrieved.properties?.p).toMatchObject({
            allOf: [
              { properties: { c: { title: 'Branch', default: 2 } } },
              { properties: { c: { title: 'Own', default: 1 } } },
            ],
          });
          expect(nested.properties?.c).toMatchObject({ title: 'Branch', default: 2 });
        });

        it('keeps branch allOf entries in written order beside a shared entry', () => {
          const entryA = () => ({ title: 'A', default: { theme: 'a' } });
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              k: string,
              p: { type: 'object', allOf: [entryA()] },
            },
            dependencies: {
              k: {
                properties: {
                  p: { allOf: [entryA(), { title: 'B', default: { theme: 'b' } }] },
                },
              },
            },
          };
          const context = { validator: testValidator };
          const retrieved = retrieveSchema(context, schema, schema, { k: '1', p: {} });
          const nested = retrieveSchema(context, schemaOf(retrieved.properties?.p), {});

          expect(retrieved.properties?.p).toMatchObject({ allOf: [{ title: 'A' }, { title: 'B' }] });
          expect(nested).toMatchObject({ title: 'A', default: { theme: 'a' } });
        });

        it.each(branchCases)('keeps both nested not schemas of %s', (_, apply, conditionAnswer) => {
          expect(
            propertyOf({ not: { required: ['a'] } }, { not: { required: ['b'] } }, apply, conditionAnswer),
          ).toMatchObject({ not: { anyOf: [{ required: ['a'] }, { required: ['b'] }] } });
        });

        it.each(branchCases)('keeps the valid not schema of %s when the other is undefined', (_, apply, answer) => {
          const valid = { required: ['b'] };
          expect(propertyOf(looseSchema({ not: undefined }), { not: valid }, apply, answer)).toMatchObject({
            not: valid,
          });
          expect(propertyOf({ not: valid }, looseSchema({ not: undefined }), apply, answer)).toMatchObject({
            not: valid,
          });
        });

        it('leaves two undefined not schemas unjoined', () => {
          expect(
            propertyOf(looseSchema({ not: undefined }), looseSchema({ not: undefined }), branchCases[0][1], undefined),
          ).toHaveProperty('not', undefined);
        });

        it('treats boolean not schemas as valid operands', () => {
          expect(propertyOf({ not: false }, { not: { required: ['b'] } }, branchCases[0][1], undefined)).toMatchObject({
            not: { anyOf: [false, { required: ['b'] }] },
          });
          expect(
            propertyOf({ not: true }, looseSchema({ not: undefined }), branchCases[0][1], undefined),
          ).toMatchObject({ not: true });
          expect(propertyOf({ not: false }, { not: false }, branchCases[0][1], undefined)).toMatchObject({
            not: false,
          });
        });

        it.each(branchCases)('joins the dependentRequired lists of %s', (_, apply, conditionAnswer) => {
          expect(
            propertyOf(
              { dependentRequired: { x: ['a'] } },
              { dependentRequired: { x: ['b'] } },
              apply,
              conditionAnswer,
            ),
          ).toMatchObject({ dependentRequired: { x: ['a', 'b'] } });
        });

        it('joins the not schemas of a property whose allOf lists join', () => {
          expect(
            propertyOf(
              { allOf: [{ minLength: 1 }], not: { required: ['a'] } },
              { allOf: [{ minLength: 2 }], not: { required: ['b'] } },
              branchCases[0][1],
              undefined,
            ),
          ).toMatchObject({
            allOf: [{ minLength: 2 }, { minLength: 1 }],
            not: { anyOf: [{ required: ['a'] }, { required: ['b'] }] },
          });
        });

        it('does not duplicate identical allOf entries or join identical not schemas', () => {
          expect(
            propertyOf(
              { allOf: [{ required: ['a'] }], not: { required: ['n'] } },
              { allOf: [{ required: ['a'] }], not: { required: ['n'] } },
              branchCases[0][1],
              undefined,
            ),
          ).toMatchObject({ allOf: [{ required: ['a'] }], not: { required: ['n'] } });
        });

        it('joins array entries of nested dependencies', () => {
          expect(
            propertyOf({ dependencies: { x: ['a'] } }, { dependencies: { x: ['b'] } }, branchCases[1][1], undefined),
          ).toMatchObject({ dependencies: { x: ['a', 'b'] } });
        });

        it('leaves a dependentRequired value that is not a list as the branch writes it', () => {
          expect(
            propertyOf(
              looseSchema({ dependentRequired: { x: 'not a list' } }),
              { dependentRequired: { x: ['b'] } },
              branchCases[0][1],
              undefined,
            ),
          ).toMatchObject({ dependentRequired: { x: ['b'] } });
          expect(
            propertyOf(
              { dependentRequired: { x: ['a'] } },
              looseSchema({ dependentRequired: { x: 'not a list' } }),
              branchCases[0][1],
              undefined,
            ),
          ).toMatchObject({ dependentRequired: { x: 'not a list' } });
        });
      });
      it.each(['items', 'prefixItems'])(
        'joins the required of a %s position of a property naming no type with that of a branch declaring it too',
        (keyword) => {
          const declare = (required: RJSFSchema): RJSFSchema => ({
            properties: { k: string, list: { [keyword]: [string, required] } },
          });
          const branches: RJSFSchema[] = [
            { dependencies: { k: declare({ required: ['zip'] }) } },
            { dependentSchemas: { k: declare({ required: ['zip'] }) } },
            { if: {}, then: declare({ required: ['zip'] }) },
          ];
          for (const branch of branches) {
            const schema: RJSFSchema = { type: 'object', ...declare({ required: ['street'] }), ...branch };
            expect(retrieveSchema({ validator: testValidator }, schema, schema, { k: 'x' })).toMatchObject({
              type: 'object',
              ...declare({ required: ['street', 'zip'] }),
            });
          }
        },
      );
      describe('the lists of a dependentSchemas entry the form applies', () => {
        const pets = { enum: ['No', 'One', 'More', 'Both'] };
        const options: RJSFSchema[] = [
          { properties: { pets: { enum: ['No', 'Both'] } } },
          { properties: { pets: { enum: ['One', 'Both'] }, age: { type: 'number' } }, required: ['age'] },
        ];
        const object = { type: 'object', properties: { pets } } as const;

        it.each<[string, RJSFSchema, string, RJSFSchema]>([
          ['a oneOf no option of which the key matches', { oneOf: options }, 'More', { oneOf: options }],
          ['a oneOf several options of which the key matches', { oneOf: options }, 'Both', { oneOf: options }],
          ['a oneOf an allOf entry of it holds', { allOf: [{ oneOf: options }] }, 'More', { oneOf: options }],
          ['a oneOf its then holds', { if: {}, then: { oneOf: options } }, 'More', { oneOf: options }],
          [
            'a oneOf an entry of it holds',
            { dependentSchemas: { pets: { oneOf: options } } },
            'More',
            { oneOf: options },
          ],
          ['an anyOf', { anyOf: options }, 'More', { anyOf: options }],
        ])('keeps %s under the keyword, for a validator to check', (_, entry, value, kept) => {
          const schema: RJSFSchema = { ...object, dependentSchemas: { pets: entry } };
          expect(retrieveSchema({ validator: testValidator }, schema, schema, { pets: value })).toEqual({
            ...object,
            dependentSchemas: { pets: kept },
          });
        });

        it('keeps a oneOf no option of which declares the key beside the option it merges', () => {
          // Mock isValid as the validators answer: the data holds the key the second option requires alone
          testValidator.setReturnValues({ isValid: [false, true] });
          const unkeyed = { oneOf: [{ required: ['a'] }, { required: ['b'] }] };
          const schema: RJSFSchema = { ...object, dependentSchemas: { pets: unkeyed } };
          expect(retrieveSchema({ validator: testValidator }, schema, schema, { pets: 'More', b: 1 })).toEqual({
            ...object,
            required: ['b'],
            dependentSchemas: { pets: unkeyed },
          });
        });

        it('keeps nothing of a oneOf the key matches one option of, which it merges', () => {
          // Mock isValid as the validators answer: the key matches the second option alone
          testValidator.setReturnValues({ isValid: [false, true] });
          const schema: RJSFSchema = { ...object, dependentSchemas: { pets: { oneOf: options } } };
          expect(retrieveSchema({ validator: testValidator }, schema, schema, { pets: 'One' })).toEqual({
            type: 'object',
            properties: { pets, age: { type: 'number' } },
            required: ['age'],
          });
        });

        it.each<[string, RJSFSchema]>([
          ['a oneOf', { oneOf: options }],
          ['an anyOf', { anyOf: options }],
        ])('keeps nothing of %s of a dependencies entry, inside a dependentSchemas entry too', (_, entry) => {
          const schema: RJSFSchema = { ...object, dependencies: { pets: entry } };
          expect(retrieveSchema({ validator: testValidator }, schema, schema, { pets: 'More' })).toEqual(object);
          const nested: RJSFSchema = { ...object, dependentSchemas: { pets: { dependencies: { pets: entry } } } };
          expect(retrieveSchema({ validator: testValidator }, nested, nested, { pets: 'More' })).toEqual(object);
        });
      });
      it('leaves unread, once, an entry whose key only a dependencies entry it does not read declares', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { a: string },
          patternProperties: { '^x$': string },
          dependencies: { x: { properties: { y: string } } },
          dependentSchemas: { y: { properties: { z: string } } },
        };
        const retrieved = retrieveSchema({ validator: testValidator }, schema, schema, {
          a: '1',
          x: '1',
          y: 'Y',
          z: 'Z',
        });
        expect(retrieved.dependentSchemas).toEqual({ y: { properties: { z: string } } });
        expect(retrieved).not.toHaveProperty('dependencies');
        // Neither entry's property is merged in: `y` and `z` are the stubs of extra keys the data holds
        expect(Object.keys(retrieved.properties ?? {})).toEqual(['a', 'x', 'y', 'z']);
        for (const key of ['y', 'z']) {
          expect(Reflect.get(Object(retrieved.properties?.[key]), ADDITIONAL_PROPERTY_FLAG)).toBe(true);
        }
      });
      describe('an entry left unread by a schema merged into the object', () => {
        const open = { type: 'object', properties: { k: string }, additionalProperties: string } as const;
        const merged = { ...open, properties: { k: string, o: string } };
        const demandsO = { dependentSchemas: { k: { required: ['o'] } } };
        const listsO = { dependentRequired: { k: ['o'] } };

        it.each<[string, RJSFSchema, RJSFSchema]>([
          [
            'a oneOf option merged beside dependencies',
            { dependencies: {}, oneOf: [{ properties: { o: string }, ...demandsO }] },
            demandsO,
          ],
          [
            'an anyOf option merged beside dependencies',
            { dependencies: {}, anyOf: [{ properties: { o: string }, ...demandsO }] },
            demandsO,
          ],
          [
            "a merged option's dependentRequired",
            { dependencies: {}, oneOf: [{ properties: { o: string }, ...listsO }] },
            listsO,
          ],
          [
            'an allOf entry beside dependencies',
            { dependencies: {}, allOf: [{ properties: { o: string }, ...demandsO }] },
            demandsO,
          ],
          [
            'a then beside dependentRequired',
            { dependentRequired: {}, if: {}, then: { properties: { o: string }, ...listsO } },
            listsO,
          ],
          [
            'an option of a dependencies entry',
            {
              dependencies: {
                k: {
                  properties: { k: string, o: string },
                  dependentRequired: {},
                  anyOf: [{ properties: { q: string }, ...demandsO }],
                },
              },
            },
            { properties: { ...merged.properties, q: string }, ...demandsO },
          ],
        ])('stays under its keyword when %s declares it on a key the object declares', (_, declaring, kept) => {
          const schema: RJSFSchema = { ...open, ...declaring };
          expect(retrieveSchema({ validator: testValidator }, schema, schema, { k: '1' })).toEqual({
            ...merged,
            ...kept,
          });
          expect(retrieveSchema({ validator: testValidator }, schema, schema, {})).toEqual({
            ...open,
            properties: expect.any(Object),
          });
        });

        it('stays beside the entry the object itself leaves unread, when the entry that brings it is applied', () => {
          const schema: RJSFSchema = {
            ...open,
            dependentSchemas: {
              x: { required: ['a'] },
              k: { properties: { o: string }, dependentSchemas: { y: { required: ['b'] } } },
            },
          };
          expect(retrieveSchema({ validator: testValidator }, schema, schema, { k: '1', x: '2', y: '3' })).toEqual({
            ...merged,
            properties: {
              ...merged.properties,
              x: { type: 'string', [ADDITIONAL_PROPERTY_FLAG]: true },
              y: { type: 'string', [ADDITIONAL_PROPERTY_FLAG]: true },
            },
            dependentSchemas: { x: { required: ['a'] }, y: { required: ['b'] } },
          });
        });

        it.each<[string, (brought: RJSFSchema) => RJSFSchema, 0 | 1]>([
          ['a merged option', (brought) => ({ dependencies: {}, oneOf: [brought] }), 1],
          ['an allOf entry', (brought) => ({ allOf: [brought] }), 0],
          ['a then', (brought) => ({ if: {}, then: brought }), 0],
        ])(
          'keeps what each entry demands where the object and %s leave one unread for the same key',
          (_, bring, ownAt) => {
            const demands = [{ required: ['a'] }, { required: ['b'] }];
            const schema: RJSFSchema = {
              ...open,
              dependentRequired: { x: ['c'] },
              dependentSchemas: { x: demands[0] },
              ...bring({
                properties: { o: string },
                dependentRequired: { x: ['d', 'c'] },
                dependentSchemas: { x: demands[1] },
              }),
            };
            expect(retrieveSchema({ validator: testValidator }, schema, schema, { x: '1' })).toEqual({
              ...merged,
              properties: { ...merged.properties, x: { type: 'string', [ADDITIONAL_PROPERTY_FLAG]: true } },
              dependentRequired: { x: ownAt === 0 ? ['c', 'd'] : ['d', 'c'] },
              dependentSchemas: { x: { allOf: ownAt === 0 ? demands : demands.toReversed() } },
            });
          },
        );
      });
      it('keeps an unevaluatedProperties beside a dependentSchemas a keyword, and reads one beside a dependentRequired as closing the object', () => {
        const closed = { type: 'object', properties: { a: string }, unevaluatedProperties: false } as const;
        const beside = (dependent: RJSFSchema): RJSFSchema => ({ allOf: [{ ...closed, ...dependent }, {}] });
        const schemas = beside({ dependentSchemas: { a: { properties: { b: string } } } });
        expect(retrieveSchema({ validator: testValidator }, schemas, schemas, { a: 'x' })).toEqual({
          type: 'object',
          properties: { a: string, b: string },
          unevaluatedProperties: false,
        });
        const required = beside({ dependentRequired: { a: ['b'] } });
        expect(retrieveSchema({ validator: testValidator }, required, required, { a: 'x' })).toEqual(
          retrieveSchema({ validator: testValidator }, beside({ dependencies: { a: ['b'] } }), undefined, { a: 'x' }),
        );
        expect(retrieveSchema({ validator: testValidator }, required, required, { a: 'x' })).toEqual({
          type: 'object',
          properties: { a: string },
          required: ['b'],
          additionalProperties: false,
        });
      });
    });
    describe('property dependencies', () => {
      describe('false condition', () => {
        it.each(DEPENDENCY_SPELLINGS)('should not add required properties (%s)', (_, spell) => {
          const rootSchema: RJSFSchema = { definitions: {} };
          const formData = {};
          expect(
            retrieveSchema({ validator: testValidator }, spell(PROPERTY_DEPENDENCIES), rootSchema, formData),
          ).toEqual({
            type: 'object',
            properties: {
              a: { type: 'string' },
              b: { type: 'integer' },
            },
            required: ['a'],
          });
        });
      });

      describe('true condition', () => {
        describe('when required is not defined', () => {
          it.each(DEPENDENCY_SPELLINGS)('should define required properties (%s)', (_, spell) => {
            const schema: RJSFSchema = spell({
              ...PROPERTY_DEPENDENCIES,
              required: undefined,
            });
            const rootSchema: RJSFSchema = { definitions: {} };
            const formData = { a: '1' };
            expect(retrieveSchema({ validator: testValidator }, schema, rootSchema, formData)).toEqual({
              type: 'object',
              properties: {
                a: { type: 'string' },
                b: { type: 'integer' },
              },
              required: ['b'],
            });
          });
          it.each(DEPENDENCY_SPELLINGS)(
            'should not define required properties, when the dependency is a boolean (%s)',
            (_, spell) => {
              const schema: RJSFSchema = spell({
                ...PROPERTY_DEPENDENCIES,
                required: undefined,
                dependencies: {
                  a: true,
                },
              });
              const rootSchema: RJSFSchema = { definitions: {} };
              const formData = { a: '1' };
              expect(retrieveSchema({ validator: testValidator }, schema, rootSchema, formData)).toEqual({
                type: 'object',
                properties: {
                  a: { type: 'string' },
                  b: { type: 'integer' },
                },
              });
            },
          );
        });

        describe('when required is defined', () => {
          it.each(DEPENDENCY_SPELLINGS)('should concat required properties (%s)', (_, spell) => {
            const rootSchema: RJSFSchema = { definitions: {} };
            const formData = { a: '1' };
            expect(
              retrieveSchema({ validator: testValidator }, spell(PROPERTY_DEPENDENCIES), rootSchema, formData),
            ).toEqual({
              type: 'object',
              properties: {
                a: { type: 'string' },
                b: { type: 'integer' },
              },
              required: ['a', 'b'],
            });
          });
        });
      });
    });
    describe('an anyOf or oneOf beside the keyword', () => {
      const string = { type: 'string' } as const;
      const options: RJSFSchema[] = [
        { title: 'Person', properties: { first: string }, required: ['first'] },
        { title: 'Company', properties: { vat: string }, required: ['vat'] },
      ];
      const properties = { card: string, billing: string };
      const cvc = { properties: { cvc: string } };
      const placedIn = (field: RJSFSchema): RJSFSchema[] => [field, { type: 'object', properties: { pay: field } }];

      describe.each(['anyOf', 'oneOf'] as const)('%s', (list) => {
        it.each<[string, RJSFSchema, RJSFSchema]>([
          ['dependentRequired', { dependentRequired: { card: ['billing'] } }, { required: ['billing'] }],
          ['an empty dependentRequired', { dependentRequired: {} }, {}],
          ['dependentSchemas', { dependentSchemas: { card: cvc } }, { properties: { ...properties, cvc: string } }],
          ['an empty dependentSchemas', { dependentSchemas: {} }, {}],
          [
            'both',
            { dependentRequired: { card: ['billing'] }, dependentSchemas: { card: cvc } },
            { properties: { ...properties, cvc: string }, required: ['billing'] },
          ],
        ])('keeps the list beside %s for the field to offer, with the entries applied', (_, dependent, applied) => {
          const field: RJSFSchema = { type: 'object', properties, ...dependent, [list]: options };
          const offered = { type: 'object', properties, [list]: options };
          for (const rootSchema of placedIn(field)) {
            expect(retrieveSchema({ validator: testValidator }, field, rootSchema, {})).toEqual(offered);
            expect(retrieveSchema({ validator: testValidator }, field, rootSchema, { card: '4', vat: 'V1' })).toEqual({
              ...offered,
              ...applied,
            });
          }
        });

        it.each<[string, RJSFSchema, string[]]>([
          ['dependencies', { dependencies: { card: ['billing'] } }, ['billing']],
          ['an empty dependencies', { dependencies: {} }, []],
          [
            'dependencies and dependentRequired',
            { dependencies: {}, dependentRequired: { card: ['billing'] } },
            ['billing'],
          ],
        ])(
          'merges the option the data matches of the list beside %s, leaving none to offer',
          (_, dependent, required) => {
            const field: RJSFSchema = { type: 'object', properties, ...dependent, [list]: options };
            for (const rootSchema of placedIn(field)) {
              expect(retrieveSchema({ validator: testValidator }, field, rootSchema, {})).toEqual({
                type: 'object',
                title: 'Person',
                properties: { ...properties, first: string },
                required: ['first'],
              });
              expect(retrieveSchema({ validator: testValidator }, field, rootSchema, { card: '4', vat: 'V1' })).toEqual(
                {
                  type: 'object',
                  title: 'Company',
                  properties: { ...properties, vat: string },
                  required: ['vat', ...required],
                },
              );
            }
          },
        );
      });
    });

    describe('schema dependencies', () => {
      describe('conditional', () => {
        describe('false condition', () => {
          it.each(DEPENDENCY_SPELLINGS)('should not modify properties (%s)', (_, spell) => {
            const rootSchema: RJSFSchema = { definitions: {} };
            const formData = {};
            expect(
              retrieveSchema({ validator: testValidator }, spell(SCHEMA_DEPENDENCIES), rootSchema, formData),
            ).toEqual({
              type: 'object',
              properties: {
                a: { type: 'string' },
              },
            });
          });
        });

        describe('true condition', () => {
          it.each(DEPENDENCY_SPELLINGS)('should add properties (%s)', (_, spell) => {
            const rootSchema: RJSFSchema = { definitions: {} };
            const formData = { a: '1' };
            expect(
              retrieveSchema({ validator: testValidator }, spell(SCHEMA_DEPENDENCIES), rootSchema, formData),
            ).toEqual({
              type: 'object',
              properties: {
                a: { type: 'string' },
                b: { type: 'integer' },
              },
            });
          });
          it.each(DEPENDENCY_SPELLINGS)('should concat required properties (%s)', (_, spell) => {
            const rootSchema: RJSFSchema = { definitions: {} };
            const formData = { a: '1' };
            expect(
              retrieveSchema(
                { validator: testValidator },
                spell(SCHEMA_AND_REQUIRED_DEPENDENCIES),
                rootSchema,
                formData,
              ),
            ).toEqual({
              type: 'object',
              properties: {
                a: { type: 'string' },
                b: { type: 'integer' },
              },
              required: ['a', 'b'],
            });
          });
          it.each(DEPENDENCY_SPELLINGS)(
            'should not concat enum properties, but should concat `required` properties (%s)',
            (_, spell) => {
              const schema: RJSFSchema = spell({
                type: 'object',
                properties: {
                  a: { type: 'string', enum: ['FOO', 'BAR', 'BAZ'] },
                  b: { type: 'string', enum: ['GREEN', 'BLUE', 'RED'] },
                },
                required: ['a'],
                dependencies: {
                  a: {
                    properties: {
                      a: { enum: ['FOO'] },
                      b: { enum: ['BLUE'] },
                    },
                    required: ['a', 'b'],
                  },
                },
              });
              const rootSchema: RJSFSchema = { definitions: {} };
              const formData = { a: 'FOO' };
              expect(retrieveSchema({ validator: testValidator }, schema, rootSchema, formData)).toEqual({
                type: 'object',
                properties: {
                  a: { type: 'string', enum: ['FOO'] },
                  b: { type: 'string', enum: ['BLUE'] },
                },
                required: ['a', 'b'],
              });
            },
          );
        });

        describe('with $ref in dependency', () => {
          it.each(DEPENDENCY_SPELLINGS)('should retrieve referenced schema (%s)', (_, spell) => {
            const schema: RJSFSchema = spell({
              type: 'object',
              properties: {
                a: { type: 'string' },
              },
              dependencies: {
                a: {
                  $ref: '#/definitions/needsB',
                },
              },
            });
            const rootSchema: RJSFSchema = spell({
              definitions: {
                needsB: {
                  properties: {
                    b: { type: 'integer' },
                  },
                },
              },
            });
            const formData = { a: '1' };
            expect(retrieveSchema({ validator: testValidator }, schema, rootSchema, formData)).toEqual({
              type: 'object',
              properties: {
                a: { type: 'string' },
                b: { type: 'integer' },
              },
              [RJSF_REF_KEY]: '#/definitions/needsB',
            });
          });
        });

        describe('with $ref in oneOf', () => {
          it.each(DEPENDENCY_SPELLINGS)(
            'does not flag a shared $ref as a cycle when several oneOf branches use it (%s)',
            (_, spell) => {
              testValidator.setReturnValues({
                isValid: [
                  false, // SFTP branch does not match
                  true, // FTPS branch matches
                ],
              });
              const schema: RJSFSchema = spell({
                type: 'object',
                definitions: {
                  host: { type: 'string', title: 'Host' },
                  sftp: {
                    properties: { protocol: { enum: ['SFTP'] }, host: { $ref: '#/definitions/host' } },
                  },
                  ftps: {
                    properties: { protocol: { enum: ['FTPS'] }, host: { $ref: '#/definitions/host' } },
                  },
                },
                properties: {
                  protocol: { type: 'string', enum: ['SFTP', 'FTPS'], default: 'SFTP' },
                },
                dependencies: {
                  protocol: {
                    oneOf: [{ $ref: '#/definitions/sftp' }, { $ref: '#/definitions/ftps' }],
                  },
                },
              });
              const result = retrieveSchema({ validator: testValidator }, schema, schema, { protocol: 'FTPS' });
              expect(result.properties?.host).toEqual({ $ref: '#/definitions/host' });
              expect(retrieveProperty(testValidator, result, 'host', schema)).toEqual({
                type: 'string',
                title: 'Host',
                [RJSF_REF_KEY]: '#/definitions/host',
              });
            },
          );
          const hostResolved = { type: 'string', title: 'Host', [RJSF_REF_KEY]: '#/definitions/host' };
          const host = { $ref: '#/definitions/host' };
          it('does not flag a $ref used by a root property and by a dependencies oneOf branch', () => {
            testValidator.setReturnValues({ isValid: [false, true] });
            const schema: RJSFSchema = {
              type: 'object',
              definitions: {
                host: { type: 'string', title: 'Host' },
                b1: { properties: { protocol: { enum: ['A'] }, w: { $ref: '#/definitions/host' } } },
                b2: { properties: { protocol: { enum: ['B'] }, w: { $ref: '#/definitions/host' } } },
              },
              properties: {
                protocol: { type: 'string', enum: ['A', 'B'] },
                h: { $ref: '#/definitions/host' },
              },
              dependencies: {
                protocol: { oneOf: [{ $ref: '#/definitions/b1' }, { $ref: '#/definitions/b2' }] },
              },
            };
            const result = retrieveSchema({ validator: testValidator }, schema, schema, { protocol: 'B' });
            expect(result.properties).toEqual(expect.objectContaining({ h: host, w: host }));
            expect(retrieveProperty(testValidator, result, 'h', schema)).toEqual(hostResolved);
            expect(retrieveProperty(testValidator, result, 'w', schema)).toEqual(hostResolved);
          });
          it('does not flag a $ref used by the dependency properties and by its oneOf branch', () => {
            testValidator.setReturnValues({ isValid: [true] });
            const schema: RJSFSchema = {
              type: 'object',
              definitions: {
                host: { type: 'string', title: 'Host' },
                b1: { properties: { protocol: { enum: ['A'] }, z: { $ref: '#/definitions/host' } } },
              },
              properties: { protocol: { type: 'string', enum: ['A'] } },
              dependencies: {
                protocol: {
                  properties: { h: { $ref: '#/definitions/host' } },
                  oneOf: [{ $ref: '#/definitions/b1' }],
                },
              },
            };
            const result = retrieveSchema({ validator: testValidator }, schema, schema, { protocol: 'A' });
            expect(result.properties).toEqual(expect.objectContaining({ h: host, z: host }));
            expect(retrieveProperty(testValidator, result, 'h', schema)).toEqual(hostResolved);
            expect(retrieveProperty(testValidator, result, 'z', schema)).toEqual(hostResolved);
          });
          it.each(DEPENDENCY_SPELLINGS)('does not flag a $ref shared by two dependencies keys (%s)', (_, spell) => {
            const schema: RJSFSchema = spell({
              type: 'object',
              definitions: { host: { type: 'string', title: 'Host' } },
              properties: { a: { type: 'string' }, b: { type: 'string' } },
              dependencies: {
                a: { properties: { x: { $ref: '#/definitions/host' } } },
                b: { properties: { y: { $ref: '#/definitions/host' } } },
              },
            });
            const result = retrieveSchema({ validator: testValidator }, schema, schema, { a: '1', b: '2' });
            expect(result.properties).toEqual(expect.objectContaining({ x: host, y: host }));
            expect(retrieveProperty(testValidator, result, 'x', schema)).toEqual(hostResolved);
            expect(retrieveProperty(testValidator, result, 'y', schema)).toEqual(hostResolved);
          });
          it('does not flag a $ref shared by two allOf entries', () => {
            const schema: RJSFSchema = {
              type: 'object',
              definitions: { host: { type: 'string', title: 'Host' } },
              allOf: [
                { properties: { x: { $ref: '#/definitions/host' } } },
                { properties: { y: { $ref: '#/definitions/host' } } },
              ],
            };
            const result = retrieveSchema({ validator: testValidator }, schema, schema, {});
            expect(result.properties).toEqual({ x: host, y: host });
            expect(retrieveProperty(testValidator, result, 'x', schema)).toEqual(hostResolved);
            expect(retrieveProperty(testValidator, result, 'y', schema)).toEqual(hostResolved);
          });
          it('terminates on a recursive definition under an allOf root', () => {
            const node: RJSFSchema = {
              type: 'object',
              properties: { name: { type: 'string' }, child: { $ref: '#/definitions/node' } },
            };
            const schema: RJSFSchema = {
              definitions: { node },
              type: 'object',
              properties: { tree: { $ref: '#/definitions/node' } },
              allOf: [{ required: ['tree'] }],
            };
            const result = retrieveSchema({ validator: testValidator }, schema, schema, {});
            expect(result).toEqual({
              definitions: { node },
              type: 'object',
              properties: { tree: { $ref: '#/definitions/node' } },
              required: ['tree'],
            });
            expect(retrieveProperty(testValidator, result, 'tree', schema, {})).toEqual({
              type: 'object',
              properties: {
                name: { type: 'string' },
                child: { $ref: '#/definitions/node', [RJSF_REF_CYCLE_KEY]: true },
              },
              [RJSF_REF_KEY]: '#/definitions/node',
            });
          });
          it('terminates on a recursive definition under a dependencies root', () => {
            const node: RJSFSchema = {
              type: 'object',
              properties: { name: { type: 'string' }, child: { $ref: '#/definitions/node' } },
            };
            const schema: RJSFSchema = {
              definitions: { node },
              type: 'object',
              properties: { a: { type: 'string' }, tree: { $ref: '#/definitions/node' } },
              dependencies: {
                a: { properties: { extra: { $ref: '#/definitions/node' } } },
              },
            };
            const result = retrieveSchema({ validator: testValidator }, schema, schema, { a: '1' });
            const expectedNode = {
              type: 'object',
              properties: {
                name: { type: 'string' },
                child: { $ref: '#/definitions/node', [RJSF_REF_CYCLE_KEY]: true },
              },
              [RJSF_REF_KEY]: '#/definitions/node',
            };
            expect(retrieveProperty(testValidator, result, 'tree', schema)).toEqual(expectedNode);
            expect(retrieveProperty(testValidator, result, 'extra', schema)).toEqual(expectedNode);
          });
          it('terminates on a recursive definition under an if/then root', () => {
            testValidator.setReturnValues({ isValid: [true] });
            const node: RJSFSchema = {
              type: 'object',
              properties: { name: { type: 'string' }, child: { $ref: '#/definitions/node' } },
            };
            const schema: RJSFSchema = {
              definitions: { node },
              type: 'object',
              properties: { tree: { $ref: '#/definitions/node' } },
              if: { properties: { a: { const: '1' } } },
              then: { properties: { extra: { $ref: '#/definitions/node' } } },
            };
            const result = retrieveSchema({ validator: testValidator }, schema, schema, { a: '1' });
            const expectedNode = {
              type: 'object',
              properties: {
                name: { type: 'string' },
                child: { $ref: '#/definitions/node', [RJSF_REF_CYCLE_KEY]: true },
              },
              [RJSF_REF_KEY]: '#/definitions/node',
            };
            expect(retrieveProperty(testValidator, result, 'tree', schema)).toEqual(expectedNode);
            expect(retrieveProperty(testValidator, result, 'extra', schema)).toEqual(expectedNode);
          });
          it('terminates on a recursive definition behind array items under an allOf root', () => {
            const node: RJSFSchema = {
              type: 'object',
              properties: { name: { type: 'string' }, child: { $ref: '#/definitions/node' } },
            };
            const schema: RJSFSchema = {
              definitions: { node },
              type: 'object',
              properties: { children: { type: 'array', items: { $ref: '#/definitions/node' } } },
              allOf: [{ required: ['children'] }],
            };
            const result = retrieveSchema({ validator: testValidator }, schema, schema, {});
            const { items } = retrieveProperty(testValidator, result, 'children', schema);
            expect(items).toEqual({ $ref: '#/definitions/node' });
            expect(retrieveSchema({ validator: testValidator }, schemaOf(items), schema)).toEqual({
              type: 'object',
              properties: {
                name: { type: 'string' },
                child: { $ref: '#/definitions/node', [RJSF_REF_CYCLE_KEY]: true },
              },
              [RJSF_REF_KEY]: '#/definitions/node',
            });
          });
          it('collapses a self-referencing property after one level', () => {
            const node: RJSFSchema = {
              type: 'object',
              properties: { name: { type: 'string' }, child: { $ref: '#/definitions/node' } },
            };
            const schema: RJSFSchema = {
              definitions: { node },
              type: 'object',
              properties: { tree: { $ref: '#/definitions/node' } },
            };
            const result = retrieveSchema({ validator: testValidator }, schema, schema);
            expect(retrieveProperty(testValidator, result, 'tree', schema)).toEqual({
              type: 'object',
              properties: {
                name: { type: 'string' },
                child: { $ref: '#/definitions/node', [RJSF_REF_CYCLE_KEY]: true },
              },
              [RJSF_REF_KEY]: '#/definitions/node',
            });
          });
          it('does not leak sibling keywords of one $ref into another usage of the same $ref', () => {
            const s: RJSFSchema = { type: 'string', title: 'Base' };
            const schema: RJSFSchema = {
              definitions: { s },
              type: 'object',
              properties: {
                a: { $ref: '#/definitions/s', title: 'Primary', enum: ['x', 'y'] },
                b: { $ref: '#/definitions/s' },
              },
            };
            const result = retrieveSchema({ validator: testValidator }, schema, schema);
            expect(retrieveProperty(testValidator, result, 'a', schema)).toEqual({
              type: 'string',
              title: 'Primary',
              enum: ['x', 'y'],
              [RJSF_REF_KEY]: '#/definitions/s',
            });
            expect(retrieveProperty(testValidator, result, 'b', schema)).toEqual({
              type: 'string',
              title: 'Base',
              [RJSF_REF_KEY]: '#/definitions/s',
            });
          });
          it('marks the closing edge of mutually recursive definitions as a cycle on both entry points', () => {
            const definitions: Record<string, RJSFSchema> = {
              A: { type: 'object', properties: { child: { $ref: '#/definitions/B' } } },
              B: { type: 'object', properties: { child: { $ref: '#/definitions/A' } } },
            };
            const schema: RJSFSchema = {
              definitions,
              type: 'object',
              properties: { a: { $ref: '#/definitions/A' }, b: { $ref: '#/definitions/B' } },
            };
            const result = retrieveSchema({ validator: testValidator }, schema, schema);
            const a = retrieveProperty(testValidator, result, 'a', schema);
            expect(a).toEqual({
              type: 'object',
              properties: { child: { $ref: '#/definitions/B' } },
              [RJSF_REF_KEY]: '#/definitions/A',
            });
            expect(retrieveProperty(testValidator, a, 'child', schema)).toEqual({
              type: 'object',
              properties: { child: { $ref: '#/definitions/A', [RJSF_REF_CYCLE_KEY]: true } },
              [RJSF_REF_KEY]: '#/definitions/B',
            });
            const b = retrieveProperty(testValidator, result, 'b', schema);
            expect(b).toEqual({
              type: 'object',
              properties: { child: { $ref: '#/definitions/A' } },
              [RJSF_REF_KEY]: '#/definitions/B',
            });
            expect(retrieveProperty(testValidator, b, 'child', schema)).toEqual({
              type: 'object',
              properties: { child: { $ref: '#/definitions/B', [RJSF_REF_CYCLE_KEY]: true } },
              [RJSF_REF_KEY]: '#/definitions/A',
            });
          });
          it('keeps a cycle-flagged $ref collapsed when dependencies are re-walked', () => {
            const node: RJSFSchema = {
              type: 'object',
              properties: { name: { type: 'string' }, child: { $ref: '#/definitions/node' } },
            };
            const schema: RJSFSchema = {
              definitions: { node },
              type: 'object',
              properties: { a: { type: 'string' } },
              dependencies: { a: { properties: { n: { $ref: '#/definitions/node' } } } },
            };
            const result = retrieveSchema({ validator: testValidator }, schema, schema, { a: 'x' });
            expect(retrieveProperty(testValidator, result, 'n', schema)).toEqual({
              type: 'object',
              properties: {
                name: { type: 'string' },
                child: { $ref: '#/definitions/node', [RJSF_REF_CYCLE_KEY]: true },
              },
              [RJSF_REF_KEY]: '#/definitions/node',
            });
          });
          it.each<[string, RJSFSchema]>([
            ['a dependency that is a $ref', { dependencies: { a: { $ref: '#/definitions/extra' } } }],
            [
              'a dependency whose oneOf branch is a $ref',
              { dependencies: { a: { oneOf: [{ $ref: '#/definitions/branch' }] } } },
            ],
            ['a then that is a $ref', { if: true, then: { $ref: '#/definitions/extra' } }],
          ])('flags a dependent property that points back at its definition after %s was merged', (_, ahead) => {
            const node: RJSFSchema = {
              type: 'object',
              properties: { a: { type: 'string' }, b: { type: 'string' } },
              ...ahead,
              dependencies: {
                ...ahead.dependencies,
                b: { properties: { child: { $ref: '#/definitions/node' } } },
              },
            };
            const schema: RJSFSchema = {
              definitions: {
                node,
                extra: { properties: { x: { type: 'string' } } },
                branch: { properties: { a: { enum: ['1'] }, x: { type: 'string' } } },
              },
              $ref: '#/definitions/node',
            };
            const result = retrieveSchema({ validator: testValidator }, schema, schema, { a: '1', b: '1' });
            expect(result.properties).toHaveProperty('x');
            expect(result.properties?.child).toEqual({ $ref: '#/definitions/node', [RJSF_REF_CYCLE_KEY]: true });
            expect(Reflect.get(result, RJSF_REF_KEY)).toBe('#/definitions/node');
          });
          it.each<[string, RJSFSchema]>([
            ['a then that is a $ref', { if: true, then: { $ref: '#/definitions/branch' } }],
            ['a dependency that is a $ref', { dependencies: { a: { $ref: '#/definitions/branch' } } }],
            [
              'a dependency whose oneOf branch is a $ref',
              { dependencies: { a: { oneOf: [{ $ref: '#/definitions/branch' }] } } },
            ],
          ])('leaves a recursion inside the definition of %s collapsed', (_, branchOf) => {
            const branch: RJSFSchema = {
              type: 'object',
              properties: { a: { enum: ['1'] }, kid: { $ref: '#/definitions/branch' } },
            };
            const node: RJSFSchema = { type: 'object', properties: { a: { type: 'string' } }, ...branchOf };
            const schema: RJSFSchema = { definitions: { node, branch }, $ref: '#/definitions/node' };
            const result = retrieveSchema({ validator: testValidator }, schema, schema, { a: '1' });
            expect(result.properties?.kid).toEqual({ $ref: '#/definitions/branch', [RJSF_REF_CYCLE_KEY]: true });
            expect(Reflect.get(result, RJSF_REF_KEY)).toBe('#/definitions/node');
          });

          // A finite, non-cyclic chain of refs through allOf, dependencies or if/then branches must resolve
          // fully at any depth: branch resolutions count their own fixpoint passes, not the nesting depth.
          const mkChain = (kind: 'allOf' | 'deps' | 'then', n: number): RJSFSchema => {
            const definitions: Record<string, RJSFSchema> = {};
            for (let i = 0; i < n; i++) {
              const next: RJSFSchema =
                i + 1 < n ? { $ref: `#/definitions/d${i + 1}` } : { properties: { leaf: { type: 'string' } } };
              const props: Record<string, RJSFSchema> = { k: { type: 'string' }, [`v${i}`]: { type: 'string' } };
              if (kind === 'allOf') {
                definitions[`d${i}`] = { allOf: [{ properties: { [`v${i}`]: { type: 'string' } } }, next] };
              } else if (kind === 'deps') {
                definitions[`d${i}`] = { type: 'object', properties: props, dependencies: { k: next } };
              } else {
                definitions[`d${i}`] = {
                  type: 'object',
                  properties: props,
                  if: { properties: { k: { const: 'x' } } },
                  then: next,
                };
              }
            }
            return { definitions, $ref: '#/definitions/d0' };
          };
          it.each([
            ['allOf', 102, 103],
            ['deps', 100, 102],
            ['then', 100, 102],
          ] as const)('resolves a %s chain %i levels deep fully, not as a cycle', (kind, n, propertyCount) => {
            const schema = mkChain(kind, n);
            const result = retrieveSchema({ validator: testValidator }, schema, schema, { k: 'x' });
            expect(RJSF_REF_CYCLE_KEY in result).toBe(false);
            expect(result.properties!.leaf).toEqual({ type: 'string' });
            expect(Object.keys(result.properties!)).toHaveLength(propertyCount);
          });
          it('collapses a definition that reaches itself through allOf', () => {
            const rootSchema: RJSFSchema = { definitions: { a: { allOf: [{ $ref: '#/definitions/a' }] } } };
            const result = retrieveSchema({ validator: testValidator }, { $ref: '#/definitions/a' }, rootSchema);
            // The definition merged with itself is the definition, with no literal `$ref` left behind
            expect(result).toEqual({ [RJSF_REF_KEY]: '#/definitions/a' });
          });
          it('collapses a definition that reaches itself through if/then', () => {
            testValidator.setReturnValues({ isValid: [true] });
            const rootSchema: RJSFSchema = {
              definitions: {
                a: {
                  type: 'object',
                  properties: { k: { type: 'string' } },
                  if: { properties: { k: { const: 'x' } } },
                  then: { $ref: '#/definitions/a' },
                },
              },
            };
            const result = retrieveSchema({ validator: testValidator }, { $ref: '#/definitions/a' }, rootSchema, {
              k: 'x',
            });
            expect(result).toEqual({
              type: 'object',
              properties: { k: { type: 'string' } },
              [RJSF_REF_KEY]: '#/definitions/a',
            });
          });
          it('collapses mutually recursive definitions that reach each other through allOf', () => {
            const rootSchema: RJSFSchema = {
              definitions: {
                a: { allOf: [{ $ref: '#/definitions/b' }] },
                b: { allOf: [{ $ref: '#/definitions/a' }] },
              },
            };
            const result = retrieveSchema({ validator: testValidator }, { $ref: '#/definitions/a' }, rootSchema);
            expect(result).toEqual({ [RJSF_REF_KEY]: '#/definitions/a' });
          });
          it('collapses a definition that reaches itself through dependencies', () => {
            const rootSchema: RJSFSchema = {
              definitions: {
                node: {
                  type: 'object',
                  properties: { k: { type: 'string' } },
                  dependencies: { k: { $ref: '#/definitions/node' } },
                },
              },
            };
            const result = retrieveSchema({ validator: testValidator }, { $ref: '#/definitions/node' }, rootSchema, {
              k: 'a',
            });
            expect(result).toEqual({
              type: 'object',
              properties: { k: { type: 'string' } },
              [RJSF_REF_KEY]: '#/definitions/node',
            });
          });
          it('flags a dependent property that points back at its enclosing definition as a cycle', () => {
            const node: RJSFSchema = {
              type: 'object',
              properties: { k: { type: 'string' } },
              dependencies: { k: { properties: { child: { $ref: '#/definitions/node' } } } },
            };
            const rootSchema: RJSFSchema = { definitions: { node } };
            const result = retrieveSchema({ validator: testValidator }, { $ref: '#/definitions/node' }, rootSchema, {
              k: 'a',
            });
            expect(result).toEqual({
              type: 'object',
              properties: { k: { type: 'string' }, child: { $ref: '#/definitions/node', [RJSF_REF_CYCLE_KEY]: true } },
              [RJSF_REF_KEY]: '#/definitions/node',
            });
          });
          it.each<[string, RJSFSchema]>([
            ['an allOf entry', { allOf: [{ properties: { child: { $ref: '#/definitions/node' } } }] }],
            ['a then branch', { if: {}, then: { properties: { child: { $ref: '#/definitions/node' } } } }],
          ])(
            'flags a property %s declares that points back at the definition the schema was resolved from',
            (_, branch) => {
              const node: RJSFSchema = { type: 'object', properties: { name: { type: 'string' } }, ...branch };
              const rootSchema: RJSFSchema = {
                definitions: { node },
                properties: { p: { $ref: '#/definitions/node' } },
              };
              // The schema the field of `p` is handed, which says where it came from, so retrieving it knows the `$ref`
              // its branch's property points back through
              const result = retrieveProperty(
                testValidator,
                retrieveSchema({ validator: testValidator }, rootSchema, rootSchema),
                'p',
                rootSchema,
              );
              expect(result).toEqual({
                type: 'object',
                properties: {
                  name: { type: 'string' },
                  child: { $ref: '#/definitions/node', [RJSF_REF_CYCLE_KEY]: true },
                },
                [RJSF_REF_KEY]: '#/definitions/node',
              });
            },
          );
          describe('a branch beside a $ref that uses the definition a second time', () => {
            const Q: RJSFSchema = { type: 'object', properties: { name: { type: 'string' } } };
            const friend: RJSFSchema = { properties: { friend: { $ref: '#/definitions/Q' } } };
            const expanded = { ...Q, [RJSF_REF_KEY]: '#/definitions/Q' };
            const formData = { name: 'n' };
            const siblings: [string, RJSFSchema][] = [
              ['an allOf entry', { allOf: [friend] }],
              ['a then branch', { if: {}, then: friend }],
              ['a dependencies entry', { dependencies: { name: friend } }],
            ];

            it.each(siblings)('expands the property %s declares, with the $ref at the root', (_, sibling) => {
              // The branch stands beside the `$ref` rather than in the definition, so it is not inside what the
              // `$ref` expanded to
              const schema: RJSFSchema = { definitions: { Q }, $ref: '#/definitions/Q', ...sibling };
              const result = retrieveSchema({ validator: testValidator }, schema, schema, formData);
              expect(result.properties?.friend).toEqual({ $ref: '#/definitions/Q' });
              expect(retrieveProperty(testValidator, result, 'friend', schema)).toEqual(expanded);
            });

            it.each(siblings)('expands the property %s declares, with the $ref in a property', (_, sibling) => {
              const schema: RJSFSchema = {
                definitions: { Q },
                type: 'object',
                properties: { b: { $ref: '#/definitions/Q', ...sibling } },
              };
              // The schema the field of `b` is handed: its `$ref` expanded in place, with the branch still to resolve
              const b = retrieveSchema({ validator: testValidator }, schema, schema, { b: formData }).properties?.b;
              const result = retrieveSchema({ validator: testValidator }, isObject(b) ? b : {}, schema, formData);
              expect(result.properties?.friend).toEqual({ $ref: '#/definitions/Q' });
              expect(retrieveProperty(testValidator, result, 'friend', schema)).toEqual(expanded);
            });
          });
          it('collapses an OpenAPI-style discriminator pair that loops through if/then and allOf', () => {
            testValidator.setReturnValues({ isValid: [true] });
            const rootSchema: RJSFSchema = {
              definitions: {
                Pet: {
                  type: 'object',
                  properties: { petType: { type: 'string' } },
                  if: { properties: { petType: { const: 'cat' } } },
                  then: { $ref: '#/definitions/Cat' },
                },
                Cat: {
                  allOf: [
                    { $ref: '#/definitions/Pet' },
                    { type: 'object', properties: { hunts: { type: 'boolean' } } },
                  ],
                },
              },
            };
            const result = retrieveSchema({ validator: testValidator }, { $ref: '#/definitions/Pet' }, rootSchema, {
              petType: 'cat',
            });
            // `Pet` merged back in through `Cat` adds nothing, and leaves no literal `$ref` behind
            expect(result).toEqual({
              type: 'object',
              properties: { petType: { type: 'string' }, hunts: { type: 'boolean' } },
              [RJSF_REF_KEY]: '#/definitions/Pet',
            });
          });
          it('resolves a shared $ref in dependencies branches when the root is itself a $ref', () => {
            testValidator.setReturnValues({ isValid: [false, true] });
            const host: RJSFSchema = { type: 'string', title: 'Host' };
            const schema: RJSFSchema = {
              $ref: '#/definitions/Root',
              definitions: {
                host,
                Root: {
                  properties: {
                    protocol: { enum: ['A', 'B'] },
                    h: { $ref: '#/definitions/host' },
                  },
                  dependencies: {
                    protocol: {
                      oneOf: [
                        { properties: { protocol: { enum: ['A'] }, w: { $ref: '#/definitions/host' } } },
                        { properties: { protocol: { enum: ['B'] }, w: { $ref: '#/definitions/host' } } },
                      ],
                    },
                  },
                },
              },
            };
            const result = retrieveSchema({ validator: testValidator }, schema, schema, { protocol: 'B' });
            const hostResolved = { type: 'string', title: 'Host', [RJSF_REF_KEY]: '#/definitions/host' };
            expect(retrieveProperty(testValidator, result, 'h', schema)).toEqual(hostResolved);
            expect(retrieveProperty(testValidator, result, 'w', schema)).toEqual(hostResolved);
          });
          it('resolves a shared $ref in a then branch when the root is itself a $ref', () => {
            testValidator.setReturnValues({ isValid: [true] });
            const host: RJSFSchema = { type: 'string', title: 'Host' };
            const schema: RJSFSchema = {
              $ref: '#/definitions/Root',
              definitions: {
                host,
                Root: {
                  properties: { protocol: { enum: ['A', 'B'] } },
                  if: { properties: { protocol: { const: 'B' } } },
                  then: { properties: { w: { $ref: '#/definitions/host' } } },
                },
              },
            };
            const result = retrieveSchema({ validator: testValidator }, schema, schema, { protocol: 'B' });
            expect(retrieveProperty(testValidator, result, 'w', schema)).toEqual({
              type: 'string',
              title: 'Host',
              [RJSF_REF_KEY]: '#/definitions/host',
            });
          });
          it('resolves a shared $ref in an allOf entry when the root is itself a $ref', () => {
            const host: RJSFSchema = { type: 'string', title: 'Host' };
            const schema: RJSFSchema = {
              $ref: '#/definitions/Root',
              definitions: {
                host,
                Root: {
                  properties: { protocol: { enum: ['A', 'B'] } },
                  allOf: [{ properties: { w: { $ref: '#/definitions/host' } } }],
                },
              },
            };
            const result = retrieveSchema({ validator: testValidator }, schema, schema, { protocol: 'B' });
            expect(retrieveProperty(testValidator, result, 'w', schema)).toEqual({
              type: 'string',
              title: 'Host',
              [RJSF_REF_KEY]: '#/definitions/host',
            });
          });
          it.each(DEPENDENCY_SPELLINGS)('should retrieve referenced schemas (%s)', (_, spell) => {
            // Mock isValid so that withExactlyOneSubschema works as expected
            testValidator.setReturnValues({
              isValid: [
                false, // First oneOf... second !== first
                true, // Second oneOf... second === second
              ],
            });
            const schema: RJSFSchema = spell({
              type: 'object',
              properties: {
                a: { enum: ['typeA', 'typeB'] },
              },
              dependencies: {
                a: {
                  oneOf: [{ $ref: '#/definitions/needsA' }, { $ref: '#/definitions/needsB' }],
                },
              },
            });
            const rootSchema: RJSFSchema = spell({
              definitions: {
                needsA: {
                  properties: {
                    a: { enum: ['typeA'] },
                    b: { type: 'number' },
                  },
                },
                needsB: {
                  properties: {
                    a: { enum: ['typeB'] },
                    c: { type: 'boolean' },
                  },
                },
              },
            });
            const formData = { a: 'typeB' };
            expect(retrieveSchema({ validator: testValidator }, schema, rootSchema, formData)).toEqual({
              type: 'object',
              properties: {
                a: { enum: ['typeA', 'typeB'] },
                c: { type: 'boolean' },
              },
              [RJSF_REF_KEY]: '#/definitions/needsB',
            });
          });
        });
      });

      describe('dynamic', () => {
        // A list of a `dependentSchemas` entry stays under the keyword for a validator, where `dependencies` is left out
        const keptLists = (spelling: string, lists: Record<string, RJSFSchema>): RJSFSchema =>
          spelling === 'dependencies' ? {} : { dependentSchemas: lists };

        it.each(DEPENDENCY_SPELLINGS)(
          'merges the option the data matches of a oneOf none of whose options declares the key, as it merges a oneOf beside dependencies (#5407) (%s)',
          (spelling, spell) => {
            const oneOf: RJSFSchema[] = [
              { properties: { b: { type: 'string' } } },
              { properties: { c: { type: 'number' } } },
            ];
            const dependent: RJSFSchema = spell({
              type: 'object',
              properties: { a: { type: 'string' } },
              dependencies: { a: { oneOf } },
            });
            // Only `dependencies` merges a list beside it, so that half is written with it under either spelling
            const beside: RJSFSchema = {
              type: 'object',
              properties: { a: { type: 'string' } },
              oneOf,
              dependencies: { a: ['a'] },
            };
            const expected = { type: 'object', properties: { a: { type: 'string' }, b: { type: 'string' } } };
            expect(retrieveSchema({ validator: testValidator }, dependent, dependent, { a: 'x' })).toEqual({
              ...expected,
              ...keptLists(spelling, { a: { oneOf } }),
            });
            expect(retrieveSchema({ validator: testValidator }, beside, beside, { a: 'x' })).toEqual({
              ...expected,
              required: ['a'],
            });
          },
        );

        it.each(DEPENDENCY_SPELLINGS)(
          'merges an option of each of two oneOf lists none of whose options declares its key (%s)',
          (spelling, spell) => {
            const dependencies: Record<string, RJSFSchema> = {
              a: { oneOf: [{ properties: { b: { type: 'string' } } }] },
              c: { oneOf: [{ properties: { d: { type: 'string' } } }, { properties: { e: { type: 'string' } } }] },
            };
            const schema: RJSFSchema = spell({
              type: 'object',
              properties: { a: { type: 'string' }, c: { type: 'string' } },
              dependencies,
            });
            expect(retrieveSchema({ validator: testValidator }, schema, schema, { a: 'x', c: 'y' })).toEqual({
              type: 'object',
              properties: {
                a: { type: 'string' },
                c: { type: 'string' },
                b: { type: 'string' },
                d: { type: 'string' },
              },
              ...keptLists(spelling, dependencies),
            });
          },
        );

        it("merges an option of the field's own oneOf and of a dependency oneOf none of whose options declares the key", () => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: { a: { type: 'string' } },
            oneOf: [{ properties: { p: { type: 'string' } } }, { properties: { q: { type: 'string' } } }],
            dependencies: { a: { oneOf: [{ properties: { b: { type: 'string' } } }] } },
          };
          expect(retrieveSchema({ validator: testValidator }, schema, schema, { a: 'x' })).toEqual({
            type: 'object',
            properties: { a: { type: 'string' }, p: { type: 'string' }, b: { type: 'string' } },
          });
        });

        it("keeps the oneOf the field's own option offers when merging a dependency oneOf none of whose options declares the key", () => {
          const nested: RJSFSchema[] = [
            { properties: { m: { type: 'string' } } },
            { properties: { n: { type: 'number' } } },
          ];
          const schema: RJSFSchema = {
            type: 'object',
            properties: { a: { type: 'string' } },
            oneOf: [{ properties: { p: { type: 'string' } }, oneOf: nested }],
            dependencies: { a: { oneOf: [{ properties: { b: { type: 'string' } } }] } },
          };
          expect(retrieveSchema({ validator: testValidator }, schema, schema, { a: 'x' })).toEqual({
            type: 'object',
            properties: { a: { type: 'string' }, p: { type: 'string' }, b: { type: 'string' } },
            oneOf: nested,
          });
        });

        it.each(DEPENDENCY_SPELLINGS)(
          'applies the keyed option of a oneOf where only some options declare the key (%s)',
          (_, spell) => {
            // Mock isValid so that the one keyed option's condition holds
            testValidator.setReturnValues({ isValid: [true] });
            const schema: RJSFSchema = spell({
              type: 'object',
              properties: { a: { type: 'string' } },
              dependencies: {
                a: {
                  oneOf: [
                    { properties: { a: { enum: ['x'] }, b: { type: 'string' } } },
                    { properties: { c: { type: 'number' } } },
                  ],
                },
              },
            });
            expect(retrieveSchema({ validator: testValidator }, schema, schema, { a: 'x' })).toEqual({
              type: 'object',
              properties: { a: { type: 'string' }, b: { type: 'string' } },
            });
          },
        );

        it.each(DEPENDENCY_SPELLINGS)(
          'merges the option the data matches of a oneOf none of whose options declares the key, rather than the first (%s)',
          (spelling, spell) => {
            const dependencies: Record<string, RJSFSchema> = {
              a: { oneOf: [{ properties: { b: { type: 'string' } } }, { properties: { c: { type: 'number' } } }] },
            };
            const schema: RJSFSchema = spell({
              type: 'object',
              properties: { a: { type: 'string' } },
              dependencies,
            });
            expect(retrieveSchema({ validator: testValidator }, schema, schema, { a: 'x', c: 1 })).toEqual({
              type: 'object',
              properties: { a: { type: 'string' }, c: { type: 'number' } },
              ...keptLists(spelling, dependencies),
            });
          },
        );

        it.each(DEPENDENCY_SPELLINGS)(
          'drops a oneOf where only some options declare the key, its other options too, when no keyed option holds (%s)',
          (spelling, spell) => {
            // Mock isValid so that the one keyed option's condition fails
            testValidator.setReturnValues({ isValid: [false] });
            const dependencies: Record<string, RJSFSchema> = {
              mixed: {
                oneOf: [
                  { properties: { mixed: { enum: ['x'] }, b: { type: 'string' } } },
                  { properties: { c: { type: 'number' } } },
                ],
              },
            };
            const schema: RJSFSchema = spell({
              type: 'object',
              properties: { mixed: { type: 'string' } },
              dependencies,
            });
            expect(retrieveSchema({ validator: testValidator }, schema, schema, { mixed: 'z', c: 1 })).toEqual({
              type: 'object',
              properties: { mixed: { type: 'string' } },
              ...keptLists(spelling, dependencies),
            });
            expect(consoleWarnSpy).toHaveBeenCalledWith(
              `ignoring oneOf in dependencies of "mixed" because there isn't exactly one subschema that is valid`,
            );
          },
        );

        it.each(DEPENDENCY_SPELLINGS)(
          'merges the option the data matches of an anyOf, as it merges an anyOf beside dependencies (%s)',
          (spelling, spell) => {
            const anyOf: RJSFSchema[] = [
              { properties: { b: { type: 'string' } } },
              { properties: { c: { type: 'number' } } },
            ];
            const dependent: RJSFSchema = spell({
              type: 'object',
              properties: { a: { type: 'string' } },
              dependencies: { a: { anyOf } },
            });
            // Only `dependencies` merges a list beside it, so that half is written with it under either spelling
            const beside: RJSFSchema = {
              type: 'object',
              properties: { a: { type: 'string' } },
              anyOf,
              dependencies: { a: ['a'] },
            };
            const expected = { type: 'object', properties: { a: { type: 'string' }, c: { type: 'number' } } };
            expect(retrieveSchema({ validator: testValidator }, dependent, dependent, { a: 'x', c: 1 })).toEqual({
              ...expected,
              ...keptLists(spelling, { a: { anyOf } }),
            });
            expect(retrieveSchema({ validator: testValidator }, beside, beside, { a: 'x', c: 1 })).toEqual({
              ...expected,
              required: ['a'],
            });
          },
        );

        it("keeps the anyOf the field's own option offers when merging a dependency anyOf", () => {
          const nested: RJSFSchema[] = [
            { properties: { m: { type: 'string' } } },
            { properties: { n: { type: 'number' } } },
          ];
          const schema: RJSFSchema = {
            type: 'object',
            properties: { a: { type: 'string' } },
            oneOf: [{ properties: { p: { type: 'string' } }, anyOf: nested }],
            dependencies: { a: { anyOf: [{ properties: { b: { type: 'string' } } }] } },
          };
          expect(retrieveSchema({ validator: testValidator }, schema, schema, { a: 'x' })).toEqual({
            type: 'object',
            properties: { a: { type: 'string' }, p: { type: 'string' }, b: { type: 'string' } },
            anyOf: nested,
          });
        });

        it("leaves the key's own schema as it is when merging a dependency anyOf option that declares the key", () => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: { a: { type: 'string', enum: ['x', 'y'] } },
            dependencies: {
              a: {
                anyOf: [
                  { properties: { a: { enum: ['x'] }, b: { type: 'string' } } },
                  { properties: { a: { enum: ['y'] }, c: { type: 'number' } } },
                ],
              },
            },
          };
          expect(retrieveSchema({ validator: testValidator }, schema, schema, { a: 'x' })).toEqual({
            type: 'object',
            properties: { a: { type: 'string', enum: ['x', 'y'] }, b: { type: 'string' } },
          });
        });

        it("keeps the oneOf a dependency anyOf's option offers when the dependency has a oneOf of its own", () => {
          const nested: RJSFSchema[] = [
            { properties: { m: { type: 'string' } } },
            { properties: { n: { type: 'number' } } },
          ];
          const schema: RJSFSchema = {
            type: 'object',
            properties: { a: { type: 'string' } },
            dependencies: {
              a: {
                anyOf: [{ properties: { p: { type: 'string' } }, oneOf: nested }],
                oneOf: [{ properties: { b: { type: 'string' } } }],
              },
            },
          };
          expect(retrieveSchema({ validator: testValidator }, schema, schema, { a: 'x' })).toEqual({
            type: 'object',
            properties: { a: { type: 'string' }, p: { type: 'string' }, b: { type: 'string' } },
            oneOf: nested,
          });
        });

        it("merges a dependency oneOf none of whose options declares the key before the dependency's allOf, as it merges a oneOf beside dependencies", () => {
          const allOf: RJSFSchema[] = [{ properties: { z: { type: 'string' } } }];
          const oneOf: RJSFSchema[] = [{ properties: { b: { type: 'string' } } }];
          const dependent: RJSFSchema = {
            type: 'object',
            properties: { a: { type: 'string' } },
            dependencies: { a: { allOf, oneOf } },
          };
          const beside: RJSFSchema = {
            type: 'object',
            properties: { a: { type: 'string' } },
            allOf,
            oneOf,
            dependencies: { a: ['a'] },
          };
          const keysOf = (schema: RJSFSchema) =>
            Object.keys(retrieveSchema({ validator: testValidator }, schema, schema, { a: 'x' }).properties ?? {});
          expect(keysOf(dependent)).toEqual(['a', 'b', 'z']);
          expect(keysOf(beside)).toEqual(['a', 'b', 'z']);
        });

        it.each<[string, (anyOf: RJSFSchema[]) => RJSFSchema]>([
          ['allOf member', (anyOf) => ({ allOf: [{ anyOf }] })],
          ['then branch', (anyOf) => ({ if: { properties: { a: { const: 'x' } } }, then: { anyOf } })],
        ])("keeps an anyOf a dependency's %s holds, as it keeps one beside dependencies", (_, holding) => {
          const anyOf: RJSFSchema[] = [
            { properties: { b: { type: 'string' } } },
            { properties: { c: { type: 'number' } } },
          ];
          const dependent: RJSFSchema = {
            type: 'object',
            properties: { a: { type: 'string' } },
            dependencies: { a: holding(anyOf) },
          };
          const beside: RJSFSchema = {
            type: 'object',
            properties: { a: { type: 'string' } },
            ...holding(anyOf),
            dependencies: { a: ['a'] },
          };
          const expected = { type: 'object', properties: { a: { type: 'string' } }, anyOf };
          expect(retrieveSchema({ validator: testValidator }, dependent, dependent, { a: 'x' })).toEqual(expected);
          expect(retrieveSchema({ validator: testValidator }, beside, beside, { a: 'x' })).toEqual({
            ...expected,
            required: ['a'],
          });
        });

        it.each<[string, unknown]>([
          ['an empty anyOf, as it drops one', []],
          ['an anyOf that is not a list, as it keeps one', { properties: { b: { type: 'string' } } }],
        ])('treats a dependency entry offering %s beside dependencies', (_, anyOf) => {
          const dependent: RJSFSchema = JSON.parse(
            JSON.stringify({ type: 'object', properties: { a: { type: 'string' } }, dependencies: { a: { anyOf } } }),
          );
          const beside: RJSFSchema = JSON.parse(
            JSON.stringify({
              type: 'object',
              properties: { a: { type: 'string' } },
              anyOf,
              dependencies: { a: ['a'] },
            }),
          );
          const { required, ...besideResult } = retrieveSchema({ validator: testValidator }, beside, beside, {
            a: 'x',
          });
          expect(required).toEqual(['a']);
          expect(retrieveSchema({ validator: testValidator }, dependent, dependent, { a: 'x' })).toEqual(besideResult);
        });

        describe('false condition', () => {
          it.each(DEPENDENCY_SPELLINGS)('should not modify properties (%s)', (_, spell) => {
            const schema: RJSFSchema = spell({
              ...SCHEMA_AND_ONEOF_REF_DEPENDENCIES,
              properties: {
                a: { type: 'string' },
              },
              definitions: undefined,
            });
            const formData = {};
            expect(
              retrieveSchema({ validator: testValidator }, schema, spell(SCHEMA_AND_ONEOF_REF_DEPENDENCIES), formData),
            ).toEqual({
              type: 'object',
              properties: {
                a: { type: 'string' },
              },
            });
          });
        });

        describe('true condition', () => {
          it.each(DEPENDENCY_SPELLINGS)('should add `first` properties given `first` data (%s)', (_, spell) => {
            // Mock isValid so that withExactlyOneSubschema works as expected
            testValidator.setReturnValues({
              isValid: [
                true, // First dependency... first === first
                false, // Second dependency... second !== first
              ],
            });
            const schema: RJSFSchema = spell({
              ...SCHEMA_AND_ONEOF_REF_DEPENDENCIES,
              definitions: undefined,
            });
            const formData = { a: 'int' };
            expect(
              retrieveSchema({ validator: testValidator }, schema, spell(SCHEMA_AND_ONEOF_REF_DEPENDENCIES), formData),
            ).toEqual({
              type: 'object',
              properties: {
                a: { type: 'string', enum: ['int', 'bool'] },
                b: { type: 'integer' },
              },
              definitions: undefined,
              [RJSF_REF_KEY]: '#/definitions/needsA',
            });
          });

          it.each(DEPENDENCY_SPELLINGS)('should add `second` properties given `second` data (%s)', (_, spell) => {
            // Mock isValid so that withExactlyOneSubschema works as expected
            testValidator.setReturnValues({
              isValid: [
                false, // First dependency... first !== second
                true, // Second dependency... second === second
              ],
            });
            const schema: RJSFSchema = spell({
              ...SCHEMA_AND_ONEOF_REF_DEPENDENCIES,
              definitions: undefined,
            });
            const formData = { a: 'bool' };
            expect(
              retrieveSchema({ validator: testValidator }, schema, spell(SCHEMA_AND_ONEOF_REF_DEPENDENCIES), formData),
            ).toEqual({
              type: 'object',
              properties: {
                a: { type: 'string', enum: ['int', 'bool'] },
                b: { type: 'boolean' },
              },
              definitions: undefined,
              [RJSF_REF_KEY]: '#/definitions/needsB',
            });
          });

          describe('showing/hiding nested dependencies', () => {
            let schema: RJSFSchema;
            let rootSchema: RJSFSchema;
            beforeAll(() => {
              schema = SCHEMA_WITH_ONEOF_NESTED_DEPENDENCIES;
              rootSchema = { definitions: {} };
            });

            it('should not include nested dependencies that should be hidden', () => {
              // Mock isValid so that withExactlyOneSubschema works as expected
              testValidator.setReturnValues({
                isValid: [
                  false, // employee_accounts oneOf ... - fail
                  true, // update_absences first oneOf... success
                  false, // update_absences second oneOf... fail
                  false, // update_absences third oneOf... fail
                ],
              });
              const formData = {
                employee_accounts: false,
                update_absences: 'BOTH',
              };
              expect(retrieveSchema({ validator: testValidator }, schema, rootSchema, formData)).toEqual({
                type: 'object',
                properties: {
                  employee_accounts: {
                    type: 'boolean',
                    title: 'Employee Accounts',
                  },
                },
              });
              expect(consoleWarnSpy).toHaveBeenCalledWith(
                `ignoring oneOf in dependencies of "employee_accounts" because there isn't exactly one subschema that is valid`,
              );
            });

            it('should include nested dependencies that should not be hidden', () => {
              // Mock isValid so that withExactlyOneSubschema works as expected
              testValidator.setReturnValues({
                isValid: [
                  true, // employee_accounts oneOf... success
                  true, // update_absences first oneOf... success
                  false, // update_absences second oneOf... fail
                  false, // update_absences third oneOf... fail
                ],
              });
              const formData = {
                employee_accounts: true,
                update_absences: 'BOTH',
              };
              expect(retrieveSchema({ validator: testValidator }, schema, rootSchema, formData)).toEqual({
                type: 'object',
                properties: {
                  employee_accounts: {
                    type: 'boolean',
                    title: 'Employee Accounts',
                  },
                  permitted_extension: {
                    title: 'Permitted Extension',
                    type: 'integer',
                  },
                  update_absences: {
                    title: 'Update Absences',
                    type: 'string',
                    oneOf: [
                      {
                        title: 'Both',
                        const: 'BOTH',
                      },
                    ],
                  },
                },
              });
            });
          });
        });

        describe('with $ref in dependency', () => {
          it('should retrieve the referenced schema', () => {
            // Mock isValid so that withExactlyOneSubschema works as expected
            testValidator.setReturnValues({
              isValid: [
                false, // First oneOf... fail
                true, // Second oneOf... success
              ],
            });
            const schema: RJSFSchema = {
              type: 'object',
              properties: {
                a: { type: 'string', enum: ['int', 'bool'] },
              },
              dependencies: {
                a: {
                  $ref: '#/definitions/typedInput',
                },
              },
            };
            const rootSchema: RJSFSchema = {
              definitions: {
                typedInput: {
                  oneOf: [
                    {
                      properties: {
                        a: { enum: ['int'] },
                        b: { type: 'integer' },
                      },
                    },
                    {
                      properties: {
                        a: { enum: ['bool'] },
                        b: { type: 'boolean' },
                      },
                    },
                  ],
                },
              },
            };
            const formData = { a: 'bool' };
            expect(retrieveSchema({ validator: testValidator }, schema, rootSchema, formData)).toEqual({
              type: 'object',
              properties: {
                a: { type: 'string', enum: ['int', 'bool'] },
                b: { type: 'boolean' },
              },
              [RJSF_REF_KEY]: '#/definitions/typedInput',
            });
          });
        });
        describe('with oneOf in an allOf entry or a branch of the dependency', () => {
          const typedInput: RJSFSchema = {
            oneOf: [
              { properties: { a: { enum: ['int'] }, b: { type: 'integer' } } },
              { properties: { a: { enum: ['bool'] }, b: { type: 'boolean' } } },
            ],
          };
          const cases: [string, RJSFSchema, boolean[]][] = [
            ['an allOf entry', { allOf: [typedInput] }, [false, true]],
            // A boolean `if` is not put to the validator, so the options are the only checks it answers
            ['the then of an if', { if: true, then: typedInput }, [false, true]],
          ];
          it.each(cases)('applies the option the data matches from %s', (_, dependency, isValid) => {
            testValidator.setReturnValues({ isValid });
            const schema: RJSFSchema = {
              type: 'object',
              properties: { a: { type: 'string', enum: ['int', 'bool'] } },
              dependencies: { a: dependency },
            };
            expect(retrieveSchema({ validator: testValidator }, schema, schema, { a: 'bool' }).properties).toEqual({
              a: { type: 'string', enum: ['int', 'bool'] },
              b: { type: 'boolean' },
            });
          });
        });
      });
    });
    describe('allOf', () => {
      it.each([true, false])(
        'should keep a symbol an `allOf` branch defines with a getter (enumerable: %s)',
        (enumerable) => {
          const branch: RJSFSchema = { type: 'string' };
          Object.defineProperty(branch, RJSF_REF_KEY, { get: () => '#/definitions/a', enumerable });
          const schema: RJSFSchema = { allOf: [branch, { title: 'A' }] };

          expect(retrieveSchema({ validator: testValidator }, schema, {}, 'x')).toEqual({
            type: 'string',
            title: 'A',
            [RJSF_REF_KEY]: '#/definitions/a',
          });
        },
      );
      it('should merge types', () => {
        const schema: RJSFSchema = {
          allOf: [{ type: ['string', 'number', 'null'] }, { type: 'string' }],
        };
        const rootSchema: RJSFSchema = { definitions: {} };
        const formData = {};
        expect(retrieveSchema({ validator: testValidator }, schema, rootSchema, formData)).toEqual({
          type: 'string',
        });
      });
      it('should meet a single items in an allOf with each prefixItems position, as with a draft-07 tuple', () => {
        const allOf: RJSFSchema[] = [{ items: { type: 'string', minLength: 2 } }];
        const prefixed: RJSFSchema = {
          type: 'array',
          prefixItems: [{ type: 'string' }],
          items: { type: 'string' },
          allOf,
        };
        const draft07: RJSFSchema = {
          type: 'array',
          items: [{ type: 'string' }],
          additionalItems: { type: 'string' },
          allOf,
        };
        const met = { type: 'string', minLength: 2 };

        expect(retrieveSchema({ validator: testValidator }, prefixed, prefixed)).toMatchObject({
          prefixItems: [met],
          items: met,
        });
        expect(retrieveSchema({ validator: testValidator }, draft07, draft07)).toMatchObject({
          items: [met],
          additionalItems: met,
        });
      });
      it('should meet the prefixItems of two allOf entries position by position, each past its own with its items', () => {
        const schema: RJSFSchema = {
          type: 'array',
          allOf: [
            { prefixItems: [{ type: 'string' }], items: { type: 'number' } },
            { prefixItems: [true, { minimum: 1 }] },
            true,
          ],
        };

        const retrieved = retrieveSchema({ validator: testValidator }, schema, schema);
        expect(retrieved).toMatchObject({ prefixItems: [{ type: 'string' }, { type: 'number', minimum: 1 }] });
        expect(retrieved.items).toMatchObject({ type: 'number' });
      });
      it('should leave prefixItems beside a draft-07 tuple in an allOf to the draft-07 merge', () => {
        const schema: RJSFSchema = {
          type: 'array',
          allOf: [{ prefixItems: [{ type: 'string' }] }, { items: [{ type: 'number' }] }],
        };

        expect(retrieveSchema({ validator: testValidator }, schema, schema)).toMatchObject({
          prefixItems: [{ type: 'string' }],
          items: [{ type: 'number' }],
        });
      });
      it('should meet a single items into each prefixItems position though an additionalItems beside it', () => {
        const schema: RJSFSchema = {
          type: 'array',
          prefixItems: [{ type: 'string' }],
          allOf: [{ items: { minLength: 2 }, additionalItems: false }],
        };

        expect(retrieveSchema({ validator: testValidator }, schema, schema)).toMatchObject({
          prefixItems: [{ type: 'string', minLength: 2 }],
          items: { minLength: 2 },
        });
      });
      it('should leave prefixItems with an additionalItems beside them in an allOf to the draft-07 merge', () => {
        const schema: RJSFSchema = {
          type: 'array',
          allOf: [{ prefixItems: [{ type: 'string' }], additionalItems: false }, { items: { minLength: 2 } }],
        };

        expect(retrieveSchema({ validator: testValidator }, schema, schema)).toMatchObject({
          prefixItems: [{ type: 'string' }],
          items: { minLength: 2 },
        });
      });
      it('should not merge `allOf.contains` schemas', () => {
        // https://github.com/rjsf-team/react-jsonschema-form/issues/2923#issuecomment-1946034240
        const schema: RJSFSchema = {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              a: {
                type: 'string',
              },
            },
          },
          allOf: [
            {
              maxItems: 5,
            },
            {
              contains: {
                type: 'object',
                properties: {
                  a: {
                    pattern: '1',
                  },
                },
              },
            },
            {
              contains: {
                type: 'object',
                properties: {
                  a: {
                    pattern: '2',
                  },
                },
              },
            },
          ],
        };
        const rootSchema: RJSFSchema = { definitions: {} };
        const formData = {};
        expect(retrieveSchema({ validator: testValidator }, schema, rootSchema, formData)).toEqual({
          type: 'array',
          items: {
            type: 'object',
            properties: {
              a: {
                type: 'string',
              },
            },
          },
          maxItems: 5,
          contains: {
            type: 'object',
            properties: {
              a: {
                pattern: '1',
              },
            },
          },
          allOf: [
            {
              contains: {
                type: 'object',
                properties: {
                  a: {
                    pattern: '2',
                  },
                },
              },
            },
          ],
        });
      });
      it('should not merge incompatible types', () => {
        const schema: RJSFSchema = {
          allOf: [{ type: 'string' }, { type: 'boolean' }],
        };
        const rootSchema: RJSFSchema = { definitions: {} };
        const formData = {};
        expect(retrieveSchema({ validator: testValidator }, schema, rootSchema, formData)).toEqual({});
        expect(consoleWarnSpy).toHaveBeenCalledWith(
          expect.stringMatching(/could not merge subschemas in allOf/),
          expect.any(Error),
        );
      });
      it('should merge types with $ref in them', () => {
        const schema: RJSFSchema = {
          allOf: [{ $ref: '#/definitions/1' }, { $ref: '#/definitions/2' }],
        };
        const rootSchema: RJSFSchema = {
          definitions: {
            '1': { type: 'string' },
            '2': { minLength: 5 },
          },
        };
        const formData = {};
        expect(retrieveSchema({ validator: testValidator }, schema, rootSchema, formData)).toEqual({
          type: 'string',
          minLength: 5,
          [RJSF_REF_KEY]: '#/definitions/1',
        });
      });
      it('should properly merge schemas with nested allOf`s', () => {
        const schema: RJSFSchema = {
          allOf: [
            {
              type: 'string',
              allOf: [{ minLength: 2 }, { maxLength: 5 }],
            },
            {
              type: 'string',
              allOf: [{ default: 'hi' }, { minLength: 4 }],
            },
          ],
        };
        const rootSchema: RJSFSchema = { definitions: {} };
        const formData = {};
        expect(retrieveSchema({ validator: testValidator }, schema, rootSchema, formData)).toEqual({
          type: 'string',
          minLength: 4,
          maxLength: 5,
          default: 'hi',
        });
      });

      it('should use customMergeAllOf when provided', () => {
        const schema: RJSFSchema = {
          allOf: [
            {
              type: 'object',
              properties: {
                string: { type: 'string' },
              },
            },
            {
              type: 'object',
              properties: {
                number: { type: 'number' },
              },
            },
          ],
        };
        const rootSchema: RJSFSchema = { definitions: {} };
        const formData = {};
        const customMergeAllOf = vi.fn().mockReturnValue({
          type: 'object',
          properties: {
            string: { type: 'string' },
            number: { type: 'number' },
          },
        });

        expect(retrieveSchema({ validator: testValidator, customMergeAllOf }, schema, rootSchema, formData)).toEqual({
          type: 'object',
          properties: {
            string: { type: 'string' },
            number: { type: 'number' },
          },
        });
        expect(customMergeAllOf).toHaveBeenCalledWith(schema);
      });
      it('should `resolve` a draft 2020-12 schema with `$defs` property in an `allOf` block', () => {
        const schema: RJSFSchema = {
          $schema: 'http://json-schema.org/draft/2020-12/schema#',
          allOf: [
            {
              type: 'object',
              $defs: {
                string: {
                  type: 'string',
                },
              },
            },
            {
              type: 'object',
              $defs: {
                number: {
                  type: 'number',
                },
              },
            },
          ],
        };

        expect(retrieveSchema({ validator: testValidator }, schema, {}, {})).toEqual({
          $schema: 'http://json-schema.org/draft/2020-12/schema#',
          type: 'object',
          $defs: { string: { type: 'string' }, number: { type: 'number' } },
        });
      });
    });
    describe('Conditional schemas (If, Then, Else)', () => {
      it.each<[string, RJSFSchema, RJSFSchema]>([
        [
          'leaves out the then whose if: { type } names its type',
          { type: 'number', if: { type: 'number' }, then: { const: 3 } },
          { type: 'number' },
        ],
        [
          'leaves out the then whose if rejects every value it holds',
          { type: 'number', if: { type: 'object' }, then: { const: 3 } },
          { type: 'number' },
        ],
        [
          'merges neither branch of an if: { not: {} }',
          { type: 'string', if: { not: {} }, else: { const: 'z' } },
          { type: 'string' },
        ],
        [
          'merges neither branch of an if not every value it may hold meets',
          { type: 'string', if: { maxLength: 0 }, then: { title: 'empty' }, else: { const: 'z' } },
          { type: 'string' },
        ],
        [
          'merges no then of the allOf members whose ifs test the value their then pins, as no empty field meets them',
          {
            type: 'string',
            enum: ['a', 'b'],
            allOf: [
              { if: { const: 'a' }, then: { const: 'a', title: 'A' } },
              { if: { const: 'b' }, then: { const: 'b', title: 'B' } },
            ],
          },
          { type: 'string', enum: ['a', 'b'] },
        ],
        [
          'merges neither branch of an if testing the value its then pins',
          { type: 'string', enum: ['a', 'b'], if: { const: 'a' }, then: { const: 'a' }, else: { title: 'other' } },
          { type: 'string', enum: ['a', 'b'] },
        ],
      ])('for a primitive field with no data, %s (#5895)', (_name, schema, expected) => {
        // The mock validator cannot evaluate an `if`, so it answers each check as the real ones do
        testValidator.setReturnValues({ isValid: (condition, data, root) => check(condition, data, root) });
        expect(retrieveSchema({ validator: testValidator }, schema, schema)).toEqual(expected);
      });
      it.each<[string, RJSFSchema]>([
        ['a $ref', { $ref: '#/$defs/Three' }],
        ['an allOf', { allOf: [{ const: 3 }] }],
      ])(
        'for a primitive field with no data, merges neither branch of an if a value decides, so not the const one reaches through %s',
        (_name, branch) => {
          testValidator.setReturnValues({ isValid: (condition, data, root) => check(condition, data, root) });
          const context = { validator: testValidator };
          const $defs = { Three: { const: 3 } };
          const takes: RJSFSchema = { type: 'number', if: { type: 'number' }, then: branch, $defs };
          const rejects: RJSFSchema = { type: 'number', if: { type: 'object' }, then: branch, $defs };
          const constant: RJSFSchema = { type: 'number', if: {}, then: branch, $defs };
          expect(retrieveSchema(context, takes, takes).const).toBeUndefined();
          expect(retrieveSchema(context, rejects, rejects).const).toBeUndefined();
          expect(retrieveSchema(context, constant, constant).const).toBe(3);
        },
      );
      it.each<[string, RJSFSchema, RJSFSchema]>([
        [
          'merges neither branch of an if: { const } for a field with no data',
          {
            type: 'string',
            enum: ['a', 'other'],
            if: { const: 'other' },
            then: { title: 'Other' },
            else: { title: 'Pick' },
          },
          { type: 'string', enum: ['a', 'other'] },
        ],
        [
          'merges neither branch of a not of an if: { const } for a field with no data, as of every if',
          {
            type: 'string',
            enum: ['a', 'other'],
            if: { not: { const: 'other' } },
            then: { title: 'Pick' },
            else: { title: 'Other' },
          },
          { type: 'string', enum: ['a', 'other'] },
        ],
      ])('%s (#5895)', (_name, schema, expected) => {
        testValidator.setReturnValues({ isValid: (condition, data, root) => check(condition, data, root) });
        expect(retrieveSchema({ validator: testValidator }, schema, schema)).toEqual(expected);
      });
      it('merges neither branch for a number field holding NaN, as for one holding no value (#5916)', () => {
        testValidator.setReturnValues({ isValid: (condition, data, root) => check(condition, data, root) });
        const schema: RJSFSchema = {
          type: 'number',
          if: { not: { minimum: 10 } },
          then: { title: 'Small', default: 1 },
          else: { title: 'Big', default: 99 },
        };
        expect(retrieveSchema({ validator: testValidator }, schema, schema, Number.NaN)).toEqual({ type: 'number' });
        expect(retrieveSchema({ validator: testValidator }, schema, schema, 3).title).toBe('Small');
      });
      it('merges neither branch for a field with no data, and checks null data as null, in either order (#5916)', () => {
        testValidator.setReturnValues({ isValid: (condition, data, root) => check(condition, data, root) });
        const context = { validator: testValidator };
        const branches: Record<string, RJSFSchema> = {
          undefined: { type: ['string', 'null'] },
          null: { type: ['string', 'null'], const: null },
        };
        for (const order of [
          [undefined, null],
          [null, undefined],
        ]) {
          const schema: RJSFSchema = {
            type: ['string', 'null'],
            if: { type: 'null' },
            then: { const: null },
            else: { const: 'a' },
          };
          for (const data of order) {
            expect(retrieveSchema(context, schema, schema, data)).toEqual(branches[String(data)]);
          }
        }
      });
      describe('checks null data as null for the if (#5916)', () => {
        const nullOrThree = {
          if: { type: 'null' },
          then: { const: null, title: 'Then' },
          else: { const: 3, title: 'Else' },
        } satisfies RJSFSchema;
        const nullable = { type: ['number', 'null'], default: null } satisfies RJSFSchema;
        it.each<[string, RJSFSchema]>([
          ['its own if', { ...nullable, ...nullOrThree }],
          ['the if of an allOf member', { ...nullable, allOf: [nullOrThree] }],
          [
            'the if of a $ref target',
            { ...nullable, $ref: '#/$defs/NullOrThree', $defs: { NullOrThree: nullOrThree } },
          ],
        ])('%s, at the root and as a property', (_name, x) => {
          testValidator.setReturnValues({ isValid: (condition, data, root) => check(condition, data, root) });
          const context = { validator: testValidator };
          const asProperty: RJSFSchema = { type: 'object', properties: { x }, $defs: x.$defs };
          expect(retrieveSchema(context, x, x, null)).toMatchObject({ const: null, title: 'Then' });
          expect(retrieveSchema(context, x, asProperty, null)).toMatchObject({ const: null, title: 'Then' });
          expect(retrieveSchema(context, x, x, 5)).toMatchObject({ const: 3, title: 'Else' });
        });
        it('a nullable string whose if takes null', () => {
          testValidator.setReturnValues({ isValid: (condition, data, root) => check(condition, data, root) });
          const schema: RJSFSchema = {
            type: ['string', 'null'],
            default: null,
            if: { const: null },
            then: { title: 'Null' },
            else: { title: 'Text' },
          };
          expect(retrieveSchema({ validator: testValidator }, schema, schema, null).title).toBe('Null');
          expect(retrieveSchema({ validator: testValidator }, schema, schema, 'a').title).toBe('Text');
        });
        it('an object field, whose missing data is still checked as {} (#3706)', () => {
          testValidator.setReturnValues({ isValid: (condition, data, root) => check(condition, data, root) });
          const context = { validator: testValidator };
          const requiresA = (type: RJSFSchema['type']): RJSFSchema => ({
            type,
            properties: { a: { type: 'string' } },
            if: { required: ['a'] },
            then: { title: 'Has a' },
            else: { title: 'No a' },
          });
          for (const type of ['object', ['object', 'null']] satisfies RJSFSchema['type'][]) {
            const schema = requiresA(type);
            expect(retrieveSchema(context, schema, schema).title).toBe('No a');
            expect(retrieveSchema(context, schema, schema, {}).title).toBe('No a');
            expect(retrieveSchema(context, schema, schema, { a: 'x' }).title).toBe('Has a');
            // `required` constrains only objects, so `null` meets the `if`, as the validator checks it
            expect(retrieveSchema(context, schema, schema, null).title).toBe('Has a');
          }
        });
      });
      it("retrieves a handed-out option as part of its field, so an empty field's option takes neither branch (#5916)", () => {
        testValidator.setReturnValues({ isValid: (condition, data, root) => check(condition, data, root) });
        const context = { validator: testValidator };
        const conditional: RJSFSchema = { if: { maxLength: 2 }, then: { title: 'Short' }, else: { title: 'Long' } };
        const schema: RJSFSchema = { type: 'string', oneOf: [conditional, { title: 'Other' }] };
        const [option] = retrieveSchema(context, schema, schema).oneOf as RJSFSchema[];
        expect(retrieveSchema(context, option, schema)).not.toHaveProperty('title');
        expect(retrieveSchema(context, option, schema, 'ab').title).toBe('Short');
        expect(retrieveSchema(context, option, schema, 'abcd').title).toBe('Long');
        // Not handed out with its field, the option names no type, so it is checked against `{}`
        expect(retrieveSchema(context, conditional, schema).title).toBe('Short');
      });
      it("plans a handed-out option's properties with their own types, not the type of the field offering it (#5916)", () => {
        testValidator.setReturnValues({ isValid: (condition, data, root) => check(condition, data, root) });
        const context = { validator: testValidator };
        const tag: RJSFSchema = {
          enum: ['a', 'b'],
          if: { const: 'a' },
          then: { title: 'A' },
          else: { title: 'Other' },
        };
        const list: RJSFSchema = { type: 'array', if: { minItems: 1 }, then: { title: 'L1' }, else: { title: 'L0' } };
        // Matched by patterns, each property is planned with the object holding it rather than handed out as declared
        const object: RJSFSchema = { properties: { tag, list }, patternProperties: { '^t': {}, '^l': {} } };
        const titles = (view: RJSFSchema) =>
          Object.values(view.properties ?? {}).map((property) => (isObject(property) ? property.title : undefined));
        const plain = retrieveSchema(context, { type: 'object', ...object }, {});
        const schema: RJSFSchema = { type: 'object', oneOf: [object] };
        const [option] = retrieveSchema(context, schema, schema).oneOf as RJSFSchema[];
        expect(titles(plain)).toEqual([undefined, 'L1']);
        expect(titles(retrieveSchema(context, option, schema))).toEqual(titles(plain));
      });
      it('should resolve if, then', () => {
        // Mock errors so that resolveCondition works as expected
        testValidator.setReturnValues({
          isValid: [
            true, // First condition Country... USA pass
            false, // Second condition Countery... Canada fail
          ],
        });
        const rootSchema: RJSFSchema = { definitions: {} };
        const formData = {
          country: 'United States of America',
          postal_code: '20500',
        };
        expect(
          retrieveSchema({ validator: testValidator }, SCHEMA_WITH_SINGLE_CONDITION, rootSchema, formData),
        ).toEqual({
          type: 'object',
          properties: {
            country: {
              default: 'United States of America',
              enum: ['United States of America', 'Canada'],
            },
            postal_code: { pattern: '[0-9]{5}(-[0-9]{4})?' },
          },
        });
      });
      it('should resolve if, else', () => {
        // Mock errors so that resolveCondition works as expected
        testValidator.setReturnValues({
          isValid: [
            false, // First condition Country... USA fail
          ],
        });
        const rootSchema: RJSFSchema = { definitions: {} };
        const formData = {
          country: 'Canada',
          postal_code: 'K1M 1M4',
        };
        expect(
          retrieveSchema({ validator: testValidator }, SCHEMA_WITH_SINGLE_CONDITION, rootSchema, formData),
        ).toEqual({
          type: 'object',
          properties: {
            country: {
              default: 'United States of America',
              enum: ['United States of America', 'Canada'],
            },
            postal_code: { pattern: '[A-Z][0-9][A-Z] [0-9][A-Z][0-9]' },
          },
        });
      });
      it('should preserve a matched boolean false branch as an impossible schema', () => {
        testValidator.setReturnValues({
          isValid: [true],
        });
        const schema: RJSFSchema = {
          type: 'number',
          if: {
            const: 13,
          },
          then: false,
        };

        expect(retrieveSchema({ validator: testValidator }, schema, schema, 13)).toEqual({
          type: 'number',
          not: {},
        });
      });
      it('should preserve a matched boolean true branch as an empty schema', () => {
        testValidator.setReturnValues({
          isValid: [true],
        });
        const schema: RJSFSchema = {
          type: 'number',
          if: {
            const: 13,
          },
          then: true,
        };

        expect(retrieveSchema({ validator: testValidator }, schema, schema, 13)).toEqual({
          type: 'number',
        });
      });
      it('should resolve multiple conditions', () => {
        // Mock errors so that resolveCondition works as expected
        testValidator.setReturnValues({
          isValid: [
            true, // First condition animal... Cat pass
            false, // Second condition animal... Fish fail
          ],
        });
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            animal: {
              enum: ['Cat', 'Fish'],
            },
          },
          allOf: [
            {
              if: {
                properties: { animal: { const: 'Cat' } },
              },
              then: {
                properties: {
                  food: { type: 'string', enum: ['meat', 'grass', 'fish'] },
                },
              },
              required: ['food'],
            },
            {
              if: {
                properties: { animal: { const: 'Fish' } },
              },
              then: {
                properties: {
                  food: {
                    type: 'string',
                    enum: ['insect', 'worms'],
                  },
                  water: {
                    type: 'string',
                    enum: ['lake', 'sea'],
                  },
                },
                required: ['food', 'water'],
              },
            },
            {
              required: ['animal'],
            },
          ],
        };
        const rootSchema: RJSFSchema = { definitions: {} };
        const formData = {
          animal: 'Cat',
        };

        expect(retrieveSchema({ validator: testValidator }, schema, rootSchema, formData)).toEqual({
          type: 'object',
          properties: {
            animal: {
              enum: ['Cat', 'Fish'],
            },
            food: { type: 'string', enum: ['meat', 'grass', 'fish'] },
          },
          required: ['food', 'animal'],
        });
      });
      it('should resolve multiple conditions in nested allOf blocks', () => {
        // Mock errors so that resolveCondition works as expected
        testValidator.setReturnValues({
          isValid: [
            false, // First condition Animal... Cat fail
            true, // Second condition Animal... Dog pass
            false, // Third condition Breed... Alsatian fail
            true, // Fourth condition Breed... Dalmation pass
          ],
        });
        const rootSchema: RJSFSchema = { definitions: {} };
        const formData = {
          Animal: 'Dog',
          Breed: {
            BreedName: 'Dalmation',
          },
        };

        expect(
          retrieveSchema({ validator: testValidator }, SCHEMA_WITH_MULTIPLE_CONDITIONS, rootSchema, formData),
        ).toEqual({
          type: 'object',
          properties: {
            Animal: {
              default: 'Cat',
              enum: ['Cat', 'Dog'],
              title: 'Animal',
              type: 'string',
            },
            Breed: {
              properties: {
                BreedName: {
                  default: 'Alsatian',
                  enum: ['Alsatian', 'Dalmation'],
                  title: 'Breed name',
                  type: 'string',
                },
              },
              allOf: [
                {
                  if: {
                    required: ['BreedName'],
                    properties: {
                      BreedName: {
                        const: 'Alsatian',
                      },
                    },
                  },
                  then: {
                    properties: {
                      Fur: {
                        default: 'brown',
                        enum: ['black', 'brown'],
                        title: 'Fur',
                        type: 'string',
                      },
                    },
                    required: ['Fur'],
                  },
                },
                {
                  if: {
                    required: ['BreedName'],
                    properties: {
                      BreedName: {
                        const: 'Dalmation',
                      },
                    },
                  },
                  then: {
                    properties: {
                      Spots: {
                        default: 'small',
                        enum: ['large', 'small'],
                        title: 'Spots',
                        type: 'string',
                      },
                    },
                    required: ['Spots'],
                  },
                },
              ],
              required: ['BreedName'],
              title: 'Breed',
            },
          },
          required: ['Animal'],
        });
      });
      it('should resolve $ref', () => {
        // Mock errors so that resolveCondition works as expected
        testValidator.setReturnValues({
          isValid: [
            true, // First condition animal... Cat pass
            false, // Second condition animal... Fish fail
          ],
        });
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            animal: {
              enum: ['Cat', 'Fish'],
            },
          },
          allOf: [
            {
              if: {
                properties: { animal: { const: 'Cat' } },
              },
              then: {
                $ref: '#/definitions/cat',
              },
              required: ['food'],
            },
            {
              if: {
                properties: { animal: { const: 'Fish' } },
              },
              then: {
                $ref: '#/definitions/fish',
              },
            },
            {
              required: ['animal'],
            },
          ],
        };

        const rootSchema: RJSFSchema = {
          definitions: {
            cat: {
              properties: {
                food: { type: 'string', enum: ['meat', 'grass', 'fish'] },
              },
            },
            fish: {
              properties: {
                food: {
                  type: 'string',
                  enum: ['insect', 'worms'],
                },
                water: {
                  type: 'string',
                  enum: ['lake', 'sea'],
                },
              },
              required: ['food', 'water'],
            },
          },
        };

        const formData = {
          animal: 'Cat',
        };
        const schemaUtils = createSchemaUtils({ validator: testValidator }, rootSchema);

        expect(schemaUtils.retrieveSchema(schema, formData)).toEqual({
          type: 'object',
          properties: {
            animal: {
              enum: ['Cat', 'Fish'],
            },
            food: { type: 'string', enum: ['meat', 'grass', 'fish'] },
          },
          required: ['food', 'animal'],
          [RJSF_REF_KEY]: '#/definitions/cat',
        });
      });
      it('handles nested if then else', () => {
        const rootSchema: RJSFSchema = {};
        const formData = {
          country: 'USA',
          state: 'New York',
        };

        expect(
          retrieveSchema({ validator: testValidator }, SCHEMA_WITH_NESTED_CONDITIONS, rootSchema, formData),
        ).toEqual({
          type: 'object',
          properties: {
            country: {
              enum: ['USA'],
            },
            state: { type: 'string', enum: ['California', 'New York'] },
            city: {
              type: 'string',
              enum: ['New York City', 'Buffalo', 'Rochester'],
            },
          },
          required: ['country', 'state'],
        });
      });
      it.each([
        { type: 'integer', value: 0 },
        { type: 'boolean', value: false },
        { type: 'string', value: '' },
      ] as const)('evaluates the condition against a falsy $type value', ({ type, value }) => {
        const schema: RJSFSchema = {
          type,
          if: { const: value },
          then: { title: 'matched' },
          else: { title: 'unmatched' },
        };
        expect(retrieveSchema({ validator: testValidator }, schema, {}, value)).toEqual({ type, title: 'matched' });
      });
      it('evaluates an object condition against a null value as the validator does, against null (#5916)', () => {
        const schema: RJSFSchema = {
          type: ['object', 'null'],
          if: { required: ['a'] },
          then: { title: 'matched' },
          else: { title: 'unmatched' },
        };
        // The real validators ignore this and evaluate the condition: `required` constrains only objects, so `null`
        // meets it
        testValidator.setReturnValues({ isValid: (_condition, data) => data === null });
        expect(retrieveSchema({ validator: testValidator }, schema, {}, null)).toEqual({
          type: ['object', 'null'],
          title: 'matched',
        });
      });
      it('overrides the base schema with a conditional branch when merged', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            myString: {
              type: 'string',
              minLength: 5,
            },
          },
          if: true,
          then: {
            properties: {
              myString: {
                minLength: 10, // This value of minLength should override the original value
              },
            },
          },
        };
        const rootSchema: RJSFSchema = { definitions: {} };
        const formData = {};
        expect(retrieveSchema({ validator: testValidator }, schema, rootSchema, formData)).toEqual({
          type: 'object',
          properties: {
            myString: {
              type: 'string',
              minLength: 10,
            },
          },
        });
      });
    });
    describe('prototype-named dependency keys', () => {
      it('retrieveSchema() matches no dependency oneOf branch on an inherited member of its properties', () => {
        // The keyed option keeps the list a dynamic dependency, so an inherited `toString` read as a condition would
        // make two options hold and apply neither
        const schema: RJSFSchema = JSON.parse(
          '{"type":"object","dependencies":{"toString":{"oneOf":[{"properties":{"foo":{"type":"string"}}},{"properties":{"toString":{"type":"string"},"bar":{"type":"string"}}}]}}}',
        );
        const isValid = vi.fn(() => true);
        const validator = { ...testValidator, isValid };
        const result = retrieveSchema({ validator }, schema, schema, { toString: 't' });
        expect(Object.keys(result.properties ?? {})).toEqual(['bar']);
        expect(isValid).toHaveBeenCalledTimes(1);
      });

      it('retrieveSchema() merges a dependency oneOf whose options declare no inherited member it is keyed by', () => {
        const schema: RJSFSchema = JSON.parse(
          '{"type":"object","dependencies":{"toString":{"oneOf":[{"properties":{"foo":{"type":"string"}}}]}}}',
        );
        const result = retrieveSchema({ validator: testValidator }, schema, schema, { toString: 't' });
        expect(Object.keys(result.properties ?? {})).toEqual(['foo']);
        expect(result.oneOf).toBeUndefined();
      });

      it('retrieveSchema() does not apply a dependency named after an inherited member', () => {
        const schema: RJSFSchema = JSON.parse(
          '{"type":"object","properties":{"a":{"type":"string"}},"dependencies":{"toString":{"properties":{"b":{"type":"string"}}}}}',
        );
        const result = retrieveSchema({ validator: testValidator }, schema, schema, { a: 'x', toString: 't' });
        expect(Object.keys(result.properties!)).toEqual(['a']);
      });

      it('stubExistingAdditionalProperties() stubs a key a wrongly-applied dependency would suppress', () => {
        const schema: RJSFSchema = JSON.parse(
          '{"type":"object","properties":{"a":{"type":"string"}},"additionalProperties":true,"dependencies":{"toString":{"properties":{"b":{"type":"number"}}}}}',
        );
        const formData = { a: 'x', toString: 't', b: 1 };
        const result = stubExistingAdditionalProperties({ validator: testValidator }, schema, schema, formData);
        // The `toString` dependency does not apply (the schema declares no own `toString`), so `b` is not
        // declared by it and is stubbed like the data's own `toString` key
        expect(Object.keys(result.properties!)).toEqual(['a', 'toString', 'b']);
      });

      it('stubExistingAdditionalProperties() stubs a key a oneOf branch matched on an inherited member would suppress', () => {
        const schema: RJSFSchema = JSON.parse(
          '{"type":"object","properties":{"a":{"type":"string"},"toString":{"type":"string"}},"additionalProperties":true,"dependencies":{"toString":{"oneOf":[{"properties":{"b":{"type":"number"}}}]}}}',
        );
        const formData = { a: 'x', toString: 't', b: 1 };
        const result = stubExistingAdditionalProperties({ validator: testValidator }, schema, schema, formData);
        // No branch declares an own `toString`, so none matches and `b` is not declared by the dependency
        expect(Object.keys(result.properties!)).toEqual(['a', 'toString', 'b']);
      });

      it('stubExistingAdditionalProperties() joins the option patterns named like Object.prototype members as own keys', () => {
        const optionPatterns = '{"__proto__":{"type":"string"},"toString":{"type":"number"}}';
        const schema: RJSFSchema = { type: 'object', additionalProperties: true };
        const option: RJSFSchema = JSON.parse(`{"patternProperties":${optionPatterns}}`);
        const result = stubExistingAdditionalProperties({ validator: testValidator }, schema, schema, {}, option);
        expect(result.patternProperties).toEqual(JSON.parse(optionPatterns));
        expect(Object.getPrototypeOf(result.patternProperties)).toBe(Object.prototype);
      });

      it('retrieveSchema() matches no dependency oneOf option written as a $ref on an inherited member', () => {
        const schema: RJSFSchema = JSON.parse(
          '{"type":"object","definitions":{"b":{"properties":{"b":{"type":"number"}}}},"properties":{"toString":{"type":"string"}},"dependencies":{"toString":{"oneOf":[{"$ref":"#/definitions/b"},{"properties":{"toString":{"type":"string"},"c":{"type":"number"}}}]}}}',
        );
        // Every condition holds, so were the inherited `toString` read as the `$ref` option's condition, two options
        // would hold and neither be applied
        const validator = { ...testValidator, isValid: () => true };
        const result = retrieveSchema({ validator }, schema, schema, { toString: 't' });
        expect(Object.keys(result.properties ?? {})).toEqual(['toString', 'c']);
      });
    });
    describe('withPatternProperties()', () => {
      it('validates schemas with conditions inside patternProperties', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            foo: {
              type: 'object',
            },
          },
          patternProperties: {
            '^[a-z]+$': {
              type: 'object',
              properties: {
                isString: { type: 'boolean' },
              },
              allOf: [
                {
                  if: {
                    properties: { isString: { const: true } },
                  },
                  then: {
                    properties: {
                      value: {
                        type: 'string',
                      },
                    },
                  },
                },
                {
                  if: {
                    properties: { isString: { const: false } },
                  },
                  then: {
                    properties: {
                      value: {
                        type: 'number',
                      },
                    },
                  },
                },
              ],
            },
          },
        };
        const rootSchema: RJSFSchema = { definitions: {} };
        testValidator.setReturnValues({
          isValid: [true, false, true, false],
        });
        expect(
          retrieveSchema({ validator: testValidator }, schema, rootSchema, {
            foo: { isString: true },
            bar: { isString: true },
          }),
        ).toEqual({
          ...schema,
          properties: {
            foo: {
              type: 'object',
              properties: {
                isString: { type: 'boolean' },
                value: { type: 'string' },
              },
            },
            bar: {
              [ADDITIONAL_PROPERTY_FLAG]: true,
              type: 'object',
              properties: {
                isString: { type: 'boolean' },
                value: { type: 'string' },
              },
            },
          },
        });
        testValidator.setReturnValues({
          isValid: [false, true, false, true],
        });
        expect(
          retrieveSchema({ validator: testValidator }, schema, rootSchema, {
            foo: { isString: false },
            bar: { isString: false },
          }),
        ).toEqual({
          ...schema,
          properties: {
            foo: {
              type: 'object',
              properties: {
                isString: { type: 'boolean' },
                value: { type: 'number' },
              },
            },
            bar: {
              [ADDITIONAL_PROPERTY_FLAG]: true,
              type: 'object',
              properties: {
                isString: { type: 'boolean' },
                value: { type: 'number' },
              },
            },
          },
        });
      });
      it('merges all subschemas that match the patternProperties regex', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            foo: { type: 'number' },
            baz: { type: 'boolean' },
          },
          patternProperties: {
            '^foo': {
              minimum: 10,
            },
            '^foo.*': {
              maximum: 20,
            },
            '^bar': {
              multipleOf: 2,
            },
          },
        };
        const rootSchema: RJSFSchema = { definitions: {} };
        const formData = {};
        expect(retrieveSchema({ validator: testValidator }, schema, rootSchema, formData)).toEqual({
          ...schema,
          properties: {
            foo: {
              type: 'number',
              minimum: 10,
              maximum: 20,
            },
            baz: {
              type: 'boolean',
            },
          },
        });
      });
      it('resolves a $ref in a patternProperties entry for every key it matches, not just the first', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { aa: { type: 'string' }, ab: { type: 'string' } },
          patternProperties: { '^a': { $ref: '#/definitions/constrained' } },
        };
        const rootSchema: RJSFSchema = { definitions: { constrained: { minLength: 3 } } };
        // Each key resolves the shared entry in its own right: a `$ref` the key before it went through is not one
        // this key has, so a list of resolved references shared between them would leave this one unresolved
        expect(retrieveSchema({ validator: testValidator }, schema, rootSchema, {}).properties).toEqual({
          aa: { type: 'string', minLength: 3, [RJSF_REF_KEY]: '#/definitions/constrained' },
          ab: { type: 'string', minLength: 3, [RJSF_REF_KEY]: '#/definitions/constrained' },
        });
      });
      it('resolves a $ref in a patternProperties entry that a sibling property resolved first', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { aa: { $ref: '#/definitions/text' }, other: { $ref: '#/definitions/constrained' } },
          patternProperties: { '^a': { $ref: '#/definitions/constrained' } },
        };
        const rootSchema: RJSFSchema = {
          definitions: { text: { type: 'string' }, constrained: { maxLength: 7 } },
        };
        // `other` resolving the reference first must not leave `aa`'s pattern a literal `$ref` in place of its
        // constraint. `other` is handed out as it stands, for its own field to resolve
        const retrieved = retrieveSchema({ validator: testValidator }, schema, rootSchema, {});
        expect(retrieved.properties).toEqual({
          aa: { type: 'string', maxLength: 7, [RJSF_REF_KEY]: '#/definitions/text' },
          other: { $ref: '#/definitions/constrained' },
        });
        expect(retrieveProperty(testValidator, retrieved, 'other', rootSchema)).toEqual({
          maxLength: 7,
          [RJSF_REF_KEY]: '#/definitions/constrained',
        });
      });
      it('merges a pattern into a boolean property, which carries no reference of its own', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { aa: true, bb: false },
          patternProperties: { '^a': { minLength: 3 } },
        };
        // JSON Schema allows a boolean wherever a schema goes, so the key a pattern matches may hold one: `true`
        // constrains nothing and leaves the pattern's constraint, and the unmatched `false` is left as it stands
        expect(retrieveSchema({ validator: testValidator }, schema, { definitions: {} }, {}).properties).toEqual({
          aa: { minLength: 3 },
          bb: false,
        });
      });
      it('merges a pattern into a key whose own allOf already declares what the pattern does', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { foo: { allOf: [{ minLength: 2 }] }, bar: { type: 'string' } },
          patternProperties: { '^f': { minLength: 2 } },
        };
        // A merge an inner recursion level left undone is recognised by the marker that level set, not by the `allOf`
        // holding the patterns, which a schema may also declare itself. Read by shape, this key would be taken as
        // already merged and left with its `allOf` unresolved
        expect(retrieveSchema({ validator: testValidator }, schema, { definitions: {} }, {}).properties).toEqual({
          foo: { minLength: 2 },
          bar: { type: 'string' },
        });
      });
      it('merges a pattern into a key whose own allOf holds a $ref alongside what the pattern declares', () => {
        const rootSchema: RJSFSchema = {
          type: 'object',
          definitions: { Base: { type: 'string', title: 'Base' } },
          properties: { p: { allOf: [{ $ref: '#/definitions/Base' }, { maxLength: 5 }] } },
          patternProperties: { '^p': { maxLength: 5 } },
        };
        // No recursion is involved, so the `$ref` resolves and the patterns merge in. Reading the trailing entries of
        // the `allOf` as a merge already made would hand `SchemaField` the unresolved `allOf` instead
        expect(retrieveSchema({ validator: testValidator }, rootSchema, rootSchema, {}).properties!.p).toEqual({
          type: 'string',
          title: 'Base',
          maxLength: 5,
          [RJSF_REF_KEY]: '#/definitions/Base',
        });
      });
      it('keeps the properties of a schema a key refers back to when a pattern also matches that key', () => {
        const rootSchema: RJSFSchema = {
          definitions: {
            node: {
              type: 'object',
              properties: { name: { type: 'string' }, child: { $ref: '#/definitions/node' } },
              patternProperties: { '^child$': { properties: { extra: { type: 'string' } } } },
            },
          },
          $ref: '#/definitions/node',
        };
        const root = retrieveSchema({ validator: testValidator }, rootSchema, rootSchema, {});
        // The merge of the recursive key is left undone rather than resolved, since resolving it would stop at the
        // literal `$ref` and a later shallow spread would let the pattern's `properties` replace the node's own
        const child = root.properties!.child as RJSFSchema;
        const resolvedChild = retrieveSchema({ validator: testValidator }, child, rootSchema, {});
        expect(Object.keys(resolvedChild.properties!).sort()).toEqual(['child', 'extra', 'name']);
        // and the level below it resolves the same way rather than terminating by losing the recursion
        const grandchild = retrieveSchema(
          { validator: testValidator },
          resolvedChild.properties!.child as RJSFSchema,
          rootSchema,
          {},
        );
        expect(Object.keys(grandchild.properties!).sort()).toEqual(['child', 'extra', 'name']);
      });
      it('merges a pattern into a key referring back to a schema other than the one that holds it', () => {
        const rootSchema: RJSFSchema = {
          definitions: {
            A: { type: 'object', properties: { b: { $ref: '#/definitions/B' } } },
            B: {
              type: 'object',
              properties: { a: { $ref: '#/definitions/A' }, s: { type: 'string' } },
              patternProperties: { '^a$': { title: 'Pattern' } },
            },
          },
          $ref: '#/definitions/A',
        };
        const root = retrieveSchema({ validator: testValidator }, rootSchema, rootSchema, {});
        const b = retrieveProperty(testValidator, root, 'b', rootSchema, {});
        // `a` leads back to `A`, which `b` was reached through, so it is the cycle; retrieving `b` again keeps it so
        expect(b.properties?.a).toEqual({ $ref: '#/definitions/A', [RJSF_REF_CYCLE_KEY]: true });
        // Expanding it gives the pattern, as it does any other key
        const expanded = retrieveSchema(
          { validator: testValidator },
          expandRefCycle(schemaOf(b.properties?.a), rootSchema),
          rootSchema,
          {},
        );
        expect(expanded).toEqual(
          expect.objectContaining({ title: 'Pattern', properties: expect.objectContaining({ b: expect.anything() }) }),
        );
      });
      it('leaves a key an earlier retrieval stubbed out of the merge when the result is retrieved again', () => {
        const schema: RJSFSchema = {
          type: 'object',
          patternProperties: { '^k': { $id: '#money', enum: [1, 2, 5], default: 5, not: { const: 2 } } },
        };
        const formData = { k1: 1 };
        const once = retrieveSchema({ validator: testValidator }, schema, undefined, formData);
        // The stub names the type the pattern implies and leaves its `$id` out, since an `$id` copied onto every
        // sibling property would route them all to the one field registered under it
        expect(once.properties!.k1).not.toHaveProperty('$id');
        // A custom field may retrieve the schema `SchemaField` retrieved before handing it to `ObjectField`, so a stub
        // left in the merge would be merged with the very patterns it was built from and take all of that back on the
        // second pass
        expect(retrieveSchema({ validator: testValidator }, once, undefined, formData)).toEqual(once);
      });
    });
    describe('an object naming no additionalProperties', () => {
      const schema: RJSFSchema = { type: 'object', properties: { a: { type: 'string' } } };
      const formData = { a: 'x', extra: 'y' };
      const allowing = { validator: testValidator, additionalPropertiesWhenAbsent: 'allow' } as const;
      it('stubs the extra keys of the data only where the context allows them, whichever it was asked under first', () => {
        // The view of an object that stubs nothing is memoized, so asking under 'forbid' first would otherwise hand
        // the same view back under 'allow'
        expect(Object.keys(retrieveSchema({ validator: testValidator }, schema, schema, formData).properties!)).toEqual(
          ['a'],
        );
        expect(retrieveSchema(allowing, schema, schema, formData).properties).toEqual({
          a: { type: 'string' },
          extra: { type: 'string', [ADDITIONAL_PROPERTY_FLAG]: true, [GUESSED_TYPE_FLAG]: true },
        });
        expect(Object.keys(retrieveSchema({ validator: testValidator }, schema, schema, formData).properties!)).toEqual(
          ['a'],
        );
      });
      it('stubs the extra keys of each data for an object naming no keyword at all, rather than the first it saw', () => {
        // Such a schema merges nothing and holds no subschemas, so its view would otherwise be memoized by schema alone
        const bare: RJSFSchema = { type: 'object' };
        expect(Object.keys(retrieveSchema(allowing, bare, bare, { k: 'v' }).properties!)).toEqual(['k']);
        expect(Object.keys(retrieveSchema(allowing, bare, bare, { j: 'v' }).properties!)).toEqual(['j']);
        expect(retrieveSchema({ validator: testValidator }, bare, bare, { j: 'v' })).toEqual(bare);
      });
      it('keeps one view for the data holding no extra key, and stubs the keys of data holding some', () => {
        const object: RJSFSchema = { type: 'object', properties: { a: { type: 'string' }, b: { type: 'string' } } };
        const view = retrieveSchema(allowing, object, object, { a: 'x' });
        expect(retrieveSchema(allowing, object, object, { a: 'y', b: 'z' })).toBe(view);
        expect(Object.keys(retrieveSchema(allowing, object, object, { a: 'y', e: 'z' }).properties!)).toEqual([
          'a',
          'b',
          'e',
        ]);
        expect(retrieveSchema(allowing, object, object, { b: 'z' })).toBe(view);
      });
      it('stubs no extra key of an object whose unevaluatedProperties forbids them, whatever the context allows', () => {
        const closed: RJSFSchema = { ...schema, unevaluatedProperties: false };
        expect(Object.keys(retrieveSchema(allowing, closed, closed, formData).properties!)).toEqual(['a']);
      });
      it('merges an option beside dependencies whose properties name nothing only where the context allows extra keys', () => {
        const dependent: RJSFSchema = {
          type: 'object',
          properties: { kind: { type: 'string' } },
          dependencies: { kind: ['kind'] },
          oneOf: [
            { title: 'open', properties: {} },
            { title: 'b', properties: { b: { type: 'string' } } },
          ],
        };
        const data = { b: 'x' };
        const forbidding = { validator: testValidator };
        // Each setting is asked twice, so a plan memoized under the other would hand back its option
        expect(retrieveSchema(forbidding, dependent, dependent, data).title).toBe('b');
        expect(retrieveSchema(allowing, dependent, dependent, data).title).toBe('open');
        expect(retrieveSchema(forbidding, dependent, dependent, data).title).toBe('b');
        expect(retrieveSchema(allowing, dependent, dependent, data).title).toBe('open');
      });
    });
    describe('stubExistingAdditionalProperties()', () => {
      it("resolves the subschema of the one pattern a key matches for the key's data", () => {
        const schema: RJSFSchema = {
          type: 'object',
          patternProperties: { '^a': { if: { type: 'number' }, then: { type: 'number' }, else: { type: 'string' } } },
        };
        expect(retrieveSchema({ validator: testValidator }, schema, schema, { ab: 5 }).properties?.ab).toEqual({
          type: 'number',
          [ADDITIONAL_PROPERTY_FLAG]: true,
        });
      });
      it('stubs a key an option declares when no option is selected', () => {
        const schema: RJSFSchema = {
          type: 'object',
          additionalProperties: { type: 'string' },
          anyOf: [{ properties: { count: { type: 'number' } } }],
        };
        expect(
          retrieveSchema({ validator: testValidator }, schema, schema, { count: 1, other: 'o' }).properties,
        ).toEqual({
          count: { type: 'string', [ADDITIONAL_PROPERTY_FLAG]: true },
          other: { type: 'string', [ADDITIONAL_PROPERTY_FLAG]: true },
        });
      });
      it('stubs the extra keys of an option a field offers without an object field of its own beside it', () => {
        const option: RJSFSchema = {
          type: 'object',
          properties: { id: { type: 'string' } },
          additionalProperties: { type: 'string' },
        };
        const schema: RJSFSchema = { type: 'object', properties: { v: { oneOf: [option, { type: 'number' }] } } };
        const formData = { id: 'a', extra: 'x' };
        const context = { validator: testValidator };
        const offered = schemaOf(retrieveSchema(context, schema, schema, { v: formData }).properties?.v);
        // As `SchemaField` reads it: the field offering the option first, then the option out of that field
        const field = retrieveSchema(context, offered, schema, formData);
        const shown = retrieveSchema(context, schemaOf(field.oneOf?.[0]), schema, formData);
        expect(shown.properties).toEqual({
          id: { type: 'string' },
          extra: { type: 'string', [ADDITIONAL_PROPERTY_FLAG]: true },
        });
      });
      it('leaves a key the selected option declares to it, and stubs the others once (#5461)', () => {
        const schema: RJSFSchema = {
          type: 'object',
          unevaluatedProperties: { type: 'string' },
          anyOf: [
            { title: 'A', properties: { a: { type: 'string' } } },
            { title: 'B', properties: { a: { type: 'string' }, b: { type: 'number' } } },
          ],
        };
        const formData = { a: 'x', b: 2 };
        expect(retrieveSchema({ validator: testValidator }, schema, schema, formData, false, 1).properties).toEqual({});
        expect(retrieveSchema({ validator: testValidator }, schema, schema, formData, false, 0).properties).toEqual({
          b: { type: 'string', [ADDITIONAL_PROPERTY_FLAG]: true },
        });
      });
      it('leaves the extra keys to a selected option offering options of its own, whose own field takes them', () => {
        const schema: RJSFSchema = {
          type: 'object',
          additionalProperties: true,
          patternProperties: { '^p': { type: 'number' } },
          oneOf: [{ title: 'A', oneOf: [{ title: 'A1', properties: { x: { type: 'string' } } }] }],
        };
        const view = retrieveSchema({ validator: testValidator }, schema, schema, { x: 'a', p1: 1 }, false, 0);
        // A's field renders beside A1, and does not know `x` from an extra key until A1 is selected there
        expect(view.properties).toBeUndefined();
        expect(view.additionalProperties).toBeUndefined();
        expect(view.patternProperties).toBeUndefined();
        expect(Reflect.get(view, EXTRA_KEYS_ELSEWHERE_FLAG)).toBe(true);
      });
      it("leaves the extra keys of an option's options to the option where it names no type, as an object's option", () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { p: { type: 'string' } },
          oneOf: [{ title: 'A', oneOf: [{ title: 'A1', additionalProperties: { type: 'string' } }] }],
        };
        const formData = { p: '1', extra: 'e' };
        const context = { validator: testValidator };
        // As `SchemaField` reads it: each option retrieved out of the view of the field offering it
        const view = retrieveSchema(context, schema, schema, formData);
        const a = retrieveSchema(context, schemaOf(view.oneOf?.[0]), schema, formData);
        const a1 = retrieveSchema(context, schemaOf(a.oneOf?.[0]), schema, formData);
        // A is rendered with the object's type, so its field renders beside A1 and stubs the extra keys of the two
        expect(a1.properties).toBeUndefined();
      });
      it('leaves the properties the fields above declare to them, in the field of an option taking their extra keys', () => {
        const nested: RJSFSchema = {
          title: 'A',
          properties: { q: { type: 'string' } },
          oneOf: [{ title: 'A1', oneOf: [{ title: 'A2', properties: { x: { type: 'string' } } }] }],
        };
        const schema: RJSFSchema = {
          type: 'object',
          properties: { p: { type: 'string' } },
          additionalProperties: true,
          oneOf: [nested],
        };
        const formData = { p: '1', q: '2', x: 'a', extra: 'e' };
        const context = { validator: testValidator };
        // Retrieved without an option, as the field holding the options is, so its own view stubs every extra key
        const parent = retrieveSchema(context, schema, schema, formData);
        const a = retrieveSchema(context, getRenderedOptionSchema(parent, nested), schema, formData);
        const a1 = retrieveSchema(
          context,
          getRenderedOptionSchema(a, a.oneOf![0] as RJSFSchema),
          schema,
          formData,
          false,
          0,
        );
        expect(Object.keys(a1.properties!)).toEqual(['extra']);
      });
      it('describes an extra key by each level apart, in the field of an option taking the extra keys of the object', () => {
        const nested: RJSFSchema = {
          title: 'A',
          additionalProperties: false,
          oneOf: [{ title: 'A1', properties: { x: { type: 'string' } } }],
        };
        const schema: RJSFSchema = { type: 'object', patternProperties: { '^p': { type: 'number' } }, oneOf: [nested] };
        const formData = { x: 'a', p1: 1 };
        const context = { validator: testValidator };
        const parent = retrieveSchema(context, schema, schema, formData);
        const a = retrieveSchema(context, getRenderedOptionSchema(parent, nested), schema, formData, false, 0);
        // The object's pattern describes `p1`, but A forbids it, as validation does
        expect(a.properties!.p1).toEqual({ type: 'null', [ADDITIONAL_PROPERTY_FLAG]: true });
      });
      it("describes a key the option allows without describing it by the object's own keyword (#5462)", () => {
        const db: RJSFSchema = {
          type: 'object',
          properties: { host: { type: 'string' }, port: { type: 'number' } },
        };
        const schema: RJSFSchema = {
          type: 'object',
          additionalProperties: db,
          anyOf: [{ title: 'A', patternProperties: { '^x-': { type: 'string' } } }],
        };
        const formData = { db: { host: 'h', port: 1 } };
        expect(retrieveSchema({ validator: testValidator }, schema, schema, formData, false, 0).properties).toEqual({
          db: { ...db, [ADDITIONAL_PROPERTY_FLAG]: true },
        });
      });
      it('joins the extra-key keywords of the object and the option, forbidding a key either forbids', () => {
        const schema: RJSFSchema = {
          type: 'object',
          additionalProperties: { type: 'string' },
          oneOf: [
            { patternProperties: { '^x-': { minLength: 2 } }, additionalProperties: false },
            { additionalProperties: { maxLength: 3 } },
          ],
        };
        const formData = { 'x-a': 'v', other: 'o' };
        expect(retrieveSchema({ validator: testValidator }, schema, schema, formData, false, 0).properties).toEqual({
          'x-a': { type: 'string', minLength: 2, [ADDITIONAL_PROPERTY_FLAG]: true },
          other: { type: 'null', [ADDITIONAL_PROPERTY_FLAG]: true },
        });
        expect(retrieveSchema({ validator: testValidator }, schema, schema, formData, false, 1).properties).toEqual({
          'x-a': { type: 'string', maxLength: 3, [ADDITIONAL_PROPERTY_FLAG]: true },
          other: { type: 'string', maxLength: 3, [ADDITIONAL_PROPERTY_FLAG]: true },
        });
        const both: RJSFSchema = {
          type: 'object',
          patternProperties: { '^x-': { type: 'string' } },
          unevaluatedProperties: { type: 'string' },
          anyOf: [{ patternProperties: { '^x-': { maxLength: 3 }, '^y-': { minLength: 1 } } }],
        };
        const joined = retrieveSchema({ validator: testValidator }, both, both, { 'x-a': 'v' }, false, 0);
        expect(joined.patternProperties).toEqual({
          '^x-': { allOf: [{ type: 'string' }, { maxLength: 3 }] },
          '^y-': { minLength: 1 },
        });
        expect(joined.unevaluatedProperties).toEqual({ type: 'string' });
      });
      it('describes a key by the object and by the option apart, so neither one allowing it lifts the other forbidding it', () => {
        const formData = { x1: 'v' };
        const forbiddingOption: RJSFSchema = { properties: { b: { type: 'string' } }, unevaluatedProperties: false };
        const optionForbids: RJSFSchema = {
          type: 'object',
          properties: { a: { type: 'string' } },
          additionalProperties: { type: 'string' },
          oneOf: [forbiddingOption],
        };
        const objectForbids: RJSFSchema = {
          type: 'object',
          properties: { a: { type: 'string' } },
          additionalProperties: false,
          oneOf: [{ patternProperties: { '^x': { type: 'string' } } }],
        };
        const optionForbidsBesidePattern: RJSFSchema = {
          type: 'object',
          properties: { a: { type: 'string' } },
          patternProperties: { '^x': { type: 'string' } },
          oneOf: [{ properties: { a: {} }, additionalProperties: false }],
        };
        for (const schema of [optionForbids, objectForbids, optionForbidsBesidePattern]) {
          expect(
            retrieveSchema({ validator: testValidator }, schema, schema, formData, false, 0).properties?.x1,
          ).toEqual({ type: 'null', [ADDITIONAL_PROPERTY_FLAG]: true });
        }
      });
      it("leaves a key the option evaluates out of the object's unevaluatedProperties", () => {
        const formData = { x: 'hi', 'p-1': 'v' };
        const schema: RJSFSchema = {
          type: 'object',
          unevaluatedProperties: false,
          oneOf: [{ additionalProperties: { type: 'string' } }, { patternProperties: { '^p-': { type: 'string' } } }],
        };
        const describedByRest = retrieveSchema({ validator: testValidator }, schema, schema, formData, false, 0);
        expect(describedByRest.properties).toEqual({
          x: { type: 'string', [ADDITIONAL_PROPERTY_FLAG]: true },
          'p-1': { type: 'string', [ADDITIONAL_PROPERTY_FLAG]: true },
        });
        expect(getAdditionalPropertySchema(describedByRest, 'newKey')).toEqual({ type: 'string' });
        const describedByPattern = retrieveSchema({ validator: testValidator }, schema, schema, formData, false, 1);
        expect(describedByPattern.properties).toEqual({
          x: { type: 'null', [ADDITIONAL_PROPERTY_FLAG]: true },
          'p-1': { type: 'string', [ADDITIONAL_PROPERTY_FLAG]: true },
        });
        expect(getAdditionalPropertySchema(describedByPattern, 'p-2')).toEqual({ type: 'string' });
        expect(getAdditionalPropertySchema(describedByPattern, 'newKey')).toBe(false);
      });
      it('describes a new key of the joined field as it stubs an existing one', () => {
        const schema: RJSFSchema = {
          type: 'object',
          patternProperties: { '^x': { type: 'string' } },
          oneOf: [{ properties: { a: { type: 'string' } }, additionalProperties: false }],
        };
        const field = retrieveSchema({ validator: testValidator }, schema, schema, { a: 'v', xa: 'hi' }, false, 0);
        expect(field.properties?.xa).toEqual({ type: 'null', [ADDITIONAL_PROPERTY_FLAG]: true });
        expect(getAdditionalPropertySchema(field, 'xb')).toBe(false);
      });
      it('stubs the extra keys an option alone describes with the object, and none for the option itself', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { name: { type: 'string' } },
          oneOf: [{ additionalProperties: { type: 'number' } }, true],
        };
        const formData = { name: 'n', k: 1 };
        const field = retrieveSchema({ validator: testValidator }, schema, schema, formData, false, 0);
        expect(field.properties).toEqual({
          name: { type: 'string' },
          // Recorded for the warnings, which name the key's schema after the option describing it
          k: { type: 'number', [ADDITIONAL_PROPERTY_FLAG]: true, [EXTRA_KEY_OPTION_KEY]: 'oneOf[0]' },
        });
        // The field takes the option's extra-key keyword, which its add button and the seed of a new key read
        expect(field.additionalProperties).toEqual({ type: 'number' });
        // The option the field offers is handed out without stubs: the field stubs the keys with it
        const option = schemaOf(field.oneOf?.[0]);
        expect(retrieveSchema({ validator: testValidator }, option, schema, formData).properties).toBeUndefined();
        // A boolean option allows every key without describing it
        expect(retrieveSchema({ validator: testValidator }, schema, schema, formData, false, 1).properties).toEqual({
          name: { type: 'string' },
        });
      });
      it('does not stub a key a selected option written as a $ref with properties beside it declares through its definition', () => {
        const root: RJSFSchema = {
          definitions: { Pet: { type: 'object', properties: { name: { type: 'string' } } } },
          type: 'object',
          additionalProperties: { type: 'string' },
          anyOf: [{ $ref: '#/definitions/Pet', properties: { meow: { type: 'string' } } }],
        };
        const name = retrieveSchema({ validator: testValidator }, root, root, { name: 'x' }, false, 0).properties?.name;
        expect(isObject(name) && Reflect.get(name, ADDITIONAL_PROPERTY_FLAG)).toBeFalsy();
      });
      it('deals with undefined formData', () => {
        const schema: RJSFSchema = { type: 'string' };
        expect(stubExistingAdditionalProperties({ validator: testValidator }, schema)).toEqual({
          ...schema,
          properties: {},
        });
      });
      it('deals with non-object formData', () => {
        const schema: RJSFSchema = { type: 'string' };
        expect(stubExistingAdditionalProperties({ validator: testValidator }, schema, undefined, [])).toEqual({
          ...schema,
          properties: {},
        });
      });
      it('has property keys that match formData, additionalProperties is boolean', () => {
        const schema: RJSFSchema = {
          additionalProperties: true,
        };
        const formData = { bar: 1, baz: false, foo: 'str' };
        expect(stubExistingAdditionalProperties({ validator: testValidator }, schema, undefined, formData)).toEqual({
          ...schema,
          properties: {
            bar: {
              type: 'number',
              [ADDITIONAL_PROPERTY_FLAG]: true,
              [GUESSED_TYPE_FLAG]: true,
            },
            baz: {
              type: 'boolean',
              [ADDITIONAL_PROPERTY_FLAG]: true,
              [GUESSED_TYPE_FLAG]: true,
            },
            foo: {
              type: 'string',
              [ADDITIONAL_PROPERTY_FLAG]: true,
              [GUESSED_TYPE_FLAG]: true,
            },
          },
        });
      });
      it('has property keys that match schema AND formData, additionalProperties is boolean', () => {
        const schema: RJSFSchema = {
          properties: {
            foo: { type: 'string' },
            bar: { type: 'number' },
          },
          additionalProperties: true,
        };
        const formData = { foo: 'blah', bar: 1, baz: true };
        expect(stubExistingAdditionalProperties({ validator: testValidator }, schema, undefined, formData)).toEqual({
          ...schema,
          properties: {
            ...schema.properties,
            baz: {
              type: 'boolean',
              [ADDITIONAL_PROPERTY_FLAG]: true,
              [GUESSED_TYPE_FLAG]: true,
            },
          },
        });
      });
      it('has additionalProperties of type number', () => {
        const schema: RJSFSchema = {
          additionalProperties: { type: 'number' },
        };
        const formData = { bar: 1 };
        expect(stubExistingAdditionalProperties({ validator: testValidator }, schema, undefined, formData)).toEqual({
          ...schema,
          properties: {
            bar: {
              ...(schema.additionalProperties as object),
              [ADDITIONAL_PROPERTY_FLAG]: true,
            },
          },
        });
      });
      it('has additionalProperties of empty object', () => {
        const schema: RJSFSchema = {
          additionalProperties: {},
        };
        const formData = { foo: 'blah', bar: 1, baz: true };
        expect(stubExistingAdditionalProperties({ validator: testValidator }, schema, undefined, formData)).toEqual({
          ...schema,
          properties: {
            foo: {
              type: 'string',
              [ADDITIONAL_PROPERTY_FLAG]: true,
              [GUESSED_TYPE_FLAG]: true,
            },
            bar: {
              type: 'number',
              [ADDITIONAL_PROPERTY_FLAG]: true,
              [GUESSED_TYPE_FLAG]: true,
            },
            baz: {
              type: 'boolean',
              [ADDITIONAL_PROPERTY_FLAG]: true,
              [GUESSED_TYPE_FLAG]: true,
            },
          },
        });
      });
      it('has additionalProperties that constrains the value without naming a type', () => {
        const schema: RJSFSchema = {
          additionalProperties: { enum: ['a', 'b'] },
        };
        const formData = { foo: 'a' };
        // The stub takes the guessed type and keeps the constraint, but is NOT marked as guessed: the schema
        // constrains the value, so the fallback UI must not offer it every other type
        expect(stubExistingAdditionalProperties({ validator: testValidator }, schema, undefined, formData)).toEqual({
          ...schema,
          properties: {
            foo: {
              enum: ['a', 'b'],
              type: 'string',
              [ADDITIONAL_PROPERTY_FLAG]: true,
            },
          },
        });
      });
      it('has additionalProperties that only annotates the value', () => {
        const schema: RJSFSchema = {
          additionalProperties: { title: 'Anything', description: 'Any type at all', $comment: 'unconstrained' },
        };
        const formData = { foo: 'a' };
        // Annotations say nothing about the value, so the property is still free to hold anything and the stub is
        // marked as guessed, letting the fallback UI offer every type
        expect(stubExistingAdditionalProperties({ validator: testValidator }, schema, undefined, formData)).toEqual({
          ...schema,
          properties: {
            foo: {
              title: 'Anything',
              description: 'Any type at all',
              $comment: 'unconstrained',
              type: 'string',
              [ADDITIONAL_PROPERTY_FLAG]: true,
              [GUESSED_TYPE_FLAG]: true,
            },
          },
        });
      });
      it('has additionalProperties that only annotates or identifies the value in other ways', () => {
        const annotations: RJSFSchema = {
          default: '',
          examples: ['a'],
          readOnly: true,
          writeOnly: false,
          deprecated: true,
          $id: 'https://example.com/anything',
          $schema: 'http://json-schema.org/draft-07/schema#',
        };
        const schema: RJSFSchema = { additionalProperties: annotations };
        const formData = { foo: 'a' };
        // None of these is an assertion about the value either, so a `default` or `readOnly` alone must not cost the
        // property the types it is free to hold. The identifiers are not copied, since every stubbed sibling would
        // otherwise share them
        const { $id, $schema, ...copiedAnnotations } = annotations;
        expect(stubExistingAdditionalProperties({ validator: testValidator }, schema, undefined, formData)).toEqual({
          ...schema,
          properties: {
            foo: {
              ...copiedAnnotations,
              type: 'string',
              [ADDITIONAL_PROPERTY_FLAG]: true,
              [GUESSED_TYPE_FLAG]: true,
            },
          },
        });
      });
      it('has additionalProperties with keywords that assert nothing about the value', () => {
        const schema: RJSFSchema = {
          additionalProperties: {
            $defs: { name: { type: 'string' } },
            contentMediaType: 'text/plain',
            contentEncoding: 'base64',
            'x-unknown': true,
          } as RJSFSchema,
        };
        const formData = { foo: 'a' };
        // A container, a content annotation or a keyword not known at all must not lock the property's type in place
        const stub = stubExistingAdditionalProperties({ validator: testValidator }, schema, undefined, formData)
          .properties!.foo as RJSFSchema;
        expect(GUESSED_TYPE_FLAG in stub).toBe(true);
        expect(stub.type).toBe('string');
        // The `$ref` that would reach into a container is dropped, so copying the container into every property
        // would hand each of them an unreachable copy for `hashObject()` and `deepEquals()` to walk
        expect('$defs' in stub).toBe(false);
        expect(stub.contentMediaType).toBe('text/plain');
      });
      it('has additionalProperties with containers that no stub carries a copy of', () => {
        const schema: RJSFSchema = {
          additionalProperties: {
            title: 'Anything',
            $defs: { name: { type: 'string' } },
            definitions: { other: { type: 'number' } },
          },
        };
        const formData = { foo: 'a', bar: 1 };

        expect(stubExistingAdditionalProperties({ validator: testValidator }, schema, undefined, formData)).toEqual({
          ...schema,
          properties: {
            foo: { title: 'Anything', type: 'string', [ADDITIONAL_PROPERTY_FLAG]: true, [GUESSED_TYPE_FLAG]: true },
            bar: { title: 'Anything', type: 'number', [ADDITIONAL_PROPERTY_FLAG]: true, [GUESSED_TYPE_FLAG]: true },
          },
        });
      });
      it('has additionalProperties that identifies the subschema beside the keywords naming the type', () => {
        const schema: RJSFSchema = {
          additionalProperties: { $id: '#money', $defs: { other: { type: 'number' } }, enum: [1, 2, 5] },
        };
        const formData = { foo: 1, bar: 5 };
        // The stub is built once per property key whatever named its type, so an identifier every sibling would share
        // and a container every sibling would carry an unreachable copy of are left out of this stub as much as out of
        // one built from the data
        expect(stubExistingAdditionalProperties({ validator: testValidator }, schema, undefined, formData)).toEqual({
          ...schema,
          properties: {
            foo: { enum: [1, 2, 5], type: 'number', [ADDITIONAL_PROPERTY_FLAG]: true },
            bar: { enum: [1, 2, 5], type: 'number', [ADDITIONAL_PROPERTY_FLAG]: true },
          },
        });
      });
      it('has additionalProperties with a ref that names no type', () => {
        const schema: RJSFSchema = { additionalProperties: { $ref: '#/definitions/email' } };
        const rootSchema: RJSFSchema = { definitions: { email: { format: 'email' } } };
        const formData = { bar: 'blah' };
        // The marker naming the definition the property was described through survives the stub, so `resolveUiSchema()`
        // applies that definition's `ui:definitions` entry to the property as it does for one whose definition names a
        // type
        expect(stubExistingAdditionalProperties({ validator: testValidator }, schema, rootSchema, formData)).toEqual({
          ...schema,
          properties: {
            bar: {
              format: 'email',
              type: 'string',
              [ADDITIONAL_PROPERTY_FLAG]: true,
              [RJSF_REF_KEY]: '#/definitions/email',
            },
          },
        });
      });
      it('has anyOf options of which only some declare a property', () => {
        const schema: RJSFSchema = {
          additionalProperties: { type: 'string' },
          anyOf: [
            true,
            { type: 'object' },
            { properties: { kind: { type: 'string' } }, anyOf: [{ properties: { deep: { type: 'number' } } }] },
          ],
        };
        const formData = { kind: 'a', deep: 1 };
        // A name the other options don't declare is stubbed all the same: the option on screen is the user's to choose,
        // and under one that declares none of these names the value would have no field to be edited or removed with.
        // An option that is not a schema at all, and one that declares no properties, declare nothing
        expect(stubExistingAdditionalProperties({ validator: testValidator }, schema, undefined, formData)).toEqual({
          ...schema,
          properties: {
            kind: { type: 'string', [ADDITIONAL_PROPERTY_FLAG]: true },
            deep: { type: 'string', [ADDITIONAL_PROPERTY_FLAG]: true },
          },
        });
      });
      it('has an anyOf option whose reference names no definition', () => {
        const schema: RJSFSchema = { additionalProperties: true, oneOf: [{ $ref: '#/definitions/missing' }] };
        const rootSchema: RJSFSchema = { definitions: {} };
        const formData = { other: true };
        // A reference naming no definition declares nothing, as the option holding it does until whatever resolves it
        // to render it reports the broken reference
        expect(stubExistingAdditionalProperties({ validator: testValidator }, schema, rootSchema, formData)).toEqual({
          ...schema,
          properties: {
            other: { type: 'boolean', [ADDITIONAL_PROPERTY_FLAG]: true, [GUESSED_TYPE_FLAG]: true },
          },
        });
      });
      it('has an anyOf option whose reference names a boolean definition', () => {
        const schema: RJSFSchema = { additionalProperties: true, oneOf: [{ $ref: '#/definitions/anything' }] };
        const rootSchema: RJSFSchema = { definitions: { anything: true } };
        const formData = { other: true };
        // A definition that is simply `true` declares no property either
        expect(stubExistingAdditionalProperties({ validator: testValidator }, schema, rootSchema, formData)).toEqual({
          ...schema,
          properties: {
            other: { type: 'boolean', [ADDITIONAL_PROPERTY_FLAG]: true, [GUESSED_TYPE_FLAG]: true },
          },
        });
      });
      it('has a property name that is also a name on Object.prototype', () => {
        const schema: RJSFSchema = { additionalProperties: { type: 'string' } };
        const formData = { constructor: 'c', toString: 't' };
        // The declared names are read as own names, so a key called `constructor` or `toString` is stubbed rather than
        // left as a value with no field to edit or remove it with
        expect(stubExistingAdditionalProperties({ validator: testValidator }, schema, undefined, formData)).toEqual({
          ...schema,
          properties: {
            constructor: { type: 'string', [ADDITIONAL_PROPERTY_FLAG]: true },
            toString: { type: 'string', [ADDITIONAL_PROPERTY_FLAG]: true },
          },
        });
      });
      it('has an option declaring a name through a dependency the data leaves out', () => {
        const schema: RJSFSchema = {
          additionalProperties: { type: 'string' },
          oneOf: [
            {
              properties: { kind: { type: 'string' } },
              dependencies: {
                kind: { properties: { extra: { type: 'number' } } },
                absent: { properties: { unreached: { type: 'number' } } },
              },
            },
          ],
        };
        const formData = { extra: 3, unreached: 4 };
        // A dependency is read on the terms it is applied on: the data has neither key, and `absent` is not a property
        // the option declares, so neither dependency is merged in and the names they declare are the object's to stub
        expect(stubExistingAdditionalProperties({ validator: testValidator }, schema, schema, formData)).toEqual({
          ...schema,
          properties: {
            extra: { type: 'string', [ADDITIONAL_PROPERTY_FLAG]: true },
            unreached: { type: 'string', [ADDITIONAL_PROPERTY_FLAG]: true },
          },
        });
      });
      it('reads a $ref to a boolean definition as naming nothing', () => {
        const rootSchema: RJSFSchema = {
          definitions: { yes: true },
          type: 'object',
          additionalProperties: { type: 'number' },
          anyOf: [{ $ref: '#/definitions/yes', properties: { b: { type: 'string' } } }],
        };
        expect(
          stubExistingAdditionalProperties({ validator: testValidator }, rootSchema, rootSchema, { a: 1 }).properties,
        ).toEqual({ a: { type: 'number', [ADDITIONAL_PROPERTY_FLAG]: true } });
      });
      it('has an option declaring names through a dependency spelled as a $ref with properties beside it', () => {
        const rootSchema: RJSFSchema = {
          definitions: {
            dep: {
              properties: { named: { type: 'string' } },
              oneOf: [{ properties: { kind: { enum: ['x'] } } }, { properties: { kind: { enum: ['y'] } } }],
            },
          },
        };
        const option: RJSFSchema = {
          properties: { kind: { type: 'string', enum: ['x', 'y'] } },
          dependencies: { kind: { $ref: '#/definitions/dep', properties: { beside: { type: 'string' } } } },
        };
        const schema: RJSFSchema = { additionalProperties: { type: 'string' }, oneOf: [option] };
        testValidator.setReturnValues({ isValid: [true, false] });
        const formData = { kind: 'x', named: 'n', beside: 'b' };
        const selected = retrieveSchema({ validator: testValidator }, option, rootSchema, formData);
        // The `properties` beside the reference is conjoined with the definition's, as the form merges them, so the
        // option renders a field for the name the definition declares as well as for the one declared beside it
        expect(Object.keys(selected.properties ?? {}).sort()).toEqual(['beside', 'kind', 'named']);
        expect(
          stubExistingAdditionalProperties({ validator: testValidator }, schema, rootSchema, formData, selected)
            .properties,
        ).toEqual({});
      });
      it('describes its extra keys with additionalProperties beside unevaluatedProperties', () => {
        const schema: RJSFSchema = {
          type: 'object',
          additionalProperties: { type: 'string' },
          unevaluatedProperties: { type: 'number' },
          oneOf: [{ properties: { only: { type: 'boolean' } } }, { properties: { kind: { type: 'string' } } }],
        };
        const formData = { only: true };
        // `additionalProperties` describes the key whichever option is chosen, and it takes precedence over the
        // keyword beside it, so only a name every option renders is left to the options
        expect(stubExistingAdditionalProperties({ validator: testValidator }, schema, schema, formData)).toEqual({
          ...schema,
          properties: { only: { type: 'string', [ADDITIONAL_PROPERTY_FLAG]: true } },
        });
      });
      it('has an allOf entry that takes keys of its own, left unmerged', () => {
        const schema: RJSFSchema = {
          additionalProperties: { type: 'string' },
          allOf: [{ properties: { kind: { type: 'string' } }, patternProperties: { '^x_': { type: 'number' } } }],
        };
        const formData = { x_one: 1 };
        // `retrieveSchema()` merges an `allOf` before it stubs, so an entry of one that takes keys of its own is this
        // very object taking them -- the case the stub is for, not one to leave to another schema
        expect(stubExistingAdditionalProperties({ validator: testValidator }, schema, undefined, formData)).toEqual({
          ...schema,
          properties: { x_one: { type: 'string', [ADDITIONAL_PROPERTY_FLAG]: true } },
        });
      });
      it('has a property name of __proto__', () => {
        const schema: RJSFSchema = { additionalProperties: { type: 'string' } };
        const formData = JSON.parse('{"__proto__": "p"}') as object;
        // A plain assignment would run the setter `Object.prototype` carries for the name and declare no property at
        // all, leaving the value with no field to edit or remove it with
        const stubbed = stubExistingAdditionalProperties({ validator: testValidator }, schema, undefined, formData);
        expect(Object.keys(stubbed.properties!)).toEqual(['__proto__']);
        expect(Object.getOwnPropertyDescriptor(stubbed.properties, '__proto__')?.value).toEqual({
          type: 'string',
          [ADDITIONAL_PROPERTY_FLAG]: true,
        });
      });
      it('has additionalProperties with a default of another type than the data', () => {
        const schema: RJSFSchema = { additionalProperties: { title: 'Anything', default: 'X' } };
        const formData = { foo: 1, bar: 'a' };
        // A string default would re-seed the number field with a value it cannot hold, so it is only kept for the
        // property whose data is a string too
        expect(stubExistingAdditionalProperties({ validator: testValidator }, schema, undefined, formData)).toEqual({
          ...schema,
          properties: {
            foo: { title: 'Anything', type: 'number', [ADDITIONAL_PROPERTY_FLAG]: true, [GUESSED_TYPE_FLAG]: true },
            bar: {
              title: 'Anything',
              default: 'X',
              type: 'string',
              [ADDITIONAL_PROPERTY_FLAG]: true,
              [GUESSED_TYPE_FLAG]: true,
            },
          },
        });
      });
      it('has additionalProperties constrained through subschemas', () => {
        const schema: RJSFSchema = { additionalProperties: { allOf: [{ type: 'number' }], not: { const: 0 } } };
        const formData = { foo: 'a' };
        // The subschema is resolved before it is stubbed, so the `allOf` names the property's type rather than leaving
        // it to data the schema rejects, and the property renders as the field that type calls for
        expect(stubExistingAdditionalProperties({ validator: testValidator }, schema, undefined, formData)).toEqual({
          ...schema,
          properties: {
            foo: { type: 'number', not: { const: 0 }, [ADDITIONAL_PROPERTY_FLAG]: true },
          },
        });
      });
      it('has additionalProperties with a ref', () => {
        const schema: RJSFSchema = {
          additionalProperties: { $ref: '#/definitions/foo' },
        };
        const rootSchema: RJSFSchema = {
          definitions: {
            foo: { type: 'string' },
          },
        };
        const formData = { bar: 'blah' };
        expect(stubExistingAdditionalProperties({ validator: testValidator }, schema, rootSchema, formData)).toEqual({
          ...schema,
          properties: {
            bar: {
              type: 'string',
              [ADDITIONAL_PROPERTY_FLAG]: true,
              [RJSF_REF_KEY]: '#/definitions/foo',
            },
          },
        });
      });
      it('has property keys that does not match patternProperties, no additionalProperties', () => {
        const schema: RJSFSchema = {
          patternProperties: {
            '^foo': {
              type: 'string',
            },
            '^bar': {
              type: 'number',
            },
          },
        };
        const formData = { baz: 1 };
        expect(stubExistingAdditionalProperties({ validator: testValidator }, schema, undefined, formData)).toEqual({
          ...schema,
          properties: {
            baz: {
              type: 'number',
              [ADDITIONAL_PROPERTY_FLAG]: true,
              [GUESSED_TYPE_FLAG]: true,
            },
          },
        });
      });
      it('has property keys that does not match patternProperties, additionalProperties is false', () => {
        const schema: RJSFSchema = {
          patternProperties: {
            '^foo': {
              type: 'string',
            },
            '^bar': {
              type: 'number',
            },
          },
          additionalProperties: false,
        };
        const formData = { baz: 1 };
        expect(stubExistingAdditionalProperties({ validator: testValidator }, schema, undefined, formData)).toEqual({
          ...schema,
          properties: {
            baz: {
              type: 'null',
              [ADDITIONAL_PROPERTY_FLAG]: true,
            },
          },
        });
      });
      it('has property keys that does not match patternProperties, unevaluatedProperties is false', () => {
        // `unevaluatedProperties: false` rejects exactly the keys the patterns leave over, so a key none of them
        // match is as forbidden as it is under `additionalProperties: false` and gets the same stub
        const schema: RJSFSchema = {
          patternProperties: {
            '^foo': {
              type: 'string',
            },
          },
          unevaluatedProperties: false,
        };
        const formData = { baz: 1 };
        expect(stubExistingAdditionalProperties({ validator: testValidator }, schema, undefined, formData)).toEqual({
          ...schema,
          properties: {
            baz: {
              type: 'null',
              [ADDITIONAL_PROPERTY_FLAG]: true,
            },
          },
        });
      });
      it('has property keys that does not match patternProperties, unevaluatedProperties is false beside an additionalProperties schema', () => {
        // The `additionalProperties` schema evaluates the key, which leaves `unevaluatedProperties` nothing to reject
        const schema: RJSFSchema = {
          patternProperties: {
            '^foo': {
              type: 'string',
            },
          },
          additionalProperties: {
            type: 'number',
          },
          unevaluatedProperties: false,
        };
        const formData = { baz: 1 };
        expect(stubExistingAdditionalProperties({ validator: testValidator }, schema, undefined, formData)).toEqual({
          ...schema,
          properties: {
            baz: {
              type: 'number',
              [ADDITIONAL_PROPERTY_FLAG]: true,
            },
          },
        });
      });
      it('has property keys that match patternProperties', () => {
        const schema: RJSFSchema = {
          patternProperties: {
            '^foo': {
              type: 'string',
            },
            '^bar': {
              type: 'number',
              minimum: 10,
            },
          },
        };
        const formData = { bar: 1 };
        expect(stubExistingAdditionalProperties({ validator: testValidator }, schema, undefined, formData)).toEqual({
          ...schema,
          properties: {
            bar: {
              type: 'number',
              minimum: 10,
              [ADDITIONAL_PROPERTY_FLAG]: true,
            },
          },
        });
      });
      it('has property keys that match multiple patternProperties', () => {
        const schema: RJSFSchema = {
          patternProperties: {
            '^foo': {
              type: 'string',
            },
            '^bar': {
              type: 'number',
              minimum: 10,
            },
            '^ba.*': {
              type: 'number',
              maximum: 20,
            },
          },
        };
        const formData = { bar: 1 };
        expect(stubExistingAdditionalProperties({ validator: testValidator }, schema, undefined, formData)).toEqual({
          ...schema,
          properties: {
            bar: {
              type: 'number',
              minimum: 10,
              maximum: 20,
              [ADDITIONAL_PROPERTY_FLAG]: true,
            },
          },
        });
      });
      it('has property keys that match patternProperties, additionalProperties is boolean', () => {
        const schema: RJSFSchema = {
          patternProperties: {
            '^foo': {
              type: 'string',
            },
            '^bar': {
              type: 'number',
              minimum: 10,
            },
          },
          additionalProperties: true,
        };
        const formData = { bar: 1, baz: true };
        expect(stubExistingAdditionalProperties({ validator: testValidator }, schema, undefined, formData)).toEqual({
          ...schema,
          properties: {
            bar: {
              type: 'number',
              minimum: 10,
              [ADDITIONAL_PROPERTY_FLAG]: true,
            },
            baz: {
              type: 'boolean',
              [ADDITIONAL_PROPERTY_FLAG]: true,
              [GUESSED_TYPE_FLAG]: true,
            },
          },
        });
      });
      it('has property keys that match patternProperties, additionalProperties is object', () => {
        const schema: RJSFSchema = {
          patternProperties: {
            '^foo': {
              type: 'string',
            },
            '^bar': {
              type: 'number',
              minimum: 10,
            },
          },
          additionalProperties: {
            type: 'number',
            maximum: 20,
          },
        };
        const formData = { bar: 1, baz: 2 };
        expect(stubExistingAdditionalProperties({ validator: testValidator }, schema, undefined, formData)).toEqual({
          ...schema,
          properties: {
            bar: {
              type: 'number',
              minimum: 10,
              [ADDITIONAL_PROPERTY_FLAG]: true,
            },
            baz: {
              type: 'number',
              maximum: 20,
              [ADDITIONAL_PROPERTY_FLAG]: true,
            },
          },
        });
      });
      it('has a property key matching a patternProperties subschema that names no type', () => {
        // The matching pattern says what the value has to be without saying what it is, so the stub takes the type
        // from the data the key holds and keeps the constraint, leaving a field that renders and validates the value
        const schema: RJSFSchema = {
          patternProperties: {
            '^ba': {
              minLength: 2,
            },
          },
        };
        const formData = { bar: 'hello' };
        expect(stubExistingAdditionalProperties({ validator: testValidator }, schema, undefined, formData)).toEqual({
          ...schema,
          properties: {
            bar: {
              type: 'string',
              minLength: 2,
              [ADDITIONAL_PROPERTY_FLAG]: true,
            },
          },
        });
      });
      it('has a property key matching a patternProperties subschema that constrains nothing', () => {
        // A pattern that constrains the value not at all leaves the key free to hold any type, which is what the
        // guessed marker tells the fallback UI, so the type the data gives the stub is not one it locks in
        const schema: RJSFSchema = {
          patternProperties: {
            '^ba': {},
          },
        };
        const formData = { bar: 'hello' };
        expect(stubExistingAdditionalProperties({ validator: testValidator }, schema, undefined, formData)).toEqual({
          ...schema,
          properties: {
            bar: {
              type: 'string',
              [ADDITIONAL_PROPERTY_FLAG]: true,
              [GUESSED_TYPE_FLAG]: true,
            },
          },
        });
      });
    });
    describe('Edge cases for customMergeAllOf fix', () => {
      it('should handle undefined customMergeAllOf parameter gracefully', () => {
        const schema: RJSFSchema = {
          $ref: '#/definitions/testRef',
          dependencies: {
            trigger: {
              allOf: [
                {
                  type: 'object',
                  properties: {
                    prop: { type: 'string' },
                  },
                },
              ],
            },
          },
        };
        const rootSchema: RJSFSchema = {
          definitions: {
            testRef: {
              type: 'object',
              properties: {
                base: { type: 'string' },
              },
            },
          },
        };
        const formData = { trigger: 'value' };
        // Test with undefined customMergeAllOf (should use default mergeAllOf)
        const result = retrieveSchema({ validator: testValidator }, schema, rootSchema, formData);
        expect(result).toEqual({
          type: 'object',
          properties: {
            base: { type: 'string' },
            prop: { type: 'string' },
          },
          [RJSF_REF_KEY]: '#/definitions/testRef',
        });
      });
      it('should handle customMergeAllOf that throws an error', () => {
        const schema: RJSFSchema = {
          allOf: [
            {
              type: 'object',
              properties: {
                string: { type: 'string' },
              },
            },
            {
              type: 'object',
              properties: {
                number: { type: 'number' },
              },
            },
          ],
        };
        const rootSchema: RJSFSchema = { definitions: {} };
        const customMergeAllOf = vi.fn().mockImplementation(() => {
          throw new Error('Custom merge failed');
        });
        const result = retrieveSchema({ validator: testValidator, customMergeAllOf }, schema, rootSchema, {});
        // Should fall back to default behavior when custom merge fails
        expect(result).toEqual({});
        expect(consoleWarnSpy).toHaveBeenCalledWith('could not merge subschemas in allOf:\n', expect.any(Error));
      });
      it('should pass customMergeAllOf through complex nested resolution chains', () => {
        const schema: RJSFSchema = {
          $ref: '#/definitions/level1',
        };
        const rootSchema: RJSFSchema = {
          definitions: {
            level1: {
              $ref: '#/definitions/level2',
              dependencies: {
                dep1: {
                  allOf: [
                    {
                      type: 'object',
                      properties: {
                        nested1: { type: 'string' },
                      },
                    },
                  ],
                },
              },
            },
            level2: {
              type: 'object',
              properties: {
                base: { type: 'string' },
              },
              allOf: [
                {
                  type: 'object',
                  properties: {
                    additional: { type: 'number' },
                  },
                },
              ],
            },
          },
        };
        const formData = { dep1: 'value' };
        const customMergeAllOf = vi.fn().mockImplementation((schema: RJSFSchema) => {
          const allProperties = {};
          if (schema.properties) {
            Object.assign(allProperties, schema.properties);
          }
          if (schema.allOf) {
            schema.allOf.forEach((subSchema) => {
              if (typeof subSchema === 'object' && subSchema.properties) {
                Object.assign(allProperties, subSchema.properties);
              }
            });
          }
          return {
            ...schema,
            properties: allProperties,
            allOf: undefined,
          };
        });
        const result = retrieveSchema({ validator: testValidator, customMergeAllOf }, schema, rootSchema, formData);
        // `level1` and its `dependencies` read as one `allOf`, merged beside `level2`'s own and the one `dep1` brings,
        // which qualifies since the keywords beside the `$ref` declare no property
        expect(customMergeAllOf).toHaveBeenCalledTimes(3);
        expect(result).toEqual({
          properties: {
            base: { type: 'string' },
            additional: { type: 'number' },
            nested1: { type: 'string' },
          },
          allOf: undefined,
          [RJSF_REF_KEY]: '#/definitions/level1',
        });
      });
    });
    describe('retrieveSchema() over the schema graph', () => {
      it.each<[string, RJSFSchema]>([
        ['nothing', {}],
        ['a title', { title: 'Node' }],
        ['readOnly', { readOnly: false }],
        ['a default', { default: {} }],
        ['examples', { examples: [{}] }],
        ['deprecated', { deprecated: false }],
      ])(
        'collapses a recursion through an alias chain at the same field whatever the alias has beside it: %s',
        (_, beside) => {
          const rootSchema: RJSFSchema = {
            definitions: {
              node: { type: 'object', properties: { n: { type: 'string' }, c: { $ref: '#/definitions/A1' } } },
              A1: { $ref: '#/definitions/A2' },
              A2: { $ref: '#/definitions/node', ...beside },
            },
            $ref: '#/definitions/node',
          };
          const c = retrieveSchema({ validator: testValidator }, rootSchema, rootSchema).properties?.c;
          expect(isObject(c) && Reflect.get(c, RJSF_REF_CYCLE_KEY)).toBeTruthy();
        },
      );
      it("keeps the then beside a $ref in a copy of a schema adopted from outside the root, whose if the outer schema's shares a pointer with", () => {
        const root: RJSFSchema = { definitions: { x: { type: 'object', properties: { a: { type: 'string' } } } } };
        const external: RJSFSchema = {
          type: 'object',
          if: true,
          then: { title: 'outer then' },
          properties: {
            inner: { $ref: '#/definitions/x', if: true, then: { properties: { t: { type: 'string' } } } },
          },
        };
        const inner = retrieveSchema({ validator: testValidator }, external, root).properties?.inner;
        const copy = { ...(isSchemaObject(inner) ? inner : {}), title: 'copy' };
        expect(
          Object.keys(retrieveSchema({ validator: testValidator }, copy, root, {}).properties ?? {}).sort(),
        ).toEqual(['a', 't']);
      });
      const D = (name: string) => `#/definitions/${name}`;
      const node: RJSFSchema = {
        type: 'object',
        properties: { name: { type: 'string' }, child: { $ref: D('node') } },
      };
      const collapsedChild = { $ref: D('node'), [RJSF_REF_CYCLE_KEY]: true };

      it('resolves a dense definition graph one level at a time, and the same again from its own output', () => {
        const names = ['d0', 'd1', 'd2', 'd3'];
        const definitions = Object.fromEntries(
          names.map((name): [string, RJSFSchema] => [
            name,
            {
              type: 'object',
              properties: Object.fromEntries(
                names.filter((other) => other !== name).map((other) => [other, { $ref: D(other) }]),
              ),
            },
          ]),
        );
        const rootSchema: RJSFSchema = { definitions, $ref: D('d0') };
        const once = retrieveSchema({ validator: testValidator }, rootSchema, rootSchema);
        expect(once.properties).toEqual({ d1: { $ref: D('d1') }, d2: { $ref: D('d2') }, d3: { $ref: D('d3') } });
        expect(retrieveSchema({ validator: testValidator }, once, rootSchema)).toEqual(once);
        // Retrieved again with its options resolved too, as a custom field may retrieve what `SchemaField` retrieved
        expect(retrieveSchema({ validator: testValidator }, once, rootSchema, {}, true)).toEqual(once);
        const d1 = retrieveProperty(testValidator, once, 'd1', rootSchema);
        // `d0` is the definition the root was resolved from, so `d1`'s way back to it is the cycle
        expect(d1.properties).toEqual({
          d0: { $ref: D('d0'), [RJSF_REF_CYCLE_KEY]: true },
          d2: { $ref: D('d2') },
          d3: { $ref: D('d3') },
        });
      });
      it.each<[string, (schema: RJSFSchema) => RJSFSchema]>([
        ['an unchanged spread copy', (schema) => ({ ...schema })],
        ['a copy with a keyword of its own', (schema) => ({ ...schema, description: 'copied' })],
      ])('resolves %s of a handed-out property as the property it copies', (_, copy) => {
        const rootSchema: RJSFSchema = {
          definitions: {
            A: { type: 'object', properties: { a: { type: 'string' }, b: { $ref: D('B') } } },
            B: { type: 'object', properties: { c: { type: 'string' }, a2: { $ref: D('A') } } },
          },
          $ref: D('A'),
        };
        const top = retrieveSchema({ validator: testValidator }, rootSchema, rootSchema);
        const b = schemaOf(top.properties?.b);
        const original = retrieveSchema({ validator: testValidator }, b, rootSchema);
        const copied = retrieveSchema({ validator: testValidator }, copy(b), rootSchema);
        expect(original.properties?.a2).toEqual({ $ref: D('A'), [RJSF_REF_CYCLE_KEY]: true });
        expect(copied.properties).toEqual(original.properties);
      });
      it('collapses a recursion reached through an allOf (#5501)', () => {
        const rootSchema: RJSFSchema = {
          definitions: { node: { type: 'object', properties: { child: { allOf: [{ $ref: D('node') }] } } } },
          $ref: D('node'),
        };
        const retrieved = retrieveSchema({ validator: testValidator }, rootSchema, rootSchema);
        expect(retrieved.properties?.child).toEqual({ allOf: [{ $ref: D('node') }], [RJSF_REF_CYCLE_KEY]: true });
      });
      it('collapses a recursion reached through a then on the property (#5501)', () => {
        const child: RJSFSchema = { type: 'object', if: {}, then: { $ref: D('node') } };
        const rootSchema: RJSFSchema = {
          definitions: { node: { type: 'object', properties: { name: { type: 'string' }, child } } },
          $ref: D('node'),
        };
        const retrieved = retrieveSchema({ validator: testValidator }, rootSchema, rootSchema);
        expect(retrieved.properties?.child).toEqual({ ...child, [RJSF_REF_CYCLE_KEY]: true });
      });
      it('collapses a recursion through an option of a list a merge rebuilt, as through a list the plan met', () => {
        // `b` is declared by D0 and by the D1 it merges, each with an option list, so it offers the cross product
        const rootSchema: RJSFSchema = {
          definitions: {
            D0: { type: 'object', properties: { b: { $ref: D('D1') } }, allOf: [{ $ref: D('D1') }] },
            D1: {
              type: 'object',
              properties: { b: { anyOf: [{ $ref: D('D0') }, { type: 'string' }] } },
              anyOf: [{ title: 'first' }, { title: 'second' }],
            },
          },
          $ref: D('D0'),
        };
        const collapsedAt = (schema: RJSFSchema, level: number): number | undefined => {
          const property = retrieveSchema({ validator: testValidator }, schema, rootSchema).properties?.b;
          if (level > 10 || !isSchemaObject(property)) {
            return undefined;
          }
          if (Reflect.get(property, RJSF_REF_CYCLE_KEY) === true) {
            return level;
          }
          const [option] = retrieveSchema({ validator: testValidator }, property, rootSchema).anyOf ?? [];
          return isSchemaObject(option) ? collapsedAt(option, level + 1) : undefined;
        };
        expect(collapsedAt(rootSchema, 0)).toBe(1);
      });
      it('expands a collapsed property by one level through expandRefCycle()', () => {
        const rootSchema: RJSFSchema = { definitions: { node }, $ref: D('node') };
        const retrieved = retrieveSchema({ validator: testValidator }, rootSchema, rootSchema);
        expect(retrieved.properties?.child).toEqual(collapsedChild);
        const expansion = expandRefCycle(schemaOf(retrieved.properties?.child), rootSchema);
        expect(RJSF_REF_CYCLE_KEY in expansion).toBe(false);
        expect(retrieveSchema({ validator: testValidator }, expansion, rootSchema)).toEqual({
          ...node,
          properties: { name: { type: 'string' }, child: collapsedChild },
          [RJSF_REF_KEY]: D('node'),
        });
      });
      it('reads a copy with its cycle flag cleared as a copy of the collapsed field, without restarting its ref path', () => {
        const definitions: RJSFSchema['definitions'] = {
          A: { type: 'object', properties: { b: { $ref: D('B') } } },
          B: { type: 'object', properties: { a: { $ref: D('A') } } },
        };
        const rootSchema: RJSFSchema = { definitions, $ref: D('A') };
        const b = retrieveProperty(
          testValidator,
          retrieveSchema({ validator: testValidator }, rootSchema, rootSchema),
          'b',
          rootSchema,
        );
        const collapsed = schemaOf(b.properties?.a);
        const uncycled: RJSFMarkedSchema = { ...collapsed, [RJSF_REF_CYCLE_KEY]: false };
        const copy = retrieveSchema({ validator: testValidator }, uncycled, rootSchema);
        const expanded = retrieveSchema(
          { validator: testValidator },
          expandRefCycle(collapsed, rootSchema),
          rootSchema,
        );
        // Expanded, `a` restarts its ref path, so `b` below it renders; the copy keeps the path `b` was reached through
        expect(expanded.properties?.b).toEqual({ $ref: D('B') });
        expect(copy.properties?.b).toEqual({ $ref: D('B'), [RJSF_REF_CYCLE_KEY]: true });
      });
      it('hands a schema it did not hand out back from expandRefCycle() without the flag', () => {
        expect(expandRefCycle({ type: 'string', [RJSF_REF_CYCLE_KEY]: true }, {})).toEqual({ type: 'string' });
      });
      it.each<[string, RJSFSchema]>([
        [
          '#5452a, two definitions whose patterns match the keys referring to each other',
          {
            $ref: D('x'),
            definitions: {
              x: { type: 'object', properties: { y: { $ref: D('y') } }, patternProperties: { '^y': { title: 'Y' } } },
              y: { type: 'object', properties: { x: { $ref: D('x') } }, patternProperties: { '^x': { title: 'X' } } },
            },
          },
        ],
        [
          '#5452b, an allOf entry declaring a recursive property its own pattern matches',
          {
            $ref: D('node'),
            definitions: {
              node: {
                type: 'object',
                allOf: [{ properties: { child: { $ref: D('node') } }, patternProperties: { '^c': { title: 'C' } } }],
              },
            },
          },
        ],
      ])('terminates on %s', (_, rootSchema) => {
        const retrieved = retrieveSchema({ validator: testValidator }, rootSchema, rootSchema);
        expect(retrieveSchema({ validator: testValidator }, retrieved, rootSchema)).toEqual(retrieved);
      });
      describe('on its own output', () => {
        const ref: RJSFSchema = { $ref: D('node') };
        const nodeWith = (child: RJSFSchema): RJSFSchema => ({
          definitions: { node: { type: 'object', properties: { name: { type: 'string' }, child } } },
          $ref: D('node'),
        });
        /** The ids of the properties below `schema` down to `depth` levels, each retrieved as the form retrieves it,
         * with `cycle` after the id of one flagged as the cycle; every one is checked to come back unchanged
         */
        function walk(schema: RJSFSchema, rootSchema: RJSFSchema, data: unknown, depth: number, id = 'root'): string[] {
          const retrieved = retrieveSchema({ validator: testValidator }, schema, rootSchema, data);
          expect(retrieveSchema({ validator: testValidator }, retrieved, rootSchema, data)).toEqual(retrieved);
          return Object.entries(retrieved.properties ?? {}).flatMap(([key, property]) => {
            const child = schemaOf(property);
            if (Reflect.get(child, RJSF_REF_CYCLE_KEY) === true) {
              return [`${id}_${key} cycle`];
            }
            const childData = isObject(data) ? data[key] : undefined;
            return depth === 0
              ? []
              : [`${id}_${key}`, ...walk(child, rootSchema, childData, depth - 1, `${id}_${key}`)];
          });
        }

        it.each<[string, RJSFSchema, string[], unknown?]>([
          ['a property', nodeWith(ref), ['root_name', 'root_child cycle']],
          [
            'an allOf declaring the property (#5500)',
            nodeWith({ type: 'object', allOf: [{ properties: { x: ref } }] }),
            ['root_name', 'root_child', 'root_child_x cycle'],
          ],
          [
            'a then declaring the property (#5500)',
            nodeWith({ type: 'object', if: {}, then: { properties: { x: ref } } }),
            ['root_name', 'root_child', 'root_child_x cycle'],
          ],
          [
            'a dependencies entry declaring the property (#5500)',
            nodeWith({
              type: 'object',
              properties: { x: { type: 'string' } },
              dependencies: { x: { properties: { y: ref } } },
            }),
            ['root_name', 'root_child', 'root_child_x', 'root_child_y cycle'],
            { child: { x: 'x' } },
          ],
          [
            'a chain of aliases',
            {
              definitions: {
                node: { type: 'object', properties: { n: { type: 'string' }, c: { $ref: D('A1') } } },
                A1: { $ref: D('A2') },
                A2: ref,
              },
              $ref: D('node'),
            },
            ['root_n', 'root_c cycle'],
          ],
          [
            'two definitions that refer to each other',
            {
              definitions: {
                A: { type: 'object', properties: { a: { type: 'string' }, b: { $ref: D('B') } } },
                B: { type: 'object', properties: { c: { type: 'string' }, a2: { $ref: D('A') } } },
              },
              $ref: D('A'),
            },
            ['root_a', 'root_b', 'root_b_c', 'root_b_a2 cycle'],
          ],
          [
            'a root that is not a $ref',
            { type: 'object', properties: { name: { type: 'string' }, child: { $ref: '#' } } },
            ['root_name', 'root_child', 'root_child_name', 'root_child_child cycle'],
          ],
        ])(
          'gives back every level of a recursion through %s, collapsing where it comes back round',
          (_, rootSchema, ids, data) => {
            expect(walk(rootSchema, rootSchema, data, 4)).toEqual(ids);
          },
        );
      });
      it('flags a boolean property as a cycle when a pattern it matches leads back round the recursion', () => {
        const rootSchema: RJSFSchema = {
          definitions: {
            node: { type: 'object', properties: { child: true }, patternProperties: { '^c': { $ref: D('node') } } },
          },
          $ref: D('node'),
        };
        const retrieved = retrieveSchema({ validator: testValidator }, rootSchema, rootSchema);
        expect(retrieved.properties?.child).toEqual({ [RJSF_REF_CYCLE_KEY]: true });
      });
      it('merges the patterns of a key into it, and flags the key that leads back as a cycle', () => {
        const rootSchema: RJSFSchema = {
          $ref: D('x'),
          definitions: {
            x: { type: 'object', properties: { y: { $ref: D('y') } }, patternProperties: { '^y': { title: 'Y' } } },
            y: { type: 'object', properties: { x: { $ref: D('x') } }, patternProperties: { '^x': { title: 'X' } } },
          },
        };
        const retrieved = retrieveSchema({ validator: testValidator }, rootSchema, rootSchema);
        expect(retrieved.properties?.y).toEqual({
          type: 'object',
          title: 'Y',
          properties: { x: { $ref: D('x'), [RJSF_REF_CYCLE_KEY]: true } },
          patternProperties: { '^x': { title: 'X' } },
          [RJSF_REF_KEY]: D('y'),
        });
      });
      it('renders nothing beside the selector for an option that refers back to the schema offering it', () => {
        const rootSchema: RJSFSchema = {
          definitions: {
            node: { anyOf: [{ $ref: D('node') }, { type: 'object', properties: { x: { type: 'string' } } }] },
          },
          $ref: D('node'),
        };
        const retrieved = retrieveSchema({ validator: testValidator }, rootSchema, rootSchema, {}, true);
        expect(retrieved.anyOf).toEqual([{}, { type: 'object', properties: { x: { type: 'string' } } }]);
        const [ownOption] = retrieveSchema({ validator: testValidator }, rootSchema, rootSchema, {}).anyOf ?? [];
        expect(retrieveSchema({ validator: testValidator }, schemaOf(ownOption), rootSchema, {})).toEqual({});
      });
      it('hands out each subschema of a prefixItems tuple for its row to resolve', () => {
        const rootSchema: RJSFSchema = {
          definitions: { node },
          type: 'array',
          prefixItems: [{ $ref: D('node') }, true],
        };
        const prefixItems: unknown = retrieveSchema({ validator: testValidator }, rootSchema, rootSchema).prefixItems;
        expect(prefixItems).toEqual([{ $ref: D('node') }, true]);
        const [first] = Array.isArray(prefixItems) ? prefixItems : [];
        expect(retrieveSchema({ validator: testValidator }, schemaOf(first), rootSchema)).toEqual({
          ...node,
          properties: { name: { type: 'string' }, child: collapsedChild },
          [RJSF_REF_KEY]: D('node'),
        });
      });
      it('hands out the unevaluatedItems of a tuple for its rows to resolve', () => {
        const rootSchema: RJSFSchema = {
          definitions: { node },
          type: 'array',
          prefixItems: [true],
          unevaluatedItems: { $ref: D('node') },
        };
        const { unevaluatedItems } = retrieveSchema({ validator: testValidator }, rootSchema, rootSchema);
        expect(unevaluatedItems).toEqual({ $ref: D('node') });
        expect(retrieveSchema({ validator: testValidator }, schemaOf(unevaluatedItems), rootSchema)).toEqual({
          ...node,
          properties: { name: { type: 'string' }, child: collapsedChild },
          [RJSF_REF_KEY]: D('node'),
        });
      });
      it.each(['additionalItems', 'unevaluatedItems'])(
        'hands out the %s a tuple and its then both declare for its rows to resolve from both',
        (rest) => {
          const rootSchema: RJSFSchema = {
            definitions: { a: { type: 'string', minLength: 2 }, b: { maxLength: 5, title: 'B' } },
            type: 'array',
            items: [{ type: 'string' }],
            [rest]: { $ref: D('a') },
            if: true,
            then: { [rest]: { $ref: D('b') } },
          };
          const rows: unknown = Reflect.get(retrieveSchema({ validator: testValidator }, rootSchema, rootSchema), rest);
          expect(retrieveSchema({ validator: testValidator }, schemaOf(rows), rootSchema)).toEqual({
            type: 'string',
            minLength: 2,
            maxLength: 5,
            title: 'B',
            [RJSF_REF_KEY]: D('a'),
          });
        },
      );
      it('merges the option beside dependencies, reading a boolean option as the schema it stands for', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { a: { type: 'string' } },
          dependencies: { a: ['b'] },
          anyOf: [false, true],
        };
        const retrieved = retrieveSchema({ validator: testValidator }, schema, schema, { a: 'x' });
        expect(retrieved).not.toHaveProperty('anyOf');
        expect(retrieved.required).toEqual(['b']);
      });
      it.each(['anyOf', 'oneOf'] as const)(
        'keeps the %s the option merged beside dependencies declares of its own',
        (keyword) => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: { a: { type: 'string' } },
            dependencies: { a: ['a'] },
            [keyword]: [
              {
                properties: { k: { const: 'one' } },
                [keyword]: [
                  { properties: { p: { type: 'string' } }, required: ['p'] },
                  { properties: { q: { type: 'number' } }, required: ['q'] },
                ],
              },
              { properties: { k: { const: 'two' } } },
            ],
          };
          const retrieved = retrieveSchema({ validator: testValidator }, schema, schema, { k: 'one', q: 2 });
          expect(retrieved.properties).toHaveProperty('k');
          expect(retrieved[keyword]?.map((option) => (isObject(option) ? option.required : option))).toEqual([
            ['p'],
            ['q'],
          ]);
        },
      );
      it.each(['https://json-schema.org/draft/2019-09/schema', 'https://json-schema.org/draft/2020-12/schema'])(
        "under %s, reads a field's own $ref with keywords beside it as the allOf of both, as where another $ref reaches it",
        ($schema) => {
          const rootSchema: RJSFSchema = {
            $schema,
            type: 'object',
            $defs: { Pet: { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] } },
            properties: { cat: { $ref: '#/$defs/Pet', properties: { meow: { type: 'string' } } } },
          };
          const schemaUtils = createSchemaUtils({ validator: testValidator }, rootSchema);
          const cat = schemaUtils.retrieveSchema(
            schemaOf(schemaUtils.retrieveSchema(schemaUtils.getRootSchema()).properties?.cat),
          );
          expect(cat.properties).toEqual({ meow: { type: 'string' }, name: { type: 'string' } });
          expect(cat.required).toEqual(['name']);
        },
      );
      it('stubs the extra keys beside a selected boolean option, which declares none of them', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { a: { type: 'string' } },
          additionalProperties: { type: 'string' },
          oneOf: [true, false],
        };
        const formData = { a: 'x', extra: 'y' };
        const withTrue = retrieveSchema({ validator: testValidator }, schema, schema, formData, false, 0);
        const withFalse = retrieveSchema({ validator: testValidator }, schema, schema, formData, false, 1);
        expect(withTrue.properties?.extra).toEqual(
          expect.objectContaining({ type: 'string', [ADDITIONAL_PROPERTY_FLAG]: true }),
        );
        expect(withFalse).toEqual(withTrue);
      });
      it('resolves a $ref under a relative $id against that $id', () => {
        const rootSchema: RJSFSchema = {
          $schema: 'https://json-schema.org/draft/2020-12/schema',
          $id: 'https://example.com/root.json',
          $defs: {
            child: { $id: 'child.json', properties: { a: { $ref: '#/$defs/x' } }, $defs: { x: { type: 'string' } } },
          },
          properties: { c: { $ref: 'child.json' } },
        };
        const schemaUtils = createSchemaUtils({ validator: testValidator }, rootSchema);
        const root = schemaUtils.getRootSchema();
        const c = schemaUtils.retrieveSchema(schemaOf(schemaUtils.retrieveSchema(root).properties?.c));
        expect(schemaUtils.retrieveSchema(schemaOf(c.properties?.a))).toEqual(
          expect.objectContaining({ type: 'string' }),
        );
      });
      it("resolves an option's $ref under a relative $id against that $id, for the defaults and option scoring", () => {
        const rootSchema: RJSFSchema = {
          $schema: 'https://json-schema.org/draft/2020-12/schema',
          $id: 'https://example.com/root.json',
          $defs: {
            child: {
              $id: 'child.json',
              type: 'object',
              properties: { a: { anyOf: [{ $ref: '#/$defs/x' }, { type: 'number' }] } },
              $defs: { x: { type: 'string', default: 'dx' } },
            },
          },
          type: 'object',
          properties: { c: { $ref: 'child.json' } },
        };
        const schemaUtils = createSchemaUtils({ validator: testValidator }, rootSchema);
        const root = schemaUtils.getRootSchema();
        expect(schemaUtils.getDefaultFormState(root)).toEqual({ c: { a: 'dx' } });
        const c = schemaUtils.retrieveSchema(schemaOf(schemaUtils.retrieveSchema(root).properties?.c));
        const a = schemaUtils.retrieveSchema(schemaOf(c.properties?.a), 's');
        const handedOut = (a.anyOf ?? []).map(schemaOf);
        const raw = root.$defs?.child;
        const rawOptions =
          isSchemaObject(raw) && isSchemaObject(raw.properties?.a) ? (raw.properties.a.anyOf ?? []) : [];
        expect(schemaUtils.getClosestMatchingOption('s', handedOut, 1)).toBe(0);
        expect(schemaUtils.getClosestMatchingOption('s', rawOptions.map(schemaOf), 1)).toBe(0);
      });
      it('resolves a $ref under a relative root $id to the resource it names, not one whose $id repeats the path', () => {
        const schema: RJSFSchema = {
          $schema: 'https://json-schema.org/draft/2020-12/schema',
          $id: 'a/root.json',
          $defs: {
            one: { $id: 'b.json', type: 'number' },
            two: { $id: 'a/b.json', type: 'string' },
          },
          properties: { x: { $ref: 'b.json' } },
        };
        const utils = createSchemaUtils({ validator: testValidator }, schema);
        expect(utils.getRootSchema().properties?.x).toEqual({ $ref: 'b.json' });
        const x = utils.retrieveSchema(schemaOf(utils.retrieveSchema(utils.getRootSchema()).properties?.x));
        expect(x).toEqual(expect.objectContaining({ $id: 'b.json', type: 'number' }));
        expect(retrieveSchema({ validator: testValidator }, { $ref: 'b.json' }, schema).type).toBe('number');
      });
      it('resolves the $ref of an additionalProperties under a nested $id on a later call (#5529)', () => {
        const schema: RJSFSchema = {
          $schema: 'https://json-schema.org/draft/2020-12/schema',
          $id: 'https://example.com/root.json',
          $defs: {
            x: { type: 'string' },
            lib: {
              $id: 'lib.json',
              type: 'object',
              additionalProperties: { $ref: '#/$defs/x' },
              $defs: { x: { type: 'number' } },
            },
          },
          properties: { p: { $ref: 'lib.json' } },
        };
        const p = retrieveSchema({ validator: testValidator }, { $ref: 'lib.json' }, schema, { k: 1 });
        const k = retrieveSchema({ validator: testValidator }, schemaOf(p.properties?.k), schema, 1);
        expect(k.type).toBe('number');
      });
      it("resolves the additionalProperties $ref of a nested resource under a relative root $id to the resource's own definition (#5529)", () => {
        const schema: RJSFSchema = {
          $schema: 'https://json-schema.org/draft/2020-12/schema',
          $id: 'schemas/root.json',
          $defs: {
            x: { type: 'number' },
            child: {
              $id: 'nested/child.json',
              $defs: { x: { type: 'string' } },
              additionalProperties: { $ref: '#/$defs/x' },
            },
          },
          properties: { c: { $ref: '#/$defs/child' } },
        };
        const utils = createSchemaUtils({ validator: testValidator }, schema);
        const child = schemaOf(utils.getRootSchema().$defs?.child);
        const additionalProperties = schemaOf(child.additionalProperties);
        expect(additionalProperties).toEqual({ $ref: '#/$defs/x' });
        expect(utils.retrieveSchema(additionalProperties)).toEqual({ type: 'string', [RJSF_REF_KEY]: '#/$defs/x' });
      });
      it('resolves a $ref under an inline nested $id that properties reach (#5529)', () => {
        const schema: RJSFSchema = {
          $schema: 'https://json-schema.org/draft/2020-12/schema',
          $id: 'https://example.com/root.json',
          $defs: { x: { type: 'string' } },
          properties: {
            a: { $id: 'lib.json', properties: { b: { $ref: '#/$defs/x' } }, $defs: { x: { type: 'number' } } },
          },
        };
        const a = retrieveProperty(testValidator, schema, 'a', schema);
        expect(retrieveProperty(testValidator, a, 'b', schema).type).toBe('number');
      });
      it('hands out each object option a customMergeAllOf lists for the field, wherever it puts it', () => {
        const b: RJSFSchema = { title: 'b' };
        const c: RJSFSchema = { title: 'c' };
        const schema: RJSFSchema = { allOf: [{ anyOf: [true] }, { anyOf: [b, c] }] };
        const customMergeAllOf = (merged: RJSFSchema): RJSFSchema => ({ anyOf: [b, true, c], title: merged.title });
        const retrieved = retrieveSchema({ validator: testValidator, customMergeAllOf }, schema, schema);
        const [first, second, third] = retrieved.anyOf ?? [];
        expect(second).toBe(true);
        expect([first, third].map((option) => isObject(option) && RJSF_PROVENANCE_KEY in option)).toEqual([true, true]);
        expect(retrieveSchema({ validator: testValidator }, schemaOf(third), schema)).toEqual({ title: 'c' });
      });
      it("resolves the $ref of one object reached in two resources against each resource's own definitions", () => {
        const shared: RJSFSchema = { $ref: '#/$defs/t' };
        const schema: RJSFSchema = {
          $schema: 'https://json-schema.org/draft/2020-12/schema',
          $id: 'https://example.com/root.json',
          $defs: {
            A: { $id: 'a.json', $defs: { t: { type: 'string' } }, type: 'object', properties: { p: shared } },
            B: { $id: 'b.json', $defs: { t: { type: 'number' } }, type: 'object', properties: { p: shared } },
          },
          type: 'object',
          properties: { a: { $ref: 'a.json' }, b: { $ref: 'b.json' } },
        };
        const root = retrieveSchema({ validator: testValidator }, schema, schema, {});
        const a = retrieveProperty(testValidator, root, 'a', schema, {});
        const b = retrieveProperty(testValidator, root, 'b', schema, {});
        expect(retrieveProperty(testValidator, a, 'p', schema).type).toBe('string');
        expect(retrieveProperty(testValidator, b, 'p', schema).type).toBe('number');
      });
      it('resolves the $ref of a copy of a subschema handed out inside a nested resource against that resource', () => {
        const schema: RJSFSchema = {
          $schema: 'https://json-schema.org/draft/2020-12/schema',
          $id: 'https://example.com/root.json',
          $defs: {
            t: { type: 'string', title: 'root t' },
            A: {
              $id: 'a.json',
              $defs: { t: { type: 'number', title: 'A t' } },
              type: 'object',
              properties: { p: { $ref: '#/$defs/t' }, q: { minimum: 1, anyOf: [{ $ref: '#/$defs/t' }] } },
            },
          },
          type: 'object',
          properties: { a: { $ref: 'a.json' } },
        };
        const root = retrieveSchema({ validator: testValidator }, schema, schema, {});
        const a = retrieveProperty(testValidator, root, 'a', schema, {});
        const p = schemaOf(a.properties?.p);
        expect(retrieveSchema({ validator: testValidator }, { ...p, description: 'copy' }, schema).type).toBe('number');
        const q = retrieveProperty(testValidator, a, 'q', schema);
        const option = schemaOf(q.anyOf?.[0]);
        expect(retrieveSchema({ validator: testValidator }, option, schema).title).toBe('A t');
        const rendered = getRenderedOptionSchema(q, option);
        expect(retrieveSchema({ validator: testValidator }, rendered, schema).title).toBe('A t');
      });
      it("resolves the same #/ $ref text in two resources to each one's own definition", () => {
        const schema: RJSFSchema = {
          $schema: 'https://json-schema.org/draft/2020-12/schema',
          $id: 'https://example.com/root.json',
          $defs: {
            node: { type: 'object', properties: { l: { $ref: 'lib.json' } } },
            lib: { $id: 'lib.json', $defs: { node: { type: 'number', default: 7 } }, $ref: '#/$defs/node' },
          },
          $ref: '#/$defs/node',
        };
        const root = retrieveSchema({ validator: testValidator }, schema, schema);
        expect(retrieveProperty(testValidator, root, 'l', schema)).toEqual(
          expect.objectContaining({ type: 'number', default: 7 }),
        );
      });
      it('keeps an $id under a keyword that holds no subschemas from moving the base of a $ref beside it (#5529)', () => {
        const schema: RJSFSchema = {
          $schema: 'https://json-schema.org/draft/2020-12/schema',
          $id: 'https://example.com/root.json',
          $defs: { real: { $id: 'n.json', type: 'boolean' }, s: { type: 'string' } },
          components: { Pet: { type: 'object', properties: { n: { $id: 'n.json', $ref: '#/$defs/s' } } } },
          properties: { pet: { $ref: '#/components/Pet' } },
        };
        const pet = retrieveProperty(testValidator, schema, 'pet', schema);
        expect(retrieveProperty(testValidator, pet, 'n', schema).type).toBe('string');
      });
    });
    describe('retrieveSchema() with resolveAnyOfOrOneOfRefs', () => {
      it('resolves simple ref with no anyOf or oneOfs when false', () => {
        const priceSchema: RJSFSchema = SUPER_SCHEMA.properties?.price as RJSFSchema;
        expect(retrieveSchema({ validator: testValidator }, priceSchema, SUPER_SCHEMA, {})).toEqual({
          ...(SUPER_SCHEMA.definitions?.price as RJSFSchema),
          [RJSF_REF_KEY]: '#/definitions/price',
        });
      });
      it('resolves simple ref with no anyOf or oneOfs when true', () => {
        const priceSchema: RJSFSchema = SUPER_SCHEMA.properties?.price as RJSFSchema;
        expect(retrieveSchema({ validator: testValidator }, priceSchema, SUPER_SCHEMA, {}, true)).toEqual({
          ...(SUPER_SCHEMA.definitions?.price as RJSFSchema),
          [RJSF_REF_KEY]: '#/definitions/price',
        });
      });
      it('does not resolves the references inside of anyOfs when false', () => {
        const anyOfSchema: RJSFSchema = SUPER_SCHEMA.properties?.multi as RJSFSchema;
        expect(retrieveSchema({ validator: testValidator }, anyOfSchema, SUPER_SCHEMA, {})).toEqual(anyOfSchema);
      });
      it('resolves the references inside of anyOfs when true', () => {
        const anyOfSchema: RJSFSchema = SUPER_SCHEMA.properties?.multi as RJSFSchema;
        expect(retrieveSchema({ validator: testValidator }, anyOfSchema, SUPER_SCHEMA, {}, true)).toEqual({
          ...anyOfSchema,
          anyOf: [
            {
              ...(SUPER_SCHEMA.definitions?.foo as RJSFSchema),
              [RJSF_REF_KEY]: '#/definitions/foo',
            },
          ],
        });
      });
      it('does not resolves the references inside of oneOfs when false', () => {
        const oneOfSchema: RJSFSchema = SUPER_SCHEMA.properties?.single as RJSFSchema;
        expect(retrieveSchema({ validator: testValidator }, oneOfSchema, SUPER_SCHEMA, {}, false)).toEqual(oneOfSchema);
      });
      it('resolves the references inside of oneOfs when true', () => {
        const oneOfSchema: RJSFSchema = SUPER_SCHEMA.properties?.single as RJSFSchema;
        expect(retrieveSchema({ validator: testValidator }, oneOfSchema, SUPER_SCHEMA, {}, true)).toEqual({
          ...oneOfSchema,
          oneOf: [
            {
              ...(SUPER_SCHEMA.definitions?.choice1 as RJSFSchema),
              [RJSF_REF_KEY]: '#/definitions/choice1',
            },
            {
              ...(SUPER_SCHEMA.definitions?.choice2 as RJSFSchema),
              [RJSF_REF_KEY]: '#/definitions/choice2',
            },
          ],
        });
      });
      it('keeps the materialized schema linear on a DAG of shared anyOf refs', () => {
        const definitions: Record<string, RJSFSchema> = {};
        for (let i = 0; i < 14; i++) {
          definitions[`L${i}`] = {
            type: 'array',
            items: { anyOf: [{ $ref: `#/definitions/L${i + 1}` }, { $ref: `#/definitions/L${i + 1}` }] },
          };
        }
        definitions.L14 = { type: 'string' };
        const rootSchema: RJSFSchema = { type: 'object', definitions };
        const result = retrieveSchema({ validator: testValidator }, { $ref: '#/definitions/L0' }, rootSchema, {}, true);
        // Expanding both identical options per level would produce ~2^14 copies of the leaf.
        expect(JSON.stringify(result).length).toBeLessThan(20000);
      });
    });

    describe('a property an object and the option selected beside it both declare (#6019)', () => {
      const declares = (key: string): RJSFSchema => ({
        title: key.toUpperCase(),
        properties: { [key]: { type: 'string' } },
        required: [key],
      });
      const asWritten = (schema: RJSFSchema) => JSON.parse(JSON.stringify(schema)) as RJSFSchema;

      it("is the object's, met with the option's declaration as a then's is, so the lists both hold are paired", () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { p: { type: 'object', oneOf: [declares('a'), declares('b')] } },
          oneOf: [{ title: 'R', properties: { p: { title: 'From R', oneOf: [declares('c'), declares('d')] } } }],
        };
        const field = retrieveSchema({ validator: testValidator }, schema, schema, {}, false, 0);
        const p = retrieveProperty(testValidator, field, 'p', schema, {});
        expect(p.title).toBe('From R');
        expect(renderedOptionTitles({}, p, schema, englishStringTranslator)).toEqual(['A, C', 'A, D', 'B, C', 'B, D']);
      });

      it.each<[string, boolean, RJSFSchema]>([
        ['false, allowing it no value', false, { type: 'string', title: 'A', not: {} }],
        ['true, adding nothing', true, { type: 'string', title: 'A' }],
      ])('is met with the %s a then of the only option sets it to for the data', (_, then, expected) => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { a: { title: 'A' } },
          oneOf: [
            {
              properties: { k: { type: 'string' }, a: { type: 'string' } },
              if: { properties: { k: { const: 'on' } }, required: ['k'] },
              then: { properties: { a: then } },
            },
          ],
        };
        const data = { k: 'on' };
        const field = retrieveSchema({ validator: testValidator }, schema, schema, data, false, 0);
        expect(asWritten(retrieveProperty(testValidator, field, 'a', schema, undefined))).toEqual(expected);
      });

      it.each<[string, RJSFSchema[], unknown, RJSFSchema]>([
        ['its declaration', [{ properties: { a: false } }], {}, { title: 'A', not: {} }],
        ['its declaration, while the data holds a value', [{ properties: { a: false } }], { a: 'x' }, { title: 'A' }],
        [
          'a then, while the data holds a value',
          [{ properties: { a: {} }, if: {}, then: { properties: { a: false } } }],
          { a: 'x' },
          { title: 'A' },
        ],
        [
          'its declaration, where another option declares it',
          [{ properties: { a: false } }, { properties: { a: { type: 'string' } } }],
          {},
          { title: 'A' },
        ],
      ])(
        'is met with the false the selected option sets it to by %s only as that says',
        (_, options, data, expected) => {
          const schema: RJSFSchema = { type: 'object', properties: { a: { title: 'A' } }, oneOf: options };
          const field = retrieveSchema({ validator: testValidator }, schema, schema, data, false, 0);
          expect(asWritten(retrieveProperty(testValidator, field, 'a', schema, data))).toEqual(expected);
        },
      );

      it('meets the false the selected option sets it to again once the data holds no value for it', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { a: { title: 'A' } },
          oneOf: [{ properties: { a: false } }],
        };
        const propertyFor = (data: object) =>
          asWritten(
            retrieveProperty(
              testValidator,
              retrieveSchema({ validator: testValidator }, schema, schema, data, false, 0),
              'a',
              schema,
              data,
            ),
          );
        expect(propertyFor({ a: 'x' })).toEqual({ title: 'A' });
        expect(propertyFor({})).toEqual({ title: 'A', not: {} });
        expect(propertyFor({ a: 'x' })).toEqual({ title: 'A' });
      });

      it.each<[string, RJSFSchema, string[] | undefined]>([
        ['a const', { const: 'a' }, undefined],
        ['an enum', { enum: ['a', 'b'] }, ['a', 'b', 'z']],
        ['a oneOf of constants', { oneOf: [{ const: 'a' }, { const: 'b' }] }, ['a', 'b', 'z']],
        ['an anyOf of constants', { anyOf: [{ const: 'a' }] }, undefined],
        ['a const its $ref names', { $ref: '#/definitions/A' }, undefined],
      ])(
        "takes the rest of the declaration of an option pinning it by %s, which stays the option's",
        (_, pin, offered) => {
          const schema: RJSFSchema = {
            type: 'object',
            definitions: { A: { const: 'a' } },
            properties: { kind: { type: 'string' } },
            oneOf: [
              { properties: { kind: { ...pin, title: 'Kind', maxLength: 5 } } },
              { properties: { kind: { const: 'z' } } },
            ],
          };
          const field = retrieveSchema({ validator: testValidator }, schema, schema, { kind: 'a' }, false, 0);
          // Where one option pins several values, every option's are offered together
          expect(asWritten(retrieveProperty(testValidator, field, 'kind', schema, 'a'))).toEqual({
            type: 'string',
            title: 'Kind',
            maxLength: 5,
            ...(offered && { enum: offered }),
          });
        },
      );

      it.each<[string, RJSFSchema['oneOf'], string[] | undefined]>([
        [
          "leaves an option's pin of it to the option where another option declares no pin of it",
          [{ properties: { color: { enum: ['red', 'green'] } } }, { properties: { b: { type: 'string' } } }],
          undefined,
        ],
        [
          "leaves an option's pin of it to the option where another option is a boolean",
          [{ properties: { color: { enum: ['red', 'green'] } } }, true],
          undefined,
        ],
        [
          "takes the pins of an option where it's the only option",
          [{ properties: { color: { enum: ['red', 'green'] } } }],
          ['red', 'green'],
        ],
        [
          'takes the pins of an option where the options each pin it alike, through a $ref or not',
          [
            { properties: { color: { enum: ['red', 'green'] }, a: { type: 'string' } } },
            { properties: { color: { $ref: '#/definitions/Colors' }, b: { type: 'string' } } },
          ],
          ['red', 'green'],
        ],
        [
          'takes the pins of an option where the options list the same values in another order',
          [
            { properties: { color: { enum: ['red', 'green'] } } },
            { properties: { color: { enum: ['green', 'red'] } } },
          ],
          ['red', 'green'],
        ],
        [
          'takes the pins of an option where another allows the same values with a const beside its enum',
          [
            { properties: { color: { enum: ['red'] } } },
            { properties: { color: { const: 'red', enum: ['red', 'green'] } } },
          ],
          ['red'],
        ],
        [
          "leaves an option's pin of it to the option where another's enum isn't a list, as a JS caller can write it",
          [
            { properties: { color: { enum: ['red'] } } },
            { properties: { color: { enum: 'red' as unknown as string[] } } },
          ],
          undefined,
        ],
        [
          "offers every option's values where another allows only some of the option's",
          [{ properties: { color: { enum: ['red', 'green'] } } }, { properties: { color: { enum: ['red'] } } }],
          ['red', 'green'],
        ],
        [
          "offers no values where the options' values are of several types",
          [{ properties: { color: { enum: ['red', 'green'] } } }, { properties: { color: { const: 1 } } }],
          undefined,
        ],
        [
          "offers every option's values once, a const's among them, where one pins several",
          [
            { properties: { color: { const: 'red' } } },
            { properties: { color: { enum: ['green', 'blue'] } } },
            { properties: { color: { enum: ['blue', 'red'] } } },
          ],
          ['red', 'green', 'blue'],
        ],
      ])('%s', (_, oneOf, expected) => {
        const schema: RJSFSchema = {
          type: 'object',
          definitions: { Colors: { enum: ['red', 'green'] } },
          properties: { color: { type: 'string' } },
          oneOf,
        };
        const field = retrieveSchema({ validator: testValidator }, schema, schema, {}, false, 0);
        expect(retrieveProperty(testValidator, field, 'color', schema, undefined).enum).toEqual(expected);
      });

      it.each<[string, RJSFSchema['properties'], RJSFSchema]>([
        [
          'keeps the titled list of constants the object gives it where one option pins several values',
          {
            color: {
              oneOf: [
                { const: 'blue', title: 'Blue' },
                { const: 'red', title: 'Red' },
              ],
            },
          },
          {
            type: 'string',
            oneOf: [
              { const: 'blue', title: 'Blue' },
              { const: 'red', title: 'Red' },
            ],
          },
        ],
        [
          "offers every option's values where the object declares it true",
          { color: true },
          { type: 'string', enum: ['red', 'green', 'blue'] },
        ],
      ])('%s', (_, properties, expected) => {
        const schema: RJSFSchema = {
          type: 'object',
          properties,
          oneOf: [{ properties: { color: { enum: ['red', 'green'] } } }, { properties: { color: { const: 'blue' } } }],
        };
        const field = retrieveSchema({ validator: testValidator }, schema, schema, {}, false, 0);
        const color = retrieveProperty(testValidator, field, 'color', schema, undefined);
        expect(asWritten(color)).toEqual(expected);
        // Only every option's values are marked, which the form labels by value
        expect(hasSchemaMarker(color, OPTION_VALUES_FLAG)).toBe(expected.enum !== undefined);
      });

      it("offers every option's values as a list of constants, titled where an option's list titles them", () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { size: { type: 'string' } },
          oneOf: [
            { properties: { size: { oneOf: [{ const: 'xs', title: 'Extra small' }, { const: 's' }] } } },
            { properties: { size: { enum: ['l'] } } },
          ],
        };
        const field = retrieveSchema({ validator: testValidator }, schema, schema, {}, false, 0);
        const size = retrieveProperty(testValidator, field, 'size', schema, undefined);
        expect(size.oneOf).toEqual([{ const: 'xs', title: 'Extra small' }, { const: 's' }, { const: 'l' }]);
        expect(hasSchemaMarker(size, OPTION_VALUES_FLAG)).toBe(true);
      });

      it("offers every option's values as an enum where the object gives the property a list of its own", () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            size: {
              oneOf: [
                { type: 'string', minLength: 1 },
                { type: 'string', maxLength: 5 },
              ],
            },
          },
          oneOf: [
            { properties: { size: { oneOf: [{ const: 'xs', title: 'Extra small' }, { const: 's' }] } } },
            { properties: { size: { enum: ['l'] } } },
          ],
        };
        const field = retrieveSchema({ validator: testValidator }, schema, schema, {}, false, 0);
        const size = retrieveProperty(testValidator, field, 'size', schema, undefined);
        expect(size.enum).toEqual(['xs', 's', 'l']);
        expect(hasSchemaMarker(size, OPTION_VALUES_FLAG)).toBe(true);
      });

      it('takes the list of constants of an option where another lists the same values under other titles', () => {
        const titled = (red: string, green: string): RJSFSchema => ({
          properties: {
            color: {
              oneOf: [
                { const: 'red', title: red },
                { const: 'green', title: green },
              ],
            },
          },
        });
        const schema: RJSFSchema = {
          type: 'object',
          properties: { color: { type: 'string' } },
          oneOf: [titled('Red', 'Green'), titled('R', 'G')],
        };
        const field = retrieveSchema({ validator: testValidator }, schema, schema, {}, false, 0);
        expect(retrieveProperty(testValidator, field, 'color', schema, undefined).oneOf).toEqual([
          { const: 'red', title: 'Red' },
          { const: 'green', title: 'Green' },
        ]);
      });

      it.each<[string, RJSFSchema]>([
        ['names no type', { const: 'a' }],
        ['names its type', { type: 'string', const: 'a' }],
      ])("keeps the type of a pin left to an option that %s, where the object's declaration names none", (_, pin) => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { kind: { title: 'Kind' } },
          oneOf: [{ properties: { kind: pin } }, { properties: { kind: { const: 'b' } } }],
        };
        const field = retrieveSchema({ validator: testValidator }, schema, schema, { kind: 'a' }, false, 0);
        expect(asWritten(retrieveProperty(testValidator, field, 'kind', schema, 'a'))).toEqual({
          type: 'string',
          title: 'Kind',
        });
      });

      it.each<[string, RJSFSchema, RJSFSchema, string]>([
        ["keeps the object's type over the type a pin implies", { type: 'number' }, { enum: [1, 2] }, 'number'],
        ["keeps the object's integer over the type a const implies", { type: 'integer' }, { const: 1 }, 'integer'],
        ["keeps the object's type over a const of null", { type: 'string' }, { const: null }, 'string'],
        ['reads the type of an enum pin left to an option from its values', {}, { enum: [1, 2] }, 'number'],
        [
          'reads the type of a pin of a list of constants from its values',
          {},
          { oneOf: [{ const: 1 }, { const: 2 }] },
          'number',
        ],
        ['reads the type of a nullable enum pin from its other values', {}, { enum: [null, 'a'] }, 'string'],
        ['reads no type from a pin whose values differ in type', {}, { enum: [1, 'a'] }, ''],
      ])('%s', (_, own, pin, expected) => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { kind: own },
          oneOf: [{ properties: { kind: pin } }, { properties: { kind: { const: 9 } } }],
        };
        const field = retrieveSchema({ validator: testValidator }, schema, schema, {}, false, 0);
        expect(retrieveProperty(testValidator, field, 'kind', schema, undefined).type ?? '').toBe(expected);
      });

      it("meets the object's declaration of true with the option's", () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { note: true },
          oneOf: [{ properties: { note: { type: 'string', title: 'Note' } } }],
        };
        const field = retrieveSchema({ validator: testValidator }, schema, schema, {}, false, 0);
        expect(asWritten(retrieveProperty(testValidator, field, 'note', schema, undefined))).toEqual({
          type: 'string',
          title: 'Note',
        });
      });

      it("offers every option's values where only a branch of the selected option pins it for the data", () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { kind: { type: 'string' }, z: { type: 'string' } },
          oneOf: [
            {
              properties: { kind: { type: 'string' } },
              if: { properties: { z: { const: 'x' } }, required: ['z'] },
              then: { properties: { kind: { enum: ['k1', 'k2'] } } },
            },
            { properties: { kind: { enum: ['k3'] } } },
          ],
        };
        testValidator.setReturnValues({ isValid: (subschema, data, root) => check(subschema, data, root) });
        try {
          const field = retrieveSchema({ validator: testValidator }, schema, schema, { z: 'x' }, false, 0);
          expect(retrieveProperty(testValidator, field, 'kind', schema, undefined).enum).toEqual(['k1', 'k2', 'k3']);
        } finally {
          testValidator.reset?.();
        }
      });

      it.each<[string, RJSFSchema]>([
        [
          'declares it true',
          { type: 'object', properties: { p: { type: 'string' } }, oneOf: [{ properties: { p: true } }] },
        ],
        [
          'takes the whole field, an object being one of the types offered',
          {
            type: ['object', 'string'],
            properties: { p: { type: 'string' } },
            oneOf: [{ type: 'string', properties: { p: { maxLength: 5 } } }],
          },
        ],
      ])("leaves the object's declaration as it is where the option %s", (_, schema) => {
        const field = retrieveSchema({ validator: testValidator }, schema, schema, {}, false, 0);
        expect(asWritten(schemaOf(field.properties?.p))).toEqual({ type: 'string' });
      });

      it("reads the option's $refs against the option's own base where it is a resource of its own", () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { kind: { type: 'string' } },
          $defs: {
            opt: {
              $id: 'https://example.com/opt',
              $defs: { s: { type: 'string', title: 'S title' } },
              properties: { kind: { $ref: '#/$defs/s' } },
            },
          },
          oneOf: [{ $ref: 'https://example.com/opt' }],
        };
        const field = retrieveSchema({ validator: testValidator }, schema, schema, { kind: 'z' }, false, 0);
        expect(retrieveProperty(testValidator, field, 'kind', schema, 'z').title).toBe('S title');
      });

      it('leaves one the object collapses as a $ref cycle collapsed', () => {
        const schema: RJSFSchema = {
          definitions: {
            node: {
              type: 'object',
              properties: { child: { $ref: '#/definitions/node' } },
              oneOf: [{ properties: { child: { title: 'Kid' } } }],
            },
          },
          $ref: '#/definitions/node',
        };
        const field = retrieveSchema({ validator: testValidator }, schema, schema, {}, false, 0);
        expect(field.properties?.child).toEqual({ $ref: '#/definitions/node', [RJSF_REF_CYCLE_KEY]: true });
      });
    });
  });
}
