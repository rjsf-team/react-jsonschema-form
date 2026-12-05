---
title: omitExtraData keeps an optional object whose required key comes from a merged schema
description: "`omitExtraData()` dropped an optional object holding only empty values unless its own `required` named one of them, and now keeps it where an `allOf` entry, a `then`/`else`, a `dependencies` or `dependentSchemas` entry, or the option shown requires one. Update expected data."
packages: ['@rjsf/core', '@rjsf/utils']
uses: [form-props, utils-api]
schema: [any-of-one-of, defaults]
affects: [data]
---

## Detect

- `Form` with the `omitExtraData` prop, or a call to `omitExtraData()` or `SchemaUtils.omitExtraData()`.
- An optional object property whose `required` comes from an `allOf` entry, a `then`/`else`, a `dependencies` or `dependentSchemas` entry, or the `anyOf`/`oneOf` option the field shows, rather than from the object itself.
- Data where that object holds only empty values, such as `{ inner: { c: '' } }`.

## Change

`omitExtraData()` reads the `required` of an object as the field renders it, with its `allOf` entries, the `then`/`else` and `dependencies` entries the data applies, and its shown option merged in. An optional object holding only empty values is kept when that `required` names one of them, as it already was when the object's own `required` did. Before, a `required` from any of those merged schemas was not read, so the object was dropped.

```ts
import { createSchemaUtils } from '@rjsf/utils';
import type { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  type: 'object',
  properties: {
    inner: { type: 'object', properties: { c: { type: 'string' } }, allOf: [{ required: ['c'] }] },
  },
};
createSchemaUtils({ validator }, schema).omitExtraData(schema, { inner: { c: '' } });
// Before: {}
// After: { inner: { c: '' } }
```

Update tests and submit handlers that expect the object to be gone.

## Verify

- An optional object of empty values whose own `required` names none of them, and no merged schema's does, is still dropped.
- The kept object validates as it did before the omit.
