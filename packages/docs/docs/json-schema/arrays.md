# Arrays

Arrays are defined with a type equal to `array`, and array items' schemas are specified in the `items` keyword.

## Arrays of a single field

Arrays of a single field type can be specified as follows:

```tsx
import Form from '@rjsf/core';
import { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  type: 'array',
  items: {
    type: 'string',
  },
};

export default function App() {
  return <Form schema={schema} validator={validator} />;
}
```

An `items` that is `false`, a `$ref` to `false`, `not: {}` or `not: true`, or has an `allOf` entry that is `false`, or that a branch or an `allOf` entry of the array sets to `false`, offers no Add button, since no row it added could be valid. An `items` whose every `anyOf`/`oneOf` option allows no value still offers one. An item the data already holds keeps its row, its control and its value, with its error and a Remove button.

## Arrays of objects

Arrays of objects can be specified as follows:

```tsx
import Form from '@rjsf/core';
import { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  type: 'array',
  items: {
    type: 'object',
    properties: {
      name: {
        type: 'string',
      },
    },
  },
};

export default function App() {
  return <Form schema={schema} validator={validator} />;
}
```

## uiSchema for array items

To specify a uiSchema that applies to array items, specify the uiSchema value within the `items` property:

```tsx
import Form from '@rjsf/core';
import { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  type: 'array',
  items: {
    type: 'string',
  },
};

const uiSchema = {
  items: {
    'ui:widget': 'textarea',
  },
};

export default function App() {
  return <Form schema={schema} uiSchema={uiSchema} validator={validator} />;
}
```

:::note

The `items` property in `uiSchema` can also accept a function for dynamic UI schema generation based on array item data. See [Dynamic UI Schema Examples](../api-reference/dynamic-ui-schema-examples.md) for advanced use cases.

:::

### Disabling specific items

The `items` function can disable an item, or make it read-only, from the item's data.
Its move, copy and remove buttons are disabled with it:

```tsx
import { UiSchema } from '@rjsf/utils';

const uiSchema: UiSchema = {
  items: (item: { locked?: boolean } | undefined) => (item?.locked ? { 'ui:disabled': true } : {}),
};
```

Base the condition on the item's data, which moves with the item, not on its index.
The other items keep their buttons, so moving one of them past a locked index, or removing one before it, puts another item at that index and the locked one somewhere else, where it can be changed or removed.

## The `additionalItems` keyword

The `additionalItems` keyword allows the user to add additional items of a given schema. For example:

```tsx
import Form from '@rjsf/core';
import { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  type: 'array',
  items: {
    type: 'string',
  },
  additionalItems: {
    type: 'boolean',
  },
};

export default function App() {
  return <Form schema={schema} validator={validator} />;
}
```

## Tuples with `prefixItems`

JSON Schema 2020-12 writes a tuple with `prefixItems`, one schema per position, and the items past it with `items`, which takes the place `additionalItems` has beside a tuple `items`.
The form renders a field for each position, which can't be moved or removed, and offers Add for rows past the positions only where `items` is a schema that allows a value: a `$ref` to `false`, `not: {}`, `not: true` or an `allOf` entry that is `false` offers no Add, as `false` doesn't. An `items` that is a `$ref` resolving to no schema throws on render, as it does for a list. A `false` position allows no item, so the fields stop before it and no Add shows; an item the data already holds there still renders, with its error and a Remove button, so it can be removed, and `omitExtraData` keeps it until then.
The uiSchema mirrors the schema: `uiSchema.prefixItems` holds one entry per position, and `uiSchema.items` applies to the rows past them.

```tsx
import Form from '@rjsf/core';
import { RJSFSchema, UiSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8/2020';

const schema: RJSFSchema = {
  type: 'array',
  prefixItems: [{ type: 'string', title: 'Name' }, { type: 'number', title: 'Age' }],
  items: { type: 'boolean', title: 'Flag' },
};

const uiSchema: UiSchema = {
  prefixItems: [{ 'ui:widget': 'textarea' }],
  items: { 'ui:widget': 'radio' },
};

export default function App() {
  return <Form schema={schema} uiSchema={uiSchema} validator={validator} />;
}
```

The default `@rjsf/validator-ajv8` validator is draft-07 and ignores `prefixItems`, so it checks each item against `items` alone. Import the validator from `@rjsf/validator-ajv8/2020`, as above, to check each position against its own schema; see [JSON Schema versions](./versions.md).

## The `unevaluatedItems` keyword

A tuple that says nothing about the items past it, with no `items` beside its `prefixItems` or no `additionalItems` beside its tuple `items`, leaves those items unevaluated, so an `unevaluatedItems` beside it is what describes them.
The form reads it there as it reads the keyword it stands in for: a schema renders the items past the tuple, shows the add button, fills a new row with its defaults and keeps those items under `omitExtraData`, and `false`, or a schema that is a `$ref` to `false`, `not: {}` or `not: true` or has an `allOf` entry that is `false`, allows none, so no add button shows. An item the data already holds there still renders, with its error and a Remove button, and `omitExtraData` keeps it, so the form blocks the submit until the user removes it.
Their uiSchema is the one of the items past the tuple: `uiSchema.items` beside `prefixItems`, and `uiSchema.additionalItems` beside a tuple `items`.

```tsx
import Form from '@rjsf/core';
import { RJSFSchema, UiSchema } from '@rjsf/utils';
import { customizeValidator } from '@rjsf/validator-ajv8';
import Ajv2020 from 'ajv/dist/2020';

const schema: RJSFSchema = {
  type: 'array',
  prefixItems: [{ type: 'string', title: 'Name' }],
  unevaluatedItems: { type: 'number', title: 'Score' },
};

const uiSchema: UiSchema = {
  items: { 'ui:widget': 'updown' },
};

const validator = customizeValidator({ AjvClass: Ajv2020 });

export default function App() {
  return <Form schema={schema} uiSchema={uiSchema} validator={validator} />;
}
```

An `items` beside `prefixItems`, or an `additionalItems` beside a tuple `items`, evaluates the items past the tuple itself, `true` included, so the form reads that keyword and the `unevaluatedItems` says nothing.

The form reads the keywords the array holds once its `allOf` and a `$ref` beside its keywords are merged in, so a tuple one of those declares counts as the array's own.
It does not follow the keyword any further than that:

- An `unevaluatedItems` that an `allOf` entry or an `anyOf`/`oneOf` option declares is read as the array's own, where a validator applies it to the items that subschema alone leaves unevaluated. Where several `allOf` entries declare one, an item past the tuple renders with what all of them declare, so a later entry's `false` allows no such item and leaves no add button.
- A tuple `items` whose `anyOf`/`oneOf` option declares a single `items` schema still renders the items past the tuple with the `unevaluatedItems`, where a validator checks them against the option's `items`.
- An item a `contains` matches still renders with the `unevaluatedItems`, where a 2020-12 validator counts it as evaluated.
- An array that declares no tuple and no `items` still renders as one missing its items definition, whatever its `unevaluatedItems` says. Write that schema as `items`.

The default `@rjsf/validator-ajv8` validator is draft-07 and ignores `unevaluatedItems`. Pass the 2019-09 or 2020-12 Ajv class, as [`AjvClass`](../usage/validation.md#ajvclass) describes, to have those items checked.

## Array item uiSchema options

The `orderable`, `addable`, `copyable` and `removable` options can be set globally if they are contained within the `ui:globalOptions` block, and `itemLabel` is set per array only.
They can also be overridden on a per-field basis inside a `ui:options` block as shown below.

### `orderable` option

Array items are orderable by default, and react-jsonschema-form renders move up/down buttons alongside them. The uiSchema `orderable` options allows you to disable ordering:

```tsx
import Form from '@rjsf/core';
import { RJSFSchema, UiSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  type: 'array',
  items: {
    type: 'string',
  },
};

const uiSchema: UiSchema = {
  'ui:options': {
    orderable: false,
  },
};

export default function App() {
  return <Form schema={schema} uiSchema={uiSchema} validator={validator} />;
}
```

### `addable` option

If either `items` or `additionalItems` contains a schema object, an add button for new items is shown by default (beside `prefixItems`, only `items` counts). An [`unevaluatedItems`](#the-unevaluateditems-keyword) holding a schema object shows it too where it describes the items past a tuple. You can turn this off with the `addable` option in `uiSchema`:

```tsx
import Form from '@rjsf/core';
import { RJSFSchema, UiSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  type: 'array',
  items: {
    type: 'string',
  },
};

const uiSchema: UiSchema = {
  'ui:options': {
    addable: false,
  },
};

export default function App() {
  return <Form schema={schema} uiSchema={uiSchema} validator={validator} />;
}
```

### `copyable` option

A copy button is **NOT** shown by default for an item if `items` contains a schema object, or the item is an `additionalItems` instance.
You can turn this **ON** with the `copyable` option in `uiSchema`. In an array with fixed `items`, it shows only from the last fixed item on, since a copy goes below its item and would push the fixed items after it into positions of another schema:

```tsx
import Form from '@rjsf/core';
import { RJSFSchema, UiSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  type: 'array',
  items: {
    type: 'string',
  },
};

const uiSchema: UiSchema = {
  'ui:options': {
    copyable: true,
  },
};

export default function App() {
  return <Form schema={schema} uiSchema={uiSchema} validator={validator} />;
}
```

### `removable` option

A remove button is shown by default for an item if `items` contains a schema object, or the item is an `additionalItems` instance. You can turn this off with the `removable` option in `uiSchema`:

```tsx
import Form from '@rjsf/core';
import { RJSFSchema, UiSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  type: 'array',
  items: {
    type: 'string',
  },
};

const uiSchema: UiSchema = {
  'ui:options': {
    removable: false,
  },
};

export default function App() {
  return <Form schema={schema} uiSchema={uiSchema} validator={validator} />;
}
```

### Collapsing array items

Set `showCollapseButton` in the array's `ui:options` to let users open and close each item's fields independently. Closing an item keeps its values in the form data. For example, a list of delivery addresses can show just the address names until someone opens an address to edit it.

```tsx
import Form from '@rjsf/core';
import { RJSFSchema, UiSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  type: 'object',
  properties: {
    addresses: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string', title: 'Name' },
          street: { type: 'string', title: 'Street' },
        },
      },
    },
  },
};

const uiSchema: UiSchema = {
  addresses: {
    'ui:options': {
      showCollapseButton: true,
      autoCollapse: true,
      itemLabel: 'name',
    },
  },
};

export default function App() {
  return (
    <Form
      schema={schema}
      uiSchema={uiSchema}
      initialFormData={{ addresses: [{ name: 'Home' }, { name: 'Office' }] }}
      validator={validator}
    />
  );
}
```

With this configuration, an address whose `name` is `'Home'` appears as **Home**. Without an [`itemLabel`](#itemlabel-option), the control uses the translated item label and its position, for example **Item (1)**. Set `autoCollapse` to `true` to start both existing and newly added items closed. An item that already has errors to show starts open. Leave `autoCollapse` off if a widget inside the item should receive autofocus on initial render. Both options default to `false`.

An item also opens when it first receives a validation error, unless the item hides its errors with `ui:hideError`. It stays closed then even when a child field shows its own errors with `ui:hideError: false`. Hiding errors on a child field alone still lets the item open. With `liveValidate="onChange"`, typing in one item can open another item that has an error. Calling `form.checkValidity()` fires an `invalid` event on each invalid control and can open its item before submit.

If you use `noHtml5Validate`, an invalid item you close after submitting can stay closed on the next submit. Set `focusOnFirstError={true}` to reopen the item containing the first error and focus its field.

If a custom collapse template hides its fields with `hidden`, trigger native validation from a user event, such as a button click. Calling `requestSubmit()` from an effect (`useEffect` or `useLayoutEffect`) or a ref callback can leave the field hidden when the browser tries to focus it.

Opening and closing a disclosure keeps its widgets mounted. Changing `showCollapseButton` at runtime or switching an item to a hidden widget changes its markup and remounts the affected field. The form keeps its value, but a custom widget's local state can reset.

To style the default disclosure, target `.rjsf-array-item-details` and its direct `summary` child. To replace it, provide an [`ArrayFieldItemCollapseTemplate`](../advanced-customization/custom-templates.md#arrayfielditemcollapsetemplate).

With the Bootstrap 3 theme, a Content Security Policy that blocks inline styles hides the expand/collapse arrow. To show it, add `.rjsf-array-item-details > summary { display: list-item; }` to a stylesheet your policy allows.

### `itemLabel` option

An item's buttons are titled `Move up`, `Move down`, `Copy` and `Remove` by default, and screen readers announce those titles as the buttons' names, so every item in the list has buttons with the same names. Set `itemLabel` to the property of each item that names it, and the item's buttons are titled after it instead, such as `Remove report.pdf`:

```tsx
import Form from '@rjsf/core';
import { RJSFSchema, UiSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  type: 'array',
  title: 'Attachments',
  items: {
    type: 'object',
    properties: {
      fileName: { type: 'string' },
    },
  },
};

const uiSchema: UiSchema = {
  'ui:options': {
    itemLabel: 'fileName',
  },
};

export default function App() {
  return (
    <Form
      schema={schema}
      uiSchema={uiSchema}
      initialFormData={[{ fileName: 'report.pdf' }, { fileName: 'invoice.pdf' }]}
      validator={validator}
    />
  );
}
```

A dotted path, such as `'file.name'`, reads a nested property, and `'.'` names each item by its own value, for an array of strings or numbers. Since `.`, `[` and `]` always separate the parts of the path, a property whose own key contains one of them can't name the items, and a path of only separators other than `'.'`, such as `'[]'`, names nothing. An item whose value there isn't a non-empty string or a number keeps the default titles, such as one added to an array whose items have no default for that property.

When more than one item has the same name, as when an item is copied, those items are numbered in the order they were added to the array, such as `Remove report.pdf (1)` and `Remove report.pdf (2)`, so their buttons can still be told apart. When the field first renders, its items are numbered in their order in the data. While the items change through the field's own buttons and inputs, a number stays with its item when items are moved or copied, and a copy takes the next number. The numbers stay consecutive, so removing one of those items renumbers the ones added after it. The order the items were added in isn't kept when the field renders again from scratch, as when a `oneOf` or `dependencies` switch brings it back, or when the array's data is replaced from outside the field, as by a form reset or `setFieldValue()`, so the numbers can change then: the items may be numbered in their order in the new data, or keep the order of the items they replaced. The numbers count only the items with that name, so adding, removing or moving an item with another name doesn't change them, and if a numbered name is already another item's name, the next free number is used. With `showCollapseButton`, the disclosure and toolbar use the same name. Fixed items also count toward shared names, even when they have no toolbar. For example, if a fixed item and an additional item both have the name `a`, the disclosures show `a (1)` and `a (2)`, and the additional item's button says `Remove a (2)`. Otherwise, items are named only when their options give them toolbar buttons. Copy shows only while an item can be added, so it never does when `copyable` isn't set, when `addable` is `false`, when the items allow no value, or when `maxItems` leaves no room for another item. In an array with fixed `items`, the fixed items can't be moved or removed, so a fixed item has a toolbar only if it is the last one and can show Copy, which also needs `additionalItems`.

The titles come from translatable strings: `CopyItemButton`, `MoveDownItemButton`, `MoveUpItemButton` and `RemoveItemButton`, in which `%1` is the item's name, and `ItemNameWithNumber`, in which `%1` is a shared name and `%2` its number. If you translate RJSF's strings with a custom [`translateString`](../api-reference/form-props.md#translatestring), translate these as well. A title it returns empty is left off, so that button keeps its default title, and if it returns `ItemNameWithNumber` empty, shared names aren't numbered.

## Multiple-choice list

The default behavior for array fields is a list of text inputs with add/remove buttons. There are two alternative widgets for picking multiple elements from a list of choices. Typically, this applies when a schema has an `enum` list for the `items` property of an `array` field, and the `uniqueItems` property set to `true`.

Example:

```tsx
import Form from '@rjsf/core';
import { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  type: 'array',
  title: 'A multiple-choice list',
  items: {
    type: 'string',
    enum: ['foo', 'bar', 'fuzz', 'qux'],
  },
  uniqueItems: true,
};

export default function App() {
  return <Form schema={schema} validator={validator} />;
}
```

By default, this will render a multiple select box. If you prefer a list of checkboxes, just set the uiSchema `ui:widget` directive to `checkboxes` for that field:

```tsx
import Form from '@rjsf/core';
import { RJSFSchema, UiSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  type: 'array',
  title: 'A multiple-choice list',
  items: {
    type: 'string',
    enum: ['foo', 'bar', 'fuzz', 'qux'],
  },
  uniqueItems: true,
};

const uiSchema: UiSchema = {
  'ui:widget': 'checkboxes',
};

export default function App() {
  return <Form schema={schema} uiSchema={uiSchema} validator={validator} />;
}
```

## Custom widgets

In addition to [ArrayFieldTemplate](../advanced-customization/custom-templates.md#arrayfieldtemplate) you use your own widget by providing it to the uiSchema with the property of `ui:widget`.

Example:

```tsx
import Form from '@rjsf/core';
import { RJSFSchema, UiSchema, WidgetProps } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const CustomSelectComponent = (props: WidgetProps) => {
  const items = Array.isArray(props.value) ? props.value : [];
  return (
    <select>
      {items.map((item, index) => (
        <option key={index} id='custom-select'>
          {item}
        </option>
      ))}
    </select>
  );
};

const schema: RJSFSchema = {
  type: 'array',
  title: 'A multiple-choice list',
  items: {
    type: 'string',
  },
};

const uiSchema: UiSchema = {
  'ui:widget': 'CustomSelect',
};

const widgets = {
  CustomSelect: CustomSelectComponent,
};

export default function App() {
  return <Form schema={schema} uiSchema={uiSchema} widgets={widgets} validator={validator} />;
}
```

## Specifying the minimum or maximum number of items

Note that when an array property is marked as `required`, an empty array is considered valid. If the array needs to be populated, you can specify the minimum number of items using the `minItems` property.

Example:

```tsx
import Form from '@rjsf/core';
import { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  type: 'array',
  minItems: 2,
  title: 'A multiple-choice list',
  items: {
    type: 'string',
    enum: ['foo', 'bar', 'fuzz', 'qux'],
  },
  uniqueItems: true,
};

export default function App() {
  return <Form schema={schema} validator={validator} />;
}
```

You can also specify the maximum number of items in an array using the `maxItems` property.

## Inline checkboxes

By default, checkboxes are stacked. If you prefer them inline, set the `inline` property to `true`:

```tsx
import Form from '@rjsf/core';
import { RJSFSchema, UiSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  type: 'array',
  minItems: 2,
  title: 'A multiple-choice list',
  items: {
    type: 'string',
    enum: ['foo', 'bar', 'fuzz', 'qux'],
  },
  uniqueItems: true,
};

const uiSchema: UiSchema = {
  'ui:widget': 'checkboxes',
  'ui:options': {
    inline: true,
  },
};

export default function App() {
  return <Form schema={schema} uiSchema={uiSchema} validator={validator} />;
}
```

## Long arrays

Typing in an item re-renders that item alone, and moving an item, or adding or removing the last one, re-renders only the one or two items it changes. Adding or removing an item anywhere else renders every item after it again, since an item's position is part of its field ids and of the path its data and errors are kept under. On a list of a few thousand items that can take a noticeable fraction of a second.

For lists that long, render only the items on screen: a custom [`ArrayFieldTemplate`](../advanced-customization/custom-templates.md#arrayfieldtemplate) receives every item in its `items` prop and can hand them to a windowing library such as `react-window`, which mounts only the rows in view, so each change costs about what is visible.
