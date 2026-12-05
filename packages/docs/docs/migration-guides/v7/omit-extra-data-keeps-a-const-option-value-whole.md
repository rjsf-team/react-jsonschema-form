---
title: omitExtraData keeps the whole value of an option holding an object const
description: "`omitExtraData()` dropped the keys of an `anyOf`/`oneOf` option's object `const` that the field beside it doesn't declare, and now keeps the value whole. Update expected data."
packages: ['@rjsf/core', '@rjsf/utils']
uses: [form-props, utils-api]
schema: [any-of-one-of]
affects: [data]
---

## Detect

- `Form` with the `omitExtraData` prop, or a call to `omitExtraData()` or `SchemaUtils.omitExtraData()`.
- An object with `anyOf` or `oneOf` options where an option holds a `const` that is an object.
- Data matching that `const`, holding keys the object beside the options doesn't declare.

## Change

An option holding an object `const` accepts that value whole, so `omitExtraData()` keeps the value whole where the field shows the option. Before, it dropped the keys the object beside the options doesn't declare, which left a value the `const` rejects.

```ts
import { createSchemaUtils } from '@rjsf/utils';
import type { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  type: 'object',
  properties: { k: { type: 'string' } },
  oneOf: [{ const: { k: 'a', x: 1 } }, { properties: { b: { type: 'string' } }, required: ['b'] }],
};
createSchemaUtils({ validator }, schema).omitExtraData(schema, { k: 'a', x: 1 });
// Before: { k: 'a' }
// After: { k: 'a', x: 1 }
```

Update tests and submit handlers that expect the keys to be gone.

## Verify

- The omitted data still validates against the option the field shows.
