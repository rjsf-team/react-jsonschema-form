---
title: A field holding no value shows neither branch of its if
description: "The `if` of a field with no form data was checked against `{}`, so a branch's `const`, `default` or `title` applied; now neither branch applies until its defaults give it a value. Give the field the `default` or `title` you want it to start with."
packages: ['@rjsf/core', '@rjsf/utils']
uses: [form, utils-api]
schema: [defaults, any-of-one-of]
affects: [data, appearance]
related: [array-items-if-then-enum-no-longer-multi-select, if-checks-a-null-value-as-null, default-decides-an-if-as-form-data-does]
---

## Detect

- In your schema: a field whose `if-then-else`, on the field or in its `allOf`, has a `then` or `else` that gives it a `const`, a `default` or a presentation keyword such as a `title`, `description` or `enum`.
- In your form data: no value for that field, or a value the defaults replace such as a `NaN`.
- In your tests or stored values: the form data such a form starts with, a `getDefaultFormState()` result for it, or a `retrieveSchema()` result with no form data.
- On the rendered page: a branch's `title` or `description` no longer shows on an empty field.

## Change

The `if` of such a field was checked against `{}`. A field holding no value now shows neither branch, as JSON Schema applies neither to an absent value, and its `if` is checked once its defaults give it a value: against its `default`, or the value the branch that `default` picks fills in ([#5895](https://github.com/rjsf-team/react-jsonschema-form/issues/5895)).

A field holds no value where its `type`, or the types its `oneOf` or `anyOf` options allow, holds neither an object nor an array, or where it has no `type` but an `enum` or a `const` of such values. Any other field, one with no `type` included, is still checked against `{}`, filled in with its defaults. An `if` of `true`, `false`, `{}` or a `$ref` to one gives every value the same answer, so it still picks its branch for a field holding no value, as before.

At the root, and for a property with the `if-then-else` in its `allOf` under `allOf: 'populateDefaults'`, a field with no `default` started from the branch `{}` picked. This started as `3` and now starts empty:

```json
{ "type": "number", "if": { "maximum": 10 }, "then": { "const": 3 } }
```

So do `"if": { "type": "object" }`, `{ "title": "any" }`, `{ "not": { "const": 3 } }` and `{ "minimum": 10 }` with `"then": { "const": 3 }`, and `"if": { "type": "number" }`, `{ "const": 3 }` and `{ "not": { "minimum": 10 } }` with `"else": { "const": 3 }`. `"if": true` or `{}` with that `then`, and `"if": false` with that `else`, still start as `3`.

- With no form data, `retrieveSchema()`, and so the field `Form` renders, merges neither branch, so neither branch's `title`, `description` or `enum` shows. `{ "type": "string", "if": { "minLength": 1 }, "then": { "title": "Then" }, "else": { "title": "Else" } }` showed `Then`, and with `"if": { "const": "a" }` showed `Else`. Both now show neither.
- A `NaN` the field holds is read as no value there too. `{ "type": "number", "if": { "not": { "minimum": 10 } }, "then": { "title": "Small", "default": 1 }, "else": { "title": "Big", "default": 99 } }` holding `NaN` showed `Small` and now shows neither, as its defaults, which take neither branch's `default`, already read it.
- An `anyOf`/`oneOf` option is checked as part of the field offering it, so the option selector's labels and the option `Form` renders follow the same rule. `{ "type": "string", "oneOf": [{ "if": { "minLength": 3 }, "then": { "title": "Long", "const": "abc" } }, { "title": "Other" }] }` with no form data labelled its first option `Long` and now labels it `Option 1`, as the option stands. With `"abcd"` it still labels it `Long`. Its defaults follow the rule too: with `"then": { "title": "Long", "default": "abcd" }`, switching to `Other` and back fills in `abcd` no more than starting on the option does. An option of a field whose `type` allows an object is still checked against `{}`.
- A field with a `default` is checked against it, then against the value the branch it picks fills in. At the root, `{ "type": "number", "default": 5, "if": { "maximum": 3 }, "then": { "const": 3 } }` started as `3` and now starts as `5`. `{ "type": "number", "default": 5, "if": { "minimum": 7 }, "else": { "const": 10 } }` started as `5`, which its `else` rejects, and now starts as `10`, at the root and on a property, with no `type` or with `"type": ["number", "object"]` too. So does a property `{ "type": "number", "default": 5, "if": { "maximum": 7 }, "then": { "const": 10 } }`. `{ "type": ["number", "null"], "default": null, "if": { "type": "null" }, "then": { "const": null }, "else": { "const": 3 } }` at the root started as `3` and now starts as `null`.
- A property with no `type`, or with one allowing an object, is checked against `{}` as the root is. `{ "default": 5, "if": { "maximum": 3 }, "then": { "const": 3 } }` on a property started as `5` and now starts as `3`, as it does at the root, except under `emptyObjectFields: 'skipEmptyDefaults'`. A property with no `type` inheriting `10` from its object's `default`, with `"if": { "maximum": 3 }, "then": { "const": { "a": 1 } }`, started as `10` and now starts as `{ "a": 1 }`.

Update the tests and stored values that expect the earlier starting data. To start such a field from a value, give it that value as its `default`, and to show a `title` while it is empty, give the field that `title`:

```diff
-"n": { "type": "number", "if": { "minimum": 10 }, "then": { "const": 10 } }
+"n": { "type": "number", "default": 10, "if": { "minimum": 10 }, "then": { "const": 10 } }
```

See [`allOf`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/form-props#allof) under `defaultFormStateBehavior` for how an `if` is checked.

## Verify

- An empty field starts with the `default` and shows the `title` you gave it, and takes a branch's once it holds a value that branch's `if` accepts.
- The option selector labels an option with an `if` by the option as it stands until the field holds a value.
