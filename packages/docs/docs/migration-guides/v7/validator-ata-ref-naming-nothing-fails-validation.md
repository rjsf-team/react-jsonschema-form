---
title: A ref that names nothing fails validation in the ata validator
description: 'With `ata-validator` 1.66.0, data reaching a `$ref` that names nothing under `not`, `if` or a `oneOf` branch, or in an extra schema, fails validation, where it passed. Point each such `$ref` at a schema or remove it.'
packages: ['@rjsf/validator-ata']
uses: [custom-validator]
schema: [refs]
affects: [data, code]
---

## Detect

- In your schema: a `$ref` that names nothing, under `not`, an `if`, a `oneOf` branch, a `contains` with `maxContains`, or a schema with `unevaluatedProperties` or `unevaluatedItems`.
- In an `additionalMetaSchemas` or `ataOptionsOverrides.schemas` entry: a `$ref` that names nothing, such as one to a definition the document lacks, or a relative one that resolves against the entry's own `$id` to a document that is not registered.
- An error `cannot resolve $ref` followed by the `$ref`, on the root for the first case and on the field for the second.
- A precompiled validator throws `was not compiled to a standalone validator` when the form validates against such a schema.

## Change

`@rjsf/validator-ata` now needs `ata-validator` 1.66.0, where 6.x took any version from 1.56.0, so a 6.x install could already resolve it. A `$ref` that names nothing has no answer, and earlier versions failed only the subschema holding it. Under `not`, an `if` or a `oneOf` branch that failure could turn into a pass, so `{ not: { $ref: '#/definitions/none' } }` accepted every value. A `$ref` naming nothing inside an extra schema reached through another `$ref` accepted every value too.

Data that reaches such a `$ref` now fails validation. Under `not`, an `if` or a `oneOf` branch, the whole validation fails with the one error `cannot resolve $ref #/definitions/none` on the root, and no other errors are reported. Elsewhere, such as an extra schema reached through a property's `$ref`, the field holding the `$ref` fails with that error. A form whose data does not reach the `$ref` validates as before. `compileSchemaValidatorsCode()` compiles no function for such a schema, so a precompiled validator throws `was not compiled to a standalone validator`, as it already did for a `$ref` that names nothing in the root.

Point each such `$ref` at a schema, register the document it names, or remove it:

```diff
 const schema = {
-  properties: { name: { type: 'string', not: { $ref: '#/definitions/reserved' } } },
+  definitions: { reserved: { enum: ['admin', 'root'] } },
+  properties: { name: { type: 'string', not: { $ref: '#/definitions/reserved' } } },
 };
```

## Verify

- Validation reports the errors your data has, and no `cannot resolve $ref` error.
- Errors for other fields show again where a `cannot resolve $ref` error on the root hid them.
- A regenerated precompiled validator validates the form without `was not compiled to a standalone validator`.
