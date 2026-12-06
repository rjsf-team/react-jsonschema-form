---
title: A key below a declared property keeps its own title under a branch's pattern
description: "A key below a property the object declares took the `title` a `then` or `dependencies` pattern or `additionalProperties` gives it, and now takes the property's own. Move the title you want onto the property's declaration."
packages: ['@rjsf/core']
uses: [form]
schema: [additional-properties, defaults]
affects: [experience]
---

## Detect

- An object property declared in the object's own `properties`, with `properties` of its own.
- A `then`, `else`, `dependencies` or `dependentSchemas` schema of the object whose `patternProperties` entry matches the property's name, or whose `additionalProperties` reads the property, and which declares a key below it too.
- Both declarations of that key give it a `title`.

## Change

The form now reads the key below the property by the property's own declaration first, as it already did for a pattern the object declares itself. The key's label is its own `title`. Its value still starts from its own `default`, as before.

```ts
import type { RJSFSchema } from '@rjsf/utils';

const schema: RJSFSchema = {
  type: 'object',
  properties: {
    a: { type: 'string' },
    k: { type: 'object', properties: { q: { type: 'string', title: 'Own q', default: 'od' } } },
  },
  if: { properties: { a: { const: 'x' } }, required: ['a'] },
  then: {
    patternProperties: {
      '^k': { type: 'object', properties: { q: { type: 'string', title: 'Pattern q', default: 'pd' } } },
    },
  },
};
// formData { a: 'x' }
// Before: the k.q field is labelled "Pattern q" and starts as 'od'
// After: the k.q field is labelled "Own q" and starts as 'od'
```

To keep the branch's label, give the key that `title` in the property's own declaration.

## Verify

- The labels of the fields below the property are the ones you expect, with the data the branch applies to.
