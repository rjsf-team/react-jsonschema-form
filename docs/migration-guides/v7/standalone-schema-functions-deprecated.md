---
title: Standalone schema functions with a SchemaUtilsType method are deprecated
description: '`retrieveSchema()`, `getDefaultFormState()` and the other `@rjsf/utils` functions that take a `SchemaContext` and are also `SchemaUtilsType` methods still work and are now deprecated. Call the method on the `SchemaUtilsType` from `createSchemaUtils()` instead.'
packages: ['@rjsf/utils']
uses: [utils-api]
affects: [code]
deprecated: true
related: [schema-functions-take-schema-context, get-default-form-state-takes-a-props-object]
codemod: signatures
---

## Detect

- An import from `@rjsf/utils` of any of these functions: `findFieldInSchema`, `findSelectedOptionInXxxOf`, `getClosestMatchingOption`, `getDefaultFormState`, `getFirstMatchingOption`, `getFromSchema`, `isFilesArray`, `isMultiSelect`, `isSelect`, `omitExtraData`, `retrieveSchema`, `sanitizeDataForNewSchema`.
- Your editor strikes the name through, and a lint rule such as `@typescript-eslint/no-deprecated` reports it, as in `` `retrieveSchema` is deprecated. Kept through v7: call `retrieveSchema()` on the `SchemaUtilsType` that `createSchemaUtils()` returns ``.

## Change

Each function is a method of the same name on `SchemaUtilsType`. The `SchemaUtilsType` holds the `SchemaContext` and the root schema, so the method takes neither.

In a custom field, widget or template, call the method on `registry.schemaUtils`.

```diff
-import { retrieveSchema } from '@rjsf/utils';
-
 function MyField(props: FieldProps) {
   const { schema, formData, registry } = props;
-  const retrieved = retrieveSchema({ validator }, schema, registry.rootSchema, formData);
+  const retrieved = registry.schemaUtils.retrieveSchema(schema, formData);
```

Outside a form, create the `SchemaUtilsType` with `createSchemaUtils()`, once for each `SchemaContext` and root schema, and call its methods.

```diff
-import { getDefaultFormState, retrieveSchema } from '@rjsf/utils';
+import { createSchemaUtils } from '@rjsf/utils';

 const context = { validator, customMergeAllOf, defaultFormStateBehavior };
-const retrieved = retrieveSchema(context, schema, rootSchema, formData);
-const defaults = getDefaultFormState(context, { schema, formData, rootSchema, uiSchema });
+const schemaUtils = createSchemaUtils(context, rootSchema);
+const retrieved = schemaUtils.retrieveSchema(schema, formData);
+const defaults = schemaUtils.getDefaultFormState(schema, formData, false, undefined, uiSchema);
```

Where a `SchemaUtilsType` that `createSchemaUtils()` made from the same `SchemaContext` and root schema is already in scope, call its method.

```diff codemod
-import { createSchemaUtils, retrieveSchema } from '@rjsf/utils';
+import { createSchemaUtils } from '@rjsf/utils';

 const context = { validator };
 const schemaUtils = createSchemaUtils(context, rootSchema);
-const retrieved = retrieveSchema(context, schema, rootSchema, formData);
+const retrieved = schemaUtils.retrieveSchema(schema, formData);
```

Every method keeps the function's other parameters in the function's order. `getDefaultFormState()` is the exception: the function takes them as one props object, and the method takes them one by one, as `schema`, `formData`, `includeUndefinedValues`, `initialDefaultsGenerated`, `uiSchema`, `uiSchemaDefinitions` and `fieldState`.

A `computeSkipPopulate()` callback of `defaultFormStateBehavior.arrayMinItems` receives the `SchemaContext` in effect and no `SchemaUtilsType`. Create one from that context inside the callback.

```diff
-computeSkipPopulate: (context, schema, rootSchema) => !isSelect(context, schema.items, rootSchema),
+computeSkipPopulate: (context, schema, rootSchema) => !createSchemaUtils(context, rootSchema ?? schema).isSelect(schema.items),
```

The defaults always pass the callback its `rootSchema`, so the `?? schema` only satisfies the optional parameter's type.

Where a call left the root schema out, pass the schema itself to `createSchemaUtils()` as the root. `getDefaultFormState()` already read the schema as its root, so its result is unchanged. `retrieveSchema()`, `isSelect()`, `isMultiSelect()`, `isFilesArray()` and `omitExtraData()` read a missing root as `{}` and threw on a `$ref` into the schema, such as `#/definitions/a`, which the method now resolves against the schema.

A `SchemaUtilsType` takes the type arguments `T`, `S` and `F` once, and its `T` is never inferred from the data a method is passed. Pass a call's type arguments to `createSchemaUtils()`, as in `createSchemaUtils<MyData>(context, rootSchema)`. Without them a method that returns `T`, such as `getDefaultFormState()`, `omitExtraData()` or `sanitizeDataForNewSchema()`, returns `unknown`.

The [utility functions reference](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#createschemautils) describes `createSchemaUtils()`.

## Verify

- No import of the listed functions from `@rjsf/utils` is left.
- Each converted call returns what the function returned, except one that left the root schema out and threw on a `$ref` into the schema, which now resolves it.
- A call moved to `registry.schemaUtils` runs under the form's `SchemaContext`. Where it passed a context without the form's `customMergeAllOf` or `defaultFormStateBehavior`, such as `{ validator }`, its result now follows them.
- A `SchemaUtilsType` is created where its `SchemaContext` or root schema changes, and reused in between.
