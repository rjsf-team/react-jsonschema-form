import { createSchemaUtils, getValidationTarget, isObject } from '../../src/index.ts';
import type { RJSFSchema, ValidatorType } from '../../src/index.ts';
import { getDefaultFormState } from '../../src/schema/index.ts';
import { DEPENDENCY_SPELLINGS } from './dependencySpellings.ts';

/** Returns the `anyOf`/`oneOf` options of the `schema`'s own keyword `key` */
function optionsOf(schema: RJSFSchema | boolean | undefined, key: 'anyOf' | 'oneOf'): RJSFSchema[] {
  const options = isObject(schema) ? schema[key] : undefined;
  return Array.isArray(options) ? options.filter(isObject) : [];
}

/** Runs the cases where what a form hands a validator, a pointer into the root or a copy scoring derives, depends on
 * the validator resolving it as JSON Schema does. Each validator package runs them against its live validator and,
 * where it has one, its precompiled one.
 *
 * @param buildValidator - Returns the package's validator for the `rootSchema`
 */
export default function pointerValidationTests(buildValidator: (rootSchema: RJSFSchema) => ValidatorType) {
  describe('validating by pointers into the root', () => {
    it('chooses an option holding only a required by the keys it requires', () => {
      const rootSchema: RJSFSchema = {
        type: 'object',
        properties: { email: { type: 'string' }, phone: { type: 'string' } },
        anyOf: [
          { title: 'By email', required: ['email'] },
          { title: 'By phone', required: ['phone'] },
        ],
      };
      const schemaUtils = createSchemaUtils({ validator: buildValidator(rootSchema) }, rootSchema);
      const options = optionsOf(rootSchema, 'anyOf');
      expect(schemaUtils.getFirstMatchingOption({ phone: '1' }, options)).toBe(1);
      expect(schemaUtils.getClosestMatchingOption({ phone: '1' }, options)).toBe(1);
    });
    it('matches an option written as a $ref, or composed with an allOf, as the option written in place', () => {
      const rootSchema: RJSFSchema = {
        definitions: {
          A: { type: 'object', properties: { a: { type: 'number' } }, required: ['a'] },
          B: { type: 'object', properties: { b: { type: 'number' } }, required: ['b'] },
          Base: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
        },
        type: 'object',
        properties: {
          refs: { oneOf: [{ $ref: '#/definitions/A' }, { $ref: '#/definitions/B' }] },
          kinds: {
            oneOf: [
              { properties: { kind: { const: 'y' } } },
              { allOf: [{ $ref: '#/definitions/Base' }], properties: { kind: { const: 'x' } } },
            ],
          },
        },
      };
      const schemaUtils = createSchemaUtils({ validator: buildValidator(rootSchema) }, rootSchema);
      const { refs, kinds } = rootSchema.properties ?? {};
      expect(schemaUtils.getFirstMatchingOption({ b: 1 }, optionsOf(refs, 'oneOf'))).toBe(1);
      expect(schemaUtils.getFirstMatchingOption({ kind: 'x' }, optionsOf(kinds, 'oneOf'))).toBe(1);
    });
    it('scores options retrieved again with other data, sharing subtrees with the last results, by their pointers', () => {
      const pet: RJSFSchema = {
        type: 'object',
        allOf: [{ required: ['kind'] }],
        required: ['id'],
        properties: { kind: { type: 'string' }, id: { type: 'string' } },
        if: { properties: { kind: { const: 'a' } } },
        then: { properties: { extra: { type: 'string' } } },
      };
      const rootSchema: RJSFSchema = {
        type: 'object',
        properties: { pet: { oneOf: [pet, { type: 'object', properties: { n: { type: 'number' } } }] } },
      };
      const schemaUtils = createSchemaUtils({ validator: buildValidator(rootSchema) }, rootSchema);
      const options = optionsOf(rootSchema.properties?.pet, 'oneOf');
      const viewsFor = (data: object) => options.map((option) => schemaUtils.retrieveSchema(option, data));
      viewsFor({ kind: 'a', id: '1' });
      const data = { kind: 'x', id: '1' };
      expect(schemaUtils.getClosestMatchingOption(data, viewsFor(data))).toBe(0);
    });
    it('matches an option by a key the data holds a value for, not one an option switch cleared to undefined', () => {
      const rootSchema: RJSFSchema = {
        type: 'object',
        properties: {
          v: {
            oneOf: [
              { type: 'object', properties: { phone: { type: 'string' } } },
              { type: 'object', properties: { email: { type: 'string' } } },
            ],
          },
        },
      };
      const schemaUtils = createSchemaUtils({ validator: buildValidator(rootSchema) }, rootSchema);
      const options = optionsOf(rootSchema.properties?.v, 'oneOf');
      const data = { phone: undefined, email: 'a' };
      expect(schemaUtils.getFirstMatchingOption(data, options)).toBe(1);
      expect(schemaUtils.getClosestMatchingOption(data, options, 1)).toBe(1);
    });
    it('checks an if that is a $ref into a root carrying an $id against that root', () => {
      const rootSchema: RJSFSchema = {
        $id: 'http://example.com/root.json',
        definitions: { I: { properties: { k: { const: 'x' } } } },
        type: 'object',
        properties: { k: { type: 'string', default: 'x' } },
        if: { $ref: '#/definitions/I' },
        then: { properties: { t: { type: 'string', default: 't' } } },
        else: { properties: { e: { type: 'string', default: 'e' } } },
      };
      const validator = buildValidator(rootSchema);
      expect(getDefaultFormState({ validator }, { schema: rootSchema, rootSchema, formData: { k: 'x' } })).toEqual({
        k: 'x',
        t: 't',
      });
    });
    it("checks an if below a nested $id against that resource's definitions", () => {
      const rootSchema: RJSFSchema = {
        $id: 'http://example.com/root.json',
        definitions: { kind: { const: 'root' } },
        type: 'object',
        properties: {
          n: {
            $id: 'http://example.com/nested.json',
            definitions: { kind: { const: 'nested' } },
            type: 'object',
            properties: { kind: { type: 'string' } },
            if: { properties: { kind: { $ref: '#/definitions/kind' } }, required: ['kind'] },
            then: { properties: { t: { type: 'string', default: 't' } } },
            else: { properties: { e: { type: 'string', default: 'e' } } },
          },
        },
      };
      const schemaUtils = createSchemaUtils({ validator: buildValidator(rootSchema) }, rootSchema);
      expect(schemaUtils.getDefaultFormState(rootSchema, { n: { kind: 'nested' } })).toEqual({
        n: { kind: 'nested', t: 't' },
      });
      expect(schemaUtils.getDefaultFormState(rootSchema, { n: { kind: 'root' } })).toEqual({
        n: { kind: 'root', e: 'e' },
      });
    });
    it.each(DEPENDENCY_SPELLINGS)(
      'applies the dependency oneOf option matched on a property whose name ends in # (%s)',
      (_, spell) => {
        const rootSchema: RJSFSchema = spell({
          type: 'object',
          properties: { 'Phone #': { type: 'string', enum: ['Home', 'Work'] } },
          dependencies: {
            'Phone #': {
              oneOf: [
                { properties: { 'Phone #': { enum: ['Home'] }, home: { default: 'HOME' } } },
                { properties: { 'Phone #': { enum: ['Work'] }, ext: { default: 'EXT' } } },
              ],
            },
          },
        });
        const validator = buildValidator(rootSchema);
        expect(getDefaultFormState({ validator }, { schema: rootSchema, formData: { 'Phone #': 'Work' } })).toEqual({
          'Phone #': 'Work',
          ext: 'EXT',
        });
      },
    );
    it('reads the $refs below an option with an $id of its own against that $id, with and without a required', () => {
      const option = (name: string, kind: string, required: string[]): RJSFSchema => ({
        $id: `http://example.com/${name}.json`,
        definitions: { kind: { const: kind } },
        type: 'object',
        properties: { kind: { type: 'string' } },
        not: { properties: { kind: { not: { $ref: '#/definitions/kind' } } } },
        required,
      });
      for (const required of [[], ['kind']]) {
        const rootSchema: RJSFSchema = {
          properties: { p: { oneOf: [option('A', 'a', required), option('B', 'b', required)] } },
        };
        const schemaUtils = createSchemaUtils({ validator: buildValidator(rootSchema) }, rootSchema);
        const options = optionsOf(rootSchema.properties?.p, 'oneOf');
        expect(schemaUtils.getFirstMatchingOption({ kind: 'b' }, options)).toBe(1);
        expect(schemaUtils.getClosestMatchingOption({ kind: 'b' }, options)).toBe(1);
      }
    });
    it('counts a key a patternProperties names in an allOf entry declaring no properties', () => {
      const options: RJSFSchema[] = [
        { type: 'object', properties: { b: { type: 'number' } }, additionalProperties: false },
        { type: 'object', properties: { a: { type: 'string' } }, allOf: [{ patternProperties: { '^x_': {} } }] },
      ];
      const rootSchema: RJSFSchema = { type: 'object', properties: { v: { oneOf: options } } };
      const schemaUtils = createSchemaUtils({ validator: buildValidator(rootSchema) }, rootSchema);
      expect(schemaUtils.getFirstMatchingOption({ x_1: 5 }, options)).toBe(1);
      expect(schemaUtils.getClosestMatchingOption({ x_1: 5 }, options)).toBe(1);
      expect(schemaUtils.omitExtraData(rootSchema, { v: { x_1: 5 } })).toEqual({ v: { x_1: 5 } });
    });
    it.each(DEPENDENCY_SPELLINGS)(
      'applies no dependency oneOf option when the property fits two, one of them declaring it in an allOf entry (%s)',
      (_, spell) => {
        const rootSchema: RJSFSchema = spell({
          type: 'object',
          properties: { k: { type: 'string', enum: ['a', 'b'] } },
          dependencies: {
            k: {
              oneOf: [
                {
                  allOf: [{ properties: { k: { enum: ['a', 'b'] } } }],
                  properties: { ka: { type: 'string', default: 'A' } },
                },
                { properties: { k: { enum: ['b'] }, kb: { type: 'string', default: 'B' } } },
              ],
            },
          },
        });
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        expect(
          getDefaultFormState({ validator: buildValidator(rootSchema) }, { schema: rootSchema, formData: { k: 'b' } }),
        ).toEqual({ k: 'b' });
        expect(warn).toHaveBeenCalledWith(expect.stringContaining('ignoring oneOf in dependencies of "k"'));
        warn.mockRestore();
      },
    );
    it.each(DEPENDENCY_SPELLINGS)(
      'reads a boolean if, and a boolean property of a dependency oneOf option, as what they say (%s)',
      (_, spell) => {
        const conditional: RJSFSchema = {
          type: 'object',
          if: false,
          then: { properties: { t: { default: 'THEN' } } },
          else: { properties: { e: { default: 'ELSE' } } },
        };
        expect(
          getDefaultFormState({ validator: buildValidator(conditional) }, { schema: conditional, formData: {} }),
        ).toEqual({ e: 'ELSE' });
        const dependent: RJSFSchema = spell({
          properties: { a: { type: 'string' } },
          dependencies: {
            a: {
              oneOf: [
                { properties: { a: false, one: { default: 'ONE' } } },
                { properties: { a: true, two: { default: 'TWO' } } },
              ],
            },
          },
        });
        expect(
          getDefaultFormState({ validator: buildValidator(dependent) }, { schema: dependent, formData: { a: 'z' } }),
        ).toEqual({ a: 'z', two: 'TWO' });
      },
    );
    it('chooses an option behind a $ref into definitions named with percent-encoded characters', () => {
      const rootSchema: RJSFSchema = {
        definitions: {
          'a b': { type: 'object', properties: { k: { const: 'a' }, x: { type: 'string' } } },
          'c%d': { type: 'object', properties: { k: { const: 'b' }, y: { type: 'string' } } },
        },
        type: 'object',
        properties: { v: { oneOf: [{ $ref: '#/definitions/a%20b' }, { $ref: '#/definitions/c%25d' }] } },
      };
      const validator = buildValidator(rootSchema);
      const schemaUtils = createSchemaUtils({ validator }, rootSchema);
      const options = optionsOf(rootSchema.properties?.v, 'oneOf');
      expect(schemaUtils.getFirstMatchingOption({ k: 'b' }, options)).toBe(1);
      expect(schemaUtils.getClosestMatchingOption({ k: 'b' }, options)).toBe(1);
      expect(validator.isValid(rootSchema, { v: { k: 'b' } }, rootSchema)).toBe(true);
    });
    it('chooses an option behind a $ref into definitions of a root holding both definitions and $defs', () => {
      const rootSchema: RJSFSchema = {
        definitions: { A: { type: 'object', properties: { k: { const: 'a' }, x: { type: 'string' } } } },
        $defs: { B: { type: 'object', properties: { k: { const: 'b' }, y: { type: 'string' } } } },
        type: 'object',
        properties: { v: { oneOf: [{ $ref: '#/definitions/A' }, { $ref: '#/$defs/B' }] } },
      };
      const validator = buildValidator(rootSchema);
      const schemaUtils = createSchemaUtils({ validator }, rootSchema);
      const options = optionsOf(rootSchema.properties?.v, 'oneOf');
      expect(schemaUtils.getFirstMatchingOption({ k: 'b' }, options)).toBe(1);
      expect(schemaUtils.getClosestMatchingOption({ k: 'b' }, options)).toBe(1);
      expect(validator.isValid(rootSchema, { v: { k: 'b' } }, rootSchema)).toBe(true);
    });
    it.each([
      '#',
      '#root',
      'http://example.com/root.json#foo',
      'http://example.com/a b.json',
      'http://example.com:80/a.json',
    ])('resolves the pointers into a root whose $id is %j against the id the root is registered under', (id) => {
      const rootSchema: RJSFSchema = {
        $id: id,
        definitions: {
          A: { type: 'object', properties: { k: { const: 'a' } }, required: ['k'] },
          B: { type: 'object', properties: { k: { const: 'b' } }, required: ['k'] },
        },
        type: 'object',
        properties: {
          k: { type: 'string' },
          v: { oneOf: [{ $ref: '#/definitions/A' }, { $ref: '#/definitions/B' }] },
        },
        if: { properties: { k: { const: 'x' } }, required: ['k'] },
        then: { properties: { t: { type: 'string', default: 'T' } } },
        else: { properties: { e: { type: 'string', default: 'E' } } },
      };
      const validator = buildValidator(rootSchema);
      const schemaUtils = createSchemaUtils({ validator }, rootSchema);
      expect(schemaUtils.getFirstMatchingOption({ k: 'b' }, optionsOf(rootSchema.properties?.v, 'oneOf'))).toBe(1);
      expect(schemaUtils.getDefaultFormState(rootSchema, { k: 'x', v: { k: 'b' } })).toEqual({
        k: 'x',
        v: { k: 'b' },
        t: 'T',
      });
    });
    describe('reads an option declaring its discriminator in an allOf entry beside a $ref to a base declaring it too', () => {
      const pet = (kind: string, petType: RJSFSchema = { const: kind }): RJSFSchema => ({
        allOf: [{ $ref: '#/definitions/Base' }, { properties: { petType, [kind]: { type: 'string' } } }],
      });
      const pets = (cat: RJSFSchema, dog: RJSFSchema): RJSFSchema => ({
        discriminator: { propertyName: 'petType' },
        oneOf: [cat, dog],
      });
      const base = (petType: RJSFSchema, cat: RJSFSchema = pet('cat'), dog: RJSFSchema = pet('dog')): RJSFSchema => ({
        definitions: { Base: { type: 'object', properties: { petType } } },
        type: 'object',
        properties: { pet: pets(cat, dog) },
      });
      const generic: RJSFSchema = { type: 'string' };
      const enumerating: RJSFSchema = { type: 'string', enum: ['cat', 'dog'] };
      it.each([
        ['a generic base', generic],
        ['a base enumerating every kind', enumerating],
      ])('choosing the option whose own declaration holds the value over %s', (_name, petType) => {
        const rootSchema = base(petType);
        const schemaUtils = createSchemaUtils({ validator: buildValidator(rootSchema) }, rootSchema);
        const options = optionsOf(rootSchema.properties?.pet, 'oneOf');
        expect(schemaUtils.getFirstMatchingOption({ petType: 'dog' }, options, 'petType')).toBe(1);
        expect(schemaUtils.getFirstMatchingOption({ petType: 'dog' }, options)).toBe(1);
        expect(schemaUtils.getClosestMatchingOption({ petType: 'dog' }, options, 0, 'petType')).toBe(1);
        expect(schemaUtils.omitExtraData(rootSchema, { pet: { petType: 'dog', dog: 'woof', cat: 'x' } })).toEqual({
          pet: { petType: 'dog', dog: 'woof' },
        });
      });
      it('checking the value against a declaration the validator has to read, a pattern', () => {
        const rootSchema = base(generic, pet('cat', { pattern: '^c' }), pet('dog', { pattern: '^d' }));
        const schemaUtils = createSchemaUtils({ validator: buildValidator(rootSchema) }, rootSchema);
        const options = optionsOf(rootSchema.properties?.pet, 'oneOf');
        expect(schemaUtils.getFirstMatchingOption({ petType: 'dog' }, options, 'petType')).toBe(1);
      });
      it.each([
        ['a pattern', { pattern: '^c' }, { pattern: '^d' }],
        ['a $ref to a const', { $ref: '#/definitions/CatKind' }, { $ref: '#/definitions/DogKind' }],
        ['an allOf of a const', { allOf: [{ const: 'cat' }] }, { allOf: [{ const: 'dog' }] }],
      ])(
        'checking the value against a base enumerating every kind and an own declaration that is %s',
        (_name, catKind: RJSFSchema, dogKind: RJSFSchema) => {
          const rootSchema = base(enumerating, pet('cat', catKind), pet('dog', dogKind));
          rootSchema.definitions = { ...rootSchema.definitions, CatKind: { const: 'cat' }, DogKind: { const: 'dog' } };
          const schemaUtils = createSchemaUtils({ validator: buildValidator(rootSchema) }, rootSchema);
          const options = optionsOf(rootSchema.properties?.pet, 'oneOf');
          expect(schemaUtils.getFirstMatchingOption({ petType: 'dog' }, options, 'petType')).toBe(1);
          expect(schemaUtils.getClosestMatchingOption({ petType: 'dog' }, options, 0, 'petType')).toBe(1);
        },
      );
      it('choosing a dependency oneOf option the same way', () => {
        const kind = (value: string): RJSFSchema => ({
          allOf: [
            { $ref: '#/definitions/Base' },
            { properties: { k: { enum: [value] }, [value]: { type: 'string', default: value.toUpperCase() } } },
          ],
        });
        const rootSchema: RJSFSchema = {
          definitions: {
            Base: { properties: { k: { type: 'string', enum: ['a', 'b'] } } },
            A: kind('a'),
            B: kind('b'),
          },
          type: 'object',
          properties: { k: { type: 'string', enum: ['a', 'b'] } },
          dependencies: { k: { oneOf: [{ $ref: '#/definitions/A' }, { $ref: '#/definitions/B' }] } },
        };
        const schemaUtils = createSchemaUtils({ validator: buildValidator(rootSchema) }, rootSchema);
        expect(schemaUtils.getDefaultFormState(rootSchema, { k: 'b' })).toEqual({ k: 'b', b: 'B' });
      });
    });
  });
}

/** Returns the package's validator for the root `runWith`, which equals `compiledFrom` but may share other objects: a
 * precompiled validator is compiled from `compiledFrom` and handed `runWith`
 */
export type BuildValidatorFor = (compiledFrom: RJSFSchema, runWith: RJSFSchema) => ValidatorType;

/** Returns a maker of the object `make` makes, for a root built from what it makes: one sharing objects gets the
 * same object at every place it uses one, and an equal root sharing none, as `JSON.parse()` would make, a new one
 */
type Reuse = <T>(make: () => T) => () => T;

const sharing: Reuse = (make) => {
  const made = make();
  return () => made;
};

const copying: Reuse = (make) => make;

/** The pairs of equal roots a precompiled validator is compiled from and run with, which share different objects */
const SHARINGS: [string, Reuse, Reuse][] = [
  ['compiled from a root sharing objects and run with an equal one sharing none', sharing, copying],
  ['compiled from a root sharing no objects and run with an equal one sharing them', copying, sharing],
];

/** Runs the cases where a precompiled validator is compiled from a root and handed an equal one that shares other
 * objects, such as a module's schema and its JSON copy: the form has to name a subschema the root holds in several
 * places the same way whichever objects the root shares. Each validator package runs them against its live validator
 * and, where it has one, its precompiled one.
 *
 * @param buildValidator - Returns the package's validator for a root equal to the one it was compiled from
 */
export function sharedObjectValidationTests(buildValidator: BuildValidatorFor) {
  describe.each(SHARINGS)('validating %s', (_name, compiledReuse, runReuse) => {
    /** Returns the schema utils for the root `build` makes, with the validator compiled from the equal root it makes */
    function utilsFor(build: (reuse: Reuse) => RJSFSchema) {
      const rootSchema = build(runReuse);
      const validator = buildValidator(build(compiledReuse), rootSchema);
      return { rootSchema, validator, schemaUtils: createSchemaUtils({ validator }, rootSchema) };
    }

    it('reads an object holding an if and options at each place the root holds it', () => {
      const { rootSchema, schemaUtils } = utilsFor((reuse) => {
        const contact = reuse((): RJSFSchema => ({
          type: 'object',
          properties: { kind: { enum: ['email', 'phone'] } },
          oneOf: [
            { type: 'object', properties: { email: { type: 'string' } }, required: ['email'] },
            { type: 'object', properties: { phone: { type: 'string' } }, required: ['phone'] },
          ],
          if: { properties: { kind: { const: 'email' } }, required: ['kind'] },
          then: { properties: { verified: { type: 'boolean', default: false } } },
        }));
        return { type: 'object', properties: { home: contact(), work: contact() } };
      });
      expect(schemaUtils.getDefaultFormState(rootSchema, { work: { kind: 'email' } })).toEqual({
        work: { kind: 'email', verified: false },
      });
      for (const field of ['home', 'work']) {
        const options = optionsOf(rootSchema.properties?.[field], 'oneOf');
        const data = { phone: '1' };
        const retrieved = options.map((option) => schemaUtils.retrieveSchema(option, data));
        expect(schemaUtils.getFirstMatchingOption(data, retrieved)).toBe(1);
        expect(schemaUtils.getClosestMatchingOption(data, retrieved)).toBe(1);
      }
      expect(schemaUtils.omitExtraData(rootSchema, { work: { kind: 'phone', phone: '1', fax: '2' } })).toEqual({
        work: { kind: 'phone', phone: '1' },
      });
    });
    it('scores an option holding a subschema the root holds elsewhere too', () => {
      const { rootSchema, schemaUtils } = utilsFor((reuse) => {
        const text = reuse((): RJSFSchema => ({ type: 'string' }));
        const contact = (): RJSFSchema => ({
          type: 'object',
          oneOf: [
            { type: 'object', properties: { email: text() }, required: ['email'] },
            { type: 'object', properties: { phone: { type: 'string' } }, required: ['phone'] },
          ],
        });
        return { type: 'object', properties: { name: text(), home: contact(), work: contact() } };
      });
      for (const field of ['home', 'work']) {
        const options = optionsOf(rootSchema.properties?.[field], 'oneOf');
        const data = { email: 'a' };
        const retrieved = options.map((option) => schemaUtils.retrieveSchema(option, data));
        expect(schemaUtils.getFirstMatchingOption(data, retrieved)).toBe(0);
        expect(schemaUtils.getClosestMatchingOption(data, retrieved, 1)).toBe(0);
      }
      expect(schemaUtils.omitExtraData(rootSchema, { home: { email: 'a', fax: '2' } })).toEqual({
        home: { email: 'a' },
      });
    });
    it('names an option where the root holds it as one, though it holds the object first as a property', () => {
      const { rootSchema, validator, schemaUtils } = utilsFor((reuse) => {
        const byEmail = reuse((): RJSFSchema => ({
          type: 'object',
          properties: { email: { type: 'string' } },
          required: ['email'],
        }));
        const byPhone: RJSFSchema = { type: 'object', properties: { phone: { type: 'string' } }, required: ['phone'] };
        return { type: 'object', properties: { primary: byEmail(), contact: { oneOf: [byEmail(), byPhone] } } };
      });
      const options = optionsOf(rootSchema.properties?.contact, 'oneOf');
      expect(schemaUtils.getFirstMatchingOption({ phone: '1' }, options)).toBe(1);
      expect(schemaUtils.getClosestMatchingOption({ email: 'a' }, options, 1)).toBe(0);
      const chosen = schemaUtils.retrieveSchema(options[0], { email: 'a' });
      expect(validator.isValid(getValidationTarget(chosen, rootSchema), { email: 'a' }, rootSchema)).toBe(true);
    });
    it('checks an if where the root holds it as one, though it holds the object first as a definition', () => {
      const { rootSchema, schemaUtils } = utilsFor((reuse) => {
        const isEmail = reuse((): RJSFSchema => ({ properties: { kind: { const: 'email' } }, required: ['kind'] }));
        return {
          definitions: { isEmail: isEmail() },
          type: 'object',
          properties: { kind: { type: 'string' } },
          if: isEmail(),
          then: { properties: { verified: { type: 'boolean', default: false } } },
        };
      });
      expect(schemaUtils.getDefaultFormState(rootSchema, { kind: 'email' })).toEqual({
        kind: 'email',
        verified: false,
      });
      expect(schemaUtils.omitExtraData(rootSchema, { kind: 'email', verified: true, fax: '2' })).toEqual({
        kind: 'email',
        verified: true,
      });
    });
    it('matches a dependency oneOf option the root holds first as an option of a property', () => {
      const { rootSchema, schemaUtils } = utilsFor((reuse) => {
        const work = reuse((): RJSFSchema => ({
          properties: { kind: { enum: ['work'] }, ext: { type: 'string', default: 'EXT' } },
        }));
        return {
          type: 'object',
          properties: { kind: { type: 'string', enum: ['home', 'work'] }, sample: { oneOf: [work()] } },
          dependencies: { kind: { oneOf: [{ properties: { kind: { enum: ['home'] } } }, work()] } },
        };
      });
      expect(schemaUtils.getDefaultFormState(rootSchema, { kind: 'work', sample: {} })).toEqual({
        kind: 'work',
        sample: { ext: 'EXT' },
        ext: 'EXT',
      });
    });
    it('scores an option through a $ref by the place the $ref names, which the root holds first elsewhere', () => {
      const { rootSchema, schemaUtils } = utilsFor((reuse) => {
        const base = reuse((): RJSFSchema => ({ type: 'object', properties: { id: { type: 'string' } } }));
        return {
          type: 'object',
          properties: {
            b: base(),
            v: {
              oneOf: [
                { $ref: '#/definitions/Base', required: ['id'] },
                { type: 'object', properties: { n: { type: 'number' } }, required: ['n'] },
              ],
            },
          },
          definitions: { Base: base() },
        };
      });
      const options = optionsOf(rootSchema.properties?.v, 'oneOf');
      expect(schemaUtils.getFirstMatchingOption({ n: 1 }, options)).toBe(1);
      expect(schemaUtils.getClosestMatchingOption({ id: 'a' }, options, 1)).toBe(0);
    });
  });
}

/** Runs the cases where one subschema object sits in two resources, the root and a nested `$id`, so the form has to
 * name the one the option it scores sits in. ata's and cfworker's engines resolve such an object against one of the
 * resources whatever the pointer names, so only the validators whose engines resolve it run them.
 *
 * @param buildValidator - Returns the package's validator for a root equal to the one it was compiled from
 */
export function sharedSubschemaValidationTests(buildValidator: BuildValidatorFor) {
  describe.each(SHARINGS)(
    'scores an option in a nested $id against that resource, holding an object the resource holds first elsewhere, %s',
    (_name, compiledReuse, runReuse) => {
      it('choosing the option whose property the resource defines', () => {
        const build = (reuse: Reuse): RJSFSchema => {
          const ofKind = reuse((): RJSFSchema => ({ $ref: '#/definitions/K' }));
          return {
            definitions: { K: { type: 'string', const: 'root' } },
            type: 'object',
            properties: {
              a: { type: 'object', properties: { k: ofKind() } },
              n: {
                $id: 'http://example.com/nested.json',
                definitions: { K: { type: 'string', const: 'nested' }, Kind: ofKind() },
                oneOf: [
                  { type: 'object', properties: { z: { type: 'string' } } },
                  { type: 'object', properties: { k: ofKind() }, required: ['k'] },
                ],
              },
            },
          };
        };
        const rootSchema = build(runReuse);
        const schemaUtils = createSchemaUtils(
          { validator: buildValidator(build(compiledReuse), rootSchema) },
          rootSchema,
        );
        const options = optionsOf(rootSchema.properties?.n, 'oneOf');
        expect(schemaUtils.getFirstMatchingOption({ k: 'nested' }, options)).toBe(1);
        expect(schemaUtils.getClosestMatchingOption({ k: 'nested' }, options)).toBe(1);
      });
    },
  );
  describe('scores an option in a nested $id against that resource where it shares a subschema object with the root', () => {
    const property: RJSFSchema = { $ref: '#/definitions/K' };
    const entry: RJSFSchema = { properties: { k: { $ref: '#/definitions/K' } }, required: ['k'] };
    it.each<[string, RJSFSchema, RJSFSchema]>([
      ['a property', property, { type: 'object', properties: { k: property }, required: ['k'] }],
      ['an allOf entry', { type: 'object', allOf: [entry] }, { type: 'object', allOf: [entry] }],
      ['a then', { if: true, then: entry }, { type: 'object', if: true, then: entry }],
    ])('%s', (_name, rootUse, option) => {
      const options: RJSFSchema[] = [{ type: 'object', properties: { z: { type: 'string' } } }, option];
      const rootSchema: RJSFSchema = {
        definitions: { K: { type: 'string', const: 'root' } },
        type: 'object',
        properties: {
          a: { type: 'object', properties: { k: rootUse } },
          n: {
            $id: 'http://example.com/nested.json',
            definitions: { K: { type: 'string', const: 'nested' } },
            oneOf: options,
          },
        },
      };
      const schemaUtils = createSchemaUtils({ validator: buildValidator(rootSchema, rootSchema) }, rootSchema);
      expect(schemaUtils.getFirstMatchingOption({ k: 'nested' }, options)).toBe(1);
      expect(schemaUtils.getClosestMatchingOption({ k: 'nested' }, options)).toBe(1);
    });
  });
}

/** Runs the cases where a form hands a live validator a root whose `$ref`s it made absolute against the root's `$id`.
 * A precompiled validator is compiled from the root as written, and rejects that root as one it was not compiled from.
 *
 * @param buildValidator - Returns the package's live validator
 */
export function absoluteRefValidationTests(buildValidator: () => ValidatorType) {
  describe('validating by pointers into a root whose $refs are absolute', () => {
    it('resolves the $refs of options and an if made absolute against the $id of a 2020-12 root', () => {
      const rootSchema: RJSFSchema = {
        $schema: 'https://json-schema.org/draft/2020-12/schema',
        $id: 'https://example.com/root.json',
        $defs: {
          A: { type: 'object', properties: { k: { const: 'a' }, x: { type: 'string', default: 'X' } } },
          B: { type: 'object', properties: { k: { const: 'b' }, y: { type: 'string', default: 'Y' } } },
          isB: { properties: { k: { const: 'b' } }, required: ['k'] },
        },
        type: 'object',
        properties: { k: { type: 'string' }, v: { oneOf: [{ $ref: '#/$defs/A' }, { $ref: '#/$defs/B' }] } },
        if: { $ref: '#/$defs/isB' },
        then: { properties: { t: { type: 'string', default: 'THEN' } } },
        else: { properties: { e: { type: 'string', default: 'ELSE' } } },
      };
      const schemaUtils = createSchemaUtils({ validator: buildValidator() }, rootSchema);
      const root = schemaUtils.getRootSchema();
      const options = optionsOf(root.properties?.v, 'oneOf');
      expect(schemaUtils.getFirstMatchingOption({ k: 'b' }, options)).toBe(1);
      expect(schemaUtils.getClosestMatchingOption({ k: 'b' }, options)).toBe(1);
      expect(schemaUtils.getDefaultFormState(root, { k: 'b', v: { k: 'b' } })).toEqual({
        k: 'b',
        v: { k: 'b', y: 'Y' },
        t: 'THEN',
      });
    });
  });
}
