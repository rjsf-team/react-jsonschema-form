---
title: A schema holding $recursiveRef or $dynamicRef is read as one holding $refs
description: '`$recursiveRef` and `$dynamicRef` used to be ignored, so the field behind one rendered as unsupported. The form now resolves them and reads the root as a schema of `$ref`s. Remove code that resolved them itself, and read `$ref` where it read either keyword.'
packages: ['@rjsf/core', '@rjsf/utils']
uses: [custom-fields, custom-templates, utils-api]
schema: [refs]
affects: [code, data]
related: [get-root-schema-returns-the-schema-as-passed]
---

## Detect

- In your schema: `$recursiveRef` under a root declaring draft 2019-09, `$dynamicRef` under one declaring draft 2020-12, or either under a root declaring no `$schema`.
- On the rendered page: the field behind the reference showed `Unsupported field schema`, and now renders the fields of the schema it resolves to.
- In your code: a custom field, widget or template that reads `schema.$recursiveRef`, `schema.$dynamicRef`, `$recursiveAnchor` or `$dynamicAnchor`, or that looks a nested `$id` or `$anchor` up in `registry.rootSchema`.
- In your code or tests: `schemaUtils.getRootSchema()` or `registry.rootSchema` compared by identity with such a schema.

## Change

`createSchemaUtils()`, and so the form, resolves both keywords ([#5988](https://github.com/rjsf-team/react-jsonschema-form/issues/5988)). It reads a root holding one as a schema that means the same with `$ref`s alone, which [References resolved by the path](../../json-schema/definitions.md#references-resolved-by-the-path-recursiveref-and-dynamicref) describes. That schema is what `getRootSchema()` returns, what `registry.rootSchema` holds and what a field's `schema` prop is taken from.

Remove a `ui:field` or custom field whose only job was to render the schema behind the reference. Where your code still reads the reference, read `$ref`, and leave resolving it to `registry.schemaUtils.retrieveSchema()`:

```diff
 function NodeField(props: FieldProps) {
   const { schema, formData, registry } = props;
-  const target = '$recursiveRef' in schema ? registry.rootSchema : schema;
+  const target = registry.schemaUtils.retrieveSchema(schema, formData);
```

A nested `$id`, `$anchor`, `$recursiveAnchor` or `$dynamicAnchor` is absent from the schema read, since every reference in it is a JSON pointer from the root. A JSON pointer into the schema you passed names the same subschema in it.

## Verify

- The field behind the reference renders the fields of the schema it resolves to, with their defaults filled and their errors reported on submit.
- `getRootSchema()` is `===` the schema you passed for every other root.
- Data that such a field holds and that was submitted unchecked is now validated, so a form that submitted can report errors.
