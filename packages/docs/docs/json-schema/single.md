# Single fields

The simplest example of a JSON Schema contains only a single field. The field type is determined by the `type` parameter.

## Field types

The base field types in JSON Schema include:

- `string`
- `number`
- `integer`
- `boolean`
- `null`

Here is an example of a string field:

```tsx
import Form from '@rjsf/core';
import { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  type: 'string',
};

export default function App() {
  return <Form schema={schema} validator={validator} />;
}
```

## Titles and descriptions

Fields can have titles and descriptions specified by the `title` keyword in the schema and the `description` keyword in the schema, respectively. These two can also be overridden by the `ui:title` and `ui:description` keywords in the uiSchema.

Descriptions render as markdown once a markdown-capable `MarkdownTemplate` is registered; see [MarkdownTemplate](../advanced-customization/custom-templates.md#markdowntemplate). The default renders them as plain text.

```tsx
import Form from '@rjsf/core';
import { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  title: 'My form',
  description: 'My description',
  type: 'string',
};

export default function App() {
  return <Form schema={schema} validator={validator} />;
}
```

## Deprecated fields

The JSON Schema `deprecated` keyword can be used to indicate that a field is no longer supported.

The `deprecated` keyword comes from JSON Schema 2019-09. It describes the field and checks nothing, so the form reads it whichever validator it is given, the default draft-07 `@rjsf/validator-ajv8` included. See [JSON Schema versions](./versions.md) for the other keywords of the newer drafts.

```tsx
import Form from '@rjsf/core';
import { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  type: 'string',
  deprecated: true,
};

export default function App() {
  return <Form schema={schema} validator={validator} />;
}
```

By default, RJSF will append ` (deprecated)` to the field label. You can customize this behavior using the `deprecatedHandling` option in the uiSchema. See [deprecatedHandling](../api-reference/uiSchema.md#deprecatedhandling) for more details.

## Enumerated values

All base schema types support the `enum` attribute, which restricts the user to select among a list of options. For example:

```tsx
import Form from '@rjsf/core';
import { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  type: 'string',
  enum: ['one', 'two', 'three'],
};

export default function App() {
  return <Form schema={schema} validator={validator} />;
}
```

A select, radio buttons and a multi-select offer each listed value that the rest of the field's schema accepts: every other list of constants, its `const` and a `not` naming values by `const` or `enum`, whether the field holds them itself or gets them from an `allOf` entry, a `$ref` or the branch of an `if` that value takes.
So `{ type: 'string', enum: ['a', 'b', 'x'], not: { const: 'b' } }` offers `a` and `x`.
A keyword that lists no values, such as `minLength`, leaves out no option, and validation reports a value it rejects.
What a field offers depends on its schema, not on the value it holds, with one exception: a value the schema rejects stays offered once the field holds it, for as long as the form is shown, so it can be seen and changed.

### Custom labels for `enum` fields

JSON Schema supports the following approaches to enumerations using `oneOf`/`anyOf`; react-jsonschema-form supports it as well.

```tsx
import Form from '@rjsf/core';
import { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  type: 'number',
  anyOf: [
    {
      type: 'number',
      title: 'one',
      enum: [1],
    },
    {
      type: 'number',
      title: 'two',
      enum: [2],
    },
    {
      type: 'number',
      title: 'three',
      enum: [3],
    },
  ],
};

export default function App() {
  return <Form schema={schema} validator={validator} />;
}
```

```tsx
import Form from '@rjsf/core';
import { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  type: 'number',
  oneOf: [
    { const: 1, title: 'one' },
    { const: 2, title: 'two' },
    { const: 3, title: 'three' },
  ],
};

export default function App() {
  return <Form schema={schema} validator={validator} />;
}
```

If you use `enum` in your JSON Schema, you may instead specify `ui:enumNames` in your `uiSchema`, which RJSF can use to label an enumeration. `ui:enumNames` can be an array, matched by index:

```tsx
import Form from '@rjsf/core';
import { RJSFSchema, UiSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  type: 'number',
  enum: [1, 2, 3],
};

const uiSchema: UiSchema = {
  'ui:enumNames': ['one', 'two', 'three'],
};

export default function App() {
  return <Form schema={schema} uiSchema={uiSchema} validator={validator} />;
}
```

Or a map, matched by value:

```tsx
import Form from '@rjsf/core';
import { RJSFSchema, UiSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  type: 'number',
  enum: [1, 2, 3],
};

const uiSchema: UiSchema = {
  'ui:enumNames': { 1: 'one', 2: 'two', 3: 'three' },
};

export default function App() {
  return <Form schema={schema} uiSchema={uiSchema} validator={validator} />;
}
```

### Ordering `enum` fields

To control the display order of enum options, use `ui:enumOrder`. Use `'*'` to represent all remaining values in their original schema order. Unlisted values not covered by `'*'` are dropped. It orders the options of an `anyOf`/`oneOf` made of constants by their constants in the same way.

```tsx
import Form from '@rjsf/core';
import { RJSFSchema, UiSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  type: 'string',
  enum: ['apple', 'banana', 'cherry', 'date'],
};

const uiSchema: UiSchema = {
  'ui:enumOrder': ['cherry', '*', 'apple'],
};

export default function App() {
  return <Form schema={schema} uiSchema={uiSchema} validator={validator} />;
}
```

### Disabled attribute for `enum` fields

To disable an option, use the `ui:enumDisabled` property in the uiSchema.

```tsx
import Form from '@rjsf/core';
import { RJSFSchema, UiSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  type: 'boolean',
  enum: [true, false],
};

const uiSchema: UiSchema = {
  'ui:enumDisabled': [true],
};

export default function App() {
  return <Form schema={schema} uiSchema={uiSchema} validator={validator} />;
}
```

## Nullable types

JSON Schema supports specifying multiple types in an array.
A nullable type, in which an element is either a given type or equal to `null`, renders as a field for that type.

```tsx
import Form from '@rjsf/core';
import { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  type: ['string', 'null'],
};

export default function App() {
  return <Form schema={schema} validator={validator} />;
}
```

## Multiple types

No single field can render every type, so a field whose schema allows more than one type renders the field of one of them:

- the first listed type that JSON Schema defines, other than `null`,
- unless only one listed type has the `ui:widget` the field names: then that type.

A select, an `enum` or constant `oneOf`/`anyOf` options, is the exception: its options fix its values, so one whose type list names several types other than `null` renders as a string select, which keeps each option's value as it is.

A `ui:widget` of `select` or `radio` on a field that lists no values of its own offers Yes and No wherever its type list names `boolean`, first or not, and the field starts as a boolean does.
A widget the form registers under the `select` or `radio` name is its own, and renders for the type the list names first.

By default the other types can't be entered.
Turning on the [`useFallbackUiForUnsupportedType`](../api-reference/form-props.md#usefallbackuiforunsupportedtype) prop renders such a field with a selector of exactly the types the schema allows, alongside the field for the type currently selected.

```tsx
import Form from '@rjsf/core';
import { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  type: ['string', 'boolean', 'null'],
};

export default function App() {
  return <Form schema={schema} validator={validator} useFallbackUiForUnsupportedType />;
}
```

The same selector, offering every JSON Schema type, is rendered for a property the schema puts no constraint on at all — an `additionalProperties: true` entry, or one whose schema is empty:

```tsx
import Form from '@rjsf/core';
import { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  type: 'object',
  additionalProperties: true,
};

export default function App() {
  return <Form schema={schema} validator={validator} useFallbackUiForUnsupportedType />;
}
```

Switching the type converts the value that is already there where it can — a number becomes its string spelling, a string becomes the number it reads as — and starts from an empty value where it cannot, such as when switching to an object or an array, or to a number from text that reads as no number at all.
Text is read as a number only in the notation a number field accepts, so `0x10` and a value naming an infinity start from an empty value rather than becoming a number nobody typed.
A `boolean` that starts from an empty value in an array item or an `additionalProperties` entry, which can't be left out, starts as `false`, the value its unchecked checkbox shows.

Everything else the schema says still applies to the value: a union that also declares `properties` renders them for its `object` type, and keywords such as `items`, `format` and `minimum` are honored by the field for the type in effect.
The field for an `object` type whose schema names no `properties`, `patternProperties` or `additionalProperties` takes any key/value pair, so it offers a button for adding them.
Those keys are outside what the schema describes, so [`omitExtraData`](../api-reference/form-props.md#omitextradata) drops them, as it does for any such object whether or not its type is a union.
Declaring `additionalProperties: true` on the schema keeps them.

A schema that pairs multiple types with an `anyOf` or `oneOf` whose options name no type renders both selectors, the type selector wrapping the option selector.
Each option renders for whichever type is currently chosen, so every member of the union is reachable from within an option, and changing the type re-renders the option for the new one.
An option that only implies its type, such as one declaring `properties`, names none.
A list with an option naming a type of its own gets no selector around it, since that type would override the one the selector pinned, leaving the screen as it was while the value was cast on every switch.
The option selector is what chooses the type there, and an option in that list naming no type takes the schema's types and renders a type selector of its own, within that option.
A `type` an option gets through a `$ref` counts as its own.
A list mixing the two on a schema whose first type is `object` keeps the selector around it, since that is what takes the schema's own `properties` off screen when another type is chosen, as does a fully typed list on such a schema whose `ui:field` or `$id` names the fallback field.
Whichever it is, those `properties` render only beside an option that can hold an object.
A schema that pins its value with an `enum`, a `const`, or an `anyOf`/`oneOf` whose options are all constants gets no type selector, since switching type would only cast the chosen value into one the schema rejects.
A field whose `ui:widget` is a component gets none either, the same way one with a `ui:field` does: a control written for that schema handles the types it allows, so wrapping it would pin the schema to one of them and cast the value on every switch.
A `ui:widget` naming a widget by string renders within the selector instead, since it is a theme's control for a single type, and is dropped for a chosen type the theme has no implementation of.
An option selector or an option with no `ui:widget` of its own drops the field's the same way when the theme has no implementation of it for that selector or option.
An option selector doesn't take `text`, `updown` or `range` from a field whose options inherit them, since they would show the option's index as a number to edit; it stays a select and the widget renders on the option.
A schema that allows a single type gets no selector either, since one type is nothing to choose between, and the field for that type renders alone.
Such a schema is otherwise rendered by the field for the type it names, so this only arises when something else sent it here: a `ui:field` or a `$id` naming the fallback field, a `type` list that names one recognized type alongside unrecognized ones, or an `enum` or `const` whose values all have one type alongside an unrecognized `type`.
A schema that only implies its type counts as naming it, so one declaring `properties` and no `type` renders those properties, the way it does with nothing naming the fallback field for it.
A schema with no usable type of its own — an unrecognized `type`, or an `additionalProperties` entry left unconstrained — still gets a selector, since it lists no types for such a control to handle, and the widget renders within it for whichever type is chosen.
An `enum` or a `const` alongside an unrecognized `type` narrows that selector to the types its values have rather than withholding it the way it does from a union, since without it no field would render such a schema at all: an `enum` of a string and a number offers those two, while one whose values are all strings is left with the single type they have, whose field then renders alone.
A `ui:widget` component alongside an unrecognized `type` withholds nothing either, and pins nothing, so the selector still offers every type, with the component rendering within it for whichever one is chosen.
An `anyOf` or `oneOf` alongside it does withhold it, unless its options are all constants: the option selector it renders is already the choice a type selector would offer, so the options are what supplies the types.
That holds however the fallback field was reached for such a schema, a `ui:field` or a `$id` naming it included, since the reason is the schema's own: it says nothing about the type for a selector to offer one of.
A `ui:field` the options are rendered in place of is not passed down to them, so no option renders the field this schema has already declined.
An option naming a type of its own would override a type the selector had pinned, leaving the screen as it was while the value was cast on every switch; one naming no type inherits the unrecognized `type` and so gets a selector of its own, within that option rather than around the whole list.
An `enum` or a `const` on an `additionalProperties` entry is a constraint, so such an entry is no longer one the schema puts no constraint on at all: it renders without a type selector, as the select an `enum` calls for, or, for a `const`, as the field for the type the entry's own value has.
An entry's type is guessed from the value it holds rather than read from its `const`, so a `const` of another type does not change which field that is.
A `ui:widget` constrains nothing, so an entry carrying one still gets the selector, with the widget rendering within it for whichever type is chosen.
A list naming an unrecognized type alongside recognized ones offers only the recognized ones, `null` included, and renders the field for the only one left without a selector: a `['foo', 'null']` renders as the `null` it allows.

The field around the value and the field for the value share one label between them, so the schema's `title` and `description` are rendered once whichever type is chosen.
A union that resolves to a type whose field renders no label of its own — an `object` or a `boolean` first in the list — has the value field render them.
A `ui:options.label` of `false` turns the type selector's own label off along with the field's, since the selector is one of the controls within the field the caller asked for no label of.
