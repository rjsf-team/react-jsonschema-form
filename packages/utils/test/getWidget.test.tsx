/** @vitest-environment jsdom */
import type { ForwardedRef } from 'react';
import { createContext, forwardRef, memo } from 'react';
import { render } from '@testing-library/react';

import getWidget, { getWidgetKey } from '../src/getWidget.tsx';
import { getFieldTypeForUiSchema, getFieldTypeForWidget, getWidgetType, resolveWidget } from '../src/index.ts';
import type { GenericObjectType, Registry, RJSFSchema, UiSchema, WidgetProps, Widget } from '../src/index.ts';

const subschema: RJSFSchema = {
  type: 'boolean',
  default: true,
};

const subschemaStr = JSON.stringify(subschema);

const schema: RJSFSchema = {
  type: 'object',
  properties: {
    anObject: {
      type: 'object',
      properties: {
        array: {
          type: 'array',
          default: ['foo', 'bar'],
          items: {
            type: 'string',
          },
        },
        bool: subschema,
      },
    },
  },
};
const schemaStr = JSON.stringify(schema);

const TestRefWidget: Widget = forwardRef<HTMLSpanElement, Partial<WidgetProps>>(
  (props: Partial<WidgetProps>, ref: ForwardedRef<HTMLSpanElement>) => {
    const { id = 'test-id', ...options } = props.options ?? {};
    return (
      <span id={typeof id === 'string' ? id : undefined} {...options} ref={ref}>
        test
      </span>
    );
  },
);

function TestWidget(props: WidgetProps) {
  const { options } = props;
  return <div {...options}>test</div>;
}

function TestWidgetWithDefaultOptions(props: WidgetProps) {
  const { color = 'yellow', ...options } = props.options;
  return (
    <div color={typeof color === 'string' ? color : undefined} {...options}>
      test
    </div>
  );
}

const widgetProps: WidgetProps = {
  id: '',
  name: '',
  autofocus: false,
  disabled: false,
  errorSchema: {},
  onBlur: vi.fn(),
  onChange: vi.fn(),
  onFocus: vi.fn(),
  readonly: false,
  required: false,
  schema: {},
  uiSchema: {},
  options: {},
  value: undefined,
  multiple: false,
  label: '',
  placeholder: '',
  // oxlint-disable-next-line typescript/no-deprecated -- the deprecated prop core still hands a component that doesn't read the plan
  rawErrors: [],
  registry: {} as Registry,
};

describe('getWidget()', () => {
  it('should fail if widget has incorrect type', () => {
    expect(() => getWidget(schema)).toThrow(`Unsupported widget definition: undefined in schema: ${schemaStr}`);
  });

  it('should fail for a type that is not a JSON Schema type', () => {
    const unknownType = { type: 'foo' } as unknown as RJSFSchema;
    expect(() => getWidget(unknownType, 'blabla')).toThrow(`No widget for type 'foo' in schema: {"type":"foo"}`);
  });

  it('should return `SelectWidget` for a null type', () => {
    const registry = { SelectWidget: TestWidget };
    expect(getWidget({ type: 'null', enum: [null] }, 'select', registry)).toBe(TestWidget);
  });

  it('should return a widget for another type a type list names when the resolved type has no such widget', () => {
    const registry = { TextareaWidget: TestWidget, UpDownWidget: TestWidget };
    expect(getWidget({ type: ['null', 'number', 'string'] }, 'textarea', registry)).toBe(TestWidget);
    expect(getWidget({ type: ['null', 'string', 'number'] }, 'updown', registry)).toBe(TestWidget);
  });

  it.each(['checkboxes', 'files'])(
    'should fail for the array widget %s on a type list that resolves to another type',
    (widget) => {
      const union: RJSFSchema = { type: ['null', 'string', 'array'], items: { type: 'string' } };
      expect(() => getWidget(union, widget, { CheckboxesWidget: TestWidget, FileWidget: TestWidget })).toThrow(
        `No widget '${widget}' for type 'string' in schema: ${JSON.stringify(union)}`,
      );
    },
  );

  it('should fail for a null widget on a type list that resolves to array, which would replace the list', () => {
    const union: RJSFSchema = { type: ['array', 'null'], items: { enum: ['a', 'b'] }, uniqueItems: true };
    expect(() => getWidget(union, 'radio', { RadioWidget: TestWidget })).toThrow(
      `No widget 'radio' for type 'array' in schema: ${JSON.stringify(union)}`,
    );
  });

  it.each<[string, RJSFSchema]>([
    ['array', { type: ['array', 'string'], items: { type: 'string' } }],
    ['object', { type: ['null', 'object', 'string'] }],
  ])('should find the widget of another listed type on a type list that resolves to %s', (_, union) => {
    expect(getWidget(union, 'textarea', { TextareaWidget: TestWidget })).toBe(TestWidget);
  });

  it.each<[string, RJSFSchema['items']]>([
    ['enum', { enum: ['a', 'b'] }],
    ['constant oneOf', { oneOf: [{ const: 'a' }, { const: 'b' }] }],
  ])('should fail for a scalar widget on a multi-select over an %s, which keeps only its own widgets', (_, items) => {
    const union: RJSFSchema = { type: ['array', 'string'], items, uniqueItems: true };
    expect(() => getWidget(union, 'radio', { RadioWidget: TestWidget })).toThrow(
      `No widget 'radio' for type 'array' in schema: ${JSON.stringify(union)}`,
    );
    expect(getFieldTypeForWidget(union, 'radio')).toBe('array');
  });

  it.each<[string, RJSFSchema]>([
    ['unique items that are not options', { type: ['array', 'string'], items: { type: 'string' }, uniqueItems: true }],
    ['options that need not be unique', { type: ['array', 'string'], items: { enum: ['a', 'b'] } }],
    ['boolean items', { type: ['array', 'string'], items: true, uniqueItems: true }],
    ['tuple items', { type: ['array', 'string'], items: [{ enum: ['a'] }], uniqueItems: true }],
    [
      'options past a prefixItems tuple',
      { type: ['array', 'string'], prefixItems: [{ type: 'string' }], items: { enum: ['a'] }, uniqueItems: true },
    ],
  ])('should find a scalar widget on a list resolving to array with %s', (_, union) => {
    expect(getWidget(union, 'textarea', { TextareaWidget: TestWidget })).toBe(TestWidget);
  });

  it('should fail for a widget of no listed scalar type on a type list that resolves to object', () => {
    const union: RJSFSchema = { type: ['object', 'array'] };
    expect(() => getWidget(union, 'textarea', { TextareaWidget: TestWidget })).toThrow(
      `No widget 'textarea' for type 'object' in schema: ${JSON.stringify(union)}`,
    );
  });

  // `SchemaField` renders a select over several types through `StringField`, so a `checkbox` would write a `false` no
  // option holds, whatever the order the list names its types in
  it.each<RJSFSchema>([
    { type: ['string', 'boolean'], enum: ['a', true] },
    { type: ['boolean', 'string'], enum: [true, 'a'] },
    { type: ['null', 'boolean', 'string'], enum: [null, true, 'a'] },
  ])('should fail for a widget of one listed type on a select over several: %j', (union) => {
    expect(() => getWidget(union, 'checkbox', { CheckboxWidget: TestWidget })).toThrow(
      `No widget 'checkbox' for type 'string' in schema: ${JSON.stringify(union)}`,
    );
    expect(getWidget(union, 'radio', { RadioWidget: TestWidget })).toBe(TestWidget);
  });

  it('should look a select over a type list naming no known type up by the string field rendering it', () => {
    const union = { type: ['foo', 'bar'], enum: ['a'] } as unknown as RJSFSchema;
    expect(getWidget(union, 'select', { SelectWidget: TestWidget })).toBe(TestWidget);
    expect(() => getWidget(union, 'checkbox', { CheckboxWidget: TestWidget })).toThrow(
      `No widget 'checkbox' for type 'string' in schema: ${JSON.stringify(union)}`,
    );
  });

  it('should return an array widget for a type list that resolves to array', () => {
    const union: RJSFSchema = { type: ['null', 'array', 'string'], items: { type: 'string' } };
    expect(getWidget(union, 'checkboxes', { CheckboxesWidget: TestWidget })).toBe(TestWidget);
  });

  it.each(['toString', 'constructor'])(
    'should find no type for the widget name %s, which no type registers',
    (widget) => {
      expect(getWidgetType({ type: ['null', 'number', 'string'] }, widget)).toBeUndefined();
    },
  );

  it('should fail if no type a type list names has such a widget', () => {
    const union: RJSFSchema = { type: ['null', 'number', 'boolean'] };
    expect(() => getWidget(union, 'textarea', { TextareaWidget: TestWidget })).toThrow(
      `No widget 'textarea' for type 'number' in schema: ${JSON.stringify(union)}`,
    );
  });

  it('should fail if the object type has no such widget', () => {
    expect(() => getWidget(schema, 'blabla')).toThrow(`No widget 'blabla' for type 'object' in schema: ${schemaStr}`);
  });

  it('should return `SelectWidget` for an object type, which a select over object constants renders with', () => {
    const registry = { SelectWidget: TestWidget };
    expect(getWidget(schema, 'select', registry)).toBe(TestWidget);
  });

  it('should return `RadioWidget` for an array select over whole array constants', () => {
    const registry = { RadioWidget: TestWidget };
    expect(getWidget({ type: 'array', oneOf: [{ const: [1] }, { const: [2] }] }, 'radio', registry)).toBe(TestWidget);
    expect(getWidget({ type: 'array', enum: [[1], [2]] }, 'radio', registry)).toBe(TestWidget);
  });

  it.each(['checkboxes', 'files'])('should fail for %s on an array select over whole array constants', (widget) => {
    const schema: RJSFSchema = { type: 'array', enum: [[1, 2], [3]] };
    expect(() => getWidget(schema, widget, { CheckboxesWidget: TestWidget, FileWidget: TestWidget })).toThrow(
      `No widget '${widget}' for type 'array' in schema: ${JSON.stringify(schema)}`,
    );
  });

  it('should fail for a radio on a multi-select array, which would write one item in place of the list', () => {
    const multiSelect: RJSFSchema = { type: 'array', uniqueItems: true, items: { enum: ['a', 'b'] } };
    expect(() => getWidget(multiSelect, 'radio', { RadioWidget: TestWidget })).toThrow(
      `No widget 'radio' for type 'array' in schema: ${JSON.stringify(multiSelect)}`,
    );
  });

  it('should return `CheckboxWidget` for a checkbox on a string with a string const', () => {
    const registry = { CheckboxWidget: TestWidget };
    expect(getWidget({ type: 'string', const: 'foo' }, 'checkbox', registry)).toBe(TestWidget);
  });

  it.each<RJSFSchema>([{ type: 'string' }, { type: 'string', const: 1 }])(
    'should fail for a checkbox on %j, which would write a boolean',
    (stringSchema) => {
      expect(() => getWidget(stringSchema, 'checkbox', { CheckboxWidget: TestWidget })).toThrow(
        `No widget 'checkbox' for type 'string' in schema: ${JSON.stringify(stringSchema)}`,
      );
    },
  );

  it('should fail if schema `type` has no widget property', () => {
    expect(() => getWidget(subschema, 'blabla')).toThrow(
      `No widget 'blabla' for type 'boolean' in schema: ${subschemaStr}`,
    );
  });

  it('should fail if schema has no type property', () => {
    expect(() => getWidget({}, 'blabla')).toThrow(`No widget 'blabla' for type 'undefined' in schema: {}`);
  });

  it('should return widget if in registered widgets', () => {
    const registry = { blabla: TestWidget };
    const TheWidget = getWidget(schema, 'blabla', registry);
    const { asFragment } = render(<TheWidget {...widgetProps} />);
    expect(asFragment()).toMatchSnapshot();
  });

  it('should return `SelectWidget` for boolean type', () => {
    const registry = { SelectWidget: TestWidgetWithDefaultOptions };
    const TheWidget = getWidget(subschema, 'select', registry);
    const { asFragment } = render(<TheWidget {...widgetProps} options={{ color: 'green' }} />);
    expect(asFragment()).toMatchSnapshot();
  });

  it('should return `TimeWidget` for the `iso-time` format', () => {
    const registry = { TimeWidget: TestWidget };
    const TheWidget = getWidget({ type: 'string' }, 'iso-time', registry);
    const { asFragment } = render(<TheWidget {...widgetProps} />);
    expect(asFragment()).toMatchSnapshot();
  });

  it('should return `DateTimeWidget` for the `iso-date-time` format', () => {
    const registry = { DateTimeWidget: TestWidget };
    const TheWidget = getWidget({ type: 'string' }, 'iso-date-time', registry);
    const { asFragment } = render(<TheWidget {...widgetProps} />);
    expect(asFragment()).toMatchSnapshot();
  });

  it('should not fail on correct component', () => {
    const TheWidget = getWidget(schema, TestWidgetWithDefaultOptions);
    const { asFragment } = render(<TheWidget {...widgetProps} />);
    expect(asFragment()).toMatchSnapshot();
  });

  it('should not fail on forwarded ref component', () => {
    const TheWidget = getWidget(schema, TestRefWidget);
    const { asFragment } = render(<TheWidget {...widgetProps} />);
    expect(asFragment()).toMatchSnapshot();
  });

  it('should not fail on memo component', () => {
    const TheWidget = getWidget(schema, memo(TestWidget));
    const { asFragment } = render(<TheWidget {...widgetProps} />);
    expect(asFragment()).toMatchSnapshot();
  });

  it.each(['constructor', 'toString'])('should fail for %s, which no widget is registered under', (name) => {
    expect(() => getWidget(schema, name, {})).toThrow(`No widget '${name}' for type 'object' in schema: ${schemaStr}`);
  });

  it('should fail for a React element, naming what to pass instead', () => {
    const element = <TestWidget {...widgetProps} />;
    const message =
      'Unsupported widget definition: the widget is a React element rather than a component (pass MyWidget, not <MyWidget />) ' +
      `in schema: ${schemaStr}`;
    expect(() => getWidget(schema, element as unknown as Widget)).toThrow(message);
    expect(() => getWidget(schema, 'blabla', { blabla: element as unknown as Widget })).toThrow(message);
  });

  it('should fail for an object that is not a component, such as a context Provider', () => {
    expect(() => getWidget(schema, createContext(null).Provider as unknown as Widget)).toThrow(
      `Unsupported widget definition: object in schema: ${schemaStr}`,
    );
  });
});

describe('getWidgetType()', () => {
  it('should return the resolved type when it has the widget', () => {
    expect(getWidgetType({ type: ['null', 'string', 'number'] }, 'radio')).toBe('string');
  });

  it.each<[string, RJSFSchema['type'], string]>([
    ['textarea', ['null', 'number', 'string'], 'string'],
    ['TextareaWidget', ['null', 'number', 'string'], 'string'],
    ['updown', ['string', 'number'], 'number'],
    ['checkbox', ['number', 'boolean'], 'boolean'],
    ['CheckboxWidget', ['integer', 'boolean'], 'boolean'],
    ['checkbox', ['string', 'boolean'], 'boolean'],
  ])('should return the listed type that has the widget %s on %j', (widget, type, expected) => {
    expect(getWidgetType({ type }, widget)).toBe(expected);
  });

  it.each<[string, RJSFSchema, string]>([
    ['textarea', { type: ['null', 'object', 'string'] }, 'string'],
    ['textarea', { type: ['null', 'array', 'string'], items: { type: 'string' } }, 'string'],
    ['updown', { type: ['object', 'number'] }, 'number'],
    ['radio', { type: ['object', 'string'] }, 'object'],
    ['checkboxes', { type: ['array', 'string'], items: { type: 'string' } }, 'array'],
    ['checkbox', { type: ['string', 'boolean'], const: 'foo' }, 'string'],
    ['checkbox', { type: ['number', 'string'], const: 'foo' }, 'string'],
    // A boolean the list resolves to has a checkbox of its own
    ['checkbox', { type: ['boolean', 'string'], const: 'foo' }, 'boolean'],
  ])('should give the %s on %j the type whose field renders it', (widget, schema, expected) => {
    expect(getWidgetType(schema, widget)).toBe(expected);
  });

  it.each<[string, RJSFSchema]>([
    ['textarea', { type: ['null', 'object', 'array'] }],
    ['checkboxes', { type: ['null', 'string', 'array'], items: { type: 'string' } }],
    ['radio', { type: ['array', 'null'], items: { enum: ['a', 'b'] }, uniqueItems: true }],
    ['textarea', { type: ['null', 'number', 'boolean'] }],
    ['MyWidget', { type: ['null', 'number', 'string'] }],
    ['text', { type: 'foo' } as unknown as RJSFSchema],
    ['text', {}],
  ])('should return undefined when no type the schema allows has the widget %s: %j', (widget, schema) => {
    expect(getWidgetType(schema, widget)).toBeUndefined();
  });

  it.each<[string, RJSFSchema, string]>([
    ['radio', { type: ['string', 'boolean'], enum: ['a', true] }, 'string'],
    ['SelectWidget', { type: ['null', 'boolean', 'string'], enum: [null, true, 'a'] }, 'string'],
    ['radio', { type: ['string', 'object'], enum: ['x', { a: 1 }] }, 'string'],
    ['select', { type: ['null', 'array', 'string'], enum: [null, ['a'], 'x'] }, 'string'],
    ['hidden', { type: ['null'], enum: [null] }, 'string'],
    ['checkbox', { type: ['null', 'boolean'], enum: [null, true, false] }, 'boolean'],
    ['textarea', { type: ['string', 'null'], enum: ['a', null] }, 'string'],
    ['radio', { type: ['array', 'null'], enum: [[1], null] }, 'array'],
    ['checkboxes', { type: ['array', 'null'], items: { type: 'string' }, enum: [] }, 'array'],
    ['textarea', { type: ['string', 'integer'], enum: ['a', 'b'] }, 'string'],
    ['TextareaWidget', { type: ['number', 'string'], enum: [1, 'a'] }, 'string'],
  ])('should return the type of the field rendering the select with the widget %s: %j', (widget, schema, expected) => {
    expect(getWidgetType(schema, widget)).toBe(expected);
  });

  it.each<[string, RJSFSchema]>([
    ['checkbox', { type: ['string', 'boolean'], enum: ['a', true] }],
    ['updown', { type: ['number', 'string'], enum: [1, 'a'] }],
    ['range', { type: ['integer', 'number'], enum: [1, 2.5] }],
    ['checkboxes', { type: ['array', 'null'], enum: [[1], null] }],
    ['textarea', { type: ['object', 'string'], enum: [{ a: 1 }, 'x'] }],
    ['textarea', { type: ['string', 'object'], enum: ['x', { a: 1 }] }],
    ['file', { type: ['array', 'string'], enum: [['a'], 'x'] }],
  ])('should return undefined for a widget the field rendering the select has none of %s: %j', (widget, schema) => {
    expect(getWidgetType(schema, widget)).toBeUndefined();
  });

  it('should treat an array select over whole array constants as a whole-value select', () => {
    expect(getWidgetType({ type: 'array', enum: [[1], [2]] }, 'radio')).toBe('array');
    expect(getWidgetType({ type: 'array', enum: [[1], [2]] }, 'checkboxes')).toBeUndefined();
  });
});

describe('getWidgetKey()', () => {
  it('should return a registered name as its own key', () => {
    expect(getWidgetKey({ type: 'string' }, 'MyWidget', { MyWidget: TestRefWidget })).toBe('MyWidget');
  });

  it('should return a registered name over the alias it spells', () => {
    expect(getWidgetKey({ type: 'string' }, 'text', { text: TestRefWidget })).toBe('text');
  });

  it("should return the key an alias stands for on the schema's type", () => {
    expect(getWidgetKey({ type: 'string' }, 'textarea')).toBe('TextareaWidget');
    expect(getWidgetKey({ type: 'boolean' }, 'checkbox')).toBe('CheckboxWidget');
    expect(getWidgetKey({ type: 'string', const: 'foo' }, 'checkbox')).toBe('CheckboxWidget');
    expect(getWidgetKey({ type: 'array', items: { type: 'string' } }, 'files')).toBe('FileWidget');
  });

  it('should return the key an alias stands for on another type a type list names', () => {
    expect(getWidgetKey({ type: ['null', 'number', 'string'] }, 'textarea')).toBe('TextareaWidget');
  });

  it('should return undefined where getWidget() throws', () => {
    expect(getWidgetKey({ type: 'string' }, 'updown')).toBeUndefined();
    expect(getWidgetKey({ type: 'string' }, 'Unregistered')).toBeUndefined();
    expect(getWidgetKey({}, 'text')).toBeUndefined();
    expect(getWidgetKey({ type: 'string' }, 'constructor')).toBeUndefined();
  });

  it('should not return a registered name for a widget that is not registered', () => {
    expect(getWidgetKey({ type: 'string' }, 'TextWidget')).toBeUndefined();
  });
});

describe('getFieldTypeForWidget()', () => {
  it.each<[RJSFSchema, unknown, string | undefined]>([
    [{ type: 'number' }, 'textarea', 'number'],
    [{ type: ['null', 'number', 'string'] }, 'textarea', 'string'],
    [{ type: ['null', 'number', 'string'] }, undefined, 'number'],
    [{ type: ['string', 'boolean'] }, 'toggle', 'string'],
    [{ type: ['number', 'boolean'] }, 'checkbox', 'boolean'],
    [{ type: ['number', 'boolean'] }, TestWidget, 'number'],
    [{ type: ['string', 'boolean'] }, 'select', 'boolean'],
    [{ type: ['null', 'number', 'boolean'] }, 'radio', 'boolean'],
    [{ type: ['string', 'boolean'] }, 'SelectWidget', 'boolean'],
    [{ type: ['object', 'boolean'] }, 'select', 'object'],
    [{ type: ['null', 'boolean', 'string'], enum: [null, true, 'a'] }, 'checkbox', 'string'],
    [{ type: ['null', 'boolean'], enum: [null, true] }, undefined, 'boolean'],
    [{ type: ['number', 'string'], format: 'date' }, undefined, 'number'],
    [{ type: ['number', 'string'], format: 'date' }, 'date', 'string'],
    [{ type: ['string', 'null'] }, 'updown', 'string'],
    [{ type: ['null', 'string'], enum: [null, 'a'] }, undefined, 'string'],
    [{ type: ['null'], enum: [null] }, undefined, 'string'],
    [{ type: ['null'] }, 'textarea', 'null'],
    [{ type: ['object', 'array'], enum: [{}, []] }, undefined, 'string'],
    [{ type: ['integer', 'foo'], enum: [1, 2] } as unknown as RJSFSchema, undefined, 'integer'],
    [{}, 'text', undefined],
  ])('should return the type of the field rendering %j with the widget %s', (schema, widget, expected) => {
    expect(getFieldTypeForWidget(schema, widget)).toBe(expected);
  });

  describe('with a registered widget', () => {
    const schema: RJSFSchema = { type: ['null', 'number', 'string'] };
    it('should read an alias the form registers as its own widget, which picks no other type', () => {
      expect(getFieldTypeForWidget(schema, 'textarea', { textarea: TestWidget })).toBe('number');
    });
    it('should still pick the type of a built-in the form replaces under its registered name', () => {
      expect(getFieldTypeForWidget(schema, 'TextareaWidget', { TextareaWidget: TestWidget })).toBe('string');
    });
    it('should still read an alias the form registers nothing under as the built-in', () => {
      expect(getFieldTypeForWidget(schema, 'textarea', { TextareaWidget: TestWidget })).toBe('string');
    });
    it.each<[RJSFSchema['type'], string]>([
      [['string', 'boolean'], 'string'],
      [['number', 'boolean'], 'number'],
    ])(
      'should keep the type %j names first for a select alias the form registers its own widget under',
      (type, expected) => {
        expect(getFieldTypeForWidget({ type }, 'select', { select: TestWidget })).toBe(expected);
      },
    );
    it('should still render a select through its field', () => {
      expect(
        getFieldTypeForWidget({ type: ['null', 'boolean', 'string'], enum: [null, true, 'a'] }, 'radio', {
          radio: TestWidget,
        }),
      ).toBe('string');
    });
  });

  describe('with a value', () => {
    const objectList: RJSFSchema = { type: ['null', 'object', 'string'] };
    const arrayList: RJSFSchema = { type: ['array', 'string'], items: { type: 'string' } };
    it.each<[RJSFSchema, unknown, string]>([
      [objectList, { a: 'x' }, 'object'],
      [objectList, 'hello', 'string'],
      [objectList, null, 'string'],
      [objectList, undefined, 'string'],
      [arrayList, ['a'], 'array'],
      [arrayList, 'hello', 'string'],
    ])('should give a textarea on %j holding %j the type %s', (schema, value, expected) => {
      expect(getFieldTypeForWidget(schema, 'textarea', undefined, value)).toBe(expected);
    });
    it('should leave a list resolving to a scalar to the widget whatever it holds', () => {
      expect(getFieldTypeForWidget({ type: ['number', 'string', 'object'] }, 'textarea', undefined, { a: 'x' })).toBe(
        'string',
      );
    });
  });
});

describe('getFieldTypeForUiSchema()', () => {
  const schema: RJSFSchema = { type: ['null', 'number', 'string'] };
  it("should return the type of the field rendering the field's own ui:widget", () => {
    expect(getFieldTypeForUiSchema(schema, { 'ui:widget': 'textarea' })).toBe('string');
    expect(getFieldTypeForUiSchema(schema, { 'ui:options': { widget: 'textarea' } })).toBe('string');
  });
  it('should read the registered widgets and the value', () => {
    const uiSchema: UiSchema = { 'ui:widget': 'textarea' };
    expect(getFieldTypeForUiSchema(schema, uiSchema, { textarea: TestWidget })).toBe('number');
    expect(getFieldTypeForUiSchema({ type: ['object', 'string'] }, uiSchema, undefined, {})).toBe('object');
  });
  it('should resolve the schema type without a uiSchema, or ignoring ui:globalOptions', () => {
    // Untyped, as a JSON uiSchema is, since `widget` is an option RJSF reads only per field
    const globalOptions: GenericObjectType = { widget: 'textarea' };
    expect(getFieldTypeForUiSchema(schema)).toBe('number');
    expect(getFieldTypeForUiSchema(schema, { 'ui:globalOptions': globalOptions })).toBe('number');
  });
});

describe('resolveWidget()', () => {
  it('should return the widget getWidget() resolves as Widget', () => {
    expect(resolveWidget(subschema, 'select', { SelectWidget: TestWidget })).toEqual({ Widget: TestWidget });
    expect(resolveWidget(schema, TestWidget)).toEqual({ Widget: TestWidget });
  });

  it('should throw the error getWidget() throws', () => {
    expect(() => resolveWidget(schema)).toThrow(`Unsupported widget definition: undefined in schema: ${schemaStr}`);
  });
});
