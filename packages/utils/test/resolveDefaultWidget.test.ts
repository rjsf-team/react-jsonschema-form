import { createSchemaUtils, getRenderedOptionSchema, resolveDefaultWidget } from '../src/index.ts';
import type { RJSFSchema, Widget } from '../src/index.ts';
import { miniValidator } from './schema/graph/miniValidator.ts';
import getTestValidator from './testUtils/getTestValidator.ts';

const testValidator = getTestValidator({});

describe('resolveDefaultWidget()', () => {
  it('defaults to "text" with no enumOptions when the schema has no enumerable options or registered format', () => {
    const schema: RJSFSchema = { type: 'string' };
    const schemaUtils = createSchemaUtils({ validator: testValidator }, schema);

    expect(resolveDefaultWidget(schema, {}, schemaUtils)).toEqual({
      defaultWidget: 'text',
      enumOptions: undefined,
    });
  });

  it('values a select of constants under a discriminator by their constants, labelled by a selector written as a $ref (#6109)', () => {
    const schema: RJSFSchema = {
      definitions: { A: { const: 'a', title: 'TA' } },
      discriminator: { propertyName: 'k' },
      oneOf: [
        { const: { k: 'a' }, properties: { k: { $ref: '#/definitions/A' } } },
        { const: { k: 'b' }, properties: { k: { const: 'b' } } },
      ],
    };
    const schemaUtils = createSchemaUtils({ validator: testValidator }, schema);

    const { enumOptions } = resolveDefaultWidget(schema, {}, schemaUtils);

    expect(enumOptions?.map(({ label, value }) => [label, value])).toEqual([
      ['TA', { k: 'a' }],
      ['b', { k: 'b' }],
    ]);
  });

  it('defaults to "select" with enumOptions when the schema has enumerable options', () => {
    const schema: RJSFSchema = { type: 'string', enum: ['foo', 'bar'] };
    const schemaUtils = createSchemaUtils({ validator: testValidator }, schema);

    const { defaultWidget, enumOptions } = resolveDefaultWidget(schema, {}, schemaUtils);

    expect(defaultWidget).toEqual('select');
    expect(enumOptions).toEqual([
      { value: 'foo', label: 'foo' },
      { value: 'bar', label: 'bar' },
    ]);
  });

  it('reads constant options written as $refs as the select isSelect() finds in the same retrieved schema', () => {
    const colourSchema: RJSFSchema = {
      type: 'string',
      oneOf: [{ $ref: '#/definitions/red' }, { $ref: '#/definitions/blue' }],
    };
    const rootSchema: RJSFSchema = {
      definitions: { red: { const: 'red', title: 'Red' }, blue: { const: 'blue', title: 'Blue' } },
      type: 'object',
      properties: { colour: colourSchema },
    };
    const schemaUtils = createSchemaUtils({ validator: testValidator }, rootSchema);
    const colour = schemaUtils.retrieveSchema(colourSchema);

    const { defaultWidget, enumOptions } = resolveDefaultWidget(colour, {}, schemaUtils);

    expect(schemaUtils.isSelect(colour)).toBe(true);
    expect(defaultWidget).toEqual('select');
    expect(enumOptions?.map(({ label, value }) => ({ label, value }))).toEqual([
      { label: 'Red', value: 'red' },
      { label: 'Blue', value: 'blue' },
    ]);
  });

  it('uses the schema format as the default widget when a widget is registered for it', () => {
    const schema: RJSFSchema = { type: 'number', format: 'custom-format' };
    const schemaUtils = createSchemaUtils({ validator: testValidator }, schema);
    const registeredWidgets = { 'custom-format': (() => null) as unknown as Widget };

    expect(resolveDefaultWidget(schema, {}, schemaUtils, registeredWidgets)).toEqual({
      defaultWidget: 'custom-format',
      enumOptions: undefined,
    });
  });

  it('ignores the schema format when no widget is registered for it', () => {
    const schema: RJSFSchema = { type: 'number', format: 'custom-format' };
    const schemaUtils = createSchemaUtils({ validator: testValidator }, schema);

    expect(resolveDefaultWidget(schema, {}, schemaUtils)).toEqual({
      defaultWidget: 'text',
      enumOptions: undefined,
    });
  });

  it.each<[RJSFSchema, string]>([
    [{ type: ['null', 'string', 'number'], format: 'email' }, 'email'],
    [{ type: ['number', 'string'], format: 'email' }, 'text'],
    [{ type: ['number', 'string'], format: 'date' }, 'text'],
  ])('uses the format of %j only as a widget of the type it resolves to', (schema, expected) => {
    const schemaUtils = createSchemaUtils({ validator: testValidator }, schema);
    const registeredWidgets = {
      EmailWidget: (() => null) as unknown as Widget,
      DateWidget: (() => null) as unknown as Widget,
    };

    expect(resolveDefaultWidget(schema, {}, schemaUtils, registeredWidgets).defaultWidget).toEqual(expected);
  });

  it('uses a widget registered under the format name whatever type the schema resolves to', () => {
    const schema: RJSFSchema = { type: ['number', 'string'], format: 'email' };
    const schemaUtils = createSchemaUtils({ validator: testValidator }, schema);
    const registeredWidgets = { email: (() => null) as unknown as Widget };

    expect(resolveDefaultWidget(schema, {}, schemaUtils, registeredWidgets).defaultWidget).toEqual('email');
  });

  it('defaults registeredWidgets to {} when omitted', () => {
    const schema: RJSFSchema = { type: 'number', format: 'custom-format' };
    const schemaUtils = createSchemaUtils({ validator: testValidator }, schema);

    expect(resolveDefaultWidget(schema, {}, schemaUtils).defaultWidget).toEqual('text');
  });

  describe('for values only the branches of an if list (#6178)', () => {
    const both: RJSFSchema = { if: { const: 'a' }, then: { enum: ['a'] }, else: { enum: ['x', 'y'] } };
    const partial: RJSFSchema = { if: { maxLength: 5 }, then: { enum: ['small'] } };
    const listing = (k: string): RJSFSchema => ({ oneOf: [{ const: { k }, title: k.toUpperCase() }] });
    const resolved = (schema: RJSFSchema, formData?: unknown, parent?: RJSFSchema) => {
      const root: RJSFSchema = {
        ...schema,
        $defs: { Both: both, Loop: { if: { const: 'a' }, then: { enum: ['a'] }, else: { $ref: '#/$defs/Loop' } } },
      };
      const schemaUtils = createSchemaUtils({ validator: miniValidator() }, root);
      let rendered = schemaUtils.retrieveSchema(parent ? { ...parent, anyOf: [schema] } : schema, formData);
      if (parent) {
        const option = schemaUtils.retrieveSchema(rendered.anyOf?.[0] as RJSFSchema, formData);
        rendered = schemaUtils.retrieveSchema(getRenderedOptionSchema(rendered, option), formData);
      }
      const { defaultWidget, enumOptions } = resolveDefaultWidget(rendered, {}, schemaUtils);
      return [defaultWidget, enumOptions?.map(({ value }): unknown => value)];
    };
    it.each<[string, RJSFSchema]>([
      ['of its own', { type: 'string', ...both }],
      ['in an allOf', { type: 'string', allOf: [both] }],
      ['whose branches are $refs', { type: 'string', ...both, else: { $ref: '#/$defs/Both' } }],
      ['inside another branch', { type: 'string', ...both, else: { ...both, then: { enum: ['x'] } } }],
    ])('is a select whatever the field holds where every branch of an if %s lists them', (_, schema) => {
      expect(resolved(schema)).toEqual(['select', []]);
      expect(resolved(schema, 'a')).toEqual(['select', ['a']]);
    });
    it.each<[string, RJSFSchema | boolean]>([
      ['false', false],
      ['a typed not: {}', { type: 'string', not: {} }],
      ['an anyOf whose options all do', { anyOf: [false, { not: {} }] }],
    ])('reads a branch that rejects every value as listing none, written as %s', (_, rejects) => {
      expect(resolved({ type: 'string', ...both, else: rejects })).toEqual(['select', []]);
    });
    it('reads a branch whose anyOf has an option that takes a value as one that takes any', () => {
      expect(resolved({ type: 'string', ...both, else: { anyOf: [false, { minLength: 9 }] } })).toEqual([
        'text',
        undefined,
      ]);
    });
    it.each<[string, RJSFSchema]>([
      ['is missing', partial],
      ['is true', { ...partial, else: true }],
      ['lists none', { ...partial, else: { minLength: 6 } }],
      ['holds an if with one that lists none', { ...partial, else: partial }],
      ['is missing beside one whose own if lists them in both', { if: { maxLength: 5 }, then: both }],
      ['holds a $ref back to it', { $ref: '#/$defs/Loop' }],
      ['is a $ref to nothing', { ...both, if: { const: 'q' }, then: { $ref: '#/$defs/Missing' }, else: {} }],
    ])('is a text input whatever the field holds where a branch %s', (_, schema) => {
      expect(resolved({ type: 'string', ...schema })).toEqual(['text', undefined]);
      expect(resolved({ type: 'string', ...schema }, 'small')).toEqual(['text', undefined]);
    });
    it('is a select of the objects or arrays the branch the data takes lists, which no text input holds', () => {
      const schema: RJSFSchema = { type: ['object', 'string'], if: { type: 'object' }, then: listing('a') };
      expect(resolved(schema, { k: 'a' })).toEqual(['select', [{ k: 'a' }]]);
      expect(resolved(schema, 'a')).toEqual(['text', undefined]);
    });
    it.each<[string, RJSFSchema['type']]>([
      ['an object', ['string', 'object']],
      ['an array', ['string', 'array']],
      ['a number', ['string', 'number']],
    ])(
      'keeps the widget of a format on a type list with %s while it holds a value its branch lists (#6213)',
      (_, type) => {
        const schema: RJSFSchema = {
          type,
          format: 'date',
          if: { const: '2020-01-01' },
          then: { enum: ['2020-01-01'] },
        };
        const schemaUtils = createSchemaUtils({ validator: miniValidator() }, schema);
        const registeredWidgets = { DateWidget: (() => null) as unknown as Widget };
        for (const value of ['2020-01-02', '2020-01-01']) {
          const retrieved = schemaUtils.retrieveSchema(schema, value);
          expect(resolveDefaultWidget(retrieved, {}, schemaUtils, registeredWidgets).defaultWidget).toBe('date');
        }
      },
    );
    it('is a select of the values the data’s branch lists for a field left with no type', () => {
      expect(resolved({ ...both, then: {} }, 'x')).toEqual(['select', ['x', 'y']]);
      expect(resolved({ ...both, then: {}, else: { type: 'string', enum: ['x'] } }, 'x')).toEqual(['text', undefined]);
    });
    it('is a select of the values an if that is always true lists beside one that lists none', () => {
      const always: RJSFSchema = { if: true, then: { enum: ['a', 'b'] } };
      const schema: RJSFSchema = { type: 'string', allOf: [always, { if: { const: 'a' }, then: { title: 'A' } }] };
      expect(resolved(schema)).toEqual(['select', ['a', 'b']]);
      expect(resolved(schema, 'a')).toEqual(['select', ['a', 'b']]);
    });
    it('is a select of any value the branch the data takes lists for a type no text input holds', () => {
      const schema: RJSFSchema = { type: ['object', 'null'], if: { type: 'object' }, else: { enum: [null] } };
      expect(resolved(schema, null)).toEqual(['select', [null]]);
    });
    it('reads the branches of an option rendered with its parent’s type, and those of the parent', () => {
      const parent: RJSFSchema = { type: 'string' };
      expect(resolved(both, undefined, parent)).toEqual(['select', []]);
      expect(resolved(both, 'x', parent)).toEqual(['select', ['x', 'y']]);
      expect(resolved(partial, 'small', parent)).toEqual(['text', undefined]);
      expect(resolved({ minLength: 1 }, 'x', { ...parent, ...both })).toEqual(['select', ['x', 'y']]);
      expect(resolved({ minLength: 1 }, 'small', { ...parent, ...partial })).toEqual(['text', undefined]);
    });
    it('reads an option nested in another, whose parent is itself rendered with its parent’s type', () => {
      const root: RJSFSchema = { type: 'string', anyOf: [{ anyOf: [both] }] };
      const schemaUtils = createSchemaUtils({ validator: miniValidator() }, root);
      const render = (parent: RJSFSchema) =>
        schemaUtils.retrieveSchema(
          getRenderedOptionSchema(parent, schemaUtils.retrieveSchema(parent.anyOf?.[0] as RJSFSchema)),
        );
      const rendered = render(render(schemaUtils.retrieveSchema(root)));
      expect(resolveDefaultWidget(rendered, {}, schemaUtils).defaultWidget).toBe('select');
    });
    it('reads the branches of a parent two options above', () => {
      const root: RJSFSchema = { type: 'string', ...both, anyOf: [{ anyOf: [{ minLength: 1 }] }] };
      const schemaUtils = createSchemaUtils({ validator: miniValidator() }, root);
      const render = (parent: RJSFSchema) =>
        schemaUtils.retrieveSchema(
          getRenderedOptionSchema(parent, schemaUtils.retrieveSchema(parent.anyOf?.[0] as RJSFSchema)),
        );
      const rendered = render(render(schemaUtils.retrieveSchema(root)));
      expect(resolveDefaultWidget(rendered, {}, schemaUtils).defaultWidget).toBe('select');
    });
    it('reads no anyOf or oneOf of constants in a parent’s branch, which its option is rendered without', () => {
      const constants: RJSFSchema = { ...both, then: { oneOf: [{ const: 'a' }] } };
      expect(resolved(constants)).toEqual(['select', ['x', 'y']]);
      expect(resolved({ minLength: 1 }, undefined, { type: 'string', ...constants })).toEqual(['text', undefined]);
    });
    it('reads no oneOf of constants in a branch beside an anyOf that is not constants, which hides it', () => {
      const schema: RJSFSchema = {
        type: 'string',
        ...both,
        else: { oneOf: [{ const: 'x' }] },
        anyOf: [{ minLength: 1 }],
      };
      expect(resolved(schema)).toEqual(['text', undefined]);
      expect(resolved({ ...schema, else: both.else })).toEqual(['select', []]);
    });
    it('tells an option that lists its own values from one a branch gives the same list for the value held', () => {
      const parent: RJSFSchema = { type: 'string' };
      expect(resolved(partial, 'small', parent)).toEqual(['text', undefined]);
      expect(resolved({ enum: ['small'] }, 'small', parent)).toEqual(['select', ['small']]);
    });
  });
});
