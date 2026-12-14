---
title: Bootstrap 3 markup moved from core to @rjsf/bootstrap3
description: '`@rjsf/core` no longer renders any Bootstrap 3 class, and its default `classMap` is empty. To keep Bootstrap 3, import `Form` or `Theme` from the deprecated `@rjsf/bootstrap3` package.'
packages: ['@rjsf/core', '@rjsf/bootstrap3']
uses: [form, markup]
schema: []
affects: [setup, appearance]
related: [core-layout-needs-rjsf-css, core-marker-classes-carry-rjsf-prefix, layout-grid-column-width-is-span]
---

## Detect

- `import Form from '@rjsf/core'` in your code, with Bootstrap 3 CSS loaded on the page.
- In your CSS, tests or snapshots, a Bootstrap 3 class aimed at a form from `@rjsf/core`, such as `form-group`, `form-control`, `control-label`, `btn-info`, `panel`, `list-group`, `help-block`, `text-danger`, `disabled`, `hidden` or `col-xs-5`.
- The rendered page: forms that used to show Bootstrap 3 inputs, buttons with glyphicons and a grid now show the browser's own controls.

## Change

`@rjsf/core`'s widgets and templates now render toolkit-independent HTML5 markup. No Bootstrap 3 class is rendered and core's default `classMap` is empty.

An app that keeps Bootstrap 3 moves to the deprecated `@rjsf/bootstrap3` package. It renders the markup `@rjsf/core` rendered through v6, with the `rjsf-` prefixed marker classes described in [core marker classes](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/core-marker-classes-carry-rjsf-prefix.md). It is removed in v8.

Add `@rjsf/bootstrap3` to your `package.json`, then change the import:

```diff
-import Form from '@rjsf/core';
+import Form from '@rjsf/bootstrap3';
```

If you build the form with `withTheme`, pass `@rjsf/bootstrap3`'s `Theme` export:

```diff
+import { Theme } from '@rjsf/bootstrap3';
-const Form = withTheme(MyTheme);
+const Form = withTheme(Theme);
```

To stay on `@rjsf/core`, import its [layout stylesheet](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/core-layout-needs-rjsf-css.md), aim those selectors at what it renders instead, and update snapshots:

| v6 selector                                                                                                               | v7 selector                                                                                                                                                                                                                                                                                                       |
| ------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `.form-group`                                                                                                             | `.rjsf-field:not(fieldset)`, since an array's `<fieldset>` carries `rjsf-field` as well as the wrapper around it. For an additional property's two parts, `.rjsf-additional-property-key` and `.rjsf-additional-property-value`. For an `anyOf`/`oneOf` selector, `.rjsf-multi-schema-selector`                   |
| `.form-control`                                                                                                           | `input`, `select` and `textarea`, without checkboxes and radios. They carry no class                                                                                                                                                                                                                              |
| `.control-label`                                                                                                          | `.rjsf-field-label`                                                                                                                                                                                                                                                                                               |
| `.help-block`                                                                                                             | `.rjsf-field-help`                                                                                                                                                                                                                                                                                                |
| `.text-danger`                                                                                                            | `.rjsf-error` under a field, `.rjsf-errors li` in the error list, and `.rjsf-cyclic-schema-message` for a cyclic schema's message                                                                                                                                                                                 |
| `.panel`, `.panel-danger`, `.panel-default`                                                                               | `.rjsf-errors` for the error list, which was the `.panel-danger`, and `.rjsf-multi-schema` for an `anyOf`/`oneOf` field, which was the `.panel-default`                                                                                                                                                           |
| `.panel-title`                                                                                                            | `.rjsf-errors h3`                                                                                                                                                                                                                                                                                                 |
| `.list-group`, `.list-group-item`                                                                                         | `.rjsf-errors ul`, `.rjsf-errors li`                                                                                                                                                                                                                                                                              |
| `.btn`                                                                                                                    | `.rjsf-submit-button` for the submit button, `.rjsf-button` for those with an icon, `.rjsf-btn-now` and `.rjsf-btn-clear` for a date widget's, and `.rjsf-cyclic-schema-expand` for a cyclic schema's                                                                                                             |
| `.btn-info`                                                                                                               | `.rjsf-submit-button` for the submit button, `.rjsf-button-info` for the add buttons, and `.rjsf-btn-now` for a date widget's                                                                                                                                                                                     |
| `.btn-default`, `.btn-danger`                                                                                             | `.rjsf-button-default`, `.rjsf-button-danger`                                                                                                                                                                                                                                                                     |
| `.btn-warning`                                                                                                            | `.rjsf-btn-clear` for a date widget's button, and `.rjsf-cyclic-schema-expand` for a cyclic schema's                                                                                                                                                                                                              |
| `.btn-group`                                                                                                              | `.rjsf-array-item-toolbox`                                                                                                                                                                                                                                                                                        |
| `.disabled`                                                                                                               | `[data-disabled]`, on a checkbox or radio option                                                                                                                                                                                                                                                                  |
| `.hidden`                                                                                                                 | `[hidden]`                                                                                                                                                                                                                                                                                                        |
| `.row`, `.col-xs-5` and the other grid classes of core's own templates                                                    | `.rjsf-array-item-list` for an array's items, `.rjsf-array-item-toolbox` for an item's buttons, and `.rjsf-additional-property` for an additional property's row, whose two `.col-xs-5` are `.rjsf-additional-property-key` and `.rjsf-additional-property-value`. Elsewhere, leave the class out of the selector |
| `.bs-callout`, `.bs-callout-info`, `.btn-block`, `.btn-sm`, `.panel-body`, `.panel-heading`, `.pull-right`, `.text-right` | Nothing in their place. Leave the class out of the selector, or aim at the element's `rjsf-` class                                                                                                                                                                                                                |

A layout grid written for the Bootstrap 3 grid keeps its `className: 'row'` and `className: 'col-xs-4'` properties under `@rjsf/bootstrap3`. Under `@rjsf/core` it uses `span` instead, see [layout grid column width](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/layout-grid-column-width-is-span.md).

## Verify

- The form shows Bootstrap 3 inputs, buttons and grid columns again.
- CSS or tests reading core's unprefixed marker classes still need the `rjsf-` prefix, see [core marker classes](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/core-marker-classes-carry-rjsf-prefix.md).

## If you can't preserve it

`@rjsf/bootstrap3` is removed in v8. To leave Bootstrap 3 entirely, render `@rjsf/core` with its optional stylesheets, see [core layout stylesheet](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/core-layout-needs-rjsf-css.md), or move to another theme.
