---
title: An if checks a null value as null
description: '`retrieveSchema()`, and so the field `Form` renders, checked an `if` against `{}` for `null` form data, and now checks it as `null`, as the validator does. Add the type it should match, such as `"type": "object"`, to the `if` to keep the earlier branch.'
packages: ['@rjsf/core', '@rjsf/utils']
uses: [form, utils-api]
schema: [defaults, type-lists]
affects: [appearance, data]
related: [field-holding-no-value-shows-neither-if-branch]
---

## Detect

- In your schema: a field whose type allows `null`, with an `if-then-else` on the field or in its `allOf`.
- In your form data or `default`: a `null` for that field, from the user or the server.
- On the rendered page: such a field holding `null` shows another branch's `title` or `description`.

## Change

A `null` the field holds, as its `default` or in its form data, is checked as `null`, as the validator checks it, where `retrieveSchema()`, and so the field `Form` renders, checked `null` form data as `{}` ([#5895](https://github.com/rjsf-team/react-jsonschema-form/issues/5895)).

- For `{ "type": ["number", "null"], "default": null, "if": { "type": "null" }, "then": { "const": null, "title": "Then" }, "else": { "const": 3, "title": "Else" } }`, on a property or at the root, `Form` showed `Else` while the data held `null`, and now shows `Then`.
- `{ "type": ["string", "null"], "if": { "const": null }, "then": { "title": "Null" }, "else": { "title": "Text" } }` with `null` showed `Text` and now shows `Null`.
- An `if` of only object keywords accepts `null`, so `{ "type": ["object", "null"], "if": { "required": ["a"] }, "then": …, "else": … }` with `null` picks the `then` where it picked the `else`.

To keep showing the earlier branch for `null`, say so in the `if`:

```diff
-"if": { "required": ["a"] },
+"if": { "type": "object", "required": ["a"] },
```

## Verify

- A field holding `null` shows the branch its `if` picks for `null`, the one validation applies.
