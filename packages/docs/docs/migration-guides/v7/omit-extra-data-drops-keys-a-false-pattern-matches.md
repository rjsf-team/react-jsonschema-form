---
title: omitExtraData drops a declared key a false pattern matches
description: "`omitExtraData()` kept the data of a key its object declares under `properties` where a `patternProperties` entry of `false` matches the key too, and now drops it, as no value of the key passes validation. Update expected data."
packages: ['@rjsf/core', '@rjsf/utils']
uses: [form-props, utils-api]
schema: [additional-properties]
affects: [data]
---

## Detect

- An object whose `patternProperties` holds a pattern mapped to `false`.
- A key of its `properties` that the pattern matches.

## Change

A key that a `false` pattern matches fails validation whatever its value, even where `properties` declares it, as both keywords apply to the key. `retrieveSchema()` already reads such a key as one no value meets, and `omitExtraData()` now drops its data, as it drops a property declared `false` or `{ not: {} }`. Before, it kept the data.

```ts
import { createSchemaUtils } from '@rjsf/utils';
import type { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  type: 'object',
  properties: { a: { type: 'string' }, x_1: { type: 'string' } },
  patternProperties: { '^x_': false },
};
createSchemaUtils({ validator }, schema).omitExtraData(schema, { a: 'k', x_1: 'v' });
// Before: { a: 'k', x_1: 'v' }
// After: { a: 'k' }
```

To keep the key, narrow the pattern so it doesn't match it, or remove the key from `properties` if it isn't meant to hold data.

## Verify

- The keys the `false` pattern doesn't match are kept as before.
