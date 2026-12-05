---
title: A key a branch declares takes the object's additionalProperties
description: "A key a `then`, `else`, `dependencies` or `dependentSchemas` schema declared, with a schema or as `true`, ignored the object's `additionalProperties`, and now takes its title, default, readOnly and nested fields, the key's own title and default winning. Declare what the key should show on the key itself."
packages: ['@rjsf/core', '@rjsf/utils']
uses: [form-props, utils-api]
schema: [defaults, additional-properties]
affects: [data, experience]
---

## Detect

- An object with an `additionalProperties` schema, and a `then`, `else`, `dependencies` or `dependentSchemas` schema of that object declaring a key under `properties`, with a schema of its own or as `true`, that the object doesn't declare itself.
- The `additionalProperties` schema holds a `default`, a `title`, `readOnly: true`, or `properties` with defaults of their own.

## Change

The validator checks such a key against both the branch's schema for it and the object's `additionalProperties`. The form now reads it the same way, as it already did where an `allOf` entry declares the key or a `patternProperties` entry matches it. A key the branch names as `true` takes the `additionalProperties` schema whole, as `true` adds nothing to it. A key only an `anyOf`/`oneOf` option declares is still read by the option alone. The key's field takes the `additionalProperties` schema's `title`, `default` and `readOnly`, and the fields and defaults it declares. Where the branch gives the key its own `title` or `default`, that one wins. A `readOnly: true` on the `additionalProperties` schema makes the field read-only unless the branch declares `readOnly: false` for the key.

```ts
import type { RJSFSchema } from '@rjsf/utils';

const schema: RJSFSchema = {
  type: 'object',
  properties: { a: { type: 'string' } },
  additionalProperties: { type: 'object', properties: { q: { type: 'string', default: 'd' } } },
  if: { properties: { a: { const: 'x' } }, required: ['a'] },
  then: { properties: { e: { type: 'object', properties: { r: { type: 'string' } } } } },
};
// formData { a: 'x' }
// Before: renders e.r only and submits { a: 'x' }
// After: renders e.r and e.q, and submits { a: 'x', e: { q: 'd' } }
```

A `default` of the `additionalProperties` schema that the branch's schema for the key rejects, such as `default: ''` beside a key the branch declares with `format: 'email'`, now fills the key and fails validation on submit.

To keep the field as it was, give the key its own `title` or `default` in the branch, or move the annotations off the `additionalProperties` schema into the properties that need them. To keep the object's `additionalProperties` from applying to the key at all, declare the key in the object's own `properties`.

## Verify

- The key's label, value and read-only state are what you expect, with the data the branch applies to.
- A submit of an untouched form passes validation, with no default filled that the key's own schema rejects.
- `getDefaultFormState()` and `omitExtraData()` results in your tests include the keys the `additionalProperties` schema declares below the key.
