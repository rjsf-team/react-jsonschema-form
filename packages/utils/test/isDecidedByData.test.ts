import { createSchemaUtils, isDecidedByData } from '../src/index.ts';
import type { RJSFSchema } from '../src/index.ts';
import { miniValidator } from './schema/graph/miniValidator.ts';

describe('isDecidedByData()', () => {
  const condition: RJSFSchema = { if: { required: ['k'] }, then: { title: 'then' }, else: { title: 'else' } };
  const isDecided = (schema: RJSFSchema, formData?: unknown) => {
    const root: RJSFSchema = {
      ...schema,
      $defs: { C: { type: 'object', ...condition }, Plain: { type: 'object', title: 'plain' } },
    };
    return isDecidedByData(createSchemaUtils({ validator: miniValidator() }, root).retrieveSchema(root, formData));
  };
  it.each<[string, RJSFSchema]>([
    ['an if of its own', { type: 'object', ...condition }],
    ['an if in an allOf', { type: 'object', allOf: [condition] }],
    ['an if behind a $ref', { $ref: '#/$defs/C' }],
    ['an if that no data takes a branch of', { type: 'string', ...condition }],
    ['dependencies', { type: 'object', dependencies: { k: { title: 'k' } } }],
  ])('returns true for %s, with or without data', (_, schema) => {
    expect(isDecided(schema)).toBe(true);
    expect(isDecided(schema, { k: 'a' })).toBe(true);
  });
  it.each<[string, RJSFSchema]>([
    ['no condition', { type: 'object', enum: [{ k: 'a' }] }],
    ['an allOf and a $ref holding none', { type: 'object', allOf: [{ $ref: '#/$defs/Plain' }] }],
    ['extra keys, which the data adds to its properties', { type: 'object', additionalProperties: true }],
    ['an if only a property has', { type: 'object', properties: { p: { type: 'object', ...condition } } }],
  ])('returns false for %s, with or without data', (_, schema) => {
    expect(isDecided(schema)).toBe(false);
    expect(isDecided(schema, { k: 'a' })).toBe(false);
  });
  it('returns true for a schema retrieveSchema() did not return', () => {
    expect(isDecidedByData({ type: 'object' })).toBe(true);
  });
});
