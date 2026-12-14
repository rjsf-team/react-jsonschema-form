---
title: An incomplete ui:order renders the object instead of an error
description: 'An object whose `ui:order` left out a property or repeated `*` drew an error in place of its fields, and now draws the fields. List every property or add one `*`, and update tests and CSS for the error.'
packages: ['@rjsf/core']
uses: [ui-schema, markup]
schema: []
affects: [experience, appearance]
related: [translatable-string-invalid-object-field-removed]
codemod: css-classes
---

## Detect

- In your uiSchema, a `ui:order` that has no `*` and leaves out a property of its object, or that has more than one `*`.
- In your CSS, tests or snapshots, the `rjsf-config-error` class, or text such as `uiSchema order list does not contain property`.

## Change

An object with such a `ui:order` rendered a red message with the `rjsf-config-error` class, and its schema, in place of its fields. It now renders its fields. The properties a `ui:order` leaves out come after the ones it lists, and a warning in the console names them. Every `*` after the first is ignored.

List every property in the order you want, or put one `*` where the rest go:

```diff
 const uiSchema = {
-  'ui:order': ['firstName', 'lastName'],
+  'ui:order': ['firstName', 'lastName', '*'],
 };
```

Nothing renders `rjsf-config-error` any more. Remove CSS for it, and change a test or snapshot that expects the message to expect the object's fields.

## Verify

- An object that showed the error shows all its fields, in the order you want, and the console has no warning about its `ui:order`.
- The form submits the values of those fields, and a required one among them that is empty now shows its own error.
