# Dependencies

react-jsonschema-form supports the `dependencies` keyword of JSON Schema draft-07, and the two keywords that draft 2019-09 split it into, [`dependentRequired` and `dependentSchemas`](#dependentrequired-and-dependentschemas). Dependencies can be used to create dynamic schemas that change fields based on what data is entered.

## Property dependencies

This library supports conditionally making fields required based on the presence of other fields.

### Unidirectional

In the following example the `billing_address` field will be required if `credit_card` is defined.

```tsx
import Form from '@rjsf/core';
import { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  type: 'object',

  properties: {
    name: { type: 'string' },
    credit_card: { type: 'number' },
    billing_address: { type: 'string' },
  },

  required: ['name'],

  dependencies: {
    credit_card: ['billing_address'],
  },
};

export default function App() {
  return <Form schema={schema} validator={validator} />;
}
```

### Bidirectional

In the following example the `billing_address` field will be required if `credit_card` is defined and the `credit_card`
field will be required if `billing_address` is defined, making them both required if either is defined.

```tsx
import Form from '@rjsf/core';
import { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  type: 'object',

  properties: {
    name: { type: 'string' },
    credit_card: { type: 'number' },
    billing_address: { type: 'string' },
  },

  required: ['name'],

  dependencies: {
    credit_card: ['billing_address'],
    billing_address: ['credit_card'],
  },
};

export default function App() {
  return <Form schema={schema} validator={validator} />;
}
```

_(Sample schemas courtesy of the [Space Telescope Science Institute](https://spacetelescope.github.io/understanding-json-schema/reference/object.html#property-dependencies))_

## Schema dependencies

This library also supports modifying portions of a schema based on form data.

### Conditional

```tsx
import Form from '@rjsf/core';
import { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  type: 'object',

  properties: {
    name: { type: 'string' },
    credit_card: { type: 'number' },
  },

  required: ['name'],

  dependencies: {
    credit_card: {
      properties: {
        billing_address: { type: 'string' },
      },
      required: ['billing_address'],
    },
  },
};

export default function App() {
  return <Form schema={schema} validator={validator} />;
}
```

In this example the `billing_address` field will be displayed in the form if `credit_card` is defined.

_(Sample schemas courtesy of the [Space Telescope Science Institute](https://spacetelescope.github.io/understanding-json-schema/reference/object.html#schema-dependencies))_

### Dynamic

The JSON Schema standard says that the dependency is triggered if the property is present. However, sometimes it's useful to have more sophisticated rules guiding the application of the dependency. For example, maybe you have three possible values for a field, and each one should lead to adding a different question. For this, we support a very restricted use of the `oneOf` keyword.

```tsx
import Form from '@rjsf/core';
import { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  title: 'Person',
  type: 'object',
  properties: {
    'Do you have any pets?': {
      type: 'string',
      enum: ['No', 'Yes: One', 'Yes: More than one'],
      default: 'No',
    },
  },
  required: ['Do you have any pets?'],
  dependencies: {
    'Do you have any pets?': {
      oneOf: [
        {
          properties: {
            'Do you have any pets?': {
              enum: ['No'],
            },
          },
        },
        {
          properties: {
            'Do you have any pets?': {
              enum: ['Yes: One'],
            },
            'How old is your pet?': {
              type: 'number',
            },
          },
          required: ['How old is your pet?'],
        },
        {
          properties: {
            'Do you have any pets?': {
              enum: ['Yes: More than one'],
            },
            'Do you want to get rid of any?': {
              type: 'boolean',
            },
          },
          required: ['Do you want to get rid of any?'],
        },
      ],
    },
  },
};

export default function App() {
  return <Form schema={schema} validator={validator} />;
}
```

In this example the user is prompted with different follow-up questions dynamically based on their answer to the first question.

In these examples, the "Do you have any pets?" question is validated against the corresponding property in each schema in the `oneOf` array. If exactly one matches, the rest of that schema is merged with the existing schema.

A `oneOf` none of whose schemas declares the dependency's property in its `properties` is not a dynamic dependency: it applies as a `oneOf` beside `dependencies` does, the schema the data matches merged in with no option selector. An `anyOf` under `dependencies` applies the same way. Only the entry's own `anyOf` and `oneOf` are read this way: an `anyOf` in an `allOf` member or a `then`/`else` of the entry still renders an option selector, and a `oneOf` there is still read as part of the dynamic dependency.

## `dependentRequired` and `dependentSchemas`

JSON Schema 2019-09 replaced `dependencies` with two keywords: `dependentRequired` holds the lists of [property dependencies](#property-dependencies), and `dependentSchemas` holds the schemas of [schema dependencies](#schema-dependencies).
The form reads an entry of either as it reads the same entry under `dependencies`, a [dynamic](#dynamic) `oneOf` included.
A property that more than one of the three keywords names gets the entry of each.
A list under `dependentSchemas` and a schema under `dependentRequired` are not read.
An entry keyed by a property that the `properties` of the schema holding it don't declare, where that schema has any, is not read either, as under `dependencies`.
The schema holding it is the object, or an `allOf` entry, a `then`/`else`, an option or another entry merged into it, and a property that an entry applied before it declares counts as declared.
A 2019-09 or 2020-12 validator still applies such an entry, on a submit and in [live validation](../usage/validation.md#live-validation), and `omitExtraData` drops the data of the fields a `dependentSchemas` entry of that kind declares, which never render.
The two differ from `dependencies` in one place: an `anyOf` or `oneOf` that the object holds beside `dependentRequired` or `dependentSchemas` renders its option selector as it does with neither, where one beside `dependencies` is merged for the data with no selector.

```tsx
import Form from '@rjsf/core';
import { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8/2020';

const schema: RJSFSchema = {
  type: 'object',

  properties: {
    name: { type: 'string' },
    credit_card: { type: 'number' },
    security_code: { type: 'string' },
  },

  required: ['name'],

  dependentRequired: {
    credit_card: ['security_code'],
  },

  dependentSchemas: {
    credit_card: {
      properties: {
        billing_address: { type: 'string' },
      },
      required: ['billing_address'],
    },
  },
};

export default function App() {
  return <Form schema={schema} validator={validator} />;
}
```

In this example the `security_code` field is required, and the `billing_address` field is displayed and required, once `credit_card` is defined.

The form reads the two keywords whatever JSON Schema draft the validator is configured for, while the default `@rjsf/validator-ajv8` validator is a draft-07 Ajv, which ignores both.
Under it the form still displays the dependent fields and marks them required, so the browser's own [HTML5 validation](../usage/validation.md#html5-validation) asks for them, but a submit reports no error for one that is left out.
[Live validation](../usage/validation.md#live-validation) checks the schema the form resolved for the data, with the entries of the root schema merged in, so it does report a field that such an entry requires.
Import the validator from `@rjsf/validator-ajv8/2019` or `@rjsf/validator-ajv8/2020`, as [JSON Schema versions](./versions.md#rjsfvalidator-ajv8) describes, so that validation applies the keywords wherever the form does.
