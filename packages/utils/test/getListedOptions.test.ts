import { createSchemaUtils, getListedOptions } from '../src/index.ts';
import type { RJSFSchema, UiSchema } from '../src/index.ts';
import { whenB } from './schema/getListedOptionsParityTest.ts';
import { miniValidator } from './schema/graph/miniValidator.ts';

/** Each option's value and whether it is listed, read from `written` the way `StringField` reads it: the options from
 * `written` resolved without its `if`
 */
function listing(written: RJSFSchema, rootSchema: RJSFSchema = written, uiSchema: UiSchema = {}) {
  const schemaUtils = createSchemaUtils({ validator: miniValidator() }, rootSchema);
  const base = schemaUtils.retrieveSchema({ ...written, if: undefined });
  return getListedOptions(written, base, uiSchema, schemaUtils)?.map(({ option, listed }) => [option.value, listed]);
}

describe('getListedOptions()', () => {
  it('returns undefined for a schema offering no constants', () => {
    expect(listing({ type: 'string', if: { const: 'a' }, then: { minLength: 1 } })).toBeUndefined();
  });
  it('lists the options of each branch for a schema with a not of its own, retrieved for one value', () => {
    const written: RJSFSchema = { ...whenB({ enum: ['b'] }), else: { enum: ['a', 'c'] }, not: { const: 'c' } };
    const schemaUtils = createSchemaUtils({ validator: miniValidator() }, written);
    const retrieved = schemaUtils.retrieveSchema(written, 'a');
    const base = schemaUtils.retrieveSchema(retrieved);
    expect(getListedOptions(retrieved, base, {}, schemaUtils)?.map(({ listed }) => listed)).toEqual([
      true,
      true,
      false,
    ]);
  });
  it('lists no option the schema’s own not names where a customMergeAllOf keeps only a branch’s not', () => {
    const written: RJSFSchema = {
      not: { const: 'c' },
      ...whenB({ not: { const: 'a' } }),
      else: { not: { const: 'b' } },
    };
    const { if: condition, then, else: otherwise, ...own } = written;
    const schema: RJSFSchema = { ...own, allOf: [{ if: condition, then, else: otherwise }] };
    const customMergeAllOf = ({ allOf = [], ...rest }: RJSFSchema) =>
      allOf.reduce<RJSFSchema>((merged, each) => ({ ...merged, ...(each as RJSFSchema) }), rest);
    const schemaUtils = createSchemaUtils({ validator: miniValidator(), customMergeAllOf }, schema);
    const listed = getListedOptions(schema, schemaUtils.retrieveSchema(schema), {}, schemaUtils);
    expect(listed?.map(({ option, listed: isListed }) => [option.value, isListed])).toEqual([
      ['a', true],
      ['b', true],
      ['c', false],
    ]);
  });
  it('lists every option a branch rules out by no keyword it reads', () => {
    expect(listing(whenB({ minLength: 5 }))).toEqual([
      ['a', true],
      ['b', true],
      ['c', true],
    ]);
  });
  describe('for object constants its branches list again (#6189)', () => {
    const narrowed = (own: object[], then: object[], otherwise: object[]): RJSFSchema =>
      ({
        type: 'object',
        enum: own,
        if: { properties: { t: { const: 'a' } } },
        then: { enum: then },
        else: { enum: otherwise },
      }) as RJSFSchema;
    it('lists those equal to one of its own branch, whatever the order of its keys', () => {
      const own = [
        { t: 'a', k: 1 },
        { t: 'a', k: 2 },
        { t: 'x', k: 1 },
      ];
      expect(listing(narrowed(own, [{ k: 1, t: 'a' }, own[2]], [{ t: 'x', k: 1 }]))).toEqual([
        [own[0], true],
        [own[1], false],
        [own[2], true],
      ]);
    });
    it('lists one equal to an object its branch lists beside a string', () => {
      const own = ['s', { t: 'a', k: 1 }];
      const written = { ...narrowed([], [], []), type: undefined, enum: own, then: { enum: ['s', { k: 1, t: 'a' }] } };
      expect(listing(written as RJSFSchema)).toEqual([
        ['s', true],
        [own[1], true],
      ]);
    });
    it('compares those of a long list no more than its length calls for', () => {
      const readsOf = (length: number) => {
        let reads = 0;
        const listOf = (t: string) =>
          Array.from({ length }, (_, index) => ({
            t,
            get k() {
              reads += 1;
              return index;
            },
          }));
        const options = listing(narrowed([...listOf('a'), ...listOf('x')], listOf('a'), listOf('x')));
        expect(options?.filter(([, listed]) => listed)).toHaveLength(2 * length);
        return reads;
      };
      expect(readsOf(80) / readsOf(20)).toBeLessThan(6);
    });
  });
  it("leaves out an option its own branch's enum doesn't list, though the branch of another value lists it", () => {
    const written: RJSFSchema = {
      type: 'string',
      enum: ['a', 'b', 'c'],
      if: { enum: ['a', 'b'] },
      then: { enum: ['a'] },
    };
    expect(listing(written)).toEqual([
      ['a', true],
      ['b', false],
      ['c', true],
    ]);
  });
  it.each<[string, RJSFSchema | boolean, RJSFSchema?]>([
    ['an anyOf of constants narrowing the oneOf', { anyOf: [{ const: 'a' }, { const: 'c' }] }],
    [
      'a lone $ref among its options, read as its definition',
      { anyOf: [{ $ref: '#/definitions/A' }] },
      { definitions: { A: { const: 'a' } } },
    ],
    ['another const', { const: 'a' }],
    ['false', false],
  ])('leaves out an option its own branch rules out by %s', (_, then, root) => {
    const written = whenB(then);
    expect(listing(written, { ...written, ...root })).toEqual([
      ['a', true],
      ['b', false],
      ['c', true],
    ]);
  });
  it.each<[string, RJSFSchema]>([
    ['const', { const: { $data: '1/other' } }],
    ['enum', { enum: { $data: '1/other' } } as unknown as RJSFSchema],
  ])('lists an option whose branch holds an ajv $data %s, which names no constant of its own', (_, then) => {
    expect(listing(whenB(then))).toEqual([
      ['a', true],
      ['b', true],
      ['c', true],
    ]);
  });
  it.each<[string, RJSFSchema]>([
    ['typed by the field', whenB({ anyOf: [{ const: { $data: '1/other' } }, { const: 'a' }] })],
    ['typed by its own type', whenB({ anyOf: [{ type: 'string', const: { $data: '1/other' } }, { const: 'a' }] })],
    [
      'typed by the option',
      {
        oneOf: [{ const: 'a' }, { const: 'b' }],
        if: { const: 'b' },
        then: { anyOf: [{ const: { $data: '1/other' } }, { const: 'a' }] },
      },
    ],
  ])('lists an option whose branch narrows the options with an ajv $data const %s', (_, written) => {
    expect(listing(written)?.every(([, listed]) => listed)).toBe(true);
  });
  it("reads a branch's ajv $data const option that the field's ui:enumOrder leaves out", () => {
    const written = whenB({ anyOf: [{ const: { $data: '1/other' } }, { const: 'a' }] });
    expect(listing(written, written, { 'ui:enumOrder': ['a', 'b', 'c'] })?.every(([, listed]) => listed)).toBe(true);
  });
  it('lists an option of an untyped schema whose branch holds an ajv $data const', () => {
    const written: RJSFSchema = {
      oneOf: [{ const: 'a' }, { const: 'b' }],
      if: { const: 'b' },
      then: { const: { $data: '1/other' } },
    };
    expect(listing(written)).toEqual([
      ['a', true],
      ['b', true],
    ]);
  });
  it.each<[string, RJSFSchema]>([
    ['one that is no constant', { minLength: 1 }],
    ['a $ref naming no definition', { $ref: '#/definitions/Missing' }],
  ])('rules nothing out by a branch whose options hold %s', (_, other) => {
    expect(listing(whenB({ anyOf: [{ const: 'a' }, other] }))).toEqual([
      ['a', true],
      ['b', true],
      ['c', true],
    ]);
  });
  it.each<[string, RJSFSchema]>([
    ['a const', { not: { const: 'b' } }],
    ['an enum', { not: { enum: ['b', 'c'] } }],
    ['an anyOf of constants', { not: { anyOf: [{ const: 'c' }, { enum: ['b'] }] } }],
    ['true', { not: true }],
    ['an anyOf one of whose options names it', { not: { anyOf: [{ minLength: 5 }, { const: 'b' }] } }],
  ])("leaves out an option its branch's not names by %s", (_, then) => {
    expect(listing(whenB(then))).toContainEqual(['b', false]);
  });
  it.each<[string, RJSFSchema]>([
    ['another keyword beside its const', { not: { const: 'b', minLength: 5 } }],
    // Not a valid schema, which the evaluator reads as naming no value
    ['a keyword that is not a list', { not: { enum: 'b' } } as unknown as RJSFSchema],
  ])("lists an option its branch's not holds %s for", (_, then) => {
    expect(listing(whenB(then))).toContainEqual(['b', true]);
  });
  it('reads a not of its own apart from the branches, leaving out the option it names', () => {
    expect(listing(whenB({ minLength: 1 }, { not: { const: 'c' } }))).toEqual([
      ['a', true],
      ['b', true],
      ['c', false],
    ]);
  });
  it('reads the not of a schema written as a lone $ref from its definition', () => {
    const written: RJSFSchema = { $ref: '#/definitions/S' };
    const rootSchema: RJSFSchema = { definitions: { S: whenB({ minLength: 1 }, { not: { const: 'c' } }) } };
    expect(listing(written, rootSchema)).toContainEqual(['c', false]);
  });
  it('compares object constants by value', () => {
    const written: RJSFSchema = {
      type: 'object',
      enum: [{ k: 'a' }, { k: 'b' }, { k: 'c' }],
      if: { properties: { k: { enum: ['a', 'b'] } } },
      then: { enum: [{ k: 'a' }, { k: 'b' }], not: { enum: [{ k: 'b' }] } },
    };
    expect(listing(written)).toEqual([
      [{ k: 'a' }, true],
      [{ k: 'b' }, false],
      [{ k: 'c' }, true],
    ]);
  });
  it('labels an option by the title its selector written as a $ref names', () => {
    const written: RJSFSchema = {
      discriminator: { propertyName: 'k' },
      oneOf: [
        { const: { k: 'a' }, properties: { k: { $ref: '#/definitions/A' } } },
        { const: { k: 'b' }, properties: { k: { const: 'b' } } },
      ],
      if: { properties: { k: { const: 'b' } } },
      then: { minProperties: 1 },
    };
    const schemaUtils = createSchemaUtils(
      { validator: miniValidator() },
      { ...written, definitions: { A: { const: 'a', title: 'TA' } } },
    );
    const base = schemaUtils.retrieveSchema({ ...written, if: undefined });
    expect(getListedOptions(written, base, {}, schemaUtils)?.map(({ option }) => option.label)).toEqual(['TA', 'b']);
  });
  describe('a $ref in a not', () => {
    // An `ajv-draft-04` id, which `RJSFSchema` doesn't declare
    const draft04Id = { type: 'string', id: 'x' } as RJSFSchema;
    const definitions = { B: { const: 'b' }, ToB: { $ref: '#/definitions/B' }, Self: { $ref: '#/definitions/Self' } };
    it('follows a chain of lone $refs to the definition naming the value', () => {
      const written = whenB({ not: { $ref: '#/definitions/ToB' } });
      expect(listing(written, { ...written, definitions })).toContainEqual(['b', false]);
    });
    it('reads an escaped pointer', () => {
      const written = whenB({ not: { $ref: '#/definitions/a~1b~0c' } });
      expect(listing(written, { ...written, definitions: { 'a/b~c': { const: 'b' } } })).toContainEqual(['b', false]);
    });
    it.each([
      ['a definition holding a $ref to itself', '#/definitions/Self'],
      ['a pointer that is percent-encoded', '#/definitions/%42'],
      ['a pointer that is not local', 'other.json#/definitions/B'],
      ['a pointer naming no definition', '#/definitions/Missing'],
    ])('reads %s as naming no value', (_, $ref) => {
      const written = whenB({ not: { $ref } });
      expect(listing(written, { ...written, definitions })).toContainEqual(['b', true]);
    });
    it.each<[string, RJSFSchema]>([
      ['$id', { $defs: { X: { $id: 'https://example.com/x' } } }],
      ['id', { $defs: { X: draft04Id } }],
      ['$id on a property named like a keyword holding values', { properties: { const: { $id: 'x' } } }],
    ])('follows none below a nested %s, which a lookup on the root cannot resolve against', (_, nested) => {
      const written = whenB({ not: { $ref: '#/definitions/B' } });
      expect(listing(written, { ...written, ...nested, definitions })).toContainEqual(['b', true]);
    });
    it('still follows one where the $id is only inside a value', () => {
      const written = whenB({ not: { $ref: '#/definitions/B' } });
      const rootSchema: RJSFSchema = { ...written, definitions, default: { $id: 'x' }, examples: [{ id: 'y' }] };
      expect(listing(written, rootSchema)).toContainEqual(['b', false]);
    });
  });
});
