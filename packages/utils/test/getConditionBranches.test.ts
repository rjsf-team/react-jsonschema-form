import { createSchemaUtils, getConditionBranches } from '../src/index.ts';
import type { RJSFSchema } from '../src/index.ts';
import { miniValidator } from './schema/graph/miniValidator.ts';

describe('getConditionBranches()', () => {
  const then: RJSFSchema = { oneOf: [{ const: { k: 'a' } }] };
  const otherwise: RJSFSchema = { oneOf: [{ const: { k: 'x' } }] };
  const condition: RJSFSchema = { if: { required: ['k'] }, then, else: otherwise };
  const branchesOf = (schema: RJSFSchema, formData?: unknown) => {
    const root: RJSFSchema = { ...schema, $defs: { C: { type: 'object', ...condition } } };
    return getConditionBranches(createSchemaUtils({ validator: miniValidator() }, root).retrieveSchema(root, formData));
  };
  it.each<[string, RJSFSchema]>([
    ['of its own', { type: 'object', ...condition }],
    ['in an allOf', { type: 'object', allOf: [condition] }],
    ['behind a $ref', { $ref: '#/$defs/C' }],
  ])('returns both branches of an if %s, whichever the data takes', (_, schema) => {
    expect(branchesOf(schema)).toEqual([then, otherwise]);
    expect(branchesOf(schema, { k: 'x' })).toEqual([then, otherwise]);
  });
  it('leaves out a branch that is missing or a boolean', () => {
    expect(branchesOf({ type: 'object', if: condition.if, then })).toEqual([then]);
    expect(branchesOf({ type: 'object', if: condition.if, then, else: false })).toEqual([then]);
  });
  it('returns both branches of a schema sharing parts of the one returned for other data', () => {
    const shared = { const: { k: 's' } };
    const lists = (...keys: string[]): RJSFSchema => ({ oneOf: [...keys.map((k) => ({ const: { k } })), shared] });
    const root: RJSFSchema = { type: 'object', ...condition, then: lists('a'), else: lists('x') };
    const schemaUtils = createSchemaUtils({ validator: miniValidator() }, root);
    expect(getConditionBranches(schemaUtils.retrieveSchema(root, { k: 'a' }))).toEqual([root.then, root.else]);
    expect(getConditionBranches(schemaUtils.retrieveSchema(root))).toEqual([root.then, root.else]);
  });
  it('returns both branches for a field that takes neither with no data', () => {
    const strings: RJSFSchema = { if: { const: 'a' }, then: { enum: ['a'] }, else: { enum: ['x'] } };
    expect(branchesOf({ type: 'string', ...strings })).toEqual([strings.then, strings.else]);
    expect(branchesOf({ type: 'string', ...strings }, 'a')).toEqual([strings.then, strings.else]);
  });
  it('returns none for a field that lists its own values, whatever its data', () => {
    expect(branchesOf({ type: 'object', ...then, ...condition })).toEqual([]);
    expect(branchesOf({ type: 'object', ...then, ...condition }, { k: 'a' })).toEqual([]);
  });
  it('returns those of such a field too where they are asked for', () => {
    const root: RJSFSchema = { type: 'object', ...then, ...condition };
    const retrieved = createSchemaUtils({ validator: miniValidator() }, root).retrieveSchema(root);
    expect(getConditionBranches(retrieved, false)).toEqual([root.then, root.else]);
  });
  it('returns none for a field that takes neither with no data where those are to be left out', () => {
    const noValue = (type: 'string' | 'object') => {
      const root: RJSFSchema = { type, ...condition };
      const retrieved = createSchemaUtils({ validator: miniValidator() }, root).retrieveSchema(root);
      return getConditionBranches(retrieved, 'noValue');
    };
    expect(noValue('string')).toEqual([]);
    expect(noValue('object')).toEqual([then, otherwise]);
  });
  describe('where a branch holds a $ref to a schema the root does not hold', () => {
    const unknown = { $ref: 'https://example.com/then.json' };
    const $defs: RJSFSchema['$defs'] = {
      Beside: { ...unknown, ...then },
      Loop: { ...then, allOf: [unknown, { $ref: '#/$defs/Loop' }] },
      Then: then,
      Inner: {
        $id: 'https://example.com/inner.json',
        $defs: { Typo: { allOf: [unknown, { $ref: '#/$defs/Then' }] } },
      },
    };
    const elseOf = (written: RJSFSchema) => {
      const root: RJSFSchema = { type: 'object', $defs, if: condition.if, then: {}, else: written };
      const schemaUtils = createSchemaUtils({ validator: miniValidator() }, root);
      const branches = () => getConditionBranches(schemaUtils.retrieveSchema(root, { k: 'a' }));
      expect(branches()[1]).toBe(branches()[1]);
      return { branch: branches()[1], retrieved: () => schemaUtils.retrieveSchema(branches()[1]) };
    };
    it.each<[string, RJSFSchema]>([
      ['beside it', { ...unknown, ...then }],
      ['beside an allOf holding it', { allOf: [unknown, true], ...then }],
      ['in a definition holding it', { $ref: '#/$defs/Beside' }],
      ['in a definition leading to one', { $ref: '#/$defs/Then', allOf: [unknown] }],
      ['in one that also leads to itself', { $ref: '#/$defs/Loop' }],
    ])('returns one that can be retrieved, with what is written %s', (_, written) => {
      expect(elseOf(written).retrieved()).toMatchObject(then);
    });
    it('keeps a $ref to nothing beside it, which throws', () => {
      const { retrieved } = elseOf({ allOf: [unknown, { $ref: '#/$defs/Typo' }] });
      expect(retrieved).toThrow('Could not find a definition for #/$defs/Typo.');
    });
    it('keeps one to nothing in an embedded schema, though the root holds what it names', () => {
      const { retrieved } = elseOf({ $ref: 'https://example.com/inner.json#/$defs/Typo' });
      expect(retrieved).toThrow('Could not find a definition for https://example.com/inner.json#/$defs/Then.');
    });
    it('returns a branch without one as written', () => {
      const written: RJSFSchema = { allOf: [{ $ref: '#/$defs/Then' }] };
      expect(elseOf(written).branch).toBe(written);
    });
  });
  it('returns none for a schema retrieveSchema() did not return', () => {
    expect(getConditionBranches({ type: 'object', ...condition })).toEqual([]);
  });
});
