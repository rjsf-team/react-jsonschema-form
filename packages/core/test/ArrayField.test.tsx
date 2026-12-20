import type { MouseEvent } from 'react';
import { startTransition, StrictMode, useEffect, useId, useLayoutEffect, useState } from 'react';
import {
  englishStringTranslator,
  fieldLabelId,
  isPlainObject,
  noop,
  toInputValue,
  TranslatableString,
} from '@rjsf/utils';
import type {
  ArrayFieldItemCollapseTemplateProps,
  ArrayFieldTemplateProps,
  ArrayFieldItemButtonsTemplateProps,
  ArrayFieldItemTemplateProps,
  DescriptionFieldProps,
  ErrorSchema,
  FieldPath,
  FieldProps,
  GenericObjectType,
  IconButtonProps,
  PartPlacement,
  RJSFSchema,
  TitleFieldProps,
  UiSchema,
  ValidatorType,
  WidgetProps,
  FormValidation,
} from '@rjsf/utils';
import validator, { customizeValidator } from '@rjsf/validator-ajv8';
import { act, render, screen, waitFor } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { Ajv2019 } from 'ajv/dist/2019.js';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { flushSync } from 'react-dom';

import ArrayField from '../src/components/fields/ArrayField.tsx';
import SchemaField from '../src/components/fields/SchemaField.tsx';
import CoreArrayFieldItemButtonsTemplate from '../src/components/templates/ArrayFieldItemButtonsTemplate.tsx';
import Form, { ArrayFieldItemCollapseTemplate, withTheme } from '../src/index.ts';
import type { IChangeEvent } from '../src/index.ts';
import {
  AcceptingParent,
  createFormComponent,
  createFormRef,
  createParentLog,
  elementOf,
  expectToHaveBeenCalledWithFormData,
  fieldErrorsById,
  handleOf,
  input,
  ListeningParent,
  reportedBy,
  submitForm,
} from './testUtils.tsx';
import { TextWidgetTest } from './TextWidgetTest.tsx';

const user = userEvent.setup();

const ArrayKeyDataAttr = 'data-rjsf-itemkey';
const rowKeys = (node: Element) =>
  Array.from(node.querySelectorAll(`[${ArrayKeyDataAttr}]`)).map((row) => row.getAttribute(ArrayKeyDataAttr));
const ExposedArrayKeyItemTemplate = function ExposedArrayKeyItemTemplate(props: ArrayFieldItemTemplateProps) {
  return (
    <div className='rjsf-array-item' data-rjsf-itemkey={props.itemKey}>
      <div>{props.children}</div>
      {(props.buttonsProps.hasMoveUp || props.buttonsProps.hasMoveDown) && (
        <button type='button' className='rjsf-array-item-move-down' onClick={props.buttonsProps.onMoveDownItem}>
          Down
        </button>
      )}
      {(props.buttonsProps.hasMoveUp || props.buttonsProps.hasMoveDown) && (
        <button type='button' className='rjsf-array-item-move-up' onClick={props.buttonsProps.onMoveUpItem}>
          Up
        </button>
      )}
      {props.buttonsProps.hasCopy && (
        <button type='button' className='rjsf-array-item-copy' onClick={props.buttonsProps.onCopyItem}>
          Copy
        </button>
      )}
      {props.buttonsProps.hasRemove && (
        <button type='button' className='rjsf-array-item-remove' onClick={props.buttonsProps.onRemoveItem}>
          Remove
        </button>
      )}
      <hr />
    </div>
  );
};

const ExposedArrayKeyTemplate = function ExposedArrayKeyTemplate(props: ArrayFieldTemplateProps) {
  return (
    <div className='array'>
      {props.items}
      {props.canAdd && (
        <div>
          <button type='button' className='rjsf-array-item-add' onClick={props.onAddClick}>
            Add New
          </button>
        </div>
      )}
    </div>
  );
};

const CustomOnAddClickItemTemplate = function CustomOnAddClickItemTemplate(props: ArrayFieldItemTemplateProps) {
  return (
    <div className='rjsf-array-item'>
      <div>{props.children}</div>
    </div>
  );
};

const CustomOnAddClickTemplate = function CustomOnAddClickTemplate(props: ArrayFieldTemplateProps) {
  return (
    <div className='array'>
      {props.items}
      {props.canAdd && (
        <div>
          <button type='button' className='rjsf-array-item-add' onClick={() => props.onAddClick()}>
            Add New
          </button>
        </div>
      )}
    </div>
  );
};

const ArrayFieldTestItemButtonsTemplate = (props: ArrayFieldItemButtonsTemplateProps) => {
  const {
    disabled,
    hasCopy,
    hasMoveDown,
    hasMoveUp,
    hasRemove,
    style,
    onAddItem,
    onCopyItem,
    onRemoveItem,
    onMoveDownItem,
    onMoveUpItem,
    readonly,
  } = props;
  return (
    <>
      {hasMoveDown && (
        <button type='button' title='move-down' style={style} disabled={disabled || readonly} onClick={onMoveDownItem}>
          move down
        </button>
      )}
      {hasMoveUp && (
        <button type='button' title='move-up' style={style} disabled={disabled || readonly} onClick={onMoveUpItem}>
          move up
        </button>
      )}
      {hasCopy && (
        <button type='button' title='copy' style={style} disabled={disabled || readonly} onClick={onCopyItem}>
          copy
        </button>
      )}
      {hasRemove && (
        <button type='button' title='remove' style={style} disabled={disabled || readonly} onClick={onRemoveItem}>
          remove
        </button>
      )}
      {hasMoveDown && (
        <button type='button' title='insert' style={style} disabled={disabled || readonly} onClick={onAddItem}>
          insert
        </button>
      )}
    </>
  );
};

const ArrayFieldTestItemTemplate = (props: ArrayFieldItemTemplateProps) => {
  const { children, buttonsProps, className, hasToolbar } = props;
  const btnStyle = {
    flex: 1,
    paddingLeft: 6,
    paddingRight: 6,
    fontWeight: 'bold',
  };
  return (
    <div className={className}>
      <div className={hasToolbar ? 'col-xs-9' : 'col-xs-12'}>{children}</div>
      {hasToolbar && (
        <div className='col-xs-3 array-item-toolbox'>
          <div
            className='btn-group'
            style={{
              display: 'flex',
              justifyContent: 'space-around',
            }}
          >
            <ArrayFieldTestItemButtonsTemplate {...buttonsProps} style={btnStyle} />
          </div>
        </div>
      )}
    </div>
  );
};

const ArrayFieldTest = (props: FieldProps<unknown[]>) => {
  const onChangeTest = (newFormData: unknown, path: FieldPath, errorSchema?: ErrorSchema<unknown[]>, id?: string) => {
    let newErrorSchema = errorSchema;
    if (newFormData !== 'Appie') {
      newErrorSchema = {
        __errors: ['Value must be "Appie"'],
      };
    }
    props.onChange(newFormData, path, newErrorSchema, id);
  };
  return <ArrayField {...props} onChange={onChangeTest} />;
};

const mockFileReader = {
  set onload(fn: (event: { target: { result: string } }) => void) {
    fn({ target: { result: 'data:text/plain;base64,x=' } });
  },
  readAsDataURL() {},
} as unknown as FileReader;

describe('ArrayField', () => {
  // oxlint-disable-next-line typescript/no-deprecated -- exercises the deprecated prop a component without a plan reads
  const CustomComponent = (props: WidgetProps) => <div id='custom'>{props.rawErrors}</div>;
  const CustomArrayTemplate = (props: ArrayFieldTemplateProps) => (
    // oxlint-disable-next-line typescript/no-deprecated -- the test pins that this deprecated prop still arrives
    <div id='custom'>{props.rawErrors}</div>
  );

  const CustomSelectComponent = (props: WidgetProps) => (
    <select>
      {Array.isArray(props.value) &&
        props.value.map((item: unknown, index: number) => (
          // oxlint-disable-next-line react/no-array-index-key
          <option key={index} id='custom-select'>
            {String(item)}
          </option>
        ))}
    </select>
  );
  beforeAll(() => {
    // oxlint-disable-next-line prefer-arrow-callback -- arrow functions can't be constructors (new FileReader())
    vi.spyOn(window, 'FileReader').mockImplementation(function mockFileReaderFactory() {
      return mockFileReader;
    });
  });

  describe('an item that allows no value (#6085)', () => {
    function ItemField({ id }: FieldProps) {
      return <input id={id} />;
    }
    const lists: [string, RJSFSchema, UiSchema, string[], string][] = [
      ['whose items is false', { type: 'array', items: false }, { items: { 'ui:field': ItemField } }, ['a'], 'root_0'],
      [
        'at a tuple position that is false',
        { type: 'array', prefixItems: [false], items: false },
        { prefixItems: [{ 'ui:field': ItemField }] },
        ['a'],
        'root_0',
      ],
      [
        'past a tuple whose additionalItems is false',
        { type: 'array', items: [{ type: 'string' }], additionalItems: false },
        { additionalItems: { 'ui:field': ItemField } },
        ['a', 'b'],
        'root_1',
      ],
      [
        'past a tuple whose unevaluatedItems is false',
        { type: 'array', prefixItems: [{ type: 'string' }], unevaluatedItems: false },
        { items: { 'ui:field': ItemField } },
        ['a', 'b'],
        'root_1',
      ],
    ];

    it.each(lists)(
      'renders the ui:field of an item %s, since its row stays for the user to remove',
      (_, schema, uiSchema, formData, id) => {
        const { node } = createFormComponent({ schema, uiSchema, formData });

        expect(node.querySelector(`input#${id}`)).not.toBeNull();
      },
    );

    it.each(lists)(
      'renders the fallback UI of an item %s, since its row stays for the user to remove',
      (_, schema, _uiSchema, formData, id) => {
        const { node } = createFormComponent({ schema, formData, useFallbackUiForUnsupportedType: true });

        expect(node.querySelector(`#${id}__internalTypeSelector`)).not.toBeNull();
      },
    );

    it.each(lists)(
      'renders the unsupported-field message in the row of an item %s',
      (_, schema, _uiSchema, formData, id) => {
        const { node } = createFormComponent({ schema, formData });

        expect(node.querySelectorAll('.rjsf-array-item')).toHaveLength(formData.length);
        expect(node.querySelector('.rjsf-unsupported-field')).toHaveTextContent(`for field ${id}:`);
      },
    );

    it('keeps the ui:field of an item whose own value its then rejects', () => {
      const { node } = createFormComponent({
        schema: { type: 'array', items: { if: { const: 'b' }, then: false } },
        uiSchema: { items: { 'ui:field': ItemField } },
        formData: ['b'],
      });

      expect(node.querySelector('input#root_0')).not.toBeNull();
    });

    it('keeps the fallback UI, input included, of an item whose own value its then rejects', () => {
      const { node } = createFormComponent({
        schema: { type: 'array', items: { if: { const: 'b' }, then: false } },
        formData: ['b'],
        useFallbackUiForUnsupportedType: true,
      });

      expect(node.querySelector('#root_0__internalTypeSelector')).not.toBeNull();
      expect(node.querySelector('input#root_0')).toHaveValue('b');
    });

    it('keeps the option selector of an untyped item with oneOf options whose else is false', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'array',
          items: {
            oneOf: [
              { title: 'A', type: 'object', properties: { a: { type: 'string' } } },
              { title: 'B', type: 'object', properties: { b: { type: 'string' } } },
            ],
            if: { required: ['a'] },
            else: false,
          },
        },
        formData: [{}],
      });

      expect(node.querySelector('select#root_0__oneof_select')).not.toBeNull();
      expect(node.querySelector('input#root_0_a')).not.toBeNull();
    });
  });

  describe('Unsupported array schema', () => {
    it('should warn on missing items descriptor', () => {
      const { node } = createFormComponent({ schema: { type: 'array' } });

      expect(node.querySelector('.rjsf-unsupported-field')).toHaveTextContent('Missing items definition');
    });

    it('should draw a titled missing-items box inside the fieldset its title is the legend of, with no browser border (#5562)', () => {
      const { node } = createFormComponent({ schema: { type: 'array', title: 'List' } });

      const fieldset = node.querySelector('.rjsf-field-array > fieldset');
      expect(fieldset?.firstElementChild?.tagName).toBe('LEGEND');
      expect(fieldset).toContainElement(node.querySelector('.rjsf-unsupported-field'));
      expect(fieldset).toHaveStyle({ borderStyle: 'none', margin: '0px', padding: '0px' });
    });

    it('should be able to be overwritten with a custom UnsupportedField component', () => {
      const CustomUnsupportedField = function CustomUnsupportedField() {
        return <span id='custom'>Custom UnsupportedField</span>;
      };

      const templates = { UnsupportedFieldTemplate: CustomUnsupportedField };
      const { node } = createFormComponent({
        schema: { type: 'array' },
        templates,
      });

      expect(node.querySelectorAll('#custom')[0]).toHaveTextContent('Custom UnsupportedField');
    });
  });

  describe('Malformed nested array formData', () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        foo: {
          type: 'array',
          items: { type: 'string' },
        },
      },
    };

    it('should contain no field in the list when nested array formData is explicitly null', () => {
      const { node } = createFormComponent({
        schema,
        initialFormData: { foo: null },
      });
      expect(node.querySelectorAll('.rjsf-field-string')).toHaveLength(0);
    });
  });

  describe('Nullable array formData', () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        foo: {
          type: ['array', 'null'],
          items: { type: 'string' },
        },
      },
    };

    it('should contain no field in the list when nested array formData is explicitly null', () => {
      const { node } = createFormComponent({
        schema,
        initialFormData: { foo: null },
      });
      expect(node.querySelectorAll('.rjsf-field-string')).toHaveLength(0);
    });
    it('should contain a field in the list when nested array formData is a single item', () => {
      const { node } = createFormComponent({
        schema,
        initialFormData: { foo: ['test'] },
      });
      expect(node.querySelectorAll('.rjsf-field-string')).toHaveLength(1);
    });

    // A list naming `array` among several non-null types resolves to it, so the fixed items field is handed the `null`
    it.each<[string, unknown]>([
      ['a null', null],
      ['a string', 'abc'],
    ])('should render a fixed items list with no items for a type list holding %s', (_, foo) => {
      const { node } = createFormComponent({
        schema: {
          type: 'object',
          properties: { foo: { type: ['null', 'array', 'string'], items: [{ type: 'string' }, { type: 'number' }] } },
        },
        initialFormData: { foo },
      });
      expect(node.querySelector('#root_foo')).toHaveClass('rjsf-field-array-fixed-items');
      expect(node.querySelector('#root_foo_0')).not.toBeInTheDocument();
    });

    it('should select only the checked option of a multi-select holding null', async () => {
      const { node, onChange } = createFormComponent({
        schema: {
          type: 'object',
          properties: {
            foo: { type: ['null', 'array'], uniqueItems: true, items: { type: 'string', enum: ['a', 'b'] } },
          },
        },
        uiSchema: { foo: { 'ui:widget': 'checkboxes' } },
        initialFormData: { foo: null },
      });
      await user.click(node.querySelectorAll('#root_foo input[type=checkbox]')[0]);
      expectToHaveBeenCalledWithFormData(onChange, { foo: ['a'] }, 'root_foo');
    });
  });

  describe('List of inputs', () => {
    const schema: RJSFSchema = {
      type: 'array',
      title: 'my list',
      description: 'my description',
      items: { type: 'string' },
    };

    it('should render a fieldset', () => {
      const { node } = createFormComponent({ schema });

      const fieldset = node.querySelectorAll('fieldset');
      expect(fieldset).toHaveLength(1);
      expect(fieldset[0]).toHaveAttribute('id', 'root');
    });

    it('should render a fieldset legend', () => {
      const { node } = createFormComponent({ schema });

      const legend = node.querySelector('fieldset > legend');

      expect(legend).toHaveTextContent('my list');
      expect(legend).toContainElement(node.querySelector('#root__title'));
    });

    it('should render a description', () => {
      const { node } = createFormComponent({ schema });

      const description = node.querySelector('fieldset > .rjsf-field-description');

      expect(description).toHaveTextContent('my description');
      expect(description).toHaveAttribute('id', 'root__description');
    });

    it('should not render a description when label is false', () => {
      const { node } = createFormComponent({
        schema,
        uiSchema: { 'ui:label': false },
      });

      const description = node.querySelector('fieldset > .rjsf-field-description');

      expect(description).toBeNull();
    });

    it('should render a hidden list', () => {
      const { node } = createFormComponent({
        schema,
        uiSchema: {
          'ui:widget': 'hidden',
        },
      });
      expect(node.querySelector('div[hidden] > fieldset')).toBeInTheDocument();
    });

    it('renders a hidden multi-select as its items joined with commas, as a native submit sends them', () => {
      const { node } = createFormComponent({
        schema: { type: 'array', uniqueItems: true, items: { type: 'string', enum: ['a', 'b', 'c'] } },
        uiSchema: { 'ui:widget': 'hidden' },
        initialFormData: ['a', 'b'],
      });
      expect(node.querySelector('input[type=hidden]')).toHaveValue('a,b');
    });

    it('should render a customized title', () => {
      const CustomTitleField = ({ title }: TitleFieldProps) => <div id='custom'>{title}</div>;

      const { node } = createFormComponent({
        schema,
        templates: { TitleFieldTemplate: CustomTitleField },
      });
      expect(node.querySelector('fieldset > #custom')).toHaveTextContent('my list');
    });

    it('should render a customized description', () => {
      const CustomDescriptionField = ({ description }: DescriptionFieldProps) => <div id='custom'>{description}</div>;

      const { node } = createFormComponent({
        schema,
        templates: {
          DescriptionFieldTemplate: CustomDescriptionField,
        },
      });
      expect(node.querySelector('fieldset > #custom')).toHaveTextContent('my description');
    });

    it('should render a customized file widget', () => {
      const { node } = createFormComponent({
        schema,
        uiSchema: {
          'ui:widget': 'files',
        },
        widgets: { FileWidget: CustomComponent },
      });
      expect(node.querySelector('#custom')).toBeInTheDocument();
    });

    it('should pass uiSchema to normal array field', () => {
      const { node } = createFormComponent({
        schema,
        uiSchema: {
          items: {
            'ui:placeholder': 'Placeholder...',
          },
        },
        initialFormData: ['foo', 'barr'],
      });

      expect(node.querySelectorAll("input[placeholder='Placeholder...']")).toHaveLength(2);
    });

    it('should pass parentUiSchema to ArrayFieldItemTemplate', () => {
      const ParentUiSchemaItemTemplate = (props: ArrayFieldItemTemplateProps) => (
        <div className='custom-item' data-has-parent-uischema={props.parentUiSchema ? 'true' : 'false'}>
          {props.children}
        </div>
      );

      const { node } = createFormComponent({
        schema,
        uiSchema: {
          'ui:classNames': 'my-array',
        },
        templates: {
          ArrayFieldItemTemplate: ParentUiSchemaItemTemplate,
        },
        initialFormData: ['foo'],
      });

      const item = node.querySelector('.custom-item');
      expect(item).toHaveAttribute('data-has-parent-uischema', 'true');
    });

    it('should pass rawErrors down to custom array field templates', async () => {
      const schema: RJSFSchema = {
        type: 'array',
        title: 'my list',
        description: 'my description',
        items: { type: 'string' },
        minItems: 2,
      };

      const { node } = createFormComponent({
        schema,
        templates: {
          ArrayFieldTemplate: CustomArrayTemplate,
        },
        initialFormData: [1],
        liveValidate: 'onChange',
      });

      // trigger the errors by submitting the form
      await submitForm(node, user);

      const matches = node.querySelectorAll('#custom');
      expect(matches).toHaveLength(1);
      expect(matches[0]).toHaveTextContent('must NOT have fewer than 2 items');
    });

    it('should contain no field in the list by default', () => {
      const { node } = createFormComponent({ schema });

      expect(node.querySelectorAll('.rjsf-field-string')).toHaveLength(0);
    });

    it('should have an add button', () => {
      const { node } = createFormComponent({ schema });

      expect(node.querySelector('.rjsf-array-item-add')).not.toBeNull();
    });

    it('should not have an add button if addable is false', () => {
      const { node } = createFormComponent({
        schema,
        uiSchema: { 'ui:options': { addable: false } },
      });

      expect(node.querySelector('.rjsf-array-item-add')).toBeNull();
    });

    it('should add a new field when clicking the add button', async () => {
      const { node } = createFormComponent({ schema });

      await user.click(elementOf(node, '.rjsf-array-item-add'));

      expect(node.querySelectorAll('.rjsf-field-string')).toHaveLength(1);
    });

    it('should assign new keys/ids when clicking the add button', async () => {
      const { node } = createFormComponent({
        schema,
        templates: { ArrayFieldTemplate: ExposedArrayKeyTemplate, ArrayFieldItemTemplate: ExposedArrayKeyItemTemplate },
      });

      await user.click(elementOf(node, '.rjsf-array-item-add'));

      expect(node.querySelector('.rjsf-array-item')).toHaveAttribute(ArrayKeyDataAttr);
    });

    it('keys the rows it renders from the data alike on every render, in StrictMode too', () => {
      const keyedForm = () => (
        <StrictMode>
          <Form
            schema={schema}
            validator={validator}
            initialFormData={['a', 'b']}
            templates={{
              ArrayFieldTemplate: ExposedArrayKeyTemplate,
              ArrayFieldItemTemplate: ExposedArrayKeyItemTemplate,
            }}
          />
        </StrictMode>
      );
      const first = render(keyedForm());
      const second = render(keyedForm());

      // Rendering makes the rows' keys from the field's own id and the data alone, so it is pure: no count kept outside
      // the render moves, and the second form keys its rows as the first does but for the field's id
      const withoutFieldId = (keys: (string | null)[]) => keys.map((key) => key?.split('-').slice(-2).join('-'));
      expect(withoutFieldId(rowKeys(first.container))).toEqual(withoutFieldId(rowKeys(second.container)));
      expect(new Set(rowKeys(first.container)).size).toBe(2);
    });

    it('keys every row apart from the rows of other arrays, nested in it or in another form', async () => {
      const nestedSchema: RJSFSchema = {
        type: 'array',
        items: { type: 'object', properties: { inner: { type: 'array', items: { type: 'string' } } } },
      };
      const templates = {
        ArrayFieldTemplate: ExposedArrayKeyTemplate,
        ArrayFieldItemTemplate: ExposedArrayKeyItemTemplate,
      };
      const { container } = render(
        <>
          <Form
            schema={nestedSchema}
            validator={validator}
            initialFormData={[{ inner: ['a', 'b'] }]}
            templates={templates}
          />
          <Form
            schema={nestedSchema}
            validator={validator}
            initialFormData={[{ inner: ['c'] }]}
            templates={templates}
            idPrefix='other'
          />
        </>,
      );

      await user.click(elementOf(container, '.rjsf-array-item-add'));

      const keys = rowKeys(container);
      expect(keys).toHaveLength(6);
      expect(new Set(keys).size).toBe(keys.length);
    });

    it('gives a row added after a remove a key no row of the field has had', async () => {
      const { node } = createFormComponent({
        schema,
        initialFormData: ['a', 'b', 'c'],
        templates: { ArrayFieldTemplate: ExposedArrayKeyTemplate, ArrayFieldItemTemplate: ExposedArrayKeyItemTemplate },
      });
      const keysBefore = rowKeys(node);

      await user.click(node.querySelectorAll('.rjsf-array-item-remove')[2]);
      await user.click(elementOf(node, '.rjsf-array-item-add'));

      const keysAfter = rowKeys(node);
      expect(keysAfter.slice(0, 2)).toEqual(keysBefore.slice(0, 2));
      expect(keysBefore).not.toContain(keysAfter[2]);
    });

    it('should add a field when clicking add button even if event is not passed to onAddClick', async () => {
      const { node } = createFormComponent({
        schema,
        templates: {
          ArrayFieldTemplate: CustomOnAddClickTemplate,
          ArrayFieldItemTemplate: CustomOnAddClickItemTemplate,
        },
      });

      await user.click(elementOf(node, '.rjsf-array-item-add'));

      expect(node.querySelector('.rjsf-array-item')).not.toBeNull();
    });

    it('appends when the add button passes a second argument to onAddClick', async () => {
      // Like MUI's ToggleButton `(event, value)`: the extra argument must not be read as an insert index
      function TwoArgumentButton({ onClick }: { onClick: (event: MouseEvent<HTMLElement>, value: number) => void }) {
        return (
          <button type='button' className='rjsf-array-item-add' onClick={(event) => onClick(event, 0)}>
            Add New
          </button>
        );
      }
      function TwoArgumentAddTemplate(props: ArrayFieldTemplateProps) {
        return (
          <div className='array'>
            {props.items}
            <TwoArgumentButton onClick={props.onAddClick} />
          </div>
        );
      }
      const { node } = createFormComponent({
        schema,
        initialFormData: ['foo', 'bar'],
        templates: { ArrayFieldTemplate: TwoArgumentAddTemplate },
      });

      await user.click(elementOf(node, '.rjsf-array-item-add'));

      expect(Array.from(node.querySelectorAll('input[type=text]'), (input) => input.getAttribute('value'))).toEqual([
        'foo',
        'bar',
        '',
      ]);
    });

    it('keeps onAddClick the same function across renders', async () => {
      // core's memoized IconButton takes it as `onClick`, so a new function would re-render the add button on every edit
      const onAddClicks = new Set<ArrayFieldTemplateProps['onAddClick']>();
      function RecordingTemplate(props: ArrayFieldTemplateProps) {
        onAddClicks.add(props.onAddClick);
        return <div className='array'>{props.items}</div>;
      }
      const { node, onChange } = createFormComponent({
        schema,
        initialFormData: ['foo'],
        templates: { ArrayFieldTemplate: RecordingTemplate },
      });

      await user.type(elementOf(node, 'input[type=text]'), 'x');

      expectToHaveBeenCalledWithFormData(onChange, ['foox'], 'root_0');
      expect(onAddClicks.size).toBe(1);
    });

    it('moves an item when the template calls onMoveDownItem after dispatch ends', async () => {
      // React clears the event's `currentTarget` once dispatch ends, before the deferred call runs
      function DeferredMoveItemTemplate(props: ArrayFieldItemTemplateProps) {
        const { onMoveDownItem } = props.buttonsProps;
        return (
          <div className='rjsf-array-item'>
            {props.children}
            <button
              type='button'
              className='rjsf-array-item-move-down'
              onClick={(event) => queueMicrotask(() => onMoveDownItem(event))}
            >
              Down
            </button>
          </div>
        );
      }
      const { node, onChange } = createFormComponent({
        schema,
        initialFormData: ['foo', 'bar'],
        templates: { ArrayFieldItemTemplate: DeferredMoveItemTemplate },
      });

      await user.click(elementOf(node, '.rjsf-array-item-move-down'));

      await waitFor(() => expectToHaveBeenCalledWithFormData(onChange, ['bar', 'foo'], 'root'));
    });

    it('should not provide an add button if items is false, which allows no item', () => {
      const { node } = createFormComponent({ schema: { type: 'array', items: false }, initialFormData: [] });

      expect(node.querySelector('.rjsf-array-item-add')).toBeNull();
    });

    it.each<[string, RJSFSchema, unknown]>([
      ['items is false', { type: 'array', items: false }, ['a']],
      ['items is not: {}', { type: 'array', items: { type: 'string', not: {} } }, ['a']],
      ['items is not: true', { type: 'array', items: { type: 'string', not: true } }, ['a']],
      ['items has an allOf entry that is false', { type: 'array', items: { type: 'string', allOf: [false] } }, ['a']],
      ['items is a $ref to false', { $defs: { Never: false }, type: 'array', items: { $ref: '#/$defs/Never' } }, ['a']],
      [
        "an allOf entry's items is false",
        { type: 'array', items: { type: 'string' }, allOf: [{ items: false }] },
        ['a'],
      ],
      [
        "a branch's items is false",
        {
          type: 'object',
          properties: { m: { type: 'string' }, list: { type: 'array', items: { type: 'string' } } },
          if: { properties: { m: { const: 'on' } }, required: ['m'] },
          then: { properties: { list: { items: false } } },
        },
        { m: 'on', list: ['a'] },
      ],
      [
        'the additionalItems past a tuple is not: {}',
        { type: 'array', items: [{ type: 'string' }], additionalItems: { type: 'string', not: {} } },
        ['a', 'b'],
      ],
      [
        'the items past prefixItems is a $ref to false',
        {
          $defs: { Never: false },
          type: 'array',
          prefixItems: [{ type: 'string' }],
          items: { $ref: '#/$defs/Never' },
        },
        ['a', 'b'],
      ],
      [
        'the unevaluatedItems past a tuple has an allOf entry that is false',
        { type: 'array', prefixItems: [{ type: 'string' }], unevaluatedItems: { allOf: [false] } },
        ['a', 'b'],
      ],
    ])(
      'provides no add or copy button where every added item would allow no value, keeping the rows: %s (#6167)',
      (_, schema, formData) => {
        const { node } = createFormComponent({
          schema,
          formData,
          uiSchema: { 'ui:globalOptions': { copyable: true } },
        });

        expect(node.querySelectorAll('.rjsf-array-item')).not.toHaveLength(0);
        expect(node.querySelector('.rjsf-array-item-remove')).not.toBeNull();
        expect(node.querySelector('.rjsf-array-item-add')).toBeNull();
        expect(node.querySelector('.rjsf-array-item-copy')).toBeNull();
      },
    );

    it('provides the add and copy buttons where an added item would allow a value (#6167)', () => {
      const { node } = createFormComponent({
        schema: { type: 'array', items: { type: 'string', not: { const: 'x' } } },
        formData: ['a'],
        uiSchema: { 'ui:globalOptions': { copyable: true } },
      });

      expect(node.querySelector('.rjsf-array-item-add')).not.toBeNull();
      expect(node.querySelector('.rjsf-array-item-copy')).not.toBeNull();
    });

    const cycle = { A: { $ref: '#/$defs/B' }, B: { $ref: '#/$defs/A' } };
    it.each<[string, RJSFSchema, string]>([
      [
        "a list's items",
        { type: 'array', items: { $ref: '#/$defs/Missing' } },
        'Could not find a definition for #/$defs/Missing.',
      ],
      [
        'the additionalItems past a tuple',
        { type: 'array', items: [{ type: 'string' }], additionalItems: { $ref: '#/$defs/Missing' } },
        'Could not find a definition for #/$defs/Missing.',
      ],
      [
        'the items past prefixItems',
        { type: 'array', prefixItems: [{ type: 'string' }], items: { $ref: '#/$defs/Missing' } },
        'Could not find a definition for #/$defs/Missing.',
      ],
      [
        "a list's items, in a cycle,",
        { $defs: cycle, type: 'array', items: { $ref: '#/$defs/A' } },
        'Definition for #/$defs/B is a circular reference',
      ],
      [
        'the additionalItems past a tuple, in a cycle,',
        { $defs: cycle, type: 'array', items: [{ type: 'string' }], additionalItems: { $ref: '#/$defs/A' } },
        'Definition for #/$defs/B is a circular reference',
      ],
      [
        'the items past prefixItems, in a cycle,',
        { $defs: cycle, type: 'array', prefixItems: [{ type: 'string' }], items: { $ref: '#/$defs/A' } },
        'Definition for #/$defs/B is a circular reference',
      ],
    ])(
      'throws where %s is a $ref that resolves to no schema, whether or not an item is there (#6167)',
      (_, schema, message) => {
        for (const formData of [[], ['a']]) {
          expect(() => createFormComponent({ schema, formData })).toThrow(message);
        }
      },
    );

    it('should not provide an add button if length equals maxItems', () => {
      const { node } = createFormComponent({
        schema: { maxItems: 2, ...schema },
        initialFormData: ['foo', 'bar'],
      });

      expect(node.querySelector('.rjsf-array-item-add')).toBeNull();
    });

    it('should provide an add button if length is lesser than maxItems', () => {
      const { node } = createFormComponent({
        schema: { maxItems: 2, ...schema },
        initialFormData: ['foo'],
      });

      expect(node.querySelector('.rjsf-array-item-add')).not.toBeNull();
    });

    it('should retain existing row keys/ids when adding new row', async () => {
      const { node } = createFormComponent({
        schema: { maxItems: 2, ...schema },
        initialFormData: ['foo'],
        templates: { ArrayFieldTemplate: ExposedArrayKeyTemplate, ArrayFieldItemTemplate: ExposedArrayKeyItemTemplate },
      });

      const startRows = node.querySelectorAll('.rjsf-array-item');
      const startRow1_key = startRows[0].getAttribute(ArrayKeyDataAttr);
      const startRow2_key = startRows[1] ? startRows[1].getAttribute(ArrayKeyDataAttr) : undefined;

      await user.click(elementOf(node, '.rjsf-array-item-add'));

      const endRows = node.querySelectorAll('.rjsf-array-item');
      const endRow1_key = endRows[0].getAttribute(ArrayKeyDataAttr);
      const endRow2_key = endRows[1].getAttribute(ArrayKeyDataAttr);

      expect(startRow1_key).toEqual(endRow1_key);
      expect(startRow2_key).not.toEqual(endRow2_key);

      expect(startRow2_key).toBeUndefined();
      expect(endRows[0]).toHaveAttribute(ArrayKeyDataAttr);
      expect(endRows[1]).toHaveAttribute(ArrayKeyDataAttr);
    });

    it('should not provide an add button if addable is explicitly false regardless maxItems value', () => {
      const { node } = createFormComponent({
        schema: { maxItems: 2, ...schema },
        initialFormData: ['foo'],
        uiSchema: {
          'ui:options': {
            addable: false,
          },
        },
      });

      expect(node.querySelector('.rjsf-array-item-add')).toBeNull();
    });

    it('should ignore addable value if maxItems constraint is not satisfied', () => {
      const { node } = createFormComponent({
        schema: { maxItems: 2, ...schema },
        initialFormData: ['foo', 'bar'],
        uiSchema: {
          'ui:options': {
            addable: true,
          },
        },
      });

      expect(node.querySelector('.rjsf-array-item-add')).toBeNull();
    });

    it('should mark a non-null array item widget as required', async () => {
      const { node } = createFormComponent({ schema });

      await user.click(elementOf(node, '.rjsf-array-item-add'));

      expect(node.querySelector('.rjsf-field-string input[type=text]')).toBeRequired();
    });

    it('should fill an array field with data', () => {
      const { node } = createFormComponent({
        schema,
        initialFormData: ['foo', 'bar'],
      });
      const inputs = node.querySelectorAll('.rjsf-field-string input[type=text]');

      expect(inputs).toHaveLength(2);
      expect(inputs[0]).toHaveValue('foo');
      expect(inputs[1]).toHaveValue('bar');
    });

    it("shouldn't have reorder buttons when list length <= 1", () => {
      const { node } = createFormComponent({ schema, initialFormData: ['foo'] });

      expect(node.querySelector('.rjsf-array-item-move-up')).toBeNull();
      expect(node.querySelector('.rjsf-array-item-move-down')).toBeNull();
    });

    it('should have reorder buttons when list length >= 2', () => {
      const { node } = createFormComponent({
        schema,
        initialFormData: ['foo', 'bar'],
      });

      expect(node.querySelector('.rjsf-array-item-move-up')).not.toBeNull();
      expect(node.querySelector('.rjsf-array-item-move-down')).not.toBeNull();
    });

    it('should move down a field from the list', async () => {
      const { node } = createFormComponent({
        schema,
        initialFormData: ['foo', 'bar', 'baz'],
      });
      const moveDownBtns = node.querySelectorAll('.rjsf-array-item-move-down');

      await user.click(moveDownBtns[0]);

      const inputs = node.querySelectorAll('.rjsf-field-string input[type=text]');
      expect(inputs).toHaveLength(3);
      expect(inputs[0]).toHaveValue('bar');
      expect(inputs[1]).toHaveValue('foo');
      expect(inputs[2]).toHaveValue('baz');
    });

    it('should move up a field from the list', async () => {
      const { node } = createFormComponent({
        schema,
        initialFormData: ['foo', 'bar', 'baz'],
      });
      const moveUpBtns = node.querySelectorAll('.rjsf-array-item-move-up');

      await user.click(moveUpBtns[2]);

      const inputs = node.querySelectorAll('.rjsf-field-string input[type=text]');
      expect(inputs).toHaveLength(3);
      expect(inputs[0]).toHaveValue('foo');
      expect(inputs[1]).toHaveValue('baz');
      expect(inputs[2]).toHaveValue('bar');
    });

    it('should retain row keys/ids when moving down', async () => {
      const { node } = createFormComponent({
        schema,
        initialFormData: ['foo', 'bar', 'baz'],
        templates: { ArrayFieldTemplate: ExposedArrayKeyTemplate, ArrayFieldItemTemplate: ExposedArrayKeyItemTemplate },
      });
      const moveDownBtns = node.querySelectorAll('.rjsf-array-item-move-down');
      const startRows = node.querySelectorAll('.rjsf-array-item');
      const startRow1_key = startRows[0].getAttribute(ArrayKeyDataAttr);
      const startRow2_key = startRows[1].getAttribute(ArrayKeyDataAttr);
      const startRow3_key = startRows[2].getAttribute(ArrayKeyDataAttr);

      await user.click(moveDownBtns[0]);

      const endRows = node.querySelectorAll('.rjsf-array-item');
      const endRow1_key = endRows[0].getAttribute(ArrayKeyDataAttr);
      const endRow2_key = endRows[1].getAttribute(ArrayKeyDataAttr);
      const endRow3_key = endRows[2].getAttribute(ArrayKeyDataAttr);

      expect(startRow1_key).toEqual(endRow2_key);
      expect(startRow2_key).toEqual(endRow1_key);
      expect(startRow3_key).toEqual(endRow3_key);

      expect(endRows[0]).toHaveAttribute(ArrayKeyDataAttr);
      expect(endRows[1]).toHaveAttribute(ArrayKeyDataAttr);
      expect(endRows[2]).toHaveAttribute(ArrayKeyDataAttr);
    });

    it('should retain row keys/ids when moving up', async () => {
      const { node } = createFormComponent({
        schema,
        initialFormData: ['foo', 'bar', 'baz'],
        templates: { ArrayFieldTemplate: ExposedArrayKeyTemplate, ArrayFieldItemTemplate: ExposedArrayKeyItemTemplate },
      });
      const moveUpBtns = node.querySelectorAll('.rjsf-array-item-move-up');
      const startRows = node.querySelectorAll('.rjsf-array-item');
      const startRow1_key = startRows[0].getAttribute(ArrayKeyDataAttr);
      const startRow2_key = startRows[1].getAttribute(ArrayKeyDataAttr);
      const startRow3_key = startRows[2].getAttribute(ArrayKeyDataAttr);

      await user.click(moveUpBtns[2]);

      const endRows = node.querySelectorAll('.rjsf-array-item');
      const endRow1_key = endRows[0].getAttribute(ArrayKeyDataAttr);
      const endRow2_key = endRows[1].getAttribute(ArrayKeyDataAttr);
      const endRow3_key = endRows[2].getAttribute(ArrayKeyDataAttr);

      expect(startRow1_key).toEqual(endRow1_key);
      expect(startRow2_key).toEqual(endRow3_key);
      expect(startRow3_key).toEqual(endRow2_key);

      expect(endRows[0]).toHaveAttribute(ArrayKeyDataAttr);
      expect(endRows[1]).toHaveAttribute(ArrayKeyDataAttr);
      expect(endRows[2]).toHaveAttribute(ArrayKeyDataAttr);
    });

    it('should disable move buttons on the ends of the list', () => {
      const { node } = createFormComponent({
        schema,
        initialFormData: ['foo', 'bar'],
      });
      const moveUpBtns = node.querySelectorAll('.rjsf-array-item-move-up');
      const moveDownBtns = node.querySelectorAll('.rjsf-array-item-move-down');

      expect(moveUpBtns[0]).toBeDisabled();
      expect(moveDownBtns[0]).not.toBeDisabled();
      expect(moveUpBtns[1]).not.toBeDisabled();
      expect(moveDownBtns[1]).toBeDisabled();
    });

    it('should not show move up/down buttons if global orderable is false', () => {
      const { node } = createFormComponent({
        schema,
        initialFormData: ['foo', 'bar'],
        uiSchema: { 'ui:globalOptions': { orderable: false } },
      });
      const moveUpBtns = node.querySelector('.rjsf-array-item-move-up');
      const moveDownBtns = node.querySelector('.rjsf-array-item-move-down');

      expect(moveUpBtns).toBeNull();
      expect(moveDownBtns).toBeNull();
    });

    it('should not show move up/down buttons if orderable is false', () => {
      const { node } = createFormComponent({
        schema,
        initialFormData: ['foo', 'bar'],
        uiSchema: { 'ui:options': { orderable: false } },
      });
      const moveUpBtns = node.querySelector('.rjsf-array-item-move-up');
      const moveDownBtns = node.querySelector('.rjsf-array-item-move-down');

      expect(moveUpBtns).toBeNull();
      expect(moveDownBtns).toBeNull();
    });

    it('should not show move up/down buttons if ui:orderable is false', () => {
      const { node } = createFormComponent({
        schema,
        initialFormData: ['foo', 'bar'],
        uiSchema: { 'ui:orderable': false },
      });
      const moveUpBtns = node.querySelector('.rjsf-array-item-move-up');
      const moveDownBtns = node.querySelector('.rjsf-array-item-move-down');

      expect(moveUpBtns).toBeNull();
      expect(moveDownBtns).toBeNull();
    });

    it('should remove a field from the list', async () => {
      const { node } = createFormComponent({
        schema,
        initialFormData: ['foo', 'bar'],
      });
      const dropBtns = node.querySelectorAll('.rjsf-array-item-remove');

      await user.click(dropBtns[0]);

      const inputs = node.querySelectorAll('.rjsf-field-string input[type=text]');
      expect(inputs).toHaveLength(1);
      expect(inputs[0]).toHaveValue('bar');
    });

    it('should delete item from list and correct indices', async () => {
      const { node } = createFormComponent({
        schema,
        initialFormData: ['foo', 'bar', 'baz'],
      });
      const deleteBtns = node.querySelectorAll('.rjsf-array-item-remove');

      await user.click(deleteBtns[0]);

      const inputs = node.querySelectorAll('.rjsf-field-string input[type=text]');

      await user.clear(inputs[0]);
      await user.type(inputs[0], 'fuzz');

      expect(inputs).toHaveLength(2);
      expect(inputs[0]).toHaveValue('fuzz');
      expect(inputs[1]).toHaveValue('baz');
    });

    it('should retain row keys/ids of remaining rows when a row is removed', async () => {
      const { node } = createFormComponent({
        schema,
        initialFormData: ['foo', 'bar'],
        templates: { ArrayFieldTemplate: ExposedArrayKeyTemplate, ArrayFieldItemTemplate: ExposedArrayKeyItemTemplate },
      });

      const startRows = node.querySelectorAll('.rjsf-array-item');
      const startRow2_key = startRows[1].getAttribute(ArrayKeyDataAttr);

      const dropBtns = node.querySelectorAll('.rjsf-array-item-remove');
      await user.click(dropBtns[0]);

      const endRows = node.querySelectorAll('.rjsf-array-item');
      const endRow1_key = endRows[0].getAttribute(ArrayKeyDataAttr);

      expect(startRow2_key).toEqual(endRow1_key);
      expect(endRows[0]).toHaveAttribute(ArrayKeyDataAttr);
    });

    it('should not show remove button if global removable is false', () => {
      const { node } = createFormComponent({
        schema,
        initialFormData: ['foo', 'bar'],
        uiSchema: { 'ui:globalOptions': { removable: false } },
      });
      const dropBtn = node.querySelector('.rjsf-array-item-remove');

      expect(dropBtn).toBeNull();
    });

    it('should not show remove button if removable is false', () => {
      const { node } = createFormComponent({
        schema,
        initialFormData: ['foo', 'bar'],
        uiSchema: { 'ui:options': { removable: false } },
      });
      const dropBtn = node.querySelector('.rjsf-array-item-remove');

      expect(dropBtn).toBeNull();
    });

    it('should not show remove button if ui:removable is false', () => {
      const { node } = createFormComponent({
        schema,
        initialFormData: ['foo', 'bar'],
        uiSchema: { 'ui:removable': false },
      });
      const dropBtn = node.querySelector('.rjsf-array-item-remove');

      expect(dropBtn).toBeNull();
    });

    it('should force revalidation when a field is removed', async () => {
      // refs #195
      const { node } = createFormComponent({
        schema: {
          ...schema,
          items: { ...(schema.items as GenericObjectType), minLength: 4 },
        },
        initialFormData: ['foo', 'bar!'],
      });

      try {
        await submitForm(node, user);
      } catch {
        // Silencing error thrown as failure is expected here
      }

      expect(node.querySelectorAll('.rjsf-field-error .rjsf-error-detail')).toHaveLength(1);

      const dropBtns = node.querySelectorAll('.rjsf-array-item-remove');

      await user.click(dropBtns[0]);

      expect(node.querySelectorAll('.rjsf-field-error .rjsf-error-detail')).toHaveLength(0);
    });

    it('should not show copy button by default', () => {
      const { node } = createFormComponent({
        schema,
        initialFormData: ['foo', 'bar'],
      });
      const dropBtn = node.querySelector('.rjsf-array-item-copy');

      expect(dropBtn).toBeNull();
    });

    it('should show copy button if global options copyable is true', () => {
      const { node } = createFormComponent({
        schema,
        initialFormData: ['foo', 'bar'],
        uiSchema: { 'ui:globalOptions': { copyable: true } },
      });
      const dropBtn = node.querySelector('.rjsf-array-item-copy');

      expect(dropBtn).not.toBeNull();
    });

    it('should show copy button if copyable is true', () => {
      const { node } = createFormComponent({
        schema,
        initialFormData: ['foo', 'bar'],
        uiSchema: { 'ui:options': { copyable: true } },
      });
      const dropBtn = node.querySelector('.rjsf-array-item-copy');

      expect(dropBtn).not.toBeNull();
    });

    it('should show copy button if ui:copyable is true', () => {
      const { node } = createFormComponent({
        schema,
        initialFormData: ['foo', 'bar'],
        uiSchema: { 'ui:copyable': true },
      });
      const dropBtn = node.querySelector('.rjsf-array-item-copy');

      expect(dropBtn).not.toBeNull();
    });

    it('should copy a field in the list just below the item clicked', async () => {
      const { node } = createFormComponent({
        schema,
        initialFormData: ['foo', 'bar'],
        uiSchema: { 'ui:copyable': true },
      });
      const copyBtns = node.querySelectorAll('.rjsf-array-item-copy');

      await user.click(copyBtns[0]);

      const inputs = node.querySelectorAll('.rjsf-field-string input[type=text]');
      expect(inputs).toHaveLength(3);
      expect(inputs[0]).toHaveValue('foo');
      expect(inputs[1]).toHaveValue('foo');
      expect(inputs[2]).toHaveValue('bar');
    });

    it('should handle cleared field values in the array', async () => {
      const schema: RJSFSchema = {
        type: 'array',
        items: { type: 'integer' },
      };
      const formData = [1, 2, 3];
      const { node, onChange, onError } = createFormComponent({
        liveValidate: 'onChange',
        schema,
        initialFormData: formData,
      });

      await user.clear(node.querySelector('#root_1')!);

      expect(onChange).toHaveBeenLastCalledWith(
        expect.objectContaining({
          errorSchema: { 1: { __errors: ['must be integer'] } },
          errors: [
            {
              message: 'must be integer',
              name: 'type',
              params: { type: 'integer' },
              property: '.1',
              schemaPath: '#/items/type',
              stack: '.1 must be integer',
              title: '',
            },
          ],
          formData: [1, null, 3],
        }),
        'root_1',
      );

      // forceFireEvent=true: clicking the submit button focuses it, blurring the
      // currently focused field and firing onChange which may mutate formData before
      // the submit handler runs. fireEvent.submit bypasses that side-effect chain.
      await submitForm(node, user, true);
      expect(onError).toHaveBeenLastCalledWith(
        expect.arrayContaining([
          {
            message: 'must be integer',
            name: 'type',
            params: { type: 'integer' },
            property: '.1',
            schemaPath: '#/items/type',
            stack: '.1 must be integer',
            title: '',
          },
        ]),
      );
    });

    it('should render the input widgets with the expected ids', () => {
      const { node } = createFormComponent({
        schema,
        initialFormData: ['foo', 'bar'],
      });

      const inputs = node.querySelectorAll('input[type=text]');
      expect(inputs[0]).toHaveAttribute('id', 'root_0');
      expect(inputs[1]).toHaveAttribute('id', 'root_1');
    });

    it('should render nested input widgets with the expected ids', () => {
      const complexSchema: RJSFSchema = {
        type: 'object',
        properties: {
          foo: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                bar: { type: 'string' },
                baz: { type: 'string' },
              },
            },
          },
        },
      };
      const { node } = createFormComponent({
        schema: complexSchema,
        initialFormData: {
          foo: [
            { bar: 'bar1', baz: 'baz1' },
            { bar: 'bar2', baz: 'baz2' },
          ],
        },
      });

      const inputs = node.querySelectorAll('input[type=text]');
      expect(inputs[0]).toHaveAttribute('id', 'root_foo_0_bar');
      expect(inputs[1]).toHaveAttribute('id', 'root_foo_0_baz');
      expect(inputs[2]).toHaveAttribute('id', 'root_foo_1_bar');
      expect(inputs[3]).toHaveAttribute('id', 'root_foo_1_baz');
    });

    it('should render enough inputs with proper defaults to match minItems in schema when no formData is set', () => {
      const complexSchema: RJSFSchema = {
        type: 'object',
        definitions: {
          Thing: {
            type: 'object',
            properties: {
              name: {
                type: 'string',
                default: 'Default name',
              },
            },
          },
        },
        properties: {
          foo: {
            type: 'array',
            minItems: 2,
            items: {
              $ref: '#/definitions/Thing',
            },
          },
        },
      };
      const form = createFormComponent({
        schema: complexSchema,
        initialFormData: {},
      });
      const inputs = form.node.querySelectorAll('input[type=text]');
      expect(inputs[0]).toHaveValue('Default name');
      expect(inputs[1]).toHaveValue('Default name');
    });

    it('should render an input for each default value, even when this is greater than minItems', () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: {
          turtles: {
            type: 'array',
            minItems: 2,
            default: ['Raphael', 'Michaelangelo', 'Donatello', 'Leonardo'],
            items: {
              type: 'string',
            },
          },
        },
      };
      const { node } = createFormComponent({ schema });
      const inputs = node.querySelectorAll('input[type=text]');
      expect(inputs).toHaveLength(4);
      expect(inputs[0]).toHaveValue('Raphael');
      expect(inputs[1]).toHaveValue('Michaelangelo');
      expect(inputs[2]).toHaveValue('Donatello');
      expect(inputs[3]).toHaveValue('Leonardo');
    });

    it('should render enough input to match minItems, populating the first with default values, and the rest empty', () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: {
          turtles: {
            type: 'array',
            minItems: 4,
            default: ['Raphael', 'Michaelangelo'],
            items: {
              type: 'string',
            },
          },
        },
      };
      const { node } = createFormComponent({ schema });
      const inputs = node.querySelectorAll('input[type=text]');
      expect(inputs).toHaveLength(4);
      expect(inputs[0]).toHaveValue('Raphael');
      expect(inputs[1]).toHaveValue('Michaelangelo');
      expect(inputs[2]).toHaveValue('');
      expect(inputs[3]).toHaveValue('');
    });

    it('should render enough input to match minItems, populating the first with default values, and the rest with the item default', () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: {
          turtles: {
            type: 'array',
            minItems: 4,
            default: ['Raphael', 'Michaelangelo'],
            items: {
              type: 'string',
              default: 'Unknown',
            },
          },
        },
      };
      const { node } = createFormComponent({ schema });
      const inputs = node.querySelectorAll('input[type=text]');
      expect(inputs).toHaveLength(4);
      expect(inputs[0]).toHaveValue('Raphael');
      expect(inputs[1]).toHaveValue('Michaelangelo');
      expect(inputs[2]).toHaveValue('Unknown');
      expect(inputs[3]).toHaveValue('Unknown');
    });

    it('should not add minItems extra formData entries when schema item is a multiselect', async () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: {
          multipleChoicesList: {
            type: 'array',
            minItems: 3,
            uniqueItems: true,
            items: {
              type: 'string',
              enum: ['Aramis', 'Athos', 'Porthos', "d'Artagnan"],
            },
          },
        },
        required: ['multipleChoicesList'],
      };
      const uiSchema: UiSchema = {
        multipleChoicesList: {
          'ui:widget': 'checkboxes',
        },
      };
      let form = createFormComponent({
        schema,
        uiSchema,
        initialFormData: {},
        liveValidate: 'onChange',
        // oxlint-disable-next-line typescript/no-deprecated -- exercises the deprecated `noValidate` prop
        noValidate: true,
      });
      await submitForm(form.node, user);

      expectToHaveBeenCalledWithFormData(form.onSubmit, { multipleChoicesList: [] }, true);

      form = createFormComponent({
        schema,
        uiSchema,
        initialFormData: {},
        liveValidate: 'onChange',
        // oxlint-disable-next-line typescript/no-deprecated -- exercises the deprecated `noValidate` prop
        noValidate: false,
      });
      await submitForm(form.node, user);

      expect(form.onError).toHaveBeenLastCalledWith(
        expect.arrayContaining([
          {
            message: 'must NOT have fewer than 3 items',
            name: 'minItems',
            params: { limit: 3 },
            property: '.multipleChoicesList',
            schemaPath: '#/properties/multipleChoicesList/minItems',
            stack: '.multipleChoicesList must NOT have fewer than 3 items',
            title: '',
          },
        ]),
      );
    });

    it('should honor given formData, even when it does not meet ths minItems-requirement', () => {
      const complexSchema: RJSFSchema = {
        type: 'object',
        definitions: {
          Thing: {
            type: 'object',
            properties: {
              name: {
                type: 'string',
                default: 'Default name',
              },
            },
          },
        },
        properties: {
          foo: {
            type: 'array',
            minItems: 2,
            items: {
              $ref: '#/definitions/Thing',
            },
          },
        },
      };
      const form = createFormComponent({
        schema: complexSchema,
        initialFormData: { foo: [] },
      });
      const inputs = form.node.querySelectorAll('input[type=text]');
      expect(inputs).toHaveLength(0);
    });
  });

  describe('collapsible array items', () => {
    const schema: RJSFSchema = { type: 'array', items: { type: 'string', minLength: 2 } };
    const initialFormData = ['Alpha', 'Beta'];
    const uiSchema = { 'ui:options': { showCollapseButton: true, autoCollapse: true } };

    function ButtonPanel({
      children,
      expanded,
      label,
      onExpandedChange,
      rootProps,
    }: ArrayFieldItemCollapseTemplateProps) {
      return (
        <div {...rootProps}>
          <button type='button' aria-expanded={expanded} onClick={() => onExpandedChange(!expanded)}>
            {label}
          </button>
          <div hidden={!expanded}>{children}</div>
        </div>
      );
    }

    function NativePanel(props: ArrayFieldItemCollapseTemplateProps) {
      return (
        <ArrayFieldItemCollapseTemplate {...props}>
          <div hidden={!props.expanded}>{props.children}</div>
        </ArrayFieldItemCollapseTemplate>
      );
    }

    it('overrides the theme collapse template for just one array', () => {
      const ThemedForm = withTheme({ templates: { ArrayFieldItemCollapseTemplate: ButtonPanel } });
      const options = { ...uiSchema['ui:options'], itemLabel: '.' };

      render(
        <ThemedForm
          validator={validator}
          schema={{ type: 'object', properties: { first: schema, second: schema } }}
          initialFormData={{ first: ['Alpha'], second: ['Beta'] }}
          uiSchema={{
            first: { 'ui:options': options },
            second: { 'ui:options': { ...options, ArrayFieldItemCollapseTemplate } },
          }}
        />,
      );

      expect(screen.getByRole('button', { name: 'Alpha' })).toHaveAttribute('aria-expanded', 'false');
      expect(screen.getByText('Beta', { selector: 'summary' })).toBeVisible();
    });

    it('keeps edited fields mounted and expanded when a custom panel moves', async () => {
      const { node, onSubmit } = createFormComponent({
        schema,
        initialFormData,
        uiSchema: { 'ui:options': { ...uiSchema['ui:options'], itemLabel: '.' } },
        templates: { ArrayFieldItemCollapseTemplate: ButtonPanel },
      });
      const first = input(node, 'root_0');
      const toggle = screen.getByRole('button', { name: 'Alpha' });

      await user.click(toggle);
      await user.type(first, ' edited');
      await user.click(toggle);

      expect(first).not.toBeVisible();
      expect(input(node, 'root_0')).toBe(first);

      await user.click(toggle);
      await user.click(elementOf(node, '.rjsf-array-item-move-down'));

      expect(input(node, 'root_1')).toBe(first);
      expect(first).toBeVisible();
      expect(input(node, 'root_0')).not.toBeVisible();

      await submitForm(node, user);

      expectToHaveBeenCalledWithFormData(onSubmit, ['Beta', 'Alpha edited'], true);
    });

    it('opens a custom panel and focuses the invalid field on submit', async () => {
      const { node } = createFormComponent({
        schema,
        initialFormData: ['Alpha', 'B'],
        uiSchema: { 'ui:options': { ...uiSchema['ui:options'], itemLabel: '.' } },
        templates: { ArrayFieldItemCollapseTemplate: ButtonPanel },
        noHtml5Validate: true,
        focusOnFirstError: true,
      });

      const toggle = screen.getByRole('button', { name: 'B' });
      expect(toggle).toHaveAttribute('aria-expanded', 'false');

      await submitForm(node, user);

      expect(toggle).toHaveAttribute('aria-expanded', 'true');
      expect(input(node, 'root_1')).toBeVisible();
      expect(input(node, 'root_1')).toHaveFocus();
      expect(screen.getByRole('button', { name: 'Alpha' })).toHaveAttribute('aria-expanded', 'false');
    });

    it('focuses the invalid field when an effect validates a form with a custom collapse template', () => {
      const ref = createFormRef();
      const onError = vi.fn();
      const report = vi.spyOn(console, 'error');

      function ValidatesOnMount() {
        useEffect(() => {
          handleOf(ref).validateForm();
        }, []);

        return (
          <Form
            ref={ref}
            schema={schema}
            validator={validator}
            initialFormData={['Alpha', 'B']}
            uiSchema={uiSchema}
            templates={{ ArrayFieldItemCollapseTemplate: ButtonPanel }}
            focusOnFirstError
            onError={onError}
          />
        );
      }

      const { container } = render(<ValidatesOnMount />);

      expect(onError).toHaveBeenCalledOnce();
      expect(input(container, 'root_0')).not.toBeVisible();
      const invalid = input(container, 'root_1');
      expect(invalid).toHaveFocus();

      invalid.blur();
      act(() => {
        handleOf(ref).validateForm();
      });

      expect(invalid).toHaveFocus();
      expect(onError).toHaveBeenCalledTimes(2);
      expect(report.mock.calls.flat().join(' ')).not.toContain('flushSync');
      report.mockRestore();
    });

    it('preserves focus moved by onError while a custom panel opens', async () => {
      const { node, container } = createFormComponent({
        schema,
        initialFormData: ['Alpha', 'B'],
        uiSchema,
        templates: { ArrayFieldItemCollapseTemplate: ButtonPanel },
        noHtml5Validate: true,
        focusOnFirstError: true,
        onError: () => form.focus(),
      });
      const form = elementOf(container, 'form', HTMLFormElement);
      form.tabIndex = -1;

      await submitForm(node, user);

      expect(input(node, 'root_1')).toBeVisible();
      expect(form).toHaveFocus();
    });

    it('respects focus moved within a shadow root while a custom panel opens', () => {
      const ref = createFormRef();
      const host = document.body.appendChild(document.createElement('div'));
      const root = host.attachShadow({ mode: 'open' });
      const container = root.appendChild(document.createElement('div'));
      const summary = root.appendChild(document.createElement('button'));
      const trigger = root.appendChild(document.createElement('button'));
      const { unmount } = render(
        <Form
          ref={ref}
          schema={schema}
          validator={validator}
          initialFormData={['B']}
          uiSchema={uiSchema}
          templates={{ ArrayFieldItemCollapseTemplate: ButtonPanel }}
          focusOnFirstError
          onError={() => summary.focus()}
        />,
        { container },
      );

      trigger.focus();
      act(() => {
        handleOf(ref).validateForm();
      });

      expect(root.activeElement).toBe(summary);
      expect(input(container, 'root_0')).toBeVisible();

      unmount();
      host.remove();
    });

    it('honors the last focus request when two custom panels open together', () => {
      const ref = createFormRef();
      const { node } = createFormComponent({
        ref,
        schema,
        initialFormData,
        uiSchema,
        templates: { ArrayFieldItemCollapseTemplate: ButtonPanel },
      });

      act(() => {
        handleOf(ref).focusOnError({ property: '[1]', stack: '' });
        handleOf(ref).focusOnError({ property: '[0]', stack: '' });
      });

      expect(input(node, 'root_0')).toHaveFocus();
    });

    it('restores the first panel when a named focus candidate in another panel accepts focus', () => {
      const ref = createFormRef();

      function GroupMember({ id, value }: WidgetProps) {
        return (
          <input
            id={id}
            name='root_0'
            defaultValue={String(value)}
            style={value === 'Alpha' ? { display: 'none' } : {}}
          />
        );
      }

      const { node } = createFormComponent({
        ref,
        schema,
        initialFormData,
        uiSchema: { ...uiSchema, items: { 'ui:widget': GroupMember } },
        templates: { ArrayFieldItemCollapseTemplate: ButtonPanel },
      });
      const first = input(node, 'root_0');
      vi.spyOn(first, 'focus').mockImplementation(() => {});

      act(() => handleOf(ref).focusOnError({ property: '[0]', stack: '' }));

      expect(first).not.toBeVisible();
      expect(input(node, 'root_1')).toHaveFocus();
      expect(node.querySelector('[aria-expanded]')).toHaveAttribute('aria-expanded', 'false');
    });

    it('opens a collapsed panel once when its first focus candidate ignores focus', () => {
      const ref = createFormRef();
      const renders: boolean[] = [];

      function Panel(props: ArrayFieldItemCollapseTemplateProps) {
        useLayoutEffect(() => {
          renders.push(props.expanded);
        }, [props.expanded]);
        return <ButtonPanel {...props} />;
      }

      function Choice({ id }: WidgetProps) {
        return (
          <span id={id}>
            <button type='button' style={{ display: 'none' }}>
              Hidden choice
            </button>
            <button type='button'>Visible choice</button>
          </span>
        );
      }

      const { node } = createFormComponent({
        ref,
        schema,
        initialFormData: ['Alpha'],
        uiSchema: { ...uiSchema, items: { 'ui:widget': Choice } },
        templates: { ArrayFieldItemCollapseTemplate: Panel },
      });
      // A CSS-hidden button ignores focus in the browser. jsdom has no layout.
      vi.spyOn(elementOf(node, 'button[style]', HTMLButtonElement), 'focus').mockImplementation(() => {});

      act(() => handleOf(ref).focusOnError({ property: '[0]', stack: '' }));

      expect(screen.getByRole('button', { name: 'Visible choice' })).toHaveFocus();
      expect(renders).toEqual([false, true]);
    });

    it('opens a custom panel for native validation', async () => {
      const { node, onSubmit } = createFormComponent({
        schema: {
          type: 'array',
          items: { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] },
        },
        initialFormData: [{ name: 'Alpha' }, {}],
        uiSchema,
        templates: { ArrayFieldItemCollapseTemplate: ButtonPanel },
      });

      const field = input(node, 'root_1_name');
      expect(field.closest('details')).toBeNull();
      expect(field).not.toBeVisible();

      await submitForm(node, user);

      expect(field).toBeVisible();
      expect(input(node, 'root_0_name')).not.toBeVisible();
      expect(onSubmit).not.toHaveBeenCalled();
    });

    it('closes both nested panels again when their field does not take focus', () => {
      const ref = createFormRef();
      const { node } = createFormComponent({
        ref,
        schema: { type: 'array', items: schema },
        initialFormData: [['Alpha']],
        uiSchema: {
          ...uiSchema,
          items: {
            'ui:options': { ...uiSchema['ui:options'], itemLabel: '.', ArrayFieldItemCollapseTemplate: ButtonPanel },
          },
        },
      });
      const outer = elementOf(node, 'details', HTMLDetailsElement);
      const toggle = screen.getByText('Alpha', { selector: 'button' });
      const field = input(node, 'root_0_0');

      const focus = vi.spyOn(field, 'focus').mockImplementation(() => {
        expect(outer.open).toBe(true);
        expect(toggle).toHaveAttribute('aria-expanded', 'true');
        expect(field).toBeVisible();
      });

      act(() => handleOf(ref).focusOnError({ property: '[0][0]', stack: '' }));

      expect(focus).toHaveBeenCalledOnce();
      expect(outer.open).toBe(false);
      expect(toggle).toHaveAttribute('aria-expanded', 'false');
    });

    it.each([
      ['native', ArrayFieldItemCollapseTemplate],
      ['custom', ButtonPanel],
    ] as const)('keeps an invalid %s panel open when its field cannot take focus', async (_, Template) => {
      const { node } = createFormComponent({
        schema,
        initialFormData: ['Alpha', 'B'],
        uiSchema,
        templates: { ArrayFieldItemCollapseTemplate: Template },
        noHtml5Validate: true,
        focusOnFirstError: true,
      });
      const field = input(node, 'root_1');
      const focus = vi.spyOn(field, 'focus').mockImplementation(() => {});

      await submitForm(node, user);

      expect(focus).toHaveBeenCalledOnce();
      expect(field).toBeVisible();
      expect(input(node, 'root_0')).not.toBeVisible();
    });

    it('restores a panel the user closed after seeing its error when the field cannot take focus', async () => {
      const { node } = createFormComponent({
        schema,
        initialFormData: ['B'],
        uiSchema: { 'ui:options': { ...uiSchema['ui:options'], itemLabel: '.' } },
        templates: { ArrayFieldItemCollapseTemplate: ButtonPanel },
        noHtml5Validate: true,
        focusOnFirstError: true,
      });
      const toggle = screen.getByRole('button', { name: 'B' });

      await submitForm(node, user);
      expect(toggle).toHaveAttribute('aria-expanded', 'true');

      await user.click(toggle);
      const focus = vi.spyOn(input(node, 'root_0'), 'focus').mockImplementation(() => {});
      await submitForm(node, user);

      expect(focus).toHaveBeenCalledOnce();
      expect(toggle).toHaveAttribute('aria-expanded', 'false');
    });

    it.each(['form', 'field wrapper'])('leaves a native panel closed when the %s is hidden', (hidden) => {
      const ref = createFormRef();
      const { node } = createFormComponent({ ref, schema, initialFormData, uiSchema });
      const panel = elementOf(node, 'details', HTMLDetailsElement);
      const open = vi.spyOn(panel, 'open', 'set');
      const wrapper = hidden === 'form' ? node : elementOf(panel, ':has(> input)');
      wrapper.setAttribute('hidden', '');

      act(() => handleOf(ref).focusOnError({ property: '[0]', stack: '' }));

      expect(open).not.toHaveBeenCalled();
    });

    it('leaves a nested native panel closed when a field wrapper inside it is hidden', () => {
      const ref = createFormRef();
      const { node } = createFormComponent({
        ref,
        schema: { type: 'array', items: schema },
        initialFormData: [['Alpha']],
        uiSchema: {
          'ui:options': { ...uiSchema['ui:options'], ArrayFieldItemCollapseTemplate: ButtonPanel },
          items: uiSchema,
        },
      });
      const panel = elementOf(node, 'details', HTMLDetailsElement);
      const open = vi.spyOn(panel, 'open', 'set');
      elementOf(panel, ':has(> input)').setAttribute('hidden', '');

      act(() => handleOf(ref).focusOnError({ property: '[0][0]', stack: '' }));

      expect(open).not.toHaveBeenCalled();
    });

    it('keeps items visible when only autoCollapse is set', () => {
      const { node } = createFormComponent({
        schema,
        initialFormData,
        uiSchema: { 'ui:options': { autoCollapse: true } },
      });

      expect(node.querySelector('summary')).toBeNull();
      expect(input(node, 'root_0')).toBeVisible();
    });

    it('starts open when autoCollapse is a string in a JSON uiSchema', () => {
      const { node } = createFormComponent({
        schema,
        initialFormData,
        uiSchema: JSON.parse('{"ui:options":{"showCollapseButton":true,"autoCollapse":"false"}}'),
      });

      expect(elementOf(node, 'details', HTMLDetailsElement).open).toBe(true);
      expect(input(node, 'root_0')).toBeVisible();
    });

    it('can collapse an expanded item and submit its edited value', async () => {
      const { node, onSubmit } = createFormComponent({
        schema,
        initialFormData,
        uiSchema: { 'ui:options': { showCollapseButton: true } },
      });
      const first = input(node, 'root_0');
      expect(first).toBeVisible();

      await user.type(first, ' edited');
      await user.click(elementOf(node, 'summary'));

      expect(first).not.toBeVisible();
      expect(input(node, 'root_1')).toBeVisible();

      await submitForm(node, user);
      expectToHaveBeenCalledWithFormData(onSubmit, ['Alpha edited', 'Beta'], true);
    });

    it('keeps the expanded item open when it moves to another position', async () => {
      const { node } = createFormComponent({
        schema,
        initialFormData,
        uiSchema: { 'ui:options': { showCollapseButton: true, autoCollapse: true, itemLabel: '.' } },
      });

      expect(input(node, 'root_0')).not.toBeVisible();
      expect(input(node, 'root_1')).not.toBeVisible();

      await user.click(screen.getByText('Alpha', { selector: 'summary' }));
      await user.click(elementOf(node, '.rjsf-array-item-move-down'));

      expect(input(node, 'root_0')).toHaveValue('Beta');
      expect(input(node, 'root_0')).not.toBeVisible();
      expect(input(node, 'root_1')).toHaveValue('Alpha');
      expect(input(node, 'root_1')).toBeVisible();
    });

    it('labels fixed items even when there are no item buttons', () => {
      const translateString = vi.fn(englishStringTranslator);
      const { node } = createFormComponent({
        schema: { type: 'array', items: [{ type: 'string' }, { type: 'string' }], additionalItems: false },
        initialFormData,
        uiSchema: { 'ui:options': { showCollapseButton: true, itemLabel: '.', orderable: false, removable: false } },
        translateString,
      });

      expect(Array.from(node.querySelectorAll('summary'), (summary) => summary.textContent)).toEqual(['Alpha', 'Beta']);
      expect(translateString.mock.calls.map(([key]) => key)).not.toContain(TranslatableString.ItemNameWithNumber);
    });

    it('opens the invalid item when the form focuses its first error', async () => {
      const { node, onError } = createFormComponent({
        schema,
        initialFormData: ['Alpha', 'B'],
        uiSchema,
        noHtml5Validate: true,
        focusOnFirstError: true,
      });

      expect(input(node, 'root_1')).not.toBeVisible();

      await submitForm(node, user);

      expect(onError).toHaveBeenCalledTimes(1);
      expect(input(node, 'root_0')).not.toBeVisible();
      expect(input(node, 'root_1')).toBeVisible();
      expect(input(node, 'root_1')).toHaveFocus();
    });

    it('focuses a field when its native disclosure has just closed', () => {
      const ref = createFormRef();
      const { node } = createFormComponent({
        ref,
        schema,
        initialFormData,
        uiSchema: { 'ui:options': { showCollapseButton: true } },
      });
      const details = elementOf(node, 'details', HTMLDetailsElement);
      const field = input(node, 'root_0');

      // Close the item before its queued toggle event reaches React.
      elementOf(details, 'summary', HTMLElement).click();
      expect(details.open).toBe(false);

      act(() => handleOf(ref).focusOnError({ property: '[0]', stack: '' }));

      expect(details.open).toBe(true);
      expect(field).toHaveFocus();
    });

    it('opens a custom disclosure and its inner panel before focusing the field', () => {
      const ref = createFormRef();
      const { node } = createFormComponent({
        ref,
        schema,
        initialFormData,
        uiSchema,
        templates: { ArrayFieldItemCollapseTemplate: NativePanel },
      });

      const field = input(node, 'root_0');
      expect(field).not.toBeVisible();

      act(() => handleOf(ref).focusOnError({ property: '[0]', stack: '' }));

      expect(field).toBeVisible();
      expect(field).toHaveFocus();
    });

    it.each([true, false])(
      'keeps a just-opened native panel visible when its field accepts focus: %s',
      (acceptsFocus) => {
        const ref = createFormRef();
        const { node } = createFormComponent({
          ref,
          schema,
          initialFormData,
          uiSchema,
          templates: { ArrayFieldItemCollapseTemplate: NativePanel },
        });
        const field = input(node, 'root_0');
        const details = elementOf(node, 'details', HTMLDetailsElement);
        const focus = vi.spyOn(field, 'focus');
        if (!acceptsFocus) {
          focus.mockImplementation(() => {});
        }

        // A synchronous click opens the details before the toggle handler reveals the custom panel.
        elementOf(details, 'summary', HTMLElement).click();
        expect(details.open).toBe(true);
        expect(field).not.toBeVisible();

        act(() => handleOf(ref).focusOnError({ property: '[0]', stack: '' }));

        expect(focus).toHaveBeenCalledOnce();
        expect(field).toBeVisible();
        expect(document.activeElement === field).toBe(acceptsFocus);
      },
    );

    it.each([false, true])('restores nested disclosures when focus fails with the outer item open: %s', (outerOpen) => {
      const ref = createFormRef();
      const { node } = createFormComponent({
        ref,
        schema: { type: 'array', items: schema },
        initialFormData: [['Alpha']],
        uiSchema: { ...uiSchema, items: uiSchema },
      });
      const [outer, inner] = node.querySelectorAll('details');
      outer.open = outerOpen;

      // jsdom has no layout. A control hidden by CSS would ignore focus() in a browser.
      const focus = vi.spyOn(input(node, 'root_0_0'), 'focus').mockImplementation(() => {
        expect(outer.open && inner.open).toBe(true);
      });

      act(() => handleOf(ref).focusOnError({ property: '[0][0]', stack: '' }));

      expect(focus).toHaveBeenCalledOnce();
      expect(outer.open).toBe(outerOpen);
      expect(inner.open).toBe(false);
    });

    it.each([false, true])('starts an invalid item open only when it shows its errors (hideError: %s)', (hideError) => {
      const { node } = createFormComponent({
        schema,
        initialFormData,
        extraErrors: { 0: { __errors: ['Check this entry'] } },
        uiSchema: { ...uiSchema, items: { 'ui:hideError': hideError } },
      });
      const [invalid, valid] = node.querySelectorAll('details');

      expect(invalid.open).toBe(!hideError);
      expect(valid.open).toBe(false);
    });

    it('uses the position when the translator supplies no item title', () => {
      const { node } = createFormComponent({
        schema,
        initialFormData,
        uiSchema,
        translateString: (key, params) =>
          key === TranslatableString.ArrayItemTitle ? '' : englishStringTranslator(key, params),
      });

      expect(Array.from(node.querySelectorAll('summary'), (summary) => summary.textContent)).toEqual(['1', '2']);
    });

    it('does not count a fixed item without buttons when JSON supplies a string for showCollapseButton', () => {
      const { node } = createFormComponent({
        schema: { type: 'array', items: [{ type: 'string' }], additionalItems: { type: 'string' } },
        initialFormData: ['Alpha', 'Alpha'],
        uiSchema: { 'ui:options': { itemLabel: '.', showCollapseButton: 'true' as unknown as boolean } },
      });

      expect(node.querySelector('summary')).toBeNull();
      expect(node.querySelector('.rjsf-array-item-remove')).toHaveAttribute('title', 'Remove Alpha');
    });

    it('preserves edited form data when the disclosure option changes', async () => {
      const props = { schema, initialFormData };
      const { node, rerender } = createFormComponent(props);
      const original = input(node, 'root_0');

      await user.type(original, ' edited');
      rerender({ ...props, uiSchema });

      const wrapped = input(node, 'root_0');
      expect(wrapped).not.toBe(original);
      expect(wrapped).toHaveValue('Alpha edited');

      rerender(props);
      expect(input(node, 'root_0')).toHaveValue('Alpha edited');
    });

    it('shows an item-level error without moving focus and lets the user close the item again', async () => {
      const itemSchema: RJSFSchema = {
        type: 'object',
        properties: { name: { type: 'string' } },
        additionalProperties: { type: 'string' },
        minProperties: 2,
      };
      const options = { showCollapseButton: true, autoCollapse: true, itemLabel: 'name' };
      const props = {
        schema: { type: 'array', items: itemSchema } satisfies RJSFSchema,
        initialFormData: [{ name: 'Alpha', city: 'Austin' }, { name: 'Beta' }],
        uiSchema: { 'ui:options': options },
        noHtml5Validate: true,
        showErrorList: false as const,
      };
      const { node, rerender } = createFormComponent(props);
      expect(input(node, 'root_1_name')).not.toBeVisible();

      await submitForm(node, user);

      const message = screen.getByText('must NOT have fewer than 2 properties');
      expect(message).toBeVisible();
      expect(input(node, 'root_0_name')).not.toBeVisible();
      expect(elementOf(node, '[type=submit]')).toHaveFocus();

      await user.click(screen.getByText('Beta', { selector: 'summary' }));
      rerender({ ...props, uiSchema: { 'ui:options': { ...options, copyable: true } } });

      expect(message).toBeInTheDocument();
      expect(message).not.toBeVisible();
    });

    it('reveals a required field when native validation prevents submission', async () => {
      const { node, onSubmit, onError } = createFormComponent({
        schema: {
          type: 'array',
          items: { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] },
        },
        initialFormData: [{ name: 'Alpha' }, {}],
        uiSchema,
      });

      expect(input(node, 'root_1_name')).not.toBeVisible();

      await submitForm(node, user);

      expect(onSubmit).not.toHaveBeenCalled();
      expect(onError).not.toHaveBeenCalled();
      expect(input(node, 'root_0_name')).not.toBeVisible();
      expect(input(node, 'root_1_name')).toBeVisible();
    });

    it('updates the layout only when native validation opens an item and leaves focus to the browser', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'array',
          items: { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] },
        },
        initialFormData: [{}],
        uiSchema,
      });
      const field = input(node, 'root_0_name');
      const details = elementOf(node, 'details', HTMLDetailsElement);
      const summary = elementOf(details, 'summary', HTMLElement);
      const layout = vi.spyOn(details, 'getBoundingClientRect');
      // Focus the summary without opening the item before validation.
      summary.focus();

      act(() => {
        expect(field.checkValidity()).toBe(false);
      });

      expect(details.open).toBe(true);
      expect(layout).toHaveBeenCalledOnce();
      expect(summary).toHaveFocus();

      expect(field.checkValidity()).toBe(false);
      expect(layout).toHaveBeenCalledOnce();
      expect(summary).toHaveFocus();
    });

    it('keeps a hidden item hidden without adding a disclosure', () => {
      const { node } = createFormComponent({
        schema,
        initialFormData,
        uiSchema: { ...uiSchema, items: { 'ui:widget': 'hidden' } },
      });

      expect(node.querySelector('summary')).toBeNull();
      expect(node.querySelector('input[type=hidden]')).toHaveValue('Alpha');
    });
  });

  describe('Multiple choices list', () => {
    const schema: RJSFSchema = {
      type: 'array',
      title: 'My field',
      items: {
        enum: ['foo', 'bar', 'fuzz'],
        type: 'string',
      },
      uniqueItems: true,
    };

    describe('Select multiple widget', () => {
      it('should render constant item options written as $refs as a multiple select with their titles', () => {
        const { node } = createFormComponent({
          schema: {
            definitions: { red: { const: 'red', title: 'Red' }, blue: { const: 'blue', title: 'Blue' } },
            type: 'object',
            properties: {
              colors: {
                type: 'array',
                uniqueItems: true,
                items: { anyOf: [{ $ref: '#/definitions/red' }, { $ref: '#/definitions/blue' }] },
              },
            },
          },
        });
        expect(node.querySelector('select#root_colors')).toHaveAttribute('multiple');
        expect(Array.from(node.querySelectorAll('select#root_colors option'), (option) => option.textContent)).toEqual([
          'Red',
          'Blue',
        ]);
      });

      it('should render a select widget', () => {
        const { node } = createFormComponent({ schema });

        expect(node.querySelectorAll('select')).toHaveLength(1);
      });

      it('should render a select widget with a label', () => {
        const { node } = createFormComponent({ schema });

        expect(node.querySelector('.rjsf-field label')).toHaveTextContent('My field');
      });

      it('should render a select widget with multiple attribute', () => {
        const { node } = createFormComponent({ schema });

        expect(node.querySelector('.rjsf-field select')).toHaveAttribute('multiple');
      });

      it('should render options', () => {
        const { node } = createFormComponent({ schema });

        expect(node.querySelectorAll('select option')).toHaveLength(3);
      });

      it('should pass ui:placeholder to the select widget', () => {
        const CustomSelect = ({ placeholder }: WidgetProps) => <div id='multiselect-placeholder'>{placeholder}</div>;

        const { node } = createFormComponent({
          schema,
          widgets: { SelectWidget: CustomSelect },
          uiSchema: { 'ui:placeholder': 'Pick some' },
        });

        expect(node.querySelector('#multiselect-placeholder')).toHaveTextContent('Pick some');
      });

      it('should handle a change event', async () => {
        const { node, onChange } = createFormComponent({ schema });

        const select = node.querySelector<HTMLSelectElement>('.rjsf-field select')!;
        const options = select.querySelectorAll<HTMLOptionElement>('option');
        await user.selectOptions(select, [options[0], options[1]]);

        expectToHaveBeenCalledWithFormData(onChange, ['foo', 'bar'], 'root');
      });

      it('should handle a blur event', async () => {
        const onBlur = vi.fn();
        const { node } = createFormComponent({ schema, onBlur });

        const select = node.querySelector<HTMLSelectElement>('.rjsf-field select')!;
        const options = select.querySelectorAll<HTMLOptionElement>('option');
        await user.selectOptions(select, [options[0], options[1]]);
        await user.tab();

        expect(onBlur).toHaveBeenLastCalledWith(select.id, ['foo', 'bar']);
      });

      it('should handle a focus event', async () => {
        const onFocus = vi.fn();
        const { node } = createFormComponent({ schema, onFocus, initialFormData: ['foo', 'bar'] });

        const select = node.querySelector<HTMLSelectElement>('.rjsf-field select')!;
        await user.click(select);

        expect(onFocus).toHaveBeenLastCalledWith(select.id, ['foo', 'bar']);
      });

      it('should fill field with data', () => {
        const { node } = createFormComponent({
          schema,
          initialFormData: ['foo', 'bar'],
        });

        const options = node.querySelectorAll<HTMLOptionElement>('.rjsf-field select option');
        expect(options).toHaveLength(3);
        expect(options[0].selected).toBe(true); // foo
        expect(options[1].selected).toBe(true); // bar
        expect(options[2].selected).toBe(false); // fuzz
      });

      it('should render the select widget with the expected id', () => {
        const { node } = createFormComponent({ schema });

        expect(node.querySelector('select')).toHaveAttribute('id', 'root');
      });

      it('should pass rawErrors down to custom widgets', async () => {
        const { node } = createFormComponent({
          schema,
          widgets: {
            SelectWidget: CustomComponent,
          },
          initialFormData: ['foo', 'foo'],
          liveValidate: 'onChange',
        });
        // trigger the errors by submitting the form since initial render no longer shows them
        await submitForm(node, user);

        const matches = node.querySelectorAll('#custom');
        expect(matches).toHaveLength(1);
        expect(matches[0]).toHaveTextContent('must NOT have duplicate items (items ## 1 and 0 are identical)');
      });

      it('should pass a label as prop to custom widgets', () => {
        const LabelComponent = ({ label }: WidgetProps) => <div id='test'>{label}</div>;
        const { node } = createFormComponent({
          schema,
          widgets: {
            SelectWidget: LabelComponent,
          },
        });

        const matches = node.querySelectorAll('#test');
        expect(matches).toHaveLength(1);
        expect(matches[0]).toHaveTextContent(schema.title!);
      });

      it("should pass an additional property's key as the label to custom widgets, as its template shows", () => {
        const LabelComponent = ({ label }: WidgetProps) => <div data-label={label} />;
        const { node } = createFormComponent({
          schema: { type: 'object', additionalProperties: schema },
          widgets: { SelectWidget: LabelComponent },
          initialFormData: { start: ['foo'] },
        });

        expect(node.querySelector(`#${fieldLabelId('root_start')}`)?.textContent).toBe('start');
        expect(node.querySelector('[data-label]')).toHaveAttribute('data-label', 'start');
      });

      it('should pass uiSchema to multiselect', () => {
        const { node } = createFormComponent({
          schema,
          uiSchema: {
            'ui:enumDisabled': ['bar'],
          },
        });

        expect(node.querySelector("option[value='1']")).toBeDisabled(); // use index
      });

      it('should use ui:enumNames from items uiSchema as option labels', () => {
        const enumSchema: RJSFSchema = {
          title: 'Demo',
          type: 'array',
          items: {
            type: 'integer',
            enum: [1, 2, 3],
          },
          uniqueItems: true,
        };
        const enumUiSchema: UiSchema = {
          items: {
            'ui:enumNames': ['A', 'B', 'C'],
          },
        };
        const { node } = createFormComponent({ schema: enumSchema, uiSchema: enumUiSchema });

        const options = node.querySelectorAll('select option');
        expect(options).toHaveLength(3);
        expect(options[0]).toHaveTextContent('A');
        expect(options[1]).toHaveTextContent('B');
        expect(options[2]).toHaveTextContent('C');
      });

      it("falls back to ui:enumNames from array's uiSchema as option labels (#4985)", () => {
        const enumSchema: RJSFSchema = {
          title: 'Demo',
          type: 'array',
          items: {
            type: 'integer',
            enum: [1, 2, 3],
          },
          uniqueItems: true,
        };
        const enumUiSchema: UiSchema = {
          'ui:enumNames': ['A', 'B', 'C'],
        };
        const { node } = createFormComponent({ schema: enumSchema, uiSchema: enumUiSchema });

        const options = node.querySelectorAll('select option');
        expect(options).toHaveLength(3);
        expect(options[0]).toHaveTextContent('A');
        expect(options[1]).toHaveTextContent('B');
        expect(options[2]).toHaveTextContent('C');
      });
    });

    describe('CheckboxesWidget', () => {
      const uiSchema: UiSchema = {
        'ui:widget': 'checkboxes',
      };

      it('should render the expected number of checkboxes', () => {
        const { node } = createFormComponent({ schema, uiSchema });

        expect(node.querySelectorAll('[type=checkbox]')).toHaveLength(3);
      });

      const requiredColors = (minItems?: number): RJSFSchema => ({
        type: 'object',
        required: ['c'],
        properties: {
          c: {
            type: 'array',
            title: 'Colors',
            items: { type: 'string', enum: ['a', 'b'] },
            uniqueItems: true,
            ...(minItems !== undefined && { minItems }),
          },
        },
      });

      // A required group left alone holds `[]`, so only `minItems` demands a checked box, and the cue says what the form
      // demands. No box takes `required`, which would demand every box be checked (#5573)
      it.each([
        [undefined, 'Colors', false],
        [1, 'Colors required', true],
      ] as const)('given minItems %s, names the group "%s" and submits accordingly', async (minItems, name, blocks) => {
        const { node, onSubmit, onError } = createFormComponent({
          schema: requiredColors(minItems),
          uiSchema: { c: uiSchema },
        });

        expect(screen.getByRole('group', { name })).toBeInTheDocument();
        expect(node.querySelectorAll('[type=checkbox][required]')).toHaveLength(0);
        await submitForm(node, user);
        expect(onSubmit).toHaveBeenCalledTimes(blocks ? 0 : 1);
        expect(onError).toHaveBeenCalledTimes(blocks ? 1 : 0);
      });

      it.each([
        [undefined, false],
        [1, true],
      ] as const)('given minItems %s, hands a widget of its own required %s', (minItems, required) => {
        const CheckboxesWidget = vi.fn<(props: WidgetProps) => null>(() => null);
        createFormComponent({
          schema: requiredColors(minItems),
          uiSchema: { c: uiSchema },
          widgets: { CheckboxesWidget },
        });

        expect(CheckboxesWidget.mock.lastCall?.[0].required).toBe(required);
      });

      it('should render the expected labels', () => {
        const { node } = createFormComponent({ schema, uiSchema });

        const labels = [].map.call(node.querySelectorAll('.rjsf-checkbox label'), (node: Element) => node.textContent);
        expect(labels).toEqual(['foo', 'bar', 'fuzz']);
      });

      it('should handle a change event', async () => {
        const { node, onChange } = createFormComponent({
          schema,
          uiSchema,
        });

        await user.click(node.querySelectorAll('[type=checkbox]')[0]);
        await user.click(node.querySelectorAll('[type=checkbox]')[2]);

        expectToHaveBeenCalledWithFormData(onChange, ['foo', 'fuzz'], 'root');
      });

      it('should fill properly field with data that is not an array and handle change event', async () => {
        const { node, onChange } = createFormComponent({
          schema,
          uiSchema,
          initialFormData: 'foo',
        });

        let labels = [].map.call(node.querySelectorAll('[type=checkbox]'), (node: HTMLInputElement) => node.checked);
        expect(labels).toEqual([true, false, false]);

        await user.click(node.querySelectorAll('[type=checkbox]')[2]);

        expectToHaveBeenCalledWithFormData(onChange, ['foo', 'fuzz'], 'root');
        labels = [].map.call(node.querySelectorAll('[type=checkbox]'), (node: HTMLInputElement) => node.checked);
        expect(labels).toEqual([true, false, true]);
      });

      it('should fill field with array of data', () => {
        const { node } = createFormComponent({
          schema,
          uiSchema,
          initialFormData: ['foo', 'fuzz'],
        });

        const labels = [].map.call(node.querySelectorAll('[type=checkbox]'), (node: HTMLInputElement) => node.checked);
        expect(labels).toEqual([true, false, true]);
      });

      it('should render the widget with the expected id', () => {
        const { node } = createFormComponent({ schema, uiSchema });

        expect(node.querySelector('.rjsf-checkboxes')).toHaveAttribute('id', 'root');
      });

      it('should support inline checkboxes', () => {
        const { node } = createFormComponent({
          schema,
          uiSchema: {
            'ui:widget': 'checkboxes',
            'ui:options': {
              inline: true,
            },
          },
        });

        expect(node.querySelectorAll('.rjsf-checkbox-inline')).toHaveLength(3);
      });

      it('should pass rawErrors down to custom widgets', async () => {
        const schema: RJSFSchema = {
          type: 'array',
          title: 'My field',
          items: {
            enum: ['foo', 'bar', 'fuzz'],
            type: 'string',
          },
          minItems: 3,
          uniqueItems: true,
        };

        const { node } = createFormComponent({
          schema,
          widgets: {
            CheckboxesWidget: CustomComponent,
          },
          uiSchema,
          initialFormData: [],
          liveValidate: 'onChange',
        });

        // trigger the errors by submitting the form since initial render no longer shows them
        await submitForm(node, user);

        const matches = node.querySelectorAll('#custom');
        expect(matches).toHaveLength(1);
        expect(matches[0]).toHaveTextContent('must NOT have fewer than 3 items');
      });

      it('should pass uiSchema to checkboxes', () => {
        const { node } = createFormComponent({
          schema: {
            type: 'array',
            items: {
              enum: ['foo', 'bar', 'fuzz'],
              type: 'string',
            },
            uniqueItems: true,
          },
          uiSchema: {
            'ui:widget': 'checkboxes',
            'ui:options': {
              inline: true,
            },
          },
        });

        expect(node.querySelectorAll('.rjsf-checkbox-inline')).toHaveLength(3);
      });
    });

    describe('labelled by ui:definitions (#6034)', () => {
      const refs = (...names: string[]) => names.map((name) => ({ $ref: `#/$defs/${name}` }));
      const $defs: RJSFSchema['$defs'] = {
        A: { const: 'a' },
        B: { const: 'b' },
        C: { const: 'c' },
        Never: false,
        Always: true,
        ToB: { $ref: '#/$defs/B' },
        BC: { allOf: [{ const: 'b' }, { const: 'c' }] },
        AOrB: { $ref: '#/$defs/A', const: 'b' },
        Loop: { $ref: '#/$defs/Loop' },
        AOrSelf: { anyOf: [{ const: 'a' }, { $ref: '#/$defs/AOrSelf' }] },
        Lang: { type: 'string', oneOf: refs('A', 'B', 'C') },
        Abc: { type: 'string', enum: ['a', 'b', 'c'] },
      };
      const definitions = {
        '#/$defs/A': { 'ui:title': 'A-def' },
        '#/$defs/B': { 'ui:title': 'B-def' },
        '#/$defs/C': { 'ui:title': 'C-def' },
        '#/$defs/Lang': { oneOf: [{ 'ui:title': 'A-lang' }] },
        '#/$defs/Abc': { 'ui:enumNames': ['A-abc', 'B-abc', 'C-abc'] },
      };
      const langsOf = (items: RJSFSchema): RJSFSchema => ({
        type: 'object',
        $defs,
        properties: { langs: { type: 'array', uniqueItems: true, items } },
      });
      const branched: RJSFSchema = {
        type: 'string',
        enum: ['a', 'b', 'x'],
        if: { const: 'a' },
        then: { enum: ['a', 'b'] },
        else: { enum: ['x'] },
      };
      const optionLabels = () =>
        Array.from(screen.getByRole('listbox').querySelectorAll('option'), (option) => option.textContent);

      it.each<[string, RJSFSchema, string[]]>([
        ['a oneOf', { type: 'string', oneOf: refs('A', 'B', 'C') }, ['A-def', 'B-def', 'C-def']],
        ['an anyOf', { type: 'string', anyOf: refs('A', 'B', 'C') }, ['A-def', 'B-def', 'C-def']],
        ['a $ref to a oneOf with an entry of its own', { $ref: '#/$defs/Lang' }, ['A-lang', 'B-def', 'C-def']],
        ['a $ref to an enum with an entry of its own', { $ref: '#/$defs/Abc' }, ['A-abc', 'B-abc', 'C-abc']],
      ])('as a multiple select of %s', async (_, items, labels) => {
        const { onChange } = createFormComponent({
          schema: langsOf(items),
          uiSchema: { 'ui:definitions': definitions },
        });
        const select = screen.getByRole('listbox');

        expect(Array.from(select.querySelectorAll('option'), (option) => option.textContent)).toEqual(labels);
        await user.selectOptions(select, labels[labels.length - 1]);

        expectToHaveBeenCalledWithFormData(onChange, { langs: ['c'] }, 'root_langs');
      });
      it('as checkboxes', async () => {
        const { node, onChange } = createFormComponent({
          schema: langsOf({ type: 'string', oneOf: refs('A', 'B', 'C') }),
          uiSchema: { 'ui:definitions': definitions, langs: { 'ui:widget': 'checkboxes' } },
        });

        expect(Array.from(node.querySelectorAll('#root_langs input + span'), (label) => label.textContent)).toEqual([
          'A-def',
          'B-def',
          'C-def',
        ]);
        await user.click(screen.getByLabelText('C-def'));

        expectToHaveBeenCalledWithFormData(onChange, { langs: ['c'] }, 'root_langs');
      });

      // The options name the items' values, so the items uiSchema sets them as a single select of the items reads it,
      // and the array's own, the nearer one, wins where both do (#6045)
      it.each<[string, UiSchema, string[]]>([
        ['their ui:definitions entry', { 'ui:definitions': { '#/$defs/Abc': { 'ui:enumDisabled': ['a'] } } }, ['a']],
        ['the items uiSchema', { langs: { items: { 'ui:enumDisabled': ['a'] } } }, ['a']],
        [
          'the array over the items',
          { langs: { 'ui:enumDisabled': ['b'], items: { 'ui:enumDisabled': ['a'] } } },
          ['b'],
        ],
        [
          'the items where the array leaves it undefined',
          { langs: { 'ui:enumDisabled': undefined, items: { 'ui:enumDisabled': ['a'] } } },
          ['a'],
        ],
        ['an items function', { langs: { items: () => ({ 'ui:enumDisabled': ['a'] }) } }, ['a']],
        ['the first entry of an items list', { langs: { items: [{ 'ui:enumDisabled': ['a'] }] } }, ['a']],
        [
          'the array where an items function returns null',
          { langs: { 'ui:enumDisabled': ['b'], items: () => null } },
          ['b'],
        ],
      ])('disables the options %s names', (_, uiSchema, disabled) => {
        createFormComponent({ schema: langsOf({ $ref: '#/$defs/Abc' }), uiSchema });
        const options = Array.from(screen.getByRole('listbox').querySelectorAll('option'));

        expect(options.filter((option) => option.disabled).map((option) => option.textContent)).toEqual(disabled);
      });
      // The array's `ui:enumDisabled` reaches the widget whatever the items uiSchema is, so its labels show the fallback
      it('labels the options as the array names them where an items function returns null', () => {
        createFormComponent({
          schema: langsOf({ $ref: '#/$defs/Abc' }),
          uiSchema: { langs: { 'ui:enumNames': ['A', 'B', 'C'], items: () => null } },
        });

        expect(optionLabels()).toEqual(['A', 'B', 'C']);
      });
      it.each<[string, UiSchema['items']]>([
        ['the items uiSchema', { 'ui:enumDisabled': ['a'] }],
        ['an items function', () => ({ 'ui:enumDisabled': ['a'] })],
      ])('disables the checkboxes %s names', (_, items) => {
        createFormComponent({
          schema: langsOf({ $ref: '#/$defs/Abc' }),
          uiSchema: { langs: { 'ui:widget': 'checkboxes', items } },
        });

        expect(screen.getByLabelText('a')).toBeDisabled();
        expect(screen.getByLabelText('b')).toBeEnabled();
      });
      it('calls an items function once, with no item, however often the selection changes', async () => {
        const items = vi.fn(() => ({ 'ui:enumDisabled': ['a'] }));
        const formContext = { locale: 'en' };
        createFormComponent({ schema: langsOf({ $ref: '#/$defs/Abc' }), uiSchema: { langs: { items } }, formContext });

        await user.selectOptions(screen.getByRole('listbox'), ['b', 'c']);

        expect(items.mock.calls).toEqual([[undefined, 0, formContext]]);
      });
      it('calls an items function again once the form context changes', () => {
        const items = (_: unknown, __: number, context: { off: string[] }) => ({ 'ui:enumDisabled': context.off });
        const props = { schema: langsOf({ $ref: '#/$defs/Abc' }), uiSchema: { langs: { items } } };
        const { rerender } = createFormComponent({ ...props, formContext: { off: ['a'] } });

        rerender({ ...props, formContext: { off: ['b'] } });

        const disabled = Array.from(screen.getByRole('listbox').querySelectorAll('option:disabled'));
        expect(disabled.map((option) => option.textContent)).toEqual(['b']);
      });
      it('logs an items function that throws with no item, and disables nothing', () => {
        const consoleErrorStub = vi.spyOn(console, 'error').mockImplementation(noop);
        createFormComponent({
          schema: langsOf({ $ref: '#/$defs/Abc' }),
          uiSchema: { langs: { items: (item: string) => ({ 'ui:enumDisabled': [item.trim()] }) } },
        });

        expect(consoleErrorStub).toHaveBeenLastCalledWith(
          'Error executing dynamic uiSchema.items function for langs[0]:',
          expect.any(Error),
        );
        expect(screen.getByRole('listbox').querySelectorAll('option:disabled')).toHaveLength(0);
        consoleErrorStub.mockRestore();
      });
      // Each item is checked against the items schema with its own value, never the array's, so an option is offered
      // where the items schema resolved for it as the item's value still lists it (#6044)
      it.each<[string, RJSFSchema, string[]]>([
        ["an if/then/else on each item's value", branched, ['a', 'x']],
        [
          'an if no item can meet',
          { type: 'string', enum: ['a', 'b'], if: { type: 'array' }, then: { enum: ['a'] } },
          ['a', 'b'],
        ],
        ['a const left undefined', { type: 'string', enum: ['a', 'b'], const: undefined }, ['a', 'b']],
      ])('offers the options the items schema lists with each as the item, for %s', async (_, items, offered) => {
        const { onChange } = createFormComponent({ schema: langsOf(items), formData: { langs: ['a'] } });
        const select = screen.getByRole('listbox');

        expect(optionLabels()).toEqual(offered);
        await user.selectOptions(select, offered);

        expectToHaveBeenCalledWithFormData(onChange, { langs: offered }, 'root_langs');
        expect(optionLabels()).toEqual(offered);
      });
      it("offers each object constant where an if that {} meets doesn't hold for it (#6055)", () => {
        createFormComponent({
          schema: langsOf({
            type: 'object',
            enum: [{ k: 1 }, { k: 3 }],
            if: { properties: { k: { const: 2 } } },
            then: { enum: [{ k: 1 }] },
          }),
          uiSchema: { langs: { items: { 'ui:enumNames': ['One', 'Three'] } } },
        });

        expect(optionLabels()).toEqual(['One', 'Three']);
      });
      // #6181: `{}` meets the `if`, so items resolved with no data list the options of the `then` alone
      describe("of object constants only the items' then and else list", () => {
        const optionOf = (k: string): RJSFSchema => ({ const: { k }, title: k.toUpperCase() });
        const perBranch: RJSFSchema = {
          type: 'object',
          if: { properties: { k: { const: 'a' } } },
          then: { oneOf: [optionOf('a')] },
          else: { oneOf: [optionOf('x')] },
        };

        it.each<[string, RJSFSchema, string[]]>([
          ['the items themselves', perBranch, ['A', 'X']],
          ['a $ref', { $ref: '#/$defs/PerBranch' }, ['A', 'X']],
          ['an allOf', { allOf: [perBranch] }, ['A', 'X']],
          [
            'an if within the else',
            {
              ...perBranch,
              else: {
                if: { properties: { k: { const: 'x' } } },
                then: { oneOf: [optionOf('x')] },
                else: { oneOf: [optionOf('z')] },
              },
            },
            ['A', 'X', 'Z'],
          ],
          [
            "a branch listing the other's option too, which that option's own branch rejects",
            { ...perBranch, then: { oneOf: [optionOf('a'), { const: { k: 'x' }, title: 'rejected' }] } },
            ['A', 'X'],
          ],
        ])('offers the options of every branch, for %s', (_, items, offered) => {
          createFormComponent({
            schema: { ...langsOf(items), $defs: { PerBranch: perBranch } },
            formData: { langs: [{ k: 'x' }] },
          });

          expect(optionLabels()).toEqual(offered);
          expect(screen.getByRole('option', { name: 'X', selected: true })).toBeInTheDocument();
        });
        it('offers the options of the then where the else is a $ref only the validator can resolve', () => {
          const $id = 'https://example.com/else.json';
          createFormComponent(
            { schema: langsOf({ ...perBranch, else: { $ref: $id } }) },
            customizeValidator({ ajvOptionsOverrides: { schemas: [{ $id, enum: [{ k: 'x' }] }] } }),
          );

          expect(optionLabels()).toEqual(['A']);
        });
        it('throws for a $ref the schema itself should define in a branch no option takes', () => {
          expect(() =>
            createFormComponent({ schema: langsOf({ ...perBranch, then: { $ref: '#/$defs/Typo' } }) }),
          ).toThrow('Could not find a definition for #/$defs/Typo.');
        });
        it('offers a held option beside a nested branch that is a $ref only the validator can resolve', () => {
          const $id = 'https://example.com/then.json';
          const inner: RJSFSchema = {
            if: { properties: { k: { const: 'x' } } },
            then: { $ref: $id },
            else: { oneOf: [optionOf('y')] },
          };
          createFormComponent(
            { schema: langsOf({ ...perBranch, else: inner }), formData: { langs: [{ k: 'y' }] } },
            customizeValidator({ ajvOptionsOverrides: { schemas: [{ $id, title: 'X' }] } }),
          );

          expect(optionLabels()).toEqual(['A', 'Y']);
          expect(screen.getByRole('option', { name: 'Y', selected: true })).toBeInTheDocument();
        });
        it('counts the names of the values listed beside such a $ref, which are left out', () => {
          const $id = 'https://example.com/then.json';
          const inner: RJSFSchema = {
            if: { properties: { k: { const: 'x' } } },
            then: { $ref: $id, enum: [{ k: 'x' }] },
            else: { enum: [{ k: 'y' }] },
          };
          createFormComponent(
            {
              schema: langsOf({ ...perBranch, then: { enum: [{ k: 'a' }] }, else: inner }),
              uiSchema: { langs: { items: { 'ui:enumNames': ['1', '2', '3'] } } },
              formData: { langs: [{ k: 'y' }] },
            },
            customizeValidator({ ajvOptionsOverrides: { schemas: [{ $id, title: 'X' }] } }),
          );

          expect(optionLabels()).toEqual(['1', '3']);
          expect(screen.getByRole('option', { name: '3', selected: true })).toBeInTheDocument();
        });
        it('leaves out only an option that takes a $ref only the validator can resolve, and keeps the names in place', () => {
          const $id = 'https://example.com/then.json';
          createFormComponent(
            {
              schema: langsOf({
                ...perBranch,
                else: {
                  oneOf: [optionOf('y'), optionOf('x')],
                  if: { properties: { k: { const: 'y' } } },
                  then: { $ref: $id },
                },
              }),
              uiSchema: { langs: { items: { oneOf: ['1', '2', '3'].map((title) => ({ 'ui:title': title })) } } },
            },
            customizeValidator({ ajvOptionsOverrides: { schemas: [{ $id, title: 'Y' }] } }),
          );

          expect(optionLabels()).toEqual(['1', '3']);
        });
        it('labels each option by its position among those of every branch', async () => {
          const { onChange } = createFormComponent({
            schema: langsOf({ ...perBranch, then: { enum: [{ k: 'a' }, { k: 'b' }] }, else: { enum: [{ k: 'x' }] } }),
            uiSchema: { langs: { items: { 'ui:enumNames': ['Alpha', 'Bravo', 'X-ray'] } } },
          });

          // `b` fails the `if`, and the `else` leaves it out
          expect(optionLabels()).toEqual(['Alpha', 'X-ray']);
          await user.selectOptions(screen.getByRole('listbox'), 'X-ray');

          expectToHaveBeenCalledWithFormData(onChange, { langs: [{ k: 'x' }] }, 'root_langs');
        });
        it('offers the options of the branches within one whose type allows no object', () => {
          createFormComponent({
            schema: langsOf({
              if: { type: 'object' },
              then: { enum: [{ k: 'a' }] },
              else: { type: 'string', if: { const: 'x' }, then: { enum: ['x'] }, else: { enum: ['y'] } },
            }),
            uiSchema: { langs: { items: { 'ui:enumNames': ['1', '2', '3'] } } },
            formData: { langs: ['x'] },
          });

          expect(optionLabels()).toEqual(['1', '2', '3']);
          expect(screen.getByRole('option', { name: '2', selected: true })).toBeInTheDocument();
        });
        it('keeps the value held when one of the other branch is selected', async () => {
          const { onChange } = createFormComponent({ schema: langsOf(perBranch), formData: { langs: [{ k: 'x' }] } });

          await user.selectOptions(screen.getByRole('listbox'), 'A');

          expectToHaveBeenCalledWithFormData(onChange, { langs: [{ k: 'a' }, { k: 'x' }] }, 'root_langs');
        });
        it('offers them as checkboxes', async () => {
          const { onChange } = createFormComponent({
            schema: langsOf(perBranch),
            uiSchema: { langs: { 'ui:widget': 'checkboxes' } },
            formData: { langs: [{ k: 'a' }] },
          });

          expect(screen.getByRole('checkbox', { name: 'A' })).toBeChecked();
          expect(screen.getByRole('checkbox', { name: 'X' })).not.toBeChecked();
          await user.click(screen.getByRole('checkbox', { name: 'X' }));

          expectToHaveBeenCalledWithFormData(onChange, { langs: [{ k: 'a' }, { k: 'x' }] }, 'root_langs');
        });
        it('orders the options of the branches together by the items ui:enumOrder', () => {
          createFormComponent({
            schema: langsOf({ ...perBranch, else: { oneOf: [optionOf('x'), optionOf('y')] } }),
            uiSchema: { langs: { items: { 'ui:enumOrder': [{ k: 'y' }, { k: 'a' }, { k: 'x' }] } } },
          });

          expect(optionLabels()).toEqual(['Y', 'A', 'X']);
        });
        it.each<[string, RJSFSchema, UiSchema]>([
          ['a discriminator', { discriminator: { propertyName: 'k' } }, {}],
          ['ui:optionsSchemaSelector', {}, { 'ui:optionsSchemaSelector': 'k' }],
        ])(
          'leaves the options read through %s in schema order, whatever ui:enumOrder names',
          (_, selector, uiItems) => {
            const keyed = (k: string): RJSFSchema => ({ ...optionOf(k), properties: { k: { const: k } } });
            createFormComponent({
              schema: langsOf({
                ...perBranch,
                ...selector,
                then: { oneOf: [keyed('a')] },
                else: { oneOf: [keyed('x'), keyed('y')] },
              }),
              uiSchema: { langs: { items: { ...uiItems, 'ui:enumOrder': ['y', 'x', 'a'] } } },
            });

            expect(optionLabels()).toEqual(['A', 'X', 'Y']);
          },
        );
        it('reads them once as the form context changes', () => {
          const firstOptions: unknown[] = [];
          function Recorded({ options }: WidgetProps) {
            firstOptions.push(options.enumOptions?.[0]);
            return null;
          }
          const props = { schema: langsOf(perBranch), uiSchema: { langs: { 'ui:widget': Recorded } } };
          const { rerender } = createFormComponent({ ...props, formContext: { locale: 'en' } });

          rerender({ ...props, formContext: { locale: 'fr' } });

          expect(firstOptions.length).toBeGreaterThan(1);
          expect(firstOptions[0]).toBeDefined();
          expect(firstOptions.at(-1)).toBe(firstOptions[0]);
        });
      });
      it.each<[string, RJSFSchema]>([
        ['false', { type: 'string', enum: ['a', 'b'], if: { const: 'b' }, then: false }],
        ['a $ref to false', { type: 'string', enum: ['a', 'b'], if: { const: 'b' }, then: { $ref: '#/$defs/Never' } }],
        ['another constant', { type: 'string', enum: ['a', 'b'], if: { const: 'b' }, then: { const: 'a' } }],
        [
          'a not of its constant',
          { type: 'string', enum: ['a', 'b'], if: { const: 'b' }, then: { not: { const: 'b' } } },
        ],
        [
          'a not of an enum holding it',
          { type: 'string', enum: ['a', 'b'], if: { const: 'b' }, then: { not: { enum: ['b'] } } },
        ],
        [
          'a not of a $ref to its constant',
          { oneOf: [{ const: 'a' }, { const: 'b' }], if: { const: 'b' }, then: { not: { $ref: '#/$defs/B' } } },
        ],
        [
          'a not of a $ref to a $ref to its constant',
          { oneOf: [{ const: 'a' }, { const: 'b' }], if: { const: 'b' }, then: { not: { $ref: '#/$defs/ToB' } } },
        ],
        [
          'two nots, one of its constant',
          {
            type: 'string',
            enum: ['a', 'b'],
            if: { const: 'b' },
            then: { allOf: [{ not: { const: 'b' } }, { not: { const: 'z' } }] },
          },
        ],
        [
          'a oneOf narrowing the anyOf',
          { anyOf: [{ const: 'a' }, { const: 'b' }], if: { const: 'a' }, else: { oneOf: [{ const: 'a' }] } },
        ],
        [
          'a oneOf narrowing the enum',
          { type: 'string', enum: ['a', 'b'], if: { const: 'a' }, else: { oneOf: [{ const: 'a' }] } },
        ],
        [
          'a oneOf of $refs narrowing the anyOf',
          { anyOf: refs('A', 'B'), if: { const: 'a' }, else: { oneOf: refs('A') } },
        ],
        [
          'false beside a not of the items own',
          { type: 'string', enum: ['a', 'b'], not: { const: 'z' }, if: { const: 'b' }, then: false },
        ],
        [
          'a not of its constant beside a not of the items own',
          { type: 'string', enum: ['a', 'b'], not: { const: 'z' }, if: { const: 'b' }, then: { not: { const: 'b' } } },
        ],
        [
          'a not of its constant in an allOf beside a not of the items own',
          { type: 'string', enum: ['a', 'b'], not: { const: 'z' }, allOf: [{ not: { const: 'b' } }] },
        ],
      ])('offers no option the branch its value takes rejects with %s (#6054)', (_, items) => {
        createFormComponent({ schema: langsOf(items) });

        expect(optionLabels()).toEqual(['a']);
      });
      it.each<[string, RJSFSchema['not'], string[]]>([
        ['its constant beside a keyword it does not read', { const: 'b', minLength: 2 }, ['a', 'b']],
        ['an enum holding the value beside another constant', { const: 'b', enum: ['a', 'b'] }, ['a']],
        ['a $ref to false, which accepts no value', { $ref: '#/$defs/Never' }, ['a', 'b']],
        ['a $ref beside a constant it does not name', { $ref: '#/$defs/A', const: 'b' }, ['a', 'b']],
        ['a $ref naming no definition', { $ref: '#/$defs/Missing' }, ['a', 'b']],
        // The validator applies a definition as written, where `retrieveSchema()` merges it into one `const`
        ['a $ref to an allOf of two constants, which accepts no value', { $ref: '#/$defs/BC' }, ['a', 'b']],
        ['a $ref to a $ref beside another constant, which accepts no value', { $ref: '#/$defs/AOrB' }, ['a', 'b']],
        ['a $ref to true, which accepts every value', { $ref: '#/$defs/Always' }, []],
        ['a $ref to itself', { $ref: '#/$defs/Loop' }, ['a', 'b']],
        ['a $ref to an anyOf holding a $ref to itself', { $ref: '#/$defs/AOrSelf' }, ['b']],
      ])('offers what the validator does under a not of %s', (_, not, offered) => {
        createFormComponent({ schema: langsOf({ type: 'string', enum: ['a', 'b'], not }) });

        expect(optionLabels()).toEqual(offered);
      });
      it.each(['$id', 'id'])(
        'offers the option a not of a $ref names where a nested %s may give the $ref another base',
        (keyword) => {
          createFormComponent({
            schema: langsOf({
              [keyword]: 'https://example.com/items',
              $defs: { B: { const: 'z' } },
              type: 'string',
              enum: ['a', 'b'],
              not: { $ref: '#/$defs/B' },
            }),
          });

          expect(optionLabels()).toEqual(['a', 'b']);
        },
      );
      it('offers the option a not of a $ref names where a nested $id may give the $ref another base under a property named enum', () => {
        createFormComponent({
          schema: {
            type: 'object',
            $defs,
            properties: {
              enum: {
                $id: 'https://example.com/langs',
                $defs: { B: { const: 'z' } },
                type: 'array',
                uniqueItems: true,
                items: { type: 'string', enum: ['a', 'b'], not: { $ref: '#/$defs/B' } },
              },
            },
          },
        });

        expect(optionLabels()).toEqual(['a', 'b']);
      });
      it('follows a $ref in a not where an $id appears only in a value', () => {
        createFormComponent({
          schema: langsOf({ type: 'string', enum: ['a', 'b'], not: { $ref: '#/$defs/B' }, examples: [{ $id: 'x' }] }),
        });

        expect(optionLabels()).toEqual(['a']);
      });
      it('offers the option a not of a percent-encoded $ref names, which the validator decodes', () => {
        createFormComponent({
          schema: {
            ...langsOf({ type: 'string', enum: ['a', 'b'], not: { $ref: '#/$defs/A%20B' } }),
            $defs: { ...$defs, 'A B': { const: 'a' }, 'A%20B': { const: 'b' } },
          },
        });

        expect(optionLabels()).toEqual(['a', 'b']);
      });
      it('offers no object option a not of an enum names by an equal object', () => {
        createFormComponent({ schema: langsOf({ enum: [{ k: 'a' }, { k: 'b' }], not: { enum: [{ k: 'b' }] } }) });

        expect(optionLabels()).toEqual(['{"k":"a"}']);
      });
      it('offers the object option neither the items nor its branch names by a not, though merging their consts does', () => {
        createFormComponent({
          schema: langsOf({
            enum: [{ lang: 'en', region: 'US' }, { lang: 'en' }, { lang: 'fr', region: 'US' }],
            not: { const: { lang: 'en' } },
            if: { required: ['region'], properties: { region: { const: 'US' } } },
            then: { not: { const: { region: 'US' } } },
          }),
        });

        expect(optionLabels()).toEqual(['{"lang":"en","region":"US"}', '{"lang":"fr","region":"US"}']);
      });
      // Neither `not`'s `const` equals an object holding both keys, so the validator accepts every option
      it('offers every object option where two added nots reject none of them', () => {
        createFormComponent({
          schema: langsOf({
            enum: [{ lang: 'en', region: 'US' }, { lang: 'en' }, { lang: 'fr', region: 'US' }],
            if: { required: ['region'], properties: { region: { const: 'US' } } },
            then: { not: { const: { lang: 'en' } } },
            dependencies: { region: { not: { const: { region: 'US' } } } },
          }),
        });

        expect(optionLabels()).toEqual(['{"lang":"en","region":"US"}', '{"lang":"en"}', '{"lang":"fr","region":"US"}']);
      });
      // Where the items reach their own `not` through a `$ref` they keep, `retrieveSchema()` joins it with a branch's
      // as an `anyOf`, so an option either names is left out
      const required: RJSFSchema['if'] = { required: ['region'], properties: { region: { const: 'US' } } };
      const sibling: RJSFSchema = { $ref: '#/$defs/Langs', title: 'Languages' };
      const nested: RJSFSchema['$defs'] = { Other: { $id: 'https://example.com/other' } };
      it.each<[string, RJSFSchema, RJSFSchema['$defs'], RJSFSchema['if']]>([
        ['has a sibling, under an if reading the value', sibling, {}, required],
        ['has a sibling, under an if: {}', sibling, {}, {}],
        ['has a sibling, under an if: true', sibling, {}, true],
        [
          'a nested $id keeps from following, under an if reading the value',
          { $ref: '#/$defs/Langs' },
          nested,
          required,
        ],
        ['a nested $id keeps from following, under an if: {}', { $ref: '#/$defs/Langs' }, nested, {}],
      ])('leaves out the object option the items own not names through a $ref that %s', (_, items, more, ifs) => {
        const Langs: RJSFSchema = {
          enum: [{ lang: 'en', region: 'US' }, { lang: 'en' }, { lang: 'fr', region: 'US' }],
          not: { const: { lang: 'en' } },
          if: ifs,
          then: { not: { const: { region: 'US' } } },
        };
        createFormComponent({ schema: { ...langsOf(items), $defs: { ...$defs, Langs, ...more } } });

        expect(optionLabels()).toEqual(['{"lang":"en","region":"US"}', '{"lang":"fr","region":"US"}']);
      });
      it.each<[string, RJSFSchema, RJSFSchema['$defs']]>([
        ['has a sibling', { $ref: '#/$defs/NotB', title: 'Languages' }, {}],
        ['a nested $id keeps from following', { $ref: '#/$defs/NotB' }, nested],
      ])('leaves out the option the items own not names through a $ref that %s', (_, items, more) => {
        const NotB: RJSFSchema = { type: 'string', enum: ['a', 'b'], not: { const: 'b' } };
        createFormComponent({ schema: { ...langsOf(items), $defs: { ...$defs, NotB, ...more } } });

        expect(optionLabels()).toEqual(['a']);
      });
      it.each<[string, RJSFSchema]>([
        ['an if: true', { type: 'string', enum: ['a', 'b'], if: true, then: { not: { const: 'b' } } }],
        ['an allOf', { type: 'string', enum: ['a', 'b'], allOf: [{ not: { const: 'b' } }] }],
      ])(
        'offers no option the not of %s names where the items keep a $ref with a sibling to a definition with no not of its own',
        (_, NoNot) => {
          createFormComponent({
            schema: { ...langsOf({ $ref: '#/$defs/NoNot', title: 'Languages' }), $defs: { ...$defs, NoNot } },
          });

          expect(optionLabels()).toEqual(['a']);
        },
      );
      it.each<[string, RJSFSchema]>([
        ['enum', { enum: [{ k: 'x' }, { k: 'y' }] }],
        ['anyOf', { anyOf: [{ const: { k: 'x' } }, { const: { k: 'y' } }] }],
      ])('offers the %s options beside a oneOf a discriminator reads its own values from', (_, listed) => {
        const shape = (k: string): RJSFSchema => ({ type: 'object', properties: { k: { const: k } } });
        createFormComponent({
          schema: langsOf({
            ...listed,
            discriminator: { propertyName: 'k' },
            oneOf: [shape('x'), shape('y')],
          }),
        });

        expect(optionLabels()).toEqual(['{"k":"x"}', '{"k":"y"}']);
      });
      // An option the items don't list for itself stays once it was selected, so it can be cleared, and clearing it moves
      // no other option into its place under the user's focus
      it('keeps the option of a selected value the items schema rejects for itself', async () => {
        const { onChange } = createFormComponent({
          schema: langsOf(branched),
          formData: { langs: ['b'] },
        });
        const select = screen.getByRole('listbox');

        expect(optionLabels()).toEqual(['a', 'b', 'x']);
        await user.deselectOptions(select, 'b');

        expectToHaveBeenCalledWithFormData(onChange, { langs: [] }, 'root_langs');
        expect(optionLabels()).toEqual(['a', 'b', 'x']);
      });
      it('picks no other option where the user presses Space again on the one just cleared', async () => {
        const { onChange } = createFormComponent({
          schema: langsOf(branched),
          uiSchema: { langs: { 'ui:widget': 'checkboxes' } },
          formData: { langs: ['b'] },
        });
        screen.getByLabelText('b').focus();

        await user.keyboard(' ');

        expectToHaveBeenCalledWithFormData(onChange, { langs: [] }, 'root_langs');
        expect(screen.getByLabelText('b')).toHaveFocus();

        await user.keyboard(' ');

        expectToHaveBeenCalledWithFormData(onChange, { langs: ['b'] }, 'root_langs');
      });
      it('keeps the option of a value the items schema rejects that arrives after the first render', async () => {
        const schema = langsOf(branched);
        const { rerender, onChange } = createFormComponent({ schema, formData: { langs: [] } });
        expect(optionLabels()).toEqual(['a', 'x']);

        rerender({ schema, formData: { langs: ['b'] } });
        expect(optionLabels()).toEqual(['a', 'b', 'x']);
        await user.deselectOptions(screen.getByRole('listbox'), 'b');

        expectToHaveBeenCalledWithFormData(onChange, { langs: [] }, 'root_langs');
        expect(optionLabels()).toEqual(['a', 'b', 'x']);
      });
      it('offers the options a ui:optionsSchemaSelector in the items uiSchema reads', () => {
        const option = (k: string): RJSFSchema => ({ const: { k }, title: k, properties: { k: { const: k } } });
        createFormComponent({
          schema: langsOf({ oneOf: [option('a'), option('b')] }),
          uiSchema: { langs: { items: { 'ui:optionsSchemaSelector': 'k' } } },
        });

        expect(optionLabels()).toEqual(['a', 'b']);
      });
      it('offers an option whose branch adds an anyOf of no constants under a ui:optionsSchemaSelector', () => {
        const option = (k: string): RJSFSchema => ({ const: { k }, title: k, properties: { k: { const: k } } });
        createFormComponent({
          schema: langsOf({
            oneOf: [option('a'), option('b')],
            if: { const: { k: 'a' } },
            then: { anyOf: [{ minLength: 1 }, { pattern: 'z' }] },
          }),
          uiSchema: { langs: { items: { 'ui:optionsSchemaSelector': 'k' } } },
        });

        expect(optionLabels()).toEqual(['a', 'b']);
      });
      describe('of object constants declaring the property a selector names (#6086)', () => {
        const option = (k: string): RJSFSchema => ({ const: { k }, title: k, properties: { k: { const: k } } });
        const oneOf = [option('a'), option('b')];
        const discriminated = { discriminator: { propertyName: 'k' }, oneOf };
        const cases: [string, RJSFSchema, UiSchema][] = [
          ['a ui:optionsSchemaSelector', { oneOf }, { 'ui:optionsSchemaSelector': 'k' }],
          ['a discriminator', discriminated, {}],
        ];

        it.each(cases)(
          'stores the constant of the option picked under %s, which is valid',
          async (_, items, uiSchema) => {
            const { node, onChange, onSubmit, onError } = createFormComponent({
              schema: langsOf(items),
              uiSchema: { langs: { items: uiSchema } },
            });

            await user.selectOptions(screen.getByRole('listbox'), 'a');
            expectToHaveBeenCalledWithFormData(onChange, { langs: [{ k: 'a' }] }, 'root_langs');
            expect(screen.getByRole<HTMLOptionElement>('option', { name: 'a' }).selected).toBe(true);

            await submitForm(node, user);
            expect(onError).not.toHaveBeenCalled();
            expectToHaveBeenCalledWithFormData(onSubmit, { langs: [{ k: 'a' }] }, true);
          },
        );
        it.each(cases)('disables the option a ui:enumDisabled names by its constant under %s', (_, items, uiSchema) => {
          createFormComponent({
            schema: langsOf(items),
            uiSchema: { langs: { items: { ...uiSchema, 'ui:enumDisabled': [{ k: 'a' }] } } },
          });

          expect(screen.getByRole('option', { name: 'a' })).toBeDisabled();
          expect(screen.getByRole('option', { name: 'b' })).toBeEnabled();
        });
        // The option's constant is the item, so the items' `const`, `not` and `false` are checked against it, not against
        // the value the selector reads
        it.each<[string, RJSFSchema, string[]]>([
          ['false', { if: { properties: { k: { const: 'a' } } }, then: false }, ['b']],
          ['a not of the value the selector reads', { not: { const: 'a' } }, ['a', 'b']],
          ['a const', { if: { properties: { k: { const: 'a' } } }, then: { const: { k: 'a' } } }, ['a', 'b']],
        ])(
          'offers the options the items accept under a ui:optionsSchemaSelector where they hold %s',
          (_, rule, offered) => {
            createFormComponent({
              schema: langsOf({ oneOf, ...rule }),
              uiSchema: { langs: { items: { 'ui:optionsSchemaSelector': 'k' } } },
            });

            expect(optionLabels()).toEqual(offered);
          },
        );
        it('offers only the options the items accept under a discriminator', () => {
          createFormComponent({ schema: langsOf({ ...discriminated, if: { const: { k: 'b' } }, then: false }) });

          expect(optionLabels()).toEqual(['a']);
        });
        it.each(cases)(
          'labels an untitled option declaring the property without pinning it by its constant under %s (#6092)',
          (_, items, uiSchema) => {
            const untitled = (k: string): RJSFSchema => ({ const: { k }, properties: { k: { type: 'string' } } });
            createFormComponent({
              schema: langsOf({ ...items, oneOf: [untitled('a'), untitled('b')] }),
              uiSchema: { langs: { items: uiSchema } },
            });

            expect(optionLabels()).toEqual(['{"k":"a"}', '{"k":"b"}']);
          },
        );
        it.each(cases)('offers the anyOf options beside a oneOf holding true under %s', (_, items, uiSchema) => {
          createFormComponent({
            schema: langsOf({ ...items, anyOf: oneOf, oneOf: [true] }),
            uiSchema: { langs: { items: uiSchema } },
          });

          expect(optionLabels()).toEqual(['a', 'b']);
        });
      });
      it('offers an option whose branch adds an anyOf that lists no values', () => {
        createFormComponent({
          schema: langsOf({
            type: 'string',
            oneOf: [{ const: 'a' }, { const: 'b' }],
            if: { const: 'a' },
            then: { anyOf: [{ minLength: 1 }, { pattern: 'z' }] },
          }),
        });

        expect(optionLabels()).toEqual(['a', 'b']);
      });
      it('offers an object option the branch it takes lists as an equal copy', () => {
        createFormComponent({
          schema: langsOf({
            if: { properties: { v: { const: 1 } }, required: ['v'] },
            then: { enum: [{ v: 2 }, { v: 1 }] },
            else: { enum: [{ v: 1 }, { v: 3 }] },
          }),
        });

        expect(optionLabels()).toEqual(['{"v":1}', '{"v":3}']);
      });
      it.each<[string, UiSchema['items']]>([
        ['the items uiSchema', { 'ui:options': { optgroups: { First: ['a', 'b'] } } }],
        ['an items function', () => ({ 'ui:options': { optgroups: { First: ['a', 'b'] } } })],
      ])('groups the options as %s names them', (_, items) => {
        createFormComponent({ schema: langsOf({ $ref: '#/$defs/Abc' }), uiSchema: { langs: { items } } });

        expect(screen.getByRole('group', { name: 'First' }).querySelectorAll('option')).toHaveLength(2);
      });
    });

    // A required array left alone holds the `[]` `getDefaultFormState()` seeds it with, which the schema accepts unless
    // `minItems` turns it down, so a widget rendering the whole array is required only then (#5744)
    describe('a required array rendered as one widget', () => {
      const requiredArray = (items: RJSFSchema, minItems?: number): RJSFSchema => ({
        type: 'object',
        required: ['c'],
        properties: {
          c: {
            type: 'array',
            title: 'Colors',
            items,
            uniqueItems: true,
            ...(minItems !== undefined && { minItems }),
          },
        },
      });
      const enumItems: RJSFSchema = { type: 'string', enum: ['a', 'b'] };

      it.each([
        [undefined, false],
        [1, true],
      ] as const)('given minItems %s, makes a multiple select required %s', async (minItems, required) => {
        const { node, onSubmit } = createFormComponent({ schema: requiredArray(enumItems, minItems) });

        expect(screen.getByRole('listbox').hasAttribute('required')).toBe(required);
        expect(node.querySelector('label .rjsf-required') !== null).toBe(required);
        await submitForm(node, user);
        if (required) {
          expect(onSubmit).not.toHaveBeenCalled();
        } else {
          expectToHaveBeenCalledWithFormData(onSubmit, { c: [] }, true);
        }
      });

      it.each([
        ['a multiple select', undefined, false, enumItems, {}, 'SelectWidget'],
        ['a multiple select', 1, true, enumItems, {}, 'SelectWidget'],
        ['a custom widget', undefined, false, { type: 'string' }, { 'ui:widget': 'TagsWidget' }, 'TagsWidget'],
        ['a custom widget', 1, true, { type: 'string' }, { 'ui:widget': 'TagsWidget' }, 'TagsWidget'],
        ['a file input', undefined, false, { type: 'string', format: 'data-url' }, {}, 'FileWidget'],
        ['a file input', 1, true, { type: 'string', format: 'data-url' }, {}, 'FileWidget'],
      ] as const)(
        'hands %s of its own, given minItems %s, required %s',
        (_, minItems, required, items, uiSchema, key) => {
          const Widget = vi.fn<(props: WidgetProps) => null>(() => null);
          createFormComponent({
            schema: requiredArray(items, minItems),
            uiSchema: { c: uiSchema },
            widgets: { [key]: Widget },
          });

          expect(Widget.mock.lastCall?.[0].required).toBe(required);
        },
      );

      it('leaves a required list of items marked, since it renders no widget', () => {
        const { node } = createFormComponent({ schema: requiredArray({ type: 'string' }) });

        expect(node.querySelector('.rjsf-required')).toBeInTheDocument();
      });

      it('requires a multiple select holding no value until it holds `[]`', async () => {
        const { node } = createFormComponent({
          schema: requiredArray(enumItems),
          defaultFormStateBehavior: { emptyObjectFields: 'skipEmptyDefaults' },
        });
        const select = screen.getByRole('listbox');

        expect(select).toBeRequired();
        expect(node.querySelector('label .rjsf-required')).toBeInTheDocument();
        await user.selectOptions(select, 'a');
        await user.deselectOptions(select, 'a');
        expect(select).not.toBeRequired();
        expect(node.querySelector('label .rjsf-required')).not.toBeInTheDocument();
      });

      it('marks a group of checkboxes holding no value', () => {
        const { node } = createFormComponent({
          schema: requiredArray(enumItems),
          uiSchema: { c: { 'ui:widget': 'checkboxes' } },
          defaultFormStateBehavior: { emptyObjectFields: 'skipEmptyDefaults' },
        });

        expect(node.querySelector('.rjsf-required')).toBeInTheDocument();
      });

      const fallbackColors: RJSFSchema = {
        type: ['string', 'array'],
        title: 'Colors',
        items: enumItems,
        uniqueItems: true,
      };

      it.each<[string, RJSFSchema]>([
        ['its field', fallbackColors],
        ['the `anyOf` option shown', { anyOf: [fallbackColors, { type: 'number' }] }],
      ])('leaves the label unmarked while the fallback UI under %s holds `[]` in a multiple select', (_, c) => {
        const { node } = createFormComponent({
          schema: { type: 'object', required: ['c'], properties: { c } },
          initialFormData: { c: [] },
          useFallbackUiForUnsupportedType: true,
        });

        expect(screen.getByRole('listbox')).not.toBeRequired();
        expect(node.querySelector('.rjsf-required')).not.toBeInTheDocument();
      });
    });
  });

  describe('Multiple files field', () => {
    const schema: RJSFSchema = {
      type: 'array',
      title: 'My field',
      items: {
        type: 'string',
        format: 'data-url',
      },
    };

    it('should render an input[type=file] widget', () => {
      const { node } = createFormComponent({ schema });

      expect(node.querySelectorAll('input[type=file]')).toHaveLength(1);
    });

    it('should render a select widget with a label', () => {
      const { node } = createFormComponent({ schema });

      expect(node.querySelector('.rjsf-field label')).toHaveTextContent('My field');
    });

    it('should render a file widget with multiple attribute', () => {
      const { node } = createFormComponent({ schema });

      expect(node.querySelector('.rjsf-field [type=file]')).toHaveAttribute('multiple');
    });

    it('should handle a two change events that results in two items in the list', async () => {
      const { node, onChange } = createFormComponent({ schema });

      await user.upload(
        node.querySelector('.rjsf-field input[type=file]')!,
        new File([''], 'file1.txt', { type: 'text/plain' }),
      );

      expectToHaveBeenCalledWithFormData(onChange, ['data:text/plain;name=file1.txt;base64,x='], 'root');

      await user.upload(
        node.querySelector('.rjsf-field input[type=file]')!,
        new File([''], 'file2.txt', { type: 'text/plain' }),
      );

      expectToHaveBeenCalledWithFormData(
        onChange,
        ['data:text/plain;name=file1.txt;base64,x=', 'data:text/plain;name=file2.txt;base64,x='],
        'root',
      );
    });

    it('should handle a change event with multiple files that results the same items in the list', async () => {
      const { node, onChange } = createFormComponent({ schema });

      await user.upload(node.querySelector('.rjsf-field input[type=file]')!, [
        new File([''], 'file1.txt', { type: 'text/plain' }),
        new File([''], 'file2.txt', { type: 'text/plain' }),
      ]);

      expectToHaveBeenCalledWithFormData(
        onChange,
        ['data:text/plain;name=file1.txt;base64,x=', 'data:text/plain;name=file2.txt;base64,x='],
        'root',
      );
    });

    it('should fill field with data', () => {
      const { node } = createFormComponent({
        schema,
        initialFormData: [
          'data:text/plain;name=file1.txt;base64,dGVzdDE=',
          'data:image/png;name=file2.png;base64,ZmFrZXBuZw==',
        ],
      });

      const li = node.querySelectorAll('.rjsf-file-info li');

      expect(li).toHaveLength(2);
      expect(li[0]).toHaveTextContent('file1.txt (text/plain, 5 bytes)');
      expect(li[1]).toHaveTextContent('file2.png (image/png, 7 bytes)');
    });

    it('should render the file widget with the expected id', () => {
      const { node } = createFormComponent({ schema });

      expect(node.querySelector('input[type=file]')).toHaveAttribute('id', 'root');
    });

    it('should pass uiSchema to files array', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'array',
          items: {
            type: 'string',
          },
        },
        uiSchema: {
          items: {
            'ui:widget': 'file',
            'ui:options': { accept: '.pdf' },
          },
        },
        initialFormData: [
          'data:text/plain;name=file1.pdf;base64,dGVzdDE=',
          'data:image/png;name=file2.pdf;base64,ZmFrZXBuZw==',
        ],
      });

      expect(node.querySelector('input[type=file]')).toHaveAttribute('accept', '.pdf');
    });

    it('should pass rawErrors down to custom widgets', async () => {
      const schema: RJSFSchema = {
        type: 'array',
        title: 'My field',
        items: {
          type: 'string',
          format: 'data-url',
        },
        minItems: 5,
      };

      const { node } = createFormComponent({
        schema,
        widgets: {
          FileWidget: CustomComponent,
        },
        initialFormData: [],
        liveValidate: 'onChange',
      });

      // trigger the errors by submitting the form since initial render no longer shows them
      await submitForm(node, user);

      const matches = node.querySelectorAll('#custom');
      expect(matches).toHaveLength(1);
      expect(matches[0]).toHaveTextContent('must NOT have fewer than 5 items');
    });

    it('should pass ui:placeholder to the file widget', () => {
      const CustomFileWidget = ({ placeholder }: WidgetProps) => <div id='files-placeholder'>{placeholder}</div>;

      const { node } = createFormComponent({
        schema: { type: 'array', items: { type: 'string', format: 'data-url' } },
        widgets: { FileWidget: CustomFileWidget },
        uiSchema: { 'ui:placeholder': 'Drop files here' },
      });

      expect(node.querySelector('#files-placeholder')).toHaveTextContent('Drop files here');
    });
  });

  describe('Nested lists', () => {
    const schema: RJSFSchema = {
      type: 'array',
      title: 'A list of arrays',
      items: {
        type: 'array',
        title: 'A list of numbers',
        items: {
          type: 'number',
        },
      },
    };

    it('should render two lists of inputs inside of a list', () => {
      const { node } = createFormComponent({
        schema,
        initialFormData: [
          [1, 2],
          [3, 4],
        ],
      });
      expect(node.querySelectorAll('fieldset fieldset')).toHaveLength(2);
    });

    it('should add an inner list when clicking the add button', async () => {
      const { node } = createFormComponent({ schema });
      expect(node.querySelectorAll('fieldset fieldset')).toHaveLength(0);

      await user.click(elementOf(node, '.rjsf-array-item-add'));

      expect(node.querySelectorAll('fieldset fieldset')).toHaveLength(1);
    });

    it('should pass rawErrors down to every level of custom widgets', async () => {
      const CustomItem = (props: ArrayFieldItemTemplateProps) => <div id='custom-item'>{props.children}</div>;
      const CustomTemplate = (props: ArrayFieldTemplateProps) => (
        <div id='custom'>
          {props.items}
          {/* oxlint-disable-next-line typescript/no-deprecated -- exercises the deprecated prop a component without a plan reads */}
          <div id='custom-error'>{props.rawErrors && props.rawErrors.join(', ')}</div>
        </div>
      );

      const schema: RJSFSchema = {
        type: 'array',
        title: 'A list of arrays',
        items: {
          type: 'array',
          title: 'A list of numbers',
          items: {
            type: 'number',
          },
          minItems: 3,
        },
        minItems: 2,
      };

      const { node } = createFormComponent({
        schema,
        templates: { ArrayFieldTemplate: CustomTemplate, ArrayFieldItemTemplate: CustomItem },
        initialFormData: [[]],
        liveValidate: 'onChange',
      });

      // trigger the errors by submitting the form since initial render no longer shows them
      await submitForm(node, user);

      const matches = node.querySelectorAll('#custom-error');
      expect(matches).toHaveLength(2);
      expect(matches[0]).toHaveTextContent('must NOT have fewer than 3 items');
      expect(matches[1]).toHaveTextContent('must NOT have fewer than 2 items');
    });
  });

  describe('Fixed items lists', () => {
    const schema: RJSFSchema = {
      type: 'array',
      title: 'List of fixed items',
      items: [
        {
          type: 'string',
          title: 'Some text',
        },
        {
          type: 'number',
          title: 'A number',
        },
      ],
    };

    const schemaAdditional: RJSFSchema = {
      type: 'array',
      title: 'List of fixed items',
      items: [
        {
          type: 'number',
          title: 'A number',
        },
        {
          type: 'number',
          title: 'Another number',
        },
      ],
      additionalItems: {
        type: 'string',
        title: 'Additional item',
      },
    };

    it('should render a fieldset', () => {
      const { node } = createFormComponent({ schema });

      expect(node.querySelectorAll('fieldset')).toHaveLength(1);
    });

    it('should render a fieldset legend', () => {
      const { node } = createFormComponent({ schema });
      const legend = node.querySelector('fieldset > legend');
      expect(legend).toHaveTextContent('List of fixed items');
      expect(legend).toContainElement(node.querySelector('#root__title'));
    });

    it('should render field widgets', () => {
      const { node } = createFormComponent({ schema });
      const strInput = node.querySelector('fieldset .rjsf-field-string input[type=text]');
      const numInput = node.querySelector('fieldset .rjsf-field-number input[inputmode=decimal]');
      expect(strInput).toHaveAttribute('id', 'root_0');
      expect(numInput).toHaveAttribute('id', 'root_1');
    });

    it('should mark non-null item widgets as required', () => {
      const { node } = createFormComponent({ schema });
      const strInput = node.querySelector('fieldset .rjsf-field-string input[type=text]');
      const numInput = node.querySelector('fieldset .rjsf-field-number input[inputmode=decimal]');
      expect(strInput).toBeRequired();
      expect(numInput).toBeRequired();
    });

    it('should fill fields with data', () => {
      const { node } = createFormComponent({
        schema,
        initialFormData: ['foo', 42],
      });
      const strInput = node.querySelector('fieldset .rjsf-field-string input[type=text]');
      const numInput = node.querySelector('fieldset .rjsf-field-number input[inputmode=decimal]');
      expect(strInput).toHaveValue('foo');
      expect(numInput).toHaveValue('42');
    });

    it('should handle change events', async () => {
      const { node, onChange } = createFormComponent({ schema });
      const strInput = node.querySelector('fieldset .rjsf-field-string input[type=text]')!;
      const numInput = node.querySelector('fieldset .rjsf-field-number input[inputmode=decimal]')!;

      await user.type(strInput, 'bar');
      await user.type(numInput, '101');

      expectToHaveBeenCalledWithFormData(onChange, ['bar', 101], 'root_1');
    });

    it('should generate additional fields and fill data', () => {
      const { node } = createFormComponent({
        schema: schemaAdditional,
        initialFormData: [1, 2, 'bar'],
      });
      const addInput = node.querySelector('fieldset .rjsf-field-string input[type=text]');
      expect(addInput).toHaveAttribute('id', 'root_2');
      expect(addInput).toHaveValue('bar');
    });

    it('should apply uiSchema to additionalItems', () => {
      const { node } = createFormComponent({
        schema: schemaAdditional,
        uiSchema: {
          additionalItems: {
            'ui:title': 'Custom title',
          },
        },
        initialFormData: [1, 2, 'bar'],
      });
      const label = node.querySelector('fieldset .rjsf-field-string label.rjsf-field-label');
      expect(label).toHaveTextContent('Custom title*');
    });

    it('shows Copy only from the last fixed item on, since a copy goes below its item', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'array',
          items: [{ type: 'string' }, { type: 'number' }],
          additionalItems: { type: 'boolean' },
        },
        uiSchema: { 'ui:copyable': true },
        initialFormData: ['a', 1, true],
      });

      expect(node.querySelector('#root_0__copy')).toBeNull();
      expect(node.querySelector('#root_1__copy')).not.toBeNull();
      expect(node.querySelector('#root_2__copy')).not.toBeNull();
    });

    it('should have an add button if additionalItems is an object', () => {
      const { node } = createFormComponent({ schema: schemaAdditional });
      expect(node.querySelector('.rjsf-array-item-add')).not.toBeNull();
    });

    it('should not have an add button if additionalItems is not set', () => {
      const { node } = createFormComponent({ schema });
      expect(node.querySelector('.rjsf-array-item-add')).toBeNull();
    });

    it('should not have an add button if global addable is false', () => {
      const { node } = createFormComponent({
        schema,
        uiSchema: { 'ui:globalOptions': { addable: false } },
      });
      expect(node.querySelector('.rjsf-array-item-add')).toBeNull();
    });

    it('should not have an add button if addable is false', () => {
      const { node } = createFormComponent({
        schema,
        uiSchema: { 'ui:options': { addable: false } },
      });
      expect(node.querySelector('.rjsf-array-item-add')).toBeNull();
    });

    it('[fixed-noadditional] should not provide an add button regardless maxItems', () => {
      const { node } = createFormComponent({
        schema: { maxItems: 3, ...schema },
      });

      expect(node.querySelector('.rjsf-array-item-add')).toBeNull();
    });

    it('[fixed] should not provide an add button if length equals maxItems', () => {
      const { node } = createFormComponent({
        schema: { maxItems: 2, ...schemaAdditional },
      });

      expect(node.querySelector('.rjsf-array-item-add')).toBeNull();
    });

    it('[fixed] should provide an add button if length is lesser than maxItems', () => {
      const { node } = createFormComponent({
        schema: { maxItems: 3, ...schemaAdditional },
      });

      expect(node.querySelector('.rjsf-array-item-add')).not.toBeNull();
    });

    it('[fixed] should not provide an add button if addable is expliclty false regardless maxItems value', () => {
      const { node } = createFormComponent({
        schema: { maxItems: 2, ...schema },
        uiSchema: {
          'ui:options': {
            addable: false,
          },
        },
      });

      expect(node.querySelector('.rjsf-array-item-add')).toBeNull();
    });

    it('[fixed] should ignore addable value if maxItems constraint is not satisfied', () => {
      const { node } = createFormComponent({
        schema: { maxItems: 2, ...schema },
        uiSchema: {
          'ui:options': {
            addable: true,
          },
        },
      });

      expect(node.querySelector('.rjsf-array-item-add')).toBeNull();
    });

    it('[fixed] should pass uiSchema to fixed array', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'array',
          items: [
            {
              type: 'string',
            },
            {
              type: 'string',
            },
          ],
        },
        uiSchema: {
          items: {
            'ui:widget': 'textarea',
          },
        },
        initialFormData: ['foo', 'bar'],
      });
      expect(node.querySelectorAll('textarea')).toHaveLength(2);
    });

    it('[fixed] should silently handle additional formData not covered by fixed array', async () => {
      const { node, onSubmit } = createFormComponent({
        schema: {
          type: 'array',
          items: [
            {
              type: 'string',
            },
            {
              type: 'string',
            },
          ],
        },
        initialFormData: ['foo', 'bar', 'baz'],
      });
      expect(node.querySelectorAll('input')).toHaveLength(2);
      await submitForm(node, user);

      expectToHaveBeenCalledWithFormData(onSubmit, ['foo', 'bar', 'baz'], true);
    });

    describe('operations for additional items', () => {
      it('should add a field when clicking add button for empty fixed items', async () => {
        const schema: RJSFSchema = {
          type: 'array',
          title: 'List of additional items',
          items: [],
          additionalItems: {
            type: 'string',
            title: 'Additional item',
          },
        };
        const templates = {
          ArrayFieldTemplate: ExposedArrayKeyTemplate,
          ArrayFieldItemTemplate: ExposedArrayKeyItemTemplate,
        };
        const { node, onChange, rerender } = createFormComponent({
          schema,
          initialFormData: [],
          templates,
        });

        const addBtn = node.querySelector('.rjsf-array-item-add');

        expect(addBtn).not.toBeNull();

        await user.click(addBtn!);

        expectToHaveBeenCalledWithFormData(onChange, [undefined], 'root');

        rerender({ schema, initialFormData: [undefined], templates });

        expect(node.querySelectorAll('.rjsf-field-string')).toHaveLength(1);
      });

      it('should add a field when clicking add button', async () => {
        const { node, onChange } = createFormComponent({
          schema: schemaAdditional,
          initialFormData: [1, 2, 'foo'],
          templates: {
            ArrayFieldTemplate: ExposedArrayKeyTemplate,
            ArrayFieldItemTemplate: ExposedArrayKeyItemTemplate,
          },
        });

        const addBtn = node.querySelector('.rjsf-array-item-add');

        await user.click(addBtn!);

        expect(node.querySelectorAll('.rjsf-field-string')).toHaveLength(2);

        expectToHaveBeenCalledWithFormData(onChange, [1, 2, 'foo', undefined], 'root');
      });

      it('should retain existing row keys/ids when adding additional items', async () => {
        const { node } = createFormComponent({
          schema: schemaAdditional,
          initialFormData: [1, 2, 'foo'],
          templates: {
            ArrayFieldTemplate: ExposedArrayKeyTemplate,
            ArrayFieldItemTemplate: ExposedArrayKeyItemTemplate,
          },
        });

        const startRows = node.querySelectorAll('.rjsf-array-item');
        const startRow1_key = startRows[0].getAttribute(ArrayKeyDataAttr);
        const startRow2_key = startRows[1].getAttribute(ArrayKeyDataAttr);
        const startRow3_key = startRows[2].getAttribute(ArrayKeyDataAttr);
        const startRow4_key = startRows[3] ? startRows[3].getAttribute(ArrayKeyDataAttr) : undefined;

        const addBtn = node.querySelector('.rjsf-array-item-add');

        await user.click(addBtn!);

        const endRows = node.querySelectorAll('.rjsf-array-item');
        const endRow1_key = endRows[0].getAttribute(ArrayKeyDataAttr);
        const endRow2_key = endRows[1].getAttribute(ArrayKeyDataAttr);
        const endRow3_key = endRows[2].getAttribute(ArrayKeyDataAttr);
        const endRow4_key = endRows[3].getAttribute(ArrayKeyDataAttr);

        expect(startRow1_key).toEqual(endRow1_key);
        expect(startRow2_key).toEqual(endRow2_key);
        expect(startRow3_key).toEqual(endRow3_key);

        expect(startRow4_key).not.toEqual(endRow4_key);
        expect(startRow4_key).toBeUndefined();
        expect(endRows[0]).toHaveAttribute(ArrayKeyDataAttr);
        expect(endRows[1]).toHaveAttribute(ArrayKeyDataAttr);
        expect(endRows[2]).toHaveAttribute(ArrayKeyDataAttr);
        expect(endRows[3]).toHaveAttribute(ArrayKeyDataAttr);
      });

      it('should change the state when changing input value', async () => {
        const { node, onChange } = createFormComponent({
          schema: schemaAdditional,
          initialFormData: [1, 2, 'foo'],
          templates: {
            ArrayFieldTemplate: ExposedArrayKeyTemplate,
            ArrayFieldItemTemplate: ExposedArrayKeyItemTemplate,
          },
        });

        const addBtn = node.querySelector('.rjsf-array-item-add');

        await user.click(addBtn!);

        const inputs = node.querySelectorAll('.rjsf-field-string input[type=text]');

        await user.clear(inputs[0]);
        await user.type(inputs[0], 'bar');
        await user.type(inputs[1], 'baz');

        expectToHaveBeenCalledWithFormData(onChange, [1, 2, 'bar', 'baz'], 'root_3');
      });

      it('should remove array items when clicking remove buttons', async () => {
        const { node, onChange } = createFormComponent({
          schema: schemaAdditional,
          initialFormData: [1, 2, 'foo'],
          templates: {
            ArrayFieldTemplate: ExposedArrayKeyTemplate,
            ArrayFieldItemTemplate: ExposedArrayKeyItemTemplate,
          },
        });

        const addBtn = node.querySelector('.rjsf-array-item-add');

        await user.click(addBtn!);

        let dropBtns = node.querySelectorAll('.rjsf-array-item-remove');

        await user.click(dropBtns[0]);

        expect(node.querySelectorAll('.rjsf-field-string')).toHaveLength(1);
        const inputs = node.querySelectorAll('.rjsf-field-string input[type=text]');
        await user.type(inputs[0], 'baz');

        expectToHaveBeenCalledWithFormData(onChange, [1, 2, 'baz'], 'root_2');

        dropBtns = node.querySelectorAll('.rjsf-array-item-remove');
        await user.click(dropBtns[0]);

        expect(node.querySelectorAll('.rjsf-field-string')).toHaveLength(0);
        expectToHaveBeenCalledWithFormData(onChange, [1, 2], 'root');
      });
    });
  });

  describe('prefixItems tuples (#5797)', () => {
    const prefixItems: RJSFSchema[] = [
      { type: 'string', title: 'Some text' },
      { type: 'number', title: 'A number' },
    ];

    it('renders each position, rather than the unsupported-field template, with no Add past them', () => {
      const { node } = createFormComponent({ schema: { type: 'array', prefixItems } });

      expect(node.querySelector('#root_0')).toHaveAttribute('type', 'text');
      expect(node.querySelector('#root_1')).toHaveAttribute('inputmode', 'decimal');
      expect(screen.queryByText('Missing items definition')).toBeNull();
      expect(node.querySelector('.rjsf-array-item-add')).toBeNull();
    });

    it("renders the rows past an option's prefixItems with the parent's items, and offers Add past them", () => {
      const { node } = createFormComponent({
        schema: { type: 'array', items: { type: 'number' }, oneOf: [{ prefixItems: [{ minimum: 1 }] }] },
        initialFormData: [1, 2, 3],
      });

      ['#root_0', '#root_1', '#root_2'].forEach((id) =>
        expect(node.querySelector(id)).toHaveAttribute('inputmode', 'decimal'),
      );
      expect(node.querySelector('.rjsf-array-item-add')).not.toBeNull();
    });

    it("reads uiSchema.prefixItems for an option's positions, and the list's uiSchema.items only past them", () => {
      const schema: RJSFSchema = {
        type: 'array',
        items: { type: 'string' },
        oneOf: [{ prefixItems: [{ minLength: 1 }] }],
      };
      const listUiSchema = createFormComponent({
        schema,
        uiSchema: { items: { 'ui:widget': 'textarea' } },
        initialFormData: ['a', 'b'],
      });
      expect(listUiSchema.node.querySelector('#root_0')?.tagName).toBe('INPUT');
      expect(listUiSchema.node.querySelector('#root_1')?.tagName).toBe('TEXTAREA');

      const tupleUiSchema = createFormComponent({
        schema,
        uiSchema: { prefixItems: [{ 'ui:widget': 'textarea' }], items: { 'ui:widget': 'textarea' } },
        initialFormData: ['a', 'b'],
      });
      expect(tupleUiSchema.node.querySelector('#root_0')?.tagName).toBe('TEXTAREA');
      expect(tupleUiSchema.node.querySelector('#root_1')?.tagName).toBe('TEXTAREA');
    });

    it('renders a tuple whose prefixItems hold a boolean position, rather than a list of untyped rows', () => {
      const { node } = createFormComponent({
        schema: { type: 'array', prefixItems: [{ type: 'string' }, true] },
        initialFormData: ['a', 1],
      });

      expect(node.querySelector('#root_0')).toHaveValue('a');
      expect(node.querySelector('.rjsf-array-item-add')).toBeNull();
      expect(node.querySelector('#root_1__remove')).toBeNull();
    });

    it('renders no field at or past a false position, and offers no Add past it', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'array',
          prefixItems: [{ type: 'string' }, false, { type: 'string' }],
          items: { type: 'string' },
        },
      });

      expect(node.querySelectorAll('input')).toHaveLength(1);
      expect(node.querySelector('#root_0')).toHaveAttribute('type', 'text');
      expect(node.querySelector('.rjsf-array-item-add')).toBeNull();
    });

    it('renders the items past the positions with the items beside them, which only those rows can remove', () => {
      const { node } = createFormComponent({
        schema: { type: 'array', prefixItems, items: { type: 'boolean' } },
        initialFormData: ['a', 1, true],
      });

      expect(node.querySelector('#root_0')).toHaveValue('a');
      expect(node.querySelector('#root_1')).toHaveValue('1');
      expect(node.querySelector('#root_2')).toBeChecked();
      expect(node.querySelector('#root_1__remove')).toBeNull();
      expect(node.querySelector('#root_2__remove')).not.toBeNull();
    });

    it('adds a row past the positions, rendered with the items beside them and uiSchema.items', async () => {
      const { node, onChange } = createFormComponent({
        schema: { type: 'array', prefixItems, items: { type: 'string' } },
        uiSchema: { items: { 'ui:widget': 'textarea' } },
      });
      expect(node.querySelector('textarea')).toBeNull();

      await user.click(node.querySelector('#root__add')!);

      expect(node.querySelector('textarea')).toHaveAttribute('id', 'root_2');
      expectToHaveBeenCalledWithFormData(onChange, [undefined, undefined, undefined], 'root');
    });

    it('applies uiSchema.prefixItems to the positions and uiSchema.items to the rows past them', () => {
      const { node } = createFormComponent({
        schema: { type: 'array', prefixItems: [{ type: 'string' }, { type: 'string' }], items: { type: 'string' } },
        uiSchema: { prefixItems: [{ 'ui:widget': 'textarea' }], items: { 'ui:title': 'Extra' } },
        initialFormData: ['a', 'b', 'c'],
      });

      expect(node.querySelector('#root_0')?.tagName).toBe('TEXTAREA');
      expect(node.querySelector('#root_1')?.tagName).toBe('INPUT');
      expect(node.querySelector('label[for="root_2"]')).toHaveTextContent('Extra');
    });

    it('offers no Add where the items beside them are false, or maxItems counts the positions', () => {
      const closed = createFormComponent({ schema: { type: 'array', prefixItems, items: false } });
      expect(closed.node.querySelector('.rjsf-array-item-add')).toBeNull();
      const full = createFormComponent({
        schema: { type: 'array', prefixItems, items: { type: 'string' }, maxItems: 2 },
      });
      expect(full.node.querySelector('.rjsf-array-item-add')).toBeNull();
    });

    it('renders a tuple rather than a multi-select where the items beside it list unique choices', () => {
      const { node } = createFormComponent({
        schema: { type: 'array', prefixItems, items: { type: 'string', enum: ['x', 'y'] }, uniqueItems: true },
      });

      expect(node.querySelector('#root_0')).toHaveAttribute('type', 'text');
      expect(node.querySelector('select[multiple]')).toBeNull();
    });
  });

  describe('a tuple whose items past it only unevaluatedItems describes (#2241)', () => {
    const unevaluatedItems: RJSFSchema = { type: 'number', default: 5 };
    const prefixed: RJSFSchema = { type: 'array', prefixItems: [{ type: 'string' }], unevaluatedItems };
    const draft07Tuple: RJSFSchema = { type: 'array', items: [{ type: 'string' }], unevaluatedItems };
    const validator2019 = customizeValidator({ AjvClass: Ajv2019 });
    const validator2020 = customizeValidator({ AjvClass: Ajv2020 });

    describe.each<[string, RJSFSchema, ValidatorType, string]>([
      ['prefixItems, with the default draft-07 validator', prefixed, validator, 'items'],
      ['prefixItems, with a 2020-12 validator', prefixed, validator2020, 'items'],
      ['a tuple items, with the default draft-07 validator', draft07Tuple, validator, 'additionalItems'],
      ['a tuple items, with a 2019-09 validator', draft07Tuple, validator2019, 'additionalItems'],
    ])('past %s', (_, schema, formValidator, uiSchemaKey) => {
      it('renders them with it, removable where the positions are not, and offers Add', () => {
        const { node } = createFormComponent({ schema, initialFormData: ['a', 1] }, formValidator);

        expect(node.querySelector('#root_0')).toHaveValue('a');
        expect(node.querySelector('#root_1')).toHaveAttribute('inputmode', 'decimal');
        expect(node.querySelector('#root_1')).toHaveValue('1');
        expect(node.querySelector('#root_0__remove')).toBeNull();
        expect(node.querySelector('#root_1__remove')).not.toBeNull();
        expect(node.querySelector('.rjsf-array-item-add')).not.toBeNull();
      });

      it('adds a row holding its default, read with the uiSchema of the items past the tuple', async () => {
        const { node, onChange } = createFormComponent(
          { schema, initialFormData: ['a'], uiSchema: { [uiSchemaKey]: { 'ui:title': 'Extra' } } },
          formValidator,
        );

        await user.click(elementOf(node, '#root__add'));

        expect(node.querySelector('#root_1')).toHaveValue('5');
        expect(node.querySelector('label[for="root_1"]')).toHaveTextContent('Extra');
        expectToHaveBeenCalledWithFormData(onChange, ['a', 5], 'root');
      });

      it('keeps them on a submit that omits extra data', async () => {
        const { node, onSubmit } = createFormComponent(
          { schema, initialFormData: ['a', 1, 2], omitExtraData: true },
          formValidator,
        );

        await submitForm(node, user);

        expectToHaveBeenCalledWithFormData(onSubmit, ['a', 1, 2], true);
      });

      it('renders no field for them and offers no Add where it is false', () => {
        const { node } = createFormComponent(
          { schema: { ...schema, unevaluatedItems: false }, initialFormData: ['a', 1] },
          formValidator,
        );

        expect(node.querySelectorAll('input')).toHaveLength(1);
        expect(node.querySelector('.rjsf-array-item-add')).toBeNull();
      });
    });

    it.each<[string, RJSFSchema, ValidatorType]>([
      ['prefixItems under a 2020-12 validator', prefixed, validator2020],
      ['a tuple items under a 2019-09 validator', draft07Tuple, validator2019],
    ])('shows the error of an item past %s on its row', async (_, schema, formValidator) => {
      const { node } = createFormComponent(
        { schema, initialFormData: ['a', 'b'], noHtml5Validate: true },
        formValidator,
      );

      await submitForm(node, user);

      expect(fieldErrorsById(node)).toEqual({ root_1: ['must be number'] });
    });

    it('renders the items past the tuple with the items beside it, where the array declares both', () => {
      const { node } = createFormComponent({
        schema: { ...prefixed, items: { type: 'boolean' } },
        initialFormData: ['a', true],
      });

      expect(node.querySelector('#root_1')).toBeChecked();
    });

    it('reads it beside the tuple an allOf entry declares', () => {
      const { node } = createFormComponent({
        schema: { type: 'array', allOf: [{ prefixItems: [{ type: 'string' }] }], unevaluatedItems },
        initialFormData: ['a', 1],
      });

      expect(node.querySelector('#root_1')).toHaveValue('1');
      expect(node.querySelector('.rjsf-array-item-add')).not.toBeNull();
    });

    it.each<[string, (tuple: RJSFSchema[]) => RJSFSchema]>([
      ['prefixItems', (prefixItems) => ({ prefixItems })],
      ['a tuple items', (items) => ({ items })],
    ])('renders the items past %s with what the array and its then both declare for them', (_, tuple) => {
      const { node } = createFormComponent({
        schema: {
          definitions: { own: { type: 'number' }, branch: { title: 'Extra' } },
          type: 'array',
          ...tuple([{ type: 'string' }]),
          unevaluatedItems: { $ref: '#/definitions/own' },
          if: true,
          then: { unevaluatedItems: { $ref: '#/definitions/branch' } },
        },
        initialFormData: ['a', 1],
      });

      expect(node.querySelector('#root_1')).toHaveAttribute('inputmode', 'decimal');
      expect(node.querySelector('label[for="root_1"]')).toHaveTextContent('Extra');
    });

    it('renders the items past the tuple with what every allOf entry declares for them', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'array',
          prefixItems: [{ type: 'string' }],
          allOf: [{ unevaluatedItems: { title: 'Extra' } }, { unevaluatedItems: { type: 'number' } }],
        },
        initialFormData: ['a', 1],
      });

      expect(node.querySelector('#root_1')).toHaveAttribute('inputmode', 'decimal');
      expect(node.querySelector('label[for="root_1"]')).toHaveTextContent('Extra');
    });
  });

  describe('Multiple number choices list', () => {
    const schema: RJSFSchema = {
      type: 'array',
      title: 'My field',
      items: {
        enum: [1, 2, 3],
        type: 'integer',
      },
      uniqueItems: true,
    };

    it("should convert array of strings to numbers if type of items is 'number'", async () => {
      const { node, onChange } = createFormComponent({ schema });

      const select = node.querySelector<HTMLSelectElement>('.rjsf-field select')!;
      const options = select.querySelectorAll<HTMLOptionElement>('option');
      await user.selectOptions(select, [options[0], options[1]]);

      expectToHaveBeenCalledWithFormData(onChange, [1, 2], 'root');
    });
  });

  describe('Custom Widget', () => {
    it('includes the field path when an array widget cannot be resolved', () => {
      const colors: RJSFSchema = { type: 'array', items: { type: 'string', enum: ['red', 'blue'] }, uniqueItems: true };

      expect(() =>
        createFormComponent({
          schema: {
            type: 'object',
            properties: {
              palette: {
                type: 'object',
                properties: { primary: colors, secondary: colors },
              },
            },
          },
          uiSchema: { palette: { secondary: { 'ui:widget': 'radio' } } },
        }),
      ).toThrow(
        /No widget 'radio' for type 'array' in schema: .* at field "root_palette_secondary" \(palette\.secondary\)$/,
      );
    });

    it('if it does not contain enums or uniqueItems=true, it should still render the custom widget.', () => {
      const schema: RJSFSchema = {
        type: 'array',
        items: {
          type: 'string',
        },
      };

      const { node } = createFormComponent({
        schema,
        uiSchema: {
          'ui:widget': 'CustomSelect',
        },
        initialFormData: ['foo', 'bar'],
        widgets: {
          CustomSelect: CustomSelectComponent,
        },
      });

      expect(node.querySelectorAll('#custom-select')).toHaveLength(2);
    });

    it('should pass uiSchema to custom widget', () => {
      const CustomWidget = ({ uiSchema }: WidgetProps) => {
        const ui: UiSchema<{ custom_field_key?: unknown }> | undefined = uiSchema;
        return <div id='custom-ui-option-value'>{String(ui?.custom_field_key?.['ui:options']?.test)}</div>;
      };

      const { node } = createFormComponent({
        schema: {
          type: 'array',
          items: {
            type: 'string',
          },
        },
        widgets: {
          CustomWidget,
        },
        uiSchema: {
          'ui:widget': 'CustomWidget',
          custom_field_key: {
            'ui:options': {
              test: 'foo',
            },
          },
        },
        initialFormData: ['foo', 'bar'],
      });

      expect(node.querySelector('#custom-ui-option-value')).toHaveTextContent('foo');
    });

    it('should pass ui:placeholder to the custom widget', () => {
      const CustomWidget = ({ placeholder }: WidgetProps) => <div id='custom-placeholder'>{placeholder}</div>;

      const { node } = createFormComponent({
        schema: {
          type: 'array',
          items: {
            type: 'string',
          },
        },
        widgets: { CustomWidget },
        uiSchema: {
          'ui:widget': 'CustomWidget',
          'ui:placeholder': 'Pick some',
        },
        initialFormData: ['foo'],
      });

      expect(node.querySelector('#custom-placeholder')).toHaveTextContent('Pick some');
    });

    it('if the schema has fixed items, it should still render the custom widget.', () => {
      const schema: RJSFSchema = {
        type: 'array',
        items: [
          {
            type: 'string',
            title: 'Some text',
          },
          {
            type: 'number',
            title: 'A number',
          },
        ],
      };

      const { node } = createFormComponent({
        schema,
        uiSchema: {
          'ui:widget': 'CustomSelect',
        },
        initialFormData: ['foo', 'bar'],
        widgets: {
          CustomSelect: CustomSelectComponent,
        },
      });

      expect(node.querySelectorAll('#custom-select')).toHaveLength(2);
    });
  });

  describe('Item names in button titles (ui:options.itemLabel)', () => {
    const schema: RJSFSchema = {
      type: 'array',
      title: 'Files',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          size: { type: 'number' },
          file: { type: 'object', properties: { name: { type: 'string' } } },
        },
      },
    };
    const files = [{ name: 'report.pdf' }, { name: 'invoice.pdf' }];
    const BUTTONS = ['move-up', 'move-down', 'copy', 'remove'];

    function titlesOf(node: Element, index: number) {
      return BUTTONS.map((button) => node.querySelectorAll(`.rjsf-array-item-${button}`)[index].getAttribute('title'));
    }

    function removeTitles(node: Element) {
      return [...node.querySelectorAll('.rjsf-array-item-remove')].map((button) => button.getAttribute('title'));
    }

    it('keeps the default titles when itemLabel is not set', () => {
      const { node } = createFormComponent({
        schema,
        initialFormData: files,
        uiSchema: { 'ui:options': { copyable: true } },
      });

      expect(titlesOf(node, 0)).toEqual(['Move up', 'Move down', 'Copy', 'Remove']);
      expect(titlesOf(node, 1)).toEqual(['Move up', 'Move down', 'Copy', 'Remove']);
    });

    it('names each item by the property itemLabel points at', () => {
      const { node } = createFormComponent({
        schema,
        initialFormData: files,
        uiSchema: { 'ui:options': { copyable: true, itemLabel: 'name' } },
      });

      expect(titlesOf(node, 0)).toEqual([
        'Move report.pdf up',
        'Move report.pdf down',
        'Copy report.pdf',
        'Remove report.pdf',
      ]);
      expect(titlesOf(node, 1)).toEqual([
        'Move invoice.pdf up',
        'Move invoice.pdf down',
        'Copy invoice.pdf',
        'Remove invoice.pdf',
      ]);
    });

    it('reads a dotted path and a number', () => {
      const { node } = createFormComponent({
        schema,
        initialFormData: [{ file: { name: 'scan.png' }, size: 12 }],
        uiSchema: { 'ui:itemLabel': 'file.name' },
      });
      expect(removeTitles(node)).toEqual(['Remove scan.png']);

      const { node: bySize } = createFormComponent({
        schema,
        initialFormData: [{ size: 12 }],
        uiSchema: { 'ui:itemLabel': 'size' },
      });
      expect(removeTitles(bySize)).toEqual(['Remove 12']);
    });

    it('names items by their own value only for "." and not for other paths of just separators', () => {
      for (const itemLabel of ['..', '[]', '.[', ']']) {
        const { node } = createFormComponent({
          schema: { type: 'array', items: { type: 'string' } },
          initialFormData: ['react', 'jsonschema'],
          uiSchema: { 'ui:itemLabel': itemLabel },
        });
        expect(removeTitles(node)).toEqual(['Remove', 'Remove']);
      }
    });

    it('trims the whitespace around a name', () => {
      const { node } = createFormComponent({
        schema,
        initialFormData: [{ name: '  report.pdf ' }],
        uiSchema: { 'ui:itemLabel': 'name' },
      });

      expect(removeTitles(node)).toEqual(['Remove report.pdf']);
    });

    it('names the items of an array of strings or numbers by their own value with a path of "."', () => {
      const { node } = createFormComponent({
        schema: { type: 'array', items: { type: 'string' } },
        initialFormData: ['react', 'jsonschema'],
        uiSchema: { 'ui:itemLabel': '.' },
      });
      expect(removeTitles(node)).toEqual(['Remove react', 'Remove jsonschema']);

      const { node: numbers } = createFormComponent({
        schema: { type: 'array', items: { type: 'number' } },
        initialFormData: [3, 7],
        uiSchema: { 'ui:itemLabel': '.' },
      });
      expect(removeTitles(numbers)).toEqual(['Remove 3', 'Remove 7']);

      // An object item isn't a name
      const { node: objects } = createFormComponent({
        schema,
        initialFormData: files,
        uiSchema: { 'ui:itemLabel': '.' },
      });
      expect(removeTitles(objects)).toEqual(['Remove', 'Remove']);
    });

    it('numbers the items that share a name among themselves', () => {
      const { node } = createFormComponent({
        schema,
        initialFormData: [{ name: 'report.pdf' }, { name: 'invoice.pdf' }, { name: 'report.pdf' }],
        uiSchema: { 'ui:options': { copyable: true, itemLabel: 'name' } },
      });

      expect(removeTitles(node)).toEqual(['Remove report.pdf (1)', 'Remove invoice.pdf', 'Remove report.pdf (2)']);
      expect(titlesOf(node, 2)).toEqual([
        'Move report.pdf (2) up',
        'Move report.pdf (2) down',
        'Copy report.pdf (2)',
        'Remove report.pdf (2)',
      ]);
    });

    it('tells a copied item apart from the original', async () => {
      const { node } = createFormComponent({
        schema,
        initialFormData: files,
        uiSchema: { 'ui:options': { copyable: true, itemLabel: 'name' } },
      });

      await user.click(node.querySelectorAll('.rjsf-array-item-copy')[0]);
      expect(removeTitles(node)).toEqual(['Remove report.pdf (1)', 'Remove report.pdf (2)', 'Remove invoice.pdf']);

      await user.click(node.querySelectorAll('.rjsf-array-item-move-down')[1]);
      expect(removeTitles(node)).toEqual(['Remove report.pdf (1)', 'Remove invoice.pdf', 'Remove report.pdf (2)']);
    });

    it('gives a copy the next number, and keeps each number with its item when it moves', async () => {
      const { node } = createFormComponent({
        schema,
        initialFormData: [files[0], files[0]],
        uiSchema: { 'ui:options': { copyable: true, itemLabel: 'name' } },
      });
      expect(removeTitles(node)).toEqual(['Remove report.pdf (1)', 'Remove report.pdf (2)']);

      // The copy goes in after the first item, and takes the next number rather than renumbering the item after it
      await user.click(node.querySelectorAll('.rjsf-array-item-copy')[0]);
      expect(removeTitles(node)).toEqual(['Remove report.pdf (1)', 'Remove report.pdf (3)', 'Remove report.pdf (2)']);

      await user.click(node.querySelectorAll('.rjsf-array-item-move-up')[2]);
      expect(removeTitles(node)).toEqual(['Remove report.pdf (1)', 'Remove report.pdf (2)', 'Remove report.pdf (3)']);
      expect(node.querySelectorAll('.rjsf-array-item-move-up')[1]).toHaveAttribute('title', 'Move report.pdf (2) up');
    });

    it.each<[string, (update: () => void) => void]>([
      ['after a timeout', (update) => setTimeout(update, 0)],
      ['in a transition', (update) => startTransition(update)],
    ])('keeps a copy numbered next when a parent applies the change later, %s', async (_, apply) => {
      function Parent() {
        const [data, setData] = useState<unknown[]>(['r', 'r']);
        return (
          <Form
            schema={{ type: 'array', items: { type: 'string' } }}
            uiSchema={{ 'ui:options': { itemLabel: '.', copyable: true } }}
            validator={validator}
            formData={data}
            onChange={(event) => apply(() => setData(event.formData))}
          />
        );
      }
      const { container } = render(<Parent />);
      expect(removeTitles(container)).toEqual(['Remove r (1)', 'Remove r (2)']);

      await user.click(container.querySelectorAll('.rjsf-array-item-copy')[0]);
      await waitFor(() => expect(container.querySelectorAll('.rjsf-array-item-remove')).toHaveLength(3));
      expect(removeTitles(container)).toEqual(['Remove r (1)', 'Remove r (3)', 'Remove r (2)']);

      // Once that data arrives its rows are the confirmed ones, so a second late copy starts from them
      await user.click(container.querySelectorAll('.rjsf-array-item-copy')[0]);
      await waitFor(() => expect(container.querySelectorAll('.rjsf-array-item-remove')).toHaveLength(4));
      expect(removeTitles(container)).toEqual(['Remove r (1)', 'Remove r (4)', 'Remove r (3)', 'Remove r (2)']);
    });

    it('can renumber shared names when the data is replaced from outside the field, as arrays.md says', async () => {
      const ref = createFormRef<unknown[]>();
      const { node } = createFormComponent({
        ref,
        schema: { type: 'array', items: { type: 'string' } },
        uiSchema: { 'ui:itemLabel': '.' },
        initialFormData: ['r', 'r'],
      });
      await user.click(node.querySelectorAll('.rjsf-array-item-move-up')[1]);
      expect(removeTitles(node)).toEqual(['Remove r (2)', 'Remove r (1)']);

      // Data of the same length keeps the rows, and so the order of the items it replaced
      act(() => handleOf(ref).setFieldValue('', ['r', 'r']));
      expect(removeTitles(node)).toEqual(['Remove r (2)', 'Remove r (1)']);

      // Data of another length gets fresh rows, numbered in its order
      act(() => handleOf(ref).setFieldValue('', ['r', 'r', 'r']));
      expect(removeTitles(node)).toEqual(['Remove r (1)', 'Remove r (2)', 'Remove r (3)']);
    });

    it('keeps the numbers of items with a shared name when an item with another name is edited', async () => {
      const { node } = createFormComponent({
        schema,
        initialFormData: [{ name: 'r' }, { name: 'i' }, { name: 'r' }, { name: 'x' }],
        uiSchema: { 'ui:itemLabel': 'name' },
      });
      expect(removeTitles(node)).toEqual(['Remove r (1)', 'Remove i', 'Remove r (2)', 'Remove x']);

      await user.click(node.querySelectorAll('.rjsf-array-item-move-down')[2]);
      expect(removeTitles(node)).toEqual(['Remove r (1)', 'Remove i', 'Remove x', 'Remove r (2)']);

      await user.click(node.querySelectorAll('.rjsf-array-item-remove')[1]);
      expect(removeTitles(node)).toEqual(['Remove r (1)', 'Remove x', 'Remove r (2)']);

      // With one `r` left, it needs no number
      await user.click(node.querySelectorAll('.rjsf-array-item-remove')[0]);
      expect(removeTitles(node)).toEqual(['Remove x', 'Remove r']);
    });

    it('never numbers a name into one that another item already has', () => {
      const { node } = createFormComponent({
        schema,
        initialFormData: [{ name: 'a (2)' }, { name: 'a' }, { name: 'a' }],
        uiSchema: { 'ui:itemLabel': 'name' },
      });
      expect(removeTitles(node)).toEqual(['Remove a (2)', 'Remove a (1)', 'Remove a (3)']);

      // Nor into one that an earlier numbered name took
      const { node: nested } = createFormComponent({
        schema,
        initialFormData: [{ name: 'x' }, { name: 'x (1)' }, { name: 'x' }, { name: 'x (1)' }],
        uiSchema: { 'ui:itemLabel': 'name' },
      });
      const titles = removeTitles(nested);
      expect(titles).toEqual(['Remove x (2)', 'Remove x (1) (1)', 'Remove x (3)', 'Remove x (1) (2)']);
      expect(new Set(titles).size).toBe(titles.length);
    });

    it('still renders when a custom translateString leaves the number out', () => {
      const { node } = createFormComponent({
        schema,
        initialFormData: [files[0], files[0]],
        uiSchema: { 'ui:itemLabel': 'name' },
        translateString: (str, params) =>
          str === TranslatableString.ItemNameWithNumber ? `${params?.[0]}` : englishStringTranslator(str, params),
      });

      expect(removeTitles(node)).toEqual(['Remove report.pdf', 'Remove report.pdf']);
    });

    it('tells apart added items that take the same default name', async () => {
      const { node } = createFormComponent({
        schema: { ...schema, items: { type: 'object', properties: { name: { type: 'string', default: 'Untitled' } } } },
        uiSchema: { 'ui:itemLabel': 'name' },
      });

      await user.click(node.querySelector('#root__add')!);
      await user.click(node.querySelector('#root__add')!);

      expect(removeTitles(node)).toEqual(['Remove Untitled (1)', 'Remove Untitled (2)']);
    });

    it('only translates the titles of the buttons the options can show', () => {
      const translateString = vi.fn(englishStringTranslator);
      createFormComponent({
        schema,
        initialFormData: files,
        uiSchema: { 'ui:options': { itemLabel: 'name', orderable: false } },
        translateString,
      });
      const translated = new Set(translateString.mock.calls.map(([str]) => str));

      expect(translated).toContain(TranslatableString.RemoveItemButton);
      expect(translated).not.toContain(TranslatableString.CopyItemButton);
      expect(translated).not.toContain(TranslatableString.MoveUpItemButton);
      expect(translated).not.toContain(TranslatableString.MoveDownItemButton);
    });

    it('keeps the default titles for an item without a usable name', () => {
      const { node } = createFormComponent({
        schema,
        initialFormData: [{ name: 'report.pdf' }, { name: '  ' }, {}, { file: { name: 'nested' } }],
        uiSchema: { 'ui:options': { copyable: true, itemLabel: 'name' } },
      });

      expect(titlesOf(node, 0)[3]).toEqual('Remove report.pdf');
      expect(titlesOf(node, 1)).toEqual(['Move up', 'Move down', 'Copy', 'Remove']);
      expect(titlesOf(node, 2)).toEqual(['Move up', 'Move down', 'Copy', 'Remove']);
      // `file` is an object, not a name
      const { node: byObject } = createFormComponent({
        schema,
        initialFormData: [{ file: { name: 'nested' } }],
        uiSchema: { 'ui:options': { itemLabel: 'file' } },
      });
      expect(byObject.querySelector('.rjsf-array-item-remove')).toHaveAttribute('title', 'Remove');
    });

    it('translates the titles through translateString', () => {
      const { node } = createFormComponent({
        schema,
        initialFormData: files,
        uiSchema: { 'ui:options': { itemLabel: 'name' } },
        translateString: (str, params) =>
          str === TranslatableString.RemoveItemButton
            ? `Supprimer ${params?.[0]}`
            : englishStringTranslator(str, params),
      });

      expect(node.querySelector('.rjsf-array-item-remove')).toHaveAttribute('title', 'Supprimer report.pdf');

      const { node: shared } = createFormComponent({
        schema,
        initialFormData: [files[0], files[0]],
        uiSchema: { 'ui:options': { itemLabel: 'name' } },
        translateString: (str, params) =>
          str === TranslatableString.ItemNameWithNumber
            ? `${params?.[0]} n°${params?.[1]}`
            : englishStringTranslator(str, params),
      });
      expect(removeTitles(shared)).toEqual(['Remove report.pdf n°1', 'Remove report.pdf n°2']);
    });

    it('passes custom button templates a title only when itemLabel names the item', () => {
      const received: ArrayFieldItemButtonsTemplateProps['itemButtonProps'][] = [];
      const titles: (string | undefined)[] = [];
      const hasTitle: boolean[] = [];
      function RemoveButton(props: IconButtonProps) {
        hasTitle.push('title' in props);
        titles.push(props.title);
        return (
          <button type='button' className='rjsf-array-item-remove' onClick={props.onClick}>
            Remove
          </button>
        );
      }
      function ArrayFieldItemButtonsTemplate(props: ArrayFieldItemButtonsTemplateProps) {
        received.push(props.itemButtonProps);
        return <CoreArrayFieldItemButtonsTemplate {...props} />;
      }
      const templates = { ArrayFieldItemButtonsTemplate, ButtonTemplates: { RemoveButton } };

      createFormComponent({ schema, initialFormData: files, templates });
      expect(hasTitle).toEqual([false, false]);
      expect(received).toEqual([undefined, undefined]);

      hasTitle.length = 0;
      createFormComponent({ schema, initialFormData: files, templates, uiSchema: { 'ui:itemLabel': 'name' } });
      expect(hasTitle).toEqual([true, true]);
      expect(titles.slice(-2)).toEqual(['Remove report.pdf', 'Remove invoice.pdf']);
      expect(received.at(-1)).toEqual({
        moveDown: { title: 'Move invoice.pdf down' },
        moveUp: { title: 'Move invoice.pdf up' },
        remove: { title: 'Remove invoice.pdf' },
      });
    });

    it('keeps each name with its item when the items are reordered', async () => {
      const { node } = createFormComponent({
        schema,
        initialFormData: files,
        uiSchema: { 'ui:itemLabel': 'name' },
      });

      expect(removeTitles(node)).toEqual(['Remove report.pdf', 'Remove invoice.pdf']);

      await user.click(node.querySelectorAll('.rjsf-array-item-move-down')[0]);

      expect(removeTitles(node)).toEqual(['Remove invoice.pdf', 'Remove report.pdf']);
      expect(node.querySelector('.rjsf-array-item-move-up')).toHaveAttribute('title', 'Move invoice.pdf up');
    });

    it('updates the titles as the name is edited', async () => {
      const { node } = createFormComponent({
        schema,
        initialFormData: [{ name: 'report' }],
        uiSchema: { 'ui:itemLabel': 'name' },
      });

      await user.type(node.querySelector('#root_0_name')!, '.pdf');

      expect(node.querySelector('.rjsf-array-item-remove')).toHaveAttribute('title', 'Remove report.pdf');
    });

    it('ignores an itemLabel that is not a non-empty string, rather than crashing the form', () => {
      for (const itemLabel of [['file', 'name'], 1, true, '']) {
        const { node } = createFormComponent({
          schema,
          initialFormData: files,
          // A uiSchema from JSON isn't type-checked
          uiSchema: { 'ui:options': { itemLabel: itemLabel as unknown as string } },
        });
        expect(removeTitles(node)).toEqual(['Remove', 'Remove']);
      }
    });

    it('names no item when no button can show, and translates nothing for them', () => {
      const translateString = vi.fn(englishStringTranslator);
      createFormComponent({
        schema,
        initialFormData: [files[0], files[0]],
        uiSchema: { 'ui:options': { itemLabel: 'name', orderable: false, removable: false } },
        translateString,
      });
      const translated = new Set(translateString.mock.calls.map(([str]) => str));

      expect(translated).not.toContain(TranslatableString.ItemNameWithNumber);
      expect(translated).not.toContain(TranslatableString.RemoveItemButton);
    });

    it('keeps the default title when a translation of the new strings comes back empty', () => {
      const received: ArrayFieldItemButtonsTemplateProps['itemButtonProps'][] = [];
      function ArrayFieldItemButtonsTemplate(props: ArrayFieldItemButtonsTemplateProps) {
        received.push(props.itemButtonProps);
        return <CoreArrayFieldItemButtonsTemplate {...props} />;
      }
      // A plain lookup that has the existing strings but not the new ones, breaking the `string` return type
      const messages: Partial<Record<string, string>> = { [TranslatableString.RemoveButton]: 'Supprimer' };
      const { node } = createFormComponent({
        schema,
        initialFormData: [files[0], files[0], files[1]],
        uiSchema: { 'ui:itemLabel': 'name' },
        templates: { ArrayFieldItemButtonsTemplate },
        translateString: (str) => messages[str] as string,
      });

      expect(removeTitles(node)).toEqual(['Supprimer', 'Supprimer', 'Supprimer']);
      expect(received.slice(-3)).toEqual([undefined, undefined, undefined]);

      // A translator that returns '' for the strings it lacks, rather than undefined
      const buttonTitleStrings: TranslatableString[] = [
        TranslatableString.CopyItemButton,
        TranslatableString.MoveDownItemButton,
        TranslatableString.MoveUpItemButton,
        TranslatableString.RemoveItemButton,
      ];
      const { node: emptyStrings } = createFormComponent({
        schema,
        initialFormData: files,
        uiSchema: { 'ui:itemLabel': 'name' },
        translateString: (str, params) =>
          buttonTitleStrings.includes(str) ? '' : (messages[str] ?? englishStringTranslator(str, params)),
      });
      expect(removeTitles(emptyStrings)).toEqual(['Supprimer', 'Supprimer']);

      // Only the numbering string missing: the shared names go unnumbered rather than empty
      const { node: unnumbered } = createFormComponent({
        schema,
        initialFormData: [files[0], files[0]],
        uiSchema: { 'ui:itemLabel': 'name' },
        translateString: (str, params) =>
          str === TranslatableString.ItemNameWithNumber ? '' : englishStringTranslator(str, params),
      });
      expect(removeTitles(unnumbered)).toEqual(['Remove report.pdf', 'Remove report.pdf']);
    });

    it('does not renumber or re-translate names when another field of an item is edited', async () => {
      const translateString = vi.fn(englishStringTranslator);
      const { node } = createFormComponent({
        schema,
        initialFormData: [files[0], files[0]],
        uiSchema: { 'ui:itemLabel': 'name' },
        translateString,
      });
      translateString.mockClear();

      await user.type(node.querySelector('#root_1_size')!, '12');

      const translated = translateString.mock.calls.map(([str]) => str);
      expect(translated).not.toContain(TranslatableString.ItemNameWithNumber);
      expect(removeTitles(node)).toEqual(['Remove report.pdf (1)', 'Remove report.pdf (2)']);
    });

    it('stops looking for a free number as soon as the format turns out to leave the number out', () => {
      const translateString = vi.fn((str: TranslatableString, params?: string[]) =>
        str === TranslatableString.ItemNameWithNumber ? `${params?.[0]}` : englishStringTranslator(str, params),
      );
      // The bound grows with the names in use, so other, distinct names make a search up to it long
      const shared = 30;
      const distinct = Array.from({ length: 30 }, (_, index) => ({ name: `file-${index}.pdf` }));
      createFormComponent({
        schema,
        initialFormData: [...Array.from({ length: shared }, () => files[0]), ...distinct],
        uiSchema: { 'ui:itemLabel': 'name' },
        translateString,
      });
      const numberings = translateString.mock.calls.filter(([str]) => str === TranslatableString.ItemNameWithNumber);

      // Two attempts per shared item
      expect(numberings.length).toBeLessThanOrEqual(2 * shared);
    });

    it('keeps the numbers of a tuple array when it reaches maxItems', async () => {
      const named = { type: 'object', properties: { name: { type: 'string' } } } as const;
      const { node } = createFormComponent({
        schema: { type: 'array', items: [named], additionalItems: named, maxItems: 3 },
        initialFormData: [{ name: 'x' }, { name: 'x' }],
        uiSchema: { 'ui:options': { copyable: true, itemLabel: 'name' } },
      });
      expect(node.querySelector('#root_0__copy')).toHaveAttribute('title', 'Copy x (1)');
      expect(removeTitles(node)).toEqual(['Remove x (2)']);

      await user.click(node.querySelector('#root__add')!);

      // At maxItems the fixed item's Copy button is gone, but it keeps its name, so the other item's number stays
      expect(node.querySelector('#root_0__copy')).toBeNull();
      expect(removeTitles(node)).toEqual(['Remove x (2)', 'Remove']);
    });

    it("doesn't count a tuple's fixed items when Copy can never show", () => {
      const named = { type: 'object', properties: { name: { type: 'string' } } } as const;
      const shared = [{ name: 'x' }, { name: 'x' }];
      const cases: { schema: RJSFSchema; options: UiSchema['ui:options'] }[] = [
        // Adding is turned off
        { schema: { type: 'array', items: [named], additionalItems: named }, options: { addable: false } },
        // maxItems leaves no room past the fixed item
        { schema: { type: 'array', items: [named], additionalItems: named, maxItems: 1 }, options: {} },
        // Without additionalItems nothing can be added
        { schema: { type: 'array', items: [named] }, options: {} },
      ];
      for (const { schema: tupleSchema, options } of cases) {
        const { node } = createFormComponent({
          schema: tupleSchema,
          initialFormData: shared,
          uiSchema: { 'ui:options': { ...options, copyable: true, itemLabel: 'name' } },
        });
        expect(node.querySelector('.rjsf-array-item-copy')).toBeNull();
        expect(removeTitles(node)).toEqual(['Remove x']);
      }
    });

    it('names no item when Copy is the only button option and it can never show', () => {
      const translateString = vi.fn(englishStringTranslator);
      for (const { maxItems, addable } of [{ maxItems: 1 }, { addable: false }]) {
        createFormComponent({
          schema: { ...schema, maxItems },
          // Two items sharing a name, so naming them would also number them
          initialFormData: [files[0], files[0]],
          uiSchema: {
            'ui:options': { itemLabel: 'name', copyable: true, orderable: false, removable: false, addable },
          },
          translateString,
        });
      }
      const translated = new Set(translateString.mock.calls.map(([str]) => str));

      expect(translated).not.toContain(TranslatableString.CopyItemButton);
      expect(translated).not.toContain(TranslatableString.ItemNameWithNumber);
    });

    it('re-translates only the Copy titles when the array reaches maxItems', async () => {
      const translateString = vi.fn(englishStringTranslator);
      const { node } = createFormComponent({
        schema: { ...schema, maxItems: 3 },
        initialFormData: files,
        uiSchema: { 'ui:options': { copyable: true, itemLabel: 'name' } },
        translateString,
      });
      translateString.mockClear();

      await user.click(node.querySelector('#root__add')!);

      const translated = translateString.mock.calls.map(([str]) => str);
      expect(node.querySelector('.rjsf-array-item-copy')).toBeNull();
      expect(translated).not.toContain(TranslatableString.RemoveItemButton);
      expect(translated).not.toContain(TranslatableString.MoveUpItemButton);
      expect(translated).not.toContain(TranslatableString.MoveDownItemButton);
      expect(removeTitles(node)).toEqual(['Remove report.pdf', 'Remove invoice.pdf', 'Remove']);
    });

    it('builds titles only for the buttons each item can show', () => {
      const received: ArrayFieldItemButtonsTemplateProps['itemButtonProps'][] = [];
      function ArrayFieldItemButtonsTemplate(props: ArrayFieldItemButtonsTemplateProps) {
        received.push(props.itemButtonProps);
        return <CoreArrayFieldItemButtonsTemplate {...props} />;
      }
      const named = { type: 'object', properties: { name: { type: 'string' } } } as const;

      // A single item can't move, so it gets no move titles
      createFormComponent({
        schema,
        initialFormData: [files[0]],
        uiSchema: { 'ui:itemLabel': 'name' },
        templates: { ArrayFieldItemButtonsTemplate },
      });
      expect(received.at(-1)).toEqual({ remove: { title: 'Remove report.pdf' } });

      // At maxItems no item can be copied
      received.length = 0;
      createFormComponent({
        schema: { ...schema, maxItems: 2 },
        initialFormData: files,
        uiSchema: { 'ui:options': { copyable: true, itemLabel: 'name' } },
        templates: { ArrayFieldItemButtonsTemplate },
      });
      expect(received.at(-1)).not.toHaveProperty('copy');
      expect(received.at(-1)).toHaveProperty('remove');

      // A fixed item can show only Copy, and the one additional item can't move
      received.length = 0;
      createFormComponent({
        schema: { type: 'array', items: [named], additionalItems: named },
        initialFormData: files,
        uiSchema: { 'ui:options': { copyable: true, itemLabel: 'name' } },
        templates: { ArrayFieldItemButtonsTemplate },
      });
      expect(received.slice(-2)).toEqual([
        { copy: { title: 'Copy report.pdf' } },
        { copy: { title: 'Copy invoice.pdf' }, remove: { title: 'Remove invoice.pdf' } },
      ]);
    });

    it('only counts the items of a fixed-items array that can show buttons when numbering shared names', () => {
      const named = { type: 'object', properties: { name: { type: 'string' } } } as const;
      const fixedSchema: RJSFSchema = { type: 'array', items: [named], additionalItems: named };
      const shared = [{ name: 'x' }, { name: 'x' }];

      // The fixed item shows no buttons, so its name doesn't count
      const { node } = createFormComponent({
        schema: fixedSchema,
        initialFormData: shared,
        uiSchema: { 'ui:itemLabel': 'name' },
      });
      expect(removeTitles(node)).toEqual(['Remove x']);
      expect(node.querySelector('.rjsf-array-item-move-down')).toBeNull();

      // With copyable it shows Copy, so it counts
      const { node: copyable } = createFormComponent({
        schema: fixedSchema,
        initialFormData: shared,
        uiSchema: { 'ui:options': { copyable: true, itemLabel: 'name' } },
      });
      expect(
        [...copyable.querySelectorAll('.rjsf-array-item-copy')].map((button) => button.getAttribute('title')),
      ).toEqual(['Copy x (1)', 'Copy x (2)']);
      expect(removeTitles(copyable)).toEqual(['Remove x (2)']);
    });

    it("doesn't count a tuple's fixed items before the last, which can't show Copy", () => {
      const named = { type: 'object', properties: { name: { type: 'string' } } } as const;
      const { node } = createFormComponent({
        schema: { type: 'array', items: [named, named], additionalItems: named },
        initialFormData: [{ name: 'x' }, { name: 'x' }, { name: 'x' }],
        uiSchema: { 'ui:options': { copyable: true, itemLabel: 'name' } },
      });

      expect([...node.querySelectorAll('.rjsf-array-item-copy')].map((button) => button.getAttribute('title'))).toEqual(
        ['Copy x (1)', 'Copy x (2)'],
      );
    });

    it('uses the same shared name for the collapse control and the toolbar of a tuple item', () => {
      const { node } = createFormComponent({
        schema: { type: 'array', items: [{ type: 'string' }], additionalItems: { type: 'string' } },
        initialFormData: ['a', 'a'],
        uiSchema: { 'ui:options': { itemLabel: '.', showCollapseButton: true, removable: true } },
      });

      expect([...node.querySelectorAll('summary')].map((summary) => summary.textContent)).toEqual(['a (1)', 'a (2)']);
      expect(node.querySelector('.rjsf-array-item-remove')).toHaveAttribute('title', 'Remove a (2)');
    });

    it('names the additional items of a fixed-items array', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'array',
          items: [{ type: 'string' }],
          additionalItems: { type: 'object', properties: { name: { type: 'string' } } },
        },
        initialFormData: ['fixed', { name: 'extra.pdf' }],
        uiSchema: { 'ui:itemLabel': 'name' },
      });

      expect(node.querySelectorAll('.rjsf-array-item-remove')).toHaveLength(1);
      expect(node.querySelector('.rjsf-array-item-remove')).toHaveAttribute('title', 'Remove extra.pdf');
    });
  });

  describe('Title', () => {
    const TitleFieldTemplate = (props: TitleFieldProps) => <div id={`title-${props.title}`} />;

    const templates = { TitleFieldTemplate };

    it('should pass field name to TitleFieldTemplate if there is no title', () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: {
          array: {
            type: 'array',
            items: {},
          },
        },
      };

      const { node } = createFormComponent({ schema, templates });
      expect(node.querySelector('#title-array')).not.toBeNull();
    });

    it('should pass schema title to TitleFieldTemplate', () => {
      const schema: RJSFSchema = {
        type: 'array',
        title: 'test',
        items: {},
      };

      const { node } = createFormComponent({ schema, templates });
      expect(node.querySelector('#title-test')).not.toBeNull();
    });

    it('should pass empty schema title to TitleFieldTemplate', () => {
      const schema: RJSFSchema = {
        type: 'array',
        title: '',
        items: {},
      };
      const { node } = createFormComponent({ schema, templates });
      expect(node.querySelector('#title-')).toBeNull();
    });

    it('should not render a TitleFieldTemplate when label is false', () => {
      const schema: RJSFSchema = {
        type: 'array',
        title: 'test',
        items: {},
      };
      const { node } = createFormComponent({
        schema,
        templates,
        uiSchema: { 'ui:label': false },
      });
      expect(node.querySelector('#title-test')).toBeNull();
    });

    it.each([
      ['schema title', {}, 'Tags'],
      ['ui:title', { additionalProperties: { 'ui:title': 'Labels' } }, 'Labels'],
    ])(
      'heads an additionalProperties array by its %s rather than the key its key input shows',
      (_, uiSchema, heading) => {
        const { node } = createFormComponent({
          schema: { type: 'object', additionalProperties: { type: 'array', title: 'Tags', items: { type: 'string' } } },
          uiSchema,
          initialFormData: { myKey: ['a'] },
        });
        expect(node.querySelector('#root_myKey__title')).toHaveTextContent(heading);
      },
    );
  });

  describe('Tests for item title', () => {
    describe('Should show indexed title for widgets when necessary', () => {
      const widgetTestData: {
        widgetName: string;
        itemSchema: RJSFSchema;
        itemUiSchema?: UiSchema;
        labelFor?: string | null;
      }[] = [
        {
          widgetName: 'AltDateWidget',
          itemSchema: {
            type: 'string',
            format: 'alt-date',
          },
          labelFor: null,
        },
        {
          widgetName: 'AltDateTimeWidget',
          itemSchema: {
            type: 'string',
            format: 'alt-datetime',
          },
          labelFor: null,
        },
        {
          widgetName: 'CheckboxesWidget',
          itemSchema: {
            type: 'array',
            items: {
              type: 'string',
              enum: ['foo', 'bar', 'fuzz', 'qux'],
            },
            uniqueItems: true,
          },
        },
        {
          widgetName: 'ColorWidget',
          itemSchema: {
            type: 'string',
          },
          itemUiSchema: {
            'ui:widget': 'color',
          },
        },
        {
          widgetName: 'DateWidget',
          itemSchema: {
            type: 'string',
            format: 'date',
          },
        },
        {
          widgetName: 'DateTimeWidget',
          itemSchema: {
            type: 'string',
            format: 'datetime',
          },
        },
        {
          widgetName: 'EmailWidget',
          itemSchema: {
            type: 'string',
            format: 'email',
          },
        },
        {
          widgetName: 'FileWidget',
          itemSchema: {
            type: 'string',
          },
          itemUiSchema: {
            'ui:widget': 'file',
          },
        },
        {
          widgetName: 'PasswordWidget',
          itemSchema: {
            type: 'string',
          },
          itemUiSchema: {
            'ui:widget': 'password',
          },
        },
        {
          widgetName: 'RadioWidget',
          itemSchema: {
            type: 'boolean',
          },
          itemUiSchema: {
            'ui:widget': 'radio',
          },
          labelFor: null,
        },
        {
          widgetName: 'RangeWidget',
          itemSchema: {
            type: 'number',
          },
          itemUiSchema: {
            'ui:widget': 'range',
          },
        },
        {
          widgetName: 'SelectWidget',
          itemSchema: {
            type: 'string',
            enum: ['A', 'B'],
          },
        },
        {
          widgetName: 'TextWidget',
          itemSchema: {
            type: 'string',
          },
        },
        {
          widgetName: 'TextareaWidget',
          itemSchema: {
            type: 'string',
          },
          itemUiSchema: {
            'ui:widget': 'textarea',
          },
        },
        {
          widgetName: 'TimeWidget',
          itemSchema: {
            type: 'string',
            format: 'time',
          },
        },
        {
          widgetName: 'UpDownWidget',
          itemSchema: {
            type: 'number',
          },
          itemUiSchema: {
            'ui:widget': 'updown',
          },
        },
        {
          widgetName: 'UrlWidget',
          itemSchema: {
            type: 'string',
            format: 'url',
          },
        },
      ];

      it("Should show indexed title for the `CheckboxWidget` widget if no title is mentioned in it's UI Schema", async () => {
        const CheckboxWidget = (props: WidgetProps) => <div id={`title-${props.label}`} />;

        const widgets = { CheckboxWidget };

        const schema: RJSFSchema = {
          type: 'array',
          title: 'Array',
          items: {
            type: 'boolean',
          },
        };

        const { node } = createFormComponent({
          schema,
          widgets,
        });

        await user.click(elementOf(node, '.rjsf-array-item-add'));

        expect(node.querySelector('#title-Array-1')).not.toBeNull();
      });

      it("Should not show indexed title for the `CheckboxWidget` widget if title is mentioned in it's UI Schema", async () => {
        const CheckboxWidget = (props: WidgetProps) => <div id={`title-${props.label}`} />;

        const widgets = { CheckboxWidget };

        const schema: RJSFSchema = {
          type: 'array',
          title: 'Array',
          items: {
            title: 'Boolean',
            type: 'boolean',
          },
        };

        const { node } = createFormComponent({
          schema,
          widgets,
        });

        await user.click(elementOf(node, '.rjsf-array-item-add'));

        expect(node.querySelector('#title-Boolean')).not.toBeNull();
        expect(node.querySelector('#title-Array-1')).toBeNull();
      });

      it.each(widgetTestData)(
        "Should show indexed title for the `$widgetName` widget if no title is mentioned in it's UI Schema",
        async ({ itemSchema, itemUiSchema, labelFor = 'root_0' }) => {
          const schema: RJSFSchema = {
            type: 'array',
            title: 'Array',
            items: itemSchema,
          };

          const uiSchema: UiSchema = {
            items: itemUiSchema,
          };

          const { node } = createFormComponent({
            schema,
            uiSchema,
          });

          await user.click(elementOf(node, '.rjsf-array-item-add'));

          // By the label's id, since a group's label has no `for`; the id is on the label's text
          const widgetLabel = node.querySelector(`#${fieldLabelId('root_0')}`)?.closest('label');

          expect(widgetLabel).toHaveTextContent('Array-1');
          expect(widgetLabel?.getAttribute('for')).toBe(labelFor);
        },
      );

      it.each(widgetTestData)(
        "Should not show indexed title for the `$widgetName` widget if title is mentioned in it's UI Schema",
        async ({ itemSchema, itemUiSchema, labelFor = 'root_0' }) => {
          const schema: RJSFSchema = {
            type: 'array',
            title: 'Array',
            items: {
              ...itemSchema,
              title: 'Item Title',
            },
          };

          const uiSchema: UiSchema = {
            items: itemUiSchema,
          };

          const { node } = createFormComponent({
            schema,
            uiSchema,
          });

          await user.click(elementOf(node, '.rjsf-array-item-add'));

          const widgetLabelText = node.querySelector(`#${fieldLabelId('root_0')}`)?.closest('label');

          expect(widgetLabelText).not.toHaveTextContent('Array-1');
          expect(widgetLabelText).toHaveTextContent('Item Title');
          expect(widgetLabelText?.getAttribute('for')).toBe(labelFor);
        },
      );
    });

    describe('Should show indexed title for fields when necessary', () => {
      const fieldTestDataWithLegend: { fieldName: string; itemSchema: RJSFSchema }[] = [
        {
          fieldName: 'ObjectField',
          itemSchema: {
            properties: {
              string: {
                type: 'string',
              },
            },
          },
        },
        {
          fieldName: 'ArrayField',
          itemSchema: {
            type: 'array',
            items: {
              type: 'string',
            },
          },
        },
        {
          fieldName: 'MultiSchemaField(AllOf)',
          itemSchema: {
            allOf: [
              {
                properties: {
                  lorem: {
                    type: ['string', 'boolean'],
                    default: true,
                  },
                },
              },
              {
                properties: {
                  lorem: {
                    type: 'boolean',
                  },
                  ipsum: {
                    type: 'string',
                  },
                },
              },
            ],
          },
        },
      ];

      const fieldTestDataWithLabel: { fieldName: string; itemSchema: RJSFSchema }[] = [
        {
          fieldName: 'MultiSchemaField(OneOf)',
          itemSchema: {
            oneOf: [
              {
                type: 'string',
              },
              {
                type: 'number',
              },
            ],
          },
        },
        {
          fieldName: 'MultiSchemaField(AnyOf)',
          itemSchema: {
            anyOf: [
              {
                type: 'string',
              },
              {
                type: 'number',
              },
            ],
          },
        },
      ];

      it.each(fieldTestDataWithLegend)(
        "Should show indexed title for the $fieldName field if no title is mentioned in it's UI Schema",
        async ({ itemSchema }) => {
          const schema: RJSFSchema = {
            type: 'array',
            title: 'Array',
            items: itemSchema,
          };

          const { node } = createFormComponent({
            schema,
          });

          await user.click(elementOf(node, '.rjsf-array-item-add'));

          expect(node.querySelector('legend #root_0__title')).toHaveTextContent('Array-1');
        },
      );

      it.each(fieldTestDataWithLegend)(
        "Should not show indexed title for the $fieldName field if title is mentioned in it's UI Schema",
        async ({ itemSchema }) => {
          const schema: RJSFSchema = {
            type: 'array',
            title: 'Array',
            items: {
              ...itemSchema,
              title: 'Item Field Title',
            },
          };

          const { node } = createFormComponent({
            schema,
          });

          await user.click(elementOf(node, '.rjsf-array-item-add'));

          const legendText = node.querySelector('legend #root_0__title');

          expect(legendText).toHaveTextContent('Item Field Title');
          expect(legendText).not.toHaveTextContent('Array-1');
        },
      );

      it.each(fieldTestDataWithLabel)(
        "Should show indexed title for the $fieldName field if no title is mentioned in it's UI Schema",
        async ({ itemSchema }) => {
          const schema: RJSFSchema = {
            type: 'array',
            title: 'Array',
            items: itemSchema,
          };

          const { node } = createFormComponent({
            schema,
          });

          await user.click(elementOf(node, '.rjsf-array-item-add'));

          expect(node.querySelector('label[for="root_0"]')).toHaveTextContent('Array-1');
        },
      );

      it.each(fieldTestDataWithLabel)(
        "Should not show indexed title for the $fieldName field if title is mentioned in it's UI Schema",
        async ({ itemSchema }) => {
          const schema: RJSFSchema = {
            type: 'array',
            title: 'Array',
            items: {
              ...itemSchema,
              title: 'Item Field Title',
            },
          };

          const { node } = createFormComponent({
            schema,
          });

          await user.click(elementOf(node, '.rjsf-array-item-add'));

          const labelText = node.querySelector('label[for="root_0"]');

          expect(labelText).toHaveTextContent('Item Field Title');
          expect(labelText).not.toHaveTextContent('Array-1');
        },
      );
    });
  });

  describe('should handle nested idPrefix and idSeparator parameter', () => {
    it('should render nested input widgets with the expected ids', () => {
      const complexSchema: RJSFSchema = {
        type: 'object',
        properties: {
          foo: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                bar: { type: 'string' },
                baz: { type: 'string' },
              },
            },
          },
        },
      };
      const { node } = createFormComponent({
        schema: complexSchema,
        initialFormData: {
          foo: [
            { bar: 'bar1', baz: 'baz1' },
            { bar: 'bar2', baz: 'baz2' },
          ],
        },
        idSeparator: '/',
        idPrefix: 'base',
      });

      const inputs = node.querySelectorAll('input[type=text]');
      expect(inputs[0]).toHaveAttribute('id', 'base/foo/0/bar');
      expect(inputs[1]).toHaveAttribute('id', 'base/foo/0/baz');
      expect(inputs[2]).toHaveAttribute('id', 'base/foo/1/bar');
      expect(inputs[3]).toHaveAttribute('id', 'base/foo/1/baz');
    });
  });

  describe("should handle nested 'hideError: true' uiSchema value", () => {
    const complexSchema: RJSFSchema = {
      type: 'object',
      properties: {
        foo: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              bar: { type: 'string' },
            },
          },
        },
      },
    };
    function customValidate(_: unknown, errors: FormValidation<{ foo?: { bar?: string }[] }>) {
      errors.foo?.[0]?.bar?.addError('test');
      errors.foo?.[1]?.bar?.addError('test');
      return errors;
    }

    it('should render nested error decorated input widgets with the expected ids', async () => {
      const { node } = createFormComponent({
        schema: complexSchema,
        initialFormData: {
          foo: [{ bar: 'bar1' }, { bar: 'bar2' }],
        },
        customValidate,
      });

      await submitForm(node, user);

      const inputs = node.querySelectorAll('.rjsf-field.rjsf-field-error input[type=text]');
      expect(inputs[0]).toHaveAttribute('id', 'root_foo_0_bar');
      expect(inputs[1]).toHaveAttribute('id', 'root_foo_1_bar');
    });
    it('must NOT render nested error decorated input widgets', async () => {
      const { node } = createFormComponent({
        schema: complexSchema,
        uiSchema: {
          'ui:hideError': true,
        },
        initialFormData: {
          foo: [{ bar: 'bar1' }, { bar: 'bar2' }],
        },
        customValidate,
        showErrorList: false,
      });
      await submitForm(node, user);

      const inputsNoError = node.querySelectorAll('.rjsf-field.rjsf-field-error input[type=text]');
      expect(inputsNoError).toHaveLength(0);
    });
    describe('ArrayFieldTemplate', () => {
      // Reads the deprecated `rawErrors` with `hideError`, as a template rendered without a plan does
      function ErrorListingArrayFieldTemplate(props: ArrayFieldTemplateProps) {
        return (
          <div>
            {props.items}
            <ul className='array-template-errors'>
              {/* oxlint-disable-next-line typescript/no-deprecated -- exercises the deprecated props a component without a plan reads */}
              {(props.hideError ? [] : (props.rawErrors ?? [])).map((error) => (
                <li key={error}>{error}</li>
              ))}
            </ul>
          </div>
        );
      }
      function addArrayError(_: unknown, errors: FormValidation<{ foo?: string[] }>) {
        errors.foo?.addError('array error');
        return errors;
      }

      it.each([
        ['a list', { type: 'array', items: { type: 'string' } }],
        ['a fixed items list', { type: 'array', items: [{ type: 'string' }] }],
      ] satisfies [string, RJSFSchema][])('renders the array errors of %s when they are not hidden', async (_, foo) => {
        const { node } = createFormComponent({
          schema: { type: 'object', properties: { foo } },
          initialFormData: { foo: ['a'] },
          customValidate: addArrayError,
          templates: { ArrayFieldTemplate: ErrorListingArrayFieldTemplate },
          showErrorList: false,
        });
        await submitForm(node, user);

        expect(node.querySelectorAll('.array-template-errors li')).toHaveLength(1);
      });

      it.each([
        ['a list', { type: 'array', items: { type: 'string' } }],
        ['a fixed items list', { type: 'array', items: [{ type: 'string' }] }],
      ] satisfies [string, RJSFSchema][])('hides the array errors of %s under ui:hideError', async (_, foo) => {
        const { node } = createFormComponent({
          schema: { type: 'object', properties: { foo } },
          uiSchema: { 'ui:hideError': true },
          initialFormData: { foo: ['a'] },
          customValidate: addArrayError,
          templates: { ArrayFieldTemplate: ErrorListingArrayFieldTemplate },
          showErrorList: false,
        });
        await submitForm(node, user);

        expect(node.querySelectorAll('.array-template-errors li')).toHaveLength(0);
      });

      // Under core's declaration the `FieldTemplate` draws the array's errors, so a template drawing them too would draw
      // them twice: it reads them from its plan only where `errors.by` is `'self'`
      it.each([
        ['a list', false, { type: 'array', items: { type: 'string' } }, ['array error'], 'template'],
        ['a list', true, { type: 'array', items: { type: 'string' } }, [], 'none'],
        ['a fixed items list', false, { type: 'array', items: [{ type: 'string' }] }, ['array error'], 'template'],
        ['a fixed items list', true, { type: 'array', items: [{ type: 'string' }] }, [], 'none'],
      ] satisfies [string, boolean, RJSFSchema, string[], PartPlacement][])(
        'hands the template of %s a plan leaving its errors to the FieldTemplate while ui:hideError is %s',
        (_, hideError, foo, messages, by) => {
          const recordTemplateProps = vi.fn<(props: ArrayFieldTemplateProps) => void>();
          function RecordingArrayFieldTemplate(props: ArrayFieldTemplateProps) {
            recordTemplateProps(props);
            return <div>{props.items}</div>;
          }
          createFormComponent({
            schema: { type: 'object', properties: { foo } },
            uiSchema: { foo: { 'ui:hideError': hideError } },
            initialFormData: { foo: ['a'] },
            extraErrors: { foo: { __errors: ['array error'] } },
            templates: { ArrayFieldTemplate: RecordingArrayFieldTemplate },
            showErrorList: false,
          });

          expect(recordTemplateProps.mock.lastCall?.[0]?.presentation?.errors).toMatchObject({ messages, by });
        },
      );

      // `errorSchema` is what a template renders the errors `ui:hideError` withholds from, so it has to arrive for
      // both array shapes, not just the fixed one
      it.each([
        ['a list', { type: 'array', items: { type: 'string' } }],
        ['a fixed items list', { type: 'array', items: [{ type: 'string' }] }],
      ] satisfies [string, RJSFSchema][])('hands the errorSchema of %s to its template', async (_, foo) => {
        const recordTemplateProps = vi.fn<(props: ArrayFieldTemplateProps) => void>();
        function RecordingArrayFieldTemplate(props: ArrayFieldTemplateProps) {
          recordTemplateProps(props);
          return <div>{props.items}</div>;
        }
        function addItemError(_formData: unknown, errors: FormValidation<{ foo?: string[] }>) {
          errors.foo?.[0]?.addError('item error');
          return errors;
        }
        const { node } = createFormComponent({
          schema: { type: 'object', properties: { foo } },
          uiSchema: { 'ui:hideError': true },
          initialFormData: { foo: ['a'] },
          customValidate: addItemError,
          templates: { ArrayFieldTemplate: RecordingArrayFieldTemplate },
          showErrorList: false,
        });
        await submitForm(node, user);

        expect(recordTemplateProps.mock.lastCall?.[0]?.errorSchema?.[0]?.__errors).toEqual(['item error']);
      });
    });

    describe('an array rendered by a single widget', () => {
      const ARIA_INVALID_CASES: [boolean, true | undefined][] = [
        [false, true],
        [true, undefined],
      ];
      function createRecordingWidget() {
        const recordWidgetProps = vi.fn<(props: WidgetProps) => void>();
        function RecordingWidget(props: WidgetProps) {
          recordWidgetProps(props);
          const { id } = props;
          return <input id={id} />;
        }
        return { RecordingWidget, recordWidgetProps };
      }

      it.each(ARIA_INVALID_CASES)(
        "hands a custom ui:widget a plan whose control's aria-invalid follows ui:hideError: %s",
        (hideError, ariaInvalid) => {
          const { RecordingWidget, recordWidgetProps } = createRecordingWidget();
          createFormComponent({
            schema: { type: 'object', properties: { foo: { type: 'array', items: { type: 'string' } } } },
            uiSchema: { foo: { 'ui:hideError': hideError, 'ui:widget': RecordingWidget } },
            extraErrors: { foo: { __errors: ['array error'] } },
            showErrorList: false,
          });

          const widgetProps = recordWidgetProps.mock.lastCall?.[0];
          expect(widgetProps?.id).toBe('root_foo');
          expect(widgetProps?.presentation?.control?.attributes['aria-invalid']).toBe(ariaInvalid);
        },
      );

      it.each(ARIA_INVALID_CASES)(
        "hands the files widget a plan whose control's aria-invalid follows ui:hideError: %s",
        (hideError, ariaInvalid) => {
          const { RecordingWidget, recordWidgetProps } = createRecordingWidget();
          createFormComponent({
            schema: {
              type: 'object',
              properties: { foo: { type: 'array', items: { type: 'string', format: 'data-url' } } },
            },
            uiSchema: { foo: { 'ui:hideError': hideError } },
            widgets: { FileWidget: RecordingWidget },
            extraErrors: { foo: { __errors: ['array error'] } },
            showErrorList: false,
          });

          const widgetProps = recordWidgetProps.mock.lastCall?.[0];
          expect(widgetProps?.id).toBe('root_foo');
          expect(widgetProps?.presentation?.control?.attributes['aria-invalid']).toBe(ariaInvalid);
        },
      );
    });
  });
  describe('FormContext gets passed', () => {
    const schema: RJSFSchema = {
      type: 'array',
      items: [
        {
          type: 'string',
          title: 'Some text',
        },
        {
          type: 'number',
          title: 'A number',
        },
      ],
    };
    it('should pass form context to schema field for the root AND array schema fields', () => {
      const formContext: Record<string, string> = {
        root: 'root-id',
        root_0: 'root_0-id',
        root_1: 'root_1-id',
      };
      function CustomSchemaField(props: FieldProps<unknown, RJSFSchema, Record<string, string>>) {
        const {
          registry: { formContext },
          id,
        } = props;
        return (
          <>
            <code id={formContext[id]}>Ha</code>
            <SchemaField {...props} />
          </>
        );
      }
      const { node } = createFormComponent({
        schema,
        formContext,
        fields: { SchemaField: CustomSchemaField },
      });

      const codeBlocks = node.querySelectorAll('code');
      expect(codeBlocks).toHaveLength(3);
      Object.keys(formContext).forEach((key) => {
        expect(node.querySelector(`code#${formContext[key]}`)).toBeInTheDocument();
      });
    });
    it('should pass form context to array schema field only', () => {
      const formContext: Record<string, string> = {
        root: 'root-id',
        root_0: 'root_0-id',
        root_1: 'root_1-id',
      };
      function CustomSchemaField(props: FieldProps<unknown, RJSFSchema, Record<string, string>>) {
        const {
          registry: { formContext },
          id,
        } = props;
        return (
          <>
            <code id={formContext[id]}>Ha</code>
            <SchemaField {...props} />
          </>
        );
      }
      const { node } = createFormComponent({
        schema,
        formContext,
        fields: { ArraySchemaField: CustomSchemaField },
      });

      const codeBlocks = node.querySelectorAll('code');
      expect(codeBlocks).toHaveLength(2);
      Object.keys(formContext).forEach((key) => {
        if (key === 'root') {
          expect(node.querySelector(`code#${formContext[key]}`)).not.toBeInTheDocument();
        } else {
          expect(node.querySelector(`code#${formContext[key]}`)).toBeInTheDocument();
        }
      });
    });
  });

  describe('A custom ArraySchemaField', () => {
    it("is handed each item's own errors as rawErrors, not the array's (#5594)", async () => {
      const rawErrorsById = new Map<string, string[] | undefined>();
      function RecordingSchemaField(props: FieldProps) {
        // oxlint-disable-next-line typescript/no-deprecated -- the deprecated prop is what this test pins
        rawErrorsById.set(props.id, props.rawErrors);
        return <SchemaField {...props} />;
      }
      const { node } = createFormComponent({
        schema: { type: 'array', minItems: 2, items: { type: 'string', minLength: 2 } },
        initialFormData: ['a'],
        fields: { ArraySchemaField: RecordingSchemaField },
      });

      await submitForm(node, user);

      expect(rawErrorsById.get('root_0')).toEqual(['must NOT have fewer than 2 characters']);
    });

    it('is handed no rawErrors for an item with no errors of its own while the array has some (#5594)', async () => {
      const rawErrorsById = new Map<string, string[] | undefined>();
      function RecordingSchemaField(props: FieldProps) {
        // oxlint-disable-next-line typescript/no-deprecated -- the deprecated prop is what this test pins
        rawErrorsById.set(props.id, props.rawErrors);
        return <SchemaField {...props} />;
      }
      const { node } = createFormComponent({
        schema: { type: 'array', minItems: 2, items: { type: 'string' } },
        initialFormData: ['a'],
        fields: { ArraySchemaField: RecordingSchemaField },
      });

      await submitForm(node, user);

      expect(node.querySelector('.rjsf-field-array')).toHaveTextContent('must NOT have fewer than 2 items');
      expect(rawErrorsById.get('root_0')).toBeUndefined();
    });
  });

  describe('ErrorSchema gets updated', () => {
    const templates = {
      ArrayFieldItemTemplate: ArrayFieldTestItemTemplate,
      ArrayFieldItemButtonsTemplate: ArrayFieldTestItemButtonsTemplate,
    };
    const schema: RJSFSchema = {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          text: {
            type: 'string',
          },
        },
        required: ['text'],
      },
    };
    const uiSchema: UiSchema = {
      'ui:copyable': true,
    };

    const formData = [
      {},
      {
        text: 'y',
      },
    ];

    it('swaps errors when swapping elements', async () => {
      const { node, onChange } = createFormComponent({
        schema,
        initialFormData: formData,
        templates,
      });

      // forceFireEvent=true: seeds errorSchema in form state via fireEvent.submit to avoid
      // user.click(button) focusing the button, blurring a field, and firing onChange which
      // would mutate formData before the submit runs.
      await submitForm(node, user, true);

      const button = node.querySelector('[title="move-up"]');

      await user.click(button!);

      expect(onChange).toHaveBeenCalledTimes(1);
      expect(onChange).toHaveBeenLastCalledWith(
        expect.objectContaining({
          formData: [{ text: 'y' }, {}],
          errorSchema: {
            1: {
              text: {
                __errors: ["must have required property 'text'"],
              },
            },
          },
        }),
        'root',
      );
    });

    it('leaves errors when removing higher elements', async () => {
      const { node, onChange } = createFormComponent({
        schema,
        initialFormData: formData,
        templates,
      });

      // forceFireEvent=true: seeds errorSchema in form state via fireEvent.submit to avoid
      // user.click(button) focusing the button, blurring a field, and firing onChange which
      // would mutate formData before the submit runs.
      await submitForm(node, user, true);

      const button = node.querySelectorAll('[title="remove"]')[1];

      await user.click(button);

      expect(onChange).toHaveBeenCalledTimes(1);
      expect(onChange).toHaveBeenLastCalledWith(
        expect.objectContaining({
          formData: [{}],
          errorSchema: {
            0: {
              text: {
                __errors: ["must have required property 'text'"],
              },
            },
          },
        }),
        'root',
      );
    });

    it('removes errors when removing elements', async () => {
      const { node, onChange } = createFormComponent({
        schema,
        initialFormData: formData,
        templates,
      });

      // forceFireEvent=true: seeds errorSchema in form state via fireEvent.submit to avoid
      // user.click(button) focusing the button, blurring a field, and firing onChange which
      // would mutate formData before the submit runs.
      await submitForm(node, user, true);

      const button = node.querySelector('[title="remove"]');

      await user.click(button!);

      expect(onChange).toHaveBeenCalledTimes(1);
      expect(onChange).toHaveBeenLastCalledWith(
        expect.objectContaining({
          formData: [{ text: 'y' }],
          errorSchema: {},
        }),
        'root',
      );
    });

    it('does not leave a stale, duplicated error behind when removing a valid element between two invalid ones', async () => {
      const threeItemFormData = [{}, { text: 'y' }, {}];
      const { node, onChange } = createFormComponent({
        schema,
        initialFormData: threeItemFormData,
        templates,
      });

      // forceFireEvent=true: seeds errorSchema in form state via fireEvent.submit to avoid
      // user.click(button) focusing the button, blurring a field, and firing onChange which
      // would mutate formData before the submit runs.
      await submitForm(node, user, true);

      // Remove the middle (valid) element so the last (invalid) element reindexes from 2 down to 1.
      const button = node.querySelectorAll('[title="remove"]')[1];

      await user.click(button);

      expect(onChange).toHaveBeenCalledTimes(1);
      const lastCall = onChange.mock.calls[onChange.mock.calls.length - 1][0];
      // Only the reindexed element (now at 1) should have an error; no stale entry should remain at 2,
      // and the flat errors list must not contain a duplicated message.
      expect(lastCall.errorSchema).toEqual({
        0: { text: { __errors: ["must have required property 'text'"] } },
        1: { text: { __errors: ["must have required property 'text'"] } },
      });
      expect(lastCall.errors).toHaveLength(2);
    });

    it('leaves errors in place when inserting elements', async () => {
      const { node, onChange } = createFormComponent({
        schema,
        initialFormData: formData,
        templates,
      });

      // forceFireEvent=true: seeds errorSchema in form state via fireEvent.submit to avoid
      // user.click(button) focusing the button, blurring a field, and firing onChange which
      // would mutate formData before the submit runs.
      await submitForm(node, user, true);

      const button = node.querySelector('[title="insert"]');

      await user.click(button!);

      expect(onChange).toHaveBeenCalledTimes(1);
      expect(onChange).toHaveBeenLastCalledWith(
        expect.objectContaining({
          formData: [{}, {}, { text: 'y' }],
          errorSchema: {
            0: {
              text: {
                __errors: ["must have required property 'text'"],
              },
            },
          },
        }),
        'root',
      );
    });

    it('moves errors when inserting elements', async () => {
      const { node, onChange } = createFormComponent({
        schema,
        initialFormData: [{ text: 'y' }, {}],
        templates,
      });

      // forceFireEvent=true: seeds errorSchema in form state via fireEvent.submit to avoid
      // user.click(button) focusing the button, blurring a field, and firing onChange which
      // would mutate formData before the submit runs.
      await submitForm(node, user, true);

      const button = node.querySelector('[title="insert"]');

      await user.click(button!);

      expect(onChange).toHaveBeenCalledTimes(1);
      expect(onChange).toHaveBeenLastCalledWith(
        expect.objectContaining({
          formData: [{ text: 'y' }, {}, {}],
          errorSchema: {
            2: {
              text: {
                __errors: ["must have required property 'text'"],
              },
            },
          },
        }),
        'root',
      );
    });

    it('leaves errors in place when copying elements', async () => {
      const { node, onChange } = createFormComponent({
        schema,
        uiSchema,
        initialFormData: formData,
        templates,
      });

      // forceFireEvent=true: seeds errorSchema in form state via fireEvent.submit to avoid
      // user.click(button) focusing the button, blurring a field, and firing onChange which
      // would mutate formData before the submit runs.
      await submitForm(node, user, true);

      const button = node.querySelector('[title="copy"]');

      await user.click(button!);

      expect(onChange).toHaveBeenCalledTimes(1);
      expect(onChange).toHaveBeenLastCalledWith(
        expect.objectContaining({
          formData: [{}, {}, { text: 'y' }],
          errorSchema: {
            0: {
              text: {
                __errors: ["must have required property 'text'"],
              },
            },
          },
        }),
        'root',
      );
    });

    it('moves errors when copying elements', async () => {
      const { node, onChange } = createFormComponent({
        schema,
        uiSchema,
        initialFormData: [{ text: 'y' }, {}],
        templates,
      });

      // forceFireEvent=true: seeds errorSchema in form state via fireEvent.submit to avoid
      // user.click(button) focusing the button, blurring a field, and firing onChange which
      // would mutate formData before the submit runs.
      await submitForm(node, user, true);

      const button = node.querySelector('[title="copy"]');

      await user.click(button!);

      expect(onChange).toHaveBeenCalledTimes(1);
      expect(onChange).toHaveBeenLastCalledWith(
        expect.objectContaining({
          formData: [{ text: 'y' }, { text: 'y' }, {}],
          errorSchema: {
            2: {
              text: {
                __errors: ["must have required property 'text'"],
              },
            },
          },
        }),
        'root',
      );
    });

    it('Check that when formData changes, the form should re-validate', async () => {
      const ref = createFormRef();
      const { node } = createFormComponent({
        ref,
        schema,
        initialFormData: [{}],
        liveValidate: 'onChange',
      });

      // trigger the errors by submitting the form since initial render no longer shows them.
      // forceFireEvent=true: clicking the submit button focuses it, blurring any focused
      // field and firing onChange, which can mutate formData before the submit runs.
      await submitForm(node, user, true);

      const errorMessages = node.querySelectorAll('#root_0_text__error');
      expect(errorMessages).toHaveLength(1);
      const errorMessage = node.querySelector('#root_0_text__error .rjsf-error');
      expect(errorMessage).toHaveTextContent("must have required property 'text'");

      act(() => handleOf(ref).setFieldValue('', [{ text: 'test' }]));

      expect(node.querySelectorAll('#root_0_text__error')).toHaveLength(0);
    });

    it('raise an error and check if the error is displayed', async () => {
      const { node } = createFormComponent({
        schema,
        initialFormData: [
          {
            text: 'y',
          },
        ],
        templates,
        fields: {
          ArrayField: ArrayFieldTest,
        },
      });

      const inputs = node.querySelectorAll('.rjsf-field-string input[type=text]');
      await user.clear(inputs[0]);
      await user.type(inputs[0], 'test');

      const errorMessages = node.querySelectorAll('#root_0_text__error');
      expect(errorMessages).toHaveLength(1);
      const errorMessage = node.querySelector('#root_0_text__error .rjsf-error');
      expect(errorMessage).toHaveTextContent('Value must be "Appie"');
    });

    it('should not raise an error if value is correct', async () => {
      const { node } = createFormComponent({
        schema,
        initialFormData: [
          {
            text: 'y',
          },
        ],
        templates,
        fields: {
          ArrayField: ArrayFieldTest,
        },
      });

      const inputs = node.querySelectorAll('.rjsf-field-string input[type=text]');
      await user.clear(inputs[0]);
      await user.type(inputs[0], 'Appie');

      const errorMessages = node.querySelectorAll('#root_0_text__error');
      expect(errorMessages).toHaveLength(0);
    });

    it('should clear an error if value is entered correctly', async () => {
      const { node } = createFormComponent({
        schema,
        initialFormData: [
          {
            text: 'y',
          },
        ],
        templates,
        fields: {
          ArrayField: ArrayFieldTest,
        },
      });

      const inputs = node.querySelectorAll('.rjsf-field-string input[type=text]');
      await user.clear(inputs[0]);
      await user.type(inputs[0], 'test');

      let errorMessages = node.querySelectorAll('#root_0_text__error');
      expect(errorMessages).toHaveLength(1);
      const errorMessage = node.querySelector('#root_0_text__error .rjsf-error');
      expect(errorMessage).toHaveTextContent('Value must be "Appie"');

      await user.clear(inputs[0]);
      await user.type(inputs[0], 'Appie');

      errorMessages = node.querySelectorAll('#root_0_text__error');
      expect(errorMessages).toHaveLength(0);
    });

    it('raise an error and check if the error is displayed using custom text widget', async () => {
      const { node } = createFormComponent({
        schema,
        initialFormData: [
          {
            text: 'y',
          },
        ],
        templates,
        widgets: {
          TextWidget: TextWidgetTest,
        },
      });

      const inputs = node.querySelectorAll('.rjsf-field-string input[type=text]');
      await user.clear(inputs[0]);
      await user.type(inputs[0], 'hello');

      const errorMessages = node.querySelectorAll('#root_0_text__error');
      expect(errorMessages).toHaveLength(1);
      const errorMessage = node.querySelector('#root_0_text__error .rjsf-error');
      expect(errorMessage).toHaveTextContent('Value must be "test"');
    });

    it('should not raise an error if value is correct using custom text widget', async () => {
      const { node } = createFormComponent({
        schema,
        initialFormData: [
          {
            text: 'y',
          },
        ],
        templates,
        widgets: {
          TextWidget: TextWidgetTest,
        },
      });

      const inputs = node.querySelectorAll('.rjsf-field-string input[type=text]');
      await user.clear(inputs[0]);
      await user.type(inputs[0], 'test');

      const errorMessages = node.querySelectorAll('#root_0_text__error');
      expect(errorMessages).toHaveLength(0);
    });

    it('should clear an error if value is entered correctly using custom text widget', async () => {
      const { node } = createFormComponent({
        schema,
        initialFormData: [
          {
            text: 'y',
          },
        ],
        templates,
        widgets: {
          TextWidget: TextWidgetTest,
        },
      });

      const inputs = node.querySelectorAll('.rjsf-field-string input[type=text]');
      await user.clear(inputs[0]);
      await user.type(inputs[0], 'hello');

      let errorMessages = node.querySelectorAll('#root_0_text__error');
      expect(errorMessages).toHaveLength(1);
      const errorMessage = node.querySelector('#root_0_text__error .rjsf-error');
      expect(errorMessage).toHaveTextContent('Value must be "test"');

      await user.clear(inputs[0]);
      await user.type(inputs[0], 'test');

      errorMessages = node.querySelectorAll('#root_0_text__error');
      expect(errorMessages).toHaveLength(0);
    });
  });

  describe('Dynamic uiSchema.items function', () => {
    it('should support static uiSchema.items object for backward compatibility', () => {
      const schema: RJSFSchema = {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            name: { type: 'string' },
            age: { type: 'number' },
          },
        },
      };

      const uiSchema: UiSchema = {
        items: {
          name: {
            'ui:widget': 'textarea',
          },
        },
      };

      const formData = [
        { name: 'John', age: 30 },
        { name: 'Jane', age: 25 },
      ];

      const { node } = createFormComponent({ schema, uiSchema, initialFormData: formData });

      // Should render textareas for name fields based on static uiSchema
      const textareas = node.querySelectorAll('textarea');
      expect(textareas).toHaveLength(2);
    });

    it('supports the array (per-tuple-position) form of uiSchema.items for a non-fixed array', () => {
      const schema: RJSFSchema = {
        type: 'array',
        items: { type: 'string' },
      };

      const uiSchema: UiSchema = {
        items: [{ 'ui:placeholder': 'first' }, { 'ui:placeholder': 'second' }],
      };

      const formData = ['', ''];

      const { node } = createFormComponent({ schema, uiSchema, initialFormData: formData });

      const inputs = node.querySelectorAll<HTMLInputElement>('.rjsf-array-item input[type="text"]');
      expect(inputs).toHaveLength(2);
      expect(inputs[0]).toHaveAttribute('placeholder', 'first');
      expect(inputs[1]).toHaveAttribute('placeholder', 'second');
    });

    it('applies the tuple-position uiSchema.items entry to a row added via the "Add" button', async () => {
      const schema: RJSFSchema = { type: 'array', items: { type: 'string' } };
      const uiSchema: UiSchema = { items: [{ 'ui:initialValue': 'a' }, { 'ui:initialValue': 'b' }] };
      const { node } = createFormComponent({ schema, uiSchema });
      await user.click(elementOf(node, '.rjsf-array-item-add'));
      const input = node.querySelector<HTMLInputElement>('.rjsf-array-item input[type="text"]');
      expect(input).toHaveValue('a');
    });

    it('should call dynamic uiSchema.items function with correct parameters', () => {
      const schema: RJSFSchema = {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            name: { type: 'string' },
            role: { type: 'string' },
          },
        },
      };

      const dynamicUiSchemaFunction = vi.fn((itemData) => ({
        name: {
          'ui:widget': itemData.role === 'admin' ? 'textarea' : 'text',
        },
      }));

      const uiSchema: UiSchema = {
        items: dynamicUiSchemaFunction,
      };

      const formData = [
        { name: 'John', role: 'admin' },
        { name: 'Jane', role: 'user' },
      ];

      const formContext = { testContext: 'value' };

      createFormComponent({ schema, uiSchema, initialFormData: formData, formContext });

      // Should be called twice (once for each array item)
      expect(dynamicUiSchemaFunction).toHaveBeenCalledTimes(2);

      // Check first call
      expect(dynamicUiSchemaFunction).toHaveBeenNthCalledWith(1, { name: 'John', role: 'admin' }, 0, {
        testContext: 'value',
      });

      // Check second call
      expect(dynamicUiSchemaFunction).toHaveBeenNthCalledWith(2, { name: 'Jane', role: 'user' }, 1, {
        testContext: 'value',
      });
    });

    it('should apply dynamic uiSchema correctly based on item data', () => {
      const schema: RJSFSchema = {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            name: { type: 'string' },
            priority: { type: 'string', enum: ['high', 'normal', 'low'] },
          },
        },
      };

      const uiSchema: UiSchema = {
        items: (itemData: unknown) => {
          if ((itemData as GenericObjectType).priority === 'high') {
            return {
              name: {
                'ui:widget': 'textarea',
                'ui:options': {
                  rows: 5,
                },
              },
              priority: {
                'ui:widget': 'select',
                'ui:classNames': 'priority-high',
              },
            };
          }
          return {
            name: {
              'ui:widget': 'text',
            },
          };
        },
      };

      const formData = [
        { name: 'Critical Task', priority: 'high' },
        { name: 'Regular Task', priority: 'normal' },
      ];

      const { node } = createFormComponent({ schema, uiSchema, initialFormData: formData });

      // First item should have textarea due to high priority
      const firstItemTextarea = node.querySelectorAll('.rjsf-array-item')[0].querySelector('textarea');
      expect(firstItemTextarea).toBeInTheDocument();
      expect(firstItemTextarea).toHaveAttribute('rows', '5');

      // Second item should have text input
      const secondItemInput = node.querySelectorAll('.rjsf-array-item')[1].querySelector('input[type="text"]');
      expect(secondItemInput).toBeInTheDocument();

      // High priority item should have custom className
      const highPrioritySelect = node.querySelector('.priority-high select');
      expect(highPrioritySelect).toBeInTheDocument();
    });

    it('should render the default UI for an item whose dynamic uiSchema function returns null or undefined', () => {
      const schema: RJSFSchema = {
        type: 'array',
        items: { type: 'object', properties: { name: { type: 'string' } } },
      };
      const returns = [null, undefined, { name: { 'ui:widget': 'textarea' } }];
      const uiSchema: UiSchema = { items: (_, index) => returns[index] };
      const formData = [{ name: 'a' }, { name: 'b' }, { name: 'c' }];

      const { node } = createFormComponent({ schema, uiSchema, initialFormData: formData });

      const items = node.querySelectorAll('.rjsf-array-item');
      expect(items[0].querySelector('input[type="text"]')).toHaveValue('a');
      expect(items[1].querySelector('input[type="text"]')).toHaveValue('b');
      expect(items[2].querySelector('textarea')).toHaveValue('c');
    });

    it('should handle errors in dynamic uiSchema function gracefully', () => {
      const schema: RJSFSchema = {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            name: { type: 'string' },
          },
        },
      };

      const consoleErrorStub = vi.spyOn(console, 'error').mockImplementation(noop);

      const uiSchema: UiSchema = {
        items: (_, index) => {
          if (index === 1) {
            throw new Error('Test error');
          }
          return {
            name: {
              'ui:widget': 'textarea',
            },
          };
        },
      };

      const formData = [{ name: 'First' }, { name: 'Second' }, { name: 'Third' }];

      const { node } = createFormComponent({ schema, uiSchema, initialFormData: formData });

      // Should log error for second item
      expect(consoleErrorStub).toHaveBeenLastCalledWith(
        'Error executing dynamic uiSchema.items function for [1]:',
        expect.any(Error),
      );

      // All items should still render (with fallback for errored item)
      const arrayItems = node.querySelectorAll('.rjsf-array-item');
      expect(arrayItems).toHaveLength(3);

      // First and third items should have textareas
      expect(arrayItems[0].querySelector('textarea')).toBeInTheDocument();
      expect(arrayItems[2].querySelector('textarea')).toBeInTheDocument();

      // Second item should fall back to default text input
      expect(arrayItems[1].querySelector('input[type="text"]')).toBeInTheDocument();
      expect(arrayItems[1].querySelector('textarea')).not.toBeInTheDocument();

      consoleErrorStub.mockRestore();
    });

    it('should handle errors in dynamic uiSchema function gracefully for fixed arrays', () => {
      const schema: RJSFSchema = {
        type: 'array',
        items: [{ type: 'string' }, { type: 'string' }],
      };

      const consoleErrorStub = vi.spyOn(console, 'error').mockImplementation(noop);

      const uiSchema: UiSchema = {
        items: (_, index) => {
          if (index === 1) {
            throw new Error('Test error in fixed array');
          }
          return { 'ui:widget': 'textarea' };
        },
      };

      const formData = ['First', 'Second'];
      const { node } = createFormComponent({ schema, uiSchema, initialFormData: formData });

      // Should log error for second item
      expect(consoleErrorStub).toHaveBeenLastCalledWith(
        'Error executing dynamic uiSchema.items function for [1]:',
        expect.any(Error),
      );

      // All items should still render
      const arrayItems = node.querySelectorAll('.rjsf-array-item');
      expect(arrayItems).toHaveLength(2);

      // First item should have textarea
      expect(arrayItems[0].querySelector('textarea')).toBeInTheDocument();

      // Second item should fall back to default text input
      expect(arrayItems[1].querySelector('input[type="text"]')).toBeInTheDocument();
      expect(arrayItems[1].querySelector('textarea')).not.toBeInTheDocument();

      consoleErrorStub.mockRestore();
    });

    it('should handle falsy return values from dynamic uiSchema function', () => {
      const schema: RJSFSchema = {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            name: { type: 'string' },
            visible: { type: 'boolean' },
          },
        },
      };

      const uiSchema: UiSchema<{ name?: string; visible?: boolean }[]> = {
        items: (itemData) => {
          // Return empty uiSchema for items where visible is false
          if (!itemData?.visible) {
            return {};
          }
          return {
            name: {
              'ui:widget': 'textarea',
            },
          };
        },
      };

      const formData = [
        { name: 'Visible Item', visible: true },
        { name: 'Hidden Item', visible: false },
      ];

      const { node } = createFormComponent({ schema, uiSchema, initialFormData: formData });

      // Both items should render
      const arrayItems = node.querySelectorAll('.rjsf-array-item');
      expect(arrayItems).toHaveLength(2);

      // First item should have textarea
      expect(arrayItems[0].querySelector('textarea')).toBeInTheDocument();

      // Second item should have default input (falsy return handled gracefully)
      expect(arrayItems[1].querySelector('input[type="text"]')).toBeInTheDocument();
      expect(arrayItems[1].querySelector('textarea')).not.toBeInTheDocument();
    });

    it('should work with empty arrays', () => {
      const schema: RJSFSchema = {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            name: { type: 'string' },
          },
        },
      };

      const dynamicUiSchemaFunction = vi.fn(() => ({
        name: {
          'ui:widget': 'textarea',
        },
      }));

      const uiSchema: UiSchema = {
        items: dynamicUiSchemaFunction,
      };

      const formData: unknown[] = [];

      const { node } = createFormComponent({ schema, uiSchema, initialFormData: formData });

      // Function should not be called for empty array
      expect(dynamicUiSchemaFunction).toHaveBeenCalledTimes(0);

      // Should still render the add button
      const addButton = node.querySelector('.rjsf-array-item-add');
      expect(addButton).toBeInTheDocument();
    });

    it('should update dynamically when array items are added', async () => {
      const schema: RJSFSchema = {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            name: { type: 'string' },
          },
        },
      };

      let callCount = 0;
      const uiSchema: UiSchema = {
        items: (_, index) => {
          callCount += 1;
          return {
            name: {
              'ui:widget': 'textarea',
              'ui:placeholder': `Item ${index + 1}`,
            },
          };
        },
      };

      const formData = [{ name: 'First' }];

      const { node } = createFormComponent({ schema, uiSchema, initialFormData: formData });

      // Initial render should call function once
      expect(callCount).toEqual(1);

      // Add a new item
      const addButton = node.querySelector('.rjsf-array-item-add');
      await user.click(addButton!);

      // Should now have called function for both items (3 total: 1 initial + 2 for re-render)
      expect(callCount).toBeGreaterThanOrEqual(3);

      // Check placeholders are set correctly
      const textareas = node.querySelectorAll('textarea');
      expect(textareas).toHaveLength(2);
      expect(textareas[0].placeholder).toEqual('Item 1');
      expect(textareas[1].placeholder).toEqual('Item 2');
    });

    it('should work with nested arrays', () => {
      const schema: RJSFSchema = {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            tags: {
              type: 'array',
              items: { type: 'string' },
            },
          },
        },
      };

      const uiSchema: UiSchema = {
        items: (_, index) => ({
          title: {
            'ui:widget': index === 0 ? 'textarea' : 'text',
          },
          tags: {
            items: {
              'ui:widget': 'text',
              'ui:placeholder': 'Tag',
            },
          },
        }),
      };

      const formData = [
        { title: 'First Post', tags: ['react', 'form'] },
        { title: 'Second Post', tags: ['javascript'] },
      ];

      const { node } = createFormComponent({ schema, uiSchema, initialFormData: formData });

      // First item title should be textarea
      const firstItemTitle = node
        .querySelectorAll('.rjsf-array-item')[0]
        .querySelector('.rjsf-field-object .rjsf-field-string:first-of-type textarea');
      expect(firstItemTitle).toBeInTheDocument();

      // Second item title should be text input
      const secondItemTitle = node
        .querySelectorAll('.rjsf-array-item')[1]
        .querySelector('.rjsf-field-object .rjsf-field-string:first-of-type input[type="text"]');
      expect(secondItemTitle).toBeInTheDocument();

      // Verify that tag inputs exist
      const tagInputs = node.querySelectorAll('.rjsf-field-array .rjsf-field-array input[type="text"]');
      expect(tagInputs.length).toBeGreaterThanOrEqual(3); // 2 tags in first item + 1 tag in second item
    });

    describe("locks an item's buttons with the item (#2504)", () => {
      const schema: RJSFSchema = {
        type: 'array',
        items: { type: 'object', properties: { locked: { type: 'boolean' }, name: { type: 'string' } } },
      };
      const formData = [{ locked: true, name: 'a' }, { name: 'b' }, { name: 'c' }];
      const itemButtons = (node: Element, index: number) => {
        const item = node.querySelectorAll('.rjsf-array-item')[index];
        return Array.from(
          item.querySelectorAll('.rjsf-array-item-move-down, .rjsf-array-item-copy, .rjsf-array-item-remove'),
        );
      };

      it.each(['ui:disabled', 'ui:readonly'])(
        'disables the move, copy and remove buttons of an item its uiSchema gives %s',
        (key) => {
          const { node } = createFormComponent({
            schema,
            uiSchema: {
              items: (_item: unknown, index: number) => (index === 0 ? { [key]: true } : {}),
              'ui:options': { copyable: true },
            },
            initialFormData: formData,
          });

          const locked = itemButtons(node, 0);
          expect(locked).toHaveLength(3);
          locked.forEach((button) => expect(button).toBeDisabled());
          const unlocked = itemButtons(node, 1);
          expect(unlocked).toHaveLength(3);
          unlocked.forEach((button) => expect(button).toBeEnabled());
        },
      );

      it("locks an item's buttons once a schema readOnly that if/then sets from its data applies", async () => {
        const conditional: RJSFSchema = {
          type: 'array',
          items: {
            type: 'object',
            properties: { locked: { type: 'boolean', title: 'Locked' }, name: { type: 'string' } },
            if: { properties: { locked: { const: true } }, required: ['locked'] },
            then: { readOnly: true },
          },
        };
        const { node } = createFormComponent({ schema: conditional, initialFormData: [{ name: 'a' }, { name: 'b' }] });
        const remove = () => node.querySelectorAll('.rjsf-array-item')[0].querySelector('.rjsf-array-item-remove');
        expect(remove()).toBeEnabled();

        await user.click(screen.getAllByLabelText('Locked')[0]);

        expect(remove()).toBeDisabled();
      });

      const rowSchema: RJSFSchema = {
        type: 'array',
        items: { $ref: '#/$defs/row' },
        $defs: { row: { type: 'object', properties: { name: { type: 'string' } } } },
      };
      const rowData = [{ name: 'a' }, { name: 'b' }, { name: 'c' }];
      const expectEveryItemButtonDisabled = (node: Element) => {
        const buttons = [0, 1, 2].flatMap((index) => itemButtons(node, index));
        expect(buttons).toHaveLength(9);
        buttons.forEach((button) => expect(button).toBeDisabled());
        // The first and last items' outer moves are disabled either way, so only the middle item's show the lock
        const moves = node
          .querySelectorAll('.rjsf-array-item')[1]
          .querySelectorAll('.rjsf-array-item-move-up, .rjsf-array-item-move-down');
        expect(moves).toHaveLength(2);
        moves.forEach((button) => expect(button).toBeDisabled());
      };

      it.each<[string, UiSchema]>([
        ['a static items uiSchema', { items: { 'ui:disabled': true } }],
        ['a ui:definitions entry for the items $ref', { 'ui:definitions': { '#/$defs/row': { 'ui:disabled': true } } }],
      ])("locks every item's inputs and buttons alike through %s", (_, uiSchema) => {
        const { node } = createFormComponent({
          schema: rowSchema,
          uiSchema: { ...uiSchema, 'ui:options': { copyable: true } },
          initialFormData: rowData,
        });

        const inputs = node.querySelectorAll('.rjsf-array-item input');
        expect(inputs).toHaveLength(3);
        inputs.forEach((input) => expect(input).toBeDisabled());
        expectEveryItemButtonDisabled(node);
      });

      it("locks every item's inputs and buttons alike through a ui:definitions entry's ui:readonly", () => {
        const { node } = createFormComponent({
          schema: rowSchema,
          uiSchema: { 'ui:definitions': { '#/$defs/row': { 'ui:readonly': true } }, 'ui:options': { copyable: true } },
          initialFormData: rowData,
        });

        const inputs = node.querySelectorAll('.rjsf-array-item input');
        expect(inputs).toHaveLength(3);
        inputs.forEach((input) => expect(input).toHaveAttribute('readonly'));
        expectEveryItemButtonDisabled(node);
      });

      it('tells the item template about a ui:description from a ui:definitions entry for the items $ref', () => {
        const hasDescriptions: (boolean | undefined)[] = [];
        const RecordingItemTemplate = (props: ArrayFieldItemTemplateProps) => {
          hasDescriptions.push(props.hasDescription);
          return <div>{props.children}</div>;
        };

        createFormComponent({
          schema: rowSchema,
          uiSchema: { 'ui:definitions': { '#/$defs/row': { 'ui:description': 'x' } } },
          templates: { ArrayFieldItemTemplate: RecordingItemTemplate },
          initialFormData: rowData,
        });

        expect(hasDescriptions).toContain(true);
        expect(hasDescriptions).not.toContain(false);
      });

      it("keeps an item's inputs and buttons enabled alike for ui:readonly: false over the item schema's readOnly", () => {
        const { node } = createFormComponent({
          schema: { ...rowSchema, items: { $ref: '#/$defs/row', readOnly: true } },
          uiSchema: { items: { 'ui:readonly': false }, 'ui:options': { copyable: true } },
          initialFormData: rowData,
        });

        const inputs = node.querySelectorAll('.rjsf-array-item input');
        expect(inputs).toHaveLength(3);
        inputs.forEach((input) => {
          expect(input).toBeEnabled();
          expect(input).not.toHaveAttribute('readonly');
        });
        const buttons = itemButtons(node, 0);
        expect(buttons).toHaveLength(3);
        buttons.forEach((button) => expect(button).toBeEnabled());
      });

      it("keeps a deprecated item's buttons enabled under deprecatedHandling 'disable', so it can still be removed", async () => {
        const { node, onChange } = createFormComponent({
          schema: { type: 'array', items: { type: 'string', deprecated: true } },
          uiSchema: { 'ui:globalOptions': { deprecatedHandling: 'disable' }, 'ui:options': { copyable: true } },
          initialFormData: ['a', 'b'],
        });

        const inputs = node.querySelectorAll('.rjsf-array-item input');
        expect(inputs).toHaveLength(2);
        inputs.forEach((input) => expect(input).toBeDisabled());
        const buttons = itemButtons(node, 0);
        expect(buttons).toHaveLength(3);
        buttons.forEach((button) => expect(button).toBeEnabled());

        await user.click(buttons[2]);

        expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ formData: ['b'] }), 'root');
      });

      it.each(['ui:disabled', 'ui:readonly'])(
        'keeps the buttons of an item whose own %s is false locked under a locked array',
        (key) => {
          const { node } = createFormComponent({
            schema: rowSchema,
            uiSchema: { [key]: true, items: { [key]: false }, 'ui:options': { copyable: true } },
            initialFormData: rowData.slice(0, 2),
          });

          const inputs = node.querySelectorAll('.rjsf-array-item input');
          expect(inputs).toHaveLength(2);
          inputs.forEach((input) => {
            expect(input).toBeEnabled();
            expect(input).not.toHaveAttribute('readonly');
          });
          const buttons = itemButtons(node, 0);
          expect(buttons).toHaveLength(3);
          buttons.forEach((button) => expect(button).toBeDisabled());
        },
      );

      it("hands the item's lock to ArrayFieldItemTemplate as its disabled and readonly", () => {
        const ItemTemplate = ({ disabled, readonly, children }: ArrayFieldItemTemplateProps) => (
          <div className='item' data-disabled={disabled} data-readonly={readonly}>
            {children}
          </div>
        );
        const itemLocks: UiSchema[] = [{ 'ui:disabled': true }, { 'ui:readonly': true }];
        const { node } = createFormComponent({
          schema,
          uiSchema: { items: (_item: unknown, index: number) => itemLocks[index] ?? {} },
          initialFormData: formData,
          templates: { ArrayFieldItemTemplate: ItemTemplate },
        });

        const locks = Array.from(node.querySelectorAll('.item'), (item) => [
          item.getAttribute('data-disabled'),
          item.getAttribute('data-readonly'),
        ]);
        expect(locks).toEqual([
          ['true', 'false'],
          ['false', 'true'],
          ['false', 'false'],
        ]);
      });

      it.each(['ui:disabled', 'ui:readonly'])(
        "hands a locked array's lock to ArrayFieldItemTemplate, as to its buttons, under an item's own %s: false",
        (key) => {
          const prop = key === 'ui:disabled' ? 'disabled' : 'readonly';
          const ItemTemplate = (props: ArrayFieldItemTemplateProps) => (
            <div className='item' data-lock={props[prop]} data-buttons-lock={props.buttonsProps[prop]}>
              {props.children}
            </div>
          );
          const { node } = createFormComponent({
            schema: rowSchema,
            uiSchema: { [key]: true, items: { [key]: false } },
            initialFormData: rowData.slice(0, 2),
            templates: { ArrayFieldItemTemplate: ItemTemplate },
          });

          const locks = Array.from(node.querySelectorAll('.item'), (item) => [
            item.getAttribute('data-lock'),
            item.getAttribute('data-buttons-lock'),
          ]);
          expect(locks).toEqual([
            ['true', 'true'],
            ['true', 'true'],
          ]);
        },
      );
    });
  });

  describe('Array of object items with optional number field', () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        arrayList: {
          type: 'array',
          title: 'A list with a minimal number of items',
          items: {
            type: 'object',
            properties: {
              name: { type: 'string', default: 'Default name' },
              age: { type: 'number' },
            },
          },
        },
      },
    };

    it('should not save null when clearing an optional number field and submitting', async () => {
      const { node, onSubmit } = createFormComponent({
        schema,
        initialFormData: { arrayList: [{ name: 'John', age: 25 }] },
      });

      const ageInput = node.querySelector<HTMLInputElement>('#root_arrayList_0_age')!;
      await user.clear(ageInput);
      await submitForm(node, user);

      expectToHaveBeenCalledWithFormData(onSubmit, { arrayList: [{ name: 'John' }] }, true);
    });
  });

  describe('Replacing the formData from outside the field', () => {
    const schema: RJSFSchema = { type: 'array', items: { type: 'string' } };
    const templates = {
      ArrayFieldTemplate: ExposedArrayKeyTemplate,
      ArrayFieldItemTemplate: ExposedArrayKeyItemTemplate,
    };

    it('should keep the row keys and render the new items when the length is unchanged', () => {
      const ref = createFormRef<string[]>();
      const { node } = createFormComponent({ ref, schema, initialFormData: ['foo', 'bar'], templates });
      const startKeys = rowKeys(node);
      expect(startKeys).toHaveLength(2);

      act(() => handleOf(ref).setFieldValue('', ['baz', 'qux']));

      expect(rowKeys(node)).toEqual(startKeys);
      expect(node.querySelector<HTMLInputElement>('#root_0')).toHaveValue('baz');
      expect(node.querySelector<HTMLInputElement>('#root_1')).toHaveValue('qux');
    });

    it('should regenerate every row key when the length changes', () => {
      const ref = createFormRef<string[]>();
      const { node } = createFormComponent({ ref, schema, initialFormData: ['foo', 'bar'], templates });
      const startKeys = rowKeys(node);

      act(() => handleOf(ref).setFieldValue('', ['foo']));

      const endKeys = rowKeys(node);
      expect(endKeys).toHaveLength(1);
      expect(endKeys[0]).not.toEqual(startKeys[0]);
    });

    it('should regenerate every row key when the replacement is longer', () => {
      const ref = createFormRef<string[]>();
      const { node } = createFormComponent({ ref, schema, initialFormData: ['foo'], templates });
      const startKeys = rowKeys(node);

      act(() => handleOf(ref).setFieldValue('', ['foo', 'bar']));

      const endKeys = rowKeys(node);
      expect(endKeys).toHaveLength(2);
      expect(endKeys).not.toContain(startKeys[0]);
    });

    it('should render a row for every slot of an array a write past its end left holes in, and add to it', async () => {
      const ref = createFormRef<(string | undefined)[]>();
      const { node } = createFormComponent({ schema, initialFormData: ['foo'], ref });

      act(() => handleOf(ref).setFieldValue([3], 'bar'));

      expect(node.querySelectorAll('input[type=text]')).toHaveLength(4);

      await user.click(elementOf(node, '.rjsf-array-item-add'));

      expect(handleOf(ref).getFormData()).toHaveLength(5);
      expect(node.querySelectorAll('input[type=text]')).toHaveLength(5);
    });
  });
  describe('Several edits in one event', () => {
    const schema: RJSFSchema = { type: 'array', items: { type: 'string' } };
    function AddThreeTemplate(props: ArrayFieldTemplateProps) {
      return (
        <div className='array'>
          {props.items}
          <button
            type='button'
            className='add-three'
            onClick={(event) => {
              props.onAddClick(event);
              props.onAddClick(event);
              props.onAddClick(event);
            }}
          >
            Add three
          </button>
        </div>
      );
    }
    function AddTwoTemplate(props: ArrayFieldTemplateProps) {
      return (
        <div className='array'>
          {props.items}
          <button
            type='button'
            onClick={(event) => {
              props.onAddClick(event);
              props.onAddClick(event);
            }}
          >
            Add two
          </button>
        </div>
      );
    }
    function RemoveThenMoveUpItemTemplate(props: ArrayFieldItemTemplateProps) {
      const { onRemoveItem, onMoveUpItem } = props.buttonsProps;
      return (
        <div className='rjsf-array-item'>
          {props.children}
          <button
            type='button'
            className='remove-then-move-up'
            onClick={(event) => {
              onRemoveItem(event);
              onMoveUpItem(event);
            }}
          >
            Remove, then move up
          </button>
        </div>
      );
    }

    it('should apply every add when one click adds several items', async () => {
      const { node, onChange, getFormData } = createFormComponent({
        schema,
        initialFormData: ['a', 'b'],
        templates: { ArrayFieldTemplate: AddThreeTemplate, ArrayFieldItemTemplate: ExposedArrayKeyItemTemplate },
      });

      await user.click(screen.getByRole('button', { name: 'Add three' }));

      // Each add reads the current model data through private event access, so none of them is lost
      expectToHaveBeenCalledWithFormData(onChange, ['a', 'b', undefined, undefined, undefined], 'root');
      expect(getFormData()).toEqual(['a', 'b', undefined, undefined, undefined]);
      expect(new Set(rowKeys(node)).size).toBe(5);
    });

    it('should report each chained edit with the errors of its own data', async () => {
      const { onChange } = createFormComponent({
        schema: { type: 'array', items: { type: 'string', default: 'x' }, minItems: 3 },
        initialFormData: ['a'],
        liveValidate: 'onChange',
        templates: { ArrayFieldTemplate: AddTwoTemplate },
      });
      onChange.mockClear();

      await user.click(screen.getByRole('button', { name: 'Add two' }));

      // Live validation runs per edit, so no event carries errors that describe a different value
      const events = onChange.mock.calls.map(([event]: IChangeEvent[]) => event);
      expect(events.map((event) => event.formData)).toEqual([
        ['a', 'x'],
        ['a', 'x', 'x'],
      ]);
      expect(events[0].errors.map(({ name }) => name)).toEqual(['minItems']);
      expect(events[1].errors).toEqual([]);
    });

    it.each([
      { adds: 'two', template: AddTwoTemplate, expected: ['a', undefined, undefined] },
      { adds: 'three', template: AddThreeTemplate, expected: ['a', undefined, undefined, undefined] },
    ])(
      'should chain $adds adds in one click under a custom parent that flushes a render first',
      async ({ adds, template, expected }) => {
        // The custom parent commits its own state synchronously before passing each change on, so the array field
        // commits between the adds, and from the second add on the form does too
        function FlushingField(props: FieldProps<string[]>) {
          const [, setChanges] = useState(0);
          const { ArrayField: InnerArrayField } = props.registry.fields;
          return (
            <InnerArrayField
              {...props}
              onChange={(value, fieldPath, errorSchema, id) => {
                flushSync(() => setChanges((changes) => changes + 1));
                props.onChange(value, fieldPath, errorSchema, id);
              }}
            />
          );
        }
        const { getFormData } = createFormComponent({
          schema,
          initialFormData: ['a'],
          uiSchema: { 'ui:field': FlushingField },
          templates: { ArrayFieldTemplate: template },
        });

        await user.click(screen.getByRole('button', { name: `Add ${adds}` }));

        expect(getFormData()).toEqual(expected);
      },
    );

    it('should drop an add a custom parent refused from the rows a later event starts from', async () => {
      // A custom field that keeps the array to one item, refusing an add without the form committing anything
      function OneItemField(props: FieldProps<string[]>) {
        const { ArrayField: InnerArrayField } = props.registry.fields;
        return (
          <InnerArrayField
            {...props}
            onChange={(value, fieldPath, errorSchema, id) => {
              if (!Array.isArray(value) || value.length <= 1) {
                props.onChange(value, fieldPath, errorSchema, id);
              }
            }}
          />
        );
      }
      const { node, onChange } = createFormComponent({
        schema,
        initialFormData: ['a'],
        uiSchema: { 'ui:field': OneItemField },
      });

      await user.click(screen.getByRole('button', { name: 'Add Item' }));
      await user.click(node.querySelectorAll('.rjsf-array-item-remove')[0]);

      // The removal starts from the rendered ['a'], not from the refused ['a', undefined]
      expectToHaveBeenCalledWithFormData(onChange, [], 'root');
    });

    describe('should not hand a row to another item when the form keeps other data than the change sent', () => {
      /** Shows its item, and which instance of the widget shows it: the state a row holds, as focus or a draft would be */
      function InstanceWidget({ id, value }: WidgetProps) {
        return <input id={id} data-instance={useId()} value={toInputValue(value)} readOnly />;
      }
      /** Each item shown, with the instance that shows it */
      const shown = (node: Element) =>
        Array.from(node.querySelectorAll<HTMLInputElement>('input[data-instance]'), (row) => [
          row.value,
          row.dataset.instance,
        ]);
      /** Whether every row that shows an item after an edit was either made for it or showed that same item before */
      const keepsItsItem = (before: (string | undefined)[][], after: (string | undefined)[][]) => {
        const itemOf = new Map(before.map(([item, instance]) => [instance, item]));
        return after.every(([item, instance]) => !itemOf.has(instance) || itemOf.get(instance) === item);
      };

      it('when the defaults put an item back after a remove', async () => {
        const { node, getFormData } = createFormComponent({
          schema: { type: 'array', minItems: 2, items: { type: 'string', default: 'new' } },
          uiSchema: { items: { 'ui:widget': InstanceWidget } },
          initialFormData: ['a', 'b'],
          defaultFormStateBehavior: { arrayMinItems: { populate: 'all', mergeExtraDefaults: true } },
        });
        const before = shown(node);

        await user.click(node.querySelectorAll('.rjsf-array-item-remove')[0]);

        expect(getFormData()).toEqual(['b', 'new']);
        expect(keepsItsItem(before, shown(node))).toBe(true);
      });

      it('when the defaults put an item back after a remove that transformChange rewrites', async () => {
        const { node, getFormData } = createFormComponent({
          schema: {
            type: 'object',
            properties: {
              count: { type: 'number' },
              list: { type: 'array', minItems: 2, items: { type: 'string', default: 'new' } },
            },
          },
          uiSchema: { list: { items: { 'ui:widget': InstanceWidget } } },
          initialFormData: { list: ['a', 'b'] },
          defaultFormStateBehavior: { arrayMinItems: { populate: 'all', mergeExtraDefaults: true } },
          // Rewrites every edit, beside the list, so the remove comes back rewritten rather than taken
          transformChange: (next: unknown) =>
            isPlainObject(next) ? { ...next, count: (typeof next.count === 'number' ? next.count : 0) + 1 } : next,
        });
        const before = shown(node);

        await user.click(node.querySelectorAll('.rjsf-array-item-remove')[0]);

        expect(getFormData()).toEqual({ count: 1, list: ['b', 'new'] });
        expect(keepsItsItem(before, shown(node))).toBe(true);
      });

      it('when a custom parent keeps each change for later and one click makes two', async () => {
        const held: unknown[] = [];
        // A custom field that keeps each change for later instead of passing it on, as a debounced onChange does
        function HoldingField(props: FieldProps<string[]>) {
          const { ArrayField: InnerArrayField } = props.registry.fields;
          return <InnerArrayField {...props} onChange={(value) => held.push(value)} />;
        }
        const { node, getFormData } = createFormComponent({
          schema: { type: 'array', items: { type: 'string' } },
          uiSchema: { 'ui:field': HoldingField, items: { 'ui:widget': InstanceWidget } },
          initialFormData: ['a', 'b', 'c'],
          templates: { ArrayFieldItemTemplate: RemoveThenMoveUpItemTemplate },
        });
        const before = shown(node);

        await user.click(node.querySelectorAll('.remove-then-move-up')[1]);

        expect(held).toHaveLength(2);
        expect(getFormData()).toEqual(['a', 'b', 'c']);
        expect(keepsItsItem(before, shown(node))).toBe(true);
      });

      it('when onChange sets a reorder back', async () => {
        const ref = createFormRef<string[]>();
        let previous: string[] | undefined = ['a', 'b'];
        const { node, getFormData } = createFormComponent({
          ref,
          schema: { type: 'array', items: { type: 'string' } },
          uiSchema: { items: { 'ui:widget': InstanceWidget } },
          initialFormData: ['a', 'b'],
          onChange: ({ formData }: IChangeEvent) => {
            if (Array.isArray(formData) && formData[0] === 'b') {
              handleOf(ref).setFieldValue('', previous);
            }
          },
        });
        const before = shown(node);

        await user.click(node.querySelectorAll('.rjsf-array-item-move-down')[0]);

        expect(getFormData()).toEqual(['a', 'b']);
        expect(keepsItsItem(before, shown(node))).toBe(true);
        previous = undefined;
      });
    });

    it('should keep the row of an item the form only derived, as a live omit does, across an add', async () => {
      const { node, getFormData } = createFormComponent({
        schema: { type: 'array', items: { type: 'object', properties: { a: { type: 'string' } } } },
        // The first edit omits the seed's extra data, which leaves the item it sat in the same item
        initialFormData: [{ a: 'x', extra: 1 }, { a: 'y' }],
        omitExtraData: true,
        liveOmit: 'onChange',
      });
      const first = input(node, 'root_0_a');
      const second = input(node, 'root_1_a');

      await user.click(screen.getByRole('button', { name: 'Add Item' }));

      expect(getFormData()).toEqual([{ a: 'x' }, { a: 'y' }, {}]);
      expect(input(node, 'root_0_a')).toBe(first);
      expect(input(node, 'root_1_a')).toBe(second);
    });

    it('should drop a remove a custom parent refused from the rows a later event keys its items by', async () => {
      // A custom field that refuses every remove without the form committing anything
      function NoRemoveField(props: FieldProps<string[]>) {
        const { ArrayField: InnerArrayField } = props.registry.fields;
        return (
          <InnerArrayField
            {...props}
            onChange={(value, fieldPath, errorSchema, id) => {
              if (!Array.isArray(value) || !Array.isArray(props.formData) || value.length >= props.formData.length) {
                props.onChange(value, fieldPath, errorSchema, id);
              }
            }}
          />
        );
      }
      const { node } = createFormComponent({
        schema,
        initialFormData: ['a', 'b', 'c'],
        uiSchema: { 'ui:field': NoRemoveField },
      });
      const third = input(node, 'root_2');

      await user.click(node.querySelectorAll('.rjsf-array-item-remove')[1]);
      await user.click(node.querySelectorAll('.rjsf-array-item-move-down')[0]);

      expect([0, 1, 2].map((index) => input(node, `root_${index}`).value)).toEqual(['b', 'a', 'c']);
      // The row of the item the refused remove would have dropped still shows that item
      expect(input(node, 'root_2')).toBe(third);
    });

    it('should drop an add a custom parent threw on from the rows a later event starts from', async () => {
      let isBroken = true;
      // A custom field whose handler throws before it has passed the first add on
      function ThrowingOnceField(props: FieldProps<string[]>) {
        const { ArrayField: InnerArrayField } = props.registry.fields;
        return (
          <InnerArrayField
            {...props}
            onChange={(value, fieldPath, errorSchema, id) => {
              if (isBroken) {
                isBroken = false;
                throw new Error('boom');
              }
              props.onChange(value, fieldPath, errorSchema, id);
            }}
          />
        );
      }
      const { getFormData } = createFormComponent({
        schema,
        initialFormData: ['a'],
        uiSchema: { 'ui:field': ThrowingOnceField },
      });

      const reported = await reportedBy(() => user.click(screen.getByRole('button', { name: 'Add Item' })));
      await user.click(screen.getByRole('button', { name: 'Add Item' }));

      expect(reported).toHaveLength(1);
      // The second add starts from the rendered ['a'], not from the ['a', undefined] that went nowhere
      expect(getFormData()).toEqual(['a', undefined]);
    });

    it('should make an add as a commit cleans up and one as it sets up, each from the form’s data, under a custom parent that keeps both to itself', () => {
      const reported: unknown[] = [];
      function RefusingField(props: FieldProps<string[]>) {
        const { ArrayField: InnerArrayField } = props.registry.fields;
        return <InnerArrayField {...props} onChange={(value) => reported.push(value)} />;
      }
      let onAddClick: ArrayFieldTemplateProps['onAddClick'] | undefined;
      function RetainingTemplate(props: ArrayFieldTemplateProps) {
        useEffect(() => {
          onAddClick = props.onAddClick;
        }, [props.onAddClick]);
        return <div className='array'>{props.items}</div>;
      }
      let isArmed = false;
      // Adds a row from the cleanup and from the setup of the layout Effect of one commit. React runs the cleanup
      // before it hands that commit to the form and the setup after, and no render comes between the two. The Effect
      // has no dependencies, so every commit that renders the widget, which a change of its value does, runs both
      function AddsAroundTheCommit() {
        useLayoutEffect(() => {
          if (isArmed) {
            isArmed = false;
            onAddClick?.();
          }
          return () => {
            if (isArmed) {
              onAddClick?.();
            }
          };
        });
        return null;
      }
      const ref = createFormRef();
      createFormComponent({
        schema: { type: 'object', properties: { list: schema, other: { type: 'string' } } },
        initialFormData: { list: ['a'], other: 'b' },
        uiSchema: { list: { 'ui:field': RefusingField }, other: { 'ui:widget': AddsAroundTheCommit } },
        templates: { ArrayFieldTemplate: RetainingTemplate },
        ref,
      });

      isArmed = true;
      // A commit the form's own store asks for, so it is the latest render when the cleanup adds
      act(() => handleOf(ref).setFieldValue('other', 'c'));

      // Each add starts from the form's data, which the custom parent kept the first one from
      expect(reported).toEqual([
        ['a', undefined],
        ['a', undefined],
      ]);
    });

    it('should start a later event from the rows an earlier removal left when the parent stores nothing back', async () => {
      const log = createParentLog<string[]>();
      const { container } = render(
        <ListeningParent<string[]>
          schema={{ type: 'array', items: { type: 'string', minLength: 2 } }}
          initialValue={['aa', 'bb', 'c']}
          log={log}
          onError={noop}
        />,
      );
      await submitForm(container, user);

      await user.click(container.querySelectorAll('.rjsf-array-item-remove')[0]);
      await user.click(container.querySelectorAll('.rjsf-array-item-remove')[0]);

      // The form owns the first removal, so the second one starts from the rows it left, and the error on 'c' moves
      // up with the item each time
      expect(log.reported).toEqual([['bb', 'c'], ['c']]);
      const error = { __errors: ['must NOT have fewer than 2 characters'] };
      expect(log.events.map((event) => event.errorSchema)).toEqual([{ 1: error }, { 0: error }]);
    });

    it('should key the rows of a stored edit from the rendered rows after one the parent did not store', async () => {
      let refuse = true;
      function RefuseOnceParent() {
        const [data, setData] = useState(['a', 'b', 'c']);
        return (
          <Form
            schema={schema}
            validator={validator}
            formData={data}
            templates={{ ArrayFieldItemTemplate: ExposedArrayKeyItemTemplate }}
            onChange={(event) => {
              if (refuse) {
                refuse = false;
                return;
              }
              setData(event.formData);
            }}
          />
        );
      }
      const { container } = render(<RefuseOnceParent />);

      await user.click(container.querySelectorAll('.rjsf-array-item-remove')[0]);
      const afterRefusal = rowKeys(container);
      await user.click(container.querySelectorAll('.rjsf-array-item-remove')[1]);

      // The form owns the removal the parent did not store, so the one it stores removes from the rows that left
      expect(afterRefusal).toHaveLength(2);
      expect(rowKeys(container)).toEqual(afterRefusal.slice(0, 1));
    });

    it.each([
      { depth: 'root', path: [0], schema, initialFormData: ['a', 'b'], expected: ['x', 'b', undefined] },
      {
        depth: 'nested',
        path: ['list', 0, 0],
        schema: { type: 'object', properties: { list: { type: 'array', items: schema } } } satisfies RJSFSchema,
        initialFormData: { list: [['a', 'b']] },
        expected: { list: [['x', 'b', undefined]] },
      },
      {
        depth: 'oneOf option',
        path: [0],
        schema: { oneOf: [schema, { type: 'string' }] } satisfies RJSFSchema,
        initialFormData: ['a', 'b'],
        expected: ['x', 'b', undefined],
      },
    ])(
      'should build a $depth array edit on a value set earlier in the same event',
      async ({ path, schema: formSchema, initialFormData, expected }) => {
        const formRef = createFormRef();
        function SetThenAddTemplate(props: ArrayFieldTemplateProps) {
          return (
            <div className='array'>
              {props.items}
              <button
                type='button'
                onClick={(event) => {
                  handleOf(formRef).setFieldValue(path, 'x');
                  props.onAddClick(event);
                }}
              >
                Set, then add
              </button>
            </div>
          );
        }
        const { getFormData } = createFormComponent({
          ref: formRef,
          schema: formSchema,
          initialFormData,
          templates: { ArrayFieldTemplate: SetThenAddTemplate },
        });

        // A nested array's button comes before the one of the array holding it
        await user.click(screen.getAllByRole('button', { name: 'Set, then add' })[0]);

        expect(getFormData()).toEqual(expected);
      },
    );

    describe('should move an item from a direct call only where its button could', () => {
      function UnguardedMoveItemTemplate(props: ArrayFieldItemTemplateProps) {
        const { onMoveUpItem, onMoveDownItem } = props.buttonsProps;
        return (
          <div className='rjsf-array-item'>
            {props.children}
            <button type='button' onClick={onMoveUpItem}>
              {`Move ${props.index} up`}
            </button>
            <button type='button' onClick={onMoveDownItem}>
              {`Move ${props.index} down`}
            </button>
          </div>
        );
      }

      it.each([
        { button: 'Move 0 up', caseName: 'above the first item' },
        { button: 'Move 2 down', caseName: 'below the last item' },
      ])('$caseName', async ({ button }) => {
        const { onChange, getFormData } = createFormComponent({
          schema: { type: 'array', items: { type: 'string' } },
          initialFormData: ['a', 'b', 'c'],
          templates: { ArrayFieldItemTemplate: UnguardedMoveItemTemplate },
        });
        onChange.mockClear();

        await user.click(screen.getByRole('button', { name: button }));

        expect(getFormData()).toEqual(['a', 'b', 'c']);
        expect(onChange).not.toHaveBeenCalled();
        expect(screen.getByRole('button', { name: button })).toHaveFocus();
      });

      it.each([
        { button: 'Move 1 up', caseName: 'a fixed tuple item up' },
        { button: 'Move 2 up', caseName: 'the first additional item into the tuple' },
        { button: 'Move 0 down', caseName: 'a fixed tuple item down' },
      ])('$caseName', async ({ button }) => {
        const { getFormData } = createFormComponent({
          schema: {
            type: 'array',
            items: [{ type: 'string' }, { type: 'string' }],
            additionalItems: { type: 'string' },
          },
          initialFormData: ['a', 'b', 'c', 'd'],
          templates: { ArrayFieldItemTemplate: UnguardedMoveItemTemplate },
        });

        await user.click(screen.getByRole('button', { name: button }));

        expect(getFormData()).toEqual(['a', 'b', 'c', 'd']);
      });

      it.each([
        { button: 'Move 1 up', expected: ['b', 'a', 'c'] },
        { button: 'Move 1 down', expected: ['a', 'c', 'b'] },
      ])('$button where the button can', async ({ button, expected }) => {
        const { getFormData } = createFormComponent({
          schema: { type: 'array', items: { type: 'string' } },
          initialFormData: ['a', 'b', 'c'],
          templates: { ArrayFieldItemTemplate: UnguardedMoveItemTemplate },
        });

        await user.click(screen.getByRole('button', { name: button }));

        expect(getFormData()).toEqual(expected);
      });

      it('below the last item once an add in the same handler gives it one', async () => {
        function AddThenMoveDownItemTemplate(props: ArrayFieldItemTemplateProps) {
          const { onAddItem, onMoveDownItem } = props.buttonsProps;
          return (
            <div className='rjsf-array-item'>
              {props.children}
              <button
                type='button'
                onClick={() => {
                  onAddItem();
                  onMoveDownItem();
                }}
              >
                {`Add after ${props.index}, then move it down`}
              </button>
            </div>
          );
        }
        const { getFormData } = createFormComponent({
          schema: { type: 'array', items: { type: 'string', default: 'new' } },
          initialFormData: ['a', 'b'],
          templates: { ArrayFieldItemTemplate: AddThenMoveDownItemTemplate },
        });

        await user.click(screen.getByRole('button', { name: 'Add after 1, then move it down' }));

        expect(getFormData()).toEqual(['a', 'new', 'b']);
      });

      it.each([
        { caseName: 'ui:orderable: false', uiOptions: { 'ui:orderable': false } },
        { caseName: 'a read-only array', uiOptions: { 'ui:readonly': true } },
        { caseName: 'a disabled array', uiOptions: { 'ui:disabled': true } },
      ])('not under $caseName', async ({ uiOptions }) => {
        const { onChange, getFormData } = createFormComponent({
          schema: { type: 'array', items: { type: 'string' } },
          uiSchema: uiOptions,
          initialFormData: ['a', 'b', 'c'],
          templates: { ArrayFieldItemTemplate: UnguardedMoveItemTemplate },
        });
        onChange.mockClear();

        await user.click(screen.getByRole('button', { name: 'Move 1 up' }));
        await user.click(screen.getByRole('button', { name: 'Move 1 down' }));

        expect(getFormData()).toEqual(['a', 'b', 'c']);
        expect(onChange).not.toHaveBeenCalled();
      });
    });

    describe('should act on an item from a direct call only where its button could', () => {
      function DirectCallItemTemplate(props: ArrayFieldItemTemplateProps) {
        const { onAddItem, onCopyItem, onRemoveItem } = props.buttonsProps;
        return (
          <div className='rjsf-array-item'>
            {props.children}
            <button type='button' onClick={() => onAddItem()}>{`Add after ${props.index}`}</button>
            <button type='button' onClick={() => onCopyItem()}>{`Copy ${props.index}`}</button>
            <button type='button' onClick={() => onRemoveItem()}>{`Remove ${props.index}`}</button>
          </div>
        );
      }

      // A `submit` button, so a test also sees a refused press keep the form from submitting
      function AppendTemplate({ items, onAddClick }: ArrayFieldTemplateProps) {
        return (
          <div>
            {items}
            <button type='submit' onClick={onAddClick}>
              Append
            </button>
          </div>
        );
      }

      it.each([
        { button: 'Add after 0', caseName: 'adding under a disabled array', uiOptions: { 'ui:disabled': true } },
        { button: 'Add after 0', caseName: 'adding under a read-only array', uiOptions: { 'ui:readonly': true } },
        { button: 'Add after 0', caseName: 'adding under ui:addable: false', uiOptions: { 'ui:addable': false } },
        { button: 'Copy 0', caseName: 'copying under a disabled array', uiOptions: { 'ui:disabled': true } },
        { button: 'Copy 0', caseName: 'copying where the button hides', uiOptions: {} },
        { button: 'Remove 0', caseName: 'removing under a read-only array', uiOptions: { 'ui:readonly': true } },
        { button: 'Remove 0', caseName: 'removing under ui:removable: false', uiOptions: { 'ui:removable': false } },
      ])('not $caseName', async ({ button, uiOptions }) => {
        const { onChange, getFormData } = createFormComponent({
          schema: { type: 'array', items: { type: 'string' } },
          uiSchema: uiOptions,
          initialFormData: ['a', 'b'],
          templates: { ArrayFieldItemTemplate: DirectCallItemTemplate },
        });
        onChange.mockClear();

        await user.click(screen.getByRole('button', { name: button }));

        expect(getFormData()).toEqual(['a', 'b']);
        expect(onChange).not.toHaveBeenCalled();
      });

      it.each([
        { button: 'Add after 0', expected: ['a', undefined, 'b'] },
        { button: 'Copy 0', expected: ['a', 'a', 'b'] },
        { button: 'Remove 0', expected: ['b'] },
      ])('$button where the button can', async ({ button, expected }) => {
        const { getFormData } = createFormComponent({
          schema: { type: 'array', items: { type: 'string' } },
          uiSchema: { 'ui:copyable': true },
          initialFormData: ['a', 'b'],
          templates: { ArrayFieldItemTemplate: DirectCallItemTemplate },
        });

        await user.click(screen.getByRole('button', { name: button }));

        expect(getFormData()).toEqual(expected);
      });

      it('follows the item own lock for copy and remove, but not for add', async () => {
        const { getFormData } = createFormComponent({
          schema: { type: 'array', items: { type: 'string', default: 'new' } },
          uiSchema: { 'ui:copyable': true, items: { 'ui:disabled': true } },
          initialFormData: ['a', 'b'],
          templates: { ArrayFieldItemTemplate: DirectCallItemTemplate },
        });

        await user.click(screen.getByRole('button', { name: 'Copy 0' }));
        await user.click(screen.getByRole('button', { name: 'Remove 0' }));
        expect(getFormData()).toEqual(['a', 'b']);

        await user.click(screen.getByRole('button', { name: 'Add after 0' }));
        expect(getFormData()).toEqual(['a', 'new', 'b']);
      });

      it.each([
        { button: 'Add after 0', expected: ['a', 1], caseName: 'not after a fixed item before the last' },
        { button: 'Add after 1', expected: ['a', 1, true], caseName: 'after the last fixed item' },
        { button: 'Copy 0', expected: ['a', 1], caseName: 'no copy of a fixed item before the last' },
        { button: 'Copy 1', expected: ['a', 1, 1], caseName: 'a copy of the last fixed item' },
      ])('$caseName of a tuple', async ({ button, expected }) => {
        const { getFormData } = createFormComponent({
          schema: {
            type: 'array',
            items: [{ type: 'string' }, { type: 'number' }],
            additionalItems: { type: 'boolean', default: true },
          },
          uiSchema: { 'ui:copyable': true },
          initialFormData: ['a', 1],
          templates: { ArrayFieldItemTemplate: DirectCallItemTemplate },
        });

        await user.click(screen.getByRole('button', { name: button }));

        expect(getFormData()).toEqual(expected);
      });

      it.each([
        { caseName: 'a disabled array', uiSchema: { 'ui:disabled': true }, schema: {} },
        { caseName: 'a read-only array', uiSchema: { 'ui:readonly': true }, schema: {} },
        { caseName: 'an array at maxItems', uiSchema: {}, schema: { maxItems: 1 } },
      ])('keeps onAddClick from appending to $caseName', async ({ uiSchema, schema }) => {
        const { getFormData, onSubmit } = createFormComponent({
          schema: { type: 'array', items: { type: 'string' }, ...schema },
          uiSchema,
          initialFormData: ['a'],
          templates: { ArrayFieldTemplate: AppendTemplate },
        });

        await user.click(screen.getByRole('button', { name: 'Append' }));

        expect(getFormData()).toEqual(['a']);
        expect(onSubmit).not.toHaveBeenCalled();
      });

      it("keeps onAddClick from starting an optional array's data, which its optional data control starts", async () => {
        const { getFormData } = createFormComponent({
          schema: { type: 'object', properties: { tags: { type: 'array', items: { type: 'string' } } } },
          uiSchema: { 'ui:globalOptions': { enableOptionalDataFieldForType: ['array'] } },
          templates: { ArrayFieldTemplate: AppendTemplate },
        });

        await user.click(screen.getByRole('button', { name: 'Append' }));

        expect(getFormData()).toEqual({});
      });

      describe('with onAddClick', () => {
        it("fills a tuple's missing fixed item from that item's own schema", async () => {
          const { getFormData } = createFormComponent({
            schema: {
              type: 'array',
              items: [{ type: 'string' }, { type: 'number', default: 5 }],
              additionalItems: { type: 'boolean', default: true },
            },
            initialFormData: ['a'],
            templates: { ArrayFieldTemplate: AppendTemplate },
          });

          await user.click(screen.getByRole('button', { name: 'Append' }));

          expect(getFormData()).toEqual(['a', 5]);
        });

        it('appends to an array whose items list holds a non-object, which renders as a plain array', async () => {
          const { getFormData } = createFormComponent({
            schema: { type: 'array', items: [true, true], maxItems: 2 },
            initialFormData: ['a'],
            templates: { ArrayFieldTemplate: AppendTemplate },
          });

          await user.click(screen.getByRole('button', { name: 'Append' }));

          expect(getFormData()).toHaveLength(2);
        });
      });

      describe('against the items at the call, so calls chained in one handler', () => {
        function ChainedCallsItemTemplate(props: ArrayFieldItemTemplateProps) {
          const { onAddItem, onCopyItem, onRemoveItem } = props.buttonsProps;
          return (
            <div className='rjsf-array-item'>
              {props.children}
              <button
                type='button'
                onClick={() => {
                  onRemoveItem();
                  onAddItem();
                }}
              >
                {`Remove ${props.index}, then add`}
              </button>
              <button
                type='button'
                onClick={() => {
                  onRemoveItem();
                  onCopyItem();
                }}
              >
                {`Remove ${props.index}, then copy`}
              </button>
              <button
                type='button'
                onClick={() => {
                  onAddItem();
                  onAddItem();
                }}
              >
                {`Add twice after ${props.index}`}
              </button>
              <button
                type='button'
                onClick={() => {
                  onCopyItem();
                  onCopyItem();
                }}
              >
                {`Copy ${props.index} twice`}
              </button>
            </div>
          );
        }

        it.each([
          { button: 'Remove 0, then add', initialFormData: ['a', 'b'], expected: ['b', 'new'] },
          { button: 'Remove 0, then copy', initialFormData: ['a', 'b', 'c'], maxItems: 3, expected: ['b', 'b', 'c'] },
          { button: 'Add twice after 0', initialFormData: ['a'], expected: ['a', 'new'] },
          { button: 'Copy 0 twice', initialFormData: ['a'], expected: ['a', 'a'] },
        ])('$button keeps to maxItems', async ({ button, initialFormData, maxItems = 2, expected }) => {
          const { getFormData } = createFormComponent({
            schema: { type: 'array', items: { type: 'string', default: 'new' }, maxItems },
            uiSchema: { 'ui:copyable': true },
            initialFormData,
            templates: { ArrayFieldItemTemplate: ChainedCallsItemTemplate },
          });

          await user.click(screen.getByRole('button', { name: button }));

          expect(getFormData()).toEqual(expected);
        });

        it('keeps onAddClick called twice to maxItems', async () => {
          function AppendTwiceTemplate({ items, onAddClick }: ArrayFieldTemplateProps) {
            return (
              <div>
                {items}
                <button
                  type='button'
                  onClick={() => {
                    onAddClick();
                    onAddClick();
                  }}
                >
                  Append twice
                </button>
              </div>
            );
          }
          const { getFormData } = createFormComponent({
            schema: { type: 'array', items: { type: 'string', default: 'new' }, maxItems: 2 },
            initialFormData: ['a'],
            templates: { ArrayFieldTemplate: AppendTwiceTemplate },
          });

          await user.click(screen.getByRole('button', { name: 'Append twice' }));

          expect(getFormData()).toEqual(['a', 'new']);
        });

        it('keeps onAddClick to maxItems when a tuple renders fewer items than it fixes', async () => {
          const { getFormData } = createFormComponent({
            schema: {
              type: 'array',
              items: [{ type: 'string' }, { type: 'number' }],
              additionalItems: { type: 'boolean', default: true },
              maxItems: 2,
            },
            initialFormData: ['a'],
            templates: { ArrayFieldTemplate: AppendTemplate },
          });
          const before = getFormData();

          await user.click(screen.getByRole('button', { name: 'Append' }));

          expect(getFormData()).toEqual(before);
        });
      });

      describe('and say so in buttonsProps.canAdd', () => {
        function CanAddItemTemplate(props: ArrayFieldItemTemplateProps) {
          const { canAdd, onAddItem } = props.buttonsProps;
          return (
            <div className='rjsf-array-item'>
              {props.children}
              {canAdd && <button type='button' onClick={() => onAddItem()}>{`Insert below ${props.index}`}</button>}
            </div>
          );
        }

        it('offers adding only after the last fixed item of a tuple and its additional items', async () => {
          const { getFormData } = createFormComponent({
            schema: {
              type: 'array',
              items: [{ type: 'string' }, { type: 'number' }],
              additionalItems: { type: 'boolean', default: true },
            },
            initialFormData: ['a', 1, false],
            templates: { ArrayFieldItemTemplate: CanAddItemTemplate },
          });

          expect(screen.queryByRole('button', { name: 'Insert below 0' })).not.toBeInTheDocument();

          await user.click(screen.getByRole('button', { name: 'Insert below 1' }));
          expect(getFormData()).toEqual(['a', 1, true, false]);

          await user.click(screen.getByRole('button', { name: 'Insert below 3' }));
          expect(getFormData()).toEqual(['a', 1, true, false, true]);
        });

        it.each([
          { caseName: 'a disabled array', uiSchema: { 'ui:disabled': true } },
          { caseName: 'a read-only array', uiSchema: { 'ui:readonly': true } },
        ])('offers nothing on $caseName', ({ uiSchema }) => {
          createFormComponent({
            schema: { type: 'array', items: { type: 'string' } },
            uiSchema,
            initialFormData: ['a'],
            templates: { ArrayFieldItemTemplate: CanAddItemTemplate },
          });

          expect(screen.queryByRole('button', { name: 'Insert below 0' })).not.toBeInTheDocument();
        });

        it('offers nothing at maxItems', () => {
          createFormComponent({
            schema: { type: 'array', items: { type: 'string' }, maxItems: 1 },
            initialFormData: ['a'],
            templates: { ArrayFieldItemTemplate: CanAddItemTemplate },
          });

          expect(screen.queryByRole('button', { name: 'Insert below 0' })).not.toBeInTheDocument();
        });
      });

      it.each(['onAddItem', 'onCopyItem', 'onRemoveItem', 'onMoveUpItem', 'onMoveDownItem'] as const)(
        'keeps a refused %s from submitting the form',
        async (handler) => {
          function SubmittingButtonItemTemplate(props: ArrayFieldItemTemplateProps) {
            return (
              <div className='rjsf-array-item'>
                {props.children}
                <button type='submit' onClick={props.buttonsProps[handler]}>
                  Press
                </button>
              </div>
            );
          }
          const { onSubmit } = createFormComponent({
            schema: { type: 'array', items: { type: 'string' } },
            uiSchema: { 'ui:disabled': true },
            initialFormData: ['a', 'b'],
            templates: { ArrayFieldItemTemplate: SubmittingButtonItemTemplate },
          });

          await user.click(screen.getAllByRole('button', { name: 'Press' })[1]);

          expect(onSubmit).not.toHaveBeenCalled();
        },
      );
    });

    it('should report one change when a move down after a remove has no row left to move to', async () => {
      function RemoveThenMoveDownItemTemplate(props: ArrayFieldItemTemplateProps) {
        const { onRemoveItem, onMoveDownItem } = props.buttonsProps;
        return (
          <div className='rjsf-array-item'>
            {props.children}
            <button
              type='button'
              onClick={() => {
                onRemoveItem();
                onMoveDownItem();
              }}
            >
              {`Remove ${props.index}, then move it down`}
            </button>
          </div>
        );
      }
      const { onChange, getFormData } = createFormComponent({
        schema,
        initialFormData: ['a', 'b', 'c'],
        templates: { ArrayFieldItemTemplate: RemoveThenMoveDownItemTemplate },
      });
      onChange.mockClear();

      await user.click(screen.getByRole('button', { name: 'Remove 1, then move it down' }));

      expect(getFormData()).toEqual(['a', 'c']);
      expect(onChange).toHaveBeenCalledTimes(1);
    });

    it('should add no item when a move after a remove names an index the remove took away', async () => {
      const { node, onChange, getFormData } = createFormComponent({
        schema,
        initialFormData: ['a', 'b', 'c'],
        templates: { ArrayFieldItemTemplate: RemoveThenMoveUpItemTemplate },
      });

      await user.click(node.querySelectorAll('.remove-then-move-up')[2]);

      expectToHaveBeenCalledWithFormData(onChange, ['a', 'b'], 'root');
      expect(getFormData()).toEqual(['a', 'b']);
      expect(node.querySelectorAll('.rjsf-array-item')).toHaveLength(2);
    });

    it('should add no item when a copy after a remove names an index the remove took away', async () => {
      function RemoveThenCopyItemTemplate(props: ArrayFieldItemTemplateProps) {
        const { onRemoveItem, onCopyItem } = props.buttonsProps;
        return (
          <div className='rjsf-array-item'>
            {props.children}
            <button
              type='button'
              className='remove-then-copy'
              onClick={(event) => {
                onRemoveItem(event);
                onCopyItem(event);
              }}
            >
              Remove, then copy
            </button>
          </div>
        );
      }
      const { node, onChange, getFormData } = createFormComponent({
        schema,
        initialFormData: ['a', 'b', 'c'],
        templates: { ArrayFieldItemTemplate: RemoveThenCopyItemTemplate },
      });

      const reported = await reportedBy(() => user.click(node.querySelectorAll('.remove-then-copy')[2]));

      expect(reported).toEqual([]);
      expectToHaveBeenCalledWithFormData(onChange, ['a', 'b'], 'root');
      expect(getFormData()).toEqual(['a', 'b']);
      expect(node.querySelectorAll('.rjsf-array-item')).toHaveLength(2);
    });

    it('should keep the errors in place when a move after a remove names an index the remove took away', async () => {
      const { node, onChange, getFormData } = createFormComponent({
        schema: { type: 'array', items: { type: 'string', minLength: 2 } },
        initialFormData: ['aa', 'b', 'cc'],
        templates: { ArrayFieldItemTemplate: RemoveThenMoveUpItemTemplate },
      });
      await submitForm(node, user);

      await user.click(node.querySelectorAll('.remove-then-move-up')[2]);

      const event = onChange.mock.lastCall?.[0];
      expect(event?.formData).toEqual(['aa', 'b']);
      expect(event?.errorSchema).toEqual({ 1: { __errors: ['must NOT have fewer than 2 characters'] } });
      expect(getFormData()).toEqual(['aa', 'b']);
      expect(fieldErrorsById(node)).toEqual({ root_1: ['must NOT have fewer than 2 characters'] });
    });
    it('should chain every command on the previous one under a parent that stores each edit', async () => {
      function KeyedRemoveThenMoveUpItemTemplate(props: ArrayFieldItemTemplateProps) {
        return (
          <div data-rjsf-itemkey={props.itemKey}>
            <RemoveThenMoveUpItemTemplate {...props} />
          </div>
        );
      }
      const log = createParentLog<string[]>();
      const { container } = render(
        <AcceptingParent<string[]>
          schema={{ type: 'array', items: { type: 'string', minLength: 2 } }}
          initialValue={['aa', 'bb', 'c']}
          log={log}
          onError={noop}
          templates={{ ArrayFieldItemTemplate: KeyedRemoveThenMoveUpItemTemplate }}
        />,
      );
      await submitForm(container, user);
      const keysBefore = rowKeys(container);

      await user.click(container.querySelectorAll('.remove-then-move-up')[1]);

      // The move builds on the removal, which React has not rendered yet
      expect(log.reported.slice(-2)).toEqual([
        ['aa', 'c'],
        ['c', 'aa'],
      ]);
      expect(log.value).toEqual(['c', 'aa']);
      // Each row keeps its key and its error: rows, keys and errors all come from the same edit
      expect(rowKeys(container)).toEqual([keysBefore[2], keysBefore[0]]);
      expect(log.events.at(-1)?.errorSchema).toEqual({ 0: { __errors: ['must NOT have fewer than 2 characters'] } });
    });
  });

  describe('the heading and the optional data control beside it', () => {
    const optionalArrays: UiSchema = { 'ui:globalOptions': { enableOptionalDataFieldForType: ['array'] } };
    /** Renders the array without a plan, as a caller outside `SchemaField` does */
    function NoPlanArrayField(props: FieldProps<unknown[]>) {
      return <ArrayField {...props} presentation={undefined} />;
    }

    it('keeps the control of an array option whose heading a field above draws', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'object',
          properties: {
            tags: {
              title: 'Tags',
              anyOf: [
                { type: 'array', items: { type: 'string' }, maxItems: 3 },
                { type: 'array', items: { type: 'string' }, minItems: 1 },
              ],
            },
          },
        },
        uiSchema: optionalArrays,
        initialFormData: { tags: ['a'] },
      });

      expect(node.querySelector('#root_tags__title')).not.toBeInTheDocument();
      expect(node.querySelector('#root_tags__optionalRemove')).toBeInTheDocument();
    });

    it("keeps an option's heading and control where ui:globalOptions turns labels off and its field's ui:label turns them on", () => {
      const { node } = createFormComponent({
        schema: {
          type: 'object',
          properties: {
            tags: {
              anyOf: [
                { type: 'array', title: 'Tags', items: { type: 'string' } },
                { type: 'number', title: 'Count' },
              ],
            },
          },
        },
        uiSchema: {
          'ui:globalOptions': { label: false, enableOptionalDataFieldForType: ['array'] },
          tags: { 'ui:label': true, anyOf: [{}, {}] },
        },
      });

      expect(node.querySelector('#root_tags__title')).toHaveTextContent('Tags');
      expect(node.querySelector('#root_tags__optionalAdd')).toBeInTheDocument();
    });

    it('draws the ui:title of an array rendered without a plan', () => {
      const { node } = createFormComponent({
        schema: { type: 'object', properties: { tags: { type: 'array', title: 'Tags', items: { type: 'string' } } } },
        uiSchema: { tags: { 'ui:field': NoPlanArrayField, 'ui:title': 'Labels' } },
      });

      expect(node.querySelector('#root_tags__title')).toHaveTextContent(/^Labels$/);
    });

    it('keeps the control of an array rendered without a plan whose ui:label turns its heading off', () => {
      const { node } = createFormComponent({
        schema: { type: 'object', properties: { tags: { type: 'array', title: 'Tags', items: { type: 'string' } } } },
        uiSchema: { ...optionalArrays, tags: { 'ui:field': NoPlanArrayField, 'ui:label': false } },
        initialFormData: { tags: ['a'] },
      });

      expect(node.querySelector('#root_tags__title')).not.toBeInTheDocument();
      expect(node.querySelector('#root_tags__optionalRemove')).toBeInTheDocument();
    });

    it('keeps the control of an array rendered without a plan whose JSON ui:label is null', () => {
      const { node } = createFormComponent({
        schema: { type: 'object', properties: { tags: { type: 'array', title: 'Tags', items: { type: 'string' } } } },
        uiSchema: { ...optionalArrays, tags: { 'ui:field': NoPlanArrayField, 'ui:label': null } },
        initialFormData: { tags: ['a'] },
      });

      expect(node.querySelector('#root_tags__title')).not.toBeInTheDocument();
      expect(node.querySelector('#root_tags__optionalRemove')).toBeInTheDocument();
    });
  });
});
