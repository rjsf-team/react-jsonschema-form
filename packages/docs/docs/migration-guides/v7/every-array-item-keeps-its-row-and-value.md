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
- A `Form` that sets [omitExtraData](../../api-reference/form-props.md#omitextradata), or a call to `omitExtraData()`, with such data. v6 dropped the items past the tuple, so the form submitted without them. They are now kept, and the form blocks the submit with an error on each of them.
- In your schema, an array item whose schema allows no value, such as `"items": false`, a `false` tuple position, or an `items` that a `then` sets to `false` or `not: {}`. v6 rendered an empty row for an item that is `false`. The row now shows the unsupported-field message, its `ui:field` or the fallback UI under `useFallbackUiForUnsupportedType`, or the control of the type the item's own schema gives it, with its error.
- In your schema, an array whose `items`, or whose items past its tuple, allow no value however it is spelled, such as `"items": { "type": "string", "not": {} }`, an `items` that is a `$ref` to `false` or has an `allOf` entry that is `false`, an `"additionalItems": { "not": {} }` past a tuple `items`, or an `items` that a `then` or an `allOf` entry of the array sets to `false`. v6 offered an Add button for each of these, though no row it added could be valid. No Add button, nor Copy, shows now, as none did for `"additionalItems": false`. The rows the data already holds keep their Remove button.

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
- An array whose items, or whose items past its tuple, allow no value shows no Add or Copy button, whatever spells it, and each row the data already holds still has its Remove button.
