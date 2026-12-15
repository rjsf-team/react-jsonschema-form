---
title: omitExtraData drops a rejected value of a field with no type
description: '`omitExtraData` kept a value its schema rejects where the field has no type, so no control rendered for it and the submit failed for good; it now drops it. Give the field a type to keep the value and its error.'
packages: ['@rjsf/core', '@rjsf/utils']
uses: [form-props, utils-api]
schema: [type-lists]
affects: [data]
---

## Detect

- In your schema, a field with no type of its own whose `then` or `else` is `false` or a `$ref` to `false`, such as `{ "if": { "const": "b" }, "then": false }`, or a property with no type of its own that an `if`, a `dependencies` entry or an `anyOf`/`oneOf` option of its object sets to `false`.
- In your schema, a field whose `if` is `true` or `{}` and whose `then` is `false`, or whose `if` is `false` and whose `else` is `false`.
- A `Form` that sets [omitExtraData](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/form-props#omitextradata), or a call to `omitExtraData()`, with data holding a value such a schema rejects. v6 kept the value, so the submit failed with its error in the error list and no control to correct it with. The form now submits without the value.

## Change

To keep the value and have the form report it, give the field a type, so the form renders a control the user can correct the value with:

```diff
 {
   "type": "object",
   "properties": {
-    "code": { "if": { "const": "b" }, "then": false }
+    "code": { "type": "string", "if": { "const": "b" }, "then": false }
   }
 }
```

A field whose `if` every value meets, or none does, and whose branch for it is `false` allows no value whatever it holds. Declare it `false` if that is what it means, or correct its `if`.

## Verify

- With such a value in the data, a field with a type shows its control and its error, and the form blocks the submit until the user changes the value.
- An array item keeps its value whatever its schema allows, whether or not it has a type, since its row can be removed. See [Every array item keeps its row and its value](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/every-array-item-keeps-its-row-and-value.md).
- A `ui:field` or the fallback UI under `useFallbackUiForUnsupportedType` still renders for a field with no type whose own value its schema rejects, but `omitExtraData` drops that value on submit.
