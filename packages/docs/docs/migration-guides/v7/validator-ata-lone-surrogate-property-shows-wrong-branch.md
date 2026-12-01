---
title: The ata validator shows the wrong branch below a property named with a lone surrogate
description: 'With `ata-validator` 1.66.0, an `if`, `oneOf` or `anyOf` below a property whose name holds a lone surrogate never matches, so the form shows the `else` branch or the wrong option. Rename the property, or use a precompiled validator until a later release.'
packages: ['@rjsf/validator-ata']
uses: [form]
affects: [data]
---

## Detect

- In your schema, a property whose name holds a lone surrogate, a UTF-16 code unit from `\uD800` to `\uDFFF` without its pair, such as `'a\uD800b'`, with an `if`, `oneOf` or `anyOf` at or below it.
- The form shows the `else` branch of such an `if` for data that matches it, or shows the first `oneOf` or `anyOf` option where the data matches a later one.

## Change

`@rjsf/validator-ata` now needs `ata-validator` 1.66.0. To check a condition, rjsf hands the validator a pointer to it in the root schema, whether or not your schema has a `$ref`. `ata-validator` 1.66.0 reads a pointer through such a property name as naming nothing, so `isValid()` rejects every value for the condition and the form reads it as never matching. With `ata-validator` 1.64.0 and 1.65.0 the form showed the right branch and option. Validating the whole form is not affected, and a precompiled validator gets the condition right. [ata-core/ata-validator#153](https://github.com/ata-core/ata-validator/pull/153) fixes it in `ata-validator`, and ships in a later release.

Until then, rename the property, in your schema and in your data, or use a precompiled validator:

```diff
 const schema = {
   properties: {
-    'a\uD800b': { if: { required: ['v'] }, then: thenSchema, else: elseSchema },
+    ab: { if: { required: ['v'] }, then: thenSchema, else: elseSchema },
   },
 };
```

## Verify

- The form shows the `then` branch for data that matches the `if`, and the `oneOf` or `anyOf` option the data matches.
