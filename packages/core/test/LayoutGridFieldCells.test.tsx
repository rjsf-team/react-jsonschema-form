import { ADDITIONAL_PROPERTY_FLAG, toFieldPath } from '@rjsf/utils';
import type { FieldProps, FieldTemplateProps, GenericObjectType, RJSFSchema, UiSchema, WidgetProps } from '@rjsf/utils';
import { act, cleanup, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';

import FieldTemplate from '../src/components/templates/FieldTemplate/index.ts';
import RadioWidget from '../src/components/widgets/RadioWidget.tsx';
import { SIMPLE_ONEOF, SIMPLE_ONEOF_SCHEMAS, withTypelessSelector } from './testData/layoutData.ts';
import {
  createFormComponent,
  createFormRef,
  elementOf,
  getSelectedOptionValue,
  handleOf,
  setupConsoleWarnSuppression,
  submitForm,
} from './testUtils.tsx';

const user = userEvent.setup();

const schema: RJSFSchema = {
  type: 'object',
  properties: {
    note: { type: 'string', title: 'Note' },
    pick: SIMPLE_ONEOF,
  },
};

const UNION_ENTRY: RJSFSchema = { anyOf: [{ type: 'string' }, { type: 'number' }] };

function schemaWithPick(pick: RJSFSchema): RJSFSchema {
  return { ...schema, properties: { ...schema.properties, pick } };
}

const refSchema: RJSFSchema = {
  ...schema,
  definitions: { Pick: SIMPLE_ONEOF },
  properties: { pick: { $ref: '#/definitions/Pick' } },
};

function refGridUiSchema(definition: UiSchema): UiSchema {
  return {
    'ui:definitions': { '#/definitions/Pick': definition },
    'ui:field': 'LayoutGridField',
    'ui:layoutGrid': { 'ui:row': [{ 'ui:col': ['pick'] }] },
  };
}

function CustomField(_props: FieldProps) {
  return <div data-testid='custom-field' />;
}

function gridUiSchema(cellUiSchemas: UiSchema = {}): UiSchema {
  return {
    'ui:field': 'LayoutGridField',
    'ui:layoutGrid': { 'ui:row': [{ 'ui:col': ['note', 'pick'] }] },
    ...cellUiSchemas,
  };
}

function extraUiSchema(cell: UiSchema = {}): UiSchema {
  return {
    'ui:field': 'LayoutGridField',
    'ui:layoutGrid': { 'ui:row': [{ 'ui:col': ['extra'] }] },
    extra: cell,
  };
}

/** Renders the grid with a `FieldTemplate` that records the props each field's template is handed, by the field's id */
function renderGrid(uiSchema: UiSchema, formSchema: RJSFSchema = schema) {
  const templateProps = new Map<string, FieldTemplateProps>();
  function RecordingFieldTemplate(props: FieldTemplateProps) {
    templateProps.set(props.id, props);
    return <FieldTemplate {...props} />;
  }
  const result = createFormComponent({
    schema: formSchema,
    uiSchema,
    templates: { FieldTemplate: RecordingFieldTemplate },
  });
  return { ...result, templateProps };
}

/** A `RadioWidget` that records the props it is handed, with the props of its last render */
function recordRadioWidget() {
  const recordWidgetProps = vi.fn<(props: WidgetProps) => void>();
  function RecordingRadioWidget(props: WidgetProps) {
    recordWidgetProps(props);
    return <RadioWidget {...props} />;
  }
  return { widgets: { RadioWidget: RecordingRadioWidget }, lastWidgetProps: () => recordWidgetProps.mock.lastCall![0] };
}

describe('a cell of a layout grid', () => {
  it('is labelled by its property name, not its dotted path, when the grid names it inside an object', () => {
    const { templateProps } = renderGrid(
      { 'ui:field': 'LayoutGridField', 'ui:layoutGrid': { 'ui:row': [{ 'ui:col': ['person.note'] }] } },
      { type: 'object', properties: { person: { type: 'object', properties: { note: { type: 'string' } } } } },
    );

    expect(templateProps.get('root_person_note')?.label).toBe('note');
  });

  it('is labelled by its array and indexes when the grid names an array item, as ArrayField names the item', () => {
    const { templateProps } = renderGrid(
      { 'ui:field': 'LayoutGridField', 'ui:layoutGrid': { 'ui:row': [{ 'ui:col': ['list.0', 'matrix.0.1'] }] } },
      {
        type: 'object',
        properties: {
          list: { type: 'array', items: { type: 'string' } },
          matrix: { type: 'array', items: { type: 'array', items: { type: 'string' } } },
        },
      },
    );

    expect(templateProps.get('root_list_0')?.label).toBe('list-0');
    expect(templateProps.get('root_matrix_0_1')?.label).toBe('matrix-0-1');
  });

  it('is labelled by its array and index when the grid over an array names an item by its index alone', () => {
    const { templateProps } = renderGrid(
      { things: { 'ui:field': 'LayoutGridField', 'ui:layoutGrid': { 'ui:row': [{ 'ui:col': ['0'] }] } } },
      { type: 'object', properties: { things: { type: 'array', items: { type: 'string' } } } },
    );

    expect(templateProps.get('root_things_0')?.label).toBe('things-0');
  });

  it("is labelled by its property name when the grid names an object's numeric key, not as an array item", () => {
    const { templateProps } = renderGrid(
      { 'ui:field': 'LayoutGridField', 'ui:layoutGrid': { 'ui:row': [{ 'ui:col': ['codes.0'] }] } },
      { type: 'object', properties: { codes: { type: 'object', properties: { 0: { type: 'string' } } } } },
    );

    expect(templateProps.get('root_codes_0')?.label).toBe('0');
  });

  it('hands a field the cell names its property name as name and its full path as fieldPath', () => {
    const fieldProps = vi.fn<(props: FieldProps) => void>();
    function NamedField(props: FieldProps) {
      fieldProps(props);
      return null;
    }
    createFormComponent({
      schema: { type: 'object', properties: { person: { type: 'object', properties: { pick: { type: 'string' } } } } },
      uiSchema: {
        'ui:field': 'LayoutGridField',
        'ui:layoutGrid': { 'ui:row': [{ 'ui:col': ['person.pick'] }] },
        person: { pick: { 'ui:field': 'NamedField' } },
      },
      fields: { NamedField },
    });

    expect(fieldProps).toHaveBeenLastCalledWith(expect.objectContaining({ name: 'pick', fieldPath: 'person.pick' }));
  });

  it.each<[string, RJSFSchema]>([
    ['false', { allOf: [false] }],
    ['a $ref to false', { allOf: [{ $ref: '#/$defs/Never' }] }],
  ])('renders nothing for an untyped property with an allOf entry that is %s (#6085)', (_, gone) => {
    const { node } = renderGrid(
      { 'ui:field': 'LayoutGridField', 'ui:layoutGrid': { 'ui:row': [{ 'ui:col': ['gone', 'note'] }] } },
      { $defs: { Never: false }, type: 'object', properties: { gone, note: { type: 'string' } } },
    );

    expect(node).not.toHaveTextContent('Unsupported field schema');
    expect(node.querySelector('#root_gone')).toBeNull();
    expect(node.querySelector('#root_note')).not.toBeNull();
  });

  const grid = (...cells: (string | { name: string; render: typeof Placeholder })[]) => ({
    'ui:field': 'LayoutGridField',
    'ui:layoutGrid': { 'ui:row': [{ 'ui:col': cells }] },
  });
  function Placeholder() {
    return <span data-testid='placeholder' />;
  }

  it.each<[string, RJSFSchema | boolean]>([
    ['false', false],
    ['a $ref to false', { $ref: '#/$defs/Never' }],
    ['an allOf entry that is false', { allOf: [false] }],
    ['an allOf entry that is a $ref to false', { allOf: [{ $ref: '#/$defs/Never' }] }],
  ])(
    'renders nothing for a property with a ui:field or under the fallback UI that allows no value: %s (#6085)',
    (_, gone) => {
      const gridSchema: RJSFSchema = {
        $defs: { Never: false },
        type: 'object',
        properties: { gone, note: { type: 'string' } },
      };
      createFormComponent({
        schema: gridSchema,
        uiSchema: { ...grid('gone', 'note'), gone: { 'ui:field': CustomField } },
      });
      expect(screen.queryByTestId('custom-field')).toBeNull();
      cleanup();

      const { node } = createFormComponent({
        schema: gridSchema,
        uiSchema: grid('gone', 'note'),
        useFallbackUiForUnsupportedType: true,
      });
      expect(node.querySelector('#root_gone__internalTypeSelector')).toBeNull();
      expect(node.querySelector('#root_note')).not.toBeNull();
    },
  );

  it.each<[string, RJSFSchema, string, unknown]>([
    ['a property that is false', { type: 'object', properties: { x: false } }, 'x', {}],
    [
      'a property an else makes false',
      {
        type: 'object',
        properties: { m: { type: 'string' } },
        if: { properties: { m: { const: 'on' } }, required: ['m'] },
        else: { properties: { x: false } },
      },
      'x',
      {},
    ],
    [
      'a select of untyped constants that is not: {}',
      { type: 'object', properties: { x: { oneOf: [{ const: 'a' }, { const: 'b' }], not: {} } } },
      'x',
      {},
    ],
  ])('falls back to its render where its field would render nothing: %s (#6085)', (_, schema, name, formData) => {
    createFormComponent({ schema, uiSchema: grid({ name, render: Placeholder }), formData });

    expect(screen.getByTestId('placeholder')).toBeInTheDocument();
  });

  it.each<[string, RJSFSchema, string, unknown, string]>([
    [
      'an item whose items is false',
      { type: 'object', properties: { l: { type: 'array', items: false } } },
      'l.0',
      { l: ['a'] },
      '.rjsf-unsupported-field',
    ],
    [
      'an item past a tuple whose additionalItems has an allOf entry that is false',
      {
        type: 'object',
        properties: { l: { type: 'array', items: [{ type: 'string' }], additionalItems: { allOf: [false] } } },
      },
      'l.1',
      { l: ['a', 'b'] },
      '.rjsf-unsupported-field',
    ],
    [
      'a typed item that is not: {}',
      { type: 'object', properties: { l: { type: 'array', items: { type: 'string', not: {} } } } },
      'l.0',
      { l: ['a'] },
      'input#root_l_0',
    ],
    [
      'a typed item with an allOf entry that is false',
      { type: 'object', properties: { l: { type: 'array', items: { type: 'string', allOf: [false] } } } },
      'l.0',
      { l: ['a'] },
      'input#root_l_0',
    ],
  ])(
    'renders the field of a cell naming an array item that allows no value, as its list does: %s (#6167)',
    (_, schema, name, formData, selector) => {
      const { node } = createFormComponent({ schema, uiSchema: grid({ name, render: Placeholder }), formData });

      expect(screen.queryByTestId('placeholder')).toBeNull();
      expect(node.querySelector(selector)).not.toBeNull();
    },
  );

  describe.each<[string, RJSFSchema | false]>([
    ['false', false],
    ['a $ref to false', { $ref: '#/$defs/Never' }],
    ['not: {}', { not: {} }],
    ['not: true', { not: true }],
    ['an allOf entry that is false', { allOf: [false] }],
  ])('a cell naming an item whose schema is %s that the data does not hold (#6167)', (_, never) => {
    it.each<[string, RJSFSchema, string, unknown]>([
      ['with no array', { type: 'array', items: never }, 'l.0', {}],
      ['past the end of the list', { type: 'array', items: never }, 'l.1', { l: ['a'] }],
      [
        'past the end of a tuple',
        { type: 'array', items: [{ type: 'string' }], additionalItems: never },
        'l.1',
        { l: ['a'] },
      ],
    ])('falls back to its render, as its list renders no row there: %s', (_name, list, name, formData) => {
      const schema: RJSFSchema = { $defs: { Never: false }, type: 'object', properties: { l: list } };
      const { node } = createFormComponent({ schema, uiSchema: grid({ name, render: Placeholder }), formData });

      expect(screen.getByTestId('placeholder')).toBeInTheDocument();
      expect(node.querySelector('.rjsf-unsupported-field')).toBeNull();
    });
  });

  it.each<[string, RJSFSchema, unknown, string]>([
    [
      'an untyped property whose value its if lets through to a typed then',
      {
        type: 'object',
        properties: { x: { if: { const: 'b' }, then: { type: 'string' }, else: false } },
      },
      { x: 'b' },
      'input#root_x',
    ],
    [
      'a typed object whose else is false',
      {
        type: 'object',
        properties: {
          x: {
            type: 'object',
            properties: { y: { type: 'string' } },
            if: { required: ['y'] },
            else: false,
          },
        },
      },
      { x: {} },
      'input#root_x_y',
    ],
    [
      'an untyped object whose else is false',
      {
        type: 'object',
        properties: { x: { properties: { y: { type: 'string' } }, if: { required: ['y'] }, else: false } },
      },
      { x: {} },
      'input#root_x_y',
    ],
    [
      'an untyped property whose then gives it a type and an else that is false',
      {
        type: 'object',
        properties: {
          x: {
            if: { required: ['kind'] },
            then: {
              type: 'object',
              properties: { kind: { type: 'string' }, y: { type: 'string' } },
              if: { required: ['y'] },
              else: false,
            },
            else: false,
          },
        },
      },
      { x: { kind: 'a' } },
      'input#root_x_y',
    ],
    [
      'an untyped property with oneOf options whose else is false',
      {
        type: 'object',
        properties: {
          x: {
            oneOf: [
              { title: 'A', type: 'object', properties: { y: { type: 'string' } } },
              { title: 'B', type: 'object', properties: { z: { type: 'string' } } },
            ],
            if: { required: ['y'] },
            else: false,
          },
        },
      },
      { x: {} },
      'select#root_x__oneof_select',
    ],
  ])('renders the field of a cell whose value is valid: %s (#6085)', (_, schema, formData, selector) => {
    const { node } = createFormComponent({ schema, uiSchema: grid({ name: 'x', render: Placeholder }), formData });

    expect(screen.queryByTestId('placeholder')).toBeNull();
    expect(node.querySelector(selector)).not.toBeNull();
  });

  it('keeps the ui:field of an untyped property its value makes valid (#6085)', () => {
    createFormComponent({
      schema: { type: 'object', properties: { x: { if: { const: 'b' }, then: { type: 'string' }, else: false } } },
      uiSchema: { ...grid('x'), x: { 'ui:field': CustomField } },
      formData: { x: 'b' },
    });

    expect(screen.getByTestId('custom-field')).toBeInTheDocument();
  });

  it("keeps the ui:field of a property the grid's object makes false for the property's own value (#6085)", () => {
    const { node } = createFormComponent({
      schema: {
        type: 'object',
        properties: { x: { type: 'string' } },
        if: { properties: { x: { const: 'b' } }, required: ['x'] },
        then: { properties: { x: false } },
      },
      uiSchema: { ...grid('x'), x: { 'ui:field': CustomField } },
      formData: { x: 'b' },
    });

    expect(screen.getByTestId('custom-field')).toBeInTheDocument();
    expect(node).not.toHaveTextContent('Unsupported field schema');
  });
  it("keeps the input of a typed property the user's own value makes false, for the user to change it back (#6167)", async () => {
    const { node } = createFormComponent({
      schema: {
        type: 'object',
        properties: { x: { type: 'string' } },
        if: { properties: { x: { const: 'b' } }, required: ['x'] },
        then: { properties: { x: false } },
      },
      uiSchema: grid({ name: 'x', render: Placeholder }),
    });

    await user.type(elementOf(node, 'input#root_x'), 'b');

    expect(elementOf(node, 'input#root_x', HTMLInputElement)).toHaveValue('b');
    expect(screen.queryByTestId('placeholder')).toBeNull();
  });
});

// A discriminated cell renders the selector alone, through `SchemaField` like every other cell, so its template is
// handed whatever `SchemaField` hands any field (#5419)
describe('a discriminated cell of a layout grid', () => {
  it('hands its FieldTemplate every prop a plain cell is handed', () => {
    const { templateProps } = renderGrid(gridUiSchema());

    const plainCell = templateProps.get('root_note');
    const discriminatedCell = templateProps.get('root_pick');
    expect(plainCell).toBeDefined();
    expect(discriminatedCell).toBeDefined();
    expect(Object.keys(discriminatedCell!).sort()).toEqual(Object.keys(plainCell!).sort());
  });

  // A `for` can't name a radio group's wrapper, so the theme's `RadioWidget` declaration has the label name it through
  // `aria-labelledby`, which the plan only knows to do from the widget the selector renders
  it.each([
    ['an object', SIMPLE_ONEOF],
    ['a schema with no type', { ...SIMPLE_ONEOF, type: undefined }],
  ])("names its radio group by the template's label, for %s", (_, pick) => {
    const { node } = renderGrid(gridUiSchema(), schemaWithPick(pick));

    expect(screen.getByRole('radiogroup')).toHaveAttribute('aria-labelledby', 'root_pick__label');
    expect(node.querySelector('label[for="root_pick"]')).toBeNull();
  });

  // An empty oneOf offers no choice, so the cell renders the object it is, enabled, rather than a selector (#5365)
  it('renders a union with no options as its object, with no selector', () => {
    const { node, templateProps } = renderGrid(gridUiSchema(), schemaWithPick({ ...SIMPLE_ONEOF, oneOf: [] }));

    expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument();
    expect(node.querySelector('fieldset#root_pick')).toBeInTheDocument();
    expect(templateProps.get('root_pick')?.disabled).toBe(false);
  });

  // The selector takes its options' type, which needs no option selected, so the widget never depends on the data
  it.each([
    ['options that declare theirs', SIMPLE_ONEOF_SCHEMAS],
    ['options that only imply theirs', SIMPLE_ONEOF_SCHEMAS.map(({ type: _type, ...option }) => option)],
  ])('renders a radio group for a selector property with no type, when no option is selected, in %s', (_, oneOf) => {
    createFormComponent({
      schema: schemaWithPick({ ...SIMPLE_ONEOF, oneOf: withTypelessSelector(oneOf) }),
      uiSchema: gridUiSchema(),
      initialFormData: { pick: { answer: 'matches no option' } },
    });

    expect(screen.getByRole('radiogroup')).toHaveAttribute('aria-labelledby', 'root_pick__label');
    screen.getAllByRole('radio').forEach((radio) => expect(radio).not.toBeChecked());
  });

  // `getWidget()` maps an alias only through a type, which a selector property with none takes from the first option,
  // or else from the object every discriminated option is
  it.each([
    ['options that declare theirs', SIMPLE_ONEOF_SCHEMAS],
    ['options that only imply theirs', SIMPLE_ONEOF_SCHEMAS.map(({ type: _type, ...option }) => option)],
  ])('renders the select it names by alias, for a selector property with no type, in %s', (_, oneOf) => {
    createFormComponent({
      schema: schemaWithPick({ ...SIMPLE_ONEOF, oneOf: withTypelessSelector(oneOf) }),
      uiSchema: gridUiSchema({ pick: { 'ui:widget': 'select' } }),
      initialFormData: { pick: { answer: 'matches no option' } },
    });

    expect(screen.getByRole('combobox')).toBeInTheDocument();
  });

  // An option hands its properties out as written, so the selector is typed by the schema its `$ref` names, which
  // `getWidget()` maps the alias through
  it.each<[string, string, RJSFSchema, string]>([
    ['text', 'a string', { type: 'string', const: '1' }, 'textbox'],
    ['updown', 'an integer', { type: 'integer', const: 1 }, 'spinbutton'],
  ])('renders the %s widget it names for a selector property written as a $ref to %s', (widget, _, answer, role) => {
    createFormComponent({
      schema: {
        ...schemaWithPick({
          ...SIMPLE_ONEOF,
          oneOf: [{ type: 'object', properties: { answer: { $ref: '#/definitions/Answer' } } }],
        }),
        definitions: { Answer: answer },
      },
      uiSchema: gridUiSchema({ pick: { 'ui:widget': widget } }),
    });

    expect(screen.getByRole(role, { name: 'Simple' })).toBeInTheDocument();
  });

  // A boolean option holds no selector property to type the selector by, so the selector is typed by the first option
  // that isn't one
  it('renders a radio group for a union whose first option is a boolean schema', () => {
    renderGrid(gridUiSchema(), schemaWithPick({ ...SIMPLE_ONEOF, oneOf: [false, ...SIMPLE_ONEOF_SCHEMAS] }));

    expect(screen.getByRole('radiogroup')).toHaveAttribute('aria-labelledby', 'root_pick__label');
  });

  it('renders the text widget it names for a union whose first option is a boolean schema', () => {
    renderGrid(
      gridUiSchema({ pick: { 'ui:widget': 'text' } }),
      schemaWithPick({ ...SIMPLE_ONEOF, oneOf: [false, ...SIMPLE_ONEOF_SCHEMAS] }),
    );

    expect(screen.getByRole('textbox', { name: 'Simple' })).toBeInTheDocument();
  });

  it('renders a widget registered under the radio alias as its default selector', () => {
    function AliasRadio(_props: WidgetProps) {
      return <div data-testid='alias-radio' />;
    }
    createFormComponent({ schema, uiSchema: gridUiSchema(), widgets: { radio: AliasRadio } });

    expect(screen.getByTestId('alias-radio')).toBeInTheDocument();
  });

  it.each([
    [
      'the options, over a ui:fieldReplacesAnyOrOneOf of false',
      { 'ui:options': {}, 'ui:fieldReplacesAnyOrOneOf': false },
    ],
    ['a ui:field', { 'ui:field': CustomField }],
  ])('renders its selector in place of %s of its own', (_, pickUiSchema) => {
    renderGrid(gridUiSchema({ pick: pickUiSchema }));

    expect(screen.queryByTestId('custom-field')).not.toBeInTheDocument();
    expect(screen.getByRole('radiogroup')).toBeInTheDocument();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  });

  it('is labelled by its property name when it has no title, as a plain cell is', () => {
    const { templateProps } = renderGrid(gridUiSchema(), {
      ...schema,
      properties: { note: { type: 'string' }, pick: { ...SIMPLE_ONEOF, title: undefined } },
    });

    expect(templateProps.get('root_note')?.label).toBe('note');
    expect(templateProps.get('root_pick')?.label).toBe('pick');
    expect(screen.getByRole('radiogroup')).toHaveAccessibleName('pick');
  });

  it("is labelled by its property name in an array item when it has no title, as a plain cell is, not by the item's", () => {
    const { templateProps } = renderGrid(
      { things: { items: gridUiSchema() } },
      {
        type: 'object',
        properties: {
          things: {
            type: 'array',
            title: 'Things',
            minItems: 1,
            items: { ...schema, properties: { note: { type: 'string' }, pick: { ...SIMPLE_ONEOF, title: undefined } } },
          },
        },
      },
    );

    expect(templateProps.get('root_things_0_note')?.label).toBe('note');
    expect(templateProps.get('root_things_0_pick')?.label).toBe('pick');
    expect(screen.getByRole('radiogroup')).toHaveAccessibleName('pick');
  });

  it('is labelled by its property name, not its dotted path, when the grid names it inside an object', () => {
    const { templateProps } = renderGrid(
      { 'ui:field': 'LayoutGridField', 'ui:layoutGrid': { 'ui:row': [{ 'ui:col': ['person.pick'] }] } },
      {
        type: 'object',
        properties: { person: { type: 'object', properties: { pick: { ...SIMPLE_ONEOF, title: undefined } } } },
      },
    );

    expect(templateProps.get('root_person_pick')?.label).toBe('pick');
    expect(screen.getByRole('radiogroup')).toHaveAccessibleName('pick');
  });

  it('is labelled by its array and index when the grid names an array item, as ArrayField names the item', () => {
    const { templateProps } = renderGrid(
      { 'ui:field': 'LayoutGridField', 'ui:layoutGrid': { 'ui:row': [{ 'ui:col': ['person.picks.0'] }] } },
      {
        type: 'object',
        properties: {
          person: {
            type: 'object',
            properties: { picks: { type: 'array', items: { ...SIMPLE_ONEOF, title: undefined } } },
          },
        },
      },
    );

    expect(templateProps.get('root_person_picks_0')?.label).toBe('picks-0');
  });

  it("keeps its title, as a plain cell does, once the key of the additionalProperties entry it's in is renamed", async () => {
    const { templateProps } = renderGrid(
      { additionalProperties: gridUiSchema() },
      { type: 'object', additionalProperties: schema },
    );
    await user.click(screen.getByRole('button', { name: 'Add Item' }));

    const keyInput = screen.getByDisplayValue('newKey');
    await user.clear(keyInput);
    await user.type(keyInput, 'renamed');
    await user.tab();

    expect(templateProps.get('root_renamed_note')?.label).toBe('Note');
    expect(templateProps.get('root_renamed_pick')?.label).toBe('Simple');
  });

  it("hands neither its template nor a plain cell's the key editing of the additionalProperties entry they're in", () => {
    const { templateProps } = renderGrid(
      { additionalProperties: gridUiSchema() },
      {
        type: 'object',
        propertyNames: { enum: ['first', 'second'] },
        additionalProperties: schema,
        default: { first: {} },
      },
    );

    const entry = templateProps.get('root_first');
    expect(entry?.onKeyRename).toBeDefined();
    expect(entry?.propertyNamesEnum).toBeDefined();
    ['root_first_note', 'root_first_pick'].forEach((id) => {
      const cell = templateProps.get(id);
      expect(cell).toBeDefined();
      expect(cell?.onKeyRename).toBeUndefined();
      expect(cell?.onKeyRenameBlur).toBeUndefined();
      expect(cell?.onRemoveProperty).toBeUndefined();
      expect(cell?.propertyNamesEnum).toBeUndefined();
    });
  });

  it('draws no key input or remove button for a cell the layout names by an additionalProperties key', () => {
    const { templateProps } = renderGrid(
      { 'ui:field': 'LayoutGridField', 'ui:layoutGrid': { 'ui:row': [{ 'ui:col': ['extra'] }] } },
      { type: 'object', additionalProperties: { type: 'string', title: 'Extra' }, default: { extra: 'x' } },
    );

    expect(ADDITIONAL_PROPERTY_FLAG in templateProps.get('root_extra')!.schema).toBe(false);
    expect(screen.getByRole('textbox', { name: 'Extra' })).toHaveValue('x');
    expect(screen.queryByRole('textbox', { name: /Key/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remove' })).not.toBeInTheDocument();
  });

  it.each<[string, RJSFSchema, UiSchema, unknown]>([
    ['an anyOf', { title: 'Extra', ...UNION_ENTRY }, {}, 'x'],
    ['a discriminated oneOf', { ...SIMPLE_ONEOF, title: 'Extra' }, { 'ui:widget': 'select' }, { answer: '2' }],
  ])('labels a cell of %s by its title and draws no key input or remove button', (_title, entry, cell, held) => {
    const { templateProps } = renderGrid(extraUiSchema(cell), {
      type: 'object',
      additionalProperties: entry,
      default: { extra: held },
    } as RJSFSchema);

    expect(ADDITIONAL_PROPERTY_FLAG in templateProps.get('root_extra')!.schema).toBe(false);
    expect(templateProps.get('root_extra')!.label).toBe('Extra');
    expect(screen.queryByRole('textbox', { name: /Key/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remove' })).not.toBeInTheDocument();
  });

  describe('a cleared cell the layout names by an additionalProperties key', () => {
    const stringEntries: RJSFSchema = { type: 'object', additionalProperties: { type: 'string', title: 'Extra' } };

    it('is stored as an object stores it, so its key and the cell outlive a round trip through JSON', async () => {
      const { onChange } = createFormComponent({
        schema: stringEntries,
        initialFormData: { extra: 'x' },
        uiSchema: extraUiSchema(),
      });

      await user.clear(screen.getByRole('textbox', { name: 'Extra' }));

      const { formData } = onChange.mock.lastCall![0];
      expect(formData).toStrictEqual({ extra: '' });
      cleanup();
      createFormComponent({
        schema: stringEntries,
        initialFormData: JSON.parse(JSON.stringify(formData)),
        uiSchema: extraUiSchema(),
      });
      expect(screen.getByRole('textbox', { name: 'Extra' })).toHaveValue('');
    });

    it.each<[string, RJSFSchema, string | undefined]>([
      ['a plain cell', stringEntries, 'Extra'],
      ['an anyOf cell', { type: 'object', additionalProperties: UNION_ENTRY }, undefined],
    ])('is stored as its ui:emptyValue, for %s', async (_title, entries, name) => {
      const { onChange } = createFormComponent({
        schema: entries,
        initialFormData: { extra: 'x' },
        uiSchema: extraUiSchema({ 'ui:emptyValue': 'none' }),
      });

      await user.clear(screen.getByRole('textbox', { name }));

      expect(onChange.mock.lastCall![0].formData).toStrictEqual({ extra: 'none' });
    });

    it.each<[string, RJSFSchema]>([
      ['options', SIMPLE_ONEOF],
      [
        'constant options',
        {
          ...SIMPLE_ONEOF,
          oneOf: SIMPLE_ONEOF_SCHEMAS.map((option, index) => ({ ...option, const: { answer: String(index + 1) } })),
        },
      ],
    ])(
      'is stored as an object stores it when discriminated with %s, so its key and the cell outlive a round trip through JSON',
      async (_title, entry) => {
        const discriminatedEntries: RJSFSchema = { type: 'object', additionalProperties: entry };
        const uiSchema = extraUiSchema({ 'ui:widget': 'select' });
        const { onChange } = createFormComponent({
          schema: discriminatedEntries,
          initialFormData: { extra: { answer: '2' } },
          uiSchema,
        });
        const select = screen.getByRole('combobox');

        await user.selectOptions(select, within(select).getByRole('option', { name: '' }));

        const { formData } = onChange.mock.lastCall![0];
        expect(formData).toStrictEqual({ extra: '' });
        cleanup();
        createFormComponent({
          schema: discriminatedEntries,
          initialFormData: JSON.parse(JSON.stringify(formData)),
          uiSchema,
        });
        expect(screen.getByRole('combobox')).toHaveDisplayValue('');
      },
    );

    it('holds the submit back until an option is picked when discriminated, since no option takes the empty string', async () => {
      // Each option holds its own `const`, since `SIMPLE_ONEOF`'s answer matches both options once it is picked
      const options = SIMPLE_ONEOF_SCHEMAS.map((option) => ({
        ...option,
        properties: { answer: { type: 'string' as const, const: (option.properties!.answer as RJSFSchema).default } },
      }));
      const { node, onSubmit, onError } = createFormComponent({
        schema: { type: 'object', additionalProperties: { ...SIMPLE_ONEOF, oneOf: options } },
        initialFormData: { extra: { answer: '2' } },
        uiSchema: extraUiSchema({ 'ui:widget': 'select' }),
      });
      const select = screen.getByRole('combobox');
      await user.selectOptions(select, within(select).getByRole('option', { name: '' }));

      await submitForm(node, user);

      expect(onSubmit).not.toHaveBeenCalled();
      expect(onError).toHaveBeenCalledTimes(1);

      await user.selectOptions(screen.getByRole('combobox'), 'Choice 1');
      await submitForm(node, user);

      expect(onSubmit).toHaveBeenCalledTimes(1);
      expect(onSubmit.mock.lastCall![0].formData).toStrictEqual({ extra: { answer: '1' } });
    });

    it.each<[string, RJSFSchema, string, (value: string) => GenericObjectType]>([
      ['the grid', { type: 'object', additionalProperties: UNION_ENTRY }, 'extra', (value) => ({ extra: value })],
      [
        'an object within the grid',
        { type: 'object', properties: { group: { type: 'object', additionalProperties: UNION_ENTRY } } },
        'group.extra',
        (value) => ({ group: { extra: value } }),
      ],
    ])(
      'is stored as an object stores it when its anyOf option clears it, in an entry of %s',
      async (_title, entries, path, held) => {
        const uiSchema: UiSchema = {
          'ui:field': 'LayoutGridField',
          'ui:layoutGrid': { 'ui:row': [{ 'ui:col': [path] }] },
        };
        const { onChange } = createFormComponent({ schema: entries, initialFormData: held('abc'), uiSchema });

        await user.clear(screen.getByRole('textbox'));

        const { formData } = onChange.mock.lastCall![0];
        expect(formData).toStrictEqual(held(''));
        cleanup();
        createFormComponent({ schema: entries, initialFormData: JSON.parse(JSON.stringify(formData)), uiSchema });
        expect(screen.getByRole('textbox')).toHaveValue('');
      },
    );

    it('stays on the option an option within its anyOf option switches to, when the switch holds nothing', async () => {
      const { onChange } = createFormComponent({
        schema: {
          type: 'object',
          additionalProperties: {
            anyOf: [
              {
                title: 'Scalar',
                anyOf: [
                  { title: 'Text', type: 'string' },
                  { title: 'Count', type: 'number' },
                ],
              },
              { title: 'Flag', type: 'boolean' },
            ],
          },
        },
        initialFormData: { extra: 'abc' },
        uiSchema: extraUiSchema(),
      });
      const inner = screen.getAllByRole('combobox')[1];

      await user.selectOptions(inner, 'Count');

      expect(onChange.mock.lastCall![0].formData).toStrictEqual({ extra: '' });
      expect(screen.getAllByRole('combobox')[1]).toHaveDisplayValue('Count');
    });

    it('keeps the deprecated marker in the heading of an object it renders', () => {
      createFormComponent({
        schema: {
          type: 'object',
          additionalProperties: {
            type: 'object',
            title: 'Old',
            deprecated: true,
            properties: { a: { type: 'string' } },
          },
        },
        initialFormData: { extra: { a: 'x' } },
        uiSchema: extraUiSchema(),
      });

      expect(screen.getByText('Old (deprecated)')).toBeInTheDocument();
    });

    it('is stored as an object stores it when a named field in place of its options clears it', async () => {
      function ClearingField({ onChange, fieldPath }: FieldProps) {
        return (
          <button type='button' onClick={() => onChange(undefined, fieldPath)}>
            Clear
          </button>
        );
      }
      const { onChange } = createFormComponent({
        schema: { type: 'object', additionalProperties: { oneOf: [{ type: 'string' }, { type: 'number' }] } },
        initialFormData: { extra: 'abc' },
        fields: { ClearingField },
        uiSchema: extraUiSchema({ 'ui:field': 'ClearingField', 'ui:fieldReplacesAnyOrOneOf': true }),
      });

      await user.click(screen.getByRole('button', { name: 'Clear' }));

      expect(onChange.mock.lastCall![0].formData).toStrictEqual({ extra: '' });
    });

    it('reaches every type of the fallback UI once cleared', async () => {
      createFormComponent({
        schema: { type: 'object', additionalProperties: true },
        useFallbackUiForUnsupportedType: true,
        initialFormData: { extra: 'text' },
        uiSchema: extraUiSchema(),
      });

      await user.clear(screen.getByRole('textbox'));
      await user.selectOptions(screen.getByRole('combobox'), 'boolean');

      expect(screen.getByRole('combobox')).toHaveDisplayValue('boolean');
      expect(screen.getByRole('checkbox')).toBeInTheDocument();
    });

    it('keeps the option an anyOf cell switches to, as its option switch sends it', async () => {
      createFormComponent({
        schema: {
          type: 'object',
          additionalProperties: {
            title: 'Extra',
            anyOf: [
              { type: 'string', title: 'Text' },
              { type: 'number', title: 'Num' },
            ],
          },
        },
        initialFormData: { extra: 'abc' },
        uiSchema: extraUiSchema(),
      });
      const select = screen.getByRole('combobox');

      await user.selectOptions(select, 'Num');

      expect(screen.getByRole('combobox')).toHaveDisplayValue('Num');
    });

    it("fills in the entry's own default when switched back from a null option", async () => {
      const { onChange } = createFormComponent({
        schema: {
          type: 'object',
          additionalProperties: {
            default: { shared: 'x' },
            anyOf: [
              {
                title: 'Obj',
                type: 'object',
                properties: { a: { type: 'string', default: 'A' }, shared: { type: 'string' } },
              },
              { title: 'Nil', type: 'null' },
            ],
          },
        },
        initialFormData: { extra: { a: 'k' } },
        uiSchema: extraUiSchema(),
      });

      await user.selectOptions(screen.getByRole('combobox'), 'Nil');
      expect(onChange.mock.lastCall![0].formData).toStrictEqual({ extra: null });

      await user.selectOptions(screen.getByRole('combobox'), 'Obj');
      expect(onChange.mock.lastCall![0].formData).toStrictEqual({ extra: { a: 'A', shared: 'x' } });
    });

    it('is stored as an object stores it when its oneOf of constants renders as a select', async () => {
      const { onChange } = createFormComponent({
        schema: { type: 'object', additionalProperties: { title: 'Extra', oneOf: [{ const: 'a' }, { const: 'b' }] } },
        initialFormData: { extra: 'a' },
        uiSchema: extraUiSchema(),
      });
      const select = screen.getByRole('combobox', { name: 'Extra' });

      await user.selectOptions(select, within(select).getByRole('option', { name: '' }));

      expect(onChange.mock.lastCall![0].formData).toStrictEqual({ extra: '' });
    });
  });

  it('resolves its own ui:required, ui:readonly and ui:disabled', () => {
    const { templateProps } = renderGrid(
      gridUiSchema({ pick: { 'ui:required': true, 'ui:readonly': true, 'ui:disabled': true } }),
    );

    const cell = templateProps.get('root_pick');
    expect(cell?.required).toBe(true);
    expect(cell?.readonly).toBe(true);
    expect(cell?.disabled).toBe(true);
    screen.getAllByRole('radio').forEach((radio) => expect(radio).toBeDisabled());
  });

  // `LayoutMultiSchemaField`'s selector is the only control for the discriminator it writes into the form data, so it's
  // the cell's required control, where `MultiSchemaField`'s picks an option index and the option renders the
  // discriminator as a control of its own (#5527)
  it("requires its selector when the cell is required, marking only the cell's label", () => {
    const { node } = renderGrid(gridUiSchema(), { ...schema, required: ['pick'] });

    screen.getAllByRole('radio').forEach((radio) => expect(radio).toBeRequired());
    expect(node.querySelectorAll('span.rjsf-required')).toHaveLength(1);
    expect(node.querySelector('#root_pick__label + span.rjsf-required')).toBeInTheDocument();
  });

  it('leaves its selector unrequired when the cell is optional', () => {
    const { node } = renderGrid(gridUiSchema());

    screen.getAllByRole('radio').forEach((radio) => expect(radio).not.toBeRequired());
    expect(node.querySelector('span.rjsf-required')).not.toBeInTheDocument();
  });

  describe('a ui:required read from JSON', () => {
    // `SchemaField` warns about a `ui:required` that turns a schema-required field optional with nothing to fill it
    setupConsoleWarnSuppression();

    it.each([0, null])('reads a ui:required of %s on a required cell as false', (uiRequired) => {
      const uiRequiredFromJson: GenericObjectType = { 'ui:required': uiRequired };
      const { templateProps } = renderGrid(gridUiSchema({ pick: uiRequiredFromJson }), {
        ...schema,
        required: ['pick'],
      });

      expect(templateProps.get('root_pick')?.required).toBe(false);
    });
  });

  it("keeps the cell's class names and style, which its FieldTemplate applies, out of its selector's options", () => {
    const { widgets, lastWidgetProps } = recordRadioWidget();
    createFormComponent({
      schema,
      uiSchema: gridUiSchema({ pick: { 'ui:classNames': 'own-class', 'ui:style': { color: 'red' } } }),
      widgets,
    });

    const { options } = lastWidgetProps();
    expect(options.classNames).toBeUndefined();
    expect(options.style).toBeUndefined();
  });

  it("doesn't scatter a ui:options read from JSON that isn't an object into its selector's options", () => {
    const { widgets, lastWidgetProps } = recordRadioWidget();
    const uiOptionsFromJson: GenericObjectType = { 'ui:options': 'ab' };
    createFormComponent({
      schema,
      uiSchema: gridUiSchema({ pick: uiOptionsFromJson }),
      widgets,
    });

    const { options } = lastWidgetProps();
    expect(options).not.toHaveProperty('0');
    expect(options).not.toHaveProperty('1');
  });

  it("keeps the field and fieldReplacesAnyOrOneOf the grid names it with out of its selector's uiSchema", () => {
    const { widgets, lastWidgetProps } = recordRadioWidget();
    createFormComponent({
      schema,
      uiSchema: gridUiSchema({ pick: { 'ui:options': { inline: true } } }),
      widgets,
    });

    const { uiSchema } = lastWidgetProps();
    expect(uiSchema?.['ui:options']).toEqual({ inline: true });
    expect(uiSchema).not.toHaveProperty('ui:field');
    expect(uiSchema).not.toHaveProperty('ui:fieldReplacesAnyOrOneOf');
  });

  describe('over a field or directive the author names for it', () => {
    // The grid warns about each `ui:field` it overrides, which would otherwise never render without a sign why
    const warnings = setupConsoleWarnSuppression();
    const ignoredFieldWarning =
      'ui:field for cell \'pick\' in "root" is ignored, since a cell with discriminated oneOf/anyOf options renders ' +
      'only its option selector. [layout-grid-cell-field-ignored]';

    // `SchemaField` merges the `ui:definitions` entry for the cell's `$ref` beneath the cell's `uiSchema`
    it.each([
      ['a ui:field', { 'ui:field': 'CustomField' }, [[ignoredFieldWarning]]],
      ['a ui:fieldReplacesAnyOrOneOf of false', { 'ui:fieldReplacesAnyOrOneOf': false }, []],
    ])(
      'renders its selector in place of the options, over %s its ui:definitions entry names',
      (_, definition, expectedWarnings) => {
        createFormComponent({ schema: refSchema, uiSchema: refGridUiSchema(definition), fields: { CustomField } });

        expect(screen.queryByTestId('custom-field')).not.toBeInTheDocument();
        expect(screen.getAllByRole('radiogroup')).toHaveLength(1);
        expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
        expect(warnings.consoleSpy.mock.calls).toEqual(expectedWarnings);
      },
    );

    it.each([
      ['a ui:field', { 'ui:field': 'CustomField' }, [[ignoredFieldWarning]]],
      ['a ui:field given as a component', { 'ui:field': CustomField }, [[ignoredFieldWarning]]],
      ['a ui:fieldReplacesAnyOrOneOf of false', { 'ui:fieldReplacesAnyOrOneOf': false }, []],
    ])('renders its selector in place of the options, over %s of its own', (_, pickUiSchema, expectedWarnings) => {
      createFormComponent({ schema, uiSchema: gridUiSchema({ pick: pickUiSchema }), fields: { CustomField } });

      expect(screen.queryByTestId('custom-field')).not.toBeInTheDocument();
      expect(screen.getAllByRole('radiogroup')).toHaveLength(1);
      expect(warnings.consoleSpy.mock.calls).toEqual(expectedWarnings);
    });

    // `SchemaField` reads a `ui:field` naming itself as naming none, so a cell naming it, like one naming none, asks for
    // the default rendering, which for a discriminated cell is the selector the grid renders
    it.each([
      ['LayoutMultiSchemaField', { 'ui:field': 'LayoutMultiSchemaField' }],
      ['SchemaField', { 'ui:field': 'SchemaField' }],
      ['no field', { 'ui:field': false }],
    ])('warns about neither a ui:field naming %s nor a plain cell rendering its own', (_, pickUiSchema) => {
      createFormComponent({
        schema,
        uiSchema: gridUiSchema({ note: { 'ui:field': 'CustomField' }, pick: pickUiSchema }),
        fields: { CustomField },
      });

      expect(screen.getByTestId('custom-field')).toBeInTheDocument();
      expect(screen.getAllByRole('radiogroup')).toHaveLength(1);
      expect(warnings.consoleSpy).not.toHaveBeenCalled();
    });
  });

  it('takes the ui:definitions entry for its $ref', () => {
    createFormComponent({
      schema: refSchema,
      uiSchema: refGridUiSchema({ 'ui:widget': 'select', 'ui:title': 'From definitions' }),
    });

    expect(screen.getByRole('combobox', { name: 'From definitions' })).toBeInTheDocument();
    expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument();
  });

  it('focuses its selector for its own ui:autofocus', () => {
    renderGrid(gridUiSchema({ pick: { 'ui:autofocus': true } }));

    expect(screen.getAllByRole('radio')[0]).toHaveFocus();
  });

  it("autofocuses no cell for the grid's own ui:autofocus", () => {
    renderGrid({ ...gridUiSchema(), 'ui:autofocus': true });

    expect(screen.getByRole('textbox')).not.toHaveFocus();
    screen.getAllByRole('radio').forEach((radio) => expect(radio).not.toHaveFocus());
  });
  it('keeps the option the discriminator names after transformChange refuses a switch, and switches after it', async () => {
    let refuses = true;
    createFormComponent({
      schema: {
        type: 'object',
        properties: {
          thing: {
            type: 'object',
            discriminator: { propertyName: 'kind' },
            oneOf: [
              {
                title: 'Option A',
                properties: { kind: { type: 'string', const: 'a' }, a: { type: 'string', title: 'A' } },
              },
              {
                title: 'Option B',
                properties: { kind: { type: 'string', const: 'b' }, b: { type: 'string', title: 'B' } },
              },
            ],
          },
        },
      },
      uiSchema: {
        'ui:field': 'LayoutGridField',
        'ui:layoutGrid': { 'ui:row': [{ 'ui:col': ['thing', 'thing.a', 'thing.b'] }] },
      },
      initialFormData: { thing: { kind: 'a', a: 'v' } },
      transformChange: (next, previous) => (refuses ? previous : next),
    });
    await user.click(screen.getByRole('radio', { name: 'Option B' }));
    refuses = false;

    await user.type(screen.getByLabelText('A'), 'x');

    expect(screen.getByLabelText('A')).toHaveValue('vx');
    expect(screen.queryByLabelText('B')).not.toBeInTheDocument();

    await user.click(screen.getByRole('radio', { name: 'Option B' }));

    expect(screen.getByLabelText('B')).toBeInTheDocument();
    expect(screen.queryByLabelText('A')).not.toBeInTheDocument();
  });

  it('shows and switches the option an enum discriminator pins (#5981)', async () => {
    const { onChange } = createFormComponent({
      schema: {
        type: 'object',
        properties: {
          thing: {
            type: 'object',
            discriminator: { propertyName: 'kind' },
            oneOf: [
              { title: 'Option A', properties: { kind: { enum: ['a'] }, a: { type: 'string', title: 'A' } } },
              { title: 'Option B', properties: { kind: { enum: ['b'] }, b: { type: 'string', title: 'B' } } },
            ],
          },
        },
      },
      uiSchema: {
        'ui:field': 'LayoutGridField',
        'ui:layoutGrid': { 'ui:row': [{ 'ui:col': ['thing', 'thing.a', 'thing.b'] }] },
      },
      initialFormData: { thing: { kind: 'a' } },
    });
    expect(screen.getByRole('radio', { name: 'Option A' })).toBeChecked();

    await user.click(screen.getByRole('radio', { name: 'Option B' }));

    expect(onChange.mock.lastCall?.[0].formData.thing).toHaveProperty('kind', 'b');
    expect(screen.getByRole('radio', { name: 'Option B' })).toBeChecked();
    expect(screen.getByLabelText('B')).toBeInTheDocument();
    expect(screen.queryByLabelText('A')).not.toBeInTheDocument();
  });

  const kindCellSchema: RJSFSchema = {
    type: 'object',
    properties: {
      thing: {
        type: 'object',
        discriminator: { propertyName: 'kind' },
        oneOf: [
          {
            title: 'Option A',
            properties: {
              kind: { type: 'string', title: 'Kind', default: 'alpha' },
              a: { type: 'string', title: 'AA' },
            },
            required: ['kind'],
          },
          {
            title: 'Option B',
            properties: {
              kind: { type: 'string', title: 'Kind', default: 'beta' },
              b: { type: 'string', title: 'BB' },
            },
            required: ['kind'],
          },
        ],
      },
    },
  };
  const kindCellUiSchema: UiSchema = {
    'ui:field': 'LayoutGridField',
    'ui:layoutGrid': { 'ui:row': [{ 'ui:col': ['thing', 'thing.kind', 'thing.a', 'thing.b'] }] },
  };

  it.each([
    { when: 'after a pick', picks: true },
    { when: 'before any pick', picks: false },
  ])(
    'keeps the option shown while a user clears and retypes its discriminator cell, $when (#5982)',
    async ({ picks }) => {
      const { onChange } = createFormComponent({
        schema: kindCellSchema,
        uiSchema: kindCellUiSchema,
        initialFormData: { thing: { kind: 'alpha' } },
      });
      const kindCell = () => document.getElementById('root_thing_kind');
      if (picks) {
        await user.click(screen.getAllByRole('radio')[1]);
        await user.click(screen.getAllByRole('radio')[0]);
      }

      await user.clear(kindCell()!);

      expect(kindCell()).toHaveValue('');
      expect(screen.getByLabelText('AA')).toBeInTheDocument();
      screen.getAllByRole('radio').forEach((radio) => expect(radio).not.toBeChecked());

      await user.type(kindCell()!, 'alpha');

      expect(kindCell()).toHaveValue('alpha');
      expect(screen.getByLabelText('AA')).toBeInTheDocument();
      expect(screen.getAllByRole('radio')[0]).toBeChecked();
      expect(onChange.mock.lastCall?.[0].formData.thing).toHaveProperty('kind', 'alpha');
    },
  );

  it('keeps the option a retyped discriminator cell switched to while the user edits it again (#5982)', async () => {
    createFormComponent({
      schema: kindCellSchema,
      uiSchema: kindCellUiSchema,
      initialFormData: { thing: { kind: 'alpha' } },
    });
    const kindCell = () => document.getElementById('root_thing_kind');
    await user.clear(kindCell()!);
    await user.type(kindCell()!, 'beta');
    await user.type(screen.getByLabelText('BB'), 'bb');

    await user.type(kindCell()!, '{Backspace}');

    expect(screen.getByLabelText('BB')).toHaveValue('bb');
    expect(screen.queryByLabelText('AA')).not.toBeInTheDocument();
  });

  it('keeps the option shown while a user clears and retypes a discriminator the object declares beside its options (#5982)', async () => {
    const thing = kindCellSchema.properties?.thing as RJSFSchema;
    const schema: RJSFSchema = {
      type: 'object',
      properties: { thing: { ...thing, properties: { kind: { type: 'string', title: 'Kind' } } } },
    };
    createFormComponent({ schema, uiSchema: kindCellUiSchema, initialFormData: { thing: { kind: 'alpha' } } });
    const kindCell = () => document.getElementById('root_thing_kind');

    await user.clear(kindCell()!);

    expect(kindCell()).toHaveValue('');
    expect(screen.getByLabelText('AA')).toBeInTheDocument();

    await user.type(kindCell()!, 'beta');

    expect(screen.getByLabelText('BB')).toBeInTheDocument();
    expect(screen.queryByLabelText('AA')).not.toBeInTheDocument();
  });

  // The selector shows the data, which names no option, so picking the option the cells show writes the value again
  it('lets the selector write the discriminator a user cleared from its cell back (#5982)', async () => {
    const { onChange } = createFormComponent({
      schema: kindCellSchema,
      uiSchema: kindCellUiSchema,
      initialFormData: { thing: { kind: 'alpha' } },
    });
    await user.clear(document.getElementById('root_thing_kind')!);

    await user.click(screen.getAllByRole('radio')[0]);

    expect(onChange.mock.lastCall?.[0].formData.thing).toHaveProperty('kind', 'alpha');
    expect(screen.getAllByRole('radio')[0]).toBeChecked();
    expect(screen.getByLabelText('AA')).toBeInTheDocument();
  });

  /** A field declaring the discriminator `kind` beside its `oneOf`, in a grid naming each option's cells (#6003) */
  const thingSchema = (oneOf: RJSFSchema[]): RJSFSchema => ({
    type: 'object',
    properties: {
      thing: {
        type: 'object',
        properties: { kind: { type: 'string', title: 'Kind' } },
        discriminator: { propertyName: 'kind' },
        oneOf,
      },
    },
  });
  const thingUiSchema: UiSchema = {
    'ui:field': 'LayoutGridField',
    'ui:layoutGrid': { 'ui:row': [{ 'ui:col': ['thing', 'thing.kind', 'thing.XX', 'thing.YY'] }] },
  };
  const sharingOptions: RJSFSchema[] = [
    { title: 'Option A1', properties: { kind: { type: 'string', enum: ['a'] }, XX: { type: 'string', title: 'XX' } } },
    { title: 'Option A2', properties: { kind: { type: 'string', enum: ['a'] }, ZZ: { type: 'string', title: 'ZZ' } } },
    { title: 'Option B', properties: { kind: { type: 'string', enum: ['b'] }, YY: { type: 'string', title: 'YY' } } },
  ];

  it.each<[string, Record<string, RJSFSchema>, RJSFSchema]>([
    [
      'declaring no discriminator the object declares beside its options',
      {},
      { type: 'string', title: 'Kind', default: 'beta' },
    ],
    [
      'whose discriminator enum offers several values',
      { kind: { type: 'string', enum: ['a1', 'a2'] } },
      { type: 'string', const: 'b' },
    ],
  ])('renders the cells of a picked option %s (#6003)', async (_option, aKind, bKind) => {
    const schema = thingSchema([
      { title: 'Option A', properties: { ...aKind, XX: { type: 'string', title: 'XX' } } },
      { title: 'Option B', properties: { kind: bKind, YY: { type: 'string', title: 'YY' } } },
    ]);
    const { onChange } = createFormComponent({
      schema,
      uiSchema: thingUiSchema,
      initialFormData: { thing: { XX: 'abc' } },
    });

    await user.click(screen.getAllByRole('radio')[0]);

    expect(screen.getAllByRole('radio')[0]).toBeChecked();
    expect(screen.getByLabelText('XX')).toHaveValue('abc');
    expect(screen.queryByLabelText('YY')).not.toBeInTheDocument();

    await user.type(screen.getByLabelText('XX'), 'd');

    expect(screen.getByLabelText('XX')).toHaveValue('abcd');
    expect(onChange.mock.lastCall?.[0].formData).toEqual({ thing: { XX: 'abcd' } });
  });

  // The selector shows the option the cells show, none here, so a click on an option picks it and its cells render.
  // Option A's `enum` pins no one value and doesn't take `zzz`, so no option shows for it
  it.each<[string, RJSFSchema[], Record<string, unknown>]>([
    [
      'a value no option pins or takes',
      [
        {
          title: 'Option A',
          properties: { kind: { type: 'string', enum: ['a1', 'a2'] }, XX: { type: 'string', title: 'XX' } },
        },
        {
          title: 'Option B',
          properties: { kind: { type: 'string', enum: ['beta'] }, YY: { type: 'string', title: 'YY' } },
        },
      ],
      { kind: 'zzz', XX: 'abc' },
    ],
    ['no value, among options sharing the one they pin', sharingOptions, { XX: 'abc' }],
  ])(
    'checks no option in the selector for %s, and renders the cells of the one picked (#6003)',
    async (_data, oneOf, thing) => {
      createFormComponent({ schema: thingSchema(oneOf), uiSchema: thingUiSchema, initialFormData: { thing } });
      screen.getAllByRole('radio').forEach((radio) => expect(radio).not.toBeChecked());
      expect(screen.queryByLabelText('XX')).not.toBeInTheDocument();

      await user.click(screen.getAllByRole('radio')[0]);

      expect(screen.getAllByRole('radio')[0]).toBeChecked();
      expect(screen.getByLabelText('XX')).toHaveValue('abc');
    },
  );

  it.each<[string, RJSFSchema[], Record<string, unknown>]>([
    ['options sharing a value, the data holding none', sharingOptions, { XX: 'abc' }],
    [
      'a value no option pins or takes',
      [
        {
          title: 'Option A',
          properties: { kind: { type: 'string', enum: ['a1', 'a2'] }, XX: { type: 'string', title: 'XX' } },
        },
        sharingOptions[2],
      ],
      { kind: 'zzz', XX: 'abc' },
    ],
  ])(
    'checks no option after transformChange refuses a switch from a selector checking none, for %s (#6003)',
    async (_data, oneOf, thing) => {
      let refuses = true;
      createFormComponent({
        schema: thingSchema(oneOf),
        uiSchema: thingUiSchema,
        initialFormData: { thing },
        transformChange: (next, previous) => (refuses ? previous : next),
      });

      await user.click(screen.getAllByRole('radio').at(-1)!);

      screen.getAllByRole('radio').forEach((radio) => expect(radio).not.toBeChecked());

      refuses = false;
      await user.click(screen.getAllByRole('radio')[0]);

      expect(screen.getAllByRole('radio')[0]).toBeChecked();
      expect(screen.getByLabelText('XX')).toHaveValue('abc');
    },
  );

  // As data holding no value shows it, so the data an edit in the Kind cell leaves reopens the way it was left, whether
  // or not the option's own field is filled in and valid
  it.each<[string, Record<string, unknown>, string]>([
    ['beside a valid field of its own', { kind: 'q', XX: 'abc' }, 'abc'],
    ['alone', { kind: 'q' }, ''],
    ['beside a half-typed field of its own', { kind: 'q', XX: 'ab' }, 'ab'],
  ])(
    'shows the option pinning no value for a value no option pins that it takes, %s (#6003)',
    async (_data, thing, xx) => {
      const schema = thingSchema([
        { title: 'Option A', properties: { XX: { type: 'string', title: 'XX', minLength: 3 } } },
        {
          title: 'Option B',
          properties: { kind: { type: 'string', const: 'b' }, YY: { type: 'string', title: 'YY' } },
        },
      ]);
      const { onChange } = createFormComponent({ schema, uiSchema: thingUiSchema, initialFormData: { thing } });

      expect(screen.getAllByRole('radio')[0]).toBeChecked();
      expect(screen.getByLabelText('XX')).toHaveValue(xx);

      await user.type(screen.getByLabelText('XX'), 'd');

      expect(onChange.mock.lastCall?.[0].formData).toEqual({ thing: { kind: 'q', XX: `${xx}d` } });
    },
  );

  // An option declaring no `properties` is chosen by its `required`, which the value alone doesn't fill in
  it('shows an option chosen by its required for a value no option pins, the data filling them in (#6003)', () => {
    const schema = thingSchema([
      { title: 'Option A', required: ['XX'] },
      { title: 'Option B', properties: { kind: { type: 'string', const: 'b' }, YY: { type: 'string', title: 'YY' } } },
    ]);
    schema.properties!.thing = {
      ...(schema.properties!.thing as RJSFSchema),
      properties: { kind: { type: 'string', title: 'Kind' }, XX: { type: 'string', title: 'XX' } },
    };
    createFormComponent({ schema, uiSchema: thingUiSchema, initialFormData: { thing: { kind: 'q', XX: 'abc' } } });

    expect(screen.getAllByRole('radio')[0]).toBeChecked();
  });

  it('drops the fields of the option the data matches on a pick while the selector checks none (#6003)', async () => {
    const { onChange } = createFormComponent({
      schema: thingSchema(sharingOptions),
      uiSchema: thingUiSchema,
      initialFormData: { thing: { XX: 'abc' } },
    });

    await user.click(screen.getAllByRole('radio')[2]);

    expect(onChange.mock.lastCall?.[0].formData.thing).not.toHaveProperty('XX');
    expect(onChange.mock.lastCall?.[0].formData.thing.kind).toBe('b');
  });

  // Outside a grid, `SchemaField` renders the options beside the selector, so it checks the option they show
  it('checks the option SchemaField renders beside a LayoutMultiSchemaField named outside a grid (#6003)', () => {
    createFormComponent({
      schema: thingSchema(sharingOptions),
      uiSchema: { thing: { 'ui:field': 'LayoutMultiSchemaField', 'ui:widget': 'radio' } },
      initialFormData: { thing: { XX: 'abc' } },
    });

    expect(screen.getByLabelText('XX')).toHaveValue('abc');
    expect(document.querySelectorAll<HTMLInputElement>('input[name="root_thing__XxxOf"]')[0]).toBeChecked();
  });

  it('switches to the option a value retyped into a cleared discriminator cell pins (#5982)', async () => {
    createFormComponent({
      schema: kindCellSchema,
      uiSchema: kindCellUiSchema,
      initialFormData: { thing: { kind: 'alpha' } },
    });
    const kindCell = () => document.getElementById('root_thing_kind');
    await user.clear(kindCell()!);

    await user.type(kindCell()!, 'beta');

    expect(kindCell()).toHaveValue('beta');
    expect(screen.getByLabelText('BB')).toBeInTheDocument();
    expect(screen.queryByLabelText('AA')).not.toBeInTheDocument();
  });

  // B's declaration accepts the retyped value where A's doesn't, so the cells switch to B as `MultiSchemaField` does
  it.each<[string, RJSFSchema]>([
    ['a not', { type: 'string', title: 'Kind', not: { const: 'a1' } }],
    ['a free string', { type: 'string', title: 'Kind' }],
  ])(
    'switches the cells to the option whose declaration accepts a retyped discriminator, %s, no option pinning it (#5982)',
    async (_, bKind) => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: {
          thing: {
            type: 'object',
            discriminator: { propertyName: 'kind' },
            oneOf: [
              {
                title: 'Option A',
                properties: {
                  kind: { type: 'string', title: 'Kind', const: 'a1' },
                  x: { type: 'string', title: 'XX' },
                },
              },
              { title: 'Option B', properties: { kind: bKind, y: { type: 'string', title: 'YY' } } },
            ],
          },
        },
      };
      const uiSchema: UiSchema = {
        'ui:field': 'LayoutGridField',
        'ui:layoutGrid': { 'ui:row': [{ 'ui:col': ['thing', 'thing.kind', 'thing.x', 'thing.y'] }] },
      };
      const { onChange } = createFormComponent({ schema, uiSchema, initialFormData: { thing: { kind: 'a1' } } });
      const kindCell = () => document.getElementById('root_thing_kind');
      await user.clear(kindCell()!);

      await user.type(kindCell()!, 'zed');

      expect(kindCell()).toHaveValue('zed');
      expect(screen.getByLabelText('YY')).toBeInTheDocument();
      expect(onChange.mock.lastCall?.[0].formData.thing).toHaveProperty('kind', 'zed');
    },
  );

  // B alone pins `beta`, so the cells follow the selector there although A, a free string, also accepts it
  it('switches the cells to the one option pinning a retyped discriminator by its default (#5982)', async () => {
    const option = (title: string, kind: string, key: string): RJSFSchema => ({
      title,
      properties: { kind: { type: 'string', title: 'Kind', default: kind }, [key]: { type: 'string', title: key } },
      additionalProperties: false,
    });
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        thing: {
          type: 'object',
          properties: { kind: { type: 'string', title: 'Kind' } },
          discriminator: { propertyName: 'kind' },
          oneOf: [option('Option A', 'alpha', 'XX'), option('Option B', 'beta', 'YY')],
        },
      },
    };
    const uiSchema: UiSchema = {
      'ui:field': 'LayoutGridField',
      'ui:layoutGrid': { 'ui:row': [{ 'ui:col': ['thing', 'thing.kind', 'thing.XX', 'thing.YY'] }] },
    };
    createFormComponent({ schema, uiSchema, initialFormData: { thing: { kind: 'alpha' } } });
    const kindCell = () => document.getElementById('root_thing_kind');
    await user.type(screen.getByLabelText('XX'), 'q');
    await user.clear(kindCell()!);

    await user.type(kindCell()!, 'beta');

    expect(screen.getByLabelText('YY')).toBeInTheDocument();
    expect(screen.queryByLabelText('XX')).not.toBeInTheDocument();
  });

  // A is asked about the value of `kind` alone, so its own half-filled `XX`, which B doesn't declare, can't switch it
  it('keeps the cells of an option with an invalid field of its own through a retyped discriminator (#5982)', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        thing: {
          type: 'object',
          discriminator: { propertyName: 'kind' },
          oneOf: [
            {
              title: 'Option A',
              properties: {
                kind: { type: 'string', title: 'Kind', default: 'alpha' },
                XX: { type: 'string', title: 'XX', minLength: 3 },
              },
            },
            {
              title: 'Option B',
              properties: {
                kind: { type: 'string', title: 'Kind', default: 'beta' },
                YY: { type: 'string', title: 'YY' },
              },
            },
          ],
        },
      },
    };
    const uiSchema: UiSchema = {
      'ui:field': 'LayoutGridField',
      'ui:layoutGrid': { 'ui:row': [{ 'ui:col': ['thing', 'thing.kind', 'thing.XX', 'thing.YY'] }] },
    };
    createFormComponent({ schema, uiSchema, initialFormData: { thing: { kind: 'alpha' } } });
    const kindCell = () => document.getElementById('root_thing_kind');
    await user.type(screen.getByLabelText('XX'), 'q');
    await user.clear(kindCell()!);

    await user.type(kindCell()!, 'alpha');

    expect(screen.getByLabelText('XX')).toHaveValue('q');
    expect(screen.queryByLabelText('YY')).not.toBeInTheDocument();
  });

  // Person requires one of `XX` and `ZZ`, which `{ kind }` alone holds neither of, so it is asked about its free string
  it('keeps the cells of an option requiring one of several fields with an invalid one through a retyped discriminator (#5982)', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        thing: {
          type: 'object',
          discriminator: { propertyName: 'kind' },
          oneOf: [
            {
              title: 'Person',
              properties: {
                kind: { type: 'string', title: 'Kind', default: 'person' },
                XX: { type: 'string', title: 'XX', format: 'email' },
                ZZ: { type: 'string', title: 'ZZ' },
              },
              anyOf: [{ required: ['XX'] }, { required: ['ZZ'] }],
            },
            {
              title: 'Company',
              properties: {
                kind: { type: 'string', title: 'Kind', default: 'company' },
                YY: { type: 'string', title: 'YY' },
              },
            },
          ],
        },
      },
    };
    const uiSchema: UiSchema = {
      'ui:field': 'LayoutGridField',
      'ui:layoutGrid': { 'ui:row': [{ 'ui:col': ['thing', 'thing.kind', 'thing.XX', 'thing.YY'] }] },
    };
    createFormComponent({ schema, uiSchema, initialFormData: { thing: { kind: 'person', XX: 'q@e.se' } } });
    const kindCell = () => document.getElementById('root_thing_kind');
    await user.clear(kindCell()!);
    await user.type(screen.getByLabelText('XX'), '@');

    await user.type(kindCell()!, 'p');

    expect(screen.getByLabelText('XX')).toHaveValue('q@e.se@');
    expect(screen.queryByLabelText('YY')).not.toBeInTheDocument();
  });

  // B and C both pin `beta`, so the cells are matched again rather than kept on A, as `MultiSchemaField` matches them
  it('leaves the cells of the option a retyped discriminator two other options pin (#5982)', async () => {
    const option = (title: string, kind: string, key: string): RJSFSchema => ({
      title,
      properties: { kind: { type: 'string', title: 'Kind', default: kind }, [key]: { type: 'string', title: key } },
      additionalProperties: false,
    });
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        thing: {
          type: 'object',
          properties: { kind: { type: 'string', title: 'Kind' } },
          discriminator: { propertyName: 'kind' },
          oneOf: [
            option('Option A', 'alpha', 'XX'),
            option('Option B', 'beta', 'YY'),
            option('Option C', 'beta', 'ZZ'),
          ],
        },
      },
    };
    const uiSchema: UiSchema = {
      'ui:field': 'LayoutGridField',
      'ui:layoutGrid': { 'ui:row': [{ 'ui:col': ['thing', 'thing.kind', 'thing.XX', 'thing.YY', 'thing.ZZ'] }] },
    };
    createFormComponent({ schema, uiSchema, initialFormData: { thing: { kind: 'alpha' } } });
    const kindCell = () => document.getElementById('root_thing_kind');
    await user.type(screen.getByLabelText('XX'), 'q');
    await user.clear(kindCell()!);

    await user.type(kindCell()!, 'beta');

    expect(screen.getByLabelText('YY')).toBeInTheDocument();
    expect(screen.queryByLabelText('XX')).not.toBeInTheDocument();
  });

  // Other accepts any `kind` but not the `XX` the data holds, so the closest match keeps A, as `MultiSchemaField` does
  it('keeps the cells of the selected option through a discriminator another option accepts but the data does not fit (#5982)', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        thing: {
          type: 'object',
          discriminator: { propertyName: 'kind' },
          oneOf: [
            {
              title: 'A',
              properties: { kind: { type: 'string', title: 'Kind', const: 'a1' }, XX: { type: 'string', title: 'XX' } },
            },
            {
              title: 'Other',
              properties: { kind: { type: 'string', title: 'Kind' }, YY: { type: 'string', title: 'YY' } },
              additionalProperties: false,
            },
          ],
        },
      },
    };
    const uiSchema: UiSchema = {
      'ui:field': 'LayoutGridField',
      'ui:layoutGrid': { 'ui:row': [{ 'ui:col': ['thing', 'thing.kind', 'thing.XX', 'thing.YY'] }] },
    };
    const { onChange } = createFormComponent({ schema, uiSchema, initialFormData: { thing: { kind: 'a1', XX: 'q' } } });
    const kindCell = () => document.getElementById('root_thing_kind');
    await user.type(screen.getByLabelText('XX'), 'w');
    await user.clear(kindCell()!);

    await user.type(kindCell()!, 'zed');

    expect(kindCell()).toHaveValue('zed');
    expect(screen.getByLabelText('XX')).toHaveValue('qw');
    expect(onChange.mock.lastCall?.[0].formData).toEqual({ thing: { kind: 'zed', XX: 'qw' } });
  });

  // XX, kept from A, makes A the closest match for `kind: 'z'` while B is selected, and A rejects it
  it('keeps the cells through a discriminator retyped after a switch by retyping, where the closest match is a third option (#5982)', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        thing: {
          type: 'object',
          discriminator: { propertyName: 'kind' },
          oneOf: [
            {
              title: 'A',
              properties: {
                kind: { type: 'string', title: 'Kind', const: 'alpha' },
                XX: { type: 'string', title: 'XX' },
              },
            },
            {
              title: 'B',
              properties: {
                kind: { type: 'string', title: 'Kind', const: 'beta' },
                YY: { type: 'string', title: 'YY' },
              },
            },
            {
              title: 'Other',
              properties: { kind: { type: 'string', title: 'Kind' }, ZZ: { type: 'string', title: 'ZZ' } },
              additionalProperties: false,
            },
          ],
        },
      },
    };
    const uiSchema: UiSchema = {
      'ui:field': 'LayoutGridField',
      'ui:layoutGrid': { 'ui:row': [{ 'ui:col': ['thing', 'thing.kind', 'thing.XX', 'thing.YY', 'thing.ZZ'] }] },
    };
    const { onChange } = createFormComponent({
      schema,
      uiSchema,
      initialFormData: { thing: { kind: 'alpha', XX: 'q' } },
    });
    const kindCell = () => document.getElementById('root_thing_kind');
    await user.type(screen.getByLabelText('XX'), 'w');
    await user.clear(kindCell()!);
    await user.type(kindCell()!, 'beta');
    expect(screen.getByLabelText('YY')).toBeInTheDocument();
    await user.clear(kindCell()!);

    await user.type(kindCell()!, 'zed');

    expect(kindCell()).toHaveValue('zed');
    expect(onChange.mock.lastCall?.[0].formData.thing.kind).toBe('zed');
  });

  it('keeps the cells of the option a discriminator written elsewhere switched to through a later edit written elsewhere (#5982)', async () => {
    function Setter({ onChange }: FieldProps) {
      const write = (property: string, value: string) => onChange(value, toFieldPath(property, toFieldPath('thing')));
      return (
        <>
          <button id='custom' type='button' onClick={() => write('kind', 'custom')}>
            Custom
          </button>
          <button id='beta' type='button' onClick={() => write('kind', 'beta')}>
            Beta
          </button>
          <button id='vat' type='button' onClick={() => write('vat', 'v1')}>
            VAT
          </button>
        </>
      );
    }
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        setter: { type: 'string' },
        thing: {
          type: 'object',
          properties: { vat: { type: 'string' } },
          discriminator: { propertyName: 'kind' },
          oneOf: [
            {
              title: 'B',
              properties: { kind: { type: 'string', const: 'beta' }, YY: { type: 'string', title: 'YY' } },
            },
            {
              title: 'C',
              properties: { kind: { type: 'string', const: 'gamma' }, ZZ: { type: 'string', title: 'ZZ' } },
            },
            { title: 'Other', properties: { kind: { type: 'string' }, NOTE: { type: 'string', title: 'NOTE' } } },
          ],
        },
      },
    };
    const uiSchema: UiSchema = {
      'ui:field': 'LayoutGridField',
      setter: { 'ui:field': Setter },
      'ui:layoutGrid': { 'ui:row': [{ 'ui:col': ['setter', 'thing', 'thing.YY', 'thing.NOTE'] }] },
    };
    const { node } = createFormComponent({ schema, uiSchema, initialFormData: { thing: { kind: 'beta' } } });
    await user.click(node.querySelector('#root_thing__2')!);
    await user.click(node.querySelector('#custom')!);
    await user.click(node.querySelector('#beta')!);

    await user.click(node.querySelector('#vat')!);

    expect(screen.getByLabelText('YY')).toBeInTheDocument();
    expect(screen.queryByLabelText('NOTE')).toBeNull();
  });

  // No selector renders the options, so only the cells record the switch to B
  it('keeps the cells a discriminator written elsewhere switched to through a later edit written elsewhere, with no selector (#5982)', async () => {
    function Setter({ onChange }: FieldProps) {
      const write = (property: string, value: string) => onChange(value, toFieldPath(property, toFieldPath('thing')));
      return (
        <>
          <button id='custom' type='button' onClick={() => write('kind', 'custom')}>
            Custom
          </button>
          <button id='beta' type='button' onClick={() => write('kind', 'beta')}>
            Beta
          </button>
          <button id='vat' type='button' onClick={() => write('vat', 'v1')}>
            VAT
          </button>
        </>
      );
    }
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        setter: { type: 'string' },
        thing: {
          type: 'object',
          properties: { vat: { type: 'string' } },
          discriminator: { propertyName: 'kind' },
          oneOf: [
            {
              title: 'B',
              properties: { kind: { type: 'string', const: 'beta' }, YY: { type: 'string', title: 'YY' } },
            },
            {
              title: 'C',
              properties: { kind: { type: 'string', const: 'gamma' }, ZZ: { type: 'string', title: 'ZZ' } },
            },
            { title: 'Other', properties: { kind: { type: 'string' }, NOTE: { type: 'string', title: 'NOTE' } } },
          ],
        },
      },
    };
    const uiSchema: UiSchema = {
      'ui:field': 'LayoutGridField',
      setter: { 'ui:field': Setter },
      'ui:layoutGrid': { 'ui:row': [{ 'ui:col': ['setter', 'thing.YY', 'thing.NOTE'] }] },
    };
    const { node } = createFormComponent({ schema, uiSchema, initialFormData: { thing: { kind: 'beta' } } });
    await user.type(screen.getByLabelText('YY'), 'y');
    await user.click(node.querySelector('#custom')!);
    await user.type(screen.getByLabelText('NOTE'), 'n');
    await user.click(node.querySelector('#beta')!);
    expect(screen.getByLabelText('YY')).toBeInTheDocument();

    await user.click(node.querySelector('#vat')!);

    expect(screen.getByLabelText('YY')).toBeInTheDocument();
    expect(screen.queryByLabelText('NOTE')).toBeNull();
  });

  it('switches the cells to the option the first of two edits written elsewhere in one handler names (#5982)', async () => {
    function Filler({ onChange }: FieldProps) {
      const write = (property: string, value: string) => onChange(value, toFieldPath(property, toFieldPath('thing')));
      return (
        <button
          id='fill'
          type='button'
          onClick={() => {
            write('kind', 'beta');
            write('YY', 'yy');
          }}
        >
          Fill
        </button>
      );
    }
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        go: { type: 'string' },
        thing: {
          type: 'object',
          discriminator: { propertyName: 'kind' },
          oneOf: [
            {
              title: 'B',
              properties: { kind: { type: 'string', default: 'beta' }, YY: { type: 'string', title: 'YY' } },
            },
            {
              title: 'C',
              properties: { kind: { type: 'string', default: 'gamma' }, ZZ: { type: 'string', title: 'ZZ' } },
            },
          ],
        },
      },
    };
    const uiSchema: UiSchema = {
      'ui:field': 'LayoutGridField',
      go: { 'ui:field': Filler },
      'ui:layoutGrid': { 'ui:row': [{ 'ui:col': ['go', 'thing', 'thing.YY', 'thing.ZZ'] }] },
    };
    const { node } = createFormComponent({ schema, uiSchema, initialFormData: { thing: { kind: 'gamma' } } });
    await user.type(screen.getByLabelText('ZZ'), 'w');

    await user.click(node.querySelector('#fill')!);

    expect(screen.getByLabelText('YY')).toHaveValue('yy');
    expect(screen.queryByLabelText('ZZ')).toBeNull();
  });

  // The `allOf` list merges into A×X and A×Y, which both pin `kind: 'a'`
  const sharedValueSchema: RJSFSchema = {
    type: 'object',
    properties: {
      thing: {
        type: 'object',
        discriminator: { propertyName: 'kind' },
        oneOf: [
          { title: 'Option A', properties: { kind: { type: 'string', const: 'a' } }, required: ['kind'] },
          { title: 'Option B', properties: { kind: { type: 'string', const: 'b' } }, required: ['kind'] },
        ],
        allOf: [
          {
            oneOf: [
              { title: 'X', properties: { x: { type: 'string', title: 'X' } }, required: ['x'] },
              { title: 'Y', properties: { y: { type: 'string', title: 'Y' } }, required: ['y'] },
            ],
          },
        ],
      },
    },
  };
  const sharedValueUiSchema: UiSchema = {
    'ui:field': 'LayoutGridField',
    'ui:layoutGrid': { 'ui:row': [{ 'ui:col': ['thing', 'thing.x', 'thing.y'] }] },
  };

  const enumSharedValueSchema: RJSFSchema = {
    type: 'object',
    properties: {
      thing: {
        ...(sharedValueSchema.properties?.thing as RJSFSchema),
        oneOf: [
          { title: 'Option A', properties: { kind: { type: 'string', enum: ['a'] } }, required: ['kind'] },
          { title: 'Option B', properties: { kind: { type: 'string', enum: ['b'] } }, required: ['kind'] },
        ],
      },
    },
  };

  // The rest of the data tells the options sharing the value apart
  it('renders the cells of the option the data matches among options sharing the discriminator value (#5957)', () => {
    createFormComponent({
      schema: sharedValueSchema,
      uiSchema: sharedValueUiSchema,
      initialFormData: { thing: { kind: 'a', y: 'yy' } },
    });

    expect(screen.getByLabelText(/^Y/)).toHaveValue('yy');
    expect(screen.queryByLabelText(/^X/)).not.toBeInTheDocument();
  });

  it('renders the cells of the option the data matches among options sharing a discriminator value an enum pins (#5957)', () => {
    createFormComponent({
      schema: enumSharedValueSchema,
      uiSchema: sharedValueUiSchema,
      initialFormData: { thing: { kind: 'a', y: 'yy' } },
    });

    expect(screen.getByLabelText(/^Y/)).toHaveValue('yy');
    expect(screen.queryByLabelText(/^X/)).not.toBeInTheDocument();
  });

  // The value names both options, so the cells follow the user's pick, whatever the data scores
  it.each(
    [
      { pinnedBy: 'const', schema: sharedValueSchema },
      { pinnedBy: 'enum', schema: enumSharedValueSchema },
    ].flatMap((pin) => [
      { ...pin, from: {}, pick: 'Option A, Y', shows: /^Y/, hides: /^X/ },
      { ...pin, from: { y: 'yy' }, pick: 'Option A, X', shows: /^X/, hides: /^Y/ },
    ]),
  )(
    'renders the cells of the picked option among options sharing the discriminator value pinned by $pinnedBy, picking $pick (#5957, #5981)',
    async ({ schema, from, pick, shows, hides }) => {
      const { onChange } = createFormComponent({
        schema,
        uiSchema: sharedValueUiSchema,
        initialFormData: { thing: { kind: 'a', ...from } },
      });

      await user.click(screen.getByRole('radio', { name: pick }));

      expect(onChange.mock.lastCall?.[0].formData.thing).toHaveProperty('kind', 'a');
      expect(screen.getByRole('radio', { name: pick })).toBeChecked();
      expect(screen.getByLabelText(shows)).toBeInTheDocument();
      expect(screen.queryByLabelText(hides)).not.toBeInTheDocument();
    },
  );

  it('renders the picked option among options pinning the discriminator value by a const and by an enum of one (#5981)', async () => {
    createFormComponent({
      schema: {
        type: 'object',
        properties: {
          thing: {
            type: 'object',
            discriminator: { propertyName: 'kind' },
            oneOf: [
              { title: 'Option X', properties: { kind: { const: 'a' }, x: { type: 'string', title: 'X' } } },
              { title: 'Option Y', properties: { kind: { enum: ['a'] }, y: { type: 'string', title: 'Y' } } },
            ],
          },
        },
      },
      uiSchema: sharedValueUiSchema,
      initialFormData: { thing: { kind: 'a' } },
    });

    await user.click(screen.getByRole('radio', { name: 'Option Y' }));

    expect(screen.getByRole('radio', { name: 'Option Y' })).toBeChecked();
    expect(screen.getByLabelText(/^Y/)).toBeInTheDocument();
    expect(screen.queryByLabelText(/^X/)).not.toBeInTheDocument();
  });

  // A key neither option declares ties them, and the tie stays on the pick, as the selector shows it
  it('keeps the cells of the picked option among options sharing the discriminator value on new data (#5957)', async () => {
    const { rerender } = createFormComponent({
      schema: sharedValueSchema,
      uiSchema: sharedValueUiSchema,
      formData: { thing: { kind: 'a' } },
    });
    await user.click(screen.getByRole('radio', { name: 'Option A, Y' }));

    rerender({ schema: sharedValueSchema, uiSchema: sharedValueUiSchema, formData: { thing: { kind: 'a', z: 'z' } } });

    expect(screen.getByRole('radio', { name: 'Option A, Y' })).toBeChecked();
    expect(screen.getByLabelText(/^Y/)).toBeInTheDocument();
    expect(screen.queryByLabelText(/^X/)).not.toBeInTheDocument();
  });

  // The edit records the option shown, as `SchemaField` does, so clearing the key that tells the options apart keeps it
  it('keeps the cells of the option the data matches among options sharing the discriminator value while the key telling them apart is cleared (#5957)', async () => {
    const { onChange } = createFormComponent({
      schema: sharedValueSchema,
      uiSchema: sharedValueUiSchema,
      initialFormData: { thing: { kind: 'a', y: 'yy' } },
    });

    await user.type(screen.getByLabelText(/^Y/), '{Backspace}{Backspace}zz');

    expect(screen.getByRole('radio', { name: 'Option A, Y' })).toBeChecked();
    expect(screen.getByLabelText(/^Y/)).toHaveValue('zz');
    expect(onChange.mock.lastCall?.[0].formData).toEqual({ thing: { kind: 'a', y: 'zz' } });
  });

  // An edit to a property of the object's own that the options disagree about releases the pick, as `SchemaField` does
  it("matches the data again on an edit to a property of the object's own after a pick among options sharing the discriminator value (#5957)", async () => {
    const thing = sharedValueSchema.properties?.thing as RJSFSchema;
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        thing: {
          ...thing,
          properties: { n: { type: 'string', title: 'N', enum: ['p', 'q'] } },
          allOf: [
            {
              oneOf: [
                { title: 'X', properties: { x: { type: 'string', title: 'X' }, n: { enum: ['p'] } }, required: ['x'] },
                { title: 'Y', properties: { y: { type: 'string', title: 'Y' }, n: { enum: ['q'] } }, required: ['y'] },
              ],
            },
          ],
        },
      },
    };
    const uiSchema: UiSchema = {
      'ui:field': 'LayoutGridField',
      'ui:layoutGrid': { 'ui:row': [{ 'ui:col': ['thing', 'thing.n', 'thing.x', 'thing.y'] }] },
    };
    createFormComponent({ schema, uiSchema, initialFormData: { thing: { kind: 'a', n: 'p' } } });
    await user.click(screen.getByRole('radio', { name: 'Option A, Y' }));

    await user.selectOptions(screen.getByLabelText(/^N/), 'p');

    expect(screen.getByRole('radio', { name: 'Option A, X' })).toBeChecked();
    expect(screen.getByLabelText(/^X/)).toBeInTheDocument();
    expect(screen.queryByLabelText(/^Y/)).not.toBeInTheDocument();
  });
});

describe('a cell in options with no discriminator', () => {
  const optionsSchema: RJSFSchema = {
    type: 'object',
    properties: {
      thing: {
        type: 'object',
        anyOf: [
          { type: 'object', properties: { a: { type: 'string', title: 'A', default: 'x' } } },
          { type: 'object', properties: { a: { type: 'string', title: 'A', default: 'y' } } },
        ],
      },
    },
  };

  it('stays on screen as a user clears and edits a property every option only gives a default', async () => {
    createFormComponent({
      schema: optionsSchema,
      uiSchema: { 'ui:field': 'LayoutGridField', 'ui:layoutGrid': { 'ui:row': [{ 'ui:col': ['thing.a'] }] } },
    });

    await user.clear(screen.getByLabelText('A'));
    expect(screen.getByLabelText('A')).toHaveValue('');

    await user.type(screen.getByLabelText('A'), 'typed');
    expect(screen.getByLabelText('A')).toHaveValue('typed');
  });

  it('keeps the option shown, and the focus, as a user clears a property only that option declares', async () => {
    createFormComponent({
      schema: {
        type: 'object',
        properties: {
          thing: {
            type: 'object',
            anyOf: [
              { type: 'object', properties: { a: { type: 'string', title: 'A' } } },
              { type: 'object', properties: { b: { type: 'string', title: 'B' } } },
            ],
          },
        },
      },
      uiSchema: {
        'ui:field': 'LayoutGridField',
        'ui:layoutGrid': { 'ui:row': [{ 'ui:col': ['thing.a', 'thing.b'] }] },
      },
      initialFormData: { thing: { b: 'x' } },
    });
    const input = screen.getByLabelText('B');

    await user.clear(input);

    expect(screen.getByLabelText('B')).toBe(input);
    expect(input).toHaveFocus();
    expect(screen.queryByLabelText('A')).not.toBeInTheDocument();
  });

  it("keeps the option shown as a user types a value only another option's constraints accept", async () => {
    createFormComponent({
      schema: {
        type: 'object',
        properties: {
          thing: {
            type: 'object',
            anyOf: [
              { type: 'object', properties: { s: { type: 'string', title: 'Short', maxLength: 3 } } },
              { type: 'object', properties: { s: { type: 'string', title: 'Long', minLength: 4 } } },
            ],
          },
        },
      },
      uiSchema: { 'ui:field': 'LayoutGridField', 'ui:layoutGrid': { 'ui:row': [{ 'ui:col': ['thing.s'] }] } },
      initialFormData: { thing: { s: 'ab' } },
    });

    await user.type(screen.getByLabelText('Short'), 'cd');

    expect(screen.getByLabelText('Short')).toHaveValue('abcd');
    expect(screen.queryByLabelText('Long')).not.toBeInTheDocument();
  });

  it('matches the data again as a user edits a property of the object the options disagree about', async () => {
    createFormComponent({
      schema: {
        type: 'object',
        properties: {
          thing: {
            type: 'object',
            properties: { x: { type: 'string', title: 'X' } },
            anyOf: [
              { properties: { x: { const: 'one' }, a: { type: 'string', title: 'A' } } },
              { properties: { x: { const: 'two' }, b: { type: 'string', title: 'B' } } },
            ],
          },
        },
      },
      uiSchema: {
        'ui:field': 'LayoutGridField',
        'ui:layoutGrid': { 'ui:row': [{ 'ui:col': ['thing.x', 'thing.a', 'thing.b'] }] },
      },
      initialFormData: { thing: { x: 'one' } },
    });
    await user.type(screen.getByLabelText('A'), 'q');

    await user.clear(screen.getByLabelText('X'));
    await user.type(screen.getByLabelText('X'), 'two');

    expect(screen.getByLabelText('B')).toBeInTheDocument();
    expect(screen.queryByLabelText('A')).not.toBeInTheDocument();
  });

  it('keeps the option shown as a user edits a property of the object the options agree about', async () => {
    const ref = createFormRef();
    createFormComponent({
      ref,
      schema: {
        type: 'object',
        properties: {
          thing: {
            type: 'object',
            properties: { y: { type: 'string', title: 'Y' } },
            anyOf: [
              { properties: { s: { type: 'string', title: 'Short', maxLength: 3 } } },
              { properties: { s: { type: 'string', title: 'Long', minLength: 4 } } },
            ],
          },
        },
      },
      uiSchema: {
        'ui:field': 'LayoutGridField',
        'ui:layoutGrid': { 'ui:row': [{ 'ui:col': ['thing.y', 'thing.s'] }] },
      },
      initialFormData: { thing: { s: 'abcd' } },
    });
    await user.type(screen.getByLabelText('Y'), 'z');

    // Data from outside that both options fit as well is matched again with the kept option preferred
    act(() => handleOf(ref).setFieldValue('thing', { y: 'z' }));

    expect(screen.getByLabelText('Long')).toBeInTheDocument();
    expect(screen.queryByLabelText('Short')).not.toBeInTheDocument();
  });

  it('keeps the option shown at each level of options a cell is read through', async () => {
    createFormComponent({
      schema: {
        type: 'object',
        properties: {
          thing: {
            type: 'object',
            anyOf: [
              {
                properties: {
                  inner: {
                    type: 'object',
                    anyOf: [
                      { properties: { a: { type: 'string', title: 'A' } } },
                      { properties: { b: { type: 'string', title: 'B' } } },
                    ],
                  },
                },
              },
              { properties: { other: { type: 'string', title: 'Other' } } },
            ],
          },
        },
      },
      uiSchema: {
        'ui:field': 'LayoutGridField',
        'ui:layoutGrid': { 'ui:row': [{ 'ui:col': ['thing.inner.a', 'thing.inner.b', 'thing.other'] }] },
      },
      initialFormData: { thing: { inner: { b: 'x' } } },
    });
    const input = screen.getByLabelText('B');

    await user.clear(input);

    expect(screen.getByLabelText('B')).toBe(input);
    expect(screen.queryByLabelText('A')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Other')).not.toBeInTheDocument();
  });

  it('keeps the option shown as a user clears a cell in the options of the schema the grid is on', async () => {
    createFormComponent({
      schema: {
        type: 'object',
        properties: { x: { type: 'string', title: 'X' } },
        anyOf: [
          { properties: { a: { type: 'string', title: 'A' } } },
          { properties: { b: { type: 'string', title: 'B' } } },
        ],
      },
      uiSchema: {
        'ui:field': 'LayoutGridField',
        'ui:fieldReplacesAnyOrOneOf': true,
        'ui:layoutGrid': { 'ui:row': [{ 'ui:col': ['x', 'a', 'b'] }] },
      },
      initialFormData: { b: 'x' },
    });
    const input = screen.getByLabelText('B');

    await user.clear(input);

    expect(screen.getByLabelText('B')).toBe(input);
    expect(screen.queryByLabelText('A')).not.toBeInTheDocument();
  });

  const selectorSchema: RJSFSchema = {
    type: 'object',
    properties: {
      thing: {
        type: 'object',
        anyOf: [
          {
            title: 'Option A',
            properties: { kind: { type: 'string', const: 'a' }, a: { type: 'string', title: 'A' } },
          },
          {
            title: 'Option B',
            properties: { kind: { type: 'string', const: 'b' }, b: { type: 'string', title: 'B' } },
          },
        ],
      },
    },
  };
  const selectorCellUiSchema: UiSchema = {
    'ui:field': 'LayoutMultiSchemaField',
    'ui:fieldReplacesAnyOrOneOf': true,
    'ui:options': { optionsSchemaSelector: 'kind' },
  };
  const selectorUiSchema: UiSchema = {
    'ui:field': 'LayoutGridField',
    'ui:layoutGrid': { 'ui:row': [{ 'ui:col': ['thing', 'thing.a', 'thing.b'] }] },
    thing: selectorCellUiSchema,
  };

  it('shows the option a selector cell switches to after a cell edit kept another', async () => {
    createFormComponent({
      schema: selectorSchema,
      uiSchema: selectorUiSchema,
      initialFormData: { thing: { kind: 'a' } },
    });
    await user.type(screen.getByLabelText('A'), 'q');

    await user.selectOptions(screen.getByRole('combobox'), 'Option B');

    expect(screen.getByLabelText('B')).toBeInTheDocument();
    expect(screen.queryByLabelText('A')).not.toBeInTheDocument();
  });

  // A×X and A×Y share A's selector value, so the widget offers each by its index
  it("shows and switches to each option a then's list merge built, where several share a selector value (#5930)", async () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        thing: {
          ...(selectorSchema.properties?.thing as RJSFSchema),
          if: true,
          then: {
            anyOf: [
              { title: 'X', properties: { x: { type: 'string', title: 'X field' } }, required: ['x'] },
              { title: 'Y', properties: { y: { type: 'string', title: 'Y field' } }, required: ['y'] },
            ],
          },
        } as RJSFSchema,
      },
    };
    const uiSchema: UiSchema = {
      ...selectorUiSchema,
      'ui:layoutGrid': { 'ui:row': [{ 'ui:col': ['thing', 'thing.x', 'thing.y'] }] },
    };
    const ref = createFormRef();
    createFormComponent({ ref, schema, uiSchema, initialFormData: { thing: { kind: 'b', y: 'yy' } } });
    const select = screen.getByRole<HTMLSelectElement>('combobox');
    expect(getSelectedOptionValue(select)).toBe('Option B, Y');
    expect(screen.getByLabelText(/^Y field/)).toHaveValue('yy');

    // The data holds `y`, yet the entry picked decides
    await user.selectOptions(select, 'Option A, X');

    expect(getSelectedOptionValue(select)).toBe('Option A, X');
    expect(screen.getByLabelText(/^X field/)).toBeInTheDocument();
    expect(screen.queryByLabelText(/^Y field/)).not.toBeInTheDocument();
    expect(handleOf(ref).getFormData()).toMatchObject({ thing: { kind: 'a' } });
  });

  // `ui:enumDisabled` and the form's `onFocus` name selector values, though the widget offers the options by index
  it('disables by selector value and reports focus with it where options share a selector value (#5930)', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        thing: {
          ...(selectorSchema.properties?.thing as RJSFSchema),
          if: true,
          then: { anyOf: [{ title: 'X' }, { title: 'Y', properties: { y: { type: 'string' } } }] },
        } as RJSFSchema,
      },
    };
    const uiSchema: UiSchema = {
      ...selectorUiSchema,
      thing: { ...selectorCellUiSchema, 'ui:options': { optionsSchemaSelector: 'kind', enumDisabled: ['b'] } },
    };
    const onFocus = vi.fn();
    createFormComponent({ schema, uiSchema, initialFormData: { thing: { kind: 'a' } }, onFocus });
    const select = screen.getByRole<HTMLSelectElement>('combobox');

    expect([...select.options].filter((option) => option.disabled).map((option) => option.textContent)).toEqual([
      'Option B, X',
      'Option B, Y',
    ]);

    await user.click(select);

    expect(onFocus).toHaveBeenLastCalledWith(expect.any(String), 'a');
  });

  // Neither option pins `kind`, so both read `undefined` and the widget offers them by index
  it("shows the option the form selects where the options don't pin the selector property (#5930)", async () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        thing: {
          type: 'object',
          anyOf: [
            { title: 'Option A', properties: { a: { type: 'string', title: 'A' } } },
            { title: 'Option B', properties: { b: { type: 'string', title: 'B' } } },
          ],
        },
      },
    };
    const { onChange } = createFormComponent({ schema, uiSchema: selectorUiSchema, initialFormData: { thing: {} } });
    const select = screen.getByRole<HTMLSelectElement>('combobox');

    await user.selectOptions(select, 'Option B');

    expect(getSelectedOptionValue(select)).toBe('Option B');
    expect(screen.getByLabelText('B')).toBeInTheDocument();
    expect(screen.queryByLabelText('A')).not.toBeInTheDocument();
    // No option pins `kind`, so the switch has no value to write under it
    expect(onChange.mock.lastCall?.[0].formData.thing).not.toHaveProperty('kind');
  });

  // A and A2 share `kind: 'a'`, so the widget offers by index, and C declares `kind` without pinning it
  it("drops the old option's selector value on a switch to an option that declares the selector without pinning it (#5930)", async () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        thing: {
          type: 'object',
          anyOf: [
            {
              title: 'Option A',
              properties: { kind: { type: 'string', const: 'a' }, a: { type: 'string', title: 'A' } },
            },
            {
              title: 'Option A2',
              properties: { kind: { type: 'string', const: 'a' }, a2: { type: 'string', title: 'A2' } },
            },
            { title: 'Option C', properties: { kind: { type: 'string' }, c: { type: 'string', title: 'C' } } },
          ],
        },
      },
    };
    const uiSchema: UiSchema = {
      ...selectorUiSchema,
      'ui:layoutGrid': { 'ui:row': [{ 'ui:col': ['thing', 'thing.a', 'thing.a2', 'thing.c'] }] },
    };
    const { onChange } = createFormComponent({ schema, uiSchema, initialFormData: { thing: { kind: 'a' } } });
    const select = screen.getByRole<HTMLSelectElement>('combobox');

    await user.selectOptions(select, 'Option C');

    expect(getSelectedOptionValue(select)).toBe('Option C');
    expect(screen.getByLabelText('C')).toBeInTheDocument();
    expect(screen.queryByLabelText('A')).not.toBeInTheDocument();
    expect(onChange.mock.lastCall?.[0].formData.thing).not.toHaveProperty('kind');
  });

  // A pins `kind` and C alone doesn't, so the widget offers the options by index
  const loneUnpinnedSchema: RJSFSchema = {
    type: 'object',
    properties: {
      thing: {
        type: 'object',
        anyOf: [
          {
            title: 'Option A',
            properties: { kind: { type: 'string', const: 'a' }, a: { type: 'string', title: 'A' } },
          },
          { title: 'Option C', properties: { kind: { type: 'string' }, c: { type: 'string', title: 'C' } } },
        ],
      },
    },
  };
  const loneUnpinnedUiSchema: UiSchema = {
    ...selectorUiSchema,
    'ui:layoutGrid': { 'ui:row': [{ 'ui:col': ['thing', 'thing.a', 'thing.c'] }] },
  };

  // C alone doesn't pin `kind`, so its selector value, `undefined`, would read as clearing the selection
  it('switches to a lone option that declares the selector without pinning it (#5962)', async () => {
    const onFocus = vi.fn();
    const { onChange } = createFormComponent({
      schema: loneUnpinnedSchema,
      uiSchema: loneUnpinnedUiSchema,
      initialFormData: { thing: { kind: 'a' } },
      onFocus,
    });
    const select = screen.getByRole<HTMLSelectElement>('combobox');
    expect(getSelectedOptionValue(select)).toBe('Option A');

    await user.selectOptions(select, 'Option C');

    expect(onFocus).toHaveBeenCalledWith(expect.any(String), 'a');
    expect(getSelectedOptionValue(select)).toBe('Option C');
    expect(screen.getByLabelText('C')).toBeInTheDocument();
    expect(screen.queryByLabelText('A')).not.toBeInTheDocument();
    expect(onChange.mock.lastCall?.[0].formData).toEqual({ thing: {} });
  });

  // The cleared select's `null` names no option, so it reaches the form's `onBlur` as it is
  it("hands a blur of the cleared selector its `ui:emptyValue`, not the first option's value", async () => {
    const uiSchema: UiSchema = {
      ...loneUnpinnedUiSchema,
      thing: {
        ...selectorCellUiSchema,
        'ui:placeholder': 'None',
        'ui:options': { optionsSchemaSelector: 'kind', emptyValue: null },
      },
    };
    const onBlur = vi.fn();
    createFormComponent({ schema: loneUnpinnedSchema, uiSchema, initialFormData: { thing: { kind: 'a' } }, onBlur });

    await user.selectOptions(screen.getByRole('combobox'), 'None');
    await user.tab();

    expect(onBlur.mock.lastCall).toEqual([expect.any(String), null]);
  });

  // `ui:optgroups` names selector values, though the widget offers the options by index; each `'a'` claims the next
  // option holding it, and C, which pins none, is left out of every group
  it('groups by selector value where the widget offers the options by index', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        thing: {
          type: 'object',
          anyOf: [
            {
              title: 'Option A',
              properties: { kind: { type: 'string', const: 'a' }, a: { type: 'string', title: 'A' } },
            },
            {
              title: 'Option A2',
              properties: { kind: { type: 'string', const: 'a' }, a2: { type: 'string', title: 'A2' } },
            },
            { title: 'Option C', properties: { kind: { type: 'string' }, c: { type: 'string', title: 'C' } } },
          ],
        },
      },
    };
    const uiSchema: UiSchema = {
      ...selectorUiSchema,
      'ui:layoutGrid': { 'ui:row': [{ 'ui:col': ['thing', 'thing.a', 'thing.a2', 'thing.c'] }] },
      thing: {
        ...selectorCellUiSchema,
        'ui:options': { optionsSchemaSelector: 'kind', optgroups: { Pinned: ['a', 'a'] } },
      },
    };
    createFormComponent({ schema, uiSchema, initialFormData: { thing: { kind: 'a' } } });
    const select = screen.getByRole<HTMLSelectElement>('combobox');
    const group = within(screen.getByRole('group', { name: 'Pinned' }));

    expect(group.getAllByRole('option').map((option) => option.textContent)).toEqual(['Option A', 'Option A2']);
    expect(screen.getByRole('option', { name: 'Option C' }).closest('optgroup')).toBeNull();

    await user.selectOptions(select, 'Option A2');

    expect(getSelectedOptionValue(select)).toBe('Option A2');
    expect(screen.getByLabelText('A2')).toBeInTheDocument();
  });

  // The form's sanitize judges a key only the old option declares, as for the option selector (#5812)
  it.each([
    { case: 'drops what its default filled in', typed: '', expected: { kind: 'b' } },
    { case: 'keeps what the user typed', typed: 'q', expected: { kind: 'b', a: 'dq' } },
  ])('$case from a key a selector cell switch leaves to an object taking extra keys', async ({ typed, expected }) => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        thing: {
          type: 'object',
          additionalProperties: true,
          anyOf: [
            {
              title: 'Option A',
              properties: { kind: { type: 'string', const: 'a' }, a: { type: 'string', title: 'A', default: 'd' } },
            },
            {
              title: 'Option B',
              properties: { kind: { type: 'string', const: 'b' }, b: { type: 'string', title: 'B' } },
            },
          ],
        },
      },
    };
    const { onChange } = createFormComponent({
      schema,
      uiSchema: selectorUiSchema,
      initialFormData: { thing: { kind: 'a' } },
    });
    if (typed) {
      await user.type(screen.getByLabelText('A'), typed);
    }

    await user.selectOptions(screen.getByRole('combobox'), 'Option B');

    expect(onChange.mock.lastCall?.[0].formData).toEqual({ thing: expected });
  });

  it('keeps the option shown through a cell edit after transformChange refuses a switch from data naming no option', async () => {
    let refuses = true;
    createFormComponent({
      schema: selectorSchema,
      uiSchema: selectorUiSchema,
      initialFormData: { thing: { kind: 'z', a: 'v' } },
      transformChange: (next, previous) => (refuses ? previous : next),
    });
    await user.selectOptions(screen.getByRole('combobox'), 'Option B');
    refuses = false;

    await user.type(screen.getByLabelText('A'), 'x');

    expect(screen.getByLabelText('A')).toHaveValue('vx');
    expect(screen.queryByLabelText('B')).not.toBeInTheDocument();
  });

  it("shows none of the options' cells once a user clears the selector cell", async () => {
    createFormComponent({
      schema: selectorSchema,
      uiSchema: { ...selectorUiSchema, thing: { ...selectorCellUiSchema, 'ui:placeholder': 'None' } },
      initialFormData: { thing: { kind: 'a' } },
    });
    await user.type(screen.getByLabelText('A'), 'q');

    await user.selectOptions(screen.getByRole('combobox'), 'None');

    expect(screen.queryByLabelText('A')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('B')).not.toBeInTheDocument();
  });

  it('renders the field a named render cell finds, rather than the render', () => {
    createFormComponent({
      schema: optionsSchema,
      uiSchema: {
        'ui:field': 'LayoutGridField',
        'ui:layoutGrid': { 'ui:row': [{ 'ui:col': [{ name: 'thing.a', render: CustomField }] }] },
      },
    });

    expect(screen.getByLabelText('A')).toBeInTheDocument();
    expect(screen.queryByTestId('custom-field')).not.toBeInTheDocument();
  });

  it('shows a render with no name in place of the field its name would find', () => {
    createFormComponent({
      schema: optionsSchema,
      uiSchema: {
        'ui:field': 'LayoutGridField',
        'ui:layoutGrid': { 'ui:row': [{ 'ui:col': [{ name: '', render: CustomField }] }] },
      },
    });

    expect(screen.getByTestId('custom-field')).toBeInTheDocument();
  });
});

describe('a cell in options of the schema the grid is on, whose options render beside the grid', () => {
  const besideSchema: RJSFSchema = {
    type: 'object',
    properties: { x: { type: 'string' } },
    anyOf: [{ properties: { a: { type: 'string' } } }, { properties: { b: { type: 'number' } } }],
  };
  const discriminatedSchema: RJSFSchema = {
    type: 'object',
    discriminator: { propertyName: 'kind' },
    properties: { x: { type: 'string' } },
    oneOf: [
      { properties: { kind: { const: 'a' }, a: { type: 'string' } } },
      { properties: { kind: { const: 'b' }, b: { type: 'number' } } },
    ],
  };
  const besideUiSchema: UiSchema = {
    'ui:field': 'LayoutGridField',
    'ui:layoutGrid': { 'ui:row': [{ 'ui:col': ['x', 'a'] }] },
  };

  it.each<[string, RJSFSchema, GenericObjectType]>([
    ['with no discriminator', besideSchema, { a: 'q' }],
    ['with a discriminator', discriminatedSchema, { kind: 'a', a: 'q' }],
  ])("leaves the option's property to the option, so its input renders once, %s", (_, schema, initialFormData) => {
    const { node } = createFormComponent({ schema, uiSchema: besideUiSchema, initialFormData });

    expect(node.querySelector('#root_x')).toBeInTheDocument();
    expect(node.querySelectorAll('#root_a')).toHaveLength(1);
  });

  it('leaves an extra key to the option whose own options render it, so its input renders once', () => {
    const { node } = createFormComponent({
      schema: {
        type: 'object',
        additionalProperties: { type: 'string' },
        properties: { x: { type: 'string' } },
        anyOf: [
          {
            properties: { a: { type: 'string' } },
            anyOf: [{ properties: { c: { type: 'string' } } }, { properties: { d: { type: 'number' } } }],
          },
          { properties: { b: { type: 'number' } } },
        ],
      },
      uiSchema: { ...besideUiSchema, 'ui:layoutGrid': { 'ui:row': [{ 'ui:col': ['x', 'c'] }] } },
      initialFormData: { a: 'q', c: 'z' },
    });

    expect(node.querySelectorAll('#root_c')).toHaveLength(1);
  });

  it('shows only the option the selector switches to', async () => {
    const { node } = createFormComponent({
      schema: besideSchema,
      uiSchema: besideUiSchema,
      initialFormData: { a: 'q' },
    });

    await user.selectOptions(screen.getByRole('combobox'), 'Option 2');

    expect(node.querySelectorAll('#root_b')).toHaveLength(1);
    expect(node.querySelector('#root_a')).not.toBeInTheDocument();
  });

  it("shows a named render cell's render in place of the option's property", () => {
    createFormComponent({
      schema: discriminatedSchema,
      uiSchema: {
        'ui:field': 'LayoutGridField',
        'ui:layoutGrid': { 'ui:row': [{ 'ui:col': [{ name: 'a', render: CustomField }] }] },
      },
      initialFormData: { kind: 'a', a: 'q' },
    });

    expect(screen.getByTestId('custom-field')).toBeInTheDocument();
  });
});
