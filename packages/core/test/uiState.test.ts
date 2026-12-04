import { createSchemaUtils, fieldPathFromList } from '@rjsf/utils';
import type { FieldPathList, RJSFSchema } from '@rjsf/utils';
import validator, { customizeValidator } from '@rjsf/validator-ajv8';

import { movesIn } from '../src/components/keyMove.ts';
import {
  createUiState,
  fieldsRendered,
  fieldStateOf,
  heldOption,
  optionListKey,
  withSelectionsAsOf,
} from '../src/components/uiState.ts';

describe('movesIn()', () => {
  it('finds the moves in the arrays a field’s state is kept under and reads no item of another', () => {
    const uiState = createUiState();
    uiState.select(fieldPathFromList(['list', 0]), '#/definitions', 1, []);
    const unread = (item: number) =>
      new Proxy([item], {
        get: () => {
          throw new Error('read');
        },
      });

    const moves = movesIn(
      { list: ['b', 'a'], other: unread(1) },
      { list: ['a', 'b'], other: unread(2) },
      [],
      uiState.containers(),
      () => false,
    );

    expect(moves.map(({ container, newKeyOf }) => [container, newKeyOf('0'), newKeyOf('1')])).toEqual([
      [fieldPathFromList(['list']), '1', '0'],
    ]);
  });

  it('asks whether an array is a tuple only where its items moved, and leaves a tuple’s items', () => {
    const isTuple = vi.fn((path: FieldPathList) => path[0] === 'tuple');
    const uiState = createUiState();
    for (const key of ['tuple', 'list', 'same']) {
      uiState.select(fieldPathFromList([key, 0]), '#/definitions', 1, []);
    }

    const moves = movesIn(
      { tuple: ['b', 'a'], list: ['b', 'a'], same: ['a', 'c'] },
      { tuple: ['a', 'b'], list: ['a', 'b'], same: ['a', 'b'] },
      [],
      uiState.containers(),
      isTuple,
    );

    expect(isTuple.mock.calls).toEqual([[['tuple']], [['list']]]);
    expect(moves.map(({ container }) => container)).toEqual([fieldPathFromList(['list'])]);
  });

  it('finds the moves in the lists of an item that stays where others move', () => {
    const uiState = createUiState();
    uiState.select(fieldPathFromList(['list', 2, 'inner', 0]), '#/definitions', 1, []);

    const moves = movesIn(
      { list: ['b', 'a', { inner: ['d', 'c'] }] },
      { list: ['a', 'b', { inner: ['c', 'd'] }] },
      [],
      uiState.containers(),
      () => false,
    );

    expect(moves.map(({ container, newKeyOf }) => [container, newKeyOf('0'), newKeyOf('2')])).toEqual([
      [fieldPathFromList(['list']), '1', '2'],
      [fieldPathFromList(['list', 2, 'inner']), '1', undefined],
    ]);
  });

  it('finds the moves in the lists a tuple holds', () => {
    const uiState = createUiState();
    uiState.select(fieldPathFromList(['tuple', 0, 'list', 0]), '#/definitions', 1, []);

    const moves = movesIn(
      { tuple: [{ list: ['b', 'a'] }, 'y'] },
      { tuple: [{ list: ['a', 'b'] }, 'x'] },
      [],
      uiState.containers(),
      (path) => path.length === 1,
    );

    expect(moves.map(({ container }) => container)).toEqual([fieldPathFromList(['tuple', 0, 'list'])]);
  });
});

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

describe("the option a custom field shows that the schema's list doesn't hold (#6001)", () => {
  const path = fieldPathFromList(['thing']);
  const custom: RJSFSchema = { title: 'X', properties: { kind: { type: 'string' }, e: { type: 'string' } } };

  it('gives way to the option a discriminator edit names, as the custom field switches to it', () => {
    const options: RJSFSchema[] = [
      { title: 'A', properties: { kind: { const: 'a' }, x: { type: 'string' } } },
      { title: 'B', properties: { kind: { const: 'b' }, y: { type: 'string' } } },
    ];
    const schema: RJSFSchema = {
      type: 'object',
      properties: { thing: { type: 'object', discriminator: { propertyName: 'kind' }, oneOf: options } },
    };
    const schemaUtils = createSchemaUtils({ validator }, schema);
    const uiState = createUiState();
    const list = optionListKey(options, schema);
    uiState.select(path, list, 2, [{ kind: 'c', e: 'v' }], 'kind', custom);
    const fieldState = fieldStateOf(uiState, schemaUtils, ['thing', 'kind']);

    expect(fieldState.customOption?.(path, options, { kind: 'c', e: 'v' }, 'kind')).toBe(custom);
    expect(fieldState.customOption?.(path, options, { kind: 'b', e: 'v' }, 'kind')).toBeUndefined();
  });

  it('is matched again with the data, as the custom field matches it, once an edit released it', () => {
    const options: RJSFSchema[] = [
      { title: 'A', properties: { x: { type: 'string' } }, required: ['x'] },
      { title: 'B', properties: { y: { type: 'string' } }, required: ['y'] },
    ];
    const schema: RJSFSchema = { type: 'object', properties: { thing: { type: 'object', oneOf: options } } };
    const schemaUtils = createSchemaUtils({ validator }, schema);
    const uiState = createUiState();
    const list = optionListKey(options, schema);
    const own: RJSFSchema = { title: 'X', properties: { e: { type: 'string' } }, required: ['e'] };
    uiState.select(path, list, 2, [{ e: 'v' }], undefined, own);
    uiState.release(path, list);
    const fieldState = fieldStateOf(uiState, schemaUtils);

    expect(fieldState.customOption?.(path, options, { e: 'w' })).toBe(own);
    expect(fieldState.customOption?.(path, options, { x: 'w' })).toBeUndefined();
  });

  it('is learned by keep() for a selection already holding at its index, and dropped where the listed option is shown there again', () => {
    const uiState = createUiState();
    const data = { e: 'v' };
    uiState.select(path, 'list', 0, [data]);

    uiState.keep(path, 'list', 0, data, undefined, undefined, undefined, custom);
    expect(uiState.selection(path, 'list')?.option).toBe(custom);

    uiState.keep(path, 'list', 0, data, 1, 2);
    expect(uiState.selection(path, 'list')?.option).toBeUndefined();
    expect(uiState.selection(path, 'list')?.index).toBe(0);
  });

  it('learns from keep() the listed options a custom field hides beside the same option of its own', () => {
    const uiState = createUiState();
    const data = { e: 'v' };
    uiState.select(path, 'list', 2, [data], undefined, custom, [1]);

    uiState.keep(path, 'list', 2, data, undefined, undefined, undefined, custom, [0]);
    expect(uiState.selection(path, 'list')?.hidden).toEqual([0]);
  });

  it('matches the data among the listed options a custom field offers past the list without the ones it hides', () => {
    const options: RJSFSchema[] = [
      { title: 'A', properties: { x: { type: 'string' }, y: { type: 'string' } } },
      { title: 'B', properties: { y: { type: 'string' } } },
    ];
    const schema: RJSFSchema = { type: 'object', properties: { thing: { type: 'object', anyOf: options } } };
    const schemaUtils = createSchemaUtils({ validator }, schema);
    const uiState = createUiState();
    const list = optionListKey(options, schema);
    const own: RJSFSchema = { title: 'X', properties: { e: { type: 'string' } }, required: ['e'] };
    uiState.select(path, list, 2, [{ e: 'v' }], undefined, own, [0]);
    const fieldState = fieldStateOf(uiState, schemaUtils);
    const data = { x: 'w', y: 'w' };

    expect(fieldState.customOption?.(path, options, data)).toBeUndefined();
    expect(fieldState.selectedOption(path, options, data)).toBe(1);
  });
});

describe('fieldsRendered() under the option of its own a custom field shows in place of a listed one (#6030)', () => {
  const options: RJSFSchema[] = [
    { title: 'A', properties: { x: { type: 'string' } } },
    { title: 'B', properties: { y: { type: 'string' } } },
  ];
  const thing: RJSFSchema = { type: 'object', oneOf: options };
  const schema: RJSFSchema = { type: 'object', properties: { thing } };
  const own: RJSFSchema = { title: 'X', properties: { e: { type: 'string' } } };

  it.each([
    ['before any pick', false],
    ['once an edit stored it', true],
  ])('walks the fields of the option of its own %s, not the hidden option’s', (_when, isStored) => {
    const schemaUtils = createSchemaUtils({ validator }, schema);
    const uiState = createUiState();
    const at = fieldPathFromList(['thing']);
    const list = optionListKey(options, schema);
    uiState.show(at, list, () => ({ index: 0, option: own, hidden: [] }));
    if (isStored) {
      uiState.keep(at, list, 0, {}, undefined, Infinity, undefined, own, []);
    }

    const rendered = fieldsRendered(uiState, schemaUtils, schema, { thing: {} });

    expect(rendered(['thing', 'e'])).toBe(true);
    expect(rendered(['thing', 'x'])).toBe(false);
  });
});
