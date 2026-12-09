---
title: SchemaUtilsType gains getFieldTitleLookup()
description: '`SchemaUtilsType` has a new required method, `getFieldTitleLookup(formData, uiSchema, formContext, fieldState)`. Add it to any `SchemaUtilsType` you write yourself rather than get from `createSchemaUtils()`.'
packages: ['@rjsf/utils']
uses: [typescript, utils-api]
schema: []
affects: [code]
related: [schema-utils-type-adds-constrains-alike-and-get-filled-default, schema-utils-type-gains-can-expand]
---

## Detect

- In your code, a class or object that implements `SchemaUtilsType` from `@rjsf/utils`, such as a test mock.
- The type checker reports `Property 'getFieldTitleLookup' is missing in type '{ … }' but required in type 'SchemaUtilsType<…>'.` (TS2741) on it.

## Change

`SchemaUtilsType` gains `getFieldTitleLookup(formData, uiSchema, formContext, fieldState)`, which returns the function `Form` hands its validator to title each error by the label its field shows.

Add the method to your implementation. The simplest way is to delegate to an instance from `createSchemaUtils()`:

```diff
+const real = createSchemaUtils(context, rootSchema);
 const schemaUtils: SchemaUtilsType = {
   ...
+  getFieldTitleLookup: real.getFieldTitleLookup.bind(real),
 };
```

## Verify

The type checker accepts your implementation, and the errors `Form` reports are titled by the labels their fields show.
