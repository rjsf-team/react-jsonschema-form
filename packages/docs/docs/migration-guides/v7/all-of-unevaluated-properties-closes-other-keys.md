---
title: An allOf entry's unevaluatedProperties false closes the keys the entry doesn't declare
description: "An `allOf` entry's `unevaluatedProperties: false` was ignored, so the form rendered properties the validator rejects; it now reads as the `additionalProperties` it equals, leaving them out. Move the keyword to the schema holding the `allOf` to keep them."
packages: ['@rjsf/core', '@rjsf/utils']
uses: [form, utils-api]
schema: [additional-properties, defaults]
affects: [data, appearance]
---

## Detect

- In your schema: an `allOf` entry that holds `unevaluatedProperties: false` or a schema, beside no `additionalProperties` of its own. A `then` or `else` the data takes, a `dependencies` schema the data applies, and a parent's `allOf` entry, `then` or `else` declaring the property that holds `unevaluatedProperties: false`, are read the same way.
- On the rendered page: properties the other entries or the schema itself declare no longer render.
- In your tests or stored values: the form data such a form starts with, or a `retrieveSchema()` or `getDefaultFormState()` result for it.

## Change

An entry's `unevaluatedProperties` sees only the keys that entry declares, so a validator rejects every other key, but the form still rendered the properties the other entries and the schema itself declare ([#5958](https://github.com/rjsf-team/react-jsonschema-form/issues/5958)). The form and `retrieveSchema()` now read such an entry as the `additionalProperties` it equals. With the schema in the diff below, the form rendered `own` and `a` and now renders only `a`, and `retrieveSchema()` returns `additionalProperties: false` in place of `unevaluatedProperties: false`.

- Where the keyword holds a schema, a property of another entry that the schema can't be met by is left out the same way.
- An entry holding `unevaluatedProperties: false` beside an `anyOf`, `oneOf`, `if` or schema `dependencies` of its own keeps the keyword. The properties, the `patternProperties` and the `additionalProperties` of the schema and the other entries that none of those declare are left out the same way.
- Each `anyOf`/`oneOf` option the form builds by merging the field's own list with an entry's, or with a `then`'s or `else`'s, is read the same way. A key that an entry beside it, or that `then` or `else`, rejects is left out of the option, along with an `additionalProperties: true` the option holds.
- Where the keyword is `false`, every option of the field is read the same way, merged or not. So are the field's own properties beside a `then`, `else`, `dependencies` schema or parent's declaration of the property holding it.
- A property the `if` of a taken `then` or `else` reads, and the key of a `dependencies` schema the data applies, stay where any such branch or schema closes them, so the user can change the data that took it. That holds for a parent's `then` or `else` closing a property too, for the keys its `if` reads under that property, and where two closing branches each read a key the other rejects. Where only `additionalProperties` takes such a key, it stays, and so do every extra key and the add button. A pattern taking such a key stays too. An `allOf` entry, which applies whatever the data, still leaves them out.
- An option of a `dependencies` schema's `anyOf`, or of a `oneOf` none of whose options declares the dependency's key, closes the object only where every option of that list closes it too, and leaves in place the keys the other options declare, since the data can switch to them. A `then`, `else`, other dependency or `allOf` entry that closes the object still leaves those keys out.
- A property left out, or merged to `false`, no longer takes its `default`, so the starting data changes with it. With `"default": "x"` on `own` below, the form started with `{ "own": "x" }` and now starts with `{}`, and so does what `getDefaultFormState()` returns.

Update the tests and stored values that expect the earlier starting data. To keep the other properties, move the keyword to the schema holding the `allOf`, where it sees every entry's keys:

```diff
 {
   "type": "object",
   "properties": { "own": { "type": "string" } },
-  "allOf": [{ "properties": { "a": { "type": "string" } }, "unevaluatedProperties": false }]
+  "unevaluatedProperties": false,
+  "allOf": [{ "properties": { "a": { "type": "string" } } }]
 }
```

## Verify

- The form renders the properties the validator accepts, and none it rejects.
- The starting data holds no `default` of a property the entry closes.
