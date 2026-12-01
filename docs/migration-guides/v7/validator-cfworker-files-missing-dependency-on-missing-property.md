---
title: validator-cfworker files a missing dependency, or a missing property keyed '', on that property
description: "`@rjsf/validator-cfworker` filed a `dependentRequired` or `dependencies` error, and a missing property keyed `''`, on the object with no `missingProperty`, and now files them on the missing property. Read them there, in the `errorSchema` too."
packages: ['@rjsf/validator-cfworker']
uses: [form-props, custom-validator]
schema: []
affects: [data, code]
related: [error-property-writes-dotted-keys-in-brackets, errors-named-by-the-label-their-field-shows]
---

## Detect

- Your schema has `dependentRequired` or `dependencies` listing required keys, or requires a property keyed `''`, and your form uses `@rjsf/validator-cfworker`.
- Your code or tests read the `property`, `params` or place in the `errorSchema` of such an error, or its `title`, `message` or `stack`.

## Change

A `dependentRequired` or `dependencies` error was filed on the object that declares the dependency, with empty `params`. It is now filed on the property that is missing, with its name in `params.missingProperty`, as a `required` error is, also where the present or the missing key is `''`:

```diff
 const schema = { type: 'object', properties: { obj: { type: 'object', dependentRequired: { c: ['d'] } } } };
 validator.validateFormData({ obj: { c: 1 } }, schema);
-// property: '.obj', params: {}
+// property: '.obj.d', params: { missingProperty: 'd' }
```

The error for a missing property keyed `''` was filed on the object that requires it, with no `missingProperty` in its `params`. It is now filed on that property, as `@rjsf/validator-ajv8` and `@rjsf/validator-ata` file it. Where the root requires the property, the `property` was `''` and is now `['']`, as [An error's property writes dotted keys in brackets](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/error-property-writes-dotted-keys-in-brackets.md) describes. The error is also named by that property's title rather than the object's, in its `title`, `message` and `stack`:

```diff
 const p = { type: 'object', title: 'Parent', properties: { '': { title: 'Empty' } }, required: [''] };
 validator.validateFormData({ p: {} }, { type: 'object', properties: { p } });
-// property: '.p', params: {}, title: 'Parent'
-// stack: `'Parent' Instance does not have required property "".`
+// property: ".p['']", params: { missingProperty: '' }, title: 'Empty'
+// stack: "Instance does not have required property 'Empty'."
```

Read both errors at the missing property, in the `errorSchema` too. For the names a message and `title` use, see [An error is named by the label its field shows](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/errors-named-by-the-label-their-field-shows.md).

## Verify

- The error shows on the missing property's field, not on the object's.
- Your code finds it under the missing property in the `errorSchema`, with `params.missingProperty` set.
