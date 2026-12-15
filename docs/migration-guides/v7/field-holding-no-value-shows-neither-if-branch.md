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
- On the rendered page: a branch's `title` or `description` no longer shows on an empty field, and a multi-select whose `items` have an `if` and list object constants offers options it left out. A string or number field whose values only a `then` or `else` lists is a text input, or a select of more values.

## Change

The `if` of such a field was checked against `{}`. A field holding no value now shows neither branch, as JSON Schema applies neither to an absent value, and its `if` is checked once its defaults give it a value: against its `default`, or the value the branch that `default` picks fills in ([#5895](https://github.com/rjsf-team/react-jsonschema-form/issues/5895)).

A field holds no value where its `type`, or the types its `oneOf` or `anyOf` options allow, holds neither an object nor an array, or where a `const`, an `enum` or a list of options each listed by its own `const` or `enum` lists its values, an object's or an array's included. Any other field, one with no `type` included, is still checked against `{}`, filled in with its defaults. An `if` of `true`, `false`, `{}` or a `$ref` to one gives every value the same answer, so it still picks its branch for a field holding no value, as before.

At the root, and for a property with the `if-then-else` in its `allOf` under `allOf: 'populateDefaults'`, a field with no `default` started from the branch `{}` picked. This started as `3` and now starts empty:

```json
{ "type": "number", "if": { "maximum": 10 }, "then": { "const": 3 } }
```

So do `"if": { "type": "object" }`, `{ "title": "any" }`, `{ "not": { "const": 3 } }` and `{ "minimum": 10 }` with `"then": { "const": 3 }`, and `"if": { "type": "number" }`, `{ "const": 3 }` and `{ "not": { "minimum": 10 } }` with `"else": { "const": 3 }`. `"if": true` or `{}` with that `then`, and `"if": false` with that `else`, still start as `3`.

- With no form data, `retrieveSchema()`, and so the field `Form` renders, merges neither branch, so neither branch's `title`, `description` or `enum` shows. `{ "type": "string", "if": { "minLength": 1 }, "then": { "title": "Then" }, "else": { "title": "Else" } }` showed `Then`, and with `"if": { "const": "a" }` showed `Else`. Both now show neither.
- A string or number field whose values only a `then` or `else` lists was a select of the `enum` or options of the branch its value picked. Where both branches list values, it is now a select of the values of both, empty or not. Where one lists none, so the field can hold a value that isn't listed, it is a text input. `{ "type": "string", "if": { "maxLength": 5 }, "then": { "enum": ["small", "large"] } }` is a text input, and with `"ui:widget": "select"` a select of `small` and `large`.
- A `NaN` the field holds is read as no value there too. `{ "type": "number", "if": { "not": { "minimum": 10 } }, "then": { "title": "Small", "default": 1 }, "else": { "title": "Big", "default": 99 } }` holding `NaN` showed `Small` and now shows neither, as its defaults, which take neither branch's `default`, already read it.
- An `anyOf`/`oneOf` option is checked as part of the field offering it, so the option selector's labels and the option `Form` renders follow the same rule. `{ "type": "string", "oneOf": [{ "if": { "minLength": 3 }, "then": { "title": "Long", "const": "abc" } }, { "title": "Other" }] }` with no form data labelled its first option `Long` and now labels it `Option 1`, as the option stands. With `"abcd"` it still labels it `Long`. Its defaults follow the rule too: with `"then": { "title": "Long", "default": "abcd" }`, switching to `Other` and back fills in `abcd` no more than starting on the option does. An option of a field whose `type` allows an object is still checked against `{}`, unless a `const`, an `enum` or a list of options each listed by its own `const` or `enum` lists the values of the field or the option. Its `if` is then checked against the value the field's defaults fill it with, such as the `{}` an object listed by the option's `const` is filled with under `constAsDefaults: 'never'`.
- A field with a `default` is checked against it, then against the value the branch it picks fills in. At the root, `{ "type": "number", "default": 5, "if": { "maximum": 3 }, "then": { "const": 3 } }` started as `3` and now starts as `5`. `{ "type": "number", "default": 5, "if": { "minimum": 7 }, "else": { "const": 10 } }` started as `5`, which its `else` rejects, and now starts as `10`, at the root and on a property, with no `type` or with `"type": ["number", "object"]` too. So does a property `{ "type": "number", "default": 5, "if": { "maximum": 7 }, "then": { "const": 10 } }`. `{ "type": ["number", "null"], "default": null, "if": { "type": "null" }, "then": { "const": null }, "else": { "const": 3 } }` at the root started as `3` and now starts as `null`.
- A property with no `type`, or with one allowing an object, whose values no `const`, `enum` or list of options each listed by its own `const` or `enum` lists, is checked against `{}` as the root is. `{ "default": 5, "if": { "maximum": 3 }, "then": { "const": 3 } }` on a property started as `5` and now starts as `3`, as it does at the root, except under `emptyObjectFields: 'skipEmptyDefaults'`. A property with no `type` inheriting `10` from its object's `default`, with `"if": { "maximum": 3 }, "then": { "const": { "a": 1 } }`, started as `10` and now starts as `{ "a": 1 }`.
- A field whose values a `const`, an `enum` or a list of options each listed by its own `const` or `enum` lists holds no value too, an object's or an array's included. `{ "type": "object", "enum": [{ "k": "a" }, { "k": "b" }], "if": { "properties": { "k": { "const": "a" } } }, "then": { "const": { "k": "a" } } }` on a required property started as `{}` and now starts with no value, and a multi-select whose `items` are such a field offers every option the `items` accept, where it offered only those of the branch `{}` picked. An object or array listed by its `const` alone, or by its option's, still starts from the branch the value its defaults fill it with picks: its `const`, or `{}` or `[]` under `constAsDefaults: 'never'`.

Update the tests and stored values that expect the earlier starting data. To start such a field from a value, give it that value as its `default`, and to show a `title` while it is empty, give the field that `title`:

```diff
-"n": { "type": "number", "if": { "minimum": 10 }, "then": { "const": 10 } }
+"n": { "type": "number", "default": 10, "if": { "minimum": 10 }, "then": { "const": 10 } }
```

See [`allOf`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/form-props#allof) under `defaultFormStateBehavior` for how an `if` is checked.

## Verify

- An empty field starts with the `default` and shows the `title` you gave it, and takes a branch's once it holds a value that branch's `if` accepts.
- The option selector labels an option with an `if` by the option as it stands until the field holds a value.
- A multi-select whose `items` have an `if` and list their values with a `const`, an `enum` or constant options offers the options you expect.
- A string or number field whose values only a `then` or `else` lists renders the select or text input you expect.
