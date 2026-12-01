---
title: RatingWidget stars run from minimum to maximum
description: "`RatingWidget` read `maximum` as a star count, ignored `stars` and started at 0 without a `minimum`; it now draws values the schema allows, from 1 without a `minimum`, at most `stars` of them. Set the bounds to the values you want drawn."
packages: ['@rjsf/core', '@rjsf/daisyui']
uses: [ui-schema]
schema: [numbers]
affects: [appearance, data]
related: []
---

## Detect

- Your schema has a `number` or `integer` field rendered with `ui:widget: 'rating'`. One with no `minimum` or `exclusiveMinimum` now starts at 1, and one that sets `maximum`, `exclusiveMaximum`, `multipleOf`, `enum`, `const`, or `minimum` with a `stars` option draws different stars too.
- This applies to `@rjsf/core`'s `RatingWidget`, which every theme but daisyui renders, and to `@rjsf/daisyui`'s own copy.

## Change

The widget now draws values the schema allows, or one star where no value it can draw meets the schema. `maximum` is the last value a star can have. Where the schema has no `minimum` or `exclusiveMinimum`, the stars start at 1, or at the first multiple of `multipleOf` that is no less, or at the highest value the schema allows where its upper bound is below that. The widget follows `exclusiveMinimum`, `exclusiveMaximum`, `multipleOf`, `enum` and `const` too. `stars`, still 5 by default and at most 5, is the most stars drawn. Fields like these draw different stars:

| Schema and options                   | Stars before  | Stars now     |
| ------------------------------------ | ------------- | ------------- |
| no bounds                            | 0, 1, 2, 3, 4 | 1, 2, 3, 4, 5 |
| `maximum: 5`                         | 0, 1, 2, 3, 4 | 1, 2, 3, 4, 5 |
| `maximum: 3`                         | 0, 1, 2       | 1, 2, 3       |
| `minimum: 3, maximum: 5`             | 3, 4, 5, 6, 7 | 3, 4, 5       |
| `maximum: 0`                         | 0, 1, 2, 3, 4 | 0             |
| `minimum: 1, maximum: 5`, `stars: 3` | 1, 2, 3, 4, 5 | 1, 2, 3       |
| `minimum: 1, exclusiveMaximum: 4`    | 1, 2, 3, 4, 5 | 1, 2, 3       |
| `minimum: 0, multipleOf: 2`          | 0, 1, 2, 3, 4 | 0, 2, 4, 6, 8 |
| `enum: [1, 2, 3]`                    | 0, 1, 2, 3, 4 | 1, 2, 3       |

Stored values stay as they are. A stored 3 now fills three stars rather than four, and a stored 0 fills none and can't be chosen unless a star is still drawn for it, as under a `minimum` of 0.

To keep the stars you had, set the bounds to the values you want drawn, and drop a `stars` option smaller than the range:

```diff
- { type: 'integer', maximum: 3 }
+ { type: 'integer', minimum: 0, maximum: 2 }
```

```diff
- 'ui:options': { stars: 3 },
```

For `maximum: 3`, lowering the bound also rejects a stored 3. To keep that value valid, set the `minimum` alone and cap the stars instead:

```diff
- { type: 'integer', maximum: 3 }
+ { type: 'integer', minimum: 0, maximum: 3 }
```

```diff
+ 'ui:options': { stars: 3 },
```

## Verify

- The rendered rating draws the same star values as before, and stored values still validate.
- Where you keep the schema as it is, a stored value fills the stars its value now names (a stored 3 fills three), and a stored 0 fills none and can be chosen only where a star is still drawn for it, as under a `minimum` of 0.
