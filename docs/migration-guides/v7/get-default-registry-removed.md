---
title: getDefaultRegistry is removed
description: The `getDefaultRegistry()` export of `@rjsf/core` is removed. Use `generateTheme()` for the core fields, widgets and templates, or import the one component you need.
packages: ['@rjsf/core']
uses: [custom-fields, custom-widgets, custom-templates]
schema: []
affects: [code]
related: [form-get-registry-is-build-registry]
codemod: renames
---

## Detect

- `getDefaultRegistry` imported from `@rjsf/core` in your code.
- Type checker: `Module '"@rjsf/core"' has no exported member 'getDefaultRegistry'.` (TS2614)

## Change

`getDefaultRegistry()` returned the core fields, widgets and templates with placeholder `rootSchema`, `formContext`, `translateString` and `globalFormOptions` values that `Form` overwrote anyway. Use `generateTheme()` for all three dictionaries:

```diff codemod
-import { getDefaultRegistry } from '@rjsf/core';
+import { generateTheme } from '@rjsf/core';

-const { fields, widgets, templates } = getDefaultRegistry();
+const { fields, widgets, templates } = generateTheme();
```

For one dictionary, read it from `generateTheme()` the same way:

```diff codemod
-import { getDefaultRegistry } from '@rjsf/core';
+import { generateTheme } from '@rjsf/core';

-const { StringField } = getDefaultRegistry().fields;
+const { StringField } = generateTheme().fields;
```

To reuse a single component, import it directly, as in `import { StringField } from '@rjsf/core'`, so the rest of the core components stay out of your bundle. To build a full registry, see [Form.getRegistry is now the buildRegistry export](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/form-get-registry-is-build-registry.md).

## Verify

- The type checker no longer reports a missing `getDefaultRegistry` export.
- Your code renders the same core components as before.
