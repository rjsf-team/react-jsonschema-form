# Widgets

The uiSchema `ui:widget` property tells the form which UI widget should be used to render a field.

Example:

```tsx
import Form from '@rjsf/core';
import { RJSFSchema, UiSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  type: 'object',
  properties: {
    done: {
      type: 'boolean',
    },
  },
};

const uiSchema: UiSchema = {
  done: {
    'ui:widget': 'radio', // could also be "select"
  },
};

export default function App() {
  return <Form schema={schema} uiSchema={uiSchema} validator={validator} />;
}
```

Here's a list of supported alternative widgets for different JSON Schema data types:

## For `boolean` fields

- `radio`: a radio button group with `true` and `false` as selectable values;
- `select`: a select box with `true` and `false` as options;
- by default, a checkbox is used

:::note

To set the labels for a boolean field, instead of using `true` and `false`, your schema can use `oneOf` with `const` values for both true and false, where you can specify the custom label in the `title` field. You will also need to specify a widget in your `uiSchema`.

:::

See the following example.

schema:

```json
{
  "properties": {
    "booleanWithCustomLabels": {
      "type": "boolean",
      "oneOf": [
        { "const": true, "title": "Custom label for true" },
        { "const": false, "title": "Custom label for false" }
      ]
    }
  }
}
```

uiSchema:

```json
{
  "booleanWithCustomLabels": {
    "ui:widget": "radio" // or "select"
  }
}
```

## For `string` fields

- `textarea`: a `textarea` element is used;
- `password`: an `input[type=password]` element is used;
- `color`: an `input[type=color]` element is used;
- `checkbox`: for a string with a string `const` only, a checkbox that sets the value to the `const` when checked and clears it when unchecked, or writes `ui:emptyValue` where one is set. Any `ui:emptyValue` other than `undefined` fails the `const`, even on an optional field. With `defaultFormStateBehavior.constAsDefaults` left unset, or set to `'always'`, the `const` is filled in as a default, so the box starts checked; set `constAsDefaults: 'never'` to start it unchecked. `CheckboxWidget` named by its key, and a theme's switch such as `@rjsf/daisyui`'s `toggle`, do the same;
- by default, a regular `input[type=text]` element is used.

`@rjsf/mantine` draws `color` with Mantine's `ColorInput`, and `ui:options.colorFormat` sets its format, such as `rgba`.

### String formats

The built-in string field also supports the JSON Schema `format` property, and will render an appropriate widget by default for the following string formats:

- `email`: An `input[type=email]` element is used;
- `uri`: An `input[type=url]` element is used;
- `data-url`: By default, an `input[type=file]` element is used; in case the string is part of an array, multiple files will be handled automatically (see [File widgets](#file-widgets)).
- `date`: By default, an `input[type=date]` element is used;
- `date-time`: By default, an `input[type=datetime-local]` element is used.
- `time`: By default an `input[type=time]` element is used;

![A datetime field showing 11/22/2016, 01:00 AM in the browser's native date and time input, and a date field showing 08/18/2019 in its native date input](./native-date-widgets.png)

`@rjsf/mantine` draws `date` with Mantine's `DateInput`, and `date-time`, `datetime` and `iso-date-time` with its `DateTimePicker`: a button with the `combobox` role that opens a calendar and a time picker, so a screen reader announces the field's label, the value it shows, and whether it is required or invalid. Down Arrow, or Alt+Down Arrow, opens it as Enter and Space do, moving focus onto its selected day, and the time segments are named by the field's label, such as `When, hour`. Both show a Clear button while they hold a value, unless the field is disabled or read-only or `ui:options.clearable` is `false`.

Two alternative widgets draw a date, or a date and time, from `select` elements, so they do not depend on the browser's own date control where a theme's default is a native `input[type=date]` or `input[type=datetime-local]`:

- `alt-datetime`: Six `select` elements are used to select the year, the month, the day, the hour, the minute and the second;
- `alt-date`: Three `select` elements are used to select the year, month and the day.

![The alt-datetime widget as year, month, day, hour, minute and second select boxes followed by Now and Clear buttons, and the alt-date widget as year, month and day select boxes followed by Now and Clear buttons](./alt-date-widgets.png)

You can customize the list of years displayed in the `year` dropdown by providing a `yearsRange` property to `ui:options` in your uiSchema.
The range can be descending by specifying the larger value first.
It's also possible to remove the `Now` and `Clear` buttons with the `hideNowButton` and `hideClearButton` options.

You can also, customize the order in which date input fields are displayed by providing `format` property to `ui:options` in your uiSchema, available values are `YMD`(default), `MDY` and `DMY`.

```tsx
import Form from '@rjsf/core';
import { RJSFSchema, UiSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  type: 'string',
};

const uiSchema: UiSchema = {
  'ui:widget': 'alt-datetime',
  'ui:options': {
    yearsRange: [1980, 2030],
    format: 'MDY',
    hideNowButton: true,
    hideClearButton: true,
  },
};

export default function App() {
  return <Form schema={schema} uiSchema={uiSchema} validator={validator} />;
}
```

You can also specify negative values which will be treated relative to the current year, so if it is 2020 and the range is set as follows.

```
   yearsRange: [-120, -18],
```

Years from 1900-2002 will be shown. You can also specify the dates with the higher date first to display dates in reverse order.

```
   yearsRange: [2030, 1980],
   ...
   yearsRange: [-18, -120],
```

Years from 2030-1980 and 2002-1900, respectively will be shown.

A `yearsRange` mixing a negative and a positive year, or reaching a year before 100 or after 9999, which a date string can't hold, shows the default years instead, as one the widget can't read does: 1900 to two years from now.

## For `number` and `integer` fields

- `updown`: an `input[type=number]` updown selector;
- `range`: an `input[type=range]` slider;
- `radio`: a radio button group with enum values. This can only be used when `enum` values are specified for this input.
- By default, an `input[type=text]` element with a numeric `inputmode` (`decimal` for a `number`, `numeric` for an `integer`) and a `pattern` that only accepts a number is used, so mobile browsers show a numeric keyboard without the keystroke filtering and locale decimal-separator quirks of a native number input.

:::note

The `min`, `max` and `step` input attributes take the values of JSON Schema's `minimum`, `maximum` and `multipleOf` when those are defined, and a `number` with no `multipleOf` rendered as a native number input gets `step="any"` so decimals are accepted. They are dropped only for the text input a `number`/`integer` field now defaults to, where the browser ignores them: there the browser doesn't range- or step-check the value, and `minimum`, `maximum` and `multipleOf` are enforced by rjsf's validation alone. Every other input keeps them, including the native number input of the `updown` widget or `ui:options: { inputType: 'number' }`, the `range` widget's slider, which needs them to work at all, and any other `ui:options.inputType` you set.

The `decimal` and `numeric` virtual keyboards have no minus key on iOS, so a field that needs negative values typed on an iPhone or iPad should use the `updown` widget or `ui:options: { inputType: 'number' }`.

A native number input is exposed to assistive technology as a spin button, and its `min` and `max` are announced as the range. The default text input is exposed as a plain text box, so a range that matters to the user should also be stated in the field's `ui:description` or `ui:help`, or the field should use the `updown` widget or `inputType: 'number'`.

:::

## Hidden widgets

It's possible to use a hidden widget for a field by setting its `ui:widget` uiSchema directive to `hidden`:

```tsx
import Form from '@rjsf/core';
import { RJSFSchema, UiSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  type: 'object',
  properties: {
    foo: { type: 'boolean' },
  },
};

const uiSchema: UiSchema = {
  foo: { 'ui:widget': 'hidden' },
};

export default function App() {
  return <Form schema={schema} uiSchema={uiSchema} validator={validator} />;
}
```

:::note

- Hiding widgets is only supported for `boolean`, `string`, `number` and `integer` schema types;
- A hidden widget takes its value from the `formData` prop.

:::

## File widgets

This library supports a limited form of `input[type=file]` widgets, in the sense that it will propagate file contents to form data state as [data-url](https://developer.mozilla.org/en-US/docs/Web/HTTP/Basics_of_HTTP/Data_URIs)s.

There are two ways to use file widgets.

1. By declaring a `string` json schema type along a `data-url` [format](#string-formats):

```tsx
import Form from '@rjsf/core';
import { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  type: 'string',
  format: 'data-url',
};

export default function App() {
  return <Form schema={schema} validator={validator} />;
}
```

2. By specifying a `ui:widget` field uiSchema directive as `file`:

```ts
import { RJSFSchema, UiSchema } from '@rjsf/utils';

const schema: RJSFSchema = {
  type: 'string',
};

const uiSchema: UiSchema = {
  'ui:widget': 'file',
};
```

### Multiple files

Multiple files selectors are supported by defining an array of strings having `data-url` as a format:

```ts
import { RJSFSchema } from '@rjsf/utils';

const schema: RJSFSchema = {
  type: 'array',
  items: {
    type: 'string',
    format: 'data-url',
  },
};
```

:::note

Storing large dataURIs in form state can slow rendering.

:::

### File widget input ref

The included `FileWidget` exposes a reference to the `<input type="file" />` element node as an `inputRef` component property.

This allows you to programmatically trigger the browser's file selector, which can be used in a custom file widget.

### `accept` option

You can use the accept attribute to specify a filter for what file types the user can upload, as a comma-separated string such as `'.png,.jpg'`. `UiSchema` types it as a string; an array of them is joined with commas too, but only from a uiSchema that isn't typed, such as one loaded as JSON:

```ts
import { RJSFSchema, UiSchema } from '@rjsf/utils';

const schema: RJSFSchema = {
  type: 'string',
  format: 'data-url',
};

const uiSchema: UiSchema = {
  'ui:options': { accept: '.pdf' },
};
```
