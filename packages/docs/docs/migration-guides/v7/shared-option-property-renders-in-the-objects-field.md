---
title: A property an object and its shown option both declare renders in the object's field
description: "A property an object and its shown `anyOf`/`oneOf` option both declared rendered twice, and now renders once, in the object's field only. Let that field render it: drop a `ui:widget: 'hidden'` an option's `uiSchema` entry gives it and list it in a grid layout."
packages: ['@rjsf/core', '@rjsf/utils']
uses: [form, markup, utils-api]
schema: [any-of-one-of]
affects: [appearance, experience]
---

## Detect

- In your schema: an object with `properties` of its own beside an `anyOf` or `oneOf` whose options declare one of the same properties, as a discriminator often is.
- In your `uiSchema`: `"ui:widget": "hidden"` on such a property in an option's entry, `uiSchema.oneOf[i].<property>` or `uiSchema.anyOf[i].<property>`, or on the object's own entry beside such option entries, written to hide one of the two copies.
- In your `uiSchema`: a `ui:layoutGrid` for such an object whose layout leaves out such a property, which rendered through the option's field instead.
- In your code: a custom field an option's `uiSchema` entry names with `ui:field`, which reads such a property from its `schema` or renders it.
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

The object's field rendered the property, and the option's field rendered it again under the same id ([#6019](https://github.com/rjsf-team/react-jsonschema-form/issues/6019)). Only the object's field renders it now, met with the option's declaration of it: the option's title and bounds apply, its `uiSchema` entry applies over the object's, to the label and the error messages, `ui:required` and `ui:initialValue` alike, the object's `ui:enumNames` name the values they were written for where the option narrows its `enum`, and a list the option declares for it is paired with the object's. Where the options pin it to different values, as a discriminator, it stays editable, and typing another option's value switches to that option. Where every option pins it and one pins several values, as with an `enum`, it renders as a select offering every option's values, and picking another option's value switches to that option. Where an option leaves it free, it renders as an input, which the option's own select offered beside it before. The option's field leaves the property out, and an option that declares nothing else renders no field of its own. Where the shown option sets the property to `false`, in its declaration, a `then` or an `allOf` entry, and no other option declares it, it renders nothing while the data holds no value for it, where the object's field rendered an input before. A value it holds keeps the input, so the value can be cleared.

A property the object's field hides or a grid layout leaves out therefore renders nowhere. The option's `uiSchema` entry now applies to the object's field, so remove the option-level entry that hid the second copy, or it hides the only one:

```diff
 const uiSchema = {
-  oneOf: [{ kind: { 'ui:widget': 'hidden' } }, { kind: { 'ui:widget': 'hidden' } }],
 };
```

Where `uiSchema.oneOf` or `uiSchema.anyOf` gives the options entries, a `hidden` widget on the object's own entry hid only the object's copy before, and now hides the property wherever the option's entry doesn't name a widget for it. Remove that one too:

```diff
 const uiSchema = {
-  kind: { 'ui:widget': 'hidden' },
   oneOf: [{ a: { 'ui:title': 'A' } }, { b: { 'ui:title': 'B' } }],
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

A custom field an option's `uiSchema` entry names with `ui:field` no longer finds such a property in the `schema` it receives, as the object's field renders it. Read the property's value from the object's form data instead, and its declaration from the object's schema, and stop rendering it, or the field renders it a second time.

`retrieveSchema()` handed the selected option returns such a property met with the option's declaration too.

## Verify

- The property renders once, with the option's title and `uiSchema` entry.
- Its error messages name it as its label does, and its `ui:required` and `ui:initialValue` are the option's entry merged over the object's.
- Switching options by typing the discriminator's value still works.
- Tests and snapshots expect one field for the property.
