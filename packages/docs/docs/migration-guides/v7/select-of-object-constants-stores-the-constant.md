---
title: A select of constants read through a selector stores the constant
description: 'A select or multi-select of constants under a `discriminator` or `ui:optionsSchemaSelector` stored the value of that property, and now stores the option''s constant, as `optionsList()` now values it. Name the constant in `ui:enumDisabled` and `ui:optgroups`.'
packages: ['@rjsf/core', '@rjsf/utils']
uses: [form, utils-api]
schema: [any-of-one-of]
affects: [data, code]
---

## Detect

- In your schema: an array with `uniqueItems: true` whose `items` are a `oneOf` or `anyOf` of constants, where an option is a `const` that declares the property a `discriminator` names.
- In your schema: a `string`, `number` or `integer` field with such a `oneOf` or `anyOf`.
- In your schema: a `boolean` field whose `oneOf` options are constants.
- In your uiSchema: `ui:optionsSchemaSelector` on such a field, on the `items` of such an array, or on the array itself where its uiSchema has no `items`. A `boolean` field read only this, and no `discriminator`.
- In your uiSchema: a `ui:enumDisabled` or `ui:optgroups` entry for such a field that names the value of that property, such as `'a'`.
- In your code: what reads the data of such a field, or the `value` of an entry of `options.enumOptions` in a custom widget, and expects the value of that property.
- In your code: a custom field that renders a select for such a field from the `enumOptions` of `resolveDefaultWidget()` or from `optionsList()`, or a `fallbackLabel` passed to `optionsList()` for such a field that reads the value of that property. Calls for a field with no selector are unchanged.
- In saved data: such a field holding the value of that property.

```json
{
  "type": "array",
  "uniqueItems": true,
  "items": {
    "discriminator": { "propertyName": "k" },
    "oneOf": [
      { "title": "A", "const": { "k": "a" }, "properties": { "k": { "const": "a" } } },
      { "title": "B", "const": { "k": "b" }, "properties": { "k": { "const": "b" } } }
    ]
  }
}
```

## Change

Picking an option added the value of the property the selector names, `'a'` above, which the schema rejects, so the form couldn't be submitted. It now adds the option's constant, `{ "k": "a" }` ([#6086](https://github.com/rjsf-team/react-jsonschema-form/issues/6086)). A select of string, number or boolean constants stores the constant the same way, such as `true` where it stored the value of the property. A field whose own schema is such a `oneOf` or `anyOf` of object constants [renders a select](./typeless-constant-options-render-a-select.md) in v7, which stores the constant too.

`ui:enumDisabled` and `ui:optgroups` match an option by the value it stores, so name the constant:

```diff
 items: {
   'ui:optionsSchemaSelector': 'k',
-  'ui:enumDisabled': ['a'],
+  'ui:enumDisabled': [{ k: 'a' }],
 }
```

`ui:enumOrder` does not order options read through a selector, which keep their schema order.

Saved data holding the value of the property matches no option, so the select shows it as unselected. Replace it with the option's constant before passing it as `formData`.

`resolveDefaultWidget()` and `optionsList()` value such an option by its constant too, so a custom field that renders a select from them stores it. `fallbackLabel` is called with the constant. An option with no title that `fallbackLabel` doesn't label is labelled with the value of its selector property, as before.

## Verify

- Picking an option submits its constant, and the form passes validation.
- The options a `ui:enumDisabled` names are disabled, and the options a `ui:optgroups` names are in their groups.
- A custom widget reads the constant from `options.enumOptions`.
- Saved data shows its option as selected.
- A custom field built from `optionsList()` or `resolveDefaultWidget()` stores the option's constant.
