---
title: A shorter tuple in a then or else keeps the field's items past it
description: "A tuple a `then`, `else` or `dependencies` schema declares for an array used to cut the array's own longer tuple to its length, and now the two are met position by position. Close the branch's tuple with `additionalItems: false` to keep the shorter form."
packages: ['@rjsf/core', '@rjsf/utils']
uses: [form, utils-api]
schema: [arrays, defaults]
affects: [data, appearance]
---

## Detect

- In your schema: an array field with a tuple, `items` as a list or `prefixItems`, and a `then`, `else` or `dependencies` schema declaring a shorter tuple for it under the same keyword, on the field or on a parent object, as `then: { properties: { p: { items: [{ title: 'Short name' }] } } }`.
- In your code or tests: `retrieveSchema()` results for such a field, `getDefaultFormState()` results holding its default, or assertions on the rows it renders.
- On the rendered page: the field renders its own positions past the branch's tuple, where it rendered only the branch's.

## Change

Before, the branch's tuple replaced the field's own, so the form rendered and filled only the branch's positions, though the validator accepted items at the field's positions past them. Now the two tuples are met position by position. Each position keeps the constraints of both, and a position only the field declares also takes the branch's `additionalItems`, or its `items` beside `prefixItems`, where the branch declares one.

With this schema and the form data `{ mode: 'short' }`, `p` rendered one row, Short name, and `getDefaultFormState()` filled `p: [undefined]`. It now renders Short name and Age, and fills `p: [undefined, undefined]`:

```ts
const schema: RJSFSchema = {
  type: 'object',
  properties: {
    mode: { type: 'string', enum: ['short', 'long'] },
    p: { type: 'array', items: [{ type: 'string', title: 'Name' }, { type: 'number', title: 'Age' }] },
  },
  if: { properties: { mode: { const: 'short' } }, required: ['mode'] },
  then: { properties: { p: { items: [{ type: 'string', title: 'Short name' }] } } },
};
```

To keep the shorter tuple, close the branch's tuple with `additionalItems: false`, or with `items: false` beside `prefixItems`. The validator then rejects an item past it as well:

```diff
-  then: { properties: { p: { items: [{ type: 'string', title: 'Short name' }] } } },
+  then: { properties: { p: { items: [{ type: 'string', title: 'Short name' }], additionalItems: false } } },
```

## Verify

- The field renders the rows you expect under each branch, and `getDefaultFormState()` fills that many items.
- Each row keeps the constraints the field declares for its position beside those the branch adds.
