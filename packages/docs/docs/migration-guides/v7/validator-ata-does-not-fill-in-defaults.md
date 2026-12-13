---
title: The ata validator no longer fills in defaults before it validates
description: '`@rjsf/validator-ata` used to fill in a `default` before validating, so a required field the user cleared passed, and now it fails as in `@rjsf/validator-ajv8`. Expect the error, put the value in the data, or set `useDefaults: true` in `ataOptionsOverrides`.'
packages: ['@rjsf/validator-ata']
uses: [form, custom-validator]
schema: [defaults]
affects: [data, experience, code]
---

## Detect

- In your schema: a property listed in `required` that has a `default`.
- The error `must have required property` when the user clears such a field and submits, where the form submitted without the value before. With `liveValidate` it shows as soon as the field is cleared. The browser blocks the submit first where the input is natively `required`, so look for it under `noHtml5Validate` and for widgets with no native `required`.
- The same error for data the form does not fill defaults into, such as data your code passes to `validateFormData()` or `isValid()`, or a form whose `defaultFormStateBehavior` sets `emptyObjectFields: 'skipDefaults'`.
- In your schema: a `default` inside an `if`, or inside an `anyOf` or `oneOf` option. The form shows another branch or picks another option for data that lacks the value.
- In your build: `compileSchemaValidators(` or `compileSchemaValidatorsCode(` from `@rjsf/validator-ata` with `useDefaults: true` in `ataOptionsOverrides`. It logs a warning that `ataOptionsOverrides.useDefaults` cannot be carried into a precompiled validator.

## Change

`ata-validator` fills in defaults unless told not to, and 6.x left that on. The validator filled in a copy, so the data passed validation while `onSubmit` received it without the value. `@rjsf/validator-ata` now sets `useDefaults: false`, so data is validated as it is, as `@rjsf/validator-ajv8` does. The same holds where the form checks data against an `if` or an `anyOf` or `oneOf` option: a `default` there no longer counts as the value.

A `Form` fills in defaults itself when it mounts, so a field shows the error only once the user clears it. If the field may be left empty, remove it from `required`. For data from elsewhere, fill in the value before validating. To have the validator accept the missing property again, turn the option back on:

```diff
-const validator = customizeValidator();
+const validator = customizeValidator({ ataOptionsOverrides: { useDefaults: true } });
```

A precompiled validator has no such option. One compiled with `useDefaults: true` wrote the defaults into the data it was given, and `compileSchemaValidators()` and `compileSchemaValidatorsCode()` now ignore the option. Remove it, and fill in the value before validating.

## Verify

- Data that holds every required property validates as before.
- Clearing a required field that has a `default` and submitting shows its `required` error.
- A form whose schema has a `default` inside an `if` or an `anyOf` or `oneOf` option shows the branch or option you expect before the user fills in the field.
- Compiling a precompiled validator logs no warning about `useDefaults`.
