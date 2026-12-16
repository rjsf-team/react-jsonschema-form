---
title: Retrieved schemas carry a provenance Symbol key, and retrieving one again gives it back unchanged
description: 'Every subschema `retrieveSchema()` hands out carries the enumerable Symbol key `RJSF_PROVENANCE_KEY`, some `RJSF_PLAN_KEY` too, and retrieving one again returns it unchanged. Drop both before `toEqual()`; call `expandRefCycle()` to unroll a recursion further.'
packages: ['@rjsf/utils']
uses: [utils-api]
schema: []
affects: [code]
related: [retrieve-schema-leaves-nested-refs-unresolved, ref-cycle-expansion-uses-expand-ref-cycle]
---

## Detect

- In your tests: `expect(retrieveSchema(…)).toEqual({ … })`, or `toEqual()` on any subschema taken from a `retrieveSchema()` result, now fails on an extra Symbol-keyed property, or two.
- In your code: the result of `retrieveSchema()`, or a spread copy of it, passed back into `retrieveSchema()` to unroll one more level of a recursive `$ref`.

## Change

Every subschema `retrieveSchema()` hands out carries a Symbol-keyed property, `RJSF_PROVENANCE_KEY`, recording where it came from. One where it merged an `anyOf`/`oneOf` option into it also carries `RJSF_PLAN_KEY`, recording what it merged: an option offered beside draft-07 `dependencies`, with or without data, or by a `dependencies` or `dependentSchemas` entry. A spread copy keeps both. They are enumerable, so `toEqual()` sees them. Delete them from a copy before comparing:

```diff
+import { RJSF_PLAN_KEY, RJSF_PROVENANCE_KEY } from '@rjsf/utils';
+
-expect(createSchemaUtils(context, rootSchema).retrieveSchema(schema)).toEqual(expected);
+const retrieved = { ...createSchemaUtils(context, rootSchema).retrieveSchema(schema) };
+Reflect.deleteProperty(retrieved, RJSF_PROVENANCE_KEY);
+Reflect.deleteProperty(retrieved, RJSF_PLAN_KEY);
+expect(retrieved).toEqual(expected);
```

Or register an equality tester that compares a stamped schema as the schema without the keys, as RJSF's own test setup does:

```ts skip-check
import { RJSF_PLAN_KEY, RJSF_PROVENANCE_KEY } from '@rjsf/utils';

function withoutProvenance(value: unknown): unknown {
  if (typeof value !== 'object' || value === null || !Object.hasOwn(value, RJSF_PROVENANCE_KEY)) {
    return value;
  }
  const copy = { ...value };
  Reflect.deleteProperty(copy, RJSF_PROVENANCE_KEY);
  Reflect.deleteProperty(copy, RJSF_PLAN_KEY);
  return copy;
}

expect.addEqualityTesters([
  function equalsWithoutProvenance(a, b, customTesters) {
    const unstampedA = withoutProvenance(a);
    const unstampedB = withoutProvenance(b);
    return unstampedA === a && unstampedB === b ? undefined : this.equals(unstampedA, unstampedB, customTesters);
  },
]);
```

Retrieving such a subschema resolves it as the field it is. A recursive `$ref` is therefore flagged with `RJSF_REF_CYCLE_KEY` at the same place however many times a schema is retrieved, and retrieving a schema that `retrieveSchema()` returned gives it back unchanged:

```ts skip-check
const schemaUtils = createSchemaUtils(context, rootSchema);
const once = schemaUtils.retrieveSchema(rootSchema, formData);
schemaUtils.retrieveSchema(once, formData);
// Before: one more level of every recursive `$ref` is unrolled, still flagged as a cycle
// After: equal to `once`
```

Code that retrieved a result again to unroll one more level of a recursion gets no further level. Call `expandRefCycle()` on the flagged field's schema instead; see [Expanding a $ref cycle in a custom field uses expandRefCycle](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ref-cycle-expansion-uses-expand-ref-cycle.md). A schema without the Symbol, such as one built in code, is resolved from the top, as before. `RJSF_REF_KEY` and `RJSF_REF_CYCLE_KEY` are still added.

## Verify

- The `toEqual()` assertion passes once `RJSF_PROVENANCE_KEY` and `RJSF_PLAN_KEY` are left out of the comparison.
- Retrieving a retrieved schema returns a schema equal to it.
