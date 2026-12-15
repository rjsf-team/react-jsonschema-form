---
title: A field whose schema allows no value renders nothing, with a ui:field too
description: 'An untyped field that is `not: {}` or `not: true`, has an `else: false`, or is a root `$ref` to `false` used to render its `ui:field` or the fallback UI; it now renders nothing. Give the field a typed schema that allows a value to keep its control.'
packages: ['@rjsf/core']
uses: [custom-fields, ui-schema, form-props]
schema: [type-lists, defaults, refs]
affects: [appearance, experience]
---

## Detect

A field's type is the `type` it names, the one its keywords imply, such as `object` for a schema with `properties`, or `string` for one with an `enum`, or its `anyOf`/`oneOf` options. A field with a type is covered by [A typed field that allows no value renders nothing](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/typed-field-that-allows-no-value-renders-nothing.md). Where only its options give a field its type, an option with no type of its own that allows no value renders nothing under the option selector, and a `ui:required` on the field still asks for a value.

- In your schema, a field with no type of its own that is `{ not: {} }` or `{ not: true }`, or that has an `if` with an `else` that is `false` or a `$ref` to `false`.
- In your schema, a root that is a `$ref` to `false` beside its `$defs` or `definitions`.
- In your `uiSchema`, a `ui:field` on such a field, or a `Form` that sets [useFallbackUiForUnsupportedType](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/form-props#usefallbackuiforunsupportedtype).
- On the rendered page, the field's custom field or fallback editor no longer shows. v6 rendered it, as long as the data held no value there.

```json
{
  "type": "object",
  "properties": {
    "notes": { "not": {} },
    "code": { "if": { "const": "b" }, "else": false }
  }
}
```

## Change

A schema that allows no value renders nothing, however it is spelled, as `false` already did. To keep the control, give the field a typed schema that allows the values it should hold. An empty schema (`{}`) renders nothing either:

```diff
 {
   "type": "object",
   "properties": {
-    "notes": { "not": {} },
-    "code": { "if": { "const": "b" }, "else": false }
+    "notes": { "type": "string" },
+    "code": { "type": "string" }
   }
 }
```

## Verify

- The field renders its `ui:field`, or the fallback UI, again.
- A `ui:required` on a field, or on the `anyOf`/`oneOf` option it shows, that renders nothing no longer reports it missing on submit, since there is nothing to fill in.
- A field whose own value is what its schema rejects, such as one whose `then` is `false` for the value typed in, keeps its `ui:field` or fallback UI without a change, so the user can correct the value.
- A value the data holds where nothing renders is still rejected on submit, and its error shows in the error list. See [objects](https://rjsf-team.github.io/react-jsonschema-form/docs/json-schema/objects).
