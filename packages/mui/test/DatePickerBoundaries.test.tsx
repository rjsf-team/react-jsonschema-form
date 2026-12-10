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
  }: {
    value?: string | number;
    formRef: React.RefObject<FormRef<Data> | null>;
    onChange?: FormProps<Data>['onChange'];
    onFocus?: FormProps<Data>['onFocus'];
    onBlur?: FormProps<Data>['onBlur'];
  }) {
    const [formData, setFormData] = useState<Data>({ departure: value });
    return (
      <LocalizationProvider dateAdapter={AdapterDayjs}>
        <Form<Data>
          ref={formRef}
          schema={schema}
          validator={validator}
          widgets={widgets}
          uiSchema={{ departure: { 'ui:widget': format === 'date' ? 'DateWidget' : 'DateTimeWidget' } }}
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
});
