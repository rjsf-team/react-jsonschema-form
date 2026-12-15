# Objects

## Object properties

Objects are defined with a type equal to `object` and properties specified in the `properties` keyword.

```tsx
import Form from '@rjsf/core';
import { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  title: 'My title',
  description: 'My description',
  type: 'object',
  properties: {
    name: {
      type: 'string',
    },
    age: {
      type: 'number',
    },
  },
};

export default function App() {
  return <Form schema={schema} validator={validator} />;
}
```

A property whose schema allows no value renders nothing, whichever way the schema says so: `false`, a `$ref` to `false`, `not: {}`, `not: true`, an `allOf` entry that is `false`, or a `then`, an `else`, a `dependencies` entry or an `allOf` entry of the object that sets the property to any of these. A branch that sets a property the object declares to `false`, in place or through a `$ref` or an `allOf` entry, adds that to the property's own schema, as `not: {}` there does. That holds with a `ui:field` or the fallback UI under `useFallbackUiForUnsupportedType` too, and a `ui:required` on such a property reports nothing, since there is nothing to fill in. Such a property takes none of its `default` or `const`, beside an `anyOf`/`oneOf` option the object shows too, and a value it held before a change of another field hid it is dropped, so the form can still submit. To show a property only while a condition holds, declare it only in the branch that allows it, or set it to `false` in the other branch. The exception is a property whose own value is what its schema rejects, such as a value that makes its own `then` `false`, or that the object's own `if` reads to make the property `false`: without that value its schema would allow some, so the property keeps rendering, its error beside it, for the user to correct the value. A property with a type of its own renders its control then. Its type is the one it names, the one its keywords imply, such as `object` for a schema with `properties`, or `string` for one with an `enum`, or its `anyOf`/`oneOf` options, whose selector, or the select a list of constants makes, is its control. A property with no type of its own renders only its `ui:field`, the fallback UI or a form's own `FallbackField`. An object whose data decides its schema, such as one with `"if": { "required": ["a"] }, "else": false`, keeps rendering while it holds no value, so the user can fill it in. If the data holds a value where nothing renders, the form still rejects it on submit, and its error shows in the error list, since there is no field to show it beside. `omitExtraData` drops such a value instead, and keeps a value whose own change can satisfy the schema, which the form rejects on submit until the user corrects it. `omitExtraData` can't see a `ui:field` or the fallback UI, so it drops the value of a property with no type of its own even where one of them renders. An array item is never hidden this way, since its presence is what its schema rejects and the user can remove its row: every item the data holds, in a list or a tuple, at a `false` position or past an `additionalItems` or `unevaluatedItems` that is `false`, keeps its row, its control, or the unsupported-field message, its `ui:field` or the fallback UI where it has no type of its own, and its value with its error. `omitExtraData` keeps its value too, and the form blocks the submit until the user removes the row or corrects the value.

## Required properties

You can specify which properties are required using the `required` attribute:

```tsx
import Form from '@rjsf/core';
import { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  title: 'My title',
  description: 'My description',
  type: 'object',
  properties: {
    name: {
      type: 'string',
    },
    age: {
      type: 'number',
    },
  },
  required: ['name'],
};

export default function App() {
  return <Form schema={schema} validator={validator} />;
}
```

## Specifying property order

Since the order of object properties in Javascript and JSON is not guaranteed, the `uiSchema` object spec allows you to define the order in which properties are rendered using the `ui:order` property:

```tsx
import Form from '@rjsf/core';
import { RJSFSchema, UiSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  type: 'object',
  properties: {
    foo: { type: 'string' },
    bar: { type: 'string' },
  },
};

const uiSchema: UiSchema = {
  'ui:order': ['bar', 'foo'],
};

export default function App() {
  return <Form schema={schema} uiSchema={uiSchema} validator={validator} />;
}
```

If a guaranteed fixed order is only important for some fields, you can insert a wildcard `"*"` item in your `ui:order` definition. All fields that are not referenced explicitly anywhere in the list will be rendered at that point:

```ts
import { UiSchema } from '@rjsf/utils';

const uiSchema: UiSchema = {
  'ui:order': ['bar', '*'],
};
```

A property the list leaves out is never hidden. Without a `"*"`, the properties it doesn't name render after the ones it does, as if it ended with `"*"`, and a warning names the uiSchema entry and the declared properties it leaves out. A key held under `additionalProperties`, which an order written for the declared properties can't know about, goes there too, without a warning. A name in the list that the object doesn't have is skipped, a property listed twice renders at its first entry, and only the first `"*"` places the unlisted properties.

## Additional and pattern properties

The `additionalProperties` keyword allows the user to add properties with arbitrary key names. Set this keyword equal to a schema object:

```tsx
import Form from '@rjsf/core';
import { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  type: 'object',
  properties: {
    name: {
      type: 'string',
    },
  },
  additionalProperties: {
    type: 'number',
    enum: [1, 2, 3],
  },
};

export default function App() {
  return <Form schema={schema} validator={validator} />;
}
```

In this way, an add button for new properties is shown by default.
It is titled after the object's title, or its name where it has no title, such as `Add Address`, through the translatable string `AddNamedButton`, in which `%1` is that title or name. An empty `ui:title` or `title` counts as none, so it falls through to the next one, as the object's heading does; an object with neither keeps the theme's default title, `Add Item`. If you translate RJSF's strings with a custom [`translateString`](../api-reference/form-props.md#translatestring), translate it as well. A title it returns empty is left off, so the button keeps its default title.

You can also define `uiSchema` options for `additionalProperties` by setting the `additionalProperties` attribute in the `uiSchema`.

The `patternProperties` keyword allows the user to add properties with names that match one or more of the specified regular expressions

```tsx
import Form from '@rjsf/core';
import { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  type: 'object',
  properties: {
    name: {
      type: 'string',
    },
  },
  patternProperties: {
    '^foo+$': {
      type: 'number',
      enum: [1, 2, 3],
    },
  },
};

export default function App() {
  return <Form schema={schema} validator={validator} />;
}
```

Also in this case, an add button for new properties is shown by default.
A property added under a name one of the patterns matches is seeded from that pattern, so its field starts out holding the pattern's `const` or `default`, falling back to the starting value its type calls for — `{}`, `[]`, `0`, `false`, `null`, or the `New Value` string.
The add button has to pick that seed before the user has picked the name, so renaming a property that still holds its seed onto a name another subschema describes seeds it again from that one, and a value the user has entered is kept whatever the rename does to it.
A pattern that constrains the value without naming a `type`, such as one that is only a `format` or a length, leaves the key to take its type from the value it holds, the way `additionalProperties` does, so the property renders as a field for that value with the pattern's constraint kept.
A pattern that is only an `enum` takes the type its values have, so an `enum` of numbers renders as a numeric select rather than a textual one.
A pattern of `false` rejects every value a key could hold, so a key it matches renders the way a forbidden key does below.
Where several patterns match a key, they describe it together, and a `false` among them forbids it however permissive the others are.
A pattern is matched the way a validator compiles it, with the `u` flag, so a unicode property escape such as `\p{Lu}` matches the characters it names rather than that text, and the keys the form describes through a pattern are the keys validation accepts.

A key that matches none of the patterns is a property the object allows all the same, unless `additionalProperties: false` forbids it, since a schema that says nothing about its additional properties accepts any of them.
Such a key renders as a field for whatever value it holds, the way a key does under `additionalProperties: true`, so renaming a key to a name the patterns don't match leaves its value visible and editable.
A key the object forbids, through `additionalProperties: false`, `unevaluatedProperties: false` or a `false` pattern, has no schema to render its value with, so its row says instead that the key is not allowed whenever the data holds it, from the first render on and right after a rename, without waiting for validation; the message is the `AdditionalPropertyKeyNotAllowed` string, which a `translateString` override can reword or translate.
That includes the `newKey` the add button names a property by where no `propertyNames.enum` offers a name the patterns match, so a new row says its key is not allowed until it is renamed to one they do.
The key input is the control the message is about, so it is marked `aria-invalid` and described by the row's errors; an allowed key's input stays unmarked while its row shows errors about its value.
The message shows in a `readonly` or `disabled` form too, since the data still holds a key the schema rejects.
A key the selected `anyOf`/`oneOf` option declares as a property of its own is that option's to render rather than an additional property, so it takes no second field beside the one the option renders for it.
An option declares a key through its own `properties`, through a `$ref` or an `allOf` it is composed of, or through the `then`/`else` branch its condition takes for the data in hand.
Every other key is an additional property of the object and the selected option together: the option's `additionalProperties`, `unevaluatedProperties` and `patternProperties` describe it beside the object's own, a key either forbids is forbidden, and a key the option allows without describing it renders as the object's keyword describes it.
Where the selected option offers options of its own, it renders a field of its own beside them, and that field renders the additional properties of the object, the option and the option it selects together, with the add button.
Where the object or the option takes extra keys, switching to an option that does not declare a key the data holds therefore turns it into an additional property, with its key input and remove button.
Where `additionalProperties: false` does forbid it, the key has no subschema to render with and the property renders as the empty field a validation error accompanies.
An `unevaluatedProperties` answers for the same keys where the object names no `additionalProperties` to evaluate them: a `false` forbids them, so it renders them the same way, and a schema describes what they may hold, so they render as the field it calls for, exactly as an `additionalProperties` schema's keys do.
Beside any `additionalProperties`, `true` and a schema alike, it has nothing left to say and no say in how the key renders.
An object whose only such keyword is an `unevaluatedProperties` takes extra keys as much as one naming `additionalProperties` or `patternProperties` does, so the keys its form data holds render and its add button is shown.
The form reads the keyword whatever JSON Schema draft the validator is configured for, while the default `@rjsf/validator-ajv8` instance is a draft-07 AJV, which ignores it: a schema that relies on it should be validated by one that reads it too, the validator of `@rjsf/validator-ajv8/2019` or `@rjsf/validator-ajv8/2020`, so that the names the form forbids are the ones validation rejects; see [JSON Schema versions](./versions.md).
Where the object names neither `additionalProperties` nor `unevaluatedProperties`, a form that sets `omitExtraData` drops a pattern-unmatched key all the same, unless its [`additionalPropertiesWhenAbsent`](#objects-naming-no-additionalproperties) is `'allow'`: that option keeps only the data a schema describes, and patterns describe no key they don't match, so the property is pruned on submit — or on the next change with `liveOmit` — however editable its field was.
Either keyword spelled out, `true` included, describes those keys, so `omitExtraData` keeps them; it reads the two with the same precedence the rest of the form does, so a key an `unevaluatedProperties` describes is kept only where no `additionalProperties` evaluates it.

### Objects naming no `additionalProperties`

JSON Schema reads an object that names neither `additionalProperties` nor `unevaluatedProperties` as taking any key its `properties` and `patternProperties` leave over, as `additionalProperties: true` does.
By default the form does not follow it: an object naming none of `additionalProperties`, `unevaluatedProperties` and `patternProperties` gets no add button and renders none of the extra keys of its data, and `omitExtraData` drops every key no property or pattern names.
Set the `Form`'s [`additionalPropertiesWhenAbsent`](../api-reference/form-props.md#additionalpropertieswhenabsent) prop to `'allow'` to have the form read the schema as the spec does:

```tsx
import Form from '@rjsf/core';
import { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  type: 'object',
  properties: {
    name: { type: 'string' },
  },
};

export default function App() {
  return <Form schema={schema} validator={validator} additionalPropertiesWhenAbsent='allow' />;
}
```

The object then gets an add button, the extra keys of its data render with their key input and remove button, each as a field for the value it holds, and `omitExtraData` keeps them, exactly as under `additionalProperties: true`.
A schema that names a keyword is read as it stands either way, so an `additionalProperties: false` or an `unevaluatedProperties: false` still closes the object.
A schema that is no object, an untyped `{}` included, gets no add button, nor does one whose `const` or `enum` pins the whole value.

An object `anyOf`/`oneOf` union, such as `{ type: 'object', oneOf: [...] }`, takes extra keys too, so under `'allow'` it renders its own field beside the option it shows, with its title and add button; the option shows only its own properties.
The union is read joined with the option it shows, so where that option names `additionalProperties: false` it takes no extra key and renders as it does under `'forbid'`.
To keep such a union closed, give it `additionalProperties: false`, or hide its add button with the [`expandable` option](#expandable-option).

### Constraining key names with `propertyNames`

The `propertyNames` keyword constrains the names a key may take.
When it enumerates those names, the key is rendered as a dropdown of the allowed names instead of a free-text input, so the user can only pick a name the schema accepts.

```tsx
import Form from '@rjsf/core';
import { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  type: 'object',
  additionalProperties: {
    type: 'boolean',
  },
  propertyNames: {
    enum: ['darkMode', 'betaBanner', 'offlineCache'],
  },
};

export default function App() {
  return <Form schema={schema} validator={validator} />;
}
```

A name another key already holds is left out of the dropdown, since two properties cannot share a name, and the add button creates the new property under the first allowed name that is still free.
The exception is an object whose `patternProperties` have no `additionalProperties` schema beside them, where the add button prefers the first free name the schema describes, since a name no pattern matches is one nothing in the schema describes — or, under `additionalProperties: false`, one it forbids — and a name matched only by a pattern of `false` is one it forbids too.
Once every allowed name is taken the add button is hidden, the way it is at the `maxProperties` limit, since any further property could only be added under a name the schema rejects.
The `propertyNames` schema may be a `$ref` or an `allOf`; it is resolved before its `enum` is read.
Any other `propertyNames` schema, such as one constraining names by `pattern` or `maxLength`, leaves the free-text key input in place and is enforced by validation alone.

### `expandable` option

You can turn support for `additionalProperties` and `patternProperties` off with the `expandable` option in `uiSchema`:

```ts
import { UiSchema } from '@rjsf/utils';

const uiSchema: UiSchema = {
  'ui:options': {
    expandable: false,
  },
};
```
