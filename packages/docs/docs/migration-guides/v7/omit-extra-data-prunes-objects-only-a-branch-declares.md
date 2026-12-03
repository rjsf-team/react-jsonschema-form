---
title: omitExtraData prunes an object property only a branch declares
description: "`omitExtraData()` kept the whole value of an object property that only a `then`, `else` or `dependencies` schema declares, where its parent takes extra keys, and now drops the keys that object doesn't declare. Update expected data."
packages: ['@rjsf/core', '@rjsf/utils']
uses: [form-props, utils-api]
schema: [defaults, additional-properties]
affects: [data]
---

## Detect

- An object whose `additionalProperties` takes extra keys, such as `true`.
- A property of it that only a `then`, an `else` or a `dependencies` schema declares, as an object.
- Data that holds keys in that property's value which its `properties` don't name.

## Change

The form renders such a property through the object the branch declares, with a field for each key its `properties` name and none for the others. `omitExtraData()` now keeps what those fields render, as it does for a property the parent declares itself. Before, it kept the property's whole value, as an extra key of the parent.

```ts
const schema: RJSFSchema = {
  type: 'object',
  additionalProperties: true,
  properties: { k: { type: 'string' } },
  if: { properties: { k: { const: 'a' } } },
  then: { properties: { c: { type: 'object', properties: { a: { type: 'string' } } } } },
};
omitExtraData({ validator }, schema, schema, { k: 'a', c: { a: 'x', z: 1 } });
// Before: { k: 'a', c: { a: 'x', z: 1 } }
// After: { k: 'a', c: { a: 'x' } }
```

To keep the keys, declare them in the branch's object, or give that object `additionalProperties: true`.

## Verify

- The keys the branch's object declares are kept as before.
- A property only a branch declares as an array, or under a parent that takes no extra keys, was pruned before too and is unchanged.
