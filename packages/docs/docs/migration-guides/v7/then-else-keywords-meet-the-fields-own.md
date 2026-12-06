---
title: A keyword in a then or else is met with the field's own
description: "A keyword a `then`, `else`, `dependencies` schema or merged option declared for a field replaced the field's own, and now both hold, as in an `allOf`. Move a bound, `enum` or `type` a branch is meant to loosen off the field and into each branch."
packages: ['@rjsf/core', '@rjsf/utils']
uses: [form, utils-api]
schema: [enums, arrays, any-of-one-of]
affects: [data, experience]
related: [then-else-tuple-meets-field-tuple-by-position, then-else-option-list-merges-with-field-options]
---

## Detect

- In your schema: a field declaring a bound, such as `minimum`, `maximum`, `minLength`, `maxLength`, `minItems`, `maxItems`, `multipleOf` or `pattern`, that a `then`, `else` or `dependencies` schema declares again with a looser value, on the field or on a parent object, as `then: { properties: { seats: { maximum: 500 } } }` for a field declaring `maximum: 10`.
- In your schema: a field declaring an `enum` that a branch declares again with a value the field's own leaves out.
- In your schema: a field declaring a `type` that a branch widens, as `then: { type: ['string', 'null'] }` for a field declaring `type: 'string'`.
- In your schema: a field declaring a `not`, an `allOf`, a `dependencies` or `dependentRequired` entry or a `uniqueItems` that a branch declares again.
- In your schema: an array field declaring a tuple where a branch declares one `items` schema, or one `items` schema where a branch declares a tuple, or a tuple under `items` where a branch declares `prefixItems`.
- In your schema: an object with `dependencies` and an `anyOf` or `oneOf` whose matching option declares a tuple for a property that declares its own.
- In your code or tests: `retrieveSchema()` or `getDefaultFormState()` results for such a field.
- On the rendered page: such a field keeps the stricter limit, offers fewer options, or renders the field's own tuple positions.

## Change

Before, a keyword the branch declared replaced the one the field declared, so the form rendered and validated live against the branch's alone, though a validator given the schema applies both. Now the two are met keyword by keyword, as two entries of an `allOf` are:

- A bound keeps the stricter value. Two `pattern`s both hold, a `multipleOf` is a multiple of both, and `uniqueItems` holds where either asks for it.
- An `enum` keeps the values both list, in the branch's order.
- A `type` keeps the types both name.
- A `not`, the entries of an `allOf` and the entries of `dependencies` and `dependentRequired` of both are kept.
- One `items` schema is met with each position of the other side's tuple and describes the items past it. A tuple under `items` and one under `prefixItems` are met into one `prefixItems` tuple.
- A tuple an option merged beside `dependencies` declares is met with the field's own position by position, as [a `then`'s is](./then-else-tuple-meets-field-tuple-by-position.md).

A branch still changes what it is declared to change. Its `title`, `description`, `default`, `examples`, `readOnly` and `writeOnly` win, as do its `const` and `format`. Its `type` or `enum` stands where it shares nothing with the field's. A property it adds is rendered where the field's `additionalProperties` is `false`. Its `anyOf` or `oneOf` is [merged with the field's](./then-else-option-list-merges-with-field-options.md) as before.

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

The same holds for an `enum`. A field declaring `enum: ['S', 'M', 'L']` whose branch declares `enum: ['M', 'L', 'XL']` offered M, L and XL, and now offers M and L. List every value a branch may offer on the field, or declare the `enum` only in the branches.

## Verify

- Under each branch the field shows the limit, the options and the type you expect, and a value the form accepts passes validation on submit.
- A field a branch relabels keeps the branch's `title`, `description` and `default`.
- An array field whose branch declares one `items` schema keeps its own tuple positions, each with the branch's constraints.
- `retrieveSchema()` results hold the keywords of both the field and the branch.
