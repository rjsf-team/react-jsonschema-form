---
title: A required checkbox can be submitted unchecked
description: 'The browser refused to submit a required `boolean` checkbox left unchecked, whatever its schema allowed, and the form now submits it as `false`. Give a box that must be checked, such as a consent, `enum: [true]`.'
packages: ['@rjsf/core', '@rjsf/antd', '@rjsf/bootstrap3', '@rjsf/chakra-ui', '@rjsf/daisyui', '@rjsf/shadcn']
uses: [form]
schema: [enums]
affects: [data, experience]
related: [list-of-choices-with-no-default-starts-empty]
---

## Detect

- In your schema, a `boolean` property listed in `required` that renders a checkbox and has no `const` or `enum` of `true`, such as a consent or an acceptance of terms, in a form that v6's `@rjsf/core`, `@rjsf/antd`, `@rjsf/chakra-ui`, `@rjsf/daisyui`, `@rjsf/primereact` or `@rjsf/shadcn` rendered.
- On the rendered page, the form submits with that box unchecked, where the browser asked the user to check it.
- In your tests or snapshots, the `required` attribute is gone from the checkbox.

A form with `noHtml5Validate` already submitted `false`, and still does. Only the attribute goes from its checkbox.

## Change

`CheckboxWidget` put the browser's `required` attribute on every required checkbox, and the browser blocks a submit while such a box is unchecked. JSON Schema's `required` only asks for a value, and `false` is one. The attribute is now set only where the schema accepts nothing but `true`.

Where the user may leave the box unchecked, change nothing. Where they have to check it, say so in the schema:

```diff
 const schema = {
   type: 'object',
   required: ['agree'],
   properties: {
-    agree: { type: 'boolean', title: 'I agree to the terms' },
+    agree: { type: 'boolean', title: 'I agree to the terms', enum: [true] },
   },
 };
```

The box's label then ends with a `*`, which is part of its accessible name in some themes, so a test that finds it by its exact label, such as `getByLabelText('I agree to the terms')`, needs the new name or a pattern.

Don't use `const: true` for this. The form fills a `const` in as the field's default, so the box starts checked and the user agrees without doing anything.

## Verify

- A box that must be checked starts unchecked, and the form doesn't submit until the user checks it.
- A box the user may leave unchecked submits `false`.
- Stored data that holds `false` for a field given `enum: [true]` now fails validation.
