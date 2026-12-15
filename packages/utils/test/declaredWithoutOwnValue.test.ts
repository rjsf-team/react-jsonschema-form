import declaredWithoutOwnValue from '../src/declaredWithoutOwnValue.ts';
import { createSchemaUtils } from '../src/index.ts';
import type { RJSFSchema } from '../src/index.ts';
import { miniValidator } from './schema/graph/miniValidator.ts';

describe('declaredWithoutOwnValue()', () => {
  const declaredAt = (schema: RJSFSchema, data: unknown, key = 's') => {
    const schemaUtils = createSchemaUtils({ validator: miniValidator() }, schema);
    return declaredWithoutOwnValue(schemaUtils, schemaUtils.retrieveSchema(schema, data), data, key);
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
    it('gives the property where its own then rejects the value it holds and it has a type', () => {
      const s: RJSFSchema = { type: 'string', if: { const: 'b' }, then: never };
      expect(declaredAt(within({ s }), { s: 'b' })).toEqual(s);
      expect(declaredAt(within({ s }), { s: 'a' })).toBeUndefined();
    });

    it('gives nothing where the property its own then rejects has no type, so no control renders', () => {
      expect(declaredAt(within({ s: { if: { const: 'b' }, then: never } }), { s: 'b' })).toBeUndefined();
    });

    it('gives the property without the value where a condition of the parent reading the value rejects it', () => {
      const schema = within(
        { s: { type: 'string' }, t: { type: 'string' } },
        { if: whenIs('s', 'b'), then: { properties: { s: never } } },
      );
      expect(declaredAt(schema, { s: 'b', t: 'y' })).toEqual({ type: 'string' });
      expect(declaredAt(schema, { s: 'a', t: 'y' })).toBeUndefined();
    });

    it('gives nothing where a condition of the parent reading another property rejects it', () => {
      const schema = within(
        { s: { type: 'string' }, t: { type: 'string' } },
        { if: whenIs('t', 'y'), then: { properties: { s: never } } },
      );
      expect(declaredAt(schema, { s: 'b', t: 'y' })).toBeUndefined();
    });

    it('gives nothing where a condition of the parent reading the value rejects a property with no type', () => {
      const schema = within(
        { s: { title: 'S' }, t: { type: 'string' } },
        { if: whenIs('s', 'b'), then: { properties: { s: never } } },
      );
      expect(declaredAt(schema, { s: 'b', t: 'y' })).toBeUndefined();
    });

    it('gives nothing for a key the parent declares nothing for without its value', () => {
      const declaredByThen = within(
        { t: { type: 'string' } },
        { if: whenIs('s', 'b'), then: { properties: { s: never } } },
      );
      expect(declaredAt(declaredByThen, { s: 'b', t: 'y' })).toBeUndefined();
      const stubbed = within(
        { t: { type: 'string' } },
        {
          patternProperties: { '^s': { type: 'string' } },
          if: whenIs('s', 'b'),
          then: { patternProperties: { '^s': never } },
        },
      );
      expect(declaredAt(stubbed, { s: 'b', t: 'y' })).toBeUndefined();
    });

    it('gives nothing where the property allows no value whatever it holds', () => {
      const schema = within({ s: never });
      expect(declaredAt(schema, { s: 'b' })).toBeUndefined();
      expect(declaredAt(schema, undefined)).toBeUndefined();
      expect(declaredAt(schema, 'b')).toBeUndefined();
      expect(declaredAt(within({ s: { type: 'string', allOf: [never] } }), 'b')).toBeUndefined();
    });
  });

  it('gives nothing for a property no keyword of which can reject every value, and for one the parent does not declare', () => {
    const schema = within({ s: { type: 'string' } });
    expect(declaredAt(schema, { s: 'b' })).toBeUndefined();
    expect(declaredAt(schema, { other: 'b' }, 'other')).toBeUndefined();
  });
});
