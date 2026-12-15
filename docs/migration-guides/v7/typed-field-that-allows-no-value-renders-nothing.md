---
title: A typed field that allows no value renders nothing
description: 'A field with a type whose schema allows no value, such as one a sibling sets to `not: {}`, kept its control; it now renders nothing unless its own value is the cause. Declare the field only where it allows a value, or drop the keyword that rejects every value.'
packages: ['@rjsf/core', '@rjsf/utils']
uses: [form, utils-api]
schema: [defaults, refs]
affects: [appearance, data]
related: [field-that-allows-no-value-renders-nothing, omit-extra-data-drops-a-rejected-value-no-control-shows, every-array-item-keeps-its-row-and-value]
---

## Detect

A field's type is the `type` it names, the one its keywords imply, such as `object` for a schema with `properties`, or `string` for one with an `enum`, or its `anyOf`/`oneOf` options.

- In your schema, a field with a type that is `{ "not": {} }`, `{ "not": true }`, a `$ref` to `false` or `{ "allOf": [false] }` beside its type, such as `{ "type": "string", "not": {} }`.
- In your schema, an object whose `if`, `dependencies` entry or `allOf` entry reading another property sets a typed property to one of those, such as `"then": { "properties": { "x": { "not": {} } } }`.
- In your schema, a typed field whose `if` is `true` or `{}` with a `then` that allows no value, or whose `if` is `false` with such an `else`.
- On the rendered page, the field's control no longer shows while its schema allows no value. v6 rendered the control. A `ui:required` on the field no longer reports it missing.
- On the rendered page, the field no longer starts with its `default` or `const` while it is hidden, and a value it held is dropped once a change of another field hides it. v6 filled and kept these values in the control it rendered.
- Under [omitExtraData](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/form-props#omitextradata), or in a call to `omitExtraData()` or `getUiRequiredErrorSchema()`, the field's value is dropped and its `ui:required` reports nothing.
- In your code, `getDefaultFormState()` fills no `default` or `const` for such a field the data lacks, beside an `anyOf`/`oneOf` option the object shows too, and for a property only that option gives a type, which its own `then` hides, even where a `title` or `description` outside the option names it.
- In your code, `retrieveSchema()` returns a typed property a branch sets to `false` as its own schema with `not: {}` beside its keywords, where v6 returned `false`, whether the object declares the property in place or through a `$ref` or an `allOf` entry. It reads the other order alike: a property the object declares `false` itself, which a branch or an `allOf` entry declares with keywords, is returned as that declaration with `not: {}`, where v6 returned `false`. An `anyOf`/`oneOf` option merged from two lists likewise holds a property one of the pair sets to `false` beside the other's declaration of it.

## Change

A field whose schema allows no value renders nothing, however that is spelled, as a property a branch sets to `false` did in v6. To keep the control while the condition holds, declare the property only in the branch that allows a value, or remove the keyword that rejects every value:

```diff
 {
   "type": "object",
-  "properties": { "m": { "type": "string" }, "x": { "type": "string" } },
+  "properties": { "m": { "type": "string" } },
   "if": { "properties": { "m": { "const": "on" } }, "required": ["m"] },
-  "else": { "properties": { "x": { "not": {} } } }
+  "then": { "properties": { "x": { "type": "string" } } }
 }
```

## Verify

- While the condition holds, the field renders nothing, its value is dropped on submit under `omitExtraData`, and a `ui:required` on it doesn't block the submit.
- Without `omitExtraData`, the form still submits while the condition holds: the field starts with none of its `default` or `const`, and a value typed into it before the condition turned on is dropped.
- A field whose own value is what its schema rejects, such as a value that makes its own `then` `false`, or that an `if` of its object reads to set it to `false`, keeps its control and its error, and the form blocks the submit until the user corrects the value.
- An object field whose data decides its schema, such as one with `"if": { "required": ["a"] }, "else": false`, keeps its control while it holds no value, so the user can fill it in.
- An array item keeps its control and its value whatever its schema allows, since the user can remove its row. See [Every array item keeps its row and its value](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/every-array-item-keeps-its-row-and-value.md).
