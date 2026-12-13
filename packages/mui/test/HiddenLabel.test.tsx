import { createTheme, ThemeProvider } from '@mui/material/styles';
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs';
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import '@mui/x-date-pickers/themeAugmentation';
import { DateTimeWidget, DateWidget } from '@rjsf/mui/date-pickers';
import type { RJSFSchema, UiSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';
import { render } from '@testing-library/react';

import { elementOf } from '../../../testing/elementOf.ts';
import Form from '../src/index.ts';

function filledTheme(hiddenLabel?: boolean) {
  const filled = { defaultProps: { variant: 'filled', hiddenLabel } } as const;
  return createTheme({ components: { MuiTextField: filled, MuiPickersTextField: filled } });
}

function roomAboveValue(schema: RJSFSchema, uiSchema?: UiSchema, theme = filledTheme()) {
  const { container } = render(
    <ThemeProvider theme={theme}>
      <LocalizationProvider dateAdapter={AdapterDayjs}>
        <Form schema={schema} uiSchema={uiSchema} validator={validator} widgets={{ DateWidget, DateTimeWidget }} />
      </LocalizationProvider>
    </ThemeProvider>,
  );
  const control = elementOf(container, '.MuiFilledInput-root > *, .MuiPickersFilledInput-root > *');
  return Number.parseFloat(getComputedStyle(control).paddingTop);
}

// The `filled` variant leaves room above its value for a label unless it is told that none is drawn
describe('a filled control', () => {
  const fields: [string, RJSFSchema][] = [
    ['text input', { type: 'string', title: 'A' }],
    ['select', { type: 'string', title: 'A', enum: ['a', 'b'] }],
    ['date picker', { type: 'string', title: 'A', format: 'date' }],
    ['date-time picker', { type: 'string', title: 'A', format: 'date-time' }],
    ['property key', { type: 'object', additionalProperties: { type: 'string' }, default: { foo: 'bar' } }],
  ];

  test.each(fields)('leaves room for the label of a %s only where it draws one', (_, schema) => {
    expect(roomAboveValue(schema, { 'ui:globalOptions': { label: false } })).toBeLessThan(roomAboveValue(schema));
  });

  test.each(fields)("keeps a theme's own hiddenLabel on a labelled %s", (_, schema) => {
    expect(roomAboveValue(schema, undefined, filledTheme(true))).toBeLessThan(roomAboveValue(schema));
  });

  test.each(fields.slice(0, 2))('leaves room for a label ui:options.mui gives a %s', (_, schema) => {
    expect(roomAboveValue(schema, { 'ui:options': { label: false, mui: { label: 'Mine' } } })).toBe(
      roomAboveValue(schema),
    );
  });

  test.each(fields.slice(0, 4))('leaves room on a %s whose ui:options.mui asks for it', (_, schema) => {
    expect(roomAboveValue(schema, { 'ui:options': { label: false, mui: { hiddenLabel: false } } })).toBe(
      roomAboveValue(schema),
    );
  });
});
