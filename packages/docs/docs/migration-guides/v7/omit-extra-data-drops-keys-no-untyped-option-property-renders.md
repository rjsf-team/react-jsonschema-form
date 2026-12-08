---
title: omitExtraData drops the keys an untyped option property renders no field for
description: "`omitExtraData()` kept the keys of an object property that an `anyOf`/`oneOf` option redeclares with no type, such as `{}` or `true`, though no field renders them, and now drops them. Update expected data."
packages: ['@rjsf/core', '@rjsf/utils']
uses: [form-props, utils-api]
schema: [any-of-one-of]
affects: [data]
---

## Detect

- An object with an `anyOf`/`oneOf` option that redeclares one of the object's object properties.
- The option's schema for that property names no type: `{}`, `true`, a list's `items` alone, or only annotations such as `description`.
- Data holding keys in that property that the object's own schema for it doesn't declare.

## Change

The form renders the property through the object's own field, and renders nothing, or an unsupported field, for the option's schema of it. `omitExtraData()` now keeps what the object's field keeps of it, as it already did for a list property. Before, the option's schema kept the whole value, so the keys no field renders were kept.

```ts
import { createSchemaUtils } from '@rjsf/utils';
import type { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  type: 'object',
  properties: { o: { type: 'object', properties: { a: { type: 'number' } } } },
  oneOf: [{ properties: { o: {}, tag: { type: 'string' } } }],
};
createSchemaUtils({ validator }, schema).omitExtraData(schema, { o: { a: 1, b: 2 }, tag: 't' });
// Before: { o: { a: 1, b: 2 }, tag: 't' }
// After: { o: { a: 1 }, tag: 't' }
```

To keep the keys, declare them in the object's schema for the property, or give the option's schema a type and `properties` that declare them.

## Verify

- The keys the object's schema for the property declares are kept as before.
- An option property with a type keeps the keys its own `properties` declare.
