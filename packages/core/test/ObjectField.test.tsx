import { useState } from 'react';
import {
  englishStringTranslator,
  fieldLabelId,
  isObject,
  isPlainObject,
  noop,
  ROOT_FIELD_PATH,
  toInputValue,
  TranslatableString,
  UI_GLOBAL_OPTIONS_KEY,
} from '@rjsf/utils';
import type {
  EnumValue,
  RJSFSchema,
  FieldProps,
  FieldPath,
  ErrorSchema,
  TitleFieldProps,
  DescriptionFieldProps,
  GenericObjectType,
  FormValidation,
  FieldTemplateProps,
  IconButtonProps,
  ObjectFieldTemplateProps,
  ArrayFieldTemplateProps,
  PartPlacement,
  Registry,
  UiSchema,
} from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';
import { act, render, screen, waitFor } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';

import ObjectField from '../src/components/fields/ObjectField.tsx';
import SchemaField from '../src/components/fields/SchemaField.tsx';
import type { IChangeEvent } from '../src/index.ts';
import MarkdownTemplate from '../src/markdown.tsx';
import { getTestRegistry } from '../src/testing.ts';
import {
  createFormComponent,
  createFormRef,
  elementOf,
  expectToHaveBeenCalledWithFormData,
  fieldErrorsById,
  handleOf,
  input,
  setupConsoleWarnSuppression,
  submitForm,
} from './testUtils.tsx';
import { TextWidgetTest } from './TextWidgetTest.tsx';

const user = userEvent.setup();

const ObjectFieldTest = (props: FieldProps) => {
  const onChangeTest = (newFormData: unknown, path: FieldPath, errorSchema?: ErrorSchema, id?: string) => {
    let newErrorSchema = errorSchema;
    if (newFormData !== 'test') {
      newErrorSchema = {
        ...errorSchema,
        __errors: ['Value must be "test"'],
      };
    }
    props.onChange(newFormData, path, newErrorSchema, id);
  };
  return <ObjectField {...props} onChange={onChangeTest} />;
};

describe('ObjectField', () => {
  describe('schema', () => {
    const schemaDefaults = { foo: 'hey', bar: true };
    const schema: RJSFSchema = {
      type: 'object',
      title: 'my object',
      description: 'my description',
      required: ['foo'],
      default: schemaDefaults,
      properties: {
        foo: {
          title: 'Foo',
          type: 'string',
        },
        bar: {
          type: 'boolean',
        },
      },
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

      expect(legend).toHaveTextContent('my object');
      expect(legend).toContainElement(node.querySelector('#root__title'));
    });

    it('should render a hidden object', () => {
      const { node } = createFormComponent({
        schema,
        uiSchema: {
          'ui:widget': 'hidden',
        },
      });
      expect(node.querySelector('div[hidden] > fieldset')).toBeInTheDocument();
    });

    it('should mark properties hidden by ui:widget or deprecatedHandling as hidden in the template props', () => {
      const ObjectFieldTemplate = ({ properties }: ObjectFieldTemplateProps) => (
        <>
          {properties.map(({ name, hidden }) => (
            <span key={name} data-property={name} data-hidden={String(hidden)} />
          ))}
        </>
      );
      const { node } = createFormComponent({
        schema: {
          type: 'object',
          definitions: { old: { type: 'string', deprecated: true } },
          properties: {
            a: { type: 'string' },
            b: { type: 'string', deprecated: true },
            c: { $ref: '#/definitions/old' },
            d: { type: 'string' },
          },
        },
        uiSchema: { [UI_GLOBAL_OPTIONS_KEY]: { deprecatedHandling: 'hide' }, d: { 'ui:widget': 'hidden' } },
        templates: { ObjectFieldTemplate },
      });
      const hiddenFlags = Array.from(node.querySelectorAll('[data-property]'), (el) => [
        el.getAttribute('data-property'),
        el.getAttribute('data-hidden'),
      ]);
      expect(hiddenFlags).toEqual([
        ['a', 'false'],
        ['b', 'true'],
        ['c', 'true'],
        ['d', 'true'],
      ]);
    });

    /** A template recording what each property renders as, by name, on every render */
    const captureRenderedAs = () => {
      const capture = vi.fn();
      const ObjectFieldTemplate = ({ properties }: ObjectFieldTemplateProps) => {
        capture(Object.fromEntries(properties.map(({ name, renderedAs }) => [name, renderedAs?.()])));
        return <>{properties.map(({ content }) => content)}</>;
      };
      return { capture, ObjectFieldTemplate };
    };

    it('should hand the template what each property renders as', () => {
      const { capture, ObjectFieldTemplate } = captureRenderedAs();
      const NamedField = () => <div />;
      const { node } = createFormComponent({
        schema: {
          type: 'object',
          properties: {
            plain: { type: 'string' },
            yesNo: {
              oneOf: [
                { const: true, title: 'Yes' },
                { const: false, title: 'No' },
              ],
            },
            notes: { type: 'string' },
            named: { type: 'number', $id: 'NamedField' },
            choice: { type: 'object', enum: [{ a: 1 }, { a: 2 }] },
            story: { type: 'string', anyOf: [{ minLength: 1 }, { maxLength: 5 }] },
            union: { anyOf: [{ type: 'string' }, { type: 'number' }] },
            contact: {
              type: 'string',
              oneOf: [
                { title: 'Email', format: 'email' },
                { title: 'Link', format: 'uri' },
              ],
            },
          },
        },
        uiSchema: {
          notes: { 'ui:widget': 'textarea' },
          named: { 'ui:widget': 'updown' },
          story: { 'ui:widget': 'textarea' },
          union: { 'ui:widget': 'textarea' },
        },
        fields: { NamedField },
        templates: { ObjectFieldTemplate },
      });
      expect(capture).toHaveBeenLastCalledWith({
        plain: { widget: 'text', type: 'string' },
        yesNo: { widget: 'select', type: 'boolean' },
        notes: { widget: 'textarea', type: 'string' },
        named: { field: 'NamedField', widget: 'updown', type: 'number' },
        choice: { widget: 'select', type: 'object' },
        // The option shown renders the control, by the field's own `ui:widget` or its own format
        story: { widget: 'textarea', type: 'string' },
        union: { widget: 'textarea', type: 'string' },
        contact: { widget: 'email', type: 'string' },
      });
      expect(node.querySelector('textarea#root_story')).toBeInTheDocument();
      expect(node.querySelector('textarea#root_union')).toBeInTheDocument();
      expect(node.querySelector('#root_contact')).toHaveAttribute('type', 'email');
      expect(node.querySelector('#root_yesNo')).toHaveRole('combobox');
      expect(node.querySelector('.rjsf-field-boolean #root_yesNo')).toBeInTheDocument();
    });

    it("should hand the template the field and type of an untyped anyOf's option shown", () => {
      const { capture, ObjectFieldTemplate } = captureRenderedAs();
      const NamedField = () => <div />;
      createFormComponent({
        schema: {
          type: 'object',
          properties: {
            shape: {
              anyOf: [
                { type: 'object', properties: { a: { type: 'string' } } },
                { type: 'object', properties: { b: { type: 'number' } } },
              ],
            },
            list: { anyOf: [{ type: 'array', items: { type: 'string' } }, { type: 'number' }] },
            amount: { anyOf: [{ type: 'string' }, { type: 'number' }] },
            named: { anyOf: [{ type: 'string' }, { type: 'number' }] },
          },
        },
        uiSchema: { named: { anyOf: [{ 'ui:field': 'NamedField', 'ui:widget': 'textarea' }, {}] } },
        initialFormData: { list: [], amount: 3 },
        fields: { NamedField },
        templates: { ObjectFieldTemplate },
      });
      // The object option's own template renders after the root's
      expect(capture.mock.calls.findLast(([rendered]) => 'shape' in rendered)?.[0]).toEqual({
        shape: { type: 'object' },
        list: { type: 'array' },
        amount: { widget: 'text', type: 'number' },
        named: { field: 'NamedField', widget: 'textarea', type: 'string' },
      });
    });

    it('should keep what an unchanged property renders as while another property is edited', async () => {
      const { capture, ObjectFieldTemplate } = captureRenderedAs();
      const { node } = createFormComponent({
        schema: { type: 'object', properties: { edited: { type: 'string' }, kept: { type: 'string' } } },
        templates: { ObjectFieldTemplate },
      });
      const first = capture.mock.lastCall?.[0];
      await user.type(node.querySelector('#root_edited')!, 'x');
      const last = capture.mock.lastCall?.[0];
      expect(capture.mock.calls.length).toBeGreaterThan(1);
      expect(last.kept).toBe(first.kept);
    });

    const HiddenFlagObjectFieldTemplate = ({ properties }: ObjectFieldTemplateProps) => (
      <>
        {properties.map(({ name, hidden, content }) => (
          <div key={name} data-property={name} data-hidden={String(hidden)}>
            {content}
          </div>
        ))}
      </>
    );
    const HiddenFlagFieldTemplate = ({ id, hidden, children }: FieldTemplateProps) => (
      <div data-field={id} data-hidden={String(Boolean(hidden))}>
        {children}
      </div>
    );
    const hiddenFlagTemplates = {
      ObjectFieldTemplate: HiddenFlagObjectFieldTemplate,
      FieldTemplate: HiddenFlagFieldTemplate,
    };

    it.each([
      ['ui:definitions hides a property', undefined, 'hide', 'true'],
      ['ui:definitions overrides a global hide with label', 'hide', 'label', 'false'],
      ['ui:definitions overrides a global hide with disable', 'hide', 'disable', 'false'],
    ] as const)(
      'should agree with FieldTemplate on hidden when %s',
      (_, globalHandling, definitionHandling, expected) => {
        const { node } = createFormComponent({
          schema: {
            type: 'object',
            definitions: { old: { type: 'string', deprecated: true } },
            properties: { a: { $ref: '#/definitions/old' } },
          },
          uiSchema: {
            ...(globalHandling && { [UI_GLOBAL_OPTIONS_KEY]: { deprecatedHandling: globalHandling } }),
            'ui:definitions': { '#/definitions/old': { 'ui:deprecatedHandling': definitionHandling } },
          },
          templates: hiddenFlagTemplates,
        });
        expect(node.querySelector('[data-property="a"]')).toHaveAttribute('data-hidden', expected);
        expect(node.querySelector('[data-field="root_a"]')).toHaveAttribute('data-hidden', expected);
      },
    );

    it('should agree with FieldTemplate on hidden when ui:definitions sets ui:widget hidden', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'object',
          definitions: { secret: { type: 'string' } },
          properties: { a: { $ref: '#/definitions/secret' } },
        },
        uiSchema: { 'ui:definitions': { '#/definitions/secret': { 'ui:widget': 'hidden' } } },
        templates: hiddenFlagTemplates,
      });
      expect(node.querySelector('[data-property="a"]')).toHaveAttribute('data-hidden', 'true');
      expect(node.querySelector('[data-field="root_a"]')).toHaveAttribute('data-hidden', 'true');
    });

    it('should agree with FieldTemplate on hidden for a deprecated extra key', () => {
      const { node } = createFormComponent({
        schema: { type: 'object', additionalProperties: { type: 'string', deprecated: true } },
        uiSchema: { additionalProperties: { 'ui:deprecatedHandling': 'hide' } },
        initialFormData: { extra: 'value' },
        templates: hiddenFlagTemplates,
      });
      expect(node.querySelector('[data-property="extra"]')).toHaveAttribute('data-hidden', 'true');
      expect(node.querySelector('[data-field="root_extra"]')).toHaveAttribute('data-hidden', 'true');
    });

    it.each<[string, RJSFSchema, UiSchema]>([
      [
        'its own uiSchema names a hidden widget',
        { type: 'object', properties: { child: { $ref: '#/definitions/node' } } },
        { child: { 'ui:widget': 'hidden' } },
      ],
      [
        'a ui:definitions entry hides its $ref target',
        { type: 'object', properties: { child: { $ref: '#/definitions/node' } } },
        { 'ui:widget': undefined, 'ui:definitions': { '#/definitions/node': { 'ui:widget': 'hidden' } } },
      ],
      [
        'a deprecated sibling of its $ref is under a global hide',
        { type: 'object', properties: { child: { $ref: '#/definitions/node', deprecated: true } } },
        { [UI_GLOBAL_OPTIONS_KEY]: { deprecatedHandling: 'hide' } },
      ],
      [
        'its $ref target is deprecated under a global hide',
        { type: 'object', deprecated: true, properties: { child: { $ref: '#/definitions/node' } } },
        { [UI_GLOBAL_OPTIONS_KEY]: { deprecatedHandling: 'hide' }, 'ui:deprecatedHandling': 'label' },
      ],
    ])('should mark a $ref cycle property hidden, rendering no Expand button, when %s', (_, recursive, uiSchema) => {
      const { node } = createFormComponent({
        schema: { definitions: { node: recursive }, $ref: '#/definitions/node' },
        uiSchema,
        templates: hiddenFlagTemplates,
      });
      expect(node.querySelector('[data-property="child"]')).toHaveAttribute('data-hidden', 'true');
      expect(node.querySelector('[data-property="child"]')).toBeEmptyDOMElement();
      expect(screen.queryByRole('button', { name: 'Expand Cycle' })).toBeNull();
    });

    it('should agree with FieldTemplate on hidden as an expanded $ref cycle property follows its data', async () => {
      const { node } = createFormComponent({
        schema: {
          definitions: {
            node: {
              type: 'object',
              properties: { old: { type: 'boolean' }, child: { $ref: '#/definitions/node' } },
              if: { properties: { old: { const: true } }, required: ['old'] },
              then: { deprecated: true },
            },
          },
          $ref: '#/definitions/node',
        },
        uiSchema: { [UI_GLOBAL_OPTIONS_KEY]: { deprecatedHandling: 'hide' } },
        templates: hiddenFlagTemplates,
      });
      expect(node.querySelector('[data-property="child"]')).toHaveAttribute('data-hidden', 'false');
      await user.click(screen.getByRole('button', { name: 'Expand Cycle' }));
      expect(node.querySelector('[data-property="child"]')).toHaveAttribute('data-hidden', 'false');
      expect(node.querySelector('[data-field="root_child"]')).toHaveAttribute('data-hidden', 'false');
      await user.click(elementOf(node, 'input#root_child_old'));
      expect(node.querySelector('[data-property="child"]')).toHaveAttribute('data-hidden', 'true');
      expect(node.querySelector('[data-field="root_child"]')).toHaveAttribute('data-hidden', 'true');
    });

    it('should agree with FieldTemplate on hidden for a hidden widget a constant boolean select is written back', () => {
      const { node } = createFormComponent({
        schema: { type: 'object', properties: { a: { oneOf: [{ const: true }, { const: false }] } } },
        // `ui:widget` comes last, so only the caller's widget `SchemaField` writes back for the inferred select hides `a`
        uiSchema: { a: { 'ui:options': { widget: 'hidden' }, 'ui:widget': undefined } },
        templates: hiddenFlagTemplates,
      });
      expect(node.querySelector('[data-property="a"]')).toHaveAttribute('data-hidden', 'true');
      expect(node.querySelector('[data-field="root_a"]')).toHaveAttribute('data-hidden', 'true');
      expect(node.querySelector('input#root_a')).toHaveAttribute('type', 'hidden');
    });

    it.each<[string, RJSFSchema]>([
      [
        'if/then',
        {
          if: { properties: { a: { const: 'x' } }, required: ['a'] },
          then: { properties: { b: { deprecated: true } } },
        },
      ],
      ['dependencies', { dependencies: { a: { properties: { b: { deprecated: true } } } } }],
    ])(
      'should agree with FieldTemplate on hidden as a sibling makes a property deprecated through %s',
      async (_, condition) => {
        const { node } = createFormComponent({
          schema: {
            type: 'object',
            properties: { a: { type: 'string' }, b: { type: 'string' } },
            ...condition,
          },
          uiSchema: { [UI_GLOBAL_OPTIONS_KEY]: { deprecatedHandling: 'hide' } },
          templates: hiddenFlagTemplates,
        });
        const a = elementOf(node, 'input#root_a');
        expect(node.querySelector('[data-property="b"]')).toHaveAttribute('data-hidden', 'false');
        expect(node.querySelector('[data-field="root_b"]')).toHaveAttribute('data-hidden', 'false');
        await user.type(a, 'x');
        expect(node.querySelector('[data-property="b"]')).toHaveAttribute('data-hidden', 'true');
        expect(node.querySelector('[data-field="root_b"]')).toHaveAttribute('data-hidden', 'true');
        await user.clear(a);
        expect(node.querySelector('[data-property="b"]')).toHaveAttribute('data-hidden', 'false');
        expect(node.querySelector('[data-field="root_b"]')).toHaveAttribute('data-hidden', 'false');
      },
    );

    it('should not resolve a property again for an edit to its sibling', async () => {
      const registries: Registry[] = [];
      const RegistryReadingTemplate = (props: ObjectFieldTemplateProps) => {
        registries.push(props.registry);
        return <HiddenFlagObjectFieldTemplate {...props} />;
      };
      const { node } = createFormComponent({
        schema: {
          type: 'object',
          properties: { a: { type: 'string', title: 'A' }, b: { type: 'string', title: 'B', deprecated: true } },
        },
        uiSchema: { [UI_GLOBAL_OPTIONS_KEY]: { deprecatedHandling: 'hide' } },
        templates: { ObjectFieldTemplate: RegistryReadingTemplate },
      });
      const [registry] = registries;
      if (!registry) {
        throw new Error('ObjectFieldTemplate was not rendered');
      }
      const retrieveSchema = vi.spyOn(registry.schemaUtils, 'retrieveSchema');
      await user.type(screen.getByRole('textbox', { name: 'A' }), 'x');
      const retrievedTitles = retrieveSchema.mock.calls.map(([schema]) => schema.title);
      expect(retrievedTitles).toContain('A');
      expect(retrievedTitles).not.toContain('B');
      expect(node.querySelector('[data-property="b"]')).toHaveAttribute('data-hidden', 'true');
    });

    it('should render a customized title', () => {
      const CustomTitleField = ({ title }: TitleFieldProps) => <div id='custom'>{title}</div>;

      const { node } = createFormComponent({
        schema,
        templates: {
          TitleFieldTemplate: CustomTitleField,
        },
      });
      expect(node.querySelector('fieldset > #custom')).toHaveTextContent('my object');
    });

    it('should render a customized description', () => {
      const CustomDescriptionField = ({ description }: DescriptionFieldProps) => <div id='custom'>{description}</div>;

      const { node } = createFormComponent({
        schema,
        templates: { DescriptionFieldTemplate: CustomDescriptionField },
      });
      expect(node.querySelector('fieldset > #custom')).toHaveTextContent('my description');
    });

    it.each([
      [false, 1],
      [true, 0],
    ])(
      'lets an ObjectFieldTemplate listing the errors of its properties honor ui:hideError: %s',
      async (hidden, expectedErrors) => {
        function ErrorListingObjectFieldTemplate({ properties, errorSchema, hideError }: ObjectFieldTemplateProps) {
          const barErrors: unknown = errorSchema?.bar?.__errors;
          return (
            <div>
              {properties.map((property) => property.content)}
              <ul className='object-template-errors'>
                {!hideError &&
                  Array.isArray(barErrors) &&
                  barErrors.map((error: unknown) => <li key={String(error)}>{String(error)}</li>)}
              </ul>
            </div>
          );
        }
        function addPropertyError(_: unknown, errors: FormValidation<{ foo?: { bar?: string } }>) {
          errors.foo?.bar?.addError('property error');
          return errors;
        }
        const { node } = createFormComponent({
          schema: { type: 'object', properties: { foo: { type: 'object', properties: { bar: { type: 'string' } } } } },
          uiSchema: hidden ? { 'ui:hideError': true } : {},
          customValidate: addPropertyError,
          templates: { ObjectFieldTemplate: ErrorListingObjectFieldTemplate },
          showErrorList: false,
        });
        await submitForm(node, user);

        expect(node.querySelectorAll('.object-template-errors li')).toHaveLength(expectedErrors);
      },
    );

    it('should pass its own errors down to a custom ObjectFieldTemplate as rawErrors', async () => {
      // oxlint-disable-next-line typescript/no-deprecated -- exercises the deprecated prop a component without a plan reads
      function RawErrorsObjectFieldTemplate({ rawErrors }: ObjectFieldTemplateProps) {
        return <div id='custom'>{rawErrors}</div>;
      }
      const { node } = createFormComponent({
        schema: { type: 'object', properties: { foo: { type: 'string' } }, minProperties: 1 },
        templates: { ObjectFieldTemplate: RawErrorsObjectFieldTemplate },
        showErrorList: false,
      });
      await submitForm(node, user);

      expect(node.querySelector('#custom')).toHaveTextContent('must NOT have fewer than 1 properties');
    });

    // Under core's declaration the `FieldTemplate` draws the object's errors, so a template drawing them too would draw
    // them twice: it reads them from its plan only where `errors.by` is `'self'`
    it.each([
      [false, ['object error'], 'template'],
      [true, [], 'none'],
    ] satisfies [boolean, string[], PartPlacement][])(
      'hands its template a plan leaving its own errors to the FieldTemplate while ui:hideError is %s',
      (hideError, messages, by) => {
        const recordTemplateProps = vi.fn<(props: ObjectFieldTemplateProps) => void>();
        function RecordingObjectFieldTemplate(props: ObjectFieldTemplateProps) {
          recordTemplateProps(props);
          return <div>{props.properties.map((property) => property.content)}</div>;
        }
        createFormComponent({
          schema: { type: 'object', properties: { foo: { type: 'object', properties: { bar: { type: 'string' } } } } },
          uiSchema: { foo: { 'ui:hideError': hideError } },
          extraErrors: { foo: { __errors: ['object error'] } },
          templates: { ObjectFieldTemplate: RecordingObjectFieldTemplate },
          showErrorList: false,
        });

        const fooTemplate = recordTemplateProps.mock.calls.findLast(([props]) => props.id === 'root_foo');
        expect(fooTemplate?.[0].presentation?.errors).toMatchObject({ messages, by });
      },
    );

    it('should render a default property label', () => {
      const { node } = createFormComponent({ schema });

      expect(node.querySelector('.rjsf-field-boolean label')).toHaveTextContent('bar');
    });

    it('should render a string property', () => {
      const { node } = createFormComponent({ schema });

      expect(node.querySelectorAll('.rjsf-field input[type=text]')).toHaveLength(1);
    });

    it('should render a boolean property', () => {
      const { node } = createFormComponent({ schema });

      expect(node.querySelectorAll('.rjsf-field input[type=checkbox]')).toHaveLength(1);
    });

    it('should handle a default object value', () => {
      const { node } = createFormComponent({ schema });

      expect(node.querySelector('.rjsf-field input[type=text]')).toHaveValue(schemaDefaults.foo);
      expect(node.querySelector('.rjsf-field input[type=checkbox]')).toBeChecked();
    });

    it('should handle required values', () => {
      const { node } = createFormComponent({ schema });

      // Required field is <input type="text" required="">
      expect(node.querySelector('input[type=text]')).toHaveAttribute('required', '');
      expect(node.querySelector('.rjsf-field-string label')).toHaveTextContent('Foo*');
    });

    it('should fill fields with form data', () => {
      const formData = {
        foo: 'heyyou',
        bar: true,
      };
      const { node } = createFormComponent({ schema, initialFormData: formData });

      expect(node.querySelector('.rjsf-field input[type=text]')).toHaveValue(formData.foo);
      expect(node.querySelector('.rjsf-field input[type=checkbox]')).toBeChecked();
    });

    it('should handle object fields change events', async () => {
      const { node, onChange } = createFormComponent({ schema });

      const input = node.querySelector('input[type=text]')!;
      // Select the existing default 'hey' before typing so it gets replaced rather than appended to.
      // initialSelectionStart/End use setSelectionRange() directly
      await user.type(input, 'changed', { initialSelectionStart: 0, initialSelectionEnd: schemaDefaults.foo.length });

      expectToHaveBeenCalledWithFormData(onChange, expect.objectContaining({ foo: 'changed' }), 'root_foo');
    });

    it('should handle object fields with blur events', async () => {
      const onBlur = vi.fn();
      const { node } = createFormComponent({ schema, onBlur });

      const input = node.querySelector('input[type=text]')!;
      // Select the existing default 'hey' before typing so it gets replaced rather than appended to.
      // initialSelectionStart/End use setSelectionRange() directly
      await user.type(input, 'changed', { initialSelectionStart: 0, initialSelectionEnd: schemaDefaults.foo.length });
      await user.tab();

      expect(onBlur).toHaveBeenCalledWith(input.id, 'changed');
    });

    it('should handle object fields with focus events', async () => {
      const onFocus = vi.fn();
      const { node } = createFormComponent({ schema, onFocus, initialFormData: { foo: 'changed', bar: true } });

      const input = node.querySelector('input[type=text]')!;
      await user.click(input);

      expect(onFocus).toHaveBeenCalledWith(input.id, 'changed');
    });

    it('should render the widget with the expected id', () => {
      const { node } = createFormComponent({ schema });

      expect(node.querySelector('input[type=text]')).toHaveAttribute('id', 'root_foo');
      expect(node.querySelector('input[type=checkbox]')).toHaveAttribute('id', 'root_bar');
    });

    it('should pass form context to schema field', () => {
      const formContext: Record<string, string> = {
        root: 'root-id',
        root_foo: 'foo-id',
        root_bar: 'bar-id',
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

    it('Check schema with if/then/else conditions and activate the then/else subschemas, the onChange event should reflect the actual validation errors', async () => {
      const schema: RJSFSchema = {
        type: 'object',
        required: ['checkbox'],
        properties: {
          checkbox: {
            type: 'boolean',
          },
        },
        if: {
          required: ['checkbox'],
          properties: {
            checkbox: {
              const: true,
            },
          },
        },
        then: {
          required: ['text'],
          properties: {
            text: {
              type: 'string',
            },
          },
        },
      };

      const { node, onChange } = createFormComponent({
        schema,
        initialFormData: {
          checkbox: true,
        },
        liveValidate: 'onChange',
      });

      // Uncheck the checkbox
      await user.click(node.querySelector('input[type=checkbox]')!);

      expect(onChange).toHaveBeenLastCalledWith(
        expect.objectContaining({
          formData: { checkbox: false },
          errorSchema: {},
          errors: [],
        }),
        'root_checkbox',
      );
    });

    it('should validate AJV $data reference ', async () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: {
          email: {
            type: 'string',
            title: 'E-mail',
            format: 'email',
          },
          emailConfirm: {
            type: 'string',
            const: {
              $data: '/email',
            },
            title: 'Confirm e-mail',
            format: 'email',
          },
        },
      };
      const { node, rerender } = createFormComponent({
        schema,
        initialFormData: {
          email: 'Appie@hotmail.com',
          emailConfirm: 'wrong@wrong.com',
        },
        liveValidate: 'onChange',
      });

      // trigger the errors by submitting the form since initial render no longer shows them
      await submitForm(node, user);

      const errorMessages = node.querySelectorAll('#root_emailConfirm__error');
      expect(errorMessages).toHaveLength(1);

      rerender({
        schema,
        initialFormData: {
          email: 'Appie@hotmail.com',
          emailConfirm: 'Appie@hotmail.com',
        },
        liveValidate: 'onChange',
      });

      expect(node.querySelectorAll('#root_foo__error')).toHaveLength(0);
    });

    it('Check that when formData changes, the form should re-validate', async () => {
      const ref = createFormRef();
      const { node } = createFormComponent({
        ref,
        schema,
        initialFormData: {
          foo: null,
        },
        liveValidate: 'onChange',
      });

      // trigger the errors by submitting the form since initial render no longer shows them.
      // forceFireEvent=true: clicking the submit button focuses it, blurring any focused
      // field and firing onChange, which can mutate formData before the submit runs.
      await submitForm(node, user, true);

      const errorMessages = node.querySelectorAll('#root_foo__error');
      expect(errorMessages).toHaveLength(1);
      const errorMessageContent = node.querySelector('#root_foo__error .rjsf-error');
      expect(errorMessageContent).toHaveTextContent('must be string');

      act(() => handleOf(ref).setFieldValue('', { foo: 'test' }));

      expect(node.querySelectorAll('#root_foo__error')).toHaveLength(0);
    });

    it('raise an error and check if the error is displayed', async () => {
      const { node } = createFormComponent({
        schema,
        fields: {
          ObjectField: ObjectFieldTest,
        },
      });

      const inputs = node.querySelectorAll('.rjsf-field-string input[type=text]');
      await user.type(inputs[0], 'hello');

      const errorMessages = node.querySelectorAll('#root_foo__error');
      expect(errorMessages).toHaveLength(1);
      const errorMessageContent = node.querySelector('#root_foo__error .rjsf-error');
      expect(errorMessageContent).toHaveTextContent('Value must be "test"');
    });

    it('should not raise an error if value is correct', async () => {
      const { node } = createFormComponent({
        schema,
        fields: {
          ObjectField: ObjectFieldTest,
        },
      });

      const inputs = node.querySelectorAll('.rjsf-field-string input[type=text]');
      await user.type(inputs[0], 'test', {
        initialSelectionStart: 0,
        initialSelectionEnd: schemaDefaults.foo.length,
      });

      const errorMessages = node.querySelectorAll('#root_foo__error');
      expect(errorMessages).toHaveLength(0);
    });

    it('should clear an error if value is entered correctly', async () => {
      const { node } = createFormComponent({
        schema,
        fields: {
          ObjectField: ObjectFieldTest,
        },
      });

      const newValue = 'hello';
      const inputs = node.querySelectorAll('.rjsf-field-string input[type=text]');
      await user.type(inputs[0], newValue, {
        initialSelectionStart: 0,
        initialSelectionEnd: schemaDefaults.foo.length,
      });

      let errorMessages = node.querySelectorAll('#root_foo__error');
      expect(errorMessages).toHaveLength(1);
      const errorMessageContent = node.querySelector('#root_foo__error .rjsf-error');
      expect(errorMessageContent).toHaveTextContent('Value must be "test"');

      await user.type(inputs[0], 'test', {
        initialSelectionStart: 0,
        initialSelectionEnd: newValue.length,
      });

      errorMessages = node.querySelectorAll('#root_foo__error');
      expect(errorMessages).toHaveLength(0);
    });

    it('raise an error and check if the error is displayed using custom text widget', async () => {
      const { node } = createFormComponent({
        schema,
        widgets: {
          TextWidget: TextWidgetTest,
        },
      });

      const inputs = node.querySelectorAll('.rjsf-field-string input[type=text]');
      await user.type(inputs[0], 'hello');

      const errorMessages = node.querySelectorAll('#root_foo__error');
      expect(errorMessages).toHaveLength(1);
      const errorMessageContent = node.querySelector('#root_foo__error .rjsf-error');
      expect(errorMessageContent).toHaveTextContent('Value must be "test"');
    });

    it('should not raise an error if value is correct using custom text widget', async () => {
      const { node } = createFormComponent({
        schema,
        widgets: {
          TextWidget: TextWidgetTest,
        },
      });

      const inputs = node.querySelectorAll('.rjsf-field-string input[type=text]');
      await user.type(inputs[0], 'test', {
        initialSelectionStart: 0,
        initialSelectionEnd: schemaDefaults.foo.length,
      });

      const errorMessages = node.querySelectorAll('#root_foo__error');
      expect(errorMessages).toHaveLength(0);
    });

    it('should clear an error if value is entered correctly using custom text widget', async () => {
      const { node } = createFormComponent({
        schema,
        widgets: {
          TextWidget: TextWidgetTest,
        },
      });

      const newValue = 'hello';
      const inputs = node.querySelectorAll('.rjsf-field-string input[type=text]');
      await user.type(inputs[0], newValue, {
        initialSelectionStart: 0,
        initialSelectionEnd: schemaDefaults.foo.length,
      });

      let errorMessages = node.querySelectorAll('#root_foo__error');
      expect(errorMessages).toHaveLength(1);
      const errorMessageContent = node.querySelector('#root_foo__error .rjsf-error');
      expect(errorMessageContent).toHaveTextContent('Value must be "test"');

      await user.type(inputs[0], 'test', {
        initialSelectionStart: 0,
        initialSelectionEnd: newValue.length,
      });

      errorMessages = node.querySelectorAll('#root_foo__error');
      expect(errorMessages).toHaveLength(0);
    });

    it('should not copy errors when name has dotted-path similar to real property', async () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: {
          'Foo.Bar': {
            type: 'string',
            minLength: 5,
          },
          Foo: {
            type: 'object',
            properties: {
              Bar: {
                type: 'string',
                minLength: 2,
              },
            },
          },
        },
      };
      const formData = {
        'Foo.Bar': 'FooBar',
        Foo: {
          Bar: 'B',
        },
      };
      const { node } = createFormComponent({ schema, initialFormData: formData });
      // click submit
      await submitForm(node, user);
      const fooDotBarErrors = node.querySelectorAll('#root_Foo.Bar__error');
      expect(fooDotBarErrors).toHaveLength(0);
      const fooBarErrors = node.querySelectorAll('#root_Foo_Bar__error');
      expect(fooBarErrors).toHaveLength(1);
    });

    it.each<[string, RJSFSchema]>([
      ['false', { type: 'object', properties: { gone: false, k: { type: 'string' } } }],
      [
        'a $ref to false',
        {
          $defs: { Never: false },
          type: 'object',
          properties: { gone: { $ref: '#/$defs/Never' }, k: { type: 'string' } },
        },
      ],
      [
        'a chain of $refs to false',
        {
          $defs: { Never: false, Alias: { $ref: '#/$defs/Never' } },
          type: 'object',
          properties: { gone: { $ref: '#/$defs/Alias' }, k: { type: 'string' } },
        },
      ],
      [
        'an anyOf whose shown option is a $ref to false',
        {
          $defs: { Never: false },
          type: 'object',
          properties: { gone: { anyOf: [{ $ref: '#/$defs/Never' }, { type: 'string' }] }, k: { type: 'string' } },
        },
      ],
      ['only an empty not', { type: 'object', properties: { gone: { not: {} }, k: { type: 'string' } } }],
      [
        'a $ref to false with a title beside it',
        {
          $defs: { Never: false },
          type: 'object',
          properties: { gone: { $ref: '#/$defs/Never', title: 'Gone' }, k: { type: 'string' } },
        },
      ],
      [
        'an empty not with a title beside it',
        { type: 'object', properties: { gone: { title: 'Gone', not: {} }, k: { type: 'string' } } },
      ],
    ])('renders no field for a property that is %s (#6085)', (_, schema) => {
      const { node } = createFormComponent({ schema });
      expect(node).not.toHaveTextContent('Unsupported field schema');
      expect(node.querySelector('#root_gone')).toBeNull();
      expect(node.querySelector('#root_k')).not.toBeNull();
    });

    // A field with no type of its own that a branch turns `false` retrieves as only `not: {}`
    it.each<[string, RJSFSchema, string | undefined]>([
      ['an allOf entry that is false', { allOf: [false] }, undefined],
      ['an allOf entry that is a $ref to false', { allOf: [{ $ref: '#/$defs/Never' }] }, undefined],
      ['a then that is false', { if: { const: 'b' }, then: false }, 'b'],
      ['a then that is a $ref to false', { if: { const: 'b' }, then: { $ref: '#/$defs/Never' } }, 'b'],
      ['an else that is false', { if: { const: 'b' }, else: false }, 'a'],
      ['an else that is a $ref to false', { if: { const: 'b' }, else: { $ref: '#/$defs/Never' } }, 'a'],
      ['a title and an allOf entry that is false', { title: 'Gone', allOf: [false] }, undefined],
    ])('renders no field for an untyped property with %s (#6085)', (_, gone, value) => {
      const schema: RJSFSchema = {
        $defs: { Never: false },
        type: 'object',
        properties: { gone, k: { type: 'string' } },
      };
      const { node } = createFormComponent({ schema, formData: value === undefined ? {} : { gone: value } });
      expect(node).not.toHaveTextContent('Unsupported field schema');
      expect(node.querySelector('#root_gone')).toBeNull();
      expect(node.querySelector('#root_k')).not.toBeNull();
    });

    describe('a property that allows no value, with a control of its own (#6085)', () => {
      function TextField({ id, formData, fieldPath, onChange }: FieldProps) {
        return (
          <input id={id} value={toInputValue(formData)} onChange={(event) => onChange(event.target.value, fieldPath)} />
        );
      }
      const ofProperty = (gone: RJSFSchema | boolean): RJSFSchema => ({
        $defs: { Never: false, Alias: { $ref: '#/$defs/Never' } },
        type: 'object',
        properties: { gone, k: { type: 'string' } },
      });
      // Each with the property's value, if any, which no value of its own causes the schema to reject
      const declined: [string, RJSFSchema | boolean, string | undefined][] = [
        ['false', false, undefined],
        ['a $ref to false', { $ref: '#/$defs/Never' }, undefined],
        ['a chain of $refs to false', { $ref: '#/$defs/Alias' }, undefined],
        ['only an empty not', { not: {} }, undefined],
        ['an allOf entry that is false', { allOf: [false] }, undefined],
        ['an allOf entry that is a $ref to false', { allOf: [{ $ref: '#/$defs/Never' }] }, undefined],
        ['an else that is false, with no value', { if: { const: 'b' }, else: false }, undefined],
        ['an else that is false, with a value no value would change', { if: { const: 'b' }, else: false }, 'a'],
        ['an else that is a $ref to false', { if: { const: 'b' }, else: { $ref: '#/$defs/Never' } }, 'a'],
      ];
      // Each with the value the schema rejects, which without it allows some
      const rejectingOwn: [string, RJSFSchema | boolean, string][] = [
        ['a then that is false', { if: { const: 'b' }, then: false }, 'b'],
        ['a then that is a $ref to false', { if: { const: 'b' }, then: { $ref: '#/$defs/Never' } }, 'b'],
      ];

      it.each(declined)('renders nothing for a property with a ui:field that allows no value: %s', (_, gone, value) => {
        const { node } = createFormComponent({
          schema: ofProperty(gone),
          uiSchema: { gone: { 'ui:field': TextField } },
          formData: value === undefined ? {} : { gone: value },
        });
        expect(node.querySelector('#root_gone')).toBeNull();
        expect(node.querySelector('#root_k')).not.toBeNull();
      });

      it("labels the control of an option whose field the object's if makes allow no value for its own value", () => {
        const { node } = createFormComponent({
          schema: {
            type: 'object',
            properties: { x: { anyOf: [{ title: 'A' }, { title: 'B' }] } },
            if: { properties: { x: { const: 'b' } }, required: ['x'] },
            then: { properties: { x: { not: {} } } },
          },
          formData: { x: 'b' },
          useFallbackUiForUnsupportedType: true,
        });

        expect(node.querySelector('input#root_x')).not.toBeNull();
        expect(node.querySelector('label[for="root_x"]')).not.toBeNull();
      });

      it.each(declined.filter(([, , value]) => value === undefined))(
        'submits without a value for a ui:required property with a ui:field that renders nothing: %s',
        async (_, gone) => {
          const { node, onSubmit, onError } = createFormComponent({
            schema: ofProperty(gone),
            uiSchema: { gone: { 'ui:field': TextField, 'ui:required': true } },
            formData: {},
          });

          await submitForm(node, user);

          expect(onError).not.toHaveBeenCalled();
          expect(onSubmit).toHaveBeenCalled();
        },
      );

      it.each(declined)(
        'renders nothing for a property under the fallback UI that allows no value: %s',
        (_, gone, value) => {
          const { node } = createFormComponent({
            schema: ofProperty(gone),
            formData: value === undefined ? {} : { gone: value },
            useFallbackUiForUnsupportedType: true,
          });
          expect(node.querySelector('[id^="root_gone"]')).toBeNull();
        },
      );

      it.each(rejectingOwn)('keeps the ui:field of a property whose own value is rejected by %s', (_, gone, value) => {
        const { node } = createFormComponent({
          schema: ofProperty(gone),
          uiSchema: { gone: { 'ui:field': TextField } },
          formData: { gone: value },
        });
        expect(node.querySelector('input#root_gone')).toHaveValue(value);
      });

      it.each(rejectingOwn)(
        'keeps the fallback UI of a property whose own value is rejected by %s',
        (_, gone, value) => {
          const { node } = createFormComponent({
            schema: ofProperty(gone),
            formData: { gone: value },
            useFallbackUiForUnsupportedType: true,
          });
          expect(node).not.toHaveTextContent('Unsupported field schema');
          expect(node.querySelector('#root_gone__internalTypeSelector')).not.toBeNull();
        },
      );

      const str: RJSFSchema = { type: 'string' };
      it.each<[string, RJSFSchema, Record<string, string>]>([
        [
          'an else of the parent, as a sibling decides',
          {
            type: 'object',
            properties: { m: str },
            if: { properties: { m: { const: 'on' } }, required: ['m'] },
            then: { properties: { x: str } },
            else: { properties: { x: false } },
          },
          {},
        ],
        [
          'a dependencies option the sibling picks',
          {
            type: 'object',
            properties: { m: { enum: ['on', 'off'] } },
            dependencies: {
              m: {
                oneOf: [
                  { properties: { m: { const: 'on' }, x: str } },
                  { properties: { m: { const: 'off' }, x: false } },
                ],
              },
            },
          },
          { m: 'off' },
        ],
      ])('renders nothing for a property with a ui:field that %s makes false', (_, schema, formData) => {
        const { node } = createFormComponent({ schema, uiSchema: { x: { 'ui:field': TextField } }, formData });
        expect(node.querySelector('#root_x')).toBeNull();
        expect(node.querySelector('#root_m')).not.toBeNull();
      });

      it.each<[string, Record<string, string>, UiSchema]>([
        ['with a ui:field', {}, { x: { 'ui:field': TextField } }],
        ['with its own widget', {}, {}],
        ['holding a value', { x: 'a' }, {}],
      ])("renders nothing for a typed property a sibling's else makes false, %s", (_, formData, uiSchema) => {
        const { node } = createFormComponent({
          schema: {
            type: 'object',
            properties: { m: str, x: str },
            if: { properties: { m: { const: 'on' } }, required: ['m'] },
            else: { properties: { x: false } },
          },
          uiSchema,
          formData,
        });
        expect(node.querySelector('#root_x')).toBeNull();
        expect(node.querySelector('#root_m')).not.toBeNull();
      });

      it('keeps the input of a typed property that allows no value', () => {
        const { node } = createFormComponent({
          schema: ofProperty({ type: 'string', not: {} }),
          formData: { gone: 'a' },
        });
        expect(node.querySelector('input#root_gone')).toHaveValue('a');
      });

      it("keeps the ui:field of a property the parent's own if makes false for the property's own value", () => {
        const { node } = createFormComponent({
          schema: {
            type: 'object',
            properties: { x: str },
            if: { properties: { x: { const: 'b' } }, required: ['x'] },
            then: { properties: { x: false } },
          },
          uiSchema: { x: { 'ui:field': TextField } },
          formData: { x: 'b' },
        });
        expect(node.querySelector('input#root_x')).toHaveValue('b');
      });

      it("keeps a form's own FallbackField on a property whose own value is rejected", () => {
        const { node } = createFormComponent({
          schema: ofProperty({ if: { const: 'b' }, then: false }),
          fields: { FallbackField: TextField },
          formData: { gone: 'b' },
        });
        expect(node.querySelector('input#root_gone')).toHaveValue('b');
      });

      const turnsFalse = ofProperty({ if: { const: 'b' }, then: false, else: { type: 'string' } });
      async function typeB(node: Element) {
        const input = node.querySelector('input#root_gone');
        if (!input) {
          throw new Error('input#root_gone is not rendered');
        }
        await user.type(input, 'b', { initialSelectionStart: 0, initialSelectionEnd: 1 });
      }

      it('keeps the ui:field while the user types a value that turns a then false', async () => {
        const { node } = createFormComponent({
          schema: turnsFalse,
          uiSchema: { gone: { 'ui:field': TextField } },
          initialFormData: { gone: 'a' },
        });

        await typeB(node);

        expect(node.querySelector('input#root_gone')).toHaveValue('b');
      });

      it('keeps the fallback UI while the user types a value that turns a then false', async () => {
        const { node } = createFormComponent({
          schema: turnsFalse,
          initialFormData: { gone: 'a' },
          useFallbackUiForUnsupportedType: true,
        });

        await typeB(node);

        expect(node.querySelector('#root_gone__internalTypeSelector')).not.toBeNull();
        expect(node.querySelector('input#root_gone')).toHaveValue('b');
      });

      it('renders nothing, not the unsupported-field message, once the user types a value that turns a then false', async () => {
        const { node } = createFormComponent({ schema: turnsFalse, initialFormData: { gone: 'a' } });

        await typeB(node);

        expect(node).not.toHaveTextContent('Unsupported field schema');
        expect(node.querySelector('#root_gone')).toBeNull();
      });

      it.each(declined.filter(([, , value]) => value === undefined))(
        'leaves the label of an anyOf option that allows no value naming nothing by its for: %s',
        (_, option) => {
          const { node } = createFormComponent({
            schema: ofProperty({ anyOf: [option, { type: 'string' }] }),
            useFallbackUiForUnsupportedType: true,
          });
          expect(node.querySelector('label[for="root_gone"]')).toBeNull();
          expect(node.querySelector('#root_gone__internalTypeSelector')).toBeNull();
        },
      );

      describe('an untyped property with anyOf/oneOf options', () => {
        const options: RJSFSchema = {
          oneOf: [
            { title: 'A', type: 'object', properties: { a: str } },
            { title: 'B', type: 'object', properties: { b: str } },
          ],
        };

        it.each<[string, Record<string, unknown>]>([
          ['with no data', {}],
          ['holding the value its if requires', { x: { a: 'v' } }],
        ])('keeps its option selector where its own else is false, %s', (_, formData) => {
          const { node } = createFormComponent({
            schema: { type: 'object', properties: { x: { ...options, if: { required: ['a'] }, else: false } } },
            formData,
          });
          expect(node.querySelector('select#root_x__oneof_select')).not.toBeNull();
          expect(node.querySelector('input#root_x_a')).not.toBeNull();
        });

        it('keeps its option selector as the user clears the value its own if requires', async () => {
          const { node } = createFormComponent({
            schema: { type: 'object', properties: { x: { ...options, if: { required: ['a'] }, else: false } } },
            formData: { x: { a: 'v' } },
          });

          await user.clear(elementOf(node, 'input#root_x_a'));

          expect(node.querySelector('select#root_x__oneof_select')).not.toBeNull();
          expect(node.querySelector('input#root_x_a')).not.toBeNull();
        });

        it.each<[string, RJSFSchema]>([
          ['not: {}', { not: {} }],
          ['a $ref to false', { $ref: '#/$defs/Never' }],
        ])("keeps its option selector where a sibling's then gives it %s", (_, branch) => {
          const { node } = createFormComponent({
            schema: {
              $defs: { Never: false },
              type: 'object',
              properties: { m: str, x: options },
              if: { properties: { m: { const: 'on' } }, required: ['m'] },
              then: { properties: { x: branch } },
            },
            formData: { m: 'on' },
          });
          expect(node.querySelector('select#root_x__oneof_select')).not.toBeNull();
        });

        it("renders nothing where a sibling's then sets it to false", () => {
          const { node } = createFormComponent({
            schema: {
              type: 'object',
              properties: { m: str, x: options },
              if: { properties: { m: { const: 'on' } }, required: ['m'] },
              then: { properties: { x: false } },
            },
            formData: { m: 'on' },
          });
          expect(node.querySelector('select#root_x__oneof_select')).toBeNull();
          expect(node.querySelector('#root_m')).not.toBeNull();
        });

        it('reports a missing ui:required select of untyped constants on submit', async () => {
          const { node, onError, onSubmit } = createFormComponent({
            schema: {
              type: 'object',
              properties: {
                x: {
                  oneOf: [
                    { const: 'a', title: 'A' },
                    { const: 'b', title: 'B' },
                  ],
                },
                k: str,
              },
              if: { required: ['k'] },
              else: { properties: { x: { not: {} } } },
            },
            uiSchema: { x: { 'ui:required': true } },
            formData: {},
            noHtml5Validate: true,
          });
          expect(node.querySelector('select#root_x')).not.toBeNull();

          await submitForm(node, user);

          expect(onSubmit).not.toHaveBeenCalled();
          expect(onError).toHaveBeenCalledWith([
            expect.objectContaining({ property: '.x', message: "must have required property 'x'" }),
          ]);
        });
      });
    });
  });

  describe('fields ordering', () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        foo: { type: 'string' },
        bar: { type: 'string' },
        baz: { type: 'string' },
        qux: { type: 'string' },
      },
    };

    it('should use provided order', () => {
      const { node } = createFormComponent({
        schema,
        uiSchema: {
          'ui:order': ['baz', 'qux', 'bar', 'foo'],
        },
      });
      const labels = [].map.call(node.querySelectorAll('.rjsf-field > label'), (l: Element) => l.textContent);

      expect(labels).toEqual(['baz', 'qux', 'bar', 'foo']);
    });

    it('should insert unordered properties at wildcard position', () => {
      const { node } = createFormComponent({
        schema,
        uiSchema: {
          'ui:order': ['baz', '*', 'foo'],
        },
      });
      const labels = [].map.call(node.querySelectorAll('.rjsf-field > label'), (l: Element) => l.textContent);

      expect(labels).toEqual(['baz', 'bar', 'qux', 'foo']);
    });

    it('should use provided order also if order list contains extraneous properties', () => {
      const { node } = createFormComponent({
        schema,
        uiSchema: {
          'ui:order': ['baz', 'qux', 'bar', 'wut?', 'foo', 'huh?'],
        },
      });

      const labels = [].map.call(node.querySelectorAll('.rjsf-field > label'), (l: Element) => l.textContent);

      expect(labels).toEqual(['baz', 'qux', 'bar', 'foo']);
    });

    it('should insert unordered properties at the first wildcard when more than one is present', () => {
      const { node } = createFormComponent({
        schema,
        uiSchema: {
          'ui:order': ['baz', '*', 'bar', '*'],
        },
      });
      const labels = [].map.call(node.querySelectorAll('.rjsf-field > label'), (l: Element) => l.textContent);

      expect(labels).toEqual(['baz', 'foo', 'qux', 'bar']);
    });

    describe('an order without a wildcard that leaves declared properties out', () => {
      const consoleWarnSuppression = setupConsoleWarnSuppression();

      it('does not warn when the order has a wildcard to place them', () => {
        createFormComponent({ schema, uiSchema: { 'ui:order': ['baz', '*'] } });

        expect(consoleWarnSuppression.consoleSpy).not.toHaveBeenCalled();
      });

      it('renders them after the listed properties and warns once, naming the entry', () => {
        const { node } = createFormComponent({
          schema,
          uiSchema: {
            'ui:order': ['baz', 'bar'],
          },
        });
        const labels = [].map.call(node.querySelectorAll('.rjsf-field > label'), (l: Element) => l.textContent);

        expect(labels).toEqual(['baz', 'bar', 'foo', 'qux']);
        expect(consoleWarnSuppression.consoleSpy).toHaveBeenCalledExactlyOnceWith(
          `"root" sets a ui:order with no '*' that leaves out 'foo', 'qux'. The properties it leaves out render after ` +
            "the ones it lists, so list them, or add '*' where they should go. [ui-order-incomplete]",
        );
      });

      it('warns once, not once per row, for an array whose items entry leaves properties out', () => {
        const { node } = createFormComponent({
          schema: { type: 'array', items: schema },
          uiSchema: { items: { 'ui:order': ['qux'] } },
          initialFormData: [{}, {}, {}],
        });

        expect(node.querySelectorAll('#root_2_foo')).toHaveLength(1);
        expect(consoleWarnSuppression.consoleSpy).toHaveBeenCalledExactlyOnceWith(
          expect.stringMatching(
            /^"root_\[\]" \(\[\]\) sets a ui:order with no '\*' that leaves out 'foo', 'bar', 'baz'/,
          ),
        );
      });

      it('renders a key held under additionalProperties after the listed properties without warning', () => {
        const { node } = createFormComponent({
          schema: {
            type: 'object',
            properties: { foo: { type: 'string' }, bar: { type: 'string' } },
            additionalProperties: { type: 'string' },
          },
          uiSchema: {
            'ui:order': ['bar', 'foo'],
          },
          initialFormData: { foo: 'a', bar: 'b', extra: 'c' },
        });
        const inputIds = [].map.call(node.querySelectorAll('input'), (i: HTMLInputElement) => i.id);

        expect(inputIds).toEqual(['root_bar', 'root_foo', 'root_extra__key', 'root_extra']);
        expect(consoleWarnSuppression.consoleSpy).not.toHaveBeenCalled();
      });
    });

    it('should order referenced schema definitions', () => {
      const refSchema: RJSFSchema = {
        definitions: {
          testdef: { type: 'string' },
        },
        type: 'object',
        properties: {
          foo: { $ref: '#/definitions/testdef' },
          bar: { $ref: '#/definitions/testdef' },
        },
      };

      const { node } = createFormComponent({
        schema: refSchema,
        uiSchema: {
          'ui:order': ['bar', 'foo'],
        },
      });
      const labels = [].map.call(node.querySelectorAll('.rjsf-field > label'), (l: Element) => l.textContent);

      expect(labels).toEqual(['bar', 'foo']);
    });

    it('should order referenced object schema definition properties', () => {
      const refSchema: RJSFSchema = {
        definitions: {
          testdef: {
            type: 'object',
            properties: {
              foo: { type: 'string' },
              bar: { type: 'string' },
            },
          },
        },
        type: 'object',
        properties: {
          root: { $ref: '#/definitions/testdef' },
        },
      };

      const { node } = createFormComponent({
        schema: refSchema,
        uiSchema: {
          root: {
            'ui:order': ['bar', 'foo'],
          },
        },
      });
      const labels = [].map.call(node.querySelectorAll('.rjsf-field > label'), (l: Element) => l.textContent);

      expect(labels).toEqual(['bar', 'foo']);
    });

    it('should render the widget with the expected id', () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: {
          foo: { type: 'string' },
          bar: { type: 'string' },
        },
      };

      const { node } = createFormComponent({
        schema,
        uiSchema: {
          'ui:order': ['bar', 'foo'],
        },
      });

      const ids = [].map.call(node.querySelectorAll('input[type=text]'), (node: Element) => node.id);
      expect(ids).toEqual(['root_bar', 'root_foo']);
    });
  });

  describe('Title', () => {
    const TitleFieldTemplate = (props: TitleFieldProps) => <div id={`title-${props.title}`} />;

    const templates = { TitleFieldTemplate };

    it('should pass field name to TitleFieldTemplate if there is no title', () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: {
          object: {
            type: 'object',
            properties: {},
          },
        },
      };

      const { node } = createFormComponent({ schema, templates });
      expect(node.querySelector('#title-object')).not.toBeNull();
    });

    it('should pass schema title to TitleFieldTemplate', () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: {},
        title: 'test',
      };

      const { node } = createFormComponent({ schema, templates });
      expect(node.querySelector('#title-test')).not.toBeNull();
    });

    it('should pass empty schema title to TitleFieldTemplate', () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: {},
        title: '',
      };
      const { node } = createFormComponent({ schema, templates });
      expect(node.querySelector('#title-')).toBeNull();
    });
  });

  describe('additionalProperties', () => {
    const schema: RJSFSchema = {
      type: 'object',
      additionalProperties: {
        type: 'string',
      },
    };
    const namedByPattern: RJSFSchema = {
      type: 'object',
      patternProperties: { '^[a-z][a-zA-Z]+$': { type: 'string' } },
    };
    const forbidsUnmatched: RJSFSchema = { ...namedByPattern, additionalProperties: false };

    // `rjsf.css` lines the key's input up with the value's by grid rows, so the description is drawn in the value column
    // alone
    it("draws the value's description once, in the value column", () => {
      const { node } = createFormComponent({
        schema: { type: 'object', additionalProperties: { type: 'string', description: 'about the value' } },
        initialFormData: { foo: 'x' },
      });

      expect(screen.getByText('about the value')).toHaveAttribute('id', 'root_foo__description');
      expect(node.querySelector('.rjsf-additional-property-value .rjsf-field-description')).toBeInTheDocument();
      expect(screen.getByRole('textbox', { name: 'foo' })).toHaveAccessibleDescription('about the value');
    });

    it("renders a custom DescriptionFieldTemplate once for an additional property's value", () => {
      function DescriptionFieldTemplate({ id, description }: DescriptionFieldProps) {
        return (
          <details id={id} className='custom-description'>
            <summary>More</summary>
            {description}
          </details>
        );
      }
      const { node } = createFormComponent({
        schema: { type: 'object', additionalProperties: { type: 'string', description: 'about the value' } },
        uiSchema: { additionalProperties: { 'ui:DescriptionFieldTemplate': DescriptionFieldTemplate } },
        initialFormData: { foo: 'x' },
      });

      const descriptions = node.querySelectorAll('.custom-description');
      expect(descriptions).toHaveLength(1);
      expect(descriptions[0].closest('.rjsf-additional-property-value')).not.toBeNull();
    });

    async function renameKey(node: ParentNode, from: string, to: string) {
      const keyInput = elementOf(node, `#root_${from}__key`);
      await user.clear(keyInput);
      await user.type(keyInput, to);
      await user.tab();
    }

    it('should automatically add a property field if in formData', () => {
      const { node } = createFormComponent({
        schema,
        initialFormData: { first: 1 },
      });

      expect(node.querySelectorAll('.rjsf-field-string')).toHaveLength(1);
    });

    it('should resolve if/then conditions for an existing additionalProperties entry that is a $ref (issue #4266)', () => {
      const recursiveSchema: RJSFSchema = {
        definitions: {
          property: {
            type: 'object',
            properties: {
              type: { type: 'string', enum: ['string', 'object'], default: 'string' },
            },
            required: ['type'],
            if: { properties: { type: { const: 'object' } } },
            then: {
              properties: {
                properties: { $ref: '#/definitions/properties' },
              },
            },
          },
          properties: {
            type: 'object',
            additionalProperties: {
              default: { type: 'string' },
              $ref: '#/definitions/property',
            },
          },
        },
        $ref: '#/definitions/property',
      };

      const { node } = createFormComponent({
        schema: recursiveSchema,
        initialFormData: {
          type: 'object',
          properties: {
            inner: { type: 'object', properties: {} },
          },
        },
      });

      // If the `if`/`then` condition on the $ref'd `property` definition was resolved, the nested
      // `inner.properties` object field should be rendered.
      expect(node.querySelector('#root_properties_inner_properties')).not.toBeNull();
    });

    it('stops at the cycle for a recursive key that the patternProperties match', () => {
      const recursiveSchema: RJSFSchema = {
        $ref: '#/definitions/node',
        definitions: {
          node: {
            type: 'object',
            properties: { child: { $ref: '#/definitions/node' }, name: { type: 'string' } },
            patternProperties: { '^child': { title: 'Child' } },
          },
        },
      };
      const { node } = createFormComponent({ schema: recursiveSchema });

      // Merging `child` with the pattern that matches it is left undone, so the `$ref` stays inside an `allOf` where
      // `SchemaField` cannot see it. Without the cycle flag on that `allOf` the key nests until the heap is gone
      const expandButton = elementOf(node, '#root_child__expand', HTMLButtonElement);
      expect(expandButton).not.toBeNull();
      expect(expandButton).toHaveTextContent('Expand Cycle');
      expect(node.querySelector('#root_name')).not.toBeNull();
    });

    it('uiSchema title should not affect additionalProperties', () => {
      const { node } = createFormComponent({
        schema,
        uiSchema: {
          additionalProperties: {
            'ui:title': 'CustomName',
          },
        },
        initialFormData: {
          property1: 'test',
        },
      });
      const labels = node.querySelectorAll('label.rjsf-field-label');
      expect(labels[0]).toHaveTextContent('property1 Key');
      expect(labels[1]).toHaveTextContent('property1');
    });

    it('uiSchema title should update additionalProperties object title', () => {
      const objectSchema: RJSFSchema = {
        type: 'object',
        properties: {
          main: {
            type: 'object',
            properties: {},
            additionalProperties: {
              type: 'object',
              title: 'propTitle',
              properties: {
                firstName: {
                  type: 'string',
                  title: 'First name',
                },
              },
            },
          },
        },
      };

      const { node } = createFormComponent({
        schema: objectSchema,
        uiSchema: {
          main: {
            additionalProperties: {
              'ui:title': 'CustomName',
            },
          },
        },
        initialFormData: {
          main: {
            property1: {
              firstName: 'hello',
            },
          },
        },
      });
      const labels = [...node.querySelectorAll('label.rjsf-field-label')].map((n) => n.textContent);
      expect(labels).toContain('property1 Key');
      const objectTitle = node.querySelector('.rjsf-additional-property-value legend');
      expect(objectTitle).toHaveTextContent('CustomName');
    });

    it('shows the schema title of an additionalProperties object as its heading when no ui:title names it', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'object',
          additionalProperties: { type: 'object', title: 'Entry', properties: { name: { type: 'string' } } },
        },
        initialFormData: { property1: { name: 'hello' } },
      });

      expect(node.querySelector('.rjsf-additional-property-value legend')).toHaveTextContent('Entry');
    });

    it('should not throw validation errors if additionalProperties is undefined', async () => {
      const undefinedAPSchema: RJSFSchema = {
        ...schema,
        properties: { second: { type: 'string' } },
      };
      delete undefinedAPSchema.additionalProperties;
      const { node, onSubmit, onError } = createFormComponent({
        schema: undefinedAPSchema,
        initialFormData: { nonschema: 1 },
      });

      await submitForm(node, user);
      expectToHaveBeenCalledWithFormData(onSubmit, { nonschema: 1 }, true);

      expect(onError).not.toHaveBeenCalled();
    });

    it('should throw a validation error if additionalProperties is false', async () => {
      const { node, onSubmit, onError } = createFormComponent({
        schema: {
          ...schema,
          additionalProperties: false,
          properties: { second: { type: 'string' } },
        },
        initialFormData: { nonschema: 1 },
      });
      await submitForm(node, user);
      expect(onSubmit).not.toHaveBeenCalled();
      expect(onError).toHaveBeenLastCalledWith([
        {
          message: 'must NOT have additional properties',
          name: 'additionalProperties',
          params: { additionalProperty: 'nonschema' },
          property: '',
          schemaPath: '#/additionalProperties',
          stack: 'must NOT have additional properties',
          title: '',
        },
      ]);
    });

    it('should still obey properties if additionalProperties is defined', () => {
      const { node } = createFormComponent({
        schema: {
          ...schema,
          properties: {
            definedProperty: {
              type: 'string',
            },
          },
        },
      });

      expect(node.querySelectorAll('.rjsf-field-string')).toHaveLength(1);
    });

    it('should render a label for the additional property key', () => {
      const { node } = createFormComponent({
        schema,
        initialFormData: { first: 1 },
      });

      expect(node.querySelector("[for='root_first__key']")).toHaveTextContent('first Key');
    });

    it("names the additional property key's input by its label where ui:label: false hides it", () => {
      const { node } = createFormComponent({
        schema,
        uiSchema: { additionalProperties: { 'ui:label': false } },
        initialFormData: { first: 1 },
      });

      expect(node.querySelector("[for='root_first__key']")).toBeNull();
      expect(screen.getByRole('textbox', { name: 'first Key' })).toHaveAttribute('id', 'root_first__key');
    });

    it('should render a label for the additional property key if additionalProperties is true', () => {
      const { node } = createFormComponent({
        schema: { ...schema, additionalProperties: true },
        initialFormData: { first: 1 },
      });

      expect(node.querySelector("[for='root_first__key']")).toHaveTextContent('first Key');
    });

    it('should not render a label for the additional property key if additionalProperties is false', () => {
      const { node } = createFormComponent({
        schema: { ...schema, additionalProperties: false },
        initialFormData: { first: 1 },
      });

      expect(node.querySelector("[for='root_first__key']")).toBeNull();
    });

    it('should render a text input for the additional property key', () => {
      const { node } = createFormComponent({
        schema,
        initialFormData: { first: 1 },
      });

      expect(node.querySelector('#root_first__key')).toHaveValue('first');
    });

    it('should render a label for the additional property value', () => {
      const { node } = createFormComponent({
        schema,
        initialFormData: { first: 1 },
      });

      expect(node.querySelector("[for='root_first']")).toHaveTextContent('first');
    });

    it('should render a text input for the additional property value', () => {
      const { node } = createFormComponent({
        schema,
        initialFormData: { first: 1 },
      });

      expect(node.querySelector('#root_first')).toHaveValue('1');
    });

    it('should rename formData key if key input is renamed', async () => {
      const { node, onChange } = createFormComponent({
        schema,
        initialFormData: { first: 1 },
      });

      const textNode = elementOf(node, '#root_first__key');
      await user.clear(textNode);
      await user.type(textNode, 'newFirst');
      await user.tab();

      expectToHaveBeenCalledWithFormData(onChange, { newFirst: 1, first: undefined }, 'root');
    });

    // The data can't say a declared property's value came from a rename, so the label can't depend on one: it would
    // differ after a remount of the same data
    it("should label a key renamed onto a declared property, and its widget's parts, by that property's title", async () => {
      const { node } = createFormComponent({
        schema: {
          type: 'object',
          properties: { end: { type: 'string', format: 'date', title: 'End date' } },
          additionalProperties: { type: 'string', format: 'date', title: 'Date' },
        },
        uiSchema: { end: { 'ui:widget': 'alt-date' }, additionalProperties: { 'ui:widget': 'alt-date' } },
        initialFormData: { start: '2020-05-03', other: '2021-06-04' },
      });

      const expectLabelledByTitle = () => {
        expect(node.querySelector(`#${fieldLabelId('root_end')}`)?.textContent).toBe('End date');
        expect(screen.getByRole('combobox', { name: 'End date, year' })).toBeInTheDocument();
      };

      await renameKey(node, 'start', 'end');
      expectLabelledByTitle();

      await renameKey(node, 'other', 'other2');
      expectLabelledByTitle();
    });

    function RowsKeyedByName({ properties }: ObjectFieldTemplateProps) {
      return (
        <div>
          {properties.map((property) => (
            <div key={property.name}>{property.content}</div>
          ))}
        </div>
      );
    }

    it('should move focus to a renamed field a template remounts by keying its rows by name', async () => {
      const { node } = createFormComponent({
        schema,
        templates: { ObjectFieldTemplate: RowsKeyedByName },
        initialFormData: { a: 'one' },
      });

      await renameKey(node, 'a', 'b');

      expect(elementOf(node, '#root_b')).toHaveFocus();
    });

    it('keeps a remounted array item collapsed when restoring focus after a rename', async () => {
      const { node } = createFormComponent({
        schema: { type: 'object', additionalProperties: { type: 'array', items: { type: 'string' } } },
        uiSchema: { additionalProperties: { 'ui:options': { showCollapseButton: true, autoCollapse: true } } },
        templates: { ObjectFieldTemplate: RowsKeyedByName },
        initialFormData: { a: ['one'] },
      });

      await renameKey(node, 'a', 'b');

      const item = elementOf(node, 'details', HTMLDetailsElement);
      expect(item.open).toBe(false);
      expect(elementOf(item, 'summary')).toHaveFocus();
    });

    // The template draws no element carrying the object's id, so only its key input and its fields' controls are found
    it.each<[string, RJSFSchema, string]>([
      ['an input', { type: 'object', properties: { inner: { type: 'string' } } }, '#root_b_inner'],
      ['a select', { type: 'object', properties: { inner: { type: 'string', enum: ['x', 'y'] } } }, '#root_b_inner'],
      [
        'its option selector',
        {
          anyOf: [
            { title: 'one', type: 'object', properties: { inner: { type: 'string' } } },
            { title: 'two', type: 'object', properties: { other: { type: 'string' } } },
          ],
        },
        '#root_b__anyof_select',
      ],
    ])(
      'should move focus past the key input to %s in an object value a template remounts by keying its rows by name',
      async (_, value, focused) => {
        const { node } = createFormComponent({
          schema: { type: 'object', additionalProperties: value },
          templates: { ObjectFieldTemplate: RowsKeyedByName },
          initialFormData: { a: { inner: 'x' } },
        });

        await renameKey(node, 'a', 'b');

        expect(elementOf(node, focused)).toHaveFocus();
      },
    );

    it('should move focus into a renamed object value a template remounts, not a field before it named after its key', async () => {
      const { node } = createFormComponent({
        schema: {
          type: 'object',
          properties: { b_x: { type: 'string' } },
          additionalProperties: { type: 'object', properties: { inner: { type: 'string' } } },
        },
        templates: { ObjectFieldTemplate: RowsKeyedByName },
        initialFormData: { b_x: 'y', a: { inner: 'x' } },
      });

      await renameKey(node, 'a', 'b');

      expect(elementOf(node, '#root_b_inner')).toHaveFocus();
    });

    // A declared property has no key input to tell its fields from a sibling's named after it, so focus stays on the page
    it('should not move focus to a field named after a declared object a template remounts a key renamed onto', async () => {
      const objectValue: RJSFSchema = { type: 'object', properties: { inner: { type: 'string' } } };
      const { node } = createFormComponent({
        schema: {
          type: 'object',
          properties: { b_x: { type: 'string' }, b: objectValue },
          additionalProperties: objectValue,
        },
        templates: { ObjectFieldTemplate: RowsKeyedByName },
        initialFormData: { b_x: 'y', a: { inner: 'x' } },
      });

      await renameKey(node, 'a', 'b');

      expect(document.body).toHaveFocus();
    });

    const dateSchema: RJSFSchema = {
      type: 'object',
      properties: { end: { type: 'string', format: 'date', title: 'End date' }, note: { type: 'string' } },
      additionalProperties: { type: 'string', format: 'date' },
    };
    const altDateUiSchema: UiSchema = {
      end: { 'ui:widget': 'alt-date' },
      additionalProperties: { 'ui:widget': 'alt-date' },
    };

    describe('when a key is renamed onto a declared property', () => {
      async function typeKey(node: ParentNode) {
        const keyInput = elementOf(node, '#root_start__key');
        await user.clear(keyInput);
        await user.type(keyInput, 'end');
      }

      it('should move focus heading for its value input to the declared field', async () => {
        const { node } = createFormComponent({ schema: dateSchema, initialFormData: { start: '2020-05-03' } });

        await renameKey(node, 'start', 'end');

        expect(elementOf(node, '#root_end')).toHaveFocus();
      });

      it("should move focus to the first part of a declared field that isn't one control", async () => {
        const { node } = createFormComponent({
          schema: dateSchema,
          uiSchema: altDateUiSchema,
          initialFormData: { start: '2020-05-03' },
        });

        await renameKey(node, 'start', 'end');

        expect(screen.getByRole('combobox', { name: 'End date, year' })).toHaveFocus();
      });

      it.each<[string, RJSFSchema, unknown, string]>([
        ['object', { type: 'object', properties: { inner: { type: 'string' } } }, { inner: 'one' }, '#root_end_inner'],
        ['array', { type: 'array', items: { type: 'string' } }, ['one'], '#root_end_0'],
      ])('should move focus to the first control of a declared %s field', async (_, value, data, firstControl) => {
        const { node } = createFormComponent({
          schema: { type: 'object', properties: { end: value }, additionalProperties: value },
          initialFormData: { start: data },
        });

        await renameKey(node, 'start', 'end');

        expect(elementOf(node, firstControl)).toHaveFocus();
      });

      it.each<[string, RJSFSchema, unknown, string]>([
        ['object', { type: 'object', properties: { inner: { type: 'string' } } }, { inner: 'one' }, '#root_end_inner'],
        ['array', { type: 'array', items: { type: 'string' } }, ['one'], '#root_end_0'],
      ])(
        "should move focus to the first control of a declared %s field whose group isn't a fieldset",
        async (_, value, data, firstControl) => {
          // As a theme's group that is no `<fieldset>` renders it, carrying the field's id
          const DivObject = ({ id, properties }: ObjectFieldTemplateProps) => (
            <div id={id} role='group'>
              {properties.map((property) => property.content)}
            </div>
          );
          const DivArray = ({ id, items }: ArrayFieldTemplateProps) => (
            <div id={id} role='group'>
              {items}
            </div>
          );
          const { node } = createFormComponent({
            schema: { type: 'object', properties: { end: value }, additionalProperties: value },
            templates: { ObjectFieldTemplate: DivObject, ArrayFieldTemplate: DivArray },
            initialFormData: { start: data },
          });

          await renameKey(node, 'start', 'end');

          expect(elementOf(node, firstControl)).toHaveFocus();
        },
      );

      it('should move focus to a declared field a template remounts by keying its rows by name', async () => {
        const { node } = createFormComponent({
          schema: dateSchema,
          templates: { ObjectFieldTemplate: RowsKeyedByName },
          initialFormData: { start: '2020-05-03' },
        });

        await renameKey(node, 'start', 'end');

        expect(elementOf(node, '#root_end')).toHaveFocus();
      });

      it('should move focus to a field the anyOf option declaring the name renders', async () => {
        const { node } = createFormComponent({
          schema: {
            type: 'object',
            additionalProperties: { type: 'string' },
            anyOf: [{ properties: { declared: { type: 'string' } } }],
          },
          initialFormData: { start: 'one' },
        });

        await renameKey(node, 'start', 'declared');

        expect(elementOf(node, '#root_declared')).toHaveFocus();
      });

      it('should leave focus on the control the user moved it to', async () => {
        const { node } = createFormComponent({ schema: dateSchema, initialFormData: { start: '2020-05-03' } });

        await typeKey(node);
        await user.click(elementOf(node, '#root_note'));

        expect(elementOf(node, '#root_note')).toHaveFocus();
      });

      it('should not take focus when the user clicked away from every control', async () => {
        const { node } = createFormComponent({ schema: dateSchema, initialFormData: { start: '2020-05-03' } });

        await typeKey(node);
        await user.click(document.body);

        expect(node.querySelector('#root_end')).not.toBeNull();
        expect(document.body).toHaveFocus();
      });
    });

    describe('when a key was renamed before another one', () => {
      // An alt-date holds a part it can't yet make a date of itself, so only an instance that survives still has it
      it.each([
        ['an additional property', 'renamed', 'renamed, year'],
        ['a declared property', 'end', 'End date, year'],
      ])('should keep the instance of %s', async (_, target, yearName) => {
        const { node } = createFormComponent({
          schema: dateSchema,
          uiSchema: altDateUiSchema,
          initialFormData: { start: '', other: '' },
        });
        await renameKey(node, 'start', target);
        const year = screen.getByRole<HTMLSelectElement>('combobox', { name: yearName });
        await user.selectOptions(year, year.options[1]);
        const pickedYear = year.value;

        await renameKey(node, 'other', 'other2');

        expect(screen.getByRole('combobox', { name: yearName })).toBe(year);
        expect(year).toHaveValue(pickedYear);
      });

      it('should keep each instance when properties swap names', async () => {
        const { node } = createFormComponent({
          schema,
          initialFormData: { a: 'one', b: 'two' },
        });
        const one = elementOf(node, '#root_a');
        const two = elementOf(node, '#root_b');

        await renameKey(node, 'a', 'temporary');
        await renameKey(node, 'b', 'a');
        await renameKey(node, 'temporary', 'b');

        expect(elementOf(node, '#root_b')).toBe(one);
        expect(elementOf(node, '#root_a')).toBe(two);
      });

      it('should not collide React keys when properties keep taking a name a renamed property left', async () => {
        const consoleError = vi.spyOn(console, 'error');
        const { node } = createFormComponent({
          schema,
          initialFormData: { a: 'one', b: 'two', c: 'three' },
        });
        const one = elementOf(node, '#root_a');
        const two = elementOf(node, '#root_b');
        const three = elementOf(node, '#root_c');

        await renameKey(node, 'a', 'first');
        await renameKey(node, 'b', 'a');
        await renameKey(node, 'a', 'second');
        await renameKey(node, 'c', 'a');

        expect(elementOf(node, '#root_first')).toBe(one);
        expect(elementOf(node, '#root_second')).toBe(two);
        expect(elementOf(node, '#root_a')).toBe(three);
        expect(consoleError).not.toHaveBeenCalled();
        consoleError.mockRestore();
      });

      it('should keep the instance of a property added under a name a removed property took its key from', async () => {
        const { node } = createFormComponent({
          schema,
          initialFormData: { newKey: 'one' },
        });
        await renameKey(node, 'newKey', 'renamed');
        await user.click(elementOf(node, '.rjsf-object-property-expand'));
        const added = elementOf(node, '#root_newKey');

        await user.click(node.querySelectorAll('.rjsf-object-property-remove')[0]);

        expect(node.querySelector('#root_renamed')).toBeNull();
        expect(elementOf(node, '#root_newKey')).toBe(added);
      });

      it('should keep the instance of a property holding a variant of the key a removed property held', async () => {
        const { node } = createFormComponent({
          schema,
          initialFormData: { newKey: 'one' },
        });
        await renameKey(node, 'newKey', 'first');
        await user.click(elementOf(node, '.rjsf-object-property-expand'));
        await renameKey(node, 'newKey', 'second');
        await user.click(elementOf(node, '.rjsf-object-property-expand'));
        const added = elementOf(node, '#root_newKey');

        await user.click(node.querySelectorAll('.rjsf-object-property-remove')[1]);

        expect(node.querySelector('#root_second')).toBeNull();
        expect(elementOf(node, '#root_newKey')).toBe(added);
      });

      it('should keep the instance of a property when a rename takes the name of a removed one', async () => {
        const { node } = createFormComponent({
          schema,
          initialFormData: { newKey: 'one' },
        });
        await renameKey(node, 'newKey', 'renamed');
        await user.click(elementOf(node, '.rjsf-object-property-expand'));
        const added = elementOf(node, '#root_newKey');
        await user.click(node.querySelectorAll('.rjsf-object-property-remove')[0]);
        await user.click(elementOf(node, '.rjsf-object-property-expand'));

        await renameKey(node, 'newKey-1', 'renamed');

        expect(elementOf(node, '#root_newKey')).toBe(added);
      });
    });

    it('should keep the instance of a renamed property under a parent field that stores the rename later', async () => {
      function DeferringField(props: FieldProps) {
        const { ObjectField: Field } = props.registry.fields;
        return (
          <Field
            {...props}
            onChange={(...change: Parameters<FieldProps['onChange']>) => {
              setTimeout(() => props.onChange(...change));
            }}
          />
        );
      }
      const { node } = createFormComponent({
        schema,
        uiSchema: { 'ui:field': DeferringField },
        initialFormData: { a: 'one' },
      });
      const value = elementOf(node, '#root_a');

      await renameKey(node, 'a', 'b');

      await waitFor(() => expect(node.querySelector('#root_b')).toBe(value));
      expect(value).toHaveFocus();
    });

    it('should not move focus for a key blurred unrenamed when a later move changes its path', async () => {
      const { node } = createFormComponent({
        schema: { type: 'array', items: { type: 'object', additionalProperties: { type: 'string' } } },
        initialFormData: [{ a: 'one', b: 'two' }, { c: 'three' }],
      });
      await user.click(elementOf(node, '#root_0_a__key'));
      await user.click(node.querySelectorAll('.rjsf-object-property-remove')[1]);

      const moveDown = elementOf(node, '.rjsf-array-item-move-down');
      await user.click(moveDown);

      expect(elementOf(node, '#root_1_a')).not.toHaveFocus();
    });

    it('should not move focus for a refused rename when a later move changes its path', async () => {
      const { node } = createFormComponent({
        schema: { type: 'array', items: { type: 'object', additionalProperties: { type: 'string' } } },
        initialFormData: [{ a: 'one', b: 'two' }, { c: 'three' }],
        transformChange: (next, previous) =>
          Array.isArray(next) && next.some((item) => isPlainObject(item) && 'refused' in item) ? previous : next,
      });
      const keyInput = elementOf(node, '#root_0_a__key');
      await user.clear(keyInput);
      await user.type(keyInput, 'refused');
      await user.click(node.querySelectorAll('.rjsf-object-property-remove')[1]);

      const moveDown = elementOf(node, '.rjsf-array-item-move-down');
      await user.click(moveDown);

      expect(elementOf(node, '#root_1_a')).not.toHaveFocus();
    });

    // A `JSON.parse()`d `__proto__` key is a property like any other, which a rename must neither drop nor turn into
    // the renamed object's prototype
    it('should keep a sibling named __proto__ as that property when a key is renamed', async () => {
      const { node, onChange } = createFormComponent({
        schema,
        initialFormData: JSON.parse('{"__proto__": "kept", "first": "renamed"}'),
      });

      const textNode = elementOf(node, '#root_first__key');
      await user.clear(textNode);
      await user.type(textNode, 'newFirst');
      await user.tab();

      const { formData } = onChange.mock.lastCall![0];
      expect(Object.getPrototypeOf(formData)).toBe(Object.prototype);
      expect(Object.getOwnPropertyDescriptor(formData, '__proto__')?.value).toBe('kept');
      expect(formData.newFirst).toBe('renamed');
    });

    it('should keep the value of a key renamed to __proto__ under that property', async () => {
      const { node, onChange } = createFormComponent({ schema, initialFormData: { first: 'kept' } });

      const textNode = elementOf(node, '#root_first__key');
      await user.clear(textNode);
      await user.type(textNode, '__proto__');
      await user.tab();

      const { formData } = onChange.mock.lastCall![0];
      expect(Object.getPrototypeOf(formData)).toBe(Object.prototype);
      expect(Object.getOwnPropertyDescriptor(formData, '__proto__')?.value).toBe('kept');
    });

    it('should retain and display user-input data if key-value pair has a title present in the schema when renaming key', async () => {
      const { node, onChange } = createFormComponent({
        schema: {
          type: 'object',
          additionalProperties: {
            title: 'Custom title',
            type: 'string',
          },
        },
        initialFormData: { 'Custom title': 1 },
      });

      const textNode = elementOf(node, '#root_Custom-_20title__key');
      await user.clear(textNode);
      await user.type(textNode, 'Renamed custom title');
      await user.tab();

      expectToHaveBeenCalledWithFormData(onChange, { 'Renamed custom title': 1 }, 'root');

      const keyInput = node.querySelector('#root_Renamed-_20custom-_20title__key');
      expect(keyInput).toHaveValue('Renamed custom title');

      const keyInputLabel = node.querySelector('label[for="root_Renamed-_20custom-_20title__key"]');
      expect(keyInputLabel).toHaveTextContent('Renamed custom title Key');
    });

    it('should retain object title when renaming key', async () => {
      const { node } = createFormComponent({
        schema: {
          title: 'Object title',
          type: 'object',
          additionalProperties: {
            type: 'string',
          },
        },
        initialFormData: { 'Custom title': 1 },
      });

      const textNode = elementOf(node, '#root_Custom-_20title__key');
      await user.clear(textNode);
      await user.type(textNode, 'Renamed custom title');
      await user.tab();

      const title = node.querySelector('#root__title');
      expect(title).toHaveTextContent('Object title');
    });

    it('should keep order of renamed key-value pairs while renaming key', async () => {
      const { node, onChange } = createFormComponent({
        schema,
        initialFormData: { first: 1, second: 2, third: 3 },
      });

      const textNode = elementOf(node, '#root_second__key');
      await user.clear(textNode);
      await user.type(textNode, 'newSecond');
      await user.tab();

      expectToHaveBeenCalledWithFormData(onChange, { first: 1, newSecond: 2, third: 3 }, 'root');
    });

    it('should keep a numeric pattern property in place when renaming its key', async () => {
      const { node } = createFormComponent({
        schema: {
          type: 'object',
          patternProperties: {
            '(.*?)': { type: 'string' },
          },
        },
        initialFormData: { first: 'one', second: 'two' },
      });

      const textNode = elementOf(node, '#root_second__key');
      await user.clear(textNode);
      await user.type(textNode, '1');
      await user.tab();

      const propertyKeys = [...node.querySelectorAll<HTMLInputElement>('input[id$="__key"]')].map(
        (input) => input.value,
      );
      expect(propertyKeys).toEqual(['first', '1']);
    });

    it('should keep a renamed property editable when its new key matches no pattern', async () => {
      const { node, onChange } = createFormComponent({
        schema: {
          type: 'object',
          patternProperties: { '^a': { type: 'string' } },
        },
        initialFormData: { abc: 'hello' },
      });

      const textNode = elementOf(node, '#root_abc__key');
      await user.clear(textNode);
      await user.type(textNode, 'xyz');
      await user.tab();

      expectToHaveBeenCalledWithFormData(onChange, { xyz: 'hello' }, 'root');
      expect(node.querySelector('#root_xyz')).toHaveValue('hello');
      expect(node.querySelector('.rjsf-field-null')).toBeNull();
    });

    it('should say on its row that a renamed key is forbidden, until it is renamed to an allowed one', async () => {
      const { node } = createFormComponent({ schema: forbidsUnmatched, initialFormData: { abc: 'hello' } });
      expect(fieldErrorsById(node)).toEqual({});

      await renameKey(node, 'abc', 'a');
      expect(fieldErrorsById(node)).toEqual({ root_a: ['The key "a" is not allowed here'] });

      await renameKey(node, 'a', 'abc');
      expect(fieldErrorsById(node)).toEqual({});
    });

    it.each(['additionalProperties', 'unevaluatedProperties'])(
      'should say on its row that a key the data is loaded with is forbidden by %s false, before any interaction',
      (keyword) => {
        const { node } = createFormComponent({
          schema: { ...namedByPattern, [keyword]: false },
          initialFormData: { abc: 'hello', a: 'forbidden' },
        });
        expect(fieldErrorsById(node)).toEqual({ root_a: ['The key "a" is not allowed here'] });
      },
    );

    it('should mark the key input of a forbidden key invalid and describe it by the message', () => {
      const { node } = createFormComponent({ schema: forbidsUnmatched, initialFormData: { a: 'forbidden' } });
      const keyInput = elementOf(node, '#root_a__key');
      expect(keyInput).toHaveAttribute('aria-invalid', 'true');
      expect(keyInput).toHaveAttribute('aria-describedby', 'root_a__error');
      expect(elementOf(node, '#root_a__error')).toHaveTextContent('The key "a" is not allowed here');
    });

    it('should leave the key input of an allowed key unmarked while its row shows errors about its value', () => {
      const { node } = createFormComponent({
        schema: { type: 'object', additionalProperties: { type: 'string' } },
        initialFormData: { foo: 'a' },
        extraErrors: { foo: { __errors: ['Too short'] } },
      });
      expect(fieldErrorsById(node)).toEqual({ root_foo: ['Too short'] });
      const keyInput = elementOf(node, '#root_foo__key');
      expect(keyInput).not.toHaveAttribute('aria-invalid');
      expect(keyInput).not.toHaveAttribute('aria-describedby');
    });

    // The add button can only pick a name the patterns match from a `propertyNames.enum`, so the `newKey` it falls back
    // to is forbidden, and saying so straight away is what tells the user to rename it before submitting
    it('should say on its row that the key the add button picks is forbidden, before it is renamed', async () => {
      const { node } = createFormComponent({
        schema: { type: 'object', patternProperties: { '^x_': { type: 'string' } }, additionalProperties: false },
      });
      await user.click(elementOf(node, '.rjsf-object-property-expand'));
      expect(fieldErrorsById(node)).toEqual({ root_newKey: ['The key "newKey" is not allowed here'] });
    });

    it('should say on its row that a key a false pattern matches is forbidden, whatever the other patterns allow', () => {
      const { node } = createFormComponent({
        schema: { type: 'object', patternProperties: { ...namedByPattern.patternProperties, '^x': false } },
        initialFormData: { abc: 'hello', xyz: 'forbidden' },
      });
      expect(fieldErrorsById(node)).toEqual({ root_xyz: ['The key "xyz" is not allowed here'] });
    });

    // ajv8 reports a false pattern on the key itself, so its row shows that message beside its own, after it
    it("should show the validator's message about a key a false pattern matches ahead of saying it is forbidden", async () => {
      const { node } = createFormComponent({
        schema: { type: 'object', patternProperties: { '^x': false } },
        initialFormData: { xyz: 1 },
      });
      await submitForm(node, user);
      expect(fieldErrorsById(node)).toEqual({
        root_xyz: ['boolean schema is false', 'The key "xyz" is not allowed here'],
      });
    });

    it('should say on its row that a key the selected oneOf option forbids is forbidden, though the object allows it', () => {
      const { node } = createFormComponent({
        schema: {
          ...namedByPattern,
          additionalProperties: { type: 'string' },
          oneOf: [
            { title: 'closed', properties: { kind: { type: 'string', const: 'closed' } }, additionalProperties: false },
          ],
        },
        initialFormData: { kind: 'closed', a: 'forbidden' },
      });
      expect(fieldErrorsById(node)).toEqual({ root_a: ['The key "a" is not allowed here'] });
    });

    // An object whose only extra-key keyword is a `false` takes no extra keys, so the key has no row to say it on
    it.each<[string, RJSFSchema]>([
      [
        'unevaluatedProperties false',
        { type: 'object', properties: { abc: { type: 'string' } }, unevaluatedProperties: false },
      ],
      [
        'the selected oneOf option, beside options of its own',
        {
          type: 'object',
          additionalProperties: true,
          oneOf: [
            {
              properties: { abc: { type: 'string' } },
              additionalProperties: false,
              oneOf: [{ properties: { y: { type: 'string' } } }, { properties: { z: { type: 'number' } } }],
            },
          ],
        },
      ],
    ])('should render neither a row nor the message for an extra key of an object closed by %s', (_, schema) => {
      const { node } = createFormComponent({ schema, initialFormData: { abc: 'hello', a: 'forbidden' } });
      expect(node.querySelector('#root_a__key')).toBeNull();
      expect(fieldErrorsById(node)).toEqual({});
    });

    it('should keep the errors a forbidden key already has, ahead of saying it is forbidden', () => {
      const { node } = createFormComponent({
        schema: forbidsUnmatched,
        initialFormData: { a: 'forbidden' },
        extraErrors: { a: { __errors: ['Rejected by the server'] } },
      });
      expect(fieldErrorsById(node)).toEqual({
        root_a: ['Rejected by the server', 'The key "a" is not allowed here'],
      });
    });

    // The check reads the object joined with the option it shows, so the closed option beside it must not forbid a key
    // for the open option too
    it('should not call a key forbidden that the selected oneOf option allows', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'object',
          additionalProperties: { type: 'string' },
          oneOf: [
            { title: 'open', properties: { kind: { type: 'string', const: 'open' } } },
            { title: 'closed', properties: { kind: { type: 'string', const: 'closed' } }, additionalProperties: false },
          ],
        },
        initialFormData: { kind: 'open', extra: 'x' },
      });
      expect(node.querySelector('#root_extra')).toHaveValue('x');
      expect(fieldErrorsById(node)).toEqual({});
    });

    it.each<[string, RJSFSchema]>([
      ['names no additionalProperties', {}],
      ['allows additionalProperties', { additionalProperties: true }],
      ['describes unevaluatedProperties', { unevaluatedProperties: { type: 'string' } }],
    ])('should not call a key matching no pattern forbidden when the schema %s', (_, keyword) => {
      const { node } = createFormComponent({
        schema: { ...namedByPattern, ...keyword },
        initialFormData: { a: 'hello' },
      });
      expect(node.querySelector('#root_a')).toHaveValue('hello');
      expect(fieldErrorsById(node)).toEqual({});
    });

    it('should re-seed an untouched new property when it is renamed onto a pattern of another type', async () => {
      // The add button has to seed the property before the user has picked its name, and the generic `newKey` matches
      // no pattern, so the seed is the `New Value` an undescribed name takes. Renaming it onto a name the numeric
      // pattern describes is the next thing anyone filling in a patterns-only object does, and that string is a value
      // the number field the rename brings up cannot show
      const { node, onChange } = createFormComponent({
        schema: { type: 'object', patternProperties: { '^[a-z]+$': { type: 'number' } } },
      });

      await user.click(node.querySelector('.rjsf-object-property-expand')!);
      expectToHaveBeenCalledWithFormData(onChange, { newKey: 'New Value' }, 'root');

      const keyInput = elementOf(node, '#root_newKey__key');
      await user.clear(keyInput);
      await user.type(keyInput, 'abc');
      await user.tab();

      expectToHaveBeenCalledWithFormData(onChange, { abc: 0, newKey: undefined }, 'root');
      expect(node.querySelector('#root_abc')).toHaveValue('0');
    });

    it('should re-seed an untouched new property when it is renamed, outside a Form whose parent stores each change', async () => {
      const schema: RJSFSchema = { type: 'object', patternProperties: { '^[a-z]+$': { type: 'number' } } };
      const registry = getTestRegistry(schema);
      const { SchemaField } = registry.fields;
      const reported: unknown[] = [];
      function Parent() {
        const [data, setData] = useState<GenericObjectType>({});
        return (
          <SchemaField
            schema={schema}
            id='root'
            name=''
            fieldPath={ROOT_FIELD_PATH}
            formData={data}
            errorSchema={{}}
            registry={registry}
            onBlur={noop}
            onFocus={noop}
            disabled={false}
            readonly={false}
            autofocus={false}
            required={false}
            onChange={(value) => {
              reported.push(value);
              if (isObject(value)) {
                setData(value);
              }
            }}
          />
        );
      }
      const { container } = render(<Parent />);

      await user.click(elementOf(container, '.rjsf-object-property-expand'));
      const keyInput = elementOf(container, '#root_newKey__key');
      await user.clear(keyInput);
      await user.type(keyInput, 'abc');
      await user.tab();

      expect(reported.at(-1)).toEqual({ abc: 0 });
    });

    // A cycle can enter its `$ref`s anywhere the option is resolved, not only at its top, so each wrapping is a route
    // back that the seed has to stop at
    it.each<{ route: string; wrap: (ref: string) => RJSFSchema }>([
      { route: 'a bare $ref', wrap: (ref) => ({ $ref: ref }) },
      { route: 'an allOf', wrap: (ref) => ({ allOf: [{ $ref: ref }] }) },
      {
        route: 'an allOf beside another $ref',
        wrap: (ref) => ({ allOf: [{ $ref: '#/definitions/s' }, { $ref: ref }] }),
      },
      { route: 'an if/then', wrap: (ref) => ({ if: true, then: { $ref: ref } }) },
    ])(
      'should seed a new property whose options lead back to each other through $route, without recursing forever',
      async ({ wrap }) => {
        const { node, onChange } = createFormComponent({
          schema: {
            definitions: {
              e: { anyOf: [wrap('#/definitions/t'), { type: 'null' }] },
              t: { anyOf: [wrap('#/definitions/e'), { type: 'string' }] },
              s: { title: 'shared' },
            },
            type: 'object',
            additionalProperties: { $ref: '#/definitions/e' },
          },
        });

        await user.click(elementOf(node, '.rjsf-object-property-expand'));

        expect(onChange).toHaveBeenLastCalledWith(
          expect.objectContaining({ formData: { newKey: 'New Value' } }),
          expect.anything(),
        );
      },
    );

    it('should keep a value the user entered when the renamed key is described by another schema', async () => {
      // The seed is the form's to replace until the user enters something; what they entered is theirs to keep, even
      // where the schema describing the new name would have seeded something else
      const { node, onChange } = createFormComponent({
        schema: { type: 'object', patternProperties: { '^[a-z]+$': { type: 'number' } } },
      });

      await user.click(node.querySelector('.rjsf-object-property-expand')!);
      const valueInput = node.querySelector('#root_newKey')!;
      await user.clear(valueInput);
      await user.type(valueInput, 'typed');

      const keyInput = elementOf(node, '#root_newKey__key');
      await user.clear(keyInput);
      await user.type(keyInput, 'abc');
      await user.tab();

      expectToHaveBeenCalledWithFormData(onChange, { abc: 'typed', newKey: undefined }, 'root');
    });

    it('should keep the value the form mounted with when a property is renamed onto a defaulted schema', async () => {
      // The property was never added here, so there is no seed of the form's to replace: its `0` merely equals what
      // the schema describing its old name would seed, as any `0`, `false`, `{}` or defaulted value does
      const { node, onChange } = createFormComponent({
        schema: {
          type: 'object',
          additionalProperties: { type: 'number' },
          patternProperties: { '^pct_': { type: 'number', default: 50 } },
        },
        initialFormData: { score: 0 },
      });

      const keyInput = elementOf(node, '#root_score__key');
      await user.clear(keyInput);
      await user.type(keyInput, 'pct_score');
      await user.tab();

      expectToHaveBeenCalledWithFormData(onChange, { pct_score: 0, score: undefined }, 'root');
    });

    it('should keep a value the user typed over the seed when the key is renamed', async () => {
      // The value equals the seed again, having been typed back to it, but the property's history says it was changed
      // after it was added, which is what leaves the value the user's rather than the form's
      const { node, onChange } = createFormComponent({
        schema: {
          type: 'object',
          additionalProperties: { type: 'number' },
          patternProperties: { '^s_': { type: 'string' } },
        },
      });

      await user.click(node.querySelector('.rjsf-object-property-expand')!);
      const valueInput = node.querySelector('#root_newKey')!;
      await user.clear(valueInput);
      await user.type(valueInput, '7');
      await user.clear(valueInput);
      await user.type(valueInput, '0');

      const keyInput = elementOf(node, '#root_newKey__key');
      await user.clear(keyInput);
      await user.type(keyInput, 's_x');
      await user.tab();

      expectToHaveBeenCalledWithFormData(onChange, { s_x: 0, newKey: undefined }, 'root');
    });

    /** A form whose parent writes over the data an edit leaves, the way a parent can once the form owns its data: from
     * `onChange`, through the form's handle. `writeOver` returns the data to write, or `undefined` to keep the edit
     */
    function renderWritingParent(
      schema: RJSFSchema,
      writeOver: (edit: GenericObjectType) => GenericObjectType | undefined,
    ) {
      const ref = createFormRef<GenericObjectType>();
      const { node } = createFormComponent({
        ref,
        schema,
        onChange: ({ formData }: IChangeEvent) => {
          const written = isPlainObject(formData) ? writeOver(formData) : undefined;
          if (written) {
            handleOf(ref).setFieldValue('', written);
          }
        },
      });
      return { node, readData: () => handleOf(ref).getFormData() };
    }

    it('should keep a value a parent wrote over the seed when the key is renamed', async () => {
      // A parent may write a value of its own over what the add button seeded, and that value is no more the form's
      // to replace on a rename than one the user typed
      const { node, readData } = renderWritingParent(
        {
          type: 'object',
          additionalProperties: { type: 'string' },
          patternProperties: { '^num': { type: 'number' } },
        },
        (edit) =>
          'newKey' in edit && edit.newKey !== 'the parent wrote this'
            ? { ...edit, newKey: 'the parent wrote this' }
            : undefined,
      );

      await user.click(elementOf(node, '.rjsf-object-property-expand'));
      expect(readData()).toEqual({ newKey: 'the parent wrote this' });

      const keyInput = elementOf(node, '#root_newKey__key');
      await user.clear(keyInput);
      await user.type(keyInput, 'num1');
      await user.tab();

      expect(readData()).toEqual({ num1: 'the parent wrote this' });
    });

    it('should re-seed an untouched new property after a rename the parent put back', async () => {
      // The record under the old name stays until the data says which of the two names the property holds: a parent
      // that puts the old name back leaves the property, still holding the seed, where it was, and moving the record
      // would leave it with no history to re-seed from
      const { node, readData } = renderWritingParent(
        { type: 'object', patternProperties: { '^[0-9]+$': { type: 'number' } } },
        (edit) => ('abc' in edit ? { newKey: 'New Value' } : undefined),
      );

      await user.click(elementOf(node, '.rjsf-object-property-expand'));
      expect(readData()).toEqual({ newKey: 'New Value' });

      await renameKey(node, 'newKey', 'abc');
      expect(readData()).toEqual({ newKey: 'New Value' });

      await renameKey(node, 'newKey', '12');
      expect(readData()).toEqual({ '12': 0 });
    });

    it('should re-seed an untouched new property after a change the parent wrote the seed back over', async () => {
      // A parent that writes the seed back over a change leaves the property holding what the add button wrote:
      // nothing else has written to it, so the rename re-seeds it as it would one the user never touched
      const { node, readData } = renderWritingParent(
        {
          type: 'object',
          additionalProperties: { type: 'string' },
          patternProperties: { '^num': { type: 'number' } },
        },
        (edit) =>
          edit.newKey !== undefined && edit.newKey !== 'New Value' ? { ...edit, newKey: 'New Value' } : undefined,
      );

      await user.click(elementOf(node, '.rjsf-object-property-expand'));
      expect(readData()).toEqual({ newKey: 'New Value' });

      await user.type(input(node, 'root_newKey'), 'typed');
      expect(readData()).toEqual({ newKey: 'New Value' });

      const keyInput = elementOf(node, '#root_newKey__key');
      await user.clear(keyInput);
      await user.type(keyInput, 'num1');
      await user.tab();

      expect(readData()).toEqual({ num1: 0 });
    });

    it('should re-seed an untouched new property after transformChange refused a change to it', async () => {
      // The refused change never reaches the data, so the property still holds what the add button wrote
      const ref = createFormRef<GenericObjectType>();
      const { node } = createFormComponent({
        ref,
        schema: {
          type: 'object',
          additionalProperties: { type: 'string' },
          patternProperties: { '^num': { type: 'number' } },
        },
        transformChange: (next, previous) =>
          isPlainObject(next) &&
          isPlainObject(previous) &&
          'newKey' in next &&
          'newKey' in previous &&
          next.newKey !== previous.newKey
            ? previous
            : next,
      });

      await user.click(elementOf(node, '.rjsf-object-property-expand'));
      await user.type(input(node, 'root_newKey'), 'typed');
      expect(handleOf(ref).getFormData()).toEqual({ newKey: 'New Value' });

      const keyInput = elementOf(node, '#root_newKey__key');
      await user.clear(keyInput);
      await user.type(keyInput, 'num1');
      await user.tab();

      expect(handleOf(ref).getFormData()).toEqual({ num1: 0 });
    });

    it('should keep a property in its place when transformChange refuses its rename with a copy of the data before', async () => {
      const ref = createFormRef<GenericObjectType>();
      const { node } = createFormComponent({
        ref,
        schema: { type: 'object', additionalProperties: { type: 'string' } },
        initialFormData: { first: 'a', second: 'b' },
        transformChange: (next, previous) =>
          isPlainObject(next) && 'renamed' in next && isPlainObject(previous) ? { ...previous } : next,
      });

      const keyInput = elementOf(node, '#root_first__key');
      await user.clear(keyInput);
      await user.type(keyInput, 'renamed');
      await user.tab();

      expect(handleOf(ref).getFormData()).toEqual({ first: 'a', second: 'b' });
      expect([...node.querySelectorAll('input[id$="__key"]')].map((keyField) => keyField.id)).toEqual([
        'root_first__key',
        'root_second__key',
      ]);
    });

    it('should keep the instance of the last renamed property when transformChange refuses another rename', async () => {
      const ref = createFormRef<GenericObjectType>();
      const { node } = createFormComponent({
        ref,
        schema: { type: 'object', additionalProperties: { type: 'string' } },
        initialFormData: { A: 'a', C: 'c' },
        transformChange: (next, previous) => (isPlainObject(next) && 'D' in next ? previous : next),
      });
      const keyA = elementOf(node, '#root_A__key');
      await user.clear(keyA);
      await user.type(keyA, 'B');
      await user.tab();
      const valueB = elementOf(node, '#root_B');

      const keyC = elementOf(node, '#root_C__key');
      await user.clear(keyC);
      await user.type(keyC, 'D');
      await user.tab();

      expect(handleOf(ref).getFormData()).toEqual({ B: 'a', C: 'c' });
      // The same element: the refused rename did not move the React key the accepted one gave the property
      expect(elementOf(node, '#root_B')).toBe(valueB);
    });

    it('should keep the instance of the last renamed property when transformChange refuses an add', async () => {
      const ref = createFormRef<GenericObjectType>();
      const { node } = createFormComponent({
        ref,
        schema: { type: 'object', additionalProperties: { type: 'string' } },
        initialFormData: { newKey: 'a' },
        transformChange: (next, previous) =>
          isPlainObject(next) && isPlainObject(previous) && Object.keys(next).length > Object.keys(previous).length
            ? previous
            : next,
      });
      const keyInput = elementOf(node, '#root_newKey__key');
      await user.clear(keyInput);
      await user.type(keyInput, 'foo');
      await user.tab();
      const valueFoo = elementOf(node, '#root_foo');

      await user.click(elementOf(node, '.rjsf-object-property-expand'));

      expect(handleOf(ref).getFormData()).toEqual({ foo: 'a' });
      // The same element: the refused add did not take the React key the rename gave the property
      expect(elementOf(node, '#root_foo')).toBe(valueFoo);
    });

    it('should keep a property in its place when transformChange refuses its rename', async () => {
      const ref = createFormRef<GenericObjectType>();
      const { node } = createFormComponent({
        ref,
        schema: { type: 'object', additionalProperties: { type: 'string' } },
        initialFormData: { first: 'a', second: 'b' },
        transformChange: (next, previous) => (isPlainObject(next) && 'renamed' in next ? previous : next),
      });

      const keyInput = elementOf(node, '#root_first__key');
      await user.clear(keyInput);
      await user.type(keyInput, 'renamed');
      await user.tab();

      expect(handleOf(ref).getFormData()).toEqual({ first: 'a', second: 'b' });
      expect([...node.querySelectorAll('input[id$="__key"]')].map((keyField) => keyField.id)).toEqual([
        'root_first__key',
        'root_second__key',
      ]);
    });

    it('should keep a property in its place when transformChange rewrites the name it is renamed to', async () => {
      const ref = createFormRef<GenericObjectType>();
      const { node } = createFormComponent({
        ref,
        schema: { type: 'object', additionalProperties: { type: 'string' } },
        initialFormData: { first: 'a', second: 'b' },
        transformChange: (next) =>
          isPlainObject(next)
            ? Object.fromEntries(Object.entries(next).map(([key, value]) => [key.toLowerCase(), value]))
            : next,
      });

      const keyInput = elementOf(node, '#root_first__key');
      await user.clear(keyInput);
      await user.type(keyInput, 'RENAMED');
      await user.tab();

      expect(handleOf(ref).getFormData()).toEqual({ renamed: 'a', second: 'b' });
      expect([...node.querySelectorAll('input[id$="__key"]')].map((keyField) => keyField.id)).toEqual([
        'root_renamed__key',
        'root_second__key',
      ]);
    });

    it('should give the renamed property its own instance when transformChange puts the old name back', async () => {
      const ref = createFormRef<GenericObjectType>();
      const consoleError = vi.spyOn(console, 'error');
      const { node } = createFormComponent({
        ref,
        schema: { type: 'object', additionalProperties: { type: 'string' } },
        initialFormData: { A: 'a' },
        transformChange: (next) => (isPlainObject(next) && !('A' in next) ? { ...next, A: '' } : next),
      });
      const valueA = elementOf(node, '#root_A');

      const keyInput = elementOf(node, '#root_A__key');
      await user.clear(keyInput);
      await user.type(keyInput, 'B');
      await user.tab();

      expect(handleOf(ref).getFormData()).toEqual({ B: 'a', A: '' });
      expect(elementOf(node, '#root_B')).toHaveValue('a');
      expect(elementOf(node, '#root_A')).toBe(valueA);
      expect(consoleError).not.toHaveBeenCalled();
      consoleError.mockRestore();
    });

    it('should keep a property in its place when transformChange refuses its removal', async () => {
      const ref = createFormRef<GenericObjectType>();
      const { node } = createFormComponent({
        ref,
        schema: { type: 'object', additionalProperties: { type: 'string' } },
        initialFormData: { first: 'a', second: 'b', third: 'c' },
        transformChange: (next, previous) => (isPlainObject(next) && !('first' in next) ? previous : next),
      });

      await user.click(node.querySelectorAll('.rjsf-object-property-remove')[0]);

      expect(handleOf(ref).getFormData()).toEqual({ first: 'a', second: 'b', third: 'c' });
      expect([...node.querySelectorAll('input[id$="__key"]')].map((keyField) => keyField.id)).toEqual([
        'root_first__key',
        'root_second__key',
        'root_third__key',
      ]);
    });

    it('should render a property added again after its removal last when a parent field stores the removal later', async () => {
      // Passes every change on a microtask later, as a parent field that debounces `onChange` does, so the form still
      // holds the removed property when the removal is sent
      function DeferringField(props: FieldProps<GenericObjectType>) {
        const { ObjectField: ObjectFieldComponent } = props.registry.fields;
        return (
          <ObjectFieldComponent
            {...props}
            onChange={(value, fieldPath, errorSchema, id) =>
              queueMicrotask(() => props.onChange(value, fieldPath, errorSchema, id))
            }
          />
        );
      }
      const ref = createFormRef<GenericObjectType>();
      const { node } = createFormComponent({
        ref,
        schema: { type: 'object', additionalProperties: { type: 'string' } },
        uiSchema: { 'ui:field': DeferringField },
      });
      const addButton = () => elementOf(node, '.rjsf-object-property-expand');
      await user.click(addButton());
      await user.click(addButton());

      await user.click(node.querySelectorAll('.rjsf-object-property-remove')[0]);
      await user.click(addButton());

      expect(Object.keys(handleOf(ref).getFormData() ?? {})).toEqual(['newKey-1', 'newKey']);
      expect([...node.querySelectorAll('input[id$="__key"]')].map((keyField) => keyField.id)).toEqual([
        'root_newKey-1__key',
        'root_newKey__key',
      ]);
    });

    it('should seed from the uiSchema entry of a declared name a property is renamed onto', async () => {
      // The field the declared name brings up reads `uiSchema.count`, so seeding through `uiSchema.additionalProperties`
      // would hand that number field the `ui:initialValue` written for the string the other keys hold
      const { node, onChange } = createFormComponent({
        schema: {
          type: 'object',
          properties: { count: { type: 'number' } },
          additionalProperties: { type: 'string' },
        },
        uiSchema: { additionalProperties: { 'ui:initialValue': 'AP' } },
      });

      await user.click(node.querySelector('.rjsf-object-property-expand')!);
      expectToHaveBeenCalledWithFormData(onChange, { newKey: 'AP' }, 'root');

      const keyInput = elementOf(node, '#root_newKey__key');
      await user.clear(keyInput);
      await user.type(keyInput, 'count');
      await user.tab();

      expectToHaveBeenCalledWithFormData(onChange, { count: 0, newKey: undefined }, 'root');
      expect(node.querySelector('#root_count')).toHaveValue('0');
    });

    it('should seed from the uiSchema entry of the written option the shown option of a rebuilt list was built from (#5930)', async () => {
      // The object shows B×C, at 2 of the list its allOf rebuilds, which reads the entry of B, at 1 of its own list.
      // The entry arrives after mount, since one there at mount would have filled the declared property in already
      const schema: RJSFSchema = {
        type: 'object',
        additionalProperties: { type: 'string' },
        oneOf: [
          { properties: { a: { type: 'string' }, c: { type: 'string' } } },
          { properties: { bb: { type: 'string' }, bz: { type: 'string' } } },
        ],
        allOf: [{ oneOf: [{ properties: { c: { type: 'string' } } }, { properties: { d: { type: 'string' } } }] }],
      };
      const formData = { bb: 'y', c: 'z' };
      const { node, onChange, rerender } = createFormComponent({
        schema,
        uiSchema: { additionalProperties: { 'ui:initialValue': 'AP' } },
        initialFormData: formData,
      });
      rerender({
        schema,
        uiSchema: {
          additionalProperties: { 'ui:initialValue': 'AP' },
          oneOf: [{}, { bz: { 'ui:initialValue': 'from B' } }],
        },
        initialFormData: formData,
      });

      await user.click(node.querySelector('.rjsf-object-property-expand')!);
      const keyInput = elementOf(node, '#root_newKey__key');
      await user.clear(keyInput);
      await user.type(keyInput, 'bz');
      await user.tab();

      expectToHaveBeenCalledWithFormData(onChange, { bb: 'y', c: 'z', bz: 'from B', newKey: undefined }, 'root');
    });

    it('should seed from the uiSchema entry of a declared name whose schema equals the additionalProperties one', async () => {
      // The seed is read for the new name whether or not the two names' schemas differ: a declared name with an equal
      // schema still brings up its own `uiSchema` entry, whose `ui:initialValue` the renamed property takes. The
      // entry arrives after mount, since one there at mount would have filled the declared property in already
      const schema: RJSFSchema = {
        type: 'object',
        properties: { note: { type: 'string' } },
        additionalProperties: { type: 'string' },
      };
      const { node, onChange, rerender } = createFormComponent({
        schema,
        uiSchema: { additionalProperties: { 'ui:initialValue': 'AP' } },
      });
      rerender({
        schema,
        uiSchema: { note: { 'ui:initialValue': 'from note' }, additionalProperties: { 'ui:initialValue': 'AP' } },
      });

      await user.click(node.querySelector('.rjsf-object-property-expand')!);
      expectToHaveBeenCalledWithFormData(onChange, { newKey: 'AP' }, 'root');

      const keyInput = elementOf(node, '#root_newKey__key');
      await user.clear(keyInput);
      await user.type(keyInput, 'note');
      await user.tab();

      expectToHaveBeenCalledWithFormData(onChange, { note: 'from note', newKey: undefined }, 'root');
      expect(node.querySelector('#root_note')).toHaveValue('from note');
    });

    it('should seed from the shown option entry merged over the object entry of a name both declare (#6019)', async () => {
      // The name renders in the object's field with the option's entry merged over the object's, so the seed reads the
      // same. The entry arrives after mount, since one there at mount would have filled the declared property in already
      const schema: RJSFSchema = {
        type: 'object',
        properties: { note: { type: 'string' } },
        additionalProperties: { type: 'string' },
        oneOf: [{ properties: { note: { type: 'string' } } }],
      };
      const { node, onChange, rerender } = createFormComponent({
        schema,
        uiSchema: { additionalProperties: { 'ui:initialValue': 'AP' } },
      });
      rerender({
        schema,
        uiSchema: {
          note: { 'ui:initialValue': 'from note' },
          additionalProperties: { 'ui:initialValue': 'AP' },
          oneOf: [{ note: { 'ui:initialValue': 'from option' } }],
        },
      });

      await user.click(node.querySelector('.rjsf-object-property-expand')!);
      const keyInput = elementOf(node, '#root_newKey__key');
      await user.clear(keyInput);
      await user.type(keyInput, 'note');
      await user.tab();

      expectToHaveBeenCalledWithFormData(onChange, { note: 'from option', newKey: undefined }, 'root');
      expect(node.querySelectorAll('#root_note')).toHaveLength(1);
    });

    it('should seed from the ui:definitions entry of the option a then shows for a name only the option declares', async () => {
      // resolveUiSchema() doesn't reach an option a then offers, but MultiSchemaField renders the name with its
      // ui:definitions entry, so the seed reads the same. The entry arrives after mount, since one there at mount would
      // have filled the declared property in already
      const schema: RJSFSchema = {
        type: 'object',
        definitions: { R: { properties: { note: { type: 'string' } } } },
        additionalProperties: { type: 'string' },
        if: true,
        then: { oneOf: [{ $ref: '#/definitions/R' }] },
      };
      const { node, onChange, rerender } = createFormComponent({
        schema,
        uiSchema: { additionalProperties: { 'ui:initialValue': 'AP' } },
      });
      rerender({
        schema,
        uiSchema: {
          additionalProperties: { 'ui:initialValue': 'AP' },
          'ui:definitions': { '#/definitions/R': { note: { 'ui:initialValue': 'from definition' } } },
        },
      });

      await user.click(node.querySelector('.rjsf-object-property-expand')!);
      const keyInput = elementOf(node, '#root_newKey__key');
      await user.clear(keyInput);
      await user.type(keyInput, 'note');
      await user.tab();

      expectToHaveBeenCalledWithFormData(onChange, { note: 'from definition', newKey: undefined }, 'root');
    });

    it('should re-seed an untouched new property from the declared schema when it is renamed onto a declared name', async () => {
      // The key input is free text, so a property can be renamed onto a name the object's own `properties` declare,
      // and the field that name then renders is the declared property's. Reading `additionalProperties` for that name
      // instead would leave the `New Value` string in the declared number field
      const { node, onChange } = createFormComponent({
        schema: {
          type: 'object',
          properties: { count: { type: 'number' } },
          additionalProperties: { type: 'string' },
        },
      });

      await user.click(node.querySelector('.rjsf-object-property-expand')!);
      expectToHaveBeenCalledWithFormData(onChange, { newKey: 'New Value' }, 'root');

      const keyInput = elementOf(node, '#root_newKey__key');
      await user.clear(keyInput);
      await user.type(keyInput, 'count');
      await user.tab();

      expectToHaveBeenCalledWithFormData(onChange, { count: 0, newKey: undefined }, 'root');
      expect(node.querySelector('#root_count')).toHaveValue('0');
    });

    it('should keep the stubbed schema identifier so a field registered under it renders the property', async () => {
      // A custom field by `$id` applies to any sub-schema carrying that `$id`, an `additionalProperties` schema
      // included, so every property it describes is rendered by that field
      function IdField() {
        return <div id='by-id'>by id</div>;
      }
      const { node } = createFormComponent({
        schema: { type: 'object', additionalProperties: { $id: '/schemas/my-id', type: 'string' } },
        fields: { '/schemas/my-id': IdField },
        initialFormData: { a: 'x', b: 'y' },
      });

      expect(node.querySelectorAll('#by-id')).toHaveLength(2);
    });

    it('should render a key only an unselected oneOf option declares as a removable property', async () => {
      // The option on screen declares no `b`, so nothing in the option renders one, and leaving it unstubbed would
      // leave its value in the form data with no field to edit or remove it with
      const { node } = createFormComponent({
        schema: {
          type: 'object',
          additionalProperties: { type: 'string' },
          oneOf: [
            { title: 'A', properties: { kind: { const: 'a' }, a: { type: 'string' } } },
            { title: 'B', properties: { kind: { const: 'b' }, b: { type: 'string' } } },
          ],
        },
        initialFormData: { kind: 'a', b: 'keep me' },
      });

      expect(node.querySelector('#root_b')).toHaveValue('keep me');
      expect(node.querySelector('#root_b__key')).toHaveValue('b');
      // The discriminator both options declare is the option's to render, so it takes no second field
      expect(node.querySelectorAll('#root_kind')).toHaveLength(1);
      expect(node.querySelector('#root_kind__key')).toBeNull();
    });

    it('should render a key an option takes through patterns of its own just once', async () => {
      // An option that takes keys of its own has the key stubbed into it, so a second stub in the object around it
      // would give the one value two fields to be written from, under one pair of ids
      const { node } = createFormComponent({
        schema: {
          type: 'object',
          unevaluatedProperties: { type: 'number' },
          oneOf: [{ patternProperties: { '^s_': { type: 'string' } } }],
        },
        initialFormData: { s_a: 'hello' },
      });

      expect(node.querySelectorAll('#root_s_a')).toHaveLength(1);
      expect(node.querySelector('#root_s_a')).toHaveValue('hello');
    });

    it('should render a key an option declares in the branch its condition takes just once', async () => {
      // The option's `then` is merged into it for this data, so the option renders `extra` itself
      const { node } = createFormComponent({
        schema: {
          type: 'object',
          additionalProperties: { type: 'string' },
          oneOf: [
            {
              properties: { kind: { type: 'string' } },
              if: { properties: { kind: { const: 'a' } }, required: ['kind'] },
              then: { properties: { extra: { type: 'number' } } },
            },
          ],
        },
        initialFormData: { kind: 'a', extra: 5 },
      });

      expect(node.querySelectorAll('#root_extra')).toHaveLength(1);
      expect(node.querySelector('#root_extra')).toHaveValue('5');
    });

    it('should render the keys of a subschema that describes them only through unevaluatedProperties', async () => {
      // The keyword says the property holds an object as much as `additionalProperties` does, so the stub keeps it and
      // the keys it describes render inside the property
      const { node } = createFormComponent({
        schema: { type: 'object', unevaluatedProperties: { unevaluatedProperties: { type: 'number' } } },
        initialFormData: { a: { b: 1 } },
      });

      expect(node.querySelector('#root_a_b')).toHaveValue('1');
    });

    it('should select the option that describes a map only through unevaluatedProperties', async () => {
      // Whether an option describes keys its `properties` don't name is what tells an option describing a map from one
      // that matches nothing, and the keyword describes them as much as `additionalProperties` does
      // `unevaluatedProperties` is a 2019-09 keyword `JSONSchema7` does not declare, so the options are typed as the
      // `RJSFSchema`s they are rather than as the strict definitions a nested list is typed with
      const thingOptions: RJSFSchema[] = [
        { type: 'string' },
        { type: 'object', unevaluatedProperties: { type: 'number' } },
      ];
      const { node } = createFormComponent({
        schema: { type: 'object', properties: { thing: { oneOf: thingOptions } } },
        initialFormData: { thing: {} },
      });

      expect(node.querySelector<HTMLSelectElement>('#root_thing__oneof_select')).toHaveValue('1');
    });

    it('should render the keys an unevaluatedProperties describes for an object naming no other keyword', async () => {
      // The keyword describes the keys the `properties` leave over, so an object naming it takes extra keys as much as
      // one naming `additionalProperties` does: the key it describes renders as the field that description calls for,
      // and the add button offers another of the same
      const { node, onChange } = createFormComponent({
        schema: {
          type: 'object',
          properties: { a: { type: 'string' } },
          unevaluatedProperties: { type: 'number' },
        },
        initialFormData: { a: 'q', b: 2 },
      });

      expect(node.querySelector('#root_b')).toHaveValue('2');

      await user.click(node.querySelector('.rjsf-object-property-expand')!);

      expectToHaveBeenCalledWithFormData(onChange, { a: 'q', b: 2, newKey: 0 }, 'root');
    });

    it('should render a key only an unselected oneOf option declares as one unevaluatedProperties describes', () => {
      // Only the option on screen evaluates the keys it declares, so a key another option declares is one nothing
      // evaluates and the keyword describes: without a stub the value would have no field showing it and no remove
      // button to clear it with
      const { node } = createFormComponent({
        schema: {
          type: 'object',
          properties: { kind: { type: 'string', enum: ['a', 'b'] } },
          unevaluatedProperties: { type: 'string' },
          oneOf: [
            { properties: { kind: { const: 'a' }, onlyA: { type: 'string' } } },
            { properties: { kind: { const: 'b' }, onlyB: { type: 'string' } } },
          ],
        },
        initialFormData: { kind: 'b', onlyA: 'left over', onlyB: 'shown' },
      });

      expect(node.querySelector('#root_onlyA')).toHaveValue('left over');
      expect(node.querySelector('#root_onlyA__key')).toBeInTheDocument();
      expect(node.querySelectorAll('#root_onlyB')).toHaveLength(1);
      expect(node.querySelector('#root_onlyB__key')).toBeNull();
    });

    it('should render a key a oneOf option declares only where that option renders it', async () => {
      // The option selector chooses between the options rather than merging the chosen one into the object, so a key
      // an option declares is missing from the object's own properties and would otherwise take a field of its own
      // beside the one the option renders for it, leaving the one value two fields to be written from
      const { node } = createFormComponent({
        schema: {
          type: 'object',
          patternProperties: { '^x_': { type: 'string' } },
          oneOf: [{ properties: { kind: { const: 'a' }, a: { type: 'string' } } }],
        },
        initialFormData: { kind: 'a', a: 'v' },
      });

      expect(node.querySelectorAll('#root_a')).toHaveLength(1);
      expect(node.querySelector('#root_a')).toHaveValue('v');
      expect(node.querySelector('#root_a__key')).toBeNull();
    });

    it('should render no field for a key whose name unevaluatedProperties forbids', async () => {
      // `unevaluatedProperties: false` rejects exactly the keys the patterns leave over, so a key none of them match
      // is forbidden as surely as it is under `additionalProperties: false` and gets no field of its own, however
      // permissive the absent `additionalProperties` would otherwise read
      const { node } = createFormComponent({
        schema: {
          type: 'object',
          patternProperties: { '^a': { type: 'string' } },
          unevaluatedProperties: false,
        },
        initialFormData: { abc: 'hello', xyz: 'stranded' },
      });

      expect(node.querySelector('#root_abc')).toHaveValue('hello');
      expect(node.querySelector<HTMLInputElement>('#root_xyz__key')).toHaveValue('xyz');
      expect(node.querySelector('#root_xyz')).toBeNull();
    });

    it('should keep a property added under a pattern-matching name editable when renamed before it is typed in', async () => {
      // The add button seeds the new property from the pattern its name matches, so the value a rename then carries to
      // a name no pattern matches is one `retrieveSchema()` can stub a field from. A `null` seed would be stubbed as
      // `{ type: 'null' }` there, leaving the renamed property with no input at all
      const { node, onChange } = createFormComponent({
        schema: {
          type: 'object',
          patternProperties: { '^a': { type: 'string' } },
          propertyNames: { enum: ['abc', 'xyz'] },
        },
        initialFormData: {},
      });

      await user.click(node.querySelector('.rjsf-object-property-expand')!);
      await user.selectOptions(elementOf(node, 'select#root_abc__key'), 'xyz');

      expectToHaveBeenCalledWithFormData(onChange, { xyz: 'New Value' }, 'root');
      expect(node.querySelector('#root_xyz')).toHaveValue('New Value');
      expect(node.querySelector('.rjsf-field-null')).toBeNull();
    });

    it('should seed a property added under a pattern-matching name from that pattern', async () => {
      const { node, onChange } = createFormComponent({
        schema: {
          type: 'object',
          patternProperties: { '^n': { type: 'number', default: 5 } },
          propertyNames: { enum: ['num'] },
        },
        initialFormData: {},
      });

      await user.click(node.querySelector('.rjsf-object-property-expand')!);

      expectToHaveBeenCalledWithFormData(onChange, { num: 5 }, 'root');
      expect(node.querySelector('#root_num')).toHaveDisplayValue('5');
    });

    it('should render an editable field for a key whose matching pattern names no type', async () => {
      // A pattern that constrains the value without naming a type leaves `retrieveSchema()` the data to take the type
      // from, the same way an `additionalProperties` schema naming no type does, so the value stays editable instead
      // of landing in a field no type can render
      const { node, onChange } = createFormComponent({
        schema: {
          type: 'object',
          patternProperties: { '^a': { minLength: 2 } },
        },
        initialFormData: { abc: 'hello' },
      });

      expect(node.querySelector('.rjsf-field-undefined')).toBeNull();
      expect(node.querySelector('#root_abc')).toHaveValue('hello');

      await user.type(node.querySelector('#root_abc')!, '!');

      expectToHaveBeenCalledWithFormData(onChange, { abc: 'hello!' }, 'root_abc');
    });

    it('should render no field for a key a matching pattern forbids', () => {
      // A `false` pattern rejects every value a key could hold, so a key it matches has no more to render it with than
      // one `additionalProperties: false` forbids
      const { node } = createFormComponent({
        schema: {
          type: 'object',
          patternProperties: { '^a': false },
        },
        initialFormData: { abc: 'stranded' },
      });

      expect(node.querySelector<HTMLInputElement>('#root_abc__key')).toHaveValue('abc');
      expect(node.querySelector('#root_abc')).toBeNull();
    });

    it('should prefer a free name a pattern describes over one a pattern forbids', async () => {
      const { node, onChange } = createFormComponent({
        schema: {
          type: 'object',
          patternProperties: { '^a': false, '^z': { type: 'number' } },
          propertyNames: { enum: ['abc', 'zzz'] },
        },
        initialFormData: {},
      });

      await user.click(node.querySelector('.rjsf-object-property-expand')!);

      expectToHaveBeenCalledWithFormData(onChange, { zzz: 0 }, 'root');
    });

    it('should seed a property whose matching pattern is a typeless enum with a value of the enum type', async () => {
      // `getSchemaType()` answers `string` for any typeless `enum`, which would seed the `New Value` string and leave
      // the stub a string select over numeric options. The seed is the first option the select offers, the number
      // type's `0` not being one of them
      const { node, onChange } = createFormComponent({
        schema: {
          type: 'object',
          patternProperties: { '^n': { enum: [1, 2] } },
          propertyNames: { enum: ['num'] },
        },
        initialFormData: {},
      });

      await user.click(node.querySelector('.rjsf-object-property-expand')!);

      expectToHaveBeenCalledWithFormData(onChange, { num: 1 }, 'root');
      expect(node.querySelector('.rjsf-field-number')).not.toBeNull();
    });

    // The seed takes the type of the field that renders the new value, which for a `type` list is the one its widget
    // picks. A key a pattern describes is stubbed with the pattern's own list, exactly as an `additionalProperties` one
    // is stubbed with its, so the widget picks its type too
    it.each<[string, RJSFSchema['type'], unknown]>([
      ['textarea', ['null', 'number', 'string'], 'New Value'],
      ['checkbox', ['number', 'boolean'], false],
    ])(
      'should seed a pattern-matched key with the default of the field rendering a %s on its %j',
      async (widget, type, expected) => {
        const { onChange } = createFormComponent({
          schema: {
            type: 'object',
            patternProperties: { '^n': { type } },
            propertyNames: { enum: ['num'] },
          },
          uiSchema: { additionalProperties: { 'ui:widget': widget } },
          initialFormData: {},
        });

        await user.click(screen.getByRole('button', { name: 'Add Item' }));

        expectToHaveBeenCalledWithFormData(onChange, { num: expected }, 'root');
      },
    );

    it('should seed a key unevaluatedProperties describes with the default of the field its widget renders', async () => {
      // `unevaluatedProperties` describes the keys the other keywords leave over, so a key it describes is stubbed with
      // its `type` list and rendered by the field the widget picks, the same as any other extra key
      const { node, onChange } = createFormComponent({
        schema: {
          type: 'object',
          unevaluatedProperties: { type: ['null', 'number', 'string'] },
          propertyNames: { enum: ['num'] },
        },
        uiSchema: { additionalProperties: { 'ui:widget': 'textarea' } },
        initialFormData: {},
      });

      await user.click(screen.getByRole('button', { name: 'Add Item' }));

      expectToHaveBeenCalledWithFormData(onChange, { num: 'New Value' }, 'root');
      expect(node.querySelector('textarea')).not.toBeNull();
    });

    it('should seed a pattern-matched key with the default of the field a ui:definitions widget renders', async () => {
      // The entry is named by the definition the pattern refers to, which the key's schema reaches only once it is
      // resolved: a pattern-matched key is described by an `allOf` of the patterns that match it, so the `$ref` naming
      // the entry is not at the top of the schema the way an `additionalProperties` one is. Read off the unresolved
      // schema the widget would go unseen here and the seed would be the `0` of the list's first type, a value the
      // textarea the field does render cannot show
      const { node, onChange } = createFormComponent({
        schema: {
          type: 'object',
          $defs: { text: { type: ['null', 'number', 'string'] } },
          patternProperties: { '^n': { $ref: '#/$defs/text' } },
          propertyNames: { enum: ['num'] },
        },
        uiSchema: { 'ui:definitions': { '#/$defs/text': { 'ui:widget': 'textarea' } } },
        initialFormData: {},
      });

      await user.click(screen.getByRole('button', { name: 'Add Item' }));

      expectToHaveBeenCalledWithFormData(onChange, { num: 'New Value' }, 'root');
      expect(node.querySelector('textarea')).not.toBeNull();
    });

    // A select over a pattern-matched key starts where one over an `additionalProperties` key does: on its type's zero
    // value where that is an option the user can pick, and otherwise on the first option it shows enabled
    it.each<[RJSFSchema, EnumValue[] | undefined, unknown]>([
      [{ type: ['integer', 'null'], enum: [5, 0] }, undefined, 0],
      [{ type: 'string', enum: ['a', 'b'] }, undefined, 'a'],
      [{ type: 'string', enum: ['a', 'b'] }, ['a'], 'b'],
      [{ type: ['integer', 'null'], enum: [0, 5] }, [0], 5],
      // `b` fails the `if`, and the `else` leaves it out, so it is no option
      [{ type: 'string', if: { const: 'a' }, then: { enum: ['b', 'a'] }, else: { enum: ['x'] } }, undefined, 'a'],
      [{ type: 'string', if: { const: 'a' }, then: { enum: ['a'] }, else: { enum: ['x'] } }, ['a'], 'x'],
      [{ type: 'string', if: { const: 'a' }, then: { enum: ['a'] } }, undefined, 'New Value'],
      [
        { type: 'string', anyOf: [{ if: { const: 'a' }, then: { enum: ['a'] }, else: { enum: ['x'] } }] },
        undefined,
        'a',
      ],
      [
        {
          type: 'string',
          if: { const: 'a' },
          then: { enum: ['a'] },
          else: { enum: ['x'] },
          anyOf: [{ oneOf: [{ minLength: 1 }, { minLength: 9 }] }, { minLength: 9 }],
        },
        ['a'],
        'x',
      ],
    ])(
      'should seed a pattern-matched select over %j disabling %j with the option the user can pick',
      async (patternSchema, enumDisabled, expected) => {
        const { onChange } = createFormComponent({
          schema: {
            type: 'object',
            patternProperties: { '^n': patternSchema },
            propertyNames: { enum: ['num'] },
          },
          uiSchema: enumDisabled ? { additionalProperties: { 'ui:enumDisabled': enumDisabled } } : undefined,
          initialFormData: {},
        });

        await user.click(screen.getByRole('button', { name: 'Add Item' }));

        expectToHaveBeenCalledWithFormData(onChange, { num: expected }, 'root');
      },
    );

    it.each(['select', 'radio'])(
      'should seed a new key shown as a %s with the first option one branch lists',
      async (widget) => {
        const { onChange } = createFormComponent({
          schema: {
            type: 'object',
            additionalProperties: { type: 'string', if: { maxLength: 5 }, then: { enum: ['small', 'large'] } },
          },
          uiSchema: { additionalProperties: { 'ui:widget': widget } },
        });

        await user.click(screen.getByRole('button', { name: 'Add Item' }));

        expectToHaveBeenCalledWithFormData(onChange, { newKey: 'small' }, 'root');
      },
    );

    it.each<[string, RJSFSchema, UiSchema]>([
      ['a textarea', {}, { 'ui:widget': 'textarea' }],
      ['the widget of its format', { format: 'date' }, {}],
    ])('should add a key shown as %s beside a branch whose $ref names nothing', async (_, rest, uiSchema) => {
      const { onChange } = createFormComponent({
        schema: {
          type: 'object',
          additionalProperties: {
            type: 'string',
            if: { const: 'a' },
            then: { enum: ['a'] },
            else: { enum: ['x'] },
            allOf: [{ if: { const: 'q' }, then: { $ref: '#/$defs/Missing' } }],
            ...rest,
          },
        },
        uiSchema: { additionalProperties: uiSchema },
      });

      await user.click(screen.getByRole('button', { name: 'Add Item' }));

      expectToHaveBeenCalledWithFormData(onChange, { newKey: 'New Value' }, 'root');
    });

    it('should add a boolean key beside a branch whose $ref names nothing', async () => {
      const { onChange } = createFormComponent({
        schema: {
          type: 'object',
          additionalProperties: {
            type: 'boolean',
            if: { const: true },
            then: { enum: [true] },
            else: { enum: [false] },
            allOf: [{ if: { const: 'q' }, then: { $ref: '#/$defs/Missing' } }],
          },
        },
      });

      await user.click(screen.getByRole('button', { name: 'Add Item' }));

      expectToHaveBeenCalledWithFormData(onChange, { newKey: false }, 'root');
    });

    it('should re-seed an untouched new property by the widget of the pattern it is renamed onto', async () => {
      // The rename reads the seed from the same place the add button does, so the type list of the pattern the new name
      // matches is read through the widget there too: the `0` the number `additionalProperties` seeded is a value the
      // textarea that list renders through cannot show. The widget is named by a `ui:definitions` entry so that it
      // reaches the pattern-matched name alone -- both names take the same `uiSchema.additionalProperties` entry, and
      // a `textarea` on the number one would be a widget its field has no such thing as
      const { node, onChange } = createFormComponent({
        schema: {
          type: 'object',
          $defs: { text: { type: ['null', 'number', 'string'] } },
          patternProperties: { '^num': { $ref: '#/$defs/text' } },
          additionalProperties: { type: 'number' },
        },
        uiSchema: { 'ui:definitions': { '#/$defs/text': { 'ui:widget': 'textarea' } } },
      });

      await user.click(node.querySelector('.rjsf-object-property-expand')!);
      expectToHaveBeenCalledWithFormData(onChange, { newKey: 0 }, 'root');

      const keyInput = elementOf(node, '#root_newKey__key');
      await user.clear(keyInput);
      await user.type(keyInput, 'num1');
      await user.tab();

      expectToHaveBeenCalledWithFormData(onChange, { num1: 'New Value', newKey: undefined }, 'root');
    });

    it('should render only the option selector for a key whose matching pattern options disagree about the type', async () => {
      // Naming the property an `object` would render the field for that type beside the options, and seed it with the
      // `{}` none of them accepts; the option the value matches is what renders it
      const { node, onChange } = createFormComponent({
        schema: {
          type: 'object',
          patternProperties: { '^a': { anyOf: [{ type: 'string' }, { type: 'number' }] } },
          propertyNames: { enum: ['abc'] },
        },
        initialFormData: {},
      });

      await user.click(node.querySelector('.rjsf-object-property-expand')!);

      expectToHaveBeenCalledWithFormData(onChange, { abc: 'New Value' }, 'root');
      expect(node.querySelectorAll('.rjsf-field-object')).toHaveLength(1);
    });

    it('should render a key no pattern matches from the unevaluatedProperties schema that describes it', async () => {
      // An `unevaluatedProperties` schema describes exactly the keys the patterns leave over where no
      // `additionalProperties` evaluates them, so it is what such a key renders from and is seeded with, rather than
      // the data it holds and the `New Value` string a key nothing describes gets
      const { node, onChange } = createFormComponent({
        schema: {
          type: 'object',
          patternProperties: { '^a': { type: 'string' } },
          unevaluatedProperties: { type: 'number' },
          propertyNames: { enum: ['zzz'] },
        },
        initialFormData: {},
      });

      await user.click(node.querySelector('.rjsf-object-property-expand')!);

      expectToHaveBeenCalledWithFormData(onChange, { zzz: 0 }, 'root');
      expect(node.querySelector('.rjsf-field-number')).not.toBeNull();
    });

    it('should render an editable field for a $ref additionalProperties that names no type', async () => {
      // The `$ref` is resolved before the key is stubbed, the same way a matching pattern's is, so what it describes
      // takes the type of the data rather than rendering as the field no type can draw
      const { node, onChange } = createFormComponent({
        schema: {
          type: 'object',
          $defs: { constrained: { minLength: 2 } },
          additionalProperties: { $ref: '#/$defs/constrained' },
        },
        initialFormData: { abc: 'hello' },
      });

      expect(node.querySelector('.rjsf-field-undefined')).toBeNull();
      expect(node.querySelector('#root_abc')).toHaveValue('hello');

      await user.type(node.querySelector('#root_abc')!, '!');

      expectToHaveBeenCalledWithFormData(onChange, { abc: 'hello!' }, 'root_abc');
    });

    it('should not duplicate an additional property that becomes schema-defined after rerender', () => {
      const initialSchema: RJSFSchema = {
        type: 'object',
        additionalProperties: {
          type: 'string',
        },
      };
      const updatedSchema: RJSFSchema = {
        type: 'object',
        properties: {
          promoted: {
            type: 'string',
          },
        },
        additionalProperties: {
          type: 'string',
        },
      };
      const formData = { first: 'one', promoted: 'two' };
      const { node, rerender } = createFormComponent({
        schema: initialSchema,
        initialFormData: formData,
      });

      rerender({
        schema: updatedSchema,
        initialFormData: formData,
      });

      const promotedInputs = node.querySelectorAll<HTMLInputElement>('input[id="root_promoted"]');
      expect(promotedInputs).toHaveLength(1);
      expect(promotedInputs[0]).toHaveValue('two');

      const propertyKeys = [...node.querySelectorAll<HTMLInputElement>('input[id$="__key"]')].map(
        (input) => input.value,
      );
      expect(propertyKeys).toEqual(['first']);
    });

    it('should rename nested additionalProperties key when key input is blurred', async () => {
      const nestedSchema: RJSFSchema = {
        type: 'object',
        properties: {
          options: {
            type: 'object',
            title: 'Options',
            additionalProperties: {
              type: 'object',
              properties: {
                option_name: { type: 'string', title: 'Option Name' },
              },
              required: ['option_name'],
            },
            default: {
              efs: {
                option_name: 'EFS',
              },
            },
          },
        },
      };
      const formRef = createFormRef();
      const { node, onChange } = createFormComponent({
        ref: formRef,
        schema: nestedSchema,
        initialFormData: { options: { efs: { option_name: 'EFS' } } },
      });

      act(() => {
        formRef.current!.reset();
      });

      const keyInput = node.querySelector('#root_options_efs__key');
      await user.clear(keyInput!);
      await user.type(keyInput!, 'efsKey');
      await user.tab();

      expectToHaveBeenCalledWithFormData(onChange, { options: { efsKey: { option_name: 'EFS' } } }, 'root_options');
    });

    it('should attach suffix to formData key if new key already exists when key input is renamed', async () => {
      const formData = {
        first: 1,
        second: 2,
      };
      const { node, onChange } = createFormComponent({
        schema,
        initialFormData: formData,
      });

      const textNode = elementOf(node, '#root_first__key');
      await user.clear(textNode);
      await user.type(textNode, 'second');
      await user.tab();

      expectToHaveBeenCalledWithFormData(onChange, { second: 2, 'second-1': 1 }, 'root');
    });

    it('uses a custom separator between the duplicate key name and the suffix', async () => {
      const formData = {
        first: 1,
        second: 2,
      };
      const { node, onChange } = createFormComponent({
        schema,
        initialFormData: formData,
        uiSchema: {
          'ui:duplicateKeySuffixSeparator': '_',
        },
      });

      const textNode = elementOf(node, '#root_first__key');
      await user.clear(textNode);
      await user.type(textNode, 'second');
      await user.tab();

      expectToHaveBeenCalledWithFormData(onChange, { second: 2, second_1: 1 }, 'root');
    });

    it('uses a global custom separator between the duplicate key name and the suffix', async () => {
      const formData = {
        first: 1,
        second: 2,
      };
      const { node, onChange } = createFormComponent({
        schema,
        initialFormData: formData,
        uiSchema: {
          [UI_GLOBAL_OPTIONS_KEY]: {
            duplicateKeySuffixSeparator: '_',
          },
        },
      });

      const textNode = elementOf(node, '#root_first__key');
      await user.clear(textNode);
      await user.type(textNode, 'second');
      await user.tab();

      expectToHaveBeenCalledWithFormData(onChange, { second: 2, second_1: 1 }, 'root');
    });

    it('should not attach suffix when input is only clicked', async () => {
      const formData = {
        first: 1,
      };
      const { node, onChange } = createFormComponent({
        schema,
        initialFormData: formData,
      });

      const textNode = elementOf(node, '#root_first__key');
      await user.click(textNode);
      await user.tab();

      expect(onChange).not.toHaveBeenCalled();
    });

    it('should continue incrementing suffix to formData key until that key name is unique after a key input collision', async () => {
      const formData = {
        first: 1,
        second: 2,
        'second-1': 2,
        'second-2': 2,
        'second-3': 2,
        'second-4': 2,
        'second-5': 2,
        'second-6': 2,
      };
      const { node, onChange } = createFormComponent({
        schema,
        initialFormData: formData,
      });

      const textNode = elementOf(node, '#root_first__key');
      await user.clear(textNode);
      await user.type(textNode, 'second');
      await user.tab();

      expectToHaveBeenCalledWithFormData(
        onChange,
        {
          second: 2,
          'second-1': 2,
          'second-2': 2,
          'second-3': 2,
          'second-4': 2,
          'second-5': 2,
          'second-6': 2,
          'second-7': 1,
        },
        'root',
      );
    });

    it('should not rename a deprecated key to its decorated label when the key input is blurred', async () => {
      // `deprecatedHandling` defaults to `label`, so the property's label carries a marker its key must not pick up
      const { node, onChange } = createFormComponent({
        schema: { type: 'object', additionalProperties: { type: 'string', deprecated: true } },
        initialFormData: { first: 'a value' },
      });

      const keyInput = elementOf(node, '#root_first__key', HTMLInputElement);
      expect(keyInput).toHaveValue('first');

      await user.click(keyInput);
      await user.tab();

      expect(onChange).not.toHaveBeenCalled();
      expect(node.querySelector('#root_first__key')).toHaveValue('first');
    });

    it('should preserve focus on value field after renaming key via Tab', async () => {
      const { node } = createFormComponent({
        schema,
        initialFormData: { first: 1 },
      });

      const keyInput = elementOf(node, '#root_first__key', HTMLInputElement);
      await user.clear(keyInput);
      await user.type(keyInput, 'renamed');
      await user.tab();

      // After rename, the value input for the renamed key should exist
      const valueInput = node.querySelector('#root_renamed');
      expect(valueInput).not.toBeNull();
    });

    it('should not produce duplicate React keys when adding a property with the old name after rename', async () => {
      const { node } = createFormComponent({
        schema,
        initialFormData: { first: 1 },
      });

      // Rename "first" to "second"
      const keyInput = elementOf(node, '#root_first__key');
      await user.clear(keyInput);
      await user.type(keyInput, 'second');
      await user.tab();

      // Add a new property
      await user.click(node.querySelector('.rjsf-object-property-expand')!);

      // Rename the new property to "first" (the old name)
      const newKeyInput = node.querySelector('#root_newKey__key');
      expect(newKeyInput).not.toBeNull();
      await user.clear(newKeyInput!);
      await user.type(newKeyInput!, 'first');
      await user.tab();

      // Both properties should render without errors
      expect(node.querySelector('#root_second')).not.toBeNull();
      expect(node.querySelector('#root_first')).not.toBeNull();
    });

    it('should not duplicate values when clicking Add button during key rename', async () => {
      const { node, onChange } = createFormComponent({
        schema,
        initialFormData: { first: 1 },
      });

      // Start editing the key
      const keyInput = elementOf(node, '#root_first__key', HTMLInputElement);
      await user.clear(keyInput);
      await user.type(keyInput, 'renamed');

      // Blur triggers rename, then click Add
      await user.tab();
      await user.click(node.querySelector('.rjsf-object-property-expand')!);

      // The last onChange call should have both renamed + new property, no value duplication
      expectToHaveBeenCalledWithFormData(
        onChange,
        {
          renamed: 1,
          newKey: expect.any(String),
          first: undefined,
        },
        'root',
      );
    });

    it('should preserve all properties when two keys are renamed in quick succession', async () => {
      const formData = {
        first: 1,
        second: 2,
        third: 3,
      };
      const { node, onChange } = createFormComponent({
        schema,
        initialFormData: formData,
      });

      const firstKeyNode = elementOf(node, '#root_first__key');
      const secondKeyNode = elementOf(node, '#root_second__key');

      await user.clear(firstKeyNode);
      await user.type(firstKeyNode, 'renamedFirst');
      await user.tab();
      await user.clear(secondKeyNode);
      await user.type(secondKeyNode, 'renamedSecond');
      await user.tab();

      expect(onChange).toHaveBeenCalledTimes(2);
      expectToHaveBeenCalledWithFormData(onChange, { renamedFirst: 1, renamedSecond: 2, third: 3 }, 'root');
    });

    it('should preserve focus across consecutive renames of the same property', async () => {
      const { node } = createFormComponent({
        schema,
        initialFormData: { first: 1 },
      });

      // First rename
      const keyInput1 = elementOf(node, '#root_first__key');
      await user.clear(keyInput1);
      await user.type(keyInput1, 'second');
      await user.tab();

      // Second rename of the same property
      const keyInput2 = node.querySelector('#root_second__key');
      expect(keyInput2).not.toBeNull();
      await user.clear(keyInput2!);
      await user.type(keyInput2!, 'third');
      await user.tab();

      // The property should exist with the final name
      const keyInput3 = node.querySelector('#root_third__key');
      expect(keyInput3).not.toBeNull();
      expect(node.querySelector('#root_third')).not.toBeNull();
    });

    it('should handle rename after removing a property', async () => {
      const { node, onChange } = createFormComponent({
        schema,
        initialFormData: { first: 1 },
      });

      // Remove "first"
      await user.click(node.querySelector('.rjsf-object-property-remove')!);

      // Add a new property
      await user.click(node.querySelector('.rjsf-object-property-expand')!);

      // Rename the new property
      const keyInput = node.querySelector('#root_newKey__key');
      expect(keyInput).not.toBeNull();
      await user.clear(keyInput!);
      await user.type(keyInput!, 'renamed');
      await user.tab();

      expectToHaveBeenCalledWithFormData(onChange, { renamed: 'New Value' }, 'root');
    });

    it('should generate unique stable keys that do not collide with existing property names', async () => {
      const { node } = createFormComponent({
        schema,
        initialFormData: { first: 1, 'first-1': 2 },
      });

      // Rename "first" to "other" — previousKey should not be "first" (collision)
      // nor "first-1" (also exists). It should be "first-2" or similar
      const keyInput = elementOf(node, '#root_first__key');
      await user.clear(keyInput);
      await user.type(keyInput, 'other');
      await user.tab();

      // Both remaining properties should render correctly
      expect(node.querySelector('#root_other')).not.toBeNull();
      expect(node.querySelector('#root_first-1')).not.toBeNull();
    });

    it('should preserve stable React key when renaming a newly added property for the first time', async () => {
      const { node } = createFormComponent({
        schema,
        initialFormData: { first: 1 },
      });

      // Add a new property
      await user.click(node.querySelector('.rjsf-object-property-expand')!);

      // Rename the newly added property for the first time
      const newKeyInput = elementOf(node, '#root_newKey__key', HTMLInputElement);
      expect(newKeyInput).not.toBeNull();
      await user.clear(newKeyInput);
      await user.type(newKeyInput, 'second');
      await user.tab();

      // The renamed key and its value input should exist (component was reused, not remounted)
      expect(node.querySelector('#root_second__key')).not.toBeNull();
      expect(node.querySelector('#root_second')).not.toBeNull();
    });

    it('should not collide React keys when a new property is added after rename and gets the old name', async () => {
      const { node } = createFormComponent({
        schema,
        initialFormData: { first: 1 },
      });

      // Rename "first" → "renamed"
      const keyInput = elementOf(node, '#root_first__key');
      await user.clear(keyInput);
      await user.type(keyInput, 'renamed');
      await user.tab();

      // Add a new property (resets previousKey so "first" won't be reused as a React key)
      await user.click(node.querySelector('.rjsf-object-property-expand')!);

      // Rename new property to "first" (the old name)
      const newKeyInput = node.querySelector('#root_newKey__key');
      expect(newKeyInput).not.toBeNull();
      await user.clear(newKeyInput!);
      await user.type(newKeyInput!, 'first');
      await user.tab();

      // Both properties should render without React key collision
      expect(node.querySelector('#root_renamed')).not.toBeNull();
      expect(node.querySelector('#root_first')).not.toBeNull();
    });

    it('should not carry over renamed key input value to newly added property', async () => {
      const { node } = createFormComponent({
        schema,
        initialFormData: {},
      });

      // Add a property
      await user.click(node.querySelector('.rjsf-object-property-expand')!);

      // Rename "newKey" → "first"
      const keyInput = elementOf(node, '#root_newKey__key', HTMLInputElement);
      await user.clear(keyInput);
      await user.type(keyInput, 'first');
      await user.tab();

      // Add another property
      await user.click(node.querySelector('.rjsf-object-property-expand')!);

      // The new property's key input should show "newKey", not "first"
      const newKeyInput = elementOf(node, '#root_newKey__key', HTMLInputElement);
      expect(newKeyInput).not.toBeNull();
      expect(newKeyInput.value).toBe('newKey');
    });

    it('should not corrupt key input when renaming two properties sequentially', async () => {
      const { node } = createFormComponent({
        schema,
        initialFormData: {},
      });

      // Add first property and rename to "first"
      await user.click(node.querySelector('.rjsf-object-property-expand')!);
      const keyInput1 = elementOf(node, '#root_newKey__key', HTMLInputElement);
      await user.clear(keyInput1);
      await user.type(keyInput1, 'first');
      await user.tab();

      // Add second property and rename to "second"
      await user.click(node.querySelector('.rjsf-object-property-expand')!);
      const keyInput2 = elementOf(node, '#root_newKey__key', HTMLInputElement);
      await user.clear(keyInput2);
      await user.type(keyInput2, 'second');
      await user.tab();

      // Both properties should exist with correct values
      expect(node.querySelector('#root_first')).not.toBeNull();
      expect(node.querySelector('#root_second')).not.toBeNull();

      // Key inputs should show their actual property names, not carry over values
      const firstKeyInput = elementOf(node, '#root_first__key', HTMLInputElement);
      const secondKeyInput = elementOf(node, '#root_second__key', HTMLInputElement);
      expect(firstKeyInput.value).toBe('first');
      expect(secondKeyInput.value).toBe('second');
    });

    it('should preserve value input in DOM when renaming to a duplicate key', async () => {
      const { node } = createFormComponent({
        schema,
        initialFormData: { first: 1 },
      });

      // Add a new property
      await user.click(node.querySelector('.rjsf-object-property-expand')!);

      // Rename "newKey" to "first" (duplicate — will become "first-1")
      const keyInput = elementOf(node, '#root_newKey__key', HTMLInputElement);
      await user.clear(keyInput);
      await user.type(keyInput, 'first');
      await user.tab();

      // The value input for "first-1" should exist (component stayed mounted via stable key)
      const valueInput = node.querySelector('#root_first-1');
      expect(valueInput).not.toBeNull();

      // The key input should show the actual property name "first-1", not "first"
      const renamedKeyInput = elementOf(node, '#root_first-1__key', HTMLInputElement);
      expect(renamedKeyInput).not.toBeNull();
      expect(renamedKeyInput.value).toBe('first-1');
    });

    it('should have an expand button', () => {
      const { node } = createFormComponent({ schema });

      expect(node.querySelector('.rjsf-object-property-expand')).not.toBeNull();
    });

    it('should not have an expand button if expandable is false', () => {
      const { node } = createFormComponent({
        schema,
        uiSchema: { 'ui:options': { expandable: false } },
      });

      expect(node.querySelector('.rjsf-object-property-expand')).toBeNull();
    });

    it.each<[string, RJSFSchema, string]>([
      ["after the object's title", { ...schema, title: 'Address' }, 'Add Address'],
      [
        "after a nested object's name when it has no title",
        { type: 'object', properties: { tags: schema } },
        'Add tags',
      ],
      [
        "after a nested object's name when its title is empty",
        { type: 'object', properties: { tags: { ...schema, title: '' } } },
        'Add tags',
      ],
      ['its default title when the object has no title or name', schema, 'Add Item'],
    ])('should title the expand button %s', (_, titledSchema, name) => {
      createFormComponent({ schema: titledSchema });

      expect(screen.getByRole('button', { name })).toHaveClass('rjsf-object-property-expand');
    });

    it("should title the expand button after the object's title when its heading is hidden", () => {
      createFormComponent({ schema: { ...schema, title: 'Address' }, uiSchema: { 'ui:label': false } });

      expect(screen.queryByRole('heading', { name: 'Address' })).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Add Address' })).toHaveClass('rjsf-object-property-expand');
    });

    it("should title the expand button after a nested object's name when its ui:title is empty", () => {
      createFormComponent({
        schema: { type: 'object', properties: { tags: schema } },
        uiSchema: { tags: { 'ui:title': '' } },
      });

      expect(screen.getByRole('button', { name: 'Add tags' })).toHaveClass('rjsf-object-property-expand');
    });

    it('should keep the default title when the translator has no named add string', () => {
      createFormComponent({
        schema: { ...schema, title: 'Address' },
        translateString: (str, params) =>
          str === TranslatableString.AddNamedButton ? '' : englishStringTranslator(str, params),
      });

      expect(screen.getByRole('button', { name: 'Add Item' })).toHaveClass('rjsf-object-property-expand');
    });

    it('should pass the title to a custom AddButton', () => {
      function AddButton({ title, onClick }: IconButtonProps) {
        return (
          <button type='button' onClick={onClick}>
            + {title}
          </button>
        );
      }
      createFormComponent({ schema: { ...schema, title: 'Address' }, templates: { ButtonTemplates: { AddButton } } });

      expect(screen.getByRole('button', { name: '+ Add Address' })).toBeInTheDocument();
    });

    it('should add a new property when clicking the expand button', async () => {
      const { node, onChange } = createFormComponent({ schema });

      await user.click(node.querySelector('.rjsf-object-property-expand')!);

      expectToHaveBeenCalledWithFormData(onChange, { newKey: 'New Value' }, 'root');
    });

    it("should add a new property with suffix when clicking the expand button and 'newKey' already exists", async () => {
      const { node, onChange } = createFormComponent({
        schema,
        initialFormData: { newKey: 1 },
      });

      await user.click(node.querySelector('.rjsf-object-property-expand')!);
      expectToHaveBeenCalledWithFormData(onChange, { newKey: 1, 'newKey-1': 'New Value' }, 'root');
    });

    it('should add a property matching the additionalProperties schema', async () => {
      // Specify that additionalProperties must be an array of strings
      const additionalPropertiesArraySchema: RJSFSchema = {
        ...schema,
        additionalProperties: {
          type: 'array',
          items: {
            type: 'string',
          },
        },
      };
      const { node, onChange } = createFormComponent({
        schema: additionalPropertiesArraySchema,
        initialFormData: {},
      });

      await user.click(node.querySelector('.rjsf-object-property-expand')!);

      expectToHaveBeenCalledWithFormData(onChange, { newKey: [] }, 'root');
    });

    it('should add a numeric default for an integer additionalProperties schema', async () => {
      const { onChange } = createFormComponent({
        schema: { ...schema, additionalProperties: { type: 'integer' } },
        initialFormData: {},
      });

      await user.click(screen.getByRole('button', { name: 'Add Item' }));

      expectToHaveBeenCalledWithFormData(onChange, { newKey: 0 }, 'root');
    });

    it.each<[RJSFSchema['type'], unknown]>([
      [['integer', 'null'], 0],
      [['number', 'null'], 0],
      [['boolean', 'null'], false],
    ])('should add a typed default for a nullable %j additionalProperties schema', async (type, expected) => {
      const { onChange } = createFormComponent({
        schema: { ...schema, additionalProperties: { type } },
        initialFormData: {},
      });

      await user.click(screen.getByRole('button', { name: 'Add Item' }));

      expectToHaveBeenCalledWithFormData(onChange, { newKey: expected }, 'root');
    });

    // A `format` constrains only the list's string member, so it leaves the value to the number field
    it('should add a number for a number-first additionalProperties type list whose format names a date', async () => {
      const { onChange } = createFormComponent({
        schema: { ...schema, additionalProperties: { type: ['number', 'string'], format: 'date' } },
        initialFormData: {},
      });

      await user.click(screen.getByRole('button', { name: 'Add Item' }));

      expectToHaveBeenCalledWithFormData(onChange, { newKey: 0 }, 'root');
    });

    // A select starts on its type's zero value when that is an option, and otherwise on its first option, since neither
    // the `'New Value'` of the `StringField` a select over several types renders through nor a type's zero value need
    // be one
    it.each<[RJSFSchema, unknown]>([
      [{ type: ['boolean', 'null'], enum: [true, false, null] }, false],
      [{ type: ['integer', 'null'], enum: [5, 0] }, 0],
      [{ type: 'string', enum: ['a', 'b'] }, 'a'],
      [{ type: ['boolean', 'string'], enum: [false, true, 'auto'] }, false],
      [{ type: ['number', 'string'], enum: [0, 1, 'auto'] }, 0],
      [{ type: ['null'], enum: [null] }, null],
      [{ type: ['null', 'boolean', 'string'], enum: [null, true, 'a'] }, null],
      [{ type: ['number', 'string'], enum: ['auto', 1] }, 'auto'],
      [{ type: ['number', 'string'], enum: [5, 'auto'] }, 5],
      [{ type: ['integer', 'null'], enum: [3, null] }, 3],
    ])('should add the zero value or first option of a select over %j', async (apSchema, expected) => {
      const { onChange } = createFormComponent({
        schema: { ...schema, additionalProperties: apSchema },
        initialFormData: {},
      });

      await user.click(screen.getByRole('button', { name: 'Add Item' }));

      expectToHaveBeenCalledWithFormData(onChange, { newKey: expected }, 'root');
    });

    // An option the user can't pick is no value to start on, whether it is the first one or the type's zero value
    it.each<[RJSFSchema, EnumValue[], unknown]>([
      [{ type: 'string', enum: ['a', 'b'] }, ['a'], 'b'],
      [{ type: ['integer', 'null'], enum: [0, 5] }, [0], 5],
    ])(
      'should add the first enabled option of a select over %j disabling %j',
      async (apSchema, enumDisabled, expected) => {
        const { onChange } = createFormComponent({
          schema: { ...schema, additionalProperties: apSchema },
          uiSchema: { additionalProperties: { 'ui:enumDisabled': enumDisabled } },
          initialFormData: {},
        });

        await user.click(screen.getByRole('button', { name: 'Add Item' }));

        expectToHaveBeenCalledWithFormData(onChange, { newKey: expected }, 'root');
      },
    );
    it('should add the constant of the first enabled option of a select of object constants under a discriminator (#6086)', async () => {
      const option = (k: string): RJSFSchema => ({ const: { k }, title: k, properties: { k: { const: k } } });
      const { onChange } = createFormComponent({
        schema: {
          ...schema,
          additionalProperties: { discriminator: { propertyName: 'k' }, oneOf: [option('a'), option('b')] },
        },
        uiSchema: { additionalProperties: { 'ui:enumDisabled': [{ k: 'a' }] } },
        initialFormData: {},
      });

      await user.click(screen.getByRole('button', { name: 'Add Item' }));

      expectToHaveBeenCalledWithFormData(onChange, { newKey: { k: 'b' } }, 'root');
    });

    // The select widgets read a `ui:enumDisabled` that isn't a list as disabling nothing, so the seed does too
    it('should add the first option of a select whose ui:enumDisabled is not a list', async () => {
      const uiSchema: UiSchema = JSON.parse('{ "additionalProperties": { "ui:enumDisabled": "a" } }');
      const { onChange } = createFormComponent({
        schema: { ...schema, additionalProperties: { type: 'string', enum: ['a', 'b'] } },
        uiSchema,
        initialFormData: {},
      });

      await user.click(screen.getByRole('button', { name: 'Add Item' }));

      expectToHaveBeenCalledWithFormData(onChange, { newKey: 'a' }, 'root');
    });

    it('should start a new object rather than spread a string held by a type list naming object', async () => {
      const { onChange } = createFormComponent({
        schema: { type: ['null', 'object', 'string'], additionalProperties: { type: 'string' } },
        initialFormData: 'abc',
      });

      await user.click(screen.getByRole('button', { name: 'Add Item' }));

      expectToHaveBeenCalledWithFormData(onChange, { newKey: 'New Value' }, 'root');
    });

    it.each<[string, RJSFSchema['type'], unknown]>([
      ['textarea', ['null', 'number', 'string'], 'New Value'],
      ['checkbox', ['number', 'boolean'], false],
    ])(
      'should add the default of the field rendering a %s on a %j additionalProperties schema',
      async (widget, type, expected) => {
        const { onChange } = createFormComponent({
          schema: { ...schema, additionalProperties: { type } },
          uiSchema: { additionalProperties: { 'ui:widget': widget } },
          initialFormData: {},
        });

        await user.click(screen.getByRole('button', { name: 'Add Item' }));

        expectToHaveBeenCalledWithFormData(onChange, { newKey: expected }, 'root');
      },
    );

    it('should add the default of the field rendering a widget a ui:definitions entry supplies', async () => {
      const { onChange } = createFormComponent({
        schema: {
          ...schema,
          $defs: { text: { type: ['null', 'number', 'string'] } },
          additionalProperties: { $ref: '#/$defs/text' },
        },
        uiSchema: { 'ui:definitions': { '#/$defs/text': { 'ui:widget': 'textarea' } } },
        initialFormData: {},
      });

      await user.click(screen.getByRole('button', { name: 'Add Item' }));

      expectToHaveBeenCalledWithFormData(onChange, { newKey: 'New Value' }, 'root');
    });

    it.each<[string, RJSFSchema]>([
      ['default', { type: ['integer', 'null'], default: null }],
      ['const', { type: ['integer', 'null'], const: null }],
    ])(
      'should keep an explicit null %s for a nullable additionalProperties schema',
      async (_, additionalProperties) => {
        const { onChange } = createFormComponent({
          schema: { ...schema, additionalProperties },
          initialFormData: {},
        });

        await user.click(screen.getByRole('button', { name: 'Add Item' }));

        expectToHaveBeenCalledWithFormData(onChange, { newKey: null }, 'root');
      },
    );

    it('should add a string item if additionalProperties is true', async () => {
      // Specify that additionalProperties is true
      const customSchema: RJSFSchema = {
        ...schema,
        additionalProperties: true,
      };
      const { node, onChange } = createFormComponent({
        schema: customSchema,
        initialFormData: {},
      });

      await user.click(node.querySelector('.rjsf-object-property-expand')!);

      expectToHaveBeenCalledWithFormData(onChange, { newKey: 'New Value' }, 'root');
    });

    it('should apply uiSchema.additionalProperties ui:initialValue to a non-object additionalProperties entry', async () => {
      // The default pipeline must apply ui:initialValue for every additionalProperties shape, not only when the
      // schema is object-typed or a $ref.
      const additionalPropertiesArraySchema: RJSFSchema = {
        ...schema,
        additionalProperties: {
          type: 'array',
          items: { type: 'string' },
        },
      };
      const { node, onChange } = createFormComponent({
        schema: additionalPropertiesArraySchema,
        uiSchema: { additionalProperties: { 'ui:initialValue': ['preset'] } },
        initialFormData: {},
      });

      await user.click(node.querySelector('.rjsf-object-property-expand')!);

      expectToHaveBeenCalledWithFormData(onChange, { newKey: ['preset'] }, 'root');
    });

    it.each<{ additionalProperties: RJSFSchema; expected: unknown }>([
      { additionalProperties: { anyOf: [{ type: 'integer' }, { type: 'null' }] }, expected: 0 },
      { additionalProperties: { oneOf: [{ type: 'number' }, { type: 'null' }] }, expected: 0 },
      { additionalProperties: { type: 'integer', enum: [3, 4] }, expected: 3 },
      { additionalProperties: { type: 'number', enum: [3, 4] }, expected: 3 },
      { additionalProperties: { anyOf: [{ type: 'string', enum: ['a', 'b'] }, { type: 'null' }] }, expected: 'a' },
      { additionalProperties: { oneOf: [{ type: 'integer', enum: [3, 4] }, { type: 'null' }] }, expected: 3 },
      { additionalProperties: { anyOf: [{ type: 'integer' }, { type: 'null' }], const: null }, expected: null },
      { additionalProperties: { anyOf: [{ type: 'integer' }, { type: 'null' }], default: null }, expected: null },
      { additionalProperties: { type: 'integer', enum: [3, 4], default: 4 }, expected: 4 },
      {
        additionalProperties: {
          anyOf: [{ anyOf: [{ type: 'string', enum: ['p', 'q'] }, { type: 'number' }] }, { type: 'null' }],
        },
        expected: 'p',
      },
      { additionalProperties: { type: 'integer', anyOf: [{ enum: [5, 6] }, { minimum: 10 }] }, expected: 5 },
      { additionalProperties: { anyOf: [{ $ref: '#/definitions/letter' }, { type: 'null' }] }, expected: 'x' },
    ])(
      'should add a value valid for additionalProperties $additionalProperties (#5441)',
      async ({ additionalProperties, expected }) => {
        const customSchema: RJSFSchema = {
          ...schema,
          additionalProperties,
          definitions: { letter: { type: 'string', enum: ['x', 'y'] } },
        };
        const { onChange } = createFormComponent({ schema: customSchema, initialFormData: {} });

        await user.click(screen.getByRole('button', { name: 'Add Item' }));

        expectToHaveBeenCalledWithFormData(onChange, { newKey: expected }, 'root');
        expect(validator.isValid(customSchema, { newKey: expected }, customSchema)).toBe(true);
      },
    );

    it("should add the first enabled value of the option an X | null opens on, with that option's ui:enumDisabled (#5441)", async () => {
      const customSchema: RJSFSchema = {
        ...schema,
        additionalProperties: { anyOf: [{ type: 'string', enum: ['a', 'b'] }, { type: 'null' }] },
      };
      const uiSchema: UiSchema = { additionalProperties: { anyOf: [{ 'ui:enumDisabled': ['a'] }, {}] } };
      const { onChange } = createFormComponent({ schema: customSchema, uiSchema, initialFormData: {} });

      await user.click(screen.getByRole('button', { name: 'Add Item' }));

      expectToHaveBeenCalledWithFormData(onChange, { newKey: 'b' }, 'root');
    });

    it("should add a new default item if default is provided in the additionalProperties' schema", async () => {
      const customSchema: RJSFSchema = {
        ...schema,
        additionalProperties: {
          type: 'string',
          default: 'default value',
        },
      };
      const { node, onChange } = createFormComponent({
        schema: customSchema,
        initialFormData: {},
      });

      await user.click(node.querySelector('.rjsf-object-property-expand')!);

      expectToHaveBeenCalledWithFormData(onChange, { newKey: 'default value' }, 'root');
    });

    it('should add a new default item even if the schema of default value is invalid', async () => {
      const customSchema: RJSFSchema = {
        ...schema,
        additionalProperties: {
          type: 'string',
          default: 1,
        },
      };
      const { node, onChange } = createFormComponent({
        schema: customSchema,
        initialFormData: {},
      });

      await user.click(node.querySelector('.rjsf-object-property-expand')!);

      expectToHaveBeenCalledWithFormData(onChange, { newKey: 1 }, 'root');
    });

    it('should add a new item with the fully-computed nested defaults when additionalProperties is a $ref (issue #4266)', async () => {
      // The `default` sibling next to `$ref` should seed the computed defaults rather than being
      // discarded in favor of the referenced schema's own top-level `default` (which doesn't exist here).
      const customSchema: RJSFSchema = {
        ...schema,
        definitions: {
          namedThing: {
            type: 'object',
            properties: {
              // `name` has its own nested default that must be preserved alongside the sibling default.
              name: { type: 'string', default: 'unnamed' },
            },
          },
        },
        additionalProperties: {
          default: { active: true },
          $ref: '#/definitions/namedThing',
        },
      };
      const { node, onChange } = createFormComponent({
        schema: customSchema,
        initialFormData: {},
      });

      await user.click(node.querySelector('.rjsf-object-property-expand')!);

      expectToHaveBeenCalledWithFormData(onChange, { newKey: { name: 'unnamed', active: true } }, 'root');
    });

    it('should seed a property whose options disagree about the type with a value the first option holds', async () => {
      // The stub names no type where the options disagree, since choosing one is what settles it, and the selector
      // opens on the first option until a value matches another, so a seed of any other type than that option's is one
      // the field the user is handed cannot show
      const { node, onChange } = createFormComponent({
        schema: {
          ...schema,
          additionalProperties: { anyOf: [{ type: 'number' }, { type: 'boolean' }] },
        },
        initialFormData: {},
      });

      await user.click(node.querySelector('.rjsf-object-property-expand')!);

      expectToHaveBeenCalledWithFormData(onChange, { newKey: 0 }, 'root');
      expect(node.querySelector('#root_newKey')).toHaveValue('0');
    });

    it('should seed a property whose first option is a $ref with a value of the type that $ref names', async () => {
      // `retrieveSchema()` leaves the options unresolved, so the first one's own `$ref` has to be resolved before its
      // type is read: a reference names none of its own, where the field the selector opens on takes the type of what
      // it refers to, and the `New Value` string is a value that numeric field cannot show
      const { node, onChange } = createFormComponent({
        schema: {
          ...schema,
          definitions: { aNumber: { type: 'number' } },
          additionalProperties: { anyOf: [{ $ref: '#/definitions/aNumber' }, { type: 'boolean' }] },
        },
        initialFormData: {},
      });

      await user.click(node.querySelector('.rjsf-object-property-expand')!);

      expectToHaveBeenCalledWithFormData(onChange, { newKey: 0 }, 'root');
      expect(node.querySelector('#root_newKey')).toHaveValue('0');
    });

    it('should apply the ui:definitions of a $ref additionalProperties that names no type', async () => {
      // The stub keeps the marker naming the definition the property was described through, which is what
      // `resolveUiSchema()` reads to find the definition's own uiSchema
      const { node } = createFormComponent({
        schema: {
          ...schema,
          definitions: { email: { format: 'email' } },
          additionalProperties: { $ref: '#/definitions/email' },
        },
        uiSchema: { 'ui:definitions': { '#/definitions/email': { 'ui:placeholder': 'name@example.com' } } },
        initialFormData: { contact: 'someone@example.com' },
      });

      expect(node.querySelector('#root_contact')).toHaveAttribute('placeholder', 'name@example.com');
    });

    it('should generate the specified default key and value inputs if default is provided outside of additionalProperties schema', () => {
      const customSchema: RJSFSchema = {
        ...schema,
        default: {
          defaultKey: 'defaultValue',
        },
      };
      const { getFormData } = createFormComponent({
        schema: customSchema,
        initialFormData: {},
      });

      expect(getFormData()).toEqual({ defaultKey: 'defaultValue' });
    });

    it('should generate the specified default key/value input with custom formData provided', () => {
      const customSchema: RJSFSchema = {
        ...schema,
        default: {
          defaultKey: 'defaultValue',
        },
      };
      const { getFormData } = createFormComponent({
        schema: customSchema,
        initialFormData: {
          someData: 'someValue',
        },
      });

      expect(getFormData()).toEqual({ defaultKey: 'defaultValue', someData: 'someValue' });
    });

    it('should edit the specified default key without duplicating', async () => {
      const customSchema: RJSFSchema = {
        ...schema,
        default: {
          defaultKey: 'defaultValue',
        },
      };
      const { node, onChange } = createFormComponent({
        schema: customSchema,
        initialFormData: {},
      });

      const defaultKeyInput = elementOf(node, '#root_defaultKey__key');
      await user.clear(defaultKeyInput);
      await user.type(defaultKeyInput, 'newDefaultKey');
      await user.tab();

      expectToHaveBeenCalledWithFormData(onChange, { newDefaultKey: 'defaultValue' }, 'root');
    });

    it('should remove the specified default key/value input item', async () => {
      const customSchema: RJSFSchema = {
        ...schema,
        default: {
          defaultKey: 'defaultValue',
        },
      };
      const { node, onChange } = createFormComponent({
        schema: customSchema,
        initialFormData: {},
      });

      await user.click(node.querySelector('.rjsf-object-property-remove')!);

      expectToHaveBeenCalledWithFormData(onChange, {}, 'root');
    });

    it('should handle nested additional property default key/value input generation', () => {
      const customSchema: RJSFSchema = {
        ...schema,
        default: {
          defaultKey: 'defaultValue',
        },
        properties: {
          nested: {
            type: 'object',
            properties: {
              bar: {
                type: 'object',
                additionalProperties: {
                  type: 'string',
                },
                default: {
                  baz: 'value',
                },
              },
            },
          },
        },
      };

      const { getFormData } = createFormComponent({
        schema: customSchema,
        initialFormData: {},
      });

      expect(getFormData()).toEqual({
        defaultKey: 'defaultValue',
        nested: {
          bar: {
            baz: 'value',
          },
        },
      });
    });

    it('should remove nested additional property default key/value input', async () => {
      const customSchema: RJSFSchema = {
        ...schema,
        properties: {
          nested: {
            type: 'object',
            properties: {
              bar: {
                type: 'object',
                additionalProperties: {
                  type: 'string',
                },
                default: {
                  baz: 'value',
                },
              },
            },
          },
        },
      };

      const { node, onChange } = createFormComponent({
        schema: customSchema,
        initialFormData: {},
      });

      await user.click(node.querySelector('.rjsf-object-property-remove')!);

      expectToHaveBeenCalledWithFormData(onChange, { nested: { bar: {} } }, 'root_nested_bar');
    });

    it('should not provide an expand button if length equals maxProperties', () => {
      const { node } = createFormComponent({
        schema: { maxProperties: 1, ...schema },
        initialFormData: { first: 1 },
      });

      expect(node.querySelector('.rjsf-object-property-expand')).toBeNull();
    });

    it('should provide an expand button if length is less than maxProperties', () => {
      const { node } = createFormComponent({
        schema: { maxProperties: 2, ...schema },
        initialFormData: { first: 1 },
      });

      expect(node.querySelector('.rjsf-object-property-expand')).not.toBeNull();
    });

    it('should not provide an expand button if expandable is expliclty false regardless of maxProperties value', () => {
      const { node } = createFormComponent({
        schema: { maxProperties: 2, ...schema },
        initialFormData: { first: 1 },
        uiSchema: {
          'ui:options': {
            expandable: false,
          },
        },
      });

      expect(node.querySelector('.rjsf-object-property-expand')).toBeNull();
    });

    it('should ignore expandable value if maxProperties constraint is not satisfied', () => {
      const { node } = createFormComponent({
        schema: { maxProperties: 1, ...schema },
        initialFormData: { first: 1 },
        uiSchema: {
          'ui:options': {
            expandable: true,
          },
        },
      });

      expect(node.querySelector('.rjsf-object-property-expand')).toBeNull();
    });

    it('should not have delete button if expand button has not been clicked', () => {
      const { node } = createFormComponent({ schema });

      expect(node.querySelector('.rjsf-object-property-remove')).toBeNull();
    });

    it('should have delete button if expand button has been clicked', async () => {
      const { node } = createFormComponent({
        schema,
      });

      expect(node.querySelector('.rjsf-object-property-remove')).toBeNull();

      await user.click(node.querySelector('.rjsf-object-property-expand')!);

      expect(node.querySelector('.rjsf-object-property-remove')).not.toBeNull();
    });

    it('delete button should delete key-value pair', async () => {
      const { node } = createFormComponent({
        schema,
        initialFormData: { first: 1 },
      });
      expect(node.querySelector('#root_first__key')).toHaveValue('first');
      await user.click(node.querySelector('.rjsf-object-property-remove')!);
      expect(node.querySelector('#root_first__key')).not.toBeInTheDocument();
    });

    it('delete button should delete correct pair', async () => {
      const { node } = createFormComponent({
        schema,
        initialFormData: { first: 1, second: 2, third: 3 },
      });
      const selector = '.rjsf-object-property-remove';
      expect(node.querySelectorAll(selector)).toHaveLength(3);
      await user.click(node.querySelectorAll(selector)[1]);
      expect(node.querySelector('#root_second__key')).not.toBeInTheDocument();
      expect(node.querySelectorAll(selector)).toHaveLength(2);
    });

    it('deleting content of value input should not delete pair', async () => {
      const { node, onChange } = createFormComponent({
        schema,
        initialFormData: { first: 1 },
      });

      await user.clear(node.querySelector('#root_first')!);

      expectToHaveBeenCalledWithFormData(onChange, { first: '' }, 'root_first');
    });

    it('should change content of value input to boolean false', async () => {
      const { node, onChange } = createFormComponent({
        schema: {
          ...schema,
          additionalProperties: true,
        },
        initialFormData: { first: true },
      });

      await user.click(node.querySelector('#root_first')!);

      expectToHaveBeenCalledWithFormData(onChange, { first: false }, 'root_first');
    });

    it('should change content of value input to number 0', async () => {
      const { node, onChange } = createFormComponent({
        schema: {
          ...schema,
          additionalProperties: true,
        },
        initialFormData: { first: 1 },
      });

      const input = node.querySelector<HTMLInputElement>('#root_first')!;
      await user.type(input, '0', { initialSelectionStart: 0, initialSelectionEnd: input.value.length });

      expectToHaveBeenCalledWithFormData(onChange, { first: 0 }, 'root_first');
    });

    it('should change content of value input to null', async () => {
      const { node, onChange } = createFormComponent({
        schema,
        initialFormData: { first: 'str' },
      });

      await user.clear(node.querySelector('#root_first')!);

      expectToHaveBeenCalledWithFormData(onChange, { first: '' }, 'root_first');
    });

    it.each([
      { propName: 'name', propSchema: { type: 'string' as const }, initialValue: 'a' },
      { propName: 'count', propSchema: { type: 'number' as const }, initialValue: 3 },
    ])(
      'deleting content of a nested $propName input should omit the key rather than store an empty string (#5222)',
      async ({ propName, propSchema, initialValue }) => {
        const nestedSchema: RJSFSchema = {
          type: 'object',
          additionalProperties: {
            type: 'object',
            properties: {
              [propName]: propSchema,
            },
          },
        };
        const { node, onChange } = createFormComponent({
          schema: nestedSchema,
          initialFormData: { Example: { [propName]: initialValue } },
        });

        await user.clear(node.querySelector(`#root_Example_${propName}`)!);

        expectToHaveBeenCalledWithFormData(
          onChange,
          { Example: { [propName]: undefined } },
          `root_Example_${propName}`,
        );
        // the entry and its key input must survive the clear
        expect(node.querySelector('#root_Example__key')).toHaveValue('Example');
      },
    );

    it('deleting content of a nested value input should respect a custom ui:emptyValue on that field (#5222)', async () => {
      const nestedSchema: RJSFSchema = {
        type: 'object',
        additionalProperties: {
          type: 'object',
          properties: {
            name: { type: 'string' },
          },
        },
      };
      const { node, onChange } = createFormComponent({
        schema: nestedSchema,
        uiSchema: { additionalProperties: { name: { 'ui:emptyValue': 'custom-default' } } },
        initialFormData: { Example: { name: 'a' } },
      });

      await user.clear(node.querySelector('#root_Example_name')!);

      expectToHaveBeenCalledWithFormData(onChange, { Example: { name: 'custom-default' } }, 'root_Example_name');
      // the entry and its key input must survive the clear
      expect(node.querySelector('#root_Example__key')).toHaveValue('Example');
    });

    it('deleting content of a nested value input behind a $ref should omit the key rather than store an empty string (issue #5222)', async () => {
      const nestedSchema: RJSFSchema = {
        type: 'object',
        definitions: {
          project: {
            type: 'object',
            properties: {
              name: { type: 'string' },
            },
          },
        },
        additionalProperties: { $ref: '#/definitions/project' },
      };
      const { node, onChange } = createFormComponent({
        schema: nestedSchema,
        initialFormData: { Example: { name: 'a' } },
      });

      await user.clear(node.querySelector('#root_Example_name')!);

      expectToHaveBeenCalledWithFormData(onChange, { Example: { name: undefined } }, 'root_Example_name');
      expect(node.querySelector('#root_Example__key')).toHaveValue('Example');
    });
  });

  describe('additionalPropertiesWhenAbsent', () => {
    const addButtonOf = (node: Element) => node.querySelector('.rjsf-object-property-expand');

    it('offers no add button for an object naming no additionalProperties by default (#2137)', () => {
      const { node } = createFormComponent({ schema: { type: 'object' } });

      expect(addButtonOf(node)).toBeNull();
    });

    it("adds a property to an object naming no additionalProperties under 'allow' (#2137)", async () => {
      const { node, onChange } = createFormComponent({
        schema: { type: 'object' },
        additionalPropertiesWhenAbsent: 'allow',
      });

      await user.click(elementOf(node, '.rjsf-object-property-expand'));

      expectToHaveBeenCalledWithFormData(onChange, { newKey: 'New Value' }, 'root');
      expect(node.querySelector('#root_newKey__key')).toHaveValue('newKey');
    });

    it("renders the extra keys of the data with key inputs under 'allow', and none under 'forbid'", () => {
      const schema: RJSFSchema = { type: 'object', properties: { a: { type: 'string' } } };
      const initialFormData = { a: 'x', extra: 'y' };
      const forbidding = createFormComponent({ schema, initialFormData, additionalPropertiesWhenAbsent: 'forbid' });
      expect(forbidding.node.querySelector('#root_extra')).toBeNull();
      forbidding.unmount();

      const { node } = createFormComponent({ schema, initialFormData, additionalPropertiesWhenAbsent: 'allow' });

      expect(node.querySelector('#root_extra__key')).toHaveValue('extra');
      expect(node.querySelector('#root_extra')).toHaveValue('y');
    });

    it("keeps a property added under 'allow' through a live omit", async () => {
      const { node, onChange } = createFormComponent({
        schema: { type: 'object', properties: { a: { type: 'string' } } },
        additionalPropertiesWhenAbsent: 'allow',
        omitExtraData: true,
        liveOmit: 'onChange',
      });

      await user.click(elementOf(node, '.rjsf-object-property-expand'));
      await user.clear(elementOf(node, '#root_newKey'));
      await user.type(elementOf(node, '#root_newKey'), 'v');

      expectToHaveBeenCalledWithFormData(onChange, { newKey: 'v' }, 'root_newKey');
    });

    it.each([
      ['names nothing, by default', {}, 'forbid'],
      ["names nothing, under 'allow'", {}, 'allow'],
      ['names additionalProperties: true', { additionalProperties: true }, 'forbid'],
    ] as const)(
      'renders the extra keys of an option offering options in turn once, in its own field, where the object %s',
      async (_, parentKeywords, additionalPropertiesWhenAbsent) => {
        const schema: RJSFSchema = {
          type: 'object',
          ...parentKeywords,
          oneOf: [
            {
              title: 'A',
              oneOf: [{ title: 'A1', properties: { x: { type: 'string' } }, additionalProperties: { type: 'string' } }],
            },
          ],
        };
        const { node, onChange } = createFormComponent({
          schema,
          initialFormData: { x: 'a', extra: 'e' },
          additionalPropertiesWhenAbsent,
        });

        // The object, A and A1 each render a field at the root's path; A's takes the extra keys of all three, and knows
        // A1 declares `x`, where the object's read `x` and `extra` as its own beside A's
        expect(node.querySelectorAll('.rjsf-object-property-expand')).toHaveLength(1);
        expect(node.querySelectorAll('#root_x')).toHaveLength(1);
        expect(node.querySelectorAll('#root_extra__key')).toHaveLength(1);
        await user.click(elementOf(node, '.rjsf-object-property-expand'));

        expectToHaveBeenCalledWithFormData(onChange, { x: 'a', extra: 'e', newKey: 'New Value' }, 'root');
      },
    );

    it.each(['forbid', 'allow'] as const)(
      'renders the extra keys of an option naming its own type and offering options in turn once, where the object names nothing (%s)',
      (additionalPropertiesWhenAbsent) => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { p: { type: 'string' } },
          oneOf: [
            {
              title: 'A',
              type: 'object',
              oneOf: [{ title: 'A1', properties: { x: { type: 'string' } }, additionalProperties: { type: 'string' } }],
            },
          ],
        };
        const { node } = createFormComponent({
          schema,
          initialFormData: { p: '1', x: 'a', extra: 'e' },
          additionalPropertiesWhenAbsent,
        });

        // The object names no extra-key keyword, and A's field takes the extra keys all the same, leaving `p` to the
        // object's
        for (const id of ['root_p', 'root_x', 'root_extra__key']) {
          expect(node.querySelectorAll(`#${id}`)).toHaveLength(1);
        }
        expect(node.querySelector('#root_p__key')).toBeNull();
        expect(node.querySelectorAll('.rjsf-object-property-expand')).toHaveLength(1);
      },
    );

    it('renders a property the object declares once, beside an option naming no type that offers options in turn, where the object names nothing', () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: { p: { type: 'string' } },
        oneOf: [
          {
            title: 'A',
            oneOf: [{ title: 'A1', properties: { x: { type: 'string' } }, additionalProperties: { type: 'string' } }],
          },
        ],
      };
      const { node } = createFormComponent({ schema, initialFormData: { p: '1', x: 'a', extra: 'e' } });

      // A takes the object's type, so its field renders beside A1's and takes A1's extra keys
      for (const id of ['root_p', 'root_x', 'root_extra__key']) {
        expect(node.querySelectorAll(`#${id}`)).toHaveLength(1);
      }
      expect(node.querySelector('#root_p__key')).toBeNull();
      expect(node.querySelectorAll('.rjsf-object-property-expand')).toHaveLength(1);
    });

    it('renders a property the object declares once, beside an option taking its extra keys in its place', () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: { p: { type: 'string' } },
        additionalProperties: true,
        oneOf: [{ title: 'A', oneOf: [{ title: 'A1', properties: { x: { type: 'string' } } }] }],
      };
      const { node } = createFormComponent({ schema, initialFormData: { p: '1', x: 'a', extra: 'e' } });

      expect(node.querySelectorAll('#root_p')).toHaveLength(1);
      expect(node.querySelector('#root_p__key')).toBeNull();
      expect(node.querySelectorAll('#root_extra__key')).toHaveLength(1);
    });

    it('forbids an extra key an option forbids, though the object above it describes the key, where the option takes them', () => {
      const schema: RJSFSchema = {
        type: 'object',
        patternProperties: { '^p': { type: 'number' } },
        oneOf: [
          { title: 'A', additionalProperties: false, oneOf: [{ title: 'A1', properties: { x: { type: 'string' } } }] },
        ],
      };
      const { node } = createFormComponent({ schema, initialFormData: { x: 'a', p1: 1 } });

      // Judged by the object's keywords and the option's apart, as validation judges it: A rejects the key
      expect(node.querySelector('input#root_p1')).toBeNull();
      expect(node.querySelector('#root_p1__key')).toHaveValue('p1');
    });

    it('renders the extra keys once, in the innermost field, through options offering options two levels down', () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: { p: { type: 'string' } },
        additionalProperties: true,
        oneOf: [
          {
            title: 'A',
            properties: { q: { type: 'string' } },
            oneOf: [{ title: 'A1', oneOf: [{ title: 'A2', properties: { x: { type: 'string' } } }] }],
          },
        ],
      };
      const { node } = createFormComponent({ schema, initialFormData: { p: '1', q: '2', x: 'a', extra: 'e' } });

      for (const id of ['root_p', 'root_q', 'root_x', 'root_extra__key']) {
        expect(node.querySelectorAll(`#${id}`)).toHaveLength(1);
      }
      expect(node.querySelectorAll('.rjsf-object-property-expand')).toHaveLength(1);
    });

    describe('lays out an object union that can neither add an extra key nor holds one as a pure union', () => {
      const union = (keyword: RJSFSchema): RJSFSchema => ({
        type: 'object',
        title: 'Thing',
        ...keyword,
        oneOf: [
          { title: 'A', properties: { a: { type: 'string' } } },
          { title: 'B', properties: { b: { type: 'string' } } },
        ],
      });
      const expandableOff = { 'ui:options': { expandable: false } };

      it.each([
        ["under 'allow', naming no keyword", union({}), 'allow'],
        ["under 'forbid', beside an additionalProperties: true", union({ additionalProperties: true }), 'forbid'],
      ] as const)('with its expandable off, %s', (_, schema, additionalPropertiesWhenAbsent) => {
        const { node } = createFormComponent({
          schema,
          uiSchema: expandableOff,
          additionalPropertiesWhenAbsent,
          initialFormData: { a: 'x' },
        });

        expect(node.querySelector('#root__XxxOf')).not.toBeInTheDocument();
        expect(screen.getAllByText('Thing')).toHaveLength(1);
      });
      it('renders its own field beside the option while the data holds an extra key', () => {
        const { node } = createFormComponent({
          schema: union({}),
          uiSchema: expandableOff,
          additionalPropertiesWhenAbsent: 'allow',
          initialFormData: { a: 'x', extra: 'e' },
        });

        expect(node.querySelector('#root__XxxOf')).toBeInTheDocument();
        expect(node.querySelector('#root_extra__key')).toBeInTheDocument();
      });
      it("drops its own field once the data reaches the object's maxProperties", async () => {
        const { node } = createFormComponent({
          schema: union({ maxProperties: 1 }),
          additionalPropertiesWhenAbsent: 'allow',
        });
        expect(node.querySelector('#root__XxxOf')).toBeInTheDocument();

        await user.type(node.querySelector('#root_a')!, 'x');

        expect(node.querySelector('#root__XxxOf')).not.toBeInTheDocument();
        expect(node.querySelector('#root_a')).toHaveFocus();
      });
    });

    it("hands a named field given to an option offering options of its own the object's extra keys", () => {
      const Named = vi.fn((_props: FieldProps) => null);
      createFormComponent({
        schema: {
          type: 'object',
          additionalProperties: { type: 'string' },
          oneOf: [{ title: 'A', oneOf: [{ title: 'A1', properties: { x: { type: 'string' } } }] }],
        },
        uiSchema: { oneOf: [{ 'ui:field': Named }] },
        initialFormData: { extra: 'e' },
      });

      expect(Named).toHaveBeenLastCalledWith(
        expect.objectContaining({
          schema: expect.objectContaining({
            additionalProperties: { type: 'string' },
            properties: { extra: expect.objectContaining({ type: 'string' }) },
          }),
          formData: { extra: 'e' },
        }),
        undefined,
      );
    });

    describe("an option taking the extra keys in its object's place keeps the object's bounds on them", () => {
      const nested = (bounds: RJSFSchema): RJSFSchema => ({
        type: 'object',
        additionalProperties: true,
        ...bounds,
        oneOf: [{ title: 'A', oneOf: [{ properties: { x: { type: 'string' } } }] }],
      });

      it('offers no add button once the maxProperties of the object is reached', () => {
        const schema = nested({ maxProperties: 2 });
        expect(addButtonOf(createFormComponent({ schema, initialFormData: { x: 'a' } }).node)).not.toBeNull();
        expect(addButtonOf(createFormComponent({ schema, initialFormData: { x: 'a', p: '1' } }).node)).toBeNull();
      });

      it("adds a key under a name the object's propertyNames allows", async () => {
        const { node, onChange } = createFormComponent({
          schema: nested({ propertyNames: { enum: ['p', 'q'] } }),
          initialFormData: { x: 'a', p: '1' },
        });

        await user.click(elementOf(node, '.rjsf-object-property-expand'));

        expect(Object.keys(onChange.mock.lastCall?.[0].formData)).toEqual(['x', 'p', 'q']);
      });

      it("reads the object's expandable and additionalProperties entry where the option has a uiSchema of its own", () => {
        const schema = nested({});
        const closed = createFormComponent({
          schema,
          initialFormData: { x: 'a' },
          uiSchema: { 'ui:options': { expandable: false }, oneOf: [{}] },
        });
        expect(addButtonOf(closed.node)).toBeNull();

        const { node } = createFormComponent({
          schema,
          initialFormData: { x: 'a', p: 'v' },
          uiSchema: { additionalProperties: { 'ui:widget': 'textarea' }, oneOf: [{}] },
        });
        expect(elementOf(node, '#root_p').tagName).toBe('TEXTAREA');
      });

      it("requires an extra key the object's additionalProperties entry requires where the option has a uiSchema of its own", async () => {
        const { node, onSubmit, onError } = createFormComponent({
          // A key holding nothing renders a field only where the keyword describes it
          schema: nested({ additionalProperties: { type: 'string' } }),
          initialFormData: { x: 'a', p: undefined },
          uiSchema: { additionalProperties: { 'ui:required': true }, oneOf: [{}] },
          noHtml5Validate: true,
        });

        await submitForm(node, user);

        expect(onSubmit).not.toHaveBeenCalled();
        expect(onError.mock.lastCall?.[0]).toEqual([expect.objectContaining({ property: '.p' })]);
      });
    });

    it("offers no add button for an object whose unevaluatedProperties forbids extra keys, even under 'allow'", () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: { a: { type: 'string' } },
        unevaluatedProperties: false,
      };
      const { node } = createFormComponent({ schema, additionalPropertiesWhenAbsent: 'allow' });

      expect(addButtonOf(node)).toBeNull();
    });

    it.each<[string, RJSFSchema['additionalProperties']]>([
      ['true', true],
      ['{}', {}],
    ])(
      'offers the add button and renders the extra keys of an object whose additionalProperties is %s beside an allOf (#5886)',
      (_, additionalProperties) => {
        const schema: RJSFSchema = {
          type: 'object',
          additionalProperties,
          allOf: [{ properties: { a: { type: 'string' } } }],
        };
        const { node } = createFormComponent({ schema, initialFormData: { a: 'x', extra: 'y' } });

        expect(addButtonOf(node)).not.toBeNull();
        expect(node.querySelector('#root_extra')).toHaveValue('y');
      },
    );

    it.each<[string, RJSFSchema['additionalProperties']]>([
      ['true', true],
      ['{}', {}],
    ])(
      'offers the add button and renders the extra keys of a property whose additionalProperties is %s in an option an allOf holding options of its own merges with (#5958)',
      (_, additionalProperties) => {
        const schema: RJSFSchema = {
          type: 'object',
          oneOf: [{ properties: { p: { type: 'object', additionalProperties } } }],
          allOf: [{ oneOf: [{ properties: { p: { properties: { a: { type: 'string' } } } } }] }],
        };
        const { node } = createFormComponent({ schema, initialFormData: { p: { a: 'x', extra: 'y' } } });

        expect(addButtonOf(node)).not.toBeNull();
        expect(node.querySelector('#root_p_extra')).toHaveValue('y');
      },
    );

    it.each<[string, (subschema: RJSFSchema) => RJSFSchema]>([
      ['a pattern property', (subschema) => ({ patternProperties: { '^p': subschema } })],
      ['an additional property', (subschema) => ({ additionalProperties: subschema })],
    ])(
      'offers the add button and renders the extra keys of %s whose additionalProperties: true an allOf merges with another declaration of it (#5958)',
      (_, holding) => {
        const schema: RJSFSchema = {
          type: 'object',
          allOf: [
            holding({ type: 'object', additionalProperties: true }),
            holding({ properties: { a: { type: 'string' } } }),
          ],
        };
        const { node } = createFormComponent({ schema, initialFormData: { p: { a: 'x', extra: 'y' } } });

        expect(node.querySelectorAll('.rjsf-object-property-expand')).toHaveLength(2);
        expect(node.querySelector('#root_p_extra')).toHaveValue('y');
      },
    );

    it("leaves out of a merged option the property the other option's unevaluatedProperties: false rejects (#5958)", () => {
      const schema: RJSFSchema = {
        type: 'object',
        oneOf: [{ properties: { b: { type: 'number' } }, additionalProperties: true }],
        allOf: [{ oneOf: [{ properties: { c: { type: 'string' } }, unevaluatedProperties: false }] }],
      };
      const { node } = createFormComponent({ schema });

      expect(node.querySelector('#root_c')).not.toBeNull();
      expect(node.querySelector('#root_b')).toBeNull();
    });

    it("renders the properties an allOf entry's unevaluatedProperties: false rejects only where the keyword sits beside the allOf (#5958)", () => {
      const own: RJSFSchema = { type: 'object', properties: { own: { type: 'string' } } };
      const a: RJSFSchema = { properties: { a: { type: 'string' } } };
      const ids = (schema: RJSFSchema) =>
        [...createFormComponent({ schema }).node.querySelectorAll('input')].map((input) => input.id);

      expect(ids({ ...own, allOf: [{ ...a, unevaluatedProperties: false }] })).toEqual(['root_a']);
      expect(ids({ ...own, allOf: [{ oneOf: [a], unevaluatedProperties: false }] })).toEqual(['root_a']);
      expect(ids({ ...own, unevaluatedProperties: false, allOf: [a] })).toEqual(['root_own', 'root_a']);
    });

    it("renders the property an if declares beside the entry's unevaluatedProperties: false, and not one nothing in the entry declares (#5958)", () => {
      const string: RJSFSchema = { type: 'string' };
      const schema: RJSFSchema = {
        type: 'object',
        properties: { kind: string, own: string },
        allOf: [
          {
            if: { properties: { kind: { const: 'a' } }, required: ['kind'] },
            then: { properties: { x: string } },
            unevaluatedProperties: false,
          },
        ],
      };
      const { node } = createFormComponent({ schema, initialFormData: { kind: 'a' } });

      expect([...node.querySelectorAll('input')].map((input) => input.id)).toEqual(['root_kind', 'root_x']);
    });

    it('offers the add button once the setting changes to allow', () => {
      const schema: RJSFSchema = { type: 'object' };
      const { node, rerender } = createFormComponent({ schema });
      expect(addButtonOf(node)).toBeNull();

      rerender({ schema, additionalPropertiesWhenAbsent: 'allow' });

      expect(addButtonOf(node)).not.toBeNull();
    });
  });

  describe('propertyNames', () => {
    const schema: RJSFSchema = {
      type: 'object',
      additionalProperties: { type: 'string' },
      propertyNames: { enum: ['a', 'b', 'c', 'd'] },
    };

    it('should render the additional property key as a select of the allowed names', () => {
      const { node } = createFormComponent({ schema, initialFormData: { a: 'first' } });

      const keySelect = elementOf(node, 'select#root_a__key', HTMLSelectElement);
      expect(keySelect).not.toBeNull();
      expect(node.querySelector('input#root_a__key')).toBeNull();
      expect([...keySelect.options].map((option) => option.textContent)).toEqual(['a', 'b', 'c', 'd']);
      expect(keySelect).toHaveDisplayValue('a');
    });

    it('should leave the names sibling properties already hold out of the select', () => {
      const { node } = createFormComponent({ schema, initialFormData: { a: 'first', c: 'second' } });

      const optionsFor = (key: string) =>
        [...elementOf(node, `select#root_${key}__key`, HTMLSelectElement).options]
          .map((option) => option.textContent)
          .filter(Boolean);
      expect(optionsFor('a')).toEqual(['a', 'b', 'd']);
      expect(optionsFor('c')).toEqual(['b', 'c', 'd']);
    });

    it('should rename the property as soon as a name is selected', async () => {
      const { node, onChange } = createFormComponent({ schema, initialFormData: { a: 'first' } });

      await user.selectOptions(elementOf(node, 'select#root_a__key'), 'd');

      expectToHaveBeenCalledWithFormData(onChange, { d: 'first' }, 'root');
    });

    it('should add a new property under the first allowed name that is still free', async () => {
      const { node, onChange } = createFormComponent({ schema, initialFormData: { a: 'first' } });

      await user.click(node.querySelector('.rjsf-object-property-expand')!);

      expectToHaveBeenCalledWithFormData(onChange, { a: 'first', b: 'New Value' }, 'root');
    });

    it('should skip a name the schema declares as a property of its own when adding', async () => {
      const { node, onChange } = createFormComponent({
        schema: { ...schema, properties: { a: { type: 'string' } } },
        initialFormData: {},
      });

      await user.click(node.querySelector('.rjsf-object-property-expand')!);

      expectToHaveBeenCalledWithFormData(onChange, { b: 'New Value' }, 'root');
    });

    it('should add under a free name when a key matches no pattern of a patternProperties object', async () => {
      // `retrieveSchema()` stubs every form data key into the properties, a key matching no pattern included, which is
      // what lets the search for a free name read the properties alone
      const { node, onChange } = createFormComponent({
        schema: {
          type: 'object',
          patternProperties: { '^a': { type: 'string' } },
          propertyNames: { enum: ['xyz', 'abc'] },
        },
        initialFormData: { xyz: 'first' },
      });

      await user.click(node.querySelector('.rjsf-object-property-expand')!);

      // The only free name matches a pattern, so the new property is seeded from that pattern's schema
      expectToHaveBeenCalledWithFormData(onChange, { xyz: 'first', abc: 'New Value' }, 'root');
    });

    it('should prefer a name matching a pattern when the object names no additionalProperties', async () => {
      // Nothing but the patterns describes a name here, so the matching one is preferred over the first the `enum`
      // lists — it is the only one with a schema to seed from, and the only one `omitExtraData` keeps
      const { node, onChange } = createFormComponent({
        schema: {
          type: 'object',
          patternProperties: { '^a': { type: 'string' } },
          propertyNames: { enum: ['xyz', 'abc'] },
        },
        initialFormData: {},
      });

      await user.click(node.querySelector('.rjsf-object-property-expand')!);

      expectToHaveBeenCalledWithFormData(onChange, { abc: 'New Value' }, 'root');
      expect(node.querySelector('#root_abc')).toHaveValue('New Value');
    });

    it('should add a property that survives omitExtraData when only the patterns describe a name', async () => {
      // `omitExtraData` keeps only the data a schema describes, and patterns describe no name they don't match, so a
      // new property added under an unmatched name would be pruned the moment it was added
      const { node, onChange } = createFormComponent({
        schema: {
          type: 'object',
          patternProperties: { '^a': { type: 'string' } },
          propertyNames: { enum: ['xyz', 'abc'] },
        },
        initialFormData: {},
        omitExtraData: true,
        liveOmit: 'onChange',
      });

      await user.click(node.querySelector('.rjsf-object-property-expand')!);

      expectToHaveBeenCalledWithFormData(onChange, { abc: 'New Value' }, 'root');
      expect(node.querySelector('#root_abc')).toHaveValue('New Value');
    });

    it('should prefer a name matching a pattern when additionalProperties forbids every other name', async () => {
      const { node, onChange } = createFormComponent({
        schema: {
          type: 'object',
          patternProperties: { '^a': { type: 'string' } },
          additionalProperties: false,
          propertyNames: { enum: ['xyz', 'abc'] },
        },
        initialFormData: {},
      });

      await user.click(node.querySelector('.rjsf-object-property-expand')!);

      // `abc` is the only free name a pattern matches, and so the only one with a schema to seed from
      expectToHaveBeenCalledWithFormData(onChange, { abc: 'New Value' }, 'root');
    });

    it('should seed a null when additionalProperties forbids the only name left to add under', async () => {
      // No free name matches a pattern, so the new property has to go under one `additionalProperties: false` forbids,
      // which `retrieveSchema()` can only stub as `{ type: 'null' }`: any other seed would be a value that field
      // cannot show and nothing in the form could edit away
      const { node, onChange } = createFormComponent({
        schema: {
          type: 'object',
          patternProperties: { '^a': { type: 'string' } },
          additionalProperties: false,
          propertyNames: { enum: ['xyz'] },
        },
        initialFormData: {},
      });

      await user.click(node.querySelector('.rjsf-object-property-expand')!);

      expectToHaveBeenCalledWithFormData(onChange, { xyz: null }, 'root');
    });

    it('should seed a null when unevaluatedProperties forbids the only name left to add under', async () => {
      // The forbidding keyword differs, but the name is as undescribed as it is under `additionalProperties: false`,
      // so the seed has to be the one `retrieveSchema()`'s `{ type: 'null' }` stub can show
      const { node, onChange } = createFormComponent({
        schema: {
          type: 'object',
          patternProperties: { '^a': { type: 'string' } },
          unevaluatedProperties: false,
          propertyNames: { enum: ['xyz'] },
        },
        initialFormData: {},
      });

      await user.click(node.querySelector('.rjsf-object-property-expand')!);

      expectToHaveBeenCalledWithFormData(onChange, { xyz: null }, 'root');
    });

    it('should seed the defaults of the branch the subschema default takes', async () => {
      // Resolving the subschema against no data at all answers its `if` with an empty object, which satisfies any
      // condition vacuously, so the seed would carry the `then` defaults for a `default` the `else` branch describes
      const { node, onChange } = createFormComponent({
        schema: {
          type: 'object',
          additionalProperties: {
            type: 'object',
            default: { kind: 'b' },
            properties: { kind: { type: 'string' } },
            if: { properties: { kind: { const: 'a' } } },
            then: { properties: { x: { type: 'string', default: 'ax' } } },
            else: { properties: { y: { type: 'string', default: 'by' } } },
          },
        },
      });

      await user.click(node.querySelector('.rjsf-object-property-expand')!);

      expectToHaveBeenCalledWithFormData(onChange, { newKey: { kind: 'b', y: 'by' } }, 'root');
    });

    it('should prefer a name no pattern matches over one a pattern forbids', async () => {
      // Nothing describes `zzz`, but nothing forbids it either, so it renders a field for whatever it comes to hold —
      // where `abc`, which the `false` pattern rejects, can only be stubbed as `{ type: 'null' }`
      const { node, onChange } = createFormComponent({
        schema: {
          type: 'object',
          patternProperties: { '^a': false },
          propertyNames: { enum: ['abc', 'zzz'] },
        },
        initialFormData: {},
      });

      await user.click(node.querySelector('.rjsf-object-property-expand')!);

      expectToHaveBeenCalledWithFormData(onChange, { zzz: 'New Value' }, 'root');
    });

    it('should prefer a name additionalProperties describes over one a pattern forbids', async () => {
      // The `additionalProperties` schema describes `zzz` as fully as a pattern would, so there is no matching pattern
      // to prefer — but `abc`, which the `false` pattern rejects, can still only be stubbed as `{ type: 'null' }`, so
      // the name that schema describes is the one a field can be rendered for
      const { node, onChange } = createFormComponent({
        schema: {
          type: 'object',
          patternProperties: { '^a': false },
          additionalProperties: { type: 'number' },
          propertyNames: { enum: ['abc', 'zzz'] },
        },
        initialFormData: {},
      });

      await user.click(node.querySelector('.rjsf-object-property-expand')!);

      expectToHaveBeenCalledWithFormData(onChange, { zzz: 0 }, 'root');
    });

    it('should prefer a name a pattern matches over one only unevaluatedProperties describes', async () => {
      // `unevaluatedProperties` describes the value a pattern-unmatched name may hold without describing the name
      // itself, where a pattern describes both, so the pattern-matched name is the one the schema has the most to say
      // about
      const { node, onChange } = createFormComponent({
        schema: {
          type: 'object',
          patternProperties: { '^a': { type: 'string' } },
          unevaluatedProperties: { type: 'number' },
          propertyNames: { enum: ['zzz', 'abc'] },
        },
        initialFormData: {},
      });

      await user.click(node.querySelector('.rjsf-object-property-expand')!);

      expectToHaveBeenCalledWithFormData(onChange, { abc: 'New Value' }, 'root');
    });

    it('should seed a name matching no pattern from additionalProperties when it gives every name a schema', async () => {
      const { node, onChange } = createFormComponent({
        schema: {
          type: 'object',
          patternProperties: { '^a': { type: 'string' } },
          additionalProperties: { type: 'string' },
          propertyNames: { enum: ['xyz', 'abc'] },
        },
        initialFormData: {},
      });

      await user.click(node.querySelector('.rjsf-object-property-expand')!);

      expectToHaveBeenCalledWithFormData(onChange, { xyz: 'New Value' }, 'root');
    });

    it('should read the key of a deprecated property from its name rather than its decorated label', async () => {
      // `deprecatedHandling` defaults to `label`, which appends a marker to the label an additional property takes
      // from its key. The key the dropdown reads and renames has to stay the undecorated one
      const { node, onChange } = createFormComponent({
        schema: {
          type: 'object',
          additionalProperties: { type: 'string', deprecated: true },
          propertyNames: { enum: ['a', 'b'] },
        },
        initialFormData: { a: 'first' },
      });

      const keySelect = elementOf(node, 'select#root_a__key', HTMLSelectElement);
      expect([...keySelect.options].map((option) => option.textContent)).toEqual(['a', 'b']);
      expect(keySelect).toHaveDisplayValue('a');

      await user.selectOptions(keySelect, 'b');

      expectToHaveBeenCalledWithFormData(onChange, { b: 'first' }, 'root');
    });

    it('should offer no add button once every allowed name is taken', () => {
      const { node } = createFormComponent({
        schema,
        initialFormData: { a: '1', b: '2', c: '3', d: '4' },
      });

      expect(node.querySelector('.rjsf-object-property-expand')).toBeNull();
    });

    it('should offer no add button when the enum allows no name at all', () => {
      // An empty `enum` matches nothing, so no key could validate and the object has to stay as it is
      const { node } = createFormComponent({
        schema: { ...schema, propertyNames: { enum: [] } },
        initialFormData: {},
      });

      expect(node.querySelector('.rjsf-object-property-expand')).toBeNull();
    });

    it('should offer no add button once every allowed name is taken by a declared property', () => {
      const { node } = createFormComponent({
        schema: { ...schema, properties: { a: {}, b: {}, c: {}, d: {} } },
        initialFormData: {},
      });

      expect(node.querySelector('.rjsf-object-property-expand')).toBeNull();
    });

    it('should offer no add button once every name a $ref propertyNames allows is taken', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'object',
          definitions: { keys: { enum: ['a', 'b'] } },
          additionalProperties: { type: 'string' },
          propertyNames: { $ref: '#/definitions/keys' },
        },
        initialFormData: { a: '1', b: '2' },
      });

      expect(node.querySelector('.rjsf-object-property-expand')).toBeNull();
    });

    it('should keep the text input for a property with no name left to offer', () => {
      const { node } = createFormComponent({
        schema,
        initialFormData: { a: '1', b: '2', c: '3', d: '4', zzz: '5' },
      });

      expect(node.querySelector('select#root_zzz__key')).toBeNull();
      expect(node.querySelector('input#root_zzz__key')).toHaveValue('zzz');
    });

    it('should show a key the enum no longer allows as a disabled option rather than a blank select', () => {
      const { node } = createFormComponent({ schema, initialFormData: { a: '1', zzz: '2' } });

      const keySelect = elementOf(node, 'select#root_zzz__key', HTMLSelectElement);
      expect([...keySelect.options].map((option) => option.textContent).filter(Boolean)).toEqual([
        'zzz',
        'b',
        'c',
        'd',
      ]);
      expect(keySelect).toHaveDisplayValue('zzz');
      expect([...keySelect.options].find((option) => option.textContent === 'zzz')).toBeDisabled();
    });

    it('should offer no blank placeholder option to select', () => {
      const { node } = createFormComponent({ schema, initialFormData: { a: 'first' } });

      const keySelect = elementOf(node, 'select#root_a__key', HTMLSelectElement);
      expect([...keySelect.options].some((option) => option.value === '')).toBe(false);
    });

    it('should resolve a propertyNames given as a $ref', () => {
      const refSchema: RJSFSchema = {
        type: 'object',
        definitions: { keys: { enum: ['a', 'b'] } },
        additionalProperties: { type: 'string' },
        propertyNames: { $ref: '#/definitions/keys' },
      };
      const { node } = createFormComponent({ schema: refSchema, initialFormData: { a: 'first' } });

      const keySelect = elementOf(node, 'select#root_a__key', HTMLSelectElement);
      expect([...keySelect.options].map((option) => option.textContent).filter(Boolean)).toEqual(['a', 'b']);
    });

    it('should keep the text input for a propertyNames $ref that resolves to nothing', () => {
      // Only `propertyNames` reads this `$ref`, so a schema carrying a broken one still has an object to render
      const brokenRefSchema: RJSFSchema = {
        type: 'object',
        additionalProperties: { type: 'string' },
        propertyNames: { $ref: '#/definitions/missing' },
      };

      const { node } = createFormComponent({ schema: brokenRefSchema, initialFormData: { a: 'first' } });

      expect(node.querySelector('select#root_a__key')).toBeNull();
      expect(node.querySelector('input#root_a__key')).toHaveValue('a');
    });

    it('should keep the text input when propertyNames carries no enum', () => {
      const { node } = createFormComponent({
        schema: { ...schema, propertyNames: { maxLength: 3 } },
        initialFormData: { a: 'first' },
      });

      expect(node.querySelector('select#root_a__key')).toBeNull();
      expect(node.querySelector('input#root_a__key')).toHaveValue('a');
    });

    it('should keep the text input for a property that is declared rather than additional', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'object',
          properties: { a: { type: 'string' } },
          additionalProperties: { type: 'string' },
          propertyNames: { enum: ['a', 'b'] },
        },
        initialFormData: { a: 'first', b: 'second' },
      });

      expect(node.querySelector('#root_a__key')).toBeNull();
      expect(node.querySelector('select#root_b__key')).not.toBeNull();
    });
  });
  describe('markdown', () => {
    const schema: RJSFSchema = {
      title: 'A list of tasks',
      type: 'object',
      properties: {
        tasks: {
          description: 'New *description*, with some Markdown.',
          type: 'object',
          title: 'Tasks',
          properties: {
            details: {
              type: 'string',
              title: 'Task details',
              description: 'Description to renders Markdown **correctly**.',
            },
            has_markdown: {
              type: 'boolean',
              description: 'Checkbox with some `markdown`!',
            },
          },
        },
      },
    };

    const uiSchema = {
      tasks: {
        details: {
          'ui:widget': 'textarea',
        },
      },
    };

    it('should render markdown in description when a MarkdownTemplate is registered', () => {
      const { node } = createFormComponent({
        schema,
        uiSchema: { ...uiSchema, 'ui:globalOptions': { enableMarkdownInDescription: true } },
        templates: { MarkdownTemplate },
      });

      const field = node.querySelector('form .rjsf-field .rjsf-field .rjsf-field-description');
      expect(field).toContainHTML('New <em>description</em>, with some Markdown.');

      const details = node.querySelector('form .rjsf-field .rjsf-field .rjsf-field-string .rjsf-field-description');
      expect(details).toContainHTML('Description to renders Markdown <strong>correctly</strong>.');

      const checkbox = node.querySelector('form .rjsf-field .rjsf-field .rjsf-field-boolean .rjsf-field-description');
      expect(checkbox).toContainHTML('Checkbox with some <code>markdown</code>!');
    });
    it('should render descriptions as plain text without a MarkdownTemplate', () => {
      const { node } = createFormComponent({ schema, uiSchema });

      const field = node.querySelector('form .rjsf-field .rjsf-field .rjsf-field-description');
      expect(field).toContainHTML('New *description*, with some Markdown.');

      const details = node.querySelector('form .rjsf-field .rjsf-field .rjsf-field-string .rjsf-field-description');
      expect(details).toContainHTML('Description to renders Markdown **correctly**.');

      const checkbox = node.querySelector('form .rjsf-field .rjsf-field .rjsf-field-boolean .rjsf-field-description');
      expect(checkbox).toContainHTML('Checkbox with some `markdown`!');
    });
  });

  it('keeps the optional data control of an object whose ui:label turns its heading off', () => {
    const { node } = createFormComponent({
      schema: {
        type: 'object',
        properties: { pet: { type: 'object', title: 'Pet', properties: { a: { type: 'string' } } } },
      },
      uiSchema: { 'ui:globalOptions': { enableOptionalDataFieldForType: ['object'] }, pet: { 'ui:label': false } },
      initialFormData: { pet: { a: 'x' } },
    });

    expect(node.querySelector('#root_pet__title')).not.toBeInTheDocument();
    expect(node.querySelector('#root_pet__optionalRemove')).toBeInTheDocument();
  });

  it('starts an optional object whose const fills it behind its optional data control, and adds the const', async () => {
    const schema: RJSFSchema = { type: 'object', properties: { x: { type: 'object', const: { a: 2 } } } };
    const { node, getFormData } = createFormComponent({
      schema,
      uiSchema: { 'ui:globalOptions': { enableOptionalDataFieldForType: ['object'] } },
    });

    expect(node.querySelector('#root_x__optionalAdd')).toBeInTheDocument();
    expect(getFormData()).toStrictEqual({});

    await user.click(elementOf(node, '#root_x__optionalAdd'));

    expect(getFormData()).toEqual({ x: { a: 2 } });
    expect(node.querySelector('#root_x__optionalRemove')).toBeInTheDocument();
  });

  it('fills an optional object from its const where the optional data controls are off', () => {
    const { getFormData } = createFormComponent({
      schema: { type: 'object', properties: { x: { type: 'object', const: { a: 2 } } } },
    });

    expect(getFormData()).toEqual({ x: { a: 2 } });
  });
});
