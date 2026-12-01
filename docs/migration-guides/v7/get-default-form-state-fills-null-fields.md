---
title: getDefaultFormState fills a missing null-typed value as null
description: '`getDefaultFormState()` now fills in a missing `type: ''null''` value as `null`, and its return type includes `null`. Handle the `null` in the result and in your types.'
packages: ['@rjsf/utils']
uses: [utils-api, typescript]
schema: [defaults]
affects: [data, code]
related: [defaults-are-filled-in-without-onchange, a-null-option-stores-null]
---

## Detect

- Calls to `getDefaultFormState()` or `schemaUtils.getDefaultFormState()` in your code, on a schema with a `type: 'null'` property.
- Code that assigns the result to a type that excludes `null`.

## Change

`getDefaultFormState()` now fills in a missing `type: 'null'` value as `null`, the same as the form does (see [Form no longer calls onChange on mount for defaults or null fields](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/defaults-are-filled-in-without-onchange.md)). The exception is an `anyOf`/`oneOf` option that is rendered, unless [its field is required](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/a-null-option-stores-null.md). Its return type now includes `null`, so narrow the result before you use it:

```diff
-const defaults: MyData = schemaUtils.getDefaultFormState(schema, formData);
+const defaults = schemaUtils.getDefaultFormState(schema, formData) ?? {};
```

## Verify

- The type checker accepts each use of the result.
- Code that tests for a missing `type: 'null'` key now expects the key to hold `null`.
