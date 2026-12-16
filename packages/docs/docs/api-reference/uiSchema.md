# uiSchema

JSON Schema is limited for describing how a given data type should be rendered as a form input component. That's why this library introduces the concept of uiSchema.

A UI schema is basically an object literal providing information on **how** the form should be rendered, while the JSON schema tells **what**.

The uiSchema object follows the tree structure of the form field hierarchy, and defines how each property should be rendered.

Note that almost every property within uiSchema can be rendered in one of two ways: `{"ui:options": {[property]: [value]}}`, or `{"ui:[property]": value}`.

In other words, the following `uiSchema`s are equivalent:

```json
{
  "ui:title": "Title",
  "ui:description": "Description",
  "ui:classNames": "my-class",
  "ui:submitButtonOptions": {
    "props": {
      "disabled": false,
      "className": "btn btn-info"
    },
    "norender": false,
    "submitText": "Submit"
  }
}
```

```json
{
  "ui:options": {
    "title": "Title",
    "description": "Description",
    "classNames": "my-class",
    "submitButtonOptions": {
      "props": {
        "disabled": false,
        "className": "btn btn-info"
      },
      "norender": false,
      "submitText": "Submit"
    }
  }
}
```

For a full list of what is supported in the `uiSchema` see the `UiSchema` type in [@rjsf/utils/types.ts](https://github.com/rjsf-team/react-jsonschema-form/blob/main/packages/utils/src/types.ts).
Be sure to pay attention to the hierarchical intersection to these other types: `UIOptionsType` and `TemplatesType`.

## Exceptions to the equivalence

There are 4 properties that exist in a `UiSchema` that will not be found in an inner `ui:options` object.
One given in `ui:options` is ignored, with a console warning.

### `ui:globalOptions`

The set of globally relevant `UiSchema` options that are read from the root-level `UiSchema` and stored in the `registry` for use everywhere.
RJSF reads twelve options from it, as fallbacks for a field that sets none of its own: `addable`, `copyable`, `orderable`, `removable`, `label`, `allowClearTextInputs`, `duplicateKeySuffixSeparator`, `enableMarkdownInDescription`, `enableMarkdownInHelp`, `enableOptionalDataFieldForType`, `optionValueFormat` and `deprecatedHandling`.
Every other option is read per field only.
Neither `ui:globalOptions` nor `ui:definitions` is itself an option of the root field.

```ts
import { UiSchema } from '@rjsf/utils';

const uiSchema: UiSchema = {
  'ui:globalOptions': { copyable: true },
};
```

The `GlobalUISchemaOptions` type takes a `UserExtensions` parameter for options your own widgets, fields and templates read, whose keys may not reuse an option name RJSF reads for a field, or `definitions` or `globalOptions`, which only the root uiSchema's `ui:` keys set.
Declare the options against it, then hand them to the uiSchema, and name their keys in the `Form`'s [`globalUiOptionsKeys`](form-props.md#globaluioptionskeys) prop, so every field hands them to its widget in its `options`, beneath the field's own, and a template reads them with `getUiOptions(uiSchema, registry.globalUiOptions)`:

```tsx
import Form from '@rjsf/core';
import { GlobalUISchemaOptions, RJSFSchema, UiSchema, WidgetProps } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = { type: 'string' };
const globalOptions: GlobalUISchemaOptions<{ density?: 'compact' | 'comfortable' }> = { density: 'compact' };
const uiSchema: UiSchema = { 'ui:globalOptions': globalOptions };

function DensityWidget({ options }: WidgetProps) {
  // `options` doesn't carry the extension's types, so check the option's value before use
  const density = options.density === 'compact' ? 'compact' : 'comfortable';
  return <div className={density} />;
}

export default function App() {
  return (
    <Form
      schema={schema}
      uiSchema={uiSchema}
      validator={validator}
      widgets={{ TextWidget: DensityWidget }}
      globalUiOptionsKeys={['density']}
    />
  );
}
```

A component reads them from `registry.globalUiOptions`, which doesn't carry the extension's types, so check each option's value before use, as `DensityWidget` does with `options`.
A theme that reads options of its own globally declares their keys itself and exports a type for them, which takes your `UserExtensions` too, such as `@rjsf/mui`'s `MuiGlobalUISchemaOptions`, and a `UiSchema` type whose `ui:globalOptions` take them inline.

### `ui:definitions` {#ui-definitions}

The `ui:definitions` property allows you to define reusable UI customizations for schema `$ref` references. This is particularly useful for:

- **Recursive schemas** - Define uiSchema once for a self-referencing schema node
- **Reused definitions** - Apply consistent UI to schemas used in multiple places
- **oneOf/anyOf branches** - Provide different uiSchema for branches that reference different definitions

The keys in `ui:definitions` must match the exact `$ref` path used in the schema (e.g., `#/definitions/address` or `#/$defs/node`).

```tsx
import Form from '@rjsf/core';
import { RJSFSchema, UiSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  definitions: {
    address: {
      type: 'object',
      properties: {
        street_address: { type: 'string' },
        city: { type: 'string' },
      },
    },
    node: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        children: {
          type: 'array',
          items: { $ref: '#/definitions/node' }, // Recursive reference
        },
      },
    },
  },
  type: 'object',
  properties: {
    billing_address: { $ref: '#/definitions/address' },
    shipping_address: { $ref: '#/definitions/address' },
    tree: { $ref: '#/definitions/node' },
  },
};

const uiSchema: UiSchema = {
  'ui:definitions': {
    '#/definitions/address': {
      street_address: { 'ui:placeholder': 'Street and number' },
      city: { 'ui:placeholder': 'City name' },
    },
    '#/definitions/node': {
      name: { 'ui:placeholder': 'Enter node name' },
      children: { 'ui:options': { orderable: false } },
    },
  },
  // Local overrides take precedence over ui:definitions
  shipping_address: {
    street_address: { 'ui:placeholder': 'Shipping street (overrides definition)' },
  },
};

export default function App() {
  return <Form schema={schema} uiSchema={uiSchema} validator={validator} />;
}
```

#### Local Overrides

You can override specific properties from `ui:definitions` by providing values at the field path. Local values are merged with definitions, with local values taking precedence.

#### Options Merged From Two Lists

An option a field offers by merging one of its own with one of an `allOf` entry, `then`, `else` or `dependencies` schema (see [`oneOf`, `anyOf`, and `allOf`](../json-schema/oneof.md#allof)) takes the `ui:definitions` entry of each `$ref` the two name. Where both entries set a value, that of the `then`, `else` or `dependencies` option wins, and the field's option's wins over an `allOf` entry's. Where an `allOf` entry's option disagrees with the field's on a property, the entry for that option's `$ref` applies except to that property, whose schema is the field's option's. Where they disagree at one tuple position, an `items` the entry gives as one object is left out for every position, and where they disagree under a pattern, the entry's `additionalProperties`, which describes each key a pattern takes, is left out for every extra key. An `items` the entry gives as a function isn't narrowed so, and applies to the items as it returns them.
A `then`, `else` or `dependencies` option that differs from the field's only in annotations such as `title` or `description` is the exception: the option is headed and named by its `title`, but its `ui:definitions` entry doesn't apply, so a `ui:title` there names neither.
Where both options hold a `oneOf` or `anyOf` of their own, those lists are merged too, and each definition's `oneOf` or `anyOf` entries describe the options of its own list, whatever their place in the merged one. Entries in `uiSchema` describe the list of the field's option.

#### oneOf/anyOf with Same Property Names

When using `oneOf` or `anyOf` with branches that have properties with the same name, each branch's `$ref` maps to its own entry in `ui:definitions`, ensuring correct UI is applied:

```tsx
import { RJSFSchema, UiSchema } from '@rjsf/utils';

const schema: RJSFSchema = {
  definitions: {
    person: { type: 'object', properties: { name: { type: 'string' } } },
    company: { type: 'object', properties: { name: { type: 'string' } } },
  },
  type: 'object',
  properties: {
    contact: {
      oneOf: [
        { title: 'Person', $ref: '#/definitions/person' },
        { title: 'Company', $ref: '#/definitions/company' },
      ],
    },
  },
};

const uiSchema: UiSchema = {
  'ui:definitions': {
    '#/definitions/person': {
      name: { 'ui:placeholder': 'Full name (e.g., John Doe)' },
    },
    '#/definitions/company': {
      name: { 'ui:placeholder': 'Company name (e.g., Acme Inc.)' },
    },
  },
};
```

### `ui:field`

The `ui:field` property overrides the `Field` implementation used for rendering any field in the form's hierarchy.
Specify either the name of a field that is used to look up an implementation from the `fields` list or an actual one-off `Field` component implementation itself.

See [Custom Widgets and Fields](../advanced-customization/custom-widgets-fields.md#custom-field-components) for more information about how to use this property.

A custom field named by `ui:field` isn't handed the select `SchemaField` infers for a boolean with labelled `oneOf`/`anyOf` options, so one that renders `BooleanField` sets `ui:widget: 'select'` itself to keep it.

A field's own `ui:field` comes first, then a field registered under the schema's [`$id`](../advanced-customization/custom-widgets-fields.md#custom-field-by-id).
The field they name is applied once per data path: a `SchemaField` the named field renders for its own data, and the selected `anyOf`/`oneOf` option, render as though no field were named, the option's own `ui:field` or `$id` included.
The field's own `SchemaField` renders the extra key's input and remove button and the `anyOf`/`oneOf` option selector around the named field, and a `SchemaField` the named field renders for its own data renders none of them again.
It draws the label, description and help the named field's [plan](form-props.md#presentation) hands down to it, so each renders once: a custom field draws its own label and description unless its `presentation` declaration leaves them to the template, and one that renders `SchemaField` for its own data leaves them to that field.
`SchemaField` and `FallbackField` are not custom fields, whichever of the two ways names them: `SchemaField` renders exactly as though no field were named, and `FallbackField` renders as it does for a schema whose type sends it there, labelled as though no field were named.

### `ui:fieldReplacesAnyOrOneOf`

By default, any field that is rendered for an `anyOf`/`oneOf` schema will be wrapped inside the `AnyOfField` or `OneOfField` component.
This default behavior may be undesirable if your custom field already handles behavior related to choosing one or more subschemas contained in the `anyOf`/`oneOf` schema.
By providing a `true` value for this flag in association with a custom `ui:field`, or a field named by the schema's `$id`, the wrapped components will be omitted, so just one instance of the custom field will be rendered.
If the flag is omitted or set to `false`, your custom field is rendered beside the `AnyOfField`/`OneOfField`, whose selected option renders the default field for its schema rather than the custom one again.

The flag needs a `ui:field` or a `$id` that resolves to a field.
A name no field is registered under names nothing for the `anyOf`/`oneOf` to give way to, so the options are rendered as though the flag were absent: dropping them would leave an object union with no way to reach the `properties` of any option while the validator still required them.
A `ui:field` naming `SchemaField` names no custom field, so the options are rendered as without one, and a `ui:field` naming `FallbackField` does not take them away either, whatever [`useFallbackUiForUnsupportedType`](./form-props.md#usefallbackuiforunsupportedtype) says.
With that prop on, the [fallback UI](../json-schema/single.md#multiple-types) renders the options itself, against the schema whose type its selector has pinned.
The exception is a `type` list with an option naming a type of its own, unless its first type is `object`: it gets no selector to pin a type, so the options render as they do without the `ui:field`.
With it off the same name renders the unsupported-field template, which renders nothing of the schema, so there is nothing for the options to give way to and they are rendered in its place.

An `anyOf`/`oneOf` that is empty, or left `undefined`, offers no options to give way to, so the field renders as it does for a schema without the keyword, and `ui:disabled` applies to it as to any other field.

### `ui:options`

The `ui:options` property cannot be nested inside itself and thus is the last exception.

## `ui:XXX` or `ui:options.XXX`

All the properties that follow can be specified in the `uiSchema` in either of the two equivalent ways.

:::note

The properties specific to array items are listed under [Array item uiSchema options](../json-schema/arrays.md#array-item-uischema-options). For advanced dynamic UI schema capabilities for array items, see the [Dynamic UI Schema Examples](./dynamic-ui-schema-examples.md).

:::

### widget

The `ui:widget` property overrides the `Widget` implementation used for rendering any field in the form's hierarchy.
Specify either the name of a widget that is used to look up an implementation from the `widgets` list or an actual one-off `Widget` component implementation itself.

See [Custom Widgets and Fields](../advanced-customization/custom-widgets-fields.md) for more information about how to use this property.

A `ui:widget` given as a `{ component, options }` object or as a React element rather than a component is ignored, with a `console.error`. Those carry the IDs `ui-widget-options-object` and `ui-widget-element`, which [`setWarningOptions()`](./utility-functions.md#setwarningoptions) can make throw.

### classNames

The uiSchema object accepts a `ui:classNames` property for each field of the schema:

```tsx
import { UiSchema } from '@rjsf/utils';

const uiSchema = {
  title: {
    'ui:classNames': 'task-title foo-bar',
  },
};
```

Will result in:

```html
<div class="field field-string task-title foo-bar">
  <label>
    <span>Title*</span>
    <input value="My task" required="" type="text" />
  </label>
</div>
```

### style

The uiSchema object accepts a `ui:style` property for each field of the schema:

```tsx
import { UiSchema } from '@rjsf/utils';

const uiSchema = {
  title: {
    'ui:style': { color: 'red' },
  },
};
```

Will result in:

```html
<div class="field field-string task-title" style={{ color: "red" }}>
  <label>
    <span>Title*</span>
    <input value="My task" required="" type="text">
  </label>
</div>
```

### allowClearTextInputs

The optional `ui:allowClearTextInputs` uiSchema directive enables a clear/reset button for text-based input widgets.
When set to true, a clear button will be displayed when the input field has a value and is not readonly or disabled.
When omitted, no clear button will be displayed for text input fields.

When clicked, the property value will be set to the `ui:emptyValue`, if defined.

```tsx
import { RJSFSchema, UiSchema } from '@rjsf/utils';
const schema: RJSFSchema = { type: 'string' };
const uiSchema: UiSchema = {
  'ui:allowClearTextInputs': true,
};
```

It can also be enabled globally by setting the `allowClearTextInputs` option to `true` in the `ui:globalOptions`
uiSchema directive.

```tsx
import Form from '@rjsf/core';
import { RJSFSchema, UiSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = { type: 'string' };
const uiSchema: UiSchema = {
  'ui:globalOptions': {
    allowClearTextInputs: true,
  },
};

export default function App() {
  return <Form schema={schema} uiSchema={uiSchema} validator={validator} />;
}
```

### autocomplete

If you want to mark a text input, select or textarea input to use the HTML autocomplete feature, set the `ui:autocomplete` uiSchema directive to a valid [HTML autocomplete value](https://developer.mozilla.org/en-US/docs/Web/HTML/Attributes/autocomplete#values).

```tsx
import { RJSFSchema, UiSchema } from '@rjsf/utils';

const schema: RJSFSchema = { type: 'string' };
const uiSchema: UiSchema = {
  'ui:widget': 'textarea',
  'ui:autocomplete': 'on',
};
```

### autocapitalize

To control automatic capitalization on virtual keyboards for a text input, set the `ui:autocapitalize` uiSchema
directive to a valid [HTML autocapitalize value](https://developer.mozilla.org/en-US/docs/Web/HTML/Global_attributes/autocapitalize#value).

```tsx
import { RJSFSchema, UiSchema } from '@rjsf/utils';

const schema: RJSFSchema = { type: 'string' };
const uiSchema: UiSchema = {
  'ui:autocapitalize': 'words',
};
```

### autofocus

If you want to automatically focus on a text input or textarea input, set the `ui:autofocus` uiSchema directive to `true`.

```tsx
import { RJSFSchema, UiSchema } from '@rjsf/utils';

const schema: RJSFSchema = { type: 'string' };
const uiSchema: UiSchema = {
  'ui:widget': 'textarea',
  'ui:autofocus': true,
};
```

### description

Sometimes it's convenient to change the description of a field. This is the purpose of the `ui:description` uiSchema directive:

```tsx
import { RJSFSchema, UiSchema } from '@rjsf/utils';

const schema: RJSFSchema = { type: 'string' };
const uiSchema: UiSchema = {
  'ui:widget': 'password',
  'ui:description': 'The best password',
};
```

### deprecatedHandling

The `ui:deprecatedHandling` uiSchema directive controls how a field marked as `deprecated` in the JSON Schema is rendered.

Accepts one of three values:

- `'label'` (default): The field is rendered normally with `"(deprecated)"` appended to its label.
- `'disable'`: The field is rendered but all its child widgets are disabled.
- `'hide'`: The field is completely hidden from the form.

```tsx
import { RJSFSchema, UiSchema } from '@rjsf/utils';

const schema: RJSFSchema = {
  type: 'object',
  properties: {
    legacyField: { type: 'string', deprecated: true },
  },
};

const uiSchema: UiSchema = {
  legacyField: {
    'ui:options': {
      deprecatedHandling: 'disable',
    },
  },
};
```

It can also be set globally by specifying the `deprecatedHandling` option in the `ui:globalOptions` uiSchema directive, which applies the chosen behavior to every deprecated field in the form.

```tsx
import Form from '@rjsf/core';
import { RJSFSchema, UiSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  type: 'object',
  properties: {
    legacyField: { type: 'string', deprecated: true },
    anotherOldField: { type: 'number', deprecated: true },
  },
};

const uiSchema: UiSchema = {
  'ui:globalOptions': {
    deprecatedHandling: 'hide',
  },
};

export default function App() {
  return <Form schema={schema} uiSchema={uiSchema} validator={validator} />;
}
```

### disabled

The `ui:disabled` uiSchema directive will disable all child widgets from a given field.
On an array item, it disables the item's move, copy and remove buttons too, see [Disabling specific items](../json-schema/arrays.md#disabling-specific-items).

:::note

If you're wondering about the difference between a `disabled` field and a `readonly` one: Marking a field as read-only will render it greyed out, but its text value will be selectable. Disabling it will prevent its value to be selected at all.

:::

### enableMarkdownInDescription

The `ui:enableMarkdownInDescription` uiSchema directive enables the support of Markdown syntax within the description of
a field. It renders through the registered [`MarkdownTemplate`](../advanced-customization/custom-templates.md#markdowntemplate),
whose core default is plain text, so a renderer has to be registered as well — `@rjsf/core/markdown` provides one and
needs `markdown-to-jsx` installed.

```tsx
import Form from '@rjsf/core';
import MarkdownTemplate from '@rjsf/core/markdown';
import { RJSFSchema, UiSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = { type: 'string', description: '**bolded** text in the description' };
const uiSchema: UiSchema = {
  'ui:enableMarkdownInDescription': true,
};
export default function App() {
  return <Form schema={schema} uiSchema={uiSchema} validator={validator} templates={{ MarkdownTemplate }} />;
}
```

It can also be enabled globally by setting the `enableMarkdownInDescription` option to `true` in the `ui:globalOptions`
uiSchema directive.

```tsx
import Form from '@rjsf/core';
import MarkdownTemplate from '@rjsf/core/markdown';
import { RJSFSchema, UiSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = { type: 'string', description: '**bolded** text in the description' };
const uiSchema: UiSchema = {
  'ui:globalOptions': {
    enableMarkdownInDescription: true,
  },
};

export default function App() {
  return <Form schema={schema} uiSchema={uiSchema} validator={validator} templates={{ MarkdownTemplate }} />;
}
```

### enableMarkdownInHelp

The `ui:enableMarkdownInHelp` uiSchema directive enables the support of Markdown syntax within the help displayed for
a field. Like `ui:enableMarkdownInDescription`, it renders through the registered
[`MarkdownTemplate`](../advanced-customization/custom-templates.md#markdowntemplate) and needs a renderer registered.

```tsx
import Form from '@rjsf/core';
import MarkdownTemplate from '@rjsf/core/markdown';
import { RJSFSchema, UiSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = { type: 'string' };
const uiSchema: UiSchema = {
  'ui:enableMarkdownInHelp': true,
  'ui:help': '**bolded** text in the help',
};
export default function App() {
  return <Form schema={schema} uiSchema={uiSchema} validator={validator} templates={{ MarkdownTemplate }} />;
}
```

It can also be enabled globally by setting the `enableMarkdownInHelp` option to `true` in the `ui:globalOptions`
uiSchema directive.

```tsx
import Form from '@rjsf/core';
import MarkdownTemplate from '@rjsf/core/markdown';
import { RJSFSchema, UiSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = { type: 'string' };
const uiSchema: UiSchema = {
  'ui:globalOptions': {
    enableMarkdownInHelp: true,
  },
  'ui:help': '**bolded** text in the help',
};

export default function App() {
  return <Form schema={schema} uiSchema={uiSchema} validator={validator} templates={{ MarkdownTemplate }} />;
}
```

### enableOptionalDataFieldForType

The `ui:enableOptionalDataFieldForType` uiSchema directive enables support for displaying the `Optional Data Controls` feature.
The intention of this feature is to allow developers to provide a condensed UI for users who don't care to enter an optional list of array items or set of optional object fields (see [examples](#add-optional-data-controls) below).

This directive takes, as its value, an array in one of four forms:

1. `[]` - Disables the feature at a global or field level
2. `['array']` - Enables the feature only for optional arrays at a global or field level
3. `['object']` - Enables the feature only for optional object at a global or field level
4. `['array', 'object']`- Enables the feature for both optional object and arrays at a global or field level

It can be specified in either the `ui:globalOptions` to turn the feature on for everything or in a specific field's `uiSchema`
To work properly this option must be coupled with the [emptyObjectFields](./form-props.md#emptyobjectfields) experimental feature on `Form` using the `populateRequiredDefaults` or `skipDefaults` options.

When enabled for either (or both) the `array` or `object` types, any optional object or array field which has an "undefined" value in `formData` will NOT render any of the container's UI elements.
Instead the object/array container's field title will have an "Add optional data" icon button that, when clicked will cause an empty container data element to be added to `formData`.

When enabled for either (or both) the `array` or `object` types, any optional object or array field which has an "defined" value in `formData` will render all of the container's UI elements as normal AND the object/array container's field title will have a "Remove optional data" icon button that, when clicked will set the data for field in the `formData` to "undefined".

An `additionalProperties` entry never shows the controls, whatever this directive says: it is present while its key is, and is taken away by its own remove button, or not at all where a layout grid names its key.

Here is an example of what the UI will look like when enabled using the following `Form` configuration:

```tsx
import Form from '@rjsf/core';
import { DefaultFormStateBehavior, RJSFSchema, UiSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  title: 'test',
  properties: {
    nestedObjectOptional: {
      type: 'object',
      properties: {
        test: {
          type: 'string',
        },
      },
    },
    nestedArrayOptional: {
      type: 'array',
      items: {
        type: 'string',
      },
    },
  },
};
const uiSchema: UiSchema = {
  'ui:globalOptions': {
    enableOptionalDataFieldForType: ['object', 'array'],
  },
};
const defaultFormStateBehavior: DefaultFormStateBehavior = {
  // Set the emptyObjectFields to only populate required defaults to highlight the code working
  emptyObjectFields: 'populateRequiredDefaults',
};

export default function App() {
  return (
    <Form
      schema={schema}
      validator={validator}
      uiSchema={uiSchema}
      defaultFormStateBehavior={defaultFormStateBehavior}
    />
  );
}
```

#### Add Optional Data Controls

![add optional data controls](./OptionalDataControlsAdd.png)

#### Remove Optional Data Controls

![remove optional data controls](./OptionalDataControlsRemove.png)

### emptyValue

The `ui:emptyValue` uiSchema directive provides the value to store whenever a field is blank — whether it was emptied by typing, by clicking the `ui:allowClearTextInputs` clear button, was never filled in on initial render, or is blank again after a form reset. It defaults to `undefined`, which omits the field from the form data entirely.

:::note

Because it populates untouched fields too, `ui:emptyValue` can change what validation reports for a field the user never interacted with. A non-empty `emptyValue` (e.g. `''`) can trip a schema constraint the field would otherwise never see — `minLength`, `pattern`, `format`, or an `enum` that doesn't include that value — on an optional field. On a schema-required field, it has the opposite effect: an `emptyValue` present from the first render satisfies `required` even though the user never entered anything, so pair it with a schema constraint (like `minLength`) if an effectively-empty value shouldn't be allowed to pass as complete.

For array items, the plain-object and array (per-tuple-position) forms of `uiSchema.items` are both applied when computing defaults (including a `minItems` filler item or a new row added via the array's "Add" button, which uses `uiSchema.additionalItems` instead when it's added past a fixed/tuple `items` schema; an item at a `prefixItems` position uses its `uiSchema.prefixItems` entry); the dynamic `(itemData, index, formContext) => UiSchema | null | undefined` function form can't be resolved before there's item data to call it with, so it's ignored for that purpose (it still works normally for rendering existing items).

:::

### enumDisabled

To disable an option, use the `enumDisabled` property in uiSchema.
A primitive value matches strictly, and an object or array value by deep equality.

A multi-select (an array with `uniqueItems` whose `items` list constants) reads `ui:enumDisabled`, `ui:optgroups` and its other options from `uiSchema.items`, or from the array's own uiSchema without one, though the array's own `ui:enumDisabled` and `ui:optgroups` win over those of `uiSchema.items`. It renders as one widget with no single item, so a function `items` is called with `undefined` as the item data and `0` as the index, not once per item, and the array form's first entry is read. Validation still calls the function with each selected value and its index, so write it to take both.

```tsx
import { RJSFSchema, UiSchema } from '@rjsf/utils';

const schema: RJSFSchema = {
  type: 'string',
  enum: ['one', 'two', 'three'],
};

const uiSchema: UiSchema = {
  'ui:enumDisabled': ['two'],
};
```

### enumNames

Allows a user to provide labels for enum values in the schema. Can be an array (matched by index) or a map (matched by value).

A map's keys are strings, so it names a string, number, boolean or `null` value by its `String()` form, and can't name an object or array value; use the array form for those. An object or array value without a name is labelled with its JSON.

Where only the `then` and `else` of the field's `if` list its values, the array form counts the `enum` values of every branch, in the order the schema writes them. A value that two branches list counts once. On a boolean, the array names `true` first and `false` second instead, unless one branch's `enum` lists both, whose order it then follows.

```tsx
import { RJSFSchema, UiSchema } from '@rjsf/utils';

const schema: RJSFSchema = {
  type: 'number',
  enum: [1, 2, 3],
};

// Array form (matched by index)
const uiSchemaArray: UiSchema = {
  'ui:enumNames': ['one', 'two', 'three'],
};

// Map form (matched by value)
const uiSchemaMap: UiSchema = {
  'ui:enumNames': { 1: 'one', 2: 'two', 3: 'three' },
};
```

### enumOrder

Controls the display order of enum options. Use `'*'` to represent remaining values in their original schema order. Unlisted values not covered by `'*'` are dropped.

An entry matches the enum value equal to it. Failing that, an object or array entry matches one deeply equal to it, and a primitive entry one sharing its string form, so `'1'` matches the enum value `1`.
Each enum value goes to the first entry that finds it, and an entry takes the next value not yet found, so `['1', '1']` over the enum `[1, '1']` lists `'1'` and then `1`.
Only the first `'*'` lists the remaining values, and a `ui:enumOrder` that isn't a list is ignored.

```tsx
import { RJSFSchema, UiSchema } from '@rjsf/utils';

const schema: RJSFSchema = {
  type: 'string',
  enum: ['apple', 'banana', 'cherry', 'date'],
};

const uiSchema: UiSchema = {
  'ui:enumOrder': ['cherry', '*', 'apple'],
};
```

It orders the options of an `anyOf` or `oneOf` made entirely of constants the same way, naming each option by its constant.
Options keep their schema order when any of them is read through a discriminator or `ui:optionsSchemaSelector`.
A `ui:title` in `uiSchema.anyOf`/`uiSchema.oneOf` still names the option at its position in the schema, wherever the order shows it.

```tsx
import { RJSFSchema, UiSchema } from '@rjsf/utils';

const schema: RJSFSchema = {
  type: 'string',
  anyOf: [
    { const: 'OPTION1', title: 'op1' },
    { const: 'OPTION2', title: 'op2' },
    { const: 'OPTION3', title: 'op3' },
  ],
};

const uiSchema: UiSchema = {
  'ui:enumOrder': ['OPTION3', '*'],
};
```

### filePreview

The `FileWidget` can be configured to show a preview of an image or a download link for non-images using this flag.

```tsx
import { RJSFSchema, UiSchema } from '@rjsf/utils';

const schema: RJSFSchema = {
  type: 'string',
  format: 'data-url',
};
const uiSchema: UiSchema = {
  'ui:options': {
    filePreview: true,
  },
};
```

### help

Sometimes it's convenient to add text next to a field to guide the end user filling it. This is the purpose of the `ui:help` uiSchema directive:

```tsx
import { RJSFSchema, UiSchema } from '@rjsf/utils';

const schema: RJSFSchema = { type: 'string' };
const uiSchema: UiSchema = {
  'ui:widget': 'password',
  'ui:help': 'Hint: Make it strong!',
};
```

![A Password field with its input masked as dots and the help text "Hint: Make it strong!" below it](./password-widget-help.png)

`ui:help` also accepts a `ReactElement`, which is rendered as-is; for markup in a string, use `ui:enableMarkdownInHelp`.

Help texts work for any kind of field at any level, and will always be rendered immediately below the field component widget(s) (after contextualized errors, if any).

### hideError

The `ui:hideError` uiSchema directive will, if set to `true`, hide the default error display for the given field AND all of its child fields in the hierarchy.

If you need to enable the default error display of a child in the hierarchy after setting `hideError: true` on the parent field, simply set `hideError: false` on the child.

This is useful when you have a custom field or widget that utilizes either the `rawErrors` or the `errorSchema` to manipulate and/or show the error(s) for the field/widget itself.

The default error display includes the theme's own error styling, such as a red outline or an invalid flag on the input, not just the error messages.
It does not include the [error list](./form-props.md#showerrorlist) rendered for the form as a whole, which is controlled separately by `showErrorList`.

Because `rawErrors` is still passed to fields and widgets while errors are hidden, a custom field or widget deciding whether to render an error state must not read `rawErrors` alone.
Its field's plan, `presentation`, applies the directive: its `errors.messages` is empty, and its control isn't `aria-invalid`, while the errors are hidden.
A widget reads its error state from [`hasWidgetErrors()`](./utility-functions.md#haswidgeterrors), which follows that `aria-invalid`, and the messages it draws itself from [`getErrorsToDraw()`](./utility-functions.md#geterrorstodraw), each falling back to `rawErrors` with `hideError` only for a widget rendered without a plan.

A `FieldTemplate` is handed the errors on the other terms: its `rawErrors` is `undefined` while they are hidden, so a template styling itself from that alone needs no change, and one rendering the errors itself reads them from `errorSchema`, which carries them whatever `hideError` says.

### initialValue

The `ui:initialValue` uiSchema directive pre-fills a field on initial render and after a form reset. It takes priority over `schema.default`, but never overrides form data that has already been provided. It takes the place of an object or array `const` on the field or on an ancestor too, on every pass while the field holds a value, so the `const` then fills none of the field's keys or items, not even one the data has lost, and a `const` in the `anyOf`/`oneOf` option the field shows wins over the `ui:initialValue`, as a property's own `const` does. Under [`constAsDefaults: 'always'`](./form-props.md#constasdefaults) the `const` takes the place of the `ui:initialValue` instead, on every pass, as it takes the place of form data. This is useful for a field, often hidden, that a particular form wants to fix to a known value without changing the underlying schema:

```tsx
import { RJSFSchema, UiSchema } from '@rjsf/utils';

const schema: RJSFSchema = {
  type: 'object',
  properties: {
    country: { type: 'string' },
  },
};

const uiSchema: UiSchema = {
  country: {
    'ui:widget': 'hidden',
    'ui:initialValue': 'US',
  },
};
```

:::note

`ui:initialValue` is applied as an ordinary default, the same way `schema.default` is, so it comes back after the field is cleared (`onChange` storing `undefined` re-triggers default computation, which reapplies it) rather than leaving the field genuinely empty. If a field needs to be clearable, pair `ui:initialValue` with a distinct [`ui:emptyValue`](#emptyvalue) rather than relying on it alone.

The same [array-items caveat as `ui:emptyValue`](#emptyvalue) applies to array items too.

:::

### inputType

To change the input type (for example, `tel` or `email`) you can specify the `inputType` in the `ui:options` uiSchema directive.

```tsx
import { RJSFSchema, UiSchema } from '@rjsf/utils';

const schema: RJSFSchema = { type: 'string' };
const uiSchema: UiSchema = {
  'ui:options': {
    inputType: 'tel',
  },
};
```

### label

Field labels are rendered by default.
Labels may be omitted on a per-field basis by setting the `label` option to `false` in the `ui:options` uiSchema directive.

```tsx
import Form from '@rjsf/core';
import { RJSFSchema, UiSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = { type: 'string' };
const uiSchema: UiSchema = {
  'ui:options': {
    label: false,
  },
};

export default function App() {
  return <Form schema={schema} uiSchema={uiSchema} validator={validator} />;
}
```

They can also be omitted globally by setting the `label` option to `false` in the `ui:globalOptions` uiSchema directive.

```tsx
import Form from '@rjsf/core';
import { RJSFSchema, UiSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = { type: 'string' };
const uiSchema: UiSchema = {
  'ui:globalOptions': {
    label: false,
  },
};

export default function App() {
  return <Form schema={schema} uiSchema={uiSchema} validator={validator} />;
}
```

### optgroups

To group a `select`-backed widget's options into labeled sections (rendered as `<optgroup>` elements, or each theme's closest equivalent), specify the grouping via the `optgroups` key in `ui:options`.
Keys are the group labels, values are arrays of enum values belonging to that group.
Any enum values not listed in a group are rendered ungrouped after the groups. This is supported by every `@rjsf` theme package.

A value in a group matches the enum entry it is equal to.
Object and array values also match by deep equality, and primitive values by their string form, the same way `ui:enumOrder` does, so `'1'` groups the enum value `1`.
Values that match no enum entry are ignored, and a group with no matching entries is not rendered.
`ui:enumDisabled`, which often sits beside `optgroups` in the same `ui:options` block, does not share that string-form fallback — it matches primitive enum values strictly.
So for the enum `[1, 2, 3]`, `{ enumDisabled: ['2'], optgroups: { Low: ['1', '2'] } }` groups `2` but leaves it selectable; write the enum's own value (`2`) in `enumDisabled`.

Groups render in the object's property order. JavaScript always places integer-like keys (such as `'2024'`) first, in ascending numeric order, ahead of every other key no matter where they were written.
So `{ Newest: [...], '2024': [...], '2023': [...] }` renders as `2023`, `2024`, `Newest`.
To keep numeric labels in the order you wrote them, make them non-integer strings (for example `'Year 2024'`).

Grouping is purely presentational and never changes what a form submits.
A `multiple` select reports its selected values in whatever order it would have reported them in without `optgroups`, so adding, reordering or removing a group leaves the order of the submitted array alone.
That underlying order is the theme's own: `@rjsf/core` and `@rjsf/react-bootstrap` render a native `<select>`, which exposes no selection order at all, so they report enum order; the themes built on a custom dropdown track the selection themselves and order it their own way.

Each theme groups with whatever primitive its UI library provides, so the accessible semantics vary slightly.
The one caveat worth knowing is `@rjsf/mui`: MUI's `Select` clones every child of its list with `role="option"` and offers no group primitive, so group labels are rendered as `ListSubheader`s marked `aria-disabled` — announced, but not offered as selectable choices.
A consequence worth knowing when writing tests: in `@rjsf/mui`, and only there, a query like `getAllByRole('option')` counts the group labels alongside the real options.

`@rjsf/antd` and `@rjsf/mantine` render a select you can type in to narrow the options, and that search matches option labels only, never group labels.
A group whose options the search rules out disappears along with them instead of leaving its label behind.

```tsx
import Form from '@rjsf/core';
import { RJSFSchema, UiSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  type: 'string',
  enum: ['lorem', 'ipsum', 'dolorem', 'alpha', 'beta', 'gamma'],
};

const uiSchema: UiSchema = {
  'ui:options': {
    optgroups: {
      Latin: ['lorem', 'ipsum', 'dolorem'],
      Greek: ['alpha', 'beta', 'gamma'],
    },
  },
};

export default function App() {
  return <Form schema={schema} uiSchema={uiSchema} validator={validator} />;
}
```

### optionValueFormat

Controls how enum-backed widgets (`select`, `radio`, `checkboxes`) encode option values in their DOM `value` attributes. Accepts `'indexed'` (default) or `'realValue'`.

- `'indexed'`: options are encoded as their array index (e.g. `value="0"`, `value="1"`). This is the historical behavior and keeps non-primitive enum values (objects, arrays) addressable without stringifying them.
- `'realValue'`: primitive option values are stringified directly (e.g. `value="admin"`, `value="42"`, `value="true"`). This enables native HTML form submission and browser autocomplete since the submitted value matches the enum value. Non-primitive values (objects, arrays) fall back to their index, prefixed with `__rjsf_index:` (e.g. `value="__rjsf_index:2"`), because `String(obj)` would produce `"[object Object]"`. So does `null`, since `String(null)` can't be told apart from the string `'null'`, and so does the empty string, which is the value of the select's empty placeholder. The prefix keeps that index from colliding with a primitive option spelled as the same number. Primitive options whose string is the same, such as `1` and `'1'`, are each encoded as their prefixed index too, so every option keeps a DOM value of its own.

The form data passed to `onChange` is always the typed enum value; this option only affects the DOM-level encoding. Can be specified in `ui:globalOptions` to apply to all enum-backed fields, or per-field in `ui:options`.

```tsx
import Form from '@rjsf/core';
import { RJSFSchema, UiSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  type: 'object',
  properties: {
    role: { type: 'string', enum: ['admin', 'editor', 'viewer'] },
  },
};

// Form-wide
const uiSchema: UiSchema = {
  'ui:globalOptions': {
    optionValueFormat: 'realValue',
  },
};

// Or per-field
const fieldUiSchema: UiSchema = {
  role: {
    'ui:options': {
      optionValueFormat: 'realValue',
    },
  },
};

export default function App() {
  return <Form schema={schema} uiSchema={uiSchema} validator={validator} />;
}
```

### order

This property allows you to reorder the properties that are shown for a particular object. See [Objects](../json-schema/objects.md) for more information.

### placeholder

You can add placeholder text to an input by using the `ui:placeholder` uiSchema directive:

```tsx
import Form from '@rjsf/core';
import { RJSFSchema, UiSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = { type: 'string', format: 'uri' };
const uiSchema: UiSchema = {
  'ui:placeholder': 'http://',
};

export default function App() {
  return <Form schema={schema} uiSchema={uiSchema} validator={validator} />;
}
```

Fields using `enum` can also use `ui:placeholder`. The value will be used as the text for the empty option in the select widget.

```tsx
import Form from '@rjsf/core';
import { RJSFSchema, UiSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = { type: 'string', enum: ['First', 'Second'] };
const uiSchema: UiSchema = {
  'ui:placeholder': 'Choose an option',
};

export default function App() {
  return <Form schema={schema} uiSchema={uiSchema} validator={validator} />;
}
```

### readonly

The `ui:readonly` uiSchema directive will mark all child widgets from a given field as read-only. This is equivalent to setting the `readOnly` property in the schema.
On an array item, either one disables the item's move, copy and remove buttons too, see [Disabling specific items](../json-schema/arrays.md#disabling-specific-items).

:::note

If you're wondering about the difference between a `disabled` field and a `readonly` one: Marking a field as read-only will render it greyed out, but its text value will be selectable. Disabling it will prevent its value to be selected at all.

:::

### required

The `ui:required` uiSchema directive overrides a field's `required` status on the UI side only. Setting it to `true` shows the required indicator and adds the field to the effective required set used for validation, even if the schema doesn't mark it required. Setting it to `false` hides the required indicator on a schema-required field, but does **not** suppress schema-level validation — if the field is left empty, validation still fails.

Because of that, `ui:required: false` is only useful alongside `ui:initialValue` or `ui:emptyValue`, which guarantee the field always has a value. If it's used on a schema-required field without either, a `console.warn` naming the field is emitted, since the UI would show the field as optional while validation still rejects an empty value. It is logged once per page for a given field rather than on every re-render, so a test asserting on it needs `resetLogOnce()` beforehand (see [`logOnce()`](./utility-functions.md#logonce)):

```tsx
import { RJSFSchema, UiSchema } from '@rjsf/utils';

const schema: RJSFSchema = {
  type: 'object',
  required: ['country'],
  properties: {
    country: { type: 'string' },
    nickname: { type: 'string' },
  },
};

const uiSchema: UiSchema = {
  country: {
    'ui:widget': 'hidden',
    'ui:initialValue': 'US',
    'ui:required': false, // hidden and pre-filled, no need to show as required
  },
  nickname: {
    'ui:required': true, // required in this form, even though the schema doesn't say so
  },
};
```

On an array rendered as one widget, such as a group of checkboxes, a multiple select, a file input or a custom widget named by `ui:widget`, `ui:required: true` also rejects an empty array, so something has to be chosen. On an array rendered as a list of items, through a `ui:field` of your own, or by the `hidden` widget, only a missing value is rejected, and an empty array counts as a value: give it `minItems: 1` to have the form demand an item.

On a checkbox, `ui:required: true` shows the indicator while the box holds no value yet, since nothing seeds the `false` a schema-required `boolean` gets and the form blocks that submit; once it holds `false`, that counts as an answer. A `CheckboxWidget` of your own marks its label where both the `required` it is handed and [`templateMarksRequired()`](./utility-functions.md#templatemarksrequired) hold (see [Custom Widgets](../advanced-customization/custom-widgets-fields.md)).

On an `anyOf`/`oneOf` field, `ui:required: true` in the entry of `uiSchema.oneOf` or `uiSchema.anyOf` for the option shown requires the field while that option is shown, and shows the indicator on the field's label. An entry that leaves `ui:required` unset takes the field's own, so `ui:required: true` beside `oneOf` also has a group of checkboxes an option shows reject an empty array. An option that offers options of its own hands it on to them in the same way, at any depth, so a field marked required there is required on submit. The indicator on the field's label comes from the option the field shows, so an empty field is required by that option's `ui:required`, not by one only an option inside it sets. A `null` option, or one with no `type` that renders the unsupported-field template, has no control to answer with, so its own `ui:required` doesn't require the field.

`ui:required` must be set per field, as it isn't one of the options read from [`ui:globalOptions`](#uiglobaloptions).

`ui:required` is enforced by walking the form the same way it's rendered — resolving each node's schema (`$ref`, `allOf`, `dependencies`, `if`/`then`/`else`, the selected `oneOf`/`anyOf` branch) and uiSchema (including a [`ui:definitions`](#ui-definitions) fragment) against the current `formData`, exactly as `SchemaField` does. Because of that, it's enforced everywhere a field can appear — nested objects, array items, a `ui:definitions` fragment, a field only reachable through `dependencies`/`$ref`/`allOf`, and inside the currently-selected `oneOf`/`anyOf` branch — on both the submit and `liveValidate` paths, and by precompiled validators (which never see the schema mutated, since it isn't). Under `liveValidate`, a change to `uiSchema` or `formContext` alone doesn't re-validate: if `ui:required` depends on state outside the form, the error appears on the next data change, blur or submit.

The one difference worth knowing: a `ui:required` error is built by RJSF itself, not by your validator, so it has a `property` and `message` but not a validator-specific shape (e.g. AJV's `params.missingProperty`/`schemaPath`), and it does not pass through a custom `transformErrors` function the way schema-level errors do. It renders under the field and participates in `focusOnFirstError` normally, worded identically to a schema-level required error (`must have required property 'x'`) so it reads the same in an error list.

A known limitation under `oneOf`/`anyOf`: which branch is "selected" is picked by matching `formData` against each option's schema, the same way `MultiSchemaField` picks its initial branch. `MultiSchemaField` then keeps the user's own selection in component state, independent of that matching, so once the `formData` for the field no longer disambiguates the options (e.g. it's empty, or matches more than one branch equally well), a manual switch between options can leave the enforced branch out of sync with the one actually rendered — a `ui:required` error can appear for a field that isn't shown, or fail to appear for one that is. This can't be fixed from outside the rendered form, since the walk that enforces `ui:required` has no access to `MultiSchemaField`'s component state. It only arises when the data itself doesn't distinguish the branches; giving each option a distinguishing property (e.g. a `const`-valued discriminator field) avoids it entirely.

### rows

You can set the initial height of a textarea widget by specifying `rows` option.

```tsx
import Form from '@rjsf/core';
import { RJSFSchema, UiSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = { type: 'string' };
const uiSchema: UiSchema = {
  'ui:options': {
    widget: 'textarea',
    rows: 15,
  },
};

export default function App() {
  return <Form schema={schema} uiSchema={uiSchema} validator={validator} />;
}
```

### title

Sometimes it's convenient to change a field's title. This is the purpose of the `ui:title` uiSchema directive:

```tsx
import { RJSFSchema, UiSchema } from '@rjsf/utils';

const schema: RJSFSchema = { type: 'string' };
const uiSchema: UiSchema = {
  'ui:widget': 'password',
  'ui:title': 'Your password',
};
```

### submitButtonOptions

Sometimes it's convenient to change the behavior of the submit button for the form. This is the purpose of the `ui:submitButtonOptions` uiSchema directive:

You can pass any other prop to the submit button if you want, by default, this library will set the following options / props mentioned below for all submit buttons:

#### `norender` option

You can set this property to `true` to remove the submit button completely from the form. Nice option, if the form is just for viewing purposes.

#### `submitText` option

You can use this option to change the text of the submit button. Set to "Submit" by default.

#### `props` section

You can pass any other prop to the submit button if you want, via this section.

##### `disabled` prop

You can use this option to disable the submit button.

##### `className` prop

You can use this option to specify a class name for the submit button.

```tsx
import { UiSchema } from '@rjsf/utils';

const uiSchema: UiSchema = {
  'ui:submitButtonOptions': {
    props: {
      disabled: false,
      className: 'btn btn-info',
    },
    norender: false,
    submitText: 'Submit',
  },
};
```

## `duplicateKeySuffixSeparator` option

When using `additionalProperties`, key collision is prevented by appending a unique integer suffix to the duplicate key.
For example, when you add a key named `myKey` to a form where `myKey` is already defined, then your new key will become `myKey-1`.
You can use `ui:duplicateKeySuffixSeparator` to override the default separator, `"-"` with a string of your choice on a per-field basis.

You can also set this in the `ui:globalOptions` to have the same separator used everywhere.

```ts
import { UiSchema } from '@rjsf/utils';

const uiSchema = {
  'ui:globalOptions': {
    duplicateKeySuffixSeparator: '_',
  },
};
```

## Using uiSchema with oneOf, anyOf

### anyOf

The uiSchema will work with elements inside an `anyOf` as long as the uiSchema defines the `anyOf` key at the same level as the `anyOf` within the `schema`.
Because the `anyOf` in the `schema` is an array, so must be the one in the `uiSchema`.
If you want to override the titles of the first two elements within the `anyOf` list you would do the following:

```ts
import { RJSFSchema, UiSchema } from '@rjsf/utils';

const schema: RJSFSchema = {
  type: 'object',
  anyOf: [
    {
      title: 'Strings',
      type: 'string',
    },
    {
      title: 'Numbers',
      type: 'number',
    },
    {
      title: 'Booleans',
      type: 'boolean',
    },
  ],
};

const uiSchema: UiSchema = {
  anyOf: [
    {
      'ui:title': 'Custom String Title',
    },
    {
      'ui:title': 'Custom Number Title',
    },
  ],
};
```

:::note

Because the third element in the `schema` does not have an associated element in the `uiSchema`, it will keep its original title.

:::

Where the options are constants that only the `then` and `else` of the field's `if` list, the entries count the `anyOf` options of every branch, in the order the schema writes them.
An option that two branches list counts once.

### oneOf

The uiSchema will work with elements inside an `oneOf` as long as the uiSchema defines the `oneOf` key at the same level as the `oneOf` within the `schema`.
Because the `oneOf` in the `schema` is an array, so must be the one in the `uiSchema`.
If you want to override the titles of the first two elements within the `oneOf` list you would do the following:

```ts
import { RJSFSchema, UiSchema } from '@rjsf/utils';

const schema: RJSFSchema = {
  type: 'object',
  oneOf: [
    {
      title: 'Strings',
      type: 'string',
    },
    {
      title: 'Numbers',
      type: 'number',
    },
    {
      title: 'Booleans',
      type: 'boolean',
    },
  ],
};

const uiSchema: UiSchema = {
  oneOf: [
    {
      'ui:title': 'Custom String Title',
    },
    {
      'ui:title': 'Custom Number Title',
    },
  ],
};
```

:::note

As in the [`anyOf`](#anyof) example, the third element keeps its original title.

:::

Entries for constants that only the branches of an `if` list count the `oneOf` options of every branch, as [`anyOf`](#anyof) entries do.

## Theme Options

- [AntD Customization](themes/antd/uiSchema.md)
- [Chakra-UI Customization](themes/chakra-ui/uiSchema.md)
- [MUI Customization](themes/mui/uiSchema.md)

## Type-safe UiSchema

`UiSchema<T>` checks that a nested key names a real field of `T` (see the [v7 upgrade guide](../migration-guides/v7/ui-schema-rejects-field-names-not-in-form-data.md)), but by default it does not check the _values_ given to a field's `ui:widget`/`ui:field`/`ui:options` against that field's type - a widget name that doesn't apply to the field it's on (`{ 'ui:widget': 'RangeWidget' }` on a `string` field), or a typo in a `ui:`-prefixed option name (`ui:wigdet`), still only surfaces at runtime, if at all.

`StrictUiSchema<Checks, T, S, F>` is the opt-in form of `UiSchema` that closes that gap. Pass it a `Checks` union and it narrows `ui:widget`, `ui:field` and `ui:options` (and their `ui:`-prefixed equivalents, e.g. `ui:placeholder`) to only the values valid for each field's form-data type, recursing into nested objects/arrays the same way. `@rjsf/utils` itself has no widgets of its own, so it has no vocabulary to pass - each theme exports its own `Checks` union next to its widgets; `@rjsf/core` exports `CoreUiOptionsChecks`, describing its own built-in widget/field/option vocabulary:

```ts
import type { CoreUiOptionsChecks } from '@rjsf/core';
import type { StrictUiSchema } from '@rjsf/utils';

interface FormData {
  age: number;
  bio: string;
}

const uiSchema: StrictUiSchema<CoreUiOptionsChecks, FormData> = {
  age: { 'ui:widget': 'RangeWidget' }, // ok - RangeWidget is valid for `number`
  bio: {
    // @ts-expect-error RangeWidget is not valid for a `string` field
    'ui:widget': 'RangeWidget',
  },
};
```

Using `StrictUiSchema` is entirely opt-in, and can be adopted incrementally, field by field or form by form - `UiSchema<T>` behaves exactly as it always has (fully open, no narrowing).

### Extending the widget/option vocabulary

The widget/field names and options a `Checks` union declares are built from `UiOptionsCheck<When, Then>` rules: "when a field's type is assignable to `When`, the names/options in `Then` become valid for it." Extend a built-in vocabulary - `@rjsf/core`'s `CoreUiOptionsChecks`, or a theme's own equivalent - by unioning in your own `UiOptionsCheck` entries, not by modifying or augmenting that export itself. `Checks` is also never included automatically - union it in yourself with whatever else you want to add:

```ts
import type { CoreUiOptionsChecks } from '@rjsf/core';
import type { StrictUiSchema, UiOptionsCheck } from '@rjsf/utils';

type MyThemeChecks = UiOptionsCheck<boolean, { widget?: 'ToggleWidget' }>;
type MyUiSchema<T = unknown> = StrictUiSchema<CoreUiOptionsChecks | MyThemeChecks, T>;

const uiSchema: MyUiSchema<{ active: boolean }> = {
  active: { 'ui:widget': 'ToggleWidget' },
};
```

A generic type that passes its own `Checks` on to `StrictUiSchema` constrains them with `AnyUiOptionsCheck`, which `StrictUiSchema` uses itself. `UiOptionsCheck` alone is narrower: its default `Then` is a `Record<string, unknown>`, which a `Then` written as an interface doesn't fit, since an interface has no index signature:

```ts
import type { AnyUiOptionsCheck, StrictUiSchema, UiOptionsCheck } from '@rjsf/utils';

interface ToggleThen {
  widget?: 'ToggleWidget';
}
type Wrap<C extends AnyUiOptionsCheck> = StrictUiSchema<C, { active: boolean }>;

const uiSchema: Wrap<UiOptionsCheck<boolean, ToggleThen>> = { active: { 'ui:widget': 'ToggleWidget' } };
```

### Known gaps

- With no form-data type (`T` defaulting to `unknown`), a `StrictUiSchema` does **not** fall back to unrestricted strings for `ui:widget`/`ui:field` - they're still limited to the names declared in `Checks`, every one of them, since data of an unknown type could match any `when`. Its other keys are not narrowed at all, so a nested field, or a misspelled `ui:` key such as `ui:wigdet`, is not caught. Every `ui:definitions` entry falls into this gap, since a definition applies to whichever field references it and its data type can't be known from the `$ref` key: its `ui:widget`/`ui:field` names and its declared options (in `ui:options` or as `ui:` keys) are still checked against `Checks`, but an undeclared `ui:` key or a nested field key is not. Pass an actual widget/field component instance instead of a string, or extend `Checks`, for anything not already covered.
- A key declared beside an index signature (e.g. from `additionalProperties`/`patternProperties`) is checked against the index signature's value type, as every dynamic key is, not against its own. In `{ name: string; [key: string]: string | number }`, `name` takes a uiSchema for `string | number`: a misspelled `ui:` key is still caught, but a number widget is accepted for it. Its `ui:widget`, `ui:field` and options are narrowed to its own type only where the index signature's value type is that type, as in `{ name: string; [key: string]: string }`.
- A `UiSchema<Record<string, V>>` rejects every `ui:` key when its `V` can't hold every value, such as `Record<string, string>`, since it reads each key as an entry of the data. A `V` that can, such as `unknown`, `any` or `{} | null | undefined`, accepts them. Its entries and `additionalProperties` are unaffected, so where such an object needs `ui:` keys of its own, give the form the wider type: `<Form<Record<string, unknown>>>` takes a `Record<string, string | undefined>` as its `initialFormData`. `Form` otherwise infers `T` from `initialFormData`.
- An index signature holding `unknown` values, as in `Record<string, unknown>` or `{ name: string; [key: string]: unknown }`, leaves every key of that object unchecked, the declared ones included: an entry is `unknown`, and a misspelled `ui:` key such as `ui:wigdet` is not caught. `ui:widget`, `ui:field` and the options `Checks` declares are still narrowed for the object itself.

### Applying it to an inline uiSchema with `satisfies`

`FormProps['uiSchema']` is typed as the open `UiSchema<T, S, F>`, so an inline `uiSchema` object literal passed directly as a JSX prop gets no narrowing at all. A variable declared as `const uiSchema: StrictUiSchema<CoreUiOptionsChecks, FormData> = {...}` doesn't help either: its closed `ui:options` has no index signature, so that declared type isn't assignable to the open `UiSchema` the prop expects. Check the object literal against the closed form with TypeScript's `satisfies` operator instead. `satisfies` validates the expression while leaving the expression's own type in place, so the value still fits the prop, inline or through a `const uiSchema = {...} satisfies StrictUiSchema<CoreUiOptionsChecks, FormData>`, with no cast:

```tsx
import Form, { CoreUiOptionsChecks } from '@rjsf/core';
import { RJSFSchema, StrictUiSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

interface FormData {
  bio?: string;
}

const schema: RJSFSchema = { type: 'object', properties: { bio: { type: 'string' } } };

export default function App() {
  return (
    <Form
      schema={schema}
      uiSchema={
        {
          // @ts-expect-error: RangeWidget is not valid for `bio`, a string field
          bio: { 'ui:widget': 'RangeWidget' },
        } satisfies StrictUiSchema<CoreUiOptionsChecks, FormData>
      }
      validator={validator}
    />
  );
}
```
