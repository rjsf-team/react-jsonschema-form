import { createRef } from 'react';
import { AdapterDateFns } from '@mui/x-date-pickers/AdapterDateFns';
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs';
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import type { FormProps, FormRef } from '@rjsf/core';
import { DateWidget } from '@rjsf/mui/date-pickers';
import type { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import type { Locale } from 'date-fns';

import pinTimeZone from '../../../testing/pinTimeZone.ts';
import Form from '../src/index.ts';

const schema: RJSFSchema = {
  type: 'object',
  properties: { departure: { type: 'string', format: 'date', title: 'Departure' } },
};
const widgets = { DateWidget };

describe('stored date compatibility', () => {
  pinTimeZone('America/Los_Angeles');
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
        dispatchEvent: () => true,
      })),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  interface StoredDate {
    departure?: string | number | Date;
  }

  function storedForm(
    value: StoredDate['departure'],
    props: Partial<FormProps<StoredDate>> = {},
    formRef = createRef<FormRef<StoredDate>>(),
    dateAdapter: typeof AdapterDayjs | typeof AdapterDateFns = AdapterDayjs,
  ) {
    return (
      <LocalizationProvider<string | Locale> dateAdapter={dateAdapter}>
        <Form<StoredDate>
          ref={formRef}
          schema={schema}
          validator={validator}
          formData={{ departure: value }}
          widgets={widgets}
          {...props}
        />
        <button type='button'>Outside stored date</button>
      </LocalizationProvider>
    );
  }

  describe.each([
    ['Dayjs', AdapterDayjs],
    ['date-fns', AdapterDateFns],
  ] as const)('%s', (_name, dateAdapter) => {
    it.each([
      ['Date', new Date('2026-04-15T00:00:00Z')],
      ['epoch', Date.UTC(2026, 3, 15)],
    ] as const)('reads a UTC-midnight %s without changing it before an edit', async (_kind, value) => {
      const user = userEvent.setup();
      const formRef = createRef<FormRef<StoredDate>>();
      const onChange = vi.fn();
      const { container } = render(storedForm(value, { onChange }, formRef, dateAdapter));
      expect(screen.getByRole('spinbutton', { name: /^day$/i })).toHaveTextContent('15');
      expect(formRef.current!.getFormData().departure).toEqual(value);
      expect(new FormData(container.querySelector('form')!).get('root_departure')).toBe(String(value));
      await user.click(screen.getByRole('button', { name: /choose date/i }));
      expect(within(screen.getByRole('dialog')).getByRole('gridcell', { name: '15' })).toHaveAttribute(
        'aria-selected',
        'true',
      );
      await user.keyboard('{Escape}');
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      expect(onChange).not.toHaveBeenCalled();
      expect(formRef.current!.getFormData().departure).toEqual(value);
      await user.click(screen.getByRole('spinbutton', { name: /^day$/i }));
      await user.keyboard('16');
      expect(formRef.current!.getFormData().departure).toBe('2026-04-16');
    });
  });

  it('keeps partial edits and refused clears over a numeric saved date', async () => {
    const user = userEvent.setup();
    const value = Date.UTC(2026, 3, 15);
    const formRef = createRef<FormRef<StoredDate>>();
    const onChange = vi.fn();
    const transformChange = vi.fn(() => ({ departure: value }));
    const view = render(storedForm(value, { onChange, transformChange }, formRef));
    const day = screen.getByRole('spinbutton', { name: /^day$/i });
    await user.click(day);
    await user.keyboard('{Delete}');
    expect(day).toHaveTextContent('DD');
    expect(formRef.current!.getFormData().departure).toBe(value);
    view.rerender(storedForm(value, { onChange, transformChange, schema: { ...schema } }, formRef));
    expect(day).toHaveTextContent('DD');
    await user.keyboard('{Control>}a{/Control}{Delete}');
    await user.click(screen.getByRole('button', { name: 'Outside stored date' }));
    await waitFor(() => expect(screen.getByRole('spinbutton', { name: /^day$/i })).toHaveTextContent('15'));
    expect(transformChange).toHaveBeenCalled();
    expect(formRef.current!.getFormData().departure).toBe(value);
    expect(onChange).toHaveBeenCalledOnce();
    expect(onChange.mock.calls[0][0].formData.departure).toBe(value);
  });

  it('follows an independent numeric reset through Cancel', async () => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    );
    const user = userEvent.setup();
    const formRef = createRef<FormRef<StoredDate>>();
    const onChange = vi.fn();
    render(storedForm(Date.UTC(2026, 3, 15), { onChange }, formRef));
    await user.click(screen.getByRole('spinbutton', { name: /^day$/i }));
    await user.keyboard('{Delete}');
    await user.click(screen.getByRole('button', { name: /choose date/i }));
    act(() => formRef.current!.reset({ departure: Date.UTC(2026, 3, 17) }));
    expect(onChange).toHaveBeenCalledTimes(1);
    onChange.mockClear();
    await user.click(screen.getByRole('button', { name: /cancel/i }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByRole('spinbutton', { name: /^day$/i })).toHaveTextContent('17');
    expect(formRef.current!.getFormData().departure).toBe(Date.UTC(2026, 3, 17));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('rechecks a numeric value when the explicit date widget changes format', () => {
    const value = Date.UTC(2026, 3, 15);
    const formRef = createRef<FormRef<StoredDate>>();
    const onChange = vi.fn();
    const uiSchema = { departure: { 'ui:widget': 'DateWidget' } };
    const view = render(storedForm(value, { onChange, uiSchema }, formRef));
    expect(screen.getByRole('spinbutton', { name: /^day$/i })).toHaveTextContent('15');
    view.rerender(
      storedForm(
        value,
        {
          onChange,
          uiSchema,
          schema: { type: 'object', properties: { departure: { type: 'string', format: 'iso-date-time' } } },
        },
        formRef,
      ),
    );
    expect(screen.getByRole('spinbutton', { name: /^day$/i })).toHaveTextContent('DD');
    view.rerender(storedForm(value, { onChange, uiSchema }, formRef));
    expect(screen.getByRole('spinbutton', { name: /^day$/i })).toHaveTextContent('15');
    expect(formRef.current!.getFormData().departure).toBe(value);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('reads epoch zero and keeps non-midnight instants and invalid numbers blank', () => {
    const formRef = createRef<FormRef<StoredDate>>();
    const onChange = vi.fn();
    const view = render(storedForm(0, { onChange }, formRef));
    expect(screen.getByRole('spinbutton', { name: /^year$/i })).toHaveTextContent('1970');
    for (const value of [Date.UTC(2026, 3, 15, 12), NaN, Infinity, new Date(NaN)]) {
      act(() => formRef.current!.reset({ departure: value }));
      expect(onChange).toHaveBeenCalledTimes(1);
      onChange.mockClear();
      expect(screen.getByRole('spinbutton', { name: /^day$/i })).toHaveTextContent('DD');
      expect(formRef.current!.getFormData().departure).toEqual(value);
    }
    expect(onChange).not.toHaveBeenCalled();
    view.unmount();
  });
});
