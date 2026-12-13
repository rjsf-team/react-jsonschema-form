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
- In your CSS, tests or snapshots, a Bootstrap 3 class aimed at a form from `@rjsf/core`, such as `form-group`, `form-control`, `control-label`, `btn-info`, `panel`, `list-group`, `help-block`, `text-danger` or `col-xs-5`.
- The rendered page: forms that used to show Bootstrap 3 inputs, buttons with glyphicons and a grid now show the browser's own controls.

## Change

`@rjsf/core`'s widgets and templates now render toolkit-independent HTML5 markup. No Bootstrap 3 class is rendered and core's default `classMap` is empty.

An app that keeps Bootstrap 3 moves to the deprecated `@rjsf/bootstrap3` package. It renders the markup `@rjsf/core` rendered through v6, with the `rjsf-` prefixed marker classes described in [core marker classes](./core-marker-classes-carry-rjsf-prefix.md). It is removed in v8.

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

To stay on `@rjsf/core`, aim those selectors at what it renders instead, and update snapshots:

| v6 selector                            | v7 selector                                                                                                                                                                                                                                                                                     |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `.form-group`                          | `.rjsf-field:not(fieldset)`, since an array's `<fieldset>` carries `rjsf-field` as well as the wrapper around it. For an additional property's two parts, `.rjsf-additional-property-key` and `.rjsf-additional-property-value`. For an `anyOf`/`oneOf` selector, `.rjsf-multi-schema-selector` |
| `.form-control`                        | `input`, `select` and `textarea`, without checkboxes and radios. They carry no class                                                                                                                                                                                                            |
| `.control-label`                       | `.rjsf-field-label`                                                                                                                                                                                                                                                                             |
| `.help-block`                          | `.rjsf-field-help`                                                                                                                                                                                                                                                                              |
| `.text-danger`                         | `.rjsf-error` under a field, and `.rjsf-errors li` in the error list                                                                                                                                                                                                                            |
| `.panel-danger` and its `.panel-title` | `.rjsf-errors` and `.rjsf-errors h3`                                                                                                                                                                                                                                                            |
| `.panel-default`                       | `.rjsf-multi-schema`                                                                                                                                                                                                                                                                            |
| `.btn-info`                            | `.rjsf-submit-button` for the submit button, and `.rjsf-button-info` for the others                                                                                                                                                                                                             |

A layout grid written for the Bootstrap 3 grid keeps its `className: 'row'` and `className: 'col-xs-4'` properties under `@rjsf/bootstrap3`. Under `@rjsf/core` it uses `span` instead, see [layout grid column width](./layout-grid-column-width-is-span.md).

## Verify

- The form shows Bootstrap 3 inputs, buttons and grid columns again.
- CSS or tests reading core's unprefixed marker classes still need the `rjsf-` prefix, see [core marker classes](./core-marker-classes-carry-rjsf-prefix.md).

## If you can't preserve it

`@rjsf/bootstrap3` is removed in v8. To leave Bootstrap 3 entirely, render `@rjsf/core` with its optional stylesheets, see [core layout stylesheet](./core-layout-needs-rjsf-css.md), or move to another theme.
