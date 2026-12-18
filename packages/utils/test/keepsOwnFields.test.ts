import { createSchemaUtils, getRenderedOptionSchema, keepsOwnFields, toErrorList } from '../src/index.ts';
import type { RJSFSchema } from '../src/index.ts';
import { miniValidator } from './schema/graph/miniValidator.ts';

const fields: RJSFSchema = { properties: { k: { type: 'string' }, m: { type: 'string' } } };
const listsA: RJSFSchema = {
  if: { properties: { k: { const: 'a' } }, required: ['k'] },
  then: { enum: [{ k: 'a' }] },
};
const listsOneOf: RJSFSchema = { oneOf: [{ const: { k: 'a' } }] };
// The branch's `oneOf` beside an `anyOf` is read on the field, which renders its own fields beside the option selector
const besideAnyOf: [string, RJSFSchema][] = [
  [
    'an anyOf beside a branch listing a oneOf (#6206)',
    { type: 'object', ...fields, anyOf: [{ title: 'x' }, { required: ['z'] }], ...listsA, then: listsOneOf },
  ],
  [
    'fields only its options have beside a branch listing a oneOf (#6206)',
    { type: 'object', anyOf: [fields, { required: ['z'] }], ...listsA, then: listsOneOf },
  ],
];
const keeping: [string, RJSFSchema][] = [
  ['properties', { type: 'object', ...fields, ...listsA }],
  ['a branch listing a oneOf', { type: 'object', ...fields, ...listsA, then: { oneOf: [{ const: { k: 'a' } }] } }],
  ['several types', { type: ['object', 'string'], ...fields, ...listsA }],
  ['no type', { ...fields, ...listsA }],
  [
    'a null beside the listed object',
    { type: ['object', 'null'], ...fields, ...listsA, then: { enum: [{ k: 'a' }, null] } },
  ],
  [
    'a string beside the listed object',
    { type: ['object', 'string'], ...fields, ...listsA, then: { enum: [{ k: 'a' }, 'b'] } },
  ],
  ['fields only its options have', { type: 'object', ...listsA, anyOf: [fields, { required: ['z'] }] }],
  ['an option it types', { type: 'object', anyOf: [{ ...fields, ...listsA }, { required: ['z'] }] }],
  [
    'an option it types whose branch lists a oneOf (#6206)',
    { type: 'object', anyOf: [{ ...fields, ...listsA, then: listsOneOf }, { required: ['z'] }] },
  ],
];

describe('keepsOwnFields()', () => {
  const keeps = (schema: RJSFSchema, formData: unknown) => {
    const schemaUtils = createSchemaUtils({ validator: miniValidator() }, schema);
    let retrieved = schemaUtils.retrieveSchema(schema, formData);
    const [option] = (retrieved.enum ? [] : (retrieved.anyOf ?? [])) as RJSFSchema[];
    if (option) {
      retrieved = getRenderedOptionSchema(retrieved, schemaUtils.retrieveSchema(option, formData));
    }
    return keepsOwnFields(retrieved, schemaUtils);
  };
  it.each<[string, RJSFSchema]>([
    ...keeping,
    ['additionalProperties', { type: 'object', additionalProperties: { type: 'string' }, ...listsA }],
    ['patternProperties', { type: 'object', patternProperties: { '^k$': { type: 'string' } }, ...listsA }],
  ])('is true for an object with %s while only the branch its data takes lists constants', (_, schema) => {
    expect(keeps(schema, { k: 'a' })).toBe(true);
    expect(keeps(schema, { k: 'b' })).toBe(false);
  });
  it.each<[string, RJSFSchema]>([
    ['items', { items: { type: 'string' } }],
    ['prefixItems', { prefixItems: [{ type: 'string' }] }],
    ['items only its options have', { anyOf: [{ items: { type: 'string' } }, { items: { type: 'number' } }] }],
  ])('is true for an array with %s while only the branch its data takes lists constants', (_, rest) => {
    const branches: RJSFSchema = { if: { type: 'array', minItems: 1 }, then: { enum: [['a']] } };
    expect(keeps({ type: 'array', ...rest, ...branches }, ['a'])).toBe(true);
    expect(keeps({ type: 'array', ...branches }, ['a'])).toBe(false);
  });
  it.each<[string, RJSFSchema, unknown]>([
    ['an object with no fields', { type: 'object', ...listsA }, { k: 'a' }],
    [
      'an object whose options have none',
      { type: 'object', ...listsA, anyOf: [true, { minProperties: 1 }] },
      { k: 'a' },
    ],
    [
      'an object whose fields only the branch its data leaves gives',
      { type: 'object', ...listsA, else: { properties: { k: { type: 'string' } } } },
      { k: 'a' },
    ],
    [
      'an array with no type, which no field renders',
      { items: { type: 'string' }, if: { type: 'array', minItems: 1 }, then: { enum: [['a']] } },
      ['a'],
    ],
    ['an object listing constants itself', { type: 'object', ...fields, enum: [{ k: 'a' }] }, { k: 'a' }],
    [
      'an object whose empty branch lists them',
      { type: 'object', ...fields, if: { required: ['z'] }, else: { enum: [{ k: 'a' }] } },
      { k: 'a' },
    ],
    [
      'a listed value that is no object',
      { type: ['object', 'null'], ...fields, if: { type: 'object' }, else: { enum: [null] } },
      null,
    ],
    ['a string', { type: 'string', if: { const: 'a' }, then: { enum: ['a'] } }, 'a'],
  ])('is false for %s', (_, schema, formData) => {
    expect(keeps(schema, formData)).toBe(false);
  });
  it('is true for an object holding a value while its branch lists only strings', () => {
    const schema: RJSFSchema = { type: 'object', ...fields, if: { required: ['k'] }, then: { enum: ['a'] } };
    const schemaUtils = createSchemaUtils({ validator: miniValidator() }, schema);
    const retrieved = schemaUtils.retrieveSchema(schema, { k: 'x' });
    expect(keepsOwnFields(retrieved, schemaUtils, { k: 'x' })).toBe(true);
    expect(keepsOwnFields(retrieved, schemaUtils)).toBe(false);
  });
  it('is true for an array holding items while its branch, which no data takes too, lists only strings (#6232)', () => {
    const schema: RJSFSchema = { type: 'array', items: { type: 'string' }, if: { minItems: 1 }, then: { enum: ['a'] } };
    const schemaUtils = createSchemaUtils({ validator: miniValidator() }, schema);
    const retrieved = schemaUtils.retrieveSchema(schema, ['x']);
    expect(keepsOwnFields(retrieved, schemaUtils, ['x'])).toBe(true);
    expect(keepsOwnFields(retrieved, schemaUtils)).toBe(false);
  });
  it.each(besideAnyOf)('is true for an object with %s while it holds the listed value', (_, schema) => {
    const schemaUtils = createSchemaUtils({ validator: miniValidator() }, schema);
    const keepsFor = (data: unknown) => keepsOwnFields(schemaUtils.retrieveSchema(schema, data), schemaUtils, data);
    expect(keepsFor({ k: 'a' })).toBe(true);
    expect(keepsFor({ k: 'b' })).toBe(false);
  });
  it.each<[string, RJSFSchema]>([
    ['a $ref', { $ref: '#/$defs/listsOneOf' }],
    ['an allOf', { allOf: [listsOneOf] }],
    ['constants written as $refs', { oneOf: [{ $ref: '#/$defs/A' }] }],
    ['a $ref to constants written as $refs', { $ref: '#/$defs/listsRefs' }],
  ])('reads the oneOf of constants beside an anyOf that a branch gives through %s (#6206)', (_, then) => {
    const schema: RJSFSchema = {
      $defs: { listsOneOf, A: { const: { k: 'a' } }, listsRefs: { oneOf: [{ $ref: '#/$defs/A' }] } },
      type: 'object',
      ...fields,
      anyOf: [{ title: 'x' }, { required: ['z'] }],
      ...listsA,
      then,
    };
    const schemaUtils = createSchemaUtils({ validator: miniValidator() }, schema);
    const data = { k: 'a' };
    expect(keepsOwnFields(schemaUtils.retrieveSchema(schema, data), schemaUtils, data)).toBe(true);
  });
  it('resolves no $ref of the oneOf beside an anyOf where no branch lists a oneOf', () => {
    const schema: RJSFSchema = {
      type: 'object',
      ...fields,
      anyOf: [{ title: 'x' }, { required: ['z'] }],
      oneOf: [{ $ref: '#/$defs/missing' }],
      ...listsA,
    };
    const schemaUtils = createSchemaUtils({ validator: miniValidator() }, schema);
    const data = { k: 'a' };
    expect(keepsOwnFields(schemaUtils.retrieveSchema(schema, data), schemaUtils, data)).toBe(true);
  });
});

describe.each([...keeping, ...besideAnyOf])(
  'an object that keeps its own fields, with %s, while it holds a listed value',
  (_, p) => {
    const schema: RJSFSchema = { type: 'object', properties: { p } };
    const schemaUtils = createSchemaUtils({ validator: miniValidator() }, schema);
    it('has an empty ui:required field reported', () => {
      const required = { m: { 'ui:required': true } };
      const errors = (data: unknown) =>
        toErrorList(schemaUtils.getUiRequiredErrorSchema({ p: required }, { p: data })).map(({ property }) => property);
      expect(errors({ k: 'a' })).toEqual(['.p.m']);
      expect(errors({ k: 'a', m: 'x' })).toEqual([]);
    });
    it('keeps a value the branch does not list, filled with the defaults of its fields', () => {
      expect(schemaUtils.getDefaultFormState(schema, { p: { k: 'a', m: 'x' } })).toEqual({ p: { k: 'a', m: 'x' } });
      const filled: RJSFSchema = { ...p, properties: { ...p.properties, n: { type: 'string', default: 'N' } } };
      const data = { p: { k: 'a' } };
      expect(schemaUtils.getDefaultFormState({ ...schema, properties: { p: filled } }, data)).toEqual({
        p: { k: 'a', n: 'N' },
      });
    });
    it('keeps a value the branch does not list as the schema changes, in a property or an item', () => {
      const titled: RJSFSchema = { ...schema, properties: { p: { ...p, title: 'New' } } };
      const data = { p: { k: 'a', m: 'x' } };
      expect(schemaUtils.sanitizeDataForNewSchema(titled, schema, data)).toEqual(data);
      const listOf = (items: RJSFSchema): RJSFSchema => ({ type: 'array', items });
      expect(schemaUtils.sanitizeDataForNewSchema(listOf(titled), listOf(schema), [data])).toEqual([data]);
      expect(schemaUtils.sanitizeDataForNewSchema(listOf({ ...p, title: 'New' }), listOf(p), [data.p])).toEqual([
        data.p,
      ]);
    });
    it('loses a key no field renders to omitExtraData()', () => {
      expect(schemaUtils.omitExtraData(schema, { p: { k: 'a', extra: 1 } })).toEqual({ p: { k: 'a' } });
    });
    it('gives an error on it as the root no title, as its title heads its fields', () => {
      const root: RJSFSchema = { ...p, title: 'Root' };
      const titleOf = createSchemaUtils({ validator: miniValidator() }, root).getFieldTitleLookup({ k: 'a' });
      expect(titleOf([])).toBeUndefined();
    });
  },
);

it('sanitizeDataForNewSchema() drops a value the new field cannot hold from an object item that keeps its own fields', () => {
  const p: RJSFSchema = { type: 'object', ...fields, ...listsA };
  const retyped: RJSFSchema = { ...p, properties: { ...p.properties, m: { type: 'number' } } };
  const listOf = (items: RJSFSchema): RJSFSchema => ({ type: 'array', items });
  const schemaUtils = createSchemaUtils({ validator: miniValidator() }, listOf(retyped));
  expect(schemaUtils.sanitizeDataForNewSchema(listOf(retyped), listOf(p), [{ k: 'a', m: 'x' }])).toEqual([{ k: 'a' }]);
});

it.each<[string, RJSFSchema]>([
  ['no anyOf', {}],
  ['an anyOf beside its fields', { anyOf: [{ title: 'x' }, { required: ['z'] }] }],
])(
  'getDefaultFormState() fills the defaults of an object with %s whose branch lists its value in a oneOf of $refs',
  (_, rest) => {
    const p: RJSFSchema = { type: 'object', ...fields, ...rest, ...listsA, then: { oneOf: [{ $ref: '#/$defs/A' }] } };
    const filled: RJSFSchema = { ...p, properties: { ...p.properties, n: { type: 'string', default: 'N' } } };
    const schema: RJSFSchema = { $defs: { A: { const: { k: 'a' } } }, type: 'object', properties: { p: filled } };
    const schemaUtils = createSchemaUtils({ validator: miniValidator() }, schema);
    expect(schemaUtils.getDefaultFormState(schema, { p: { k: 'a' } })).toEqual({ p: { k: 'a', n: 'N' } });
  },
);
