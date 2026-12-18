import {
  ADDITIONAL_PROPERTY_FLAG,
  createSchemaUtils,
  getByPath,
  getSharedOptionProperties,
  getUiOptions,
  OPTION_VALUES_FLAG,
} from '../src/index.ts';
import type { RJSFSchema, UiSchema, UiSchemaDefinitions } from '../src/index.ts';
import getTestValidator from './testUtils/getTestValidator.ts';

/** The entries `getSharedOptionProperties()` gives for the object `schema` showing its first option, read as
 * `ObjectField` reads them: the object retrieved with the option, and the option retrieved for the data
 */
function sharedOf(
  schema: RJSFSchema,
  uiSchema?: UiSchema,
  formData?: object,
  uiSchemaDefinitions?: UiSchemaDefinitions,
  index = 0,
) {
  const schemaUtils = createSchemaUtils({ validator: getTestValidator({}) }, schema);
  return getSharedOptionProperties(
    schemaUtils.retrieveSchema(schema, formData, false, index),
    uiSchema,
    schemaUtils.retrieveSchema(optionAt(schema, index), formData),
    index,
    { rootSchema: schema, uiSchemaDefinitions, schemaUtils },
    formData,
  );
}

const namesOf = (entry: UiSchema | undefined) => getUiOptions(entry).enumNames;

function optionAt(schema: RJSFSchema, index = 0): RJSFSchema {
  const option = (schema.oneOf ?? schema.anyOf)?.[index];
  if (typeof option !== 'object') {
    throw new Error('expected an option schema');
  }
  return option;
}

describe('getSharedOptionProperties()', () => {
  it('says nothing of an object offering no options, or of an option that is no schema', () => {
    const schema: RJSFSchema = { type: 'object', properties: { p: { type: 'string' } } };
    const schemaUtils = createSchemaUtils({ validator: getTestValidator({}) }, schema);
    const registry = { rootSchema: schema, schemaUtils };
    expect(getSharedOptionProperties(schema, undefined, { properties: {} }, 0, registry)).toBeUndefined();
    expect(getSharedOptionProperties({ ...schema, oneOf: [true] }, undefined, true, 0, registry)).toBeUndefined();
  });

  it("merges the option's entry for a property both declare over the object's, and says whether the option requires it", () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: { p: { type: 'string' }, own: { type: 'string' } },
      oneOf: [{ properties: { p: { minLength: 1 }, mine: { type: 'string' } }, required: ['p'] }],
    };
    const shared = sharedOf(schema, {
      p: { 'ui:title': 'Object', 'ui:help': 'kept' },
      oneOf: [{ p: { 'ui:title': 'Option' } }],
    });
    expect([...(shared?.keys() ?? [])]).toEqual(['p']);
    expect(shared?.get('p')).toEqual({ uiSchema: { 'ui:title': 'Option', 'ui:help': 'kept' }, required: true });
  });

  it("gives the object's entry where the option adds nothing to it, and no entry where neither has one", () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: { p: { type: 'string' }, q: { type: 'string' } },
      oneOf: [{ properties: { p: { minLength: 1 }, q: { maxLength: 3 } } }],
    };
    const own: UiSchema = { 'ui:title': 'Object' };
    const shared = sharedOf(schema, { p: own });
    expect(shared?.get('p')).toEqual({ uiSchema: own, required: false });
    expect(shared?.get('q')).toEqual({ uiSchema: undefined, required: false });
  });

  it("reads a property the option's entry gives no object, or the option declares as `true`, by the object's entry", () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: { p: { type: 'string' }, q: { type: 'string' } },
      oneOf: [{ properties: { p: { minLength: 1 }, q: true } }],
    };
    const own: UiSchema = { 'ui:title': 'Object' };
    // Untyped code can write an entry that is no object
    const uiSchema = { p: own, q: own, oneOf: [{ p: 'textarea' }] } as unknown as UiSchema;
    const shared = sharedOf(schema, uiSchema);
    expect(shared?.get('p')?.uiSchema).toEqual(own);
    expect(shared?.get('q')?.uiSchema).toBe(own);
  });

  it('leaves out an extra key retrieveSchema() stubbed in among the properties', () => {
    const stub: RJSFSchema = { type: 'string' };
    Reflect.set(stub, ADDITIONAL_PROPERTY_FLAG, true);
    const schema: RJSFSchema = { type: 'object', properties: { x: stub }, oneOf: [{ properties: { x: {} } }] };
    const schemaUtils = createSchemaUtils({ validator: getTestValidator({}) }, schema);
    const shared = getSharedOptionProperties(schema, undefined, optionAt(schema), 0, {
      rootSchema: schema,
      schemaUtils,
    });
    expect(shared?.size).toBe(0);
  });

  it("merges the `ui:definitions` entry of an option's `$ref` beneath its own entry", () => {
    const schema: RJSFSchema = {
      type: 'object',
      definitions: { Opt: { properties: { p: { minLength: 1 } } } },
      properties: { p: { type: 'string' } },
      oneOf: [{ $ref: '#/definitions/Opt' }],
    };
    const shared = sharedOf(schema, { oneOf: [{ p: { 'ui:help': 'option' } }] }, undefined, {
      '#/definitions/Opt': { p: { 'ui:title': 'From definitions' } },
    });
    expect(shared?.get('p')?.uiSchema).toEqual({ 'ui:title': 'From definitions', 'ui:help': 'option' });
  });

  it('keeps the merge the same object while what it is built from is', () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: { p: { type: 'string' } },
      oneOf: [{ properties: { p: { minLength: 1 } } }],
    };
    const schemaUtils = createSchemaUtils({ validator: getTestValidator({}) }, schema);
    const uiSchema: UiSchema = { p: { 'ui:help': 'own' }, oneOf: [{ p: { 'ui:title': 'Option' } }] };
    const retrieved = schemaUtils.retrieveSchema(schema, {}, false, 0);
    const option = schemaUtils.retrieveSchema(optionAt(schema));
    const registry = { rootSchema: schema, schemaUtils };
    const first = getSharedOptionProperties(retrieved, uiSchema, option, 0, registry)?.get('p')?.uiSchema;
    expect(getSharedOptionProperties(retrieved, uiSchema, option, 0, registry)?.get('p')?.uiSchema).toBe(first);
    // Another caller, retrieving with its own, builds its own merge and leaves this one in place
    const other = { retrieveSchema: schemaUtils.retrieveSchema.bind(schemaUtils) };
    const otherEntry = getSharedOptionProperties(retrieved, uiSchema, option, 0, { ...registry, schemaUtils: other });
    expect(otherEntry?.get('p')?.uiSchema).toEqual(first);
    expect(getSharedOptionProperties(retrieved, uiSchema, option, 0, registry)?.get('p')?.uiSchema).toBe(first);
  });

  it("keeps a nested property's merge while its data leaves the labels laid out on it alone", () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: { p: { type: 'object', properties: { kind: { type: 'string' }, size: { enum: ['a', 'b'] } } } },
      oneOf: [
        {
          properties: {
            p: { properties: { size: { oneOf: [{ const: 'b', title: 'Bee' }] }, other: { type: 'string' } } },
          },
        },
      ],
    };
    const schemaUtils = createSchemaUtils({ validator: getTestValidator({}) }, schema);
    const retrieved = schemaUtils.retrieveSchema(schema, {}, false, 0);
    const option = schemaUtils.retrieveSchema(optionAt(schema));
    const registry = { rootSchema: schema, schemaUtils };
    const entryFor = (p: object) =>
      getSharedOptionProperties(retrieved, undefined, option, 0, registry, { p })?.get('p')?.uiSchema;
    const first = entryFor({ kind: 'a' });
    expect(namesOf(getByPath<UiSchema>(first, 'size'))).toEqual([undefined, 'Bee']);
    expect(entryFor({ kind: 'ab' })).toBe(first);
  });

  describe('the names of the values the property offers', () => {
    const size = (own: RJSFSchema, option: RJSFSchema): RJSFSchema => ({
      type: 'object',
      properties: { size: { type: 'string', ...own } },
      oneOf: [{ properties: { size: option } }],
    });

    it("moves the object's names onto their values where the option narrows its enum (#6230)", () => {
      const schema = size({ enum: ['a', 'b', 'c'] }, { enum: ['c', 'b'] });
      const own: UiSchema = { size: { 'ui:enumNames': ['A', 'B', 'C'] } };
      expect(namesOf(sharedOf(schema, own)?.get('size')?.uiSchema)).toEqual(['C', 'B']);
      const withEntry: UiSchema = { ...own, oneOf: [{ size: { 'ui:help': 'pick' } }] };
      expect(sharedOf(schema, withEntry)?.get('size')?.uiSchema).toEqual({
        'ui:enumNames': ['C', 'B'],
        'ui:help': 'pick',
      });
    });

    it("leaves the object's names unnamed for a value the object's enum doesn't list, and its map as it is", () => {
      const schema = size({ enum: ['a', 'b'] }, { enum: ['b', 'd'] });
      expect(namesOf(sharedOf(schema, { size: { 'ui:enumNames': ['A', 'B'] } })?.get('size')?.uiSchema)).toEqual([
        'B',
        undefined,
      ]);
      const map: UiSchema = { size: { 'ui:enumNames': { a: 'A', b: 'B' } } };
      expect(sharedOf(schema, map)?.get('size')?.uiSchema).toBe(map.size);
    });

    it("keeps the object's names where the property offers the object's own list", () => {
      const schema = size({ enum: ['a', 'b'] }, { minLength: 1 });
      const own: UiSchema = { size: { 'ui:enumNames': ['A', 'B'] } };
      expect(sharedOf(schema, own)?.get('size')?.uiSchema).toBe(own.size);
    });

    it("names the object's enum by the titles of the option's constants, beneath the object's names", () => {
      const schema = size(
        { enum: ['a', 'b'] },
        {
          oneOf: [
            { const: 'a', title: 'Ay' },
            { const: 'b', title: 'Bee' },
          ],
        },
      );
      expect(namesOf(sharedOf(schema)?.get('size')?.uiSchema)).toEqual(['Ay', 'Bee']);
      expect(
        namesOf(sharedOf(schema, { oneOf: [{ size: { oneOf: [{ 'ui:title': 'A!' }] } }] })?.get('size')?.uiSchema),
      ).toEqual(['A!', 'Bee']);
    });

    it("lays the option's own names out on the object's enum by value", () => {
      const schema = size({ enum: ['a', 'b', 'c'] }, { enum: ['c', 'a'] });
      const arrayNames: UiSchema = { oneOf: [{ size: { 'ui:enumNames': ['Cee', 'Ay'] } }] };
      expect(namesOf(sharedOf(schema, arrayNames)?.get('size')?.uiSchema)).toEqual(['Cee', 'Ay']);
      const optionNames: UiSchema = {
        size: { 'ui:enumNames': ['A', 'B', 'C'] },
        oneOf: [{ size: { 'ui:options': { enumNames: ['Cee'] } } }],
      };
      expect(namesOf(sharedOf(schema, optionNames)?.get('size')?.uiSchema)).toEqual(['Cee', 'A']);
      const mapNames: UiSchema = {
        size: { 'ui:enumNames': ['A', 'B', 'C'] },
        oneOf: [{ size: { 'ui:enumNames': { c: 'Cee' } } }],
      };
      expect(namesOf(sharedOf(schema, mapNames)?.get('size')?.uiSchema)).toEqual(['Cee', 'A']);
    });
  });

  describe("every option's values, which the property offers marked", () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: { size: { type: 'string' } },
      oneOf: [
        { properties: { size: { oneOf: [{ const: 'xs', title: 'Extra small' }, { const: 's' }] } } },
        { properties: { size: { enum: ['l'] } } },
      ],
    };

    it("re-lays the option's entries for its constants onto the constants holding their values", () => {
      const uiSchema: UiSchema = { oneOf: [{ size: { oneOf: [{}, { 'ui:title': 'Small' }] } }] };
      expect(sharedOf(schema, uiSchema)?.get('size')?.uiSchema).toEqual({
        oneOf: [{}, { 'ui:title': 'Small' }, {}],
      });
    });

    it("names the constants by the option's names for its own enum", () => {
      const uiSchema: UiSchema = { oneOf: [{}, { size: { 'ui:enumNames': ['Large'], 'ui:options': { help: 'h' } } }] };
      expect(sharedOf(schema, uiSchema, undefined, undefined, 1)?.get('size')?.uiSchema).toEqual({
        'ui:options': { help: 'h' },
        oneOf: [{}, {}, { 'ui:title': 'Large' }],
      });
    });

    it('leaves an option with no entries for its values and no names as it is', () => {
      const uiSchema: UiSchema = { oneOf: [{}, { size: { 'ui:help': 'h' } }] };
      expect(sharedOf(schema, uiSchema, undefined, undefined, 1)?.get('size')?.uiSchema).toEqual({ 'ui:help': 'h' });
    });

    it("names an enum of every option's values by the object's names only where they name them by value", () => {
      const withEnum: RJSFSchema = {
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
      const uiSchema: UiSchema = {
        size: { 'ui:enumNames': { xs: 'XS!', s: 'S!' } },
        oneOf: [{}, { size: { 'ui:enumNames': { l: 'L!' } } }],
      };
      // A map names its values by value, so the object's names its values among them, over the constants' titles
      expect(namesOf(sharedOf(withEnum, uiSchema)?.get('size')?.uiSchema)).toEqual(['XS!', 'S!', undefined]);
      expect(namesOf(sharedOf(withEnum, uiSchema, undefined, undefined, 1)?.get('size')?.uiSchema)).toEqual({
        xs: 'XS!',
        s: 'S!',
        l: 'L!',
      });
      // An array, which names its values by place, names none of a list it wasn't written for
      const byPlace: UiSchema = { size: { 'ui:enumNames': ['XS!', 'S!'] } };
      expect(namesOf(sharedOf(withEnum, byPlace)?.get('size')?.uiSchema)).toEqual([
        'Extra small',
        undefined,
        undefined,
      ]);
    });
  });

  it("records the option's entries for a list it pairs with the object's beside the object's, and those nested in it", () => {
    const declares = (key: string): RJSFSchema => ({ properties: { [key]: { type: 'string' } }, required: [key] });
    const paired: RJSFSchema = {
      type: 'object',
      properties: { p: { type: 'object', oneOf: [declares('a')] } },
      oneOf: [{ properties: { p: { oneOf: [declares('c')] } } }],
    };
    const ownEntries = [{ 'ui:title': 'A' }];
    const own: UiSchema = { p: { oneOf: ownEntries } };
    const optionEntries = [{ 'ui:title': 'C' }];
    const entry = sharedOf(paired, { ...own, oneOf: [{ p: { oneOf: optionEntries } }] })?.get('p')?.uiSchema;
    // The object's entries stand as written, the option's are recorded beside them for the pairs
    expect(entry?.oneOf).toEqual([{ 'ui:title': 'A' }]);
    expect(entry?.oneOf).not.toBe(ownEntries);
    const nested: RJSFSchema = {
      type: 'object',
      properties: { n: { type: 'object', properties: { q: { type: 'object', oneOf: [declares('b')] } } } },
      oneOf: [{ properties: { n: { properties: { q: { oneOf: [declares('d')] }, r: { type: 'string' } } } } }],
    };
    const nestedEntry = sharedOf(nested, {
      oneOf: [{ n: { q: { oneOf: [{ 'ui:title': 'D' }] }, r: { 'ui:help': 'r' } } }],
    })?.get('n')?.uiSchema;
    expect(nestedEntry?.r).toEqual({ 'ui:help': 'r' });
    expect(nestedEntry?.q).toHaveProperty('oneOf');
  });

  describe('a property it lays no labels out on', () => {
    it("merges the option's entry for a nested object the object's own declaration gives no properties", () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: { p: { type: 'object' } },
        oneOf: [{ properties: { p: { properties: { x: { type: 'string' } } } } }],
      };
      const entry = sharedOf(schema, { oneOf: [{ p: { x: { 'ui:title': 'X' }, y: {} } }] }, { p: {} })?.get('p');
      expect(entry?.uiSchema).toEqual({ x: { 'ui:title': 'X' }, y: {} });
    });

    it("merges the option's entry for a property it declares `true`", () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: { p: { type: 'string', enum: ['a', 'b'] } },
        oneOf: [{ properties: { p: true } }],
      };
      const uiSchema: UiSchema = { p: { 'ui:enumNames': ['A', 'B'] }, oneOf: [{ p: { 'ui:help': 'h' } }] };
      expect(sharedOf(schema, uiSchema)?.get('p')?.uiSchema).toEqual({ 'ui:enumNames': ['A', 'B'], 'ui:help': 'h' });
    });

    it('records no list for an empty entry the option gives a nested property', () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: { n: { type: 'object', properties: { q: { type: 'string' } } } },
        oneOf: [{ properties: { n: { properties: { q: { minLength: 1 } } } } }],
      };
      expect(sharedOf(schema, { oneOf: [{ n: { q: {} } }] })?.get('n')?.uiSchema).toEqual({ q: {} });
    });

    it("merges the option's entry for a nested object the object declares `true`", () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: { p: true },
        oneOf: [{ properties: { p: { properties: { x: { type: 'string' } } } } }],
      };
      const schemaUtils = { retrieveSchema: (each: RJSFSchema) => each };
      const shared = getSharedOptionProperties(
        schema,
        { oneOf: [{ p: { x: { 'ui:title': 'X' } } }] },
        optionAt(schema),
        0,
        {
          rootSchema: schema,
          schemaUtils,
        },
      );
      expect(shared?.get('p')?.uiSchema).toEqual({ x: { 'ui:title': 'X' } });
    });

    it("leaves the entry as it is for a list marked as every option's values that holds none", () => {
      const field: RJSFSchema = { type: 'string', oneOf: [{ type: 'string' }] };
      Reflect.set(field, OPTION_VALUES_FLAG, true);
      const schema: RJSFSchema = { type: 'object', properties: { p: field }, oneOf: [{ properties: { p: {} } }] };
      const schemaUtils = { retrieveSchema: (each: RJSFSchema) => each };
      const optionEntry: UiSchema = { 'ui:help': 'h' };
      const shared = getSharedOptionProperties(schema, { oneOf: [{ p: optionEntry }] }, optionAt(schema), 0, {
        rootSchema: schema,
        schemaUtils,
      });
      expect(shared?.get('p')?.uiSchema).toEqual(optionEntry);
    });
  });

  describe("an enum the object gives the property in place of the option's constants", () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: { p: { enum: [{ a: 1 }, 'b'] } },
      oneOf: [
        {
          properties: {
            p: {
              oneOf: [
                { const: { a: 1 }, title: 'One' },
                { const: 'b', title: 'Bee' },
              ],
            },
          },
        },
      ],
    };

    it("names its values by the constants' titles where the option's names, written for no enum, name none", () => {
      const uiSchema: UiSchema = { oneOf: [{ p: { 'ui:enumNames': ['ignored'] } }] };
      expect(namesOf(sharedOf(schema, uiSchema)?.get('p')?.uiSchema)).toEqual(['One', 'Bee']);
    });

    it("names a value by the object's map only where a string key can name it", () => {
      const uiSchema: UiSchema = { p: { 'ui:enumNames': { b: 'B!' } } };
      expect(namesOf(sharedOf(schema, uiSchema)?.get('p')?.uiSchema)).toEqual(['One', 'B!']);
    });
  });
});
