import { useState } from 'react';
import { MantineProvider } from '@mantine/core';
import { getTestRegistry } from '@rjsf/core/testing';
import { callerInputPropsTests } from '@rjsf/snapshot-tests';
import type { BaseInputTemplateProps, RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';
import { render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';

import BaseInputTemplate from '../src/templates/BaseInputTemplate.tsx';
import WrappedForm from './WrappedForm.tsx';

const user = userEvent.setup();

const schema: RJSFSchema = { type: 'string' };

function makeProps(props: Partial<BaseInputTemplateProps> = {}): BaseInputTemplateProps {
  return {
    id: 'root_name',
    name: 'name',
    schema,
    registry: getTestRegistry(schema),
    options: {},
    label: 'Name',
    value: '',
    onChange: () => undefined,
    onBlur: () => undefined,
    onFocus: () => undefined,
    ...props,
  };
}

/** Renders the template inside a `MantineProvider`, which its components require */
function renderTemplate(props: Partial<BaseInputTemplateProps> = {}) {
  return render(
    <MantineProvider>
      <BaseInputTemplate {...makeProps(props)} />
    </MantineProvider>,
  );
}

describe('mantine BaseInputTemplate', () => {
  // Without a plan, `hideLabel` says a label drawn elsewhere, such as by a custom field, names the input
  test.each([
    [false, 'Name'],
    [true, null],
  ])(
    'rendered without a plan, hideLabel %s, gives the aria-label %s where inputWrapperOrder leaves out the label',
    (hideLabel, ariaLabel) => {
      // oxlint-disable-next-line typescript/no-deprecated -- a widget rendered without a plan reads the deprecated prop
      const { container } = renderTemplate({ hideLabel, options: { inputWrapperOrder: ['input', 'error'] } });

      expect(container.querySelector('input')!.getAttribute('aria-label')).toBe(ariaLabel);
    },
  );

  test('calls `onChange` with the new value when there is no override', async () => {
    const onChange = vi.fn();

    const { container } = renderTemplate({ onChange });
    const input = container.querySelector('input')!;
    await user.click(input);
    await user.paste('Bob');

    expect(onChange).toHaveBeenCalledWith('Bob');
  });

  test('calls `onChangeOverride` with the change event, not the value', async () => {
    const onChange = vi.fn();
    const onChangeOverride = vi.fn();

    const { container } = renderTemplate({ onChange, onChangeOverride });
    const input = container.querySelector('input')!;
    await user.click(input);
    await user.paste('Bob');

    expect(onChangeOverride).toHaveBeenCalledTimes(1);
    expect(onChangeOverride.mock.calls[0][0]).toHaveProperty('target', input);
    expect(onChange).not.toHaveBeenCalled();
  });

  test('calls `onChangeOverride` with the change event for a numeric field too', async () => {
    const numberSchema: RJSFSchema = { type: 'number' };
    const onChange = vi.fn();
    const onChangeOverride = vi.fn();

    const { container } = renderTemplate({
      schema: numberSchema,
      registry: getTestRegistry(numberSchema),
      onChange,
      onChangeOverride,
    });
    const input = container.querySelector('input')!;
    await user.click(input);
    await user.paste('42');

    expect(onChangeOverride).toHaveBeenCalledTimes(1);
    expect(onChangeOverride.mock.calls[0][0]).toHaveProperty('target', input);
    expect(onChange).not.toHaveBeenCalled();
  });

  test('sends the parsed value through `onChange` for a numeric field without an override', async () => {
    const numberSchema: RJSFSchema = { type: 'number' };
    const onChange = vi.fn();

    const { container } = renderTemplate({
      schema: numberSchema,
      registry: getTestRegistry(numberSchema),
      onChange,
    });
    const input = container.querySelector('input')!;
    await user.click(input);
    await user.paste('42');

    expect(onChange).toHaveBeenCalledWith(42);
  });

  test.each(['5.', '-'])(
    "offers the clear button for the partial number %s, which a number field's input shows",
    async (text) => {
      render(
        <WrappedForm
          schema={{ type: 'number', title: 'Amount' }}
          uiSchema={{ 'ui:allowClearTextInputs': true }}
          validator={validator}
        />,
      );
      await user.type(screen.getByRole('textbox'), text);

      expect(screen.getByRole('textbox')).toHaveValue(text);
      expect(screen.getByRole('button', { name: /clear input/i })).toBeInTheDocument();
    },
  );

  test('sends `options.emptyValue` through `onChange` when the input is cleared', async () => {
    const onChange = vi.fn();

    const { container } = renderTemplate({ onChange, value: 'Bob', options: { emptyValue: 'nothing' } });
    const input = container.querySelector('input')!;
    await user.clear(input);

    expect(onChange).toHaveBeenCalledWith('nothing');
  });

  test('names the numeric pattern of the text input a passed `inputMode` gets a `number` field', () => {
    const numberSchema: RJSFSchema = { type: 'number' };

    const { container } = renderTemplate({
      schema: numberSchema,
      registry: getTestRegistry(numberSchema),
      inputMode: 'decimal',
    });

    expect(container.querySelector('input')).toHaveAttribute('title', 'Enter a number');
  });

  test('drops the numeric title of the text input a passed `inputMode` gets a `number` field under a `ui:options.pattern`', () => {
    const numberSchema: RJSFSchema = { type: 'number' };

    const { container } = renderTemplate({
      schema: numberSchema,
      registry: getTestRegistry(numberSchema),
      inputMode: 'decimal',
      options: { pattern: '[a-z]+' },
    });

    const input = container.querySelector('input');
    expect(input).toHaveAttribute('pattern', '[a-z]+');
    expect(input).not.toHaveAttribute('title');
  });

  test("leaves `NumberInput`'s own options off the text input a passed `inputMode` gets a `number` field", () => {
    const numberSchema: RJSFSchema = { type: 'number' };

    const { container } = renderTemplate({
      schema: numberSchema,
      registry: getTestRegistry(numberSchema),
      inputMode: 'decimal',
      options: { hideControls: true, thousandSeparator: ',' },
    });

    const input = container.querySelector('input');
    expect(input).not.toHaveAttribute('thousandseparator');
    expect(input).not.toHaveAttribute('hidecontrols');
  });

  test("leaves `NumberInput`'s own options off the text input a `tel` inputType gets a `number` field", () => {
    const numberSchema: RJSFSchema = { type: 'number' };

    const { container } = renderTemplate({
      schema: numberSchema,
      registry: getTestRegistry(numberSchema),
      options: { inputType: 'tel', hideControls: true, thousandSeparator: ',', largeStep: 10, smallStep: 0.1 },
    });

    const input = container.querySelector('input');
    expect(input).toHaveAttribute('type', 'tel');
    expect(input).not.toHaveAttribute('thousandseparator');
    expect(input).not.toHaveAttribute('hidecontrols');
    expect(input).not.toHaveAttribute('largestep');
    expect(input).not.toHaveAttribute('smallstep');
  });

  test("leaves `NumberInput`'s own options off the text input a `number` field gets in a comma-decimal locale", () => {
    const languages = vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['pl']);
    onTestFinished(() => languages.mockRestore());
    const numberSchema: RJSFSchema = { type: 'number' };

    const { container } = renderTemplate({
      schema: numberSchema,
      registry: getTestRegistry(numberSchema),
      options: { hideControls: true, thousandSeparator: ',' },
    });

    const input = container.querySelector('input');
    expect(input).not.toHaveAttribute('thousandseparator');
    expect(input).not.toHaveAttribute('hidecontrols');
  });

  test('renders the text input with no inputMode for a `number` field passed an `inputMode` named as undefined', () => {
    const numberSchema: RJSFSchema = { type: 'number' };

    const { container } = renderTemplate({
      schema: numberSchema,
      registry: getTestRegistry(numberSchema),
      inputMode: undefined,
    });

    const input = container.querySelector('input');
    expect(input).toHaveAttribute('title', 'Enter a number');
    expect(input).not.toHaveAttribute('inputmode');
  });

  test.each([
    [undefined, '7'],
    [false, '007'],
  ])(
    "a number field's input, given `trimLeadingZeroesOnBlur: %s`, shows %s once focus leaves it",
    async (trim, shown) => {
      const numberSchema: RJSFSchema = { type: 'number' };
      function Stateful() {
        const [value, setValue] = useState<unknown>();
        return (
          <MantineProvider>
            <BaseInputTemplate
              {...makeProps({
                schema: numberSchema,
                registry: getTestRegistry(numberSchema),
                value,
                onChange: setValue,
                options: { trimLeadingZeroesOnBlur: trim },
              })}
            />
          </MantineProvider>
        );
      }
      render(<Stateful />);
      const input = screen.getByRole('textbox');
      await user.click(input);
      await user.paste('007');
      await user.tab();

      expect(input).toHaveValue(shown);
    },
  );

  describe('a string field rendered as a number input', () => {
    function renderStringNumberForm(initialFormData: string, onChange = vi.fn()) {
      render(
        <WrappedForm
          schema={{ type: 'string' }}
          uiSchema={{ 'ui:inputType': 'number' }}
          validator={validator}
          initialFormData={initialFormData}
          liveValidate='onChange'
          onChange={onChange}
        />,
      );
      return onChange;
    }

    test('writes an edit as a string, which keeps it valid', async () => {
      const onChange = renderStringNumberForm('5');
      await user.type(screen.getByRole('textbox'), '1');

      expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ formData: '51', errors: [] }), 'root');
    });

    test('writes `ui:emptyValue` when cleared', async () => {
      const onChange = vi.fn();
      render(
        <WrappedForm
          schema={{ type: 'string' }}
          uiSchema={{ 'ui:inputType': 'number', 'ui:emptyValue': 'none' }}
          validator={validator}
          initialFormData='5'
          onChange={onChange}
        />,
      );
      await user.clear(screen.getByRole('textbox'));

      expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ formData: 'none' }), 'root');
    });

    test('keeps the string, and every digit of it, when focus passes through', async () => {
      const onChange = renderStringNumberForm('12345678901234567890');
      await user.tab();
      await user.tab();

      expect(onChange).not.toHaveBeenCalled();
      expect(screen.getByRole('textbox')).toHaveValue('12345678901234567890');
    });
  });
});

callerInputPropsTests(WrappedForm);
