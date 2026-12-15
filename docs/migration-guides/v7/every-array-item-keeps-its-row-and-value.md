---
title: Every array item keeps its row and its value
description: '`omitExtraData` dropped the items past a `false` `additionalItems` or `unevaluatedItems`; every item now keeps its row, value and error, and no Add button shows where an added item would allow no value. Remove such items, or allow them.'
packages: ['@rjsf/core', '@rjsf/utils']
uses: [form-props, utils-api]
schema: [arrays]
affects: [data, appearance]
related: [typed-field-that-allows-no-value-renders-nothing, omit-extra-data-drops-a-rejected-value-no-control-shows]
---

## Detect

- In your schema, a tuple whose `additionalItems` or `unevaluatedItems` is `false`, such as `{ "type": "array", "items": [{ "type": "string" }], "additionalItems": false }`, with data holding more items than the tuple has positions.
- A `Form` that sets [omitExtraData](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/form-props#omitextradata), or a call to `omitExtraData()`, with such data. v6 dropped the items past the tuple, so the form submitted without them. They are now kept, and the form blocks the submit with an error on each of them.
- In your schema, an array item whose schema allows no value, such as `"items": false`, a `false` tuple position, or an `items` that a `then` sets to `false` or `not: {}`. v6 rendered an empty row for an item that is `false`. The row now shows the unsupported-field message, its `ui:field` or the fallback UI under `useFallbackUiForUnsupportedType`, or the control of the type the item's own schema gives it, with its error.
- In your schema, an array whose `items`, or whose items past its tuple, are `false`, a `$ref` to `false`, `not: {}` or `not: true`, or have an `allOf` entry that is `false`, such as `"items": { "type": "string", "not": {} }` or an `"additionalItems": { "not": {} }` past a tuple `items`, or an `items` that a `then` or an `allOf` entry of the array sets to `false`. v6 offered an Add button for each of these, though no row it added could be valid. No Add button, nor Copy, shows now, as none did for `"additionalItems": false`. The rows the data already holds keep their Remove button. Items whose every `anyOf`/`oneOf` option allows no value still offer Add and Copy.
- In your schema, a tuple `items` whose `additionalItems` is a `$ref` that resolves to no schema, because its definition is missing or its `$ref`s form a cycle, such as `"additionalItems": { "$ref": "#/$defs/Missing" }`. v6 rendered the tuple and its Add button. The form now throws on render, as it already did for such a `$ref` as a list's `items`, and as it does for the `items` beside `prefixItems`.

## Change

Remove the items your schema doesn't allow from the data you pass the form, or allow them past the tuple:

```diff
 {
   "type": "array",
   "items": [{ "type": "string" }],
-  "additionalItems": false
+  "additionalItems": { "type": "string" }
 }
```

Point a `$ref` for the items past a tuple at a definition the schema holds:

```diff
 {
   "type": "array",
   "items": [{ "type": "string" }],
-  "additionalItems": { "$ref": "#/$defs/Missing" }
+  "additionalItems": { "$ref": "#/$defs/Extra" },
+  "$defs": { "Extra": { "type": "string" } }
 }
```

Where your users need to add items, give the items a schema that allows a value:

```diff
 {
   "type": "array",
-  "items": { "type": "string", "not": {} }
+  "items": { "type": "string" }
 }
```

## Verify

- An item past a tuple whose `additionalItems` or `unevaluatedItems` is `false` renders in its own row with its error and a Remove button, and the form submits once the user removes it.
- Under `omitExtraData`, every item the data holds is kept, none is turned into `null`, and the submit fails until the user removes or corrects the items the schema rejects.
- An item whose schema allows no value shows its control or the unsupported-field message rather than an empty row.
- An array whose items, or whose items past its tuple, are `false`, a `$ref` to `false`, `not: {}` or `not: true`, or have an `allOf` entry that is `false`, shows no Add or Copy button, and each row the data already holds still has its Remove button.
- A tuple whose items past it are a `$ref` to a definition the schema holds renders without throwing.
