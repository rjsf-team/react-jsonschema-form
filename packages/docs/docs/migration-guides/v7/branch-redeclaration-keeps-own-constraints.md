---
title: A branch redeclaration keeps the field's own constraints
description: "A `dependencies`, `then` or `else` schema redeclaring a field or property replaced its own `allOf`, `not`, `dependentRequired` and `dependencies`, and now both apply. Update schemas or expectations that relied on the branch alone."
packages: ['@rjsf/core', '@rjsf/utils']
uses: [form, utils-api]
schema: [defaults]
affects: [data, appearance]
---

## Detect

- In your schema: a `dependencies` or `dependentSchemas` entry, or a `then` or `else`, redeclares a field or property that declares `allOf`, `not`, `dependentRequired` or `dependencies` itself.
- On the rendered page: properties of the field's or property's own `allOf` entries render beside the branch's, where only the branch's rendered before.
- In your tests or stored values: the form data, validation errors, `retrieveSchema()` results or `getDefaultFormState()` results of such a schema.

## Change

Before, the branch's value replaced the field's or property's own value for those keywords. Now both apply. The two `allOf` lists are kept beside each other, so the properties both declare render. Their defaults fill where `defaultFormStateBehavior` sets `allOf: 'populateDefaults'`, as other nested `allOf` defaults do. Both `not` schemas, both `dependentRequired` lists and both property lists of a nested `dependencies` entry apply as well.

With this schema and the form data `{ "k": "1", "p": {} }`, the form rendered only `p.d`. It now renders `p.c` and `p.d`, and under `allOf: 'populateDefaults'` fills `p.c` with `1`:

```json
{
  "type": "object",
  "properties": {
    "k": { "type": "string" },
    "p": { "type": "object", "allOf": [{ "properties": { "c": { "type": "number", "default": 1 } } }] }
  },
  "dependencies": {
    "k": { "properties": { "p": { "allOf": [{ "properties": { "d": { "type": "number" } } }] } } }
  }
}
```

Update the snapshots, stored values and validation expectations that relied on the branch alone. To keep only the branch's schema, remove the overlapping entries from the field or property, or move the entries you want into the branch.

## Verify

- The form renders the fields of every `allOf` entry that applies, and fills the defaults your `allOf` defaults behavior selects.
- Live validation and submission apply the `allOf`, `not`, `dependentRequired` and `dependencies` constraints of both the field or property and the branch.
- A multi-select whose items and branch each declare a `not` lists every option both accept.
- `retrieveSchema()` and `getDefaultFormState()` return the schemas and data your tests expect.

## If you can't preserve it

There is no option that keeps the earlier rendering while leaving both schemas in place, since validation of the schema as written already applied both.
