# Schema definitions and references

This library partially supports [inline schema definition dereferencing](http://json-schema.org/draft/2019-09/json-schema-core.html#ref), which allows you to re-use parts of your schema:

```tsx
import Form from '@rjsf/core';
import { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  definitions: {
    address: {
      type: 'object',
      properties: {
        street_address: { type: 'string' },
        city: { type: 'string' },
        state: { type: 'string' },
      },
      required: ['street_address', 'city', 'state'],
    },
  },
  type: 'object',
  properties: {
    billing_address: { $ref: '#/definitions/address' },
    shipping_address: { $ref: '#/definitions/address' },
  },
};

export default function App() {
  return <Form schema={schema} validator={validator} />;
}
```

Note that this library only supports local definition referencing. The value in the `$ref` keyword should be a [JSON Pointer](https://tools.ietf.org/html/rfc6901) in URI fragment identifier format, or the name of an [`$anchor`](#references-to-an-anchor).

## References to an `$anchor`

A subschema can name itself with `$anchor`, and a `$ref` whose fragment is that name, such as `#address`, resolves to it wherever the schema holds it:

```tsx
import Form from '@rjsf/core';
import { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  $defs: {
    address: {
      $anchor: 'address',
      type: 'object',
      properties: {
        street_address: { type: 'string' },
        city: { type: 'string' },
      },
    },
  },
  type: 'object',
  properties: {
    billing_address: { $ref: '#address' },
    shipping_address: { $ref: '#address' },
  },
};

export default function App() {
  return <Form schema={schema} validator={validator} />;
}
```

The name is looked up in the resource the `$ref` sits in: the root schema, or the nearest subschema above it that declares an `$id`.
Below the root, an `$id` beside a `$ref` starts a resource only where the root declares draft 2019-09 or 2020-12: under a root that declares no `$schema` it is ignored, as draft-07 ignores it, so a name below it is looked up in the resource around it.
The form reads `$anchor` where the root schema declares no `$schema`, or declares draft 2019-09 or 2020-12, the drafts that define the keyword.
A root that declares any other `$schema`, such as draft-07, reads it as no keyword, so a `$ref` to the name throws `Could not find a definition for #address.`, as a name no subschema declares does.
The plain-name form draft-07 writes as `$id: '#address'` is not read.

## References resolved by the path: `$recursiveRef` and `$dynamicRef`

A `$recursiveRef` (draft 2019-09) or a `$dynamicRef` (draft 2020-12) names a subschema by where the reference was reached from, so one definition can refer to "whatever extends me".
The form renders, fills, omits and validates the fields behind both.
A schema that refers to itself needs nothing more:

```tsx
import Form from '@rjsf/core';
import { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8/2019';

const schema: RJSFSchema = {
  $schema: 'https://json-schema.org/draft/2019-09/schema',
  $recursiveAnchor: true,
  type: 'object',
  properties: {
    name: { type: 'string' },
    child: { $recursiveRef: '#' },
  },
};

export default function App() {
  return <Form schema={schema} validator={validator} />;
}
```

Where a schema extends another, the reference resolves to the outermost schema on the way to the field that declares the anchor.
Below, a node under `strict` holds strict nodes, each with the required `extra`, and a node under `plain` holds plain ones:

```ts
import { RJSFSchema } from '@rjsf/utils';

const schema: RJSFSchema = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  $id: 'https://example.com/form',
  type: 'object',
  properties: { strict: { $ref: 'strict' }, plain: { $ref: 'tree' } },
  $defs: {
    tree: {
      $id: 'tree',
      $dynamicAnchor: 'node',
      type: 'object',
      properties: { name: { type: 'string' }, kids: { type: 'array', items: { $dynamicRef: '#node' } } },
    },
    strict: {
      $id: 'strict',
      $dynamicAnchor: 'node',
      $ref: 'tree',
      properties: { extra: { type: 'number' } },
      required: ['extra'],
    },
  },
};
```

`createSchemaUtils()`, and so the form, reads such a root as a schema that means the same and holds `$ref`s alone.
That schema is what `schemaUtils.getRootSchema()` returns, what `registry.rootSchema` holds, what a field's `schema` prop is taken from and what the validator is handed:

- Every subschema stays where the root holds it, so a JSON pointer into the root as written names the same subschema.
- Every reference is a `$ref` holding a JSON pointer from the root, such as `#/$defs/tree`.
- A subschema is copied only for a path on which a reference inside it resolves differently than where the root holds it. The copy sits under the root's `$defs` as `__rjsf_static_1`, `__rjsf_static_2` and so on, which is the name a validator's `schemaPath` shows for an error inside it. A copy holds no `$defs` of its own, since no reference names a subschema inside one. The schema above gets one copy: the tree as `strict` reaches it.
- No subschema but the root keeps its `$id`, and none keeps an `$anchor`, `$dynamicAnchor` or `$recursiveAnchor`, since nothing names one any more.

A method of `SchemaUtilsType` handed the root as written, or a subschema of it, reads the subschema at the same place of that schema.
A schema it is handed that the root holds nowhere, such as one you build or a copy you make of a subschema, is read as if it were written at the root, so it can name a definition by an `$anchor` or an `$id` of the root as written.
A [`ui:definitions`](#uischema-for-schema-definitions) entry is named by the reference as the schema writes it: `'#node'` for the `$dynamicRef` above, `'#'` for a `$recursiveRef`, and `'tree'` for the `$ref`.

Each keyword is read under the draft that defines it: `$dynamicRef` where the root declares draft 2020-12, `$recursiveRef` where it declares draft 2019-09, and both where it declares no `$schema`.
Under any other draft the keyword is no keyword, as the validators read it, and the root is left as written.
Declare the draft in a root that extends a schema as `strict` does above: under a root declaring no `$schema`, an `$id` beside a `$ref` starts no resource, here as everywhere a schema is read, so nothing could name `strict` by its `$id`.
A `$ref` can name a `$dynamicAnchor` as it names an `$anchor`, whether or not the root holds a `$dynamicRef`.

A few things follow from reading the root this way:

- A validator called directly with the root as written resolves the references itself. Ajv binds a `$dynamicAnchor` to the first schema it validates with for the whole call, so it reports `plain` above as it does `strict` when `strict` is validated first. Pass it `schemaUtils.getRootSchema()` to validate as the form does.
- The deprecated standalone functions, such as `retrieveSchema()`, read the root they are handed as written. Call the method on the `SchemaUtilsType`, or hand them `schemaUtils.getRootSchema()` as both the schema and the root.
- A subschema reading an anchor is copied once for each combination of schemas the anchors bind on a path its fields can reach. The copies grow by one with each schema that binds an anchor, such as one `$dynamicAnchor` that many wrappers bind, and double with each anchor name that two schemas on one path bind, such as a generic with several type parameters. `createSchemaUtils()` stops at 10,000 copies and throws an error naming the limit and the anchors, `$recursiveAnchor` among them, rather than freezing the page.
- A schema handed to the validator on its own, such as one in Ajv's `schemas` option, can't name a nested `$id` or anchor of the root, since the schema read keeps none. Name the subschema by a pointer from the root's `$id`, such as `https://example.com/form#/$defs/tree`.
- A reference whose anchor no subschema declares throws `Could not find a definition`, as a `$ref` naming nothing does.

## uiSchema for Schema Definitions

To customize the UI for schemas referenced via `$ref`, use the `ui:definitions` property in your uiSchema. This works for both reused and recursive schemas.

See [`ui:definitions`](../api-reference/uiSchema.md#ui-definitions) for full details and more examples.

```tsx
import Form from '@rjsf/core';
import { RJSFSchema, UiSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  definitions: {
    node: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        children: {
          type: 'array',
          items: { $ref: '#/definitions/node' },
        },
      },
    },
  },
  type: 'object',
  properties: {
    tree: { $ref: '#/definitions/node' },
  },
};

const uiSchema: UiSchema = {
  'ui:definitions': {
    '#/definitions/node': {
      name: { 'ui:placeholder': 'Node name' },
    },
  },
};

export default function App() {
  return <Form schema={schema} uiSchema={uiSchema} validator={validator} />;
}
```
