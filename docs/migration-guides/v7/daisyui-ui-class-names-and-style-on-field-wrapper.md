---
title: daisyUI puts a field's classes and ui:style once, on the field wrapper
description: "`ui:classNames` and a field's `rjsf-field` classes used to land on both the field wrapper and its inner `.field-template` div, and `ui:style` on the inner div alone. All now go on the wrapper, so point CSS and tests at it."
packages: ['@rjsf/daisyui']
uses: [ui-schema, markup]
schema: []
affects: [appearance]
related: [daisyui-wrap-if-additional-template-applies-style]
codemod: css-classes
---

## Detect

- In your CSS or tests, a selector that reads a field's type or error state off `.field-template`, such as `.field-template.rjsf-field-error`.
- In your CSS or tests, a selector that reaches a field's `ui:classNames` on `.field-template`, or reads its `ui:style` off that element.
- In your `uiSchema`, a `ui:classNames` that draws a border or padding, which used to render twice, one nested inside the other.

## Change

`@rjsf/daisyui`'s `FieldTemplate` applied `ui:classNames` twice: once on the `WrapIfAdditionalTemplate` wrapper it renders every field in, and again on its own inner `field-template` div. It applied `ui:style` to that inner div alone ([#5327](https://github.com/rjsf-team/react-jsonschema-form/issues/5327)). Both now go to the wrapper, the way `@rjsf/core` and every other theme applies them.

The field's own classes, `rjsf-field`, the one for its type such as `rjsf-field-string`, and `rjsf-field-error`, were on both elements too, and are now on the wrapper alone.

Move selectors and assertions to the wrapper above `.field-template`:

```diff
-.field-template.rjsf-field-error > label {
+.rjsf-field-error > .field-template > label {
```

An additional property's wrapper is `.wrap-if-additional-template`, which holds the `.field-template` in its `.rjsf-additional-property-value`. Reach its label with `.wrap-if-additional-template.rjsf-field-error > .grid > .rjsf-additional-property-value > .field-template > label`.

`ui:options.daisy`'s own `className`, `style` and `theme` are unaffected. They still style the inner div, which is the theme's per-field theming.

## Verify

- A border or padding from `ui:classNames` draws once.
- `ui:style` and `ui:classNames` are on the same element, the wrapper.
- If you register your own `WrapIfAdditionalTemplate`, it now has to apply `style`; see [A daisyUI WrapIfAdditionalTemplate of your own applies ui:style](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/daisyui-wrap-if-additional-template-applies-style.md).
