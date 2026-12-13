import { useState } from 'react';
import { AdapterDateFns } from '@mui/x-date-pickers/AdapterDateFns';
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs';
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import { DateWidget } from '@rjsf/mui/date-pickers';
import type { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';
import { render, screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import type { Locale } from 'date-fns';
import dayjs from 'dayjs';
import timezone from 'dayjs/plugin/timezone.js';
import utc from 'dayjs/plugin/utc.js';

import pinTimeZone from '../../../testing/pinTimeZone.ts';
import Form from '../src/index.ts';

dayjs.extend(utc);
dayjs.extend(timezone);

const schema: RJSFSchema = {
  type: 'object',
  properties: { departure: { type: 'string', format: 'date', title: 'Departure' } },
};
const widgets = { DateWidget };

function AcceptingParent({ dateAdapter }: { dateAdapter: typeof AdapterDayjs | typeof AdapterDateFns }) {
  const [formData, setFormData] = useState({ departure: '2026-04-15' });
  return (
    <LocalizationProvider<string | Locale> dateAdapter={dateAdapter}>
      <Form
        schema={schema}
        validator={validator}
        formData={formData}
        widgets={widgets}
        onChange={(event) => setFormData(event.formData)}
      />
      <output aria-label='Saved departure'>{formData.departure}</output>
    </LocalizationProvider>
  );
}

/** Checks that the `DateWidget` keeps the calendar date with the host in `timeZone`. Call it once per test file: Dayjs's
 * timezone plugin caches the formatter for an unnamed zone, so a second zone in the same file would run in the first.
 *
 * @param timeZone - The IANA zone to pin the host to
 * @param expectedOffset - What `getTimezoneOffset()` returns there on 15 April 2026
 */
export default function describeDatesInHostZone(timeZone: string, expectedOffset: number) {
  describe(`date values in ${timeZone}`, () => {
    pinTimeZone(timeZone);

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

    it.each([
      ['Dayjs', AdapterDayjs],
      ['date-fns', AdapterDateFns],
    ] as const)('preserves the calendar date through %s', async (_name, dateAdapter) => {
      expect(new Date(2026, 3, 15).getTimezoneOffset()).toBe(expectedOffset);
      expect(dayjs('2026-04-15').tz(undefined, true).utcOffset()).toBe(-expectedOffset);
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
}
