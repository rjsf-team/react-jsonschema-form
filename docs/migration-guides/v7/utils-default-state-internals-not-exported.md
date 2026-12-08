---
title: getDefaultFormState internals and calculateIndexScore have no import path
description: The `getDefaultFormState()` internals and `calculateIndexScore()` under `@rjsf/utils/lib` can no longer be imported. Call `schemaUtils.getDefaultFormState()`, and `schemaUtils.getClosestMatchingOption()` in place of `calculateIndexScore()`.
packages: ['@rjsf/utils']
uses: [utils-api]
schema: []
affects: [setup, code]
related: [deep-imports-removed, standalone-schema-functions-deprecated]
codemod: imports
---

## Detect

- `computeDefaults`, `getObjectDefaults`, `getArrayDefaults`, `getDefaultBasedOnSchemaType`, `AdditionalItemsHandling` or `calculateIndexScore` imported from `@rjsf/utils/lib` in your code.
- Your bundler fails to resolve that path, or Node throws `ERR_PACKAGE_PATH_NOT_EXPORTED`.

## Change

Call the public method that wraps them, on `registry.schemaUtils` in a field, widget or template, or on the `SchemaUtilsType` that `createSchemaUtils()` returns elsewhere. For defaults, use `schemaUtils.getDefaultFormState()`. It returns the full default form state that the internals used to build piece by piece.

In place of `calculateIndexScore()`, call `schemaUtils.getClosestMatchingOption()`, which scores each option and returns the index of the best match. For the other paths that went away, see [imports from a package's lib folder no longer resolve](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/deep-imports-removed.md).

## Verify

- No code imports from `@rjsf/utils/lib`.
- The defaults or option index your code computes match what it computed before.
