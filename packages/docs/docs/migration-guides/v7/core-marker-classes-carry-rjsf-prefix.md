---
title: Core markup uses rjsf- prefixed marker classes and state attributes
description: Core's marker classes now carry the `rjsf-` prefix, field state is a `data-invalid` or `data-disabled` attribute, and buttons are `rjsf-button` with an inline SVG. Update CSS selectors, test queries and snapshots to match.
packages: ['@rjsf/core']
uses: [markup]
schema: []
affects: [appearance]
related: [bootstrap-3-markup-moved-to-bootstrap3, daisyui-renders-core-components, shadcn-renders-core-templates]
codemod: css-classes
---

## Detect

- Selectors in your CSS or tests for `has-error`, `has-danger`, `field-description`, `error-detail`, `errors`, `required`, `unsupported-field`, `field-radio-group`, `checkboxes`, `file-info`, `range-view`, `btn-now`, `btn-clear`, `btn-add`, `array-item-list`, `array-item-toolbox`, `field-range-wrapper`, `file-download`, `file-preview`, `rating-widget`, `glyphicon`, or a `legend` heading a layout grid.
- Selectors for `checkbox`, `checkbox-inline`, `radio` or `radio-inline` aimed at core's checkboxes and radios. Rules for Bootstrap's or daisyUI's own classes of those names stay.
- Snapshot tests of forms rendered by `@rjsf/core`, or by a theme's components that fall back to core.
- Selectors or snapshots that reach the date parts of `@rjsf/mui` or `@rjsf/fluentui-rc` through the `<ul>` and `<li>` around them, or through v6's `list-inline` and `list-inline-item`.
- CSS giving the `<form>` a `className` to keep `.rjsf` rules off it.

## Change

Every marker class core renders carries the `rjsf-` prefix. Rename the unprefixed ones in your selectors:

```diff codemod
-.field-description,
-.error-detail {
+.rjsf-field-description,
+.rjsf-error-detail {
```

The same applies to `rjsf-errors`, `rjsf-required`, `rjsf-unsupported-field`, `rjsf-field-radio-group`, `rjsf-checkboxes`, `rjsf-file-info`, `rjsf-range-view`, `rjsf-btn-now`, `rjsf-btn-clear` and the like. New markers such as `rjsf-field-label`, `rjsf-field-help`, `rjsf-checkbox` and `rjsf-radio` sit on the elements that carried only a Bootstrap class.

A field's state is now an attribute. `data-invalid` sits on the field's wrapper, label, description and help while it shows its own errors, and `data-disabled` sits on a disabled or read-only checkbox or radio option. The wrapper keeps its `rjsf-field-error` class, which every theme's wrapper carries.

```diff
-.has-error .control-label {
+[data-invalid].rjsf-field-label {
```

Buttons render as `<button class="rjsf-button rjsf-button-{kind}">` with an inline SVG icon in place of a glyphicon. A hidden field uses the `hidden` attribute.

The `<form>` keeps its `rjsf` class beside the `className` prop. A form given a `className` to keep `.rjsf` rules off it now takes them, `rjsf.css` and `rjsf-theme.css` included.

`TitleField` renders a `<div class="rjsf-title">` where it heads no `<fieldset>`, as in a layout grid's header. Aim a `legend` selector for that title at `.rjsf-title`.

The other themes fall back to core for a few components, which render the prefixed markers too: `UnsupportedField` in every theme, `FileWidget` and `ColorWidget` in most, and `AltDateWidget` in `@rjsf/daisyui`, `@rjsf/react-bootstrap` and `@rjsf/shadcn`. `@rjsf/react-bootstrap` gives `AltDateWidget` Bootstrap 5 classes through its `classMap`, and `@rjsf/daisyui` and `@rjsf/shadcn` give it their own. Those two themes render most of core's templates through a class map of their own, see [daisyUI](./daisyui-renders-core-components.md) and [shadcn](./shadcn-renders-core-templates.md).

`@rjsf/mui` and `@rjsf/fluentui-rc` render an `AltDateWidget` of their own. Its date parts sit in the `<div role="group">` carrying the field's id, with no `<ul>` or `<li>`, and its buttons are the theme's own, with the `rjsf-btn-now` and `rjsf-btn-clear` classes. Aim a selector for the list at the group:

```diff
-.list-inline .MuiSelect-select {
+#root_when .MuiSelect-select {
```

Update snapshots after renaming selectors.

## Verify

- Error, description and help styles apply again on invalid fields.
- Test queries for buttons, errors and descriptions find their elements.
- Updated snapshots show only the `rjsf-` prefixed classes and the new attributes.
