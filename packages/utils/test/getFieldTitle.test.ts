import { createFieldTitleLookup, getFieldTitle } from '../src/index.ts';
import type { FormFieldState, RJSFSchema, UiSchema } from '../src/index.ts';
import * as SelectedOption from '../src/schema/findSelectedOptionInXxxOf.ts';
import getTestValidator from './testUtils/getTestValidator.ts';

vi.mock('../src/schema/findSelectedOptionInXxxOf.ts', async (importOriginal) => {
  const original = await importOriginal<typeof SelectedOption>();
  return { ...original, findSelectedOption: vi.fn(original.findSelectedOption) };
});

const context = { validator: getTestValidator({}) };

const titleOf = (schema: RJSFSchema, path: string[], formData?: unknown, uiSchema?: UiSchema) =>
  getFieldTitle(context, schema, path, formData, uiSchema);

describe('getFieldTitle()', () => {
  const schema: RJSFSchema = {
    type: 'object',
    properties: {
      own: { type: 'string', title: 'Own' },
      untitled: { type: 'string' },
      branch: { type: 'string', allOf: [{ title: 'Branch' }] },
      branchUnder: { type: 'string', title: 'Field', allOf: [{ title: 'Branch' }] },
      ref: { $ref: '#/$defs/D' },
      refUnder: { title: 'Field', $ref: '#/$defs/D' },
      flag: { type: 'boolean', title: 'Flag', deprecated: true },
      bool: true,
    },
    $defs: { D: { type: 'string', title: 'Definition' } },
  };

  it.each<[string, string, string | undefined]>([
    ['its schema title', 'own', 'Own'],
    ['no title when it has none', 'untitled', undefined],
    ["an allOf entry's title when it has none of its own", 'branch', 'Branch'],
    ["its own title over an allOf entry's", 'branchUnder', 'Field'],
    ["a $ref target's title when it has none of its own", 'ref', 'Definition'],
    ["its own title over a $ref target's", 'refUnder', 'Field'],
    ["a deprecated field's title without the marker", 'flag', 'Flag'],
    ['no title for a boolean schema', 'bool', undefined],
    ['no title for a key no schema describes', 'missing', undefined],
  ])('reads %s', (_, key, title) => {
    expect(titleOf(schema, [key])).toEqual(title);
  });

  it.each<[string, RJSFSchema]>([
    ['behind a $ref', { $ref: '#/$defs/Missing' }],
    ['merging an allOf entry that is a $ref', { type: 'string', allOf: [{ $ref: '#/$defs/Missing' }] }],
  ])('gives no title to a field %s that resolves to nothing, nor to an item', (_, p) => {
    expect(titleOf({ type: 'object', properties: { p } }, ['p'])).toBeUndefined();
    const list: RJSFSchema = { type: 'array', title: 'List', items: p };
    expect(titleOf({ type: 'object', properties: { list } }, ['list', '0'], { list: ['z'] })).toBeUndefined();
  });

  it('reads the ui:title over the schema title, past an empty one', () => {
    expect(titleOf(schema, ['own'], undefined, { own: { 'ui:title': 'UI' } })).toEqual('UI');
    expect(titleOf(schema, ['own'], undefined, { own: { 'ui:title': '' } })).toEqual('Own');
  });

  it("gives a root the form renders as an object or an array no title, since the root's title heads the form", () => {
    expect(titleOf({ type: 'object', title: 'Form' }, [], {}, { 'ui:title': 'UI form' })).toBeUndefined();
    expect(titleOf({ type: 'array', title: 'List', items: { type: 'string' } }, [], [])).toBeUndefined();
  });

  it('gives an array root no title when its items are a $ref that resolves to nothing, rather than throwing', () => {
    expect(titleOf({ type: 'array', title: 'List', items: { $ref: '#/$defs/Missing' } }, [], [])).toBeUndefined();
  });

  it("gives a type list's container root holding a container no title, dropping a widget that names another type", () => {
    const uiSchema: UiSchema = { 'ui:widget': 'textarea' };
    expect(titleOf({ type: ['object', 'string'], title: 'Value' }, [], { a: 1 }, uiSchema)).toBeUndefined();
    expect(
      titleOf({ type: ['array', 'string'], title: 'List', items: { type: 'string' } }, [], ['a'], uiSchema),
    ).toBeUndefined();
    expect(titleOf({ type: ['object', 'string'], title: 'Value' }, [], 'x', uiSchema)).toEqual('Value');
  });

  it('reads the title of a root the form renders as one labelled field', () => {
    expect(titleOf({ type: 'string', title: 'Name' }, [], 'x', { 'ui:title': 'UI name' })).toEqual('UI name');
    expect(titleOf({ type: 'boolean', title: 'Flag' }, [], true)).toEqual('Flag');
    const tags: RJSFSchema = {
      type: 'array',
      title: 'Tags',
      items: { type: 'string', enum: ['a'] },
      uniqueItems: true,
    };
    expect(titleOf(tags, [], [])).toEqual('Tags');
    expect(titleOf({ type: 'object', title: 'Pick', enum: [{ a: 1 }] }, [], {})).toEqual('Pick');
  });

  it('reads an array item under items, a tuple position under its own entry', () => {
    const items: RJSFSchema = {
      type: 'object',
      properties: {
        list: { type: 'array', items: { type: 'string', title: 'Item' } },
        tuple: { type: 'array', prefixItems: [{ type: 'string' }, { type: 'string', title: 'Second' }] },
      },
    };
    expect(titleOf(items, ['list', '0'], { list: ['a'] })).toEqual('Item');
    expect(titleOf(items, ['list', '0'], { list: ['a'] }, { list: { items: { 'ui:title': 'UI item' } } })).toEqual(
      'UI item',
    );
    expect(titleOf(items, ['tuple', '1'], { tuple: ['a', 'b'] })).toEqual('Second');
    expect(
      titleOf(items, ['tuple', '1'], { tuple: ['a', 'b'] }, { tuple: { prefixItems: [{}, { 'ui:title': 'UI 2' }] } }),
    ).toEqual('UI 2');
  });

  it("reads an array item's title from a uiSchema.items function, or its schema's when the function returns no uiSchema", () => {
    const items: RJSFSchema = {
      type: 'object',
      properties: { list: { type: 'array', items: { type: 'string', title: 'Item' } } },
    };
    const titleFrom = (fromFunction: UiSchema | null | undefined) =>
      titleOf(items, ['list', '0'], { list: ['a'] }, { list: { items: () => fromFunction } });
    expect(titleFrom({ 'ui:title': 'Function item' })).toEqual('Function item');
    expect(titleFrom(null)).toEqual('Item');
    expect(titleFrom(undefined)).toEqual('Item');
  });

  it("reads a property keyed '' and the fields under it", () => {
    const empty: RJSFSchema = {
      type: 'object',
      properties: { '': { type: 'object', title: 'Empty', properties: { name: { type: 'string', title: 'Name' } } } },
    };
    expect(titleOf(empty, [''], { '': {} })).toEqual('Empty');
    expect(titleOf(empty, ['', 'name'], { '': {} })).toEqual('Name');
  });

  it("reads the title an array hands an untitled item, after the array's schema title, as the form does", () => {
    const arrays: RJSFSchema = {
      type: 'object',
      properties: {
        tags: { type: 'array', title: 'Tags', items: { type: 'string' } },
        untitled: { type: 'array', items: { type: 'array', items: { type: 'string' } } },
        nested: { type: 'array', title: 'N', items: { type: 'array', items: { type: 'string' } } },
        named: { type: 'array', title: 'Named', items: { type: 'object', properties: { x: { type: 'string' } } } },
      },
    };
    const uiSchema: UiSchema = { tags: { 'ui:title': 'Tags ui' }, untitled: { 'ui:title': 'Untitled ui' } };
    expect(titleOf(arrays, ['tags', '1'], { tags: ['a', 'b'] }, uiSchema)).toEqual('Tags-2');
    expect(titleOf(arrays, ['tags', '1'], { tags: ['a', 'b'] }, { tags: { items: { 'ui:title': 'UI' } } })).toEqual(
      'UI',
    );
    // The form labels these items after the array's key, which is no title
    expect(titleOf(arrays, ['untitled', '0'], { untitled: [['a']] }, uiSchema)).toBeUndefined();
    expect(titleOf(arrays, ['untitled', '0', '0'], { untitled: [['a']] }, uiSchema)).toBeUndefined();
    expect(titleOf(arrays, ['nested', '0', '1'], { nested: [['a', 'b']] })).toEqual('N-1-2');
    // A property of an item is handed no title
    expect(titleOf(arrays, ['named', '0', 'x'], { named: [{ x: 'a' }] })).toBeUndefined();
  });

  it('reads an item field under the uiSchema a function-form items returns for its data and index', () => {
    const list: RJSFSchema = {
      type: 'object',
      properties: { arr: { type: 'array', items: { type: 'object', properties: { name: { type: 'string' } } } } },
    };
    const items = vi.fn((item: unknown, index: number) => ({
      name: { 'ui:title': `${JSON.stringify(item)} ${index}` },
    }));
    expect(titleOf(list, ['arr', '1', 'name'], { arr: [{}, { name: 'b' }] }, { arr: { items } })).toEqual(
      '{"name":"b"} 1',
    );
    expect(items).toHaveBeenCalledWith({ name: 'b' }, 1, undefined);
  });

  it("calls a function-form items with the form's formContext where the form gives it", () => {
    const list: RJSFSchema = {
      type: 'object',
      properties: { arr: { type: 'array', items: { type: 'object', properties: { name: { type: 'string' } } } } },
    };
    const items = (_: unknown, index: number, formContext?: { names: string[] }) => ({
      name: { 'ui:title': formContext?.names[index] },
    });
    const lookup = createFieldTitleLookup(context, list, { arr: [{}, {}] }, { arr: { items } }, { names: ['a', 'b'] });
    expect(lookup(['arr', '1', 'name'])).toEqual('b');
  });

  it("names no title and logs nothing for a function-form items that throws without the form's formContext", () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const list: RJSFSchema = {
      type: 'object',
      properties: { arr: { type: 'array', items: { type: 'object', properties: { name: { type: 'string' } } } } },
    };
    // As `(_, index, ctx) => ({ name: { 'ui:title': ctx.names[index] } })` throws without a `formContext`, which only
    // the form passes, and which reports a function throwing in it itself
    const items = (_: unknown, index: number, formContext?: { names: string[] }) => {
      if (formContext === undefined) {
        throw new TypeError("Cannot read properties of undefined (reading 'names')");
      }
      return { name: { 'ui:title': formContext.names[index] } };
    };
    const formData = { arr: [{ name: 'a' }, { name: 'b' }, { name: 'c' }] };
    const lookup = createFieldTitleLookup(context, list, formData, { arr: { items } });
    expect(['0', '1', '2'].map((index) => lookup(['arr', index, 'name']))).toEqual([undefined, undefined, undefined]);
    expect(consoleError).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });

  it("gives an extra key no title, since the form labels it by its key, but reads its own fields' titles", () => {
    const extra: RJSFSchema = {
      type: 'object',
      additionalProperties: { type: 'object', title: 'Extra', properties: { name: { type: 'string', title: 'Name' } } },
    };
    const uiSchema: UiSchema = { additionalProperties: { 'ui:title': 'UI extra', name: { 'ui:title': 'UI name' } } };
    expect(titleOf(extra, ['k'], { k: {} }, uiSchema)).toBeUndefined();
    expect(titleOf(extra, ['k', 'name'], { k: {} })).toEqual('Name');
    expect(titleOf(extra, ['k', 'name'], { k: {} }, uiSchema)).toEqual('UI name');
  });

  it("reads a key of an anyOf/oneOf option from the option's uiSchema entry, or the field's without one", () => {
    const options: RJSFSchema = {
      type: 'object',
      properties: {
        p: {
          type: 'object',
          title: 'Field',
          oneOf: [{ title: 'A', properties: { a: { type: 'string', title: 'Option a' } } }],
        },
      },
    };
    expect(titleOf(options, ['p'], { p: { a: 'x' } })).toEqual('Field');
    expect(titleOf(options, ['p', 'a'], { p: { a: 'x' } })).toEqual('Option a');
    expect(titleOf(options, ['p', 'a'], { p: { a: 'x' } }, { p: { a: { 'ui:title': 'Field UI a' } } })).toEqual(
      'Field UI a',
    );
    expect(
      titleOf(options, ['p', 'a'], { p: { a: 'x' } }, { p: { oneOf: [{ a: { 'ui:title': 'Option UI a' } }] } }),
    ).toEqual('Option UI a');
  });

  it("reads a key the field and its option both declare as the field renders it, met with the option's (#6019)", () => {
    const shared: RJSFSchema = {
      type: 'object',
      properties: {
        p: {
          type: 'object',
          properties: { kind: { type: 'string', title: 'Own' }, other: { type: 'string', title: 'Other' } },
          oneOf: [{ properties: { kind: { title: 'Option', minLength: 3 } } }],
        },
      },
    };
    const formData = { p: { kind: 'a' } };
    expect(titleOf(shared, ['p', 'kind'], formData)).toEqual('Option');
    expect(titleOf(shared, ['p', 'other'], formData)).toEqual('Other');
    expect(titleOf(shared, ['p', 'kind'], formData, { p: { kind: { 'ui:title': 'UI own' } } })).toEqual('UI own');
    expect(
      titleOf(shared, ['p', 'kind'], formData, {
        p: { kind: { 'ui:title': 'UI own' }, oneOf: [{ kind: { 'ui:title': 'UI option' } }] },
      }),
    ).toEqual('UI option');
  });

  it.each<[string, RJSFSchema]>([
    ['is a $ref', { $ref: '#/$defs/Missing' }],
    ['declares one beside the key', { properties: { b: { $ref: '#/$defs/Missing' } } }],
  ])("titles the field's own key where the option shown %s that resolves to nothing", (_, option) => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: { name: { type: 'string', title: 'Name' } },
      oneOf: [option],
    };
    expect(titleOf(schema, ['name'], { name: 1 })).toEqual('Name');
  });

  it("reads an item of an array option from the option's uiSchema entry", () => {
    const options: RJSFSchema = {
      type: 'object',
      properties: { p: { oneOf: [{ type: 'array', items: { type: 'string', title: 'Item' } }, { type: 'number' }] } },
    };
    expect(
      titleOf(options, ['p', '0'], { p: ['a'] }, { p: { oneOf: [{ items: { 'ui:title': 'Option UI item' } }] } }),
    ).toEqual('Option UI item');
  });

  // The form renders an array schema with no `items` as an unsupported field, so it shows no item to label
  it.each<[string, RJSFSchema]>([
    ['no items', { type: 'array' }],
    ['only contains', { type: 'array', contains: { type: 'string' } }],
    ['a type list starting with array', { type: ['array', 'object'] }],
    ['a nullable type list', { type: ['array', 'null'] }],
    ['a nullable type list starting with null', { type: ['null', 'array'] }],
    ['a type list starting with object', { type: ['object', 'array'] }],
  ])('reads no title for an index under a schema with %s, never an additional property’s', (_, a) => {
    const uiSchema: UiSchema = { a: { items: { 'ui:title': 'IT' }, additionalProperties: { 'ui:title': 'AP' } } };
    for (const formData of [undefined, { a: ['x'] }, { a: { 0: 'x' } }]) {
      expect(titleOf({ type: 'object', properties: { a } }, ['a', '0'], formData, uiSchema)).toBeUndefined();
    }
  });

  it('reads an index under a nullable type list with items as an item', () => {
    const schema: RJSFSchema = { type: 'object', properties: { a: { type: ['null', 'array'], items: {} } } };
    const uiSchema: UiSchema = { a: { items: { 'ui:title': 'IT' }, additionalProperties: { 'ui:title': 'AP' } } };
    expect(titleOf(schema, ['a', '0'], { a: ['x'] }, uiSchema)).toEqual('IT');
  });
});

describe('createFieldTitleLookup()', () => {
  const schema: RJSFSchema = {
    type: 'object',
    properties: {
      list: {
        type: 'array',
        title: 'List',
        items: { type: 'object', properties: { a: { type: 'string', title: 'A' }, b: { type: 'string' } } },
      },
    },
  };

  it('reads each path as getFieldTitle() does, the paths sharing a field and a path asked again included', () => {
    const formData = { list: [{ a: 'x' }, { b: 'y' }] };
    const uiSchema: UiSchema = { list: { items: { b: { 'ui:title': 'B' } } } };
    const titleAt = createFieldTitleLookup(context, schema, formData, uiSchema);
    const paths = [['list', '0', 'a'], ['list', '0', 'b'], ['list', '1'], ['list', '1', 'b'], ['list', '0', 'a'], []];
    const expected = ['A', 'B', 'List-2', 'B', 'A', undefined];
    expect(paths.map((path) => titleAt(path))).toEqual(expected);
    expect(paths.map((path) => titleOf(schema, path, formData, uiSchema))).toEqual(expected);
  });

  it("retrieves a field and picks its option once for the errors of many of its keys, as many option fields' errors", () => {
    const keys = Array.from({ length: 12 }, (_, index) => `k${index}`);
    const option = (title: string): RJSFSchema => ({
      title,
      type: 'object',
      properties: Object.fromEntries(keys.map((key) => [key, { type: 'string', title: `${title} ${key}` }])),
    });
    const options: RJSFSchema = {
      type: 'object',
      properties: { p: { type: 'object', oneOf: [option('A'), { ...option('B'), required: ['b'] }] } },
    };
    const formData = { p: Object.fromEntries(keys.map((key) => [key, 'x'])) };
    const uiSchema: UiSchema = { p: { oneOf: [{ k0: { 'ui:title': 'UI A k0' } }, {}] } };
    const picks = vi.mocked(SelectedOption.findSelectedOption);
    picks.mockClear();
    const titleAt = createFieldTitleLookup(context, options, formData, uiSchema);
    expect(keys.map((key) => titleAt(['p', key]))).toEqual(keys.map((key) => (key === 'k0' ? 'UI A k0' : `A ${key}`)));
    expect(picks).toHaveBeenCalledTimes(1);
  });

  it('reads a field under the option the form shows, asked by the path of each field, an item by its index', () => {
    const option = (title: string): RJSFSchema => ({
      title,
      type: 'object',
      properties: { n: { type: 'string', title: `Name ${title}` } },
    });
    const options: RJSFSchema = {
      type: 'object',
      properties: { list: { type: 'array', items: { oneOf: [option('A'), option('B')] } } },
    };
    const formData = { list: [{ n: 'x' }, { n: 'y' }] };
    const selectedOption = vi.fn<FormFieldState['selectedOption']>((fieldPath) => (fieldPath === 'list[1]' ? 1 : 0));
    const fieldState: FormFieldState = { selectedOption, isExpanded: () => false };
    const shown = createFieldTitleLookup(context, options, formData, undefined, undefined, fieldState);
    expect([shown(['list', '0', 'n']), shown(['list', '1', 'n'])]).toEqual(['Name A', 'Name B']);
    expect(selectedOption.mock.calls.map(([fieldPath]) => fieldPath)).toEqual(['list[0]', 'list[1]']);
    const matched = createFieldTitleLookup(context, options, formData);
    expect(matched(['list', '1', 'n'])).toEqual('Name A');
  });

  it('reads a field showing an option outside its list under the listed option its data matches, as it is validated', () => {
    const options: RJSFSchema = {
      type: 'object',
      properties: {
        o: {
          oneOf: [
            { type: 'object', properties: { n: { type: 'string', title: 'Name A' } } },
            {
              type: 'object',
              properties: { n: { type: 'string', title: 'Name B' }, z: { type: 'number' } },
              required: ['z'],
            },
          ],
        },
      },
    };
    const fieldState: FormFieldState = { selectedOption: () => 2, isExpanded: () => false };
    const lookup = createFieldTitleLookup(context, options, { o: { n: 'x', z: 1 } }, undefined, undefined, fieldState);
    expect(lookup(['o', 'n'])).toEqual('Name B');
  });
});
