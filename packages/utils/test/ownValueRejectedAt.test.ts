import { createSchemaUtils } from '../src/index.ts';
import type { RJSFSchema } from '../src/index.ts';
import ownValueRejectedAt from '../src/ownValueRejectedAt.ts';
import { miniValidator } from './schema/graph/miniValidator.ts';

describe('ownValueRejectedAt()', () => {
  const rejectedAt = (schema: RJSFSchema, data: unknown, key = 's') => {
    const schemaUtils = createSchemaUtils({ validator: miniValidator() }, schema);
    return ownValueRejectedAt(schemaUtils, schemaUtils.retrieveSchema(schema, data), data, key);
  };
  const within = (properties: RJSFSchema['properties'], rest: RJSFSchema = {}): RJSFSchema => ({
    $defs: { Never: false },
    type: 'object',
    properties,
    ...rest,
  });
  const whenIs = (key: string, value: string): RJSFSchema => ({
    properties: { [key]: { const: value } },
    required: [key],
  });

  describe.each<[string, RJSFSchema | false]>([
    ['false', false],
    ['a $ref to false', { $ref: '#/$defs/Never' }],
  ])('with a schema that is %s', (_, never) => {
    it('is true where the then of the property rejects the value it holds', () => {
      const schema = within({ s: { type: 'string', if: { const: 'b' }, then: never } });
      expect(rejectedAt(schema, { s: 'b' })).toBe(true);
      expect(rejectedAt(schema, { s: 'a' })).toBe(false);
    });

    it('is true where a condition of the parent reading the value rejects it', () => {
      const schema = within(
        { s: { type: 'string' }, t: { type: 'string' } },
        { if: whenIs('s', 'b'), then: { properties: { s: never } } },
      );
      expect(rejectedAt(schema, { s: 'b', t: 'y' })).toBe(true);
      expect(rejectedAt(schema, { s: 'a', t: 'y' })).toBe(false);
    });

    it('is false where a condition of the parent reading another property rejects it', () => {
      const schema = within(
        { s: { type: 'string' }, t: { type: 'string' } },
        { if: whenIs('t', 'y'), then: { properties: { s: never } } },
      );
      expect(rejectedAt(schema, { s: 'b', t: 'y' })).toBe(false);
    });

    it('is false for a key the parent declares nothing for without its value', () => {
      const declaredByThen = within(
        { t: { type: 'string' } },
        { if: whenIs('s', 'b'), then: { properties: { s: never } } },
      );
      expect(rejectedAt(declaredByThen, { s: 'b', t: 'y' })).toBe(false);
      const stubbed = within(
        { t: { type: 'string' } },
        {
          patternProperties: { '^s': { type: 'string' } },
          if: whenIs('s', 'b'),
          then: { patternProperties: { '^s': never } },
        },
      );
      expect(rejectedAt(stubbed, { s: 'b', t: 'y' })).toBe(false);
    });

    it('is false where the property allows no value whatever it holds', () => {
      const schema = within({ s: never });
      expect(rejectedAt(schema, { s: 'b' })).toBe(false);
      expect(rejectedAt(schema, undefined)).toBe(false);
      expect(rejectedAt(schema, 'b')).toBe(false);
    });
  });

  it('is false for a property no keyword of which can reject every value, and for one the parent does not declare', () => {
    const schema = within({ s: { type: 'string' } });
    expect(rejectedAt(schema, { s: 'b' })).toBe(false);
    expect(rejectedAt(schema, { other: 'b' }, 'other')).toBe(false);
  });
});
