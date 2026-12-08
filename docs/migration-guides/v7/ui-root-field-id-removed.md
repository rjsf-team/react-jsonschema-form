---
title: The ui:rootFieldId uiSchema key is removed
description: "The deprecated `ui:rootFieldId` uiSchema key has been removed. Pass the `idPrefix` prop to `Form` instead."
packages: ['@rjsf/core', '@rjsf/utils']
uses: [ui-schema]
schema: []
affects: [code, experience]
related: []
warning: [ui-root-field-id-removed]
codemod: ui-schema
---

## Detect

- Your uiSchema sets `ui:rootFieldId`. The type checker accepts the key, even on a typed `UiSchema`, but the rendered ids no longer use it.
- In development, the console shows a warning ending in `[ui-root-field-id-removed]` for a form whose uiSchema sets `ui:rootFieldId`. [`setWarningOptions()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#setwarningoptions) can make it throw.

## Change

`UiSchema['ui:rootFieldId']`, deprecated in a prior release, has been removed. Use the `Form.idPrefix` prop instead:

```diff
-<Form schema={schema} uiSchema={{ 'ui:rootFieldId': 'myform' }} validator={validator} />
+<Form schema={schema} idPrefix='myform' validator={validator} />
```

## Verify

- The rendered field ids start with your prefix.
- The `ui-root-field-id-removed` warning no longer appears.
