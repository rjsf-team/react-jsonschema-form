---
title: An untyped const shaped as a $data reference is read as one
description: "A `const` shaped as `{ $data }` on a schema with no `type` was read as an object value; it is now read as an Ajv `$data` reference. Add `type: 'object'` to a schema whose `const` is meant as that object."
packages: ['@rjsf/core', '@rjsf/utils']
uses: [form, utils-api]
schema: [enums]
affects: [data, code]
related: [deep-imports-removed]
codemod: renames
---

## Detect

- In your schema, a `const` that is an object holding a string `$data`, on a schema with no `type`: a field's own schema, or an `anyOf`/`oneOf` option of a field that isn't an `object` or `array`. An option with no `type` takes its field's, so on an `object` field its `const` is still that object.
- In your code, `getSchemaType()` returns `undefined` for such a schema, where it returned `'object'`. `isConstant()` returns `false` for it, and `constIsDataReference()` returns `true`.

## Change

Where the `const` is meant as a reference, and your validator runs with Ajv's `$data` option, change nothing. Where the `const` is meant as the object itself, declare the schema's type:

```diff
-{ "const": { "$data": "1/email" } }
+{ "type": "object", "const": { "$data": "1/email" } }
```

## Verify

- A field whose `const` is a reference renders as a field with no `type` does, and the defaults leave it empty.
- An `anyOf`/`oneOf` holding an option whose `const` is a reference renders its option selector. Loaded with a value, that option is picked only where every other option rejects the value by its `type`, `const` or `enum`, since the form can't read the value the reference names.
- A field whose `const` is meant as the object fills that object once it declares `type: 'object'`.
