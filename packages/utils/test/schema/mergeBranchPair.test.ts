import { createSchemaUtils } from '../../src/index.ts';
import type { RJSFSchema } from '../../src/index.ts';
import { mergeBranchPair } from '../../src/schema/shallowAllOfMerge.ts';
import { REF_PAIR_KEY } from '../../src/schemaMarkers.ts';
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
/** A schema holding what the schema type rules out, as one a server sends can */
const loose = (schema: object): RJSFSchema => schema;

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

  it('hands on the marker of the branch as the branch holds it, where both carry one under the same key', () => {
    const mark = Symbol('mark');
    const [ownMark, branchMark] = [{ of: 'own' }, { of: 'branch' }];
    const marked = (bound: RJSFSchema, value: object) =>
      loose({ ...bound, items: { ...bound, [mark]: value }, [mark]: value });
    const met = Object(mergeBranchPair(marked({ minLength: 1 }, ownMark), marked({ maxLength: 2 }, branchMark)));
    expect(met).toMatchObject({ minLength: 1, maxLength: 2, items: { minLength: 1, maxLength: 2 } });
    expect(Reflect.get(met, mark)).toBe(branchMark);
    expect(Reflect.get(Object(Reflect.get(met, 'items')), mark)).toBe(branchMark);
  });

  it.each<[string, RJSFSchema, RJSFSchema]>([
    [
      "moves the branch's pattern into an allOf where the two differ, so an error names each as written",
      { allOf: [{ minLength: 1 }], pattern: 'b$' },
      { type: 'string', pattern: '^a', allOf: [{ minLength: 1 }, { pattern: 'b$' }] },
    ],
    ['keeps one pattern where both declare the same', { pattern: '^a' }, { type: 'string', pattern: '^a' }],
  ])('%s', (_, branch, expected) => {
    expect(mergeBranchPair({ type: 'string', pattern: '^a' }, branch)).toStrictEqual(expected);
  });

  describe('two subschemas naming a $ref each', () => {
    const [base, extra]: RJSFSchema[] = [{ $ref: '#/definitions/base' }, { $ref: '#/definitions/extra', title: 'E' }];

    it.each<[string, RJSFSchema, RJSFSchema, RJSFSchema]>([
      ['items', { items: base }, { items: extra }, { items: loose({ allOf: [extra, base], [REF_PAIR_KEY]: true }) }],
      [
        'a property',
        { properties: { p: base } },
        { properties: { p: extra } },
        { properties: { p: loose({ allOf: [extra, base], [REF_PAIR_KEY]: true }) } },
      ],
      ['the same $ref', { items: base }, { items: { ...base, title: 'T' } }, { items: { ...base, title: 'T' } }],
    ])("keeps both as the entries of an allOf under %s, the branch's first", (_, own, branch, expected) => {
      expect(mergeBranchPair(own, branch)).toStrictEqual(expected);
    });

    it('renders what both name', () => {
      const schema: RJSFSchema = {
        definitions: {
          base: { type: 'object', properties: { name: { type: 'string' } } },
          extra: { properties: { zip: { type: 'string' } } },
        },
        type: 'array',
        items: base,
        if: true,
        then: { items: extra },
      };
      const schemaUtils = createSchemaUtils({ validator: miniValidator() }, schema);
      const { items } = schemaUtils.retrieveSchema(schema, [{}]);
      const row = schemaUtils.retrieveSchema(typeof items === 'object' && !Array.isArray(items) ? items : {}, {});
      expect(Object.keys(row.properties ?? {})).toEqual(['name', 'zip']);
    });

    /** The row of the array property `arr` of `schema` retrieved for `formData`, both ways a caller can reach it:
     * straight from the `items` of `arr` as the object's retrieval hands it out, and from `arr` retrieved again
     */
    const rowsOf = (schema: RJSFSchema, formData: Record<string, unknown>, row: unknown) => {
      const schemaUtils = createSchemaUtils({ validator: miniValidator() }, schema);
      const handedOut = schemaUtils.retrieveSchema(schema, formData).properties?.arr;
      return [handedOut, retrievedProperty(schema, formData, 'arr')].map((property) => {
        const items = typeof property === 'object' ? property.items : undefined;
        return schemaUtils.retrieveSchema(typeof items === 'object' && !Array.isArray(items) ? items : {}, row);
      });
    };
    const underThen = ($defs: RJSFSchema['$defs'], branchItems: RJSFSchema): RJSFSchema => ({
      $defs,
      type: 'object',
      properties: { k: { type: 'string' }, arr: { type: 'array', items: { $ref: '#/$defs/a' } } },
      if: { properties: { k: { const: 'x' } }, required: ['k'] },
      then: { properties: { arr: { items: branchItems } } },
    });

    it.each<[string, RJSFSchema, string]>([
      ['beside the $ref', { $ref: '#/$defs/b', title: 'Big' }, 'Big'],
      ['of the $ref', { $ref: '#/$defs/b' }, 'B'],
    ])("labels a row by the branch's annotations %s, which win as they do without a $ref", (_, branchItems, title) => {
      const $defs = { a: { type: 'string', title: 'A' }, b: { type: 'string', title: 'B' } } as const;
      const rows = rowsOf(underThen($defs, branchItems), { k: 'x', arr: ['q'] }, 'q');
      expect(rows.map((row) => row.title)).toEqual([title, title]);
    });

    it("lists the field's properties first, then the branch's, however the row is reached", () => {
      const $defs: RJSFSchema['$defs'] = {
        a: { type: 'object', properties: { name: { type: 'string' } } },
        b: { type: 'object', properties: { zip: { type: 'string' } } },
      };
      const rows = rowsOf(underThen($defs, { $ref: '#/$defs/b' }), { k: 'x', arr: [{}] }, {});
      expect(rows.map((row) => Object.keys(row.properties ?? {}))).toEqual([
        ['name', 'zip'],
        ['name', 'zip'],
      ]);
    });

    it.each<[string, RJSFSchema, RJSFSchema, RJSFSchema]>([
      ['type', { type: 'string' }, { type: 'number' }, { type: 'number' }],
      ['enum', { type: 'string', enum: ['p', 'q'] }, { type: 'string', enum: ['r'] }, { type: 'string', enum: ['r'] }],
    ])("takes the branch's %s where the two differ, however the row is reached", (_, a, b, expected) => {
      const rows = rowsOf(underThen({ a, b }, { $ref: '#/$defs/b' }), { k: 'x', arr: ['q'] }, 'q');
      expect(rows.map((row) => plain(row))).toEqual([
        expect.objectContaining(expected),
        expect.objectContaining(expected),
      ]);
    });

    it('meets two $refs reaching themselves one level at a time', () => {
      const $defs: RJSFSchema['$defs'] = {
        a: { type: 'array', title: 'A', items: { $ref: '#/$defs/a' } },
        b: { type: 'array', title: 'B', items: { $ref: '#/$defs/b' } },
      };
      const rows = rowsOf(underThen($defs, { $ref: '#/$defs/b' }), { k: 'x', arr: [[[]]] }, [[]]);
      expect(rows.map((row) => row.title)).toEqual(['B', 'B']);
    });

    describe('and an allOf written with the same entries, retrieved on the same schemaUtils', () => {
      const textAndCount = (): RJSFSchema => ({
        $defs: { text: { type: 'string', title: 'Text' }, count: { type: 'number', title: 'Count' } },
      });
      const met = mergeBranchPair({ items: { $ref: '#/$defs/text' } }, { items: { $ref: '#/$defs/count' } });
      const pair =
        typeof met === 'object' && typeof met.items === 'object' && !Array.isArray(met.items) ? met.items : {};
      const written: RJSFSchema = { allOf: [{ $ref: '#/$defs/count' }, { $ref: '#/$defs/text' }] };
      const writtenAlone = plain(
        createSchemaUtils({ validator: miniValidator() }, textAndCount()).retrieveSchema(written, 1),
      );

      it.each<[string, RJSFSchema]>([
        ['written', written],
        ['copied as JSON', loose(JSON.parse(JSON.stringify(pair)))],
      ])("reads the pair as the branch's over the field's after an allOf %s", (_, copy) => {
        const schemaUtils = createSchemaUtils({ validator: miniValidator() }, textAndCount());
        expect(plain(schemaUtils.retrieveSchema(copy, 1))).toEqual(writtenAlone);
        expect(schemaUtils.retrieveSchema(pair, 1)).toMatchObject({ type: 'number', title: 'Count' });
      });

      it('reads the written allOf as written after the pair', () => {
        const schemaUtils = createSchemaUtils({ validator: miniValidator() }, textAndCount());
        expect(schemaUtils.retrieveSchema(pair, 1)).toMatchObject({ type: 'number', title: 'Count' });
        expect(plain(schemaUtils.retrieveSchema(written, 1))).toEqual(writtenAlone);
      });

      it('reads a spread copy of the pair as the pair, which it copies the mark of', () => {
        const schemaUtils = createSchemaUtils({ validator: miniValidator() }, textAndCount());
        expect(schemaUtils.retrieveSchema({ ...pair }, 1)).toMatchObject({ type: 'number', title: 'Count' });
      });

      it('reads a copy holding a keyword beside the allOf as the allOf it is written as, keeping the keyword', () => {
        const schemaUtils = createSchemaUtils({ validator: miniValidator() }, textAndCount());
        const alone = createSchemaUtils({ validator: miniValidator() }, textAndCount());
        expect(plain(schemaUtils.retrieveSchema({ ...pair, description: 'D' }, 1))).toEqual(
          plain(alone.retrieveSchema({ ...written, description: 'D' }, 1)),
        );
      });
    });
  });

  describe('the rows of a tuple and a single items (#6020)', () => {
    const rowsOf = (schema: RJSFSchema, formData: unknown[]) => {
      const schemaUtils = createSchemaUtils({ validator: miniValidator() }, schema);
      const array = schemaUtils.retrieveSchema(schema, formData);
      const tuple = [array.items, array.prefixItems].find(Array.isArray) ?? [];
      const past = Array.isArray(array.prefixItems) ? array.items : array.additionalItems;
      return formData.map((item, index) => {
        const row = index < tuple.length ? tuple[index] : past;
        return plain(schemaUtils.retrieveSchema(typeof row === 'object' && !Array.isArray(row) ? row : {}, item));
      });
    };
    const choice: RJSFSchema = { type: 'string', enum: ['a', 'b'] };

    it.each<[string, RJSFSchema, RJSFSchema]>([
      [
        "a field's single items under a then's tuple",
        { items: choice },
        { items: [{ title: 'T' }], additionalItems: { title: 'T' } },
      ],
      [
        "a field's tuple under a then's single items",
        { items: [choice], additionalItems: choice },
        { items: { title: 'T' } },
      ],
      [
        "a field's single items under a then's prefixItems",
        { items: choice },
        { prefixItems: [{ title: 'T' }], items: { title: 'T' } },
      ],
      [
        "a field's prefixItems under a then's single items",
        { prefixItems: [choice], items: choice },
        { items: { title: 'T' } },
      ],
      [
        "a field's tuple under a then's prefixItems",
        { items: [choice], additionalItems: choice },
        { prefixItems: [{ title: 'T' }], items: { title: 'T' } },
      ],
    ])('renders each row of %s from what both declare for it', (_, own, then) => {
      expect(rowsOf({ type: 'array', ...own, if: true, then }, ['a', 'b'])).toEqual([
        { ...choice, title: 'T' },
        { ...choice, title: 'T' },
      ]);
    });

    it("leaves a position off a then's additionalItems beside no items, which describes the items past the tuple", () => {
      const schema: RJSFSchema = {
        type: 'array',
        items: [{}],
        additionalItems: choice,
        if: true,
        then: { additionalItems: { title: 'T' } },
      };
      expect(rowsOf(schema, ['a', 'b'])).toEqual([{}, { ...choice, title: 'T' }]);
    });

    const short: RJSFSchema = { type: 'string', maxLength: 2 };
    const tuple: RJSFSchema = { items: [{ type: 'string' }], additionalItems: { type: 'string', minLength: 1 } };
    it.each<[string, RJSFSchema]>([
      [
        "a field's additionalItems beside no items, under a then's tuple",
        { additionalItems: short, if: true, then: tuple },
      ],
      [
        "a field's additionalItems beside items: true, under a then's tuple",
        { items: true, additionalItems: short, if: true, then: tuple },
      ],
      [
        "a then's additionalItems beside items: true, over the field's tuple",
        { ...tuple, if: true, then: { items: true, additionalItems: short } },
      ],
      [
        "an allOf entry's additionalItems beside no items, beside the field's tuple",
        { ...tuple, allOf: [{ additionalItems: short }] },
      ],
      [
        "a then's additionalItems beside no items, over a tuple an allOf entry conjoins after it",
        { allOf: [tuple], if: true, then: { additionalItems: short } },
      ],
      [
        "an allOf entry's then's additionalItems beside no items, beside the field's tuple",
        { ...tuple, allOf: [{ if: true, then: { additionalItems: short } }] },
      ],
      ["a then's additionalItems: false beside no items", { ...tuple, if: true, then: { additionalItems: false } }],
    ])('leaves a row past the tuple off %s, as the merged array does', (_, schema) => {
      const array = retrieved({ type: 'array', ...schema }, ['a', 'bbbb']);
      expect(array.additionalItems).toEqual({ type: 'string', minLength: 1 });
      expect(rowsOf({ type: 'array', ...schema }, ['a', 'bbbb'])[1]).toEqual({ type: 'string', minLength: 1 });
    });

    it("leaves a row past the tuple off the field's additionalItems beside no items, under a parent then's tuple", () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: { kind: { type: 'string' }, list: { type: 'array', additionalItems: short } },
        if: { properties: { kind: { const: 'x' } } },
        then: { properties: { list: tuple } },
      };
      const formData = { kind: 'x', list: ['a', 'bbbb'] };
      const schemaUtils = createSchemaUtils({ validator: miniValidator() }, schema);
      const list = retrievedProperty(schema, formData, 'list');
      const row = typeof list.additionalItems === 'object' ? list.additionalItems : {};
      expect(list.additionalItems).toEqual({ type: 'string', minLength: 1 });
      expect(plain(schemaUtils.retrieveSchema(row, 'bbbb'))).toEqual({ type: 'string', minLength: 1 });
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
    const under = (own: RJSFSchema, branch: RJSFSchema, data: unknown) => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: { k: { type: 'string' }, p: own },
        dependentSchemas: { k: { properties: { p: branch } } },
      };
      return plain(retrieved(schema, { k: '1', p: data }).properties?.p);
    };

    it("keeps the allOf entries of both, the branch's first", () => {
      expect(under({ allOf: [{ required: ['a'] }] }, { allOf: [{ required: ['b'] }] }, {})).toEqual({
        allOf: [{ required: ['b'] }, { required: ['a'] }],
      });
    });

    it('keeps the not of both', () => {
      expect(under({ not: { required: ['a'] } }, { not: { required: ['b'] } }, { a: 1 })).toEqual({
        not: { anyOf: [{ required: ['a'] }, { required: ['b'] }] },
      });
    });

    it('joins the lists of a dependentRequired key', () => {
      expect(under({ dependentRequired: { x: ['a'] } }, { dependentRequired: { x: ['b'] } }, { x: 1 })).toEqual({
        dependentRequired: { x: ['a', 'b'] },
      });
    });

    it.each(['dependencies', 'dependentSchemas'])(
      'merges the options of the lists a %s key of both holds (#6121)',
      (key) => {
        const declaring = (name: string): RJSFSchema => ({ [key]: { x: { anyOf: [{ required: [name] }] } } });
        expect(under(declaring('a'), declaring('b'), {})).toEqual({
          [key]: { x: { anyOf: [{ required: ['a', 'b'] }] } },
        });
      },
    );

    it('meets a dependencies key one declares as a list and the other as a schema', () => {
      expect(
        under({ dependencies: { x: ['a'] } }, { dependencies: { x: { required: ['b'] } } }, { x: 1, b: 1 }),
      ).toEqual({ dependencies: { x: { required: ['b', 'a'] } } });
    });
  });

  describe("a field's own not and a branch that rejects (#6085)", () => {
    it("keeps the field's not beside a then that is false", () => {
      const schema: RJSFSchema = { enum: ['a', 'b', 'c'], not: { const: 'c' }, if: { const: 'b' }, then: false };
      expect(plain(retrieved(schema, 'b'))).toEqual(expect.objectContaining({ not: { anyOf: [{ const: 'c' }, {}] } }));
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

    it('rejects every value where a then is a $ref to false, as a then that is false does', () => {
      const schema: RJSFSchema = {
        $defs: { Never: false },
        enum: ['a', 'b'],
        if: { const: 'b' },
        then: { $ref: '#/$defs/Never' },
      };
      expect(plain(retrieved(schema, 'b'))).toEqual({ $defs: { Never: false }, enum: ['a', 'b'], not: {} });
    });

    it("keeps the field's not beside a then that is a $ref to false, through a chain of $refs", () => {
      const schema: RJSFSchema = {
        $defs: { Never: false, Alias: { $ref: '#/$defs/Never' } },
        enum: ['a', 'b', 'c'],
        not: { const: 'c' },
        if: { const: 'b' },
        then: { $ref: '#/$defs/Alias' },
      };
      expect(plain(retrieved(schema, 'b'))).toEqual(expect.objectContaining({ not: { anyOf: [{ const: 'c' }, {}] } }));
    });

    it('rejects every value where a then is a $ref to false beside a not of its own, both kept', () => {
      const schema: RJSFSchema = {
        $defs: { Never: false },
        enum: ['a', 'b'],
        if: { const: 'b' },
        then: { $ref: '#/$defs/Never', not: { const: 'a' }, title: 'Never' },
      };
      expect(plain(retrieved(schema, 'b'))).toEqual({
        $defs: { Never: false },
        enum: ['a', 'b'],
        title: 'Never',
        not: { anyOf: [{ const: 'a' }, {}] },
      });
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

describe('a branch met with its field', () => {
  const lists = (...titles: string[]): RJSFSchema => ({ anyOf: titles.map((title) => ({ title })) });

  it.each<[string, RJSFSchema, unknown]>([
    [
      "a then's additionalItems beside no items, whose list is paired with the field's",
      {
        type: 'array',
        items: [{ type: 'string' }],
        additionalItems: lists('a', 'b'),
        if: true,
        then: { additionalItems: lists('c', 'd') },
      },
      ['x', 'y'],
    ],
    [
      "a field's additionalItems beside no items, which describes no item",
      {
        type: 'array',
        additionalItems: lists('a', 'b'),
        if: true,
        then: { items: [{}], additionalItems: lists('c', 'd') },
      },
      ['x', 'y'],
    ],
    [
      "a parent's then declaring a property's list",
      {
        type: 'object',
        properties: { l: { type: 'array', items: [{}], additionalItems: lists('a', 'b') } },
        if: true,
        then: { properties: { l: { additionalItems: lists('c', 'd') } } },
      },
      { l: ['x', 'y'] },
    ],
  ])('leaves the schema as written where it merges %s', (_, schema, formData) => {
    const written = structuredClone(schema);
    retrieved(schema, formData);
    expect(schema).toStrictEqual(written);
  });

  it.each<[string, RJSFSchema, RJSFSchema]>([
    ['an enum that is no list', loose({ enum: 'a' }), { enum: ['b'] }],
    ['a required that is no list', loose({ required: true }), { required: ['a'] }],
    ['a not that is null', loose({ not: null }), { not: {} }],
  ])("takes a then's %s or the one beside it, and still meets the keywords beside them", (_, own, branch) => {
    const schema: RJSFSchema = { ...own, maxLength: 5, if: true, then: { ...branch, maxLength: 9, title: 'T' } };
    expect(plain(retrieved(schema, 'x'))).toEqual({ ...branch, maxLength: 5, title: 'T' });
  });

  it('meets the keywords of a property beside one of its that no schema holds', () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: { p: loose({ enum: 'a', maxLength: 5 }) },
      maxProperties: 2,
      if: true,
      then: { properties: { p: { enum: ['b'], maxLength: 9 } }, maxProperties: 4 },
    };
    expect(plain(retrieved(schema, {}))).toMatchObject({
      maxProperties: 2,
      properties: { p: { enum: ['b'], maxLength: 5 } },
    });
  });

  it("applies the if of a field and of a parent's then for it, both", () => {
    const when = (key: string): RJSFSchema => ({
      if: { required: ['a'] },
      then: { properties: { [key]: { type: 'string' } } },
    });
    const schema: RJSFSchema = {
      type: 'object',
      properties: { p: { type: 'object', properties: { a: { type: 'string' } }, ...when('b') } },
      if: true,
      then: { properties: { p: when('c') } },
    };
    const formData = { p: { a: 'x' } };
    const shown = retrievedProperty(schema, formData, 'p');
    expect(Object.keys(shown.properties ?? {})).toEqual(['a', 'b', 'c']);
  });

  it("keeps the contains of a field and of a then's, both", () => {
    const schema: RJSFSchema = {
      type: 'array',
      contains: { type: 'string' },
      if: true,
      then: { contains: { minLength: 2 } },
    };
    expect(plain(retrieved(schema, ['x']))).toEqual({
      type: 'array',
      contains: { type: 'string' },
      allOf: [{ contains: { minLength: 2 } }],
    });
  });

  describe('the minContains and maxContains of both', () => {
    const [text, digit]: RJSFSchema[] = [{ type: 'string' }, { type: 'number' }];

    it.each<[string, RJSFSchema, RJSFSchema, RJSFSchema]>([
      [
        'keeps the stricter where a then declares no contains',
        loose({ contains: text, minContains: 1, maxContains: 2 }),
        loose({ minContains: 3, maxContains: 5 }),
        loose({ contains: text, minContains: 3, maxContains: 2 }),
      ],
      [
        "keeps the stricter where a then's contains is the field's",
        loose({ contains: text, minContains: 3, maxContains: 4 }),
        loose({ contains: text, minContains: 1, maxContains: 2 }),
        loose({ contains: text, minContains: 3, maxContains: 2 }),
      ],
      [
        "moves a then's with its contains into an allOf, where the field's differs",
        loose({ contains: text, minContains: 3 }),
        loose({ contains: digit, minContains: 1, maxContains: 2 }),
        loose({ contains: text, minContains: 3, allOf: [{ contains: digit, minContains: 1, maxContains: 2 }] }),
      ],
      [
        "leaves the field's with its contains, where only a then's differing contains has one",
        loose({ contains: text }),
        loose({ contains: digit, minContains: 2 }),
        loose({ contains: text, allOf: [{ contains: digit, minContains: 2 }] }),
      ],
    ])('%s', (_, own, branch, expected) => {
      const schema: RJSFSchema = { type: 'array', ...own, if: true, then: branch };
      expect(plain(retrieved(schema, ['x']))).toEqual({ type: 'array', ...expected });
    });
  });

  describe('the markers of both beside a keyword no schema holds', () => {
    const [ownMark, branchMark] = [Symbol('own'), Symbol('branch')];
    const marked = (schema: object, mark: symbol) => loose(Object.assign(schema, { [mark]: true }));

    it.each<[string, object, object, object]>([
      [
        'beside another keyword',
        { enum: 'a', maxLength: 1 },
        { enum: ['b'], maxLength: 2 },
        { enum: ['b'], maxLength: 1 },
      ],
      ['beside no other keyword', { enum: 'a' }, { enum: ['b'] }, { enum: ['b'] }],
      [
        'where two keywords are unreadable only beside one another',
        { allOf: 5, if: { type: 'string' } },
        { if: { minLength: 1 } },
        { allOf: 5, if: { type: 'string', minLength: 1 } },
      ],
    ])('are kept %s', (_, own, branch, expected) => {
      const met = mergeBranchPair(marked(own, ownMark), marked(branch, branchMark));
      expect(met).toStrictEqual(marked(marked(expected, ownMark), branchMark));
    });
  });

  it("lays the branch's keywords over the field's where two are unreadable only beside one another", () => {
    const own = loose({ allOf: 5, if: { type: 'string' }, properties: { a: {} }, maxLength: 5 });
    expect(mergeBranchPair(own, { if: { minLength: 1 }, properties: { b: {} }, maxLength: 9 })).toEqual({
      allOf: 5,
      if: { type: 'string', minLength: 1 },
      properties: { a: {}, b: {} },
      maxLength: 9,
    });
  });

  it("pairs the lists of the items past a tuple where the two name them by another draft's keyword", () => {
    const schema: RJSFSchema = {
      type: 'array',
      items: [{}],
      additionalItems: {
        anyOf: [
          { type: 'string', title: 'a' },
          { type: 'number', title: 'b' },
        ],
      },
      if: true,
      then: { prefixItems: [{}], items: { anyOf: [{ minLength: 1 }] } },
    };
    expect(plain(retrieved(schema, ['x', 'y']))).toMatchObject({
      items: {
        anyOf: [
          { type: 'string', title: 'a', minLength: 1 },
          { type: 'number', title: 'b', minLength: 1 },
        ],
      },
    });
  });

  it("takes the branch's value of a keyword no schema holds where the two declare nothing else", () => {
    expect(mergeBranchPair(loose({ enum: 'a' }), { enum: ['b'] })).toStrictEqual({ enum: ['b'] });
  });

  it('reads no list beside a prefixItems as the schema of the items past it', () => {
    const own = loose({ prefixItems: [{ type: 'string' }], items: [{ type: 'number' }] });
    expect(mergeBranchPair(own, { prefixItems: [{ minLength: 1 }], items: { type: 'null' } })).toStrictEqual({
      prefixItems: [{ type: 'string', minLength: 1 }],
      items: { type: 'null' },
    });
  });

  it("pairs the list of a single items with the one at each position of a then's tuple", () => {
    const written = (): RJSFSchema => ({
      type: 'array',
      items: {
        anyOf: [
          { type: 'string', title: 'a' },
          { type: 'number', title: 'b' },
        ],
      },
      if: true,
      then: { items: [{ anyOf: [{ minLength: 1 }] }, { title: 'second' }] },
    });
    const schema = written();
    const paired = {
      anyOf: [
        { type: 'string', title: 'a', minLength: 1 },
        { type: 'number', title: 'b', minLength: 1 },
      ],
    };
    expect(plain(retrieved(schema, ['x', 'y']))).toMatchObject({ items: [paired, { title: 'second' }] });
    expect(schema).toStrictEqual(written());
  });

  it("pairs the list at a position with that of a then's unevaluatedItems, which describes the position there", () => {
    const schema: RJSFSchema = {
      type: 'array',
      items: [
        {},
        {
          anyOf: [
            { type: 'string', title: 'a' },
            { type: 'number', title: 'b' },
          ],
        },
      ],
      if: true,
      then: { items: [{}], unevaluatedItems: { anyOf: [{ minLength: 1 }] } },
    };
    expect(plain(retrieved(schema, ['x', 'y']))).toMatchObject({
      items: [
        {},
        {
          anyOf: [
            { type: 'string', title: 'a', minLength: 1 },
            { type: 'number', title: 'b', minLength: 1 },
          ],
        },
      ],
    });
  });

  it("pairs the lists at a position a tuple items and a then's prefixItems both declare", () => {
    const schema: RJSFSchema = {
      type: 'array',
      items: [
        {
          oneOf: [
            { type: 'string', title: 'a' },
            { type: 'number', title: 'b' },
          ],
        },
      ],
      if: true,
      then: { prefixItems: [{ oneOf: [{ minLength: 1 }] }] },
    };
    expect(plain(retrieved(schema, ['x']))).toMatchObject({
      prefixItems: [
        {
          oneOf: [
            { type: 'string', title: 'a', minLength: 1 },
            { type: 'number', title: 'b', minLength: 1 },
          ],
        },
      ],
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
    [
      "takes the branch's object const whole, which names one value",
      { const: { x: 1 } },
      { const: { y: 2 } },
      { const: { y: 2 } },
    ],
    [
      "takes the branch's nested const whole",
      { properties: { k: { const: { x: [1] } } } },
      { properties: { k: { const: { x: [2], y: 2 } } } },
      { properties: { k: { const: { x: [2], y: 2 } } } },
    ],
    [
      'keeps the stricter exclusive bounds',
      { exclusiveMaximum: 9, exclusiveMinimum: 1 },
      { exclusiveMaximum: 5, exclusiveMinimum: 0 },
      { exclusiveMaximum: 5, exclusiveMinimum: 1 },
    ],
    [
      "takes the branch's exclusive bounds where a draft-04 schema holds a boolean",
      loose({ exclusiveMaximum: 9, exclusiveMinimum: true }),
      loose({ exclusiveMaximum: true, exclusiveMinimum: 1 }),
      loose({ exclusiveMaximum: true, exclusiveMinimum: 1 }),
    ],
    [
      "lists the field's required names first, each once",
      { required: ['a', 'b'] },
      { required: ['c', 'b', 'd'] },
      { required: ['a', 'b', 'c', 'd'] },
    ],
    ['keeps the least multiple of both multipleOf', { multipleOf: 2 }, { multipleOf: 3 }, { multipleOf: 6 }],
    [
      "takes the branch's multipleOf beside a decimal, whose least multiple a validator's division would misread",
      { multipleOf: 0.07 },
      { multipleOf: 0.2 },
      { multipleOf: 0.2 },
    ],
    [
      "takes the branch's multipleOf where the least multiple is no number a division is exact for",
      { multipleOf: 9007199254740881 },
      { multipleOf: 9007199254740847 },
      { multipleOf: 9007199254740847 },
    ],
    [
      "takes the branch's exclusive bounds where both hold a draft-04 boolean",
      loose({ exclusiveMaximum: true, exclusiveMinimum: true }),
      loose({ exclusiveMaximum: true, exclusiveMinimum: false }),
      loose({ exclusiveMaximum: true, exclusiveMinimum: false }),
    ],
    [
      "takes the branch's required where one is no list",
      loose({ required: 'ab' }),
      { required: ['c'] },
      { required: ['c'] },
    ],
    [
      "takes the branch's multipleOf beside one that is no positive number",
      { multipleOf: 0 },
      { multipleOf: 3 },
      { multipleOf: 3 },
    ],
    [
      "takes the branch's type, as a branch retyping or widening a field declares it",
      { type: 'string' },
      { type: ['string', 'null'] },
      { type: ['string', 'null'] },
    ],
    [
      "takes the branch's enum, whose names are listed by its positions",
      { enum: ['a', 'b', 'c'] },
      { enum: ['c', 'a', 'd'] },
      { enum: ['c', 'a', 'd'] },
    ],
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
    expect(mergeBranchPair(own, branch)).toStrictEqual(expected);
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

  it('reads a property holding undefined, as one built in code can, as declaring nothing', () => {
    const branch = loose({ properties: { a: undefined, b: undefined, toString: { title: 'C' } } });
    const own = loose({ properties: { a: { type: 'string' }, d: undefined } });
    expect(mergeBranchPair(own, branch)).toStrictEqual({
      properties: { a: { type: 'string' }, toString: { title: 'C' } },
    });
  });

  it('reads a schema that is false or true as the library does', () => {
    expect(mergeBranchPair({ type: 'string' }, false)).toBe(false);
    expect(mergeBranchPair(true, { type: 'string' })).toEqual({ type: 'string' });
  });

  it('hands back a copy carrying the markers of both where one declares no keyword', () => {
    const [ownMark, branchMark, shared] = [Symbol('own'), Symbol('branch'), Symbol('shared')];
    const marked = (schema: RJSFSchema, marks: Record<symbol, string>): RJSFSchema => Object.assign(schema, marks);
    const own = marked({ type: 'string' }, { [ownMark]: 'own', [shared]: 'own' });
    const branch = marked({}, { [branchMark]: 'branch', [shared]: 'branch' });
    const met = mergeBranchPair(own, branch);
    expect(met).not.toBe(own);
    expect(met).toStrictEqual(
      marked({ type: 'string' }, { [ownMark]: 'own', [branchMark]: 'branch', [shared]: 'branch' }),
    );
    expect(mergeBranchPair(branch, own)).toStrictEqual(
      marked({ type: 'string' }, { [ownMark]: 'own', [branchMark]: 'branch', [shared]: 'own' }),
    );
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
      ['keeps a single items beside a true, which adds nothing to it', { items: {} }, { items: true }, { items: {} }],
      [
        "keeps a field's items holding no keyword past a branch's tuple, as it keeps one holding a keyword",
        { items: {} },
        { prefixItems: [string] },
        { prefixItems: [string], items: {} },
      ],
      [
        "reads a field's additionalItems: true as the {} a branch's items holding no keyword is",
        { items: [string], additionalItems: true },
        { items: {} },
        { items: [string], additionalItems: {} },
      ],
      [
        'leaves a tuple holding a boolean as the field holds it where the branch declares no items',
        { items: [true, string, false] },
        { minItems: 1 },
        { items: [true, string, false], minItems: 1 },
      ],
      [
        "ends a branch's tuple at a false position beside a field declaring nothing",
        {},
        { items: [true, false] },
        { items: [{}], additionalItems: false },
      ],
      [
        'reads an additionalItems beside a prefixItems as describing no item',
        { items: true },
        loose({ prefixItems: [{}], additionalItems: false }),
        { prefixItems: [{}] },
      ],
      [
        'reads an additionalItems beside a prefixItems as describing no item, beside a field declaring nothing',
        {},
        loose({ prefixItems: [{}], additionalItems: { type: 'string' } }),
        { prefixItems: [{}] },
      ],
      [
        'keeps the rest of an empty tuple',
        { items: [], additionalItems: string },
        { items: [] },
        { items: [], additionalItems: string },
      ],
      [
        'keeps an empty tuple closed beside a single items',
        { items: [], additionalItems: false },
        { items: string },
        { items: [], additionalItems: false },
      ],
      [
        'declares no items where neither describes an item',
        { additionalItems: string },
        { additionalItems: false },
        {},
      ],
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
      [
        "keeps a branch's items allowing any item, which evaluates the items an unevaluatedItems would close",
        { prefixItems: [string], unevaluatedItems: false },
        { items: true },
        { prefixItems: [string], items: true, unevaluatedItems: false },
      ],
      [
        "keeps a field's items allowing any item, which evaluates the items its unevaluatedItems would close",
        { items: true, unevaluatedItems: false },
        { prefixItems: [string] },
        { prefixItems: [string], items: true, unevaluatedItems: false },
      ],
      [
        "leaves the items past a branch's tuple to its unevaluatedItems, which a field's items allowing any doesn't evaluate for it",
        { items: true },
        { prefixItems: [string], unevaluatedItems: { minLength: 1 } },
        { prefixItems: [string], unevaluatedItems: { minLength: 1 } },
      ],
      [
        'declares nothing past a tuple for an items allowing any item beside no unevaluatedItems',
        { prefixItems: [string] },
        { items: true },
        { prefixItems: [string] },
      ],
    ])('%s', (_, own, branch, expected) => {
      expect(mergeBranchPair(own, branch)).toStrictEqual(expected);
    });

    it("closes a field's tuple under an items allowing any item of a branch in a schema of its own, which its unevaluatedItems doesn't see", () => {
      const own: RJSFSchema = { prefixItems: [string], unevaluatedItems: false };
      expect(mergeBranchPair(own, { items: true }, true)).toEqual({ ...own, items: false });
      expect(mergeBranchPair({ ...own, items: true }, { prefixItems: [{}] }, true)).toEqual({ ...own, items: true });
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

describe('a property a branch declares false beside its own declaration (#6167)', () => {
  const spellings: [string, RJSFSchema | false][] = [
    ['false', false],
    ['a $ref to false', { $ref: '#/$defs/Never' }],
    ['not: {}', { not: {} }],
    ['an allOf holding false', { allOf: [false] }],
  ];
  const own: RJSFSchema = { type: 'string', title: 'S' };
  const paths: [string, (never: RJSFSchema | false) => RJSFSchema, Record<string, unknown>][] = [
    [
      "an if reading the property's own value",
      (never) => ({ if: { properties: { s: { const: 'b' } }, required: ['s'] }, then: { properties: { s: never } } }),
      { s: 'b' },
    ],
    [
      'the else of an if reading a sibling',
      (never) => ({ if: { properties: { t: { const: 'n' } }, required: ['t'] }, else: { properties: { s: never } } }),
      { s: 'b', t: 'y' },
    ],
    ['a dependencies entry', (never) => ({ dependencies: { t: { properties: { s: never } } } }), { s: 'b', t: 'y' }],
    [
      'the oneOf option a dependencies entry picks',
      (never) => {
        const oneOf: RJSFSchema[] = [
          { properties: { t: { const: 'y' }, s: never } },
          { properties: { t: { const: 'n' } } },
        ];
        return { dependencies: { t: { oneOf } } };
      },
      { s: 'b', t: 'y' },
    ],
    ['an allOf entry', (never) => ({ allOf: [{ properties: { s: never } }] }), { s: 'b' }],
  ];

  it.each(paths)(
    'is met with the declaration as allowing no value, for %s, however it is spelled',
    (_, branchOf, data) => {
      const results = spellings.map(([, never]) =>
        plain(
          retrievedProperty(
            {
              $defs: { Never: false },
              type: 'object',
              properties: { s: own, t: { type: 'string' } },
              ...branchOf(never),
            },
            data,
            's',
          ),
        ),
      );
      expect(results[0]).toEqual({ ...own, not: {} });
      for (const result of results.slice(1)) {
        expect(result).toEqual(results[0]);
      }
    },
  );

  it.each(paths)(
    'is met with a declaration a $ref or an allOf entry of the object holds as with one written in place, for %s',
    (_, branchOf, data) => {
      const Base: RJSFSchema = { type: 'object', properties: { s: own, t: { type: 'string' } } };
      const holders: RJSFSchema[] = [{ $ref: '#/$defs/Base' }, { allOf: [{ $ref: '#/$defs/Base' }] }];
      for (const holder of holders) {
        for (const [, never] of spellings) {
          const branch = branchOf(never);
          const allOf = [...(holder.allOf ?? []), ...(branch.allOf ?? [])];
          const schema: RJSFSchema = {
            $defs: { Never: false, Base },
            ...holder,
            ...branch,
            ...(allOf.length > 0 ? { allOf } : {}),
          };
          expect(plain(retrievedProperty(schema, data, 's'))).toEqual({ ...own, not: {} });
        }
      }
    },
  );

  it.each(paths)(
    'meets a declaration of the object that allows no value with one %s gives, as in the other order',
    (_, branchOf, data) => {
      for (const [, never] of spellings) {
        const Base: RJSFSchema = { type: 'object', properties: { s: never, t: { type: 'string' } } };
        const branch = branchOf(own);
        for (const holder of [Base, { $ref: '#/$defs/Base' }, { allOf: [{ $ref: '#/$defs/Base' }] }]) {
          const allOf = [...(holder.allOf ?? []), ...(branch.allOf ?? [])];
          const schema: RJSFSchema = {
            $defs: { Never: false, Base },
            ...holder,
            ...branch,
            ...(allOf.length > 0 ? { allOf } : {}),
          };
          expect(plain(retrievedProperty(schema, data, 's'))).toEqual({ ...own, not: {} });
        }
      }
    },
  );

  it('stays false where only the branch declares the property, or the declaration is false or true', () => {
    for (const declared of [undefined, false, true]) {
      const properties: RJSFSchema['properties'] = declared === undefined ? {} : { s: declared };
      const schema: RJSFSchema = {
        type: 'object',
        properties,
        if: { required: ['s'] },
        then: { properties: { s: false } },
      };
      expect(retrieved(schema, { s: 'b' }).properties?.s).toBe(false);
    }
    const entry: RJSFSchema = { type: 'object', properties: { t: own }, allOf: [{ properties: { s: false } }] };
    expect(retrieved(entry).properties?.s).toBe(false);
  });

  it('keeps a false pattern and additionalProperties as they close the keys they take', () => {
    expect(
      mergeBranchPair(
        { patternProperties: { '^x': own }, additionalProperties: own },
        { patternProperties: { '^x': false }, additionalProperties: false },
      ),
    ).toEqual({ patternProperties: { '^x': false }, additionalProperties: false });
  });

  it.each(paths.slice(1))(
    "meets a list's own items with the items %s gives it that allow no value as not: {}, in either order, as each item keeps its row",
    (_, branchOf, data) => {
      for (const [, never] of spellings) {
        for (const [declared, given] of [
          [own, never],
          [never, own],
        ]) {
          const schema: RJSFSchema = {
            $defs: { Never: false },
            type: 'object',
            properties: { s: { type: 'array', items: declared }, t: { type: 'string' } },
            ...branchOf({ items: given }),
          };
          const { items } = retrievedProperty(schema, { ...data, s: ['b'] }, 's');
          expect(plain(items)).toEqual({ ...own, ...(never === false ? { not: {} } : never) });
        }
      }
    },
  );
});
