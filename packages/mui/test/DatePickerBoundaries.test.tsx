import { createRef, useState } from 'react';
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs';
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import type { FormProps, FormRef } from '@rjsf/core';
import { DateWidget, DateTimeWidget } from '@rjsf/mui/date-pickers';
import type { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';

import pinTimeZone from '../../../testing/pinTimeZone.ts';
import Form from '../src/index.ts';

interface Data {
  departure?: string | number;
}
const widgets = { DateWidget, DateTimeWidget };

describe.each(['date', 'date-time'] as const)('date picker boundaries: %s', (format) => {
  pinTimeZone('UTC');
  const initialValue = format === 'date' ? '2026-04-15' : '2026-04-15T12:00:30.125Z';
  const schema: RJSFSchema = {
    type: 'object',
    properties: { departure: { type: ['string', 'number'], format, title: 'Departure' } },
  };

  function Parent({
    value = initialValue,
    formRef,
    onChange,
    onFocus,
    onBlur,
    transformChange,
    uiSchema,
    extraErrors,
  }: {
    value?: string | number;
    formRef: React.RefObject<FormRef<Data> | null>;
    onChange?: FormProps<Data>['onChange'];
    onFocus?: FormProps<Data>['onFocus'];
    onBlur?: FormProps<Data>['onBlur'];
    transformChange?: FormProps<Data>['transformChange'];
    uiSchema?: FormProps<Data>['uiSchema'];
    extraErrors?: FormProps<Data>['extraErrors'];
  }) {
    const [formData, setFormData] = useState<Data>({ departure: value });
    return (
      <LocalizationProvider dateAdapter={AdapterDayjs}>
        <Form<Data>
          ref={formRef}
          schema={schema}
          validator={validator}
          widgets={widgets}
          uiSchema={{
            ...uiSchema,
            departure: { ...uiSchema?.departure, 'ui:widget': format === 'date' ? 'DateWidget' : 'DateTimeWidget' },
          }}
          transformChange={transformChange}
          extraErrors={extraErrors}
          formData={formData}
          onFocus={onFocus}
          onBlur={onBlur}
          onChange={(event, id) => {
            setFormData(event.formData);
            onChange?.(event, id);
          }}
        />
        <button type='button'>Outside field</button>
      </LocalizationProvider>
    );
  }

  beforeEach(() => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn((query: string) => ({
        matches: query === '(pointer: fine)',
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  it('keeps a programmatic NaN value stable across renders and resets', () => {
    const formRef = createRef<FormRef<Data>>();
    const onChange = vi.fn();
    const view = render(<Parent value={NaN} formRef={formRef} onChange={onChange} />);
    expect(formRef.current!.getFormData().departure).toBeNaN();
    expect(screen.getByRole('spinbutton', { name: /^day$/i })).toHaveTextContent('DD');
    view.rerender(<Parent value={NaN} formRef={formRef} onChange={onChange} />);
    expect(onChange).not.toHaveBeenCalled();
    act(() => formRef.current!.reset({ departure: initialValue }));
    expect(screen.getByRole('spinbutton', { name: /^day$/i })).toHaveTextContent('15');
    act(() => formRef.current!.reset({ departure: NaN }));
    expect(formRef.current!.getFormData().departure).toBeNaN();
    expect(screen.getByRole('spinbutton', { name: /^day$/i })).toHaveTextContent('DD');
  });

  it('keeps section and portalled popup focus inside a shadow-root field', async () => {
    const user = userEvent.setup();
    const formRef = createRef<FormRef<Data>>();
    const onFocus = vi.fn();
    const onBlur = vi.fn();
    const host = document.createElement('div');
    document.body.append(host);
    const shadow = host.attachShadow({ mode: 'open' });
    const container = document.createElement('div');
    shadow.append(container);
    const view = render(<Parent formRef={formRef} onFocus={onFocus} onBlur={onBlur} />, { container });
    try {
      const field = within(container);
      const month = field.getByRole('spinbutton', { name: /^month$/i });
      const day = field.getByRole('spinbutton', { name: /^day$/i });
      await user.click(month);
      expect(shadow.activeElement).toBe(month);
      expect(document.activeElement).toBe(host);
      await user.click(day);
      expect(shadow.activeElement).toBe(day);
      expect(onFocus).toHaveBeenCalledExactlyOnceWith('root_departure', initialValue);
      expect(onBlur).not.toHaveBeenCalled();
      await user.click(field.getByRole('button', { name: /choose date/i }));
      const dialog = screen.getByRole('dialog');
      expect(dialog.getRootNode()).toBe(document);
      await user.click(within(dialog).getByRole('button', { name: /next month/i }));
      expect(onFocus).toHaveBeenCalledOnce();
      expect(onBlur).not.toHaveBeenCalled();
      await user.keyboard('{Escape}');
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      await user.click(day);
      expect(onBlur).not.toHaveBeenCalled();
      await user.click(field.getByRole('button', { name: 'Outside field' }));
      await waitFor(() => expect(onBlur).toHaveBeenCalledExactlyOnceWith('root_departure', initialValue));
      expect(formRef.current!.getFormData()).toEqual({ departure: initialValue });
    } finally {
      view.unmount();
      host.remove();
    }
  });

  it.each(['local', 'global'] as const)('keeps %s MUI presentation options', (source) => {
    const formRef = createRef<FormRef<Data>>();
    const mui = {
      variant: 'filled',
      size: 'small',
      sx: { marginTop: '13px' },
      helperText: 'Choose a departure date',
      slotProps: { input: { className: 'custom-picker-input' } },
    };
    const uiSchema = source === 'global' ? { 'ui:globalOptions': { mui } } : { departure: { 'ui:options': { mui } } };
    render(<Parent formRef={formRef} uiSchema={uiSchema} />);
    const group = screen.getByRole('group', { name: 'Departure' });
    expect(group).toHaveClass(
      'MuiPickersFilledInput-root',
      'MuiPickersInputBase-inputSizeSmall',
      'custom-picker-input',
    );
    expect(group.closest('.MuiFormControl-root')).toHaveStyle({ marginTop: '13px' });
    expect(screen.getByRole('spinbutton', { name: /^day$/i })).toHaveAccessibleDescription('Choose a departure date');
    expect(formRef.current!.getFormData().departure).toBe(initialValue);
  });

  it.each(['Backspace', 'Delete'])('preserves an untouched unparseable value on %s', async (key) => {
    const user = userEvent.setup();
    const formRef = createRef<FormRef<Data>>();
    const onChange = vi.fn();
    render(<Parent value='not-a-date' formRef={formRef} onChange={onChange} />);
    const day = screen.getByRole('spinbutton', { name: /^day$/i });
    expect(day).toHaveTextContent('DD');
    await user.click(day);
    await user.keyboard(`{${key}}`);
    expect(formRef.current!.getFormData().departure).toBe('not-a-date');
    expect(onChange).not.toHaveBeenCalled();
  });

  it.each(['Delete', 'Backspace', 'Clear'])(
    'clears a visible partial draft over an unparseable saved value with %s',
    async (action) => {
      const user = userEvent.setup();
      const formRef = createRef<FormRef<Data>>();
      const onChange = vi.fn();
      render(<Parent value='not-a-date' formRef={formRef} onChange={onChange} />);
      const day = screen.getByRole('spinbutton', { name: /^day$/i });
      await user.click(day);
      await user.keyboard('16');
      expect(day).toHaveTextContent('16');
      expect(formRef.current!.getFormData().departure).toBe('not-a-date');
      if (action === 'Clear') {
        await user.click(screen.getByRole('button', { name: /clear/i }));
      } else {
        await user.click(day);
        await user.keyboard(`{${action}}`);
      }
      expect(day).toHaveTextContent('DD');
      expect(formRef.current!.getFormData().departure).toBeUndefined();
      expect(onChange).toHaveBeenCalledOnce();
    },
  );

  describe.each(['button', 'keyboard'] as const)('clearing through the %s', (action) => {
    it('keeps the saved display when the value already equals a nonempty emptyValue', async () => {
      const user = userEvent.setup();
      const formRef = createRef<FormRef<Data>>();
      const onChange = vi.fn();
      const { container } = render(
        <Parent formRef={formRef} onChange={onChange} uiSchema={{ departure: { 'ui:emptyValue': initialValue } }} />,
      );
      if (action === 'button') {
        await user.click(screen.getByRole('button', { name: /clear/i }));
      } else {
        await user.click(screen.getByRole('spinbutton', { name: /^day$/i }));
        await user.keyboard('{Control>}a{/Control}{Delete}');
      }
      await user.click(screen.getByRole('button', { name: 'Outside field' }));
      expect(formRef.current!.getFormData().departure).toBe(initialValue);
      expect(screen.getByRole('spinbutton', { name: /^day$/i })).toHaveTextContent('15');
      expect(new FormData(container.querySelector('form')!).get('root_departure')).toBe(initialValue);
      expect(onChange).not.toHaveBeenCalled();
    });

    it.each(['accept', 'refuse', 'rewrite'] as const)('follows the Form when it decides to %s', async (decision) => {
      const user = userEvent.setup();
      const formRef = createRef<FormRef<Data>>();
      const rewritten = format === 'date' ? '2026-04-17' : '2026-04-17T12:00:30.125Z';
      const transformChange = vi.fn<NonNullable<FormProps<Data>['transformChange']>>((next, previous) => {
        if (decision === 'refuse') {
          return previous;
        }
        return decision === 'rewrite' ? { departure: rewritten } : next;
      });
      const { container } = render(<Parent formRef={formRef} transformChange={transformChange} />);
      if (action === 'button') {
        await user.click(screen.getByRole('button', { name: /clear/i }));
      } else {
        await user.click(screen.getByRole('spinbutton', { name: /^day$/i }));
        await user.keyboard('{Control>}a{/Control}{Delete}');
      }
      // Leave MUI's select-all editing mode before inspecting individual sections
      await user.click(screen.getByRole('button', { name: 'Outside field' }));
      expect(transformChange).toHaveBeenCalledOnce();
      const expected = { accept: undefined, refuse: initialValue, rewrite: rewritten }[decision];
      expect(formRef.current!.getFormData().departure).toBe(expected);
      expect(screen.getByRole('spinbutton', { name: /^day$/i })).toHaveTextContent(
        { accept: 'DD', refuse: '15', rewrite: '17' }[decision],
      );
      expect(new FormData(container.querySelector('form')!).get('root_departure')).toBe(expected ?? '');
    });
  });

  it('keeps Form data and ARIA wiring beneath nested MUI presentation options', async () => {
    const user = userEvent.setup();
    const formRef = createRef<FormRef<Data>>();
    const callerHandler = vi.fn();
    const mui = {
      id: 'caller-id',
      value: 'caller-value',
      disabled: true,
      error: false,
      onChange: callerHandler,
      slotProps: {
        root: { disabled: true },
        inputLabel: { id: 'caller-label', htmlFor: 'caller-id', className: 'custom-picker-label' },
        input: {
          value: 'caller-value',
          name: 'caller-name',
          onChange: callerHandler,
          onKeyDown: callerHandler,
          slotProps: {
            htmlInput: { 'data-testid': 'nested-picker-input', name: 'caller-name', value: 'caller-value' },
            sectionContent: () => ({
              className: 'custom-picker-section',
              'aria-describedby': 'missing-description',
              'aria-invalid': false,
            }),
          },
        },
      },
    };
    const { container } = render(
      <Parent
        formRef={formRef}
        uiSchema={{ departure: { 'ui:options': { mui } } }}
        extraErrors={{ departure: { __errors: ['Check departure'] } }}
      />,
    );
    const day = screen.getByRole('spinbutton', { name: /^day$/i });
    expect(day).toHaveClass('custom-picker-section');
    expect(day).toHaveAttribute('aria-invalid', 'true');
    expect(day).toHaveAccessibleDescription('Check departure');
    expect(container.querySelector('label')).toHaveClass('custom-picker-label');
    expect(container.querySelector('[id="caller-id"]')).not.toBeInTheDocument();
    expect(screen.getByTestId('nested-picker-input')).not.toHaveAttribute('name');
    await user.click(day);
    await user.keyboard('16');
    expect(formRef.current!.getFormData().departure).toMatch(/^2026-04-16/);
    expect(callerHandler).not.toHaveBeenCalled();
    const submitted = new FormData(container.querySelector('form')!);
    expect(submitted.getAll('root_departure')).toEqual([formRef.current!.getFormData().departure]);
    expect(submitted.has('caller-name')).toBe(false);
  });
});
