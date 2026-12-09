---
title: The item an items uiSchema function takes can be undefined
description: 'The item an `items` function in a typed `UiSchema` takes used to be typed as always present, and is now possibly `undefined`, as RJSF passes for a new row or a multi-select. Guard the item before reading from it.'
packages: ['@rjsf/utils']
uses: [typescript, ui-schema]
schema: []
affects: [code]
related: [ui-schema-entries-are-unknown]
codemod: ui-schema
---

## Detect

- In your code: an `items` function in a `UiSchema` typed by your form data, whose parameter has no type, and which reads a property or calls a method on that parameter, destructures it, or passes it on where the element type is expected.
- The type checker reports, naming your parameter or property: `'item' is possibly 'undefined'.` (TS18048) on a read or call, `Property 'label' does not exist on type '{ label: string; } | undefined'.` (TS2339) on a destructured parameter, or `Argument of type 'string | undefined' is not assignable to parameter of type 'string'.` (TS2345) where the item is passed on.
- In your code: an `items` function whose parameter is annotated with the element type without `| undefined`. The type checker reports nothing for it.

## Change

RJSF calls an `items` function with `undefined` for a row added with no default, and for an array rendered as one multi-select, which has no single item, as [the dynamic uiSchema examples](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/dynamic-ui-schema-examples#key-behaviors) describe. The function's parameter is now typed `ArrayElement<T> | undefined` to match. Guard the item before reading from it:

```diff
 const uiSchema: UiSchema<{ label: string }[]> = {
-  items: (item) => ({ label: { 'ui:title': item.label } }),
+  items: (item) => ({ label: { 'ui:title': item?.label ?? 'New item' } }),
 };
```

A parameter annotated with the element type alone, as `(item: { label: string }) => …`, still compiles, and still throws when RJSF passes `undefined`. Add `| undefined` to the annotation and guard the reads.

## Verify

- The type checker accepts your `items` functions.
- Adding a row to the array renders it without error.
- An array rendered as one multi-select, such as `checkboxes`, renders without error.
