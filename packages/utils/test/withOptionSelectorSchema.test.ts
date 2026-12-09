import { withOptionSelectorSchema } from '../src/index.ts';
import type { RJSFSchema } from '../src/index.ts';
import { withOptionSelectorSchemas } from '../src/withOptionSelectorSchema.ts';

const TA: RJSFSchema = { const: 'a', title: 'TA' };
const retrieve = (selector: RJSFSchema) => (selector.$ref === '#/definitions/A' ? TA : selector);
const schemaUtils = { retrieveSchema: retrieve };
const byRef: RJSFSchema = { const: { k: 'a' }, properties: { k: { $ref: '#/definitions/A' } } };
const inPlace: RJSFSchema = { const: { k: 'b' }, properties: { k: { const: 'b' } } };

describe('withOptionSelectorSchema()', () => {
  it('retrieves a selector written as a $ref', () => {
    expect(withOptionSelectorSchema(byRef, 'k', retrieve)).toEqual({ const: { k: 'a' }, properties: { k: TA } });
  });
  it.each([
    ['whose selector is written in place', inPlace],
    ['that declares no selector', { const: 'c' }],
  ])('returns an option %s as it is', (_, option) => {
    expect(withOptionSelectorSchema(option, 'k', retrieve)).toBe(option);
  });
});

describe('withOptionSelectorSchemas()', () => {
  it("retrieves the selectors of a schema's options, for its discriminator", () => {
    const schema: RJSFSchema = { discriminator: { propertyName: 'k' }, oneOf: [byRef, inPlace] };
    const options = withOptionSelectorSchemas(schema, undefined, schemaUtils).oneOf as RJSFSchema[];
    expect(options[0].properties?.k).toBe(TA);
    expect(options[1]).toBe(inPlace);
  });
  it('reads the selector a ui:optionsSchemaSelector names', () => {
    const schema: RJSFSchema = { anyOf: [byRef] };
    const result = withOptionSelectorSchemas(schema, { 'ui:optionsSchemaSelector': 'k' }, schemaUtils);
    expect((result.anyOf as RJSFSchema[])[0].properties?.k).toBe(TA);
  });
  it('keeps a selector it can not retrieve as written', () => {
    const schema: RJSFSchema = { discriminator: { propertyName: 'k' }, oneOf: [byRef] };
    const throws = {
      retrieveSchema: () => {
        throw new Error('Could not find a definition');
      },
    };
    expect(withOptionSelectorSchemas(schema, undefined, throws)).toBe(schema);
  });
  it.each<[string, RJSFSchema]>([
    ['no selector', { oneOf: [byRef] }],
    ['no options', { discriminator: { propertyName: 'k' } }],
    ['no selector written as a $ref', { discriminator: { propertyName: 'k' }, oneOf: [inPlace] }],
  ])('returns a schema with %s as it is', (_, schema) => {
    expect(withOptionSelectorSchemas(schema, undefined, schemaUtils)).toBe(schema);
  });
});
