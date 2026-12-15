---
title: A property an object and its selected option both declare renders once
description: A property both an object and its selected `anyOf`/`oneOf` option declare used to render twice, once in each field. It now renders once in the object's field, so update tests, styles and option uiSchema entries that relied on the second copy.
packages: ['@rjsf/core', '@rjsf/utils']
uses: [form, ui-schema]
schema: [any-of-one-of]
affects: [appearance, experience]
related: [property-beside-options-read-from-beside]
---

## Detect

- Your schema has an object with `properties` beside an `anyOf` or `oneOf` whose options declare some of the same properties, such as a `kind` each option narrows with a `const`.
- On the rendered page in v6: such a property renders twice, once in the object's field and once in the option's, both with the same `id`, such as two `#root_kind` elements.
- Your uiSchema has an entry for such a property under the option list, such as `uiSchema.oneOf[0].kind`.
- Your code calls `getRenderedOptionSchema()` or `retrieveSchema()` with a `selectedOption`, and reads the properties of the result.

## Change

The object's field renders the property once. It renders it met with the selected option's declaration, as it meets a parent's `then` that declares the property: a bound both declare keeps the stricter of the two, the option's title, `type`, `enum`, `const` and `format` replace the object's, and an `anyOf` or `oneOf` both declare renders one selector that offers each pair of their options. The option's field leaves the property out. An option that only pins a discriminator, such as `{ title: 'A', properties: { kind: { const: 'a' } } }`, then has no field left, and renders as an option declaring no properties does: an empty fieldset under its title. Give it a uiSchema entry of `{ 'ui:options': { label: false } }` to hide the title. Switching to another option still clears a value the old option pinned, such as its discriminator value.

The property renders with the object's uiSchema entry for it, with the selected option's entry merged over it. An entry such as `uiSchema.oneOf[0].kind` now applies to the object's field while that option is selected.

Where both give the property an `anyOf` or `oneOf` list, the selector of pairs reads the list entries of the merged uiSchema entry as written for the object's list, so the option's entries for its own list title the object's options, and the object's entries for its list are lost ([#6218](https://github.com/rjsf-team/react-jsonschema-form/issues/6218)). Until that is fixed, title those options with `title` in the schema rather than with uiSchema entries.

Update tests, DOM snapshots and CSS that found the second copy:

```diff
- expect(container.querySelectorAll('#root_kind')).toHaveLength(2);
+ expect(container.querySelectorAll('#root_kind')).toHaveLength(1);
```

In `@rjsf/utils`, `getRenderedOptionSchema()` of an object leaves out of the option the properties the object declares, and `retrieveSchema()` with a `selectedOption` returns those properties met with the option's declaration, its `required` holding those of them the option requires.

## Verify

- Each property renders once, and no two elements share an `id`.
- A property an option narrows with a list of constants renders in the object's field as a select of those constants. A `const` beside the object's `enum` leaves the `enum`'s select in place, and validation rejects the values the `const` rules out.
- An option's uiSchema entry for a property the object declares applies to the object's field while that option is selected.
- Validation errors name the property by the title its label shows, the option's where it gives one, and so does `getFieldTitle()`.
- `findFieldInSchema()` and layout grid cells still read such a property from the object's own declaration, as [the entry on reading it from beside the options](./property-beside-options-read-from-beside.md) describes.
