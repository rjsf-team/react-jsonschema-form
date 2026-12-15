---
title: A property a branch sets to false keeps its control
description: 'A typed property that a `then`, `else`, `dependencies` entry or `allOf` entry set to `false` rendered nothing; it now keeps its control, as for `not: {}`. To hide it while a condition holds, declare it only in the branch that allows it.'
packages: ['@rjsf/core', '@rjsf/utils']
uses: [form, utils-api]
schema: [defaults]
affects: [appearance, data]
---

## Detect

- In your schema, an object that declares a property with a type in its `properties`, and whose `then`, `else`, `dependencies` entry, the `oneOf` option a `dependencies` entry picks, or `allOf` entry sets that property to `false`, such as `"else": { "properties": { "x": false } }`.
- On the rendered page, the property's control shows while the branch applies. v6 rendered nothing for it.
- In your code, `retrieveSchema()` returns the property's own schema with `not: {}` beside its keywords, where v6 returned `false`.

## Change

The branch adds `false` to the property's own schema, as a `$ref` to `false` or `not: {}` written there already did, so the property keeps its type and its control. To hide the property while the condition holds, declare it only in the branch that allows it:

```diff
 {
   "type": "object",
-  "properties": { "m": { "type": "string" }, "x": { "type": "string" } },
+  "properties": { "m": { "type": "string" } },
   "if": { "properties": { "m": { "const": "on" } }, "required": ["m"] },
-  "else": { "properties": { "x": false } }
+  "then": { "properties": { "x": { "type": "string" } } }
 }
```

## Verify

- While the branch applies, the property shows its control, empty or holding its value, and an error on submit for any value it holds. With the change above, it renders nothing while the branch doesn't declare it.
- Under [omitExtraData](../../api-reference/form-props.md#omitextradata), a value whose own change can leave the branch, such as one the object's `if` reads, is kept and blocks the submit until the user corrects it. A value the branch rejects whatever it is, such as one an `if` reading another property rejects, is dropped on submit.
- A property with no type of its own, or one declared `false`, still renders nothing.
