---
title: A key a branch declares takes the object's additionalProperties
description: "A key a `then`, `else`, `dependencies` or `dependentSchemas` schema, or `properties` beside a `$ref`, declared ignored the object's `additionalProperties`, and now takes its title, default, readOnly and nested fields. Declare these on the key itself."
packages: ['@rjsf/core', '@rjsf/utils']
uses: [form-props, utils-api]
schema: [defaults, additional-properties]
affects: [data, experience]
---

## Detect

- An object with an `additionalProperties` schema, and a `then`, `else`, `dependencies` or `dependentSchemas` schema of that object declaring a key under `properties`, with a schema of its own or as `true`, that the object doesn't declare itself.
- A `$ref` naming an object with an `additionalProperties` schema, with `properties` beside the `$ref` declaring a key the named object doesn't declare.
- A `then`, `else`, `dependencies` or `dependentSchemas` schema with an `additionalProperties` schema of its own, and keys the object declares that this schema doesn't.
- The `additionalProperties` schema holds a `default`, a `title`, `readOnly: true`, a `type`, or `properties` with defaults of their own.

## Change

The validator checks such a key against both the schema declaring it and the object's `additionalProperties`. A `$ref` beside other keywords is read as the `allOf` of the two, so the named object's `additionalProperties` reads a key the `properties` beside it declare. The form now reads the key the same way, as it already did where an `allOf` entry declares the key or a `patternProperties` entry matches it. A key the branch names as `true` takes the `additionalProperties` schema whole, as `true` adds nothing to it. A key only an `anyOf`/`oneOf` option declares is still read by the option alone. The key's field takes the `additionalProperties` schema's `title`, `default` and `readOnly`, and the fields and defaults it declares. A declaration of the key by name, in the object's `properties`, an `allOf` entry or a branch, decides its `title` and `default` over a `patternProperties` entry matching it, and a pattern decides them over an `additionalProperties` schema. Where two declarations by name differ, a branch's wins over the object's. The field is read-only where any schema applying to the key says `readOnly: true`, unless a branch declaring the key says `readOnly: false`.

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

A branch's own `additionalProperties` schema applies the same way to each key the branch doesn't declare, the keys the object declares in its own `properties` included, as the validator applies it. Their own `title` and `default` still win, while the schema's `type`, `readOnly`, fields and defaults apply. A key the object declares as `true` takes the schema whole and renders by it, as one declared as `{}` does. Where its `type` differs from the key's, no value meets both, and the field takes the branch's type and `default`:

```ts
import type { RJSFSchema } from '@rjsf/utils';

const schema: RJSFSchema = {
  type: 'object',
  properties: { a: { type: 'string' }, k: { type: 'number' } },
  if: { properties: { a: { const: 'x' } }, required: ['a'] },
  then: { additionalProperties: { type: 'string', default: 'dd' } },
};
// formData { a: 'x' }
// Before: k starts empty and the form submits { a: 'x' }
// After: k is filled with 'dd', and the submit fails validation
```

Giving the key its own `title` or `default` in the branch keeps only the label and the value it starts with, and a `readOnly: false` there keeps the field editable. The fields and defaults the `additionalProperties` schema declares below the key still apply. To bring back the old field, declare the key in the object's own `properties`, which the object's `additionalProperties` doesn't read, or move the nested defaults off the `additionalProperties` schema. For a branch's own `additionalProperties`, declare each key the object declares in the branch's `properties` too, or make the schema accept the key's values.

## Verify

- The key's label, value and read-only state are what you expect, with the data the branch applies to.
- A submit of an untouched form passes validation, with no default filled that the key's own schema rejects.
- `getDefaultFormState()` and `omitExtraData()` results in your tests include the keys the `additionalProperties` schema declares below the key.
