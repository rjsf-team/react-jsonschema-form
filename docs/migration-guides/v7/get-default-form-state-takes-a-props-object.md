---
title: getDefaultFormState() takes a SchemaContext and a props object
description: "`getDefaultFormState()` took a validator and a long list of positional parameters. It now takes a `SchemaContext` and a `GetDefaultFormStateProps` object; move each argument into the matching prop."
packages: ['@rjsf/utils']
uses: [utils-api]
schema: []
affects: [code]
related: [schema-functions-take-schema-context, standalone-schema-functions-deprecated]
codemod: signatures
---

## Detect

- In your code, a call to `getDefaultFormState()` imported from `@rjsf/utils` with positional arguments after the `validator`.
- The type checker reports `Expected 2 arguments, but got 5.` (TS2554, with your argument count) on the call.

## Change

`getDefaultFormState()` had the longest list of optional parameters, most of them easy to pass in the wrong order. It now takes a [`SchemaContext`](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/schema-functions-take-schema-context.md) followed by a `GetDefaultFormStateProps` object:

```diff codemod
 import { getDefaultFormState } from '@rjsf/utils';

-getDefaultFormState(validator, schema, formData, rootSchema, false, defaultFormStateBehavior, customMergeAllOf);
+getDefaultFormState({ validator, customMergeAllOf, defaultFormStateBehavior }, { schema, formData, rootSchema });
```

Its props are `schema`, `formData?`, `rootSchema?`, `includeUndefinedValues?` and `initialDefaultsGenerated?`, with the same meanings and defaults the positional parameters had, and `uiSchema?`, `uiSchemaDefinitions?` and `fieldState?`, which no positional parameter carried.

`SchemaUtilsType.getDefaultFormState()` is unchanged.

## Verify

The type checker accepts the call, and it returns the same defaults as before.
