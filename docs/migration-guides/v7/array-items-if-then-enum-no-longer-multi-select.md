---
title: Array items whose if gives them an enum no longer make the array a multi-select
description: "An array whose `items` get an `enum` only from a `then` or `else` rendered checkboxes, and now renders a list of inputs, since its `items` are retrieved with no form data. Give `items` the `enum` itself to keep the checkboxes."
packages: ['@rjsf/core', '@rjsf/utils']
uses: [form, utils-api]
schema: [arrays, enums, defaults]
affects: [appearance, data]
related: [field-holding-no-value-shows-neither-if-branch]
---

## Detect

- In your schema: an array whose `items` have an `if` other than `true`, `false`, `{}` or a `$ref` to one, with a `then` or `else` that gives them an `enum`.
- On the rendered page: such an array renders a list of inputs where it rendered checkboxes or a multi-select.
- In your code: `isMultiSelect()` calls for such an array.

## Change

An array's `items` are retrieved with no form data to decide its widget, and [a field holding no value shows neither branch of its if](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/field-holding-no-value-shows-neither-if-branch.md) ([#5895](https://github.com/rjsf-team/react-jsonschema-form/issues/5895)). So a `then` or `else` that gives the `items` an `enum` no longer makes the array a multi-select, whatever items it holds. `{ "type": "array", "uniqueItems": true, "items": { "type": "string", "if": { "minLength": 1 }, "then": { "enum": ["a", "b"] } } }` rendered checkboxes and now renders a list of text inputs. `isMultiSelect()` returns `false` for it, as `isSelect()` does for its `items`. Each item is a text input, since its `items` have no `else` that lists values too. Where every branch lists its values, each item is a select of them all.

To keep the checkboxes, give `items` the `enum` itself:

```diff
-"items": { "type": "string", "if": { "minLength": 1 }, "then": { "enum": ["a", "b"] } }
+"items": { "type": "string", "enum": ["a", "b"] }
```

## Verify

- The array renders the checkboxes or multi-select you expect, and `isMultiSelect()` returns `true` for it.
