import { TranslatableString, utcToLocal } from '@rjsf/utils';
import type {
  ErrorSchema,
  FieldPath,
  FieldProps,
  FieldTemplateProps,
  ObjectFieldTemplateProps,
  RJSFSchema,
  UiSchema,
  WidgetProps,
} from '@rjsf/utils';
import { customizeValidator } from '@rjsf/validator-ajv8';
import { fireEvent, act, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';

import StringField from '../src/components/fields/StringField.tsx';
import CoreFieldTemplate from '../src/components/templates/FieldTemplate/index.ts';
import MarkdownTemplate from '../src/markdown.tsx';
import {
  createFormComponent,
  createFormRef,
  elementOf,
  errorListMessages,
  expectToHaveBeenCalledWithFormData,
  getSelectedOptionValue,
  handleOf,
  setupConsoleErrorSuppression,
  submitForm,
} from './testUtils.tsx';
import { TextWidgetTest } from './TextWidgetTest.tsx';

const consoleErrorSuppression = setupConsoleErrorSuppression();

const mockFileReader = {
  set onload(fn: (event: { target: { result: string } }) => void) {
    fn({ target: { result: 'data:text/plain;base64,x=' } });
  },
  readAsDataURL() {},
} as unknown as FileReader;

function StringFieldTest(props: FieldProps) {
  const onChangeTest = (newFormData: unknown, path: FieldPath, errorSchema?: ErrorSchema, id?: string) => {
    const value = newFormData;
    let raiseError = errorSchema;
    if (value !== 'test') {
      raiseError = {
        __errors: ['Value must be "test"'],
      };
    }
    props.onChange(newFormData, path, raiseError, id);
  };
  return <StringField {...props} onChange={onChangeTest} />;
}

const user = userEvent.setup();

describe('StringField', () => {
  const CustomWidget = () => <div id='custom' />;
  beforeAll(() => {
    // oxlint-disable-next-line prefer-arrow-callback -- arrow functions can't be constructors (new FileReader())
    vi.spyOn(window, 'FileReader').mockImplementation(function mockFileReaderFactory() {
      return mockFileReader;
    });
  });

  describe('TextWidget', () => {
    it('should render a string field', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
        },
      });

      expect(node.querySelectorAll('.rjsf-field input[type=text]')).toHaveLength(1);
    });

    it("should not put the widget's label on the input as an attribute (#5587)", () => {
      const { node } = createFormComponent({
        schema: { type: 'object', properties: { name: { type: 'string', title: 'Name' }, age: { type: 'number' } } },
        uiSchema: { age: { 'ui:label': false } },
      });

      expect(node.querySelector('#root_name')).not.toHaveAttribute('label');
      expect(node.querySelector('#root_age')).not.toHaveAttribute('label');
    });

    it('should render a string field with a label', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          title: 'foo',
        },
      });

      expect(node.querySelector('.rjsf-field label')).toHaveTextContent('foo');
    });

    it('should render a string field with a description', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          description: 'bar',
        },
      });

      expect(node.querySelector('.rjsf-field-description')).toHaveTextContent('bar');
    });

    it('should assign a default value', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          default: 'plop',
        },
      });

      expect(node.querySelector('.rjsf-field input')).toHaveValue('plop');
      expect(node.querySelectorAll('.rjsf-field datalist > option')).toHaveLength(0);
    });

    it('should render a string field with examples', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          examples: ['Firefox', 'Chrome', 'Vivaldi'],
        },
      });

      expect(node.querySelectorAll('.rjsf-field datalist > option')).toHaveLength(3);
      const datalistId = node.querySelector('.rjsf-field datalist')?.id;
      expect(node.querySelector('.rjsf-field input')).toHaveAttribute('list', datalistId);
    });

    it('should render a string with examples that includes the default value', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          default: 'Firefox',
          examples: ['Chrome', 'Vivaldi'],
        },
      });
      expect(node.querySelectorAll('.rjsf-field datalist > option')).toHaveLength(3);
      const datalistId = node.querySelector('.rjsf-field datalist')?.id;
      expect(node.querySelector('.rjsf-field input')).toHaveAttribute('list', datalistId);
    });

    it('should render a string with examples that overlaps with the default value', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          default: 'Firefox',
          examples: ['Firefox', 'Chrome', 'Vivaldi'],
        },
      });
      expect(node.querySelectorAll('.rjsf-field datalist > option')).toHaveLength(3);
      const datalistId = node.querySelector('.rjsf-field datalist')?.id;
      expect(node.querySelector('.rjsf-field input')).toHaveAttribute('list', datalistId);
    });

    it('should render without duplicate keys when examples are strings and default is a number', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'integer',
          default: 5432,
          examples: ['5432', '3306', '1433'],
        },
      });
      // Should have 3 options (not 4), since default 5432 matches example '5432'
      expect(node.querySelectorAll('.rjsf-field datalist > option')).toHaveLength(3);
      const datalistId = node.querySelector('.rjsf-field datalist')?.id;
      expect(node.querySelector('.rjsf-field input')).toHaveAttribute('list', datalistId);
    });

    it('should render examples that share a String() as one option, without duplicate keys (#5315)', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          default: 'true',
          examples: [1, '1', true, 2],
        },
      });
      const options = node.querySelectorAll<HTMLOptionElement>('.rjsf-field datalist > option');
      expect([...options].map((option) => option.value)).toEqual(['1', 'true', '2']);
      expect(consoleErrorSuppression.consoleSpy).not.toHaveBeenCalled();
    });

    it('should not suggest a null default or example as the string "null"', () => {
      const { node } = createFormComponent({
        schema: {
          type: ['string', 'null'],
          default: null,
          examples: ['a', null],
        },
      });
      const options = node.querySelectorAll<HTMLOptionElement>('.rjsf-field datalist > option');
      expect([...options].map((option) => option.value)).toEqual(['a']);
    });

    it('should render no datalist and point the input at none when no example can be suggested (#5315)', () => {
      const { node } = createFormComponent({
        schema: { type: ['string', 'null'], examples: [null, { a: 1 }] },
      });
      const input = node.querySelector('.rjsf-field input');
      expect(node.querySelector('.rjsf-field datalist')).toBeNull();
      expect(input).not.toHaveAttribute('list');
      expect(input).not.toHaveAttribute('aria-describedby');
    });

    it('should not suggest an undefined example as the string "undefined"', () => {
      const { node } = createFormComponent({
        // JSON can't hold `undefined`, but a schema built in code can
        schema: { type: 'string', examples: ['a', undefined] as unknown as string[] },
      });
      const options = node.querySelectorAll<HTMLOptionElement>('.rjsf-field datalist > option');
      expect([...options].map((option) => option.value)).toEqual(['a']);
    });

    it('should include default in datalist when types mismatch and values differ', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'integer',
          default: 8080,
          examples: ['5432', '3306', '1433'],
        },
      });
      // Should have 4 options (examples + default)
      expect(node.querySelectorAll('.rjsf-field datalist > option')).toHaveLength(4);
      const datalistId = node.querySelector('.rjsf-field datalist')?.id;
      expect(node.querySelector('.rjsf-field input')).toHaveAttribute('list', datalistId);
    });

    it('should default submit value to undefined', async () => {
      const { node, onSubmit } = createFormComponent({
        schema: { type: 'string' },
        // oxlint-disable-next-line typescript/no-deprecated -- exercises the deprecated `noValidate` prop
        noValidate: true,
      });
      await submitForm(node, user);

      expectToHaveBeenCalledWithFormData(onSubmit, undefined, true);
    });

    it('should handle a change event', async () => {
      const { node, onChange } = createFormComponent({
        schema: {
          type: 'string',
        },
      });

      await user.type(node.querySelector('input')!, 'yo');

      expectToHaveBeenCalledWithFormData(onChange, 'yo', 'root');
    });

    it('should handle a blur event', async () => {
      const onBlur = vi.fn();
      const { node } = createFormComponent({
        schema: {
          type: 'string',
        },
        onBlur,
      });
      const input = node.querySelector('input')!;
      await user.type(input, 'yo');
      await user.tab();

      expect(onBlur).toHaveBeenLastCalledWith(input.id, 'yo');
    });

    it('should handle a focus event', async () => {
      const onFocus = vi.fn();
      const { node } = createFormComponent({
        schema: {
          type: 'string',
        },
        onFocus,
        initialFormData: 'yo',
      });
      const input = node.querySelector('input')!;
      await user.click(input);

      expect(onFocus).toHaveBeenLastCalledWith(input.id, 'yo');
    });

    it('should handle an empty string change event', async () => {
      const { node, onChange } = createFormComponent({
        schema: { type: 'string' },
        initialFormData: 'x',
      });

      await user.clear(node.querySelector('input')!);

      expectToHaveBeenCalledWithFormData(onChange, undefined, 'root');
    });

    it('should handle an empty string change event with custom ui:emptyValue', async () => {
      const { node, onChange } = createFormComponent({
        schema: { type: 'string' },
        uiSchema: { 'ui:emptyValue': 'default' },
        initialFormData: 'x',
      });

      await user.clear(node.querySelector('input')!);

      expectToHaveBeenCalledWithFormData(onChange, 'default', 'root');
    });

    it('should handle the allowClearTextInputs clear button the same as an empty string change event', async () => {
      const { node, onChange } = createFormComponent({
        schema: { type: 'string' },
        uiSchema: { 'ui:allowClearTextInputs': true },
        initialFormData: 'x',
      });

      await user.click(node.querySelector('button.rjsf-btn-clear')!);

      expectToHaveBeenCalledWithFormData(onChange, undefined, 'root');
    });

    it('should handle the allowClearTextInputs clear button with custom ui:emptyValue the same as an empty string change event', async () => {
      const { node, onChange } = createFormComponent({
        schema: { type: 'string' },
        uiSchema: { 'ui:allowClearTextInputs': true, 'ui:emptyValue': 'default' },
        initialFormData: 'x',
      });

      await user.click(node.querySelector('button.rjsf-btn-clear')!);

      expectToHaveBeenCalledWithFormData(onChange, 'default', 'root');
    });

    it('should handle an empty string change event with defaults set', async () => {
      const { node, onChange } = createFormComponent({
        schema: {
          type: 'string',
          default: 'a',
        },
      });

      await user.clear(node.querySelector('input')!);

      expectToHaveBeenCalledWithFormData(onChange, undefined, 'root');
    });

    it('should fill field with data', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
        },
        initialFormData: 'plip',
      });

      expect(node.querySelector('.rjsf-field input')).toHaveValue('plip');
    });

    it('should render the widget with the expected id', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
        },
      });

      expect(node.querySelector('input[type=text]')).toHaveAttribute('id', 'root');
    });

    it('should render customized TextWidget', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
        },
        widgets: {
          TextWidget: CustomWidget,
        },
      });

      expect(node.querySelector('#custom')).toBeInTheDocument();
    });

    it('should create and set autocomplete attribute', () => {
      const { node } = createFormComponent({
        schema: { type: 'string' },
        uiSchema: { 'ui:autocomplete': 'family-name' },
        initialFormData: undefined,
      });

      expect(node.querySelector('input')).toHaveAttribute('autocomplete', 'family-name');
    });

    it('should create and set autocapitalize attribute', () => {
      const { node } = createFormComponent({
        schema: { type: 'string' },
        uiSchema: { 'ui:autocapitalize': 'words' },
        initialFormData: undefined,
      });

      expect(node.querySelector('input')).toHaveAttribute('autocapitalize', 'words');
    });

    it('Check that when formData changes, the form should re-validate', async () => {
      const ref = createFormRef();
      const { node } = createFormComponent({
        ref,
        schema: { type: 'string' },
        initialFormData: null,
        liveValidate: 'onChange',
      });

      // trigger the errors by submitting the form since initial render no longer shows them
      await submitForm(node, user);

      const errorMessages = node.querySelectorAll('#root__error');
      expect(errorMessages).toHaveLength(1);
      const errorMessageContent = node.querySelector('#root__error .rjsf-error');
      expect(errorMessageContent).toHaveTextContent('must be string');

      act(() => handleOf(ref).setFieldValue('', 'hello'));

      expect(node.querySelectorAll('#root__error')).toHaveLength(0);
    });

    it('raise an error and check if the error is displayed', async () => {
      const { node } = createFormComponent({
        schema: { type: 'string' },
        fields: {
          StringField: StringFieldTest,
        },
      });

      const inputs = node.querySelectorAll('.rjsf-field-string input[type=text]');
      await user.type(inputs[0], 'hello');

      const errorMessages = node.querySelectorAll('#root__error');
      expect(errorMessages).toHaveLength(1);
      const errorMessageContent = node.querySelector('#root__error .rjsf-error');
      expect(errorMessageContent).toHaveTextContent('Value must be "test"');
    });

    it('should not raise an error if value is correct', async () => {
      const { node } = createFormComponent({
        schema: { type: 'string' },
        fields: {
          StringField: StringFieldTest,
        },
      });

      const inputs = node.querySelectorAll('.rjsf-field-string input[type=text]');
      await user.type(inputs[0], 'test');

      const errorMessages = node.querySelectorAll('#root__error');
      expect(errorMessages).toHaveLength(0);
    });

    it('should clear an error if value is entered correctly', async () => {
      const { node } = createFormComponent({
        schema: { type: 'string' },
        fields: {
          StringField: StringFieldTest,
        },
      });

      const inputs = node.querySelectorAll('.rjsf-field-string input[type=text]');
      await user.type(inputs[0], 'hello');

      let errorMessages = node.querySelectorAll('#root__error');
      expect(errorMessages).toHaveLength(1);
      const errorMessageContent = node.querySelector('#root__error .rjsf-error');
      expect(errorMessageContent).toHaveTextContent('Value must be "test"');

      await user.clear(inputs[0]);
      await user.type(inputs[0], 'test');

      errorMessages = node.querySelectorAll('#root__error');
      expect(errorMessages).toHaveLength(0);
    });

    it('should clear an error from the error list as well as the field', async () => {
      const { node } = createFormComponent({
        schema: { type: 'string' },
        fields: {
          StringField: StringFieldTest,
        },
      });

      const inputs = node.querySelectorAll('.rjsf-field-string input[type=text]');
      await user.type(inputs[0], 'hello');

      expect(errorListMessages(node)).toHaveLength(1);

      await user.clear(inputs[0]);
      await user.type(inputs[0], 'test');

      expect(errorListMessages(node)).toHaveLength(0);
    });

    it('raise an error and check if the error is displayed using custom text widget', async () => {
      const { node } = createFormComponent({
        schema: { type: 'string' },
        widgets: {
          TextWidget: TextWidgetTest,
        },
      });

      const inputs = node.querySelectorAll('.rjsf-field-string input[type=text]');
      await user.type(inputs[0], 'hello');

      const errorMessages = node.querySelectorAll('#root__error');
      expect(errorMessages).toHaveLength(1);
      const errorMessageContent = node.querySelector('#root__error .rjsf-error');
      expect(errorMessageContent).toHaveTextContent('Value must be "test"');
    });

    it('should not raise an error if value is correct using custom text widget', async () => {
      const { node } = createFormComponent({
        schema: { type: 'string' },
        widgets: {
          TextWidget: TextWidgetTest,
        },
      });

      const inputs = node.querySelectorAll('.rjsf-field-string input[type=text]');
      await user.type(inputs[0], 'test');

      const errorMessages = node.querySelectorAll('#root__error');
      expect(errorMessages).toHaveLength(0);
    });
  });

  describe('a Date in the form data', () => {
    const date = new Date(0);

    it('shows as its text in a text input', () => {
      const { node } = createFormComponent({ schema: { type: 'string' }, initialFormData: date });
      expect(node.querySelector('#root')).toHaveValue(String(date));
    });
    it('keeps its text in a hidden input', () => {
      const { node } = createFormComponent({
        schema: { type: 'string' },
        uiSchema: { 'ui:widget': 'hidden' },
        initialFormData: date,
      });
      expect(node.querySelector('input[type=hidden]')).toHaveValue(String(date));
    });
  });

  describe('SelectWidget', () => {
    it('renders the selected oneOf option description', async () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          oneOf: [
            { const: 'foo', title: 'Foo', description: 'Foo description' },
            { const: 'bar', title: 'Bar', description: 'Bar description' },
          ],
        },
        initialFormData: 'foo',
      });

      expect(node).toHaveTextContent('Foo description');
      expect(node).not.toHaveTextContent('Bar description');

      const select = node.querySelector<HTMLSelectElement>('select')!;
      await user.selectOptions(select, select.options[2]);

      expect(node).not.toHaveTextContent('Foo description');
      expect(node).toHaveTextContent('Bar description');
    });

    it('should render constant options written as $refs as a select with their titles', async () => {
      const { onChange } = createFormComponent({
        schema: {
          definitions: { red: { const: 'red', title: 'Red' }, blue: { const: 'blue', title: 'Blue' } },
          type: 'object',
          properties: {
            color: { type: 'string', oneOf: [{ $ref: '#/definitions/red' }, { $ref: '#/definitions/blue' }] },
          },
        },
      });
      const select = screen.getByRole('combobox');
      expect(Array.from(select.querySelectorAll('option'), (option) => option.textContent)).toEqual([
        '',
        'Red',
        'Blue',
      ]);
      await user.selectOptions(select, 'Blue');
      expectToHaveBeenCalledWithFormData(onChange, { color: 'blue' }, 'root_color');
    });

    it('should order constant anyOf options by ui:enumOrder and select the value of the option picked (#4298)', async () => {
      const { node, onChange } = createFormComponent({
        schema: {
          type: 'string',
          anyOf: [
            { const: 'OPTION1', title: 'op1' },
            { const: 'OPTION2', title: 'op2' },
            { const: 'OPTION3', title: 'op3' },
          ],
        },
        uiSchema: { 'ui:enumOrder': ['OPTION3', 'OPTION1', 'OPTION2'] },
      });
      const select = node.querySelector<HTMLSelectElement>('select#root')!;
      expect(Array.from(select.options, (option) => option.textContent)).toEqual(['', 'op3', 'op1', 'op2']);
      await user.selectOptions(select, 'op1');
      expectToHaveBeenCalledWithFormData(onChange, 'OPTION1', 'root');
      expect(getSelectedOptionValue(select)).toEqual('op1');
    });

    it('should render a typeless anyOf of a constant and a constant written as a $ref as a select', () => {
      const { node } = createFormComponent({
        schema: {
          definitions: { red: { const: 'red', title: 'Red' } },
          type: 'object',
          properties: { color: { anyOf: [{ $ref: '#/definitions/red' }, { const: 'green', title: 'Green' }] } },
        },
      });
      expect(Array.from(node.querySelectorAll('select#root_color option'), (option) => option.textContent)).toEqual([
        '',
        'Red',
        'Green',
      ]);
    });

    it('should render a string field', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          enum: ['foo', 'bar'],
        },
      });

      expect(node.querySelectorAll('.rjsf-field select')).toHaveLength(1);
    });

    it('should render a string field for an enum without a type', () => {
      const { node } = createFormComponent({
        schema: {
          enum: ['foo', 'bar'],
        },
      });

      expect(node.querySelectorAll('.rjsf-field select')).toHaveLength(1);
    });

    it('should render a string field with a label', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          enum: ['foo', 'bar'],
          title: 'foo',
        },
      });

      expect(node.querySelector('.rjsf-field label')).toHaveTextContent('foo');
    });

    it('should render empty option', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          enum: ['foo', 'bar'],
        },
      });

      expect(node.querySelectorAll('.rjsf-field option')[0]).toHaveValue('');
    });

    it('should render empty option with placeholder text', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          enum: ['foo', 'bar'],
        },
        uiSchema: {
          'ui:options': {
            placeholder: 'Test',
          },
        },
      });

      expect(node.querySelectorAll('.rjsf-field option')[0]).toHaveTextContent('Test');
    });

    it('should assign a default value', async () => {
      const { node, onSubmit } = createFormComponent({
        schema: {
          type: 'string',
          enum: ['foo', 'bar'],
          default: 'bar',
        },
      });

      await submitForm(node, user);

      expectToHaveBeenCalledWithFormData(onSubmit, 'bar', true);
    });

    it('should warn when the default value is not in the enum options', () => {
      createFormComponent({
        schema: {
          type: 'string',
          enum: ['foo', 'bar'],
          default: 'baz',
        },
      });

      expect(consoleErrorSuppression.consoleSpy).toHaveBeenCalledWith(
        'The schema default value "baz" is not one of the values in the enum options for "root"',
      );
    });

    it('should reflect the change in the change event', async () => {
      const { node, onChange } = createFormComponent({
        schema: {
          type: 'string',
          enum: ['foo', 'bar'],
        },
      });
      const $select = node.querySelector<HTMLSelectElement>('select')!;
      const options = $select.querySelectorAll('option');
      await user.selectOptions($select, options[1]); // skip blank, select 'foo' (enum[0])
      expectToHaveBeenCalledWithFormData(onChange, 'foo', 'root');
    });

    it('should reflect undefined in change event if empty option selected', async () => {
      const { node, onChange } = createFormComponent({
        schema: {
          type: 'string',
          enum: ['foo', 'bar'],
        },
      });
      const $select = node.querySelector<HTMLSelectElement>('select')!;
      const options = $select.querySelectorAll('option');
      await user.selectOptions($select, options[1]); // select 'foo' first so blank becomes a real change
      await user.selectOptions($select, options[0]); // select blank → undefined

      expectToHaveBeenCalledWithFormData(onChange, undefined, 'root');
    });

    it('should reflect the change into the dom', async () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          enum: ['foo', 'bar'],
        },
      });
      const $select = node.querySelector<HTMLSelectElement>('select')!;
      const options = $select.querySelectorAll('option');
      await user.selectOptions($select, options[1]); // skip blank, select 'foo' (enum[0])

      expect(getSelectedOptionValue($select)).toEqual('foo');
    });

    it('should reflect undefined value into the dom as empty option', async () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          enum: ['foo', 'bar'],
        },
      });
      const $select = node.querySelector<HTMLSelectElement>('select')!;
      const options = $select.querySelectorAll('option');
      await user.selectOptions($select, options[1]); // select 'foo' first
      await user.selectOptions($select, options[0]); // select blank

      expect(getSelectedOptionValue($select)).toEqual('');
    });

    it('should fill field with data', async () => {
      const { node, onSubmit } = createFormComponent({
        schema: {
          type: 'string',
          enum: ['foo', 'bar'],
        },
        initialFormData: 'bar',
      });
      await submitForm(node, user);

      expectToHaveBeenCalledWithFormData(onSubmit, 'bar', true);
    });

    it('should render the widget with the expected id', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          enum: ['a', 'b'],
        },
      });

      expect(node.querySelector('select')).toHaveAttribute('id', 'root');
    });

    it('should render customized SelectWidget', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          enum: [],
        },
        widgets: {
          SelectWidget: CustomWidget,
        },
      });

      expect(node.querySelector('#custom')).toBeInTheDocument();
    });

    it("should render a select element with first option 'false' if the default value is false", () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: {
          foo: {
            type: 'string',
            enum: [false, true],
            default: false,
          },
        },
      };

      const { node } = createFormComponent({
        schema,
      });

      const options = node.querySelectorAll('option');
      expect(options[0]).toHaveTextContent('false');
      expect(options).toHaveLength(2);
    });

    it("should render a select element and the option's length is equal the enum's length, if set the enum and the default value is empty.", () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: {
          foo: {
            type: 'string',
            enum: ['', '1'],
            default: '',
          },
        },
      };

      const { node } = createFormComponent({
        schema,
      });

      const options = node.querySelectorAll('option');
      expect(options[0]).toHaveTextContent('');
      expect(options).toHaveLength(2);
    });

    it('should render only one empty option when the default value is empty.', () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: {
          foo: {
            type: 'string',
            enum: [''],
            default: '',
          },
        },
      };

      const { node } = createFormComponent({
        schema,
      });

      const options = node.querySelectorAll('option');
      expect(options[0]).toHaveTextContent('');
      expect(options).toHaveLength(1);
    });

    it('should render optgroups when ui:options.optgroups is provided', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          enum: ['foo', 'bar', 'baz', 'qux'],
        },
        uiSchema: {
          'ui:options': {
            optgroups: {
              'Group A': ['foo', 'bar'],
              'Group B': ['baz', 'qux'],
            },
          },
        },
      });

      const optgroups = node.querySelectorAll('optgroup');
      expect(optgroups).toHaveLength(2);
      expect(optgroups[0]).toHaveAttribute('label', 'Group A');
      expect(optgroups[1]).toHaveAttribute('label', 'Group B');
      expect(optgroups[0].querySelectorAll('option')).toHaveLength(2);
      expect(optgroups[1].querySelectorAll('option')).toHaveLength(2);
    });

    it('should render ungrouped options after the optgroups', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          enum: ['foo', 'bar', 'baz', 'qux'],
        },
        uiSchema: {
          'ui:options': {
            optgroups: {
              'Group A': ['foo', 'bar'],
            },
          },
        },
      });

      const select = node.querySelector('select')!;
      const optgroups = select.querySelectorAll('optgroup');
      expect(optgroups).toHaveLength(1);

      // Ungrouped options (baz, qux) render as direct children of the select, not inside an optgroup
      const directOptions = Array.from(select.children).filter((child) => child.tagName === 'OPTION');
      // placeholder + baz + qux = 3 direct option children
      expect(directOptions).toHaveLength(3);
    });

    it('should disable enumDisabled options inside an optgroup', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          enum: ['foo', 'bar', 'baz'],
        },
        uiSchema: {
          'ui:options': {
            enumDisabled: ['bar'],
            optgroups: {
              'Group A': ['foo', 'bar'],
              'Group B': ['baz'],
            },
          },
        },
      });

      const optgroups = node.querySelectorAll('optgroup');
      const groupAOptions = optgroups[0].querySelectorAll('option');
      expect(groupAOptions[0]).not.toBeDisabled();
      expect(groupAOptions[1]).toBeDisabled();
    });

    it('should render sibling options sharing a value without duplicate key warnings', () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          oneOf: [
            { const: 'a', title: 'A1' },
            { const: 'a', title: 'A2' },
          ],
        },
      });

      const options = Array.from(node.querySelectorAll('option')).map((option) => option.textContent);
      expect(options).toEqual(expect.arrayContaining(['A1', 'A2']));
      expect(consoleError).not.toHaveBeenCalledWith(expect.stringContaining('same key'), expect.anything());
      consoleError.mockRestore();
    });

    it('should not collide a group label with an option index key', () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          enum: ['alpha', 'beta'],
        },
        uiSchema: {
          'ui:options': {
            // '0' is also the index key of the first ungrouped option under the default 'indexed' format
            optgroups: { '0': ['beta'] },
          },
        },
      });

      expect(node.querySelectorAll('optgroup')).toHaveLength(1);
      expect(Array.from(node.querySelectorAll('option')).map((option) => option.textContent)).toEqual(
        expect.arrayContaining(['alpha', 'beta']),
      );
      expect(consoleError).not.toHaveBeenCalledWith(expect.stringContaining('same key'), expect.anything());
      consoleError.mockRestore();
    });

    it('should reflect the change event for a grouped option', async () => {
      const { node, onChange } = createFormComponent({
        schema: {
          type: 'string',
          enum: ['foo', 'bar', 'baz'],
        },
        uiSchema: {
          'ui:options': {
            optgroups: {
              'Group A': ['foo', 'bar'],
              'Group B': ['baz'],
            },
          },
        },
      });

      const select = node.querySelector<HTMLSelectElement>('select')!;
      const groupBOption = node.querySelector<HTMLOptionElement>('optgroup[label="Group B"] option')!;
      await user.selectOptions(select, groupBOption);

      expectToHaveBeenCalledWithFormData(onChange, 'baz', 'root');
    });

    it('should report a multiple select in enum order even when optgroups reorders the options', async () => {
      const schema: RJSFSchema = {
        type: 'array',
        items: { type: 'string', enum: ['a', 'b', 'c', 'd'] },
        uniqueItems: true,
      };
      // 'd' and 'c' lead the rendered list while 'a' and 'b' trail it, so a browser reporting the selection in
      // document order would swap the two picks below
      const { node, onChange } = createFormComponent({
        schema,
        uiSchema: {
          'ui:widget': 'select',
          'ui:options': { optgroups: { Zed: ['d', 'c'] } },
        },
      });

      const select = node.querySelector<HTMLSelectElement>('select')!;
      const optionFor = (label: string) =>
        Array.from(select.querySelectorAll('option')).find((option) => option.textContent === label)!;
      await user.selectOptions(select, [optionFor('a'), optionFor('c')]);

      expectToHaveBeenCalledWithFormData(onChange, ['a', 'c'], 'root');
    });
    describe('of object constants declaring the property a selector names (#6086)', () => {
      const option = (k: string): RJSFSchema => ({ const: { k }, title: k, properties: { k: { const: k } } });
      const oneOf = [option('a'), option('b')];
      const cases: [string, RJSFSchema, UiSchema][] = [
        ['a ui:optionsSchemaSelector', { oneOf }, { 'ui:optionsSchemaSelector': 'k' }],
        ['a discriminator', { discriminator: { propertyName: 'k' }, oneOf }, {}],
      ];

      it.each(cases)(
        'stores the constant of the option picked under %s, which is valid',
        async (_, schema, uiSchema) => {
          const { node, onChange, onSubmit, onError } = createFormComponent({ schema, uiSchema });
          const select = screen.getByRole('combobox');

          await user.selectOptions(select, 'a');
          expectToHaveBeenCalledWithFormData(onChange, { k: 'a' }, 'root');
          expect(getSelectedOptionValue(select as HTMLSelectElement)).toEqual('a');

          await submitForm(node, user);
          expect(onError).not.toHaveBeenCalled();
          expectToHaveBeenCalledWithFormData(onSubmit, { k: 'a' }, true);
        },
      );
      it.each(cases)('disables the option a ui:enumDisabled names by its constant under %s', (_, schema, uiSchema) => {
        createFormComponent({ schema, uiSchema: { ...uiSchema, 'ui:enumDisabled': [{ k: 'a' }] } });

        expect(screen.getByRole('option', { name: 'a' })).toBeDisabled();
        expect(screen.getByRole('option', { name: 'b' })).toBeEnabled();
      });
      it.each(cases)('groups the option a ui:optgroups names by its constant under %s', (_, schema, uiSchema) => {
        createFormComponent({ schema, uiSchema: { ...uiSchema, 'ui:optgroups': { G: [{ k: 'b' }] } } });

        expect(
          within(screen.getByRole('group', { name: 'G' }))
            .getAllByRole('option')
            .map((o) => o.textContent),
        ).toEqual(['b']);
      });
    });
    it('stores the number constant of the option a number select picks under a discriminator (#6086)', async () => {
      const option = (n: number, k: string): RJSFSchema => ({ const: n, title: k, properties: { k: { const: k } } });
      const schema: RJSFSchema = {
        type: 'number',
        discriminator: { propertyName: 'k' },
        oneOf: [option(1, 'a'), option(2, 'b')],
      };
      const { node, onChange, onSubmit, onError } = createFormComponent({ schema });

      await user.selectOptions(screen.getByRole('combobox'), 'b');
      expectToHaveBeenCalledWithFormData(onChange, 2, 'root');

      await submitForm(node, user);
      expect(onError).not.toHaveBeenCalled();
      expectToHaveBeenCalledWithFormData(onSubmit, 2, true);
    });
    it.each([
      [
        'declares the discriminator property without pinning it',
        { title: 'a', const: { k: 'a' }, properties: { k: { type: 'string' } } },
        { k: 'a' },
      ],
      [
        'does not hold the discriminator property it pins',
        { title: 'a', const: { id: 1 }, properties: { k: { const: 'A' } } },
        { id: 1 },
      ],
    ] satisfies [string, RJSFSchema, unknown][])(
      'stores the constant of an option picked under a discriminator that %s (#6092)',
      async (_, option, constant) => {
        const schema: RJSFSchema = {
          discriminator: { propertyName: 'k' },
          oneOf: [option, { title: 'z', const: { k: 'z' } }],
        };
        const { node, onChange, onSubmit, onError } = createFormComponent({ schema });
        const select = screen.getByRole('combobox');

        await user.selectOptions(select, 'a');
        expectToHaveBeenCalledWithFormData(onChange, constant, 'root');
        expect(getSelectedOptionValue(select as HTMLSelectElement)).toEqual('a');

        await submitForm(node, user);
        expect(onError).not.toHaveBeenCalled();
        expectToHaveBeenCalledWithFormData(onSubmit, constant, true);
      },
    );
    it.each([
      ['a discriminator', { discriminator: { propertyName: 'k' } }, {}],
      ['a ui:optionsSchemaSelector', {}, { 'ui:optionsSchemaSelector': 'k' }],
    ] satisfies [string, RJSFSchema, UiSchema][])(
      'labels an untitled option declaring the property of %s without pinning it by its constant (#6092)',
      async (_, selector, uiSchema) => {
        const option = (k: string): RJSFSchema => ({ const: { k }, properties: { k: { type: 'string' } } });
        const schema: RJSFSchema = { ...selector, oneOf: [option('a'), option('b')] };
        const { node, onSubmit, onError } = createFormComponent({ schema, uiSchema });
        expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['', '{"k":"a"}', '{"k":"b"}']);

        await user.selectOptions(screen.getByRole('combobox'), '{"k":"b"}');
        await submitForm(node, user);
        expect(onError).not.toHaveBeenCalled();
        expectToHaveBeenCalledWithFormData(onSubmit, { k: 'b' }, true);
      },
    );
    it('labels an option by the title its selector written as a $ref names (#6109)', async () => {
      const schema: RJSFSchema = {
        definitions: { A: { const: 'a', title: 'TA' } },
        discriminator: { propertyName: 'k' },
        oneOf: [
          { const: { k: 'a' }, properties: { k: { $ref: '#/definitions/A' } } },
          { const: { k: 'b' }, properties: { k: { const: 'b' } } },
        ],
      };
      const { node, onSubmit } = createFormComponent({ schema });
      expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['', 'TA', 'b']);

      await user.selectOptions(screen.getByRole('combobox'), 'TA');
      await submitForm(node, user);
      expectToHaveBeenCalledWithFormData(onSubmit, { k: 'a' }, true);
    });
    it("drops saved data its discriminator names an option of, which is no option's constant (#6109)", async () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: {
          p: {
            discriminator: { propertyName: 'k' },
            oneOf: [
              { title: 'A', const: { k: 'a' }, properties: { k: { const: 'a' } } },
              { title: 'B', const: { k: 'b' }, properties: { k: { const: 'b' } } },
            ],
          },
        },
      };
      const { node, onSubmit } = createFormComponent({ schema, formData: { p: { k: 'a', x: 1 } } });

      await submitForm(node, user);
      expectToHaveBeenCalledWithFormData(onSubmit, {}, true);
    });
    describe('of constants beside an if/then/else on its own value (#6087)', () => {
      const optionsOf = (select: HTMLElement) =>
        within(select)
          .getAllByRole('option')
          .map((option) => option.textContent)
          .filter(Boolean);
      const offered = () => optionsOf(document.body);
      const names: UiSchema = { 'ui:enumNames': ['A', 'B', 'X'] };
      const formOf = (p: RJSFSchema, value?: unknown, uiSchema: UiSchema = {}) =>
        createFormComponent({
          schema: { type: 'object', properties: { p } },
          uiSchema: { p: uiSchema },
          formData: value === undefined ? {} : { p: value },
        });
      const constants = (...values: string[]): RJSFSchema => ({ oneOf: values.map((value) => ({ const: value })) });
      // The validator accepts `a` and `x` only
      const branched: RJSFSchema = {
        type: 'string',
        enum: ['a', 'b', 'x'],
        if: { const: 'a' },
        then: { enum: ['a', 'b'] },
        else: { enum: ['x'] },
      };

      it.each<[string, RJSFSchema]>([
        ['false', { type: 'string', enum: ['a', 'b'], if: { const: 'a' }, then: false }],
        [
          'a not of its constant',
          { type: 'string', enum: ['a', 'b'], if: { const: 'a' }, then: { not: { const: 'a' } } },
        ],
      ])('offers no option its branch rejects with %s', (_, p) => {
        formOf(p);
        expect(offered()).toEqual(['b']);
      });
      // The validator applies a `$ref`'s definition as written, against the nearest `$id`
      it.each<[string, RJSFSchema, string[]]>([
        ['an allOf of two constants, which accepts no value', { not: { $ref: '#/$defs/AC' } }, ['a', 'b']],
        ['true, which accepts every value', { not: { $ref: '#/$defs/Always' } }, ['b']],
        [
          'its constant, below a nested $id giving the $ref another base',
          { $id: 'https://example.com/p', $defs: { A: { const: 'z' } }, not: { $ref: '#/$defs/A' } },
          ['a', 'b'],
        ],
      ])('offers what the validator does where its branch holds a not of a $ref to %s', (_, then, options) => {
        createFormComponent({
          schema: {
            type: 'object',
            $defs: { A: { const: 'a' }, AC: { allOf: [{ const: 'a' }, { const: 'c' }] }, Always: true },
            properties: { p: { type: 'string', enum: ['a', 'b'], if: { const: 'a' }, then } },
          },
        });
        expect(offered()).toEqual(options);
      });
      it('offers the current value its branch rejects, so it can be seen and changed', () => {
        formOf({ type: 'string', enum: ['a', 'b'], if: { const: 'a' }, then: false }, 'a');
        expect(offered()).toEqual(['a', 'b']);
      });
      it.each<[string, string | undefined, string[]]>([
        ['no value', undefined, ['a', 'x']],
        ['a value of one branch', 'a', ['a', 'x']],
        ['a value of the other', 'x', ['a', 'x']],
        ['a value its branch rejects', 'b', ['a', 'b', 'x']],
      ])('offers the option of each branch with %s', (_, value, options) => {
        formOf(branched, value);
        expect(offered()).toEqual(options);
      });
      it('moves to the other branch, keeping the option of a rejected value it held', async () => {
        const { onChange } = formOf(branched, 'b');
        const select = screen.getByRole('combobox');

        await user.selectOptions(select, 'x');
        expectToHaveBeenCalledWithFormData(onChange, { p: 'x' }, 'root_p');
        expect(offered()).toEqual(['a', 'b', 'x']);

        await user.selectOptions(select, 'a');
        expectToHaveBeenCalledWithFormData(onChange, { p: 'a' }, 'root_p');
        expect(offered()).toEqual(['a', 'b', 'x']);
      });
      it('keeps the focus on the radio picked after a rejected value', async () => {
        formOf(branched, 'b', { 'ui:widget': 'radio' });

        await user.click(screen.getByRole('radio', { name: 'x' }));

        expect(screen.getByRole('radio', { name: 'x' })).toHaveFocus();
        expect(screen.getAllByRole('radio')).toHaveLength(3);
      });
      it('labels each option by its own ui:enumNames entry where the branch narrows the enum', () => {
        formOf(branched, 'x', { 'ui:enumNames': ['A', 'B', 'X'] });
        expect(offered()).toEqual(['A', 'X']);
      });
      it('resolves a branch’s relative $ref within the resource of its own $id', () => {
        createFormComponent({
          schema: {
            type: 'object',
            properties: {
              inner: {
                $id: 'https://example.com/inner',
                type: 'object',
                $defs: { ab: { enum: ['a', 'b'] }, x: { enum: ['x'] } },
                properties: {
                  p: {
                    type: 'string',
                    enum: ['a', 'b', 'x'],
                    if: { const: 'a' },
                    then: { $ref: '#/$defs/ab' },
                    else: { $ref: '#/$defs/x' },
                  },
                },
              },
            },
          },
          formData: { inner: { p: 'x' } },
        });
        expect(offered()).toEqual(['a', 'x']);
      });
      it('offers the oneOf option of each branch, labelled by its title', () => {
        const constant = (v: string): RJSFSchema => ({ const: v, title: v.toUpperCase() });
        formOf(
          {
            type: 'string',
            oneOf: [constant('a'), constant('b'), constant('x')],
            if: { const: 'a' },
            then: { oneOf: [constant('a'), constant('b')] },
            else: { oneOf: [constant('x')] },
          },
          'x',
        );
        expect(offered()).toEqual(['A', 'X']);
      });
      it('labels each oneOf option by its own uiSchema entry where the branch narrows the oneOf', () => {
        formOf(
          {
            type: 'string',
            oneOf: [{ const: 'a' }, { const: 'b' }, { const: 'x' }],
            if: { const: 'a' },
            then: { oneOf: [{ const: 'a' }, { const: 'b' }] },
            else: { oneOf: [{ const: 'x' }] },
          },
          'x',
          { oneOf: [{ 'ui:title': 'A' }, { 'ui:title': 'B' }, { 'ui:title': 'X' }] },
        );
        expect(offered()).toEqual(['A', 'X']);
      });
      it('offers only the enum options the branch’s oneOf of constants accepts', () => {
        formOf(
          {
            type: 'string',
            enum: ['a', 'b', 'x'],
            if: { const: 'a' },
            then: { oneOf: [{ const: 'a' }, { const: 'b' }] },
            else: { oneOf: [{ const: 'x' }] },
          },
          'x',
        );
        expect(offered()).toEqual(['a', 'x']);
      });
      it('offers the object constant of each branch, whose if no data takes a branch for', () => {
        const constant = (k: string): RJSFSchema => ({ const: { k }, title: k.toUpperCase() });
        formOf(
          {
            type: 'object',
            oneOf: [constant('a'), constant('b'), constant('x')],
            if: { properties: { k: { const: 'a' } } },
            then: { oneOf: [constant('a'), constant('b')] },
            else: { oneOf: [constant('x')] },
          },
          { k: 'x' },
        );
        expect(offered()).toEqual(['A', 'X']);
        expect(screen.getByRole('combobox')).toHaveDisplayValue('X');
      });
      it('offers the options of the schema a custom field hands it at the same path', () => {
        function OnlyX(props: FieldProps) {
          const { StringField: Field } = props.registry.fields;
          return <Field {...props} schema={{ ...props.schema, enum: ['x'] }} />;
        }
        formOf(branched, 'x', { 'ui:field': OnlyX });
        expect(offered()).toEqual(['x']);
      });
      it('labels the options from the uiSchema a custom field hands it with the same schema', () => {
        function Labelled(props: FieldProps) {
          const { StringField: Field } = props.registry.fields;
          return (
            <Field
              {...props}
              uiSchema={{ ...props.uiSchema, 'ui:field': undefined, 'ui:enumNames': ['A', 'B', 'X'] }}
            />
          );
        }
        // Holding `x` labels its one option `A`: the fallback reads `ui:enumNames` against `x`'s branch
        formOf(branched, 'a', { 'ui:field': Labelled });
        expect(offered()).toEqual(['A', 'B']);
      });
      // #6103: each hands the field a schema that shows no `if` of its own
      const inAllOf: RJSFSchema = {
        type: 'string',
        enum: ['a', 'b', 'x'],
        allOf: [{ if: { const: 'a' }, then: { enum: ['a', 'b'] }, else: { enum: ['x'] } }],
      };
      const reached: [string, RJSFSchema, unknown, UiSchema][] = [
        ['a $ref', { $ref: '#/$defs/P' }, 'x', names],
        ['an allOf', inAllOf, 'x', names],
        ['an array item', { type: 'array', items: branched }, ['x'], { items: names }],
        ['a tuple item', { type: 'array', items: [branched] }, ['x'], { items: [names] }],
        ['an anyOf option', { anyOf: [branched, { type: 'number' }] }, 'x', { anyOf: [names] }],
      ];
      // An `anyOf` renders its option selector before the field's own select
      const ownSelect = () => screen.getAllByRole<HTMLSelectElement>('combobox').at(-1)!;
      const formReaching = (p: RJSFSchema, value: unknown, uiSchema: UiSchema = {}) =>
        createFormComponent({
          schema: { type: 'object', properties: { p }, $defs: { P: branched } },
          uiSchema: { p: uiSchema },
          initialFormData: { p: value },
        });
      it.each(reached)('labels each option by its own entry for an if reached through %s', (_, p, value, uiSchema) => {
        formReaching(p, value, uiSchema);
        expect(optionsOf(ownSelect())).toEqual(['A', 'X']);
      });
      it.each(reached)('moves to the other branch for an if reached through %s', async (_, p, value) => {
        const { onChange } = formReaching(p, value);
        await user.selectOptions(ownSelect(), 'a');
        expect(onChange).toHaveBeenLastCalledWith(
          expect.objectContaining({ formData: { p: Array.isArray(value) ? ['a'] : 'a' } }),
          expect.any(String),
        );
        expect(optionsOf(ownSelect())).toEqual(['a', 'x']);
      });
      it('offers the option of each branch for a $ref resolved within the resource of its own $id', () => {
        createFormComponent({
          schema: {
            type: 'object',
            properties: {
              inner: {
                $id: 'https://example.com/inner',
                type: 'object',
                $defs: { P: branched },
                properties: { p: { $ref: '#/$defs/P' } },
              },
            },
          },
          formData: { inner: { p: 'x' } },
        });
        expect(offered()).toEqual(['a', 'x']);
      });
      it.each(['a', 'b', undefined])('offers no value only a branch lists while it holds %s', (value) => {
        formOf({ type: 'string', enum: ['a', 'b'], if: { const: 'a' }, then: {}, else: { enum: ['b', 'c'] } }, value);
        expect(offered()).toEqual(['a', 'b']);
      });
      it('offers no option every value’s branch rejects while it holds no value', () => {
        formOf({
          type: 'string',
          enum: ['a', 'b', 'x'],
          allOf: [{ if: { type: 'string' }, then: { enum: ['a', 'b'] } }],
        });
        expect(offered()).toEqual(['a', 'b']);
      });
      const lists = (...values: unknown[]): RJSFSchema => ({ enum: values as RJSFSchema['enum'] });
      describe('where only the branches of a string or number list its values (#6178)', () => {
        const both: RJSFSchema = { if: { const: 'a' }, then: lists('a', 'b'), else: lists('x', 'y') };
        const partial: RJSFSchema = { if: { maxLength: 5 }, then: lists('small', 'large') };
        const other: RJSFSchema = { type: 'number' };
        it.each<[string, RJSFSchema]>([
          ['of its own', { type: 'string', ...both }],
          ['in an allOf', { type: 'string', allOf: [both] }],
          ['behind a $ref', { $ref: '#/$defs/P' }],
          [
            'inside another branch',
            { type: 'string', ...both, else: { ...both, if: { const: 'x' }, then: lists('x') } },
          ],
          ['in an option', { anyOf: [{ type: 'string', ...both }, other] }],
          ['in an option with a parent type', { type: 'string', anyOf: [both, { minLength: 9 }] }],
          ['of the parent of an option', { type: 'string', ...both, anyOf: [{ minLength: 1 }, { minLength: 9 }] }],
          [
            'of the parent of an option holding options',
            { type: 'string', ...both, anyOf: [{ oneOf: [{ minLength: 1 }, { minLength: 9 }] }, { minLength: 9 }] },
          ],
        ])('is a select of the values of every branch, empty or not, for an if %s', async (_, p) => {
          createFormComponent({
            schema: { type: 'object', properties: { p }, $defs: { P: { type: 'string', ...both } } },
          });
          const values = optionsOf(ownSelect());
          // `b` fails the `if`, and the `else` leaves it out
          expect(values).toEqual(['a', 'x', 'y'].filter((value) => values.includes(value)));
          expect(values).toContain('x');
          await user.selectOptions(ownSelect(), 'x');
          expect(ownSelect()).toHaveDisplayValue('x');
          expect(optionsOf(ownSelect())).toEqual(values);
        });
        it('leaves out the option selector beside a list both branches give, so picking a value keeps the focus', async () => {
          formOf({ type: 'string', ...both, anyOf: [{ minLength: 1 }, { minLength: 9 }] });
          const select = screen.getByRole('combobox');
          await user.selectOptions(select, 'x');
          expect(screen.getByRole('combobox')).toBe(select);
          expect(select).toHaveFocus();
          expect(select).toHaveDisplayValue('x');
        });
        it.each<[string, RJSFSchema, string]>([
          [
            'a string',
            {
              type: 'string',
              if: { const: 'a' },
              then: lists('a'),
              else: { oneOf: [{ const: 'x' }] },
              anyOf: [{ minLength: 1 }, { minLength: 9 }],
            },
            'p',
          ],
          [
            'an object',
            {
              type: 'object',
              if: { properties: { k: { const: 'a' } } },
              then: { oneOf: [{ const: { k: 'a' } }] },
              else: { oneOf: [{ const: { k: 'x' } }] },
              anyOf: [{ properties: { q: { type: 'string' } } }, { properties: { r: { type: 'string' } } }],
            },
            'q',
          ],
        ])('keeps the anyOf of %s, which hides the oneOf constants a branch lists', (_, p, name) => {
          formOf(p);
          expect(screen.getByRole('combobox')).toHaveDisplayValue('Option 1');
          expect(screen.getByLabelText(name, { selector: 'input' })).toHaveValue('');
        });
        it('keeps the option selector of a field with no type, which only its options name', () => {
          formOf({ ...both, anyOf: [{ type: 'string' }, { type: 'number' }] });
          expect(screen.getByRole('combobox')).toHaveDisplayValue('Option 1');
        });
        it('stores a number picked from either branch', async () => {
          const { onChange } = formOf({
            type: 'number',
            if: { minimum: 50 },
            then: lists(50, 60),
            else: lists(10, 20),
          });
          expect(offered()).toEqual(['50', '60', '10', '20']);
          await user.selectOptions(ownSelect(), '10');
          expectToHaveBeenCalledWithFormData(onChange, { p: 10 }, 'root_p');
        });
        it.each<[string, RJSFSchema]>([
          ['of its own', { type: 'string', ...partial }],
          ['in an option', { anyOf: [{ type: 'string', ...partial }, other] }],
          ['in an option with a parent type', { type: 'string', anyOf: [partial, { minLength: 9 }] }],
          ['holding another that lists some in both', { type: 'string', if: { maxLength: 5 }, then: both }],
        ])('stays the text input typed into where a branch lists none, for an if %s', async (_, p) => {
          const { onChange } = createFormComponent({ schema: { type: 'object', properties: { p } } });
          const input = screen.getByRole('textbox');
          await user.type(input, 'small');
          expect(input).toBeInTheDocument();
          expect(input).toHaveValue('small');
          await user.type(input, 'er');
          expectToHaveBeenCalledWithFormData(onChange, { p: 'smaller' }, 'root_p');
        });
        it.each<[string, RJSFSchema, UiSchema]>([
          ['several types', { type: ['number', 'string'], if: { const: 1 }, then: lists(1) }, {}],
          [
            'several types and oneOf constants',
            { type: ['number', 'string'], if: { const: 1 }, then: { oneOf: [{ const: 1 }] } },
            {},
          ],
          [
            'several types, both branches and a named text input',
            { type: ['number', 'string'], if: { const: 1 }, then: lists(1), else: lists('s') },
            { 'ui:widget': 'text' },
          ],
          [
            'options beside it',
            { type: 'number', if: { const: 1 }, then: lists(1), anyOf: [{ minimum: 0 }, { minimum: 900 }] },
            {},
          ],
        ])('keeps the focus while the value typed into a field with %s is a listed one', async (_, p, uiSchema) => {
          const { onChange } = formOf(p, undefined, uiSchema);
          const selectors = screen.queryAllByRole('combobox');
          await user.click(screen.getByRole('textbox'));
          await user.keyboard('1');
          expect(screen.getByRole('textbox')).toHaveFocus();
          expect(screen.queryAllByRole('combobox')).toEqual(selectors);
          await user.keyboard('23');
          expectToHaveBeenCalledWithFormData(onChange, { p: 123 }, 'root_p');
        });
        it.each<[string, RJSFSchema, string, unknown]>([
          ['a number or a string', { type: ['number', 'string'], if: { const: 1 }, then: lists(1) }, '123', 123],
          ['a string or a number', { type: ['string', 'number'], if: { const: 'a' }, then: lists('a') }, 'abc', 'abc'],
          [
            'a number or a string listing oneOf constants',
            { type: ['number', 'string'], if: { const: 1 }, then: { oneOf: [{ const: 1 }] } },
            '123',
            123,
          ],
          [
            'a number or a string given a const',
            { type: ['number', 'string'], if: { const: 1 }, then: { const: 1 } },
            '123',
            123,
          ],
        ])(
          'keeps the type selector and the focus with the fallback UI on while the value typed into %s is a listed one (#6203)',
          async (_, p, text, stored) => {
            const { onChange } = createFormComponent({
              schema: { type: 'object', properties: { p } },
              useFallbackUiForUnsupportedType: true,
            });
            const selectors = screen.getAllByRole('combobox');
            expect(selectors).toHaveLength(1);
            await user.click(screen.getByRole('textbox'));
            await user.keyboard(text.slice(0, 1));
            expect(screen.getByRole('textbox')).toHaveFocus();
            expect(screen.getAllByRole('combobox')).toEqual(selectors);
            await user.keyboard(text.slice(1));
            expectToHaveBeenCalledWithFormData(onChange, { p: stored }, 'root_p');
          },
        );
        it('keeps the type selector with the fallback UI on for data holding a value one branch lists (#6203)', () => {
          createFormComponent({
            schema: {
              type: 'object',
              properties: { p: { type: ['number', 'string'], if: { const: 1 }, then: lists(1) } },
            },
            formData: { p: 1 },
            useFallbackUiForUnsupportedType: true,
          });
          expect(optionsOf(screen.getByRole('combobox'))).toEqual(['number', 'string']);
          expect(screen.getByRole('textbox')).toHaveValue('1');
        });
        it.each<[string, RJSFSchema]>([
          ['several types', { type: ['string', 'number'], ...both }],
          ['several types in an allOf', { type: ['number', 'string'], allOf: [both] }],
          ['several types handed to an option', { type: ['string', 'number'], anyOf: [both, { minLength: 9 }] }],
        ])('is that select rather than the fallback UI for %s, empty or not', async (_, p) => {
          createFormComponent({
            schema: { type: 'object', properties: { p } },
            useFallbackUiForUnsupportedType: true,
          });
          expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
          expect(optionsOf(ownSelect())).toEqual(['a', 'x', 'y']);
          await user.selectOptions(ownSelect(), 'x');
          expect(optionsOf(ownSelect())).toEqual(['a', 'x', 'y']);
          expect(ownSelect()).toHaveDisplayValue('x');
        });
        it.each([true, false])(
          'stores the value picked as it is for several types with the fallback UI %s',
          async (useFallbackUiForUnsupportedType) => {
            const p: RJSFSchema = { type: ['number', 'string'], ...both, then: lists('007'), if: { const: '007' } };
            const { onChange } = createFormComponent({
              schema: { type: 'object', properties: { p } },
              useFallbackUiForUnsupportedType,
            });
            await user.selectOptions(ownSelect(), '007');
            expectToHaveBeenCalledWithFormData(onChange, { p: '007' }, 'root_p');
          },
        );
        it.each<[string, RJSFSchema, UiSchema]>([
          ['a text input', { type: 'string' }, {}],
          ['a named widget', { type: 'string' }, { 'ui:widget': 'textarea' }],
          ['a boolean', { type: 'boolean' }, { 'ui:widget': 'select' }],
        ])('renders %s whose branch not taken is a $ref to nothing', (_, p, uiSchema) => {
          formOf({ ...p, if: { const: true }, then: { $ref: '#/$defs/Missing' } }, undefined, uiSchema);
          expect(screen.getByLabelText('p')).toBeInTheDocument();
        });
        it.each(['select', 'radio'])('throws for a %s with a $ref to nothing in a branch no option takes', (widget) => {
          expect(() =>
            formOf({ type: 'string', ...both, then: { $ref: '#/$defs/Missing' } }, undefined, { 'ui:widget': widget }),
          ).toThrow('Could not find a definition for #/$defs/Missing.');
        });
        it('renders a select over a boolean or a string beside a $ref to nothing with the fallback UI on', () => {
          const p: RJSFSchema = {
            type: ['boolean', 'string'],
            if: { const: 'q' },
            then: { $ref: '#/$defs/Missing' },
          };
          createFormComponent({
            schema: { type: 'object', properties: { p } },
            uiSchema: { p: { 'ui:widget': 'select' } },
            useFallbackUiForUnsupportedType: true,
          });
          expect(optionsOf(ownSelect())).toEqual(['Yes', 'No']);
        });
        it('renders a checkbox whose branch not taken is a $ref to nothing', () => {
          formOf({ type: 'boolean', if: { const: true }, then: { $ref: '#/$defs/Missing' } }, true);
          expect(screen.getByRole('checkbox')).toBeChecked();
        });
        // `b` takes the `else`, which only a widget that offers it needs resolved
        it.each<[string, UiSchema['ui:widget']]>([
          ['a textarea', 'textarea'],
          ['a textarea named by its registry key', 'TextareaWidget'],
          ['a widget of the form’s own', ({ id }: WidgetProps) => <input id={id} />],
        ])('renders %s beside a listed value whose own branch is a $ref to nothing', (_, widget) => {
          formOf({ type: 'string', ...both, else: { $ref: '#/$defs/Missing' } }, undefined, { 'ui:widget': widget });
          expect(screen.getByLabelText('p')).toHaveValue('');
        });
        it.each<[string, RJSFSchema, UiSchema]>([
          ['a textarea', {}, { 'ui:widget': 'textarea' }],
          ['the widget of a format', { format: 'date' }, {}],
        ])('renders %s for a field both branches list values for beside a $ref to nothing', (_, rest, uiSchema) => {
          const allOf: RJSFSchema[] = [{ if: { const: 'q' }, then: { $ref: '#/$defs/Missing' } }];
          formOf({ type: 'string', ...both, allOf, ...rest }, undefined, uiSchema);
          expect(screen.getByLabelText('p')).toHaveValue('');
        });
        it.each<[string, RJSFSchema | boolean]>([
          ['false', false],
          ['a $ref to false', { $ref: '#/definitions/No' }],
          ['a $ref to a $ref to false', { $ref: '#/definitions/AlsoNo' }],
          ['not: {}', { not: {} }],
          ['not: {} beside a type', { type: 'string', not: {} }],
          ['an anyOf of false and a $ref to it', { anyOf: [false, { $ref: '#/definitions/No' }] }],
        ])('is a select of the values of one branch where the other is %s', (_, rejects) => {
          const definitions: RJSFSchema['definitions'] = { No: false, AlsoNo: { $ref: '#/definitions/No' } };
          const p: RJSFSchema = { type: 'string', if: { const: 'a' }, else: lists('b', 'c') };
          createFormComponent({
            schema: { definitions, type: 'object', properties: { p: { ...p, then: rejects } } },
          });
          expect(optionsOf(ownSelect())).toEqual(['b', 'c']);
        });
        it('offers the enum a custom field gives an option whose own if lists values in one branch', () => {
          const own = (schema: RJSFSchema): RJSFSchema => ({ ...schema, enum: ['m', 'n'] });
          const p: RJSFSchema = { type: 'string', anyOf: [partial, { minLength: 9 }] };
          const { unmount } = createFormComponent({
            schema: { type: 'object', properties: { p } },
            fields: { StringField: (props: FieldProps) => <StringField {...props} schema={own(props.schema)} /> },
          });
          expect(optionsOf(ownSelect())).toEqual(['m', 'n']);
          unmount();
          const Wrapper = (props: FieldProps) => (
            <props.registry.fields.SchemaField {...props} schema={own(props.schema)} uiSchema={{}} />
          );
          formOf(p, undefined, { anyOf: [{ 'ui:field': Wrapper }] });
          expect(optionsOf(ownSelect())).toEqual(['m', 'n']);
        });
        it('offers the values a branch lists where its uiSchema asks for a select or radios', () => {
          const { unmount } = formOf({ type: 'string', ...partial }, undefined, { 'ui:widget': 'select' });
          expect(offered()).toEqual(['small', 'large']);
          unmount();
          formOf({ type: 'string', ...both }, 'x', { 'ui:widget': 'radio' });
          expect(screen.getAllByRole('radio')).toHaveLength(3);
          expect(screen.getByRole('radio', { name: 'x' })).toBeChecked();
        });
        describe('for a boolean or a string (#6201)', () => {
          const orders: ('boolean' | 'string')[][] = [
            ['boolean', 'string'],
            ['string', 'boolean'],
          ];
          const radioNames = () => screen.getAllByRole('radio').map((radio) => radio.closest('label')?.textContent);
          describe.each(orders)('whose types are %s and %s', (...type) => {
            const listing: RJSFSchema = { type, if: { const: 'a' }, then: lists('a') };
            it.each([undefined, true, 'a'])('offers Yes, No and the listed value in a select holding %s', (value) => {
              formOf(listing, value, { 'ui:widget': 'select' });
              expect(offered()).toEqual(['Yes', 'No', 'a']);
            });
            it('keeps Yes and No in its radios once the listed value is picked, and stores each as it is', async () => {
              const { onChange } = formOf(listing, undefined, { 'ui:widget': 'radio' });
              expect(radioNames()).toEqual(['Yes', 'No', 'a']);
              await user.click(screen.getByRole('radio', { name: 'a' }));
              expectToHaveBeenCalledWithFormData(onChange, { p: 'a' }, 'root_p');
              expect(radioNames()).toEqual(['Yes', 'No', 'a']);
              await user.click(screen.getByRole('radio', { name: 'No' }));
              expectToHaveBeenCalledWithFormData(onChange, { p: false }, 'root_p');
              expect(screen.getByRole('radio', { name: 'No' })).toBeChecked();
            });
            it('starts a required one on No in its select, as a boolean does (#6222)', async () => {
              const { node, onSubmit } = createFormComponent({
                schema: { type: 'object', required: ['p'], properties: { p: { type } } },
                uiSchema: { p: { 'ui:widget': 'select' } },
              });
              expect(screen.getByRole('option', { selected: true })).toHaveTextContent('No');
              await submitForm(node, user);
              expect(onSubmit).toHaveBeenLastCalledWith(
                expect.objectContaining({ formData: { p: false } }),
                expect.anything(),
              );
            });
            it('offers Yes and No in radios where no branch lists a value', () => {
              formOf({ type }, undefined, { 'ui:widget': 'radio' });
              expect(radioNames()).toEqual(['Yes', 'No']);
            });
            it('offers the values both branches list, as it does with no ui:widget', () => {
              const { unmount } = formOf({ type, if: { const: 'a' }, then: lists('a'), else: lists('b', true) });
              const listed = offered();
              unmount();
              formOf({ type, if: { const: 'a' }, then: lists('a'), else: lists('b', true) }, undefined, {
                'ui:widget': 'select',
              });
              expect(offered()).toEqual(listed);
            });
          });
          it.each<('boolean' | 'number' | 'string')[]>([
            ['string', 'boolean'],
            ['number', 'boolean'],
          ])(
            'keeps the field of the type %s names first for a select alias the form registers its own widget under (#6222)',
            (...type) => {
              const MySelect = ({ options }: WidgetProps) => (
                <output>{JSON.stringify(options.enumOptions?.map(({ value }) => value) ?? null)}</output>
              );
              createFormComponent({
                schema: { type: 'object', properties: { p: { type } } },
                uiSchema: { p: { 'ui:widget': 'select' } },
                widgets: { select: MySelect },
              });
              expect(screen.getByRole('status')).toHaveTextContent('null');
            },
          );
          it('keeps its checkbox while it holds a string one branch lists', () => {
            formOf({ type: ['boolean', 'string'], if: { const: 'a' }, then: lists('a') }, 'a');
            expect(screen.getByRole('checkbox')).toBeInTheDocument();
          });
        });
        it.each(['select', 'SelectWidget'])(
          'stores the value picked as it is for several types where its uiSchema asks for a %s and one branch lists it',
          async (widget) => {
            const p: RJSFSchema = { type: ['number', 'string'], if: { const: '007' }, then: lists('007') };
            const { onChange } = formOf(p, undefined, { 'ui:widget': widget });
            await user.selectOptions(ownSelect(), '007');
            expectToHaveBeenCalledWithFormData(onChange, { p: '007' }, 'root_p');
            expect(ownSelect()).toHaveDisplayValue('007');
          },
        );
        it.each([
          ['number', 'string'],
          ['string', 'number'],
        ] as const)(
          'offers the value one branch lists for a select over a %s or a %s with the fallback UI on',
          async (...type) => {
            const { onChange } = createFormComponent({
              schema: {
                type: 'object',
                properties: { p: { type: [...type], if: { const: 1 }, then: lists(1) } },
              },
              uiSchema: { p: { 'ui:widget': 'select' } },
              useFallbackUiForUnsupportedType: true,
            });
            expect(optionsOf(ownSelect())).toEqual(['1']);
            await user.selectOptions(ownSelect(), '1');
            expectToHaveBeenCalledWithFormData(onChange, { p: 1 }, 'root_p');
          },
        );
        it.each([true, false])(
          'stores the number typed into several types where its uiSchema asks for a text input with the fallback UI %s',
          async (useFallbackUiForUnsupportedType) => {
            const p: RJSFSchema = {
              type: ['number', 'string'],
              if: { type: 'number' },
              then: lists(1, 2),
              else: lists('s'),
            };
            const { onChange } = createFormComponent({
              schema: { type: 'object', properties: { p } },
              uiSchema: { p: { 'ui:widget': 'text' } },
              useFallbackUiForUnsupportedType,
            });
            await user.type(screen.getByRole('textbox'), '2');
            expectToHaveBeenCalledWithFormData(onChange, { p: 2 }, 'root_p');
          },
        );
        // A value typed into it that takes the `then` would leave it no type, and so no field
        it('stays a select for a field with no type while one branch lists its values', () => {
          formOf({ if: { const: 'a' }, then: {}, else: lists('x', 'y') });
          expect(offered()).toEqual(['x', 'y']);
        });
        it('offers the values of the data’s branch where a custom field names the select in its own uiSchema', () => {
          const SelectField = (props: FieldProps) => <StringField {...props} uiSchema={{ 'ui:widget': 'select' }} />;
          createFormComponent({
            schema: { type: 'object', properties: { p: { if: { const: 'a' }, then: {}, else: lists('x', 'y') } } },
            formData: { p: 'x' },
            fields: { StringField: SelectField },
          });
          expect(offered()).toEqual(['x', 'y']);
        });
        it.each<[string, RJSFSchema]>([
          ['a field', { type: 'string', ...both }],
          ['an option', { type: 'string', anyOf: [both, { minLength: 9 }] }],
        ])('offers the values of every branch where a custom field hands %s with no data its own uiSchema', (_, p) => {
          const own = { 'ui:placeholder': 'Pick one' };
          const { unmount } = createFormComponent({
            schema: { type: 'object', properties: { p } },
            fields: { StringField: (props: FieldProps) => <StringField {...props} uiSchema={own} /> },
          });
          expect(optionsOf(ownSelect())).toEqual(['Pick one', 'a', 'x', 'y']);
          unmount();
          const Wrapper = (props: FieldProps) => <props.registry.fields.SchemaField {...props} uiSchema={own} />;
          const named = { 'ui:field': Wrapper };
          createFormComponent({
            schema: { type: 'object', properties: { p } },
            uiSchema: { p: p.anyOf ? { anyOf: [named, {}] } : named },
          });
          expect(optionsOf(ownSelect())).toEqual(['Pick one', 'a', 'x', 'y']);
        });
        it.each<[string, RJSFSchema, unknown[] | undefined]>([
          ['no values where one branch lists some', partial, undefined],
          ['the values of every branch where each lists some', both, ['a', 'x', 'y']],
        ])('hands a custom widget %s', (_, branches, expected) => {
          const Custom = ({ options }: WidgetProps) => (
            <output>{JSON.stringify(options.enumOptions?.map(({ value }): unknown => value) ?? null)}</output>
          );
          for (const formData of [undefined, 'small', 'zzzzzzz']) {
            for (const widget of [Custom, 'custom']) {
              const { unmount } = createFormComponent({
                schema: { type: 'object', properties: { p: { type: 'string', ...branches } } },
                uiSchema: { p: { 'ui:widget': widget } },
                formData: { p: formData },
                widgets: { custom: Custom },
              });
              expect(screen.getByRole('status')).toHaveTextContent(JSON.stringify(expected ?? null));
              unmount();
            }
          }
        });
        it('keeps the order of an option’s own list beside an if of its parent', () => {
          const parent: RJSFSchema = { type: 'string', if: { const: 'b' }, then: lists('b') };
          formOf({ ...parent, anyOf: [lists('a', 'b', 'c'), { minLength: 9 }] }, 'a');
          expect(optionsOf(ownSelect())).toEqual(['a', 'b', 'c']);
        });
      });
      describe('where one branch of an object or an array lists constants (#6178)', () => {
        const titled = (value: unknown, title: string): RJSFSchema => ({ const: value, title }) as RJSFSchema;
        const onlyElse: RJSFSchema = {
          if: { properties: { k: { const: 'a' } } },
          else: { oneOf: [titled({ k: 'x' }, 'X')] },
        };
        it.each<[string, RJSFSchema, unknown]>([
          ['an object', { type: 'object', ...onlyElse }, { k: 'x' }],
          ['an object or a string', { type: ['object', 'string'], ...onlyElse }, { k: 'x' }],
          ['an array', { type: 'array', if: { maxItems: 0 }, else: { oneOf: [titled([2], 'X')] } }, [2]],
        ])('is a select while %s holds one of them', (_, p, value) => {
          formOf(p, value);
          expect(offered()).toEqual(['X']);
          expect(screen.getByRole('combobox')).toHaveDisplayValue('X');
        });
        it.each<[string, RJSFSchema, unknown]>([
          ['a null', { type: ['object', 'null'], if: { type: 'object' }, else: lists(null) }, null],
        ])('is a select while a field that can be an object holds %s one of them lists', (_, p, value) => {
          formOf(p, value);
          expect(offered()).toEqual([String(value)]);
          expect(screen.getByRole('combobox')).toHaveDisplayValue(String(value));
        });
        it.each<[string, unknown[]]>([
          ['a string first', ['string', 'object']],
          ['an array', ['string', 'array']],
          ['an integer first', ['integer', 'string', 'object']],
        ])('stays a text input as a value one branch lists is typed into a type list with %s', async (_, type) => {
          const { onChange } = formOf({ type, if: { const: 'a' }, then: lists('a') } as RJSFSchema);
          const input = screen.getByRole('textbox');
          await user.type(input, 'ab');
          expect(input).toHaveFocus();
          expectToHaveBeenCalledWithFormData(onChange, { p: 'ab' }, 'root_p');
        });
        it.each<[string, unknown[]]>([
          ['an object', ['string', 'object']],
          ['an array', ['string', 'array']],
          ['a number', ['string', 'number']],
        ])(
          'keeps the date input of a type list with %s as a date one branch lists is entered (#6213)',
          async (_, type) => {
            const { onChange } = formOf({
              type,
              format: 'date',
              if: { const: '2020-01-01' },
              then: lists('2020-01-01'),
            } as RJSFSchema);
            const input = screen.getByLabelText('p');
            expect(input).toHaveAttribute('type', 'date');
            await user.click(input);
            await user.paste('2020-01-01');
            expectToHaveBeenCalledWithFormData(onChange, { p: '2020-01-01' }, 'root_p');
            expect(screen.getByLabelText('p')).toBe(input);
            expect(input).toHaveAttribute('type', 'date');
            expect(input).toHaveFocus();
          },
        );
        it('is a text input while a field that can be an object holds a string one branch lists', () => {
          formOf({ type: ['object', 'string'], if: { type: 'object' }, else: lists('a') }, 'a');
          expect(screen.getByRole('textbox')).toHaveValue('a');
          expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
        });
        const thenLists = (...values: unknown[]): RJSFSchema => ({
          if: { properties: { k: { const: 'a' } }, required: ['k'] },
          then: lists(...values),
        });
        const listsA = thenLists({ k: 'a' });
        const ownK: RJSFSchema = { properties: { k: { type: 'string' } } };
        const ownKM: RJSFSchema = { properties: { ...ownK.properties, m: { type: 'string' } } };
        it.each<[string, RJSFSchema]>([
          ['properties', ownK],
          ['additionalProperties', { additionalProperties: { type: 'string' } }],
          ['patternProperties', { patternProperties: { '^k$': { type: 'string' } } }],
          ['several types', { type: ['object', 'string'], ...ownK }],
          ['no type', { type: undefined, ...ownK }],
          ['fields only its options have', { anyOf: [ownK, { required: ['z'] }] }],
          [
            'an option it types',
            { if: undefined, then: undefined, anyOf: [{ ...ownK, ...listsA }, { required: ['z'] }] },
          ],
        ])('keeps the fields of an object with %s, and the focus, as a listed value is typed', async (_, rest) => {
          const { onChange } = formOf({ type: 'object', ...listsA, ...rest }, { k: '' });
          const input = screen.getAllByRole('textbox').at(-1)!;
          await user.type(input, 'ab');
          expect(input).toBeInTheDocument();
          expect(input).toHaveFocus();
          expect(input).toHaveValue('ab');
          expectToHaveBeenCalledWithFormData(onChange, { p: { k: 'ab' } }, 'root_p_k');
        });
        it('keeps the items of an array as a listed value is typed into one', async () => {
          const branches: RJSFSchema = { if: { maxItems: 0 }, else: { oneOf: [titled(['a'], 'A')] } };
          formOf({ type: 'array', items: { type: 'string' }, ...branches }, ['a']);
          const input = screen.getByRole('textbox');
          await user.type(input, 'b');
          expect(input).toHaveFocus();
          expect(input).toHaveValue('ab');
        });
        it('keeps the items only the options of an array have as a listed value is typed into one', async () => {
          const anyOf: RJSFSchema[] = [{ items: { type: 'string' } }, { items: { type: 'number' } }];
          formOf({ type: 'array', if: { const: ['a'] }, then: lists(['a']), anyOf }, ['']);
          const input = screen.getByRole('textbox');
          await user.type(input, 'ab');
          expect(input).toHaveFocus();
          expect(input).toHaveValue('ab');
        });
        it('keeps the checkboxes of a multi-select that holds a listed value', async () => {
          const items: RJSFSchema = { type: 'string', enum: ['a', 'b'] };
          const { onChange } = formOf(
            { type: 'array', uniqueItems: true, items, if: { const: ['a'] }, then: lists(['a']) },
            ['a'],
            { 'ui:widget': 'checkboxes' },
          );
          expect(screen.getByRole('checkbox', { name: 'a' })).toBeChecked();
          await user.click(screen.getByRole('checkbox', { name: 'b' }));
          expectToHaveBeenCalledWithFormData(onChange, { p: ['a', 'b'] }, 'root_p');
        });
        it.each([false, true])(
          'keeps the extra keys of an object that names no additionalProperties where the form allows them, with omitExtraData %s',
          async (omitExtraData) => {
            const { onChange } = createFormComponent({
              schema: { type: 'object', ...ownK, ...listsA },
              formData: { k: '', extra: 'held' },
              additionalPropertiesWhenAbsent: 'allow',
              omitExtraData,
              liveOmit: 'onChange',
            });
            await user.type(screen.getByRole('textbox', { name: 'k' }), 'a');
            expectToHaveBeenCalledWithFormData(onChange, { k: 'a', extra: 'held' }, 'root_k');
            expect(screen.getByDisplayValue('held')).toBeInTheDocument();
            expect(screen.getByRole('button', { name: 'Add Item' })).toBeInTheDocument();
          },
        );
        const thenStrings: RJSFSchema = { if: { required: ['k'] }, then: lists('a') };
        it.each<[string, RJSFSchema['type']]>([
          ['an object', 'object'],
          ['an object or a string', ['object', 'string']],
        ])('keeps the fields of %s holding an object while its branch lists only strings (#6213)', async (_, type) => {
          const { onChange } = formOf({ type, ...ownK, ...thenStrings }, { k: 'x' });
          const input = screen.getByRole('textbox', { name: 'k' });
          await user.type(input, 'z');
          expect(input).toHaveFocus();
          expectToHaveBeenCalledWithFormData(onChange, { p: { k: 'xz' } }, 'root_p_k');
        });
        const withDefault: RJSFSchema = { properties: { ...ownK.properties, m: { type: 'string', default: 'dm' } } };
        const listsOneOfA: RJSFSchema = { ...thenLists(), then: { oneOf: [titled({ k: 'a' }, 'A')] } };
        it.each<[string, RJSFSchema]>([
          ['its own fields', { type: 'object', ...withDefault, anyOf: [{ title: 'x' }, { required: ['z'] }] }],
          ['fields only its options have', { type: 'object', anyOf: [withDefault, { required: ['z'] }] }],
        ])(
          'fills the defaults of an object with an anyOf beside %s, loaded with a value its branch lists in a oneOf (#6206)',
          async (_, rest) => {
            const { onChange } = formOf({ ...rest, ...listsOneOfA }, { k: 'a' });
            expect(screen.getByRole('textbox', { name: 'm' })).toHaveValue('dm');
            const input = screen.getByRole('textbox', { name: 'k' });
            await user.type(input, 'b');
            expect(input).toHaveFocus();
            expectToHaveBeenCalledWithFormData(onChange, { p: { k: 'ab', m: 'dm' } }, 'root_p_k');
          },
        );
        it.each<[string, RJSFSchema]>([
          ['no anyOf', { type: 'object', ...withDefault }],
          [
            'an anyOf beside its fields',
            { type: 'object', ...withDefault, anyOf: [{ title: 'x' }, { required: ['z'] }] },
          ],
          ['fields only its options have', { type: 'object', anyOf: [withDefault, { required: ['z'] }] }],
        ])(
          'fills the defaults of an object with %s, loaded with a value its branch lists in a oneOf of $refs (#6206)',
          (_, rest) => {
            createFormComponent({
              schema: {
                $defs: { A: titled({ k: 'a' }, 'A'), Refs: { oneOf: [{ $ref: '#/$defs/A' }] } },
                type: 'object',
                properties: { p: { ...rest, ...thenLists(), then: { $ref: '#/$defs/Refs' } } },
              },
              formData: { p: { k: 'a' } },
            });
            expect(screen.getByRole('textbox', { name: 'm' })).toHaveValue('dm');
          },
        );
        it('fills the defaults of an object that is an option, loaded with a value its branch lists in a oneOf (#6206)', () => {
          formOf({ anyOf: [{ type: 'object', ...withDefault, ...listsOneOfA }, { type: 'number' }] }, { k: 'a' });
          expect(screen.getByRole('textbox', { name: 'm' })).toHaveValue('dm');
        });
        it('offers the add button of an ObjectField holding an object while its branch lists only strings (#6213)', () => {
          createFormComponent({
            schema: { type: 'object', properties: { p: { type: 'object', ...ownK, ...thenStrings } } },
            uiSchema: { p: { 'ui:field': 'ObjectField' } },
            formData: { p: { k: 'x', extra: 'held' } },
            additionalPropertiesWhenAbsent: 'allow',
          });
          expect(screen.getByDisplayValue('held')).toBeInTheDocument();
          expect(screen.getByRole('button', { name: 'Add p' })).toBeInTheDocument();
        });
        it('hands the ObjectFieldTemplate one schema while an object its branch lists is typed into', async () => {
          const schemas = new Set<unknown>();
          const ObjectFieldTemplate = ({ schema, properties }: ObjectFieldTemplateProps) => {
            if (schema.properties?.m) {
              schemas.add(schema);
            }
            return <div>{properties.map((property) => property.content)}</div>;
          };
          createFormComponent({
            schema: { type: 'object', properties: { p: { type: 'object', ...ownKM, ...listsA } } },
            templates: { ObjectFieldTemplate },
            formData: { p: { k: 'a' } },
          });
          await user.type(screen.getByRole('textbox', { name: 'm' }), 'xyz');
          expect(schemas.size).toBe(1);
        });
        it.each<[string, RJSFSchema, boolean]>([
          ['an enum', lists(true), true],
          ['constant options', { oneOf: [{ const: true, title: 'On' }] }, true],
          ['an enum of false', lists(false), false],
        ])('keeps the checkbox of a type list whose boolean a branch lists in %s', async (_, then, listed) => {
          const { onChange } = createFormComponent({
            schema: {
              type: 'object',
              properties: { p: { type: ['boolean', 'string'], title: 'P', if: { const: listed }, then } },
              required: ['p'],
            },
            formData: { p: !listed },
          });
          const checkbox = screen.getByRole('checkbox', { name: /^P/ });
          await user.click(checkbox);
          expectToHaveBeenCalledWithFormData(onChange, { p: listed }, 'root_p');
          expect(checkbox).toBeInTheDocument();
          expect(checkbox).toHaveFocus();
          // Only a `true` the branch demands makes the checkbox required, and its label is drawn once
          expect(checkbox.hasAttribute('required')).toBe(listed);
          expect(screen.getAllByText('P')).toHaveLength(1);
        });
        it('keeps the widget a type list names as a listed value is typed into it', async () => {
          const { onChange } = formOf({ type: ['number', 'string'], if: { const: 1 }, then: lists(1) }, undefined, {
            'ui:widget': 'updown',
          });
          const input = screen.getByRole('spinbutton');
          await user.type(input, '12');
          expect(input).toHaveFocus();
          expectToHaveBeenCalledWithFormData(onChange, { p: 12 }, 'root_p');
        });
        it('keeps the step of the number input a type list names as a listed value is typed into it', async () => {
          formOf({ type: ['number', 'string'], if: { const: 1.5 }, then: lists(1.5) }, undefined, {
            'ui:widget': 'updown',
          });
          const input = screen.getByRole('spinbutton');
          await user.type(input, '1.5');
          expect(input).toHaveValue(1.5);
          expect(input).toHaveAttribute('step', 'any');
        });
        it.each<[string, RJSFSchema, unknown]>([
          ['object', { type: ['object', 'string'], ...ownK, ...listsA }, { k: '' }],
          [
            'array',
            { type: ['array', 'string'], items: { type: 'string' }, if: { const: ['a'] }, then: lists(['a']) },
            [''],
          ],
        ])(
          'keeps the fields of an %s as a listed value is typed where a widget names another type',
          async (_, p, value) => {
            formOf(p, value, { 'ui:widget': 'textarea' });
            const input = screen.getByRole('textbox');
            await user.type(input, 'ab');
            expect(input).toHaveFocus();
            expect(input).toHaveValue('ab');
          },
        );
        it('offers no extra key for an object whose own enum pins it, rendered by its ObjectField', () => {
          createFormComponent({
            schema: { type: 'object', ...ownK, ...lists({ k: 'a' }) },
            uiSchema: { 'ui:field': 'ObjectField' },
            formData: { k: 'a' },
            additionalPropertiesWhenAbsent: 'allow',
          });
          expect(screen.queryByRole('button', { name: 'Add Item' })).not.toBeInTheDocument();
        });
        it('is a select for an array with items where the branch one with no data takes lists its values', () => {
          formOf({ type: 'array', items: { type: 'string' }, if: { minItems: 1 }, then: lists(['a'], ['b']) });
          expect(offered()).toEqual(['["a"]', '["b"]']);
        });
        it('keeps the items of an array it holds where that branch lists only strings (#6232)', async () => {
          const { onChange } = formOf(
            { type: 'array', items: { type: 'string' }, if: { minItems: 1 }, then: { enum: ['a'] } },
            ['x'],
          );
          expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
          const item = screen.getByRole('textbox');
          expect(item).toHaveValue('x');
          await user.type(item, 'y');
          expect(item).toHaveFocus();
          expectToHaveBeenCalledWithFormData(onChange, { p: ['xy'] }, 'root_p_0');
        });
        it.each<[string, RJSFSchema]>([
          ['an enum', listsA],
          ['an enum of an allOf', { allOf: [listsA] }],
          ['a oneOf', { ...listsA, then: { oneOf: [titled({ k: 'a' }, 'A')] } }],
          ['an enum that also holds null', { type: ['object', 'null'], ...thenLists({ k: 'a' }, null) }],
          ['an enum that also holds a string', { type: ['object', 'string'], ...thenLists({ k: 'a' }, 'x') }],
        ])('keeps what an object holds beside the key that brings %s in', async (_, branches) => {
          const { onChange } = formOf({ type: 'object', ...ownKM, ...branches }, { k: '', m: 'held' });
          await user.type(screen.getByRole('textbox', { name: 'k' }), 'a');
          expectToHaveBeenCalledWithFormData(onChange, { p: { k: 'a', m: 'held' } }, 'root_p_k');
        });
        it.each<[string, (key: RJSFSchema) => RJSFSchema]>([
          ['additionalProperties', (key) => ({ additionalProperties: key })],
          ['patternProperties', (key) => ({ patternProperties: { '^x': key } })],
        ])('keeps the fields of a key %s describes by a $ref as a listed value is typed', async (_, describing) => {
          const { onChange } = createFormComponent({
            schema: {
              type: 'object',
              definitions: { item: { type: 'object', ...ownK, ...listsA } },
              ...describing({ $ref: '#/definitions/item' }),
            },
            formData: { x: { k: '' } },
          });
          const input = screen.getByRole('textbox', { name: 'k' });
          await user.type(input, 'ab');
          expect(input).toHaveFocus();
          expect(onChange.mock.lastCall?.[0].formData).toEqual({ x: { k: 'ab' } });
        });
        it('offers the values of both branches for a key additionalProperties describes by a $ref', () => {
          createFormComponent({
            schema: {
              type: 'object',
              definitions: {
                item: { type: 'string', if: { const: 'a' }, then: { enum: ['a'] }, else: { enum: ['x', 'y'] } },
              },
              additionalProperties: { $ref: '#/definitions/item' },
            },
            formData: { key: 'y' },
          });
          expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual(['', 'a', 'x', 'y']);
        });
        it.each<[string, RJSFSchema, UiSchema]>([
          ['a branch listing none takes, for a named select,', { then: { enum: ['a'] } }, { 'ui:widget': 'select' }],
          ['a branch rejects', { then: { enum: ['a'] }, else: false }, {}],
        ])('offers the values listed while a key described by a $ref holds one %s', (_, branches, uiSchema) => {
          createFormComponent({
            schema: {
              type: 'object',
              definitions: { item: { type: 'string', if: { const: 'a' }, ...branches } },
              additionalProperties: { $ref: '#/definitions/item' },
            },
            formData: { key: 'z' },
            uiSchema: { additionalProperties: uiSchema },
          });
          expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual(['', 'a']);
        });
        it.each<[string, RJSFSchema]>([
          ['an object', { type: 'object' }],
          ['an object naming no type', {}],
        ])('keeps the button removing the optional data of %s while it holds a listed value', (_, type) => {
          formOf({ ...type, ...ownK, ...listsA }, { k: 'a' }, { 'ui:enableOptionalDataFieldForType': ['object'] });
          expect(screen.getByRole('textbox', { name: 'k' })).toHaveValue('a');
          expect(document.querySelector('#root_p__optionalRemove')).toBeInTheDocument();
        });
        it('fills the defaults of the fields an object keeps while it holds a listed value', () => {
          const m: RJSFSchema = { type: 'string', default: 'D' };
          for (const then of [lists({ k: 'a' }), { oneOf: [titled({ k: 'a' }, 'A')] }]) {
            const { unmount } = formOf(
              { type: 'object', properties: { ...ownK.properties, m }, ...listsA, then },
              { k: 'a' },
            );
            expect(screen.getByRole('textbox', { name: 'm' })).toHaveValue('D');
            unmount();
          }
        });
        it('keeps what an object holds as another field brings in the branch listing its values', async () => {
          const own: RJSFSchema = { type: 'object', ...ownKM };
          const { onChange } = createFormComponent({
            schema: {
              type: 'object',
              properties: { s: { type: 'string' } },
              if: { properties: { s: { const: 'a' } }, required: ['s'] },
              then: { properties: { p: { ...own, ...listsA } } },
              else: { properties: { p: own } },
            },
            formData: { s: '', p: { k: 'a', m: 'held' } },
          });
          await user.type(screen.getByRole('textbox', { name: 's' }), 'a');
          expectToHaveBeenCalledWithFormData(onChange, { s: 'a', p: { k: 'a', m: 'held' } }, 'root_s');
        });
        it('leaves the root’s title out of its errors while it keeps its fields', async () => {
          const { node, onError } = createFormComponent({
            schema: { title: 'Root', type: 'object', ...ownKM, ...listsA, minProperties: 2 },
            formData: { k: 'a' },
          });
          await submitForm(node, user);
          expect(onError).toHaveBeenLastCalledWith(
            expect.arrayContaining([expect.objectContaining({ stack: 'must NOT have fewer than 2 properties' })]),
          );
        });
        it('reports an empty ui:required field the object keeps while it holds a listed value', async () => {
          const { node, onError } = createFormComponent({
            schema: { type: 'object', properties: { p: { type: 'object', ...listsA, ...ownKM } } },
            uiSchema: { p: { m: { 'ui:required': true } } },
            formData: { p: { k: 'a' } },
            noHtml5Validate: true,
          });
          await submitForm(node, user);
          expect(onError).toHaveBeenLastCalledWith([expect.objectContaining({ property: '.p.m' })]);
        });
        it('submits without a key none of the fields it keeps renders under omitExtraData', async () => {
          const { node, onSubmit } = createFormComponent({
            schema: { type: 'object', properties: { p: { type: 'object', ...listsA, ...ownKM } } },
            formData: { p: { k: 'a', extra: 1 } },
            omitExtraData: true,
          });
          await submitForm(node, user);
          expect(onSubmit).toHaveBeenLastCalledWith(
            expect.objectContaining({ formData: { p: { k: 'a' } } }),
            expect.anything(),
          );
        });
        it('is a select for an object with fields while it holds a listed value that is no object', () => {
          formOf({ type: ['object', 'null'], ...ownK, if: { type: 'object' }, else: lists(null) }, null);
          expect(offered()).toEqual(['null']);
        });
        it('stays a select for an object with fields where the branch an empty one takes lists its values', () => {
          const listsWithout = { ...thenLists(), then: {}, else: lists({ k: 'b' }, { k: 'c' }) };
          formOf({ type: 'object', properties: { k: { type: 'string' } }, ...listsWithout });
          expect(offered()).toEqual(['{"k":"b"}', '{"k":"c"}']);
        });
        it('shows the object’s own fields while its data takes the other branch', () => {
          formOf({ type: 'object', properties: { k: { type: 'string' } }, ...onlyElse }, { k: 'a' });
          expect(screen.getByRole('textbox', { name: 'k' })).toHaveValue('a');
        });
      });
      describe('where only the branches of an object list constants', () => {
        const constant = (k: string): RJSFSchema => ({ const: { k }, title: k.toUpperCase() });
        const isK = (k: string): RJSFSchema => ({ properties: { k: { const: k } } });
        const listing = (...keys: string[]): RJSFSchema => ({ oneOf: keys.map(constant) });
        const condition: RJSFSchema = { if: isK('a'), then: listing('a'), else: listing('x', 'y') };
        const nested: RJSFSchema = {
          if: isK('a'),
          then: listing('a'),
          else: { if: isK('x'), then: listing('x'), else: listing('y') },
        };
        it.each<[string, RJSFSchema]>([
          ['of its own', { type: 'object', ...condition }],
          ['in an allOf', { type: 'object', allOf: [condition] }],
          ['behind a $ref', { $ref: '#/$defs/C' }],
          ['inside another branch', { type: 'object', ...nested }],
          ['in an option', { anyOf: [{ type: 'object', ...condition }, { type: 'number' }] }],
          ['in an option with a parent type', { type: ['object', 'number'], anyOf: [condition, { type: 'number' }] }],
        ])('offers the options of each branch for an if %s', (_, p) => {
          for (const k of ['a', 'x', 'y']) {
            const { unmount } = createFormComponent({
              schema: { type: 'object', properties: { p }, $defs: { C: { type: 'object', ...condition } } },
              formData: { p: { k } },
            });
            expect(optionsOf(ownSelect())).toEqual(['A', 'X', 'Y']);
            expect(ownSelect()).toHaveDisplayValue(k.toUpperCase());
            unmount();
          }
        });
        describe.each([
          ['an empty object meets the if', {}],
          ['an empty object fails the if', { required: ['k'] }],
        ])('where %s', (_, required: RJSFSchema) => {
          const branches: RJSFSchema = {
            if: { ...isK('a'), ...required },
            then: listing('a'),
            else: listing('x', 'y'),
          };
          it.each<[string, RJSFSchema, string[]]>([
            ['of its own', { type: 'object', ...branches }, ['A', 'X', 'Y']],
            [
              'inside another branch',
              {
                type: 'object',
                ...branches,
                else: { if: { ...isK('x'), ...required }, then: listing('x'), else: listing('y') },
              },
              ['A', 'X', 'Y'],
            ],
            [
              'in an option with a parent type',
              { type: ['object', 'number'], anyOf: [branches, { type: 'number' }] },
              ['A', 'X', 'Y'],
            ],
            [
              'beside options of its own, which keep their order',
              { type: 'object', ...listing('y', 'a', 'x'), ...branches },
              ['Y', 'A', 'X'],
            ],
            [
              'in an option whose parent lists the options, which keep their order',
              {
                type: ['object', 'number'],
                enum: [{ k: 'y' }, { k: 'a' }, { k: 'x' }],
                anyOf: [branches, { type: 'number' }],
              },
              ['{"k":"y"}', '{"k":"a"}', '{"k":"x"}'],
            ],
          ])('offers the options in the order the branches are written for an if %s', (__, p, options) => {
            createFormComponent({ schema: { type: 'object', properties: { p } }, formData: { p: { k: 'a' } } });
            expect(optionsOf(ownSelect())).toEqual(options);
          });
          it('labels an option both branches list by the branch its own value takes', () => {
            const titled = (k: string, title: string): RJSFSchema => ({ const: { k }, title });
            formOf(
              {
                type: 'object',
                ...branches,
                then: { oneOf: [titled('a', 'A'), titled('s', 'S of then')] },
                else: { oneOf: [titled('x', 'X'), titled('s', 'S of else')] },
              },
              { k: 'a' },
            );
            expect(offered()).toEqual(['A', 'S of else', 'X']);
          });
        });
        it.each<[string, RJSFSchema]>([
          ['meets', { maxItems: 1 }],
          ['fails', { type: 'array', maxItems: 1 }],
        ])('offers a held value its own branch rejects where an empty object %s the if', (_, condition) => {
          formOf({ type: 'array', if: condition, then: { enum: [[1], [1, 2]] }, else: { enum: [[9, 9]] } }, [1, 2]);
          expect(offered()).toEqual(['[1]', '[1,2]', '[9,9]']);
        });
        it('moves to the other branch, and labels and orders the options by the uiSchema', async () => {
          const { onChange } = createFormComponent({
            schema: { type: 'object', properties: { p: { type: 'object', ...condition } } },
            uiSchema: { p: { oneOf: [{ 'ui:title': 'First' }], 'ui:enumOrder': [{ k: 'y' }, '*'] } },
            initialFormData: { p: { k: 'a' } },
          });
          expect(optionsOf(ownSelect())).toEqual(['Y', 'First', 'X']);
          await user.selectOptions(ownSelect(), 'Y');
          expectToHaveBeenCalledWithFormData(onChange, { p: { k: 'y' } }, 'root_p');
          expect(optionsOf(ownSelect())).toEqual(['Y', 'First', 'X']);
        });
        it.each([undefined, 'a', 'x'])(
          'labels a string by the position of its values among every branch, holding %s',
          (held) => {
            const p: RJSFSchema = {
              type: 'string',
              if: { const: 'a' },
              then: { enum: ['a'] },
              else: { enum: ['x', 'y'] },
            };
            formOf(p, held, { 'ui:enumNames': ['1', '2', '3'] });
            expect(optionsOf(ownSelect())).toEqual(['1', '2', '3']);
          },
        );
        it.each<[string, RJSFSchema]>([
          ['part of them', {}],
          ['all of them in another order', { else: { enum: ['b', 'a'] } }],
        ])(
          'labels the values an if that is always true lists by their own position, beside one listing %s',
          (_, rest) => {
            const p: RJSFSchema = {
              type: 'string',
              allOf: [
                { if: true, then: { enum: ['a', 'b', 'c'] } },
                { if: { const: 'c' }, then: { enum: ['c'] }, ...rest },
              ],
            };
            createFormComponent({
              schema: { type: 'object', $defs: { P: p }, properties: { p: { $ref: '#/$defs/P' } } },
              uiSchema: { p: { 'ui:enumNames': ['A', 'B', 'C'] } },
              formData: { p: 'c' },
            });
            expect(optionsOf(ownSelect())).toEqual(['A', 'B', 'C']);
            expect(ownSelect()).toHaveDisplayValue('C');
          },
        );
        it.each<[string, RJSFSchema, RJSFSchema, unknown, UiSchema, string[]]>([
          [
            'enum',
            { type: ['object', 'string'], if: { const: 'a' }, then: { enum: ['a'] } },
            { if: { type: 'object' }, then: { enum: [{ k: 1 }] }, else: { enum: ['s'] } },
            's',
            { 'ui:enumNames': ['Object', 'String'] },
            ['Object', 'String'],
          ],
          [
            'oneOf',
            { type: 'string', if: { const: 'a' }, then: { oneOf: [{ const: 'a' }] } },
            { if: { const: 'p' }, then: { oneOf: [{ const: 'p' }] }, else: { oneOf: [{ const: 'q' }] } },
            undefined,
            { oneOf: [{ 'ui:title': 'P' }, { 'ui:title': 'Q' }] },
            ['P', 'Q'],
          ],
        ])(
          'labels an option’s %s by the position of its values, not counting those a branch of its parent lists',
          (_, parent, option, held, uiSchema, names) => {
            formOf({ ...parent, anyOf: [option, { minLength: 9 }] }, held, { anyOf: [uiSchema] });
            expect(optionsOf(ownSelect())).toEqual(names);
          },
        );
        // #6198: `b` takes the `else`
        it('leaves out an option that takes a $ref only the validator can resolve', () => {
          const $id = 'https://example.com/else.json';
          createFormComponent(
            {
              schema: {
                type: 'object',
                properties: {
                  p: { type: 'object', if: isK('a'), then: { enum: [{ k: 'a' }, { k: 'b' }] }, else: { $ref: $id } },
                },
              },
            },
            customizeValidator({ ajvOptionsOverrides: { schemas: [{ $id, enum: [{ k: 'x' }] }] } }),
          );
          expect(optionsOf(ownSelect())).toEqual(['{"k":"a"}']);
        });
        it('leaves out such an option beside a not of the root schema', () => {
          const $id = 'https://example.com/else.json';
          createFormComponent(
            {
              schema: {
                type: 'object',
                enum: [{ k: 'a' }, { k: 'b' }],
                not: { const: { k: 'z' } },
                if: isK('a'),
                then: {},
                else: { $ref: $id },
              },
            },
            customizeValidator({ ajvOptionsOverrides: { schemas: [{ $id, title: 'Else' }] } }),
          );
          expect(optionsOf(ownSelect())).toEqual(['{"k":"a"}']);
        });
        it.each<[string, string]>([
          ['a fragment', '#/$defs/Typo'],
          ['the $id of the root', 'https://example.com/root.json#/$defs/Typo'],
          ['a path relative to that $id', 'root.json#/$defs/Typo'],
          ['the $id of a schema within it', 'https://example.com/inner.json#/$defs/Typo'],
        ])('throws for an option that takes a $ref the schema itself should define, written as %s', (_, $ref) => {
          expect(() =>
            createFormComponent({
              schema: {
                $id: 'https://example.com/root.json',
                type: 'object',
                $defs: { Inner: { $id: 'https://example.com/inner.json' } },
                properties: { p: { type: 'string', enum: ['a', 'b'], if: { const: 'a' }, then: {}, else: { $ref } } },
              },
            }),
          ).toThrow(`Could not find a definition for ${$ref}.`);
        });
        // AJV can't compile a schema holding one, so every `if` fails and every option takes the `else`
        it('throws for a $ref the schema itself should define in a branch no option takes', () => {
          expect(() =>
            formOf({ type: 'object', if: isK('a'), then: { $ref: '#/$defs/Typo' }, else: { enum: [{ k: 'x' }] } }),
          ).toThrow('Could not find a definition for #/$defs/Typo.');
        });
        describe('where a branch nested in another is a $ref only the validator can resolve', () => {
          const $id = 'https://example.com/then.json';
          const validator = customizeValidator({ ajvOptionsOverrides: { schemas: [{ $id, title: 'Then' }] } });
          const inner: RJSFSchema = { if: isK('x'), then: { $ref: $id }, else: { enum: [{ k: 'y' }] } };
          it.each<[string, RJSFSchema, string, string[]]>([
            ['as written', inner, 'y', ['1', '2']],
            ['behind a $ref', { $ref: '#/$defs/Inner' }, 'y', ['1', '2']],
            ['in an allOf', { allOf: [inner] }, 'y', ['1', '2']],
            // `y` fails the `if` of the level above, whose `else` leaves it out
            ['two levels down', { if: isK('x'), then: inner, else: { enum: [{ k: 'z' }] } }, 'z', ['1', '3']],
          ])('offers and shows the value of the branch beside it, %s', (_, otherwise, k, options) => {
            const p: RJSFSchema = { type: 'object', if: isK('a'), then: { enum: [{ k: 'a' }] }, else: otherwise };
            createFormComponent(
              {
                schema: { type: 'object', $defs: { Inner: inner }, properties: { p } },
                uiSchema: { p: { 'ui:enumNames': ['1', '2', '3'] } },
                formData: { p: { k } },
              },
              validator,
            );
            expect(optionsOf(ownSelect())).toEqual(options);
            expect(ownSelect()).toHaveDisplayValue(options[1]);
          });
          const x: RJSFSchema = { enum: [{ k: 'x' }] };
          it.each<[string, RJSFSchema]>([
            ['beside the $ref', { $ref: $id, ...x }],
            ['beside an allOf holding it', { allOf: [{ $ref: $id }], ...x }],
            ['in a definition holding it', { $ref: '#/$defs/Listed' }],
          ])('counts the names of the values that branch lists %s, which are left out', (_, then) => {
            const p: RJSFSchema = {
              type: 'object',
              if: isK('a'),
              then: { enum: [{ k: 'a' }] },
              else: { ...inner, then },
            };
            createFormComponent(
              {
                schema: { type: 'object', $defs: { Listed: { $ref: $id, ...x } }, properties: { p } },
                uiSchema: { p: { 'ui:enumNames': ['1', '2', '3'] } },
                formData: { p: { k: 'y' } },
              },
              validator,
            );
            expect(optionsOf(ownSelect())).toEqual(['1', '3']);
            expect(ownSelect()).toHaveDisplayValue('3');
          });
        });
        it('labels an option that is a $ref by its ui:definitions entry under the entry at its position', () => {
          createFormComponent({
            schema: {
              type: 'object',
              $defs: { X: { const: { k: 'x' } } },
              properties: {
                p: {
                  type: 'object',
                  if: isK('a'),
                  then: { oneOf: [{ const: { k: 'a' } }] },
                  else: { oneOf: [{ const: { k: 'y' } }, { $ref: '#/$defs/X' }] },
                },
              },
            },
            uiSchema: {
              'ui:definitions': { '#/$defs/X': { 'ui:title': 'Defined' } },
              p: { oneOf: [{ 'ui:title': '1' }, { 'ui:title': '2' }] },
            },
          });
          expect(optionsOf(ownSelect())).toEqual(['1', '2', 'Defined']);
        });
        it.each<[string, (branches: RJSFSchema) => RJSFSchema, unknown]>([
          ['an anyOf option', (branches) => ({ anyOf: [{ type: 'object', ...branches }, { type: 'number' }] }), {}],
          ['an array item', (branches) => ({ type: 'array', items: { type: 'object', ...branches } }), [{ k: 'y' }]],
        ])('labels only the $ref option by its ui:definitions entry in %s', (_, fieldOf, p) => {
          createFormComponent({
            schema: {
              type: 'object',
              $defs: { X: { const: { k: 'x' } } },
              properties: {
                p: fieldOf({
                  if: { ...isK('a'), required: ['k'] },
                  then: { oneOf: [{ const: { k: 'a' } }] },
                  else: { oneOf: [{ const: { k: 'y' } }, { $ref: '#/$defs/X' }] },
                }),
              },
            },
            uiSchema: { 'ui:definitions': { '#/$defs/X': { 'ui:title': 'Defined' } } },
            formData: { p },
          });
          expect(optionsOf(ownSelect())).toEqual(['{"k":"a"}', '{"k":"y"}', 'Defined']);
        });
        const keys = (...each: string[]): RJSFSchema => ({ enum: each.map((k) => ({ k })) });
        const untitled = (...each: string[]): RJSFSchema => ({ oneOf: each.map((k) => ({ const: { k } })) });
        const names = ['1', '2', '3', '4'];
        const entries = names.map((name) => ({ 'ui:title': name }));
        it.each<[string, RJSFSchema, UiSchema, string[]]>([
          ['ui:enumNames', { then: keys('a'), else: keys('x', 'y') }, { 'ui:enumNames': names }, ['1', '2', '3']],
          [
            'enumNames in ui:options',
            { then: keys('a'), else: keys('x', 'y') },
            { 'ui:options': { enumNames: names } },
            ['1', '2', '3'],
          ],
          [
            'enumNames in ui:options after a ui:enumNames, as over one of a ui:definitions entry',
            { then: keys('a'), else: keys('x', 'y') },
            { 'ui:enumNames': ['other'], 'ui:options': { enumNames: names } },
            ['1', '2', '3'],
          ],
          [
            'ui:enumNames, counting an option its own branch rejects',
            { then: keys('a', 'b'), else: keys('x') },
            { 'ui:enumNames': names },
            ['1', '3'],
          ],
          [
            'ui:enumNames, counting an option both branches list once',
            { then: keys('a', 'x'), else: keys('x', 'y') },
            { 'ui:enumNames': names },
            ['1', '2', '3'],
          ],
          [
            'ui:enumNames, inside another branch too',
            { then: keys('a'), else: { if: isK('x'), then: keys('x'), else: keys('y') } },
            { 'ui:enumNames': names },
            ['1', '2', '3'],
          ],
          [
            'ui:enumNames naming only some',
            { then: keys('a'), else: keys('x', 'y') },
            { 'ui:enumNames': ['1'] },
            ['1', '{"k":"x"}', '{"k":"y"}'],
          ],
          ['oneOf titles', { then: untitled('a'), else: untitled('x', 'y') }, { oneOf: entries }, ['1', '2', '3']],
          [
            'ui:enumNames, counting no option a oneOf lists',
            { then: untitled('a'), else: keys('x', 'y') },
            { 'ui:enumNames': names },
            ['{"k":"a"}', '1', '2'],
          ],
          [
            'oneOf titles, counting no option an enum lists',
            { then: keys('a'), else: untitled('x', 'y') },
            { oneOf: entries },
            ['{"k":"a"}', '1', '2'],
          ],
        ])(
          'labels the options of the branches by their position among all of them, by %s',
          (_, branches, ui, shown) => {
            const p: RJSFSchema = { type: 'object', if: isK('a'), ...branches };
            const { unmount } = formOf(p, undefined, ui);
            expect(offered()).toEqual(shown);
            unmount();
            formOf(p, { k: 'x' }, ui);
            expect(offered()).toEqual(shown);
          },
        );
        it.each<[string, RJSFSchema, UiSchema]>([
          ['a discriminator', { discriminator: { propertyName: 'k' } }, {}],
          ['ui:optionsSchemaSelector', {}, { 'ui:optionsSchemaSelector': 'k' }],
        ])(
          'leaves the options read through %s in schema order, whatever ui:enumOrder names',
          (_, selector, uiSchema) => {
            const keyed = (k: string): RJSFSchema => ({ ...constant(k), properties: { k: { const: k } } });
            const branches: RJSFSchema = {
              if: isK('a'),
              then: { oneOf: [keyed('a')] },
              else: { oneOf: [keyed('x'), keyed('y')] },
            };
            formOf({ type: 'object', ...selector, ...branches }, undefined, {
              ...uiSchema,
              'ui:enumOrder': [{ k: 'y' }, { k: 'x' }, { k: 'a' }],
            });
            expect(offered()).toEqual(['A', 'X', 'Y']);
          },
        );
        it.each(['a', 'x'])(
          'reads the not of each branch of an option with a parent type for its own values holding %s',
          (k) => {
            const rejecting = (listed: RJSFSchema, rejected: string): RJSFSchema => ({
              ...listed,
              not: { const: { k: rejected } },
            });
            const branches: RJSFSchema = {
              if: isK('a'),
              then: rejecting(listing('a'), 'x'),
              else: rejecting(listing('x', 'y'), 'a'),
            };
            formOf({ type: ['object', 'number'], anyOf: [branches, { type: 'number' }] }, { k });
            expect(optionsOf(ownSelect())).toEqual(['A', 'X', 'Y']);
          },
        );
        it('offers no value a branch lists but its own value’s branch rejects', () => {
          formOf({ type: 'object', if: isK('a'), then: listing('a', 'b'), else: listing('x') }, { k: 'x' });
          expect(offered()).toEqual(['A', 'X']);
        });
        it('offers a value a branch lists whose own branch lists none', () => {
          const requiresK = (k: string): RJSFSchema => ({ ...isK(k), required: ['k'] });
          formOf(
            {
              type: 'object',
              allOf: [
                { if: requiresK('a'), then: listing('a', 'b') },
                { if: { anyOf: [requiresK('a'), requiresK('b')] }, else: listing('x') },
              ],
            },
            { k: 'a' },
          );
          expect(offered()).toEqual(['A', 'B', 'X']);
        });
        it('reads a branch holding a $ref back to the schema once', () => {
          const C: RJSFSchema = { type: 'object', if: isK('a'), then: listing('a'), else: { $ref: '#/$defs/C' } };
          createFormComponent({
            schema: { type: 'object', properties: { p: { $ref: '#/$defs/C' } }, $defs: { C } },
            formData: { p: { k: 'a' } },
          });
          expect(offered()).toEqual(['A']);
        });
        it.each(['a', 's', 'x', undefined])('offers an option both branches list while it holds %s', (k) => {
          formOf(
            { type: 'object', if: isK('a'), then: listing('a', 's'), else: listing('x', 's') },
            k === undefined ? undefined : { k },
          );
          expect(new Set(offered())).toEqual(new Set(['A', 'S', 'X']));
        });
        it('reads a long list once where each object has an extra key of its own', () => {
          const longList = (k: string) => Array.from({ length: 300 }, (_, i) => ({ k, [`x${i}`]: i }));
          // Each object's keys resolve to a schema of their own, and reading the list for each outlasts the test's timeout
          formOf(
            {
              type: 'object',
              additionalProperties: true,
              if: isK('a'),
              then: { enum: longList('a') },
              else: { enum: longList('x') },
            },
            { k: 'a', x1: 1 },
          );
          expect(offered()).toHaveLength(600);
        });
        it('reads the options once as the value moves between objects with an extra key of their own', async () => {
          const titled = (...keys: string[]): RJSFSchema => ({
            oneOf: keys.map((x) => ({ const: { k: x[0], [x]: 1 }, title: x })),
          });
          const firstOptions: unknown[] = [];
          function Recorded({ options, onChange }: WidgetProps) {
            const enumOptions = options.enumOptions ?? [];
            firstOptions.push(enumOptions[0]);
            return enumOptions.map(({ label, value }) => (
              <button key={label} type='button' onClick={() => onChange(value)}>
                {label}
              </button>
            ));
          }
          const { onChange } = createFormComponent({
            schema: {
              type: 'object',
              additionalProperties: true,
              if: isK('a'),
              then: titled('a1', 'a2'),
              else: titled('x1', 'x2'),
            },
            uiSchema: { 'ui:widget': Recorded },
            initialFormData: { k: 'a', a1: 1 },
          });
          await user.click(screen.getByRole('button', { name: 'x2' }));
          expectToHaveBeenCalledWithFormData(onChange, { k: 'x', x2: 1 }, 'root');
          expect(firstOptions.length).toBeGreaterThan(1);
          expect(firstOptions.at(-1)).toBe(firstOptions[0]);
        });
        it('offers the options in the order the branches are written where every one takes the same branch (#6189)', () => {
          const branches = { if: { ...isK('z'), required: ['k'] }, then: listing('x'), else: listing('a', 'x', 'y') };
          formOf({ type: 'object', ...branches }, { k: 'a' });
          expect(offered()).toEqual(['X', 'A', 'Y']);
        });
        it('compares the options of a long list no more than its length calls for (#6189)', () => {
          const readsOf = (length: number) => {
            let reads = 0;
            const listOf = (t: string): RJSFSchema => ({
              oneOf: Array.from({ length }, (_, index) => ({
                const: {
                  t,
                  get k() {
                    reads += 1;
                    return index;
                  },
                },
              })),
            });
            const { unmount } = formOf(
              {
                type: 'object',
                additionalProperties: true,
                if: { properties: { t: { const: 'a' } } },
                then: listOf('a'),
                else: listOf('x'),
              },
              { t: 'a', k: 1 },
            );
            expect(offered()).toHaveLength(2 * length);
            unmount();
            return reads;
          };
          expect(readsOf(80) / readsOf(20)).toBeLessThan(6);
        });
        it('offers no value the options of its own leave out', () => {
          formOf({ type: 'object', ...listing('a', 'x'), allOf: [condition] }, { k: 'x' });
          expect(offered()).toEqual(['A', 'X']);
        });
      });
      it.each<[string, RJSFSchema, unknown]>([
        ['string', { type: 'string', enum: ['a', 'b', 'x'], not: { const: 'b' }, if: { const: 'z' } }, 'a'],
        [
          'object',
          {
            type: 'object',
            oneOf: ['a', 'b', 'x'].map((k) => ({ const: { k }, title: k })),
            not: { const: { k: 'b' } },
            if: { properties: { k: { const: 'z' } } },
          },
          { k: 'a' },
        ],
      ])('leaves out the %s its own not rejects beside an if no option meets (#6189)', (_, field, value) => {
        formOf({ ...field, then: { title: 'Z' } }, value);
        expect(offered()).toEqual(['a', 'x']);
      });
      it.each<[string, RJSFSchema, string[]]>([
        [
          'an option',
          { anyOf: [{ type: 'string', enum: ['a', 'b', 'x'], not: { const: 'b' } }, { type: 'number' }] },
          ['a', 'x'],
        ],
        [
          'an option whose parent declares its type',
          { type: ['string', 'number'], anyOf: [{ enum: ['a', 'b', 'x'], const: 'a' }, { type: 'number' }] },
          ['a'],
        ],
      ])('leaves out what %s rejects with no if, as a field of its own does (#6189, #6192)', (_, p, accepted) => {
        formOf(p, 'a');
        expect(optionsOf(ownSelect())).toEqual(accepted);
      });
      describe('whether or not an if decides its options (#6192)', () => {
        const values = ['a', 'b', 'x'];
        const untaken: RJSFSchema = { if: { const: 'zz' }, then: { title: 'Z' } };
        const radios = () => screen.getAllByRole('radio').map((radio) => radio.closest('label')?.textContent);
        describe.each<[string, RJSFSchema, string[], string]>([
          ['a not rejects one of', { type: 'string', enum: values, not: { const: 'b' } }, ['a', 'x'], 'b'],
          ['a const allows one of', { type: 'string', enum: values, const: 'a' }, ['a'], 'x'],
          [
            'a oneOf of constants lists part of',
            { type: 'string', enum: values, oneOf: [{ const: 'a' }, { const: 'b' }] },
            ['a', 'b'],
            'x',
          ],
          [
            'an allOf entry rejects one of',
            { type: 'string', enum: values, allOf: [{ not: { const: 'b' } }] },
            ['a', 'x'],
            'b',
          ],
        ])('for an enum %s', (_, field, accepted, rejected) => {
          it.each<[string, RJSFSchema, UiSchema]>([
            ['a select with no if', field, {}],
            ['a select with an if no option meets', { ...field, ...untaken }, {}],
            ['a multi-select of it', { type: 'array', uniqueItems: true, items: field }, {}],
          ])('offers the values it accepts in %s', (__, p, uiSchema) => {
            formOf(p, undefined, uiSchema);
            expect(offered()).toEqual(accepted);
          });
          it.each([
            ['no if', field],
            ['an if no option meets', { ...field, ...untaken }],
          ])('offers the values it accepts in radios with %s', (__, p) => {
            formOf(p, undefined, { 'ui:widget': 'radio' });
            expect(radios()).toEqual(accepted);
          });
          it.each([
            ['no if', field],
            ['an if no option meets', { ...field, ...untaken }],
          ])('keeps the option of a value it rejects while it is held with %s', async (__, p) => {
            const { onChange } = formOf(p, rejected);
            expect(offered()).toEqual(values.filter((value) => value === rejected || accepted.includes(value)));
            expect(screen.getByRole('option', { selected: true })).toHaveTextContent(rejected);
            await user.selectOptions(screen.getByRole('combobox'), 'a');
            expectToHaveBeenCalledWithFormData(onChange, { p: 'a' }, 'root_p');
            expect(offered()).toContain(rejected);
          });
        });
        it('leaves out the value a not beside an allOf $ref to its enum rejects', () => {
          createFormComponent({
            schema: {
              definitions: { Color: { type: 'string', enum: ['red', 'green', 'blue'] } },
              allOf: [{ $ref: '#/definitions/Color' }, { not: { const: 'red' } }],
            },
          });
          expect(offered()).toEqual(['green', 'blue']);
        });
        it('offers the values an anyOf and a oneOf of constants both list', () => {
          formOf({ type: 'string', oneOf: constants('a', 'b').oneOf, anyOf: constants('b', 'c').oneOf });
          expect(offered()).toEqual(['b']);
        });
        it('labels and orders the values it accepts as its uiSchema names all of them', () => {
          formOf({ type: 'string', enum: values, not: { const: 'b' } }, undefined, {
            ...names,
            'ui:enumOrder': ['x', '*'],
          });
          expect(offered()).toEqual(['X', 'A']);
        });
        it.each<[string, (props: FieldProps) => UiSchema | undefined]>([
          ['its own', (props) => props.uiSchema],
          ['one of its own', (props) => ({ ...props.uiSchema, 'ui:placeholder': 'pick' })],
        ])(
          'offers the values it accepts where a custom field hands StringField %s uiSchema (#6222)',
          (_, uiSchemaOf) => {
            const Custom = (props: FieldProps) => <StringField {...props} uiSchema={uiSchemaOf(props)} />;
            createFormComponent({
              schema: { type: 'object', properties: { p: { type: 'string', enum: values, not: { const: 'b' } } } },
              uiSchema: { p: { 'ui:field': Custom } },
            });
            expect(optionsOf(ownSelect()).filter((each) => each !== 'pick')).toEqual(['a', 'x']);
          },
        );
        it('offers every value a keyword that lists none rejects, which is left to validation', () => {
          formOf({ type: 'string', enum: ['a', 'bb'], minLength: 2 });
          expect(offered()).toEqual(['a', 'bb']);
        });
      });
      it('offers an undefined its enum holds beside an if (#6189)', () => {
        formOf({ type: 'string', enum: [undefined, 'a'], if: { const: 'a' }, then: { title: 'A' } } as RJSFSchema, 'a');
        expect(offered()).toEqual(['undefined', 'a']);
      });
      it('offers every option while it holds a value that is none, whose branch no option takes', () => {
        const values = ['a', 'b', 'c'];
        formOf({ type: 'string', enum: values, if: { enum: values }, else: { enum: ['c'] } }, 'z');
        expect(offered()).toEqual(values);
      });
      it.each<[string, RJSFSchema, unknown]>([
        ['an array item', { type: 'array', items: { ...branched, not: { const: 'b' } } }, ['x']],
        ['an anyOf option', { anyOf: [{ ...branched, not: { const: 'b' } }, { type: 'number' }] }, 'x'],
      ])('offers the option of each branch for an if beside a not reached through %s', (_, p, value) => {
        formReaching(p, value);
        expect(optionsOf(ownSelect())).toEqual(['a', 'x']);
      });
      // The option renders with its parent's keywords merged in, a copy of it as resolved for the value held
      const { type: _type, ...untyped } = branched;
      const other: RJSFSchema = { minLength: 3 };
      it.each<[string, RJSFSchema, string[]]>([
        ['a type, which the option repeats', { type: 'string', anyOf: [branched, other] }, ['a', 'x']],
        ['a type the option takes', { type: 'string', oneOf: [untyped, other] }, ['a', 'x']],
        ['a list of types', { type: ['string', 'number'], anyOf: [branched, { type: 'number' }] }, ['a', 'x']],
        ['a type beside a $ref option', { type: 'string', anyOf: [{ $ref: '#/$defs/P' }, other] }, ['a', 'x']],
        ['a type above nested options', { type: 'string', anyOf: [{ anyOf: [untyped, other] }, other] }, ['a', 'x']],
        [
          'a type above options nested beside an if',
          {
            type: 'string',
            anyOf: [{ if: { const: 'x' }, then: { not: { const: 'a' } }, anyOf: [untyped, other] }, other],
          },
          ['a', 'x'],
        ],
        ['a not of an option', { type: 'string', not: { const: 'a' }, anyOf: [branched, other] }, ['x']],
        [
          'an if of its own',
          {
            type: 'string',
            if: { const: 'x' },
            then: { not: { const: 'a' } },
            else: { not: { const: 'x' } },
            anyOf: [branched, other],
          },
          ['a', 'x'],
        ],
      ])('offers the option of each branch for an if in an option whose parent declares %s', (_, p, options) => {
        formReaching(p, 'x');
        expect(optionsOf(ownSelect())).toEqual(options);
      });
      it('labels and moves between the branches of an option whose parent declares a type', async () => {
        const { onChange } = formReaching({ type: 'string', anyOf: [untyped, other] }, 'x', { anyOf: [names] });
        expect(optionsOf(ownSelect())).toEqual(['A', 'X']);
        await user.selectOptions(ownSelect(), 'A');
        expectToHaveBeenCalledWithFormData(onChange, { p: 'a' }, 'root_p');
        expect(optionsOf(ownSelect())).toEqual(['A', 'X']);
      });
      it('offers the option of each branch of a schema a custom field hands down with entries of its own', () => {
        const schema: RJSFSchema = {
          type: 'string',
          ...constants('a', 'b', 'x'),
          if: { const: 'a' },
          then: constants('a', 'b'),
          else: constants('x'),
        };
        const entries: UiSchema = { oneOf: [{ 'ui:title': 'A' }, { 'ui:title': 'B' }, { 'ui:title': 'X' }] };
        function Own(props: FieldProps) {
          const { SchemaField: Field } = props.registry.fields;
          return <Field {...props} schema={schema} uiSchema={entries} />;
        }
        formOf({ type: 'string', ...constants('a', 'b', 'x') }, 'x', { 'ui:field': Own });
        expect(offered()).toEqual(['A', 'X']);
      });
      it('keeps to its value’s branch where a custom field hands its own schema the entries it was handed', () => {
        const schema: RJSFSchema = {
          type: 'string',
          ...constants('a', 'b', 'x'),
          if: { const: 'a' },
          then: constants('a', 'b'),
          else: constants('x'),
        };
        function Own(props: FieldProps) {
          const { SchemaField: Field } = props.registry.fields;
          return <Field {...props} schema={schema} />;
        }
        const entries = [{ 'ui:title': 'A' }, { 'ui:title': 'B' }, { 'ui:title': 'X' }];
        formOf(schema, 'x', { 'ui:field': Own, oneOf: entries });
        expect(offered()).toEqual(['X']);
      });
      it('keeps to its value’s branch where a custom field hands down the entries ordered for that branch', () => {
        function Copied(props: FieldProps) {
          const { SchemaField: Field } = props.registry.fields;
          return <Field {...props} uiSchema={{ ...props.uiSchema, 'ui:field': undefined }} />;
        }
        formOf(
          {
            type: 'string',
            ...constants('a', 'b', 'x'),
            allOf: [{ if: { const: 'a' }, then: constants('a', 'b'), else: constants('x') }],
          },
          'x',
          { 'ui:field': Copied, oneOf: [{ 'ui:title': 'A' }, { 'ui:title': 'B' }, { 'ui:title': 'X' }] },
        );
        expect(offered()).toEqual(['X']);
      });
    });
  });

  describe('CheckboxWidget confirming a const', () => {
    const constSchema: RJSFSchema = {
      type: 'object',
      properties: { confirm: { title: 'Confirmation', type: 'string', const: 'foo' } },
    };
    const constUiSchema: UiSchema = { confirm: { 'ui:widget': 'checkbox' } };
    const neverConst = { constAsDefaults: 'never' } as const;

    it.each(['checkbox', 'CheckboxWidget'])(
      'should write the const when %s is checked and clear the field when unchecked',
      async (widget) => {
        const { onChange } = createFormComponent({
          schema: constSchema,
          uiSchema: { confirm: { 'ui:widget': widget } },
          defaultFormStateBehavior: neverConst,
        });
        const checkbox = screen.getByRole('checkbox', { name: 'Confirmation' });
        expect(checkbox).not.toBeChecked();

        await user.click(checkbox);
        expectToHaveBeenCalledWithFormData(onChange, { confirm: 'foo' }, 'root_confirm');
        expect(checkbox).toBeChecked();

        await user.click(checkbox);
        expectToHaveBeenCalledWithFormData(onChange, { confirm: undefined }, 'root_confirm');
        expect(checkbox).not.toBeChecked();
      },
    );

    it('should write ui:emptyValue when unchecked', async () => {
      const { onChange } = createFormComponent({
        schema: constSchema,
        uiSchema: { confirm: { 'ui:widget': 'checkbox', 'ui:emptyValue': '' } },
        initialFormData: { confirm: 'foo' },
      });

      await user.click(screen.getByRole('checkbox', { name: 'Confirmation' }));

      expectToHaveBeenCalledWithFormData(onChange, { confirm: '' }, 'root_confirm');
    });

    it.each([
      ['foo', true],
      ['bar', false],
    ])('should show %j as checked: %s', (confirm, checked) => {
      createFormComponent({ schema: constSchema, uiSchema: constUiSchema, initialFormData: { confirm } });

      expect(screen.getByRole('checkbox', { name: 'Confirmation' }).matches(':checked')).toBe(checked);
    });

    it('should start checked when the const is a default, and stay unchecked once cleared', async () => {
      const { onChange } = createFormComponent({ schema: constSchema, uiSchema: constUiSchema });
      const checkbox = screen.getByRole('checkbox', { name: 'Confirmation' });
      expect(checkbox).toBeChecked();

      await user.click(checkbox);

      expectToHaveBeenCalledWithFormData(onChange, { confirm: undefined }, 'root_confirm');
      expect(checkbox).not.toBeChecked();
    });

    it('should hand onFocus and onBlur the const', async () => {
      const onBlur = vi.fn();
      const onFocus = vi.fn();
      createFormComponent({
        schema: constSchema,
        uiSchema: constUiSchema,
        initialFormData: { confirm: 'foo' },
        onBlur,
        onFocus,
      });

      await user.tab();
      await user.tab();

      expect(onFocus).toHaveBeenLastCalledWith('root_confirm', 'foo');
      expect(onBlur).toHaveBeenLastCalledWith('root_confirm', 'foo');
    });

    it('should write the const for a checkbox on a `type` list naming the string after a number', async () => {
      const { onChange } = createFormComponent({
        schema: {
          type: 'object',
          properties: { confirm: { title: 'Confirmation', type: ['number', 'string'], const: 'foo' } },
        },
        uiSchema: constUiSchema,
        defaultFormStateBehavior: neverConst,
      });

      await user.click(screen.getByRole('checkbox', { name: 'Confirmation' }));

      expectToHaveBeenCalledWithFormData(onChange, { confirm: 'foo' }, 'root_confirm');
    });

    it('should hand a widget the form registers under `checkbox` the string itself', async () => {
      function StringCheckbox({ id, value, onChange }: WidgetProps) {
        return <input id={id} type='checkbox' checked={value === 'foo'} onChange={() => onChange('bar')} />;
      }
      const { onChange } = createFormComponent({
        schema: constSchema,
        uiSchema: constUiSchema,
        widgets: { checkbox: StringCheckbox },
        initialFormData: { confirm: 'foo' },
      });

      await user.click(screen.getByRole('checkbox'));

      expectToHaveBeenCalledWithFormData(onChange, { confirm: 'bar' }, 'root_confirm');
    });

    it('should report a required const as missing until it is checked', async () => {
      const { node, onError } = createFormComponent({
        schema: { ...constSchema, required: ['confirm'] },
        uiSchema: constUiSchema,
        defaultFormStateBehavior: neverConst,
        noHtml5Validate: true,
      });
      expect(screen.getByRole('checkbox', { name: /Confirmation/ })).toBeRequired();

      await submitForm(node, user);

      expect(onError).toHaveBeenLastCalledWith([expect.objectContaining({ name: 'required', property: 'confirm' })]);
    });

    it.each(['checkbox', 'CheckboxWidget'])('should leave the label to %s when rendered without a plan', (widget) => {
      function NoPlanStringField(props: FieldProps) {
        return <StringField {...props} presentation={undefined} />;
      }
      // As a custom field rendering the template itself would, without the plan `SchemaField` builds
      function NoPlanFieldTemplate(props: FieldTemplateProps) {
        // oxlint-disable-next-line typescript/no-deprecated -- the label a template rendered without a plan is told to draw
        const displayLabel = props.registry.schemaUtils.getDisplayLabel(props.schema, props.uiSchema);
        // oxlint-disable-next-line typescript/no-deprecated -- a template rendered without a plan reads the deprecated prop
        return <CoreFieldTemplate {...props} presentation={undefined} displayLabel={displayLabel} />;
      }
      createFormComponent({
        schema: constSchema,
        uiSchema: { confirm: { 'ui:widget': widget } },
        fields: { StringField: NoPlanStringField },
        templates: { FieldTemplate: NoPlanFieldTemplate },
      });

      expect(screen.getAllByText('Confirmation')).toHaveLength(1);
    });
  });

  describe('TextareaWidget', () => {
    it('should handle an empty string change event', async () => {
      const { node, onChange } = createFormComponent({
        schema: { type: 'string' },
        uiSchema: { 'ui:widget': 'textarea' },
        initialFormData: 'x',
      });

      await user.clear(node.querySelector('textarea')!);

      expectToHaveBeenCalledWithFormData(onChange, undefined, 'root');
    });

    it('should handle an empty string change event with custom ui:emptyValue', async () => {
      const { node, onChange } = createFormComponent({
        schema: { type: 'string' },
        uiSchema: {
          'ui:widget': 'textarea',
          'ui:emptyValue': 'default',
        },
        initialFormData: 'x',
      });

      await user.clear(node.querySelector('textarea')!);

      expectToHaveBeenCalledWithFormData(onChange, 'default', 'root');
    });

    it('should render a textarea field with rows', () => {
      const { node } = createFormComponent({
        schema: { type: 'string' },
        uiSchema: {
          'ui:widget': 'textarea',
          'ui:options': { rows: 20 },
        },
        initialFormData: 'x',
      });

      expect(node.querySelector('textarea')).toHaveAttribute('rows', '20');
    });
  });

  describe('DateTimeWidget', () => {
    it('should render an datetime-local field', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          format: 'date-time',
        },
      });

      expect(node.querySelectorAll('.rjsf-field [type=datetime-local]')).toHaveLength(1);
    });

    it('should assign a default value', async () => {
      const datetime = new Date().toJSON();
      const { node, onSubmit } = createFormComponent({
        schema: {
          type: 'string',
          format: 'date-time',
          default: datetime,
        },
      });
      await submitForm(node, user);
      expectToHaveBeenCalledWithFormData(onSubmit, datetime, true);
    });

    it('should reflect the change into the dom', async () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          format: 'date-time',
        },
      });

      // The original test's use of Simulate to pass the UTC version to the underlying callback worked fine. Switching
      // to @testing-library/react results in the event handler not being fired due to the `datetime-local` input type
      // not accepting the trailing Z in the string, thus we remove it via utcToLocal
      // jsdom drops trailing zeros from fractional seconds, so the milliseconds must not end in 0
      const newDatetime = utcToLocal('2016-04-05T14:01:30.123Z');
      const dateNode = node.querySelector<HTMLInputElement>('[type=datetime-local]')!;
      await user.click(dateNode);
      await user.paste(newDatetime);

      expect(dateNode).toHaveValue(newDatetime);
    });

    it('should fill field with data', async () => {
      const datetime = new Date().toJSON();
      const { node, onSubmit } = createFormComponent({
        schema: {
          type: 'string',
          format: 'date-time',
        },
        initialFormData: datetime,
      });
      await submitForm(node, user);
      expectToHaveBeenCalledWithFormData(onSubmit, datetime, true);
    });

    describe.each([
      ['format=date-time', { schema: { type: 'string', format: 'date-time' } }],
      ['ui:widget=date-time', { schema: { type: 'string' }, uiSchema: { 'ui:widget': 'date-time' } }],
    ] as const)('with %s', (_, formProps) => {
      const EPOCH = Date.UTC(2020, 4, 3, 14, 30);
      const renderWithFormData = (initialFormData: unknown) =>
        createFormComponent({ ...formProps, initialFormData }).node.querySelector<HTMLInputElement>(
          '[type=datetime-local]',
        )!;
      // `utcToLocal()`'s own tests cover the conversion; the widget must hand it the value and show the result. jsdom
      // normalizes `input.value` (it drops zero seconds), so the `value` attribute carries the exact string
      const expectShown = (input: HTMLInputElement, formData: unknown) => {
        const local = utcToLocal(formData);
        expect(local).not.toEqual('');
        expect(input).toHaveAttribute('value', local);
        expect(input.value).not.toEqual('');
      };
      const expectEmpty = (input: HTMLInputElement) => {
        expect(input).toHaveValue('');
        expect(input).toHaveAttribute('value', '');
      };

      it('should show an epoch number', () => {
        expectShown(renderWithFormData(EPOCH), EPOCH);
      });

      it('should show an epoch of 0 instead of an empty field', () => {
        expectShown(renderWithFormData(0), 0);
      });

      it('should show a Date holding epoch 0', () => {
        const date = new Date(0);
        expectShown(renderWithFormData(date), date);
      });

      it('should show an object whose valueOf() gives an epoch, as moment, dayjs and Luxon objects do', () => {
        const momentLike = { valueOf: () => EPOCH };
        expectShown(renderWithFormData(momentLike), momentLike);
      });

      it('should show the epoch 1e15, whose local year has five digits', () => {
        expectShown(renderWithFormData(1e15), 1e15);
      });

      it.each([Date.UTC(10000, 6, 1), 1e15])(
        'should store an edit of the epoch %s, whose local year has five digits, instead of null',
        async (initialFormData) => {
          const { node, onChange } = createFormComponent({ ...formProps, initialFormData });
          const input = node.querySelector<HTMLInputElement>('[type=datetime-local]')!;
          // A minute later, as `utcToLocal()` writes it: a five-digit year with no sign, which `Date` alone can't read
          const edited = initialFormData + 60_000;
          await user.clear(input);
          await user.paste(utcToLocal(edited));
          expectToHaveBeenCalledWithFormData(onChange, new Date(edited).toJSON(), 'root');
        },
      );

      it('should render an empty value for an invalid Date', () => {
        expectEmpty(renderWithFormData(new Date(NaN)));
      });

      it('should render an empty value for text that is not a date', () => {
        expectEmpty(renderWithFormData('not-a-date'));
      });

      it.each([false, true, Object(false), 0n, Object(5n), Object.create(null)])(
        'should render an empty value for %s, which is not a date',
        (initialFormData) => {
          expectEmpty(renderWithFormData(initialFormData));
        },
      );

      it.each([-1e14, -62300000000000, new Date(2000, 6, 1).setFullYear(0)])(
        'should render an empty value for the epoch %s, whose local year is before 1',
        (initialFormData) => {
          expectEmpty(renderWithFormData(initialFormData));
        },
      );
    });

    it('should render the widget with the expected id', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          format: 'date-time',
        },
      });

      expect(node.querySelector('[type=datetime-local]')).toHaveAttribute('id', 'root');
    });

    it('should render customized DateTimeWidget', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          format: 'date-time',
        },
        widgets: {
          DateTimeWidget: CustomWidget,
        },
      });

      expect(node.querySelector('#custom')).toBeInTheDocument();
    });

    it('should allow overriding of BaseInputTemplate', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          format: 'date-time',
        },
        templates: {
          BaseInputTemplate: CustomWidget,
        },
      });

      expect(node.querySelector('#custom')).toBeInTheDocument();
    });

    describe('with format=iso-date-time', () => {
      it('should render a datetime-local field', () => {
        const { node } = createFormComponent({
          schema: {
            type: 'string',
            format: 'iso-date-time',
          },
        });

        expect(node.querySelectorAll('.rjsf-field [type=datetime-local]')).toHaveLength(1);
      });

      it('should submit the value without a timezone offset', async () => {
        const datetime = '2016-04-05T14:01:30';
        const { node, onSubmit } = createFormComponent({
          schema: {
            type: 'string',
            format: 'iso-date-time',
          },
          initialFormData: datetime,
        });
        await submitForm(node, user);
        expectToHaveBeenCalledWithFormData(onSubmit, datetime, true);
      });

      it('should reflect the change into the dom without conversion', async () => {
        const { node } = createFormComponent({
          schema: {
            type: 'string',
            format: 'iso-date-time',
          },
        });

        const newDatetime = '2016-04-05T14:01';
        const dateNode = node.querySelector<HTMLInputElement>('[type=datetime-local]')!;
        await user.click(dateNode);
        await user.paste(newDatetime);

        expect(dateNode).toHaveValue(newDatetime);
      });

      it('should strip a timezone offset from a stored value for display', () => {
        const { node } = createFormComponent({
          schema: {
            type: 'string',
            format: 'iso-date-time',
          },
          initialFormData: '2016-04-05T14:01:30.000Z',
        });

        expect(node.querySelector<HTMLInputElement>('[type=datetime-local]')).toHaveValue('2016-04-05T14:01:30');
      });

      it.each(['2020-05-03', '2020-05-03+02:00'])('should display a bare day %s as the start of that day', (value) => {
        const { node } = createFormComponent({
          schema: {
            type: 'string',
            format: 'iso-date-time',
          },
          initialFormData: value,
        });

        expect(node.querySelector<HTMLInputElement>('[type=datetime-local]')).toHaveValue('2020-05-03T00:00');
      });

      it('should pad seconds without adding a timezone offset when changed', async () => {
        const { node, onSubmit } = createFormComponent({
          schema: {
            type: 'string',
            format: 'iso-date-time',
          },
        });

        const dateNode = node.querySelector<HTMLInputElement>('[type=datetime-local]')!;
        await user.click(dateNode);
        await user.paste('2016-04-05T14:01');
        await submitForm(node, user);

        expectToHaveBeenCalledWithFormData(onSubmit, '2016-04-05T14:01:00', true);
      });
    });
  });

  describe('DateWidget', () => {
    const uiSchema: UiSchema = { 'ui:widget': 'date' };

    it('should render a date field', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          format: 'date',
        },
        uiSchema,
      });

      expect(node.querySelectorAll('.rjsf-field [type=date]')).toHaveLength(1);
    });

    it('should assign a default value', async () => {
      const datetime = new Date().toJSON();
      const { node, onSubmit } = createFormComponent({
        schema: {
          type: 'string',
          format: 'date',
          default: datetime,
        },
        uiSchema,
        // oxlint-disable-next-line typescript/no-deprecated -- exercises the deprecated `noValidate` prop
        noValidate: true,
      });
      await submitForm(node, user);
      expectToHaveBeenCalledWithFormData(onSubmit, datetime, true);
    });

    it('should reflect the change into the dom', async () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          format: 'date',
        },
        uiSchema,
      });

      const newDatetime = '2012-12-12';
      const input = node.querySelector<HTMLInputElement>('[type=date]')!;
      await user.click(input);
      await user.paste(newDatetime);

      // XXX import and use conversion helper
      expect(input).toHaveValue(newDatetime.slice(0, 10));
    });

    it('should fill field with data', async () => {
      const datetime = new Date().toJSON();
      const { node, onSubmit } = createFormComponent({
        schema: {
          type: 'string',
          format: 'date',
        },
        initialFormData: datetime,
        // oxlint-disable-next-line typescript/no-deprecated -- exercises the deprecated `noValidate` prop
        noValidate: true,
      });
      await submitForm(node, user);
      expectToHaveBeenCalledWithFormData(onSubmit, datetime, true);
    });

    it('should render the widget with the expected id', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          format: 'date',
        },
        uiSchema,
      });

      expect(node.querySelector('[type=date]')).toHaveAttribute('id', 'root');
    });

    it('should accept a valid entered date', async () => {
      const { node, onError, onChange } = createFormComponent({
        schema: {
          type: 'string',
          format: 'date',
        },
        uiSchema,
        liveValidate: 'onChange',
      });

      const input = node.querySelector<HTMLInputElement>('[type=date]')!;
      await user.click(input);
      await user.paste('2012-12-12');

      expect(onError).not.toHaveBeenCalled();

      expectToHaveBeenCalledWithFormData(onChange, '2012-12-12', 'root');
    });

    it('should render customized DateWidget', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          format: 'date',
        },
        widgets: {
          DateWidget: CustomWidget,
        },
      });

      expect(node.querySelector('#custom')).toBeInTheDocument();
    });

    it('should allow overriding of BaseInputTemplate', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          format: 'date',
        },
        templates: {
          BaseInputTemplate: CustomWidget,
        },
      });

      expect(node.querySelector('#custom')).toBeInTheDocument();
    });
  });

  describe('TimeWidget', () => {
    it('should render a time field', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          format: 'time',
        },
      });

      expect(node.querySelectorAll('.rjsf-field [type=time]')).toHaveLength(1);
    });

    it('should assign a default value', async () => {
      const time = '01:10:00Z';
      const { node, onSubmit } = createFormComponent({
        schema: {
          type: 'string',
          format: 'time',
          default: time,
        },
      });
      await submitForm(node, user);
      expectToHaveBeenCalledWithFormData(onSubmit, time, true);
    });

    it('should reflect the change into the dom', async () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          format: 'time',
        },
      });

      const newTime = '11:10';
      const input = node.querySelector<HTMLInputElement>('[type=time]')!;
      await user.click(input);
      await user.paste(newTime);

      expect(input).toHaveValue(newTime);
    });

    it('should preserve seconds precision changes in the dom', async () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          format: 'time',
          multipleOf: 1,
        },
      });

      const newTime = '11:10:12';
      const input = node.querySelector<HTMLInputElement>('[type=time]')!;
      // fireEvent.change is used instead of user.click() + user.paste() because user-event cannot enter a
      // seconds-precision time at all: every edit to a type=time input goes through its buildTimeValue, which
      // strips non-digits and rebuilds the value as HH:MM with minutes capped at 59, so '11:10:12' lands on
      // '11:59' — and the step=1 this schema's multipleOf produces renders that as '11:59:00'
      fireEvent.change(input, { target: { value: newTime } });

      expect(input).toHaveValue(newTime);
    });

    it('should append the local timezone offset to formData when the value is changed', async () => {
      const { node, onSubmit } = createFormComponent({
        schema: {
          type: 'string',
          format: 'time',
        },
      });

      const input = node.querySelector<HTMLInputElement>('[type=time]')!;
      await user.click(input);
      await user.paste('11:10');
      await submitForm(node, user);

      const [[submission]] = onSubmit.mock.calls;
      expect(submission.formData).toMatch(/^11:10:00(?:Z|[+-]\d{2}:\d{2})$/);
    });

    it('should strip the timezone offset from formData for display in the dom', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          format: 'time',
        },
        initialFormData: '13:10:30+02:00',
      });

      expect(node.querySelector<HTMLInputElement>('[type=time]')).toHaveValue('13:10:30');
    });

    it('should render stored minute precision values without seconds', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          format: 'time',
        },
        initialFormData: '13:10:00',
      });

      expect(node.querySelector<HTMLInputElement>('[type=time]')).toHaveValue('13:10');
    });

    it('should preserve seconds in the dom when the input precision includes seconds', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          format: 'time',
          multipleOf: 1,
        },
        initialFormData: '13:10:00',
      });

      expect(node.querySelector<HTMLInputElement>('[type=time]')).toHaveValue('13:10:00');
    });

    it('should preserve seconds in the dom for a numeric-string `multipleOf` below a minute', () => {
      const { node } = createFormComponent({
        // @ts-expect-error `multipleOf` is a number, but a schema that skips Ajv's meta-schema can hold a string
        schema: { type: 'string', format: 'time', multipleOf: '30' },
        initialFormData: '12:30:00',
      });

      expect(node.querySelector<HTMLInputElement>('[type=time]')).toHaveValue('12:30:00');
    });

    it('should preserve seconds in the dom for a `multipleOf` of 0', () => {
      const { node } = createFormComponent({
        schema: { type: 'string', format: 'time', multipleOf: 0 },
        initialFormData: '12:30:00',
      });

      expect(node.querySelector<HTMLInputElement>('[type=time]')).toHaveValue('12:30:00');
    });

    it('should preserve non-zero seconds in the dom', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          format: 'time',
        },
        initialFormData: '13:10:30',
      });

      expect(node.querySelector<HTMLInputElement>('[type=time]')).toHaveValue('13:10:30');
    });

    it('should fill field with data', async () => {
      const time = '13:10:00Z';
      const { node, onSubmit } = createFormComponent({
        schema: {
          type: 'string',
          format: 'time',
        },
        initialFormData: time,
      });
      await submitForm(node, user);
      expectToHaveBeenCalledWithFormData(onSubmit, time, true);
    });

    it('should render the widget with the expected id', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          format: 'time',
        },
      });

      expect(node.querySelector('[type=time]')).toHaveAttribute('id', 'root');
    });

    it('should render customized TimeWidget', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          format: 'time',
        },
        widgets: {
          TimeWidget: CustomWidget,
        },
      });

      expect(node.querySelector('#custom')).toBeInTheDocument();
    });

    it('should allow overriding of BaseInputTemplate', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          format: 'time',
        },
        templates: {
          BaseInputTemplate: CustomWidget,
        },
      });

      expect(node.querySelector('#custom')).toBeInTheDocument();
    });

    describe('with format=iso-time', () => {
      it('should render a time field', () => {
        const { node } = createFormComponent({
          schema: {
            type: 'string',
            format: 'iso-time',
          },
        });

        expect(node.querySelectorAll('.rjsf-field [type=time]')).toHaveLength(1);
      });

      it('should submit the value without a timezone offset', async () => {
        const time = '13:10:00';
        const { node, onSubmit } = createFormComponent({
          schema: {
            type: 'string',
            format: 'iso-time',
          },
          initialFormData: time,
        });
        await submitForm(node, user);
        expectToHaveBeenCalledWithFormData(onSubmit, time, true);
      });

      it('should display a stored value as-is', () => {
        const { node } = createFormComponent({
          schema: {
            type: 'string',
            format: 'iso-time',
          },
          initialFormData: '13:10:30',
        });

        expect(node.querySelector<HTMLInputElement>('[type=time]')).toHaveValue('13:10:30');
      });

      it('should still strip a timezone offset from a stored value for display', () => {
        const { node } = createFormComponent({
          schema: {
            type: 'string',
            format: 'iso-time',
          },
          initialFormData: '13:10:30+02:00',
        });

        expect(node.querySelector<HTMLInputElement>('[type=time]')).toHaveValue('13:10:30');
      });

      it('should append seconds without a timezone offset when changed', async () => {
        const { node, onSubmit } = createFormComponent({
          schema: {
            type: 'string',
            format: 'iso-time',
          },
        });

        const input = node.querySelector<HTMLInputElement>('[type=time]')!;
        await user.click(input);
        await user.paste('11:10');
        await submitForm(node, user);

        expectToHaveBeenCalledWithFormData(onSubmit, '11:10:00', true);
      });
    });
  });

  describe('AltDateTimeWidget', () => {
    const uiSchema: UiSchema = { 'ui:widget': 'alt-datetime' };

    it('should render a datetime field', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          format: 'date-time',
        },
        uiSchema,
      });

      expect(node.querySelectorAll('.rjsf-field select')).toHaveLength(6);
    });

    it('should render a string field with a main label', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          format: 'date-time',
          title: 'foo',
        },
        uiSchema,
      });

      expect(node.querySelector('.rjsf-field label')).toHaveTextContent('foo');
    });

    it('should assign a default value', async () => {
      const current = new Date();
      current.setMilliseconds(0);
      const datetime = current.toJSON();
      const { node, onSubmit } = createFormComponent({
        schema: {
          type: 'string',
          format: 'date-time',
          default: datetime,
        },
        uiSchema,
      });
      await submitForm(node, user);
      expectToHaveBeenCalledWithFormData(onSubmit, datetime, true);
    });

    it('should reflect the change into the dom', async () => {
      const { node, onChange } = createFormComponent({
        schema: {
          type: 'string',
          format: 'date-time',
        },
        uiSchema,
      });

      const yearSelect = elementOf(node, '#root__year', HTMLSelectElement);
      const monthSelect = elementOf(node, '#root__month', HTMLSelectElement);
      const daySelect = elementOf(node, '#root__day', HTMLSelectElement);
      const hourSelect = elementOf(node, '#root__hour', HTMLSelectElement);
      const minuteSelect = elementOf(node, '#root__minute', HTMLSelectElement);
      const secondSelect = elementOf(node, '#root__second', HTMLSelectElement);

      await user.selectOptions(
        yearSelect,
        yearSelect.querySelector<HTMLOptionElement>(`option[value="${2012 - 1900}"]`)!,
      );
      await user.selectOptions(monthSelect, monthSelect.querySelector<HTMLOptionElement>('option[value="9"]')!);
      await user.selectOptions(daySelect, daySelect.querySelector<HTMLOptionElement>('option[value="1"]')!);
      await user.selectOptions(hourSelect, hourSelect.querySelector<HTMLOptionElement>('option[value="1"]')!);
      await user.selectOptions(minuteSelect, minuteSelect.querySelector<HTMLOptionElement>('option[value="2"]')!);
      await user.selectOptions(secondSelect, secondSelect.querySelector<HTMLOptionElement>('option[value="3"]')!);

      expectToHaveBeenCalledWithFormData(onChange, '2012-10-02T01:02:03.000Z', 'root');
    });

    it('should fill field with data', async () => {
      const datetime = new Date().toJSON();
      const { node, onSubmit } = createFormComponent({
        schema: {
          type: 'string',
          format: 'date-time',
        },
        initialFormData: datetime,
      });
      await submitForm(node, user);
      expectToHaveBeenCalledWithFormData(onSubmit, datetime, true);
    });

    it('should render the widgets with the expected ids', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          format: 'date-time',
        },
        uiSchema,
      });

      const ids = [].map.call(node.querySelectorAll('select'), (node: HTMLSelectElement) => node.id);

      expect(ids).toEqual(['root__year', 'root__month', 'root__day', 'root__hour', 'root__minute', 'root__second']);
    });

    it("should render the widgets with the expected options' values", () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          format: 'date-time',
        },
        uiSchema,
      });

      const lengths = [].map.call(node.querySelectorAll('select'), (node: HTMLSelectElement) => node.length);

      expect(lengths).toEqual([
        // from 1900 to current year + 2 (inclusive) + 1 undefined option
        new Date().getFullYear() - 1900 + 3 + 1,
        12 + 1,
        31 + 1,
        24 + 1,
        60 + 1,
        60 + 1,
      ]);
      const monthOptions = node.querySelectorAll('select#root__month option');
      const monthOptionsValues = [].map.call(monthOptions, (o: HTMLOptionElement) => o.value);
      expect(monthOptionsValues).toEqual(['', '0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11']);
    });

    it("should render the widgets with the expected options' labels", () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          format: 'date-time',
        },
        uiSchema,
      });

      const monthOptions = node.querySelectorAll('select#root__month option');
      const monthOptionsLabels = [].map.call(monthOptions, (o: HTMLOptionElement) => o.text);
      expect(monthOptionsLabels).toEqual([
        'month',
        '01',
        '02',
        '03',
        '04',
        '05',
        '06',
        '07',
        '08',
        '09',
        '10',
        '11',
        '12',
      ]);
    });

    describe('Action buttons', () => {
      it('should render action buttons', () => {
        const { node } = createFormComponent({
          schema: {
            type: 'string',
            format: 'date-time',
          },
          uiSchema,
        });

        const buttonLabels = [].map.call(
          node.querySelectorAll('button.rjsf-btn-now, button.rjsf-btn-clear'),
          (x: HTMLElement) => x.textContent,
        );
        expect(buttonLabels).toEqual(['Now', 'Clear']);
      });

      it('should set current date when pressing the Now button', async () => {
        const { node, onChange } = createFormComponent({
          schema: {
            type: 'string',
            format: 'date-time',
          },
          uiSchema,
        });

        await user.click(node.querySelector('button.rjsf-btn-now')!);

        const formValue = onChange.mock.lastCall![0].formData;
        // Test that the two DATETIMEs are within 5 seconds of each other.
        const now = new Date().getTime();
        const timeDiff = now - new Date(formValue).getTime();
        expect(timeDiff).toBeLessThanOrEqual(5000);
      });

      it('should clear current date when pressing the Clear button', async () => {
        const { node, onChange } = createFormComponent({
          schema: {
            type: 'string',
            format: 'date-time',
          },
          uiSchema,
        });

        await user.click(node.querySelector('button.rjsf-btn-now')!);
        await user.click(node.querySelector('button.rjsf-btn-clear')!);

        expectToHaveBeenCalledWithFormData(onChange, undefined, 'root');
      });
    });

    it('should render customized AltDateWidget', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          format: 'date-time',
        },
        uiSchema: {
          'ui:widget': 'alt-datetime',
        },
        widgets: {
          AltDateTimeWidget: CustomWidget,
        },
      });

      expect(node.querySelector('#custom')).toBeInTheDocument();
    });

    it('should render customized AltDateTimeWidget', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          format: 'date',
        },
        uiSchema: {
          'ui:widget': 'alt-datetime',
        },
        widgets: {
          AltDateTimeWidget: CustomWidget,
        },
      });

      expect(node.querySelector('#custom')).toBeInTheDocument();
    });

    describe('AltDateTimeWidget with format option', () => {
      const uiSchema: UiSchema = { 'ui:widget': 'alt-datetime', 'ui:options': { format: 'YMD' } };

      it('should render a date field with YMD format', () => {
        const { node } = createFormComponent({
          schema: {
            type: 'string',
            format: 'date',
          },
          uiSchema,
        });

        const ids = [].map.call(node.querySelectorAll('select'), (node: HTMLSelectElement) => node.id);

        expect(ids).toEqual(['root__year', 'root__month', 'root__day', 'root__hour', 'root__minute', 'root__second']);
      });

      it('should render a date field with DMY format', () => {
        uiSchema['ui:options']!.format = 'DMY';
        const { node } = createFormComponent({
          schema: {
            type: 'string',
            format: 'date',
          },
          uiSchema,
        });

        const ids = [].map.call(node.querySelectorAll('select'), (node: HTMLSelectElement) => node.id);

        expect(ids).toEqual(['root__day', 'root__month', 'root__year', 'root__hour', 'root__minute', 'root__second']);
      });

      it('should render a date field with MDY format', () => {
        uiSchema['ui:options']!.format = 'MDY';
        const { node } = createFormComponent({
          schema: {
            type: 'string',
            format: 'date',
          },
          uiSchema,
        });

        const ids = [].map.call(node.querySelectorAll('select'), (node: HTMLSelectElement) => node.id);

        expect(ids).toEqual(['root__month', 'root__day', 'root__year', 'root__hour', 'root__minute', 'root__second']);
      });
    });

    describe('AltDateTimeWidget with yearsRange option', () => {
      it('should render a date field with years range from 1980-1985', () => {
        const uiSchema: UiSchema = { 'ui:widget': 'alt-datetime', 'ui:options': { yearsRange: [1980, 1985] } };
        const { node } = createFormComponent({
          schema: {
            type: 'string',
            format: 'date',
          },
          uiSchema,
        });

        const yearOptions = node.querySelectorAll('select#root__year option');
        const yearOptionsLabels = [].map.call(yearOptions, (o: HTMLOptionElement) => o.text);
        expect(yearOptionsLabels).toEqual(['year', '1980', '1981', '1982', '1983', '1984', '1985']);
      });
      it('should render a date field with years range from 1985-1980', () => {
        const uiSchema: UiSchema = { 'ui:widget': 'alt-datetime', 'ui:options': { yearsRange: [1985, 1980] } };
        const { node } = createFormComponent({
          schema: {
            type: 'string',
            format: 'date',
          },
          uiSchema,
        });

        const yearOptions = node.querySelectorAll('select#root__year option');
        const yearOptionsLabels = [].map.call(yearOptions, (o: HTMLOptionElement) => o.text);
        expect(yearOptionsLabels).toEqual(['year', '1985', '1984', '1983', '1982', '1981', '1980']);
      });
      it('should render a date field with years range from this year to 3 years ago', () => {
        const uiSchema: UiSchema = { 'ui:widget': 'alt-datetime', 'ui:options': { yearsRange: [0, -3] } };
        const { node } = createFormComponent({
          schema: {
            type: 'string',
            format: 'date',
          },
          uiSchema,
        });

        const thisYear = new Date().getFullYear();
        const yearOptions = node.querySelectorAll('select#root__year option');
        const yearOptionsLabels = [].map.call(yearOptions, (o: HTMLOptionElement) => o.text);
        expect(yearOptionsLabels).toEqual([
          'year',
          `${thisYear}`,
          `${thisYear - 1}`,
          `${thisYear - 2}`,
          `${thisYear - 3}`,
        ]);
      });
      it('should render a date field with years range from 3 years ago to this year ', () => {
        const uiSchema: UiSchema = { 'ui:widget': 'alt-datetime', 'ui:options': { yearsRange: [-3, 0] } };
        const { node } = createFormComponent({
          schema: {
            type: 'string',
            format: 'date',
          },
          uiSchema,
        });

        const thisYear = new Date().getFullYear();
        const yearOptions = node.querySelectorAll('select#root__year option');
        const yearOptionsLabels = [].map.call(yearOptions, (o: HTMLOptionElement) => o.text);
        expect(yearOptionsLabels).toEqual([
          'year',
          `${thisYear - 3}`,
          `${thisYear - 2}`,
          `${thisYear - 1}`,
          `${thisYear}`,
        ]);
      });
    });
  });

  describe('AltDateWidget', () => {
    const uiSchema: UiSchema = { 'ui:widget': 'alt-date' };

    it('should render a date field', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          format: 'date',
        },
        uiSchema,
      });

      expect(node.querySelectorAll('.rjsf-field select')).toHaveLength(3);
    });

    it('should render a string field with a main label', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          format: 'date',
          title: 'foo',
        },
        uiSchema,
      });

      expect(node.querySelector('.rjsf-field label')).toHaveTextContent('foo');
    });

    it('should assign a default value', async () => {
      const datetime = '2012-12-12';
      const { node, onSubmit } = createFormComponent({
        schema: {
          type: 'string',
          format: 'date',
          default: datetime,
        },
        uiSchema,
      });
      await submitForm(node, user);
      expectToHaveBeenCalledWithFormData(onSubmit, datetime, true);
    });

    it('should call the provided onChange function once all values are filled', async () => {
      const { node, onChange } = createFormComponent({
        schema: {
          type: 'string',
          format: 'date',
        },
        uiSchema,
      });

      const yearSelect = elementOf(node, '#root__year', HTMLSelectElement);
      const monthSelect = elementOf(node, '#root__month', HTMLSelectElement);
      const daySelect = elementOf(node, '#root__day', HTMLSelectElement);

      await user.selectOptions(
        yearSelect,
        yearSelect.querySelector<HTMLOptionElement>(`option[value="${2012 - 1900}"]`)!,
      );
      await user.selectOptions(monthSelect, monthSelect.querySelector<HTMLOptionElement>('option[value="9"]')!);
      await user.selectOptions(daySelect, daySelect.querySelector<HTMLOptionElement>('option[value="1"]')!);

      expectToHaveBeenCalledWithFormData(onChange, '2012-10-02', 'root');
    });

    it('should reflect the change into the dom, even when not all values are filled', async () => {
      const { node, onChange } = createFormComponent({
        schema: {
          type: 'string',
          format: 'date',
        },
        uiSchema,
      });

      const yearSelect = elementOf(node, '#root__year', HTMLSelectElement);
      const monthSelect = elementOf(node, '#root__month', HTMLSelectElement);

      await user.selectOptions(
        yearSelect,
        yearSelect.querySelector<HTMLOptionElement>(`option[value="${2012 - 1900}"]`)!,
      );
      await user.selectOptions(monthSelect, monthSelect.querySelector<HTMLOptionElement>('option[value="9"]')!);

      expect(getSelectedOptionValue(elementOf(node, '#root__year', HTMLSelectElement))).toEqual('2012');
      expect(getSelectedOptionValue(elementOf(node, '#root__month', HTMLSelectElement))).toEqual('10');
      expect(getSelectedOptionValue(elementOf(node, '#root__day', HTMLSelectElement))).toEqual('day');
      expect(onChange).not.toHaveBeenCalled();
    });

    it('should fill field with data', async () => {
      const datetime = '2012-12-12';
      const { node, onSubmit } = createFormComponent({
        schema: {
          type: 'string',
          format: 'date',
        },
        uiSchema,
        initialFormData: datetime,
      });
      await submitForm(node, user);
      expectToHaveBeenCalledWithFormData(onSubmit, datetime, true);
    });

    it('should render the widgets with the expected ids', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          format: 'date',
        },
        uiSchema,
      });

      const ids = [].map.call(node.querySelectorAll('select'), (node: HTMLSelectElement) => node.id);

      expect(ids).toEqual(['root__year', 'root__month', 'root__day']);
    });

    it("should render the widgets with the expected options' values", () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          format: 'date',
        },
        uiSchema,
      });

      const lengths = [].map.call(node.querySelectorAll('select'), (node: HTMLSelectElement) => node.length);

      expect(lengths).toEqual([
        // from 1900 to current year + 2 (inclusive) + 1 undefined option
        new Date().getFullYear() - 1900 + 3 + 1,
        12 + 1,
        31 + 1,
      ]);
      const monthOptions = node.querySelectorAll('select#root__month option');
      const monthOptionsValues = [].map.call(monthOptions, (o: HTMLOptionElement) => o.value);
      expect(monthOptionsValues).toEqual(['', '0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11']);
    });

    it("should render the widgets with the expected options' labels", () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          format: 'date',
        },
        uiSchema,
      });

      const monthOptions = node.querySelectorAll('select#root__month option');
      const monthOptionsLabels = [].map.call(monthOptions, (o: HTMLOptionElement) => o.text);
      expect(monthOptionsLabels).toEqual([
        'month',
        '01',
        '02',
        '03',
        '04',
        '05',
        '06',
        '07',
        '08',
        '09',
        '10',
        '11',
        '12',
      ]);
    });

    it('should accept a valid date', () => {
      const { onError } = createFormComponent({
        schema: {
          type: 'string',
          format: 'date',
        },
        uiSchema,
        liveValidate: 'onChange',
        initialFormData: '2012-12-12',
      });

      expect(onError).not.toHaveBeenCalled();
    });

    it('renders every part unset for a date it cannot parse', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          format: 'date',
        },
        uiSchema,
        liveValidate: 'onChange',
        initialFormData: '2012-1212',
      });

      const values = [].map.call(node.querySelectorAll('select'), (select: HTMLSelectElement) => select.value);
      expect(values).toEqual(['', '', '']);
    });

    describe('AltDateWidget with format option', () => {
      const uiSchema: UiSchema = { 'ui:widget': 'alt-date', 'ui:options': { format: 'YMD' } };

      it('should render a date field with YMD format', () => {
        const { node } = createFormComponent({
          schema: {
            type: 'string',
            format: 'date',
          },
          uiSchema,
        });

        const ids = [].map.call(node.querySelectorAll('select'), (node: HTMLSelectElement) => node.id);

        expect(ids).toEqual(['root__year', 'root__month', 'root__day']);
      });

      it('should render a date field with MDY format', () => {
        uiSchema['ui:options']!.format = 'MDY';
        const { node } = createFormComponent({
          schema: {
            type: 'string',
            format: 'date',
          },
          uiSchema,
        });

        const ids = [].map.call(node.querySelectorAll('select'), (node: HTMLSelectElement) => node.id);

        expect(ids).toEqual(['root__month', 'root__day', 'root__year']);
      });

      it('should render a date field with DMY format', () => {
        uiSchema['ui:options']!.format = 'DMY';
        const { node } = createFormComponent({
          schema: {
            type: 'string',
            format: 'date',
          },
          uiSchema,
        });

        const ids = [].map.call(node.querySelectorAll('select'), (node: HTMLSelectElement) => node.id);

        expect(ids).toEqual(['root__day', 'root__month', 'root__year']);
      });
    });

    describe('Action buttons', () => {
      it('should render action buttons', () => {
        const { node } = createFormComponent({
          schema: {
            type: 'string',
            format: 'date',
          },
          uiSchema,
        });

        const buttonLabels = [].map.call(
          node.querySelectorAll('button.rjsf-btn-now, button.rjsf-btn-clear'),
          (x: HTMLElement) => x.textContent,
        );
        expect(buttonLabels).toEqual(['Now', 'Clear']);
      });

      it('should set current date when pressing the Now button', async () => {
        const { node, onChange } = createFormComponent({
          schema: {
            type: 'string',
            format: 'date',
          },
          uiSchema,
        });

        await user.click(node.querySelector('button.rjsf-btn-now')!);

        const expected = new Date().toJSON().slice(0, 10);

        expectToHaveBeenCalledWithFormData(onChange, expected, 'root');
      });

      it('should clear current date when pressing the Clear button', async () => {
        const { node, onChange } = createFormComponent({
          schema: {
            type: 'string',
            format: 'date',
          },
          uiSchema,
        });

        await user.click(node.querySelector('button.rjsf-btn-now')!);
        await user.click(node.querySelector('button.rjsf-btn-clear')!);

        expectToHaveBeenCalledWithFormData(onChange, undefined, 'root');
      });
    });

    it('should render customized AltDateWidget', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          format: 'date',
        },
        uiSchema: {
          'ui:widget': 'alt-date',
        },
        widgets: {
          AltDateWidget: CustomWidget,
        },
      });

      expect(node.querySelector('#custom')).toBeInTheDocument();
    });

    it.each([
      ['disabled', { 'ui:disabled': true }],
      ['read-only', { 'ui:readonly': true }],
    ])(
      'disables its Now and Clear buttons, so a failed submit leaves focus where it is, while %s',
      async (_, options) => {
        const { node, onError } = createFormComponent({
          schema: { type: 'object', required: ['when'], properties: { when: { type: 'string', title: 'When' } } },
          uiSchema: { when: { 'ui:widget': 'alt-date', ...options } },
          focusOnFirstError: true,
        });

        const buttons = node.querySelectorAll('button.rjsf-btn-now, button.rjsf-btn-clear');
        expect(buttons).toHaveLength(2);
        buttons.forEach((button) => expect(button).toBeDisabled());
        // Clicking the submit button would move focus onto it, which is what this checks nothing else does
        await submitForm(node, user, true);
        expect(onError).toHaveBeenCalled();
        expect(document.activeElement).toBe(document.body);
      },
    );
  });

  describe('EmailWidget', () => {
    it('should render an email field', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          format: 'email',
        },
      });

      expect(node.querySelectorAll('.rjsf-field [type=email]')).toHaveLength(1);
    });

    it('should render a string field with a label', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          format: 'email',
          title: 'foo',
        },
      });

      expect(node.querySelector('.rjsf-field label')).toHaveTextContent('foo');
    });

    it('should render a select field with a description', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          format: 'email',
          description: 'baz',
        },
      });

      expect(node.querySelector('.rjsf-field-description')).toHaveTextContent('baz');
    });

    it('should assign a default value', async () => {
      const email = 'foo@bar.baz';
      const { node, onSubmit } = createFormComponent({
        schema: {
          type: 'string',
          format: 'email',
          default: email,
        },
      });

      await submitForm(node, user);

      expectToHaveBeenCalledWithFormData(onSubmit, email, true);
    });

    it('should reflect the change into the dom', async () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          format: 'email',
        },
      });

      const newDatetime = new Date().toJSON();
      await user.type(node.querySelector('[type=email]')!, newDatetime);

      expect(node.querySelector('[type=email]')).toHaveValue(newDatetime);
    });

    it('should fill field with data', async () => {
      const email = 'foo@bar.baz';
      const { node, onSubmit } = createFormComponent({
        schema: {
          type: 'string',
          format: 'email',
        },
        initialFormData: email,
      });

      await submitForm(node, user);
      expectToHaveBeenCalledWithFormData(onSubmit, email, true);
    });

    it('should render the widget with the expected id', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          format: 'email',
        },
      });

      expect(node.querySelector('[type=email]')).toHaveAttribute('id', 'root');
    });

    it('should reject an invalid entered email', async () => {
      const { node, onChange } = createFormComponent({
        schema: {
          type: 'string',
          format: 'email',
        },
        liveValidate: 'onChange',
      });

      await user.type(node.querySelector('[type=email]')!, 'invalid');

      expect(onChange).toHaveBeenLastCalledWith(
        expect.objectContaining({
          errorSchema: { __errors: ['must match format "email"'] },
          errors: [
            {
              message: 'must match format "email"',
              name: 'format',
              params: { format: 'email' },
              property: '',
              schemaPath: '#/format',
              stack: 'must match format "email"',
              title: '',
            },
          ],
        }),
        'root',
      );
    });

    it('should render customized EmailWidget', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          format: 'email',
        },
        widgets: {
          EmailWidget: CustomWidget,
        },
      });

      expect(node.querySelector('#custom')).toBeInTheDocument();
    });
  });

  describe('URLWidget', () => {
    it('should render an url field', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          format: 'uri',
        },
      });

      expect(node.querySelectorAll('.rjsf-field [type=url]')).toHaveLength(1);
    });

    it('should render a string field with a label', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          format: 'uri',
          title: 'foo',
        },
      });

      expect(node.querySelector('.rjsf-field label')).toHaveTextContent('foo');
    });

    it('should render a select field with a placeholder', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          format: 'uri',
          description: 'baz',
        },
      });

      expect(node.querySelector('.rjsf-field-description')).toHaveTextContent('baz');
    });

    it('should assign a default value', async () => {
      const url = 'http://foo.bar/baz';
      const { node, onSubmit } = createFormComponent({
        schema: {
          type: 'string',
          format: 'uri',
          default: url,
        },
      });

      await submitForm(node, user);

      expectToHaveBeenCalledWithFormData(onSubmit, url, true);
    });

    it('should reflect the change into the dom', async () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          format: 'uri',
        },
      });

      const newDatetime = new Date().toJSON();
      await user.type(node.querySelector('[type=url]')!, newDatetime);

      expect(node.querySelector('[type=url]')).toHaveValue(newDatetime);
    });

    it('should fill field with data', async () => {
      const url = 'http://foo.bar/baz';
      const { node, onSubmit } = createFormComponent({
        schema: {
          type: 'string',
          format: 'uri',
        },
        initialFormData: url,
      });

      await submitForm(node, user);

      expectToHaveBeenCalledWithFormData(onSubmit, url, true);
    });

    it('should render the widget with the expected id', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          format: 'uri',
        },
      });

      expect(node.querySelector('[type=url]')).toHaveAttribute('id', 'root');
    });

    it('should reject an invalid entered url', async () => {
      const { node, onChange } = createFormComponent({
        schema: {
          type: 'string',
          format: 'uri',
        },
        liveValidate: 'onChange',
      });

      await user.type(node.querySelector('[type=url]')!, 'invalid');

      expect(onChange).toHaveBeenLastCalledWith(
        expect.objectContaining({
          errorSchema: { __errors: ['must match format "uri"'] },
          errors: [
            {
              message: 'must match format "uri"',
              name: 'format',
              params: { format: 'uri' },
              property: '',
              schemaPath: '#/format',
              stack: 'must match format "uri"',
              title: '',
            },
          ],
        }),
        'root',
      );
    });

    it('should render customized URLWidget', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          format: 'uri',
        },
        widgets: {
          URLWidget: CustomWidget,
        },
      });

      expect(node.querySelector('#custom')).toBeInTheDocument();
    });
  });

  describe('ColorWidget', () => {
    const uiSchema: UiSchema = { 'ui:widget': 'color' };
    const color = '#123456';

    it('should render a color field', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          format: 'color',
        },
        uiSchema,
      });

      expect(node.querySelectorAll('.rjsf-field [type=color]')).toHaveLength(1);
    });

    it('should assign a default value', async () => {
      const { node, onSubmit } = createFormComponent({
        schema: {
          type: 'string',
          format: 'color',
          default: color,
        },
        uiSchema,
      });
      await submitForm(node, user);

      expectToHaveBeenCalledWithFormData(onSubmit, color, true);
    });

    it('should reflect the change into the dom', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          format: 'color',
        },
        uiSchema,
      });

      const newColor = '#654321';

      // fireEvent.change is used because user-event cannot edit a color input at all: `color` is absent from its
      // editableInputTypes list, so click() + paste() is a silent no-op that would leave this assertion testing
      // nothing rather than failing.
      act(() => {
        fireEvent.change(node.querySelector('[type=color]')!, {
          target: { value: newColor },
        });
      });

      expect(node.querySelector('[type=color]')).toHaveValue(newColor);
    });

    it('should fill field with data', async () => {
      const { node, onSubmit } = createFormComponent({
        schema: {
          type: 'string',
          format: 'color',
        },
        initialFormData: color,
      });
      await submitForm(node, user);

      expectToHaveBeenCalledWithFormData(onSubmit, color, true);
    });

    it('should render the widget with the expected id', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          format: 'color',
        },
        uiSchema,
      });

      expect(node.querySelector('[type=color]')).toHaveAttribute('id', 'root');
    });

    it('should render customized ColorWidget', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          format: 'color',
        },
        widgets: {
          ColorWidget: CustomWidget,
        },
      });

      expect(node.querySelector('#custom')).toBeInTheDocument();
    });
  });

  describe('FileWidget', () => {
    const initialValue = 'data:text/plain;name=file1.txt;base64,dGVzdDE=';

    it('should render a file field', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          format: 'data-url',
        },
      });

      expect(node.querySelectorAll('.rjsf-field [type=file]')).toHaveLength(1);
    });

    it('should assign a default value', async () => {
      const { node, onSubmit } = createFormComponent({
        schema: {
          type: 'string',
          format: 'data-url',
          default: initialValue,
        },
      });
      await submitForm(node, user);

      expectToHaveBeenCalledWithFormData(onSubmit, initialValue, true);
    });

    it('should reflect the change into the dom', async () => {
      const { node, onChange } = createFormComponent({
        schema: {
          type: 'string',
          format: 'data-url',
        },
      });

      await user.upload(node.querySelector('[type=file]')!, new File([''], 'file1.txt', { type: 'text/plain' }));

      await new Promise(setImmediate);

      expectToHaveBeenCalledWithFormData(onChange, 'data:text/plain;name=file1.txt;base64,x=', 'root');
    });

    it('should reflect the change into the dom (multi)', async () => {
      const { node, onChange } = createFormComponent({
        schema: {
          type: 'array',
          items: {
            type: 'string',
            format: 'data-url',
          },
        },
      });

      await user.upload(node.querySelector('[type=file]')!, new File([''], 'file1.txt', { type: 'text/plain' }));

      await new Promise(setImmediate);

      await user.upload(node.querySelector('[type=file]')!, new File([''], 'file2.txt', { type: 'text/plain' }));

      await new Promise(setImmediate);

      await user.upload(node.querySelector('[type=file]')!, new File([''], 'file3.txt', { type: 'text/plain' }));

      await new Promise(setImmediate);

      expectToHaveBeenCalledWithFormData(
        onChange,
        [
          'data:text/plain;name=file1.txt;base64,x=',
          'data:text/plain;name=file2.txt;base64,x=',
          'data:text/plain;name=file3.txt;base64,x=',
        ],
        'root',
      );
    });

    it('should encode file name with encodeURIComponent', async () => {
      const nonUriEncodedValue = 'fileáéí óú1.txt';
      const uriEncodedValue = 'file%C3%A1%C3%A9%C3%AD%20%C3%B3%C3%BA1.txt';
      const { node, onChange } = createFormComponent({
        schema: {
          type: 'string',
          format: 'data-url',
        },
      });

      await user.upload(node.querySelector('[type=file]')!, new File([''], nonUriEncodedValue, { type: 'text/plain' }));
      await new Promise(setImmediate);

      expectToHaveBeenCalledWithFormData(onChange, `data:text/plain;name=${uriEncodedValue};base64,x=`, 'root');
    });

    it('should keep the current value when a change event carries an empty file list', () => {
      const { node, onChange } = createFormComponent({
        schema: {
          type: 'string',
          format: 'data-url',
        },
        initialFormData: 'data:text/plain;name=file1.txt;base64,x=',
      });

      // fireEvent.change is used instead of user.upload() because this clears the selection rather than making
      // one, and user.upload() has no way to express an empty file list
      fireEvent.change(node.querySelector('[type=file]')!, { target: { files: [] } });

      expect(onChange).not.toHaveBeenCalled();
    });

    it('should render the file widget with accept attribute', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          format: 'data-url',
        },
        uiSchema: {
          'ui:options': { accept: '.pdf' },
        },
      });

      expect(node.querySelector('[type=file]')).toHaveAttribute('accept', '.pdf');
    });

    it('should join an accept list given as an array', () => {
      const jsonOptions: Record<string, unknown> = { accept: ['.png', '.jpg'] };
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          format: 'data-url',
        },
        uiSchema: {
          'ui:options': jsonOptions,
        },
      });

      expect(node.querySelector('[type=file]')).toHaveAttribute('accept', '.png,.jpg');
    });

    it.each([
      ['true', true],
      ['an object', {}],
    ])('should render no accept attribute for an accept option holding %s', (_, accept) => {
      const jsonOptions: Record<string, unknown> = { accept };
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          format: 'data-url',
        },
        uiSchema: {
          'ui:options': jsonOptions,
        },
      });

      expect(node.querySelector('[type=file]')).not.toHaveAttribute('accept');
    });

    it('should render the widget with the expected id', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          format: 'data-url',
        },
      });

      expect(node.querySelector('[type=file]')).toHaveAttribute('id', 'root');
    });

    it('should render customized FileWidget', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          format: 'data-url',
        },
        widgets: {
          FileWidget: CustomWidget,
        },
      });

      expect(node.querySelector('#custom')).toBeInTheDocument();
    });

    it('should render the file widget with preview attribute', () => {
      const formData =
        'data:image/png;name=test.png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAABg2lDQ1BJQ0MgcHJvZmlsZQAAKJF9kT1Iw0AYht+mSkUqDmYQcchQnSyIijhqFYpQIdQKrTqYXPoHTRqSFBdHwbXg4M9i1cHFWVcHV0EQ/AFxdXFSdJESv0sKLWK847iH97735e47QGhUmG53jQO64VjpZELK5lalyCvCECHQjCvMNudkOYXA8XWPEN/v4jwruO7P0aflbQaEJOJZZloO8Qbx9KZjct4nFllJ0YjPiccsuiDxI9dVn984Fz0WeKZoZdLzxCKxVOxgtYNZydKJp4hjmm5QvpD1WeO8xVmv1FjrnvyF0byxssx1WsNIYhFLkCFBRQ1lVOAgTrtBio00nScC/EOeXyaXSq4yGDkWUIUOxfOD/8Hv3tqFyQk/KZoAul9c92MEiOwCzbrrfh+7bvMECD8DV0bbX20AM5+k19ta7Ajo3wYurtuaugdc7gCDT6ZiKZ4UpiUUCsD7GX1TDhi4BXrX/L61znH6AGSoV6kb4OAQGC1S9nrAu3s6+/ZvTat/PyV4cojSYDGVAAAACXBIWXMAAC4jAAAuIwF4pT92AAAAB3RJTUUH5wMUAgM6setlnQAAABl0RVh0Q29tbWVudABDcmVhdGVkIHdpdGggR0lNUFeBDhcAAAAWSURBVAjXY/z//z8DAwMTAwMDAwMDACQGAwG9HuO6AAAAAElFTkSuQmCC';
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          format: 'data-url',
        },
        uiSchema: {
          'ui:options': { filePreview: true },
        },
        initialFormData: formData,
      });

      const preview = node.querySelector<HTMLImageElement>('img.rjsf-file-preview');
      expect(preview).toBeInTheDocument();
      expect(preview).toHaveAttribute('src', formData);
    });

    it('should render the file widget with download link', () => {
      const formData = 'data:text/plain;name=file1.txt;base64,YQ==';
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          format: 'data-url',
        },
        uiSchema: {
          'ui:options': { filePreview: true },
        },
        initialFormData: formData,
      });

      const download = node.querySelector<HTMLLinkElement>('a.rjsf-file-download');
      expect(download).toBeInTheDocument();
      expect(download).toHaveAttribute('href', formData);
      expect(download).toHaveTextContent(TranslatableString.PreviewLabel);
    });

    it('should render the file info through the MarkdownTemplate when the field enables markdown', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          format: 'data-url',
        },
        uiSchema: { 'ui:enableMarkdownInDescription': true },
        initialFormData: 'data:text/plain;name=file1.txt;base64,YQ==',
        templates: { MarkdownTemplate },
        translateString: (stringToTranslate, params) =>
          stringToTranslate === TranslatableString.FilesInfo ? `**${params?.[0]}**` : stringToTranslate,
      });

      expect(node.querySelector('li strong')).toHaveTextContent('file1.txt');
    });

    it('should delete the file when delete button is pressed (single)', async () => {
      const formData = 'data:text/plain;name=file1.txt;base64,YQ==';
      const { node, onChange } = createFormComponent({
        schema: {
          type: 'string',
          format: 'data-url',
        },
        initialFormData: formData,
      });

      // Find the delete button
      const deleteButton = node.querySelector('button[title="Remove"]');
      expect(deleteButton).toBeInTheDocument();

      // Click the delete button
      await user.click(deleteButton!);
      expectToHaveBeenCalledWithFormData(onChange, undefined, 'root');
    });
    it('should delete the file when delete button is pressed (multi)', async () => {
      const formData = [
        'data:text/plain;name=file1.txt;base64,YQ==',
        'data:text/plain;name=file2.txt;base64,YQ==',
        'data:text/plain;name=file3.txt;base64,YQ==',
      ];
      const { node, onChange } = createFormComponent({
        schema: {
          type: 'array',
          items: {
            type: 'string',
            format: 'data-url',
          },
        },
        initialFormData: formData,
      });

      // Find the 2nd file and check the file name
      const file2 = node.querySelectorAll('li')[1];
      expect(file2).toHaveTextContent('file2.txt');

      // Find the delete button and click it
      const deleteButton = file2.querySelector('button[title="Remove"]');
      expect(deleteButton).toBeInTheDocument();
      await user.click(deleteButton!);

      // Check that the file is deleted
      expect(node.querySelectorAll('li')).toHaveLength(2);
      expectToHaveBeenCalledWithFormData(
        onChange,
        ['data:text/plain;name=file1.txt;base64,YQ==', 'data:text/plain;name=file3.txt;base64,YQ=='],
        'root',
      );
    });
  });

  describe('UpDownWidget', () => {
    it('should allow overriding of BaseInputTemplate', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'number',
          format: 'updown',
        },
        templates: {
          BaseInputTemplate: CustomWidget,
        },
      });

      expect(node.querySelector('#custom')).toBeInTheDocument();
    });
  });

  describe('Label', () => {
    const Widget = (props: WidgetProps) => <div id={`label-${props.label}`} />;

    const widgets = { Widget };

    it('should pass field name to widget if there is no title', () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: {
          string: {
            type: 'string',
          },
        },
      };
      const uiSchema: UiSchema = {
        string: {
          'ui:widget': 'Widget',
        },
      };

      const { node } = createFormComponent({ schema, widgets, uiSchema });
      expect(node.querySelector('#label-string')).not.toBeNull();
    });

    it('should pass schema title to widget', () => {
      const schema: RJSFSchema = {
        type: 'string',
        title: 'test',
      };
      const uiSchema: UiSchema = {
        'ui:widget': 'Widget',
      };

      const { node } = createFormComponent({ schema, widgets, uiSchema });
      expect(node.querySelector('#label-test')).not.toBeNull();
    });

    it('should pass empty schema title to widget', () => {
      const schema: RJSFSchema = {
        type: 'string',
        title: '',
      };
      const uiSchema: UiSchema = {
        'ui:widget': 'Widget',
      };
      const { node } = createFormComponent({ schema, widgets, uiSchema });
      expect(node.querySelector('#label-')).not.toBeNull();
    });
  });
});
