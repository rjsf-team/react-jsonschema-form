import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs';
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import type { FormProps } from '@rjsf/core';
import { DateTimeWidget, DateWidget } from '@rjsf/mui/date-pickers';
import { presentationContractTests } from '@rjsf/snapshot-tests';
import validator from '@rjsf/validator-ajv8';
import { render, screen } from '@testing-library/react';

import Form from '../src/index.ts';

const widgets = { DateTimeWidget, DateWidget };

function PickerForm(props: FormProps) {
  return (
    <LocalizationProvider dateAdapter={AdapterDayjs}>
      <Form {...props} widgets={{ ...props.widgets, ...widgets }} />
    </LocalizationProvider>
  );
}

it.each(['date', 'date-time'])('registers the opt-in %s picker in the presentation contract', (format) => {
  render(<PickerForm schema={{ type: 'string', format }} validator={validator} />);
  expect(screen.getByRole('button', { name: /choose date/i })).toBeInTheDocument();
});

presentationContractTests(PickerForm, widgets);
