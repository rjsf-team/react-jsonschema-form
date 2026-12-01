---
title: A ref that names nothing fails validation in the ata validator
description: 'With `ata-validator` 1.66.0, data reaching a `$ref` that names nothing under `not`, `if` or a `oneOf` branch, or in an extra schema, fails validation, where it passed. Point each such `$ref` at a schema or remove it.'
packages: ['@rjsf/validator-ata']
uses: [form, custom-validator]
schema: [refs]
affects: [data, code]
---

## Detect

- In your schema or in an `additionalMetaSchemas` or `ataOptionsOverrides.schemas` entry: a `$ref` that names nothing, such as one to a definition the document lacks, or, in an entry, a relative one that resolves against the entry's own `$id` to a document that is not registered.
- An error `cannot resolve $ref` followed by the `$ref` on the root, with no other errors, when the `$ref` sits under `not`, an `if`, a `oneOf` branch, a `contains` with `maxContains`, or a schema with `unevaluatedProperties` or `unevaluatedItems`.
- The same error on the field, with the other errors of the form, when the `$ref` is in an entry and sits under none of those, such as an entry reached through a property's `$ref`.
- A precompiled validator throws `was not compiled to a standalone validator` when the form validates against such a schema.

## Change

`@rjsf/validator-ata` now needs `ata-validator` 1.66.0, where 6.x took any version from 1.56.0, so a 6.x install could already resolve it. A `$ref` that names nothing has no answer, and earlier versions failed only the subschema holding it. Under `not`, an `if`, a `oneOf` branch, or a `contains` with `maxContains` and `minContains: 0`, that failure could turn into a pass, so `{ not: { $ref: '#/definitions/none' } }` accepted every value. A `$ref` naming nothing inside an extra schema reached through another `$ref` accepted every value too.

Data that reaches such a `$ref` now fails validation, in one of two ways:

- Under `not`, an `if`, a `oneOf` branch, a `contains` with `maxContains`, or a schema with `unevaluatedProperties` or `unevaluatedItems`, the whole validation fails with the one error `cannot resolve $ref #/definitions/none` on the root, and no other errors are reported. This holds for a `$ref` in your schema and in an extra schema. Under `not`, an `if`, a `oneOf` branch, or a `contains` with `maxContains` and `minContains: 0`, the data used to pass. Under the others it already failed, with the error on the item or the field and the form's other errors beside it.
- Anywhere else in an extra schema, such as one reached through a property's `$ref`, the field holding the `$ref` fails with that error, and the form's other errors are reported as usual.

A form whose data does not reach the `$ref` validates as before. `compileSchemaValidatorsCode()` compiles no function for such a schema, so a precompiled validator throws `was not compiled to a standalone validator`, as it already did for a `$ref` that names nothing in the root.

Point each such `$ref` at a schema, register the document it names, or remove it:

```diff
 const schema = {
-  properties: { name: { type: 'string', not: { $ref: '#/definitions/reserved' } } },
+  definitions: { reserved: { enum: ['admin', 'root'] } },
+  properties: { name: { type: 'string', not: { $ref: '#/definitions/reserved' } } },
 };
```

With 1.66.0, `isValid()` also gets a condition wrong below a property whose name holds a lone surrogate, such as `'a\uD800b'`. ata resolves the pointer rjsf builds to such a condition as naming nothing, so `isValid()` rejects every value. An `if`, `oneOf` or `anyOf` below such a property is then read as never matching: the form shows the `else` branch of an `if`, and can pick the wrong `oneOf` or `anyOf` option. Validating the whole form is not affected, and a precompiled validator gets the condition right. This is fixed in ata by [ata-core/ata-validator#153](https://github.com/ata-core/ata-validator/pull/153) and ships in a later `ata-validator` release.

## Verify

- Validation reports the errors your data has, and no `cannot resolve $ref` error.
- Errors for other fields show again where a `cannot resolve $ref` error on the root hid them.
- A regenerated precompiled validator validates the form without `was not compiled to a standalone validator`.
