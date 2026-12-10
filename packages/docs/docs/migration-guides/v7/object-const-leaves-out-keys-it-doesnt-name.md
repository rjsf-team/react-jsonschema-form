---
title: An object const leaves out the defaults of keys it doesn't name
description: "A key an object `const` doesn't name used to start with its `default`, giving data the `const` rejects; it now starts without it unless the data or the object's `ui:initialValue` holds it. Pass the key's value in `formData` to start with it."
packages: ['@rjsf/core', '@rjsf/utils']
uses: [form, form-props, utils-api]
schema: [defaults, enums]
affects: [data]
related: [object-const-wins-over-defaults-beneath-it, optional-object-filled-only-by-const-starts-behind-add]
---

## Detect

- In your schema, an object `const`, on the field or an ancestor, beside a key it doesn't name that has a `default`: a declared property's, an `allOf` entry's, an `additionalProperties` default, a `default` of the object itself or of an object between it and the `const`, or the `false`, empty object or `minItems` items the form fills in for a boolean, object or array key it requires.
- In your tests or stored values, the starting data of such a form.
- In your code, a call to `getDefaultFormState()` with `includeUndefinedValues` on such an object, for a key it doesn't name with or without a default.

## Change

An object `const` is the object's whole value. A key it doesn't name used to start with its default all the same, so the form started with data the `const` rejects. Such a key now starts without it, whoever declares the key and wherever its default comes from. With this schema, the form started as `{ "p": { "k": "a", "other": "O" } }` and now starts as `{ "p": { "k": "a" } }`:

```json
{
  "type": "object",
  "properties": {
    "p": {
      "type": "object",
      "const": { "k": "a" },
      "properties": { "k": { "type": "string" }, "other": { "type": "string", "default": "O" } }
    }
  }
}
```

A key the form data or the object's own `ui:initialValue` holds a value for is still kept. A `ui:initialValue` set on an ancestor of the object doesn't keep it; set it on the object itself. Where the object already differs from the `const` through those, the `const` rejects it either way, so its other keys start with their defaults as beside no `const`. That includes a key only an `anyOf`/`oneOf` option of the object declares, which 6.11.1 left out even then beside the object's own `const`.

To start the form with the key's default, pass it in `formData`:

```diff
- <Form schema={schema} validator={validator} />
+ <Form schema={schema} validator={validator} formData={{ p: { k: 'a', other: 'O' } }} />
```

## Verify

- An object under a `const` starts with only the keys the `const` names, unless its data or its own `ui:initialValue` holds a value for others.
- `constAsDefaults: 'never'` still turns the `const` off, so every key starts with its default.
- A call to `getDefaultFormState()` with `includeUndefinedValues` no longer lists a key the `const` doesn't name, with or without a default, as `undefined`, which the `const` rejects as well.
- Under the Optional Data Controls, an optional object whose only other value was the default of a key its `const` doesn't name now starts behind its Add button.
