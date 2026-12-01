---
title: An error's property writes dotted keys in brackets
description: "An error's `property` wrote a key holding a `.` as is, so `a.b` also named `b` under `a`; a key that is empty or holds a `.`, `[` or `]` is now written as `['a.b']`. Compare against the new spelling and split it with `propertyToPath()`."
packages: ['@rjsf/utils', '@rjsf/validator-ajv8', '@rjsf/validator-ata', '@rjsf/validator-cfworker']
uses: [form-props, custom-validator, utils-api]
schema: []
affects: [data, code]
related: [validator-cfworker-files-missing-dependency-on-missing-property, get-changed-fields-deep-paths-bracket-dotted-keys]
---

## Detect

- Your schema has a property key that is empty or holds a `.`, `[` or `]`, such as `'a.b'`.
- Your code reads the `property` of a validation error from `@rjsf/validator-ajv8`, `@rjsf/validator-ata` or `@rjsf/validator-cfworker`, or from `toErrorList()`: in `transformErrors`, in the `errors` that `Form` hands `onError` and `onChange`, and in tests or snapshots that hold them.
- Your code splits a `property` with `toPath()` or `split('.')`.

## Change

A key in the path that is empty or holds a `.`, `[` or `]` is now written in brackets and single quotes, as [`pathToProperty()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#pathtoproperty) writes it, so the path can be told apart from one through nested keys. A `property` of `a.b` named both the key `a.b` and the key `b` under `a`, so `Form` could file the error on the wrong field:

```diff
 validator.validateFormData({}, { type: 'object', required: ['a.b'], properties: { 'a.b': { type: 'string' } } });
-// property: 'a.b'
+// property: "['a.b']"
```

A nested key changes the same way, `.x.a.b` to `.x['a.b']`, and an empty key at the root from `.` to `['']`. Other paths, such as `.items.0.qux`, are written as before.

Compare against the new spelling, and split a `property` with [`propertyToPath()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#propertytopath), which reads a bracketed key whole. `toPath()` and `split('.')` split it at its `.` and keep its quotes:

```diff
-const segments = toPath(error.property);
+const segments = propertyToPath(error.property);
```

## Verify

- An error under a key holding a `.`, `[` or `]` shows on that key's own field.
- Your code finds the errors it matched by `property`, and your snapshots hold the bracketed spelling.
