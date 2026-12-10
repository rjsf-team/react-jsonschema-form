import { createRef, useState } from 'react';
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs';
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import type { FormProps, FormRef } from '@rjsf/core';
import { DateWidget, DateTimeWidget } from '@rjsf/mui/date-pickers';
import type { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';
import { act, render, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';

import pinTimeZone from '../../../testing/pinTimeZone.ts';
import Form from '../src/index.ts';

interface Data {
  day?: string;
  time?: string;
}
const initial: Data = { day: '2026-04-15', time: '2026-04-15T12:00:30.125Z' };
const schema: RJSFSchema = {
  type: 'object',
  properties: {
    day: { type: 'string', format: 'date', title: 'Day' },
    time: { type: 'string', format: 'date-time', title: 'Time' },
  },
};
const widgets = { DateWidget, DateTimeWidget };

function Parent({
  formRef,
  uiSchema,
  onBlur,
  nameGenerator,
}: {
  formRef: React.RefObject<FormRef<Data> | null>;
  uiSchema?: FormProps<Data>['uiSchema'];
  onBlur?: FormProps<Data>['onBlur'];
  nameGenerator?: FormProps<Data>['nameGenerator'];
}) {
  const [formData, setFormData] = useState(initial);
  return (
    <LocalizationProvider dateAdapter={AdapterDayjs}>
      <Form<Data>
        ref={formRef}
        schema={schema}
        uiSchema={uiSchema}
        nameGenerator={nameGenerator}
        onBlur={onBlur}
        validator={validator}
        widgets={widgets}
        formData={formData}
        onChange={(event) => setFormData(event.formData)}
      />
      <button type='button'>Outside field</button>
    </LocalizationProvider>
  );
}

describe('date picker combinations', () => {
  pinTimeZone('UTC');
  beforeEach(() =>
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
    ),
  );
  afterEach(() => vi.unstubAllGlobals());

  it('keeps the other field draft during external updates and clears', async () => {
    const user = userEvent.setup();
    const formRef = createRef<FormRef<Data>>();
    render(<Parent formRef={formRef} />);
    const timeField = screen.getByRole('group', { name: 'Time' });
    const dayField = screen.getByRole('group', { name: 'Day' });
    await user.click(within(timeField).getByRole('spinbutton', { name: /^day$/i }));
    await user.keyboard('{Delete}');
    act(() => formRef.current!.reset({ ...initial, day: '2026-04-17' }));
    expect(within(timeField).getByRole('spinbutton', { name: /^day$/i })).toHaveTextContent('DD');
    expect(within(dayField).getByRole('spinbutton', { name: /^day$/i })).toHaveTextContent('17');
    await user.click(within(dayField).getByRole('button', { name: /clear/i }));
    expect(formRef.current!.getFormData()).toEqual({ time: initial.time });
    expect(within(timeField).getByRole('spinbutton', { name: /^day$/i })).toHaveTextContent('DD');
    expect(dayField.getAttribute('aria-labelledby')).not.toBe(timeField.getAttribute('aria-labelledby'));
  });

  it.each(['disabled', 'readonly'] as const)('keeps %s fields protected', async (kind) => {
    const user = userEvent.setup();
    const formRef = createRef<FormRef<Data>>();
    const uiSchema = { day: { [`ui:${kind}`]: true }, time: { [`ui:${kind}`]: true } };
    render(<Parent formRef={formRef} uiSchema={uiSchema} />);
    for (const group of [screen.getByRole('group', { name: 'Day' }), screen.getByRole('group', { name: 'Time' })]) {
      expect(within(group).getByRole('button', { name: /choose date/i })).toBeDisabled();
    }
    await user.click(within(screen.getByRole('group', { name: 'Day' })).getByRole('spinbutton', { name: /^day$/i }));
    await user.keyboard('7');
    expect(formRef.current!.getFormData()).toEqual(initial);
  });

  it.each([undefined, ''])('preserves the supported emptyValue %s on clear', async (emptyValue) => {
    const user = userEvent.setup();
    const formRef = createRef<FormRef<Data>>();
    render(
      <Parent
        formRef={formRef}
        uiSchema={{ day: { 'ui:options': { emptyValue } }, time: { 'ui:options': { emptyValue } } }}
      />,
    );
    await user.click(within(screen.getByRole('group', { name: 'Day' })).getByRole('button', { name: /clear/i }));
    await user.click(within(screen.getByRole('group', { name: 'Time' })).getByRole('button', { name: /clear/i }));
    expect(formRef.current!.getFormData()).toEqual({ day: emptyValue, time: emptyValue });
  });

  it.each([false, true])('submits stored values once with custom names: %s', async (customNames) => {
    const user = userEvent.setup();
    const formRef = createRef<FormRef<Data>>();
    const { container } = render(
      <Parent formRef={formRef} nameGenerator={customNames ? (path) => path.join('.') : undefined} />,
    );
    const form = container.querySelector('form')!;
    const dayName = customNames ? 'day' : 'root_day';
    const timeName = customNames ? 'time' : 'root_time';
    expect(new FormData(form).getAll(dayName)).toEqual([initial.day]);
    expect(new FormData(form).getAll(timeName)).toEqual([initial.time]);
    await user.click(within(screen.getByRole('group', { name: 'Day' })).getByRole('spinbutton', { name: /^day$/i }));
    await user.keyboard('{Delete}');
    expect(new FormData(form).getAll(dayName)).toEqual([initial.day]);
    await user.click(within(screen.getByRole('group', { name: 'Time' })).getByRole('button', { name: /clear/i }));
    expect(new FormData(form).getAll(timeName)).toEqual(['']);
  });

  it.each([false, true])('respects native required validation with readonly: %s', async (readonly) => {
    const user = userEvent.setup();
    const onNativeSubmit = vi.fn();
    const onError = vi.fn();
    const { container } = render(
      <LocalizationProvider dateAdapter={AdapterDayjs}>
        <Form<Data>
          schema={{ ...schema, required: ['day', 'time'] }}
          validator={validator}
          widgets={widgets}
          uiSchema={{ 'ui:readonly': readonly }}
          onError={onError}
        />
      </LocalizationProvider>,
    );
    const form = container.querySelector('form')!;
    form.addEventListener('submit', onNativeSubmit);
    const inputs = form.querySelectorAll<HTMLInputElement>('input[required]');
    expect(inputs).toHaveLength(2);
    for (const input of inputs) {
      expect(input).toBeRequired();
      expect(input.readOnly).toBe(readonly);
      expect(input.willValidate).toBe(!readonly);
    }
    expect(form.checkValidity()).toBe(readonly);
    await user.click(screen.getByRole('button', { name: /submit/i }));
    expect(onNativeSubmit).toHaveBeenCalledTimes(readonly ? 1 : 0);
    // JSON Schema still checks required values after the browser permits submission
    expect(onError).toHaveBeenCalledTimes(readonly ? 1 : 0);
  });

  it.each(['disabled', 'readonly'] as const)('preserves native submission rules for %s fields', (kind) => {
    const formRef = createRef<FormRef<Data>>();
    const uiSchema = { day: { [`ui:${kind}`]: true }, time: { [`ui:${kind}`]: true } };
    const { container } = render(<Parent formRef={formRef} uiSchema={uiSchema} />);
    const data = new FormData(container.querySelector('form')!);
    expect(data.getAll('root_day')).toEqual(kind === 'disabled' ? [] : [initial.day]);
    expect(data.getAll('root_time')).toEqual(kind === 'disabled' ? [] : [initial.time]);
  });

  it('does not report a queued blur after the Form is unmounted', async () => {
    const user = userEvent.setup();
    const formRef = createRef<FormRef<Data>>();
    const onBlur = vi.fn();
    const rendered = render(<Parent formRef={formRef} onBlur={onBlur} />);
    await user.click(within(screen.getByRole('group', { name: 'Day' })).getByRole('spinbutton', { name: /^day$/i }));
    await act(async () => {
      screen.getByRole('button', { name: 'Outside field' }).focus();
      rendered.unmount();
      await new Promise((resolve) => {
        setTimeout(resolve, 0);
      });
    });
    expect(onBlur).not.toHaveBeenCalled();
  });
});
