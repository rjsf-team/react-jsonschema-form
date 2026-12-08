---
title: getChangedFields() writes a deep path's dotted keys in brackets
description: "`getChangedFields(a, b, true)` wrote a key holding a `.` as is, so `has.dot.inner` also named nested keys; a key in a deep path that is empty or holds a `.`, `[` or `]` is now written as `['has.dot']`. Split such paths with `propertyToPath()`."
packages: ['@rjsf/utils']
uses: [utils-api]
schema: []
affects: [code]
related: [error-property-writes-dotted-keys-in-brackets]
codemod: flag
---

## Detect

- Your code calls `getChangedFields(a, b, true)` and reads the paths it returns, on data with a key that is empty or holds a `.`, `[` or `]`.
- Your code splits those paths with `toPath()` or `split('.')`.

## Change

A key in a deep path that is empty or holds a `.`, `[` or `]` is now written in brackets and single quotes, as [`pathToProperty()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#pathtoproperty) writes the `property` of a validation error, so the path can be told apart from one through nested keys:

```diff
 getChangedFields({ 'has.dot': { inner: 1 } }, { 'has.dot': { inner: 2 } }, true);
-// ['has.dot.inner']
+// ["['has.dot'].inner"]
```

Other paths, such as `items.0.qux`, are written as before, and without `deep` the result still names each top-level key as it is. `Form` already reads the paths the new way.

Split a deep path with [`propertyToPath()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#propertytopath), which reads a bracketed key whole. `toPath()` and `split('.')` split it at its `.` and keep its quotes:

```diff
-const segments = toPath(path);
+const segments = propertyToPath(path);
```

## Verify

- Your code reads a changed key holding a `.` as one key, and a change under `has.dot` no longer reads as a change to `inner` under `dot` under `has`.
