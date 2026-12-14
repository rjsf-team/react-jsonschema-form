---
title: The daisyUI theme renders core's templates and widgets with its classes
description: "@rjsf/daisyui now renders most of core's templates and widgets through a `classMap`, so its `form-control` wrappers and own marker classes are gone. Point CSS, tests and snapshots at core's `rjsf-*` markers and restyle through a `classMap` prop."
packages: ['@rjsf/daisyui']
uses: [markup]
schema: []
affects: [appearance, experience]
related: [daisyui-custom-buttons-add-btn-class, daisyui-file-widget-ignores-multiple-option, daisyui-checkboxes-need-presentation, themes-from-generators-need-generate-class-map, theme-copies-of-core-templates-removed]
codemod: css-classes
---

## Detect

- CSS, tests or snapshots that select `form-control` around an input rendered by `@rjsf/daisyui`.
- Selectors for the theme's old marker classes: `rjsf-field-error-template`, `rjsf-field-help-template`, `description-field`, `error-list` or `btn-add`.
- Selectors for `label-text` on a radio or checkboxes option, such as `.radio + .label-text`, or for the `<fieldset>` around an array item.
- Tests that find a field's errors by an `id` on a wrapper, or that look for Font Awesome icons in the add, remove, copy, move or clear buttons.
- Snapshot tests of a daisyUI form, which fail on the new markup.
- A field with `ui:widget: 'textarea'` and no `ui:options.rows`, which is shorter on the page.

## Change

`@rjsf/daisyui` used to copy most of `@rjsf/core`'s templates and widgets with daisyUI classes on them, and the copies had drifted: its `TextareaWidget` dropped `placeholder` and `options.emptyValue`, and its `BaseInputTemplate` disabled a read-only input rather than marking it read-only. The theme now declares a `classMap` and renders core's components wherever its own were such copies. It keeps its own `FieldTemplate`, `ObjectFieldTemplate`, `WrapIfAdditionalTemplate`, `ArrayFieldTemplate`, `ArrayFieldItemButtonsTemplate`, `TitleField`, `ArrayFieldTitleTemplate` and `GridTemplate`, and the checkbox, toggle, select, date, time and rating widgets.

The removed components' `form-control` wrappers are gone. daisyUI 5 has no such class, so nothing is styled differently, but a selector that reached an input through one uses core's markers instead: `rjsf-field-description`, `rjsf-field-help`, `rjsf-error-detail`, `rjsf-errors`, `rjsf-checkbox`, `rjsf-radio`, `rjsf-field-range-wrapper`, `rjsf-alt-date-list`.

Rename the old marker classes in your CSS and tests:

```diff codemod
-.rjsf-field-error-template,
-.rjsf-field-help-template,
-.description-field,
-.error-list,
-.btn-add {
+.rjsf-error-detail,
+.rjsf-field-help,
+.rjsf-field-description,
+.rjsf-errors,
+.rjsf-btn-add {
```

Two of them sit on another element. `rjsf-error-detail` is on the `<ul>` itself, where `rjsf-field-error-template` was on the `<div>` around it, and `rjsf-field-description` has no `<div>` inside it:

```diff
-.rjsf-field-error-template ul
+.rjsf-error-detail
-.description-field > div
+.rjsf-field-description
```

An array's description has `rjsf-field-description` too, where it had no marker class. Add `:not(.array-field-template > *)` to a rule that should leave those out.

The `<div>` around the errors' `<ul>` has no class in v7. A selector that names it as a child or a sibling finds it by the list inside it:

```diff
-.field-template > .rjsf-field-error-template
+.field-template > div:has(> .rjsf-error-detail)
```

A field with no errors renders neither element, where v6 rendered both empty. A rule that keeps room for the errors, such as a `min-height` on `.rjsf-field-error-template`, no longer does so for a field without them, and `:has(.rjsf-error-detail)` finds only the fields with errors. Put the space on `.field-template` instead.

The form's error list has a heading before its `<ul>`, whose title has `text-red-600` as the `<ul>` does, so name the `<ul>` by its tag where a selector finds it by its place or that class:

```diff
-.error-list > :first-child
+.rjsf-errors > ul
```

The text of a radio or checkboxes option is a plain `<span>`, and an array item is a `<div class="rjsf-array-item">` in place of a `<fieldset>`:

```diff
-.radio + .label-text
+.radio + span
-.checkbox + .label-text
+.rjsf-checkboxes .checkbox + span
-.rjsf-array-item-list fieldset
+.rjsf-array-item-list .rjsf-array-item
```

`.checkbox + .label-text` now matches the label of a single checkbox, whose input v6 put in a `<div>` of its own, so name `.rjsf-checkboxes` to style the options alone.

A field's errors carry its error `id` on the `<ul>` itself, as in `ul#root_x__error`.

A textarea has the browser's default number of rows, where it had 5. Set `ui:options.rows` to keep them:

```diff
 const uiSchema = {
-  notes: { 'ui:widget': 'textarea' },
+  notes: { 'ui:widget': 'textarea', 'ui:options': { rows: 5 } },
 };
```

To restyle one of these elements, pass a `classMap` to the `Form`. A class replaces the theme's class for that element, and a function of the theme's class extends it, as the [custom themes](https://rjsf-team.github.io/react-jsonschema-form/docs/advanced-customization/custom-themes#class-map) page describes. The theme's classes carry spacing too, such as the `mr-2` that `checkboxInput` and `radioInput` put before the option's text, so extend them with a function to keep it.

Then update your snapshots.

## Verify

- The add, remove, copy, move and clear buttons are core's `IconButton`, with inline SVG icons in place of Font Awesome's. A `className` a custom template passes them lands beside the theme's `btn btn-sm`. A custom button that renders its own `<button>` needs the change in [Custom daisyUI buttons that render their own button add the btn class](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/daisyui-custom-buttons-add-btn-class.md).
- The error list has an `Errors` heading, as core's does.
- A textarea has the number of rows you want.
- The alt-date widget renders its selects in one row with the Now and Clear buttons, with no label above each select. Each select is still named `<field label>, <part>` for assistive technology.
- `ui:enumDisabled` dims a whole checkbox or radio option, not only its text, through `data-disabled:` variants on the `data-disabled` attribute core sets on it.
- The first array item is rounded at the top and the last at the bottom by `first:` and `last:` variants, so a lone item is rounded at both ends. The items no longer stack by a per-index `z-*` class.
