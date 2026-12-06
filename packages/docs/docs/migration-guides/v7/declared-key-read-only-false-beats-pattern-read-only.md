---
title: A key declared readOnly false stays editable under a read-only pattern or additionalProperties
description: "A key whose declaration says `readOnly: false` was read-only where a `patternProperties` entry or an `additionalProperties` schema reading it says `readOnly: true`, and now stays editable. Remove the `readOnly: false` to keep it read-only."
packages: ['@rjsf/core', '@rjsf/utils']
uses: [form, utils-api]
schema: [additional-properties]
affects: [experience, data]
related: [branch-declared-key-takes-additional-properties]
---

## Detect

- A key declared by name, in an object's `properties`, an `allOf` entry, or a `then`, `else`, `dependencies` or `dependentSchemas` schema, with `readOnly: false`.
- A `patternProperties` entry matching the key, or an `additionalProperties` schema of a schema that doesn't declare the key, that says `readOnly: true`.

## Change

A declaration of a key by name decides its `title`, `default` and `readOnly` over a `patternProperties` entry matching it, and a pattern decides them over an `additionalProperties` schema reading it. The key's own `title` and `default` already won. Its own `readOnly: false` now wins too, where before any `readOnly: true` reading the key made the field read-only.

```ts
import type { RJSFSchema } from '@rjsf/utils';

const schema: RJSFSchema = {
  type: 'object',
  properties: { k: { type: 'string', readOnly: false } },
  patternProperties: { '^k': { type: 'string', readOnly: true } },
};
// Before: the k field is read-only
// After: the k field is editable
```

To keep the field read-only, remove `readOnly: false` from the key's declaration, or declare `readOnly: true` there.

## Verify

- Each field you expect to be read-only still renders read-only.
- `retrieveSchema()` results in your tests hold the key's own `readOnly`.
