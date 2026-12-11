---
title: A keyword in a then or else is met with the field's own
description: "A constraint in a `then`, `else`, `dependencies` schema or merged option replaced the field's own. Now both hold, as in an `allOf`; the branch's annotations, `type`, `enum`, `const` and `format` still win. Move a bound a branch loosens into each branch."
packages: ['@rjsf/core', '@rjsf/utils']
uses: [form, utils-api]
schema: [enums, arrays, any-of-one-of]
affects: [data, experience]
related:
  [
    then-else-tuple-meets-field-tuple-by-position,
    then-else-option-list-merges-with-field-options,
    branch-redeclaration-keeps-own-constraints,
  ]
---

## Detect

- In your schema: a field declaring a bound, such as `minimum`, `maximum`, `minLength`, `maxLength`, `minItems`, `maxItems`, `multipleOf` or `pattern`, that a `then`, `else` or `dependencies` schema declares again with a looser value, on the field or on a parent object, as `then: { properties: { seats: { maximum: 500 } } }` for a field declaring `maximum: 10`.
- In your schema: a field declaring a `uniqueItems`, a `contains` or a `propertyNames` that a branch declares again, or a `dependencies` key the field writes as a list of names and the branch as a schema, or the other way round.
- In your schema: an array field declaring a tuple where a branch declares one `items` schema, or one `items` schema where a branch declares a tuple, or a tuple under `items` where a branch declares `prefixItems`.
- In your schema: an object with `dependencies` and an `anyOf` or `oneOf` whose matching option declares a tuple for a property that declares its own.
- In your code or tests: `retrieveSchema()` or `getDefaultFormState()` results for such a field.
- On the rendered page: such a field keeps the stricter limit, or renders the field's own tuple positions.

## Change

Before, a keyword the branch declared replaced the one the field declared, so the form rendered and validated live against the branch's alone, though a validator given the schema applies both. Now the two are met keyword by keyword, as two entries of an `allOf` are:

- A bound keeps the stricter value. Two `pattern`s both hold, the branch's in an `allOf`, so an error names the pattern it fails as written. A whole-number `multipleOf` is a multiple of both, which live validation names in its error: `multipleOf: 2` on the field and `multipleOf: 3` in the branch report `must be multiple of 6` live, where a submit reports `must be multiple of 3`. `uniqueItems` holds where either asks for it. A decimal `multipleOf`, or one whose least multiple with the field's is too large to divide by exactly, is the branch's, since such a multiple rejects values a validator's division accepts.
- A `not`, an `allOf` and the `dependentRequired` lists of both are kept, as they are where [a branch redeclares them](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/branch-redeclaration-keeps-own-constraints.md), and so are those beneath any keyword both declare, such as a `contains`. Two `contains` that differ both hold, the branch's in an `allOf` with its own `minContains` and `maxContains`. A `dependencies` key one writes as a list of names and the other as a schema is met into one schema that requires those names too.
- One `items` schema is met with each position of the other side's tuple and describes the items past it. A tuple under `items` and one under `prefixItems` are met into one `prefixItems` tuple.
- A tuple an option merged beside `dependencies` declares is met with the field's own position by position, as [a `then`'s is](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/then-else-tuple-meets-field-tuple-by-position.md).

A branch still changes what it is declared to change. Its `title`, `description`, `default`, `examples`, `readOnly` and `writeOnly` win, as do the keywords naming the kind of value or the values outright: its `type`, `enum`, `const` and `format`. An object `default` is laid over the field's key by key, so `default: { x: 1 }` on the field and `default: { y: 2 }` in the branch fill `{ x: 1, y: 2 }`, as before. An object `const` is no longer merged that way: the branch's `const: { y: 2 }` is the whole value, where v6 built `{ x: 1, y: 2 }`, a value neither schema names. A property it adds is rendered where the field's `additionalProperties` is `false`. Its `anyOf` or `oneOf` is [merged with the field's](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/then-else-option-list-merges-with-field-options.md) as before.

With this schema and the form data `{ plan: 'pro' }`, `seats` took up to 500 and offered no error at 200, which the validator rejected on submit. It now keeps `maximum: 10`:

```ts
import { RJSFSchema } from '@rjsf/utils';

const schema: RJSFSchema = {
  type: 'object',
  properties: {
    plan: { type: 'string', enum: ['free', 'pro'] },
    seats: { type: 'integer', minimum: 1, maximum: 10 },
  },
  if: { properties: { plan: { const: 'pro' } }, required: ['plan'] },
  then: { properties: { seats: { maximum: 500 } } },
};
```

To let a branch loosen a keyword, move it off the field and into each branch, which is also what makes the validator accept the value:

```diff
   properties: {
     plan: { type: 'string', enum: ['free', 'pro'] },
-    seats: { type: 'integer', minimum: 1, maximum: 10 },
+    seats: { type: 'integer', minimum: 1 },
   },
   if: { properties: { plan: { const: 'pro' } }, required: ['plan'] },
   then: { properties: { seats: { maximum: 500 } } },
+  else: { properties: { seats: { maximum: 10 } } },
```

## Verify

- Under each branch the field shows the limit you expect, and a value the form accepts passes validation on submit.
- A `transformErrors` that reads `params.multipleOf` of a field both declare a `multipleOf` for gets the multiple of both while live validation runs.
- A field a branch relabels keeps the branch's `title`, `description` and `default`.
- An array field whose branch declares one `items` schema keeps its own tuple positions, each with the branch's constraints.
- `retrieveSchema()` results hold the keywords of both the field and the branch.
