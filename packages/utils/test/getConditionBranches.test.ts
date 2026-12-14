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
  it('returns none for a field that takes neither branch with no data, whatever its data', () => {
    expect(branchesOf({ type: 'string', ...condition })).toEqual([]);
    expect(branchesOf({ type: 'string', ...condition }, 'a')).toEqual([]);
    expect(branchesOf({ type: 'object', ...then, ...condition }, { k: 'a' })).toEqual([]);
  });
  it('returns those of such a field too where they are asked for', () => {
    const root: RJSFSchema = { type: 'object', ...then, ...condition };
    const retrieved = createSchemaUtils({ validator: miniValidator() }, root).retrieveSchema(root);
    expect(getConditionBranches(retrieved, true)).toEqual([root.then, root.else]);
  });
  it('returns none for a schema retrieveSchema() did not return', () => {
    expect(getConditionBranches({ type: 'object', ...condition })).toEqual([]);
  });
});
