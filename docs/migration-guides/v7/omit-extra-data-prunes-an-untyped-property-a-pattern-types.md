---
title: omitExtraData drops the keys a pattern's schema for an untyped property doesn't declare
description: "`omitExtraData()` kept the whole value of a property declared with no type, such as `{}`, where a `patternProperties` entry matching it declares an object, though only its fields render, and now drops the keys it doesn't declare. Update expected data."
packages: ['@rjsf/core', '@rjsf/utils']
uses: [form-props, utils-api]
schema: [additional-properties]
affects: [data]
---

## Detect

- An object property declared with no type: `{}`, `true`, or only annotations such as `description`.
- A `patternProperties` entry of the same object matching the property's name, whose schema is an object with `properties`.
- Data holding keys in that property that the pattern's schema doesn't declare.

## Change

The form renders the property by the merge of its declaration and the pattern, so only the fields the pattern's object declares. `omitExtraData()` now keeps what that field keeps, as it does for a property declared with a type. Before, the untyped declaration kept the whole value, so the keys no field renders were kept.

```ts
import { createSchemaUtils } from '@rjsf/utils';
import type { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  type: 'object',
  properties: {
    p: {
      type: 'object',
      properties: { q: {} },
      patternProperties: { '^q': { type: 'object', properties: { r: { type: 'string' } } } },
    },
  },
};
createSchemaUtils({ validator }, schema).omitExtraData(schema, { p: { q: { r: 'x', z: 'y' } } });
// Before: { p: { q: { r: 'x', z: 'y' } } }
// After: { p: { q: { r: 'x' } } }
```

To keep the keys, declare them in the pattern's schema, or give the property a schema of its own that declares them.

## Verify

- The keys the pattern's schema declares are kept as before.
- A property declared with a type keeps the keys its own `properties` declare.
