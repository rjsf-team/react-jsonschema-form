import {
  createSchemaUtils,
  getDiscriminatorFieldFromSchema,
  isObject,
  isSchemaObject,
  schemaKey,
} from '../../src/index.ts';
import type { CustomValidator, RJSFSchema, SchemaContext, ValidatorType } from '../../src/index.ts';
import {
  getClosestMatchingOption,
  getDefaultFormState,
  getFirstMatchingOption,
  omitExtraData,
  retrieveSchema,
} from '../../src/schema/index.ts';
import {
  MERGED_PATTERN_KEY_FORM_DATA,
  MERGED_PATTERN_PROPERTY_FORM_DATA,
  SCHEMA_MERGED_FOR_PATTERN_KEY,
  SCHEMA_MERGED_FOR_PATTERN_PROPERTY,
  titleChoiceMergeAllOf as customMergeAllOf,
} from './customMergeAllOfData.ts';
import { DEPENDENCY_SPELLINGS } from './dependencySpellings.ts';
import {
  CONDITIONAL_UNMERGED_ALL_OF_FORM_DATA,
  CONDITIONAL_UNMERGED_ALL_OF_OMITTED,
  DEPENDENCY_ONE_OF_FORM_DATA,
  DEPENDENCY_ONE_OF_OMITTED,
  identityMergeAllOf,
  NESTED_ALL_OF_FORM_DATA,
  ONE_OF_ALL_OF_REF_OPTIONS,
  REQUIRED_ONLY_PAIR_FORM_DATA,
  SCHEMA_CONDITIONAL_UNMERGED_ALL_OF,
  SCHEMA_DEPENDENCY_ONE_OF,
  SCHEMA_NESTED_ALL_OF,
  SCHEMA_ONE_OF_ALL_OF_REF,
  SCHEMA_REQUIRED_ONLY_PAIR,
  SCHEMA_TWO_MATCHING_PATTERNS,
  SCHEMA_UNMERGED_ALL_OF,
  UNMERGED_ALL_OF_FORM_DATA,
  UNMERGED_ALL_OF_OMITTED,
} from './parsedSchemaData.ts';

/** Compiles the `rootSchema` and returns a precompiled validator built from the result. Each validator package
 * supplies its own, since they differ only in how the compiled code is loaded.
 *
 * @param rootSchema - The schema to compile the validator functions from
 * @param [options] - The form's `customMergeAllOf`, which the precompiled validator is built with
 * @returns - The precompiled validator for the `rootSchema`
 */
export type BuildPrecompiledValidator = (
  rootSchema: RJSFSchema,
  options?: Pick<SchemaContext, 'customMergeAllOf'>,
) => ValidatorType;

/** Runs the suite covering the sub-schemas a form validates against that are not the ones a plain walk of the schema
 * would reach -- the entries a merge leaves in an `allOf`, the options a `customMergeAllOf` rewrites, and the merges a
 * form makes for a `patternProperties` key. A precompiled validator can only answer what the parse compiled, so each
 * case fails with `No precompiled validator function was found` when the parse misses it.
 *
 * Both precompiled validator packages have to cover all of it, and they differ only in how they load the compiled
 * code, so the cases live here and each package passes its own `buildValidator`.
 *
 * @param buildValidator - Compiles a schema and returns the package's precompiled validator for it
 */
export default function precompiledCoverageTests(buildValidator: BuildPrecompiledValidator) {
  const X_OPTION: RJSFSchema = { properties: { x: { type: 'string' } }, required: ['x'] };
  const Y_OPTION: RJSFSchema = { properties: { y: { type: 'string' } }, required: ['y'] };
  /** Asserts that a precompiled validator scores `expected` as the option of the field `p`, built from `field`, that
   * `{ kind: 'a', y: 'yy' }` matches */
  const scoresMergedDiscriminatedPair = (field: RJSFSchema, expected: number) => {
    const declared: RJSFSchema = { type: 'object', discriminator: { propertyName: 'kind' }, ...field };
    const rootSchema: RJSFSchema = { type: 'object', properties: { p: declared } };
    const schemaUtils = createSchemaUtils({ validator: buildValidator(rootSchema) }, rootSchema);
    const formData = { kind: 'a', y: 'yy' };
    const p = schemaUtils.retrieveSchema(declared, formData);
    const options = Array.isArray(p.oneOf) ? p.oneOf.filter(isObject) : [];
    expect(options).toHaveLength(4);
    expect(schemaUtils.getClosestMatchingOption(formData, options, 0, 'kind', p)).toBe(expected);
  };
  describe('missing precompiled validators', () => {
    const rootSchema: RJSFSchema = { $id: 'root', type: 'string' };

    it('includes a contained schema ID while retaining the lookup key', () => {
      const validator = buildValidator(rootSchema);
      const missingSchema: RJSFSchema = { allOf: [{ $id: 'defs/person.json', type: 'object' }] };

      expect(() => validator.isValid(missingSchema, {}, rootSchema)).toThrow(
        `No precompiled validator function was found for the given schema for "${schemaKey(missingSchema)}" (contained schema "defs/person.json")`,
      );
    });

    it.each<RJSFSchema>([
      { type: 'number' },
      { allOf: [] },
      { allOf: [false] },
      { allOf: [true] },
      { allOf: [{}] },
      { allOf: [{ $id: '' }] },
    ])('retains the hash-only diagnostic for an unnamed schema: %j', (missingSchema) => {
      const validator = buildValidator(rootSchema);

      expect(() => validator.isValid(missingSchema, {}, rootSchema)).toThrow(
        `No precompiled validator function was found for the given schema for "${schemaKey(missingSchema)}"`,
      );
    });

    it.each(['oneOf', 'anyOf'] as const)('reports a %s option given an ID after precompilation', (keyword) => {
      const option: RJSFSchema = { type: 'object', properties: { name: { type: 'string' } } };
      const options: RJSFSchema[] = [{ type: 'object', properties: { other: { type: 'string' } } }, option];
      const schema: RJSFSchema = { [keyword]: options };
      const validator = buildValidator(schema);
      expect(getFirstMatchingOption({ validator }, { name: 'Ada' }, options, schema)).toBe(1);
      const changedOption: RJSFSchema = { ...option, $id: 'namedOption' };

      // What misses is the copy scoring hands the validator, whose properties point at the places in the root the
      // option's content is declared. The copy can't carry the option's `$id`, which would resolve those pointers against
      // the option's base instead of the root's, so the miss has no ID to name and names the lookup key alone. Nor has
      // it a pointer to name: the changed option is an object the root does not hold, so it sits nowhere in the root,
      // and the copy holds only the pointers of its properties' declarations, such as `#/oneOf/1/properties/name`, which
      // name where those properties sit rather than the option
      expect(() => getFirstMatchingOption({ validator }, { name: 'Ada' }, [options[0], changedOption], schema)).toThrow(
        /^No precompiled validator function was found for the given schema for "-?[0-9a-f]+"$/,
      );
    });
  });

  describe('with a customMergeAllOf', () => {
    const rootSchema = SCHEMA_MERGED_FOR_PATTERN_PROPERTY;
    const formData = MERGED_PATTERN_PROPERTY_FORM_DATA;

    /** Scores the `choice` options the form renders `p` with, which are the ones the custom merge rewrote */
    function scoreRenderedChoice(validator: ValidatorType) {
      const context = { validator, customMergeAllOf };
      const property = retrieveSchema(context, rootSchema, rootSchema, formData).properties?.p;
      const choice = isSchemaObject(property) ? property.properties?.choice : undefined;
      const options = isSchemaObject(choice) ? (choice.oneOf ?? []) : [];
      return getClosestMatchingOption(context, rootSchema, formData.p.choice, options.filter(isObject), 0);
    }

    it.each([
      ['without it', undefined],
      ['with it', customMergeAllOf],
    ])('has no function for an option the custom merge rewrites, built %s', (_built, merge) => {
      // The rewritten option is a schema the merge made, with no place in the root for the compile list to name
      const validator = buildValidator(rootSchema, merge && { customMergeAllOf: merge });
      expect(() => scoreRenderedChoice(validator)).toThrow(
        'No precompiled validator function was found for the given schema',
      );
    });
    it('covers the sub-schemas of the merge the form makes for a key only patternProperties match', () => {
      const patternKeySchema = SCHEMA_MERGED_FOR_PATTERN_KEY;
      const validator = buildValidator(patternKeySchema, { customMergeAllOf });
      expect(
        getDefaultFormState(
          { validator, customMergeAllOf },
          { schema: patternKeySchema, rootSchema: patternKeySchema, formData: MERGED_PATTERN_KEY_FORM_DATA },
        ),
      ).toEqual(MERGED_PATTERN_KEY_FORM_DATA);
    });
    it.each([
      ['on submit, against the root schema', false],
      ['under live validation, against the root schema the form resolved', true],
    ])('validates %s with a customValidate when built with it', (_when, resolveRoot) => {
      const validator = buildValidator(rootSchema, { customMergeAllOf });
      const context = { validator, customMergeAllOf };
      const invalidFormData = { p: { choice: 'b', x: 5 } };
      const schema = resolveRoot ? retrieveSchema(context, rootSchema, rootSchema, invalidFormData) : rootSchema;
      // A `customValidate` makes the validator compute the form's defaults, which validate the custom-merged `oneOf`
      const customValidate = vi.fn<CustomValidator>((_formData, errors) => errors);

      const { errors } = validator.validateFormData(invalidFormData, schema, customValidate);

      expect(errors.map((e) => e.property)).toEqual(['.p.x']);
      expect(customValidate).toHaveBeenCalledWith(invalidFormData, expect.anything(), undefined, expect.anything());
    });
  });

  describe('for the sub-schemas a form validates against unmerged', () => {
    it('covers a nested allOf unmerged, as getObjectDefaults() reads it', () => {
      const rootSchema = SCHEMA_NESTED_ALL_OF;
      const validator = buildValidator(rootSchema, { customMergeAllOf });
      expect(
        getDefaultFormState(
          { validator, customMergeAllOf },
          { schema: rootSchema, rootSchema, formData: NESTED_ALL_OF_FORM_DATA },
        ),
      ).toEqual(NESTED_ALL_OF_FORM_DATA);
    });
    it('covers the entries a merge leaves in the allOf, as omitExtraData() reads them', () => {
      const rootSchema = SCHEMA_UNMERGED_ALL_OF;
      const validator = buildValidator(rootSchema, { customMergeAllOf: identityMergeAllOf });
      expect(
        omitExtraData(
          { validator, customMergeAllOf: identityMergeAllOf },
          rootSchema,
          rootSchema,
          UNMERGED_ALL_OF_FORM_DATA,
        ),
      ).toEqual(UNMERGED_ALL_OF_OMITTED);
    });
    it('covers an option retrieved from a $ref to an allOf, as MultiSchemaField scores it', () => {
      const rootSchema = SCHEMA_ONE_OF_ALL_OF_REF;
      const validator = buildValidator(rootSchema);
      const schemaUtils = createSchemaUtils({ validator }, rootSchema);
      const formData = { meow: 'x' };
      const retrieved = ONE_OF_ALL_OF_REF_OPTIONS.map((option) => schemaUtils.retrieveSchema(option, formData));

      expect(schemaUtils.getClosestMatchingOption(formData, retrieved, 0)).toBe(0);
    });
    it('covers the entries of an allOf only reached through a condition', () => {
      const rootSchema = SCHEMA_CONDITIONAL_UNMERGED_ALL_OF;
      const validator = buildValidator(rootSchema, { customMergeAllOf: identityMergeAllOf });
      expect(
        omitExtraData(
          { validator, customMergeAllOf: identityMergeAllOf },
          rootSchema,
          rootSchema,
          CONDITIONAL_UNMERGED_ALL_OF_FORM_DATA,
        ),
      ).toEqual(CONDITIONAL_UNMERGED_ALL_OF_OMITTED);
    });
    it("covers the options of a dependency's oneOf, as omitExtraData() scores them", () => {
      const rootSchema = SCHEMA_DEPENDENCY_ONE_OF;
      const validator = buildValidator(rootSchema);
      expect(omitExtraData({ validator }, rootSchema, rootSchema, DEPENDENCY_ONE_OF_FORM_DATA)).toEqual(
        DEPENDENCY_ONE_OF_OMITTED,
      );
    });
    it("covers the options of a dependency's oneOf in the definition a property's $ref names", () => {
      const rootSchema: RJSFSchema = {
        definitions: { person: SCHEMA_DEPENDENCY_ONE_OF },
        type: 'object',
        properties: { owner: { $ref: '#/definitions/person' } },
      };
      const validator = buildValidator(rootSchema);
      expect(omitExtraData({ validator }, rootSchema, rootSchema, { owner: DEPENDENCY_ONE_OF_FORM_DATA })).toEqual({
        owner: DEPENDENCY_ONE_OF_OMITTED,
      });
    });
    // A merged option has no place in the root, so it is scored by the options it was built from, each compiled (#5979)
    it.each<[string, RJSFSchema]>([
      ['an allOf entry', { allOf: [{ oneOf: [X_OPTION, Y_OPTION] }] }],
      ['a then', { if: true, then: { oneOf: [X_OPTION, Y_OPTION] } }],
    ])("scores the options %s's list merges with a discriminated field's own", (_, list) => {
      const pin = (kind: string): RJSFSchema => ({ properties: { kind: { const: kind } }, required: ['kind'] });
      scoresMergedDiscriminatedPair({ oneOf: [pin('a'), pin('b')], ...list }, 1);
    });
    it("scores a merged option built from a field's boolean option", () => {
      const pin: RJSFSchema = { properties: { kind: { const: 'a' } }, required: ['kind'] };
      // true×Y, the fourth pair, holds the data as A×Y does, and A×Y comes first
      scoresMergedDiscriminatedPair({ oneOf: [pin, true], if: true, then: { oneOf: [X_OPTION, Y_OPTION] } }, 1);
    });
    it('scores the options of a list both options of a merged pair hold', () => {
      // An option holding an anyOf of `required`s, one for each key it declares, beside `pinned`
      const atLeastOne = (pinned: RJSFSchema, ...keys: string[]): RJSFSchema => ({
        ...pinned,
        properties: { ...pinned.properties, ...Object.fromEntries(keys.map((key) => [key, { type: 'string' }])) },
        anyOf: keys.map((key) => ({ required: [key] })),
      });
      const pin = (kind: string): RJSFSchema => ({ properties: { kind: { const: kind } }, required: ['kind'] });
      const declared: RJSFSchema = {
        type: 'object',
        discriminator: { propertyName: 'kind' },
        oneOf: [atLeastOne(pin('a'), 'a1', 'a2'), pin('b')],
        if: true,
        then: { oneOf: [atLeastOne({}, 'x1', 'x2'), Y_OPTION] },
      };
      const rootSchema: RJSFSchema = { type: 'object', properties: { p: declared } };
      const schemaUtils = createSchemaUtils({ validator: buildValidator(rootSchema) }, rootSchema);
      const formData = { kind: 'a', a2: 'q', x2: 'q' };
      const p = schemaUtils.retrieveSchema(declared, formData);
      const options = Array.isArray(p.oneOf) ? p.oneOf.filter(isObject) : [];
      expect(schemaUtils.getClosestMatchingOption(formData, options, 0, 'kind', p)).toBe(0);
      const pair = schemaUtils.retrieveSchema(options[0], formData);
      const inner = Array.isArray(pair.anyOf) ? pair.anyOf.filter(isObject) : [];
      expect(inner).toHaveLength(4);
      expect(schemaUtils.getClosestMatchingOption(formData, inner, 0, undefined, pair)).toBe(3);
    });
    it.each(['then', 'allOf'])(
      'scores the options of a list both options of a pair under %s declare below it (#6033)',
      (key) => {
        const atLeastOne = (...keys: string[]): RJSFSchema => ({
          type: 'object',
          properties: Object.fromEntries(keys.map((name) => [name, { type: 'string' }])),
          anyOf: keys.map((name) => ({ required: [name] })),
        });
        const oneOf: RJSFSchema[] = [
          { properties: { kind: { const: 'a' }, q: atLeastOne('a1', 'a2') }, required: ['kind'] },
          { properties: { kind: { const: 'b' } }, required: ['kind'] },
        ];
        const branch: RJSFSchema = { oneOf: [{ properties: { q: atLeastOne('x1', 'x2') } }, Y_OPTION] };
        const declared: RJSFSchema = {
          type: 'object',
          oneOf,
          ...(key === 'then' ? { if: true, then: branch } : { allOf: [branch] }),
        };
        const rootSchema: RJSFSchema = { type: 'object', properties: { p: declared } };
        const schemaUtils = createSchemaUtils({ validator: buildValidator(rootSchema) }, rootSchema);
        const formData = { kind: 'a', q: { a2: 'v', x2: 'v' } };
        const options = (schemaUtils.retrieveSchema(declared, formData).oneOf ?? []) as RJSFSchema[];
        expect(schemaUtils.getClosestMatchingOption(formData, options, 0)).toBe(0);
        const q = schemaUtils.retrieveSchema(options[0].properties?.q as RJSFSchema, formData.q);
        expect(q.anyOf).toHaveLength(4);
        expect(schemaUtils.getClosestMatchingOption(formData.q, q.anyOf as RJSFSchema[], 0)).toBe(3);
      },
    );
    it('scores a merged option by each definition its options name (#6033)', () => {
      const has = (key: string): RJSFSchema => ({ required: [key] });
      const named = (...names: string[]) => names.map((name) => ({ $ref: `#/definitions/${name}` }));
      const p: RJSFSchema = {
        type: 'object',
        properties: Object.fromEntries(['a1', 'a2', 'x1', 'x2'].map((key) => [key, { type: 'string' }])),
        oneOf: named('a1', 'a2'),
        allOf: [{ oneOf: named('x1', 'x2') }],
      };
      const rootSchema: RJSFSchema = {
        definitions: { a1: has('a1'), a2: has('a2'), x1: has('x1'), x2: has('x2') },
        type: 'object',
        properties: { p },
      };
      const schemaUtils = createSchemaUtils({ validator: buildValidator(rootSchema) }, rootSchema);
      const indexFor = (formData: Record<string, string>) =>
        schemaUtils.getFirstMatchingOption(formData, schemaUtils.retrieveSchema(p, formData).oneOf as RJSFSchema[]);
      expect(indexFor({ a2: 'q', x1: 'q' })).toBe(2);
      expect(indexFor({ a2: 'q', x2: 'q' })).toBe(3);
    });
    it('scores an option merged with one stating only a required, its required loosened', () => {
      const rootSchema = SCHEMA_REQUIRED_ONLY_PAIR;
      const schemaUtils = createSchemaUtils({ validator: buildValidator(rootSchema) }, rootSchema);
      const p = rootSchema.properties?.p as RJSFSchema;
      const { oneOf = [] } = schemaUtils.retrieveSchema(p, REQUIRED_ONLY_PAIR_FORM_DATA);
      expect(schemaUtils.getFirstMatchingOption(REQUIRED_ONLY_PAIR_FORM_DATA, oneOf as RJSFSchema[])).toBe(2);
    });
    // A closer leaves a copy of the written option, which has no place in the root either (#5973)
    it('scores an option an allOf entry closes by the written option it was built from', () => {
      const B: RJSFSchema = { title: 'B', properties: { b: { type: 'string' } }, additionalProperties: true };
      const C: RJSFSchema = { title: 'C', properties: { c: { type: 'string' } }, required: ['c'] };
      const declared: RJSFSchema = {
        type: 'object',
        oneOf: [B, C],
        allOf: [{ properties: { c: {} }, unevaluatedProperties: false }],
      };
      const rootSchema: RJSFSchema = { type: 'object', properties: { p: declared } };
      const schemaUtils = createSchemaUtils({ validator: buildValidator(rootSchema) }, rootSchema);
      const formData = { c: 'x' };
      const p = schemaUtils.retrieveSchema(declared, formData);
      const options = Array.isArray(p.oneOf) ? p.oneOf.filter(isObject) : [];
      expect(options[0]).toEqual({ title: 'B' });
      expect(schemaUtils.getClosestMatchingOption(formData, options, 0, undefined, p)).toBe(1);
    });
    // B1 requires a key the data lacks, so a pair a merge built would lose the tie to B2
    it('keeps the selected option where it ties, as written, with another an allOf entry closes', () => {
      const string: RJSFSchema = { type: 'string' };
      const B1: RJSFSchema = { title: 'B1', properties: { x: string, y: string }, required: ['q'] };
      const B2: RJSFSchema = { title: 'B2', properties: { x: string, z: string } };
      const declared: RJSFSchema = {
        type: 'object',
        oneOf: [B1, B2],
        allOf: [{ properties: { x: {} }, unevaluatedProperties: false }],
      };
      const rootSchema: RJSFSchema = { type: 'object', properties: { p: declared } };
      const schemaUtils = createSchemaUtils({ validator: buildValidator(rootSchema) }, rootSchema);
      const formData = { x: 'a' };
      const p = schemaUtils.retrieveSchema(declared, formData);
      const options = Array.isArray(p.oneOf) ? p.oneOf.filter(isObject) : [];
      expect(options[1]).toEqual({ title: 'B2', properties: { x: string } });
      expect(schemaUtils.getClosestMatchingOption(formData, options, 0, undefined, p)).toBe(0);
    });
    it('scores an option the merge of two patternProperties makes by the options it was built from', () => {
      // Both patterns match `ab`, and merging their `oneOf`s makes options neither pattern has, so none is compiled
      const rootSchema = SCHEMA_TWO_MATCHING_PATTERNS;
      const schemaUtils = createSchemaUtils({ validator: buildValidator(rootSchema) }, rootSchema);
      const formData = { ab: { x: 'q', w: 1 } };
      const ab = schemaUtils.retrieveSchema(rootSchema, formData).properties?.ab;
      const options = isObject(ab) && Array.isArray(ab.oneOf) ? ab.oneOf.filter(isObject) : [];
      expect(options).toHaveLength(4);
      expect(schemaUtils.getClosestMatchingOption(formData.ab, options, 0)).toBe(1);
      expect(
        getDefaultFormState({ validator: buildValidator(rootSchema) }, { schema: rootSchema, rootSchema, formData }),
      ).toEqual(formData);
    });
  });

  describe('for the schemas the schema graph names', () => {
    it('validates an if with no else before and after it holds', () => {
      const rootSchema: RJSFSchema = {
        type: 'object',
        properties: { a: { type: 'string' } },
        if: { properties: { a: { const: 'x' } }, required: ['a'] },
        then: { properties: { extra: { oneOf: [{ type: 'string' }, { type: 'number' }] } } },
      };
      const schemaUtils = createSchemaUtils({ validator: buildValidator(rootSchema) }, rootSchema);
      expect(schemaUtils.retrieveSchema(rootSchema, { a: 'y' }).properties).toEqual({ a: { type: 'string' } });
      const extra = schemaUtils.retrieveSchema(rootSchema, { a: 'x', extra: 5 }).properties?.extra;
      const options = isObject(extra) && Array.isArray(extra.oneOf) ? extra.oneOf.filter(isObject) : [];
      expect(schemaUtils.getClosestMatchingOption(5, options, 0)).toBe(1);
    });
    it.each([
      ['before', { a: 'y' }],
      ['after', { a: 'x', extra: 'e' }],
    ])('scores an option whose if has no else %s the if holds (#5453)', (_when, subFormData) => {
      const rootSchema: RJSFSchema = {
        type: 'object',
        properties: {
          v: {
            oneOf: [
              {
                type: 'object',
                properties: { a: { type: 'string' } },
                if: { properties: { a: { const: 'x' } }, required: ['a'] },
                then: { properties: { extra: { type: 'string' } } },
              },
              { type: 'number' },
            ],
          },
        },
      };
      const schemaUtils = createSchemaUtils({ validator: buildValidator(rootSchema) }, rootSchema);
      const field = schemaUtils.retrieveSchema(rootSchema, { v: subFormData }).properties?.v;
      const options = isObject(field) && Array.isArray(field.oneOf) ? field.oneOf.filter(isObject) : [];
      const retrieved = options.map((option) => schemaUtils.retrieveSchema(option, subFormData));
      expect(schemaUtils.getFirstMatchingOption(subFormData, retrieved)).toBe(0);
      expect(schemaUtils.getClosestMatchingOption(subFormData, retrieved, -1)).toBe(0);
    });
    it("scores an option whose own patternProperties stub the data's keys into it (#5454)", () => {
      const rootSchema: RJSFSchema = {
        type: 'object',
        properties: {
          v: {
            oneOf: [
              {
                type: 'object',
                properties: { id: { type: 'string' } },
                // The issue's `minLength: 2` is spelled as a `pattern`, since ata's standalone code for a `minLength`
                // below the top of a schema calls a helper it declares out of scope
                patternProperties: { '^s_': { type: 'string' }, '^s_n': { pattern: '^x' } },
              },
              { type: 'number' },
            ],
          },
        },
      };
      const schemaUtils = createSchemaUtils({ validator: buildValidator(rootSchema) }, rootSchema);
      const subFormData = { id: 'a', s_na: 'xx' };
      const field = schemaUtils.retrieveSchema(rootSchema, { v: subFormData }).properties?.v;
      const options = isObject(field) && Array.isArray(field.oneOf) ? field.oneOf.filter(isObject) : [];
      const retrieved = options.map((option) => schemaUtils.retrieveSchema(option, subFormData));
      expect(schemaUtils.getFirstMatchingOption(subFormData, retrieved)).toBe(0);
      expect(schemaUtils.getClosestMatchingOption(subFormData, retrieved, -1)).toBe(0);
    });
    it('scores an option that carries an $id, retrieved for the data (#5455)', () => {
      const rootSchema: RJSFSchema = {
        type: 'object',
        properties: {
          v: {
            oneOf: [
              {
                $id: 'myOption',
                type: 'object',
                properties: { id: { type: 'string' } },
                additionalProperties: { type: 'string' },
              },
              { type: 'number' },
            ],
          },
        },
      };
      const schemaUtils = createSchemaUtils({ validator: buildValidator(rootSchema) }, rootSchema);
      const subFormData = { id: 'a', extra: 'x' };
      const field = schemaUtils.retrieveSchema(rootSchema, { v: subFormData }).properties?.v;
      const options = isObject(field) && Array.isArray(field.oneOf) ? field.oneOf.filter(isObject) : [];
      const retrieved = options.map((option) => schemaUtils.retrieveSchema(option, subFormData));
      expect(schemaUtils.getFirstMatchingOption(subFormData, retrieved)).toBe(0);
      expect(schemaUtils.getClosestMatchingOption(subFormData, retrieved, -1)).toBe(0);
      expect(schemaUtils.getClosestMatchingOption(5, retrieved, -1)).toBe(1);
    });
    it.each<[string, RJSFSchema]>([
      [
        'two definitions whose patterns match the keys referring to each other (#5452 a)',
        {
          $ref: '#/definitions/x',
          definitions: {
            x: {
              type: 'object',
              properties: { y: { $ref: '#/definitions/y' } },
              patternProperties: { '^y': { title: 'Y' } },
            },
            y: {
              type: 'object',
              properties: { x: { $ref: '#/definitions/x' } },
              patternProperties: { '^x': { title: 'X' } },
            },
          },
        },
      ],
      [
        'a oneOf of a $ref to the root beside dependencies (#5452 c)',
        {
          type: 'object',
          properties: { a: { type: 'string' }, b: { type: 'string' } },
          dependencies: { a: ['b'] },
          oneOf: [{ $ref: '#' }, { properties: { c: { type: 'string' } } }],
        },
      ],
    ])('builds for %s', (_, rootSchema) => {
      expect(() => buildValidator(rootSchema)).not.toThrow();
    });
    it('compiles and matches an option that is a $ref to the whole root, at every depth', () => {
      const rootSchema: RJSFSchema = {
        type: 'object',
        properties: { name: { type: 'string' }, child: { anyOf: [{ $ref: '#' }, { type: 'string' }] } },
      };
      const validator = buildValidator(rootSchema);
      const option = { $ref: '#/properties/child/anyOf/0' };
      expect(validator.isValid(option, { name: 'b', child: 'leaf' }, rootSchema)).toBe(true);
      expect(validator.isValid(option, { child: { child: { name: 5 } } }, rootSchema)).toBe(false);
      const child = rootSchema.properties?.child;
      const options = isObject(child) && Array.isArray(child.anyOf) ? child.anyOf.filter(isObject) : [];
      const schemaUtils = createSchemaUtils({ validator }, rootSchema);
      expect(schemaUtils.getFirstMatchingOption({ name: 'b', child: 'leaf' }, options)).toBe(0);
    });
    it('compiles a recursive $ref into the root outside its definitions', () => {
      const rootSchema: RJSFSchema = {
        type: 'object',
        properties: {
          tree: {
            type: 'object',
            properties: { name: { type: 'string' }, kids: { type: 'array', items: { $ref: '#/properties/tree' } } },
          },
          v: { oneOf: [{ $ref: '#/properties/tree' }, { type: 'number' }] },
        },
      };
      const validator = buildValidator(rootSchema);
      const option = { $ref: '#/properties/v/oneOf/0' };
      expect(validator.isValid(option, { kids: [{ kids: [{ name: 'c' }] }] }, rootSchema)).toBe(true);
      expect(validator.isValid(option, { kids: [{ kids: [{ name: 5 }] }] }, rootSchema)).toBe(false);
    });
    it('compiles and matches a boolean option, which is handed over as the schema it stands for', () => {
      const rootSchema: RJSFSchema = { type: 'object', properties: { v: { anyOf: [false, true] } } };
      const validator = buildValidator(rootSchema);
      expect(validator.isValid({ not: {} }, 1, rootSchema)).toBe(false);
      expect(validator.isValid({}, 1, rootSchema)).toBe(true);
    });
    it('compiles and scores a recursive definition used as an option', () => {
      const rootSchema: RJSFSchema = {
        definitions: {
          node: {
            type: 'object',
            properties: { n: { type: 'string' }, u: { anyOf: [{ $ref: '#/definitions/node' }, { type: 'string' }] } },
          },
        },
        type: 'object',
        properties: { v: { oneOf: [{ $ref: '#/definitions/node' }, { type: 'number' }] } },
      };
      const schemaUtils = createSchemaUtils({ validator: buildValidator(rootSchema) }, rootSchema);
      const options = rootSchema.properties?.v;
      const list = isObject(options) && Array.isArray(options.oneOf) ? options.oneOf.filter(isObject) : [];
      expect(schemaUtils.getFirstMatchingOption({ n: 'a', u: { n: 'b' } }, list)).toBe(0);
      expect(schemaUtils.getFirstMatchingOption(5, list)).toBe(1);
    });
    it('scores a boolean option retrieved as SchemaField retrieves it, as {}', () => {
      const options: RJSFSchema['anyOf'] = [false, { type: 'object', properties: { y: { type: 'number' } } }, true];
      const rootSchema: RJSFSchema = { type: 'object', properties: { a: { anyOf: options } } };
      const schemaUtils = createSchemaUtils({ validator: buildValidator(rootSchema) }, rootSchema);
      const retrieved = (options ?? []).map((option) => schemaUtils.retrieveSchema(isObject(option) ? option : {}));
      expect(schemaUtils.getClosestMatchingOption({ y: 1 }, retrieved, 0)).toBe(1);
    });
    it.each(DEPENDENCY_SPELLINGS)("matches a dependency's oneOf option on the property it names (%s)", (_, spell) => {
      const rootSchema: RJSFSchema = spell({
        type: 'object',
        properties: { a: { type: 'string', enum: ['p', 'q'] } },
        dependencies: {
          a: {
            oneOf: [
              { properties: { a: { const: 'p' }, p: { default: 'P' } } },
              { properties: { a: { const: 'q' }, q: { default: 'Q' } } },
            ],
          },
        },
      });
      const validator = buildValidator(rootSchema);
      expect(getDefaultFormState({ validator }, { schema: rootSchema, rootSchema, formData: { a: 'q' } })).toEqual({
        a: 'q',
        q: 'Q',
      });
    });
    it.each<[string, RJSFSchema]>([
      ['dependentRequired', { dependentRequired: { card: ['billing'] } }],
      ['dependentSchemas', { dependentSchemas: { card: { properties: { cvc: { type: 'string', default: '000' } } } } }],
    ])('covers the options of a list the field offers beside %s', (_, dependent) => {
      const field: RJSFSchema = {
        type: 'object',
        properties: { card: { type: 'string' }, billing: { type: 'string' } },
        ...dependent,
        oneOf: [
          { title: 'Person', properties: { first: { type: 'string' } }, required: ['first'] },
          { title: 'Company', properties: { vat: { type: 'string', default: 'V' } }, required: ['vat'] },
        ],
      };
      const rootSchema: RJSFSchema = { type: 'object', properties: { pay: field } };
      const schemaUtils = createSchemaUtils({ validator: buildValidator(rootSchema) }, rootSchema);
      const formData = { card: '4', vat: 'V1', junk: 1 };
      const retrieved = schemaUtils.retrieveSchema(field, formData);
      expect(schemaUtils.getClosestMatchingOption(formData, (retrieved.oneOf ?? []).filter(isObject), 0)).toBe(1);
      const cvc = 'dependentSchemas' in dependent ? { cvc: '000' } : {};
      expect(schemaUtils.getDefaultFormState(rootSchema, { pay: formData })).toEqual({ pay: { ...formData, ...cvc } });
      expect(schemaUtils.omitExtraData(rootSchema, { pay: formData })).toEqual({ pay: { card: '4', vat: 'V1' } });
    });
    const discriminatedOptions: RJSFSchema[] = [
      { properties: { kind: { type: 'string', const: 'a' }, a: { type: 'string' } } },
      { properties: { kind: { type: 'string', const: 'b' }, b: { type: 'string' } } },
    ];
    const discriminator = { propertyName: 'kind' };
    const discriminatorOnly: RJSFSchema = { discriminator };
    it.each<[string, RJSFSchema, RJSFSchema]>([
      ['beside the oneOf', { definitions: {} }, { discriminator, oneOf: discriminatedOptions }],
      [
        'beside a $ref to the oneOf',
        { definitions: { S: { oneOf: discriminatedOptions } } },
        { $ref: '#/definitions/S', discriminator },
      ],
      [
        'beside an allOf holding the oneOf',
        { definitions: {} },
        { discriminator, allOf: [{ oneOf: discriminatedOptions }] },
      ],
      [
        'in an allOf beside the oneOf',
        { definitions: {} },
        { allOf: [discriminatorOnly], oneOf: discriminatedOptions },
      ],
    ])('matches the options of a field whose discriminator is declared %s', (_where, base, field) => {
      const rootSchema: RJSFSchema = { ...base, type: 'object', properties: { s: field } };
      const schemaUtils = createSchemaUtils({ validator: buildValidator(rootSchema) }, rootSchema);
      const formData = { b: 'q' };
      const retrieved = schemaUtils.retrieveSchema(field, formData);
      const options = (retrieved.oneOf ?? []).filter(isObject);
      expect(
        schemaUtils.getClosestMatchingOption(formData, options, 0, getDiscriminatorFieldFromSchema(retrieved)),
      ).toBe(1);
    });
    it.each(['http://example.com/root.json#', 'http://example.com/root.json'])(
      'checks a condition and an option of a root whose $id is %s',
      ($id) => {
        const option: RJSFSchema = { properties: { y: { $ref: '#/definitions/n' } } };
        const rootSchema: RJSFSchema = {
          $id,
          definitions: { n: { type: 'number' } },
          type: 'object',
          properties: {
            k: { type: 'string', default: 'x' },
            o: { anyOf: [{ properties: { x: { type: 'string' }, y: { type: 'string' } } }, option] },
          },
          if: { properties: { k: { const: 'x' } } },
          then: { properties: { t: { default: 't' } } },
          else: { properties: { e: { default: 'e' } } },
        };
        const validator = buildValidator(rootSchema);
        expect(getDefaultFormState({ validator }, { schema: rootSchema, rootSchema, formData: {} })).toEqual({
          k: 'x',
          t: 't',
        });
        const property = rootSchema.properties?.o;
        const anyOf = isObject(property) && Array.isArray(property.anyOf) ? property.anyOf.filter(isObject) : [];
        expect(createSchemaUtils({ validator }, rootSchema).getFirstMatchingOption({ y: 1 }, anyOf)).toBe(1);
      },
    );
    it.each(['a$b', 'a:b', 'a+b', 'a@b', 'a#b', 'a b', 'a%b', 'a/b', 'a~b'])(
      'checks the options and a condition under $defs and a property named %s',
      (name) => {
        const rootSchema: RJSFSchema = {
          $defs: {
            T: {
              type: 'object',
              properties: { k: { type: 'string', default: 'x' } },
              if: { properties: { k: { const: 'x' } } },
              then: { properties: { t: { default: 't' } } },
              else: { properties: { e: { default: 'e' } } },
            },
          },
          type: 'object',
          properties: {
            d: { $ref: '#/$defs/T' },
            [name]: {
              anyOf: [
                { properties: { x: { type: 'string' }, y: { type: 'string' } } },
                { properties: { y: { type: 'number' } } },
              ],
            },
          },
        };
        const validator = buildValidator(rootSchema);
        expect(getDefaultFormState({ validator }, { schema: rootSchema, rootSchema, formData: {} })).toEqual({
          d: { k: 'x', t: 't' },
        });
        const property = rootSchema.properties?.[name];
        const anyOf = isObject(property) && Array.isArray(property.anyOf) ? property.anyOf.filter(isObject) : [];
        expect(createSchemaUtils({ validator }, rootSchema).getFirstMatchingOption({ y: 1 }, anyOf)).toBe(1);
      },
    );
  });
}
