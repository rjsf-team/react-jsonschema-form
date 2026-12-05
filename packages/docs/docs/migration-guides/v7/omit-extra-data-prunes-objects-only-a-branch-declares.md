---
title: omitExtraData prunes an object property only a branch declares
description: "`omitExtraData()` kept the whole value of a property only a `then`, `else` or `dependencies` schema declares as an object, where its parent takes extra keys or declares it untyped, and now drops the keys that object doesn't declare. Update expected data."
packages: ['@rjsf/core', '@rjsf/utils']
uses: [form-props, utils-api]
schema: [defaults, additional-properties]
affects: [data]
---

## Detect

- A property that only a `then`, an `else` or a `dependencies` schema declares as an object, where either:
  - the object holding it takes extra keys, such as with `additionalProperties: true`, and doesn't declare the property itself; or
  - the object holding it declares the property with no type, such as `{}` or `true`.
- Data that holds keys in that property's value which the branch's object doesn't name in its `properties`.

## Change

The form renders such a property through the object the branch declares, with a field for each key its `properties` name and none for the others. `omitExtraData()` now keeps what those fields render, as it does for a property the parent declares itself. Before, it kept the property's whole value, as an extra key of the parent.

```ts
import { createSchemaUtils } from '@rjsf/utils';
import type { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  type: 'object',
  additionalProperties: true,
  properties: { k: { type: 'string' } },
  if: { properties: { k: { const: 'a' } } },
  then: { properties: { c: { type: 'object', properties: { a: { type: 'string' } } } } },
};
createSchemaUtils({ validator }, schema).omitExtraData(schema, { k: 'a', c: { a: 'x', z: 1 } });
// Before: { k: 'a', c: { a: 'x', z: 1 } }
// After: { k: 'a', c: { a: 'x' } }
```

The same happens where the parent declares `c: {}` and takes no extra keys. A key the branch's object lists in `required` is kept.

To keep the keys, declare them in the branch's object, or give that object `additionalProperties: true`.

## Verify

- The keys the branch's object declares are kept as before.
- A property only a branch declares as an array, or under a parent that takes no extra keys, was pruned before too and is unchanged.
