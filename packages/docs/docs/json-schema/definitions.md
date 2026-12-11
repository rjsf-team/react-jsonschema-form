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
