import { createRef, StrictMode, useEffect, useState } from 'react';
import { descriptionId, noop, toFieldPath, toInputValue } from '@rjsf/utils';
import type {
  DefaultFormStateBehavior,
  FieldProps,
  FieldTemplateProps,
  FormValidation,
  GenericObjectType,
  RJSFSchema,
  UiSchema,
  WidgetProps,
} from '@rjsf/utils';
import validator, { createPrecompiledValidator } from '@rjsf/validator-ajv8';
import type { ValidatorFunctions } from '@rjsf/validator-ajv8';
import { compileSchemaValidatorsCode } from '@rjsf/validator-ajv8/compileSchemaValidators';
import { act, render, screen, waitFor } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';

import AnyOfField from '../src/components/fields/MultiSchemaField.tsx';
import SelectWidget from '../src/components/widgets/SelectWidget.tsx';
import Form from '../src/index.ts';
import { getTestRegistry } from '../src/testing.ts';
import {
  createFormComponent,
  createFormRef,
  elementOf,
  expectToHaveBeenCalledWithFormData,
  getSelectedOptionValue,
  handleOf,
  submitForm,
} from './testUtils.tsx';

const user = userEvent.setup();

describe('anyOf', () => {
  it("should restore an option's object default when switching away from it and back (#4476)", async () => {
    const optionFor = (name: string): RJSFSchema => ({
      title: name,
      type: 'object',
      properties: {
        kind: { type: 'string', const: name, default: name },
        runner: {
          type: 'object',
          default: { name },
          properties: { name: { type: 'string' }, ratio: { type: 'number', default: 0 } },
        },
      },
    });
    const { node, onChange } = createFormComponent({
      schema: { anyOf: [optionFor('a'), optionFor('b')] },
    });
    const $select = node.querySelector<HTMLSelectElement>('#root__anyof_select');

    await user.selectOptions($select!, '1');

    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ formData: { kind: 'b', runner: { name: 'b', ratio: 0 } } }),
      'root__anyof_select',
    );

    await user.selectOptions($select!, '0');

    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ formData: { kind: 'a', runner: { name: 'a', ratio: 0 } } }),
      'root__anyof_select',
    );
  });

  it('should not render a select element if the anyOf keyword is not present', () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        foo: { type: 'string' },
      },
    };

    const { node } = createFormComponent({
      ref: createRef(),
      schema,
    });

    expect(node.querySelectorAll('select')).toHaveLength(0);
  });

  it('should not render an empty fieldset for pure anyOf schemas without properties', () => {
    const schema: RJSFSchema = {
      type: 'object',
      anyOf: [
        {
          properties: {
            foo: { type: 'string' },
          },
        },
        {
          properties: {
            bar: { type: 'string' },
          },
        },
      ],
    };

    const { node } = createFormComponent({
      schema,
    });

    // The root element should NOT be a fieldset#root with empty content.
    // Instead, the form should render the anyOf select and selected variant directly.
    // There should be only ONE fieldset (from the selected variant), not a nested empty wrapper.
    const fieldsets = node.querySelectorAll('fieldset');
    expect(fieldsets.length).toBeLessThanOrEqual(1);

    // The anyOf select should still be rendered
    const anyOfSelect = node.querySelector('select[id="root__anyof_select"]');
    expect(anyOfSelect).not.toBeNull();
  });

  it('should render a select element if the anyOf keyword is present, merges top level required', () => {
    const schema: RJSFSchema = {
      type: 'object',
      required: ['baz'],
      properties: {
        baz: { type: 'number' },
      },
      description: 'top level description',
      anyOf: [
        {
          properties: {
            foo: { type: 'string' },
          },
        },
        {
          properties: {
            bar: { type: 'string' },
          },
        },
      ],
    };

    const { node } = createFormComponent({
      ref: createRef(),
      schema,
    });

    expect(node.querySelectorAll('select')).toHaveLength(1);
    expect(node.querySelector('select')).toHaveAttribute('id', 'root__anyof_select');
    expect(node.querySelectorAll('span.rjsf-required')).toHaveLength(1);
    expect(node.querySelectorAll('#root__XxxOf__description')).toHaveLength(1);
    // The object renders beside the selected option under an id of its own, so nothing else claims the field's
    expect(node.querySelectorAll('#root__description')).toHaveLength(0);
    expect(node.querySelectorAll('#root_baz')).toHaveLength(1);
  });

  it('should render a select element if the anyOf keyword is present, merges top level and anyOf required', () => {
    const schema: RJSFSchema = {
      type: 'object',
      required: ['baz'],
      properties: {
        baz: { type: 'number' },
      },
      anyOf: [
        {
          required: ['foo'],
          properties: {
            foo: { type: 'string' },
          },
        },
        {
          properties: {
            bar: { type: 'string' },
          },
        },
      ],
    };

    const { node } = createFormComponent({
      schema,
    });

    expect(node.querySelectorAll('select')).toHaveLength(1);
    expect(node.querySelector('select')).toHaveAttribute('id', 'root__anyof_select');
    expect(node.querySelectorAll('span.rjsf-required')).toHaveLength(2);
  });

  it('should render a root select element with default value', () => {
    const formData = { foo: 'b' };
    const schema: RJSFSchema = {
      type: 'object',
      anyOf: [
        {
          title: 'foo1',
          properties: {
            foo: { type: 'string', enum: ['a', 'b'], default: 'a' },
          },
        },
        {
          title: 'foo2',
          properties: {
            foo: { type: 'string', enum: ['a', 'b'], default: 'b' },
          },
        },
      ],
    };

    const { node } = createFormComponent({
      schema,
      initialFormData: formData,
    });
    expect(node.querySelector('select')).toHaveValue('1');
  });

  it('should assign a default value and set defaults on option change', async () => {
    const { node, onChange, getFormData } = createFormComponent({
      schema: {
        anyOf: [
          {
            type: 'object',
            properties: {
              foo: { type: 'string', default: 'defaultfoo' },
            },
          },
          {
            type: 'object',
            properties: {
              foo: { type: 'string', default: 'defaultbar' },
            },
          },
        ],
      },
    });
    expect(getFormData()).toEqual({ foo: 'defaultfoo' });

    const $select = node.querySelector('select');

    await user.selectOptions($select!, $select!.options[1].value);

    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        formData: { foo: 'defaultbar' },
      }),
      'root__anyof_select',
    );
  });

  it('should restore defaults when returning to an option with disjoint properties', async () => {
    const { node, onChange } = createFormComponent({
      schema: {
        type: 'object',
        properties: {
          age: { type: 'integer', title: 'Age' },
        },
        anyOf: [
          {
            title: 'First method of identification',
            properties: {
              firstName: { type: 'string', title: 'First name', default: 'Chuck' },
              lastName: { type: 'string', title: 'Last name' },
            },
          },
          {
            title: 'Second method of identification',
            properties: {
              idCode: { type: 'string', title: 'ID code' },
            },
          },
        ],
      },
    });
    const $select = node.querySelector<HTMLSelectElement>('#root__anyof_select');

    expect(node.querySelector('#root_firstName')).toHaveValue('Chuck');
    await user.selectOptions($select!, '1');
    expect($select).toHaveValue('1');

    await user.type(node.querySelector('#root_age')!, '42');
    expect($select).toHaveValue('1');
    expect(node.querySelector('#root_firstName')).not.toBeInTheDocument();

    await user.selectOptions($select!, '0');
    expect(node.querySelector('#root_firstName')).toHaveValue('Chuck');
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        formData: expect.objectContaining({ firstName: 'Chuck' }),
      }),
      'root__anyof_select',
    );
  });

  it('should assign a default value and set defaults on option change for scalar types schemas', async () => {
    const { node, onChange, getFormData } = createFormComponent({
      schema: {
        type: 'object',
        properties: {
          foo: {
            anyOf: [
              { type: 'string', default: 'defaultfoo' },
              { type: 'boolean', default: true },
            ],
          },
        },
      },
    });
    expect(getFormData()).toEqual({ foo: 'defaultfoo' });

    const $select = node.querySelector('select');

    await user.selectOptions($select!, $select!.options[1].value);

    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        formData: { foo: true },
      }),
      'root_foo__anyof_select',
    );
  });

  it('should assign a default value and set defaults on option change when using references', async () => {
    const { node, onChange, getFormData } = createFormComponent({
      schema: {
        anyOf: [
          {
            type: 'object',
            properties: {
              foo: { type: 'string', default: 'defaultfoo' },
            },
          },
          {
            $ref: '#/definitions/bar',
          },
        ],
        definitions: {
          bar: {
            type: 'object',
            properties: {
              foo: { type: 'string', default: 'defaultbar' },
            },
          },
        },
      },
    });
    expect(getFormData()).toEqual({ foo: 'defaultfoo' });

    const $select = node.querySelector('select');

    await user.selectOptions($select!, $select!.options[1].value);

    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        formData: { foo: 'defaultbar' },
      }),
      'root__anyof_select',
    );
  });

  it("should assign a default value and set defaults on option change with 'type': 'object' missing", async () => {
    const { node, onChange, getFormData } = createFormComponent({
      schema: {
        type: 'object',
        anyOf: [
          {
            properties: {
              foo: { type: 'string', default: 'defaultfoo' },
            },
          },
          {
            properties: {
              foo: { type: 'string', default: 'defaultbar' },
            },
          },
        ],
      },
    });

    expect(getFormData()).toEqual({ foo: 'defaultfoo' });

    const $select = node.querySelector('select');

    await user.selectOptions($select!, $select!.options[1].value);

    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        formData: { foo: 'defaultbar' },
      }),
      'root__anyof_select',
    );
  });

  it('should render a custom widget', () => {
    const schema: RJSFSchema = {
      type: 'object',
      anyOf: [
        {
          properties: {
            foo: { type: 'string' },
          },
        },
        {
          properties: {
            bar: { type: 'string' },
          },
        },
      ],
    };
    const widgets = {
      SelectWidget: () => <section id='CustomSelect'>Custom Widget</section>,
    };

    const { node } = createFormComponent({
      schema,
      widgets,
    });

    expect(node.querySelector('#CustomSelect')).toBeInTheDocument();
  });

  it('should change the rendered form when the select value is changed', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      anyOf: [
        {
          properties: {
            foo: { type: 'string' },
          },
        },
        {
          properties: {
            bar: { type: 'string' },
          },
        },
      ],
    };

    const { node } = createFormComponent({
      schema,
    });

    expect(node.querySelectorAll('#root_foo')).toHaveLength(1);
    expect(node.querySelectorAll('#root_bar')).toHaveLength(0);

    const $select = node.querySelector('select');

    await user.selectOptions($select!, $select!.options[1].value);

    expect(node.querySelectorAll('#root_foo')).toHaveLength(0);
    expect(node.querySelectorAll('#root_bar')).toHaveLength(1);
  });

  it('should handle change events', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      anyOf: [
        {
          properties: {
            foo: { type: 'string' },
          },
        },
        {
          properties: {
            bar: { type: 'string' },
          },
        },
      ],
    };

    const { node, onChange } = createFormComponent({
      schema,
    });

    const input = node.querySelector('input#root_foo')!;
    await user.clear(input);
    await user.type(input, 'Lorem ipsum dolor sit amet');

    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        formData: { foo: 'Lorem ipsum dolor sit amet' },
      }),
      'root_foo',
    );
  });

  it('keeps the ids of the anyOf a field is named on when the list is empty', () => {
    const { node } = createFormComponent({
      schema: { anyOf: [] },
      uiSchema: { 'ui:field': 'AnyOfField' },
    });

    expect(node.querySelector('select')).toHaveAttribute('id', 'root__anyof_select');
  });

  it('should clear previous data when changing options', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        buzz: { type: 'string' },
      },
      anyOf: [
        {
          properties: {
            foo: { type: 'string' },
          },
        },
        {
          properties: {
            bar: { type: 'string' },
          },
        },
      ],
    };

    const { node, onChange } = createFormComponent({
      schema,
    });

    const buzzInput = node.querySelector('input#root_buzz')!;
    await user.clear(buzzInput);
    await user.type(buzzInput, 'Lorem ipsum dolor sit amet');

    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        formData: {
          buzz: 'Lorem ipsum dolor sit amet',
        },
      }),
      'root_buzz',
    );

    const fooInput = node.querySelector('input#root_foo')!;
    await user.clear(fooInput);
    await user.type(fooInput, 'Consectetur adipiscing elit');

    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        formData: {
          buzz: 'Lorem ipsum dolor sit amet',
          foo: 'Consectetur adipiscing elit',
        },
      }),
      'root_foo',
    );

    const $select = node.querySelector('select');

    await user.selectOptions($select!, $select!.options[1].value);

    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        formData: {
          buzz: 'Lorem ipsum dolor sit amet',
          foo: undefined,
        },
      }),
      'root__anyof_select',
    );
  });

  it('should support options with different types', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        userId: {
          anyOf: [
            {
              type: 'number',
            },
            {
              type: 'string',
            },
          ],
        },
      },
    };

    const { node, onChange } = createFormComponent({
      schema,
    });

    const userIdInput = node.querySelector('input#root_userId')!;
    await user.clear(userIdInput);
    await user.type(userIdInput, '12345');

    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        formData: { userId: 12345 },
      }),
      'root_userId',
    );

    const $select = node.querySelector('select');

    await user.selectOptions($select!, $select!.options[1].value);

    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        formData: { userId: undefined },
      }),
      'root_userId__anyof_select',
    );

    const userIdInput2 = node.querySelector('input#root_userId')!;
    await user.clear(userIdInput2);
    await user.type(userIdInput2, 'Lorem ipsum dolor sit amet');

    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        formData: { userId: 'Lorem ipsum dolor sit amet' },
      }),
      'root_userId',
    );
  });

  it('should support custom fields', () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        userId: {
          anyOf: [
            {
              type: 'number',
            },
            {
              type: 'string',
            },
          ],
        },
      },
    };

    const CustomField = () => <div id='custom-anyof-field' />;

    const { node } = createFormComponent({
      schema,
      fields: {
        AnyOfField: CustomField,
      },
    });

    expect(node.querySelectorAll('#custom-anyof-field')).toHaveLength(1);
  });

  it('hands AnyOfField the same options across re-renders that leave the schema and data alone', () => {
    const seenOptions = new Set<unknown>();
    const seenErrors: unknown[] = [];
    const RecordingField = (props: FieldProps) => {
      seenOptions.add(props.options);
      seenErrors.push(props.errorSchema?.__errors);
      return null;
    };
    const schema: RJSFSchema = {
      type: 'object',
      properties: { union: { anyOf: [{ type: 'string' }, { type: 'number' }] } },
    };
    const { rerender } = createFormComponent({ schema, fields: { AnyOfField: RecordingField } });

    rerender({ schema, fields: { AnyOfField: RecordingField }, extraErrors: { union: { __errors: ['changed'] } } });

    // The new errors show the re-render reached the field, so one options identity isn't a single render's
    expect(seenErrors).toContainEqual(['changed']);
    expect(seenOptions.size).toBe(1);
  });

  it('should support custom widget', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        choice: {
          anyOf: [
            {
              title: 'first',
              type: 'string',
              default: 'first',
              readOnly: true,
            },
            {
              title: 'second',
              type: 'string',
              default: 'second',
              readOnly: true,
            },
          ],
        },
      },
    };

    function CustomSelectWidget(props: WidgetProps) {
      const { schema, value } = props;
      // Remove the default so that we can select an empty value to clear the selection
      const schemaNoDefault = { ...schema, default: undefined };
      if (value === -1) {
        throw new Error('Value should not be -1 for anyOf');
      }
      return <SelectWidget {...props} schema={schemaNoDefault} />;
    }

    const { node, onChange } = createFormComponent({
      schema,
      uiSchema: { choice: { 'ui:placeholder': 'None' } },
      widgets: { SelectWidget: CustomSelectWidget },
      initialFormData: { choice: 'first' },
    });

    const select = node.querySelector('select');
    expect(select).toHaveValue(select?.options[1].value);

    await user.selectOptions(select!, select!.options[0].value);

    expect(select).toHaveValue(select?.options[0].value);

    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        formData: { choice: undefined },
      }),
      'root_choice__anyof_select',
    );
  });

  it('should select the correct field when the form is rendered from existing data', () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        userId: {
          anyOf: [
            {
              type: 'number',
            },
            {
              type: 'string',
            },
          ],
        },
      },
    };

    const { node } = createFormComponent({
      schema,
      initialFormData: {
        userId: 'foobarbaz',
      },
    });

    expect(node.querySelector('select')).toHaveValue('1');
  });

  it('should select the correct field when the formData property is updated', () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        userId: {
          anyOf: [
            {
              type: 'number',
            },
            {
              type: 'string',
            },
          ],
        },
      },
    };

    const ref = createFormRef();
    const { node } = createFormComponent({
      ref,
      schema,
      initialFormData: {},
    });

    expect(node.querySelector('select')).toHaveValue('0');

    act(() => handleOf(ref).setFieldValue('userId', 'foobarbaz'));

    expect(node.querySelector('select')).toHaveValue('1');
  });

  it('should never commit the option the updated formData no longer fits', () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: { userId: { anyOf: [{ type: 'number' }, { type: 'string' }] } },
    };
    const commits: { type: unknown; value: unknown }[] = [];
    function CommitProbe({ schema: { type }, value }: WidgetProps) {
      useEffect(() => {
        commits.push({ type, value });
      });
      return null;
    }

    const ref = createFormRef();
    createFormComponent({
      ref,
      schema,
      initialFormData: { userId: 5 },
      widgets: { TextWidget: CommitProbe },
    });
    act(() => handleOf(ref).setFieldValue('userId', 'foobarbaz'));

    expect(commits).toContainEqual({ type: 'string', value: 'foobarbaz' });
    expect(commits).not.toContainEqual({ type: 'number', value: 'foobarbaz' });
  });

  it('should render an anyOf whose formData is NaN', () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: { userId: { anyOf: [{ type: 'number' }, { type: 'string' }] } },
    };

    const { node } = createFormComponent({ schema, initialFormData: { userId: NaN } });

    expect(node.querySelector('select')).toBeInTheDocument();
  });

  it('keeps the option a selector chose from a timeout, which the form renders before the choice is applied', async () => {
    /** A selector that reports its choice later, as one behind a confirm dialog or a debounce does */
    function DeferredSelect({ id, value, options, onChange }: WidgetProps) {
      return (
        <select
          id={id}
          value={String(toInputValue(value))}
          onChange={({ target }) => {
            const chosen = target.value;
            setTimeout(() => onChange(chosen), 0);
          }}
        >
          {options.enumOptions?.map((option) => (
            <option key={String(option.value)} value={String(option.value)}>
              {option.label}
            </option>
          ))}
        </select>
      );
    }
    // Two options the data `{}` fits alike, so only the choice itself says which one is selected
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        shape: {
          anyOf: [
            { title: 'A', type: 'object', properties: { a: { type: 'string' } } },
            { title: 'B', type: 'object', properties: { b: { type: 'string' } } },
          ],
        },
      },
    };
    const { node, onChange } = createFormComponent({
      schema,
      initialFormData: { shape: {} },
      widgets: { SelectWidget: DeferredSelect },
    });
    const select = node.querySelector<HTMLSelectElement>('#root_shape__anyof_select')!;

    await user.selectOptions(select, '1');

    // The deferred report has landed once the form reports it, and the option's field is only committed by the render
    // that settles the choice, so a choice that was put back would leave this waiting
    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith(expect.anything(), 'root_shape__anyof_select'));
    await waitFor(() => expect(node.querySelector('#root_shape_b')).toBeInTheDocument());
    expect(select.value).toBe('1');
  });

  it('switches options under StrictMode as it does without it', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        shape: {
          anyOf: [
            { title: 'A', type: 'object', properties: { a: { type: 'string', default: 'a' } } },
            { title: 'B', type: 'object', properties: { b: { type: 'string', default: 'b' } } },
          ],
        },
      },
    };
    const onChange = vi.fn();
    const { container } = render(
      <StrictMode>
        <Form schema={schema} validator={validator} initialFormData={{ shape: { a: 'a' } }} onChange={onChange} />
      </StrictMode>,
    );
    const select = container.querySelector<HTMLSelectElement>('#root_shape__anyof_select')!;

    await user.selectOptions(select, '1');

    expect(select.value).toBe('1');
    expect(container.querySelector('#root_shape_b')).toBeInTheDocument();
    expect(onChange.mock.lastCall?.[0].formData).toEqual({ shape: { b: 'b' } });
  });

  describe('rendered without a SchemaField above it', () => {
    // `B` requires `b`, so data without it does not fit that option, while `A` fits any object
    const options: RJSFSchema[] = [
      { title: 'A', type: 'object', properties: { a: { type: 'string' } } },
      { title: 'B', type: 'object', properties: { b: { type: 'string' } }, required: ['b'] },
    ];
    const schema: RJSFSchema = { anyOf: options };
    const fieldPath = toFieldPath('');
    interface Ab {
      a?: string;
      b?: string;
    }

    /** An `AnyOfField` whose parent answers an option switch with `answer` in place of the data the switch sent, or by
     * keeping the data it had when there is none, and that moves the field to another id in the same render when
     * `moves` is set
     */
    function SwitchedField({ answer, moves }: { answer?: Ab; moves: boolean }) {
      const [field, setField] = useState<{ id: string; formData: Ab }>({ id: 'root_0', formData: { a: 'x' } });
      return (
        <AnyOfField
          name=''
          fieldPath={fieldPath}
          id={field.id}
          formData={field.formData}
          schema={schema}
          options={options}
          registry={getTestRegistry(schema)}
          onBlur={noop}
          onFocus={noop}
          onChange={() => setField({ id: moves ? 'root_1' : field.id, formData: answer ?? field.formData })}
        />
      );
    }

    it.each([
      { moves: false, title: 'under the same id' },
      { moves: true, title: 'moved to another id in the same render' },
    ])('puts a declined switch back on the option the data fits, $title', async ({ moves }) => {
      const { container } = render(<SwitchedField moves={moves} />);

      await user.selectOptions(elementOf(container, 'select'), 'B');

      expect(container.querySelector('select')).toHaveValue('0');
      expect(container.querySelector('select')).toHaveAttribute('id', `root_${moves ? 1 : 0}__anyof_select`);
    });

    it.each([
      { moves: false, title: 'under the same id' },
      { moves: true, title: 'moved to another id in the same render' },
    ])(
      'keeps a switch the parent answered with new data, though that data fits the option that was left, $title',
      async ({ moves }) => {
        const { container } = render(<SwitchedField answer={{ b: 'y' }} moves={moves} />);

        await user.selectOptions(elementOf(container, 'select'), 'B');

        expect(container.querySelector('select')).toHaveValue('1');
        expect(container.querySelector('select')).toHaveAttribute('id', `root_${moves ? 1 : 0}__anyof_select`);
      },
    );

    it.each([
      { moves: false, title: 'under the same id' },
      { moves: true, title: 'moved to another id in the same render' },
    ])('puts a switch the parent rewrote to data only the option left fits back on it, $title', async ({ moves }) => {
      const { container } = render(<SwitchedField answer={{ a: 'y' }} moves={moves} />);

      await user.selectOptions(elementOf(container, 'select'), 'B');

      expect(container.querySelector('select')).toHaveValue('0');
      expect(container.querySelector('select')).toHaveAttribute('id', `root_${moves ? 1 : 0}__anyof_select`);
    });

    it('retrieves none of the options it is handed', () => {
      const registry = getTestRegistry(schema, { SchemaField: () => null });
      const retrieveSchema = vi.spyOn(registry.schemaUtils, 'retrieveSchema');
      const field = (formData: unknown) => (
        <AnyOfField
          name=''
          fieldPath={fieldPath}
          id='root'
          formData={formData}
          schema={schema}
          options={options}
          registry={registry}
          onBlur={noop}
          onChange={noop}
          onFocus={noop}
        />
      );
      const { container, rerender } = render(field({ a: 'x' }));

      rerender(field({ b: 'y' }));

      // The selector following the data shows the field rendered and re-matched its option to it
      expect(container.querySelector('select')).toHaveValue('1');
      expect(retrieveSchema).not.toHaveBeenCalled();
    });
  });

  it('should not change the selected option when entering values', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      anyOf: [
        {
          title: 'First method of identification',
          properties: {
            firstName: {
              type: 'string',
            },
            lastName: {
              type: 'string',
            },
          },
        },
        {
          title: 'Second method of identification',
          properties: {
            idCode: {
              type: 'string',
            },
          },
        },
      ],
    };

    const { node } = createFormComponent({
      schema,
    });

    const $select = node.querySelector('select');

    expect($select).toHaveValue('0');

    await user.selectOptions($select!, $select!.options[1].value);

    expect($select).toHaveValue('1');

    const idCodeInput = node.querySelector('input#root_idCode')!;
    await user.clear(idCodeInput);
    await user.type(idCodeInput, 'Lorem ipsum dolor sit amet');

    expect($select).toHaveValue('1');
  });

  it('should not change the selected option when entering values and the subschema uses `anyOf`', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      anyOf: [
        {
          title: 'First method of identification',
          properties: {
            firstName: {
              type: 'string',
            },
            lastName: {
              type: 'string',
            },
          },
        },
        {
          title: 'Second method of identification',
          properties: {
            idCode: {
              type: 'string',
            },
          },
          anyOf: [
            {
              properties: {
                foo: {
                  type: 'string',
                },
              },
            },
            {
              properties: {
                bar: {
                  type: 'string',
                },
              },
            },
          ],
        },
      ],
    };

    const { node } = createFormComponent({
      schema,
    });

    const $select = node.querySelector('select');

    expect($select).toHaveValue('0');

    await user.selectOptions($select!, $select!.options[1].value);

    expect($select).toHaveValue('1');

    const idCodeInput = node.querySelector('input#root_idCode')!;
    await user.clear(idCodeInput);
    await user.type(idCodeInput, 'Lorem ipsum dolor sit amet');

    expect($select).toHaveValue('1');
  });

  it('should not change the selected option when entering values and the subschema uses `allOf`', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      anyOf: [
        {
          title: 'First method of identification',
          properties: {
            firstName: {
              type: 'string',
            },
            lastName: {
              type: 'string',
            },
          },
        },
        {
          title: 'Second method of identification',
          properties: {
            idCode: {
              type: 'string',
            },
          },
          allOf: [
            {
              properties: {
                foo: {
                  type: 'string',
                },
              },
            },
            {
              properties: {
                bar: {
                  type: 'string',
                },
              },
            },
          ],
        },
      ],
    };

    const { node } = createFormComponent({
      schema,
    });

    const $select = node.querySelector('select');

    expect($select).toHaveValue('0');

    await user.selectOptions($select!, $select!.options[1].value);

    expect($select).toHaveValue('1');

    const idCodeInput = node.querySelector('input#root_idCode')!;
    await user.clear(idCodeInput);
    await user.type(idCodeInput, 'Lorem ipsum dolor sit amet');

    expect($select).toHaveValue('1');
  });

  it('should not mutate a schema that contains nested anyOf and allOf', () => {
    const schema: RJSFSchema = {
      type: 'object',
      anyOf: [
        {
          properties: {
            foo: { type: 'string' },
          },
          allOf: [
            {
              properties: {
                baz: { type: 'string' },
              },
            },
          ],
          anyOf: [
            {
              properties: {
                buzz: { type: 'string' },
              },
            },
          ],
        },
      ],
    };

    createFormComponent({
      schema,
    });

    expect(schema).toEqual({
      type: 'object',
      anyOf: [
        {
          properties: {
            foo: { type: 'string' },
          },
          allOf: [
            {
              properties: {
                baz: { type: 'string' },
              },
            },
          ],
          anyOf: [
            {
              properties: {
                buzz: { type: 'string' },
              },
            },
          ],
        },
      ],
    });
  });

  it('should use title from refs schema before using fallback generated value as title', () => {
    const schema: RJSFSchema = {
      definitions: {
        address: {
          title: 'Address',
          type: 'object',
          properties: {
            street: {
              title: 'Street',
              type: 'string',
            },
          },
        },
        person: {
          title: 'Person',
          type: 'object',
          properties: {
            name: {
              title: 'Name',
              type: 'string',
            },
          },
        },
        nested: {
          $ref: '#/definitions/person',
        },
      },
      anyOf: [
        {
          $ref: '#/definitions/address',
        },
        {
          $ref: '#/definitions/nested',
        },
      ],
    };

    const { node } = createFormComponent({
      schema,
    });

    const options = node.querySelectorAll('option');
    expect(options[0].firstChild?.nodeValue).toEqual('Address');
    expect(options[1].firstChild?.nodeValue).toEqual('Person');
  });

  it('should collect schema from $ref even when ref is within properties', () => {
    const schema: RJSFSchema = {
      properties: {
        address: {
          title: 'Address',
          type: 'object',
          properties: {
            street: {
              title: 'Street',
              type: 'string',
            },
          },
        },
        person: {
          title: 'Person',
          type: 'object',
          properties: {
            name: {
              title: 'Name',
              type: 'string',
            },
          },
        },
        nested: {
          $ref: '#/properties/person',
        },
      },
      anyOf: [
        {
          $ref: '#/properties/address',
        },
        {
          $ref: '#/properties/nested',
        },
      ],
    };

    const { node } = createFormComponent({
      schema,
    });

    const options = node.querySelectorAll('option');
    expect(options[0].firstChild?.nodeValue).toEqual('Address');
    expect(options[1].firstChild?.nodeValue).toEqual('Person');
  });

  it('should select anyOf in additionalProperties with anyOf', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        testProperty: {
          description: 'Any key name, fixed set of possible values',
          type: 'object',
          minProperties: 1,
          additionalProperties: {
            anyOf: [
              {
                title: 'my choice 1',
                type: 'object',
                properties: {
                  prop1: {
                    description: 'prop1 description',
                    type: 'string',
                  },
                },
                required: ['prop1'],
                additionalProperties: false,
              },
              {
                title: 'my choice 2',
                type: 'object',
                properties: {
                  prop2: {
                    description: 'prop2 description',
                    type: 'string',
                  },
                },
                required: ['prop2'],
                additionalProperties: false,
              },
            ],
          },
        },
      },
      required: ['testProperty'],
    };

    const { node, onChange } = createFormComponent({
      schema,
      initialFormData: { testProperty: { newKey: { prop2: 'foo' } } },
    });

    const $select: HTMLSelectElement | null = node.querySelector('select#root_testProperty_newKey__anyof_select');

    expect($select).toHaveValue('1');

    await user.selectOptions($select!, $select!.options[0].value);

    expect($select).toHaveValue('0');

    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        formData: {
          testProperty: { newKey: { prop1: undefined, prop2: undefined } },
        },
      }),
      'root_testProperty_newKey__anyof_select',
    );
  });

  describe('Arrays', () => {
    it('should correctly render form inputs for anyOf inside array items', async () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: {
          items: {
            type: 'array',
            items: {
              type: 'object',
              anyOf: [
                {
                  properties: {
                    foo: {
                      type: 'string',
                    },
                  },
                },
                {
                  properties: {
                    bar: {
                      type: 'string',
                    },
                  },
                },
              ],
            },
          },
        },
      };

      const { node } = createFormComponent({
        schema,
      });

      expect(node.querySelector('.rjsf-array-item-add')).not.toBeNull();

      await user.click(node.querySelector('.rjsf-array-item-add')!);

      expect(node.querySelectorAll('select')).toHaveLength(1);

      expect(node.querySelectorAll('input#root_items_0_foo')).toHaveLength(1);
    });

    it('should not change the selected option when switching order of items for anyOf inside array items', async () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: {
          items: {
            type: 'array',
            items: {
              type: 'object',
              anyOf: [
                {
                  properties: {
                    foo: {
                      type: 'string',
                    },
                  },
                },
                {
                  properties: {
                    bar: {
                      type: 'string',
                    },
                  },
                },
              ],
            },
          },
        },
      };

      const { node } = createFormComponent({
        schema,
        initialFormData: {
          items: [
            {},
            {
              bar: 'defaultbar',
            },
          ],
        },
      });

      let selects = node.querySelectorAll('select');
      expect(selects[0]).toHaveValue('0');
      expect(selects[1]).toHaveValue('1');

      const moveUpBtns = node.querySelectorAll('.rjsf-array-item-move-up');

      await user.click(moveUpBtns[1]);

      selects = node.querySelectorAll('select');
      expect(selects[0]).toHaveValue('1');
      expect(selects[1]).toHaveValue('0');
    });

    it('should correctly update inputs for anyOf inside array items after being moved down', async () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: {
          items: {
            type: 'array',
            items: {
              type: 'object',
              anyOf: [
                {
                  properties: {
                    foo: {
                      type: 'string',
                    },
                  },
                },
                {
                  properties: {
                    bar: {
                      type: 'string',
                    },
                  },
                },
              ],
            },
          },
        },
      };

      const { node } = createFormComponent({
        schema,
        initialFormData: {
          items: [{}, {}],
        },
      });

      const moveDownBtns = node.querySelectorAll('.rjsf-array-item-move-down');
      await user.click(moveDownBtns[0]);

      const strInputs = node.querySelectorAll('fieldset .rjsf-field-string input[type=text]');

      await user.clear(strInputs[1]);
      await user.type(strInputs[1], 'bar');
      expect(strInputs[1]).toHaveValue('bar');
    });
    it('should correctly render mixed types for anyOf inside array items', async () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: {
          items: {
            type: 'array',
            items: {
              anyOf: [
                {
                  type: 'string',
                },
                {
                  type: 'object',
                  properties: {
                    foo: {
                      type: 'integer',
                    },
                    bar: {
                      type: 'string',
                    },
                  },
                },
              ],
            },
          },
        },
      };

      const { node } = createFormComponent({
        schema,
      });

      expect(node.querySelector('.rjsf-array-item-add')).not.toBeNull();

      await user.click(node.querySelector('.rjsf-array-item-add')!);

      const $select = node.querySelector('select');
      expect($select).not.toBeNull();
      await user.selectOptions($select!, $select!.options[1].value);

      expect(node.querySelectorAll('input#root_items_0_foo')).toHaveLength(1);
      expect(node.querySelectorAll('input#root_items_0_bar')).toHaveLength(1);
    });
  });

  describe('definitions', () => {
    it('should correctly set the label of the options', () => {
      const schema: RJSFSchema = {
        type: 'object',
        anyOf: [
          {
            title: 'Foo',
            properties: {
              foo: { type: 'string' },
            },
          },
          {
            properties: {
              bar: { type: 'string' },
            },
          },
          {
            $ref: '#/definitions/baz',
          },
        ],
        definitions: {
          baz: {
            title: 'Baz',
            properties: {
              baz: { type: 'string' },
            },
          },
        },
      };

      const { node } = createFormComponent({
        schema,
      });

      const $select = node.querySelector('select');

      expect($select?.options[0].text).toEqual('Foo');
      expect($select?.options[1].text).toEqual('Option 2');
      expect($select?.options[2].text).toEqual('Baz');
    });

    it('should correctly set the label of the options, with schema title prefix', () => {
      const schema: RJSFSchema = {
        type: 'object',
        title: 'Root Title',
        anyOf: [
          {
            title: 'Foo',
            properties: {
              foo: { type: 'string' },
            },
          },
          {
            properties: {
              bar: { type: 'string' },
            },
          },
          {
            $ref: '#/definitions/baz',
          },
        ],
        definitions: {
          baz: {
            title: 'Baz',
            properties: {
              baz: { type: 'string' },
            },
          },
        },
      };

      const { node } = createFormComponent({
        schema,
      });

      const $select = node.querySelector('select');

      expect($select?.options[0].text).toEqual('Foo');
      expect($select?.options[1].text).toEqual('Root Title option 2');
      expect($select?.options[2].text).toEqual('Baz');
    });

    it('should correctly set the label of the options, with uiSchema title prefix', () => {
      const schema: RJSFSchema = {
        type: 'object',
        anyOf: [
          {
            title: 'Foo',
            properties: {
              foo: { type: 'string' },
            },
          },
          {
            properties: {
              bar: { type: 'string' },
            },
          },
          {
            $ref: '#/definitions/baz',
          },
        ],
        definitions: {
          baz: {
            title: 'Baz',
            properties: {
              baz: { type: 'string' },
            },
          },
        },
      };

      const { node } = createFormComponent({
        schema,
        uiSchema: { 'ui:title': 'My Title' },
      });

      const $select = node.querySelector('select');

      expect($select?.options[0].text).toEqual('Foo');
      expect($select?.options[1].text).toEqual('My Title option 2');
      expect($select?.options[2].text).toEqual('Baz');
    });

    it('should correctly set the label of the options, with uiSchema-based titles, for each anyOf option', () => {
      const schema: RJSFSchema = {
        type: 'object',
        anyOf: [
          {
            title: 'Foo',
            properties: {
              foo: { type: 'string' },
            },
          },
          {
            properties: {
              bar: { type: 'string' },
            },
          },
          {
            $ref: '#/definitions/baz',
          },
        ],
        definitions: {
          baz: {
            title: 'Baz',
            properties: {
              baz: { type: 'string' },
            },
          },
        },
      };

      const { node } = createFormComponent({
        schema,
        uiSchema: {
          anyOf: [
            {
              'ui:title': 'Custom foo',
            },
            {
              'ui:title': 'Custom bar',
            },
            {
              'ui:title': 'Custom baz',
            },
          ],
        },
      });
      const $select = node.querySelector('select');

      expect($select?.options[0].text).toEqual('Custom foo');
      expect($select?.options[1].text).toEqual('Custom bar');
      expect($select?.options[2].text).toEqual('Custom baz');

      // Also verify the uiSchema was passed down to the underlying widget by confirming the lable (in the legend)
      // matches the selected option's title
      expect($select).toHaveValue('0');
      const inputLabel = node.querySelector('legend #root__title');
      expect(inputLabel?.innerHTML).toEqual($select?.options[0].text);
    });

    it('should warn when the anyOf in the uiSchema is not an array, and pass the base uiSchema down', () => {
      const consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(noop);
      const schema: RJSFSchema = {
        type: 'object',
        anyOf: [
          {
            title: 'Foo',
            properties: {
              foo: { type: 'string' },
            },
          },
          {
            properties: {
              bar: { type: 'string' },
            },
          },
          {
            $ref: '#/definitions/baz',
          },
        ],
        definitions: {
          baz: {
            title: 'Baz',
            properties: {
              baz: { type: 'string' },
            },
          },
        },
      };

      const { node } = createFormComponent({
        schema,
        uiSchema: {
          'ui:title': 'My Title',
          // @ts-expect-error: TS2353, deliberately not an array, to exercise the runtime warning below
          anyOf: { 'ui:title': 'UiSchema title' },
        },
      });

      expect(consoleWarnSpy).toHaveBeenCalledWith('uiSchema.anyOf is not an array for "root"');
      consoleWarnSpy.mockRestore();

      const $select = node.querySelector('select');

      // The base uiSchema's title labels the field, through its template, and the selected option keeps its own heading,
      // which says something else
      expect($select).toHaveValue('0');
      expect(node.querySelector('#root__label')?.closest('label')).toHaveTextContent('My Title');
      expect(node.querySelector('legend #root__title')).toHaveTextContent('Foo');
    });

    it('should correctly infer the selected option based on value', () => {
      const schema: RJSFSchema = {
        $ref: '#/definitions/any',
        definitions: {
          chain: {
            type: 'object',
            title: 'Chain',
            properties: {
              id: {
                enum: ['chain'],
              },
              components: {
                type: 'array',
                items: { $ref: '#/definitions/any' },
              },
            },
          },

          map: {
            type: 'object',
            title: 'Map',
            properties: {
              id: { enum: ['map'] },
              fn: { $ref: '#/definitions/any' },
            },
          },

          to_absolute: {
            type: 'object',
            title: 'To Absolute',
            properties: {
              id: { enum: ['to_absolute'] },
              base_url: { type: 'string' },
            },
          },

          transform: {
            type: 'object',
            title: 'Transform',
            properties: {
              id: { enum: ['transform'] },
              property_key: { type: 'string' },
              transformer: { $ref: '#/definitions/any' },
            },
          },
          any: {
            anyOf: [
              { $ref: '#/definitions/chain' },
              { $ref: '#/definitions/map' },
              { $ref: '#/definitions/to_absolute' },
              { $ref: '#/definitions/transform' },
            ],
          },
        },
      };

      const { node } = createFormComponent({
        schema,
        initialFormData: {
          id: 'chain',
          components: [
            {
              id: 'map',
              fn: {
                id: 'transform',
                property_key: 'uri',
                transformer: {
                  id: 'to_absolute',
                  base_url: 'http://localhost',
                },
              },
            },
          ],
        },
      });

      const rootId = node.querySelector<HTMLSelectElement>('select#root_id');
      expect(getSelectedOptionValue(rootId!)).toEqual('chain');
      const componentId = node.querySelector<HTMLSelectElement>('select#root_components_0_id');
      expect(getSelectedOptionValue(componentId!)).toEqual('map');

      const fnId = node.querySelector<HTMLSelectElement>('select#root_components_0_fn_id');
      expect(getSelectedOptionValue(fnId!)).toEqual('transform');

      const transformerId = node.querySelector<HTMLSelectElement>('select#root_components_0_fn_transformer_id');
      expect(getSelectedOptionValue(transformerId!)).toEqual('to_absolute');
    });

    // The inner field is the outer field's option with no entry of its own, so it renders with the outer field's
    // uiSchema, and its own options are the ones read at the index the outer list's `Bar` entry sits at
    const shown: RJSFSchema = {
      type: 'object',
      properties: { x: { type: 'string' }, z: { type: 'string' }, w: { type: 'string' } },
    };
    const other: RJSFSchema = { type: 'object', properties: { y: { type: 'string' } } };
    const bar: UiSchema = { 'ui:title': 'BarTitle', z: { 'ui:initialValue': 'leak' }, w: { 'ui:required': true } };
    it.each<[string, RJSFSchema[], UiSchema]>([
      [
        "a ui:definitions entry merged for the field's next option",
        [{ anyOf: [other, shown] }, { $ref: '#/$defs/Bar' }],
        { 'ui:definitions': { '#/$defs/Bar': bar } },
      ],
      [
        "the field's own list, too short to reach the option",
        [{ $ref: '#/$defs/Bar' }, { anyOf: [shown, other] }],
        { anyOf: [bar] },
      ],
    ])(
      "doesn't hand the options of an option with no entry the field's own entries, from %s",
      (_label, anyOf, uiSchema) => {
        const { node } = createFormComponent({
          schema: { $defs: { Bar: { type: 'number' } }, anyOf },
          uiSchema,
          initialFormData: { x: 'a' },
        });

        expect(
          [...elementOf(node, '#root__anyof_select2', HTMLSelectElement).options].map((o) => o.textContent),
        ).toEqual(['Option 1', 'Option 2']);
        expect(elementOf(node, '#root_z', HTMLInputElement).value).toBe('');
        expect(elementOf(node, 'label[for="root_w"]').textContent).not.toContain('*');
      },
    );

    it("doesn't fill the options of an option with no entry from the field's own entries, on a switch to it", async () => {
      const { node, onChange } = createFormComponent({
        schema: { $defs: { Bar: { type: 'number' } }, anyOf: [{ $ref: '#/$defs/Bar' }, { anyOf: [shown, other] }] },
        uiSchema: { anyOf: [bar] },
        initialFormData: 1,
      });

      await user.selectOptions(elementOf(node, '#root__anyof_select', HTMLSelectElement), 'Option 2');

      expect(elementOf(node, '#root_z', HTMLInputElement).value).toBe('');
      expect(onChange.mock.lastCall?.[0].formData).toHaveProperty('z', undefined);
    });
  });

  describe('an option offered by an allOf below the root (#5889)', () => {
    const bar: RJSFSchema = { title: 'Bar', type: 'object', properties: { d: { type: 'string', default: 'dfltD' } } };
    const withDefault: RJSFSchema = {
      title: 'Foo',
      type: 'object',
      properties: { c: { type: 'string', default: 'dfltC' } },
    };
    const withoutDefault: RJSFSchema = { title: 'Foo', type: 'object', properties: { c: { type: 'string' } } };
    const fromDefinition: UiSchema = { 'ui:definitions': { '#/$defs/Foo': { c: { 'ui:initialValue': 'dfltC' } } } };
    const schemaWith = (placement: 'property' | 'items', foo: RJSFSchema): RJSFSchema => {
      const field: RJSFSchema = { allOf: [{ anyOf: [{ $ref: '#/$defs/Foo' }, { $ref: '#/$defs/Bar' }] }] };
      const $defs = { Foo: foo, Bar: bar };
      return placement === 'property'
        ? { $defs, type: 'object', properties: { p: field } }
        : { $defs, type: 'array', minItems: 1, items: field };
    };
    // A switch computes the new option's defaults as if it were the root, which `skipDefaults` never skips, while the
    // option shown on mount sits in an `allOf` skipped as a whole
    it.each<
      [string, 'property' | 'items', RJSFSchema, UiSchema | undefined, 'skipDefaults' | 'populateDefaults', string]
    >([
      ['an object property, under skipDefaults', 'property', withDefault, undefined, 'skipDefaults', ''],
      ["an array's items, under skipDefaults", 'items', withDefault, undefined, 'skipDefaults', ''],
      [
        'an object property, its value from a ui:definitions entry, under skipDefaults',
        'property',
        withoutDefault,
        fromDefinition,
        'skipDefaults',
        '',
      ],
      ['an object property, under populateDefaults', 'property', withDefault, undefined, 'populateDefaults', 'dfltC'],
    ])(
      'fills an option inside an allOf in %s on a switch to it, whatever the mount filled',
      async (_label, placement, foo, uiSchema, allOf, mounted) => {
        const id = placement === 'property' ? 'root_p' : 'root_0';
        const { node } = createFormComponent({
          schema: schemaWith(placement, foo),
          uiSchema,
          defaultFormStateBehavior: { allOf },
        });
        const select = elementOf(node, `#${id}__anyof_select`, HTMLSelectElement);

        expect(elementOf(node, `#${id}_c`, HTMLInputElement).value).toBe(mounted);
        await user.selectOptions(select, 'Bar');
        expect(elementOf(node, `#${id}_d`, HTMLInputElement).value).toBe('dfltD');
        await user.selectOptions(select, 'Foo');
        expect(elementOf(node, `#${id}_c`, HTMLInputElement).value).toBe('dfltC');
      },
    );

    it('fills the option of an array item added after mount, under skipDefaults', async () => {
      const { node } = createFormComponent({ schema: schemaWith('items', withDefault) });

      await user.click(elementOf(node, '.rjsf-array-item-add'));

      expect(elementOf(node, '#root_0_c', HTMLInputElement).value).toBe('');
      expect(elementOf(node, '#root_1_c', HTMLInputElement).value).toBe('dfltC');
    });
  });
  describe('hideError works with anyOf', () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        userId: {
          anyOf: [
            {
              type: 'number',
            },
            {
              type: 'string',
            },
          ],
        },
      },
    };
    function customValidate(_: unknown, errors: FormValidation<{ userId?: number | string }>) {
      errors.userId?.addError('test');
      return errors;
    }

    it('should show error on options with different types', async () => {
      const { node } = createFormComponent({
        schema,
        customValidate,
      });

      const userIdInput = node.querySelector('input#root_userId')!;
      await user.clear(userIdInput);
      await user.type(userIdInput, '12345');
      await submitForm(node, user);

      let inputs = node.querySelectorAll('.rjsf-field.rjsf-field-error input[inputmode=decimal]');
      expect(inputs[0]).toHaveAttribute('id', 'root_userId');

      const $select = node.querySelector('select');

      await user.selectOptions($select!, $select!.options[1].value);

      const userIdInput2 = node.querySelector('input#root_userId')!;
      await user.clear(userIdInput2);
      await user.type(userIdInput2, 'Lorem ipsum dolor sit amet');
      await submitForm(node, user);

      inputs = node.querySelectorAll('.rjsf-field.rjsf-field-error input[type=text]');
      expect(inputs[0]).toHaveAttribute('id', 'root_userId');
    });

    it('should NOT show error on options with different types when hideError: true', async () => {
      const { node } = createFormComponent({
        schema,
        uiSchema: {
          'ui:hideError': true,
        },
        customValidate,
      });

      const userIdInput = node.querySelector('input#root_userId')!;
      await user.clear(userIdInput);
      await user.type(userIdInput, '12345');

      await submitForm(node, user);

      let inputs = node.querySelectorAll('.rjsf-field.rjsf-field-error input[inputmode=decimal]');
      expect(inputs).toHaveLength(0);

      const $select = node.querySelector('select');

      await user.selectOptions($select!, $select!.options[1].value);

      const userIdInput2 = node.querySelector('input#root_userId')!;
      await user.clear(userIdInput2);
      await user.type(userIdInput2, 'Lorem ipsum dolor sit amet');
      await submitForm(node, user);

      inputs = node.querySelectorAll('.rjsf-field.rjsf-field-error input[type=text]');
      expect(inputs).toHaveLength(0);
    });
  });
  describe('OpenAPI discriminator support', () => {
    const schema: RJSFSchema = {
      type: 'object',
      definitions: {
        Foo: {
          title: 'Foo',
          type: 'object',
          properties: {
            code: { title: 'Code', default: 'foo_coding', enum: ['foo_coding'], type: 'string' },
          },
        },
        Bar: {
          title: 'Bar',
          type: 'object',
          properties: {
            code: { title: 'Code', default: 'bar_coding', enum: ['bar_coding'], type: 'string' },
          },
        },
        Baz: {
          title: 'Baz',
          type: 'object',
          properties: {
            code: { title: 'Code', default: 'baz_coding', enum: ['baz_coding'], type: 'string' },
          },
        },
      },
      discriminator: {
        propertyName: 'code',
        mapping: {
          foo_coding: '#/definitions/Foo',
          bar_coding: '#/definitions/Bar',
          baz_coding: '#/definitions/Baz',
        },
      },
      anyOf: [{ $ref: '#/definitions/Foo' }, { $ref: '#/definitions/Bar' }, { $ref: '#/definitions/Baz' }],
    };
    it('Selects the first node by default when there is no formData', () => {
      const { node } = createFormComponent({
        schema,
      });
      const select = node.querySelector('select#root__anyof_select');
      expect(select).toHaveValue('0');
    });
    it('Selects the 3rd node by default when there is formData that points to it', () => {
      const { node } = createFormComponent({
        schema,
        initialFormData: { code: 'baz_coding' },
      });
      const select = node.querySelector('select#root__anyof_select');
      expect(select).toHaveValue('2');
    });
    it('switches to the option picked in the selector', async () => {
      const { node, getFormData } = createFormComponent({ schema });
      const select = elementOf(node, 'select#root__anyof_select');

      await user.selectOptions(select, 'Bar');

      expect(getFormData()).toEqual({ code: 'bar_coding' });
      expect(select).toHaveValue('1');

      await user.selectOptions(select, 'Foo');

      expect(getFormData()).toEqual({ code: 'foo_coding' });
      expect(select).toHaveValue('0');
    });
    it('switches between options that pin the discriminator with a const, dropping the key only the old one declares', async () => {
      const optionFor = (code: string, own: string): RJSFSchema => ({
        title: code,
        type: 'object',
        properties: { code: { type: 'string', const: code }, [own]: { type: 'string' } },
      });
      const { node, getFormData } = createFormComponent({
        schema: {
          type: 'object',
          properties: {
            thing: {
              discriminator: { propertyName: 'code' },
              anyOf: [optionFor('foo', 'onlyFoo'), optionFor('bar', 'onlyBar')],
            },
          },
        },
        initialFormData: { thing: { code: 'foo', onlyFoo: 'x' } },
      });
      const select = elementOf(node, 'select#root_thing__anyof_select');

      await user.selectOptions(select, 'bar');

      expect(getFormData()).toEqual({ thing: { code: 'bar' } });
      expect(select).toHaveValue('1');
      expect(node.querySelector('#root_thing_onlyBar')).toBeInTheDocument();
      expect(node.querySelector('#root_thing_onlyFoo')).not.toBeInTheDocument();
    });
    it.each<{
      name: string;
      at?: string;
      initialFormData?: GenericObjectType;
      defaultFormStateBehavior?: DefaultFormStateBehavior;
    }>(
      [undefined, 'thing'].flatMap((at) => {
        const under = (data: GenericObjectType) => (at ? { [at]: data } : data);
        const where = at ? ` under ${at}` : '';
        return [
          { name: `seeded${where}`, at, initialFormData: under({ code: 'foo', a: 'x' }) },
          { name: `unseeded${where}`, at },
          {
            name: `under useDefaultIfFormDataUndefined${where}`,
            at,
            initialFormData: under({ code: 'foo', a: 'x' }),
            defaultFormStateBehavior: { mergeDefaultsIntoFormData: 'useDefaultIfFormDataUndefined' },
          },
        ];
      }),
    )(
      'switches ($name) to an option that writes no discriminator value, past a default the field declares for it',
      async ({ at, initialFormData, defaultFormStateBehavior }) => {
        const field: RJSFSchema = {
          type: 'object',
          properties: { code: { type: 'string', default: 'foo' } },
          discriminator: { propertyName: 'code' },
          anyOf: [
            { title: 'foo', properties: { code: { type: 'string', const: 'foo' }, a: { type: 'string' } } },
            { title: 'other', properties: { b: { type: 'string' } } },
          ],
        };
        const under = (data: GenericObjectType) => (at ? { [at]: data } : data);
        const id = at ? `root_${at}` : 'root';
        const { node, getFormData } = createFormComponent({
          schema: at ? { type: 'object', properties: { [at]: field } } : field,
          initialFormData,
          defaultFormStateBehavior,
        });
        const select = elementOf(node, `select#${id}__anyof_select`);

        await user.selectOptions(select, 'other');

        expect(getFormData()).toEqual(under({}));
        expect(select).toHaveValue('1');

        await user.type(elementOf(node, `#${id}_b`), 'y');

        expect(getFormData()).toEqual(under({ b: 'y' }));
        expect(select).toHaveValue('1');

        await user.selectOptions(select, 'foo');

        expect(getFormData()).toEqual(under({ code: 'foo' }));
        expect(select).toHaveValue('0');
      },
    );
    // An object `default` fills a field only while it holds no data, so once the switch leaves an object it fills nothing
    it.each<{ name: string; at?: string }>([{ name: 'the field' }, { name: 'an ancestor', at: 'thing' }])(
      'switches to an option that writes no discriminator value where $name fills it from an object default',
      async ({ at }) => {
        const field: RJSFSchema = {
          type: 'object',
          discriminator: { propertyName: 'code' },
          anyOf: [
            { title: 'foo', properties: { code: { type: 'string', const: 'foo' }, a: { type: 'string' } } },
            { title: 'other', properties: { b: { type: 'string' } } },
          ],
        };
        const under = (data: GenericObjectType) => (at ? { [at]: data } : data);
        const id = at ? `root_${at}` : 'root';
        const { node, getFormData } = createFormComponent({
          schema: at
            ? { type: 'object', default: { [at]: { code: 'foo' } }, properties: { [at]: field } }
            : { ...field, default: { code: 'foo' } },
        });
        const select = elementOf(node, `select#${id}__anyof_select`);
        expect(getFormData()).toEqual(under({ code: 'foo' }));

        await user.selectOptions(select, 'other');

        expect(getFormData()).toEqual(under({}));
        expect(select).toHaveValue('1');

        await user.type(elementOf(node, `#${id}_b`), 'y');

        expect(getFormData()).toEqual(under({ b: 'y' }));
        expect(select).toHaveValue('1');
      },
    );
    it('warns when discriminator.propertyName is not a string', () => {
      const consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(noop);
      const badSchema: RJSFSchema = {
        ...schema,
        // @ts-expect-error: TS2322, a `propertyName` that isn't a string is what this case checks
        discriminator: { propertyName: 5 },
      };
      const { node } = createFormComponent({
        schema: badSchema,
      });
      const select = node.querySelector('select#root__anyof_select');
      expect(select).toHaveValue('0');
      expect(consoleWarnSpy).toHaveBeenCalledWith('Expecting discriminator to be a string, got "number" instead');
      consoleWarnSpy.mockRestore();
    });
  });

  describe('Custom Field without ui:fieldReplacesAnyOrOneOf', () => {
    const schema: RJSFSchema = {
      anyOf: [
        {
          type: 'number',
        },
        {
          type: 'string',
        },
      ],
    };
    const uiSchema = {
      'ui:field': () => <div className='custom-field'>Custom field</div>,
    };
    it('should be rendered once, beside the selected option, which renders its own field (#5358)', () => {
      const { node } = createFormComponent({ schema, uiSchema });
      const fields = node.querySelectorAll('.custom-field');
      expect(fields).toHaveLength(1);
      expect(node.querySelectorAll('.rjsf-field-number input#root')).toHaveLength(1);
    });
    it('should render <select>', () => {
      const { node } = createFormComponent({ schema, uiSchema });
      const selects = node.querySelectorAll('select');
      expect(selects).toHaveLength(1);
    });
    it("should render the field's description once where its declaration leaves it to a template that renders every description it is handed", () => {
      const FieldTemplate = ({ id, rawDescription, children }: FieldTemplateProps) => (
        <div>
          {rawDescription && <div id={descriptionId(id)}>{rawDescription}</div>}
          {children}
        </div>
      );
      const { node } = createFormComponent({
        schema: {
          type: 'string',
          description: 'DESCRIPTION',
          anyOf: [
            { title: 'A', minLength: 1 },
            { title: 'B', maxLength: 3 },
          ],
        },
        uiSchema: { 'ui:field': 'Custom' },
        fields: { Custom: uiSchema['ui:field'] },
        presentation: { fields: { Custom: { description: 'template' } } },
        templates: { FieldTemplate },
      });

      // The selected option renders at the same id, so its template rendering the description as well as the one of
      // the field holding the options would repeat the DOM id that `aria-describedby` points at
      expect(screen.getAllByText('DESCRIPTION')).toHaveLength(1);
      expect(node.querySelectorAll('[id="root__description"]')).toHaveLength(1);
    });
    it('should render a named field once for a union nested in an option with its own uiSchema', () => {
      const { node } = createFormComponent({
        schema: { anyOf: [{ anyOf: [{ type: 'number' }, { type: 'string' }] }, { type: 'boolean' }] },
        uiSchema: { 'ui:field': uiSchema['ui:field'], anyOf: [{ anyOf: [{}, {}] }, {}] },
      });
      expect(node.querySelectorAll('.custom-field')).toHaveLength(1);
      expect(node.querySelector('input#root')).toBeInTheDocument();
    });
  });

  describe('the selected option rendered for the same id as its field', () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        region: { anyOf: [{ title: 'None', type: 'null' }, { $ref: '#/$defs/europe' }] },
      },
      $defs: {
        europe: {
          title: 'Europe',
          description: 'A country in Europe',
          anyOf: [
            { const: 'FR', title: 'France' },
            { const: 'DE', title: 'Germany' },
          ],
        },
      },
    };

    it('labels the control once, and describes the option under the id its control is described by', () => {
      const { node } = createFormComponent({ schema, initialFormData: { region: 'DE' } });

      expect(node.querySelectorAll('label[for="root_region"]')).toHaveLength(1);
      // The field's label names the option's control and, through `aria-labelledby`, the option selector
      expect(screen.getAllByLabelText('region')).toEqual([
        node.querySelector('select#root_region__anyof_select'),
        node.querySelector('select#root_region'),
      ]);
      expect(screen.getAllByText('A country in Europe')).toHaveLength(1);
      expect(node.querySelector('#root_region__description')).toHaveTextContent('A country in Europe');
    });
  });

  describe('Custom Field with ui:fieldReplacesAnyOrOneOf', () => {
    const schema: RJSFSchema = {
      anyOf: [
        {
          type: 'number',
        },
        {
          type: 'string',
        },
      ],
    };
    const uiSchema = {
      'ui:field': () => <div className='custom-field'>Custom field</div>,
      'ui:fieldReplacesAnyOrOneOf': true,
    };
    it('should be rendered once', () => {
      const { node } = createFormComponent({ schema, uiSchema });
      const fields = node.querySelectorAll('.custom-field');
      expect(fields).toHaveLength(1);
    });
    it('should not render <select>', () => {
      const { node } = createFormComponent({ schema, uiSchema });
      const selects = node.querySelectorAll('select');
      expect(selects).toHaveLength(0);
    });
    it('should render the option selector when no field is registered under the name', () => {
      const { node } = createFormComponent({
        schema,
        uiSchema: { 'ui:field': 'MyFeild', 'ui:fieldReplacesAnyOrOneOf': true },
      });

      // The options give way to the field named alongside the directive, and a name no field is registered under names
      // nothing for them to give way to: dropping them would leave the value of an option union with no way in
      expect(node.querySelector('#root__anyof_select')).toBeInTheDocument();
      expect(node.querySelector('#root')).toBeInTheDocument();
    });
  });

  describe('Boolean field value preservation', () => {
    it('should preserve boolean values when switching between anyOf options with shared properties', async () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: {
          items: {
            type: 'array',
            items: {
              type: 'object',
              anyOf: [
                {
                  title: 'Type A',
                  properties: {
                    type: { type: 'string', enum: ['typeA'], default: 'typeA' },
                    showField: { type: 'boolean' },
                  },
                },
                {
                  title: 'Type B',
                  properties: {
                    type: { type: 'string', enum: ['typeB'], default: 'typeB' },
                    showField: { type: 'boolean' },
                  },
                },
              ],
            },
          },
        },
      };

      const { node, onChange } = createFormComponent({
        schema,
        initialFormData: {
          items: [{ type: 'typeA', showField: true }],
        },
        defaultFormStateBehavior: {
          mergeDefaultsIntoFormData: 'useDefaultIfFormDataUndefined',
        },
      });

      // Switch to typeB
      const dropdown = node.querySelector('select[id="root_items_0__anyof_select"]');
      if (dropdown) {
        await user.selectOptions(dropdown, '1');

        // After switching, the boolean value should be preserved, not converted to {}
        expect(onChange).toHaveBeenLastCalledWith(
          expect.objectContaining({ formData: { items: [{ type: 'typeB', showField: true }] } }),
          'root_items_0__anyof_select',
        );
      }
    });

    it('should handle undefined boolean fields correctly when switching anyOf options', async () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: {
          items: {
            type: 'array',
            items: {
              type: 'object',
              anyOf: [
                {
                  title: 'Type A',
                  properties: {
                    type: { type: 'string', enum: ['typeA'], default: 'typeA' },
                    showField: { type: 'boolean' },
                  },
                },
                {
                  title: 'Type B',
                  properties: {
                    type: { type: 'string', enum: ['typeB'], default: 'typeB' },
                    showField: { type: 'boolean' },
                  },
                },
              ],
            },
          },
        },
      };

      const { node, onChange } = createFormComponent({
        schema,
        initialFormData: {
          items: [{ type: 'typeA' }], // No showField defined
        },
        defaultFormStateBehavior: {
          mergeDefaultsIntoFormData: 'useDefaultIfFormDataUndefined',
        },
      });

      // Switch to typeB
      const dropdown = node.querySelector('select[id="root_items_0__anyof_select"]');
      if (dropdown) {
        await user.selectOptions(dropdown, '1');

        expect(onChange).toHaveBeenLastCalledWith(
          expect.objectContaining({ formData: { items: [{ type: 'typeB', showField: undefined }] } }),
          'root_items_0__anyof_select',
        );
      }
    });

    it('should handle boolean field values correctly in direct anyOf schemas', async () => {
      const schema: RJSFSchema = {
        type: 'object',
        anyOf: [
          {
            title: 'Option A',
            properties: {
              type: { type: 'string', enum: ['optionA'], default: 'optionA' },
              enabled: { type: 'boolean' },
            },
          },
          {
            title: 'Option B',
            properties: {
              type: { type: 'string', enum: ['optionB'], default: 'optionB' },
              enabled: { type: 'boolean' },
            },
          },
        ],
      };

      const { node, onChange } = createFormComponent({
        schema,
        initialFormData: { type: 'optionA', enabled: false },
        defaultFormStateBehavior: {
          mergeDefaultsIntoFormData: 'useDefaultIfFormDataUndefined',
        },
      });

      // Switch to optionB
      const dropdown = node.querySelector('select[id="root__anyof_select"]');
      if (dropdown) {
        await user.selectOptions(dropdown, '1');

        expect(onChange).toHaveBeenLastCalledWith(
          expect.objectContaining({ formData: { type: 'optionB', enabled: false } }),
          'root__anyof_select',
        );
      }
    });
  });
  it('$ref objects pointing to objects with oneOf lists do not change (#3833)', async () => {
    const schema: RJSFSchema = {
      title: 'oneOf Example',
      type: 'object',
      properties: {
        status: {
          $ref: '#/definitions/status',
        },
      },
      definitions: {
        status: {
          title: 'Field Status',
          type: 'object',
          anyOf: [
            {
              title: 'Approved',
              type: 'object',
            },
            {
              title: 'Rejected',
              type: 'object',
              properties: {
                reason: {
                  title: 'Rejection Reason',
                  type: 'string',
                },
              },
            },
          ],
        },
      },
    };
    const formData = { status: {} };
    const { node } = createFormComponent({ schema, initialFormData: formData });
    const select = node.querySelector('#root_status__anyof_select');
    await user.selectOptions(select!, '1');

    expect(select).toHaveValue('1');
  });

  describe('constant options without a type (#4666)', () => {
    it('should render a select for an anyOf of consts without a type, including falsy values', async () => {
      const schema: RJSFSchema = {
        anyOf: [{ const: 0 }, { const: 1 }],
      };
      const { node, onChange } = createFormComponent({ schema, initialFormData: 1 });

      const select = node.querySelector<HTMLSelectElement>('select#root');
      expect(select).toBeInTheDocument();
      expect(getSelectedOptionValue(select!)).toEqual('1');

      await user.selectOptions(select!, '0');

      expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ formData: 0 }), 'root');
    });
  });

  describe('primitive type with non-select anyOf', () => {
    const schema: RJSFSchema = {
      type: 'string',
      anyOf: [
        { title: 'Short', maxLength: 10 },
        { title: 'Long', minLength: 11 },
      ],
    };

    it('should not render a spurious XxxOf-prefixed input alongside the anyOf selector', () => {
      // Mirror of the oneOf regression: { type: 'string', anyOf: [...] } must not
      // render an outer StringField input with id="root__XxxOf".
      const { node } = createFormComponent({ schema });

      expect(node.querySelector('input#root__XxxOf')).not.toBeInTheDocument();
    });

    it('should render the option text input with the correct root id', () => {
      const { node } = createFormComponent({ schema });

      expect(node.querySelector('input#root')).toBeInTheDocument();
    });

    it('should produce a plain string formData value when typing into the option input', async () => {
      const { node, onChange } = createFormComponent({ schema });

      const input = node.querySelector<HTMLInputElement>('input#root');
      expect(input).toBeInTheDocument();

      await user.clear(input!);
      await user.type(input!, 'hello');

      expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ formData: 'hello' }), expect.any(String));
    });

    it('should not render a spurious XxxOf input for type number with non-select anyOf', () => {
      const numberSchema: RJSFSchema = {
        type: 'number',
        anyOf: [
          { title: 'Positive', minimum: 0 },
          { title: 'Negative', maximum: 0 },
        ],
      };
      const { node } = createFormComponent({ schema: numberSchema });

      expect(node.querySelector('input#root__XxxOf')).not.toBeInTheDocument();
      expect(node.querySelector('input#root')).toBeInTheDocument();
    });

    it('should produce a number formData value when typing into a type:number anyOf option input', async () => {
      const numberSchema: RJSFSchema = {
        type: 'number',
        anyOf: [
          { title: 'Positive', minimum: 0 },
          { title: 'Negative', maximum: 0 },
        ],
      };
      const { node, onChange } = createFormComponent({ schema: numberSchema });

      const input = node.querySelector<HTMLInputElement>('input#root');
      expect(input).toBeInTheDocument();

      await user.clear(input!);
      await user.type(input!, '42');

      expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ formData: 42 }), expect.any(String));
    });

    it('should not render a spurious XxxOf input for type array with non-select anyOf', () => {
      const arraySchema: RJSFSchema = {
        type: 'array',
        anyOf: [
          { title: 'Strings', items: { type: 'string' } },
          { title: 'Numbers', items: { type: 'number' } },
        ],
      };
      const { node } = createFormComponent({ schema: arraySchema });

      expect(node.querySelector('[id="root__XxxOf"]')).not.toBeInTheDocument();
    });

    it('should still render common object properties alongside the anyOf selector', () => {
      // Regression guard: ObjectField must NOT be suppressed when type:object has an anyOf,
      // because shared properties defined at the parent level still need to render.
      const objectSchema: RJSFSchema = {
        type: 'object',
        properties: {
          shared: { type: 'string' },
        },
        anyOf: [{ properties: { foo: { type: 'string' } } }, { properties: { bar: { type: 'string' } } }],
      };
      const { node } = createFormComponent({ schema: objectSchema });

      // Common property from ObjectField
      expect(node.querySelector('input#root_shared')).toBeInTheDocument();
      // AnyOf selector
      expect(node.querySelector('select')).toBeInTheDocument();
    });
  });

  it('renders and submits a field whose anyOf key is present but undefined (#5365)', async () => {
    const schema: RJSFSchema = { type: 'object', properties: { val: { type: 'string', anyOf: undefined } } };
    const { node, onSubmit } = createFormComponent({ schema });

    await user.type(elementOf(node, 'input#root_val'), 'abc');
    await submitForm(node, user);

    expectToHaveBeenCalledWithFormData(onSubmit, { val: 'abc' }, true);
  });

  it('scores an ambiguous oneOf whose option has an anyOf key that is present but undefined (#5365)', () => {
    const schema: RJSFSchema = {
      oneOf: [
        { properties: { p: {}, q: { type: 'string' } } },
        { properties: { p: { type: 'string', anyOf: undefined } } },
      ],
    };

    const { node } = createFormComponent({ schema, initialFormData: { p: 'x' } });

    // Both options accept the data, so only scoring `p` against the second picks it over the first
    expect(screen.getByRole('combobox')).toHaveDisplayValue('Option 2');
    expect(elementOf(node, 'input#root_p')).toHaveValue('x');
  });

  it('renders a recursive $ref under a root whose anyOf key is present but undefined (#5365)', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      anyOf: undefined,
      definitions: { node: { type: 'object', properties: { child: { $ref: '#/definitions/node' } } } },
      properties: { root: { $ref: '#/definitions/node' } },
    };

    const { node } = createFormComponent({ schema, uiSchema: { root: { 'ui:title': 'X' } } });

    expect(screen.getByText('X')).toBeInTheDocument();
    await user.click(elementOf(node, '#root_root_child__expand'));
    expect(elementOf(node, '#root_root_child__title')).toHaveTextContent('child');
  });

  it.each(['anyOf', 'oneOf'])('renders a string whose %s is empty as a text input (#5365)', async (key) => {
    const schema: RJSFSchema = { type: 'object', properties: { val: { type: 'string', [key]: [] } } };
    const { node, onChange } = createFormComponent({ schema });

    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    await user.type(elementOf(node, 'input#root_val'), 'abc');

    expectToHaveBeenCalledWithFormData(onChange, { val: 'abc' }, 'root_val');
  });

  const namedFields = [
    ['anyOf', 'AnyOfField'],
    ['oneOf', 'OneOfField'],
  ];

  // `SchemaField` hands the options only to the field it renders them with, so a field named through `ui:field`
  // retrieves its own
  it.each(namedFields)(
    'renders and switches the options of a %s field named through ui:field',
    async (key, fieldName) => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: {
          x: {
            [key]: [
              { type: 'string', title: 'S' },
              { type: 'number', title: 'N' },
            ],
          },
        },
      };
      const { node, onChange } = createFormComponent({
        schema,
        uiSchema: { x: { 'ui:field': fieldName, 'ui:fieldReplacesAnyOrOneOf': true } },
      });

      await user.selectOptions(screen.getByRole('combobox'), 'N');
      await user.type(elementOf(node, 'input#root_x'), '7');

      expect(elementOf(node, 'input#root_x')).toHaveAttribute('inputmode', 'decimal');
      expectToHaveBeenCalledWithFormData(onChange, { x: 7 }, 'root_x');
    },
  );

  it.each(namedFields)('lists the constant options of a %s field named through ui:field', (key, fieldName) => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        x: {
          [key]: [
            { const: 'a', title: 'A' },
            { const: 'b', title: 'B' },
          ],
        },
      },
    };
    createFormComponent({
      schema,
      uiSchema: { x: { 'ui:field': fieldName, 'ui:fieldReplacesAnyOrOneOf': true } },
    });

    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual(['A', 'B']);
  });

  it.each([
    ['no anyOf', {}],
    ['an anyOf that is present but undefined', { anyOf: undefined }],
    ['an empty anyOf', { anyOf: [] }],
  ])("clears a field with %s, under 'useDefaultIfFormDataUndefined' (#5365)", async (_, options) => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: { val: { type: 'string', default: 'v', ...options } },
    };
    const { node, onChange } = createFormComponent({
      schema,
      defaultFormStateBehavior: { mergeDefaultsIntoFormData: 'useDefaultIfFormDataUndefined' },
    });

    await user.clear(elementOf(node, 'input#root_val'));

    expect(elementOf(node, 'input#root_val')).toHaveValue('');
    expect(onChange.mock.lastCall?.[0].formData).toEqual({ val: undefined });
  });

  it("starts an object whose const no option matches in the first option with the const's values, and submits them (#6140)", async () => {
    const schema: RJSFSchema = {
      type: 'object',
      required: ['p'],
      properties: {
        p: {
          type: 'object',
          properties: { k: { type: 'string' } },
          const: { k: 'a' },
          anyOf: [
            { title: 'B', properties: { k: { const: 'b' }, q: { default: 'Q' } } },
            { title: 'R', properties: { r: { default: 'R' } } },
          ],
        },
      },
    };
    const { node, onSubmit } = createFormComponent({ schema });

    expect(getSelectedOptionValue(elementOf(node, 'select#root_p__anyof_select', HTMLSelectElement))).toBe('B');
    // The object's field renders `k`, met with option B's declaration of it, and option B's field leaves it out (#6019)
    expect([...node.querySelectorAll<HTMLInputElement>('input#root_p_k')].map((input) => input.value)).toEqual(['a']);
    await submitForm(node, user);
    expectToHaveBeenCalledWithFormData(onSubmit, { p: { k: 'a' } }, true);
  });

  it.each<[string, RJSFSchema]>(
    (() => {
      const p: RJSFSchema = {
        type: 'object',
        properties: { k: { type: 'string' } },
        anyOf: [
          { title: 'B', properties: { k: { const: 'b' }, q: { default: 'Q' } } },
          { title: 'R', properties: { r: { default: 'R' } } },
        ],
      };
      return [
        ['its own', { type: 'object', properties: { p: { ...p, const: { k: 'a' } } } }],
        ["an ancestor's", { type: 'object', const: { p: { k: 'a' } }, properties: { p } }],
      ];
    })(),
  )(
    "keeps the const's value for an option's own const across a switch away and back under %s object const (#6140, #6144)",
    async (_whose, schema) => {
      const { node, onChange } = createFormComponent({ schema });
      const select = elementOf(node, 'select#root_p__anyof_select', HTMLSelectElement);

      await user.selectOptions(select, 'R');
      expect(onChange.mock.lastCall?.[0].formData).toEqual({ p: { k: 'a', r: 'R' } });

      await user.selectOptions(select, 'B');
      expect(onChange.mock.lastCall?.[0].formData).toEqual({ p: { k: 'a', q: 'Q' } });
    },
  );
});

describe('anyOf with a precompiled validator', () => {
  it('renders and scores a boolean option, which SchemaField retrieves as {}', () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: { a: { anyOf: [false, { type: 'object', properties: { y: { type: 'number' } } }, true] } },
    };
    const validateFns: ValidatorFunctions = {};
    // The compiled module is CommonJS that writes its functions to `exports`, which is how a bundler would load it
    // oxlint-disable-next-line no-new-func, typescript/no-implied-eval
    new Function('exports', compileSchemaValidatorsCode(schema)).call(undefined, validateFns);
    const { container } = render(
      <Form
        schema={schema}
        validator={createPrecompiledValidator(validateFns, schema)}
        initialFormData={{ a: { y: 1 } }}
      />,
    );

    expect(container.querySelector('#root_a_y')).toHaveValue('1');
  });

  describe('an option that is false (#6085)', () => {
    const str: RJSFSchema = { type: 'string' };

    it('submits the data of the option it shows, with that option checked', async () => {
      const { node, onSubmit, onError } = createFormComponent({
        schema: {
          type: 'object',
          properties: { p: str },
          anyOf: [{ title: 'A', properties: { q: str, n: { type: 'number', minimum: 5 } } }, false],
        },
        formData: { p: 'a', q: 'typed', n: 1 },
        omitExtraData: true,
      });

      expect(getSelectedOptionValue(elementOf(node, 'select#root__anyof_select', HTMLSelectElement))).toBe('A');
      expect(node.querySelector('#root_q')).toHaveValue('typed');
      await submitForm(node, user);
      expect(onSubmit).not.toHaveBeenCalled();
      expect(onError).toHaveBeenLastCalledWith(expect.arrayContaining([expect.objectContaining({ property: '.n' })]));
    });

    it('fills a default on a required property of the option it shows', () => {
      const { node } = createFormComponent({
        schema: {
          type: 'object',
          properties: { p: str },
          anyOf: [
            {
              title: 'A',
              properties: { q: str, n: { type: 'number', minimum: 5 }, d: { type: 'string', default: 'x' } },
              required: ['d'],
            },
            false,
          ],
        },
        formData: { p: 'a', q: 'typed', n: 1 },
      });

      expect(getSelectedOptionValue(elementOf(node, 'select#root__anyof_select', HTMLSelectElement))).toBe('A');
      expect(node.querySelector('#root_d')).toHaveValue('x');
    });
  });

  describe.each<[string, RJSFSchema]>([
    ['an else that is false', { title: 'A', if: { const: 'q' }, else: false }],
    ['not: {}', { title: 'A', not: {} }],
  ])('an option that renders nothing, spelled %s, with a ui:required of its own (#6085)', (_, a) => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: { x: { anyOf: [a, { title: 'B', type: 'number' }] } },
    };
    const MyField = (_props: FieldProps) => <input id='my-field' />;

    it.each<[string, UiSchema, boolean]>([
      ['under a ui:field', { x: { anyOf: [{ 'ui:field': MyField, 'ui:required': true }, {}] } }, false],
      ['under the fallback UI', { x: { anyOf: [{ 'ui:required': true }, {}] } }, true],
    ])('submits with nothing on screen to fill in %s', async (_, uiSchema, useFallbackUiForUnsupportedType) => {
      const { node, onSubmit, onError } = createFormComponent({
        schema,
        uiSchema,
        ...(useFallbackUiForUnsupportedType ? { useFallbackUiForUnsupportedType } : {}),
      });

      expect(getSelectedOptionValue(elementOf(node, 'select#root_x__anyof_select', HTMLSelectElement))).toBe('A');
      expect(node.querySelector('#my-field')).toBeNull();
      expect(node.querySelector('#root_x')).toBeNull();
      await submitForm(node, user);
      expect(onError).not.toHaveBeenCalled();
      expect(onSubmit).toHaveBeenCalled();
    });
  });
});
