---
title: Refusing or rewriting an edit moves from onChange to transformChange
description: 'The form now applies an edit before `onChange` reports it, so not storing the event no longer refuses it, and a rewrite that undoes the edit leaves it shown. Move that logic into `transformChange(next, previous)`.'
packages: ['@rjsf/core']
uses: [form-props]
schema: []
affects: [code, data]
related: [form-takes-initial-form-data-or-form-data, form-data-shows-each-new-value-you-pass]
---

## Detect

- An `onChange` in your code that returns early without storing the event, to refuse an edit.
- An `onChange` that stores a rewritten copy of `formData` that can undo the edit just made, such as a trimmed string, which drops the space just typed.
- A form passed `initialFormData` whose `onChange` rewrites `formData` or computes a field from other fields and passes the result back, which the form doesn't read after mount.

## Change

By the time `onChange` runs, the form has already applied the edit, so not storing the event no longer refuses it, under either prop. `onChange` reports an edit and no longer decides it. That decision goes in [`transformChange`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/form-props#transformchange). A parent passing `formData` can still store a rewritten value, which the form then shows, unless the rewrite gives back the value passed before (see [A form passed formData shows each new value you pass](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/form-data-shows-each-new-value-you-pass.md)), but a refusal goes here. It is a pure function that receives the data the edit produced (`next`) and the data before it (`previous`), and returns the data the form should keep. The form calls it for every edit, from a field or from `setFieldValue()`, and for those alone, before it stores, validates and reports the result. What the form derives on its own (its defaults, the live omit a blur runs and a `reset()`) is stored without it, and only the last two are reported through `onChange`. The defaults are filled in on mount and again when the `schema`, a `ui:emptyValue`, `defaultFormStateBehavior` or `additionalPropertiesWhenAbsent` changes.

```diff
-const onChange = ({ formData }) => {
-  if ((formData.title ?? '').length > 80) return;
-  setData({ ...formData, code: formData.code?.toUpperCase() });
-};
+const transformChange = (next, previous) => {
+  if ((next?.title ?? '').length > 80) return previous;
+  return next?.code === undefined ? next : { ...next, code: next.code.toUpperCase() };
+};
+const onChange = ({ formData }) => setData(formData);
```

Return `next` to take the edit, `previous` to refuse it, or another value. Keep these rules in mind:

- It runs for every keystroke, so a rewrite has to hold for a value the user is still typing and for a field they cleared, which is `undefined`. Upper-casing holds. Trimming would remove a space as soon as it is typed.
- Pass the `undefined` of a field the user cleared through. After `transformChange` runs, the form fills in the schema's defaults, so a field whose key you left out takes its `default` back wherever the form fills that `default`, as it does unless you changed `emptyObjectFields`. Destructuring the key away drops it, and so does copying with `JSON.parse(JSON.stringify(next))`: copy with `structuredClone()` instead.
- Return `next`'s unchanged subtrees as they are, so their fields don't render again.
- Keep the function pure. The form may call it more than once for the same edit, the way React may [call a component more than once](https://react.dev/reference/rules/components-and-hooks-must-be-pure).
- A decision that has to wait, such as a server check, can still undo an edit afterwards with `setFieldValue()`.

A form passed `formData` can keep computing a field from other fields in `onChange` and passing the result back. Under `initialFormData`, [compute it in `transformChange`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/form-props#compute-a-field-from-other-fields), and into `initialFormData` too, since the seed doesn't go through `transformChange`.

## Verify

- A refused edit no longer shows in the form, and a rewritten value shows as rewritten while the user types.
- A field with a `default` that the user cleared stays empty, both right away and after the next edit elsewhere in the form.
- When an edit switches a `oneOf`/`anyOf` option, the selector stays on the option the user picked unless you refuse the switch or rewrite that field's data. A rewrite elsewhere in the form keeps the choice. A rewrite at the field keeps it only while the rewritten data still fits the picked option, and otherwise moves the selector to the option that data fits.
