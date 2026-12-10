import { createRef, useState } from 'react';
import { AdapterDateFns } from '@mui/x-date-pickers/AdapterDateFns';
import { AdapterDateFnsJalali } from '@mui/x-date-pickers/AdapterDateFnsJalali';
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs';
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import { DateTimeWidget as CoreDateTimeWidget } from '@rjsf/core';
import type { FormProps, FormRef } from '@rjsf/core';
import { DateTimeWidget } from '@rjsf/mui/date-pickers';
import { englishStringTranslator, TranslatableString } from '@rjsf/utils';
import type { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';
import { render, screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import type { Locale } from 'date-fns';

import pinTimeZone from '../../../testing/pinTimeZone.ts';
import Form from '../src/index.ts';

const schema: RJSFSchema = {
  type: 'object',
  properties: { departure: { type: 'string', format: 'date-time', title: 'Departure' } },
};
const initialDate = '2026-04-15T23:20:30.125-07:00';
const widgets = { DateTimeWidget };

function AcceptingParent({
  dateAdapter = AdapterDayjs,
  initialValue = initialDate,
  revision = 0,
  onChange,
  formRef,
  transformChange,
  uiSchema,
  extraErrors,
  onBlur,
  onFocus,
  translateString,
}: {
  dateAdapter?: typeof AdapterDayjs | typeof AdapterDateFns | typeof AdapterDateFnsJalali;
  initialValue?: string;
  revision?: number;
  onChange?: FormProps<{ departure: string }>['onChange'];
  formRef?: React.Ref<FormRef<{ departure: string }>>;
  transformChange?: FormProps<{ departure: string }>['transformChange'];
  uiSchema?: FormProps['uiSchema'];
  extraErrors?: FormProps['extraErrors'];
  onBlur?: FormProps['onBlur'];
  onFocus?: FormProps['onFocus'];
  translateString?: FormProps['translateString'];
}) {
  const [formData, setFormData] = useState({ departure: initialValue });
  return (
    <LocalizationProvider<string | Locale> dateAdapter={dateAdapter}>
      <Form
        ref={formRef}
        transformChange={transformChange}
        translateString={translateString}
        schema={schema}
        validator={validator}
        formData={formData}
        widgets={widgets}
        uiSchema={uiSchema}
        extraErrors={extraErrors}
        formContext={{ revision }}
        onChange={(event, id) => {
          setFormData(event.formData);
          onChange?.(event, id);
        }}
        onBlur={onBlur}
        onFocus={onFocus}
      />
      <button type='button'>Outside field</button>
      <output aria-label='Saved departure'>{formData.departure}</output>
    </LocalizationProvider>
  );
}

describe('opt-in DateTimeWidget', () => {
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

  afterEach(() => vi.unstubAllGlobals());

  it.each(['datetime-local', 'text'])('honors an explicit %s input without a provider', async (inputType) => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const { container } = render(
      <Form
        schema={schema}
        validator={validator}
        formData={{ departure: '2026-04-16T06:20:30.125Z' }}
        widgets={widgets}
        uiSchema={{ departure: { 'ui:options': { inputType } } }}
        onChange={onChange}
      />,
    );
    const input = container.querySelector(`input[type="${inputType}"]`)!;
    expect(input).not.toHaveValue('');
    expect(screen.queryByRole('button', { name: /choose date/i })).not.toBeInTheDocument();
    await user.click(input);
    await user.keyboard('{Control>}a{/Control}');
    await user.paste('2026-04-17T09:30');
    expect(onChange.mock.lastCall?.[0].formData.departure).toBe(new Date('2026-04-17T09:30').toISOString());
    await user.clear(input);
    expect(onChange.mock.lastCall?.[0].formData.departure).toBeUndefined();
  });

  it('preserves the core iso-date-time wall clock without a provider', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const { container } = render(
      <Form
        schema={{ type: 'string', format: 'iso-date-time' }}
        validator={validator}
        widgets={widgets}
        formData={initialDate}
        onChange={onChange}
      />,
    );
    const input = container.querySelector('input[type="datetime-local"]')!;
    expect(input).toHaveValue('2026-04-15T23:20:30.125');
    await user.click(input);
    await user.keyboard('{Control>}a{/Control}');
    await user.paste('2026-04-17T09:30');
    expect(onChange.mock.lastCall?.[0].formData).toBe('2026-04-17T09:30:00');
  });

  it('uses the picker for a datetime alias without a schema format', () => {
    render(
      <LocalizationProvider dateAdapter={AdapterDayjs}>
        <Form
          schema={{ type: 'string' }}
          uiSchema={{ 'ui:widget': 'datetime' }}
          validator={validator}
          widgets={widgets}
          formData={initialDate}
        />
      </LocalizationProvider>,
    );
    expect(screen.getByRole('button', { name: /choose date/i })).toBeInTheDocument();
    expect(screen.getByRole('spinbutton', { name: /minutes/i })).toHaveTextContent('20');
  });

  describe('Jalali date-times', () => {
    pinTimeZone('UTC');

    it('displays and edits a Jalali date while saving a Gregorian UTC instant', async () => {
      const user = userEvent.setup();
      render(<AcceptingParent dateAdapter={AdapterDateFnsJalali} initialValue='2024-04-03T12:00:30.125Z' />);
      const day = screen.getByRole('spinbutton', { name: /^day$/i });
      expect(day).toHaveTextContent('15');
      expect(screen.getByRole('spinbutton', { name: /year/i })).toHaveTextContent('1403');
      await user.click(day);
      await user.keyboard('16');
      expect(screen.getByRole('status', { name: 'Saved departure' })).toHaveTextContent('2024-04-04T12:00:30.125Z');
    });
  });

  describe.each([
    ['America/Los_Angeles', 420, '15', '11', 'PM', '2026-04-17T06:20:30.125Z'],
    ['Pacific/Auckland', -720, '16', '06', 'PM', '2026-04-17T06:20:30.125Z'],
  ] as const)('UTC round trips in %s', (timeZone, expectedOffset, day, hour, meridiem, selectedValue) => {
    pinTimeZone(timeZone);

    it.each([
      ['Dayjs', AdapterDayjs],
      ['date-fns', AdapterDateFns],
    ] as const)('writes the same instant through %s and an accepting parent', async (_name, dateAdapter) => {
      expect(new Date(2026, 3, 15).getTimezoneOffset()).toBe(expectedOffset);
      const user = userEvent.setup();
      const onChange = vi.fn();
      render(<AcceptingParent dateAdapter={dateAdapter} onChange={onChange} />);
      expect(screen.getByRole('spinbutton', { name: /^day$/i })).toHaveTextContent(day);
      expect(screen.getByRole('spinbutton', { name: /hours/i })).toHaveTextContent(hour);
      expect(screen.getByRole('spinbutton', { name: /meridiem/i })).toHaveTextContent(meridiem);
      expect(onChange).not.toHaveBeenCalled();

      await user.click(screen.getByRole('button', { name: /choose date/i }));
      await user.click(within(screen.getByRole('dialog')).getByRole('gridcell', { name: String(Number(day) + 1) }));
      expect(screen.getByRole('status', { name: 'Saved departure' })).toHaveTextContent(selectedValue);
      expect(onChange).toHaveBeenCalledOnce();
      expect(screen.getByRole('dialog')).toBeInTheDocument();
    });
  });

  describe.each([
    ['Dayjs', AdapterDayjs],
    ['date-fns', AdapterDateFns],
  ] as const)('core input compatibility through %s', (_name, dateAdapter) => {
    pinTimeZone('America/Los_Angeles');

    it.each([
      ['epoch zero', 0, '1969'],
      ['Date', new Date('2026-04-16T06:20:30.125Z'), '2026'],
      ['stable valueOf', { valueOf: (): number => 1776320430125 }, '2026'],
      ['signed long year', '+010000-04-16T06:20:30.125Z', '10000'],
    ])('renders %s without changing the saved input', (_label, value, year) => {
      const onChange = vi.fn();
      const { unmount, container } = render(
        <Form
          schema={{ type: 'string', format: 'date-time' }}
          validator={validator}
          widgets={{ DateTimeWidget: CoreDateTimeWidget }}
          formData={value}
        />,
      );
      expect(container.querySelector('input')).not.toHaveValue('');
      unmount();
      render(
        <LocalizationProvider<string | Locale> dateAdapter={dateAdapter}>
          <Form
            schema={{ type: 'string', format: 'date-time' }}
            validator={validator}
            widgets={widgets}
            formData={value}
            onChange={onChange}
          />
        </LocalizationProvider>,
      );
      expect(screen.getByRole('spinbutton', { name: /year/i })).toHaveTextContent(year);
      expect(onChange).not.toHaveBeenCalled();
    });

    it.each([undefined, null, '', false, 'invalid', '10000-04-16T06:20:30Z'])(
      'leaves an unaccepted value blank without publishing on mount: %s',
      (value) => {
        const onChange = vi.fn();
        render(
          <LocalizationProvider<string | Locale> dateAdapter={dateAdapter}>
            <Form
              schema={{ type: 'string', format: 'date-time' }}
              validator={validator}
              widgets={widgets}
              formData={value}
              onChange={onChange}
            />
          </LocalizationProvider>,
        );
        expect(screen.getByRole('spinbutton', { name: /year/i })).toHaveTextContent('YYYY');
        expect(onChange).not.toHaveBeenCalled();
      },
    );
  });

  describe('desktop cancellation', () => {
    pinTimeZone('America/Los_Angeles');

    it('restores the accepted value when a view selection is cancelled', async () => {
      const user = userEvent.setup();
      const onChange = vi.fn<NonNullable<FormProps<{ departure: string }>['onChange']>>();
      render(<AcceptingParent onChange={onChange} />);
      await user.click(screen.getByRole('button', { name: /choose date/i }));
      await user.click(within(screen.getByRole('dialog')).getByRole('gridcell', { name: '16' }));
      await user.click(screen.getByRole('button', { name: /cancel/i }));
      expect(screen.getByRole('status', { name: 'Saved departure' })).toHaveTextContent('2026-04-16T06:20:30.125Z');
      expect(screen.getByRole('spinbutton', { name: /^day$/i })).toHaveTextContent('15');
      expect(onChange.mock.calls.map(([event]) => event.formData.departure)).toEqual([
        '2026-04-17T06:20:30.125Z',
        '2026-04-16T06:20:30.125Z',
      ]);
    });

    it('restores an empty value when a view selection is cancelled', async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      render(<AcceptingParent initialValue='' onChange={onChange} />);
      await user.click(screen.getByRole('button', { name: /choose date/i }));
      await user.click(within(screen.getByRole('dialog')).getByRole('gridcell', { name: '16' }));
      await user.click(screen.getByRole('button', { name: /cancel/i }));
      expect(screen.getByRole('status', { name: 'Saved departure' })).toBeEmptyDOMElement();
      expect(screen.getByRole('spinbutton', { name: /^day$/i })).toHaveTextContent('DD');
      expect(onChange.mock.calls).toHaveLength(2);
      expect(onChange.mock.lastCall?.[0].formData.departure).toBeUndefined();
    });

    it('restores the saved value and display after a partial deletion and Cancel', async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      render(<AcceptingParent onChange={onChange} />);
      await user.click(screen.getByRole('spinbutton', { name: /^day$/i }));
      await user.keyboard('{Delete}');
      expect(screen.getByRole('spinbutton', { name: /^day$/i })).toHaveTextContent('DD');
      expect(onChange).not.toHaveBeenCalled();
      await user.click(screen.getByRole('button', { name: /choose date/i }));
      await user.click(within(screen.getByRole('dialog')).getByRole('gridcell', { name: '16' }));
      await user.click(screen.getByRole('button', { name: /cancel/i }));
      expect(screen.getByRole('status', { name: 'Saved departure' })).toHaveTextContent(initialDate);
      expect(screen.getByRole('spinbutton', { name: /^day$/i })).toHaveTextContent('15');
      expect(onChange.mock.calls).toHaveLength(2);
      expect(onChange.mock.lastCall?.[0].formData.departure).toBe(initialDate);
      expect(onChange.mock.calls.every(([event]) => event.formData.departure)).toBe(true);
    });

    it('does not publish the same value again when Cancel has no change to undo', async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      render(<AcceptingParent onChange={onChange} />);
      await user.click(screen.getByRole('button', { name: /choose date/i }));
      await user.click(screen.getByRole('button', { name: /cancel/i }));
      expect(onChange).not.toHaveBeenCalled();
    });

    it('uses a field edit accepted after dismissal for the next Cancel', async () => {
      const user = userEvent.setup();
      const onChange = vi.fn<NonNullable<FormProps<{ departure: string }>['onChange']>>();
      render(<AcceptingParent onChange={onChange} />);
      await user.click(screen.getByRole('button', { name: /choose date/i }));
      await user.click(screen.getByRole('spinbutton', { name: /^day$/i }));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      await user.keyboard('7');
      expect(screen.getByRole('status', { name: 'Saved departure' })).toHaveTextContent('2026-04-08T06:20:30.125Z');
      await user.click(screen.getByRole('button', { name: /choose date/i }));
      await user.click(within(screen.getByRole('dialog')).getByRole('gridcell', { name: '8' }));
      await user.click(screen.getByRole('button', { name: /cancel/i }));
      expect(screen.getByRole('status', { name: 'Saved departure' })).toHaveTextContent('2026-04-08T06:20:30.125Z');
      expect(screen.getByRole('spinbutton', { name: /^day$/i })).toHaveTextContent('07');
      expect(onChange.mock.calls.map(([event]) => event.formData.departure)).toEqual([
        '2026-04-08T06:20:30.125Z',
        '2026-04-09T06:20:30.125Z',
        '2026-04-08T06:20:30.125Z',
      ]);
    });

    it('keeps a view selection when Escape dismisses the popup', async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      render(<AcceptingParent onChange={onChange} />);
      await user.click(screen.getByRole('button', { name: /choose date/i }));
      await user.click(within(screen.getByRole('dialog')).getByRole('gridcell', { name: '16' }));
      await user.keyboard('{Escape}');
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(screen.getByRole('status', { name: 'Saved departure' })).toHaveTextContent('2026-04-17T06:20:30.125Z');
      expect(onChange).toHaveBeenCalledOnce();
    });
  });

  it('switches between the picker and core without conditional hooks', () => {
    const form = (format = 'date-time', inputType?: string) => (
      <LocalizationProvider dateAdapter={AdapterDayjs}>
        <Form
          schema={{ type: 'string', format }}
          validator={validator}
          widgets={widgets}
          formData={initialDate}
          uiSchema={{ 'ui:options': { inputType } }}
        />
      </LocalizationProvider>
    );
    const { container, rerender } = render(form());
    expect(screen.getByRole('button', { name: /choose date/i })).toBeInTheDocument();
    rerender(form('date-time', 'datetime-local'));
    expect(container.querySelector('input[type="datetime-local"]')).not.toHaveValue('');
    expect(screen.queryByRole('button', { name: /choose date/i })).not.toBeInTheDocument();
    rerender(form());
    expect(screen.getByRole('spinbutton', { name: /minutes/i })).toHaveTextContent('20');
    rerender(form('iso-date-time'));
    expect(container.querySelector('input[type="datetime-local"]')).toHaveValue('2026-04-15T23:20:30.125');
  });

  describe('time sections and focus', () => {
    pinTimeZone('America/Los_Angeles');

    it.each([
      ['Dayjs', AdapterDayjs],
      ['date-fns', AdapterDateFns],
    ] as const)('keeps a partial time editable through a same-value render with %s', async (_name, dateAdapter) => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      const { rerender } = render(<AcceptingParent dateAdapter={dateAdapter} onChange={onChange} />);
      const minutes = screen.getByRole('spinbutton', { name: /minutes/i });
      await user.click(minutes);
      await user.keyboard('{Delete}');
      expect(minutes).toHaveTextContent('mm');
      expect(onChange).not.toHaveBeenCalled();
      rerender(<AcceptingParent dateAdapter={dateAdapter} onChange={onChange} revision={1} />);
      expect(minutes).toHaveTextContent('mm');
      await user.keyboard('5');
      expect(screen.getByRole('status', { name: 'Saved departure' })).toHaveTextContent('2026-04-16T06:05:30.125Z');
      expect(onChange).toHaveBeenCalledOnce();
    });

    it.each([
      ['Dayjs', AdapterDayjs],
      ['date-fns', AdapterDateFns],
    ] as const)('clears all sections including the meridiem through %s', async (_name, dateAdapter) => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      render(<AcceptingParent dateAdapter={dateAdapter} onChange={onChange} />);
      await user.click(screen.getByRole('spinbutton', { name: /^day$/i }));
      await user.keyboard('{Control>}a{/Control}{Delete}');
      expect(screen.getByRole('status', { name: 'Saved departure' })).toBeEmptyDOMElement();
      expect(screen.getByRole('group', { name: 'Departure' })).toHaveTextContent('MM/DD/YYYY hh:mm aa');
      expect(onChange).toHaveBeenCalledOnce();
      expect(onChange.mock.lastCall?.[0].formData.departure).toBeUndefined();
    });

    it('does not publish an invalid pasted time as an explicit clear', async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      render(<AcceptingParent onChange={onChange} />);
      await user.click(screen.getByRole('spinbutton', { name: /^day$/i }));
      await user.keyboard('{Control>}a{/Control}');
      await user.paste('04/31/2026 11:20 PM');
      expect(screen.getByRole('status', { name: 'Saved departure' })).toHaveTextContent(initialDate);
      expect(onChange).not.toHaveBeenCalled();
    });

    it('keeps the saved value until every date and time section has been deleted', async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      render(<AcceptingParent onChange={onChange} />);
      const deleteSection = async (name: string) => {
        const section = screen.getByRole('spinbutton', { name: new RegExp(`^${name}$`, 'i') });
        await user.click(section);
        await user.keyboard('{Delete}');
        if (name !== 'meridiem') {
          expect(onChange).not.toHaveBeenCalled();
          expect(screen.getByRole('status', { name: 'Saved departure' })).toHaveTextContent(initialDate);
        }
      };
      await deleteSection('day');
      await deleteSection('month');
      await deleteSection('year');
      await deleteSection('hours');
      await deleteSection('minutes');
      await deleteSection('meridiem');
      expect(screen.getByRole('status', { name: 'Saved departure' })).toBeEmptyDOMElement();
      expect(onChange).toHaveBeenCalledOnce();
    });

    it('clears through the field button', async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      render(<AcceptingParent onChange={onChange} />);
      await user.click(screen.getByRole('button', { name: /clear/i }));
      expect(screen.getByRole('status', { name: 'Saved departure' })).toBeEmptyDOMElement();
      expect(onChange).toHaveBeenCalledOnce();
    });

    it('keeps the field and multi-step popup inside one focus boundary', async () => {
      const user = userEvent.setup();
      const onBlur = vi.fn();
      const onFocus = vi.fn();
      render(<AcceptingParent onBlur={onBlur} onFocus={onFocus} />);
      await user.click(screen.getByRole('spinbutton', { name: /minutes/i }));
      expect(onFocus).toHaveBeenCalledExactlyOnceWith('root_departure', initialDate);
      await user.click(screen.getByRole('button', { name: /choose date/i }));
      await user.click(within(screen.getByRole('dialog')).getByRole('gridcell', { name: '16' }));
      expect(onBlur).not.toHaveBeenCalled();
      await user.click(screen.getByRole('button', { name: /cancel/i }));
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      expect(onBlur).not.toHaveBeenCalled();
      expect(onFocus).toHaveBeenCalledOnce();
      await user.click(screen.getByRole('button', { name: 'Outside field' }));
      await waitFor(() => expect(onBlur).toHaveBeenCalledExactlyOnceWith('root_departure', '2026-04-16T06:20:30.125Z'));
    });
  });

  describe.each([
    ['Dayjs', AdapterDayjs],
    ['date-fns', AdapterDateFns],
  ] as const)('range feedback through %s', (_name, dateAdapter) => {
    pinTimeZone('UTC');

    it.each(['1899-06-15T12:00:00.000Z', '2100-06-15T12:00:00.000Z'])(
      'preserves an initial out-of-range value: %s',
      async (value) => {
        const user = userEvent.setup();
        const onChange = vi.fn();
        render(<AcceptingParent dateAdapter={dateAdapter} initialValue={value} onChange={onChange} />);
        expect(screen.getByText(/saved date is outside the supported range/i)).toBeVisible();
        expect(screen.getByRole('status', { name: 'Saved departure' })).toHaveTextContent(value);
        await user.click(screen.getByRole('spinbutton', { name: /^day$/i }));
        await user.keyboard('{ArrowUp}');
        expect(screen.getByRole('spinbutton', { name: /^day$/i })).toHaveTextContent('16');
        expect(screen.getByText(/edit has not been saved/i)).toBeVisible();
        expect(onChange).not.toHaveBeenCalled();
        expect(screen.getByRole('status', { name: 'Saved departure' })).toHaveTextContent(value);
      },
    );

    it('shows the range messages through translateString', async () => {
      const user = userEvent.setup();
      const translations: Partial<Record<TranslatableString, string>> = {
        [TranslatableString.SavedDateOutOfRange]: 'Saved date out of range',
        [TranslatableString.EditedDateOutOfRange]: 'Edit out of range',
      };
      const translateString: FormProps['translateString'] = (stringToTranslate, params) =>
        translations[stringToTranslate] ?? englishStringTranslator(stringToTranslate, params);
      render(
        <AcceptingParent
          dateAdapter={dateAdapter}
          initialValue='2100-06-15T12:00:00.000Z'
          translateString={translateString}
        />,
      );
      expect(screen.getByText('Saved date out of range')).toBeVisible();
      await user.click(screen.getByRole('spinbutton', { name: /^day$/i }));
      await user.keyboard('{ArrowUp}');
      expect(screen.getByText('Edit out of range')).toBeVisible();
    });

    it.each([
      ['1900-01-02T12:00:00.000Z', '{ArrowDown}', '1900-01-01T12:00:00.000Z'],
      ['2099-12-30T12:00:00.000Z', '{ArrowUp}', '2099-12-31T12:00:00.000Z'],
    ])('saves edits at the supported boundary from %s', async (value, key, expected) => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      render(<AcceptingParent dateAdapter={dateAdapter} initialValue={value} onChange={onChange} />);
      await user.click(screen.getByRole('spinbutton', { name: /^day$/i }));
      await user.keyboard(key);
      expect(screen.getByRole('status', { name: 'Saved departure' })).toHaveTextContent(expected);
      expect(onChange).toHaveBeenCalledOnce();
      expect(screen.queryByText(/outside the supported range/i)).not.toBeInTheDocument();
    });

    it.each([false, true])('keeps invalid draft ARIA without losing existing errors: %s', async (hasServerError) => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      render(
        <AcceptingParent
          dateAdapter={dateAdapter}
          initialValue='2026-04-15T12:00:00.000Z'
          onChange={onChange}
          uiSchema={{ departure: { 'ui:help': 'Travel date help' } }}
          extraErrors={hasServerError ? { departure: { __errors: ['A separate server error'] } } : undefined}
        />,
      );
      const day = screen.getByRole('spinbutton', { name: /^day$/i });
      const expectFeedback = (invalid: boolean) => {
        const group = screen.getByRole('group', { name: 'Departure' });
        const controls = [group, ...within(group).getAllByRole('spinbutton')];
        for (const control of controls) {
          if (invalid) {
            expect(control).toHaveAttribute('aria-invalid', 'true');
          } else {
            expect(control).not.toHaveAttribute('aria-invalid', 'true');
          }
          const descriptions = control.getAttribute('aria-describedby')!.split(' ');
          const text = descriptions.map((id) => document.getElementById(id)?.textContent).join(' ');
          expect(text).toContain('Travel date help');
          if (hasServerError) {
            expect(text).toContain('A separate server error');
          }
        }
      };
      await user.click(day);
      await user.keyboard('3');
      const acceptedEdits = onChange.mock.calls.length;
      await user.keyboard('1');
      expect(screen.getByRole('status', { name: 'Saved departure' })).toHaveTextContent('2026-04-03T12:00:00.000Z');
      expect(onChange).toHaveBeenCalledTimes(acceptedEdits);
      expectFeedback(true);
      expect(screen.queryByText(/outside the supported range/i)).not.toBeInTheDocument();

      await user.click(screen.getByRole('spinbutton', { name: /^day$/i }));
      await user.keyboard('20');
      expect(screen.getByRole('status', { name: 'Saved departure' })).toHaveTextContent('2026-04-20T12:00:00.000Z');
      expect(onChange.mock.lastCall?.[0].formData.departure).toBe('2026-04-20T12:00:00.000Z');
      expectFeedback(hasServerError);
    });

    it('retains the saved value, help and unrelated errors while a range edit is corrected', async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      render(
        <AcceptingParent
          dateAdapter={dateAdapter}
          initialValue='2026-06-15T12:00:00.000Z'
          onChange={onChange}
          uiSchema={{ departure: { 'ui:help': 'Travel date help' } }}
          extraErrors={{ departure: { __errors: ['A separate server error'] } }}
        />,
      );
      await user.click(screen.getByRole('spinbutton', { name: /^day$/i }));
      await user.keyboard('{Control>}a{/Control}');
      await user.paste('06/15/2100 12:00 PM');
      const message = screen.getByText(/edit has not been saved/i);
      expect(message).toBeVisible();
      expect(onChange).not.toHaveBeenCalled();
      expect(screen.getByRole('status', { name: 'Saved departure' })).toHaveTextContent('2026-06-15T12:00:00.000Z');
      expect(screen.getByText('Travel date help')).toBeVisible();
      expect(screen.getByText('A separate server error')).toBeVisible();
      const group = screen.getByRole('group', { name: 'Departure' });
      expect(group).toHaveAttribute('aria-invalid', 'true');
      expect(group.getAttribute('aria-describedby')?.split(' ')).toContain(message.id);
      for (const id of group.getAttribute('aria-describedby')!.split(' ')) {
        expect(document.getElementById(id)).not.toBeNull();
      }
      await user.keyboard('{Control>}a{/Control}');
      await user.paste('06/15/2027 12:00 PM');
      expect(screen.queryByText(/outside the supported range/i)).not.toBeInTheDocument();
      expect(screen.getByRole('status', { name: 'Saved departure' })).toHaveTextContent('2027-06-15T12:00:00.000Z');
      expect(onChange).toHaveBeenCalledOnce();
      expect(group).toHaveAttribute('aria-invalid', 'true');
      expect(group.getAttribute('aria-describedby')?.split(' ')).not.toContain(message.id);
      expect(screen.getByText('Travel date help')).toBeVisible();
      expect(screen.getByText('A separate server error')).toBeVisible();
    });
  });
  describe.each([
    ['Dayjs', AdapterDayjs],
    ['date-fns', AdapterDateFns],
  ] as const)('authoritative edits with %s', (_name, dateAdapter) => {
    pinTimeZone('UTC');

    it.each(['refuses', 'rewrites'] as const)(
      'follows the Form when transformChange %s a valid edit',
      async (action) => {
        const user = userEvent.setup();
        const formRef = createRef<FormRef<{ departure: string }>>();
        const onChange = vi.fn();
        const currentValue = '2026-04-15T12:00:30.125Z';
        const transformedValue = '2026-04-17T12:00:30.125Z';
        const expectedValue = action === 'refuses' ? currentValue : transformedValue;
        render(
          <AcceptingParent
            dateAdapter={dateAdapter}
            initialValue={currentValue}
            formRef={formRef}
            onChange={onChange}
            transformChange={(_next, previous) => (action === 'refuses' ? previous : { departure: transformedValue })}
          />,
        );
        await user.click(screen.getByRole('spinbutton', { name: /^day$/i }));
        await user.keyboard('20');
        expect(formRef.current!.getFormData()).toEqual({ departure: expectedValue });
        expect(screen.getByRole('spinbutton', { name: /^day$/i })).toHaveTextContent(
          action === 'refuses' ? '15' : '17',
        );
        expect(screen.getByRole('status', { name: 'Saved departure' })).toHaveTextContent(expectedValue);
        expect(onChange).toHaveBeenCalled();
        expect(onChange.mock.calls.every(([event]) => event.formData.departure === expectedValue)).toBe(true);
      },
    );
  });
});
