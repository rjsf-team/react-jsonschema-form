---
title: A const shaped as a $data reference is read as one
description: "A `const` shaped as `{ $data }` is now read as an Ajv `$data` reference, not as an object value or a constant. Declare `type: 'object'` where it means that object, and handle `optionsList()` returning `undefined` for a list holding one."
packages: ['@rjsf/core', '@rjsf/utils']
uses: [form, utils-api]
schema: [enums]
affects: [data, code]
related: [deep-imports-removed]
codemod: renames
---

## Detect

- In your schema, a `const` that is an object holding a string `$data`, on a schema with no `type`: a field's own schema, or an `anyOf`/`oneOf` option of a field that isn't an `object` or `array`. An option with no `type` takes its field's, so on an `object` field its `const` is still that object.
- In your code, `getSchemaType()` returns `undefined` for such a schema, where it returned `'object'`. `isConstant()` returns `false` for it, and `constIsDataReference()` returns `true`.
- In your code, on a schema typed as anything but `object` or `array`, `isConstant()` returns `false` for a `const` shaped as `{ $data }`, where it returned `true`. So for a field whose `anyOf`/`oneOf` holds such an option, `isConstantSelect()` returns `false` and `optionsList()` returns `undefined`, where they returned `true` and a list offering the `{ $data }` object as a value.

## Change

Where the `const` is meant as a reference, and your validator runs with Ajv's `$data` option, the form reads it as one. A field with no `type` of its own then renders the `Unsupported field schema` message in place of an input, so declare the type of the value the reference names on the field:

```diff
-{ "title": "Confirm", "oneOf": [{ "const": "none" }, { "const": { "$data": "1/email" } }] }
+{ "title": "Confirm", "type": "string", "oneOf": [{ "const": "none" }, { "const": { "$data": "1/email" } }] }
```

Where the `const` is meant as the object itself, declare the schema's type:

```diff
-{ "const": { "$data": "1/email" } }
+{ "type": "object", "const": { "$data": "1/email" } }
```

Where your code reads `optionsList()` for a field that can offer such an option, handle the `undefined` it returns for a list that isn't all constants:

```diff
-optionsList(schema).map(({ label }) => label);
+(optionsList(schema) ?? []).map(({ label }) => label);
```

## Verify

- A field whose `const` is a reference renders an input for the type it declares, and the defaults leave it empty.
- An `anyOf`/`oneOf` holding an option whose `const` is a reference renders its option selector. Loaded with a value, that option is picked only where every other option rejects the value by its `type`, `const` or `enum`, since the form can't read the value the reference names.
- A field whose `const` is meant as the object fills that object once it declares `type: 'object'`.
