---
title: Option names given by position count the options of every if branch
description: 'A `ui:enumNames` list, or `oneOf`/`anyOf` `uiSchema` entries, named the options of the one `then` or `else` a field showed, and now name those of both in order. List a name for every option, or key `ui:enumNames` by value.'
packages: ['@rjsf/core']
uses: [ui-schema]
schema: [enums, any-of-one-of]
affects: [experience, data]
related: [field-holding-no-value-shows-neither-if-branch]
---

## Detect

- In your schema: a field, or the `items` of a multi-select, with no `enum`, `oneOf` or `anyOf` of constants of its own, whose `if` has a `then` and `else` that list its values.
- In that schema: no `type`, or one that allows a boolean, an object or an array. A field of any other `type`, such as a string, shows no select of values only its branches list, since [a field holding no value shows neither branch of its if](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/field-holding-no-value-shows-neither-if-branch.md).
- In your `uiSchema`: a `ui:enumNames` list, or a `oneOf` or `anyOf` list of entries with a `ui:title`, for that field or those `items`.
- On the rendered page: an option labelled with the name of another, or one at the end of the list that shows its value.

## Change

Such a select used to offer the options of one branch, and read the names from the start of the list for that branch. It now offers the options of every branch, so the names count through all of them, in the order the schema writes the branches ([#6196](https://github.com/rjsf-team/react-jsonschema-form/pull/6196)). An option a branch lists counts even where the select leaves it out because its value takes the other branch, and one that two branches list counts once. On a boolean, a `ui:enumNames` list names `true` first and `false` second, unless one branch's `enum` lists both. `oneOf` or `anyOf` entries on a boolean name the options of the branch `true` takes first, then those of the branch `false` takes, whichever of them is the `then`.

With this schema, `['Ex', 'Why']` named `x` and `y`. It now names `a` and `x`, so picking Why stores `x` where it stored `y`:

```json
{
  "if": { "const": "a" },
  "then": { "enum": ["a"] },
  "else": { "enum": ["x", "y"] }
}
```

Name the options of every branch, in order:

```diff
 const uiSchema = {
-  letter: { 'ui:enumNames': ['Ex', 'Why'] },
+  letter: { 'ui:enumNames': ['A', 'Ex', 'Why'] },
 };
```

For string, number and boolean `enum` values, a map names each by its value, whichever branch lists it:

```ts
const uiSchema = {
  letter: { 'ui:enumNames': { a: 'A', x: 'Ex', y: 'Why' } },
};
```

Each keyword is counted on its own: `ui:enumNames` names only `enum` values, and an `anyOf` or `oneOf` entry names only an option of that keyword.

## Verify

- Each option shows its own name, and picking it stores the value that name stands for.
