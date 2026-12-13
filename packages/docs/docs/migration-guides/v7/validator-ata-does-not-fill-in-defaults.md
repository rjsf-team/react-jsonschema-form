---
title: The ata validator no longer fills in defaults before it validates
description: '`@rjsf/validator-ata` used to fill in a `default` before validating, so a required property that was missing passed, and now it fails as in `@rjsf/validator-ajv8`. Put the value in the data, or set `useDefaults: true` in `ataOptionsOverrides`.'
packages: ['@rjsf/validator-ata']
uses: [form, custom-validator]
schema: [defaults]
affects: [data, code]
---

## Detect

- In your schema: a property listed in `required` that has a `default`.
- The error `must have required property` for such a property when the data you validate lacks it, where validation passed before. It shows for data the form does not fill defaults into, such as data your code passes to `validateFormData()` or `isValid()`, or a form whose `defaultFormStateBehavior` sets `emptyObjectFields: 'skipDefaults'`.

## Change

`ata-validator` fills in defaults unless told not to, and 6.x left that on. The validator filled in a copy, so the data passed validation while `onSubmit` received it without the value. `@rjsf/validator-ata` now sets `useDefaults: false`, so data is validated as it is, as `@rjsf/validator-ajv8` and the precompiled ata validator do.

A `Form` fills in defaults itself when it mounts, so most forms need no change. For data from elsewhere, fill in the value before validating. To have the validator accept the missing property again, turn the option back on:

```diff
-const validator = customizeValidator();
+const validator = customizeValidator({ ataOptionsOverrides: { useDefaults: true } });
```

With the option on, `ata-validator` 1.66.2 also accepts a required field with a `default` that the user cleared.

## Verify

- Data that holds every required property validates as before.
- Clearing a required field that has a `default` and submitting shows its `required` error.
