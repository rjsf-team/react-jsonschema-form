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
- Selectors for `list-inline` or `list-inline-item` aimed at the date parts of an `alt-date` or `alt-datetime` widget in `@rjsf/core` or `@rjsf/shadcn`. Rules for your own lists stay.
- Selectors for `form-additional` in a form rendered by `@rjsf/core`, or for the button inside `.rjsf-array-item-add` or `.rjsf-object-property-expand` in one rendered by `@rjsf/core` or `@rjsf/daisyui`.
- Snapshot tests of forms rendered by `@rjsf/core`, or by a theme's components that fall back to core.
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

The controls carry no `data-invalid`, so aim `.has-error` by itself or around a control at the wrapper's class, such as `.rjsf-field-error input`.

`@rjsf/bootstrap3` keeps the Bootstrap classes, `has-error`, `glyphicon`, `checkbox`, `radio` and `form-additional` among them, and the `<p>` around its add buttons. In an app that moves to it, rename the marker classes alone and leave selectors for those as they are. Only `hidden` is gone there too: aim `.hidden` at `[hidden]`.

Under `@rjsf/core`, buttons render as `<button class="rjsf-button rjsf-button-{kind}">` with an inline SVG icon in place of a glyphicon. A hidden field uses the `hidden` attribute under both packages.

The add buttons of `@rjsf/core` and `@rjsf/daisyui` carry `rjsf-array-item-add` or `rjsf-object-property-expand` themselves, where the `<p>` around each button did:

```diff
-.rjsf-array-item-add button {
+button.rjsf-array-item-add {
```

The button no longer sits in a narrow grid column, so drop a `width: 100%` from it, which now fills the whole row, and check rules that align it.

The key and the value of an additional property sit in `.rjsf-additional-property-key` and `.rjsf-additional-property-value`, where both were in a `.form-additional`. Core's inputs no longer carry a `label` attribute.

The `<form>` keeps its `rjsf` class beside the `className` prop. A form given a `className` to keep `.rjsf` rules off it now takes them, `rjsf.css` and `rjsf-theme.css` included.

`TitleField` renders a `<div class="rjsf-title">` where it heads no `<fieldset>`, as in a layout grid's header. Aim a `legend` selector for that title at `.rjsf-title`.

Core's `AltDateWidget` lists its date parts in a `<ul class="rjsf-alt-date-list">`, without `list-inline` on the list or `list-inline-item` on its items. `@rjsf/shadcn` renders the same list. Aim a selector for the list at `.rjsf-alt-date-list`, and one for its items at `.rjsf-alt-date-list > li`.

The other themes fall back to core for a few components, which render the prefixed markers too: `UnsupportedField` in every theme, `FileWidget` and `ColorWidget` in most, and `AltDateWidget` in `@rjsf/daisyui`, `@rjsf/react-bootstrap` and `@rjsf/shadcn`. `@rjsf/react-bootstrap` gives `AltDateWidget` Bootstrap 5 classes through its `classMap`, and `@rjsf/daisyui` and `@rjsf/shadcn` give it their own. Those two themes render most of core's templates through a class map of their own, see [daisyUI](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/daisyui-renders-core-components.md) and [shadcn](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/shadcn-renders-core-templates.md).

Update snapshots after renaming selectors.

## Verify

- Error, description and help styles apply again on invalid fields.
- Test queries for buttons, errors and descriptions find their elements.
- Updated snapshots show only the `rjsf-` prefixed classes and the new attributes.
