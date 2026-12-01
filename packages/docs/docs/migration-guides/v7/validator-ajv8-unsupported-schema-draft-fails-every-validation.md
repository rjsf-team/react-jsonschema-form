---
title: validator-ajv8 fails every validation of a schema naming a draft it doesn't support
description: 'A schema with a `oneOf`, `anyOf` or `if` whose `$schema` names a draft its validator does not check used to submit, checked as the validator''s draft, and now fails every validation. Import the validator from the entry point for that draft, or correct `$schema`.'
packages: ['@rjsf/validator-ajv8']
uses: [form]
schema: []
affects: [data, setup]
related: []
---

## Detect

- In your schema: a root `$schema` naming a JSON Schema draft that your `@rjsf/validator-ajv8` validator doesn't check. Examples are `"$schema": "https://json-schema.org/draft/2020-12/schema"` with the default validator, which checks draft-07, and a draft-07 `$schema` with a validator built with `AjvClass: Ajv2020`.
- On the rendered page or in your tests: such a form that holds a `oneOf`, an `anyOf` or an `if` used to submit. It now shows this error on every submit and, under live validation, on every change:

  ```text
  This validator does not support the schema's "$schema", "https://json-schema.org/draft/2020-12/schema". Import the validator from "@rjsf/validator-ajv8/2020" instead.
  ```

- In the browser console: the same text as a warning while such a form renders.
- In your code or tests: a match on `no schema with key or ref`, the text of the error such a schema reported when it held no `oneOf`, `anyOf` or `if`.

## Change

Without a `oneOf`, an `anyOf` or an `if`, such a form reported `no schema with key or ref "https://json-schema.org/draft/2020-12/schema"` on every validation, so it could not be submitted. With one, the form asked the validator about its options or conditions first. The validator then checked the data as its own draft, without the keywords that draft doesn't know, such as `prefixItems` or `dependentRequired`, so the form submitted.

Every such schema now fails every validation, on a submit and under live validation, with one error that names the validator to import.

Import the validator for the draft the schema names, from `@rjsf/validator-ajv8/2020` for 2020-12 or `@rjsf/validator-ajv8/2019` for 2019-09. Each also exports a `customizeValidator()` that takes the same options:

```diff
-import validator from '@rjsf/validator-ajv8';
+import validator from '@rjsf/validator-ajv8/2020';
```

To keep the data checked as draft-07, as it was, name draft-07 in `$schema` or remove the keyword:

```diff
 {
-  "$schema": "https://json-schema.org/draft/2020-12/schema",
+  "$schema": "http://json-schema.org/draft-07/schema#",
   "type": "object",
   "oneOf": [{ "required": ["email"] }, { "required": ["phone"] }]
 }
```

For a draft no entry point checks, such as draft-06, the error asks for its meta-schema. See [additionalMetaSchemas](../../usage/validation.md#additionalmetaschemas). [JSON Schema versions](../../json-schema/versions.md) lists which draft each validator checks.

Update code and tests that match `no schema with key or ref` to match the new text.

## Verify

- The form submits, and neither the error list nor the console shows the message.
- With the entry point for the schema's draft, the keywords of that draft now report errors, so data that used to submit can fail on a `prefixItems` or a `dependentRequired` rule.
