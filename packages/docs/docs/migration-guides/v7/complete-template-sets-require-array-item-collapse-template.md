---
title: A complete template set requires ArrayFieldItemCollapseTemplate
description: A complete template set now needs `ArrayFieldItemCollapseTemplate`. Add the component from `@rjsf/core` to a set you build by hand.
packages: ['@rjsf/utils']
uses: [typescript, custom-templates, custom-theme]
schema: []
affects: [code]
---

## Detect

Look for a hand-built `TemplatesType` or `Registry.templates`. For a set named `AppTemplates`, TypeScript reports `Property 'ArrayFieldItemCollapseTemplate' is missing in type 'AppTemplates' but required in type 'DeclaredTemplatesType<unknown, StrictRJSFSchema, object>'.` (TS2322).

## Change

Add the default template from `@rjsf/core` to your set:

```diff
+import { ArrayFieldItemCollapseTemplate } from '@rjsf/core';
 import type { TemplatesType } from '@rjsf/utils';

-const templates: TemplatesType = appTemplates;
+const templates: TemplatesType = { ...appTemplates, ArrayFieldItemCollapseTemplate };
```

If you pass partial overrides to the `templates` prop of `Form`, core already supplies this template.

## Verify

Your complete template set compiles with the new member.
