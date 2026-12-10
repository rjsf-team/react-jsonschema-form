# MUI date pickers

`@rjsf/mui/date-pickers` exports a `DateWidget` and a `DateTimeWidget` built on the [MUI X date pickers](https://mui.com/x/react-date-pickers/).
They're opt-in: `@rjsf/mui` keeps its native date inputs until you register them.

## Installation

The widgets need `@mui/x-date-pickers` 9.15 or a later 9.x version, and a date library that MUI X has an adapter for, such as `dayjs`:

```bash
npm install @mui/x-date-pickers@^9.15.0 dayjs
```

`@mui/x-date-pickers` is an optional peer dependency of `@rjsf/mui`, so an app that doesn't import `@rjsf/mui/date-pickers` doesn't need to install it.
If the app already has it installed, it must be 9.15 or a later 9.x version, even when the app only imports `@rjsf/mui`.
See [the installed picker dependency upgrade](../../../migration-guides/v7/mui-requires-x-date-pickers-9-15.md).

## Usage

Wrap the form in MUI X's `LocalizationProvider` and pass the widgets through the `widgets` prop.
The app chooses an adapter supported by [MUI X's field components](https://mui.com/x/react-date-pickers/calendar-systems/) and the locale once, for the whole form:

```tsx
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs';
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import Form from '@rjsf/mui';
import { DateTimeWidget, DateWidget } from '@rjsf/mui/date-pickers';
import type { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  type: 'object',
  properties: {
    departure: { type: 'string', format: 'date', title: 'Departure' },
    arrival: { type: 'string', format: 'date-time', title: 'Arrival' },
  },
};

const widgets = { DateWidget, DateTimeWidget };

export default function App() {
  return (
    <LocalizationProvider dateAdapter={AdapterDayjs}>
      <Form schema={schema} validator={validator} widgets={widgets} />
    </LocalizationProvider>
  );
}
```

Fields with `format: 'date'` render `DateWidget` and fields with `format: 'date-time'` render `DateTimeWidget`, as with the default widgets.

## Stored values

`DateWidget` stores a Gregorian `YYYY-MM-DD` string and `DateTimeWidget` stores a UTC ISO string, including when the adapter displays a different calendar.
While a typed date is incomplete or invalid, the form keeps the field's last saved value.
Clearing a saved value, with the picker's clear button or by deleting every section, proposes its `ui:emptyValue`, `undefined` by default.
The display follows the value the Form accepts, including when `transformChange` rejects or rewrites the clear.
Cancel or Backspace on an already empty field leaves its saved `undefined`, `null` or empty string unchanged.
Backspace or Delete on an untouched blank display also preserves an unparseable saved value; deleting a visible partial draft clears it.
Native `FormData` submissions read the saved value under the field's generated HTML name, or its `id` when no name is generated.

## MUI presentation options

The widgets read `ui:options.mui` and `ui:globalOptions.mui` for the picker's text field, including `variant`, `size`, `sx`, `helperText` and nested `slotProps`.
These slots follow MUI X's `PickersTextField` structure; the Form keeps ownership of values, disabled state, IDs, editing handlers and accessibility links.
Range feedback takes precedence over a custom `helperText` while a date is out of range.

## Supported range

The pickers accept dates from 1900-01-01 to 2099-12-31, MUI X's default range.
A saved value outside that range stays unchanged, and the field shows a message saying so.
An edit outside the range isn't saved, and the field shows a message until the date is back in range.
The messages are `TranslatableString.SavedDateOutOfRange` and `TranslatableString.EditedDateOutOfRange`, which [`translateString`](../../form-props.md#translatestring) can change.

## Time zone

`DateTimeWidget` shows a date-time in the date library's default time zone, which is the browser's local time unless the app configures another, and stores it in UTC.

## Native inputs

A field whose `ui:options` sets `inputType` keeps the core widget's native input, as does a `DateTimeWidget` field with `format: 'iso-date-time'`.
Those fields don't need a `LocalizationProvider`.
