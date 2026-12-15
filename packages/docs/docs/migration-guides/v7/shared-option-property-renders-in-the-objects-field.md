---
title: A property an object and its shown option both declare renders in the object's field
description: "A property an object and its shown `anyOf`/`oneOf` option both declared rendered twice, and now renders once, in the object's field only. Let that field render it: drop a `ui:widget: 'hidden'` hiding the copy and list it in a grid layout."
packages: ['@rjsf/core', '@rjsf/utils']
uses: [form, markup, utils-api]
schema: [any-of-one-of]
affects: [appearance, experience]
---

## Detect

- In your schema: an object with `properties` of its own beside an `anyOf` or `oneOf` whose options declare one of the same properties, as a discriminator often is.
- In your `uiSchema`: `"ui:widget": "hidden"` on such a property, written to hide the second copy that rendered beside the option.
- In your `uiSchema`: a `ui:layoutGrid` for such an object whose layout leaves out such a property, which rendered through the option's field instead.
- In your tests and CSS: selectors or snapshots that expect two fields for such a property under the same id.

```json
{
  "type": "object",
  "properties": { "kind": { "type": "string" } },
  "oneOf": [
    { "title": "A", "properties": { "kind": { "const": "a" }, "a": { "type": "string" } } },
    { "title": "B", "properties": { "kind": { "const": "b" }, "b": { "type": "string" } } }
  ]
}
```

## Change

The object's field rendered the property, and the option's field rendered it again under the same id ([#6019](https://github.com/rjsf-team/react-jsonschema-form/issues/6019)). Only the object's field renders it now, met with the option's declaration of it: the option's title, bounds and `uiSchema` entry apply, and a list the option declares for it is paired with the object's. Where the options pin it to different values, as a discriminator, it stays editable, and typing another option's value switches to that option. The option's field leaves the property out, and an option that declares nothing else renders no field of its own.

A property the object's field hides or a grid layout leaves out therefore renders nowhere. Remove the workaround that hid the second copy:

```diff
 const uiSchema = {
-  kind: { 'ui:widget': 'hidden' },
 };
```

List the property in the grid layout where the option's field rendered it before:

```diff
 const uiSchema = {
   'ui:field': 'LayoutGridField',
-  'ui:layoutGrid': { 'ui:row': { children: ['n'] } },
+  'ui:layoutGrid': { 'ui:row': { children: ['kind', 'n'] } },
 };
```

`retrieveSchema()` handed the selected option returns such a property met with the option's declaration too.

## Verify

- The property renders once, with the option's title and `uiSchema` entry.
- Switching options by typing the discriminator's value still works.
- Tests and snapshots expect one field for the property.
