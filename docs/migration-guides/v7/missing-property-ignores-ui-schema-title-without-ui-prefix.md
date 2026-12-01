---
title: A missing property is named only by a ui:title where its field's uiSchema sits
description: 'ajv8 and ata named a missing property by a uiSchema `title` written without `ui:`, and ajv8 by a `ui:title` under `uiSchema.definitions`; neither names it now. Write a `ui:title` where the field''s uiSchema sits.'
packages: ['@rjsf/validator-ajv8', '@rjsf/validator-ata']
uses: [ui-schema]
schema: []
affects: [experience, data]
related: [errors-named-by-the-label-their-field-shows]
---

## Detect

- Your uiSchema gives a property a `title` without the `ui:` prefix, such as `{ name: { title: 'Name' } }`, under `@rjsf/validator-ajv8` or `@rjsf/validator-ata`.
- Your uiSchema gives a property a `ui:title` under `uiSchema.definitions`, under `@rjsf/validator-ajv8`.
- A `required` or dependency message names such a property by its schema `title` or its key, where it used to name it by that uiSchema title.

## Change

The form labels a field with neither of those, so the validators no longer name a missing property by them, as [An error is named by the label its field shows](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/errors-named-by-the-label-their-field-shows.md) describes. Write a `ui:title` where the field's uiSchema sits:

```diff
-const uiSchema = { name: { title: 'Name' }, definitions: { address: { city: { 'ui:title': 'City' } } } };
+const uiSchema = { name: { 'ui:title': 'Name' }, billing: { city: { 'ui:title': 'City' } } };
```

## Verify

- A missing property's message names it by the `ui:title` the form labels its field with.
- The form shows that `ui:title` as the field's label too, which it didn't for a bare `title`.
