import {
  createSchemaUtils,
  definitionDisputes,
  definitionRefs,
  englishStringTranslator,
  mergeOptionDefinitions,
  mergeThemePresentation,
  noop,
  renderedOptionTitles,
  renderedOptionsUiSchema,
  resolveUiSchema,
  RJSF_REF_KEY,
  UI_DEFINITION_ORIGIN_KEY,
} from '../src/index.ts';
import type {
  MergedClassMap,
  Registry,
  RJSFSchema,
  TemplatesType,
  UiSchema,
  UiSchemaDefinitions,
  ValidatorType,
} from '../src/index.ts';
import { retrieveSchema } from '../src/schema/index.ts';
import looseSchema from './schema/graph/looseSchema.ts';
import { DEPENDENCY_SPELLINGS } from './testUtils/dependencySpellings.ts';
import getTestValidator from './testUtils/getTestValidator.ts';

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(noop);
});
afterEach(() => {
  vi.restoreAllMocks();
});

const baseRegistry: Registry = {
  formContext: {},
  rootSchema: {},
  schemaUtils: {} as Registry['schemaUtils'],
  translateString: () => '',
  fields: {},
  widgets: {},
  presentation: mergeThemePresentation(),
  classMap: {} as MergedClassMap,
  templates: {} as TemplatesType,
  globalFormOptions: { idPrefix: 'root', idSeparator: '_', useFallbackUiForUnsupportedType: false },
};

/** Helper to create a registry with specific rootSchema and uiSchemaDefinitions */
function makeRegistry(rootSchema: RJSFSchema, uiSchemaDefinitions: UiSchemaDefinitions = {}): Registry {
  return { ...baseRegistry, rootSchema, uiSchemaDefinitions };
}

describe('resolveUiSchema() - branching keyword runtime resolution', () => {
  it('resolves correct definition for oneOf branch A at runtime', () => {
    const definitions = {
      '#/$defs/optionA': { name: { 'ui:placeholder': 'Name for A' } },
      '#/$defs/optionB': { name: { 'ui:placeholder': 'Name for B' } },
    };
    const reg = { ...baseRegistry, uiSchemaDefinitions: definitions };

    // When optionA branch is selected, SchemaField receives its $ref
    const result = resolveUiSchema({ $ref: '#/$defs/optionA' }, undefined, reg);
    expect(result.name).toEqual({ 'ui:placeholder': 'Name for A' });
  });

  it('resolves correct definition for oneOf branch B at runtime', () => {
    const definitions = {
      '#/$defs/optionA': { name: { 'ui:placeholder': 'Name for A' } },
      '#/$defs/optionB': { name: { 'ui:placeholder': 'Name for B' } },
    };
    const reg = { ...baseRegistry, uiSchemaDefinitions: definitions };

    // When optionB branch is selected, SchemaField receives its $ref
    const result = resolveUiSchema({ $ref: '#/$defs/optionB' }, undefined, reg);
    expect(result.name).toEqual({ 'ui:placeholder': 'Name for B' });
  });

  it('each branch gets distinct uiSchema for same property name', () => {
    const definitions = {
      '#/$defs/optionA': { shared: { 'ui:widget': 'textarea', 'ui:help': 'Help for A' } },
      '#/$defs/optionB': { shared: { 'ui:widget': 'select', 'ui:help': 'Help for B' } },
    };
    const reg = { ...baseRegistry, uiSchemaDefinitions: definitions };

    const resultA = resolveUiSchema({ $ref: '#/$defs/optionA' }, undefined, reg);
    const resultB = resolveUiSchema({ $ref: '#/$defs/optionB' }, undefined, reg);

    expect(resultA.shared).toEqual({ 'ui:widget': 'textarea', 'ui:help': 'Help for A' });
    expect(resultB.shared).toEqual({ 'ui:widget': 'select', 'ui:help': 'Help for B' });
  });
});

describe('resolveUiSchema() - non-object local uiSchema', () => {
  // Only untyped JavaScript can put a non-object here, so these stand in for a caller the types never saw
  it.each([
    ['a string', 'oops'],
    ['a number', 42],
    ['an array', ['oops']],
    ['true', true],
  ])(
    'replaces %s with an empty uiSchema, so every consumer can treat its own uiSchema as an object',
    (_label, value) => {
      const schema: RJSFSchema = { type: 'string' };

      expect(resolveUiSchema(schema, value as unknown as UiSchema, baseRegistry)).toEqual({});
    },
  );

  it.each([
    ['a string', 'oops'],
    ['a number', 42],
    ['null', null],
    ['true', true],
  ])("drops a `ui:options` that is %s, leaving the caller's uiSchema untouched", (_label, value) => {
    const schema: RJSFSchema = { type: 'string' };
    const local = { 'ui:widget': 'textarea', 'ui:options': value } as unknown as UiSchema;

    expect(resolveUiSchema(schema, local, baseRegistry)).toEqual({ 'ui:widget': 'textarea' });
    expect(local).toHaveProperty('ui:options', value);
  });
});

describe('resolveUiSchema() - oneOf/anyOf branch walking', () => {
  it('populates uiSchema.oneOf[i] for branches with $ref matching definitions', () => {
    const schema: RJSFSchema = {
      oneOf: [{ $ref: '#/$defs/optionA' }, { $ref: '#/$defs/optionB' }],
    };
    const definitions = {
      '#/$defs/optionA': { 'ui:title': 'Option A' },
      '#/$defs/optionB': { 'ui:title': 'Option B' },
    };
    const reg = { ...baseRegistry, uiSchemaDefinitions: definitions };

    const result = resolveUiSchema(schema, undefined, reg);
    expect(result.oneOf).toEqual([{ 'ui:title': 'Option A' }, { 'ui:title': 'Option B' }]);
  });

  it('merges local uiSchema.oneOf overrides on top of definitions', () => {
    const schema: RJSFSchema = { oneOf: [{ $ref: '#/$defs/node' }] };
    const definitions = { '#/$defs/node': { 'ui:title': 'Default', name: { 'ui:placeholder': 'Name' } } };
    const local: UiSchema = { oneOf: [{ 'ui:title': 'Custom' }] };
    const reg = { ...baseRegistry, uiSchemaDefinitions: definitions };

    const result = resolveUiSchema(schema, local, reg);
    expect(result.oneOf).toEqual([{ 'ui:title': 'Custom', name: { 'ui:placeholder': 'Name' } }]);
  });

  it('walks oneOf on a resolved schema (via RJSF_REF_KEY from #4967)', () => {
    const resolvedSchema = {
      type: 'object',
      oneOf: [{ $ref: '#/$defs/optA' }, { $ref: '#/$defs/optB' }],
      [RJSF_REF_KEY]: '#/$defs/parent',
    } as unknown as RJSFSchema;
    const definitions = {
      '#/$defs/parent': { 'ui:title': 'Parent' },
      '#/$defs/optA': { 'ui:title': 'A' },
      '#/$defs/optB': { 'ui:title': 'B' },
    };
    const reg = { ...baseRegistry, uiSchemaDefinitions: definitions };

    const result = resolveUiSchema(resolvedSchema, undefined, reg);
    expect(result['ui:title']).toBe('Parent');
    expect(result.oneOf).toEqual([{ 'ui:title': 'A' }, { 'ui:title': 'B' }]);
  });

  it('does not populate uiSchema.oneOf when no options have matching definitions', () => {
    const schema: RJSFSchema = {
      oneOf: [{ type: 'string' }, { type: 'number' }],
    };
    const definitions = { '#/$defs/unrelated': { 'ui:title': 'Unrelated' } };
    const reg = { ...baseRegistry, uiSchemaDefinitions: definitions };

    const result = resolveUiSchema(schema, undefined, reg);
    expect(result.oneOf).toBeUndefined();
  });

  it('skips options whose $ref is not in definitions', () => {
    const schema: RJSFSchema = {
      oneOf: [{ $ref: '#/$defs/known' }, { $ref: '#/$defs/unknown' }],
    };
    const definitions = { '#/$defs/known': { 'ui:title': 'Known' } };
    const reg = { ...baseRegistry, uiSchemaDefinitions: definitions };

    const result = resolveUiSchema(schema, undefined, reg);
    expect(result.oneOf).toEqual([{ 'ui:title': 'Known' }]);
  });

  it('resolves an unresolved $ref to walk its oneOf branches', () => {
    const schema: RJSFSchema = { $ref: '#/$defs/wrapper' };
    const rootSchema: RJSFSchema = {
      $defs: {
        wrapper: { oneOf: [{ $ref: '#/$defs/optA' }] },
        optA: { type: 'object' },
      },
    };
    const definitions = { '#/$defs/wrapper': { 'ui:title': 'W' }, '#/$defs/optA': { 'ui:title': 'A' } };
    const reg = makeRegistry(rootSchema, definitions);

    const result = resolveUiSchema(schema, undefined, reg);
    expect(result['ui:title']).toBe('W');
    expect(result.oneOf?.[0]).toEqual({ 'ui:title': 'A' });
  });
});

describe('resolveUiSchema()', () => {
  it('returns empty object when no definitions and no local uiSchema', () => {
    expect(resolveUiSchema({ $ref: '#/$defs/node' }, undefined, baseRegistry)).toEqual({});
  });

  it('returns local uiSchema as-is when no definitions', () => {
    const local: UiSchema = { 'ui:placeholder': 'test' };
    expect(resolveUiSchema({ $ref: '#/$defs/node' }, local, baseRegistry)).toEqual(local);
  });

  it('returns definition when $ref matches and no local uiSchema', () => {
    const definitions = { '#/$defs/node': { name: { 'ui:placeholder': 'Node name' } } };
    const reg = { ...baseRegistry, uiSchemaDefinitions: definitions };
    expect(resolveUiSchema({ $ref: '#/$defs/node' }, undefined, reg)).toEqual(definitions['#/$defs/node']);
  });

  it('returns definition when $ref matches and local uiSchema is empty object', () => {
    const definitions = { '#/$defs/node': { name: { 'ui:placeholder': 'Node name' } } };
    const reg = { ...baseRegistry, uiSchemaDefinitions: definitions };
    expect(resolveUiSchema({ $ref: '#/$defs/node' }, {}, reg)).toEqual(definitions['#/$defs/node']);
  });

  it('returns local uiSchema when schema has no $ref', () => {
    const definitions = { '#/$defs/node': { name: { 'ui:placeholder': 'Node name' } } };
    const reg = { ...baseRegistry, uiSchemaDefinitions: definitions };
    const local: UiSchema = { 'ui:widget': 'textarea' };
    expect(resolveUiSchema({ type: 'string' }, local, reg)).toEqual(local);
  });

  it('returns local uiSchema when $ref has no matching definition', () => {
    const definitions = { '#/$defs/other': { 'ui:title': 'Other' } };
    const reg = { ...baseRegistry, uiSchemaDefinitions: definitions };
    const local: UiSchema = { 'ui:placeholder': 'test' };
    expect(resolveUiSchema({ $ref: '#/$defs/node' }, local, reg)).toEqual(local);
  });

  it('returns empty object when $ref has no matching definition and no local uiSchema', () => {
    const definitions = { '#/$defs/other': { 'ui:title': 'Other' } };
    const reg = { ...baseRegistry, uiSchemaDefinitions: definitions };
    expect(resolveUiSchema({ $ref: '#/$defs/node' }, undefined, reg)).toEqual({});
  });

  it('merges local override on top of definition', () => {
    const definitions = {
      '#/$defs/node': { name: { 'ui:placeholder': 'Default' }, children: { 'ui:orderable': false } },
    };
    const reg = { ...baseRegistry, uiSchemaDefinitions: definitions };
    const local: UiSchema = { name: { 'ui:placeholder': 'Override', 'ui:autofocus': true } };

    expect(resolveUiSchema({ $ref: '#/$defs/node' }, local, reg)).toEqual({
      name: { 'ui:placeholder': 'Override', 'ui:autofocus': true },
      children: { 'ui:orderable': false },
    });
  });

  it('deep merges nested properties preserving unoverridden values', () => {
    const definitions = {
      '#/$defs/node': {
        name: { 'ui:placeholder': 'Default', 'ui:disabled': true },
        'ui:order': ['name', 'children'],
      },
    };
    const reg = { ...baseRegistry, uiSchemaDefinitions: definitions };
    const local: UiSchema = { name: { 'ui:placeholder': 'Override' } };

    expect(resolveUiSchema({ $ref: '#/$defs/node' }, local, reg)).toEqual({
      name: { 'ui:placeholder': 'Override', 'ui:disabled': true },
      'ui:order': ['name', 'children'],
    });
  });
});

describe('resolveUiSchema() - definitions composed through allOf', () => {
  const rootSchema: RJSFSchema = {
    definitions: {
      B: { type: 'object', properties: { n: { type: 'string' } } },
      A: { allOf: [{ $ref: '#/definitions/B' }], properties: { m: { type: 'string' } } },
    },
    type: 'array',
    items: { $ref: '#/definitions/A' },
  };
  const definitions: UiSchemaDefinitions = {
    '#/definitions/B': { 'ui:title': 'FROM_B', 'ui:help': 'HELP_B' },
    '#/definitions/A': { 'ui:description': 'FROM_A', 'ui:help': 'HELP_A' },
  };
  const validator: ValidatorType = {
    validateFormData: () => ({ errors: [], errorSchema: {} }),
    isValid: () => true,
    rawValidation: () => ({}),
  };

  it('applies only the entry of the $ref the field was resolved from, not those of the definitions it composes', () => {
    const { items } = retrieveSchema({ validator }, rootSchema, rootSchema);
    const handedOut: RJSFSchema = typeof items === 'object' && !Array.isArray(items) ? items : {};
    const resolved = retrieveSchema({ validator }, handedOut, rootSchema);
    const fromA = { 'ui:description': 'FROM_A', 'ui:help': 'HELP_A' };
    expect(resolveUiSchema(handedOut, undefined, makeRegistry(rootSchema, definitions))).toEqual(fromA);
    expect(resolveUiSchema(resolved, undefined, makeRegistry(rootSchema, definitions))).toEqual(fromA);
    expect(
      resolveUiSchema({ allOf: [{ $ref: '#/definitions/B' }] }, undefined, makeRegistry(rootSchema, definitions)),
    ).toEqual({});
  });
  it('applies the entry of the definition an extra key of the data names through its additionalProperties', () => {
    const mapSchema: RJSFSchema = {
      definitions: { A: { allOf: [{ type: 'object', properties: { a: { type: 'string' } } }] } },
      type: 'object',
      additionalProperties: { $ref: '#/definitions/A' },
    };
    const { properties } = retrieveSchema({ validator }, mapSchema, mapSchema, { k: {} });
    const handedOut: RJSFSchema = typeof properties?.k === 'object' ? properties.k : {};
    const resolved = retrieveSchema({ validator }, handedOut, mapSchema, {});
    expect(Reflect.get(resolved, RJSF_REF_KEY)).toBe('#/definitions/A');
    expect(
      resolveUiSchema(
        resolved,
        undefined,
        makeRegistry(mapSchema, { '#/definitions/A': { 'ui:description': 'FROM_A' } }),
      ),
    ).toEqual({ 'ui:description': 'FROM_A' });
  });
});

describe('resolveUiSchema() - option walk through the schema graph', () => {
  const optionDefinitions: UiSchemaDefinitions = { '#/$defs/leaf': { 'ui:title': 'Leaf' } };

  it('walks the options of a definition an $anchor names, without a warning', () => {
    const rootSchema: RJSFSchema = {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      $defs: {
        node: looseSchema({ $anchor: 'nd', oneOf: [{ $ref: '#/$defs/leaf' }] }),
        leaf: { type: 'string' },
      },
    };
    const warn = vi.spyOn(console, 'warn').mockImplementation(noop);
    const result = resolveUiSchema({ $ref: '#nd' }, undefined, makeRegistry(rootSchema, optionDefinitions));
    expect(result.oneOf).toEqual([{ 'ui:title': 'Leaf' }]);
    expect(warn).not.toHaveBeenCalled();
  });

  it('walks the options of the definition a chain of aliases leads to', () => {
    const rootSchema: RJSFSchema = {
      $defs: { alias: { $ref: '#/$defs/node' }, node: { anyOf: [{ $ref: '#/$defs/leaf' }] }, leaf: { type: 'string' } },
    };
    const result = resolveUiSchema({ $ref: '#/$defs/alias' }, undefined, makeRegistry(rootSchema, optionDefinitions));
    expect(result.anyOf).toEqual([{ 'ui:title': 'Leaf' }]);
  });

  it('walks the options of the definition an alias with sibling keywords leads to', () => {
    const rootSchema: RJSFSchema = {
      $defs: {
        alias: { $ref: '#/$defs/node', type: 'string', minLength: 1 },
        node: { oneOf: [{ $ref: '#/$defs/leaf' }, { type: 'string' }] },
        leaf: { type: 'string' },
      },
    };
    const result = resolveUiSchema({ $ref: '#/$defs/alias' }, undefined, makeRegistry(rootSchema, optionDefinitions));
    expect(result.oneOf).toEqual([{ 'ui:title': 'Leaf' }]);
  });

  it('walks the options of the definition a $ref with constraints beside it names, as the allOf of both', () => {
    const field: RJSFSchema = { $ref: '#/$defs/node', type: 'string' };
    const rootSchema: RJSFSchema = {
      $defs: { node: { oneOf: [{ $ref: '#/$defs/leaf' }, { type: 'string' }] }, leaf: { type: 'string' } },
      properties: { field },
    };
    const result = resolveUiSchema(field, undefined, makeRegistry(rootSchema, optionDefinitions));
    expect(result.oneOf).toEqual([{ 'ui:title': 'Leaf' }]);
  });

  it('walks the options of a $ref under a relative root $id from the root createSchemaUtils() hands out', () => {
    const field: RJSFSchema = { $ref: 'child.json' };
    const rootSchema: RJSFSchema = {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      $id: 'nested/root.json',
      $defs: { child: { $id: 'child.json', oneOf: [{ $ref: '#/$defs/leaf' }], $defs: { leaf: { type: 'string' } } } },
      properties: { field },
    };
    const schemaUtils = createSchemaUtils({ validator: getTestValidator({}) }, rootSchema);
    const warn = vi.spyOn(console, 'warn').mockImplementation(noop);
    const result = resolveUiSchema(field, undefined, makeRegistry(schemaUtils.getRootSchema(), optionDefinitions));
    expect(result.oneOf).toEqual([{ 'ui:title': 'Leaf' }]);
    expect(warn).not.toHaveBeenCalled();
  });

  it('walks the options of a 2020-12 $ref beside only annotations, as of one beside nothing', () => {
    const field: RJSFSchema = { $ref: '#/$defs/node', title: 'Node' };
    const rootSchema: RJSFSchema = {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      $defs: { node: { oneOf: [{ $ref: '#/$defs/leaf' }, { type: 'number' }] }, leaf: { type: 'string' } },
      properties: { field },
    };
    const result = resolveUiSchema(field, undefined, makeRegistry(rootSchema, optionDefinitions));
    expect(result.oneOf).toEqual([{ 'ui:title': 'Leaf' }]);
  });
});

describe('resolveUiSchema() - the definition origin it records', () => {
  const Foo = { type: 'object', properties: { b: { type: 'string' } } } satisfies RJSFSchema;
  const rootSchema: RJSFSchema = { $defs: { Foo } };
  const definition: UiSchema = { 'ui:title': 'Foo' };

  it("records the definition and the field's own entry, where it merges one under the other", () => {
    const local: UiSchema = { 'ui:description': 'Mine' };
    const result = resolveUiSchema(
      { $ref: '#/$defs/Foo' },
      local,
      makeRegistry(rootSchema, { '#/$defs/Foo': definition }),
    );
    expect(Reflect.get(result, UI_DEFINITION_ORIGIN_KEY)).toEqual({ ref: '#/$defs/Foo', local, definition });
    // Not enumerable, so a spread or a comparison with an entry written by hand doesn't see it
    expect(result).toEqual({ 'ui:title': 'Foo', 'ui:description': 'Mine' });
    expect(Reflect.get({ ...result }, UI_DEFINITION_ORIGIN_KEY)).toBeUndefined();
  });

  it("records an option's own entry as the uiSchema gives it, without changing the caller's uiSchema", () => {
    const optionEntry: UiSchema = { 'ui:description': 'Mine' };
    const uiSchema: UiSchema = { anyOf: [optionEntry] };
    const registry = makeRegistry(rootSchema, { '#/$defs/Foo': definition });
    const schema: RJSFSchema = { anyOf: [{ $ref: '#/$defs/Foo' }] };
    const first = resolveUiSchema(schema, uiSchema, registry);
    const second = resolveUiSchema(schema, uiSchema, registry);
    expect(uiSchema).toEqual({ anyOf: [optionEntry] });
    expect(Reflect.get(second.anyOf?.[0] ?? {}, UI_DEFINITION_ORIGIN_KEY)).toEqual({
      ref: '#/$defs/Foo',
      local: optionEntry,
      definition,
    });
    expect(first.anyOf).toEqual(second.anyOf);
    // The field merges no definition of its own, so it records none
    expect(Reflect.get(second, UI_DEFINITION_ORIGIN_KEY)).toBeUndefined();
  });
});

describe('resolveUiSchema() - the options of an allOf member', () => {
  const fooOrBar = { anyOf: [{ $ref: '#/$defs/Foo' }, { $ref: '#/$defs/Bar' }] };
  const $defs: RJSFSchema['$defs'] = {
    Foo: { type: 'object', properties: { c: { type: 'string' } } },
    Bar: { type: 'number' },
    FooOrBar: fooOrBar,
    Loop: { allOf: [{ $ref: '#/$defs/Loop' }] },
  };
  const definitions = { '#/$defs/Foo': { 'ui:title': 'Foo' }, '#/$defs/Bar': { 'ui:title': 'Bar' } };

  it.each<[string, RJSFSchema]>([
    ['inline', { allOf: [fooOrBar] }],
    ['named by a $ref', { allOf: [{ $ref: '#/$defs/FooOrBar' }] }],
    ['in a nested allOf', { allOf: [{ allOf: [fooOrBar] }] }],
    ['beside a member that loops back to itself', { allOf: [{ $ref: '#/$defs/Loop' }, fooOrBar] }],
    ['beside a boolean member', { allOf: [true, fooOrBar] }],
    ['beside a then branch offering none', { allOf: [fooOrBar], if: { type: 'object' }, then: { required: ['c'] } }],
  ])('merges the definitions of the options a member offers %s', (_label, schema) => {
    const rootSchema: RJSFSchema = { $defs, ...schema };
    const local: UiSchema = { anyOf: [{ 'ui:description': 'Mine' }] };
    const result = resolveUiSchema(rootSchema, local, makeRegistry(rootSchema, definitions));
    expect(result.anyOf).toEqual([{ 'ui:title': 'Foo', 'ui:description': 'Mine' }, { 'ui:title': 'Bar' }]);
    expect(Reflect.get(result.anyOf![0], UI_DEFINITION_ORIGIN_KEY)).toMatchObject({ ref: '#/$defs/Foo' });
    expect(local).toEqual({ anyOf: [{ 'ui:description': 'Mine' }] });
  });

  const other: RJSFSchema = { anyOf: [{ type: 'string' }] };
  it.each<[string, RJSFSchema]>([
    ['two members', { allOf: [fooOrBar, fooOrBar] }],
    ['the field and a member', { ...fooOrBar, allOf: [fooOrBar] }],
    ['a member and a then branch', { allOf: [fooOrBar], if: { type: 'object' }, then: other }],
    [
      'a member and a then branch naming its $ref',
      { allOf: [{ $ref: '#/$defs/FooOrBar' }], if: { type: 'object' }, then: { $ref: '#/$defs/FooOrBar' } },
    ],
    [
      'a nested member and a then branch naming its $ref',
      {
        allOf: [{ allOf: [{ $ref: '#/$defs/FooOrBar' }] }],
        if: { type: 'object' },
        then: { $ref: '#/$defs/FooOrBar' },
      },
    ],
    ['the field and an else branch', { ...fooOrBar, if: { type: 'object' }, then: {}, else: other }],
    ['the field and a dependencies entry', { ...fooOrBar, dependencies: { c: other, d: ['c'] } }],
    ['the field and a dependentSchemas entry', { ...fooOrBar, dependentSchemas: { c: other } }],
  ])('merges none where %s offer a list, whose positions the merged list need not keep', (_label, schema) => {
    const rootSchema: RJSFSchema = { $defs, ...schema };
    expect(resolveUiSchema(rootSchema, undefined, makeRegistry(rootSchema, definitions))).toEqual({});
  });

  const fooOrBarOneOf = { oneOf: fooOrBar.anyOf };
  const pickA: RJSFSchema = { properties: { k: { const: 'a' } } };
  const pickB: RJSFSchema = { properties: { k: { const: 'b' }, e: { type: 'string' } } };
  const picks = {
    PickA: pickA,
    PickB: pickB,
    Picks: { oneOf: [pickA, pickB] },
    Shared: { type: 'object' },
  } satisfies RJSFSchema['$defs'];
  const picksRef = { $ref: '#/$defs/Picks' };
  describe.each(DEPENDENCY_SPELLINGS)('a dependencies entry written as %s', (_, spell) => {
    it.each<[string, RJSFSchema]>([
      ['inline', { oneOf: [pickA, pickB] }],
      ['named by a $ref', { $ref: '#/$defs/Picks' }],
      ['whose options are named by $refs', { oneOf: [false, { $ref: '#/$defs/PickA' }, { $ref: '#/$defs/PickB' }] }],
      ['whose option loops back to itself', { oneOf: [pickA, { ...pickB, allOf: [{ $ref: '#/$defs/Loop' }] }] }],
    ])("merges a member's options beside a dependencies entry whose oneOf picks the branch, %s", (_label, entry) => {
      const rootSchema: RJSFSchema = spell({
        $defs: { ...$defs, ...picks },
        type: 'object',
        properties: { k: { type: 'string', enum: ['a', 'b'] } },
        allOf: [fooOrBarOneOf],
        dependencies: { k: entry },
      });
      const result = resolveUiSchema(rootSchema, undefined, makeRegistry(rootSchema, definitions));
      expect(result.oneOf).toEqual([{ 'ui:title': 'Foo' }, { 'ui:title': 'Bar' }]);
    });

    it.each<[string, RJSFSchema['dependencies']]>([
      ["an entry's oneOf no option of which declares its key", { k: { oneOf: [{ properties: { e: {} } }] } }],
      ['an option the oneOf picks', { k: { oneOf: [pickA, { ...pickB, oneOf: [{ type: 'string' }] }] } }],
      ['an entry under a key its shared oneOf declares and one it does not', { k: picks.Picks, other: picks.Picks }],
      ['a $ref entry under a key its oneOf declares and then one it does not', { k: picksRef, other: picksRef }],
      [
        'the second option of two naming the same $ref',
        {
          k: {
            oneOf: [
              { $ref: '#/$defs/Shared', ...pickA },
              { $ref: '#/$defs/Shared', ...pickB, oneOf: [{ type: 'string' }, { type: 'number' }] },
            ],
          },
        },
      ],
    ])("merges none of a member's oneOf options where %s offers a oneOf list", (_label, dependencies) => {
      const rootSchema: RJSFSchema = spell({ $defs: { ...$defs, ...picks }, allOf: [fooOrBarOneOf], dependencies });
      expect(resolveUiSchema(rootSchema, undefined, makeRegistry(rootSchema, definitions))).toEqual({});
    });

    it("merges none of a member's anyOf options where an option a dependencies entry's oneOf picks offers an anyOf", () => {
      const rootSchema: RJSFSchema = spell({
        $defs,
        allOf: [fooOrBar],
        dependencies: { k: { oneOf: [pickA, { ...pickB, anyOf: [{ type: 'string' }] }] } },
      });
      expect(resolveUiSchema(rootSchema, undefined, makeRegistry(rootSchema, definitions))).toEqual({});
    });
  });

  it("merges the field's own options where its allOf loops back to the definition it is", () => {
    const rootSchema: RJSFSchema = { $defs: { ...$defs, Node: { ...fooOrBar, allOf: [{ $ref: '#/$defs/Node' }] } } };
    const result = resolveUiSchema({ $ref: '#/$defs/Node' }, undefined, makeRegistry(rootSchema, definitions));
    expect(result.anyOf).toEqual([{ 'ui:title': 'Foo' }, { 'ui:title': 'Bar' }]);
  });

  it.each<[string, RJSFSchema['$defs'], string]>([
    ['the field is named by an alias of', { Alias: { $ref: '#/$defs/Node' } }, '#/$defs/Alias'],
    [
      'its allOf loops back through an alias to',
      { Node: { ...fooOrBar, allOf: [{ $ref: '#/$defs/Alias' }] }, Alias: { $ref: '#/$defs/Node' } },
      '#/$defs/Node',
    ],
  ])("merges the field's own options where %s the definition it is", (_label, extra, ref) => {
    const rootSchema: RJSFSchema = {
      $defs: { ...$defs, Node: { ...fooOrBar, allOf: [{ $ref: '#/$defs/Node' }] }, ...extra },
    };
    const result = resolveUiSchema({ $ref: ref }, undefined, makeRegistry(rootSchema, definitions));
    expect(result.anyOf).toEqual([{ 'ui:title': 'Foo' }, { 'ui:title': 'Bar' }]);
  });

  it('reads a boolean schema, which a field can be handed, as offering no options', () => {
    // A field's schema can be `true`, which the schema types don't admit
    const schema = true as unknown as RJSFSchema;
    expect(resolveUiSchema(schema, undefined, makeRegistry({}, definitions))).toEqual({});
  });

  it('skips a member whose $ref names nothing', () => {
    const rootSchema: RJSFSchema = { $defs, allOf: [{ $ref: '#/$defs/Missing' }, fooOrBar] };
    const result = resolveUiSchema(rootSchema, undefined, makeRegistry(rootSchema, definitions));
    expect(result.anyOf).toEqual([{ 'ui:title': 'Foo' }, { 'ui:title': 'Bar' }]);
  });

  describe('for a view a member narrowed', () => {
    const refs = (...names: string[]) => names.map((name) => ({ $ref: `#/$defs/${name}` }));
    const field: RJSFSchema = { type: 'string', oneOf: refs('A', 'B', 'C'), allOf: [{ oneOf: refs('C', 'A') }] };
    const schemaUtils = createSchemaUtils(
      { validator: getTestValidator({}) },
      { $defs: { A: { const: 'a' }, B: { const: 'b' }, C: { const: 'c' } }, properties: { field } },
    );
    const view = schemaUtils.retrieveSchema(field);
    const registry = makeRegistry(schemaUtils.getRootSchema(), {
      '#/$defs/A': { 'ui:title': 'A-def' },
      '#/$defs/C': { 'ui:title': 'C-def' },
    });

    it("merges each option's definition into the entry of the option as written", () => {
      const result = resolveUiSchema(view, { oneOf: [{}, {}, { 'ui:description': 'Mine' }] }, registry);
      expect(result.oneOf).toEqual([{ 'ui:title': 'A-def' }, {}, { 'ui:title': 'C-def', 'ui:description': 'Mine' }]);
    });

    it("merges each option's definition into the entry at its own position where the entries are ordered", () => {
      const result = resolveUiSchema(view, { oneOf: [{ 'ui:description': 'Mine' }, {}] }, registry, true);
      expect(result.oneOf).toEqual([{ 'ui:title': 'A-def', 'ui:description': 'Mine' }, { 'ui:title': 'C-def' }]);
    });
  });
});

describe('resolveUiSchema() - an option entry it merged already', () => {
  it('keeps the origin recording the entry the caller wrote where it resolves its own result again', () => {
    const rootSchema: RJSFSchema = { $defs: { A: { const: 'a' }, B: { const: 'b' } } };
    const schema: RJSFSchema = { oneOf: [{ $ref: '#/$defs/A' }, { $ref: '#/$defs/B' }] };
    const reg = makeRegistry(rootSchema, { '#/$defs/A': { 'ui:title': 'A-def' } });
    const given: UiSchema = { 'ui:description': 'Mine' };
    const once = resolveUiSchema(schema, { oneOf: [given] }, reg);
    const twice = resolveUiSchema(schema, once, reg);

    expect(twice.oneOf).toEqual([{ 'ui:title': 'A-def', 'ui:description': 'Mine' }]);
    expect(Reflect.get(twice.oneOf?.[0] ?? {}, UI_DEFINITION_ORIGIN_KEY)).toEqual({
      ref: '#/$defs/A',
      local: given,
      definition: { 'ui:title': 'A-def' },
    });
  });
});

describe('resolveUiSchema() - an option merged from options naming a $ref each (#6033)', () => {
  const string: RJSFSchema = { type: 'string' };
  const $defs: RJSFSchema['$defs'] = {
    A: { properties: { a: string, both: string } },
    X: { properties: { x: string, both: string } },
  };
  const definitions: UiSchemaDefinitions = {
    '#/$defs/A': { a: { 'ui:title': 'uA' }, both: { 'ui:title': 'bothA' } },
    '#/$defs/X': { x: { 'ui:title': 'uX' }, both: { 'ui:title': 'bothX' } },
  };
  const list = { oneOf: [{ $ref: '#/$defs/X' }] };
  const optionOf = (field: RJSFSchema) => {
    const rootSchema: RJSFSchema = { $defs, oneOf: [{ $ref: '#/$defs/A' }], ...field };
    const context = { validator: getTestValidator({}) };
    const view = retrieveSchema(context, rootSchema, rootSchema);
    const option = view.oneOf?.[0] as RJSFSchema;
    return {
      registry: makeRegistry(rootSchema, definitions),
      view,
      option,
      retrieved: retrieveSchema(context, option, rootSchema),
    };
  };

  it("leaves the paths two definitions dispute out of the allOf entry's entry", () => {
    const typed = (type: 'string' | 'number', name: string): RJSFSchema => ({
      properties: { b: { properties: { k: { type }, [name]: string } }, [name]: string, both: { type } },
    });
    const rootSchema: RJSFSchema = {
      $defs: { A: typed('string', 'a'), X: typed('number', 'x') },
      oneOf: [{ $ref: '#/$defs/A' }],
      allOf: [list],
    };
    const context = { validator: getTestValidator({}) };
    const option = retrieveSchema(context, rootSchema, rootSchema).oneOf?.[0] as RJSFSchema;
    const retrieved = retrieveSchema(context, option, rootSchema);
    const entries: UiSchemaDefinitions = {
      '#/$defs/A': { a: { 'ui:title': 'uA' } },
      '#/$defs/X': { x: { 'ui:title': 'uX' }, b: { k: { 'ui:widget': 'updown' }, x: { 'ui:title': 'bX' } } },
    };
    const local = { a: { 'ui:help': 'mine' } };
    expect(resolveUiSchema(retrieved, local, makeRegistry(rootSchema, entries))).toEqual({
      a: { 'ui:title': 'uA', 'ui:help': 'mine' },
      x: { 'ui:title': 'uX' },
      b: { x: { 'ui:title': 'bX' } },
    });
  });

  it("leaves a key two definitions' items dispute out of the allOf entry's entry, as each of its readers merges it", () => {
    const typed = (type: 'string' | 'number', name: string): RJSFSchema => ({
      properties: { l: { type: 'array', items: { type: 'object', properties: { k: { type }, [name]: string } } } },
    });
    const rootSchema: RJSFSchema = {
      $defs: { A: typed('string', 'a'), X: typed('number', 'x') },
      oneOf: [{ $ref: '#/$defs/A' }],
      allOf: [list],
    };
    const context = { validator: getTestValidator({}) };
    const option = retrieveSchema(context, rootSchema, rootSchema).oneOf?.[0] as RJSFSchema;
    const entries: UiSchemaDefinitions = {
      '#/$defs/X': { l: { items: { k: { 'ui:required': true }, x: { 'ui:title': 'X x' } } } },
    };
    const registry = makeRegistry(rootSchema, entries);
    const undisputed = { l: { items: { x: { 'ui:title': 'X x' } } } };
    expect(resolveUiSchema(retrieveSchema(context, option, rootSchema), {}, registry)).toEqual(undisputed);
    expect(mergeOptionDefinitions([definitionRefs(option)], [], registry, [definitionDisputes(option)])).toEqual([
      undisputed,
    ]);
    expect(mergeOptionDefinitions([definitionRefs(option)], [], registry)).toEqual([entries['#/$defs/X']]);
    expect(definitionDisputes(rootSchema)).toEqual([]);
  });

  it("leaves what a merged option's inner options dispute out of the entries merged under their uiSchema", () => {
    const typed = (type: 'string' | 'number', name: string): RJSFSchema => ({
      properties: { k: { type }, [name]: string },
    });
    const rootSchema: RJSFSchema = {
      $defs: {
        C: typed('string', 'c'),
        D: typed('number', 'd'),
        A: { properties: { a: string }, oneOf: [{ $ref: '#/$defs/C' }] },
        X: { properties: { x: string }, oneOf: [{ $ref: '#/$defs/D' }] },
      },
      oneOf: [{ $ref: '#/$defs/A' }],
      allOf: [{ oneOf: [{ $ref: '#/$defs/X' }] }],
    };
    const context = { validator: getTestValidator({}) };
    const [merged] = retrieveSchema(context, rootSchema, rootSchema).oneOf as RJSFSchema[];
    const option = retrieveSchema(context, merged, rootSchema);
    const registry = makeRegistry(rootSchema, {
      '#/$defs/D': { k: { 'ui:widget': 'updown' }, d: { 'ui:title': 'D d' } },
    });
    expect(resolveUiSchema(option, {}, registry).oneOf).toEqual([{ d: { 'ui:title': 'D d' } }]);
  });

  it.each<[string, RJSFSchema, RJSFSchema]>([
    [
      "an inline property's",
      { properties: { p: { properties: { q: { $ref: '#/$defs/Text' } } } } },
      { properties: { p: { properties: { q: { $ref: '#/$defs/Num' } } } } },
    ],
    [
      "a property's own $ref",
      { properties: { p: { $ref: '#/$defs/C' } } },
      { properties: { p: { $ref: '#/$defs/D' } } },
    ],
  ])("leaves a key two definitions dispute below %s out of the allOf entry's entry", (_, own, other) => {
    const rootSchema: RJSFSchema = {
      $defs: {
        Text: { type: 'string' },
        Num: { type: 'number' },
        C: { properties: { q: { type: 'string' } } },
        D: { properties: { q: { type: 'number' } } },
        A: own,
        X: other,
      },
      oneOf: [{ $ref: '#/$defs/A' }],
      allOf: [{ oneOf: [{ $ref: '#/$defs/X' }] }],
    };
    const context = { validator: getTestValidator({}) };
    const option = retrieveSchema(context, rootSchema, rootSchema).oneOf?.[0] as RJSFSchema;
    const entries: UiSchemaDefinitions = { '#/$defs/X': { p: { q: { 'ui:widget': 'updown' } } } };
    expect(resolveUiSchema(retrieveSchema(context, option, rootSchema), {}, makeRegistry(rootSchema, entries))).toEqual(
      {
        p: {},
      },
    );
  });

  it.each<[string, object, object]>([
    ['an object', { k: { 'ui:widget': 'updown' }, x: { 'ui:title': 'X x' } }, { x: { 'ui:title': 'X x' } }],
    ['an array', [{ k: { 'ui:widget': 'updown' }, x: { 'ui:title': 'X x' } }], [{ x: { 'ui:title': 'X x' } }]],
    ['an array shorter than the tuple', [], []],
  ])(
    "leaves a key two definitions dispute at a tuple position out of the allOf entry's items given as %s",
    (_, items, kept) => {
      const typed = (type: 'string' | 'number', name: string): RJSFSchema => ({
        properties: {
          l: { type: 'array', items: [{}, { type: 'object', properties: { k: { type }, [name]: string } }] },
        },
      });
      const rootSchema: RJSFSchema = {
        $defs: { A: typed('string', 'a'), X: typed('number', 'x') },
        oneOf: [{ $ref: '#/$defs/A' }],
        allOf: [list],
      };
      const context = { validator: getTestValidator({}) };
      const option = retrieveSchema(context, rootSchema, rootSchema).oneOf?.[0] as RJSFSchema;
      const position = Array.isArray(items) ? [{}, ...items] : items;
      const registry = makeRegistry(rootSchema, { '#/$defs/X': { l: { items: position } } });
      expect(resolveUiSchema(retrieveSchema(context, option, rootSchema), {}, registry)).toEqual({
        l: { items: Array.isArray(kept) ? [{}, ...kept] : kept },
      });
    },
  );

  it('keeps the entry of the definition a field is named by where the option it shows has a dispute', () => {
    const typed = (type: 'string' | 'number', name: string): RJSFSchema => ({
      properties: { k: { type }, [name]: string },
    });
    const rootSchema: RJSFSchema = {
      $defs: {
        P: { oneOf: [{ $ref: '#/$defs/A' }], allOf: [list] },
        A: typed('string', 'a'),
        X: typed('number', 'x'),
      },
      $ref: '#/$defs/P',
    };
    const context = { validator: getTestValidator({}) };
    const registry = makeRegistry(rootSchema, {
      '#/$defs/P': { a: { 'ui:title': 'P a' } },
      '#/$defs/X': { k: { 'ui:widget': 'updown' }, x: { 'ui:title': 'X x' } },
    });
    const field = resolveUiSchema(rootSchema, undefined, registry);
    const option = retrieveSchema(context, rootSchema, rootSchema).oneOf?.[0] as RJSFSchema;
    expect(resolveUiSchema(retrieveSchema(context, option, rootSchema), field, registry)).toEqual({
      a: { 'ui:title': 'P a' },
      x: { 'ui:title': 'X x' },
    });
  });

  it("merges the entry of an allOf entry's $ref with a conflicting option written inline but where they conflict", () => {
    const rootSchema: RJSFSchema = {
      $defs: { X: { properties: { k: { type: 'number' }, x: string } } },
      oneOf: [{ properties: { k: string, a: string } }],
      allOf: [list],
    };
    const context = { validator: getTestValidator({}) };
    const option = retrieveSchema(context, rootSchema, rootSchema).oneOf?.[0] as RJSFSchema;
    const registry = makeRegistry(rootSchema, {
      '#/$defs/X': { 'ui:title': 'uiX', k: { 'ui:widget': 'updown' }, x: { 'ui:title': 'X x' } },
    });
    expect(definitionRefs(option)).toEqual(['#/$defs/X']);
    expect(resolveUiSchema(retrieveSchema(context, option, rootSchema), undefined, registry)).toEqual({
      'ui:title': 'uiX',
      x: { 'ui:title': 'X x' },
    });
  });

  it.each([true, false])(
    "names both definitions of a property's conflicting $refs, with the options named by $ref: %s",
    (named) => {
      const A: RJSFSchema = { properties: { p: { $ref: '#/$defs/C' } } };
      const X: RJSFSchema = { properties: { p: { $ref: '#/$defs/D' } } };
      const rootSchema: RJSFSchema = {
        $defs: {
          C: { properties: { q: string, c: string } },
          D: { properties: { q: { type: 'number' }, d: string } },
          A,
          X,
        },
        oneOf: [named ? { $ref: '#/$defs/A' } : A],
        allOf: [{ oneOf: [named ? { $ref: '#/$defs/X' } : X] }],
      };
      const context = { validator: getTestValidator({}) };
      const option = retrieveSchema(context, rootSchema, rootSchema).oneOf?.[0] as RJSFSchema;
      const p = retrieveSchema(
        context,
        retrieveSchema(context, option, rootSchema).properties!.p as RJSFSchema,
        rootSchema,
      );
      expect(definitionRefs(p)).toEqual(['#/$defs/C', '#/$defs/D']);
      const registry = makeRegistry(rootSchema, {
        '#/$defs/D': { q: { 'ui:widget': 'updown' }, d: { 'ui:title': 'D d' } },
      });
      expect(resolveUiSchema(p, undefined, registry)).toEqual({ d: { 'ui:title': 'D d' } });
    },
  );

  it.each([
    [true, false],
    [false, true],
  ])(
    "names both definitions of a property's agreeing $refs, with the field's option named by $ref: %s and the entry's: %s",
    (ownNamed, otherNamed) => {
      const A: RJSFSchema = { properties: { p: { $ref: '#/$defs/C' } } };
      const X: RJSFSchema = { properties: { p: { $ref: '#/$defs/D' } } };
      const rootSchema: RJSFSchema = {
        $defs: { C: { properties: { q: string, c: string } }, D: { properties: { q: string, d: string } }, A, X },
        oneOf: [ownNamed ? { $ref: '#/$defs/A' } : A],
        allOf: [{ oneOf: [otherNamed ? { $ref: '#/$defs/X' } : X] }],
      };
      const context = { validator: getTestValidator({}) };
      const option = retrieveSchema(context, rootSchema, rootSchema).oneOf?.[0] as RJSFSchema;
      const p = retrieveSchema(
        context,
        retrieveSchema(context, option, rootSchema).properties!.p as RJSFSchema,
        rootSchema,
      );
      expect(definitionRefs(p)).toEqual(['#/$defs/C', '#/$defs/D']);
    },
  );

  it.each<[string, string]>([
    ['items', 'items'],
    ['prefixItems', 'prefixItems'],
  ])("leaves only the tuple position two definitions dispute out of the allOf entry's %s entries", (keyword, uiKey) => {
    // The merge sees a conflict at a whole position only under `items`
    const typed = (ref: string, last: RJSFSchema): RJSFSchema => ({
      properties: { l: { type: 'array', [keyword]: [string, { $ref: ref }, last] } as RJSFSchema },
    });
    const rootSchema: RJSFSchema = {
      $defs: {
        A: typed('#/$defs/C', string),
        X: typed('#/$defs/D', keyword === 'items' ? { type: 'number' } : string),
        C: { type: 'object', properties: { k: string, c: string } },
        D: { type: 'object', properties: { k: { type: 'number' }, d: string } },
      },
      oneOf: [{ $ref: '#/$defs/A' }],
      allOf: [list],
    };
    const context = { validator: getTestValidator({}) };
    const option = retrieveSchema(context, rootSchema, rootSchema).oneOf?.[0] as RJSFSchema;
    const registry = makeRegistry(rootSchema, {
      '#/$defs/X': {
        l: {
          [uiKey]: [
            { 'ui:title': 'first' },
            { k: { 'ui:widget': 'updown' }, d: { 'ui:title': 'X d' } },
            keyword === 'items' ? { 'ui:widget': 'updown' } : {},
          ],
          additionalItems: { 'ui:title': 'more' },
        },
      },
    });
    expect(resolveUiSchema(retrieveSchema(context, option, rootSchema), {}, registry)).toEqual({
      l: {
        [uiKey]: [{ 'ui:title': 'first' }, { d: { 'ui:title': 'X d' } }, {}],
        additionalItems: { 'ui:title': 'more' },
      },
    });
  });

  it("keeps an allOf entry's items given as a function where two definitions dispute a tuple position", () => {
    const typed = (last: RJSFSchema): RJSFSchema => ({
      properties: { l: { type: 'array', items: [string, last] } as RJSFSchema },
    });
    const rootSchema: RJSFSchema = {
      $defs: { A: typed(string), X: typed({ type: 'number' }) },
      oneOf: [{ $ref: '#/$defs/A' }],
      allOf: [list],
    };
    const context = { validator: getTestValidator({}) };
    const option = retrieveSchema(context, rootSchema, rootSchema).oneOf?.[0] as RJSFSchema;
    const items = () => ({ 'ui:title': 'item' });
    const registry = makeRegistry(rootSchema, { '#/$defs/X': { l: { items } } });
    expect(resolveUiSchema(retrieveSchema(context, option, rootSchema), {}, registry)).toEqual({ l: { items } });
  });

  it.each<[string, RJSFSchema, string]>([
    ["a then's option", { if: true, then: list }, 'bothX'],
    ["the field's option over an allOf entry's", { allOf: [list] }, 'bothA'],
  ])('merges the entry of each, the values of %s winning', (_, field, both) => {
    const { registry, view, option, retrieved } = optionOf(field);
    const merged = { a: { 'ui:title': 'uA' }, x: { 'ui:title': 'uX' }, both: { 'ui:title': both } };
    expect(resolveUiSchema(option, undefined, registry)).toEqual(merged);
    expect(resolveUiSchema(retrieved, undefined, registry)).toEqual(merged);
    expect(resolveUiSchema(view, undefined, registry, true).oneOf).toEqual([merged]);
    expect(mergeOptionDefinitions([definitionRefs(retrieved)], [], registry)).toEqual([merged]);
    expect(resolveUiSchema(option, { both: { 'ui:title': 'mine' } }, registry).both).toEqual({ 'ui:title': 'mine' });
  });

  it('records each definition over the one merged before it', () => {
    const { registry, option } = optionOf({ if: true, then: list });
    const outer: unknown = Reflect.get(resolveUiSchema(option, undefined, registry), UI_DEFINITION_ORIGIN_KEY);
    expect(outer).toMatchObject({ ref: '#/$defs/A', definition: definitions['#/$defs/A'] });
    const { local } = outer as { local: object };
    expect(Reflect.get(local, UI_DEFINITION_ORIGIN_KEY)).toMatchObject({ ref: '#/$defs/X' });
  });

  const pairsOf = (...names: string[]) => ({ anyOf: names.map((name) => ({ $ref: `#/$defs/${name}` })) });
  it.each<[string, RJSFSchema, (string | undefined)[], (string | undefined)[]]>([
    ['a then', { if: true, then: pairsOf('M2', 'N2') }, ['M2', 'N2', 'M2', 'N2'], ['M2', 'N2', 'M2', 'N2']],
    ['an allOf entry', { allOf: [pairsOf('M2', 'N2')] }, ['M', 'M', 'N', 'N'], ['M2', 'N2', 'M2', 'N2']],
    [
      'an allOf entry also holding false',
      { allOf: [pairsOf('M2', 'N2', 'Never')] },
      ['M', 'M', undefined, 'N', 'N'],
      ['M2', 'N2', undefined, 'M2', 'N2'],
    ],
  ])(
    "gives each option built from one of the field's under %s the entries of its own definitions",
    (_, field, titles, seconds) => {
      const names = ['M', 'N', 'M2', 'N2'];
      const rootSchema: RJSFSchema = {
        $defs: { ...Object.fromEntries(names.map((name) => [name, { properties: { [name]: string } }])), Never: false },
        ...pairsOf('M', 'N'),
        ...field,
      };
      const registry = makeRegistry(
        rootSchema,
        Object.fromEntries(names.map((name) => [`#/$defs/${name}`, { 'ui:title': name, [name]: { 'ui:help': name } }])),
      );
      const view = retrieveSchema({ validator: getTestValidator({}) }, rootSchema, rootSchema);
      const uiSchema = resolveUiSchema(view, undefined, registry);
      const entries = renderedOptionsUiSchema(uiSchema, view, rootSchema);
      expect(entries?.map((entry) => entry?.['ui:title'])).toEqual(titles);
      // Each property takes its definition's entry in the options built from that definition alone
      expect(entries?.map((entry) => entry?.N2 ?? entry?.M2)).toEqual(
        seconds.map((name) => name && { 'ui:help': name }),
      );
      expect(renderedOptionsUiSchema(resolveUiSchema(view, uiSchema, registry), view, rootSchema)).toEqual(entries);
    },
  );

  describe('where each holds a list of its own', () => {
    const holding = (...keys: string[]): RJSFSchema => ({
      oneOf: keys.map((key) => ({ properties: { [key]: string } })),
    });
    const lists: RJSFSchema['$defs'] = { A: holding('p', 'q'), X: holding('r', 't') };
    const titled = (title: string): UiSchema => ({ 'ui:title': title });
    const resolved = (entries: UiSchemaDefinitions, local?: UiSchema) => {
      const rootSchema: RJSFSchema = { $defs: lists, oneOf: [{ $ref: '#/$defs/A' }], if: true, then: list };
      const context = { validator: getTestValidator({}) };
      const [option] = retrieveSchema(context, rootSchema, rootSchema).oneOf as RJSFSchema[];
      const view = retrieveSchema(context, option, rootSchema);
      const registry = makeRegistry(rootSchema, entries);
      const uiSchema = resolveUiSchema(view, local, registry);
      // Resolved again, as a field handed the entries does, they stay in the order of the options
      expect(resolveUiSchema(view, uiSchema, registry).oneOf).toEqual(uiSchema.oneOf);
      return renderedOptionsUiSchema(uiSchema, view, rootSchema);
    };
    // X's option comes first in each pair: r and p, r and q, t and p, t and q
    const A = { oneOf: [{ 'ui:title': 'P', 'ui:help': 'p' }, titled('Q')] };
    const X = { oneOf: [titled('R'), titled('T')] };

    it("orders each definition's entries by its own list", () => {
      expect(resolved({ '#/$defs/A': A })).toEqual([A.oneOf[0], A.oneOf[1], A.oneOf[0], A.oneOf[1]]);
      expect(resolved({ '#/$defs/X': X })).toEqual([X.oneOf[0], X.oneOf[0], X.oneOf[1], X.oneOf[1]]);
      expect(resolved({ '#/$defs/A': A, '#/$defs/X': X })).toEqual([
        { 'ui:title': 'R', 'ui:help': 'p' },
        titled('R'),
        { 'ui:title': 'T', 'ui:help': 'p' },
        titled('T'),
      ]);
    });

    it("takes the entries given for the field's option in place of its definition's, and none where there is none", () => {
      const mine = { oneOf: [titled('mine')] };
      expect(resolved({ '#/$defs/A': A }, mine)).toEqual([mine.oneOf[0], undefined, mine.oneOf[0], undefined]);
      expect(resolved({ '#/$defs/X': { oneOf: [{ 'ui:help': 'r' }] } }, mine)).toEqual([
        { 'ui:title': 'mine', 'ui:help': 'r' },
        { 'ui:help': 'r' },
        mine.oneOf[0],
        undefined,
      ]);
    });

    it('titles each pair by the entry of each option it was built from', () => {
      const rootSchema: RJSFSchema = { $defs: lists, oneOf: [{ $ref: '#/$defs/A' }], if: true, then: list };
      const context = { validator: getTestValidator({}) };
      const [option] = retrieveSchema(context, rootSchema, rootSchema).oneOf as RJSFSchema[];
      const view = retrieveSchema(context, option, rootSchema);
      const uiSchema = resolveUiSchema(view, undefined, makeRegistry(rootSchema, { '#/$defs/A': A, '#/$defs/X': X }));
      expect(renderedOptionTitles(uiSchema, view, rootSchema, englishStringTranslator)).toEqual([
        'R, P',
        'R, Q',
        'T, P',
        'T, Q',
      ]);
    });

    it("titles a pair by its options' own ui:definitions entries, read apart from the merged one", () => {
      const ref = (name: string): RJSFSchema => ({ $ref: `#/$defs/${name}` });
      const rootSchema: RJSFSchema = {
        $defs: {
          P: { properties: { p: string } },
          R: { properties: { r: string } },
          A: { oneOf: [ref('P')] },
          X: { oneOf: [ref('R')] },
        },
        oneOf: [ref('A')],
        if: true,
        then: { oneOf: [ref('X')] },
      };
      const context = { validator: getTestValidator({}) };
      const [option] = retrieveSchema(context, rootSchema, rootSchema).oneOf as RJSFSchema[];
      const view = retrieveSchema(context, option, rootSchema);
      const entries = { '#/$defs/P': titled('uiP'), '#/$defs/R': titled('uiR') };
      const uiSchema = resolveUiSchema(view, undefined, makeRegistry(rootSchema, entries));
      expect(renderedOptionTitles(uiSchema, view, rootSchema, englishStringTranslator, entries)).toEqual(['uiR, uiP']);
    });

    it("titles the field's option by its resolved entry where no ui:definitions are given", () => {
      const rootSchema: RJSFSchema = {
        $defs: { A: { title: 'A', properties: { a: string } }, X: { title: 'X', properties: { x: string } } },
        oneOf: [{ $ref: '#/$defs/A' }],
        allOf: [{ oneOf: [{ $ref: '#/$defs/X' }] }],
      };
      const view = retrieveSchema({ validator: getTestValidator({}) }, rootSchema, rootSchema);
      const uiSchema = resolveUiSchema(view, undefined, makeRegistry(rootSchema, { '#/$defs/A': titled('uiA') }));
      expect(renderedOptionTitles(uiSchema, view, rootSchema, englishStringTranslator)).toEqual(['uiA, X']);
    });

    it('leaves the entries by position where a definition declares no list to trace the options to', () => {
      const rootSchema: RJSFSchema = {
        $defs: { A: { allOf: [holding('p', 'q')] }, X: holding('r', 't') },
        oneOf: [{ $ref: '#/$defs/A' }],
        if: true,
        then: list,
      };
      const context = { validator: getTestValidator({}) };
      const [option] = retrieveSchema(context, rootSchema, rootSchema).oneOf as RJSFSchema[];
      const view = retrieveSchema(context, option, rootSchema);
      expect(resolveUiSchema(view, undefined, makeRegistry(rootSchema, { '#/$defs/A': A })).oneOf).toBe(A.oneOf);
    });
  });

  it('leaves a schema its own name where an option merged into it was built from others', () => {
    const { option } = optionOf({ if: true, then: list });
    expect(definitionRefs(option)).toEqual(['#/$defs/X', '#/$defs/A']);
    expect(definitionRefs({ ...option, [RJSF_REF_KEY]: '#/$defs/Field' })).toEqual(['#/$defs/Field']);
    expect(definitionRefs(string)).toEqual([]);
  });
});

describe('mergeOptionDefinitions()', () => {
  const registry = makeRegistry({}, { '#/$defs/Foo': { 'ui:title': 'Foo' }, '#/$defs/Bar': { 'ui:title': 'Bar' } });

  it('merges and records the definition of each option with no record, keeping the entries it is given', () => {
    const given: UiSchema[] = [{ 'ui:description': 'Mine' }];
    const merged = mergeOptionDefinitions(['#/$defs/Foo', null, '#/$defs/Bar'], given, registry);
    expect(merged).toEqual([{ 'ui:title': 'Foo', 'ui:description': 'Mine' }, undefined, { 'ui:title': 'Bar' }]);
    expect(Reflect.get(merged[0], UI_DEFINITION_ORIGIN_KEY)).toEqual({
      ref: '#/$defs/Foo',
      local: given[0],
      definition: { 'ui:title': 'Foo' },
    });
    expect(given).toEqual([{ 'ui:description': 'Mine' }]);
  });

  it('returns the entries it is given where there is nothing to merge', () => {
    const recorded = resolveUiSchema({ $ref: '#/$defs/Foo' }, {}, registry);
    const given: UiSchema[] = [recorded, {}];
    expect(mergeOptionDefinitions(['#/$defs/Foo', '#/$defs/Missing'], given, registry)).toBe(given);
    expect(mergeOptionDefinitions(['#/$defs/Foo'], given, makeRegistry({}, undefined))).toBe(given);
  });

  it.each<[string, UiSchema[] | undefined]>([
    ['built from no entries', undefined],
    ['merged into entries renderedOptionsUiSchema() ordered', [{}, {}, { 'ui:description': 'Mine' }]],
  ])('returns entries %s that renderedOptionsUiSchema() hands back as they stand', (_, written) => {
    const refs = (...names: string[]) => names.map((name) => ({ $ref: `#/$defs/${name}` }));
    const rootSchema: RJSFSchema = {
      $defs: { A: { const: 'a' }, B: { const: 'b' }, C: { const: 'c' } },
      type: 'string',
      oneOf: refs('A', 'B', 'C'),
      allOf: [{ oneOf: refs('C', 'A') }],
    };
    const view = retrieveSchema({ validator: getTestValidator({}) }, rootSchema, rootSchema);
    const reg = makeRegistry(rootSchema, { '#/$defs/A': { 'ui:title': 'A' }, '#/$defs/C': { 'ui:title': 'C' } });
    const ordered = written ? (renderedOptionsUiSchema({ oneOf: written }, view, rootSchema) ?? []) : [];
    const merged = mergeOptionDefinitions(['#/$defs/A', '#/$defs/C'], ordered, reg);

    expect(merged).toEqual([{ 'ui:title': 'A' }, { 'ui:title': 'C', ...written?.[2] }]);
    expect(renderedOptionsUiSchema({ oneOf: merged }, view, rootSchema)).toBe(merged);
  });
});
