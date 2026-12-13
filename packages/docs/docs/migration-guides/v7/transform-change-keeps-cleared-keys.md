---
title: A transformChange that drops a cleared key loses the clear
description: 'A cleared field stays empty only while its key is there holding `undefined`, so a `transformChange`, new in v7, that leaves the key out brings the `default` back. Pass the `undefined` through, and copy with `structuredClone()`.'
packages: ['@rjsf/core']
uses: [form-props]
schema: [defaults]
affects: [data, code]
related: [refuse-or-rewrite-edits-in-transform-change, cleared-field-takes-a-changed-fields-default]
---

## Detect

- A `transformChange` in your code, such as one you wrote to take over a rewrite from `onChange`, that removes keys holding `undefined`, for example by destructuring them away.
- A `transformChange` that copies with `JSON.parse(JSON.stringify(next))`.
- On the rendered page, a field the user cleared that fills its default back in.

## Change

The form fills what `transformChange` returns in with the schema's defaults. A clear holds only while the key is there holding `undefined`. Where the key is missing, the field takes its `default` back at once, under either value of `mergeDefaultsIntoFormData`. Pass the `undefined` through to keep it:

```diff
-const transformChange = ({ code, ...rest }) => (code ? { ...rest, code: code.toUpperCase() } : rest);
+const transformChange = (next) => (next.code === undefined ? next : { ...next, code: next.code.toUpperCase() });
```

`JSON.parse(JSON.stringify(next))` drops every `undefined`. Copy with `structuredClone()` instead:

```diff
-const copy = JSON.parse(JSON.stringify(next));
+const copy = structuredClone(next);
```

## Verify

- A field the user cleared stays empty, then and after the next edit elsewhere in the form.
- See [Refusing or rewriting an edit moves from onChange to transformChange](./refuse-or-rewrite-edits-in-transform-change.md) for the other rules `transformChange` has to follow.
