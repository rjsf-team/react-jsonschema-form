---
title: <Form /> Props
---

# \<Form /> props

## acceptCharset

The value of this prop will be passed to the `accept-charset` [HTML attribute on the form](https://developer.mozilla.org/en-US/docs/Web/HTML/Element/form#attr-accept-charset).

## action

The value of this prop will be passed to the `action` [HTML attribute on the form](https://developer.mozilla.org/en-US/docs/Web/HTML/Element/form#attr-action).

Note that this just renders the `action` attribute in the HTML markup. There is no real network request being sent to this `action` on submit. Instead, react-jsonschema-form catches the submit event with `event.preventDefault()` and then calls the [`onSubmit`](#onsubmit) function, where you could send a request programmatically with `fetch` or similar.

## additionalPropertiesWhenAbsent

What an object schema naming neither `additionalProperties` nor `unevaluatedProperties` says about the keys its `properties` and `patternProperties` leave over: `'forbid'`, the default, or `'allow'`.

JSON Schema reads such an object as taking any extra key, as `additionalProperties: true` does, and `'allow'` has the form follow it ([#2137](https://github.com/rjsf-team/react-jsonschema-form/issues/2137)):

- the object gets an add button, and the extra keys of its data render with their key input and remove button, each as a field for the value it holds
- `omitExtraData` keeps those keys rather than dropping them
- an object `anyOf`/`oneOf` union, such as `{ type: 'object', oneOf: [...] }`, renders its own field beside the option it shows, with its title and add button, unless the option it shows names `additionalProperties: false`

A keyword the schema names is read as it stands either way, so an `additionalProperties: false` or an `unevaluatedProperties: false` still closes the object.
To keep a union closed under `'allow'`, give it `additionalProperties: false`, or hide its add button with the [`expandable` option](../json-schema/objects.md#expandable-option).
A schema that is no object, an untyped `{}` included, gets no add button, nor does one whose `const` or `enum` pins the whole value.

```tsx
import Form from '@rjsf/core';
import validator from '@rjsf/validator-ajv8';

export default function App() {
  return <Form schema={{ type: 'object' }} validator={validator} additionalPropertiesWhenAbsent='allow' />;
}
```

See [Objects naming no `additionalProperties`](../json-schema/objects.md#objects-naming-no-additionalproperties) for more.

## autoComplete

The value of this prop will be passed to the `autocomplete` [HTML attribute on the form](https://developer.mozilla.org/en-US/docs/Web/HTML/Element/form#attr-autocomplete).

## className

The value of this prop will be passed to the `class` [HTML attribute on the form](https://developer.mozilla.org/en-US/docs/Web/HTML/Element/form), beside the `rjsf` class the form always carries, which `@rjsf/core/rjsf.css` scopes its rules to.

## classMap

A `ClassMap` of class names for the elements `@rjsf/core` renders, one key per element: the `<input>` of `BaseInputTemplate` under `input`, the `<label>` the `FieldTemplate` draws under `fieldLabel`, the `<div>` around a checkbox under `checkboxWrapper`, and so on; `ClassMap` in `@rjsf/utils` lists them.
A class given here replaces the class the theme gives that element; `@rjsf/core` itself gives its elements only their `rjsf-` marker classes, which always render beside the mapped class.
A function is called with the class beneath instead, the theme's, or `''` where the theme gives none, so a form can add a class to it without repeating it: `classMap={{ fieldLabel: (themeClass) => joinClassNames(themeClass, 'uppercase') }}`, with [`joinClassNames()`](./utility-functions.md#joinclassnames) leaving out a theme class that is empty.
The merged result, with every entry a class or `undefined`, is `registry.classMap`.
See [Custom Themes](../advanced-customization/custom-themes.md#class-map) for more information.

```tsx
import Form from '@rjsf/core';
import { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = { type: 'string' };

export default function App() {
  return <Form schema={schema} validator={validator} classMap={{ input: 'my-input', submitButton: 'my-button' }} />;
}
```

## children

You can provide custom buttons to your form via the `Form` component's `children`. If no children are provided, by default a `Submit` button will be rendered.

For other ways to modify the default `Submit` button, see both the [Submit Button Options](./uiSchema.md#submitbuttonoptions) and the [SubmitButton Template](../advanced-customization/custom-templates.md#submitbutton) documentation.

```tsx
import Form from '@rjsf/core';
import { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  type: 'string',
};

export default function App() {
  return (
    <Form schema={schema} validator={validator}>
      <div>
        <button type='submit'>Submit</button>
        <button type='button'>Cancel</button>
      </div>
    </Form>
  );
}
```

:::warning

There needs to be a button or an input with `type="submit"` to trigger the form submission (and then the form validation).

:::

## customValidate

Formerly the `validate` prop.
The `customValidate` prop requires a function that specifies custom validation rules for the form.
See [Validation](../usage/validation.md) for more information.

Pass a stable reference: a function recreated on every render of the parent counts as a changed prop, which re-derives the form's state and, with `liveValidate: 'onChange'`, re-validates the current data on every parent render. Wrap it in `useCallback` or define it outside the render function.

Keep it pure. The form calls it while React renders whenever the errors on screen have to follow the props, for example when a new `schema` is validated live, so it follows [React's rules for rendering](https://react.dev/reference/rules/components-and-hooks-must-be-pure): no side effects, the same result for the same arguments, and no reliance on being called once, since React can render more than once (Strict Mode does in development) or discard a render.

## defaultFormStateBehavior

Experimental features to specify different form state behavior.
Currently, this only affects the handling of optional array fields where `minItems` is set and handling of setting defaults based on the value of `emptyObjectFields`.

:::warning

This API is experimental and unstable, therefore breaking changes may be shipped in minor or patch releases. If you want to use this feature, we recommend pinning exact versions of `@rjsf/\*` packages in your package.json file or be ready to update your use of it when necessary.

:::

The following subsections represent the different keys in this object, with the tables explaining the values and their meanings.

### arrayMinItems

This optional subsection is an object with two optional fields, `populate` and `mergeExtraDefaults`.
When not specified, it defaults to `{ populate: 'all', mergeExtraDefaults: false }`.

#### arrayMinItems.populate

Optional enumerated flag controlling how array minItems are populated, defaulting to `all`:

| Flag Value     | Description                                                                                                                                        |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `all`          | Legacy behavior - populate minItems entries with default values initially and include empty array when no values have been defined.                |
| `requiredOnly` | Ignore `minItems` on a field when calculating defaults unless the field is required.                                                               |
| `never`        | Ignore `minItems` on a field when calculating defaults for required and non-required. Value will set only if defined `default` and from `formData` |

#### arrayMinItems.computeSkipPopulate

The signature and documentation for this property is as follow:

##### computeSkipPopulate \<S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>()

A function that determines whether to skip populating the array with default values based on the provided `SchemaContext`, schema, and root schema.
If the function returns `true`, the array will not be populated with default values.
If the function returns `false`, the array will be populated with default values according to the `populate` option.

Replacing the callback alone does not take effect: the form compares a new `defaultFormStateBehavior` against the one it holds, and that comparison treats any two functions as equal, so a form keeps calling the callback it was first given until some other setting, the `validator` or the `schema` changes.
Define the behavior the callback needs from its `schema` and `rootSchema` arguments rather than from values captured when it was created, since a callback closing over changing state goes stale.

###### Parameters

- context: SchemaContext&lt;S, F> - The [`SchemaContext`](./utility-functions.md#types) in effect, holding the form's `validator`, `customMergeAllOf` and `defaultFormStateBehavior`; pass it to [`createSchemaUtils()`](./utility-functions.md#createschemautils) with the root schema, as in `createSchemaUtils(context, rootSchema ?? schema).isSelect(schema.items)`, to call a schema function as the form does. Within an option of a `oneOf`/`anyOf` of several constants, unless `constAsDefaults` is `'always'`, and, under `constAsDefaults: 'skipOneOf'`, within the option of a non-empty `oneOf` on a field with a single primitive `type` or none, or on a select over object or array constants with a single `type` or none, its `constAsDefaults` is `'never'`
- schema: S - The array schema whose defaults are being computed
- [rootSchema]: S - The root schema that will be forwarded to all the APIs; the defaults always pass it

###### Returns

- boolean: A boolean indicating whether to skip populating the array with default values.

##### Example

```tsx
import Form from '@rjsf/core';
import { RJSFSchema, StrictRJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  type: 'object',
  properties: {
    stringArray: {
      type: 'array',
      items: { type: 'string' },
      minItems: 1,
    },
    numberArray: {
      type: 'array',
      items: { type: 'number' },
      minItems: 1,
    },
  },
  required: ['stringArray', 'numberArray'],
};

const computeSkipPopulateNumberArrays = (context: unknown, schema: StrictRJSFSchema, rootSchema?: StrictRJSFSchema) =>
  // These conditions are needed to narrow down the type of the schema.items
  !Array.isArray(schema?.items) &&
  typeof schema?.items !== 'boolean' &&
  schema?.items?.type === 'number';

export default function App() {
  return (
    <Form
      schema={schema}
      validator={validator}
      defaultFormStateBehavior={{
        arrayMinItems: {
          computeSkipPopulate: computeSkipPopulateNumberArrays,
        },
      }}
    />
  );
}
```

#### arrayMinItems.mergeExtraDefaults

Optional boolean flag, defaulting to `false` when not specified.
When `formData` is provided and does not contain `minItems` worth of data, this flag controls whether the extra data provided by the defaults is appended onto the existing `formData` items to ensure the `minItems` condition is met.
When `false` (legacy behavior), only the `formData` provided is merged into the default form state, even if there are fewer than the `minItems`.
When `true`, the defaults are appended onto the end of the `formData` until the `minItems` condition is met.

### emptyObjectFields

Optional enumerated flag controlling how empty object fields are populated, defaulting to `populateAllDefaults`:

| Flag Value                 | Description                                                                                                                 |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `populateAllDefaults`      | Legacy behavior - set default when there is a primitive value, a non-empty object field, or the field itself is required    |
| `populateRequiredDefaults` | Only sets default when a value is an object and its parent field is required, or it is a primitive value and it is required |
| `skipDefaults`             | Does not set defaults                                                                                                       |
| `skipEmptyDefaults`        | Does not set an empty default. It will still apply the default value if a default property is defined in your schema        |

A required boolean these flags leave unset, under `skipDefaults`, or under `populateRequiredDefaults` where the object holding it is optional, is reported missing by validation once the object holding it has a value, as the form's root always does. An optional object left empty is left out of the data, so until then nothing reports it. Either way its checkbox, like that of any required boolean whose schema doesn't demand `true`, isn't marked required, as [`requiredBooleanDefault`](#requiredbooleandefault) explains.

```tsx
import Form from '@rjsf/core';
import { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  type: 'array',
  items: { type: 'string' },
  minItems: 3,
};

export default function App() {
  return (
    <Form
      schema={schema}
      validator={validator}
      defaultFormStateBehavior={{
        emptyObjectFields: 'populateRequiredDefaults',
      }}
    />
  );
}
```

### allOf

Optional enumerated flag controlling how empty defaults are populated when `allOf` schemas are provided, defaulting to `skipDefaults`:

| Flag Value         | Description                                                                                                               |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| `skipDefaults`     | Skip parsing defaults from `allOf` schemas nested inside the schema defaults are computed from, with the exceptions below |
| `populateDefaults` | Generate default values for properties in the `allOf` schema including `if-then-else` syntax                              |

`skipDefaults` only skips the `allOf` schemas nested inside the schema that defaults are computed from, not that schema's own `allOf`.
Which schema that is depends on what the form is doing:

- When the form computes defaults from the root schema, a root-level `allOf` provides its defaults with either value.
- Some actions compute defaults from a subschema as if it were the root, such as adding an array item or optional data, or switching a `oneOf` or `anyOf` option, so that subschema's own `allOf` provides its defaults with either value. When switching options, the `if` of an `if-then-else` in the new option's `allOf` is checked against the data of the option being left with the new option's defaults filled in, so its `then` default is filled in when that data, or a default of the new option for a value the data lacks, matches the `if`.
- The option picked on the initial render is not computed as if it were the root, even when its `oneOf` or `anyOf` is in the root schema, so under `skipDefaults` its `allOf` is left out until the user switches away from that option and back. The same goes for an option offered by an `allOf` in an object property or in an array's `items`: that `allOf` is skipped as a whole on the initial render, so the option starts without its defaults, a `ui:initialValue` included, and switching to it fills them in, as an array item added after the initial render has them. Only the `const`s of the option the field shows are taken, the option's own and, for a field whose own `type` is `object`, those of the keys it declares: a field holding no data starts with them, as it does when the field offers the `oneOf` or `anyOf` itself, except for a key the field also declares in its own `properties`, which keeps what its own declaration gives it, and a key that merging the field with the option as a member of its `allOf` leaves out, such as one the field's `additionalProperties: false` forbids, which is left out, as it is for an `allOf` declaring that key itself. A key of the field's `default` that only that option declares is kept, as one the `allOf` declares itself is, while the option's own `default`s stay skipped. A field offering constants of its own, as a select does, reads only its own list, so it can start from a constant that a `oneOf` or `anyOf` its `allOf` offers beside it rejects, where `populateDefaults` merges the two. A `const` that a `dependencies` entry in the skipped `allOf` brings in is not taken either, whether the `allOf` holds the entry itself or the option the field shows does, even once the data triggers it.

So under `skipDefaults` the same field can start with different data depending on how the form reached it. Apart from the exceptions in this section, an array item present on the initial render gets no `default`s from an `allOf` in the array's `items`, while an item the user adds gets them, and the option a field starts with, on the initial render or in an item just added, lacks its `allOf`'s `default`s until the user switches away and back. Set `allOf: 'populateDefaults'` to fill them in the same way on every path.

The branch of an `if-then-else` is picked from the form data with the computed defaults filled in, so a default decides the `if` as the same value in the form data does, and a value the form data holds wins over the default:

- When the `if` lists a property in `required` and only a default provides that property, the `then` default is filled in, on the initial render too.
- Without `required`, a missing property still satisfies the `if`'s `properties`, but a default that does not match the `if` picks the `else`, so the `then` default is left out.
- A field shows the branch the validator applies to the value it holds, and a field holding no value, or a `NaN`, shows neither branch, as JSON Schema applies neither to an absent value: neither branch's `const`, `default` or `title` applies to it, in `retrieveSchema()` with no form data too. An `if` of `true`, `false`, `{}` or a `$ref` to one gives every value the same answer, so it picks its branch for a field holding no value as well. Its defaults then give it its value: a field holding no value is filled with the defaults it has without either branch, such as its own `default`, the one of the `oneOf` or `anyOf` option it shows, one an ancestor's `default` gives it or its `ui:initialValue`, its `if` is checked against that value, the branch it picks is filled in, and so on until the value stops changing. So `{ type: 'number', if: { minimum: 10 }, then: { const: 10 } }` starts empty, `{ type: 'number', default: 5, if: { maximum: 3 }, then: { const: 3 } }` starts as `5`, and `{ type: 'number', default: 5, if: { minimum: 7 }, else: { const: 10 } }` starts as `10`.
- A field holds no value without form data where its `type`, its own, one a `$ref` or an `allOf` gives it, or the types its `oneOf` or `anyOf` options allow between them, holds neither an object nor an array, or where a `const`, an `enum` or a list of options each listed by its own `const` or `enum`, its own or one a `$ref` or an `allOf` gives it, lists its values, an object's or an array's included. Where its defaults fill such a field with `{}` or `[]`, as they fill an object or array listed by its `const` alone, or by its option's, under `constAsDefaults: 'never'`, its `if` is checked against that value. Any other field, one with no `type` included, holds `{}` filled in with its defaults, which its `if` is checked against: `{ default: 5, if: { maximum: 3 }, then: { const: 3 } }` starts as `3`. A `null` the field holds, as its `default` or in its form data, is checked as `null`, as the validator checks it, so an `if` of only object keywords such as `required` or `properties` accepts it, and `retrieveSchema()` with `null` form data picks the same branch.
- Under `emptyObjectFields: 'skipEmptyDefaults'`, a field below the root with no form data is not checked against `{}`, so only a value its defaults give it decides its `if`: there `{ default: 5, if: { maximum: 3 }, then: { const: 3 } }` starts as `5`, and `{ type: 'number', default: 5, if: { minimum: 7 }, else: { const: 10 } }` still starts as `10`.
- With one `allOf` entry per `enum` value and no form data, the `then` default of the entry the defaulted value matches is filled in. A `customMergeAllOf` that throws on the conflicting `default`s the entries bring together still warns about them, before the defaulted value picks its entry.
- Where a branch takes back the default that selects it, such as an `else` that defaults a property to the value the `if` tests for beside a `then` that defaults it to another, no defaults are the ones they select themselves, so that branch is picked from the form data alone. The other `if`s of the same schema still pick their branches with the defaults filled in, one that reads the default that branch fills included, unless a `dependencies` entry or the option of a `oneOf` beside or inside `dependencies` also changes with that branch, the schema's value is not an object or an array, or the defaults keep picking other branches for more rounds than the schema has `if`s, `dependencies` and options to decide. Where the rounds repeat, each by an `if` alone, and the value exactly one of them fills in meets each of those `if`s, the branch it picks for that value accepting it, that round is kept, whatever the rest of the value holds. Otherwise every branch of the schema is picked from the form data alone, a field holding no value showing neither branch.

An `allOf` in an object property or in an array's `items` is skipped as a whole, plain property defaults included, except for the `const` it gives the field, directly or through the `then` or `else` its `if` picks as the same `if-then-else` written on the field picks it, or a key of a field whose own `type` is `object`, directly or through the `oneOf` or `anyOf` option the field shows, unless the field also declares that key in its own `properties`, so it usually needs `populateDefaults` to provide its defaults.
This is specific to `allOf`:

- An `if-then-else` placed directly in a nested object schema is resolved with either value, unless `emptyObjectFields` is `skipEmptyDefaults`. For example, under `skipDefaults`, `items: { type: 'object', if, then }` fills in the `then` default, while `items: { type: 'object', allOf: [{ if, then }] }` does not, though both fill in the `then` `const`.
- Adding a direct `if` to that `items` schema resolves its whole `allOf` too, unless `emptyObjectFields` is `skipEmptyDefaults`.
- A `customMergeAllOf` built on a deep merger, such as `createDeepAllOfMerge` from `@x0k/json-schema-merge`, changes none of this. It may also flatten the `allOf` of the properties inside the `allOf` it merges, but each property's defaults are computed from the property as the schema declares it, so a property's `allOf` is skipped under `skipDefaults` as any other nested `allOf` is.
- A `dependencies` entry in a nested object schema is resolved once its property has a value, its `allOf` and `if-then-else` included, even when `emptyObjectFields` is `skipEmptyDefaults`. A default counts as that value, and the entry's `if` is checked against it, so an `if` that lists the property in `required` passes with no form data, while one that does not match the default fails. For example, under `skipDefaults`, `items: { type: 'object', properties: { animal: { default: 'Cat' } }, dependencies: { animal: { allOf: [{ if, then }] } } }` fills in the `then` default. A root `dependencies` entry counts a default too, whatever else the form data holds.

```tsx
import Form from '@rjsf/core';
import { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  title: 'Example',
  type: 'object',
  properties: {
    animalInfo: {
      properties: {
        animal: {
          type: 'string',
          default: 'Cat',
          enum: ['Cat', 'Fish'],
        },
      },
      allOf: [
        {
          if: {
            properties: {
              animal: {
                const: 'Cat',
              },
            },
          },
          then: {
            properties: {
              food: {
                type: 'string',
                default: 'meat',
                enum: ['meat', 'grass', 'fish'],
              },
            },
            required: ['food'],
          },
        },
      ],
    },
  },
};

export default function App() {
  return (
    <Form
      schema={schema}
      validator={validator}
      defaultFormStateBehavior={{
        allOf: 'populateDefaults',
      }}
    />
  );
}
```

### constAsDefaults

Optional enumerated flag controlling how const values are merged into the form data as defaults when dealing with undefined values.
Unless the flag is `never`, a `const` wins over a `default` at any depth: an object `const` gives each key it names its value, over the key's own `default` and the `default` of any field between them, whatever `nestedDefaultsPrecedence` says.
The one exception is a field whose `type` can't hold the value the `const` gives it, such as `"x"` for a `number`: that field keeps its own `default`. Form data still wins over a `const`.
A key an object `const` doesn't name starts without its `default`, the `null` of a key whose type is `null` or the `false`, empty object or `minItems` items of a required boolean, object or array key, since the `const` rejects the object with it, unless the form data or a `ui:initialValue` on the object itself holds it, or the object already differs from the `const`. See [the upgrade guide](../migration-guides/v7/object-const-leaves-out-keys-it-doesnt-name.md).
A field whose value a `const` gives, its own `const` or an ancestor's object `const` at any depth, is set whether or not it is required, whatever [`emptyObjectFields`](#emptyobjectfields) says.
That flag still decides whether an object around it whose value no `const` gives is added: for instance, if `populateRequiredDefaults` is set, a `const` inside an object that isn't required is not set.

| Flag Value  | Description                                                                                                                                                                                                                          |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `always`    | A const value will always be merged into the form as a default. If there are const values in a `oneOf`/`anyOf` (for instance to create an enumeration with title different from the values), the first const value will be defaulted |
| `skipOneOf` | Deprecated: leave the flag unset instead. A `oneOf`/`anyOf` of several const values is left unpicked, as it is with the flag unset                                                                                                   |
| `never`     | A const value will never be used as a default                                                                                                                                                                                        |

Left unset, a field's own `const` is used as a default as under `always`, and so is the `const` of a property inside the `oneOf`/`anyOf` option a field shows, such as the `kind` of `{ "oneOf": [{ "properties": { "kind": { "const": "a" } } }, { "properties": { "kind": { "const": "b" } } }] }`.
A `oneOf` or `anyOf` whose options are several constants, which renders as a select, radio group or checkbox, is a choice rather than a value, so it is left unpicked, as an `enum` is: it starts on the value its `default` names, its own or one an ancestor's `default` gives it, and is otherwise left empty.
A `oneOf` or `anyOf` whose one option is a `const`, such as `[{ "const": "a" }]`, leaves nothing to choose, so that constant is filled in, unless the flag is `never`. Unlike a `const`, it gives way to a `default`, and it follows [`emptyObjectFields`](#emptyobjectfields) as a `default` does. An `enum` is left empty however many values it lists, and so is a single option holding one, such as `[{ "enum": ["a"] }]`.
The options are counted rather than their values, so a constant listed twice, such as `true` under two titles, is a choice of two options and is left empty.
`{ "type": "string", "oneOf": [{ "const": "red" }, { "const": "green" }] }` starts empty unset and at `"red"` under `always`.

Only an explicit `always` picks the first constant of such a list, or lets a `const` take the place of a value the form data holds, such as `"b"` for `{ "const": "a" }`, or of a `default` that names none of the constants of a `oneOf`/`anyOf`: `{ "type": "string", "default": "blue", "oneOf": [{ "const": "red" }, { "const": "green" }] }` starts at `"blue"` unset and at `"red"` under `always`.

Under `always`, an object `const` also wins over the `const` of a key it names, and over a `ui:initialValue` on the object or the key, on every pass. Left unset, the key's own `const` wins, as it does outside an `anyOf`/`oneOf` option: `{ "type": "object", "const": { "k": "a" }, "properties": { "k": { "const": "b" } } }` starts and stays at `{ "k": "a" }` under `always`, and at `{ "k": "b" }` unset.

`skipOneOf` is deprecated, since a list of several constants is left unpicked without it. It still differs from the flag left unset in one case: for a non-empty `oneOf` on a field with a single primitive `type` or none, or on a select over object or array constants with a single `type` or none, no `const` inside the option the field shows is used as a default, so the `kind` above stays empty too, and so does a `oneOf` of one constant, such as `{ "type": "object", "oneOf": [{ "const": { "a": 1 } }] }`, which starts at `{ "a": 1 }` with the flag unset.

### mergeDefaultsIntoFormData

Optional enumerated flag controlling how the defaults are merged into the form data when dealing with undefined values, defaulting to `useFormDataIfPresent`.

:::note

If there is a default for a field and the `formData` is unspecified, the default ALWAYS merges.

:::

| Flag Value                      | Description                                                                                                                               |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `useFormDataIfPresent`          | Legacy behavior - Do not merge defaults if there is a value for a field in `formData` even if that value is explicitly set to `undefined` |
| `useDefaultIfFormDataUndefined` | If the value of a field within the `formData` is `undefined`, then use the default value instead, unless the user cleared the field       |

### nestedDefaultsPrecedence

Optional enumerated flag controlling how defaults defined on multiple levels are merged together for overlapping properties, defaulting to `descendantWins`.
It decides only between two `default`s: a value an ancestor's `const` gives a field wins over the field's own `default` under either flag value, unless the field's `type` can't hold that value (see [`constAsDefaults`](#constasdefaults)).

| Flag Value       | Description                                                                                       |
| ---------------- | ------------------------------------------------------------------------------------------------- |
| `descendantWins` | The innermost (descendant) default value definition takes precedence over its ancestor's defaults |
| `ancestorWins`   | The outermost (ancestor) default value definition takes precedence over any descendant's defaults |

#### Example

In the following example, the `animal` property is a descendant of the root schema and both define a default value for `animal`. By default, the `animal`'s default value `Cat` would take precedence over its ancestor's `Fish`. However, since `nestedDefaultsPrecedence` is set to `ancestorWins`, the root schema's default value takes precedence and `animal` is set to `Fish` by default.

```tsx
import Form from '@rjsf/core';
import { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  type: 'object',
  default: {
    animal: 'Fish',
  },
  properties: {
    animal: {
      type: 'string',
      default: 'Cat',
      enum: ['Cat', 'Fish'],
    },
  },
};

export default function App() {
  return (
    <Form
      schema={schema}
      validator={validator}
      defaultFormStateBehavior={{
        nestedDefaultsPrecedence: 'ancestorWins',
      }}
    />
  );
}
```

### requiredBooleanDefault

Optional enumerated flag controlling whether a boolean listed in its parent's `required` array, with no `default` of its own, is populated with `false`, defaulting to `populateFalse`.
An explicit schema `default`, a parent default and an existing `formData` value always take precedence; this flag only decides what happens when none of them provides a value.
A boolean whose `oneOf`/`anyOf` lists several constants is filled the same way, whatever control renders it, since [`constAsDefaults`](#constasdefaults) left unset picks none of them.
A boolean whose schema lists its values is set to `false` only where they include `false`: a required `{ "type": "boolean", "enum": [true] }` is left unset, its checkbox unticked, and validation reports it missing until the user answers; a select over such constants starts on its placeholder.
The listed values are read from the field's own `enum` and `const`, those an `allOf` brings in, those of the `then` or `else` branch its `if` takes, and the constants of a `oneOf`/`anyOf` whose options are all constants. Where the field's `oneOf`/`anyOf` options aren't all constants, the values the option it starts on lists, read the same way, must include `false` too, since the field starts with that option's value. So a required `{ "type": "boolean", "anyOf": [{ "enum": [true] }, { "title": "Any" }] }` starts unset, and so does one whose first option is `{ "oneOf": [{ "const": true }, { "const": null }] }`, while `{ "type": "boolean", "anyOf": [{ "title": "Any" }, { "enum": [true] }] }` starts at `false`. Nothing else counts: not a `not` that rules `false` out, not an option the field doesn't start on, and not a `const` that is an Ajv `$data` reference.

| Flag Value      | Description                                                                                                                   |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `populateFalse` | A required boolean with no `default` is set to `false`, unless the values its schema lists leave `false` out                  |
| `skip`          | No value is synthesized; the property stays `undefined` until the user answers it, so `required` remains a validation concern |

#### Example

In the following example, `agree` is required but has no `default`. By default it would start as `false`, so [`getFormData()`](../advanced-customization/internals.md#read-form-data-programmatically) would return `{ agree: false }` before the user touched it. With `requiredBooleanDefault` set to `skip`, the data stays `{}` until the user answers, and validation reports `agree` as missing until then. This is the behavior to choose when a boolean question is rendered with an explicit "unanswered" state, for example a `- - -` / Yes / No select, rather than a checkbox.
A checkbox isn't marked required, by its `*` or a native `required`, unless its schema demands `true`, whatever this flag is: a native `required` would block the `false` an unchecked box holds, whether `populateFalse` filled it in or a user gave it by unchecking the box. Under `skip` it also has no unanswered state to show, so validation alone reports it missing, and only once the object holding it has a value, since an optional object left empty is left out of the data.
The same holds wherever [`emptyObjectFields`](#emptyobjectfields) leaves a required boolean unset: under `skipDefaults`, and under `populateRequiredDefaults` where the object holding it is optional.

```tsx
import Form from '@rjsf/core';
import { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  type: 'object',
  properties: {
    agree: {
      type: 'boolean',
      title: 'Do you agree?',
    },
  },
  required: ['agree'],
};

export default function App() {
  return (
    <Form
      schema={schema}
      validator={validator}
      defaultFormStateBehavior={{
        requiredBooleanDefault: 'skip',
      }}
    />
  );
}
```

## customMergeAllOf

The `customMergeAllOf` function allows you to provide a custom implementation for merging `allOf` schemas. This can be particularly useful when the default merge library ([@x0k/json-schema-merge](https://github.com/x0k/json-schema-merge/)) doesn't satisfy your functional or performance requirements.

By providing your own implementation, you can potentially achieve significant performance improvements. For instance, if your use case only requires a subset of JSON Schema features, you can implement a faster, more tailored merging strategy.

If you're looking for alternative `allOf` merging implementations, you might consider [allof-merge](https://github.com/udamir/allof-merge).

:::warning

This is an experimental feature. Only use this if you fully understand the implications of custom `allOf` merging and are prepared to handle potential edge cases. Incorrect implementations may lead to unexpected behavior or validation errors.

:::

```tsx
import Form from '@rjsf/core';
import { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  allOf: [{ type: 'string' }, { minLength: 2 }],
};

const customMergeAllOf = (schema: RJSFSchema): RJSFSchema => {
  // Your custom implementation here
  return schema;
};

export default function App() {
  return <Form schema={schema} validator={validator} customMergeAllOf={customMergeAllOf} />;
}
```

## disabled

It's possible to disable the whole form by setting the `disabled` prop. The `disabled` prop is then forwarded down to each field of the form.

```tsx
import Form from '@rjsf/core';
import { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  type: 'string',
};

export default function App() {
  return <Form schema={schema} validator={validator} disabled />;
}
```

If you just want to disable some fields, see the `ui:disabled` parameter in `uiSchema`.

## readonly

It's possible to make the whole form read-only by setting the `readonly` prop. The `readonly` prop is then forwarded down to each field of the form.

```tsx
import Form from '@rjsf/core';
import { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  type: 'string',
};

export default function App() {
  return <Form schema={schema} validator={validator} readonly />;
}
```

If you just want to make some fields read-only, see the `ui:readonly` parameter in `uiSchema`.

## enctype

The value of this prop will be passed to the `enctype` [HTML attribute on the form](https://developer.mozilla.org/en-US/docs/Web/HTML/Element/form#attr-enctype).

## extraErrors

This prop allows passing in custom errors that are augmented with the existing JSON Schema errors on the form; it can be used to implement asynchronous validation.
By default, these errors block form submission just like JSON Schema errors do.
See [Validation](../usage/validation.md) for more information.

## extraErrorsAreWarnings

If set to true, treats `extraErrors` as warnings instead of blocking form submission.

## fields

Dictionary of registered fields in the form. See [Custom Widgets and Fields](../advanced-customization/custom-widgets-fields.md) for more information.

## focusOnFirstError

If set to true, then the first field with an error will receive the focus when the form is submitted with errors.

You can also provide a custom callback function to handle what happens when this function is called.

```tsx
import Form from '@rjsf/core';
import { RJSFSchema, RJSFValidationError } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  type: 'string',
};

const focusOnError = (error: RJSFValidationError) => {
  console.log('I need to handle focusing this error');
};

export default function App() {
  return <Form schema={schema} validator={validator} focusOnFirstError={focusOnError} />;
}
```

## formContext

You can provide a `formContext` object to the Form, which is passed down to all fields and widgets. Useful for implementing context aware fields and widgets.

See [AntD Customization](themes/antd/uiSchema.md#formcontext) for formContext customizations for the `antd` theme.

## formData

The form's data. The form shows what you pass when it mounts, filled in with the schema's defaults, and again whenever you pass another value. An edit is shown as it is made and reported through [`onChange`](#onchange).

```tsx
import { useState } from 'react';
import Form from '@rjsf/core';
import { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

function RecordForm({ schema, record }: { schema: RJSFSchema; record: unknown }) {
  const [data, setData] = useState(record);
  return <Form schema={schema} validator={validator} formData={data} onChange={(event) => setData(event.formData)} />;
}
```

What you pass after an edit decides what the form shows:

- The `formData` the event reported: the form already shows it, so nothing changes.
- Another value, such as the event's with a field upper-cased or a computed field added: that value is shown.
- The value you passed before, or a copy with the same content, such as an object written inline: nothing changes, and the edit stays shown.

So not storing an edit does not refuse it, and neither does storing a rewrite that leaves the value you passed before, such as a trim of the space just typed: refuse or rewrite one in [`transformChange`](#transformchange). Passing the value you passed before does not put the form back to it either: call [`reset()`](../usage/submitting.md#making-the-saved-data-the-baseline) or remount the form under a `key`. An edit stored late, after an `await` or a server round trip, leaves the edits made since in place when what you store is the value `onChange` reported or a copy of it: the form remembers the latest 100 values it reported since you last passed its current data, and one of those is not news. A value that differs in anything, such as a server's response with an `id` added, replaces the edits made since. If you only read the data on submit, [`initialFormData`](#initialformdata) says so.

Any other value passed after mount, such as a record that loads, the next record or a field you fill in yourself, is shown in the render that passes it, and what you changed does not make the form dirty: the baseline takes your value wherever it differs from the data the form held, so a field the user edited before stays dirty when you change another one. A value passed over edits you had not passed back, such as each edit stored upper-cased or with a field you compute from it in `onChange`, leaves the baseline as it is. See [Unsaved changes](../usage/submitting.md#unsaved-changes) for the limits. The form keeps its errors for the fields whose data did not change; to start clean, remount it under a `key`.

The form holds a value you pass as you pass it, filled in with the schema's defaults. It doesn't judge it against the data it held before, as it judges an edit: where your value switches an `if`/`then`/`else`, a `dependencies` entry or another conditional, the values of the branch it leaves stay in the data, and so does a value the new branch rejects, which validation reports. Leave such a value out to drop it, or to have the defaults fill the field for the new branch. When `schema`, a `ui:emptyValue`, `defaultFormStateBehavior` or `additionalPropertiesWhenAbsent` changes, the form sanitizes the data for that change alone, the data it holds and a value you pass in the same render alike, so a schema you build from the data drops the same fields whether you store what `onChange` reported or a copy with a key of your own added.

Only `undefined` means "not passed": a render that passes none leaves the form the data it has, which it owns until a render passes `formData` again. In development the form warns once when it changes between the two, with the ID `form-data-ownership-changed`: pass `formData` on every render, rendering the form once the data has loaded, or pass `initialFormData` alone. `null` shows the schema's defaults the way `undefined` does. `false`, `0` and `''` are values. When both this and `initialFormData` are passed, the form takes `formData`, and in development warns once that `initialFormData` is ignored.

The data must not hold a reference to itself, such as an object with a key that points back at it, which JSON can't express either. The form hands the validator a JSON copy of the data and walks it to fill the defaults and work out [`dirtyFields`](#onchange), so validating such data throws, and a walk can overflow the stack. The same goes for [`initialFormData`](#initialformdata).

## globalUiOptionsKeys

The keys of the extensions to [`ui:globalOptions`](uiSchema.md#uiglobaloptions) that your own widgets, fields and templates read, beyond the ones RJSF reads there.
They are added to the ones the theme declares, and the registry's `globalUiOptions` hold only those and RJSF's own, so every field hands them to its widget in its `options`, beneath the field's own, and a template reads them with `getUiOptions(uiSchema, registry.globalUiOptions)`.
A key that is an option name RJSF reads per field, such as `widget` or `placeholder`, or `definitions` or `globalOptions`, which only the root uiSchema's `ui:` keys set, is not read from `ui:globalOptions`, and a warning says so.

```tsx
import Form from '@rjsf/core';
import { GlobalUISchemaOptions, RJSFSchema, UiSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = { type: 'string' };

const globalOptions: GlobalUISchemaOptions<{ density?: 'compact' | 'comfortable' }> = { density: 'compact' };
const uiSchema: UiSchema = { 'ui:globalOptions': globalOptions };

// Each widget's `options.density` is 'compact', unless its own uiSchema sets another
export default function App() {
  return <Form schema={schema} uiSchema={uiSchema} validator={validator} globalUiOptionsKeys={['density']} />;
}
```

## id

The value of this prop will be passed to the `id` [HTML attribute on the form](https://developer.mozilla.org/en-US/docs/Web/HTML/Element/form).

## idPrefix

To avoid collisions with existing ids in the DOM, it is possible to change the prefix used for ids (the default is `root`).

```tsx
import Form from '@rjsf/core';
import { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  type: 'string',
};

export default function App() {
  return <Form schema={schema} validator={validator} idPrefix={'rjsf_prefix'} />;
}
```

This will render `<input id="rjsf_prefix_key">` instead of `<input id="root_key">`

## idSeparator

To avoid using a path separator that is present in field names, it is possible to change the separator used for ids (the default is `_`).

```tsx
import Form from '@rjsf/core';
import { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  type: 'object',
  properties: {
    first: {
      type: 'string',
    },
  },
};

export default function App() {
  return <Form schema={schema} validator={validator} idSeparator={'/'} />;
}
```

This will render `<input id="root/first">` instead of `<input
id="root_first">` when rendering `first`.

## initialFormData

The seed of the form's data, the way `defaultValue` works on an `<input>`. It is read, and filled in with the schema's defaults, when the form mounts and when `reset()` is called, unless an earlier `reset(saved)` passed data of its own, and ignored otherwise, so a value written inline does not replace the data the form holds on a re-render. Every edit is reported through [`onChange`](#onchange); read the current value with [`getFormData()`](../advanced-customization/internals.md#read-form-data-programmatically). When both props are passed, the form shows [`formData`](#formdata) and `initialFormData` is ignored. To show other data after mount, remount the form under a `key`, or call [`reset(data)`](../usage/submitting.md#making-the-saved-data-the-baseline) on its ref, which makes it the baseline too, so the form reads clean. `setFieldValue('', data)` applies it as an edit instead, so the form reads dirty.

The form's data shares its unchanged parts with the object you pass, so don't mutate that object afterwards; change a copy. In development the form freezes it from its first edit, validation, submit or reset on, so a mutation throws.

Like [`formData`](#formdata), it must not hold a reference to itself.

## nameGenerator

The `nameGenerator` prop allows you to customize how HTML `name` attributes are generated for form fields. This is essential when submitting form data to backend frameworks that expect specific naming conventions for structured data.

**Default behavior:** When no `nameGenerator` is provided, the `name` attribute will equal the `id` attribute (e.g., `root_tasks_0_title`).

RJSF provides two built-in generators:

**`bracketNameGenerator`** - Generates bracket notation for PHP/Rails (e.g., `root[tasks][0][title]`). Automatically appends `[]` for multi-value fields like checkboxes.

**`dotNotationNameGenerator`** - Generates dot notation for other frameworks (e.g., `root.tasks.0.title`).

```tsx
import Form from '@rjsf/core';
import { bracketNameGenerator, RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  type: 'object',
  properties: {
    firstName: { type: 'string' },
    tasks: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
        },
      },
    },
  },
};

export default function App() {
  return <Form schema={schema} validator={validator} nameGenerator={bracketNameGenerator} />;
}
```

You can also create a custom generator by implementing the `NameGeneratorFunction` type, which receives `path` (array of path segments), `idPrefix` (typically `'root'`), and optional `isMultiValue` (boolean for multi-value fields).

## liveErrors

Use this prop with [`liveValidate`](#livevalidate) to choose which errors live validation shows. Without `liveValidate` it changes nothing: errors only appear after a submit.

- Omit this prop, or use `liveErrors="all"`, to show every error, as live validation always has.
- Use `liveErrors="field"` to show a field's errors only once the user has reached it: once it changed, under `liveValidate="onChange"`, or once it lost focus, under `liveValidate="onBlur"`. A submit attempt, or a call to [`validateForm()`](../usage/validation.md#validate-form-programmatically) on the form's ref, shows every error from then on, until [`reset()`](../advanced-customization/internals.md#read-the-form-status). `validateForm()` doesn't count as a submit, so it leaves `submitCount` as it is.

With `liveErrors="field"`:

- An array's or object's own errors, such as a `minItems` or `minProperties` error, show once the user reached it or any field inside it. Adding, removing or moving an array's items, or adding, renaming or removing an object's properties, counts as reaching the array or object. So does switching an `anyOf` or `oneOf` field's option, or, under `liveValidate="onBlur"`, blurring its selector, which reveals that field's own errors but none of those inside it.
- [`extraErrors`](#extraerrors) always show, and so do the errors a custom field or widget raises itself. [`customValidate`](#customvalidate)'s errors show the way the schema's do.
- The error list, each field's errors and the `errors` and `errorSchema` of the [`onChange`](#onchange) event hold only the errors shown. [`onError`](#onerror) still sees every error, so an error that isn't shown still blocks the submit.

```tsx
import Form from '@rjsf/core';
import { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = { type: 'string', minLength: 3 };

export default function App() {
  return <Form schema={schema} validator={validator} liveValidate='onChange' liveErrors='field' />;
}
```

## liveOmit

Use this prop with `omitExtraData={true}` to remove extra data while editing, rather than waiting for submission.

Choose when to omit extra data:

- Omit this prop to disable live omission.
- Use `liveOmit="onChange"` to omit extra data after each edit.
- Use `liveOmit="onBlur"` to omit extra data when an edited field loses focus.

Extra data is omitted while editing by the same rules as on submit, see [`omitExtraData`](#omitextradata), whether or not the rest of the form is valid yet.

## liveValidate

Use this prop to show validation errors while editing, rather than waiting for submission.

Choose when to validate while editing:

- Omit this prop to validate on submission only.
- Use `liveValidate="onChange"` to validate after each edit.
- Use `liveValidate="onBlur"` to validate when an edited field loses focus.

Live validation shows every error in the form, including those of fields the user hasn't reached yet. Use [`liveErrors="field"`](#liveerrors) to show a field's errors only once the user has reached it.

## method

The value of this prop will be passed to the `method` [HTML attribute on the form](https://developer.mozilla.org/en-US/docs/Web/HTML/Element/form#attr-method).

## name

The value of this prop will be passed to the `name` [HTML attribute on the form](https://developer.mozilla.org/en-US/docs/Web/HTML/Element/form#attr-name).

## noHtml5Validate

If set to true, turns off HTML5 validation on the form. Set to `false` by default.

## noValidate

If set to true, turns off all validation. Set to `false` by default.

## omitExtraData

If set to true, then extra form data values that are not in any form field will be removed whenever `onSubmit` is called. Set to `false` by default.

Where dropping an extra key leaves the data matching a second option of a `oneOf` that an object applies whatever the data, so the `oneOf` fails, the form keeps the fewest dropped keys of that object that bring it back to matching one option. It keeps them only where the omit added an error the form reports and the data with them adds none, and only where they don't make the data match an `anyOf`/`oneOf` option a field doesn't show while not matching the one it shows, since the form doesn't submit data of an option it doesn't show.

The errors compared are the ones the form reports: none under `noValidate`, so the omit drops what it otherwise would, and those `transformErrors` leaves. `customValidate` isn't run on the data the omit tries, so an error only it reports isn't seen. As before, a drop that adds any other error still adds it, such as a value pruned below the object whose `oneOf` needs it, or a required key that an `additionalProperties: false` or a `false` branch rejects.

The check costs at most three validations of the whole form, for the omitted data, the data as it was and the data with the keys put back, plus a check of each option of the `oneOf`s that lost a key. It is paid only when such a `oneOf` loses a key and the omitted data has an error, so with `liveOmit: 'onChange'` on each such edit.

## onBlur

Sometimes you may want to trigger events or modify external state when a field has been touched, so you can pass an `onBlur` handler, which will receive the id of the input that was blurred and the field value.

## onChange

Called with the same first argument as `onSubmit` for every edit: user input, `setFieldValue()`, `reset()`, and blur validation or omission. It is not called for what the form derives on mount or when a prop changes, such as the schema's defaults: read those with `getFormData()`. The edit has been applied by the time it is called, so not storing it does not undo it; refuse or rewrite edits in [`transformChange`](#transformchange).

The event also carries the form's status: `dirty`, `dirtyFields`, `touched`, `touchedFields` and `submitCount`, see [Unsaved changes](../usage/submitting.md#unsaved-changes) and [Touched fields](../usage/submitting.md#touched-fields).

A change to the status alone fires no `onChange`:

- A blur that only touches a field fires none. The next event carries it.
- A prop change that moves the baseline with the data fires none either, so read `getStatus()` after one.

`submitCount` counts the submits that reach the form, including one the form ignores while a promise `onSubmit` returned is pending. A submit that the browser's constraint validation blocks isn't counted unless `noHtml5Validate` is set. While a promise is pending, though, a click on the form's own submit button, Enter in a field that clicks it, and `submit()` are counted even without `noHtml5Validate`, since the form ignores them before that validation would run.

`onChange` also receives, as the second argument, the `id` of the field which experienced the change.
Generally, this will be the `id` of the field for which input data is modified.
In the case of adding/removing of new fields in arrays or objects with `additionalProperties` or `patternProperties` and the rearranging of items in arrays, the `id` will be that of the array or object itself, rather than the item/field being added, removed or moved.

`onChange` runs as the edit is processed. React may update the inputs afterward, so read `event.formData` rather than reading values from the DOM inside the callback.

Each event carries the complete value, earlier edits of the same event included. A `setFieldValue()` call from inside `onChange` builds on the edit being handled. See the [migration examples](../migration-guides/v7/live-validation-runs-for-every-edit.md).

## onError

To react when submitted form data are invalid, pass an `onError` handler. It will be passed the list of encountered errors:

```tsx
import Form from '@rjsf/core';
import { RJSFSchema, RJSFValidationError } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  type: 'string',
};
const onError = (errors: RJSFValidationError[]) => console.log('I have', errors.length, 'errors to fix');

export default function App() {
  return <Form schema={schema} validator={validator} onError={onError} />;
}
```

## onFocus

Sometimes you may want to trigger events or modify external state when a field has been focused, so you can pass an `onFocus` handler, which will receive the id of the input that is focused and the field value.

## onSubmit

You can pass a function as the `onSubmit` prop of your `Form` component to listen to when the form is submitted and its data are valid.
It will be passed a result object having a `formData` attribute, which is the valid form data you're usually after.
The original event will also be passed as a second parameter:

```tsx
import { SubmitEvent } from 'react';
import Form, { IChangeEvent } from '@rjsf/core';
import { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  type: 'string',
};
const onSubmit = ({ formData }: IChangeEvent, event: SubmitEvent<HTMLFormElement>) =>
  console.log('Data submitted from', event.currentTarget, ':', formData);

export default function App() {
  return <Form schema={schema} validator={validator} onSubmit={onSubmit} />;
}
```

:::note

If there are fields in the `formData` that are not represented in the schema, they will be retained by default. If you would like to remove those extra values on form submission, you may need to set the `omitExtraData` and/or `liveOmit` props.

:::

When `onSubmit` returns a promise, the form ignores another submit until that promise settles, and meanwhile the submit button gets `pending` and `aria-disabled`.
When the promise rejects, the form's own copy of it is reported as an unhandled rejection, even if you handle the promise you return, so catch errors inside `onSubmit` and return a promise that resolves.
See [Submitting](../usage/submitting.md), which also shows how to dispatch a `useActionState` action from `onSubmit`.

## presentation

A `ThemePresentation` declaring which parts of a field (its label, description, errors and help) the fields and widgets you register draw themselves, under the keys you register them by, plus a `default` for every part its own entry for a widget leaves out, which overrides the theme's and `@rjsf/core`'s declarations of those parts, and a `fieldDefault` for every part a field's merged entry leaves out.
It is layered part by part over the theme's declarations, which are layered over `@rjsf/core`'s, and the merged result is `registry.presentation`.
See [Custom Themes](../advanced-customization/custom-themes.md#presentation) for more information.

```tsx
import Form from '@rjsf/core';
import { RJSFSchema, ThemePresentation, UiSchema, WidgetProps } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = { type: 'string', title: 'Name' };
const uiSchema: UiSchema = { 'ui:widget': 'MyLabelledWidget' };

function MyLabelledWidget({ id, label, value, onChange }: WidgetProps) {
  return (
    <label htmlFor={id}>
      {label}
      <input id={id} value={String(value ?? '')} onChange={(event) => onChange(event.target.value)} />
    </label>
  );
}

// MyLabelledWidget draws its own label, so the FieldTemplate draws none for it
const presentation: ThemePresentation = { widgets: { MyLabelledWidget: { label: 'self' } } };

export default function App() {
  return (
    <Form
      schema={schema}
      uiSchema={uiSchema}
      validator={validator}
      widgets={{ MyLabelledWidget }}
      presentation={presentation}
    />
  );
}
```

## schema

**Required**! Form schema. We support JSON schema draft-07 by default. See [Schema Reference](https://json-schema.org/draft-07/json-schema-release-notes.html) for more information, and [JSON Schema versions](../json-schema/versions.md) for drafts 2019-09 and 2020-12.

The schema is treated as immutable: it is parsed once per object, so a change made to it in place is not seen. Pass a new object to change it.

## showErrorList

When this prop is set to `top` or `bottom`, a list of errors (or the custom error list defined in the `ErrorList`) will also show at the `bottom` or `top` of the form. When set to false, only inline input validation errors will be shown. Set to `top` by default. See [Validation](../usage/validation.md) for more information.

## tagName

It's possible to change the default `form` tag name to a different HTML tag, which can be helpful if you are nesting forms. However, native browser form behaviour, such as submitting when the `Enter` key is pressed, may no longer work.

```tsx skip-check
<Form
  tagName="div"
  ...
/>
```

You can also provide a class/function component.

```tsx skip-check
const CustomForm = props => <form {...props} style={...} className={...} />
// ...
<Form
  tagName={CustomForm}
  ...
/>
```

## target

The value of this prop will be passed to the `target` [HTML attribute on the form](https://developer.mozilla.org/en-US/docs/Web/HTML/Element/form#attr-target).

## templates

Dictionary of registered templates in the form. See [Custom Templates](../advanced-customization/custom-templates.md) for more information.

## transformErrors

A function can be passed to this prop in order to make modifications to the default errors resulting from JSON Schema validation. See [Validation](../usage/validation.md) for more information.

Pass a stable reference and keep it pure, as for [`customValidate`](#customvalidate).

## transformChange

A pure function that decides what an edit leaves the form with. The form calls it with the data the edit produced and the data before it, for a field's change and for `setFieldValue()`, before it stores the result, validates it and reports it through [`onChange`](#onchange). Return `next` to take the edit, `previous` to refuse it, or another value, such as `next` with a field upper-cased:

```tsx
import Form from '@rjsf/core';
import { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

interface Product {
  title?: string;
  code?: string;
}

const schema: RJSFSchema = {
  type: 'object',
  properties: { title: { type: 'string' }, code: { type: 'string' } },
};

export default function App() {
  return (
    <Form<Product>
      schema={schema}
      validator={validator}
      transformChange={(next, previous) => {
        if ((next?.title ?? '').length > 80) {
          return previous;
        }
        return next?.code === undefined ? next : { ...next, code: next.code.toUpperCase() };
      }}
    />
  );
}
```

It runs for every keystroke, so a rewrite has to hold for a value the user is still typing, and for a field they cleared, which is `undefined`. Upper-casing does; trimming would remove a space as soon as it is typed, so `hello world` would come out as `helloworld`. Trim on submit instead. Leave out a key `next` doesn't hold, as the example does for an empty `code`: `{ ...next, code: undefined }` adds one, so every edit while `code` is empty would come back rewritten.

Return a value on every path: `undefined` leaves the form with no data, which a function body that forgets a `return` does, so the form warns about it in development. What you return is filled in with the schema's defaults like any data the form holds, so a property with a `default` that you leave out, or set to `undefined` under `mergeDefaultsIntoFormData: 'useDefaultIfFormDataUndefined'`, gets its default back. A field the user cleared stays cleared where you pass its `undefined` through, as it does without a `transformChange`; `JSON.parse(JSON.stringify(next))` drops that `undefined`, so copy with `structuredClone()`, which keeps it. It is sanitized as the edit would be, too: when it switches an `if`/`then`/`else`, `dependencies` or other conditional, the values of the branch it leaves are dropped, as they are when the user makes that switch in the field. Return `next`'s unchanged subtrees as they are, so their fields do not render again. A copy of `previous` refuses the edit as `previous` itself does, except for an edit that leaves the data as it was, such as an option switch whose data fits both options or a reorder of two equal items: `next` is a copy of `previous` then, so a copy of either takes the edit, and only `previous` itself refuses it. At a root that holds a string, number or boolean, there is no copy to tell apart: such an edit's `next` is `previous` itself, so it can't be refused. The function must be pure: the form may call it again for the same edit. Don't mutate `next` or `previous`, since both share their unchanged parts with the data the form holds; return a new object instead. In development both are frozen, so a mutation throws. It is not called for what the form derives on its own: its defaults, the live omit a blur runs, or a `reset()`. The defaults are filled in on mount and again when the `schema`, a `ui:emptyValue`, `defaultFormStateBehavior` or `additionalPropertiesWhenAbsent` changes.

### Compute a field from other fields

A field computed from other fields belongs in `transformChange` too. Here `mode` follows `country`, and an `if`/`then` reads `mode` to add `rate`:

```tsx
import Form from '@rjsf/core';
import type { RJSFSchema, UiSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

interface Settings {
  country?: 'US' | 'SE';
  mode?: 'auto' | 'manual';
  rate?: number;
}

const schema: RJSFSchema = {
  type: 'object',
  properties: {
    country: { type: 'string', enum: ['US', 'SE'] },
    mode: { type: 'string', enum: ['auto', 'manual'] },
  },
  if: { properties: { mode: { const: 'auto' } }, required: ['mode'] },
  then: { properties: { rate: { type: 'number' } } },
};

const uiSchema: UiSchema<Settings> = { mode: { 'ui:readonly': true } };

const initialData: Settings = { country: 'US' };

const withMode = (data: Settings | undefined): Settings => {
  const mode = data?.country === 'SE' ? 'auto' : 'manual';
  return data?.mode === mode ? data : { ...data, mode };
};

<Form
  schema={schema}
  uiSchema={uiSchema}
  validator={validator}
  initialFormData={withMode(initialData)}
  transformChange={withMode}
/>;
```

A change to `country` and the `mode` it computes are one edit, so the form shows `rate` in the same render. `withMode` returns `next` itself when there is nothing to change, as the `code` rewrite above does for an empty `code`.

Nothing else should set `mode`. An edit to it, from its widget or from `setFieldValue('mode', …)`, is sanitized against the branch it switches to before `withMode` puts `mode` back, so a switch to `manual` drops `rate`, and the value the user entered is lost. The uiSchema marks `mode` `ui:readonly` for the widget; code that wants another `mode` sets `country`.

Before you write a stored record with `setFieldValue('', record)`, drop its `mode` and any `rate` the computed `mode` hides; `withMode` adds `mode` back. What a write leaves otherwise, from the form holding `{ country: 'US', mode: 'manual' }`:

| Write                                                         | Data after it                                                                                            |
| ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `setFieldValue('', { country: 'SE', rate: 5 })`               | `{ country: 'SE', mode: 'auto', rate: 5 }`: the form keeps a value the write sets itself                 |
| `setFieldValue('', { country: 'US', rate: 5 })`               | `{ country: 'US', mode: 'manual', rate: 5 }`: `rate` is kept, not rendered but submitted                 |
| `setFieldValue('', { country: 'US', mode: 'auto', rate: 5 })` | `{ country: 'US', mode: 'manual' }`: changing the stored `mode` is an edit to `mode`, which drops `rate` |
| The third row's write, made right after the second row's      | `{ country: 'US', mode: 'manual', rate: 5 }`: the write changes nothing, so the hidden `rate` stays      |

The form fills `initialFormData` in with the schema's defaults and any [`ui:initialValue`](uiSchema.md#initialvalue) without calling `transformChange`, so compute the field into `initialFormData` yourself, from an `initialData` that already holds any `default` or `ui:initialValue` of `country`; otherwise `mode` is computed before `country` has its value. The defaults the form fills in again when the `schema`, a `ui:emptyValue`, `defaultFormStateBehavior` or `additionalPropertiesWhenAbsent` changes skip `transformChange` too, so when such a change can give `country` a value, such as a new `schema` with a `default` for it, [remount the form under a new `key`](../advanced-customization/internals.md#change-form-data-programmatically) as it arrives, with `initialFormData` computed from data that holds that default. The remount starts the form over from `initialFormData`, so read the form's current data with [`getFormData()`](../advanced-customization/internals.md#read-form-data-programmatically) in the event handler that swaps the `schema`, and keep the seed in state with the new `key`. Continuing the example above:

```tsx skip-check
import { useRef, useState } from 'react';
import Form, { type FormRef } from '@rjsf/core';
import { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const swedishDefault = 'SE';

const swedishSchema: RJSFSchema = {
  ...schema,
  properties: { ...schema.properties, country: { type: 'string', enum: ['US', 'SE'], default: swedishDefault } },
};

function SettingsForm() {
  const formRef = useRef<FormRef<Settings>>(null);
  const [form, setForm] = useState({ key: 0, schema, initialFormData: withMode(initialData) });

  function defaultToSweden() {
    const data = formRef.current?.getFormData();
    setForm({
      key: form.key + 1,
      schema: swedishSchema,
      initialFormData: withMode({ ...data, country: data?.country ?? swedishDefault }),
    });
  }

  return (
    <>
      <button type="button" onClick={defaultToSweden}>
        Default to Sweden
      </button>
      <Form
        key={form.key}
        ref={formRef}
        schema={form.schema}
        uiSchema={uiSchema}
        validator={validator}
        initialFormData={form.initialFormData}
        transformChange={withMode}
      />
    </>
  );
}
```

`swedishDefault` is the new default, and a `country` the data already holds overrides it. The `??` matters: clearing the `country` select leaves the key holding `undefined`, which a spread over `{ country: swedishDefault }` would copy. The seed is everything the form holds, the old schema's defaults included, so a default the new `schema` changes applies only where the data holds no value, as it would without a remount. Reading the data in the handler, not in render, keeps the seed fixed, so a later `reset()` returns to it.

Setting the field from a widget's Effect, or calling `setFieldValue()` from `onChange`, makes it a second edit instead: `onChange` reports the first with `mode` out of date before it reports the second, and a widget's Effect also reports a change on mount that the user never made.

## translateString

Optional string translation function, if provided, allows users to change the translation of the RJSF internal strings.
Some strings contain replaceable parameter values as indicated by `%1`, `%2`, etc.
The number after the `%` indicates the order of the parameter.
The ordering of parameters is important because some languages may choose to put the second parameter before the first in its translation. In addition to replaceable parameters, some of the strings support the use of markdown and simple html.

One can use the [documentation](https://github.com/rjsf-team/react-jsonschema-form/blob/main/packages/utils/src/enums.ts) of the `TranslatableString` values to determine which contain replaceable parameters and which support markdown and simple html.

One could use this function to alter one or more of the existing english strings to better suit one's application or fully translate all strings into a different language.
Below is an example of changing a few of the english strings to something else:

```ts
import { TranslatableString, englishStringTranslator } from '@rjsf/utils';

function fixupSomeEnglishStrings(stringToTranslate: TranslatableString, params?: string[]): string {
  switch (stringToTranslate) {
    case TranslatableString.NewStringDefault:
      return ''; // Use an empty string for the new additionalProperties string default value
    case TranslatableString.KeyLabel:
      return `${englishStringTranslator(stringToTranslate, params)} Name`; // Add "Name" onto the end of the WrapIfAdditionalTemplate key label
    default:
      return englishStringTranslator(stringToTranslate, params); // Fallback to the default english
  }
}
```

## uiSchema

Form uiSchema. See [uiSchema Reference](uiSchema.md) for more information.

## useFallbackUiForUnsupportedType

If set to true, when an unsupported schema type is encountered, the form will render a fallback UI instead of displaying an error.
The fallback UI will display a widget that allows the user to select a JSON Schema type, and a field containing the form data that matches the selected type.
It is also what renders a schema that allows [multiple types](../json-schema/single.md#multiple-types), offering exactly those types, and a property the schema puts no constraint on, such as an `additionalProperties: true` entry, offering every type.
Set to false by default.

## validator

**Required**! An implementation of the `ValidatorType` interface that is needed for form validation to work.
`@rjsf/validator-ajv8` exports an implementation of this interface.

## widgets

Dictionary of registered widgets in the form. See [Custom Widgets and Fields](../advanced-customization/custom-widgets-fields.md) for more information.

Register a widget under a built-in alias, such as `textarea`, from the first render. Adding or removing one later can switch a field whose `type` is a list to another type's field, and the form's data keeps the defaults of the field it had.
