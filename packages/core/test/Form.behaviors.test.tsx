import { createRef, useEffect, useLayoutEffect, useMemo, useRef, useState, useCallback } from 'react';
import {
  besideOptionsId,
  bracketNameGenerator,
  buttonId,
  dotNotationNameGenerator,
  isPlainObject,
  optionalControlsId,
  toFieldPath,
  toInputValue,
} from '@rjsf/utils';
import type {
  CustomValidator,
  DefaultFormStateBehavior,
  ErrorSchema,
  FieldProps,
  RJSFSchema,
  UiSchema,
  ValidatorType,
  WidgetProps,
} from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';
import validator2020 from '@rjsf/validator-ajv8/2020';
import { act, render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';

import Form from '../src/index.ts';
import type { FormProps, FormRef, IChangeEvent } from '../src/index.ts';
import {
  actWrappedDelayPromise,
  createComponent,
  createFormComponent,
  createFormRef,
  delayPromise,
  elementOf,
  errorListMessages,
  expectToHaveBeenCalledWithFormData,
  fieldErrorsById,
  handleOf,
  setupConsoleErrorSuppression,
  submitForm,
} from './testUtils.tsx';
import type { NoValFormProps } from './testUtils.tsx';
import widgetsSchema from './widgets_schema.json' with { type: 'json' };

const user = userEvent.setup();

setupConsoleErrorSuppression();

describe('Error paths that collide with prototype keys', () => {
  it('renders the inline error for a field literally named "constructor"', async () => {
    // An explicit own-property string value (rather than an absent/required one) is used deliberately:
    // formData.constructor otherwise resolves to the inherited Object constructor function via normal JS
    // property access, which is a pre-existing, unrelated quirk of validating plain objects against
    // JSON Schema and not what this test is pinning down.
    // Typed separately: a literal `constructor:` key inline gets contextually typed against
    // Object.prototype.constructor instead of RJSFSchema's index signature.
    const constructorFieldSchema: RJSFSchema = { type: 'string', minLength: 5 };
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        constructor: constructorFieldSchema,
      },
    };
    const { node } = createFormComponent({ schema, initialFormData: { constructor: 'ab' } });

    await submitForm(node, user);

    expect(fieldErrorsById(node)).toEqual({ root_constructor: ['must NOT have fewer than 5 characters'] });
    // No actual prototype pollution occurred while building the error schema.
    expect(({} as { __errors?: string[] }).__errors).toBeUndefined();
  });
});

describe('Live validation onBlur', () => {
  const schema: RJSFSchema = {
    type: 'string',
    minLength: 8,
  };

  it('does not occur during onChange, no errors produced', async () => {
    const onBlur = vi.fn();
    const { node, onChange } = createFormComponent({
      schema,
      onBlur,
      liveValidate: 'onBlur',
    });
    await user.type(node.querySelector<HTMLInputElement>('input[type=text]')!, 'short');
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        formData: 'short',
        errorSchema: {},
      }),
      'root',
    );

    expect(onBlur).not.toHaveBeenCalled();
  });

  it('occurs during onBlur, onChange not called during blur due to no state update', async () => {
    const onBlur = vi.fn();
    const { node, onChange } = createFormComponent({
      schema,
      onBlur,
      liveValidate: 'onBlur',
    });
    const element = node.querySelector<HTMLInputElement>('input[type=text]')!;
    await user.type(element, 'longenough');
    const changeCallCount = onChange.mock.calls.length;
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        formData: 'longenough',
        errorSchema: {},
      }),
      'root',
    );

    await user.tab();

    expect(onBlur).toHaveBeenLastCalledWith('root', 'longenough');
    expect(onChange).toHaveBeenCalledTimes(changeCallCount);
  });

  it('occurs during onBlur, onChange called during blur with errors due to a state update', async () => {
    const onBlur = vi.fn();
    const { node, onChange } = createFormComponent({
      schema,
      onBlur,
      liveValidate: 'onBlur',
    });
    const element = node.querySelector<HTMLInputElement>('input[type=text]')!;
    await user.type(element, 'short');
    const changeCallCount = onChange.mock.calls.length;
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        formData: 'short',
        errorSchema: {},
      }),
      'root',
    );

    await user.tab();

    expect(onBlur).toHaveBeenLastCalledWith('root', 'short');
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        formData: 'short',
        errorSchema: {
          __errors: ['must NOT have fewer than 8 characters'],
        },
      }),
      'root',
    );
    expect(onChange).toHaveBeenCalledTimes(changeCallCount + 1);
  });

  it('does not occur when noValidate is set', async () => {
    const onBlur = vi.fn();
    const { node, onChange } = createFormComponent({
      schema,
      onBlur,
      liveValidate: 'onBlur',
      // oxlint-disable-next-line typescript/no-deprecated -- exercises the deprecated `noValidate` prop
      noValidate: true,
    });
    const element = node.querySelector<HTMLInputElement>('input[type=text]')!;
    await user.type(element, 'short');
    const changeCallCount = onChange.mock.calls.length;

    await user.tab();

    expect(onBlur).toHaveBeenLastCalledWith('root', 'short');
    // `noValidate` turns validation off everywhere else, so the blur produces no errors and no state update
    expect(onChange).toHaveBeenCalledTimes(changeCallCount);
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ errorSchema: {} }), 'root');
  });

  it('does not occur while typing when a parent that stores edits recreates an identity prop on every render', async () => {
    function InlineCallbackParent() {
      const [value, setValue] = useState<string | null>(null);
      return (
        <Form
          schema={schema}
          validator={validator}
          liveValidate='onBlur'
          formData={value}
          onChange={(event) => setValue(event.formData ?? null)}
          // Recreated on every render of the parent, which is what makes the form see a changed identity prop on
          // every keystroke
          transformErrors={(errors) => errors}
        />
      );
    }
    const { container } = render(<InlineCallbackParent />);

    await user.type(container.querySelector<HTMLInputElement>('input[type=text]')!, 'short');

    expect(container.querySelectorAll('.rjsf-error-detail li')).toHaveLength(0);

    await user.tab();

    expect(container.querySelector('.rjsf-error-detail li')).toHaveTextContent('must NOT have fewer than 8 characters');
  });

  describe('when the data is replaced through setFieldValue', () => {
    const objectSchema: RJSFSchema = {
      type: 'object',
      properties: { name: { type: 'string', minLength: 8 }, other: { type: 'string' } },
    };

    function ReplacingParent({
      extraErrors,
      liveValidate = 'onBlur',
    }: Pick<FormProps, 'extraErrors' | 'liveValidate'>) {
      const [value, setValue] = useState<{ name?: string; other?: string }>({ name: 'longenough', other: 'b' });
      const ref = useRef<FormRef<{ name?: string; other?: string }>>(null);
      return (
        <>
          <button type='button' onClick={() => handleOf(ref).setFieldValue('', { name: 'short', other: 'zzz' })}>
            replace
          </button>
          <Form
            ref={ref}
            schema={objectSchema}
            validator={validator}
            liveValidate={liveValidate}
            extraErrors={extraErrors}
            formData={value}
            onChange={(event) => setValue(event.formData)}
          />
        </>
      );
    }

    it('does not validate: the errors still wait for a blur', async () => {
      const { container } = render(<ReplacingParent />);

      await user.click(elementOf(container, 'button'));

      expect(container.querySelectorAll('.rjsf-error-detail li')).toHaveLength(0);

      await user.click(container.querySelector<HTMLInputElement>('#root_name')!);
      await user.tab();

      expect(container.querySelector('.rjsf-error-detail li')).toHaveTextContent(
        'must NOT have fewer than 8 characters',
      );
    });

    it('carries each extraError over exactly once', async () => {
      const extraErrors: ErrorSchema = { name: { __errors: ['from the server'] } };
      const { container } = render(<ReplacingParent extraErrors={extraErrors} />);

      await user.click(elementOf(container, 'button'));

      expect(errorListMessages(container)).toEqual(['.name from the server']);
    });

    it('keeps the extraErrors alongside the schema errors under onChange', async () => {
      const extraErrors: ErrorSchema = { name: { __errors: ['from the server'] } };
      const { container } = render(<ReplacingParent liveValidate='onChange' extraErrors={extraErrors} />);

      await user.click(elementOf(container, 'button'));

      expect(errorListMessages(container)).toEqual([
        '.name must NOT have fewer than 8 characters',
        '.name from the server',
      ]);
    });

    it('carries each extraError over exactly once when a prop other than the data changes', async () => {
      const extraErrors: ErrorSchema = { name: { __errors: ['from the server'] } };
      // Reference-stable so that re-rendering the parent is a change to `className` and nothing else
      const shortName = { name: 'short' };
      function RestylingParent() {
        const [className, setClassName] = useState<string | undefined>(undefined);
        return (
          <>
            <button type='button' onClick={() => setClassName('x')}>
              restyle
            </button>
            <Form
              schema={objectSchema}
              validator={validator}
              liveValidate='onChange'
              extraErrors={extraErrors}
              initialFormData={shortName}
              className={className}
            />
          </>
        );
      }
      const { container } = render(<RestylingParent />);

      await user.click(elementOf(container, 'button'));

      expect(fieldErrorsById(container)).toEqual({ root_name: ['from the server'] });
    });
  });
});

describe('omitExtraData and live omit onBlur', () => {
  const schema: RJSFSchema = {
    type: 'object',
    properties: {
      foo: { type: 'string' },
      bar: { type: 'string' },
    },
  };
  const formData = { foo: 'foo', bar: 'bar' };
  const formData1 = { foo: 'foo', bar: 'bar', baz: 'baz' };

  it('does not occur during onChange, no extra data removed', async () => {
    const onBlur = vi.fn();
    const { node, onChange } = createFormComponent({
      schema,
      initialFormData: formData1,
      onBlur,
      omitExtraData: true,
      liveOmit: 'onBlur',
    });

    await user.clear(node.querySelector('#root_foo')!);
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        formData: { ...formData1, foo: undefined },
      }),
      'root_foo',
    );

    expect(onBlur).not.toHaveBeenCalled();
  });

  it('occurs during onBlur, onChange not called during blur due to no state update', async () => {
    const onBlur = vi.fn();
    const { node, onChange } = createFormComponent({
      schema,
      initialFormData: formData, // Use form data with nothing to omit to test case
      onBlur,
      omitExtraData: true,
      liveOmit: 'onBlur',
    });
    await user.clear(node.querySelector('#root_foo')!);
    await user.type(node.querySelector('#root_foo')!, 'foo');
    const changeCallCount = onChange.mock.calls.length;

    await user.tab();

    expect(onBlur).toHaveBeenLastCalledWith('root_foo', 'foo');
    expect(onChange).toHaveBeenCalledTimes(changeCallCount);
  });

  it('occurs during onBlur, onChange called during blur due to extra data removal in state', async () => {
    const onBlur = vi.fn();
    const { node, onChange } = createFormComponent({
      schema,
      initialFormData: formData1,
      onBlur,
      omitExtraData: true,
      liveOmit: 'onBlur',
    });
    await user.clear(node.querySelector('#root_foo')!);
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        formData: { ...formData1, foo: undefined },
      }),
      'root_foo',
    );
    const changeCallCount = onChange.mock.calls.length;

    await user.tab();

    expect(onBlur).toHaveBeenLastCalledWith('root_foo', '');
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        formData: { bar: 'bar', foo: undefined },
      }),
      'root_foo',
    );
    expect(onChange).toHaveBeenCalledTimes(changeCallCount + 1);
  });
});

describe('Form omitExtraData and liveOmit', () => {
  it('should not omit data on change with omitExtraData=false and liveOmit unset', async () => {
    const omitExtraData = false;
    const liveOmit = undefined;
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        foo: { type: 'string' },
        bar: { type: 'string' },
      },
    };
    const formData = { foo: 'foo', baz: 'baz' };
    const { node, onChange } = createFormComponent({
      ref: createRef(),
      schema,
      initialFormData: formData,
      omitExtraData,
      liveOmit,
    });

    await user.clear(node.querySelector('#root_foo')!);
    await user.type(node.querySelector('#root_foo')!, 'foobar');

    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        formData: { foo: 'foobar', baz: 'baz' },
      }),
      'root_foo',
    );
  });

  it('should not omit data on change with omitExtraData=true and liveOmit unset', async () => {
    const omitExtraData = true;
    const liveOmit = undefined;
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        foo: { type: 'string' },
        bar: { type: 'string' },
      },
    };
    const formData = { foo: 'foo', baz: 'baz' };
    const { node, onChange } = createFormComponent({
      schema,
      initialFormData: formData,
      omitExtraData,
      liveOmit,
    });

    await user.clear(node.querySelector('#root_foo')!);
    await user.type(node.querySelector('#root_foo')!, 'foobar');

    expectToHaveBeenCalledWithFormData(onChange, { foo: 'foobar', baz: 'baz' }, 'root_foo');
  });

  it('should not omit data on change with omitExtraData=false and liveOmit=true', async () => {
    const omitExtraData = false;
    const liveOmit = 'onChange';
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        foo: { type: 'string' },
        bar: { type: 'string' },
      },
    };
    const formData = { foo: 'foo', baz: 'baz' };
    const { node, onChange } = createFormComponent({
      schema,
      initialFormData: formData,
      omitExtraData,
      liveOmit,
    });

    await user.clear(node.querySelector('#root_foo')!);
    await user.type(node.querySelector('#root_foo')!, 'foobar');

    expectToHaveBeenCalledWithFormData(onChange, { foo: 'foobar', baz: 'baz' }, 'root_foo');
  });

  it('should omit data on change with omitExtraData=true and liveOmit=true', async () => {
    const omitExtraData = true;
    const liveOmit = 'onChange';
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        foo: { type: 'string' },
        bar: { type: 'string' },
      },
    };
    const formData = { foo: 'foo', baz: 'baz' };
    const { node, onChange } = createFormComponent({
      schema,
      initialFormData: formData,
      omitExtraData,
      liveOmit,
    });

    await user.clear(node.querySelector('#root_foo')!);
    await user.type(node.querySelector('#root_foo')!, 'foobar');

    expectToHaveBeenCalledWithFormData(onChange, { foo: 'foobar' }, 'root_foo');
  });

  it('should not omit additionalProperties on change with omitExtraData=true and liveOmit=true', async () => {
    const omitExtraData = true;
    const liveOmit = 'onChange';
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        foo: { type: 'string' },
        bar: { type: 'string' },
        add: {
          type: 'object',
          additionalProperties: {},
        },
      },
    };
    const formData = { foo: 'foo', baz: 'baz', add: { prop: 123 } };
    const { node, onChange } = createFormComponent({
      schema,
      initialFormData: formData,
      omitExtraData,
      liveOmit,
    });

    await user.clear(node.querySelector('#root_foo')!);
    await user.type(node.querySelector('#root_foo')!, 'foobar');

    expectToHaveBeenCalledWithFormData(onChange, { foo: 'foobar', add: { prop: 123 } }, 'root_foo');
  });

  it('should rename formData key if key input is renamed in a nested object with omitExtraData=true and liveOmit=true', async () => {
    const { node, onChange } = createFormComponent({
      schema: {
        type: 'object',
        properties: {
          nested: {
            additionalProperties: { type: 'string' },
          },
        },
      },
      initialFormData: { nested: { key1: 'value' } },
      omitExtraData: true,
      liveOmit: 'onChange',
    });

    const textNode = elementOf(node, '#root_nested_key1__key', HTMLInputElement);
    await user.clear(textNode);
    await user.type(textNode, 'key1new');
    await user.tab();

    expectToHaveBeenCalledWithFormData(onChange, { nested: { key1new: 'value' } }, 'root_nested');
  });

  it('should allow oneOf data entry with omitExtraData=true and liveOmit=true', async () => {
    const { node, onChange } = createFormComponent({
      schema: {
        type: 'object',
        oneOf: [
          {
            properties: {
              lorem: {
                type: 'string',
              },
            },
            required: ['lorem'],
          },
          {
            properties: {
              ipsum: {
                type: 'string',
              },
            },
            required: ['ipsum'],
          },
        ],
      },
      initialFormData: { lorum: '' },
      omitExtraData: true,
      liveOmit: 'onChange',
    });

    const textNode = node.querySelector('#root_lorem')!;
    await user.type(textNode, '12');

    expectToHaveBeenCalledWithFormData(onChange, { lorem: '12' }, 'root_lorem');
  });

  it('should allow anyOf data entry with omitExtraData=true and liveOmit=true', async () => {
    const { node, onChange } = createFormComponent({
      schema: {
        type: 'object',
        anyOf: [
          {
            properties: {
              lorem: {
                type: 'string',
              },
            },
            required: ['lorem'],
          },
          {
            properties: {
              ipsum: {
                type: 'string',
              },
            },
            required: ['ipsum'],
          },
        ],
      },
      initialFormData: { ipsum: '' },
      omitExtraData: true,
      liveOmit: 'onChange',
    });

    const textNode = node.querySelector('#root_ipsum')!;
    await user.type(textNode, '12');

    expectToHaveBeenCalledWithFormData(onChange, { ipsum: '12' }, 'root_ipsum');
  });

  it('should not omit conditionally displayed fields with nested if/then when omitExtraData=true and liveOmit=true', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        nested: {
          type: 'object',
          properties: {
            booleanProperty: { type: 'boolean', default: true },
          },
          if: {
            properties: { booleanProperty: { const: true } },
          },
          then: {
            properties: {
              otherProperty: { type: 'string' },
            },
          },
        },
      },
    };
    const formData = {
      nested: {
        booleanProperty: true,
        otherProperty: 'initial value',
      },
    };
    const { node, onChange } = createFormComponent({
      ref: createRef(),
      schema,
      initialFormData: formData,
      omitExtraData: true,
      liveOmit: 'onChange',
    });

    const otherPropInput = node.querySelector<HTMLInputElement>('#root_nested_otherProperty')!;
    await user.clear(otherPropInput);
    await user.type(otherPropInput, 'new value');

    // The otherProperty should NOT be omitted because it's a valid conditional field
    expectToHaveBeenCalledWithFormData(
      onChange,
      {
        nested: {
          booleanProperty: true,
          otherProperty: 'new value',
        },
      },
      'root_nested_otherProperty',
    );
  });

  it('should keep schema errors when extraErrors set after submit and liveValidate is unset', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        foo: { type: 'string' },
      },
      required: ['foo'],
    };

    const extraErrors = {
      foo: {
        __errors: ['foo'],
      },
    };

    const onSubmit = vi.fn();

    const formRef = createFormRef();
    const props: NoValFormProps = {
      ref: formRef,
      schema,
      onSubmit,
      liveValidate: undefined,
    };
    const { rerender, node } = createFormComponent(props);
    // forceFireEvent=true: clicking the submit button focuses it, blurring the
    // currently focused field and firing onChange which may mutate formData before
    // the submit handler runs. fireEvent.submit bypasses that side-effect chain.
    await submitForm(node, user, true);
    expect(node.querySelectorAll('.rjsf-error-detail li')).toHaveLength(1);

    rerender({
      ...props,
      extraErrors,
    });
    // We use delayPromist of 0ms to allow all asynchronous operations to complete in the React component.
    // Despite this being a workaround, it turned out to be the only effective method to handle this test case.
    await delayPromise(0);
    expect(node.querySelectorAll('.rjsf-error-detail li')).toHaveLength(2);
  });
});

describe('omitExtraData on submit', () => {
  // `additionalProperties: false` makes the extra field a validation error, so which data got validated is visible in
  // whether the submission goes through
  const schema: RJSFSchema = {
    type: 'object',
    properties: {
      foo: { type: 'string' },
    },
    additionalProperties: false,
  };
  const formData = { foo: 'bar', baz: 'baz' };

  it('validates the current formData, extra fields included, if omitExtraData is false', async () => {
    const { node, onSubmit, onError } = createFormComponent({
      schema,
      initialFormData: formData,
      omitExtraData: false,
    });

    await submitForm(node, user);

    expect(onError).toHaveBeenCalledWith([expect.objectContaining({ name: 'additionalProperties' })]);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('validates and submits only the fields the schema describes if omitExtraData is true', async () => {
    const { node, onSubmit, onError } = createFormComponent({ schema, initialFormData: formData, omitExtraData: true });

    await submitForm(node, user);

    expect(onError).not.toHaveBeenCalled();
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ formData: { foo: 'bar' } }), expect.anything());
  });

  it('drops a loaded value under a key the form hides by an unevaluatedProperties: false of the branch it takes (#6035)', async () => {
    const { node, onSubmit } = createFormComponent({
      schema: {
        type: 'object',
        properties: { kind: { type: 'string', enum: ['simple', 'advanced'] }, extra: { type: 'string' } },
        if: { properties: { kind: { const: 'advanced' } }, required: ['kind'] },
        else: { properties: { kind: {} }, unevaluatedProperties: false },
      },
      initialFormData: { kind: 'simple', extra: 'loaded' },
      omitExtraData: true,
      liveOmit: 'onChange',
    });

    expect(node.querySelector('#root_extra')).toBeNull();
    await submitForm(node, user);

    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ formData: { kind: 'simple' } }), expect.anything());
  });

  describe.each<[string, RJSFSchema | false]>([
    ['false', false],
    ['a $ref to false', { $ref: '#/$defs/Never' }],
  ])('a loaded value that a schema that is %s rejects (#6167)', (_, never) => {
    it('is kept and reported where its own then rejects it, until the user corrects it', async () => {
      const { node, onSubmit, onError } = createFormComponent({
        schema: {
          $defs: { Never: false },
          type: 'object',
          properties: { s: { type: 'string', if: { const: 'b' }, then: never }, t: { type: 'string' } },
        },
        initialFormData: { s: 'b', t: 'y' },
        omitExtraData: true,
      });

      await submitForm(node, user);

      expect(onSubmit).not.toHaveBeenCalled();
      expect(onError).toHaveBeenCalledWith(expect.arrayContaining([expect.objectContaining({ property: '.s' })]));
      expect(fieldErrorsById(node).root_s).not.toHaveLength(0);
      const input = elementOf(node, '#root_s', HTMLInputElement);
      expect(input).toHaveValue('b');

      await user.clear(input);
      await user.type(input, 'a');
      await submitForm(node, user);

      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({ formData: { s: 'a', t: 'y' } }),
        expect.anything(),
      );
    });

    it('is kept with the rest of its object and reported where a dependencies entry rejects it', async () => {
      const { node, onSubmit, onError } = createFormComponent({
        schema: {
          $defs: { Never: false },
          type: 'object',
          properties: { name: { type: 'string' }, legacy: { type: 'string' } },
          dependencies: { legacy: never },
        },
        initialFormData: { name: 'n', legacy: 'x' },
        omitExtraData: true,
      });

      await submitForm(node, user);

      expect(onSubmit).not.toHaveBeenCalled();
      expect(onError).toHaveBeenCalledWith([expect.objectContaining({ name: 'false schema', property: '' })]);
      expect(errorListMessages(node)).not.toHaveLength(0);
      expect(elementOf(node, '#root_name', HTMLInputElement)).toHaveValue('n');

      await user.clear(elementOf(node, '#root_legacy', HTMLInputElement));
      await submitForm(node, user);

      expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ formData: { name: 'n' } }), expect.anything());
    });

    it('is dropped where only a then of its parent declares it, as extra data with no control to correct it', async () => {
      const { node, onSubmit, onError } = createFormComponent({
        schema: {
          $defs: { Never: false },
          type: 'object',
          properties: { t: { type: 'string' } },
          if: { properties: { s: { const: 'b' } }, required: ['s'] },
          then: { properties: { s: never } },
        },
        initialFormData: { t: 'y', s: 'b' },
        omitExtraData: true,
        useFallbackUiForUnsupportedType: true,
      });

      expect(node.querySelector('#root_s')).toBeNull();

      await submitForm(node, user);

      expect(onError).not.toHaveBeenCalled();
      expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ formData: { t: 'y' } }), expect.anything());
    });

    it('is kept and reported where the then of the option it shows rejects it', async () => {
      const { node, onSubmit, onError } = createFormComponent({
        schema: {
          $defs: { Never: false },
          type: 'object',
          oneOf: [
            {
              properties: { k: { const: 'one' }, y: { type: 'string' } },
              required: ['k'],
              if: { properties: { y: { const: 'b' } }, required: ['y'] },
              then: never,
            },
            { properties: { k: { const: 'two' }, z: { type: 'string' } }, required: ['k', 'z'] },
          ],
        },
        initialFormData: { k: 'one', y: 'b' },
        omitExtraData: true,
      });

      await submitForm(node, user);

      expect(onSubmit).not.toHaveBeenCalled();
      expect(onError).toHaveBeenCalled();
    });
  });

  const neverSpellings: [string, RJSFSchema | false][] = [
    ['false', false],
    ['a $ref to false', { $ref: '#/$defs/Never' }],
    ['not: {}', { not: {} }],
    ['not: true', { not: true }],
    ['an allOf entry that is false', { allOf: [false] }],
  ];

  describe.each(neverSpellings)('a typed property a sibling makes %s (#6167)', (_, never) => {
    const disabledBySibling: RJSFSchema = {
      $defs: { Never: false },
      type: 'object',
      properties: { s: { type: 'string' }, t: { type: 'string' } },
      if: { properties: { t: { const: 'y' } }, required: ['t'] },
      then: { properties: { s: never } },
    };

    it('renders nothing for it and submits without its value', async () => {
      const { node, onSubmit, onError } = createFormComponent({
        schema: disabledBySibling,
        initialFormData: { s: 'b', t: 'y' },
        omitExtraData: true,
      });

      expect(node.querySelector('#root_s')).toBeNull();

      await submitForm(node, user);

      expect(onError).not.toHaveBeenCalled();
      expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ formData: { t: 'y' } }), expect.anything());
    });

    it('submits without a value its ui:required asks for', async () => {
      const { node, onSubmit, onError } = createFormComponent({
        schema: disabledBySibling,
        uiSchema: { s: { 'ui:required': true } },
        initialFormData: { t: 'y' },
        noHtml5Validate: true,
      });

      expect(node.querySelector('#root_s')).toBeNull();

      await submitForm(node, user);

      expect(onError).not.toHaveBeenCalled();
      expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ formData: { t: 'y' } }), expect.anything());
    });

    it("hides it while a sibling's else applies, and shows it once the sibling turns the if on", async () => {
      const { node } = createFormComponent({
        schema: {
          $defs: { Never: false },
          type: 'object',
          properties: { m: { type: 'string' }, x: { type: 'string' } },
          if: { properties: { m: { const: 'on' } }, required: ['m'] },
          else: { properties: { x: never } },
        },
      });

      expect(node.querySelector('#root_x')).toBeNull();

      await user.type(elementOf(node, '#root_m', HTMLInputElement), 'on');

      expect(node.querySelector('input#root_x')).not.toBeNull();
    });
  });

  describe.each(neverSpellings)('an array item whose schema is %s (#6167)', (_, never) => {
    const removeFirstRow = (node: Element) => user.click(elementOf(node, 'button[title="Remove"]', HTMLButtonElement));

    it("keeps each item's control and value where a sibling's then sets the items so, and submits once the rows are removed", async () => {
      const { node, onSubmit, onError } = createFormComponent({
        schema: {
          $defs: { Never: false },
          type: 'object',
          properties: { m: { type: 'string' }, list: { type: 'array', items: { type: 'string' } } },
          if: { properties: { m: { const: 'on' } }, required: ['m'] },
          then: { properties: { list: { items: never } } },
        },
        initialFormData: { m: 'on', list: ['a', 'b'] },
        omitExtraData: true,
      });

      expect(elementOf(node, '#root_list_0', HTMLInputElement)).toHaveValue('a');
      expect(elementOf(node, '#root_list_1', HTMLInputElement)).toHaveValue('b');

      await submitForm(node, user);

      expect(onSubmit).not.toHaveBeenCalled();
      expect(onError).toHaveBeenLastCalledWith(
        expect.arrayContaining([
          expect.objectContaining({ property: '.list.0' }),
          expect.objectContaining({ property: '.list.1' }),
        ]),
      );
      expect(onError.mock.lastCall?.[0]).not.toContainEqual(expect.objectContaining({ message: 'must be string' }));

      await removeFirstRow(node);
      await removeFirstRow(node);
      await submitForm(node, user);

      expect(onSubmit).toHaveBeenLastCalledWith(
        expect.objectContaining({ formData: { m: 'on', list: [] } }),
        expect.anything(),
      );
    });

    it('keeps the row and value of an item its list gives that schema, and submits once the row is removed', async () => {
      const { node, onSubmit, onError } = createFormComponent({
        schema: { $defs: { Never: false }, type: 'array', items: never },
        initialFormData: ['a'],
        omitExtraData: true,
      });

      expect(node.querySelectorAll('.rjsf-array-item-toolbox')).toHaveLength(1);

      await submitForm(node, user);

      expect(onSubmit).not.toHaveBeenCalled();
      expect(onError).toHaveBeenLastCalledWith([expect.objectContaining({ property: '.0' })]);

      await removeFirstRow(node);
      await submitForm(node, user);

      expect(onSubmit).toHaveBeenLastCalledWith(expect.objectContaining({ formData: [] }), expect.anything());
    });
  });

  const closedTuples: [string, RJSFSchema, typeof validator][] = [
    ['additionalItems', { type: 'array', items: [{ type: 'string' }], additionalItems: false }, validator],
    ['unevaluatedItems', { type: 'array', prefixItems: [{ type: 'string' }], unevaluatedItems: false }, validator2020],
  ];

  describe.each(closedTuples)('an item past a tuple whose %s is false (#6167)', (_, schema, tupleValidator) => {
    it('keeps its row and its value, blocking the submit until the user removes it', async () => {
      const { node, onSubmit, onError } = createFormComponent(
        { schema, initialFormData: ['a', 'b'], omitExtraData: true },
        tupleValidator,
      );

      expect(node.querySelectorAll('.rjsf-array-item')).toHaveLength(2);
      expect(node.querySelector('.rjsf-unsupported-field')).toHaveTextContent('for field root_1:');

      await submitForm(node, user);

      expect(onSubmit).not.toHaveBeenCalled();
      expect(onError).toHaveBeenCalled();

      await user.click(elementOf(node, 'button[title="Remove"]', HTMLButtonElement));
      await submitForm(node, user);

      expect(onSubmit).toHaveBeenLastCalledWith(expect.objectContaining({ formData: ['a'] }), expect.anything());
    });
  });

  describe.each(neverSpellings)('a typed property a sibling makes %s, without omitExtraData (#6167)', (_, never) => {
    const hiddenWhileOn = (x: RJSFSchema): RJSFSchema => ({
      $defs: { Never: false },
      type: 'object',
      properties: { m: { type: 'string' }, x },
      if: { properties: { m: { const: 'on' } }, required: ['m'] },
      then: { properties: { x: never } },
    });

    it.each<[string, RJSFSchema]>([
      ['default', { type: 'string', default: 'd' }],
      ['const', { type: 'string', const: 'c' }],
    ])('fills in none of its %s and submits', async (_name, x) => {
      const { node, onSubmit, onError } = createFormComponent({
        schema: hiddenWhileOn(x),
        initialFormData: { m: 'on' },
      });

      expect(node.querySelector('#root_x')).toBeNull();

      await submitForm(node, user);

      expect(onError).not.toHaveBeenCalled();
      expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ formData: { m: 'on' } }), expect.anything());
    });

    it.each<[string, string, RJSFSchema]>([
      ['default', 'oneOf', { type: 'string', default: 'd' }],
      ['const', 'anyOf', { type: 'string', const: 'c' }],
    ])('fills in none of its %s beside the %s option the object shows, and submits', async (_name, list, x) => {
      const { node, onSubmit, onError } = createFormComponent({
        schema: {
          ...hiddenWhileOn(x),
          [list]: [
            { properties: { k: { type: 'string' } } },
            { properties: { j: { type: 'number' } }, required: ['j'] },
          ],
        },
        initialFormData: { m: 'on' },
      });

      expect(node.querySelector('#root_x')).toBeNull();

      await submitForm(node, user);

      expect(onError).not.toHaveBeenCalled();
      expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ formData: { m: 'on' } }), expect.anything());
    });

    it.each<[string, RJSFSchema]>([
      ['', {}],
      [
        ', beside a then of the object annotating it',
        {
          if: { properties: { k: { const: 'on' } }, required: ['k'] },
          then: { properties: { a: { title: 'A!' } } },
        },
      ],
      [
        ', beside a dependencies entry annotating it',
        { dependencies: { k: { properties: { a: { description: 'x' } } } } },
      ],
      [', beside an allOf entry annotating it', { allOf: [{ properties: { a: { title: 'A' } } }] }],
    ])(
      "fills in none of the default of a property the then of the object's option declares so%s, and submits",
      async (_name, annotation) => {
        const { node, onSubmit, onError } = createFormComponent({
          schema: {
            $defs: { Never: false },
            type: 'object',
            ...annotation,
            oneOf: [
              {
                properties: { k: { type: 'string' }, a: { type: 'string', default: 'd' } },
                if: { properties: { k: { const: 'on' } }, required: ['k'] },
                then: { properties: { a: never } },
              },
            ],
          },
          initialFormData: { k: 'on' },
        });

        expect(node.querySelector('#root_a')).toBeNull();

        await submitForm(node, user);

        expect(onError).not.toHaveBeenCalled();
        expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ formData: { k: 'on' } }), expect.anything());
      },
    );

    it('fills in none of its default where an allOf entry declares it so, and submits', async () => {
      const { node, onSubmit, onError } = createFormComponent({
        schema: {
          $defs: { Never: false },
          type: 'object',
          properties: { x: { type: 'string', default: 'd' } },
          allOf: [{ properties: { x: never } }],
        },
      });

      expect(node.querySelector('#root_x')).toBeNull();

      await submitForm(node, user);

      expect(onError).not.toHaveBeenCalled();
      expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ formData: {} }), expect.anything());
    });

    it('drops a value typed before the sibling hid it, and submits', async () => {
      const { node, onSubmit, onError } = createFormComponent({ schema: hiddenWhileOn({ type: 'string' }) });

      await user.type(elementOf(node, '#root_x', HTMLInputElement), 'hello');
      await user.type(elementOf(node, '#root_m', HTMLInputElement), 'on');

      expect(node.querySelector('#root_x')).toBeNull();

      await submitForm(node, user);

      expect(onError).not.toHaveBeenCalled();
      expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ formData: { m: 'on' } }), expect.anything());
    });

    it('drops the default it was filled with before the sibling hid it, and submits', async () => {
      const { node, onSubmit, onError } = createFormComponent({
        schema: hiddenWhileOn({ type: 'string', default: 'd' }),
      });

      expect(elementOf(node, '#root_x', HTMLInputElement)).toHaveValue('d');

      await user.type(elementOf(node, '#root_m', HTMLInputElement), 'on');
      await submitForm(node, user);

      expect(onError).not.toHaveBeenCalled();
      expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ formData: { m: 'on' } }), expect.anything());
    });
  });

  describe.each(neverSpellings)('a loaded value a condition of its parent reading it makes %s (#6167)', (_, never) => {
    it('keeps the control and its error until the user corrects the value, then submits', async () => {
      const { node, onSubmit, onError } = createFormComponent({
        schema: {
          $defs: { Never: false },
          type: 'object',
          properties: { s: { type: 'string' }, t: { type: 'string' } },
          if: { properties: { s: { const: 'b' } }, required: ['s'] },
          then: { properties: { s: never } },
        },
        initialFormData: { s: 'b', t: 'y' },
        omitExtraData: true,
      });

      const input = elementOf(node, '#root_s', HTMLInputElement);
      expect(input).toHaveValue('b');

      await submitForm(node, user);

      expect(onSubmit).not.toHaveBeenCalled();
      expect(onError).toHaveBeenCalledWith(expect.arrayContaining([expect.objectContaining({ property: '.s' })]));
      expect(fieldErrorsById(node).root_s).not.toHaveLength(0);

      await user.clear(input);
      await user.type(input, 'a');
      await submitForm(node, user);

      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({ formData: { s: 'a', t: 'y' } }),
        expect.anything(),
      );
    });

    it('keeps the list and its error until the user removes the item the condition reads, then submits', async () => {
      const { node, onSubmit, onError } = createFormComponent({
        schema: {
          $defs: { Never: false },
          type: 'object',
          properties: { a: { type: 'string' }, b: { type: 'array', items: { type: 'string' } } },
          if: { properties: { b: { contains: { const: 'z' } } }, required: ['b'] },
          then: { properties: { b: never } },
        },
        initialFormData: { a: 'q', b: ['z'] },
        omitExtraData: true,
      });

      expect(elementOf(node, '#root_b_0', HTMLInputElement)).toHaveValue('z');

      await submitForm(node, user);

      expect(onSubmit).not.toHaveBeenCalled();
      expect(onError).toHaveBeenCalledWith(expect.arrayContaining([expect.objectContaining({ property: '.b' })]));

      await user.click(screen.getByRole('button', { name: 'Remove' }));
      await submitForm(node, user);

      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({ formData: { a: 'q', b: [] } }),
        expect.anything(),
      );
    });

    it('drops the value of a property with no type, which renders no control to correct it with', async () => {
      const { node, onSubmit, onError } = createFormComponent({
        schema: {
          $defs: { Never: false },
          type: 'object',
          properties: { s: { title: 'S' }, t: { type: 'string' } },
          if: { properties: { s: { const: 'b' } }, required: ['s'] },
          then: { properties: { s: never } },
        },
        initialFormData: { s: 'b', t: 'y' },
        omitExtraData: true,
      });

      expect(node.querySelector('#root_s')).toBeNull();

      await submitForm(node, user);

      expect(onError).not.toHaveBeenCalled();
      expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ formData: { t: 'y' } }), expect.anything());
    });

    it('drops the value of a property with no type its own then rejects, which renders no control', async () => {
      const { node, onSubmit, onError } = createFormComponent({
        schema: {
          $defs: { Never: false },
          type: 'object',
          properties: { s: { if: { const: 'b' }, then: never }, t: { type: 'string' } },
        },
        initialFormData: { s: 'b', t: 'y' },
        omitExtraData: true,
      });

      expect(node.querySelector('#root_s')).toBeNull();

      await submitForm(node, user);

      expect(onError).not.toHaveBeenCalled();
      expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ formData: { t: 'y' } }), expect.anything());
    });

    it('keeps the control and its error where the object takes the property from a $ref, until the user corrects it', async () => {
      const { node, onSubmit, onError } = createFormComponent({
        schema: {
          $defs: { Never: false, Base: { type: 'object', properties: { s: { type: 'string' } } } },
          $ref: '#/$defs/Base',
          if: { properties: { s: { const: 'b' } }, required: ['s'] },
          then: { properties: { s: never } },
        },
        initialFormData: { s: 'b' },
        omitExtraData: true,
      });

      const input = elementOf(node, '#root_s', HTMLInputElement);
      expect(input).toHaveValue('b');

      await submitForm(node, user);

      expect(onSubmit).not.toHaveBeenCalled();
      expect(onError).toHaveBeenCalledWith(expect.arrayContaining([expect.objectContaining({ property: '.s' })]));

      await user.clear(input);
      await user.type(input, 'a');
      await submitForm(node, user);

      expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ formData: { s: 'a' } }), expect.anything());
    });

    it('keeps the control and its error where the then of the option the object shows reads the property', async () => {
      const { node, onSubmit, onError } = createFormComponent({
        schema: {
          $defs: { Never: false },
          type: 'object',
          properties: { t: { type: 'string' } },
          oneOf: [
            {
              properties: { k: { const: 'one' }, s: { type: 'string' } },
              required: ['k'],
              if: { properties: { s: { const: 'b' } }, required: ['s'] },
              then: { properties: { s: never } },
            },
            { properties: { k: { const: 'two' }, z: { type: 'string' } }, required: ['k', 'z'] },
          ],
        },
        initialFormData: { k: 'one', s: 'b', t: 'y' },
        omitExtraData: true,
      });

      const input = elementOf(node, '#root_s', HTMLInputElement);
      await submitForm(node, user);

      expect(onSubmit).not.toHaveBeenCalled();
      expect(onError).toHaveBeenCalledWith(expect.arrayContaining([expect.objectContaining({ property: '.s' })]));

      await user.clear(input);
      await user.type(input, 'a');
      await submitForm(node, user);

      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({ formData: { k: 'one', s: 'a', t: 'y' } }),
        expect.anything(),
      );
    });
  });

  describe.each(neverSpellings)(
    'a property with no type whose own then makes it %s, beside a sibling (#6167)',
    (_, never) => {
      const ownThenWithSibling: RJSFSchema = {
        $defs: { Never: false },
        type: 'object',
        properties: { s: { if: { const: 'b' }, then: never }, t: { type: 'string' } },
        if: { properties: { t: { const: 'x' } }, required: ['t'] },
        then: { properties: { s: { title: 'S!' } } },
      };
      function OwnField({ formData, onChange, fieldPath }: FieldProps) {
        return (
          <input
            id='own_s'
            type='text'
            value={typeof formData === 'string' ? formData : ''}
            onChange={(event) => onChange(event.target.value, fieldPath)}
          />
        );
      }

      const kindOptions: RJSFSchema[] = [
        { title: 'A', properties: { k: { type: 'string', const: 'a' } }, required: ['k'] },
        { title: 'C', properties: { k: { type: 'string', const: 'c' } }, required: ['k'] },
      ];
      it.each<[string, Partial<FormProps>, string, object]>([
        ['the fallback UI', { useFallbackUiForUnsupportedType: true }, '#root_s', {}],
        ['its ui:field', { uiSchema: { s: { 'ui:field': OwnField } } }, '#own_s', {}],
        [
          'its ui:field from the ui:definitions entry its $ref names',
          {
            schema: {
              ...ownThenWithSibling,
              $defs: { Never: false, S: { if: { const: 'b' }, then: never } },
              properties: { s: { $ref: '#/$defs/S' }, t: { type: 'string' } },
            },
            uiSchema: { 'ui:definitions': { '#/$defs/S': { 'ui:field': OwnField } } },
          },
          '#own_s',
          {},
        ],
        [
          'its ui:field from the ui:definitions entry its $ref names, under a null uiSchema entry,',
          {
            schema: {
              ...ownThenWithSibling,
              $defs: { Never: false, S: { if: { const: 'b' }, then: never } },
              properties: { s: { $ref: '#/$defs/S' }, t: { type: 'string' } },
            },
            uiSchema: { s: null, 'ui:definitions': { '#/$defs/S': { 'ui:field': OwnField } } },
          },
          '#own_s',
          {},
        ],
        ...[null, 'x'].map((entry): [string, Partial<FormProps>, string, object] => [
          `the field its $id names, under a ${JSON.stringify(entry)} uiSchema entry,`,
          {
            schema: {
              ...ownThenWithSibling,
              properties: {
                // Its own `$defs` too, since AJV resolves the `$ref` spelling against the `$id`
                s: { $id: 'ownS', $defs: { Never: false }, if: { const: 'b' }, then: never },
                t: { type: 'string' },
              },
            },
            fields: { ownS: OwnField },
            uiSchema: { s: entry },
          },
          '#own_s',
          {},
        ]),
        [
          'its ui:field, beside a oneOf the uiSchema lists entries for,',
          {
            schema: { ...ownThenWithSibling, oneOf: kindOptions },
            uiSchema: { s: { 'ui:field': OwnField }, oneOf: [{ k: { 'ui:title': 'Kind' } }, {}] },
          },
          '#own_s',
          { k: 'a' },
        ],
      ])(
        'keeps the value %s still shows once the sibling changes its schema, until the user corrects it',
        async (_name, props, selector, beside) => {
          const { node, onSubmit, onError } = createFormComponent({
            schema: ownThenWithSibling,
            initialFormData: { s: 'b', ...beside },
            ...props,
          });

          await user.type(elementOf(node, '#root_t', HTMLInputElement), 'x');

          const control = elementOf(node, selector, HTMLInputElement);
          expect(control).toHaveValue('b');

          await submitForm(node, user);

          expect(onSubmit).not.toHaveBeenCalled();
          expect(onError).toHaveBeenCalledWith(expect.arrayContaining([expect.objectContaining({ property: '.s' })]));

          await user.clear(control);
          await user.type(control, 'a');
          await submitForm(node, user);

          expect(onSubmit).toHaveBeenCalledWith(
            expect.objectContaining({ formData: { s: 'a', t: 'x', ...beside } }),
            expect.anything(),
          );
        },
      );
    },
  );

  const keyedOptions: RJSFSchema[] = [
    { properties: { a: { const: '1' } }, unevaluatedProperties: false },
    { properties: { a: { const: '2' }, extra: {} } },
  ];
  it.each<[string, RJSFSchema, string, object]>([
    ["its own oneOf's option closing the object", { oneOf: keyedOptions }, '1', { a: '1' }],
    ["its then's oneOf's option closing the object", { if: true, then: { oneOf: keyedOptions } }, '1', { a: '1' }],
    ["its own oneOf's option declaring the key", { oneOf: keyedOptions }, '2', { a: '2', extra: 'loaded' }],
  ])(
    'submits a loaded value under a dependencies entry by %s as the form shows it (#6035)',
    async (_, entry, a, kept) => {
      const { node, onSubmit } = createFormComponent({
        schema: {
          type: 'object',
          properties: { a: { type: 'string', enum: ['1', '2'] }, extra: { type: 'string' } },
          dependencies: { a: entry },
        },
        initialFormData: { a, extra: 'loaded' },
        omitExtraData: true,
      });

      expect(node.querySelector('#root_extra') !== null).toBe('extra' in kept);
      await submitForm(node, user);

      expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ formData: kept }), expect.anything());
    },
  );

  it('submits no key the form renders no field for by a dependencies entry naming no type, under a $ref root', async () => {
    const { node, onSubmit } = createFormComponent({
      schema: {
        $ref: '#/definitions/n',
        definitions: {
          n: {
            type: 'object',
            properties: { a: { type: 'string' }, b: { type: 'string' } },
            dependencies: { a: { required: ['b'] } },
          },
        },
      },
      initialFormData: { a: 'x', b: 'y', z: 1 },
      omitExtraData: true,
    });

    await submitForm(node, user);

    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ formData: { a: 'x', b: 'y' } }), expect.anything());
  });

  it.each<[string, RJSFSchema]>([
    [
      'a oneOf option',
      {
        oneOf: [
          { properties: { card: { type: 'string' } }, required: ['card'] },
          { properties: { cash: { type: 'string' } }, required: ['cash'] },
        ],
      },
    ],
    [
      'an anyOf option',
      {
        anyOf: [
          { properties: { card: { type: 'string' } }, required: ['card'] },
          { properties: { cash: { type: 'string' } }, required: ['cash'] },
        ],
      },
    ],
    ['a then', { if: { properties: { name: { const: 'n' } } }, then: { properties: { card: { type: 'string' } } } }],
  ])('submits the keys a dependencies entry declares where only %s declares its trigger', async (_, declaring) => {
    const { node, onSubmit, onError } = createFormComponent({
      schema: {
        type: 'object',
        properties: { name: { type: 'string' } },
        dependencies: { card: { properties: { address: { type: 'string' } }, required: ['address'] } },
        ...declaring,
      },
      initialFormData: { name: 'n', card: '1', address: 'x' },
      omitExtraData: true,
    });

    await submitForm(node, user);

    expect(onError).not.toHaveBeenCalled();
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ formData: { name: 'n', card: '1', address: 'x' } }),
      expect.anything(),
    );
  });

  it.each([true, false])(
    'submits whole an object a field shows an array option for, required: %s',
    async (isRequired) => {
      const { node, onSubmit, onError } = createFormComponent({
        schema: {
          type: 'object',
          required: isRequired ? ['c'] : [],
          properties: {
            c: {
              oneOf: [
                { type: 'array', items: { type: 'string' } },
                { type: 'object', properties: { a: { type: 'string' } } },
              ],
            },
          },
        },
        initialFormData: { c: { k: 1 } },
        omitExtraData: true,
      });

      await submitForm(node, user);

      expect(onError).not.toHaveBeenCalled();
      expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ formData: { c: { k: 1 } } }), expect.anything());
    },
  );

  it('omits on each change the data of a schema applying itself again through a dependencies entry the data activates (#6052)', async () => {
    // A submit validates the data, which recurses through the entry in the validator itself, so the change is checked
    const { onChange } = createFormComponent({
      schema: {
        $ref: '#/$defs/node',
        $defs: {
          node: {
            type: 'object',
            properties: { a: { type: 'string' } },
            dependencies: { a: { $ref: '#/$defs/node' } },
          },
        },
      },
      initialFormData: { a: '1', z: 'extra' },
      omitExtraData: true,
      liveOmit: 'onChange',
    });

    await user.type(screen.getByRole('textbox'), '2');

    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ formData: { a: '12' } }), 'root_a');
  });

  const closedObject = (key: string): RJSFSchema => ({
    type: 'object',
    properties: { [key]: { type: 'string' } },
    additionalProperties: false,
  });
  it.each<[string, RJSFSchema, object, string]>([
    [
      'an option inside an option, closed',
      {
        type: 'object',
        properties: { c: { oneOf: [{ oneOf: [closedObject('d'), closedObject('e')] }, { type: 'string' }] } },
      },
      { c: { e: 'x' } },
      '#root_c_e',
    ],
    [
      'a then closing the object to the keys it declares',
      {
        type: 'object',
        properties: { kind: { type: 'string' } },
        if: { properties: { kind: { const: 'a' } }, required: ['kind'] },
        then: { properties: { kind: {}, extra: { type: 'string' } }, additionalProperties: false },
      },
      { kind: 'a', extra: 'v' },
      '#root_extra',
    ],
  ])('submits the value the form shows under %s', async (_, schema, formData, shown) => {
    const { node, onSubmit } = createFormComponent({ schema, initialFormData: formData, omitExtraData: true });

    expect(node.querySelector(shown)).not.toBeNull();
    await submitForm(node, user);

    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ formData }), expect.anything());
  });

  const text = { type: 'string' } as const;
  const keyOption = (key: string): RJSFSchema => ({ properties: { [key]: text }, required: [key] });
  // Met by any data lacking `p`, so a submit dropping `p` would meet both options of a oneOf
  const extraKeyRejecter: RJSFSchema = { properties: { p: { properties: { b: { enum: ['y'] } } } } };
  const overlappingOptions: Record<string, RJSFSchema> = {
    a: {
      oneOf: [
        { properties: { a: { enum: ['x'] }, b: text }, required: ['b'] },
        { properties: { a: { enum: ['x', 'y'] }, c: text }, required: ['c'] },
      ],
    },
  };
  it.each<[string, RJSFSchema, object, typeof validator?]>([
    [
      'a dependencies entry in a then whose trigger only the object declares',
      {
        type: 'object',
        properties: { a: text },
        if: { properties: { a: { const: 'x' } } },
        then: { properties: { c: text }, dependencies: { a: { properties: { b: text }, required: ['b'] } } },
      },
      { a: 'x', b: '1', c: '2' },
    ],
    [
      'a dependencies entry in another entry whose trigger only the object declares',
      {
        type: 'object',
        properties: { a: text, q: text },
        dependencies: {
          a: { properties: { b: text }, dependencies: { q: { properties: { c: text }, required: ['c'] } } },
        },
      },
      { a: '1', q: '2', b: '3', c: '4' },
    ],
    [
      'a oneOf beside the anyOf the field renders',
      {
        type: 'object',
        properties: { a: text },
        oneOf: [keyOption('k'), keyOption('m')],
        anyOf: [keyOption('p'), keyOption('q')],
      },
      { a: 'x', k: '1', p: '2' },
    ],
    [
      'a dependencies oneOf two options of which accept the trigger',
      { type: 'object', properties: { a: text }, dependencies: overlappingOptions },
      { a: 'x', b: '1' },
    ],
    [
      'a dependentSchemas oneOf two options of which accept the trigger',
      { type: 'object', properties: { a: text }, dependentSchemas: overlappingOptions },
      { a: 'x', b: '1' },
      validator2020,
    ],
    [
      'a oneOf beside an anyOf, whose option the data meets takes extra keys',
      { type: 'object', anyOf: [{}], oneOf: [{ additionalProperties: true }, extraKeyRejecter] },
      { m: 1, p: { b: 2 } },
    ],
    [
      'a then offering a oneOf beside an anyOf, whose option the data meets takes extra keys',
      {
        type: 'object',
        if: { properties: { a: { const: 'x' } } },
        then: { anyOf: [{}], oneOf: [{ additionalProperties: true }, extraKeyRejecter] },
      },
      { m: 1, p: { b: 2 } },
    ],
    [
      'an object requiring a key it declares no property for',
      { type: 'object', properties: { a: text }, required: ['a', 'z'] },
      { a: 'x', z: 1 },
    ],
    [
      'a then declaring a property the object declares with no type as an object requiring a key it declares no property for',
      {
        type: 'object',
        properties: { k: text, c: {} },
        if: { properties: { k: { const: 'x' } } },
        then: { properties: { c: { type: 'object', properties: { a: text }, required: ['z'] } } },
      },
      { k: 'x', c: { a: '1', z: 1 } },
    ],
  ])('submits the valid data it loaded under %s', async (_, schema, formData, validatorOfDraft = validator) => {
    const { node, onSubmit, onError } = createFormComponent(
      { schema, initialFormData: formData, omitExtraData: true },
      validatorOfDraft,
    );

    await submitForm(node, user);

    expect(onError).not.toHaveBeenCalled();
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ formData }), expect.anything());
  });

  it("drops on submit a default the then's own additionalProperties: false rejects", async () => {
    const { node, onSubmit, onError } = createFormComponent({
      schema: {
        type: 'object',
        properties: { a: { type: 'string', default: '1' }, k: text },
        if: { properties: { k: { const: 'x' } }, required: ['k'] },
        then: { properties: { k: {}, b: text }, additionalProperties: false },
      },
      initialFormData: { k: 'x', b: '2' },
      omitExtraData: true,
    });

    await submitForm(node, user);

    expect(onError).not.toHaveBeenCalled();
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ formData: { k: 'x', b: '2' } }), expect.anything());
  });

  it('renders and submits the fields of an object property a then lists as true', async () => {
    const { node, onSubmit } = createFormComponent({
      schema: {
        type: 'object',
        properties: { k: text, c: { type: 'object', properties: { a: text } } },
        if: { properties: { k: { const: 'x' } } },
        then: { properties: { c: true } },
      },
      initialFormData: { k: 'x', c: { a: '1', z: 1 } },
      omitExtraData: true,
    });

    expect(node.querySelector('#root_c_a')).not.toBeNull();
    await submitForm(node, user);

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ formData: { k: 'x', c: { a: '1' } } }),
      expect.anything(),
    );
  });

  it("renders and submits the fields of a list's items a then lists as true", async () => {
    const { node, onSubmit } = createFormComponent({
      schema: {
        type: 'object',
        properties: { k: text, l: { type: 'array', items: { type: 'object', properties: { x: text } } } },
        if: { properties: { k: { const: 'x' } } },
        then: { properties: { l: { items: true } } },
      },
      initialFormData: { k: 'x', l: [{ x: '1', z: 1 }] },
      omitExtraData: true,
    });

    expect(node.querySelector('#root_l_0_x')).not.toBeNull();
    await submitForm(node, user);

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ formData: { k: 'x', l: [{ x: '1' }] } }),
      expect.anything(),
    );
  });

  it("renders and submits the fields of an extra key where a then's additionalProperties is true", async () => {
    const { node, onSubmit } = createFormComponent({
      schema: {
        type: 'object',
        properties: { k: text },
        additionalProperties: { type: 'object', properties: { q: text } },
        if: { properties: { k: { const: 'x' } } },
        then: { additionalProperties: true },
      },
      initialFormData: { k: 'x', e: { q: '1', z: 2 } },
      omitExtraData: true,
    });

    expect(node.querySelector('#root_e_q')).not.toBeNull();
    await submitForm(node, user);

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ formData: { k: 'x', e: { q: '1' } } }),
      expect.anything(),
    );
  });

  it.each<[string, RJSFSchema]>([
    ["a then's", { if: { properties: { a: { const: 'x' } }, required: ['a'] }, then: { unevaluatedProperties: true } }],
    ["a dependentSchemas entry's", { dependentSchemas: { a: { unevaluatedProperties: true } } }],
  ])(
    "renders, offers to add and submits an extra key the object's unevaluatedProperties: false rejects where %s unevaluatedProperties is true",
    async (_, branch) => {
      const { node, onSubmit, onError } = createFormComponent(
        {
          schema: { type: 'object', properties: { a: text }, unevaluatedProperties: false, ...branch },
          initialFormData: { a: 'x', extra: 1 },
          omitExtraData: true,
        },
        validator2020,
      );

      expect(node.querySelector('#root_extra')).not.toBeNull();
      expect(node.querySelectorAll('.rjsf-object-property-expand')).toHaveLength(1);
      await submitForm(node, user);

      expect(onError).not.toHaveBeenCalled();
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({ formData: { a: 'x', extra: 1 } }),
        expect.anything(),
      );
    },
  );

  it("keeps the items past a tuple where a then's unevaluatedItems is true, in rows the user removes to submit", async () => {
    const { node, onSubmit, onError } = createFormComponent(
      {
        schema: {
          type: 'object',
          properties: {
            l: {
              type: 'array',
              prefixItems: [text],
              unevaluatedItems: false,
              if: { minItems: 1 },
              then: { unevaluatedItems: true },
            },
          },
        },
        initialFormData: { l: ['1', 2] },
        omitExtraData: true,
      },
      validator2020,
    );

    expect(node.querySelector('.rjsf-unsupported-field')).toHaveTextContent('for field root_l_1:');
    await submitForm(node, user);

    expect(onSubmit).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalled();

    await user.click(elementOf(node, 'button[title="Remove"]', HTMLButtonElement));
    await submitForm(node, user);

    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ formData: { l: ['1'] } }), expect.anything());
  });

  const closingOwnKeys: [string, RJSFSchema][] = [
    [
      'a then',
      {
        if: { properties: { a: { const: 'x' } } },
        then: { properties: { a: true, e: true }, additionalProperties: false },
      },
    ],
    [
      'a dependencies entry',
      { dependencies: { a: { properties: { a: true, e: true }, additionalProperties: false } } },
    ],
    [
      'a then naming it by a pattern',
      {
        if: { properties: { a: { const: 'x' } } },
        then: { properties: { a: true }, patternProperties: { '^e': true }, additionalProperties: false },
      },
    ],
    ['an allOf entry', { allOf: [{ properties: { e: true } }] }],
  ];
  it.each(closingOwnKeys)(
    "renders and submits what the object's additionalProperties declares of a key %s names as true",
    async (_, branch) => {
      const { node, onSubmit, onError } = createFormComponent({
        schema: {
          type: 'object',
          properties: { a: text },
          additionalProperties: { type: 'object', properties: { q: text } },
          ...branch,
        },
        initialFormData: { a: 'x', e: { q: '1', z: 2 } },
        omitExtraData: true,
      });

      expect(node.querySelector('#root_e_q')).not.toBeNull();
      await submitForm(node, user);

      expect(onError).not.toHaveBeenCalled();
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({ formData: { a: 'x', e: { q: '1' } } }),
        expect.anything(),
      );
    },
  );

  it.each<[string, string, object]>([
    ["the object's own pattern", 'xyz', { r: '1', w: '2' }],
    ["the object's additionalProperties", 'xa', { r: '1', w: '2' }],
  ])(
    "renders and submits a key a closing then's true pattern matches by %s, as the validator reads it",
    async (_, key, value) => {
      const object = { type: 'object', properties: { r: text } } as const;
      const { node, onSubmit, onError } = createFormComponent({
        schema: {
          type: 'object',
          properties: { a: text },
          patternProperties: { '^xy': object },
          additionalProperties: object,
          if: { properties: { a: { const: 'x' } }, required: ['a'] },
          then: { properties: { a: true }, patternProperties: { '^x': true }, additionalProperties: false },
        },
        initialFormData: { a: 'x', [key]: value },
        omitExtraData: true,
      });

      expect(node.querySelector(`#root_${key}_r`)).not.toBeNull();
      expect(node.querySelector(`#root_${key}_w`)).toBeNull();
      await submitForm(node, user);

      expect(onError).not.toHaveBeenCalled();
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({ formData: { a: 'x', [key]: { r: '1' } } }),
        expect.anything(),
      );
    },
  );

  const ownSchemaBesideExtra: [string, RJSFSchema][] = [
    [
      'a then',
      {
        if: { properties: { a: { const: 'x' } }, required: ['a'] },
        then: { properties: { e: { type: 'object', properties: { r: text } } } },
      },
    ],
    ['an allOf entry', { allOf: [{ properties: { e: { type: 'object', properties: { r: text } } } }] }],
    [
      'an allOf entry beside one naming it as true',
      { allOf: [{ properties: { e: true } }, { properties: { e: { type: 'object', properties: { r: text } } } }] },
    ],
  ];
  it.each(ownSchemaBesideExtra)(
    "renders and submits what the object's additionalProperties declares of a key %s gives a schema of its own",
    async (_, branch) => {
      const { node, onSubmit, onError } = createFormComponent({
        schema: {
          type: 'object',
          properties: { a: text },
          additionalProperties: { type: 'object', properties: { q: text } },
          ...branch,
        },
        initialFormData: { a: 'x', e: { q: '1', r: '2', z: 2 } },
        omitExtraData: true,
      });

      expect(node.querySelector('#root_e_q')).not.toBeNull();
      expect(node.querySelector('#root_e_r')).not.toBeNull();
      await submitForm(node, user);

      expect(onError).not.toHaveBeenCalled();
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({ formData: { a: 'x', e: { q: '1', r: '2' } } }),
        expect.anything(),
      );
    },
  );

  const branchKey = (key: RJSFSchema | boolean): RJSFSchema => ({
    if: { properties: { a: { const: 'x' } }, required: ['a'] },
    then: { properties: { k: key } },
  });
  const extraField: RJSFSchema = { type: 'string', title: 'Extra', default: 'dd', readOnly: true };
  it.each<[string, RJSFSchema]>([
    ['a then', branchKey(text)],
    ['an allOf entry', { allOf: [{ properties: { k: text } }] }],
  ])(
    "renders a key %s declares by the object's additionalProperties too: its title, its default and read-only",
    async (_, branch) => {
      const { node, onSubmit } = createFormComponent({
        schema: { type: 'object', properties: { a: text }, additionalProperties: extraField, ...branch },
        initialFormData: { a: 'x' },
      });

      const input = screen.getByRole('textbox', { name: 'Extra' });
      expect(input).toHaveValue('dd');
      expect(input).toHaveAttribute('readonly');
      await submitForm(node, user);

      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({ formData: { a: 'x', k: 'dd' } }),
        expect.anything(),
      );
    },
  );

  it.each<[string, RJSFSchema]>([
    ['a then', branchKey({ type: 'string', title: 'Own', default: 'own' })],
    ['an allOf entry', { allOf: [{ properties: { k: { type: 'string', title: 'Own', default: 'own' } } }] }],
  ])(
    "renders a key %s declares by its own title and default over the object's additionalProperties'",
    async (_, branch) => {
      const { node, onSubmit } = createFormComponent({
        schema: { type: 'object', properties: { a: text }, additionalProperties: extraField, ...branch },
        initialFormData: { a: 'x' },
      });

      expect(screen.getByRole('textbox', { name: 'Own' })).toHaveValue('own');
      await submitForm(node, user);

      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({ formData: { a: 'x', k: 'own' } }),
        expect.anything(),
      );
    },
  );

  it.each<[string, RJSFSchema]>([
    ['a then', branchKey({ type: 'object', properties: { q: { type: 'string', title: 'Own', default: 'own' } } })],
    [
      'an allOf entry',
      {
        allOf: [
          {
            properties: { k: { type: 'object', properties: { q: { type: 'string', title: 'Own', default: 'own' } } } },
          },
        ],
      },
    ],
  ])(
    "renders what a key %s declares below it by its own title and default over the object's additionalProperties'",
    async (_, branch) => {
      const { node, onSubmit } = createFormComponent({
        schema: {
          type: 'object',
          properties: { a: text },
          additionalProperties: {
            type: 'object',
            properties: { q: { type: 'string', title: 'Extra', default: 'dd' } },
          },
          ...branch,
        },
        initialFormData: { a: 'x' },
      });

      expect(screen.getByRole('textbox', { name: 'Own' })).toHaveValue('own');
      await submitForm(node, user);

      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({ formData: { a: 'x', k: { q: 'own' } } }),
        expect.anything(),
      );
    },
  );

  const ownK: RJSFSchema = { type: 'string', title: 'Own', default: 'own', readOnly: false };
  it.each<[string, RJSFSchema, ValidatorType]>([
    ['a then', branchKey(text), validator],
    ['a dependencies entry', { dependencies: { a: { properties: { k: text } } } }, validator],
    ['a dependentSchemas entry', { dependentSchemas: { a: { properties: { k: text } } } }, validator2020],
  ])(
    "renders a key an allOf entry and %s declare by the entry's title and default over the object's additionalProperties', read-only as that makes it",
    async (_, branch, formValidator) => {
      const { node, onSubmit } = createFormComponent(
        {
          schema: {
            type: 'object',
            properties: { a: text },
            additionalProperties: extraField,
            allOf: [{ properties: { k: ownK } }],
            ...branch,
          },
          initialFormData: { a: 'x' },
        },
        formValidator,
      );

      const input = screen.getByRole('textbox', { name: 'Own' });
      expect(input).toHaveValue('own');
      expect(input).toHaveAttribute('readonly');
      await submitForm(node, user);

      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({ formData: { a: 'x', k: 'own' } }),
        expect.anything(),
      );
    },
  );

  it.each<[string, RJSFSchema]>([
    ["a then's additionalProperties", { ...branchKey(text), then: { additionalProperties: extraField } }],
    ["a then's pattern", { ...branchKey(text), then: { patternProperties: { '^k': extraField } } }],
    ["a dependencies entry's additionalProperties", { dependencies: { a: { additionalProperties: extraField } } }],
    ["the object's pattern", { patternProperties: { '^k': extraField } }],
  ])(
    'renders a key the object declares by its own title and default over %s, read-only as that makes it',
    async (_, branch) => {
      const { node, onSubmit } = createFormComponent({
        schema: { type: 'object', properties: { a: text, k: ownK }, ...branch },
        initialFormData: { a: 'x' },
      });

      const input = screen.getByRole('textbox', { name: 'Own' });
      expect(input).toHaveValue('own');
      expect(input).toHaveAttribute('readonly');
      await submitForm(node, user);

      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({ formData: { a: 'x', k: 'own' } }),
        expect.anything(),
      );
    },
  );

  const nestedQ = (title: string, fill: string): RJSFSchema => ({
    type: 'object',
    properties: { q: { type: 'string', title, default: fill } },
  });
  it.each<[string, RJSFSchema]>([
    ["a then's pattern", { ...branchKey(text), then: { patternProperties: { '^k': nestedQ('Pattern q', 'pd') } } }],
    [
      "a then's additionalProperties",
      { ...branchKey(text), then: { properties: { a: {} }, additionalProperties: nestedQ('Extra q', 'ed') } },
    ],
  ])('renders and fills a key below one the object declares by the object, over %s', async (_, branch) => {
    const { node, onSubmit } = createFormComponent({
      schema: { type: 'object', properties: { a: text, k: nestedQ('Own q', 'od') }, ...branch },
      initialFormData: { a: 'x' },
    });

    expect(screen.getByRole('textbox', { name: 'Own q' })).toHaveValue('od');
    await submitForm(node, user);

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ formData: { a: 'x', k: { q: 'od' } } }),
      expect.anything(),
    );
  });

  it("renders a key an allOf entry declares by its own title and default over the object's pattern it matches", () => {
    createFormComponent({
      schema: {
        type: 'object',
        properties: { a: text },
        patternProperties: { '^k': extraField },
        allOf: [{ properties: { k: { type: 'string', title: 'Own', default: 'own' } } }],
      },
      initialFormData: { a: 'x' },
    });

    expect(screen.getByRole('textbox', { name: 'Own' })).toHaveValue('own');
  });

  it.each<[string, RJSFSchema, ValidatorType]>([
    ['a then', branchKey(true), validator],
    ['an else', { if: { properties: { a: { const: 'y' } } }, else: { properties: { k: true } } }, validator],
    ['a dependencies entry', { dependencies: { a: { properties: { k: true } } } }, validator],
    ['a dependentSchemas entry', { dependentSchemas: { a: { properties: { k: true } } } }, validator2020],
    ['an allOf entry', { allOf: [{ properties: { k: true } }] }, validator],
  ])(
    "renders a key %s names as true by the object's additionalProperties: its title, its default and read-only",
    async (_, branch, formValidator) => {
      const { node, onSubmit } = createFormComponent(
        {
          schema: { type: 'object', properties: { a: text }, additionalProperties: extraField, ...branch },
          initialFormData: { a: 'x' },
        },
        formValidator,
      );

      const input = screen.getByRole('textbox', { name: 'Extra' });
      expect(input).toHaveValue('dd');
      expect(input).toHaveAttribute('readonly');
      await submitForm(node, user);

      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({ formData: { a: 'x', k: 'dd' } }),
        expect.anything(),
      );
    },
  );

  it("renders a key only an option declares by the option alone, filling no default of the object's additionalProperties", async () => {
    const { node, onSubmit, onError } = createFormComponent({
      schema: {
        type: 'object',
        properties: { a: text },
        additionalProperties: extraField,
        oneOf: [
          { properties: { k: { type: 'string', title: 'K', format: 'email' } } },
          { properties: { m: text }, required: ['m'] },
        ],
      },
      initialFormData: { a: 'x' },
      omitExtraData: true,
      noHtml5Validate: true,
    });

    const input = screen.getByRole('textbox', { name: 'K' });
    expect(input).toHaveValue('');
    expect(input).not.toHaveAttribute('readonly');
    await submitForm(node, user);

    expect(onError).not.toHaveBeenCalled();
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ formData: { a: 'x' } }), expect.anything());
  });

  const requiringExtra: RJSFSchema = { type: 'object', properties: { q: text }, required: ['q'] };
  it.each<[string, RJSFSchema, ValidatorType]>([
    ['a then', { ...branchKey({}), then: { properties: { a: {} }, additionalProperties: requiringExtra } }, validator],
    [
      'a dependencies entry',
      { dependencies: { a: { properties: { a: {} }, additionalProperties: requiringExtra } } },
      validator,
    ],
    [
      'a dependentSchemas entry',
      { dependentSchemas: { a: { properties: { a: {} }, additionalProperties: requiringExtra } } },
      validator2020,
    ],
  ])(
    'renders and submits untouched what the additionalProperties of %s declares of a property the object declares',
    async (_, branch, formValidator) => {
      const { node, onSubmit, onError } = createFormComponent(
        {
          schema: {
            type: 'object',
            properties: { a: text, e: { type: 'object', properties: { r: text } } },
            ...branch,
          },
          initialFormData: { a: 'x', e: { q: '1', r: '2' } },
          omitExtraData: true,
        },
        formValidator,
      );

      expect(node.querySelector('#root_e_q')).toHaveValue('1');
      await submitForm(node, user);

      expect(onError).not.toHaveBeenCalled();
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({ formData: { a: 'x', e: { q: '1', r: '2' } } }),
        expect.anything(),
      );
    },
  );

  it.each(ownSchemaBesideExtra)(
    "fills the defaults the object's additionalProperties declares below a key %s gives a schema of its own",
    async (_, branch) => {
      const { node, onSubmit, onError } = createFormComponent({
        schema: {
          type: 'object',
          properties: { a: text },
          additionalProperties: { type: 'object', properties: { q: { type: 'string', default: 'd' } } },
          ...branch,
        },
        initialFormData: { a: 'x' },
        omitExtraData: true,
      });

      expect(node.querySelector('#root_e_q')).toHaveValue('d');
      await submitForm(node, user);

      expect(onError).not.toHaveBeenCalled();
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({ formData: { a: 'x', e: { q: 'd' } } }),
        expect.anything(),
      );
    },
  );

  it.each<[string, RJSFSchema]>([
    ['alone', {}],
    ['beside a type', { type: 'object' }],
  ])(
    "renders and submits what the object's additionalProperties declares of a key a then gives a schema of its own, the object a $ref %s",
    async (_, beside) => {
      const object: RJSFSchema = {
        type: 'object',
        properties: { a: text },
        additionalProperties: { type: 'object', properties: { q: text } },
        if: { properties: { a: { const: 'x' } }, required: ['a'] },
        then: { properties: { e: { type: 'object', properties: { r: text } } } },
      };
      const { node, onSubmit, onError } = createFormComponent({
        schema: { ...beside, $defs: { object }, $ref: '#/$defs/object' },
        initialFormData: { a: 'x', e: { q: '1', r: '2', z: 2 } },
        omitExtraData: true,
      });

      expect(node.querySelector('#root_e_q')).not.toBeNull();
      await submitForm(node, user);

      expect(onError).not.toHaveBeenCalled();
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({ formData: { a: 'x', e: { q: '1', r: '2' } } }),
        expect.anything(),
      );
    },
  );

  it("renders and submits an extra key by the object's own unevaluatedProperties schema under a then's unevaluatedProperties of true", async () => {
    const { node, onSubmit, onError } = createFormComponent(
      {
        schema: {
          type: 'object',
          properties: { a: text },
          unevaluatedProperties: { type: 'object', properties: { q: text } },
          if: { properties: { a: { const: 'x' } }, required: ['a'] },
          then: { unevaluatedProperties: true },
        },
        initialFormData: { a: 'x', e: { q: '1', z: 2 } },
        omitExtraData: true,
      },
      validator2020,
    );

    expect(node.querySelector('#root_e_q')).not.toBeNull();
    await submitForm(node, user);

    expect(onError).not.toHaveBeenCalled();
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ formData: { a: 'x', e: { q: '1' } } }),
      expect.anything(),
    );
  });

  it("offers to add a key only where the object's own additionalProperties takes it, under a then's additionalProperties of true", () => {
    const addButtons = (additionalProperties: false | { type: 'string' }) => {
      const { node } = createFormComponent({
        schema: {
          type: 'object',
          properties: { k: text },
          additionalProperties,
          if: { properties: { k: { const: 'x' } } },
          then: { additionalProperties: true },
        },
        initialFormData: { k: 'x' },
      });
      return node.querySelectorAll('.rjsf-object-property-expand').length;
    };

    expect(addButtons(false)).toBe(0);
    expect(addButtons({ type: 'string' })).toBe(1);
  });

  it('drops on submit what a dependencies entry declares where the data holds its key as undefined', async () => {
    const { node, onSubmit, onError } = createFormComponent({
      schema: {
        type: 'object',
        properties: { a: text },
        additionalProperties: false,
        dependencies: { a: { properties: { b: text } } },
      },
      initialFormData: { a: undefined, b: '1' },
      omitExtraData: true,
    });

    expect(node.querySelector('#root_b')).toBeNull();
    await submitForm(node, user);

    expect(onError).not.toHaveBeenCalled();
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ formData: {} }), expect.anything());
  });

  it.each<[string, object]>([
    ['beside an empty field', { inner: { b: undefined, a: '' } }],
    ['alone', { inner: { b: undefined } }],
  ])(
    'drops on submit an optional object holding a key only its required names as undefined, %s',
    async (_, initialFormData) => {
      const { node, onSubmit, onError } = createFormComponent({
        schema: {
          type: 'object',
          properties: { inner: { type: 'object', properties: { a: text }, required: ['b'] } },
        },
        initialFormData,
        omitExtraData: true,
      });

      await submitForm(node, user);

      expect(onError).not.toHaveBeenCalled();
      expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ formData: {} }), expect.anything());
    },
  );

  it.each<[string, RJSFSchema]>([
    [
      'a then',
      {
        if: { properties: { a: { const: '1' } }, required: ['a'] },
        then: { properties: { xa: true }, required: ['xa'] },
      },
    ],
    ['a dependencies entry', { dependencies: { a: { properties: { xa: true }, required: ['xa'] } } }],
  ])(
    "renders and submits a required key %s names as true by the object's own pattern under its additionalProperties: false",
    async (_, branch) => {
      const { node, onSubmit, onError } = createFormComponent({
        schema: {
          type: 'object',
          properties: { a: text },
          patternProperties: { '^x': { type: 'string', title: 'Pat' } },
          additionalProperties: false,
          ...branch,
        },
        initialFormData: { a: '1' },
        omitExtraData: true,
      });

      const input = elementOf(node, '#root_xa', HTMLInputElement);
      expect(node.querySelector('label[for="root_xa"]')).toHaveTextContent('Pat*');
      await user.type(input, 'v');
      await submitForm(node, user);

      expect(onError).not.toHaveBeenCalled();
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({ formData: { a: '1', xa: 'v' } }),
        expect.anything(),
      );
    },
  );

  it("labels a key only an option merged beside dependencies declares below a property by the option, not the property's additionalProperties", async () => {
    const { node, onSubmit } = createFormComponent({
      schema: {
        type: 'object',
        properties: {
          t: text,
          p: { type: 'object', additionalProperties: { type: 'string', default: 'dd', title: 'Extra' } },
        },
        dependencies: {},
        oneOf: [{ properties: { p: { properties: { k: text } } } }],
      },
      initialFormData: { t: '1' },
      omitExtraData: true,
    });

    expect(node.querySelector('label[for="root_p_k"]')).toHaveTextContent('k');
    expect(node.querySelector('#root_p_k')).toHaveValue('');
    await submitForm(node, user);

    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ formData: { t: '1' } }), expect.anything());
  });

  it.each<[string, RJSFSchema | boolean]>([
    ['true', true],
    ['{}', {}],
  ])(
    "renders a property the object declares as %s by a then's own additionalProperties, as it fills it",
    async (_, declaration) => {
      const { node, onSubmit, onError } = createFormComponent({
        schema: {
          type: 'object',
          properties: { a: text, k: declaration },
          if: { properties: { a: { const: '1' } }, required: ['a'] },
          then: {
            properties: { a: text },
            additionalProperties: { type: 'number', title: 'N', minimum: 10, default: 7 },
          },
        },
        initialFormData: { a: '1' },
        omitExtraData: true,
      });

      const input = screen.getByRole('textbox', { name: 'N' });
      expect(input).toHaveValue('7');
      await user.clear(input);
      await user.type(input, '12');
      await submitForm(node, user);

      expect(onError).not.toHaveBeenCalled();
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({ formData: { a: '1', k: 12 } }),
        expect.anything(),
      );
    },
  );

  it.each<[string, RJSFSchema | boolean]>([
    ['true', true],
    ['{}', {}],
  ])(
    "submits only the keys a then's own additionalProperties renders of a property the object declares as %s",
    async (_, declaration) => {
      const { node, onSubmit, onError } = createFormComponent({
        schema: {
          type: 'object',
          properties: { a: text, k: declaration },
          if: { properties: { a: { const: 'x' } }, required: ['a'] },
          then: {
            properties: { a: text },
            additionalProperties: { type: 'object', properties: { q: text } },
          },
        },
        initialFormData: { a: 'x', k: { q: '1', z: '2' } },
        omitExtraData: true,
      });

      expect(node.querySelector('#root_k_q')).toHaveValue('1');
      expect(node.querySelector('#root_k_z')).toBeNull();
      await submitForm(node, user);

      expect(onError).not.toHaveBeenCalled();
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({ formData: { a: 'x', k: { q: '1' } } }),
        expect.anything(),
      );
    },
  );

  const aDep: RJSFSchema = {
    oneOf: [{ properties: { a: { enum: ['1'] }, b: text } }, { properties: { a: { enum: ['2'] }, c: text } }],
  };
  const aDepHoldings: [string, RJSFSchema][] = [
    ['inline', aDep],
    ['through $ref', { $ref: '#/definitions/aDep' }],
    ['in an allOf', { allOf: [aDep] }],
    ['in an allOf through $ref', { allOf: [{ $ref: '#/definitions/aDep' }] }],
    ['through a $ref to an allOf', { $ref: '#/definitions/aDepAll' }],
  ];
  it.each(
    (
      [
        ['dependencies', validator],
        ['dependentSchemas', validator2020],
      ] as const
    ).flatMap(([keyword, formValidator]) =>
      aDepHoldings.map(([holding, entry]) => [keyword, holding, formValidator, entry] as const),
    ),
  )(
    'keeps the key a %s oneOf (%s) is keyed on under liveOmit where the object declares no properties, so the field it shows stays',
    async (keyword, _holding, formValidator, entry) => {
      const { node, onSubmit, onError } = createFormComponent(
        {
          schema: {
            type: 'object',
            definitions: { aDep, aDepAll: { allOf: [{ $ref: '#/definitions/aDep' }] } },
            [keyword]: { a: entry },
          },
          initialFormData: { a: '1', b: 'x' },
          omitExtraData: true,
          liveOmit: 'onChange',
        },
        formValidator,
      );

      await user.type(elementOf(node, '#root_b', HTMLInputElement), 'y');
      expect(node.querySelector('#root_b')).toHaveValue('xy');
      await submitForm(node, user);

      expect(onError).not.toHaveBeenCalled();
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({ formData: { a: '1', b: 'xy' } }),
        expect.anything(),
      );
    },
  );

  it('submits loaded data whose extra key keeps it off a oneOf option, as loaded (#6096)', async () => {
    const { node, onSubmit, onError } = createFormComponent({
      schema: {
        type: 'object',
        properties: { a: { type: 'string' } },
        oneOf: [{ properties: { a: {} }, required: ['a'], additionalProperties: false }, {}],
      },
      initialFormData: { a: 'x', z: 1 },
      omitExtraData: true,
    });

    await submitForm(node, user);

    expect(onError).not.toHaveBeenCalled();
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ formData: { a: 'x', z: 1 } }), expect.anything());
  });

  it('keeps such a key under liveOmit while a required field is still empty, and submits it once filled (#6096)', async () => {
    const { node, onChange, onSubmit, onError } = createFormComponent({
      schema: {
        type: 'object',
        properties: { name: { type: 'string' }, a: { type: 'string' } },
        required: ['name'],
        oneOf: [{ properties: { name: {}, a: {} }, required: ['a'], additionalProperties: false }, {}],
      },
      initialFormData: { a: 'x', z: 1 },
      omitExtraData: true,
      liveOmit: 'onChange',
      noHtml5Validate: true,
    });

    await user.type(elementOf(node, '#root_a'), 'y');

    expect(onChange.mock.lastCall?.[0].formData).toEqual({ a: 'xy', z: 1 });

    await user.type(elementOf(node, '#root_name'), 'n');
    await submitForm(node, user);

    expect(onError).not.toHaveBeenCalled();
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ formData: { name: 'n', a: 'xy', z: 1 } }),
      expect.anything(),
    );
  });

  it('blocks the submit, as before, where the oneOf needs a value pruned below its object (#6096)', async () => {
    const { node, onSubmit, onError } = createFormComponent({
      schema: {
        type: 'object',
        properties: { o: { type: 'object', properties: { p: { type: 'string' } } } },
        oneOf: [{ properties: { o: { properties: { p: {} }, additionalProperties: false } } }, {}],
      },
      initialFormData: { junk: 1, o: { p: 'x', j: 2 } },
      omitExtraData: true,
    });

    await submitForm(node, user);

    expect(onSubmit).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalled();
  });

  it('puts back no value that makes an array match an option its field does not show (#6096)', async () => {
    const { node, onSubmit, onError } = createFormComponent({
      schema: {
        type: 'object',
        properties: {
          p: {
            type: 'array',
            oneOf: [
              {
                title: 'LA',
                items: {
                  type: 'object',
                  properties: { x: { type: 'string' } },
                  required: ['x'],
                  not: { required: ['y'] },
                },
              },
              {
                title: 'LB',
                items: { type: 'object', properties: { y: { type: 'string' } }, required: ['y'] },
              },
            ],
          },
        },
      },
      initialFormData: { p: [{ x: 'abc', y: 'q' }] },
      omitExtraData: true,
      noHtml5Validate: true,
    });

    await user.clear(elementOf(node, '#root_p_0_y'));
    await submitForm(node, user);

    expect(onSubmit).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalled();
  });

  describe('omits as main where the form reports no error the omit adds (#6096)', () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: { a: { type: 'string' } },
      required: ['a'],
      oneOf: [{ properties: { a: {} }, additionalProperties: false }, {}],
    };
    it.each<[string, Partial<FormProps>]>([
      // oxlint-disable-next-line typescript/no-deprecated -- exercises the deprecated `noValidate` prop
      ['under noValidate', { noValidate: true }],
      [
        'with a transformErrors that drops the oneOf error',
        { transformErrors: (errors) => errors.filter(({ name }) => name !== 'oneOf') },
      ],
    ])('%s', async (_, props) => {
      const { node, onSubmit } = createFormComponent({
        schema,
        initialFormData: { a: 'x', z: 1 },
        omitExtraData: true,
        ...props,
      });

      await submitForm(node, user);

      expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ formData: { a: 'x' } }), expect.anything());
    });
  });

  it('keeps a key under liveOmit while a required field of the option shown is still empty (#6096)', async () => {
    const { node, onChange, onSubmit, onError } = createFormComponent({
      schema: {
        type: 'object',
        oneOf: [
          {
            title: 'L',
            properties: {
              name: { type: 'string' },
              o: {
                type: 'object',
                properties: { a: { type: 'string' } },
                oneOf: [{ properties: { a: {} }, required: ['a'], additionalProperties: false }, {}],
              },
            },
            required: ['name'],
          },
          { title: 'q', properties: { q: { type: 'string' } }, required: ['q'] },
        ],
      },
      initialFormData: { o: { a: 'x', z: 1 } },
      omitExtraData: true,
      liveOmit: 'onChange',
      noHtml5Validate: true,
    });

    await user.type(elementOf(node, '#root_o_a'), 'y');

    expect(onChange.mock.lastCall?.[0].formData).toEqual({ o: { a: 'xy', z: 1 } });

    await user.type(elementOf(node, '#root_name'), 'n');
    await submitForm(node, user);

    expect(onError).not.toHaveBeenCalled();
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ formData: { name: 'n', o: { a: 'xy', z: 1 } } }),
      expect.anything(),
    );
  });

  it('drops under liveOmit the data of an option the field does not show, though that option requires it (#6096)', async () => {
    const string: RJSFSchema = { type: 'string' };
    const { node, onChange } = createFormComponent({
      schema: {
        type: 'object',
        oneOf: [
          { title: 'A', properties: { q: string, r: string }, required: ['q', 'r'] },
          { title: 'B', properties: { y: string, w: string }, required: ['y', 'w'] },
        ],
      },
      initialFormData: { q: 'old', y: 'n', w: 'm' },
      omitExtraData: true,
      liveOmit: 'onChange',
      noHtml5Validate: true,
    });

    await user.clear(elementOf(node, '#root_w'));

    expect(onChange.mock.lastCall?.[0].formData).toEqual({ y: 'n' });
  });

  it('keeps a key the oneOf needs where an anyOf option it does not show matches too (#6096)', async () => {
    const { node, onSubmit, onError } = createFormComponent({
      schema: {
        type: 'object',
        properties: { a: { type: 'string' } },
        anyOf: [
          { title: 'A', required: ['a'] },
          { title: 'B', required: ['z'] },
        ],
        oneOf: [{ properties: { a: {} }, required: ['a'], additionalProperties: false }, {}],
      },
      initialFormData: { a: 'x', z: 1 },
      omitExtraData: true,
    });

    await submitForm(node, user);

    expect(onError).not.toHaveBeenCalled();
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ formData: { a: 'x', z: 1 } }), expect.anything());
  });

  it('keeps no key that would make the data match an option other than the one shown (#6096)', async () => {
    const { node, onSubmit, onError } = createFormComponent({
      schema: {
        type: 'object',
        oneOf: [
          { title: 'A', properties: { x: { type: 'string' } }, required: ['x'], not: { required: ['y'] } },
          { title: 'B', properties: { y: { type: 'string' } }, required: ['y'] },
        ],
      },
      initialFormData: { x: 'abc', y: 'q' },
      omitExtraData: true,
      noHtml5Validate: true,
    });
    expect(elementOf(node, '#root__oneof_select')).toHaveValue('1');

    await user.clear(elementOf(node, '#root_y'));
    await submitForm(node, user);

    expect(onSubmit).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalled();
  });

  describe('keeps no key that would make the data match an option other than one shown at the place (#6096)', () => {
    const A: RJSFSchema = {
      title: 'A',
      properties: { x: { type: 'string' } },
      required: ['x'],
      not: { required: ['y'] },
    };
    const B: RJSFSchema = { title: 'B', properties: { y: { type: 'string' } }, required: ['y'] };
    it.each<[string, RJSFSchema, string]>([
      [
        'an anyOf the field shows beside a oneOf',
        {
          type: 'object',
          anyOf: [A, B],
          oneOf: [{ required: ['x'], not: { required: ['y'] } }, { required: ['y'] }],
        },
        '#root__anyof_select',
      ],
      [
        'a oneOf inside the option the field shows',
        {
          type: 'object',
          oneOf: [
            { title: 'Outer', oneOf: [A, B] },
            { title: 'Q', properties: { q: { type: 'string' } }, required: ['q'] },
          ],
        },
        '#root__oneof_select',
      ],
    ])('for %s', async (_, schema, select) => {
      const { node, onSubmit, onError } = createFormComponent({
        schema,
        initialFormData: { x: 'abc', y: 'q' },
        omitExtraData: true,
        noHtml5Validate: true,
      });
      expect(elementOf(node, select)).toBeInTheDocument();

      await user.clear(elementOf(node, '#root_y'));
      await submitForm(node, user);

      expect(onSubmit).not.toHaveBeenCalled();
      expect(onError).toHaveBeenCalled();
    });

    const closed: RJSFSchema = { properties: { a: {} }, additionalProperties: false };
    it.each<[string, RJSFSchema, object, string]>([
      [
        'a list shown on an object above',
        {
          type: 'object',
          properties: {
            o: {
              type: 'object',
              properties: { a: { type: 'string' } },
              oneOf: [{ ...closed, required: ['a'] }, {}],
            },
          },
          oneOf: [
            {
              title: 'A',
              properties: { o: { properties: { z: { type: 'string' } }, required: ['z'] } },
              required: ['o'],
              not: { required: ['y'] },
            },
            B,
          ],
        },
        { o: { a: 'x', z: 'zz' }, y: 'q' },
        '#root_y',
      ],
      [
        'a list shown on an object below',
        {
          type: 'object',
          properties: { a: { type: 'string' }, p: { type: 'object', oneOf: [A, B] } },
          oneOf: [closed, {}],
        },
        { a: 'x', p: { x: 'abc', y: 'q' } },
        '#root_p_y',
      ],
      [
        'a list with a discriminator',
        {
          type: 'object',
          properties: { kind: { type: 'string' } },
          discriminator: { propertyName: 'kind' },
          oneOf: [
            A,
            {
              title: 'B',
              properties: { kind: { const: 'b' }, y: { type: 'string' } },
              required: ['kind', 'y'],
            },
          ],
        },
        { kind: 'b', x: 'abc', y: 'q' },
        '#root_y',
      ],
      [
        'a list shown on an array above',
        {
          type: 'object',
          properties: {
            p: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  o: {
                    type: 'object',
                    properties: { a: { type: 'string' } },
                    oneOf: [{ ...closed, required: ['a'] }, {}],
                  },
                },
              },
              oneOf: [
                { title: 'A', items: { properties: { o: { required: ['z'] } }, not: { required: ['y'] } } },
                { title: 'B', items: { properties: { y: { type: 'string' } }, required: ['y'] } },
              ],
            },
          },
        },
        { p: [{ o: { a: 'x', z: 'zz' }, y: 'q' }] },
        '#root_p_0_y',
      ],
    ])('for %s', async (_, schema, initialFormData, cleared) => {
      const { node, onSubmit, onError } = createFormComponent({
        schema,
        initialFormData,
        omitExtraData: true,
        noHtml5Validate: true,
      });

      await user.clear(elementOf(node, cleared));
      await submitForm(node, user);

      expect(onSubmit).not.toHaveBeenCalled();
      expect(onError).toHaveBeenCalled();
    });
  });

  it('submits data holding a function once a oneOf object loses a key (#6096)', async () => {
    const f = () => 1;
    const { node, onSubmit, onError } = createFormComponent({
      schema: {
        type: 'object',
        properties: { a: { type: 'string' }, f: {} },
        oneOf: [{ required: ['a'] }, { required: ['b'] }],
      },
      initialFormData: { a: 'x', f, z: 1 },
      omitExtraData: true,
    });

    await submitForm(node, user);

    expect(onError).not.toHaveBeenCalled();
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ formData: { a: 'x', f } }), expect.anything());
  });

  it('drops a key whose drop leaves the data valid, under a oneOf only a then of the parent brings in', async () => {
    const { node, onSubmit, onError } = createFormComponent({
      schema: {
        type: 'object',
        properties: { o: { type: 'object', properties: { a: { type: 'string' } } } },
        if: { required: ['t'] },
        then: {
          properties: { o: { oneOf: [{ properties: { a: {} }, additionalProperties: false }, {}] } },
        },
        else: { properties: { o: { properties: { a: {} }, additionalProperties: false } } },
      },
      initialFormData: { t: 1, o: { a: 'x', z: 1 } },
      omitExtraData: true,
    });

    await submitForm(node, user);

    expect(onError).not.toHaveBeenCalled();
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ formData: { o: { a: 'x' } } }), expect.anything());
  });
});

describe('omitExtraData prunes empty optional objects', () => {
  // Schema with an optional nested object whose inner field is required
  const schema: RJSFSchema = {
    type: 'object',
    properties: {
      name: { type: 'string' },
      address: {
        type: 'object',
        properties: {
          street: { type: 'string' },
        },
      },
    },
    required: ['name'],
  };

  it('prunes an empty optional object on submit when omitExtraData is true', async () => {
    const { node, onSubmit } = createFormComponent({
      schema,
      initialFormData: { name: 'Alice', address: {} },
      omitExtraData: true,
    });

    await submitForm(node, user);

    expectToHaveBeenCalledWithFormData(onSubmit, { name: 'Alice' }, true);
  });

  it('does not prune a required object even when all its fields are empty', async () => {
    const requiredAddressSchema: RJSFSchema = {
      type: 'object',
      properties: {
        name: { type: 'string' },
        address: {
          type: 'object',
          properties: {
            street: { type: 'string' },
          },
        },
      },
      required: ['name', 'address'],
    };

    const { node, onSubmit } = createFormComponent({
      schema: requiredAddressSchema,
      initialFormData: { name: 'Alice', address: {} },
      omitExtraData: true,
    });

    await submitForm(node, user);

    expectToHaveBeenCalledWithFormData(onSubmit, { name: 'Alice', address: {} }, true);
  });

  it('keeps an optional object when it has a non-empty field', async () => {
    const { node, onSubmit } = createFormComponent({
      schema,
      initialFormData: { name: 'Alice', address: { street: '123 Main St' } },
      omitExtraData: true,
    });

    await submitForm(node, user);

    expectToHaveBeenCalledWithFormData(onSubmit, { name: 'Alice', address: { street: '123 Main St' } }, true);
  });

  it('prunes an empty optional object on change when omitExtraData and liveOmit are true', async () => {
    const { node, onChange } = createFormComponent({
      schema,
      initialFormData: { name: 'Alice', address: { street: 'value' } },
      omitExtraData: true,
      liveOmit: 'onChange',
    });

    await user.clear(node.querySelector('#root_address_street')!);

    expectToHaveBeenCalledWithFormData(onChange, { name: 'Alice' }, 'root_address_street');
  });

  it('prunes an empty optional object on blur when omitExtraData is true and liveOmit is onBlur', async () => {
    const { node, onChange } = createFormComponent({
      schema,
      initialFormData: { name: 'Alice', address: { street: 'value' } },
      omitExtraData: true,
      liveOmit: 'onBlur',
    });

    const streetInput = node.querySelector<HTMLInputElement>('#root_address_street')!;

    await user.clear(streetInput);
    await user.tab();

    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ formData: { name: 'Alice' } }),
      'root_address_street',
    );
  });
});

describe('Async errors', () => {
  it('should render the async errors', () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        foo: { type: 'string' },
        candy: {
          type: 'object',
          properties: {
            bar: { type: 'string' },
          },
        },
      },
    };

    const extraErrors = {
      foo: {
        __errors: ['some error that got added as a prop'],
      },
      candy: {
        bar: {
          __errors: ['some other error that got added as a prop'],
        },
      },
    };

    const { node } = createFormComponent({ schema, extraErrors });

    expect(node.querySelectorAll('.rjsf-error-detail li')).toHaveLength(2);
  });

  it('should not block form submission when extraErrorsAreWarnings is set', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        foo: { type: 'string' },
      },
    };

    const extraErrors = {
      foo: {
        __errors: ['some error that got added as a prop'],
      },
    };

    const { node, onSubmit } = createFormComponent({ schema, extraErrors, extraErrorsAreWarnings: true });
    await submitForm(node, user);
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('should block form submission by default when extraErrors are present', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        foo: { type: 'string' },
      },
    };

    const extraErrors = {
      foo: {
        __errors: ['some error that got added as a prop'],
      },
    };

    const onError = vi.fn();
    const { node, onSubmit } = createFormComponent({ schema, extraErrors, onError });
    await submitForm(node, user);
    expect(onSubmit).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalled();
  });

  it('should reset when props extraErrors changes and noValidate is true', () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        foo: { type: 'string' },
      },
    };

    const extraErrors = {
      foo: {
        __errors: ['foo'],
      },
    };

    const props: NoValFormProps = {
      schema,
      // oxlint-disable-next-line typescript/no-deprecated -- exercises the deprecated `noValidate` prop
      noValidate: true,
    };

    const { node, rerender } = createFormComponent({
      ...props,
      extraErrors,
    });
    expect(fieldErrorsById(node)).toEqual({ root_foo: ['foo'] });

    rerender({
      ...props,
      extraErrors: {},
    });

    expect(fieldErrorsById(node)).toEqual({});
    expect(errorListMessages(node)).toEqual([]);
  });

  it('should reset when props extraErrors changes and liveValidate is unset', () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        foo: { type: 'string' },
      },
    };

    const extraErrors = {
      foo: {
        __errors: ['foo'],
      },
    };

    const props: NoValFormProps = {
      schema,
      liveValidate: undefined,
    };
    const { node, rerender } = createFormComponent({
      ...props,
      extraErrors,
    });
    expect(fieldErrorsById(node)).toEqual({ root_foo: ['foo'] });

    rerender({
      ...props,
      extraErrors: {},
    });

    expect(fieldErrorsById(node)).toEqual({});
    expect(errorListMessages(node)).toEqual([]);
  });

  it('should reset when schema changes', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        foo: { type: 'string' },
      },
      required: ['foo'],
    };

    const { rerender, node, onError } = createFormComponent({
      schema,
    });

    // forceFireEvent=true: clicking the submit button focuses it, blurring the
    // currently focused field and firing onChange which may mutate formData before
    // the submit handler runs. fireEvent.submit bypasses that side-effect chain.
    await submitForm(node, user, true);

    expect(fieldErrorsById(node)).toEqual({ root_foo: ["must have required property 'foo'"] });
    expect(onError).toHaveBeenLastCalledWith([
      {
        message: "must have required property 'foo'",
        property: 'foo',
        name: 'required',
        params: {
          missingProperty: 'foo',
        },
        schemaPath: '#/required',
        stack: "must have required property 'foo'",
        title: '',
      },
    ]);

    // Changing schema to reset errors state.
    rerender({
      schema: {
        type: 'object',
        properties: {
          foo: { type: 'string' },
        },
      },
    });
    expect(fieldErrorsById(node)).toEqual({});
    expect(errorListMessages(node)).toEqual([]);
  });

  it('should display extraErrors on first async set with array field and a parent passing formData', async () => {
    // Reproduces https://github.com/rjsf-team/react-jsonschema-form/issues/4982
    // When a parent passes formData and the schema has an array field,
    // setting extraErrors after submit should show errors on the first attempt.
    // The bug was in mergeErrors() where the customErrors merge (created by array
    // field interactions) overwrote the extraErrors merge by using the original
    // schemaValidation base instead of the accumulated result.
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        values: {
          type: 'array',
          items: { type: 'number' },
        },
      },
    };

    function Wrapper() {
      const [formData, setFormData] = useState<Record<string, unknown>>({ values: [] });
      const [extraErrors, setExtraErrors] = useState<ErrorSchema>({});

      const onSubmit = useCallback(async () => {
        await delayPromise(50);
        setExtraErrors({
          values: {
            0: { __errors: ['ERROR MESSAGE'] },
          },
          __errors: ['Root error'],
        });
      }, []);

      return (
        <Form
          schema={schema}
          validator={validator}
          formData={formData}
          onChange={({ formData: next }: IChangeEvent) => setFormData((next as Record<string, unknown>) ?? {})}
          extraErrors={extraErrors}
          onSubmit={onSubmit}
        />
      );
    }

    const { container } = render(<Wrapper />);
    const form = container.firstElementChild!;

    // Add an array item and fill it with a valid number
    const addBtn = form.querySelector('.rjsf-btn-add');
    await user.click(addBtn!);
    const input = form.querySelector<HTMLInputElement>('input[inputmode="decimal"]')!;
    await user.clear(input);
    await user.type(input, '42');

    // Submit the form, then wait for async extraErrors to be set
    await submitForm(form, user);
    await actWrappedDelayPromise();

    // The extra errors should be displayed on the FIRST submit
    expect(errorListMessages(form)).toEqual(['. Root error', '.values.0 ERROR MESSAGE']);
    expect(fieldErrorsById(form)).toEqual(expect.objectContaining({ root_values_0: ['ERROR MESSAGE'] }));
  });
});

describe('Calling onChange right after updating a Form with props formData', () => {
  const schema: RJSFSchema = {
    type: 'array',
    items: {
      type: 'string',
    },
  };

  let changed = false;
  const ArrayThatTriggersOnChangeRightAfterUpdated = (fieldProps: FieldProps) => {
    const { ArrayField } = fieldProps.registry.fields;
    const isMounted = useRef(false);
    useEffect(() => {
      if (!isMounted.current) {
        isMounted.current = true;
        return;
      }
      if (changed) {
        return;
      }
      changed = true;
      const length = Array.isArray(fieldProps.formData) ? fieldProps.formData.length : 0;
      fieldProps.onChange('test', toFieldPath(length, fieldProps.fieldPath));
    });
    return <ArrayField {...fieldProps} />;
  };

  const uiSchema: UiSchema = {
    'ui:field': ArrayThatTriggersOnChangeRightAfterUpdated,
  };

  const props: FormProps = {
    schema,
    uiSchema,
    validator,
  };

  const Container = (containerProps: FormProps) => {
    const [state, setState] = useState<Pick<FormProps, 'formData'>>({ formData: [] });
    const onChange = useCallback(({ formData }: IChangeEvent) => {
      setState({ formData });
    }, []);
    return <Form {...containerProps} {...state} onChange={onChange} />;
  };

  it("doesn't cause a race condition", async () => {
    const { node } = createComponent(Container, { ...props });

    await user.click(node.querySelector('.rjsf-array-item-add')!);

    expect(node.querySelector('#root_0')).toBeInTheDocument();
    expect(node.querySelector('#root_1')).toHaveAttribute('value', 'test');
  });
});

describe('Deriving state from changed props', () => {
  const schema: RJSFSchema = { type: 'object', properties: { name: { type: 'string', minLength: 8 } } };
  const identity: FormProps['transformErrors'] = (errors) => errors;
  const alsoIdentity: FormProps['transformErrors'] = (errors) => errors;

  type ParentProps = Partial<Pick<FormProps, 'extraErrors' | 'transformErrors' | 'customValidate' | 'className'>> & {
    formContext?: FormProps['formContext'];
  };

  function Parent({ steps }: { steps: ParentProps[] }) {
    const [step, setStep] = useState(0);
    const [formData, setFormData] = useState({ name: 'short' });
    return (
      <>
        <button type='button' onClick={() => setStep(step + 1)}>
          next
        </button>
        <Form
          schema={schema}
          validator={validator}
          liveValidate='onChange'
          formData={formData}
          onChange={(event) => setFormData(event.formData)}
          {...steps[step]}
        />
      </>
    );
  }

  it('keeps the inline error of the field being typed in when the parent echoes the data back', async () => {
    const { container } = render(<Parent steps={[{}]} />);

    await user.type(container.querySelector('input')!, 'x');

    expect(fieldErrorsById(container)).toEqual({ root_name: ['must NOT have fewer than 8 characters'] });
    expect(errorListMessages(container)).toEqual(['.name must NOT have fewer than 8 characters']);
  });

  it('does not validate untouched data when a prop that takes no part in validation changes', async () => {
    const { container } = render(<Parent steps={[{ formContext: { n: 1 } }, { formContext: { n: 2 } }]} />);

    await user.click(elementOf(container, 'button'));

    expect(container.querySelectorAll('.rjsf-error-detail li')).toHaveLength(0);
  });

  it('re-validates unchanged data when a prop that takes part in validation changes', async () => {
    const { container } = render(<Parent steps={[{ transformErrors: identity }, { transformErrors: alsoIdentity }]} />);

    await user.click(elementOf(container, 'button'));

    expect(container.querySelector('.rjsf-error-detail li')).toHaveTextContent('must NOT have fewer than 8 characters');
  });

  it('does not validate a form that was never handed data when a prop that takes part in validation changes', async () => {
    function Unseeded() {
      const [step, setStep] = useState(0);
      return (
        <>
          <button type='button' onClick={() => setStep(step + 1)}>
            next
          </button>
          <Form
            schema={{ type: 'object', required: ['name'], properties: { name: { type: 'string' } } }}
            validator={validator}
            liveValidate='onChange'
            transformErrors={step === 0 ? identity : alsoIdentity}
          />
          <output>{step}</output>
        </>
      );
    }
    const { container } = render(<Unseeded />);

    await user.click(elementOf(container, 'button'));

    expect(container.querySelector('output')).toHaveTextContent('1');
    expect(container.querySelectorAll('.rjsf-error-detail li')).toHaveLength(0);
  });

  it('clears extraErrors the parent drops after a re-validation of unchanged data', async () => {
    const extraErrors: ErrorSchema = { name: { __errors: ['from the server'] } };
    const { container } = render(
      <Parent
        steps={[
          { extraErrors, transformErrors: identity },
          { extraErrors, transformErrors: alsoIdentity },
          { transformErrors: alsoIdentity },
        ]}
      />,
    );
    expect(container.querySelector('.rjsf-error-detail li')).toHaveTextContent('from the server');

    await user.click(elementOf(container, 'button'));
    expect(container.querySelectorAll('.rjsf-error-detail li')).toHaveLength(2);
    await user.click(elementOf(container, 'button'));

    const messages = [...container.querySelectorAll('.rjsf-error-detail li')].map((li) => li.textContent);
    expect(messages).toEqual(['must NOT have fewer than 8 characters']);
  });

  it('carries each extraError over exactly once when a non-validation prop changes', async () => {
    const extraErrors: ErrorSchema = { name: { __errors: ['from the server'] } };
    const { container } = render(<Parent steps={[{ extraErrors }, { extraErrors, className: 'x' }]} />);

    await user.click(elementOf(container, 'button'));

    const messages = [...container.querySelectorAll('.rjsf-error-detail li')].map((li) => li.textContent);
    expect(messages).toEqual(['from the server']);
  });

  it('re-resolves the retrieved schema when customMergeAllOf changes', async () => {
    const allOfSchema: RJSFSchema = {
      type: 'object',
      allOf: [
        { properties: { a: { type: 'string', title: 'A1' } } },
        { properties: { a: { type: 'string', title: 'A2' } } },
      ],
    };
    const firstWins: FormProps['customMergeAllOf'] = (s) => s.allOf![0] as RJSFSchema;
    const lastWins: FormProps['customMergeAllOf'] = (s) => s.allOf![1] as RJSFSchema;
    function MergeParent() {
      const [merge, setMerge] = useState(() => firstWins);
      return (
        <>
          <button type='button' onClick={() => setMerge(() => lastWins)}>
            swap
          </button>
          <Form schema={allOfSchema} validator={validator} initialFormData={{ a: 'x' }} customMergeAllOf={merge} />
        </>
      );
    }
    const { container } = render(<MergeParent />);
    expect(container.querySelector('label')).toHaveTextContent('A1');

    await user.click(elementOf(container, 'button'));

    expect(container.querySelector('label')).toHaveTextContent('A2');
  });
});

describe('customValidate', () => {
  it('hands customValidate data computed with the defaultFormStateBehavior of the form', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: { name: { type: 'string', default: 'Jo' }, fixed: { type: 'string', const: 'constant' } },
    };
    const customValidate = vi.fn<CustomValidator>((_formData, errors) => errors);
    const { node } = createFormComponent({
      schema,
      customValidate,
      defaultFormStateBehavior: { constAsDefaults: 'never' },
    });

    await submitForm(node, user);

    expect(customValidate).toHaveBeenCalled();
    expect(customValidate.mock.lastCall![0]).toEqual({ name: 'Jo' });
  });
});

describe('a form whose customMergeAllOf changes', () => {
  it('validates a blur against the schema the new customMergeAllOf resolves', async () => {
    const allOfSchema: RJSFSchema = {
      type: 'object',
      allOf: [{ properties: { a: { type: 'string', minLength: 5 } } }, { properties: { a: { type: 'string' } } }],
    };
    const firstWins: FormProps['customMergeAllOf'] = (s) => s.allOf![0] as RJSFSchema;
    const lastWins: FormProps['customMergeAllOf'] = (s) => s.allOf![1] as RJSFSchema;
    function MergeParent() {
      const [merge, setMerge] = useState(() => firstWins);
      return (
        <>
          <button type='button' onClick={() => setMerge(() => lastWins)}>
            swap
          </button>
          <Form
            schema={allOfSchema}
            validator={validator}
            initialFormData={{ a: 'abc' }}
            liveValidate='onBlur'
            customMergeAllOf={merge}
          />
        </>
      );
    }
    const { container } = render(<MergeParent />);

    await user.click(elementOf(container, 'button'));
    await user.click(container.querySelector('#root_a')!);
    await user.tab();

    expect(container.querySelector('.rjsf-error-detail')).toBeNull();
  });
});

describe('Calling reset from ref object', () => {
  it('Reset API test', async () => {
    const schema: RJSFSchema = {
      title: 'Test form',
      type: 'string',
    };
    const formRef = createFormRef();
    const props: NoValFormProps = {
      ref: formRef,
      schema,
    };
    const { node } = createFormComponent(props);
    expect(formRef.current!.reset).toBeDefined();
    expect(node.querySelector<HTMLInputElement>('input')).toBeInTheDocument();
    await user.type(node.querySelector<HTMLInputElement>('input')!, 'Some Value');
    act(() => {
      formRef.current!.reset();
    });
    expect(node.querySelector<HTMLInputElement>('input')).toHaveAttribute('value', '');
  });

  it('Clear errors', async () => {
    const schema: RJSFSchema = {
      title: 'Test form',
      type: 'number',
      minimum: 100,
    };
    const formRef = createFormRef();
    const props: NoValFormProps = {
      ref: formRef,
      schema,
    };
    const { node } = createFormComponent(props);
    expect(formRef.current!.reset).toBeDefined();
    expect(node.querySelector<HTMLInputElement>('input')).toBeInTheDocument();
    // A value that satisfies the number field's native `pattern` (so the browser lets the form submit)
    // but violates the schema's `minimum`, so RJSF's own validation is what produces the error.
    await user.type(node.querySelector<HTMLInputElement>('input')!, '5');
    expect(errorListMessages(node)).toHaveLength(0);
    await submitForm(node, user);
    expect(errorListMessages(node)).toHaveLength(1);
    act(() => {
      formRef.current!.reset();
    });
    expect(errorListMessages(node)).toHaveLength(0);
    expect(node.querySelector<HTMLInputElement>('input')).toHaveAttribute('value', '');
  });

  it('Reset button test with default value', async () => {
    const schemaWithDefault: RJSFSchema = {
      title: 'Test form',
      type: 'string',
      default: 'Some-Value',
    };
    const formRef = createFormRef();
    const props: NoValFormProps = {
      ref: formRef,
      schema: schemaWithDefault,
    };
    const { node } = createFormComponent(props);
    const input = node.querySelector<HTMLInputElement>('input');
    expect(formRef.current!.reset).toBeDefined();
    expect(input).toBeInTheDocument();
    expect(input).toHaveAttribute('value', 'Some-Value');
    act(() => {
      formRef.current!.reset();
    });
    expect(input).toHaveAttribute('value', 'Some-Value');
    await user.clear(input!);
    await user.type(input!, 'Changed value');
    act(() => {
      formRef.current!.reset();
    });
    expect(input).toHaveAttribute('value', 'Some-Value');
  });

  it('Reset button test with complex schema', async () => {
    const schema = widgetsSchema as RJSFSchema;
    const formRef = createFormRef();
    const props: NoValFormProps = {
      ref: formRef,
      schema,
    };
    const { node } = createFormComponent(props);
    const checkbox = node.querySelector<HTMLInputElement>('input[type="checkbox"]');
    const input = node.querySelector<HTMLInputElement>('input[type="text"]');
    expect(formRef.current!.reset).toBeDefined();
    expect(checkbox).toBeInTheDocument();
    expect(input).toBeInTheDocument();
    expect(checkbox).toBeChecked();
    expect(input).toHaveAttribute('value', '');
    act(() => {
      formRef.current!.reset();
    });
    expect(checkbox).toBeChecked();
    expect(input).toHaveAttribute('value', '');
    await user.click(checkbox!);
    await user.clear(input!);
    await user.type(input!, 'Changed value');
    expect(checkbox).not.toBeChecked();
    expect(input).toHaveAttribute('value', 'Changed value');
    act(() => {
      formRef.current!.reset();
    });
    expect(input).toHaveAttribute('value', '');
    expect(checkbox).toBeChecked();
  });

  it('Reset button test with initialFormData', async () => {
    const schemaWithDefault: RJSFSchema = {
      title: 'Test form',
      type: 'string',
    };
    const formRef = createFormRef();
    const props: NoValFormProps = {
      ref: formRef,
      initialFormData: 'foo',
      schema: schemaWithDefault,
    };
    const { node } = createFormComponent(props);
    const input = node.querySelector<HTMLInputElement>('input');
    expect(formRef.current!.reset).toBeDefined();
    expect(input).toBeInTheDocument();
    expect(input).toHaveAttribute('value', props.initialFormData);
    await user.clear(input!);
    await user.type(input!, 'Changed value');
    expect(input).toHaveAttribute('value', 'Changed value');
    act(() => {
      formRef.current!.reset();
    });
    expect(input).toHaveAttribute('value', props.initialFormData);
  });
});

describe('Committing a handler result', () => {
  it('keeps the errors that validateForm() queued from inside onBlur while liveOmit runs on blur', async () => {
    const schema: RJSFSchema = { type: 'object', properties: { name: { type: 'string', minLength: 8 } } };
    const formRef = createFormRef();
    const { node } = createFormComponent({
      ref: formRef,
      schema,
      initialFormData: { name: 'short', extra: 'x' },
      omitExtraData: true,
      liveOmit: 'onBlur',
      onBlur: () => formRef.current!.validateForm(),
    });

    await user.click(node.querySelector('input')!);
    await user.tab();

    expect(errorListMessages(node)).toEqual(['.name must NOT have fewer than 8 characters']);
    expect(fieldErrorsById(node)).toEqual({ root_name: ['must NOT have fewer than 8 characters'] });
  });

  it('renders the data its parent holds when a prop change lands in the same render as a blur validation', async () => {
    const schema: RJSFSchema = { type: 'object', properties: { name: { type: 'string', minLength: 5 } } };
    const recordParentData = vi.fn<(formData: { name?: string } | undefined) => void>();
    const onBlur = vi.fn();
    function Parent() {
      const [formData, setFormData] = useState<{ name?: string } | undefined>({});
      recordParentData(formData);
      return (
        <Form
          schema={schema}
          validator={validator}
          liveValidate='onBlur'
          formData={formData}
          onChange={(e) => setFormData(e.formData)}
          onBlur={() => {
            onBlur();
            setFormData({ name: 'hello' });
          }}
        />
      );
    }
    const { container } = render(<Parent />);

    await user.type(container.querySelector('input')!, 'ab');
    await user.tab();

    // The blur's own `onChange` hands the parent `ab` after its `hello`, as on `v7`; what this pins is that the form
    // renders the value the parent ends up holding rather than the `hello` it saw in between
    expect(onBlur).toHaveBeenCalledTimes(1);
    expect(recordParentData.mock.lastCall?.[0]?.name).toBe('ab');
    expect(container.querySelector('input')).toHaveValue('ab');
  });

  it('keeps an edit when the parent re-renders in the same event, before it has been told of the edit', async () => {
    const renderedValues: unknown[] = [];
    function RecordingWidget(props: WidgetProps<string>) {
      renderedValues.push(props.value);
      return <input value={toInputValue(props.value)} onChange={(event) => props.onChange(event.target.value)} />;
    }
    function Parent() {
      const [formData, setFormData] = useState<string | undefined>('');
      const [changeCount, setChangeCount] = useState(0);
      return (
        <div onChange={() => setChangeCount((count) => count + 1)}>
          <Form
            schema={{ type: 'string' }}
            validator={validator}
            formData={formData}
            className={`changes-${changeCount}`}
            widgets={{ TextWidget: RecordingWidget }}
            onChange={(e) => setFormData(e.formData)}
          />
        </div>
      );
    }
    const { container } = render(<Parent />);

    await user.type(container.querySelector('input')!, 'x');

    expect(renderedValues.filter((value, i) => value !== renderedValues[i - 1])).toEqual(['', 'x']);
  });
});

describe('validateForm()', () => {
  // `additionalProperties: false` makes the extra field a validation error, so what got validated is visible in
  // whether the call passes
  const strictSchema: RJSFSchema = {
    type: 'object',
    properties: {
      foo: { type: 'string' },
    },
    additionalProperties: false,
  };
  const formData = { foo: 'bar', baz: 'baz' };

  it('reads ui:required with the formContext of the props it validates with, before the form commits them', () => {
    const formRef = createFormRef();
    const schema: RJSFSchema = {
      type: 'array',
      items: { type: 'object', properties: { name: { type: 'string' } } },
    };
    const uiSchema: UiSchema = {
      items: (_item: unknown, _index: number, formContext?: { strict?: boolean }) =>
        formContext?.strict ? { name: { 'ui:required': true } } : {},
    };
    const listData = [{}];
    const results: boolean[] = [];
    function Parent({ strict }: { strict: boolean }) {
      const formContext = useMemo(() => ({ strict }), [strict]);
      // Runs after the form's own componentDidUpdate but before the state it queues there commits
      useLayoutEffect(() => {
        if (strict) {
          results.push(formRef.current!.validateForm());
        }
      }, [strict]);
      return (
        <Form
          ref={formRef}
          schema={schema}
          uiSchema={uiSchema}
          validator={validator}
          initialFormData={listData}
          formContext={formContext}
        />
      );
    }
    const { rerender } = render(<Parent strict={false} />);

    rerender(<Parent strict />);

    expect(results).toEqual([false]);
  });

  it('validates the current formData, extra fields included, if omitExtraData is false', () => {
    const formRef = createFormRef();
    const { onError } = createFormComponent({
      ref: formRef,
      schema: strictSchema,
      initialFormData: formData,
      omitExtraData: false,
    });

    act(() => {
      expect(formRef.current!.validateForm()).toBe(false);
    });

    expect(onError).toHaveBeenCalledWith([expect.objectContaining({ name: 'additionalProperties' })]);
  });

  it('validates only the fields the schema describes if omitExtraData is true', () => {
    const formRef = createFormRef();
    const { onError } = createFormComponent({
      ref: formRef,
      schema: strictSchema,
      initialFormData: formData,
      omitExtraData: true,
    });

    act(() => {
      expect(formRef.current!.validateForm()).toBe(true);
    });

    expect(onError).not.toHaveBeenCalled();
  });

  it('Should update state when data updated from invalid to valid', async () => {
    const ref = createFormRef();
    const props: NoValFormProps = {
      schema: {
        type: 'object',
        required: ['input'],
        properties: {
          input: {
            type: 'string',
          },
        },
      },
      initialFormData: {},
      ref,
    };
    const { rerender, node } = createFormComponent(props);
    // trigger programmatic validation and make sure an error appears.
    act(() => {
      expect(ref.current!.validateForm()).toBe(false);
    });

    let errors = node.querySelectorAll('.rjsf-error-detail');
    expect(errors).toHaveLength(1);
    expect(errors[0]).toHaveTextContent("must have required property 'input'");

    // populate the input and trigger a re-render from the parent.
    const textNode = node.querySelector<HTMLInputElement>('#root_input')!;
    await user.type(textNode, 'populated value');
    rerender({ ...props, initialFormData: { input: 'populated value' } });
    // // error should still be present.
    errors = node.querySelectorAll('.rjsf-error-detail');
    // screen.debug();
    // change formData and make sure the error disappears.
    expect(errors).toHaveLength(0);

    // trigger programmatic validation again and make sure the error disappears.
    act(() => {
      expect(ref.current!.validateForm()).toEqual(true);
    });
    errors = node.querySelectorAll('.rjsf-error-detail');
    expect(errors).toHaveLength(0);
  });

  it('Should keep non-blocking extraErrors in state when schema is valid and extraErrorsAreWarnings is set', () => {
    const formRef = createFormRef();
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        foo: { type: 'string' },
      },
    };
    const extraErrors = {
      foo: {
        __errors: ['async error for foo'],
      },
    };
    const props: NoValFormProps = {
      ref: formRef,
      schema,
      initialFormData: { foo: 'valid' },
      extraErrors,
      extraErrorsAreWarnings: true,
    };
    const { node, onError } = createFormComponent(props);

    act(() => {
      // Should return true (non-blocking)
      expect(formRef.current!.validateForm()).toBe(true);
    });

    // extraErrors should remain visible
    expect(errorListMessages(node)).toEqual(['.foo async error for foo']);
    expect(fieldErrorsById(node)).toEqual({ root_foo: ['async error for foo'] });
    // onError should NOT be called for non-blocking errors
    expect(onError).not.toHaveBeenCalled();
  });

  it('Should return false and call onError when extraErrors are present by default', () => {
    const formRef = createFormRef();
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        foo: { type: 'string' },
      },
    };
    const extraErrors = {
      foo: {
        __errors: ['blocking async error'],
      },
    };
    const props: NoValFormProps = {
      ref: formRef,
      schema,
      initialFormData: { foo: 'valid' },
      extraErrors,
    };
    const { node, onError } = createFormComponent(props);

    act(() => {
      // Should return false (non-blocking)
      expect(formRef.current!.validateForm()).toBe(false);
    });

    // Merged errors should be displayed
    expect(errorListMessages(node)).toEqual(['.foo blocking async error']);
    // onError SHOULD be called
    expect(onError).toHaveBeenCalledWith(
      expect.arrayContaining([expect.objectContaining({ message: 'blocking async error' })]),
    );
  });

  it('Should show both schema and extraErrors in state when schema is invalid regardless of extraErrorsAreWarnings', () => {
    const formRef = createFormRef();
    const schema: RJSFSchema = {
      type: 'object',
      required: ['foo'],
      properties: {
        foo: { type: 'string' },
      },
    };
    const extraErrors = {
      foo: {
        __errors: ['async error for foo'],
      },
    };
    const props: NoValFormProps = {
      ref: formRef,
      schema,
      initialFormData: {},
      extraErrors,
      extraErrorsAreWarnings: true,
    };
    const { node } = createFormComponent(props);

    act(() => {
      // Schema error blocks submission → false
      expect(formRef.current!.validateForm()).toBe(false);
    });

    // Both schema error and extra error should be displayed
    expect(errorListMessages(node)).toEqual(["must have required property 'foo'", '.foo async error for foo']);
  });

  it('Should block submission and keep a customError raised by a widget in state', async () => {
    const formRef = createFormRef();
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        foo: { type: 'string' },
      },
    };

    // See "Raising errors from within a custom widget or field" in the custom-widgets-fields docs
    function RaisingWidget(props: WidgetProps) {
      const { id, value, onChange } = props;
      return (
        <input
          id={id}
          value={(value as string) || ''}
          onChange={(event) => {
            const newValue = event.target.value;
            const errorSchema = newValue === 'bad' ? { __errors: ['custom widget error'] } : undefined;
            onChange(newValue, errorSchema, id);
          }}
        />
      );
    }

    const uiSchema: UiSchema = {
      foo: { 'ui:widget': RaisingWidget },
    };

    const { node, onError } = createFormComponent({ ref: formRef, schema, uiSchema });

    const input = node.querySelector<HTMLInputElement>('#root_foo')!;
    await user.type(input, 'bad');

    act(() => {
      expect(formRef.current!.validateForm()).toBe(false);
    });

    expect(errorListMessages(node)).toEqual(['.foo custom widget error']);
    expect(onError).toHaveBeenCalledWith(
      expect.arrayContaining([expect.objectContaining({ message: 'custom widget error' })]),
    );
  });

  it('Should clear extraErrors from state when extraErrors prop is removed and validateForm is called again', () => {
    const formRef = createFormRef();
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        foo: { type: 'string' },
      },
    };
    const extraErrors = {
      foo: {
        __errors: ['async error for foo'],
      },
    };
    const props: NoValFormProps = {
      ref: formRef,
      schema,
      initialFormData: { foo: 'valid' },
      extraErrors,
    };
    const { node, rerender } = createFormComponent(props);

    // First call: extraErrors should be displayed
    act(() => {
      formRef.current!.validateForm();
    });
    expect(errorListMessages(node)).toHaveLength(1);

    // Rerender without extraErrors
    rerender({ ...props, extraErrors: undefined });

    // Second call: no extraErrors, no schema errors → nothing displayed
    act(() => {
      formRef.current!.validateForm();
    });
    expect(errorListMessages(node)).toHaveLength(0);
    expect(fieldErrorsById(node)).toEqual({});
  });
});

describe('setFieldValue()', () => {
  it('Sets root to value using ""', () => {
    const ref = createFormRef();
    const props: NoValFormProps = {
      schema: {
        type: 'string',
      },
      initialFormData: {},
      ref,
    };
    const { onChange, node } = createFormComponent(props);
    // populate the input
    act(() => {
      ref.current!.setFieldValue('', 'populated value');
    });

    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        formData: 'populated value',
      }),
      // `setFieldValue('')` addresses the root, so the change is reported against the root id
      'root',
    );

    expect(node.querySelector<HTMLInputElement>('input')).toHaveAttribute('value', 'populated value');
  });
  it('Sets root to value using []', () => {
    const ref = createFormRef();
    const props: NoValFormProps = {
      schema: {
        type: 'string',
      },
      initialFormData: {},
      ref,
    };
    const { onChange, node } = createFormComponent(props);
    // populate the input
    act(() => {
      ref.current!.setFieldValue([], 'populated value');
    });

    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        formData: 'populated value',
      }),
      'root',
    );

    expect(node.querySelector<HTMLInputElement>('input')).toHaveAttribute('value', 'populated value');
  });
  it('Sets field to new value via dotted path', () => {
    const ref = createFormRef();
    const props: NoValFormProps = {
      schema: {
        type: 'object',
        properties: {
          foo: {
            type: 'object',
            required: ['input'],
            properties: {
              input: {
                type: 'string',
              },
            },
          },
        },
        required: ['foo'],
      },
      initialFormData: {},
      ref,
      liveValidate: 'onChange',
    };
    const { onChange, node } = createFormComponent(props);
    // trigger programmatic validation and make sure an error appears.
    act(() => {
      expect(ref.current!.validateForm()).toBe(false);
    });

    let errors = node.querySelectorAll('.rjsf-error-detail');
    expect(errors).toHaveLength(1);
    expect(errors[0]).toHaveTextContent("must have required property 'input'");

    // populate the input
    act(() => {
      ref.current!.setFieldValue('foo.input', 'populated value');
    });

    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        formData: {
          foo: {
            input: 'populated value',
          },
        },
      }),
      'root_foo_input',
    );

    // error should still be present.
    errors = node.querySelectorAll('.rjsf-error-detail');
    // screen.debug();
    // change formData and make sure the error disappears.
    expect(errors).toHaveLength(0);
  });
  it('Sets field to new value via field path list', () => {
    const ref = createFormRef();
    const props: NoValFormProps = {
      schema: {
        type: 'object',
        properties: {
          foo: {
            type: 'object',
            required: ['input'],
            properties: {
              input: {
                type: 'string',
              },
            },
          },
        },
        required: ['foo'],
      },
      initialFormData: {},
      ref,
      liveValidate: 'onChange',
    };
    const { onChange, node } = createFormComponent(props);
    // trigger programmatic validation and make sure an error appears.
    act(() => {
      expect(ref.current!.validateForm()).toBe(false);
    });

    let errors = node.querySelectorAll('.rjsf-error-detail');
    expect(errors).toHaveLength(1);
    expect(errors[0]).toHaveTextContent("must have required property 'input'");

    // populate the input
    act(() => {
      ref.current!.setFieldValue(['foo', 'input'], 'populated value');
    });

    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        formData: {
          foo: {
            input: 'populated value',
          },
        },
      }),
      'root_foo_input',
    );

    // error should still be present.
    errors = node.querySelectorAll('.rjsf-error-detail');
    // screen.debug();
    // change formData and make sure the error disappears.
    expect(errors).toHaveLength(0);
  });
  it("gives a property named the empty string an id of its own, not its parent's", () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: { obj: { type: 'object', properties: { '': { type: 'string' } } } },
    };

    const { node } = createFormComponent({ schema });
    const ids = Array.from(node.querySelectorAll('[id]')).map((element) => element.id);

    expect(node.querySelector('input#root_obj_-_FF')).toBeInTheDocument();
    expect(new Set(ids).size).toBe(ids.length);
  });
  it('keeps a root-level property named the empty string apart from the form itself', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: { '': { type: 'string' }, other: { type: 'string' } },
    };
    const { node, onChange } = createFormComponent({ schema, initialFormData: { other: 'kept' } });

    const input = node.querySelector('input#root_-_FF');
    expect(input).toBeInTheDocument();
    await user.type(input!, 'x');

    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ formData: { '': 'x', other: 'kept' } }),
      'root_-_FF',
    );
  });
  it('Sets a field whose property name is the empty string', () => {
    const ref = createFormRef();
    const props: NoValFormProps = {
      schema: {
        type: 'object',
        properties: {
          foo: {
            type: 'object',
            properties: { '': { type: 'object', properties: { bar: { type: 'string' } } } },
          },
        },
      },
      initialFormData: {},
      ref,
    };
    const { onChange } = createFormComponent(props);

    act(() => {
      ref.current!.setFieldValue(['foo', '', 'bar'], 'populated value');
    });

    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ formData: { foo: { '': { bar: 'populated value' } } } }),
      'root_foo_-_FF_bar',
    );
  });
});

describe('optionalDataControls', () => {
  const schema: RJSFSchema = {
    title: 'test',
    properties: {
      nestedObjectOptional: {
        type: 'object',
        properties: {
          test: {
            type: 'string',
          },
        },
      },
      nestedArrayOptional: {
        type: 'array',
        items: {
          type: 'string',
        },
      },
    },
  };
  const arrayOnUiSchema: UiSchema = {
    'ui:globalOptions': {
      enableOptionalDataFieldForType: ['array'],
    },
  };
  const objectOnUiSchema: UiSchema = {
    'ui:globalOptions': {
      enableOptionalDataFieldForType: ['object'],
    },
  };
  const bothOnUiSchema: UiSchema = {
    'ui:globalOptions': {
      enableOptionalDataFieldForType: ['object', 'array'],
    },
  };
  const defaultFormStateBehavior: DefaultFormStateBehavior = {
    // Set the emptyObjectFields to only populate required defaults to highlight the code working
    emptyObjectFields: 'populateRequiredDefaults',
  };
  const arrayId = 'root_nestedArrayOptional';
  const objectId = 'root_nestedObjectOptional';
  const arrayControlAddId = optionalControlsId(arrayId, 'Add');
  const arrayControlRemoveId = optionalControlsId(arrayId, 'Remove');
  const arrayControlMsgId = optionalControlsId(arrayId, 'Msg');
  const arrayAddId = buttonId(arrayId, 'add');
  const objectControlAddId = optionalControlsId(objectId, 'Add');
  const objectControlRemoveId = optionalControlsId(objectId, 'Remove');
  const objectControlMsgId = optionalControlsId(objectId, 'Msg');
  it('does not render any optional data control messages when not turned on and readonly and disabled', () => {
    const props: NoValFormProps = {
      schema,
      defaultFormStateBehavior,
      readonly: true,
      disabled: true,
    };
    const { node } = createFormComponent(props);
    const addArrayControlNode = node.querySelector<HTMLButtonElement>(`#${arrayControlAddId}`);
    const removeArrayControlNode = node.querySelector<HTMLButtonElement>(`#${arrayControlRemoveId}`);
    const msgArrayControlNode = node.querySelector(`#${arrayControlMsgId}`);
    const addArrayBtn = node.querySelector(`#${arrayAddId}`);
    const addObjectControlNode = node.querySelector<HTMLButtonElement>(`#${objectControlAddId}`);
    const removeObjectControlNode = node.querySelector<HTMLButtonElement>(`#${objectControlRemoveId}`);
    const msgObjectControlNode = node.querySelector(`#${objectControlMsgId}`);
    const testInput = node.querySelector(`#${objectId}_test`);
    // Check that the expected html elements are rendered (or not) as expected
    expect(addArrayControlNode).toEqual(null);
    expect(removeArrayControlNode).toEqual(null);
    expect(msgArrayControlNode).toEqual(null);
    expect(addArrayBtn).not.toEqual(null);
    expect(addObjectControlNode).toEqual(null);
    expect(removeObjectControlNode).toEqual(null);
    expect(msgObjectControlNode).toEqual(null);
    expect(testInput).not.toEqual(null);
  });
  it('renders optional data control messages when turned on and readonly', () => {
    const props: NoValFormProps = {
      schema,
      uiSchema: bothOnUiSchema,
      defaultFormStateBehavior,
      readonly: true,
    };
    const { node } = createFormComponent(props);
    const addArrayControlNode = node.querySelector<HTMLButtonElement>(`#${arrayControlAddId}`);
    const removeArrayControlNode = node.querySelector<HTMLButtonElement>(`#${arrayControlRemoveId}`);
    const msgArrayControlNode = node.querySelector(`#${arrayControlMsgId}`);
    const addArrayBtn = node.querySelector(`#${arrayAddId}`);
    const addObjectControlNode = node.querySelector<HTMLButtonElement>(`#${objectControlAddId}`);
    const removeObjectControlNode = node.querySelector<HTMLButtonElement>(`#${objectControlRemoveId}`);
    const msgObjectControlNode = node.querySelector(`#${objectControlMsgId}`);
    const testInput = node.querySelector(`#${objectId}_test`);
    // Check that the expected html elements are rendered (or not) as expected
    expect(addArrayControlNode).toEqual(null);
    expect(removeArrayControlNode).toEqual(null);
    expect(msgArrayControlNode).not.toEqual(null);
    expect(addArrayBtn).toEqual(null);
    expect(addObjectControlNode).toEqual(null);
    expect(removeObjectControlNode).toEqual(null);
    expect(msgObjectControlNode).not.toEqual(null);
    expect(testInput).toEqual(null);
  });
  it('renders optional data control messages when turned on and readonly', () => {
    const props: NoValFormProps = {
      schema,
      uiSchema: bothOnUiSchema,
      defaultFormStateBehavior,
      disabled: true,
    };
    const { node } = createFormComponent(props);
    const addArrayControlNode = node.querySelector<HTMLButtonElement>(`#${arrayControlAddId}`);
    const removeArrayControlNode = node.querySelector<HTMLButtonElement>(`#${arrayControlRemoveId}`);
    const msgArrayControlNode = node.querySelector(`#${arrayControlMsgId}`);
    const addArrayBtn = node.querySelector(`#${arrayAddId}`);
    const addObjectControlNode = node.querySelector<HTMLButtonElement>(`#${objectControlAddId}`);
    const removeObjectControlNode = node.querySelector<HTMLButtonElement>(`#${objectControlRemoveId}`);
    const msgObjectControlNode = node.querySelector(`#${objectControlMsgId}`);
    const testInput = node.querySelector(`#${objectId}_test`);
    // Check that the expected html elements are rendered (or not) as expected
    expect(addArrayControlNode).toEqual(null);
    expect(removeArrayControlNode).toEqual(null);
    expect(msgArrayControlNode).not.toEqual(null);
    expect(addArrayBtn).toEqual(null);
    expect(addObjectControlNode).toEqual(null);
    expect(removeObjectControlNode).toEqual(null);
    expect(msgObjectControlNode).not.toEqual(null);
    expect(testInput).toEqual(null);
  });
  it('does not render any optional data controls when not turned on', () => {
    const props: NoValFormProps = {
      schema,
      defaultFormStateBehavior,
    };
    const { node } = createFormComponent(props);
    const addArrayControlNode = node.querySelector<HTMLButtonElement>(`#${arrayControlAddId}`);
    const removeArrayControlNode = node.querySelector<HTMLButtonElement>(`#${arrayControlRemoveId}`);
    const addArrayBtn = node.querySelector(`#${arrayAddId}`);
    const addObjectControlNode = node.querySelector<HTMLButtonElement>(`#${objectControlAddId}`);
    const removeObjectControlNode = node.querySelector<HTMLButtonElement>(`#${objectControlRemoveId}`);
    const testInput = node.querySelector(`#${objectId}_test`);
    // Check that the expected html elements are rendered (or not) as expected
    expect(addArrayControlNode).toEqual(null);
    expect(removeArrayControlNode).toEqual(null);
    expect(addArrayBtn).not.toEqual(null);
    expect(addObjectControlNode).toEqual(null);
    expect(removeObjectControlNode).toEqual(null);
    expect(testInput).not.toEqual(null);
  });
  it('only render object optional data controls when only object is turned on', async () => {
    const props: NoValFormProps = {
      schema,
      uiSchema: objectOnUiSchema,
      defaultFormStateBehavior,
    };
    const { node } = createFormComponent(props);
    const addArrayControlNode = node.querySelector<HTMLButtonElement>(`#${arrayControlAddId}`);
    const removeArrayControlNode = node.querySelector<HTMLButtonElement>(`#${arrayControlRemoveId}`);
    const addArrayBtn = node.querySelector(`#${arrayAddId}`);
    let addObjectControlNode = node.querySelector<HTMLButtonElement>(`#${objectControlAddId}`);
    let removeObjectControlNode = node.querySelector<HTMLButtonElement>(`#${objectControlRemoveId}`);
    let testInput = node.querySelector(`#${objectId}_test`);
    // Check that the expected html elements are rendered (or not) as expected
    expect(addArrayControlNode).toEqual(null);
    expect(removeArrayControlNode).toEqual(null);
    expect(addArrayBtn).not.toEqual(null);
    expect(addObjectControlNode).not.toEqual(null);
    expect(removeObjectControlNode).toEqual(null);
    expect(testInput).toEqual(null);

    // now click on the add optional data button
    await user.click(addObjectControlNode!);
    // now check to see if the UI adjusted
    addObjectControlNode = node.querySelector<HTMLButtonElement>(`#${objectControlAddId}`);
    removeObjectControlNode = node.querySelector<HTMLButtonElement>(`#${objectControlRemoveId}`);
    testInput = node.querySelector(`#${objectId}_test`);
    expect(addObjectControlNode).toEqual(null);
    expect(removeObjectControlNode).not.toEqual(null);
    expect(testInput).not.toEqual(null);

    // now click on the remove optional data button
    await user.click(removeObjectControlNode!);
    // now check to see if the UI adjusted
    addObjectControlNode = node.querySelector<HTMLButtonElement>(`#${objectControlAddId}`);
    removeObjectControlNode = node.querySelector<HTMLButtonElement>(`#${objectControlRemoveId}`);
    testInput = node.querySelector(`#${objectId}_test`);
    expect(addObjectControlNode).not.toEqual(null);
    expect(removeObjectControlNode).toEqual(null);
    expect(testInput).toEqual(null);
  });
  it('applies ui:initialValue to a field revealed by the object optional data Add control', async () => {
    const uiSchema: UiSchema = {
      ...objectOnUiSchema,
      nestedObjectOptional: {
        test: { 'ui:initialValue': 'default text' },
      },
    };
    const props: NoValFormProps = {
      schema,
      uiSchema,
      defaultFormStateBehavior,
    };
    const { node } = createFormComponent(props);
    const addObjectControlNode = node.querySelector<HTMLButtonElement>(`#${objectControlAddId}`)!;
    await user.click(addObjectControlNode);
    const testInput = node.querySelector<HTMLInputElement>(`#${objectId}_test`);
    expect(testInput).toHaveValue('default text');
  });
  it('only render array optional data controls when only array is turned on', async () => {
    const props: NoValFormProps = {
      schema,
      uiSchema: arrayOnUiSchema,
      defaultFormStateBehavior,
    };
    const { node } = createFormComponent(props);
    let addArrayControlNode = node.querySelector<HTMLButtonElement>(`#${arrayControlAddId}`);
    let removeArrayControlNode = node.querySelector<HTMLButtonElement>(`#${arrayControlRemoveId}`);
    let addArrayBtn = node.querySelector(`#${arrayAddId}`);
    const addObjectControlNode = node.querySelector<HTMLButtonElement>(`#${objectControlAddId}`);
    const removeObjectControlNode = node.querySelector<HTMLButtonElement>(`#${objectControlRemoveId}`);
    const testInput = node.querySelector(`#${objectId}_test`);
    // Check that the expected html elements are rendered (or not) as expected
    expect(addArrayControlNode).not.toEqual(null);
    expect(removeArrayControlNode).toEqual(null);
    expect(addArrayBtn).toEqual(null);
    expect(addObjectControlNode).toEqual(null);
    expect(removeObjectControlNode).toEqual(null);
    expect(testInput).not.toEqual(null);

    // now click on the add optional data button
    await user.click(addArrayControlNode!);
    // now check to see if the UI adjusted
    addArrayControlNode = node.querySelector<HTMLButtonElement>(`#${arrayControlAddId}`);
    removeArrayControlNode = node.querySelector<HTMLButtonElement>(`#${arrayControlRemoveId}`);
    addArrayBtn = node.querySelector(`#${arrayAddId}`);
    expect(addArrayControlNode).toEqual(null);
    expect(removeArrayControlNode).not.toEqual(null);
    expect(addArrayBtn).not.toEqual(null);

    // now click on the remove optional data button
    await user.click(removeArrayControlNode!);
    // now check to see if the UI adjusted
    addArrayControlNode = node.querySelector<HTMLButtonElement>(`#${arrayControlAddId}`);
    removeArrayControlNode = node.querySelector<HTMLButtonElement>(`#${arrayControlRemoveId}`);
    addArrayBtn = node.querySelector(`#${arrayAddId}`);
    expect(addArrayControlNode).not.toEqual(null);
    expect(removeArrayControlNode).toEqual(null);
    expect(addArrayBtn).toEqual(null);
  });
  it('render both kinds of optional data controls when only both are turned on', async () => {
    const props: NoValFormProps = {
      schema,
      uiSchema: bothOnUiSchema,
      defaultFormStateBehavior,
    };
    const { node } = createFormComponent(props);
    let addArrayControlNode = node.querySelector<HTMLButtonElement>(`#${arrayControlAddId}`);
    let removeArrayControlNode = node.querySelector<HTMLButtonElement>(`#${arrayControlRemoveId}`);
    let addArrayBtn = node.querySelector(`#${arrayAddId}`);
    let addObjectControlNode = node.querySelector<HTMLButtonElement>(`#${objectControlAddId}`);
    let removeObjectControlNode = node.querySelector<HTMLButtonElement>(`#${objectControlRemoveId}`);
    let testInput = node.querySelector(`#${objectId}_test`);
    // Check that the expected html elements are rendered (or not) as expected
    expect(addArrayControlNode).not.toEqual(null);
    expect(removeArrayControlNode).toEqual(null);
    expect(addArrayBtn).toEqual(null);
    expect(addObjectControlNode).not.toEqual(null);
    expect(removeObjectControlNode).toEqual(null);
    expect(testInput).toEqual(null);

    // now click on the add optional data button
    await user.click(addArrayControlNode!);
    await user.click(addObjectControlNode!);
    // now check to see if the UI adjusted
    addArrayControlNode = node.querySelector<HTMLButtonElement>(`#${arrayControlAddId}`);
    removeArrayControlNode = node.querySelector<HTMLButtonElement>(`#${arrayControlRemoveId}`);
    addArrayBtn = node.querySelector(`#${arrayAddId}`);
    addObjectControlNode = node.querySelector<HTMLButtonElement>(`#${objectControlAddId}`);
    removeObjectControlNode = node.querySelector<HTMLButtonElement>(`#${objectControlRemoveId}`);
    testInput = node.querySelector(`#${objectId}_test`);
    expect(addArrayControlNode).toEqual(null);
    expect(removeArrayControlNode).not.toEqual(null);
    expect(addArrayBtn).not.toEqual(null);
    expect(addObjectControlNode).toEqual(null);
    expect(removeObjectControlNode).not.toEqual(null);
    expect(testInput).not.toEqual(null);

    // now click on the remove optional data button
    await user.click(removeArrayControlNode!);
    await user.click(removeObjectControlNode!);
    // now check to see if the UI adjusted
    addArrayControlNode = node.querySelector<HTMLButtonElement>(`#${arrayControlAddId}`);
    removeArrayControlNode = node.querySelector<HTMLButtonElement>(`#${arrayControlRemoveId}`);
    addArrayBtn = node.querySelector(`#${arrayAddId}`);
    addObjectControlNode = node.querySelector<HTMLButtonElement>(`#${objectControlAddId}`);
    removeObjectControlNode = node.querySelector<HTMLButtonElement>(`#${objectControlRemoveId}`);
    testInput = node.querySelector(`#${objectId}_test`);
    expect(addArrayControlNode).not.toEqual(null);
    expect(removeArrayControlNode).toEqual(null);
    expect(addArrayBtn).toEqual(null);
    expect(addObjectControlNode).not.toEqual(null);
    expect(removeObjectControlNode).toEqual(null);
    expect(testInput).toEqual(null);
  });
  it('gives an object that is itself a oneOf one set of controls, in its own heading beside the options', () => {
    const oneOfObjectSchema: RJSFSchema = {
      type: 'object',
      properties: {
        nestedObjectOptional: {
          type: 'object',
          properties: { shared: { type: 'string' } },
          oneOf: [
            { title: 'A', properties: { a: { type: 'string' } } },
            { title: 'B', properties: { b: { type: 'string' } } },
          ],
        },
      },
    };
    const { node } = createFormComponent({ schema: oneOfObjectSchema, uiSchema: objectOnUiSchema });
    const ids = [...node.querySelectorAll('[id]')].map((element) => element.id);

    expect(new Set(ids).size).toEqual(ids.length);
    expect(ids).toContain(optionalControlsId(besideOptionsId(objectId), 'Add'));
    expect(ids).not.toContain(objectControlAddId);
  });
  it('renders the controls for an object and an array with an empty option list, and adds and removes the value', async () => {
    const emptyOptionsSchema: RJSFSchema = {
      type: 'object',
      properties: {
        nestedObjectOptional: { ...(schema.properties!.nestedObjectOptional as RJSFSchema), oneOf: [] },
        nestedArrayOptional: { ...(schema.properties!.nestedArrayOptional as RJSFSchema), anyOf: [] },
      },
    };
    const { node, onChange } = createFormComponent({ schema: emptyOptionsSchema, uiSchema: bothOnUiSchema });

    expect(node.querySelector(`#${objectId}_test`)).toEqual(null);
    expect(node.querySelector(`#${arrayAddId}`)).toEqual(null);

    await user.click(node.querySelector<HTMLButtonElement>(`#${objectControlAddId}`)!);
    await user.click(node.querySelector<HTMLButtonElement>(`#${arrayControlAddId}`)!);

    expectToHaveBeenCalledWithFormData(onChange, { nestedObjectOptional: {}, nestedArrayOptional: [] }, arrayId);
    expect(node.querySelector(`#${objectControlRemoveId}`)).not.toEqual(null);
    expect(node.querySelector(`#${objectId}_test`)).not.toEqual(null);
    expect(node.querySelector(`#${arrayControlRemoveId}`)).not.toEqual(null);
    expect(node.querySelector(`#${arrayAddId}`)).not.toEqual(null);

    await user.click(node.querySelector<HTMLButtonElement>(`#${objectControlRemoveId}`)!);
    await user.click(node.querySelector<HTMLButtonElement>(`#${arrayControlRemoveId}`)!);

    expectToHaveBeenCalledWithFormData(
      onChange,
      { nestedObjectOptional: undefined, nestedArrayOptional: undefined },
      arrayId,
    );
    expect(node.querySelector(`#${objectControlAddId}`)).not.toEqual(null);
    expect(node.querySelector(`#${objectId}_test`)).toEqual(null);
    expect(node.querySelector(`#${arrayControlAddId}`)).not.toEqual(null);
    expect(node.querySelector(`#${arrayAddId}`)).toEqual(null);
  });
  it('submits past a ui:required field of an anyOf object option that is hidden behind its Add button', async () => {
    const thingSchema: RJSFSchema = {
      type: 'object',
      properties: {
        thing: { allOf: [{ anyOf: [{ type: 'object', properties: { a: { type: 'string' } } }] }] },
      },
    };
    const { node, onSubmit, onError } = createFormComponent({
      schema: thingSchema,
      uiSchema: { ...objectOnUiSchema, thing: { a: { 'ui:required': true } } },
    });

    expect(node.querySelector('#root_thing_a')).toEqual(null);
    await submitForm(node, user);

    expect(onError).not.toHaveBeenCalled();
    expect(onSubmit).toHaveBeenCalled();
  });
  it('does not block submit on a ui:required property of an object whose anyOf options name no type, since the object hides it behind its Add button', async () => {
    const thingSchema: RJSFSchema = {
      type: 'object',
      properties: {
        thing: { type: 'object', properties: { a: { type: 'string' } }, anyOf: [{ minProperties: 0 }] },
      },
    };
    const { node, onSubmit, onError } = createFormComponent({
      schema: thingSchema,
      uiSchema: { ...objectOnUiSchema, thing: { a: { 'ui:required': true } } },
      noHtml5Validate: true,
    });

    expect(node.querySelector(`#${optionalControlsId(besideOptionsId('root_thing'), 'Add')}`)).not.toEqual(null);
    expect(node.querySelector('#root_thing_a')).toEqual(null);
    await submitForm(node, user);

    expect(onError).not.toHaveBeenCalled();
    expect(onSubmit).toHaveBeenCalled();
  });
  it('does not hide the option a root anyOf selects behind the optional data controls', () => {
    const rootAnyOf: RJSFSchema = {
      anyOf: [
        { type: 'object', title: 'A', properties: { a: { type: 'string' } } },
        { type: 'object', title: 'B', properties: { b: { type: 'string' } } },
      ],
    };
    const { node } = createFormComponent({ schema: rootAnyOf, uiSchema: objectOnUiSchema });

    expect(node.querySelector(`#${optionalControlsId('root', 'Add')}`)).toEqual(null);
    expect(node.querySelector('#root_a')).not.toEqual(null);
  });
  it('renders the optional data controls for a nested object described by the root schema itself', () => {
    const recursive: RJSFSchema = {
      type: 'object',
      properties: { name: { type: 'string' }, child: { $ref: '#' } },
    };
    const { node } = createFormComponent({ schema: recursive, uiSchema: objectOnUiSchema });

    expect(node.querySelector(`#${optionalControlsId('root', 'Add')}`)).toEqual(null);
    expect(node.querySelector(`#${optionalControlsId('root_child', 'Add')}`)).not.toEqual(null);
  });
  it('renders an optional object whose oneOf options name no type behind the Add button, and its fields once clicked', async () => {
    const atLeastOneOf: RJSFSchema = {
      type: 'object',
      properties: {
        n: {
          type: 'object',
          properties: { a: { type: 'string' }, b: { type: 'string' } },
          oneOf: [{ required: ['a'] }, { required: ['b'] }],
        },
      },
    };
    const { node } = createFormComponent({ schema: atLeastOneOf, uiSchema: objectOnUiSchema });
    expect(node.querySelector(`#${optionalControlsId(besideOptionsId('root_n'), 'Add')}`)).not.toEqual(null);
    expect(node.querySelector(`#${optionalControlsId('root_n', 'Add')}`)).toEqual(null);
    expect(node.querySelector('#root_n_a')).toEqual(null);

    await user.click(elementOf(node, `#${optionalControlsId(besideOptionsId('root_n'), 'Add')}`));

    expect(node.querySelector('#root_n_a')).not.toEqual(null);
    expect(node.querySelector('#root_n_b')).not.toEqual(null);
    expect(node.querySelector('#root_n__oneof_select')).not.toEqual(null);
    expect(node.querySelectorAll('.rjsf-remove-optional-data')).toHaveLength(1);
  });

  it('keeps the Add of an object beside oneOf options whose own uiSchemas turn the controls off', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        n: {
          type: 'object',
          properties: { a: { type: 'string' } },
          oneOf: [{ properties: { x: { type: 'string' } } }, { properties: { y: { type: 'string' } } }],
        },
      },
    };
    const off = { 'ui:enableOptionalDataFieldForType': [] };
    const { node } = createFormComponent({ schema, uiSchema: { ...objectOnUiSchema, n: { oneOf: [off, off] } } });
    expect(node.querySelector('#root_n_x')).toEqual(null);

    await user.click(elementOf(node, `#${optionalControlsId(besideOptionsId('root_n'), 'Add')}`));

    expect(node.querySelector('#root_n_a')).not.toEqual(null);
    expect(node.querySelector('#root_n_x')).not.toEqual(null);
  });

  it('submits past a ui:required field of the option of an object beside oneOf options whose own uiSchemas turn the controls off', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        n: {
          type: 'object',
          properties: { a: { type: 'string' } },
          oneOf: [{ properties: { x: { type: 'string' } } }, { properties: { y: { type: 'string' } } }],
        },
      },
    };
    const off = { 'ui:enableOptionalDataFieldForType': [] };
    const { node, onSubmit, onError } = createFormComponent({
      schema,
      uiSchema: { ...objectOnUiSchema, n: { oneOf: [{ ...off, x: { 'ui:required': true } }, off] } },
      noHtml5Validate: true,
    });
    expect(node.querySelector('#root_n_x')).toEqual(null);

    await submitForm(node, user);

    expect(onError).not.toHaveBeenCalled();
    expect(onSubmit).toHaveBeenCalled();
  });

  it('renders nothing of the selected option of an object beside its oneOf options until Add', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        n: {
          type: 'object',
          title: 'N',
          properties: { a: { type: 'string' } },
          oneOf: [{ title: 'OptA', properties: { x: { type: 'string' } } }, { properties: { y: { type: 'string' } } }],
        },
      },
    };
    const { node } = createFormComponent({
      schema,
      uiSchema: { ...objectOnUiSchema, n: { oneOf: [{ 'ui:help': 'HelpA' }, {}] } },
    });
    expect(node.querySelector('#root_n')).toEqual(null);
    expect(node.querySelector('.rjsf-multi-schema')).toEqual(null);
    expect(node.textContent).not.toContain('OptA');
    expect(node.textContent).not.toContain('HelpA');

    await user.click(elementOf(node, `#${optionalControlsId(besideOptionsId('root_n'), 'Add')}`));

    expect(node.querySelector('#root_n_x')).not.toEqual(null);
  });

  it('reports a ui:required field of the option of an object beside oneOf options under a ui:field wrapping SchemaField', async () => {
    function Wrapper(props: FieldProps) {
      const { SchemaField } = props.registry.fields;
      return <SchemaField {...props} />;
    }
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        n: {
          type: 'object',
          properties: { a: { type: 'string' } },
          oneOf: [{ properties: { x: { type: 'string' } } }, { properties: { y: { type: 'string' } } }],
        },
      },
    };
    const off = { 'ui:enableOptionalDataFieldForType': [] };
    const { node, onSubmit, onError } = createFormComponent({
      schema,
      uiSchema: {
        ...objectOnUiSchema,
        n: { 'ui:field': Wrapper, oneOf: [{ ...off, x: { 'ui:required': true } }, off] },
      },
      noHtml5Validate: true,
    });
    expect(node.querySelector('#root_n_x')).not.toEqual(null);

    await submitForm(node, user);

    expect(onError).toHaveBeenCalled();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  describe('reports a ui:required field of the option of an object beside oneOf options only while the option is on screen', () => {
    function Wrapper(props: FieldProps) {
      const { SchemaField } = props.registry.fields;
      return <SchemaField {...props} />;
    }
    const schemaWith = (own: RJSFSchema): RJSFSchema => ({
      type: 'object',
      properties: {
        n: {
          type: 'object',
          ...own,
          properties: { a: { type: 'string' } },
          oneOf: [{ properties: { x: { type: 'string' } } }, { properties: { y: { type: 'string' } } }],
        },
      },
    });
    const off = { 'ui:enableOptionalDataFieldForType': [] };
    it.each<[string, RJSFSchema, UiSchema, boolean, boolean?]>([
      [
        "a ui:field of 'ObjectField', which draws the controls beside the options",
        schemaWith({}),
        { 'ui:field': 'ObjectField' },
        false,
      ],
      [
        "a ui:field of 'SchemaField', which plans the field as though none were named",
        schemaWith({}),
        { 'ui:field': 'SchemaField' },
        false,
      ],
      [
        'a ui:field naming no registered field, which is ignored',
        schemaWith({}),
        { 'ui:field': 'Unregistered' },
        false,
      ],
      ['a $id naming a registered field that wraps SchemaField', schemaWith({ $id: 'Wrapper' }), {}, true],
      [
        'a ui:field wrapping SchemaField that the options give way to, which leaves them to its SchemaField',
        schemaWith({}),
        { 'ui:field': 'Wrapper', 'ui:fieldReplacesAnyOrOneOf': true },
        false,
      ],
      [
        "a ui:field of 'FallbackField' without the fallback UI, which leaves the option its controls",
        schemaWith({}),
        { 'ui:field': 'FallbackField' },
        true,
      ],
      [
        "a ui:field of 'FallbackField' under the fallback UI, which plans the field again",
        schemaWith({}),
        { 'ui:field': 'FallbackField' },
        false,
        true,
      ],
    ])('under %s', async (_, schema, nUiSchema, isOnScreen, useFallbackUiForUnsupportedType = false) => {
      const { node, onSubmit, onError } = createFormComponent({
        schema,
        uiSchema: { ...objectOnUiSchema, n: { ...nUiSchema, oneOf: [{ ...off, x: { 'ui:required': true } }, off] } },
        fields: { Wrapper },
        noHtml5Validate: true,
        useFallbackUiForUnsupportedType,
      });
      expect(node.querySelector('#root_n_x') !== null).toBe(isOnScreen);

      await submitForm(node, user);

      expect(onError.mock.calls.length > 0).toBe(isOnScreen);
      expect(onSubmit.mock.calls.length > 0).toBe(!isOnScreen);
    });
  });

  it('keeps an optional object nested in an object both oneOf options share behind its Add button after a switch', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      $defs: {
        Config: {
          type: 'object',
          properties: {
            name: { type: 'string' },
            advanced: { type: 'object', properties: { level: { type: 'string' } } },
          },
        },
      },
      properties: {
        job: {
          type: 'object',
          oneOf: [
            { title: 'A', properties: { kind: { type: 'string', const: 'a' }, config: { $ref: '#/$defs/Config' } } },
            { title: 'B', properties: { kind: { type: 'string', const: 'b' }, config: { $ref: '#/$defs/Config' } } },
          ],
        },
      },
    };
    const optionUiSchema = { config: { advanced: { level: { 'ui:required': true } } } };
    const { node, onChange, onSubmit, onError } = createFormComponent({
      schema,
      uiSchema: { ...objectOnUiSchema, job: { oneOf: [optionUiSchema, optionUiSchema] } },
      initialFormData: { job: { kind: 'a', config: { name: 'x' } } },
      noHtml5Validate: true,
    });

    await user.selectOptions(elementOf(node, '#root_job__oneof_select'), 'B');

    expect(onChange.mock.lastCall?.[0].formData).toEqual({ job: { kind: 'b', config: { name: 'x' } } });
    expect(node.querySelector(`#${optionalControlsId('root_job_config_advanced', 'Add')}`)).not.toEqual(null);

    await submitForm(node, user);

    expect(onError).not.toHaveBeenCalled();
    expect(onSubmit).toHaveBeenCalled();
  });

  it('keeps an optional object in the items of an array both oneOf options share behind its Add button after a switch', async () => {
    const item: RJSFSchema = {
      type: 'object',
      properties: {
        name: { type: 'string' },
        opt: { type: 'object', properties: { level: { type: 'string' } } },
      },
    };
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        job: {
          type: 'object',
          oneOf: [
            { title: 'A', properties: { kind: { type: 'string', const: 'a' }, list: { type: 'array', items: item } } },
            { title: 'B', properties: { kind: { type: 'string', const: 'b' }, list: { type: 'array', items: item } } },
          ],
        },
      },
    };
    const optionUiSchema = { list: { items: { opt: { level: { 'ui:required': true } } } } };
    const { node, onChange, onSubmit, onError } = createFormComponent({
      schema,
      uiSchema: { ...objectOnUiSchema, job: { oneOf: [optionUiSchema, optionUiSchema] } },
      initialFormData: { job: { kind: 'a', list: [{ name: 'x' }] } },
      noHtml5Validate: true,
    });

    await user.selectOptions(elementOf(node, '#root_job__oneof_select'), 'B');

    expect(onChange.mock.lastCall?.[0].formData).toEqual({ job: { kind: 'b', list: [{ name: 'x' }] } });
    expect(node.querySelector(`#${optionalControlsId('root_job_list_0_opt', 'Add')}`)).not.toEqual(null);

    await submitForm(node, user);

    expect(onError).not.toHaveBeenCalled();
    expect(onSubmit).toHaveBeenCalled();
  });

  it('keeps an optional object added in an array item after a switch drops an item before it', async () => {
    const row: RJSFSchema = {
      type: 'array',
      items: {
        type: 'object',
        properties: { k: { type: 'string' }, opt: { type: 'object', properties: { level: { type: 'string' } } } },
      },
    };
    const rowDroppingBad: RJSFSchema = { ...row, oneOf: [{ enum: [[{ k: 'ok', opt: {} }], []] }] };
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        job: {
          type: 'object',
          oneOf: [
            { title: 'A', properties: { rows: { type: 'array', items: row } } },
            { title: 'B', properties: { rows: { type: 'array', items: rowDroppingBad } } },
          ],
        },
      },
    };
    const { node, onChange } = createFormComponent({
      schema,
      uiSchema: objectOnUiSchema,
      initialFormData: { job: { rows: [[{ k: 'bad' }], [{ k: 'ok', opt: {} }]] } },
    });

    await user.selectOptions(elementOf(node, '#root_job__oneof_select'), 'B');

    expect(onChange.mock.lastCall?.[0].formData).toEqual({ job: { rows: [[{ k: 'ok', opt: {} }]] } });
  });

  it('keeps an optional object added in an array item after a switch both drops an item before it and cuts to maxItems (#5768)', async () => {
    const row: RJSFSchema = {
      type: 'array',
      items: {
        type: 'object',
        properties: { k: { type: 'string' }, opt: { type: 'object', properties: { level: { type: 'string' } } } },
      },
    };
    const rowDroppingBad: RJSFSchema = { ...row, oneOf: [{ enum: [[{ k: 'ok', opt: {} }], [{ k: 'z' }]] }] };
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        job: {
          type: 'object',
          oneOf: [
            { title: 'A', properties: { rows: { type: 'array', items: row } } },
            { title: 'B', properties: { rows: { type: 'array', items: rowDroppingBad, maxItems: 2 } } },
          ],
        },
      },
    };
    const { node, onChange } = createFormComponent({
      schema,
      uiSchema: objectOnUiSchema,
      initialFormData: { job: { rows: [[{ k: 'bad' }], [{ k: 'ok', opt: {} }], [{ k: 'z' }]] } },
    });

    await user.selectOptions(elementOf(node, '#root_job__oneof_select'), 'B');

    expect(onChange.mock.lastCall?.[0].formData).toEqual({ job: { rows: [[{ k: 'ok', opt: {} }], [{ k: 'z' }]] } });
  });

  it('leaves out an optional object the user never added in an array item after a switch drops another item (#5768)', async () => {
    const row: RJSFSchema = {
      type: 'array',
      items: {
        type: 'object',
        properties: { k: { type: 'string' }, opt: { type: 'object', properties: { level: { type: 'string' } } } },
      },
    };
    // Only a row holding 'bad' resolves to the `enum`, which doesn't list it, so only that row is dropped
    const rowDroppingBad: RJSFSchema = {
      ...row,
      if: { contains: { type: 'object', properties: { k: { const: 'bad' } }, required: ['k'] } },
      then: { enum: [[]] },
    };
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        job: {
          type: 'object',
          oneOf: [
            { title: 'A', properties: { rows: { type: 'array', items: row } } },
            { title: 'B', properties: { rows: { type: 'array', items: rowDroppingBad } } },
          ],
        },
      },
    };
    const { node, onChange } = createFormComponent({
      schema,
      uiSchema: objectOnUiSchema,
      initialFormData: { job: { rows: [[{ k: 'bad' }], [{ k: 'a' }]] } },
    });

    await user.selectOptions(elementOf(node, '#root_job__oneof_select'), 'B');

    expect(onChange.mock.lastCall?.[0].formData).toEqual({ job: { rows: [[{ k: 'a' }]] } });
  });

  it('leaves out an optional object holding null after a switch, rather than showing it added (#5768)', async () => {
    const o: RJSFSchema = { type: 'object', required: ['x'], properties: { x: { type: 'string' } } };
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        job: {
          type: 'object',
          oneOf: [
            { title: 'A', properties: { o, a: { type: 'string' } } },
            { title: 'B', properties: { o, b: { type: 'string' } } },
          ],
        },
      },
    };
    const { node, onChange } = createFormComponent({
      schema,
      uiSchema: objectOnUiSchema,
      initialFormData: { job: { o: null, a: 'v' } },
    });

    await user.selectOptions(elementOf(node, '#root_job__oneof_select'), 'B');

    expect(onChange.mock.lastCall?.[0].formData).toEqual({ job: {} });
  });

  it('leaves out an optional object in an array item kept after a switch cuts the array to maxItems', async () => {
    const row: RJSFSchema = {
      type: 'object',
      properties: { k: { type: 'string' }, opt: { type: 'object', properties: { level: { type: 'string' } } } },
    };
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        job: {
          type: 'object',
          oneOf: [
            { title: 'A', properties: { rows: { type: 'array', items: row } } },
            { title: 'B', properties: { rows: { type: 'array', items: row, maxItems: 1 } } },
          ],
        },
      },
    };
    const { node, onChange } = createFormComponent({
      schema,
      uiSchema: objectOnUiSchema,
      initialFormData: { job: { rows: [{ k: 'a' }, { k: 'b' }] } },
    });

    await user.selectOptions(elementOf(node, '#root_job__oneof_select'), 'B');

    expect(onChange.mock.lastCall?.[0].formData).toEqual({ job: { rows: [{ k: 'a' }] } });
  });

  it('leaves out an optional object in an array item kept after a switch cuts a $ref array to its maxItems', async () => {
    const row: RJSFSchema = {
      type: 'object',
      properties: { k: { type: 'string' }, opt: { type: 'object', properties: { level: { type: 'string' } } } },
    };
    const schema: RJSFSchema = {
      definitions: { shortRows: { type: 'array', items: row, maxItems: 1 } },
      type: 'object',
      properties: {
        job: {
          type: 'object',
          oneOf: [
            { title: 'A', properties: { rows: { type: 'array', items: row } } },
            { title: 'B', properties: { rows: { $ref: '#/definitions/shortRows' } } },
          ],
        },
      },
    };
    const { node, onChange } = createFormComponent({
      schema,
      uiSchema: objectOnUiSchema,
      initialFormData: { job: { rows: [{ k: 'a' }, { k: 'b' }] } },
    });

    await user.selectOptions(elementOf(node, '#root_job__oneof_select'), 'B');

    expect(onChange.mock.lastCall?.[0].formData).toEqual({ job: { rows: [{ k: 'a' }] } });
  });

  it('leaves out an optional object in an array item kept after a switch cuts the array to a maxItems its items set', async () => {
    const row: RJSFSchema = {
      type: 'object',
      properties: { k: { type: 'string' }, opt: { type: 'object', properties: { level: { type: 'string' } } } },
    };
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        job: {
          type: 'object',
          oneOf: [
            { title: 'A', properties: { rows: { type: 'array', items: row } } },
            {
              title: 'B',
              properties: {
                rows: {
                  type: 'array',
                  items: row,
                  if: { contains: { properties: { k: { const: 'b' } }, required: ['k'] } },
                  then: { maxItems: 1 },
                },
              },
            },
          ],
        },
      },
    };
    const { node, onChange } = createFormComponent({
      schema,
      uiSchema: objectOnUiSchema,
      initialFormData: { job: { rows: [{ k: 'a' }, { k: 'b' }] } },
    });

    await user.selectOptions(elementOf(node, '#root_job__oneof_select'), 'B');

    expect(onChange.mock.lastCall?.[0].formData).toEqual({ job: { rows: [{ k: 'a' }] } });
  });

  it('keeps an optional object in an extra key both oneOf options share behind the Add button its additionalProperties uiSchema asks for after a switch', async () => {
    const map: RJSFSchema = {
      type: 'object',
      additionalProperties: {
        type: 'object',
        properties: { opt: { type: 'object', properties: { level: { type: 'string' } } } },
      },
    };
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        job: {
          type: 'object',
          oneOf: [
            { title: 'A', properties: { kind: { type: 'string', const: 'a' }, map } },
            { title: 'B', properties: { kind: { type: 'string', const: 'b' }, map } },
          ],
        },
      },
    };
    const optionUiSchema = {
      map: { additionalProperties: { opt: { 'ui:enableOptionalDataFieldForType': ['object'] } } },
    };
    const { node, onChange } = createFormComponent({
      schema,
      uiSchema: { job: { oneOf: [optionUiSchema, optionUiSchema] } },
      initialFormData: { job: { kind: 'a', map: { k: {} } } },
    });

    await user.selectOptions(elementOf(node, '#root_job__oneof_select'), 'B');

    expect(onChange.mock.lastCall?.[0].formData).toEqual({ job: { kind: 'b', map: { k: {} } } });
  });

  it('opts an object whose default is {} in on Add and out on Remove (#5427)', async () => {
    const metaSchema: RJSFSchema = {
      type: 'object',
      properties: { meta: { type: 'object', additionalProperties: { type: 'string' } } },
    };
    const { node, onChange } = createFormComponent({ schema: metaSchema, uiSchema: objectOnUiSchema });

    await user.click(elementOf(node, `#${optionalControlsId('root_meta', 'Add')}`));

    expect(onChange.mock.lastCall?.[0]).toMatchObject({ formData: { meta: {} }, dirtyFields: { meta: true } });
    expect(node.querySelector(`#${optionalControlsId('root_meta', 'Add')}`)).toEqual(null);

    await user.click(elementOf(node, `#${optionalControlsId('root_meta', 'Remove')}`));

    expect(onChange.mock.lastCall?.[0].formData).toEqual({});
    expect(node.querySelector(`#${optionalControlsId('root_meta', 'Add')}`)).not.toEqual(null);
  });
});

describe('nameGenerator', () => {
  it('should generate bracket notation names for simple fields', () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        firstName: { type: 'string' },
        lastName: { type: 'string' },
      },
    };
    const { node } = createFormComponent({ schema, nameGenerator: bracketNameGenerator });

    const firstNameInput = node.querySelector('#root_firstName');
    const lastNameInput = node.querySelector('#root_lastName');

    expect(firstNameInput).toHaveAttribute('name', 'root[firstName]');
    expect(lastNameInput).toHaveAttribute('name', 'root[lastName]');
  });

  it('should generate dot notation names for simple fields', () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        firstName: { type: 'string' },
        lastName: { type: 'string' },
      },
    };
    const { node } = createFormComponent({ schema, nameGenerator: dotNotationNameGenerator });

    const firstNameInput = node.querySelector('#root_firstName');
    const lastNameInput = node.querySelector('#root_lastName');

    expect(firstNameInput).toHaveAttribute('name', 'root.firstName');
    expect(lastNameInput).toHaveAttribute('name', 'root.lastName');
  });

  it('should generate bracket notation names for nested objects', () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        person: {
          type: 'object',
          properties: {
            firstName: { type: 'string' },
            address: {
              type: 'object',
              properties: {
                street: { type: 'string' },
                city: { type: 'string' },
              },
            },
          },
        },
      },
    };
    const { node } = createFormComponent({ schema, nameGenerator: bracketNameGenerator });

    const firstNameInput = node.querySelector('#root_person_firstName');
    const streetInput = node.querySelector('#root_person_address_street');
    const cityInput = node.querySelector('#root_person_address_city');

    expect(firstNameInput).toHaveAttribute('name', 'root[person][firstName]');
    expect(streetInput).toHaveAttribute('name', 'root[person][address][street]');
    expect(cityInput).toHaveAttribute('name', 'root[person][address][city]');
  });

  it('should generate bracket notation names for array items', () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        tags: {
          type: 'array',
          items: { type: 'string' },
        },
      },
    };
    const formData = {
      tags: ['foo', 'bar'],
    };
    const { node } = createFormComponent({ schema, initialFormData: formData, nameGenerator: bracketNameGenerator });

    const firstTagInput = node.querySelector('#root_tags_0');
    const secondTagInput = node.querySelector('#root_tags_1');

    expect(firstTagInput).toHaveAttribute('name', 'root[tags][0]');
    expect(secondTagInput).toHaveAttribute('name', 'root[tags][1]');
  });

  it('should generate bracket notation names for array of objects', () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        tasks: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              done: { type: 'boolean' },
            },
          },
        },
      },
    };
    const formData = {
      tasks: [
        { title: 'Task 1', done: false },
        { title: 'Task 2', done: true },
      ],
    };
    const { node } = createFormComponent({ schema, initialFormData: formData, nameGenerator: bracketNameGenerator });

    const firstTaskTitleInput = node.querySelector('#root_tasks_0_title');
    const firstTaskDoneInput = node.querySelector('#root_tasks_0_done');
    const secondTaskTitleInput = node.querySelector('#root_tasks_1_title');
    const secondTaskDoneInput = node.querySelector('#root_tasks_1_done');

    expect(firstTaskTitleInput).toHaveAttribute('name', 'root[tasks][0][title]');
    expect(firstTaskDoneInput).toHaveAttribute('name', 'root[tasks][0][done]');
    expect(secondTaskTitleInput).toHaveAttribute('name', 'root[tasks][1][title]');
    expect(secondTaskDoneInput).toHaveAttribute('name', 'root[tasks][1][done]');
  });

  it('should generate bracket notation names for select widgets', () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        color: {
          type: 'string',
          enum: ['red', 'green', 'blue'],
        },
      },
    };
    const { node } = createFormComponent({ schema, nameGenerator: bracketNameGenerator });

    const selectInput = node.querySelector('#root_color');
    expect(selectInput).toHaveAttribute('name', 'root[color]');
  });

  it('should generate bracket notation names for radio widgets', () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        option: {
          type: 'string',
          enum: ['foo', 'bar'],
        },
      },
    };
    const uiSchema: UiSchema = {
      option: {
        'ui:widget': 'radio',
      },
    };
    const { node } = createFormComponent({ schema, uiSchema, nameGenerator: bracketNameGenerator });

    const radioInputs = node.querySelectorAll('input[type="radio"]');
    expect(radioInputs[0]).toHaveAttribute('name', 'root[option]');
    expect(radioInputs[1]).toHaveAttribute('name', 'root[option]');
  });

  it('should generate bracket notation names for checkboxes widgets', () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        choices: {
          type: 'array',
          items: {
            type: 'string',
            enum: ['foo', 'bar', 'baz'],
          },
          uniqueItems: true,
        },
      },
    };
    const uiSchema: UiSchema = {
      choices: {
        'ui:widget': 'checkboxes',
      },
    };
    const { node } = createFormComponent({ schema, uiSchema, nameGenerator: bracketNameGenerator });

    const checkboxInputs = node.querySelectorAll('input[type="checkbox"]');
    // Checkboxes for multi-value fields have [] appended to indicate multiple values
    expect(checkboxInputs[0]).toHaveAttribute('name', 'root[choices][]');
    expect(checkboxInputs[1]).toHaveAttribute('name', 'root[choices][]');
    expect(checkboxInputs[2]).toHaveAttribute('name', 'root[choices][]');
  });

  it('should generate bracket notation names for textarea widgets', () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        description: { type: 'string' },
      },
    };
    const uiSchema: UiSchema = {
      description: {
        'ui:widget': 'textarea',
      },
    };
    const { node } = createFormComponent({ schema, uiSchema, nameGenerator: bracketNameGenerator });

    const textareaInput = node.querySelector('#root_description');
    expect(textareaInput).toHaveAttribute('name', 'root[description]');
  });

  it('should use default id if nameGenerator is not provided', () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        firstName: { type: 'string' },
      },
    };
    const { node } = createFormComponent({ schema });

    const firstNameInput = node.querySelector('#root_firstName');
    expect(firstNameInput).toHaveAttribute('name', 'root_firstName');
  });

  it('should handle nameGenerator with number fields', () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        age: { type: 'number' },
        count: { type: 'integer' },
      },
    };
    const { node } = createFormComponent({ schema, nameGenerator: bracketNameGenerator });

    const ageInput = node.querySelector('#root_age');
    const countInput = node.querySelector('#root_count');

    expect(ageInput).toHaveAttribute('name', 'root[age]');
    expect(countInput).toHaveAttribute('name', 'root[count]');
  });

  it('should handle nameGenerator with boolean fields', () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        active: { type: 'boolean' },
      },
    };
    const { node } = createFormComponent({ schema, nameGenerator: bracketNameGenerator });

    const activeInput = node.querySelector('#root_active');
    expect(activeInput).toHaveAttribute('name', 'root[active]');
  });
});

describe('initialFormData feature to prevent form reset', () => {
  const schema: RJSFSchema = {
    title: 'Reset Example',
    properties: {
      name: { type: 'string', title: 'Name' },
    },
  };
  interface ResetData {
    name?: string;
  }
  const data: ResetData = { name: 'initial_id' };
  /** This was adapted from the [example](https://playcode.io/2038613) provided in issue #391
   */
  const FormWrapper = ({ formData, initialFormData }: { formData?: ResetData; initialFormData?: ResetData }) => {
    const [isPending, setIsPending] = useState(false);

    // Cleared on unmount: a test ends well inside the 3 seconds, and a timer firing after the file's environment is
    // torn down sets state with no `window` left, which fails the run
    useEffect(() => {
      if (!isPending) {
        return undefined;
      }
      const timer = setTimeout(() => setIsPending(false), 3000);
      return () => clearTimeout(timer);
    }, [isPending]);

    const handleSubmit = () => setIsPending(true);

    const props: NoValFormProps = {
      schema,
      ...(formData !== undefined && { formData }),
    };

    return (
      <Form
        initialFormData={initialFormData}
        validator={validator}
        onSubmit={handleSubmit}
        disabled={isPending}
        {...props}
      />
    );
  };
  it('show that a Form keeps the edits when the parent passes formData and stores nothing back', async () => {
    // The form owns the edit; `formData` only seeds it on mount, so the parent passing it again leaves the edit in place
    const { container } = render(<FormWrapper formData={data} />);
    let input = container.querySelector<HTMLInputElement>('input')!;
    expect(input).toHaveAttribute('value', data.name);

    await user.clear(input);
    await user.type(input, 'new value');
    input = container.querySelector('input')!;
    expect(input).toHaveAttribute('value', 'new value');

    await submitForm(container.querySelector('form')!, user);

    input = container.querySelector('input')!;
    expect(input).toHaveAttribute('value', 'new value');
  });
  it('show that Form does not reset with initialFormData', async () => {
    const { container } = render(<FormWrapper initialFormData={data} />);
    let input = container.querySelector<HTMLInputElement>('input')!;
    expect(input).toHaveAttribute('value', data.name);

    await user.clear(input);
    await user.type(input, 'new value');
    input = container.querySelector('input')!;
    expect(input).toHaveAttribute('value', 'new value');

    await submitForm(container.querySelector('form')!, user);

    input = container.querySelector('input')!;
    expect(input).toHaveAttribute('value', 'new value');
  });
});

describe('extraErrors set after submit (#4965)', () => {
  it('should show extraErrors when set for the first time via onSubmit callback', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        foo: { type: 'string' },
      },
    };

    const sampleErrors: ErrorSchema = {
      foo: {
        __errors: ['Sample error on field foo'],
      },
    };

    function Wrapper() {
      const [extraErrors, setExtraErrors] = useState<ErrorSchema>({});

      const onSubmit = useCallback(async () => {
        setExtraErrors({});
        await delayPromise(50);
        setExtraErrors(sampleErrors);
      }, []);

      return <Form schema={schema} validator={validator} onSubmit={onSubmit} extraErrors={extraErrors} />;
    }

    const { container } = render(<Wrapper />);
    const form = container.querySelector('form')!;

    await submitForm(form, user);

    await actWrappedDelayPromise();

    expect(container.querySelectorAll('.rjsf-error-detail li')).toHaveLength(1);
  });

  it('should show extraErrors when set for the first time via async onSubmit callback', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      required: ['a', 'b'],
      properties: {
        a: { type: 'integer', title: 'A', default: 10 },
        b: { type: 'integer', title: 'B' },
      },
    };

    const sampleErrors: ErrorSchema = {
      __errors: ['Simulated submit failure.'],
      a: { __errors: ['Sample error on field a'] },
      b: { __errors: ['Sample error on field b'] },
    };

    function Wrapper() {
      const [extraErrors, setExtraErrors] = useState<ErrorSchema>({});

      const onSubmit = useCallback(async () => {
        setExtraErrors({});
        await delayPromise();
        setExtraErrors(sampleErrors);
      }, []);

      // oxlint-disable-next-line typescript/no-deprecated
      return <Form schema={schema} validator={validator} onSubmit={onSubmit} extraErrors={extraErrors} noValidate />;
    }

    const { container } = render(<Wrapper />);
    const form = container.querySelector('form')!;

    // forceFireEvent=true: clicking the submit button focuses it, blurring the
    // currently focused field and firing onChange which may mutate formData before
    // the submit handler runs. fireEvent.submit bypasses that side-effect chain.
    await submitForm(form, user, true);

    await actWrappedDelayPromise(200);

    const errorItems = container.querySelectorAll('.rjsf-error-detail li');
    expect(errorItems.length).toBeGreaterThan(0);
  });

  it('should show extraErrors after successful validation and async onSubmit', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        foo: { type: 'string' },
      },
    };

    const sampleErrors: ErrorSchema = {
      foo: { __errors: ['Server-side error'] },
    };

    function Wrapper() {
      const [extraErrors, setExtraErrors] = useState<ErrorSchema>({});

      const onSubmit = useCallback(async () => {
        setExtraErrors({});
        await delayPromise();
        setExtraErrors(sampleErrors);
      }, []);

      return <Form schema={schema} validator={validator} onSubmit={onSubmit} extraErrors={extraErrors} />;
    }

    const { container } = render(<Wrapper />);
    const form = container.querySelector('form')!;

    await submitForm(form, user);

    await actWrappedDelayPromise(200);

    expect(errorListMessages(container)).toEqual(['.foo Server-side error']);
    expect(fieldErrorsById(container)).toEqual({ root_foo: ['Server-side error'] });
  });
});

describe('extraErrors not duplicated when sibling array field mutated (#5041)', () => {
  it('should not accumulate duplicate extraErrors after array item is added', async () => {
    // Reproduces https://github.com/rjsf-team/react-jsonschema-form/issues/5041
    // A change must re-merge extraErrors onto the AJV-only error schema, not onto one that
    // already contains them, or __errors are appended again on every array mutation.
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        name: { type: 'string' },
        items: {
          type: 'array',
          items: { type: 'string' },
        },
      },
    };

    const extraErrors: ErrorSchema = {
      name: { __errors: ['Name is required'] },
    };

    function Wrapper() {
      return <Form schema={schema} validator={validator} extraErrors={extraErrors} />;
    }

    const { container } = render(<Wrapper />);
    const form = container.firstElementChild!;

    // Add an item to the sibling array field
    const addBtn = form.querySelector('.rjsf-btn-add');
    await user.click(addBtn!);

    // The name field's extraErrors should still contain exactly one error
    expect(fieldErrorsById(form).root_name).toEqual(['Name is required']);
  });

  it('should not accumulate duplicate extraErrors in the error list when a field raises a custom error', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      required: ['bar'],
      properties: { foo: { type: 'string' }, bar: { type: 'string' } },
    };
    function RaisingField({ formData, onChange, fieldPath }: FieldProps) {
      return (
        <input
          type='text'
          value={typeof formData === 'string' ? formData : ''}
          onChange={(event) => onChange(event.target.value, fieldPath, { __errors: ['custom!'] })}
        />
      );
    }
    const { node } = createFormComponent({
      schema,
      fields: { StringField: RaisingField },
      extraErrors: { foo: { __errors: ['extra!'] } },
    });
    // A submit puts a real validation error into `schemaValidationErrorSchema`, which is the base the custom-error
    // path re-merges onto
    await submitForm(node, user);

    await user.type(node.querySelectorAll<HTMLInputElement>('input[type=text]')[0], 'abc');

    expect(errorListMessages(node).filter((message) => message.endsWith('extra!'))).toHaveLength(1);
  });
});

describe('patternProperties with fixed properties (#4518)', () => {
  it('should submit valid formData after a nested string field is cleared (no undefined leaf values)', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        annotations: {
          type: 'object',
          additionalProperties: {
            type: 'string',
          },
          patternProperties: {
            '^.+$': {
              type: 'string',
            },
          },
          description: 'A set of key-value annotations.',
          properties: {
            testEmptyAnnotation1: {
              type: 'string',
              title: 'annotation1',
            },
            testEmptyAnnotation2: {
              type: 'string',
              title: 'annotation2',
            },
          },
        },
      },
    };

    const { container, node, onSubmit, onError } = createFormComponent({
      schema,
      initialFormData: { annotations: {} },
    });

    await submitForm(node, user);
    expect(onError).not.toHaveBeenCalled();
    expect(onSubmit).toHaveBeenCalled();
    onSubmit.mockClear();
    onError.mockClear();

    const input = container.querySelector<HTMLInputElement>('#root_annotations_testEmptyAnnotation1');
    expect(input).toBeInTheDocument();
    await user.type(input!, 'hello');
    await user.clear(input!);

    await submitForm(node, user);
    expect(onError).not.toHaveBeenCalled();
    expect(onSubmit).toHaveBeenCalled();
    const { formData } = onSubmit.mock.calls[onSubmit.mock.calls.length - 1][0];
    expect(formData).toEqual({ annotations: {} });
  });
});

describe('clearing a field with a schema default does not re-apply the default (#5125)', () => {
  it('field stays empty after the user clears a string field that has a default value', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        name: { type: 'string', default: 'Chuck' },
      },
    };

    const { container, node, onSubmit, onError } = createFormComponent({ schema });

    // Initial default is populated
    const input = container.querySelector<HTMLInputElement>('#root_name');
    expect(input).toBeInTheDocument();
    expect(input!.value).toBe('Chuck');

    // User clears the field
    await user.clear(input!);
    expect(input!.value).toBe('');

    // After clearing, the field must NOT re-fill with the default
    expect(input!.value).toBe('');

    // Submitting should succeed and the cleared field must not carry the default
    await submitForm(node, user);
    expect(onError).not.toHaveBeenCalled();
    expect(onSubmit).toHaveBeenCalled();
    const { formData } = onSubmit.mock.calls[onSubmit.mock.calls.length - 1][0];
    expect(formData).not.toHaveProperty('name', 'Chuck');
  });

  it('clearing a second field does not re-apply the default to a previously-cleared field', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        someStrings: { type: 'string', default: 'Chuck' },
        someNumbers: { type: 'number', default: 1 },
      },
    };

    const { container, node, onSubmit, onError } = createFormComponent({ schema });
    const stringsInput = container.querySelector<HTMLInputElement>('#root_someStrings');
    const numbersInput = container.querySelector<HTMLInputElement>('#root_someNumbers');

    expect(stringsInput).toBeInTheDocument();
    expect(numbersInput).toBeInTheDocument();
    expect(stringsInput!.value).toBe('Chuck');
    expect(numbersInput!.value).toBe('1');

    // Clear the first field
    await user.clear(stringsInput!);
    expect(stringsInput!.value).toBe('');

    // Clear the second field — the first must NOT get its default re-applied
    await user.clear(numbersInput!);
    expect(stringsInput!.value).toBe('');
    expect(numbersInput!.value).toBe('');

    // Clear the first field again — the second must NOT get its default re-applied
    await user.clear(stringsInput!);
    expect(stringsInput!.value).toBe('');
    expect(numbersInput!.value).toBe('');

    // Submitting should succeed and the cleared field must not carry the default
    await submitForm(node, user);
    expect(onError).not.toHaveBeenCalled();
    expect(onSubmit).toHaveBeenCalled();

    // The formData must not contain the default values for either field
    const { formData } = onSubmit.mock.calls[onSubmit.mock.calls.length - 1][0];
    expect(formData).not.toHaveProperty('someStrings', 'Chuck');
    expect(formData).not.toHaveProperty('someNumbers', 1);
  });

  describe("under 'useDefaultIfFormDataUndefined'", () => {
    const defaultFormStateBehavior = { mergeDefaultsIntoFormData: 'useDefaultIfFormDataUndefined' } as const;
    const SCALAR_OPTIONS: RJSFSchema[] = [
      { title: 'S', type: 'string' },
      { title: 'N', type: 'number' },
    ];

    describe('how long a clear lasts', () => {
      it('stays cleared through a prop change that leaves its field as it was', async () => {
        const properties: RJSFSchema['properties'] = { a: { type: 'string', default: 'A' }, b: { type: 'string' } };
        const schema: RJSFSchema = { type: 'object', properties };
        const { node, rerender } = createFormComponent({ schema, defaultFormStateBehavior });

        await user.clear(elementOf(node, 'input#root_a'));
        rerender({
          schema: { type: 'object', properties: { ...properties, b: { type: 'string', enum: ['x', 'y'] } } },
          defaultFormStateBehavior,
        });

        expect(elementOf(node, 'input#root_a')).toHaveValue('');
      });

      it('gives way to the default when a prop change changes its field', async () => {
        const schema: RJSFSchema = { type: 'object', properties: { a: { type: 'string', default: 'A' } } };
        const { node, rerender } = createFormComponent({ schema, defaultFormStateBehavior });

        await user.clear(elementOf(node, 'input#root_a'));
        rerender({
          schema: { type: 'object', properties: { a: { type: 'string', default: 'B' } } },
          defaultFormStateBehavior,
        });

        expect(elementOf(node, 'input#root_a')).toHaveValue('B');
      });

      it('gives way when an option switch gives its field another type', async () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            p: {
              type: 'object',
              default: { x: 5 },
              oneOf: [
                { title: 'A', properties: { x: { type: 'string' } } },
                { title: 'B', properties: { x: { type: 'number' } } },
              ],
            },
          },
        };
        const { node, onChange } = createFormComponent({
          schema,
          defaultFormStateBehavior,
          initialFormData: { p: { x: 'abc' } },
        });

        await user.clear(elementOf(node, 'input#root_p_x'));
        await user.selectOptions(elementOf(node, 'select#root_p__oneof_select'), 'B');

        expect(onChange.mock.lastCall?.[0].formData).toEqual({ p: { x: 5 } });
      });

      it('gives way when an option switch changes the default the option declares for its field', async () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            p: {
              type: 'object',
              oneOf: [
                { title: 'A', properties: { x: { type: 'string' } } },
                { title: 'B', default: { x: 'B' }, properties: { x: { type: 'string' } } },
              ],
            },
          },
        };
        const { node, onChange } = createFormComponent({ schema, initialFormData: { p: { x: 'typed' } } });

        await user.clear(elementOf(node, 'input#root_p_x'));
        await user.selectOptions(elementOf(node, 'select#root_p__oneof_select'), 'B');

        expect(onChange.mock.lastCall?.[0].formData).toEqual({ p: { x: 'B' } });
      });

      it('fills a setFieldValue() undefined whose default arrives in a later round', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            a: { type: 'string' },
            flag: { type: 'boolean' },
            other: { type: 'string' },
          },
          allOf: [
            {
              if: { properties: { a: { const: 'q' } }, required: ['a'] },
              else: { properties: { flag: { default: true } } },
            },
            {
              if: { properties: { flag: { const: true } }, required: ['flag'] },
              then: { properties: { a: { default: 'x' }, other: { enum: ['new'] } } },
            },
          ],
        };
        const ref = createFormRef();
        createFormComponent({ ref, schema, defaultFormStateBehavior, initialFormData: { a: 'q', other: 'old' } });

        act(() => handleOf(ref).setFieldValue('a', undefined));

        expect(handleOf(ref).getFormData()).toEqual({ a: 'x', flag: true, other: 'new' });
      });

      describe('a null array item whose item default changes', () => {
        const schemaOf = (itemType: RJSFSchema['type']): RJSFSchema => ({
          type: 'object',
          properties: { flag: { type: 'boolean' }, list: { type: 'array', items: { type: itemType, default: 'x' } } },
          if: { properties: { flag: { const: true } }, required: ['flag'] },
          then: { properties: { list: { type: 'array', items: { type: itemType, default: 'y' } } } },
        });

        it('stays when the item accepts null', async () => {
          const { node, onChange } = createFormComponent({
            schema: schemaOf(['string', 'null']),
            initialFormData: { flag: false, list: [null, 'b'] },
          });

          await user.click(elementOf(node, 'input#root_flag'));

          expect(onChange.mock.lastCall?.[0].formData.list).toEqual([null, 'b']);
        });

        it('takes the new default when the item rejects null', async () => {
          const { node, onChange } = createFormComponent({
            schema: schemaOf('string'),
            defaultFormStateBehavior,
            initialFormData: { flag: false, list: ['a', 'b'] },
          });

          await user.clear(elementOf(node, 'input#root_list_0'));
          await user.click(elementOf(node, 'input#root_flag'));

          expect(onChange.mock.lastCall?.[0].formData.list).toEqual(['y', 'b']);
        });
      });

      it('keeps the row of a cleared array item when its type changes, for the new default to fill', async () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { flag: { type: 'boolean' }, list: { type: 'array', items: { type: 'string', default: 'x' } } },
          if: { properties: { flag: { const: true } }, required: ['flag'] },
          then: { properties: { list: { type: 'array', items: { type: 'number', default: 0 } } } },
        };
        const { node, onChange } = createFormComponent({
          schema,
          defaultFormStateBehavior,
          initialFormData: { flag: false, list: ['a', 'b'] },
        });

        await user.clear(elementOf(node, 'input#root_list_0'));
        expect(onChange.mock.lastCall?.[0].formData.list).toEqual([null, 'b']);
        await user.click(elementOf(node, 'input#root_flag'));

        expect(onChange.mock.lastCall?.[0].formData.list).toEqual([0]);
      });

      it.each(['readonly', 'disabled'] as const)('gives way when the data changes in a %s form', (mode) => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { mode: { type: 'string' }, x: { type: 'string' } },
          if: { properties: { mode: { const: 'b' } }, required: ['mode'] },
          then: { properties: { x: { type: 'null' } } },
        };
        const ref = createFormRef();
        const { onChange } = createFormComponent({
          ref,
          schema,
          defaultFormStateBehavior,
          [mode]: true,
          initialFormData: { mode: 'a', x: undefined },
        });

        act(() => handleOf(ref).setFieldValue('mode', 'b'));

        expect(onChange.mock.lastCall?.[0].formData).toEqual({ mode: 'b', x: null });
      });

      it.each(['readonly', 'disabled'] as const)('stays cleared through a prop change in a %s form', async (mode) => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { x: { type: 'string', default: 'D' }, y: { type: 'string' } },
        };
        const { node, rerender, getFormData } = createFormComponent({
          schema,
          defaultFormStateBehavior,
          initialFormData: { x: 'typed' },
        });

        await user.clear(elementOf(node, 'input#root_x'));
        rerender({ schema: { ...schema, title: 'Saving' }, defaultFormStateBehavior, [mode]: true });
        rerender({ schema: { ...schema, title: 'Saved' }, defaultFormStateBehavior });

        expect(getFormData()).toEqual({ x: undefined });
      });

      it.each<[string, RJSFSchema]>([
        ['default', { type: 'string', default: 'E' }],
        ['enum', { type: 'string', default: 'D', enum: ['D', 'E'] }],
      ])('gives way in a disabled form once its field gets another %s, as in an enabled one', async (_, x) => {
        const schema: RJSFSchema = { type: 'object', properties: { x: { type: 'string', default: 'D' } } };
        const changed: RJSFSchema = { type: 'object', properties: { x } };
        const enabled = createFormComponent({ schema, defaultFormStateBehavior, initialFormData: { x: 'typed' } });
        const disabled = createFormComponent({ schema, defaultFormStateBehavior, initialFormData: { x: 'typed' } });
        await user.clear(elementOf(enabled.node, 'input#root_x'));
        await user.clear(elementOf(disabled.node, 'input#root_x'));

        enabled.rerender({ schema: changed, defaultFormStateBehavior });
        disabled.rerender({ schema: changed, defaultFormStateBehavior, disabled: true });

        expect(disabled.getFormData()).toEqual(enabled.getFormData());
        expect(disabled.getFormData()).not.toEqual({ x: undefined });
      });

      it.each(['readonly', 'disabled'] as const)("keeps a %s form's values that a field change would drop", (mode) => {
        const schema: RJSFSchema = { type: 'object', properties: { x: { type: 'string' } } };
        const { rerender, getFormData } = createFormComponent({
          schema,
          defaultFormStateBehavior,
          [mode]: true,
          initialFormData: { x: 'typed' },
        });

        rerender({
          schema: { type: 'object', properties: { x: { type: 'number' } } },
          defaultFormStateBehavior,
          [mode]: true,
        });

        expect(getFormData()).toEqual({ x: 'typed' });
      });

      it.each(['readonly', 'disabled'] as const)(
        "keeps a %s form's null item that a field change would drop",
        (mode) => {
          const listOf = (enumValues: (string | null)[]): RJSFSchema => ({
            type: 'object',
            properties: { list: { type: 'array', items: { type: ['string', 'null'], enum: enumValues } } },
          });
          const { rerender, getFormData } = createFormComponent({
            schema: listOf(['a', null]),
            defaultFormStateBehavior,
            [mode]: true,
            initialFormData: { list: [null, 'a'] },
          });

          rerender({ schema: listOf(['a', 'b']), defaultFormStateBehavior, [mode]: true });

          expect(getFormData()).toEqual({ list: [null, 'a'] });
        },
      );

      it.each(['readonly', 'disabled'] as const)(
        'moves no clear of a %s form onto the item after one a field change drops',
        async (mode) => {
          const listOf = (list: RJSFSchema): RJSFSchema => ({ type: 'object', properties: { list } });
          const { node, rerender, getFormData } = createFormComponent({
            schema: listOf({ type: 'array', items: { type: 'string' } }),
            defaultFormStateBehavior,
            initialFormData: { list: ['typed', null, 'v'] },
          });
          await user.clear(elementOf(node, 'input#root_list_0'));
          rerender({
            schema: listOf({ type: 'array', items: { type: 'number' } }),
            defaultFormStateBehavior,
            [mode]: true,
          });
          expect(getFormData()).toEqual({ list: [null, 'v'] });

          rerender({
            schema: listOf({ type: 'array', items: { type: 'number' }, default: [1, 2] }),
            defaultFormStateBehavior,
            [mode]: true,
          });

          expect(getFormData()).toEqual({ list: [1, 'v'] });
        },
      );

      it('keeps a clear on its item when a field change drops an item before it', async () => {
        const listOf = (values: (string | null)[], extra: RJSFSchema = {}): RJSFSchema => ({
          type: 'object',
          properties: { list: { type: 'array', items: { type: ['string', 'null'], enum: values }, ...extra } },
        });
        const { node, rerender, getFormData } = createFormComponent({
          schema: listOf(['a', 'b', 'typed', null]),
          defaultFormStateBehavior,
          initialFormData: { list: ['b', 'typed'] },
        });
        await user.selectOptions(elementOf(node, 'select#root_list_1'), '');
        rerender({ schema: listOf(['a', 'typed', null]), defaultFormStateBehavior });
        expect(getFormData()).toEqual({ list: [null] });

        rerender({ schema: listOf(['a', 'typed', null], { default: ['a'] }), defaultFormStateBehavior });

        expect(getFormData()).toEqual({ list: [null] });
      });

      it.each(['readonly', 'disabled'] as const)(
        "fills a %s form's undefined the user didn't clear once its field's default changes, as an enabled form does",
        (mode) => {
          const withDefault = (x: string): RJSFSchema => ({
            type: 'object',
            properties: { x: { type: 'string', default: x } },
          });
          const { rerender, getFormData } = createFormComponent({
            schema: withDefault('D'),
            [mode]: true,
            initialFormData: { x: undefined },
          });

          rerender({ schema: withDefault('E'), [mode]: true });

          expect(getFormData()).toEqual({ x: 'E' });
        },
      );

      it("gives way under the default merge mode too, once the field's default changes", async () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { mode: { type: 'string', enum: ['a', 'b'] }, x: { type: 'string' } },
          if: { properties: { mode: { const: 'b' } }, required: ['mode'] },
          then: { properties: { x: { default: 'X' } } },
        };
        const { node, onChange } = createFormComponent({ schema, initialFormData: { mode: 'a', x: 'typed' } });

        await user.clear(elementOf(node, 'input#root_x'));
        await user.selectOptions(elementOf(node, 'select#root_mode'), 'b');

        expect(onChange.mock.lastCall?.[0].formData).toEqual({ mode: 'b', x: 'X' });
      });

      it('stays cleared when a widget clears a select of constants with a default', async () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { s: { type: 'string', default: 'a', oneOf: [{ const: 'a' }, { const: 'b' }] } },
        };
        function ClearingWidget({ onChange }: WidgetProps) {
          return (
            <button type='button' onClick={() => onChange(undefined)}>
              clear
            </button>
          );
        }
        const { node, onChange } = createFormComponent({
          schema,
          defaultFormStateBehavior,
          uiSchema: { s: { 'ui:widget': ClearingWidget } },
        });

        await user.click(elementOf(node, '#root_s, button[type=button]'));

        expect(onChange.mock.lastCall?.[0].formData).toEqual({ s: undefined });
      });

      it('gives a copied array item the clears of the row it copies', async () => {
        const schema: RJSFSchema = {
          type: 'array',
          items: { type: 'object', properties: { a: { type: 'string', default: 'A' } } },
        };
        const { node } = createFormComponent({
          schema,
          defaultFormStateBehavior,
          initialFormData: [{ a: 'typed' }],
          uiSchema: { 'ui:options': { copyable: true } },
        });

        await user.clear(elementOf(node, 'input#root_0_a'));
        await user.click(elementOf(node, '.rjsf-array-item-copy'));

        expect(elementOf(node, 'input#root_0_a')).toHaveValue('');
        expect(elementOf(node, 'input#root_1_a')).toHaveValue('');
      });

      it('keeps the reference of a container holding a clear while another field changes', async () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            group: { type: 'object', properties: { a: { type: 'string', default: 'A' } } },
            b: { type: 'string' },
          },
        };
        const { node, onChange } = createFormComponent({ schema, defaultFormStateBehavior });

        await user.clear(elementOf(node, 'input#root_group_a'));
        await user.type(elementOf(node, 'input#root_b'), 'x');
        const group = onChange.mock.lastCall?.[0].formData.group;
        await user.type(elementOf(node, 'input#root_b'), 'y');

        expect(onChange.mock.lastCall?.[0].formData.group).toBe(group);
      });

      it('keeps a clear a custom ui:field makes inside the object it writes (#5717)', async () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            o: { type: 'object', properties: { a: { type: 'string', default: 'A' }, b: { type: 'string' } } },
            c: { type: 'string' },
          },
        };
        function ClearingField({ formData, onChange, fieldPath }: FieldProps) {
          return (
            <button
              type='button'
              onClick={() => onChange(isPlainObject(formData) ? { ...formData, a: undefined } : formData, fieldPath)}
            >
              clear a
            </button>
          );
        }
        const { node, onChange } = createFormComponent({
          schema,
          defaultFormStateBehavior,
          uiSchema: { o: { 'ui:field': ClearingField } },
          initialFormData: { o: { a: 'old', b: 'x' } },
        });

        await user.click(elementOf(node, 'button[type=button]'));

        expect(onChange.mock.lastCall?.[0].formData).toEqual({ o: { a: undefined, b: 'x' } });

        await user.type(elementOf(node, 'input#root_c'), 'z');

        expect(onChange.mock.lastCall?.[0].formData).toEqual({ o: { a: undefined, b: 'x' }, c: 'z' });
      });
    });

    it('keeps an earlier cleared field empty while other fields change, until the user fills it', async () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: { a: { type: 'string', default: 'A' }, b: { type: 'string', default: 'B' } },
      };
      const { node, onChange } = createFormComponent({ schema, defaultFormStateBehavior });

      await user.clear(elementOf(node, 'input#root_a'));
      await user.clear(elementOf(node, 'input#root_b'));
      await user.type(elementOf(node, 'input#root_b'), 'x');

      expect(elementOf(node, 'input#root_a')).toHaveValue('');
      expect(onChange.mock.lastCall?.[0].formData).toEqual({ a: undefined, b: 'x' });

      await user.type(elementOf(node, 'input#root_a'), 'y');

      expect(onChange.mock.lastCall?.[0].formData).toEqual({ a: 'y', b: 'x' });
    });

    it('keeps a field cleared in one array item empty when another item changes, and when the item moves', async () => {
      const schema: RJSFSchema = {
        type: 'array',
        items: { type: 'object', properties: { a: { type: 'string', default: 'A' } } },
      };
      const { node, onChange } = createFormComponent({
        schema,
        defaultFormStateBehavior,
        initialFormData: [{ a: 'first' }, { a: 'second' }],
      });

      await user.clear(elementOf(node, 'input#root_0_a'));
      await user.type(elementOf(node, 'input#root_1_a'), '!');

      expect(elementOf(node, 'input#root_0_a')).toHaveValue('');
      expect(onChange.mock.lastCall?.[0].formData).toEqual([{ a: undefined }, { a: 'second!' }]);

      await user.click(node.querySelectorAll<HTMLButtonElement>('.rjsf-array-item-move-down')[0]);

      expect(onChange.mock.lastCall?.[0].formData).toEqual([{ a: 'second!' }, { a: undefined }]);
    });

    it('keeps an earlier cleared field empty when a transformChange rewrites a later edit', async () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: { a: { type: 'string', default: 'A' }, b: { type: 'string' } },
      };
      const { node, onChange } = createFormComponent({
        schema,
        defaultFormStateBehavior,
        transformChange: (next: unknown) =>
          isPlainObject(next) && typeof next.b === 'string' ? { ...next, b: next.b.toUpperCase() } : next,
      });

      await user.clear(elementOf(node, 'input#root_a'));
      await user.type(elementOf(node, 'input#root_b'), 'x');

      expect(elementOf(node, 'input#root_a')).toHaveValue('');
      expect(onChange.mock.lastCall?.[0].formData).toEqual({ a: undefined, b: 'X' });
    });

    it('keeps a cleared field whose default is null empty', async () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: { a: { type: ['string', 'null'], default: null } },
      };
      const { node, onChange } = createFormComponent({ schema, defaultFormStateBehavior, initialFormData: { a: 'x' } });

      await user.clear(elementOf(node, 'input#root_a'));

      expect(onChange.mock.lastCall?.[0].formData).toEqual({ a: undefined });
    });

    it('fills null back into a cleared field another edit turns into a null field', async () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: { mode: { type: 'string', enum: ['a', 'b'] }, x: { type: 'string' } },
        if: { properties: { mode: { const: 'b' } }, required: ['mode'] },
        then: { properties: { x: { type: 'null' } } },
      };
      const { node, onChange } = createFormComponent({
        schema,
        defaultFormStateBehavior,
        initialFormData: { mode: 'a', x: 'q' },
      });

      await user.clear(elementOf(node, 'input#root_x'));
      await user.selectOptions(elementOf(node, 'select#root_mode'), 'b');

      expect(onChange.mock.lastCall?.[0].formData).toEqual({ mode: 'b', x: null });
    });

    it("fills the new option's default for a field cleared under the old option", async () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: {
          p: {
            oneOf: [
              { title: 'A', type: 'object', properties: { kind: { const: 'a' }, x: { type: 'string' } } },
              {
                title: 'B',
                type: 'object',
                properties: { kind: { const: 'b' }, x: { type: 'string', default: 'X' } },
              },
            ],
          },
        },
      };
      const { node, onChange } = createFormComponent({
        schema,
        defaultFormStateBehavior,
        initialFormData: { p: { kind: 'a', x: 'abc' } },
      });

      await user.clear(elementOf(node, 'input#root_p_x'));
      await user.selectOptions(elementOf(node, 'select#root_p__oneof_select'), 'B');

      expect(onChange.mock.lastCall?.[0].formData).toEqual({ p: { kind: 'b', x: 'X' } });
    });

    it.each<[string, (ref: ReturnType<typeof createFormRef>) => void]>([
      ['at the root', (ref) => handleOf(ref).setFieldValue('', { o: { x: undefined } })],
      ['below the root', (ref) => handleOf(ref).setFieldValue('o', { x: undefined })],
    ])('fills the defaults of data setFieldValue() writes %s', (_, write) => {
      const ref = createFormRef();
      const { getFormData } = createFormComponent({
        ref,
        schema: {
          type: 'object',
          properties: { o: { type: 'object', properties: { x: { type: 'string', default: 'X' } } } },
        },
        defaultFormStateBehavior,
        initialFormData: { o: { x: 'abc' } },
      });

      act(() => write(ref));

      expect(getFormData()).toEqual({ o: { x: 'X' } });
    });

    it("fills an ancestor's default into a key an option switch empties", async () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: {
          p: {
            type: 'object',
            default: { x: 5 },
            oneOf: [
              { title: 'A', properties: { x: { type: 'string' } } },
              { title: 'B', properties: { x: { type: 'number' } } },
            ],
          },
        },
      };
      const { node, onChange } = createFormComponent({
        schema,
        defaultFormStateBehavior,
        initialFormData: { p: { x: 'abc' } },
      });

      await user.selectOptions(elementOf(node, 'select#root_p__oneof_select'), 'B');

      expect(onChange.mock.lastCall?.[0].formData).toEqual({ p: { x: 5 } });
    });

    it.each<[string, RJSFSchema, unknown, string, unknown]>([
      [
        'a property',
        { type: 'object', properties: { p: { default: 7, oneOf: SCALAR_OPTIONS } } },
        { p: 'abc' },
        'select#root_p__oneof_select',
        { p: 7 },
      ],
      [
        'an array item',
        { type: 'array', items: { default: 7, oneOf: SCALAR_OPTIONS } },
        ['abc'],
        'select#root_0__oneof_select',
        [7],
      ],
    ])(
      "fills an ancestor's default into %s an option switch leaves empty",
      async (_, schema, data, selector, filled) => {
        const { node, onChange } = createFormComponent({ schema, defaultFormStateBehavior, initialFormData: data });

        await user.selectOptions(elementOf(node, selector), 'N');

        expect(onChange.mock.lastCall?.[0].formData).toEqual(filled);
      },
    );

    it('resolves the schema for the data a clear leaves', async () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: { a: { type: 'string', default: 'yes' }, b: { type: 'string' } },
        if: { properties: { a: { const: 'yes' } }, required: ['a'] },
        then: { properties: { c: { type: 'string' } }, required: ['c'] },
      };
      const { node, onChange } = createFormComponent({ schema, defaultFormStateBehavior, liveValidate: 'onChange' });

      expect(node.querySelector('input#root_c')).toBeInTheDocument();

      await user.clear(elementOf(node, 'input#root_a'));
      await user.type(elementOf(node, 'input#root_b'), 'x');

      expect(onChange.mock.lastCall?.[0].formData).toEqual({ a: undefined, b: 'x' });
      expect(node.querySelector('input#root_c')).not.toBeInTheDocument();
      expect(onChange.mock.lastCall?.[0].errors).toEqual([]);
    });

    it('keeps an earlier cleared field empty when setFieldValue() writes another field', async () => {
      const ref = createFormRef();
      const { node, getFormData } = createFormComponent({
        ref,
        schema: {
          type: 'object',
          properties: { a: { type: 'string', default: 'A' }, b: { type: 'string' } },
        },
        defaultFormStateBehavior,
      });

      await user.clear(elementOf(node, 'input#root_a'));
      act(() => handleOf(ref).setFieldValue('b', 'z'));

      expect(getFormData()).toEqual({ a: undefined, b: 'z' });
      expect(elementOf(node, 'input#root_a')).toHaveValue('');
    });

    it('fills the default a condition gives a field cleared before the edit that selects it', async () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: { mode: { type: 'string', enum: ['a', 'b'] }, x: { type: 'string' } },
        if: { properties: { mode: { const: 'b' } }, required: ['mode'] },
        then: { properties: { x: { default: 'X' } } },
      };
      const { node, onChange } = createFormComponent({
        schema,
        defaultFormStateBehavior,
        initialFormData: { mode: 'a', x: 'q' },
      });

      await user.clear(elementOf(node, 'input#root_x'));
      await user.selectOptions(elementOf(node, 'select#root_mode'), 'b');

      expect(onChange.mock.lastCall?.[0].formData).toEqual({ mode: 'b', x: 'X' });
    });

    describe('when a schema change gives an ancestor a default for the field (#5717)', () => {
      const properties: RJSFSchema['properties'] = { o: { type: 'object', properties: { x: { type: 'string' } } } };
      const schema: RJSFSchema = { type: 'object', properties };
      const withAncestorDefault: RJSFSchema = { ...schema, default: { o: { x: 'X' } } };

      it.each<[string, unknown, (ref: ReturnType<typeof createFormRef>) => void]>([
        ['in the seed', { o: { x: undefined } }, () => undefined],
        ['by setFieldValue()', { o: { x: 'q' } }, (ref) => handleOf(ref).setFieldValue('o.x', undefined)],
      ])('fills an undefined the user did not clear, %s', (_, initialFormData, write) => {
        const ref = createFormRef();
        const { rerender, getFormData } = createFormComponent({
          ref,
          schema,
          defaultFormStateBehavior,
          initialFormData,
        });
        act(() => write(ref));

        rerender({ ref, schema: withAncestorDefault, defaultFormStateBehavior });

        expect(getFormData()).toEqual({ o: { x: 'X' } });
      });

      it('fills a field the user cleared, since the default filling it changed (#5818)', async () => {
        const ref = createFormRef();
        const { node, rerender, getFormData } = createFormComponent({
          ref,
          schema,
          defaultFormStateBehavior,
          initialFormData: { o: { x: 'q' } },
        });
        await user.clear(elementOf(node, 'input#root_o_x'));

        rerender({ ref, schema: withAncestorDefault, defaultFormStateBehavior });

        expect(getFormData()).toEqual({ o: { x: 'X' } });
      });
    });

    describe('where the clears come from', () => {
      const uiSchema: UiSchema = { list: { 'ui:options': { copyable: true } } };
      const items: RJSFSchema = {
        type: 'object',
        properties: { o: { type: 'object', properties: { x: { type: 'string' } } } },
      };
      const schema: RJSFSchema = { type: 'object', properties: { list: { type: 'array', items } } };
      const withItemDefault: RJSFSchema = {
        type: 'object',
        properties: { list: { type: 'array', items: { ...items, default: { o: { x: 'D' } } } } },
      };

      it('fills a copied row as it fills the row it copies, where the user cleared neither', async () => {
        const { node, rerender, getFormData } = createFormComponent({
          schema,
          uiSchema,
          defaultFormStateBehavior,
          initialFormData: { list: [{ o: { x: undefined } }] },
        });

        await user.click(elementOf(node, '.rjsf-array-item-copy'));
        rerender({ schema: withItemDefault, uiSchema, defaultFormStateBehavior });

        expect(getFormData()).toEqual({ list: [{ o: { x: 'D' } }, { o: { x: 'D' } }] });
      });

      it('fills a copied row as it fills the cleared row it copies, since the default filling both changed (#5818)', async () => {
        const { node, rerender, getFormData } = createFormComponent({
          schema,
          uiSchema,
          defaultFormStateBehavior,
          initialFormData: { list: [{ o: { x: 'typed' } }] },
        });

        await user.clear(elementOf(node, 'input#root_list_0_o_x'));
        await user.click(elementOf(node, '.rjsf-array-item-copy'));
        rerender({ schema: withItemDefault, uiSchema, defaultFormStateBehavior });

        expect(getFormData()).toEqual({ list: [{ o: { x: 'D' } }, { o: { x: 'D' } }] });
      });

      it('renders the data the form holds once a write drops a clear, under a merge mode that keeps clears', async () => {
        const schema: RJSFSchema = { type: 'object', properties: { x: { type: 'string', default: 'D' } } };
        const ref = createFormRef();
        const { node, rerender, getFormData } = createFormComponent({ ref, schema, initialFormData: { x: 'typed' } });
        await user.clear(elementOf(node, 'input#root_x'));
        act(() => handleOf(ref).setFieldValue('x', undefined));

        rerender({ ref, schema, defaultFormStateBehavior });

        expect(getFormData()).toEqual({ x: 'D' });
        expect(elementOf(node, 'input#root_x')).toHaveValue('D');
      });

      it('records no clear where a field writes a null item over an item without a value', async () => {
        const listSchema = (list: RJSFSchema): RJSFSchema => ({ type: 'object', properties: { list } });
        function NullingField({ onChange, fieldPath }: FieldProps) {
          return (
            <button type='button' onClick={() => onChange([null], fieldPath)}>
              null the item
            </button>
          );
        }
        const nullingUiSchema: UiSchema = { list: { 'ui:field': NullingField } };
        const { node, rerender, getFormData } = createFormComponent({
          schema: listSchema({ type: 'array', items: { type: 'string' } }),
          uiSchema: nullingUiSchema,
          defaultFormStateBehavior,
          initialFormData: { list: [undefined] },
        });

        await user.click(elementOf(node, 'button[type=button]'));
        expect(getFormData()).toEqual({ list: [null] });
        rerender({
          schema: listSchema({ type: 'array', items: { type: 'string' }, default: ['D'] }),
          uiSchema: nullingUiSchema,
          defaultFormStateBehavior,
        });

        expect(getFormData()).toEqual({ list: ['D'] });
      });

      it('keeps a clear where it was when a transformChange undoes a reorder', async () => {
        const reordered: RJSFSchema = {
          type: 'object',
          properties: {
            list: { type: 'array', items: { type: 'string', default: 'D' } },
            note: { type: 'string' },
            b: { type: 'string' },
          },
        };
        const isMoveUpOfItem1 = (next: unknown[], previous: unknown[]) =>
          next.length === previous.length && next[0] === previous[1] && next[1] === previous[0];
        const { node, onChange } = createFormComponent({
          schema: reordered,
          defaultFormStateBehavior,
          initialFormData: { list: ['a', 'b', 'c'] },
          transformChange: (next: unknown, previous: unknown) =>
            isPlainObject(next) &&
            isPlainObject(previous) &&
            Array.isArray(next.list) &&
            Array.isArray(previous.list) &&
            isMoveUpOfItem1(next.list, previous.list)
              ? { ...next, list: previous.list, note: 'order kept' }
              : next,
        });

        await user.clear(elementOf(node, 'input#root_list_1'));
        await user.click(node.querySelectorAll<HTMLButtonElement>('.rjsf-array-item-move-up')[1]);
        expect(onChange.mock.lastCall?.[0].formData).toEqual({ list: ['a', null, 'c'], note: 'order kept' });
        await user.type(elementOf(node, 'input#root_b'), 'z');

        expect(onChange.mock.lastCall?.[0].formData).toEqual({ list: ['a', null, 'c'], note: 'order kept', b: 'z' });
      });
    });

    it('keeps a cleared scalar array item empty', async () => {
      const schema: RJSFSchema = { type: 'array', items: { type: 'string', default: 'x' } };
      const { node, onChange } = createFormComponent({ schema, defaultFormStateBehavior, initialFormData: ['a'] });

      await user.clear(elementOf(node, 'input#root_0'));

      expect(elementOf(node, 'input#root_0')).toHaveValue('');
      expect(onChange.mock.lastCall?.[0].formData).toEqual([null]);
    });

    it('fills null back into a cleared field of an array item another edit turns into a null field', async () => {
      const schema: RJSFSchema = {
        type: 'array',
        items: {
          type: 'object',
          properties: { mode: { type: 'string', enum: ['a', 'b'] }, x: { type: 'string' } },
          if: { properties: { mode: { const: 'b' } }, required: ['mode'] },
          then: { properties: { x: { type: 'null' } } },
        },
      };
      const { node, onChange } = createFormComponent({
        schema,
        defaultFormStateBehavior,
        initialFormData: [{ mode: 'a', x: 'q' }],
      });

      await user.clear(elementOf(node, 'input#root_0_x'));
      await user.selectOptions(elementOf(node, 'select#root_0_mode'), 'b');

      expect(onChange.mock.lastCall?.[0].formData).toEqual([{ mode: 'b', x: null }]);
    });
  });
});

// NOTE: Some v6 tests labeled `a parent dropping data the form reported as absent` have been deleted
//       This comment left as a marker for them so that a future merge commit will cause a conflict

describe('dependency defaults with a parent passing formData', () => {
  const triggersSchema: RJSFSchema = {
    type: 'array',
    default: [],
    items: { type: 'object' },
  };
  const schema: RJSFSchema = {
    type: 'object',
    properties: {
      triggersOverride: {
        type: 'boolean',
        oneOf: [
          { title: 'Override Repo Triggers', enum: [true] },
          { title: 'Default to Repo Triggers', enum: [false] },
        ],
      },
    },
    dependencies: {
      triggersOverride: {
        oneOf: [
          {
            properties: {
              triggersOverride: { enum: [false] },
              repoData: {
                type: 'object',
                properties: {
                  triggers: triggersSchema,
                },
              },
            },
          },
          {
            properties: {
              triggersOverride: { enum: [true] },
              triggers: triggersSchema,
            },
          },
        ],
      },
    },
  };

  it('preserves an empty array already present when enabling the dependency branch', async () => {
    const { node, onChange } = createFormComponent({
      schema,
      initialFormData: {
        triggersOverride: false,
        triggers: [],
        repoData: { triggersOverride: true, triggers: [] },
      },
      liveValidate: 'onChange',
      uiSchema: { triggersOverride: { 'ui:widget': 'radio' } },
    });

    await user.click(node.querySelectorAll<HTMLInputElement>('input[type=radio]')[0]);

    expectToHaveBeenCalledWithFormData(onChange, { triggersOverride: true, triggers: [] }, 'root_triggersOverride');
  });
});

describe('enum-based array values do not update when dependencies change (#1357 and #2492)', () => {
  it('should remove enum values in array when dependency switches', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        opt: {
          type: 'boolean',
        },
      },
      dependencies: {
        opt: {
          oneOf: [
            {
              properties: {
                opt: {
                  const: true,
                },
                arr: {
                  type: 'array',
                  uniqueItems: true,
                  items: {
                    type: 'string',
                    enum: ['a', 'b'],
                  },
                },
              },
            },
            {
              properties: {
                opt: {
                  const: false,
                },
                arr: {
                  type: 'array',
                  uniqueItems: true,
                  items: {
                    type: 'string',
                    enum: ['c', 'd'],
                  },
                },
              },
            },
          ],
        },
      },
    };
    const uiSchema: UiSchema = {
      arr: {
        'ui:widget': 'checkboxes',
      },
    };

    const { node, onChange } = createFormComponent({
      schema,
      uiSchema,
      initialFormData: { opt: false },
    });

    const checkboxC = node.querySelector('#root_arr__0');
    expect(checkboxC).not.toBeChecked();
    await user.click(checkboxC!);
    expect(checkboxC).toBeChecked();

    expectToHaveBeenCalledWithFormData(onChange, { opt: false, arr: ['c'] }, 'root_arr');

    const checkboxOpt = node.querySelector('#root_opt');
    expect(checkboxOpt).not.toBeChecked();
    await user.click(checkboxOpt!);
    expect(checkboxOpt).toBeChecked();

    expectToHaveBeenCalledWithFormData(onChange, { opt: true, arr: [] }, 'root_opt');
  });
  it('array item defaults based on enums are switched when dependencies switch and arrayMinItems.mergeExtraDefaults is true', async () => {
    const schema: RJSFSchema = {
      title: 'Dependencies & Default',
      type: 'object',
      properties: {
        select_item: {
          type: 'string',
          enum: ['item1', 'item2'],
        },
      },
      dependencies: {
        select_item: {
          oneOf: [
            {
              properties: {
                select_item: {
                  const: 'item1',
                },
                item_detail: {
                  type: 'array',
                  items: {
                    type: 'string',
                    enum: ['item_detail1', 'item_detail2'],
                  },
                  default: ['item_detail1', 'item_detail2'],
                },
              },
            },
            {
              properties: {
                select_item: {
                  const: 'item2',
                },
                item_detail: {
                  type: 'array',
                  items: {
                    type: 'string',
                    enum: ['item_detail3', 'item_detail4'],
                  },
                  default: ['item_detail3', 'item_detail4'],
                },
              },
            },
          ],
        },
      },
    };
    const { node, onChange, getFormData } = createFormComponent({
      schema,
      initialFormData: { select_item: 'item1' },
      defaultFormStateBehavior: { arrayMinItems: { mergeExtraDefaults: true } },
    });

    expect(getFormData()).toEqual({
      select_item: 'item1',
      item_detail: ['item_detail1', 'item_detail2'],
    });

    const selectItem = node.querySelector('#root_select_item');
    await user.selectOptions(selectItem!, 'item2');

    expectToHaveBeenCalledWithFormData(
      onChange,
      {
        select_item: 'item2',
        item_detail: ['item_detail3', 'item_detail4'],
      },
      'root_select_item',
    );
  });
});

describe('dependencies/oneOf constraint violation produces validation errors on submit (#3368)', () => {
  it('submitting form data that matches no oneOf branch in dependencies reports errors and blocks submission', async () => {
    const schema: RJSFSchema = {
      dependencies: {
        commands: {
          oneOf: [
            {
              properties: {
                commands: {
                  enum: ['docker_pull'],
                },
                image: {
                  default: 'sasdasd',
                  description: 'Images to pull - the image name specifically and defaults to latest',
                  title: 'Images',
                  type: 'string',
                },
              },
            },
            {
              properties: {
                commands: {
                  enum: ['docker_prune'],
                },
                prune_opts: {
                  default: 'until_24',
                  description: 'The prune options to get the images from',
                  enum: ['until_24'],
                  title: 'Prune Options',
                },
              },
            },
          ],
        },
      },
      properties: {
        commands: {
          description: 'Commands for host',
          enum: ['docker_pull', 'docker_ps', 'docker_images', 'docker_prune'],
          title: 'Commands',
        },
        env: {
          description: 'The env we SSH and make requests against',
          enum: ['develop'],
          title: 'Environment (Will connect against container host)',
        },
      },
      required: ['commands', 'env'],
      type: 'object',
    };
    const formData = {
      image: 'sasdasd',
      commands: 'docker_ps',
      env: 'develop',
    };
    const { node, onSubmit, onError } = createFormComponent({ schema, initialFormData: formData });
    await submitForm(node, user);

    expect(onSubmit).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalledTimes(1);
  });
});

describe('object enum values a JSON uiSchema lists (#5392)', () => {
  it('orders, groups and disables them', () => {
    const { node } = createFormComponent({
      schema: { type: 'object', enum: [{ a: 1 }, { a: 2 }, { a: 3 }, { a: 4 }] },
      uiSchema: {
        'ui:options': {
          enumNames: ['One', 'Two', 'Three', 'Four'],
          enumOrder: [{ a: 4 }, { a: 2 }, { a: 1 }],
          optgroups: { Group: [{ a: 2 }] },
          enumDisabled: [{ a: 4 }],
        },
      },
    });

    const options = (root: Element) => [...root.querySelectorAll('option')].filter((option) => option.value !== '');
    expect(options(node).map((option) => [option.textContent, option.disabled])).toEqual([
      ['Two', false],
      ['Four', true],
      ['One', false],
    ]);
    expect(options(node.querySelector('optgroup[label="Group"]')!).map((option) => option.textContent)).toEqual([
      'Two',
    ]);
  });
});

describe('a dependency oneOf none of whose options declares the dependency key (#5407)', () => {
  it("starts a select over object constants on the option's const", () => {
    const schema: RJSFSchema = {
      type: 'object',
      default: { x: { a: 1 } },
      properties: {
        x: {
          type: 'object',
          title: 'X',
          enum: [{ a: 1 }, { a: 2 }],
          dependencies: { a: { oneOf: [{ const: { a: 2 } }] } },
        },
      },
    };
    const { node } = createFormComponent({ schema });

    expect(elementOf(node, '#root_x')).toHaveDisplayValue('{"a":2}');
  });

  it('renders the option the data matches, with no selector, as it renders a oneOf beside dependencies', () => {
    const option: RJSFSchema = { properties: { b: { type: 'string', title: 'B' } } };
    const dependent: RJSFSchema = {
      type: 'object',
      properties: { a: { type: 'string', title: 'A' } },
      dependencies: { a: { oneOf: [option] } },
    };
    const beside: RJSFSchema = {
      type: 'object',
      properties: { a: { type: 'string', title: 'A' } },
      oneOf: [option],
      dependencies: { a: ['a'] },
    };
    for (const schema of [dependent, beside]) {
      const { node } = createFormComponent({ schema, initialFormData: { a: 'x' } });

      expect(node.querySelector('#root__oneof_select')).not.toBeInTheDocument();
      expect(node.querySelector('#root_a')).toBeInTheDocument();
      expect(node.querySelector('#root_b')).toBeInTheDocument();
    }
  });

  it('renders an option of each of two such lists', () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: { a: { type: 'string', title: 'A' }, c: { type: 'string', title: 'C' } },
      dependencies: {
        a: { oneOf: [{ properties: { b: { type: 'string', title: 'B' } } }] },
        c: {
          oneOf: [
            { properties: { d: { type: 'string', title: 'D' } } },
            { properties: { e: { type: 'string', title: 'E' } } },
          ],
        },
      },
    };
    const { node } = createFormComponent({ schema, initialFormData: { a: 'x', c: 'y' } });

    expect(node.querySelector('#root_b')).toBeInTheDocument();
    expect(node.querySelector('#root_d')).toBeInTheDocument();
    expect(node.querySelector('#root__oneof_select')).not.toBeInTheDocument();
  });
});

describe('a dependency anyOf (#5407)', () => {
  it('renders the option the data matches, with no selector, as it renders an anyOf beside dependencies', () => {
    const anyOf: RJSFSchema[] = [
      { properties: { b: { type: 'string', title: 'B' } } },
      { properties: { c: { type: 'number', title: 'C' } } },
    ];
    const dependent: RJSFSchema = {
      type: 'object',
      properties: { a: { type: 'string', title: 'A' } },
      dependencies: { a: { anyOf } },
    };
    const beside: RJSFSchema = {
      type: 'object',
      properties: { a: { type: 'string', title: 'A' } },
      anyOf,
      dependencies: { a: ['a'] },
    };
    for (const schema of [dependent, beside]) {
      const { node } = createFormComponent({ schema, initialFormData: { a: 'x', c: 1 } });

      expect(node.querySelector('#root__anyof_select')).not.toBeInTheDocument();
      expect(node.querySelector('#root_c')).toBeInTheDocument();
      expect(node.querySelector('#root_b')).not.toBeInTheDocument();
    }
  });

  it("keeps every value of the key's own select when an option declares the key, so changing it brings in the option the new value matches", async () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: { a: { type: 'string', title: 'A', enum: ['x', 'y'] } },
      dependencies: {
        a: {
          anyOf: [
            { properties: { a: { enum: ['x'] }, b: { type: 'string', title: 'B' } } },
            { properties: { a: { enum: ['y'] }, c: { type: 'number', title: 'C' } } },
          ],
        },
      },
    };
    const { node } = createFormComponent({ schema, initialFormData: { a: 'x' } });

    expect(node.querySelector('#root_b')).toBeInTheDocument();
    await user.selectOptions(elementOf(node, '#root_a'), 'y');

    expect(node.querySelector('#root_c')).toBeInTheDocument();
    expect(node.querySelector('#root_b')).not.toBeInTheDocument();
  });

  const anyOfInAllOf: RJSFSchema[] = [
    {
      anyOf: [
        { title: 'With B', properties: { b: { type: 'string', title: 'B' } } },
        { title: 'With C', properties: { c: { type: 'number', title: 'C' } } },
      ],
    },
  ];
  it.each<[string, RJSFSchema]>([
    ["the dependency's allOf member", { dependencies: { a: { allOf: anyOfInAllOf } } }],
    ['an allOf member beside dependencies', { allOf: anyOfInAllOf, dependencies: { a: ['a'] } }],
  ])('renders a selector for an anyOf %s holds, keeping the data flat', async (_, keywords) => {
    const schema: RJSFSchema = { type: 'object', properties: { a: { type: 'string', title: 'A' } }, ...keywords };
    const { node, onChange } = createFormComponent({ schema, initialFormData: { a: 'x' } });

    expect(node.querySelector('#root_b')).toBeInTheDocument();
    await user.selectOptions(elementOf(node, '#root__anyof_select'), 'With C');
    await user.type(elementOf(node, '#root_c'), '1');

    expect(node.querySelector('#root_b')).not.toBeInTheDocument();
    expectToHaveBeenCalledWithFormData(onChange, { a: 'x', c: 1 }, 'root_c');
  });
});
