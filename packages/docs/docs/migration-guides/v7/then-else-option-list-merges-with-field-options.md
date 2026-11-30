---
title: A then or else list beside a field's own oneOf or anyOf is merged with it
description: 'The `oneOf`/`anyOf` list of the `then` or `else` that applies used to replace the field''s own, and now each own option is merged with each branch option. Rewrite `uiSchema.oneOf` entries for the own options, or move the own list into the `else`.'
packages: ['@rjsf/core', '@rjsf/utils']
uses: [form, ui-schema, utils-api]
schema: [any-of-one-of, defaults]
affects: [data, code, experience]
related: [ui-schema-option-entries-describe-own-options-with-all-of]
---

## Detect

- In your schema: a field with a `oneOf` or `anyOf` of its own and an `if` on the field whose `then` or `else` holds a list under the same keyword, without a `customMergeAllOf`.
- In your `uiSchema`: `oneOf`/`anyOf` entries for such a field, written for the branch's options.
- In your code or tests: `retrieveSchema()` results for such a field, or assertions on the options or labels its selector shows.
- On the rendered page: the selector offers more options than before, labelled after two options each, as "A, C".

## Change

Before, the list of the `then` or `else` that applies replaced the field's own: `retrieveSchema()` returned the branch's options, `Form` offered them alone, and `uiSchema.oneOf[i]` described the branch's option at `i`.

Now the data has to match both lists, so the field offers each of its own options merged with each of the branch's, its own options first. Each pair keeps both options' constraints and takes the branch option's `title`, `description`, `default` and other annotations. A pair whose options name different `$ref`s or `const`s, or `type`s no value meets both of, is left out ([#5930](https://github.com/rjsf-team/react-jsonschema-form/issues/5930)). `uiSchema.oneOf[i]` describes the field's own option at `i`, which each pair built from it reads, and each pair is labelled after both options, as "A, C".

```ts
const schema: RJSFSchema = {
  type: 'object',
  oneOf: [
    { title: 'A', properties: { a: { type: 'string' } } },
    { title: 'B', properties: { b: { type: 'string' } } },
  ],
  if: { properties: { x: { const: 1 } } },
  then: {
    oneOf: [
      { title: 'C', properties: { c: { type: 'string' } } },
      { title: 'D', properties: { d: { type: 'number' } } },
    ],
  },
};
retrieveSchema(context, schema, schema, { x: 1 }).oneOf.map((option) => option.title);
// Before: ['C', 'D']. After: ['C', 'D', 'C', 'D'], A×C, A×D, B×C and B×D, which Form labels 'A, C', 'A, D', 'B, C' and 'B, D'
```

Write the `uiSchema.oneOf`/`anyOf` entries for the field's own options, and give a branch option's label as its `title`:

```diff
 const uiSchema: UiSchema = {
   oneOf: [
-    { 'ui:title': 'uC' },
-    { 'ui:title': 'uD' },
+    { 'ui:title': 'uA' },
+    { 'ui:title': 'uB' },
   ],
 };
```

To keep offering the branch's options alone, move the field's own list into the `else`, so only one list applies at a time:

```diff
 const schema: RJSFSchema = {
   type: 'object',
-  oneOf: [A, B],
   if: { properties: { x: { const: 1 } } },
   then: { oneOf: [C, D] },
+  else: { oneOf: [A, B] },
 };
```

See [`oneOf`, `anyOf`, and `allOf`](../../json-schema/oneof.md#allof) for how merged options are built and labelled.

## Verify

- The selector offers the options you expect, labelled from your `uiSchema` entries and the branch options' `title`s.
- A `then` or `else` on the parent object that declares the property's list, as `then: { properties: { p: { oneOf: [C, D] } } }` does, still replaces the property's own list.
- So does the branch's list of a field with a `discriminator` where two merged options would pin its property to the same value, as it did in 6.11.1. Where only the field's own options declare the property and require it, nothing the form renders sets it and the form can't be submitted; write the list in an `allOf` entry to have it merged ([#5979](https://github.com/rjsf-team/react-jsonschema-form/issues/5979)).
