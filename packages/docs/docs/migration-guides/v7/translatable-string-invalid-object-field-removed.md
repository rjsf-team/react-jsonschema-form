---
title: An incomplete ui:order renders the object, and InvalidObjectField is removed
description: "An object whose `ui:order` left out a property or repeated `*` drew an error, and now renders. List the properties or add one `*`, update tests for the error, and drop the removed `TranslatableString.InvalidObjectField` from a `translateString`."
packages: ['@rjsf/core', '@rjsf/utils']
uses: [typescript, form-props, ui-schema, markup]
affects: [code, experience, appearance]
related: [file-info-is-plain-text, translate-string-table-needs-new-keys]
codemod: renames
---

## Detect

- In a custom `translateString` or a translation table, a reference to `TranslatableString.InvalidObjectField`.
- The type checker reports `Property 'InvalidObjectField' does not exist on type` followed by the type of `TranslatableString`.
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

No string names the error either. Remove the case from a custom `translateString`:

```diff
 switch (key) {
-  case TranslatableString.InvalidObjectField:
-    return translated.invalidObjectField;
   default:
     return englishStringTranslator(key, params);
 }
```

## Verify

- The custom `translateString` compiles.
- An object that showed the error shows all its fields, in the order you want, and the console has no warning about its `ui:order`.
- The form submits the values of those fields, and a required one among them that is empty now shows its own error.
