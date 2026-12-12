import { createRef, useState } from 'react';
import { AdapterDateFns } from '@mui/x-date-pickers/AdapterDateFns';
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs';
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import type { FormProps, FormRef } from '@rjsf/core';
import { DateWidget, DateTimeWidget } from '@rjsf/mui/date-pickers';
import type { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import type { Locale } from 'date-fns';

import pinTimeZone from '../../../testing/pinTimeZone.ts';
import Form from '../src/index.ts';

interface Data {
  departure?: string;
}
const widgets = { DateWidget, DateTimeWidget };

describe.each(['date', 'date-time'] as const)('mobile date picker interactions: %s', (format) => {
  pinTimeZone('UTC');
  const suffix = format === 'date' ? '' : 'T12:00:30.125Z';
  const initial = `2026-04-15${suffix}`;
  const initialData = { departure: initial };
  const picked = `2026-04-16${suffix}`;
  const resetValue = `2026-04-17${suffix}`;
  const schema: RJSFSchema = {
    type: 'object',
    properties: { departure: { type: 'string', format, title: 'Departure' } },
  };

  beforeEach(() => {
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
  });
  afterEach(() => vi.unstubAllGlobals());

  describe.each([
    ['Dayjs', AdapterDayjs],
    ['date-fns', AdapterDateFns],
  ] as const)('%s', (_name, dateAdapter) => {
    function Parent({
      formRef,
      transformChange,
      onChange,
      onBlur,
      uiSchema,
      scenario,
      session = 0,
      initialData: initialFormData = initialData,
    }: {
      formRef: React.RefObject<FormRef<Data> | null>;
      transformChange?: FormProps<Data>['transformChange'];
      onChange?: FormProps<Data>['onChange'];
      onBlur?: FormProps<Data>['onBlur'];
      uiSchema?: FormProps<Data>['uiSchema'];
      scenario?: 'transform-view' | 'reset-in-change';
      session?: number;
      initialData?: Data;
    }) {
      const [formData, setFormData] = useState<Data>(initialFormData);
      return (
        <LocalizationProvider<string | Locale> dateAdapter={dateAdapter}>
          <Form<Data>
            key={session}
            ref={formRef}
            schema={schema}
            validator={validator}
            formData={formData}
            widgets={widgets}
            uiSchema={uiSchema}
            transformChange={
              scenario === 'transform-view'
                ? (next) => (next?.departure === picked ? { departure: resetValue } : next)
                : transformChange
            }
            onBlur={onBlur}
            onChange={(event, id) => {
              setFormData(event.formData);
              onChange?.(event, id);
              if (scenario === 'reset-in-change' && event.formData.departure === picked) {
                formRef.current!.reset({ departure: resetValue });
              }
            }}
          />
          <button type='button'>Outside field</button>
        </LocalizationProvider>
      );
    }

    async function openPicker(user: ReturnType<typeof userEvent.setup>) {
      await user.click(screen.getByRole('button', { name: /choose date/i }));
      const dialog = screen.getByRole('dialog');
      expect(dialog).toHaveClass('MuiDialog-paper');
      return dialog;
    }

    describe.each([
      [undefined, ''],
      [undefined, null],
      ['', undefined],
    ] as const)('saved empty value %s with emptyValue %s', (initialValue, emptyValue) => {
      it.each(['Cancel', 'Backspace'])('does not publish an untouched empty field on %s', async (action) => {
        const user = userEvent.setup();
        const formRef = createRef<FormRef<Data>>();
        const onChange = vi.fn();
        render(
          <Parent
            formRef={formRef}
            initialData={{ departure: initialValue }}
            uiSchema={{ departure: { 'ui:emptyValue': emptyValue } }}
            onChange={onChange}
          />,
        );
        const before = formRef.current!.getFormData();
        if (action === 'Cancel') {
          const dialog = await openPicker(user);
          await user.click(within(dialog).getByRole('button', { name: /cancel/i }));
          await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
        } else {
          const day = screen.getByRole('spinbutton', { name: /^day$/i });
          await user.click(day);
          expect(day).toHaveFocus();
          await user.keyboard('{Backspace}');
          expect(day).toHaveTextContent('DD');
        }
        expect(formRef.current!.getFormData()).toEqual(before);
        expect(onChange).not.toHaveBeenCalled();
      });
    });

    it.each(['1899-04-15', '2100-04-15'])('restores an out-of-range saved value %s on Cancel', async (date) => {
      const user = userEvent.setup();
      const formRef = createRef<FormRef<Data>>();
      const onChange = vi.fn<NonNullable<FormProps<Data>['onChange']>>();
      const savedValue = `${date}${suffix}`;
      render(<Parent formRef={formRef} initialData={{ departure: savedValue }} onChange={onChange} />);
      const dialog = await openPicker(user);
      await user.click(within(dialog).getByRole('button', { name: /switch to year view/i }));
      await user.click(within(dialog).getByRole('radio', { name: '2026' }));
      await user.click(within(dialog).getByRole('gridcell', { name: '16' }));
      const selectedValue = formRef.current!.getFormData().departure;
      expect(selectedValue).not.toBe(savedValue);
      expect(selectedValue).toMatch(/^\d{4}-\d{2}-16/);
      const proposedValues = onChange.mock.calls.map(([event]) => event.formData.departure);
      await user.click(within(dialog).getByRole('button', { name: /cancel/i }));
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      expect(formRef.current!.getFormData()).toEqual({ departure: savedValue });
      expect(screen.getByRole('spinbutton', { name: /^year$/i })).toHaveTextContent(date.slice(0, 4));
      expect(onChange.mock.calls.map(([event]) => event.formData.departure)).toEqual([...proposedValues, savedValue]);
    });

    it('restores the saved value after a partial deletion and mobile cancellation', async () => {
      const user = userEvent.setup();
      const formRef = createRef<FormRef<Data>>();
      const onChange = vi.fn<NonNullable<FormProps<Data>['onChange']>>();
      render(<Parent formRef={formRef} onChange={onChange} />);
      await user.click(screen.getByRole('spinbutton', { name: /^day$/i }));
      await user.keyboard('{Delete}');
      expect(formRef.current!.getFormData()).toEqual({ departure: initial });
      const dialog = await openPicker(user);
      await user.click(within(dialog).getByRole('gridcell', { name: '16' }));
      const selectedValue = formRef.current!.getFormData().departure;
      expect(selectedValue).toMatch(/^\d{4}-\d{2}-16/);
      expect(selectedValue).not.toBe(initial);
      await user.click(within(dialog).getByRole('button', { name: /cancel/i }));
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      expect(formRef.current!.getFormData()).toEqual({ departure: initial });
      expect(screen.getByRole('spinbutton', { name: /^day$/i })).toHaveTextContent('15');
      expect(onChange.mock.calls.map(([event]) => event.formData.departure)).toEqual([selectedValue, initial]);
    });

    it.each(['closed', 'open', 'partial'] as const)('protects a separate reset while %s', async (when) => {
      const user = userEvent.setup();
      const formRef = createRef<FormRef<Data>>();
      const onChange = vi.fn();
      render(<Parent formRef={formRef} onChange={onChange} />);
      if (when === 'partial') {
        await user.click(screen.getByRole('spinbutton', { name: /^day$/i }));
        await user.keyboard('{Delete}');
      }
      if (when !== 'closed') {
        const dialog = await openPicker(user);
        if (when === 'open') {
          await user.click(within(dialog).getByRole('gridcell', { name: '16' }));
        }
      }
      act(() => formRef.current!.reset({ departure: resetValue }));
      onChange.mockClear();
      if (when === 'closed') {
        await openPicker(user);
      }
      await user.click(screen.getByRole('button', { name: /cancel/i }));
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      expect(formRef.current!.getFormData()).toEqual({ departure: resetValue });
      expect(screen.getByRole('spinbutton', { name: /^day$/i })).toHaveTextContent('17');
      expect(onChange).not.toHaveBeenCalled();
    });

    it('does not resubmit a refused field edit on mobile Cancel', async () => {
      const user = userEvent.setup();
      const formRef = createRef<FormRef<Data>>();
      let proposals = 0;
      const transformChange = vi.fn<NonNullable<FormProps<Data>['transformChange']>>((next, previous) => {
        proposals += 1;
        return proposals === 1 ? previous : next;
      });
      render(<Parent formRef={formRef} transformChange={transformChange} />);
      await user.click(screen.getByRole('spinbutton', { name: /^day$/i }));
      await user.keyboard('7');
      expect(formRef.current!.getFormData()).toEqual({ departure: initial });
      const count = transformChange.mock.calls.length;
      await openPicker(user);
      await user.click(screen.getByRole('button', { name: /cancel/i }));
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      expect(formRef.current!.getFormData()).toEqual({ departure: initial });
      expect(transformChange).toHaveBeenCalledTimes(count);
    });

    // A reset inside `onChange` looks the same as a transform of an unaccepted view selection,
    // so Cancel follows MUI's native baseline
    it.each(['transform-view', 'reset-in-change'] as const)(
      'limits native rollback to the local %s conflict',
      async (scenario) => {
        const user = userEvent.setup();
        const formRef = createRef<FormRef<Data>>();
        const onChange = vi.fn<NonNullable<FormProps<Data>['onChange']>>();
        render(<Parent formRef={formRef} onChange={onChange} scenario={scenario} />);
        const dialog = await openPicker(user);
        await user.click(within(dialog).getByRole('gridcell', { name: '16' }));
        expect(formRef.current!.getFormData()).toEqual({ departure: resetValue });
        onChange.mockClear();
        await user.click(within(dialog).getByRole('button', { name: /cancel/i }));
        await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
        expect(formRef.current!.getFormData()).toEqual({ departure: initial });
        expect(onChange.mock.calls.map(([event]) => event.formData.departure)).toEqual([initial]);
      },
    );

    it('keeps the dialog inside the field focus boundary', async () => {
      const user = userEvent.setup();
      const formRef = createRef<FormRef<Data>>();
      const onBlur = vi.fn();
      render(<Parent formRef={formRef} onBlur={onBlur} />);
      await user.click(screen.getByRole('spinbutton', { name: /^day$/i }));
      const dialog = await openPicker(user);
      await user.click(within(dialog).getByRole('gridcell', { name: '16' }));
      expect(onBlur).not.toHaveBeenCalled();
      await user.click(within(dialog).getByRole('button', { name: /cancel/i }));
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      expect(onBlur).not.toHaveBeenCalled();
      await user.click(screen.getByRole('button', { name: 'Outside field' }));
      await waitFor(() => expect(onBlur).toHaveBeenCalledExactlyOnceWith('root_departure', initial));
    });

    it.each(['accept', 'dismiss'] as const)('keeps a valid view value on %s', async (action) => {
      const user = userEvent.setup();
      const formRef = createRef<FormRef<Data>>();
      const onChange = vi.fn<NonNullable<FormProps<Data>['onChange']>>();
      render(<Parent formRef={formRef} onChange={onChange} />);
      const dialog = await openPicker(user);
      await user.click(within(dialog).getByRole('gridcell', { name: '16' }));
      if (action === 'dismiss') {
        await user.keyboard('{Escape}');
      } else {
        for (let step = 0; step < 3; step++) {
          const next = within(dialog).queryByRole('button', { name: /^next$/i });
          if (!next) {
            break;
          }
          // Each view must open before its next button can be used
          // eslint-disable-next-line no-await-in-loop
          await user.click(next);
        }
        await user.click(within(dialog).getByRole('button', { name: /^ok$/i }));
      }
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      expect(formRef.current!.getFormData()).toEqual({ departure: picked });
      expect(onChange.mock.calls.map(([event]) => event.formData.departure)).toEqual([picked]);
    });

    it('rebuilds a partial draft when the application replaces the Form key', async () => {
      const user = userEvent.setup();
      const formRef = createRef<FormRef<Data>>();
      const view = render(<Parent formRef={formRef} session={0} />);
      await user.click(screen.getByRole('spinbutton', { name: /^day$/i }));
      await user.keyboard('{Delete}');
      act(() => formRef.current!.reset({ departure: initial }));
      expect(formRef.current!.getFormData()).toEqual({ departure: initial });
      expect(screen.getByRole('spinbutton', { name: /^day$/i })).toHaveTextContent('DD');
      view.rerender(<Parent formRef={formRef} session={1} />);
      expect(screen.getByRole('spinbutton', { name: /^day$/i })).toHaveTextContent('15');
    });

    it.each(['before', 'queued', 'inside'] as const)('preserves a reset %s the blur callback', async (when) => {
      const user = userEvent.setup();
      const formRef = createRef<FormRef<Data>>();
      const onBlur = vi.fn(() => {
        if (when === 'inside') {
          formRef.current!.reset({ departure: resetValue });
        }
      });
      render(<Parent formRef={formRef} onBlur={onBlur} />);
      await user.click(screen.getByRole('spinbutton', { name: /^day$/i }));
      const outside = screen.getByRole('button', { name: 'Outside field' });
      if (when === 'before') {
        act(() => formRef.current!.reset({ departure: resetValue }));
      }
      if (when === 'queued') {
        act(() => {
          outside.focus();
          formRef.current!.reset({ departure: resetValue });
        });
      } else {
        await user.click(outside);
      }
      await waitFor(() =>
        expect(onBlur).toHaveBeenCalledExactlyOnceWith('root_departure', when === 'inside' ? initial : resetValue),
      );
      expect(formRef.current!.getFormData()).toEqual({ departure: resetValue });
    });

    it('keeps an empty value empty after opening and cancellation', async () => {
      const user = userEvent.setup();
      const formRef = createRef<FormRef<Data>>();
      const onChange = vi.fn();
      render(<Parent formRef={formRef} initialData={{}} onChange={onChange} />);
      const dialog = await openPicker(user);
      await user.click(within(dialog).getByRole('button', { name: /cancel/i }));
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      expect(formRef.current!.getFormData()).toEqual({});
      expect(onChange).not.toHaveBeenCalled();
      expect(screen.getByRole('spinbutton', { name: /^day$/i })).toHaveTextContent('DD');
    });

    it('keeps an independent reset to empty after a view selection and Cancel', async () => {
      const user = userEvent.setup();
      const formRef = createRef<FormRef<Data>>();
      const onChange = vi.fn();
      render(<Parent formRef={formRef} onChange={onChange} />);
      const dialog = await openPicker(user);
      await user.click(within(dialog).getByRole('gridcell', { name: '16' }));
      act(() => formRef.current!.reset({}));
      onChange.mockClear();
      await user.click(within(dialog).getByRole('button', { name: /cancel/i }));
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      expect(formRef.current!.getFormData()).toEqual({});
      expect(onChange).not.toHaveBeenCalled();
      expect(screen.getByRole('spinbutton', { name: /^day$/i })).toHaveTextContent('DD');
    });
  });
});

describe.each([
  ['Dayjs', AdapterDayjs],
  ['date-fns', AdapterDateFns],
] as const)('desktop date picker interactions: %s', (_name, dateAdapter) => {
  pinTimeZone('UTC');
  const initial = '2026-04-15T12:00:30.125Z';
  const resetValue = '2026-04-17T12:00:30.125Z';
  const schema: RJSFSchema = { type: 'object', properties: { departure: { type: 'string', format: 'date-time' } } };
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

  it('reports the saved date on blur when the application disables the field after selection', async () => {
    const user = userEvent.setup();
    const formRef = createRef<FormRef<Data>>();
    const onChange = vi.fn();
    const onBlur = vi.fn();
    const dateSchema: RJSFSchema = {
      type: 'object',
      properties: { departure: { type: 'string', format: 'date' } },
    };
    function Parent() {
      const [formData, setFormData] = useState<Data>({ departure: '2026-04-15' });
      const [disabled, setDisabled] = useState(false);
      return (
        <LocalizationProvider<string | Locale> dateAdapter={dateAdapter}>
          <Form<Data>
            ref={formRef}
            schema={dateSchema}
            validator={validator}
            widgets={widgets}
            formData={formData}
            uiSchema={{ departure: { 'ui:disabled': disabled } }}
            onChange={(event) => {
              setFormData(event.formData);
              setDisabled(true);
              onChange(event.formData.departure);
            }}
            onBlur={(id, value) => {
              onBlur(id, value, formRef.current!.getFormData().departure);
            }}
          />
        </LocalizationProvider>
      );
    }
    render(<Parent />);
    await user.click(screen.getByRole('spinbutton', { name: /^day$/i }));
    await user.click(screen.getByRole('button', { name: /choose date/i }));
    await user.click(within(screen.getByRole('dialog')).getByRole('gridcell', { name: /^16$/ }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(onBlur).toHaveBeenCalledExactlyOnceWith('root_departure', '2026-04-16', '2026-04-16'));
    expect(formRef.current!.getFormData()).toEqual({ departure: '2026-04-16' });
    expect(onChange).toHaveBeenCalledExactlyOnceWith('2026-04-16');
    expect(screen.getByRole('button', { name: /choose date/i })).toBeDisabled();
  });

  it.each(['reset', 'parent', 'field-then-reset'] as const)('does not undo a closed %s on Cancel', async (source) => {
    const user = userEvent.setup();
    const formRef = createRef<FormRef<Data>>();
    const onChange = vi.fn();
    function Parent({ value }: { value?: string }) {
      const [formData, setFormData] = useState<Data>({ departure: initial });
      return (
        <LocalizationProvider<string | Locale> dateAdapter={dateAdapter}>
          <Form<Data>
            ref={formRef}
            schema={schema}
            validator={validator}
            widgets={widgets}
            formData={value === undefined ? formData : { departure: value }}
            onChange={(event, id) => {
              setFormData(event.formData);
              onChange(event, id);
            }}
          />
        </LocalizationProvider>
      );
    }
    const rendered = render(<Parent />);
    if (source === 'field-then-reset') {
      await user.click(screen.getByRole('spinbutton', { name: /^day$/i }));
      await user.keyboard('20');
    }
    if (source === 'parent') {
      rendered.rerender(<Parent value={resetValue} />);
    } else {
      act(() => formRef.current!.reset({ departure: resetValue }));
    }
    onChange.mockClear();
    await user.click(screen.getByRole('button', { name: /choose date/i }));
    await user.click(screen.getByRole('button', { name: /cancel/i }));
    expect(formRef.current!.getFormData()).toEqual({ departure: resetValue });
    expect(screen.getByRole('spinbutton', { name: /^day$/i })).toHaveTextContent('17');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('follows the actual Form through delayed parent echoes and a later record value', async () => {
    const user = userEvent.setup();
    const formRef = createRef<FormRef<Data>>();
    const onChange = vi.fn();
    let publishParent: (value: Data) => void = () => {};
    function DelayedParent() {
      const [formData, setFormData] = useState<Data>({ departure: initial });
      publishParent = setFormData;
      return (
        <LocalizationProvider<string | Locale> dateAdapter={dateAdapter}>
          <Form<Data>
            ref={formRef}
            schema={schema}
            validator={validator}
            widgets={widgets}
            formData={formData}
            onChange={onChange}
          />
        </LocalizationProvider>
      );
    }
    render(<DelayedParent />);
    const day = screen.getByRole('spinbutton', { name: /^day$/i });
    const first = initial.replace('-15T', '-20T');
    const second = initial.replace('-15T', '-25T');
    await user.click(day);
    await user.keyboard('20');
    expect(formRef.current!.getFormData()).toEqual({ departure: first });
    expect(day).toHaveTextContent('20');
    await user.click(day);
    await user.keyboard('25');
    expect(formRef.current!.getFormData()).toEqual({ departure: second });
    act(() => publishParent({ departure: first }));
    expect(formRef.current!.getFormData()).toEqual({ departure: second });
    expect(day).toHaveTextContent('25');
    act(() => publishParent({ departure: second }));
    expect(day).toHaveTextContent('25');
    // Once the current value is acknowledged, an older value can become a new record
    act(() => publishParent({ departure: first }));
    expect(formRef.current!.getFormData()).toEqual({ departure: first });
    expect(day).toHaveTextContent('20');
    onChange.mockClear();
    await user.click(screen.getByRole('button', { name: /choose date/i }));
    await user.click(screen.getByRole('button', { name: /cancel/i }));
    expect(formRef.current!.getFormData()).toEqual({ departure: first });
    expect(day).toHaveTextContent('20');
    expect(onChange).not.toHaveBeenCalled();
  });
});
