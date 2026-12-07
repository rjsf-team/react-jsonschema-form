import { createSchemaUtils, fieldPathFromList } from '@rjsf/utils';
import type { RJSFSchema } from '@rjsf/utils';
import validator, { customizeValidator } from '@rjsf/validator-ajv8';

import {
  createUiState,
  fieldsRendered,
  fieldStateOf,
  heldOption,
  optionListKey,
  retrievedOptionsOf,
  withSelectionsAsOf,
  withSwitchUndone,
} from '../src/components/uiState.ts';

describe('withSelectionsAsOf()', () => {
  const path = fieldPathFromList(['pet']);

  it("holds each selection for the reset's data and keeps none of the data from before the reset", () => {
    const uiState = createUiState();
    const before = { name: 'Rex' };
    uiState.select(path, '#/definitions', 1, [before]);

    const otherData = withSelectionsAsOf(uiState, () => ({ name: 'Tom' }));
    expect(otherData.selection(path, '#/definitions')).toEqual({
      index: 1,
      pick: 1,
      holdsFor: [],
      madeFor: [],
      isReleased: false,
    });

    const sameData = withSelectionsAsOf(uiState, () => ({ name: 'Rex' }));
    expect(sameData.selection(path, '#/definitions')).toEqual({
      index: 1,
      pick: 1,
      holdsFor: [{ name: 'Rex' }],
      madeFor: [{ name: 'Rex' }],
      isReleased: false,
    });
  });

  it('leaves the live selections as they are', () => {
    const uiState = createUiState();
    const before = { name: 'Rex' };
    uiState.select(path, '#/definitions', 1, [before]);

    withSelectionsAsOf(uiState, () => ({ name: 'Tom' }));

    expect(uiState.selection(path, '#/definitions')?.holdsFor[0]).toBe(before);
  });
});

describe('fallback UI types', () => {
  const at = (index: number) => fieldPathFromList(['pets', index]);
  const owner = {};

  it('follow the array items they were picked for as the items move, and come back on restore()', () => {
    const uiState = createUiState();
    const kept = { type: 'number', typeList: 'object,number', owner } as const;
    uiState.selectFallbackType(at(0), '1', kept);
    const before = uiState.save();

    uiState.move(fieldPathFromList(['pets']), (key) => String(1 - Number(key)));
    expect(uiState.fallbackType(at(0), '1')).toBeUndefined();
    expect(uiState.fallbackType(at(1), '1')).toEqual(kept);

    uiState.restore(before);
    expect(uiState.fallbackType(at(0), '1')).toEqual(kept);
  });

  it('keep the type of each selector at a path apart', () => {
    const uiState = createUiState();
    uiState.selectFallbackType(at(0), '1', { type: 'number', typeList: 'object,number', owner });
    uiState.keepFallbackType(at(0), '2', { type: 'boolean', typeList: 'string,boolean', owner });

    expect(uiState.fallbackType(at(0), '1')?.type).toBe('number');
    expect(uiState.fallbackType(at(0), '2')?.type).toBe('boolean');
  });
});

describe('optionListKey()', () => {
  it('keys a list holding a boolean option by its place, so a schema growing the list in place keeps it', () => {
    const keyOf = (oneOf: RJSFSchema['oneOf']) => {
      const schema: RJSFSchema = { type: 'object', properties: { p: { oneOf } } };
      const schemaUtils = createSchemaUtils({ validator }, schema);
      const field = schemaUtils.retrieveSchema(schemaUtils.retrieveSchema(schema, {}).properties!.p as RJSFSchema, 'x');
      return optionListKey(field.oneOf as RJSFSchema[], schema);
    };

    expect(keyOf([{ type: 'string' }, true])).toBe('#/properties/p/oneOf');
    expect(keyOf([{ type: 'string' }, true, { type: 'number' }])).toBe('#/properties/p/oneOf');
  });
});

describe('heldOption()', () => {
  // B, which isn't shown, rejects `{}` for its empty required `y`, which says nothing of whether it takes the value
  it('matches an option not shown that declares no discriminator on the data as a whole (#5999)', () => {
    const a: RJSFSchema = {
      title: 'A',
      properties: { kind: { type: 'string', pattern: '^a' }, x: { type: 'string' } },
    };
    const b: RJSFSchema = {
      title: 'B',
      properties: { y: { type: 'string' } },
      required: ['y'],
      not: { required: ['kind'] },
    };
    const schema: RJSFSchema = {
      type: 'object',
      properties: { kind: { type: 'string' } },
      discriminator: { propertyName: 'kind' },
      oneOf: [a, b],
    };
    const schemaUtils = createSchemaUtils({ validator: customizeValidator() }, schema);
    const formData = { kind: 'z' };
    const selection = {
      index: 0,
      pick: 0,
      holdsFor: [formData],
      madeFor: [],
      discriminator: 'kind',
      isReleased: false,
    };

    expect(heldOption(schemaUtils, selection, [a, b], formData, 'kind')).toBe(0);
  });

  it('matches a shown false option on the data as a whole (#5999)', () => {
    const b: RJSFSchema = {
      title: 'B',
      properties: { kind: { type: 'string', pattern: '^b' }, y: { type: 'string' } },
    };
    const schema: RJSFSchema = {
      type: 'object',
      properties: { kind: { type: 'string' } },
      discriminator: { propertyName: 'kind' },
      oneOf: [false, b],
    };
    const schemaUtils = createSchemaUtils({ validator: customizeValidator() }, schema);
    const formData = { kind: 'z' };
    const selection = {
      index: 0,
      pick: 0,
      holdsFor: [formData],
      madeFor: [],
      discriminator: 'kind',
      isReleased: false,
    };

    expect(heldOption(schemaUtils, selection, [false as unknown as RJSFSchema, b], formData, 'kind')).toBe(0);
  });
});

describe('an option a custom field shows outside the list', () => {
  const field: RJSFSchema = {
    type: 'object',
    oneOf: [
      { title: 'A', properties: { x: { type: 'string' } } },
      { title: 'B', properties: { y: { type: 'string' } } },
    ],
  };
  const schema: RJSFSchema = { type: 'object', properties: { o: field } };
  const path = fieldPathFromList(['o']);
  const data = { e: 'q' };
  const setup = (given: RJSFSchema = schema) => {
    const schemaUtils = createSchemaUtils({ validator }, given);
    const view = schemaUtils.retrieveSchema(schemaUtils.findFieldInSchema(given, ['o'], { o: data }).field ?? {}, data);
    const options = retrievedOptionsOf(schemaUtils, view, data) ?? [];
    return { schemaUtils, options, list: optionListKey(options, given) };
  };

  it('counts the fields below it as rendered, which the schema has no say in', () => {
    const { schemaUtils, list } = setup();
    const uiState = createUiState();
    uiState.select(path, list, 2, [data], undefined, [2, 3]);

    const rendersField = fieldsRendered(uiState, schemaUtils, schema, { o: data });

    expect(rendersField(['o', 'e'])).toBe(true);
    expect(rendersField(['p'])).toBe(false);
  });

  it('is a listed option once a list grown in place holds its index, and once the field says so', () => {
    const grown: RJSFSchema = {
      type: 'object',
      properties: { o: { ...field, oneOf: [...(field.oneOf ?? []), { title: 'C', properties: { e: {} } }] } },
    };
    const { schemaUtils, options, list } = setup(grown);
    const uiState = createUiState();
    uiState.select(path, list, 2, [data], undefined, [2, 3]);

    expect(fieldStateOf(uiState, schemaUtils).selectedOption(path, options, data)).toBe(2);
    uiState.keep(path, list, 2, data, 1);
    expect(uiState.selection(path, list)?.offers).toBeUndefined();
  });

  it('is no option the selection a switch from a listed one undoes was of', () => {
    const { list } = setup();
    const uiState = createUiState();
    uiState.select(path, list, 2, [data], undefined, [2, 3]);

    const undone = withSwitchUndone(uiState.save(), path, 0, {});

    expect(undone.selection(path, list)).toMatchObject({ index: 0, offers: undefined });
  });

  it('switches to the listed option a discriminator value pins only where the field offers it', () => {
    const kinded: RJSFSchema = {
      type: 'object',
      discriminator: { propertyName: 'kind' },
      oneOf: [
        { title: 'A', properties: { kind: { const: 'A' } } },
        { title: 'B', properties: { kind: { const: 'B' } } },
      ],
    };
    const given: RJSFSchema = { type: 'object', properties: { o: kinded } };
    const { schemaUtils, options, list } = setup(given);
    const selectedFor = (offers: number[]) => {
      const uiState = createUiState();
      uiState.select(path, list, 2, [{}], 'kind', offers);
      // The edit typing the value into the field's data
      return fieldStateOf(uiState, schemaUtils, ['o', 'kind']).selectedOption(path, options, { kind: 'B' }, 'kind');
    };

    expect(selectedFor([2, 1])).toBe(1);
    expect(selectedFor([2, 0])).toBe(2);
  });

  it('records the options the field offers when they change at the same option', () => {
    const { list } = setup();
    const uiState = createUiState();
    uiState.select(path, list, 2, [data], undefined, [2, 0]);

    uiState.keep(path, list, 2, data, 1, undefined, undefined, [2, 1]);

    expect(uiState.selection(path, list)?.offers).toEqual([2, 1]);
  });
});
