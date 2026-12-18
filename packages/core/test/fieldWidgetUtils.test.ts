import { ADDITIONAL_PROPERTY_FLAG, createSchemaUtils, getSharedOptionProperties, getUiOptions } from '@rjsf/utils';
import type { RJSFSchema, UiSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

import { withoutAdditionalFlag } from '../src/components/fields/fieldWidgetUtils.ts';

describe('withoutAdditionalFlag()', () => {
  it('returns a boolean subschema as it is', () => {
    const booleanSubschema = true as unknown as RJSFSchema;

    expect(withoutAdditionalFlag(booleanSubschema)).toBe(true);
  });

  it('copies a flagged schema without the flag', () => {
    const flagged: RJSFSchema = { type: 'string' };
    Reflect.set(flagged, ADDITIONAL_PROPERTY_FLAG, true);

    expect(withoutAdditionalFlag(flagged)).toEqual({ type: 'string' });
    expect(ADDITIONAL_PROPERTY_FLAG in withoutAdditionalFlag(flagged)).toBe(false);
  });

  it('returns a schema whose flag is set to false as it is', () => {
    const unflagged: RJSFSchema = { type: 'string' };
    Reflect.set(unflagged, ADDITIONAL_PROPERTY_FLAG, false);

    expect(withoutAdditionalFlag(unflagged)).toBe(unflagged);
  });
});

describe('getSharedOptionProperties()', () => {
  it("relabels by value an enum the object's data changes, with the entries unchanged", () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: { kind: { type: 'string' }, mode: { type: 'boolean' } },
      if: { properties: { mode: { const: true } }, required: ['mode'] },
      then: { properties: { kind: { enum: ['x', 'y'] } } },
      oneOf: [{ properties: { kind: { enum: ['y', 'x'] } } }],
    };
    const uiSchema: UiSchema = { oneOf: [{ kind: { 'ui:enumNames': ['Y', 'X'] } }] };
    const schemaUtils = createSchemaUtils({ validator }, schema);
    const registry = { rootSchema: schema, uiSchemaDefinitions: undefined, schemaUtils };
    const option = schemaUtils.retrieveSchema(schema.oneOf![0] as RJSFSchema);
    const namesFor = (data: object) => {
      const shared = getSharedOptionProperties(
        schemaUtils.retrieveSchema(schema, data, false, 0),
        uiSchema,
        option,
        0,
        registry,
      );
      return getUiOptions(shared?.get('kind')?.uiSchema).enumNames;
    };

    expect(namesFor({ mode: true })).toEqual(['X', 'Y']);
    expect(namesFor({})).toEqual(['Y', 'X']);
  });

  it("keeps a nested property's merge while its data leaves the labels laid out on it alone", () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        p: {
          type: 'object',
          properties: { kind: { type: 'string' }, size: { type: 'string' } },
          if: { properties: { kind: { const: 'y' } }, required: ['kind'] },
          then: { properties: { size: { enum: ['c', 'b'] } } },
          else: { properties: { size: { enum: ['b', 'c'] } } },
        },
      },
      oneOf: [
        {
          properties: {
            p: {
              properties: {
                size: {
                  oneOf: [
                    { const: 'b', title: 'Bee' },
                    { const: 'c', title: 'Cee' },
                  ],
                },
              },
            },
            a: { type: 'string' },
          },
        },
      ],
    };
    const schemaUtils = createSchemaUtils({ validator }, schema);
    const registry = { rootSchema: schema, uiSchemaDefinitions: undefined, schemaUtils };
    const option = schemaUtils.retrieveSchema(schema.oneOf![0] as RJSFSchema);
    const retrieved = schemaUtils.retrieveSchema(schema, {}, false, 0);
    const entryFor = (p: object) =>
      getSharedOptionProperties(retrieved, undefined, option, 0, registry, { p })?.get('p')?.uiSchema;

    const first = entryFor({ kind: 'a' });
    expect(entryFor({ kind: 'ab' })).toBe(first);
    const flipped = entryFor({ kind: 'y' });
    expect(flipped).not.toBe(first);
    expect(getUiOptions(flipped?.size as UiSchema).enumNames).toEqual(['Cee', 'Bee']);
  });
});
