---
title: totalItems is removed from the array item templates
description: '`ArrayFieldItemTemplate` and `ArrayFieldItemButtonsTemplate` used to get the number of items as `totalItems`, and no longer do. Tell the last item by `buttonsProps.hasMoveDown`, or pass the count from a custom `ArrayFieldTemplate`.'
packages: ['@rjsf/core', '@rjsf/utils']
uses: [custom-templates, typescript]
schema: [arrays]
affects: [code]
related: []
codemod: flag
---

## Detect

- Your custom `ArrayFieldItemTemplate` or `ArrayFieldItemButtonsTemplate` reads `totalItems` from its props.
- The type checker reports `TS2339: Property 'totalItems' does not exist on type …` on a typed template, since neither `ArrayFieldItemTemplateProps` nor `ArrayFieldItemButtonsTemplateProps` declares it.
- Without types, `totalItems` is `undefined`, so a check such as `index === totalItems - 1` is never true.

## Change

Both templates were handed the number of items in the array, so every item's template rendered again whenever an item was added or removed. They no longer get the prop.

A template that used it to tell the last item can read `buttonsProps.hasMoveDown` instead, which is `false` for the last item of an array whose items can be reordered, and for every fixed item of a tuple:

```diff
 function MyArrayFieldItemTemplate(props: ArrayFieldItemTemplateProps) {
-  const { children, index, totalItems } = props;
-  const isLast = index === totalItems - 1;
+  const { children, buttonsProps } = props;
+  const isLast = !buttonsProps.hasMoveDown;
```

Where the items can't be reordered (`ui:options` `orderable: false`), the array is a tuple, or the template needs the count itself, render the count from a custom `ArrayFieldTemplate`, whose `items` prop holds one element per item, for example through a React context the item template reads.

## Verify

- No custom item template reads `totalItems`, and the type checker reports no error for it.
- The template marks the last item as before, after items are added, removed and moved.
