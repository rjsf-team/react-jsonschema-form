---
title: omitExtraData without a fieldState picks the option a field shows for the data
description: "Called without a `fieldState`, `omitExtraData()` picked an `anyOf`/`oneOf` option with its `additionalProperties: false` relaxed, and now picks the one a field shows for the data. Update expected data, or pass a `fieldState`."
packages: ['@rjsf/utils']
uses: [utils-api]
schema: [any-of-one-of, additional-properties]
affects: [data]
related: [ui-required-and-omit-extra-data-read-option-on-screen]
codemod: signatures
---

## Detect

- In your code or tests, a call to `omitExtraData()` or `SchemaUtils.omitExtraData()` without its `fieldState` argument. `Form` always passes one, so its `omitExtraData` and `liveOmit` props aren't affected.
- In your schema, `anyOf` or `oneOf` options where one sets `additionalProperties: false`, and data holding a key that option forbids.

## Change

Without a `fieldState`, `omitExtraData()` picks the option a field mounting on the data shows: the one `getClosestMatchingOption()` picks among the options as the field retrieves them for the data. Where that retrieval rebuilds the list, as an `allOf` or a `then` holding options of its own does, that can be another option than its pick among the options as written. Before, it scored the options with their `additionalProperties: false` relaxed, so a key the option forbids didn't count against it, and it could keep the data of an option the form wouldn't show.

```ts
import { createSchemaUtils } from '@rjsf/utils';
import type { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  type: 'object',
  oneOf: [
    { properties: { a: { type: 'string' }, b: { type: 'string' } }, additionalProperties: false },
    { properties: { a: { type: 'string' }, d: { type: 'string' } }, required: ['d'] },
  ],
};
createSchemaUtils({ validator }, schema).omitExtraData(schema, { a: 'x', b: 'y', d: 'w', z: 1 });
// Before: { a: 'x', b: 'y' }, the first option's keys
// After: { a: 'x', d: 'w' }, the keys of the second option, which the data matches and a field shows
```

Update tests that expect the old data. To omit by the option the user picked, pass the form's `fieldState`, as `Form` does.

## Verify

- `omitExtraData()` keeps the keys of the option `getClosestMatchingOption()` returns for the same data and options.
- With a `fieldState`, the option it says the field shows decides, as before.
