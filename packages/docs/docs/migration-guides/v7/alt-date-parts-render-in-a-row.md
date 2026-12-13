---
title: mui and fluentui-rc alt-date parts render in a row, not a list
description: The date parts of the `alt-date` and `alt-datetime` widgets were `<li>` items of a `<ul class="list-inline">`, and now sit in a wrapping `<div>` with the theme's own buttons. Aim CSS selectors, test queries and snapshots for the list at the field's id.
packages: ['@rjsf/mui', '@rjsf/fluentui-rc']
uses: [markup]
schema: []
affects: [appearance]
related: [core-marker-classes-carry-rjsf-prefix]
codemod: css-classes
---

## Detect

- Selectors in your CSS or tests that reach the date parts of an `alt-date` or `alt-datetime` widget through `list-inline`, `list-inline-item`, or the `<ul>` and `<li>` around them.
- Selectors that reach its Now and Clear buttons through `btn`, `btn-info` or `btn-warning`.
- Snapshot tests of forms that use either widget.

## Change

The date parts and the buttons sit in the `<div role="group">` that carries the field's id, with no `<ul>` or `<li>`. Aim a selector for the list at that id:

```diff
-.list-inline .MuiSelect-select {
+#root_when .MuiSelect-select {
```

The buttons are the theme's own `Button`, with the `rjsf-btn-now` and `rjsf-btn-clear` classes. Aim a selector for either button at those classes.

Remove CSS that laid the list out as a row, such as a `display: inline-block` on its items. Update snapshots after changing the selectors.

## Verify

- The date parts and the buttons sit side by side, and wrap in a narrow form.
- An empty date part shows its name, such as `year`.
