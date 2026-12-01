---
title: A default an ancestor declares picks the anyOf or oneOf option
description: "A field with `anyOf`/`oneOf` options whose value only an enclosing object's `default` gives started from the option matching no data, usually the first; it now starts from the option the value matches. Change the `default`, or give the field one."
packages: ['@rjsf/core', '@rjsf/utils']
uses: [form, utils-api]
schema: [any-of-one-of, defaults]
affects: [data]
related: [switch-from-null-option-restores-default, constant-options-start-from-an-ancestor-default-constant]
---

## Detect

- In your schema: a field with `anyOf` or `oneOf` options and no `default` of its own, inside an object whose `default` gives it a value that the field's `type` can hold, its own `type` or one an `allOf` or an `if` gives it.
- In your schema: an object field with `anyOf` or `oneOf` options and a `const` of its own.
- In your form data: no value for that field.
- In your tests or stored values: the form data such a form starts with, or a `getDefaultFormState()` result for it.

## Change

Under the default `nestedDefaultsPrecedence: 'descendantWins'`, such a field started from the option that matches no data, usually the first, and a value that option doesn't hold was dropped. It now starts from the option the value matches, as it does with the value as its own `default`, in the form data or in an array's `default` ([#5944](https://github.com/rjsf-team/react-jsonschema-form/issues/5944)). With this schema and no `formData`, the form started as `{ "pet": { "kind": "cat" } }` and now starts as `{ "pet": { "kind": "dog" } }`:

```json
{
  "type": "object",
  "default": { "pet": { "kind": "dog" } },
  "properties": {
    "pet": {
      "oneOf": [
        { "type": "object", "properties": { "kind": { "const": "cat" } } },
        { "type": "object", "properties": { "kind": { "const": "dog" } } }
      ]
    }
  }
}
```

The option's own defaults still win over the ancestor's, key by key, and an option's default for a key the ancestor leaves out is now filled in beside them.

An object field's own `const` picks the option the same way, over a `default` of the field's own. `{ "type": "object", "const": { "kind": "dog" }, "oneOf": [...] }` with the options above started as `{ "kind": "cat" }`, which the `const` rejects, and now starts as `{ "kind": "dog" }`.

Where a `ui:initialValue` takes the place of either, the option its value matches is the one picked.

Update the tests and stored values that expect the earlier starting data. To start from another option, change the `default`, or give the field one of its own:

```diff
-"default": { "pet": { "kind": "dog" } },
+"default": { "pet": { "kind": "cat" } },
```

## Verify

- The form starts on the option the ancestor's `default`, the field's `const` or its `ui:initialValue` matches, with that value kept.
- Keys the option's own defaults give are filled in beside the ancestor's.
