import { createRef, useState } from 'react';
import { AdapterDateFns } from '@mui/x-date-pickers/AdapterDateFns';
import { AdapterDateFnsJalali } from '@mui/x-date-pickers/AdapterDateFnsJalali';
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs';
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import type { FormProps, FormRef } from '@rjsf/core';
import { DateWidget } from '@rjsf/mui/date-pickers';
import { englishStringTranslator, TranslatableString } from '@rjsf/utils';
import type { RJSFSchema, WidgetProps } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';
import { render, screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import type { Locale } from 'date-fns';
import dayjs from 'dayjs';
import timezone from 'dayjs/plugin/timezone.js';
import utc from 'dayjs/plugin/utc.js';

import pinTimeZone from '../../../testing/pinTimeZone.ts';
import Form, { generateWidgets } from '../src/index.ts';

dayjs.extend(utc);
dayjs.extend(timezone);

const schema: RJSFSchema = {
  type: 'object',
  properties: { departure: { type: 'string', format: 'date', title: 'Departure' } },
};
const initialValue = { departure: '2026-04-15' };
const widgetRender = vi.fn();
function ObservedDateWidget(props: WidgetProps) {
  widgetRender();
  return <DateWidget {...props} />;
}
const widgets = { DateWidget: ObservedDateWidget };

function AcceptingParent({
  dateAdapter = AdapterDayjs,
  revision = 0,
  initialDate = initialValue.departure,
  uiSchema,
  extraErrors,
  onBlur,
  onFocus,
  onSubmit,
  onChange,
  formRef,
  transformChange,
  translateString,
}: {
  dateAdapter?: typeof AdapterDayjs | typeof AdapterDateFns | typeof AdapterDateFnsJalali;
  revision?: number;
  initialDate?: string;
  uiSchema?: FormProps['uiSchema'];
  extraErrors?: FormProps['extraErrors'];
  onBlur?: FormProps['onBlur'];
  onFocus?: FormProps['onFocus'];
  onSubmit?: FormProps['onSubmit'];
  onChange?: FormProps['onChange'];
  formRef?: React.Ref<FormRef<{ departure: string }>>;
  transformChange?: FormProps<{ departure: string }>['transformChange'];
  translateString?: FormProps['translateString'];
}) {
  const [formData, setFormData] = useState({ departure: initialDate });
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
        onBlur={onBlur}
        onFocus={onFocus}
        onSubmit={onSubmit}
        onChange={(event, id) => {
          setFormData(event.formData);
          onChange?.(event, id);
        }}
      />
      <button type='button'>Outside field</button>
      <output aria-label='Saved departure'>{formData.departure}</output>
    </LocalizationProvider>
  );
}

describe('opt-in DateWidget', () => {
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

  it('returns a selected date through a parent that writes formData back', async () => {
    const user = userEvent.setup();
    render(<AcceptingParent />);

    expect(screen.getByRole('status', { name: 'Saved departure' })).toHaveTextContent('2026-04-15');
    await user.click(screen.getByRole('button', { name: /choose date/i }));
    const dialog = screen.getByRole('dialog');
    expect(window.matchMedia).toHaveBeenCalledWith('(pointer: fine)');
    await user.click(within(dialog).getByRole('gridcell', { name: '16' }));

    expect(screen.getByRole('status', { name: 'Saved departure' })).toHaveTextContent('2026-04-16');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: /choose date/i }));
    expect(within(screen.getByRole('dialog')).getByRole('gridcell', { name: '16' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });

  it('keeps a deleted section editable when the same saved value is rendered again', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<AcceptingParent />);
    const day = screen.getByRole('spinbutton', { name: /day/i });
    await user.click(day);
    await user.keyboard('{Delete}');
    expect(day).toHaveTextContent('DD');
    expect(screen.getByRole('status', { name: 'Saved departure' })).toHaveTextContent('2026-04-15');

    const renderCount = widgetRender.mock.calls.length;
    rerender(<AcceptingParent revision={1} />);
    expect(widgetRender.mock.calls.length).toBeGreaterThan(renderCount);
    expect(day).toHaveTextContent('DD');
    await user.keyboard('20');
    expect(screen.getByRole('status', { name: 'Saved departure' })).toHaveTextContent('2026-04-20');
  });

  it('clears the saved date after deleting the remaining sections without refilling', async () => {
    const user = userEvent.setup();
    render(<AcceptingParent />);
    const deleteSection = async (name: string, placeholder: string) => {
      const section = screen.getByRole('spinbutton', { name: new RegExp(name, 'i') });
      await user.click(section);
      await user.keyboard('{Delete}');
      expect(section).toHaveTextContent(placeholder);
    };
    await deleteSection('day', 'DD');
    expect(screen.getByRole('status', { name: 'Saved departure' })).toHaveTextContent('2026-04-15');
    await deleteSection('month', 'MM');
    expect(screen.getByRole('status', { name: 'Saved departure' })).toHaveTextContent('2026-04-15');
    await deleteSection('year', 'YYYY');
    expect(screen.getByRole('status', { name: 'Saved departure' })).toBeEmptyDOMElement();
  });

  it('clears through the picker button', async () => {
    const user = userEvent.setup();
    render(<AcceptingParent />);
    await user.click(screen.getByRole('button', { name: /clear/i }));
    expect(screen.getByRole('spinbutton', { name: /day/i })).toHaveTextContent('DD');
    expect(screen.getByRole('status', { name: 'Saved departure' })).toBeEmptyDOMElement();
  });

  it('submits the cleared value after keyboard deletion without leaving the field', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(<AcceptingParent onSubmit={onSubmit} />);
    await user.click(screen.getByRole('spinbutton', { name: /day/i }));
    await user.keyboard('{Control>}a{/Control}{Delete}');
    expect(screen.getByRole('status', { name: 'Saved departure' })).toBeEmptyDOMElement();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(onSubmit).toHaveBeenCalledOnce());
    expect(onSubmit.mock.calls[0][0].formData.departure).toBeUndefined();
  });

  it('does not mistake invalid pasted text for an explicit clear', async () => {
    const user = userEvent.setup();
    render(<AcceptingParent />);
    await user.click(screen.getByRole('spinbutton', { name: /day/i }));
    await user.keyboard('{Control>}a{/Control}');
    await user.paste('04/31/2026');
    expect(screen.getByRole('status', { name: 'Saved departure' })).toHaveTextContent('2026-04-15');
    await user.keyboard('{Control>}a{/Control}');
    await user.paste('04/20/2026');
    expect(screen.getByRole('status', { name: 'Saved departure' })).toHaveTextContent('2026-04-20');
  });

  it('keeps the last valid edit while a typed date is invalid', async () => {
    const user = userEvent.setup();
    render(<AcceptingParent />);
    const day = screen.getByRole('spinbutton', { name: /day/i });
    await user.click(day);
    await user.keyboard('3');
    expect(screen.getByRole('status', { name: 'Saved departure' })).toHaveTextContent('2026-04-03');
    await user.keyboard('1');
    expect(day).toHaveTextContent('31');
    expect(screen.getByRole('status', { name: 'Saved departure' })).toHaveTextContent('2026-04-03');
    await user.click(day);
    await user.keyboard('20');
    expect(screen.getByRole('status', { name: 'Saved departure' })).toHaveTextContent('2026-04-20');
  });

  it('treats the field and its popup as one focus boundary', async () => {
    const user = userEvent.setup();
    const onBlur = vi.fn();
    const onFocus = vi.fn();
    render(<AcceptingParent onBlur={onBlur} onFocus={onFocus} />);
    await user.click(screen.getByRole('spinbutton', { name: /day/i }));
    expect(onFocus).toHaveBeenCalledExactlyOnceWith('root_departure', '2026-04-15');
    await user.click(screen.getByRole('button', { name: /choose date/i }));
    expect(onBlur).not.toHaveBeenCalled();
    await user.click(within(screen.getByRole('dialog')).getByRole('gridcell', { name: '16' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(onBlur).not.toHaveBeenCalled();
    expect(onFocus).toHaveBeenCalledOnce();
    await user.click(screen.getByRole('button', { name: 'Outside field' }));
    await waitFor(() => expect(onBlur).toHaveBeenCalledExactlyOnceWith('root_departure', '2026-04-16'));
  });

  describe.each([
    ['America/Los_Angeles', 420],
    ['Pacific/Auckland', -720],
  ] as const)('date values in %s', (timeZone, expectedOffset) => {
    pinTimeZone(timeZone);

    it.each([
      ['Dayjs', AdapterDayjs],
      ['date-fns', AdapterDateFns],
    ] as const)('preserves the calendar date through %s', async (_name, dateAdapter) => {
      expect(new Date(2026, 3, 15).getTimezoneOffset()).toBe(expectedOffset);
      const user = userEvent.setup();
      render(<AcceptingParent dateAdapter={dateAdapter} />);

      await user.click(screen.getByRole('button', { name: /choose date/i }));
      expect(within(screen.getByRole('dialog')).getByRole('gridcell', { name: '15' })).toHaveAttribute(
        'aria-selected',
        'true',
      );
      await user.click(within(screen.getByRole('dialog')).getByRole('gridcell', { name: '16' }));
      expect(screen.getByRole('status', { name: 'Saved departure' })).toHaveTextContent('2026-04-16');
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      await user.click(screen.getByRole('button', { name: /choose date/i }));
      expect(within(screen.getByRole('dialog')).getByRole('gridcell', { name: '16' })).toHaveAttribute(
        'aria-selected',
        'true',
      );
    });
  });

  describe.each(['America/Los_Angeles', 'Pacific/Auckland'])('Dayjs default timezone %s', (timeZone) => {
    pinTimeZone('UTC');
    beforeEach(() => dayjs.tz.setDefault(timeZone));
    afterEach(() => dayjs.tz.setDefault());

    it('keeps the adapter calendar date when the application timezone differs from the host', async () => {
      const user = userEvent.setup();
      render(<AcceptingParent />);
      const day = screen.getByRole('spinbutton', { name: /^day$/i });
      expect(day).toHaveTextContent('15');
      await user.click(day);
      await user.keyboard('16');
      expect(screen.getByRole('status', { name: 'Saved departure' })).toHaveTextContent('2026-04-16');
    });

    it('saves the adapter calendar date from an initially empty field', async () => {
      const user = userEvent.setup();
      render(<AcceptingParent initialDate='' />);
      await user.click(screen.getByRole('spinbutton', { name: /^day$/i }));
      await user.keyboard('{Control>}a{/Control}');
      await user.paste('04/16/2026');
      expect(screen.getByRole('status', { name: 'Saved departure' })).toHaveTextContent('2026-04-16');
    });
  });

  describe.each(['America/Los_Angeles', 'Pacific/Auckland'])('Jalali dates in %s', (timeZone) => {
    pinTimeZone(timeZone);

    it('displays and edits a Jalali date while saving the Gregorian calendar date', async () => {
      const user = userEvent.setup();
      render(<AcceptingParent dateAdapter={AdapterDateFnsJalali} initialDate='2024-04-03' />);
      const day = screen.getByRole('spinbutton', { name: /^day$/i });
      expect(day).toHaveTextContent('15');
      expect(screen.getByRole('spinbutton', { name: /year/i })).toHaveTextContent('1403');
      await user.click(day);
      await user.keyboard('16');
      expect(screen.getByRole('status', { name: 'Saved departure' })).toHaveTextContent('2024-04-04');
    });
  });

  describe('a time zone name Intl rejects', () => {
    pinTimeZone('UTC');

    it('reads and saves the date through the adapter instead', async () => {
      const user = userEvent.setup();
      const NativeDateTimeFormat = Intl.DateTimeFormat;
      function rejectGregorianZone(locales?: Intl.LocalesArgument, options?: Intl.DateTimeFormatOptions) {
        if (options?.calendar === 'gregory') {
          throw new RangeError('Invalid time zone specified: UTC+7');
        }
        return new NativeDateTimeFormat(locales, options);
      }
      vi.stubGlobal('Intl', Object.assign(Object.create(Intl) as typeof Intl, { DateTimeFormat: rejectGregorianZone }));
      render(<AcceptingParent />);
      const day = screen.getByRole('spinbutton', { name: /^day$/i });
      expect(day).toHaveTextContent('15');
      await user.click(day);
      await user.keyboard('16');
      expect(screen.getByRole('status', { name: 'Saved departure' })).toHaveTextContent('2026-04-16');
    });
  });

  it.each([
    ['Dayjs', AdapterDayjs],
    ['date-fns', AdapterDateFns],
    ['date-fns-jalali', AdapterDateFnsJalali],
  ] as const)('does not silently normalize an impossible saved date through %s', (_name, dateAdapter) => {
    render(<AcceptingParent dateAdapter={dateAdapter} initialDate='2026-04-31' />);
    expect(screen.getByRole('spinbutton', { name: /day/i })).toHaveTextContent('DD');
    expect(screen.getByRole('status', { name: 'Saved departure' })).toHaveTextContent('2026-04-31');
  });

  it.each(['date', 'text'])('honors an explicit %s input without a LocalizationProvider', async (inputType) => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const { container } = render(
      <Form
        schema={schema}
        validator={validator}
        formData={initialValue}
        widgets={widgets}
        uiSchema={{ departure: { 'ui:options': { inputType } } }}
        onChange={onChange}
      />,
    );
    const input = container.querySelector(`input[type="${inputType}"]`)!;
    expect(input).toHaveValue('2026-04-15');
    expect(screen.queryByRole('button', { name: /choose date/i })).not.toBeInTheDocument();
    await user.click(input);
    await user.keyboard('{Control>}a{/Control}');
    await user.paste('2026-04-16');
    expect(onChange.mock.lastCall?.[0].formData.departure).toBe('2026-04-16');
  });

  it('uses the picker for a date widget alias without a schema format', () => {
    render(
      <LocalizationProvider dateAdapter={AdapterDayjs}>
        <Form
          schema={{ type: 'string' }}
          uiSchema={{ 'ui:widget': 'date', 'ui:options': { inputType: '' } }}
          validator={validator}
          widgets={widgets}
          formData='2026-04-15'
        />
      </LocalizationProvider>,
    );
    expect(screen.getByRole('button', { name: /choose date/i })).toBeInTheDocument();
    expect(screen.getByRole('spinbutton', { name: /day/i })).toHaveTextContent('15');
  });

  it('switches between the core input and the picker without conditional hooks', () => {
    const form = (inputType?: string) => (
      <LocalizationProvider dateAdapter={AdapterDayjs}>
        <Form
          schema={schema}
          validator={validator}
          formData={initialValue}
          widgets={widgets}
          uiSchema={{ departure: { 'ui:options': { inputType } } }}
        />
      </LocalizationProvider>
    );
    const { container, rerender } = render(form());
    expect(screen.getByRole('button', { name: /choose date/i })).toBeInTheDocument();
    rerender(form('date'));
    expect(container.querySelector('input[type="date"]')).toHaveValue('2026-04-15');
    expect(screen.queryByRole('button', { name: /choose date/i })).not.toBeInTheDocument();
    rerender(form());
    expect(screen.getByRole('spinbutton', { name: /day/i })).toHaveTextContent('15');
  });

  it('keeps the default date widget usable without a LocalizationProvider', () => {
    const { container } = render(<Form schema={schema} validator={validator} formData={initialValue} />);

    expect(generateWidgets()).not.toHaveProperty('DateWidget');
    expect(container.querySelector('input[type="date"]')).toHaveValue('2026-04-15');
    expect(screen.queryByRole('button', { name: /choose date/i })).not.toBeInTheDocument();
  });
  describe.each([
    ['Dayjs', AdapterDayjs],
    ['date-fns', AdapterDateFns],
  ] as const)('range feedback through %s', (_name, dateAdapter) => {
    pinTimeZone('UTC');

    it.each(['1899-06-15', '2100-06-15'])('preserves an initial out-of-range value: %s', async (value) => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      render(<AcceptingParent dateAdapter={dateAdapter} initialDate={value} onChange={onChange} />);
      expect(screen.getByText(/saved date is outside the supported range/i)).toBeVisible();
      expect(screen.getByRole('status', { name: 'Saved departure' })).toHaveTextContent(value);
      await user.click(screen.getByRole('spinbutton', { name: /^day$/i }));
      await user.keyboard('{ArrowUp}');
      expect(screen.getByRole('spinbutton', { name: /^day$/i })).toHaveTextContent('16');
      expect(screen.getByText(/edit has not been saved/i)).toBeVisible();
      expect(onChange).not.toHaveBeenCalled();
      expect(screen.getByRole('status', { name: 'Saved departure' })).toHaveTextContent(value);
    });

    it('shows the range messages through translateString', async () => {
      const user = userEvent.setup();
      const translations: Partial<Record<TranslatableString, string>> = {
        [TranslatableString.SavedDateOutOfRange]: 'Saved date out of range',
        [TranslatableString.EditedDateOutOfRange]: 'Edit out of range',
      };
      const translateString: FormProps['translateString'] = (stringToTranslate, params) =>
        translations[stringToTranslate] ?? englishStringTranslator(stringToTranslate, params);
      render(<AcceptingParent dateAdapter={dateAdapter} initialDate='2100-06-15' translateString={translateString} />);
      expect(screen.getByText('Saved date out of range')).toBeVisible();
      await user.click(screen.getByRole('spinbutton', { name: /^day$/i }));
      await user.keyboard('{ArrowUp}');
      expect(screen.getByText('Edit out of range')).toBeVisible();
    });

    it.each([
      ['1900-01-02', '{ArrowDown}', '1900-01-01'],
      ['2099-12-30', '{ArrowUp}', '2099-12-31'],
    ])('saves edits at the supported boundary from %s', async (value, key, expected) => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      render(<AcceptingParent dateAdapter={dateAdapter} initialDate={value} onChange={onChange} />);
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
          initialDate='2026-04-15'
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
      expect(screen.getByRole('status', { name: 'Saved departure' })).toHaveTextContent('2026-04-03');
      expect(onChange).toHaveBeenCalledTimes(acceptedEdits);
      expectFeedback(true);
      expect(screen.queryByText(/outside the supported range/i)).not.toBeInTheDocument();

      await user.click(screen.getByRole('spinbutton', { name: /^day$/i }));
      await user.keyboard('20');
      expect(screen.getByRole('status', { name: 'Saved departure' })).toHaveTextContent('2026-04-20');
      expect(onChange.mock.lastCall?.[0].formData.departure).toBe('2026-04-20');
      expectFeedback(hasServerError);
    });

    it('retains the saved value, help and unrelated errors while a range edit is corrected', async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      render(
        <AcceptingParent
          dateAdapter={dateAdapter}
          initialDate='2026-06-15'
          onChange={onChange}
          uiSchema={{ departure: { 'ui:help': 'Travel date help' } }}
          extraErrors={{ departure: { __errors: ['A separate server error'] } }}
        />,
      );
      await user.click(screen.getByRole('spinbutton', { name: /^day$/i }));
      await user.keyboard('{Control>}a{/Control}');
      await user.paste('06/15/2100');
      const message = screen.getByText(/edit has not been saved/i);
      expect(message).toBeVisible();
      expect(onChange).not.toHaveBeenCalled();
      expect(screen.getByRole('status', { name: 'Saved departure' })).toHaveTextContent('2026-06-15');
      expect(screen.getByText('Travel date help')).toBeVisible();
      expect(screen.getByText('A separate server error')).toBeVisible();
      const group = screen.getByRole('group', { name: 'Departure' });
      expect(group).toHaveAttribute('aria-invalid', 'true');
      expect(group.getAttribute('aria-describedby')?.split(' ')).toContain(message.id);
      for (const id of group.getAttribute('aria-describedby')!.split(' ')) {
        expect(document.getElementById(id)).not.toBeNull();
      }
      await user.keyboard('{Control>}a{/Control}');
      await user.paste('06/15/2027');
      expect(screen.queryByText(/outside the supported range/i)).not.toBeInTheDocument();
      expect(screen.getByRole('status', { name: 'Saved departure' })).toHaveTextContent('2027-06-15');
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
        const currentValue = '2026-04-15';
        const transformedValue = '2026-04-17';
        const expectedValue = action === 'refuses' ? currentValue : transformedValue;
        render(
          <AcceptingParent
            dateAdapter={dateAdapter}
            initialDate={currentValue}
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
