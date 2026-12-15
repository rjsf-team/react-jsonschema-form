---
title: omitExtraData drops a rejected value the form shows no control for
description: '`omitExtraData` kept a value its schema rejects where the form rendered no control for it, such as an untyped field whose `then` is `false`, so the submit failed for good; it now drops it. Give the field a type to keep the value and its error.'
packages: ['@rjsf/core', '@rjsf/utils']
uses: [form-props, utils-api]
schema: [type-lists]
affects: [data]
---

## Detect

- In your schema, a field with no type of its own whose `then` or `else` is `false` or a `$ref` to `false`, such as `{ "if": { "const": "b" }, "then": false }`.
- In your schema, an object whose `if` reads one of its properties and whose `then` or `else` sets that property to `false` in place, such as `"then": { "properties": { "s": false } }`.
- In your schema, a field whose `if` is `true` or `{}` and whose `then` is `false`, or whose `if` is `false` and whose `else` is `false`.
- A `Form` that sets [omitExtraData](../../api-reference/form-props.md#omitextradata), or a call to `omitExtraData()`, with data holding a value such a schema rejects. v6 kept the value, so the submit failed with its error in the error list and no control to correct it with. The form now submits without the value.

## Change

To keep the value and have the form report it, give the field a type, so the form renders a control the user can correct the value with. For a property an `if` of its object makes `false`, write the branch as `{ "not": {} }`, which keeps the property's type:

```diff
 {
   "type": "object",
   "properties": {
-    "code": { "if": { "const": "b" }, "then": false },
+    "code": { "type": "string", "if": { "const": "b" }, "then": false },
     "s": { "type": "string" }
   },
   "if": { "properties": { "s": { "const": "b" } }, "required": ["s"] },
-  "then": { "properties": { "s": false } }
+  "then": { "properties": { "s": { "not": {} } } }
 }
```

A field whose `if` every value meets, or none does, and whose branch for it is `false` allows no value whatever it holds. Declare it `false` if that is what it means, or correct its `if`.

## Verify

- With such a value in the data, the field shows its control and its error, and the form blocks the submit until the user changes the value.
- An array item keeps its value whether or not it has a type, since its row can be removed.
- A `ui:field` or the fallback UI under `useFallbackUiForUnsupportedType` still renders for a field with no type whose own value its schema rejects, but `omitExtraData` drops that value on submit.
