# oneOf, anyOf, and allOf

react-jsonschema-form supports custom widgets for oneOf, anyOf, and allOf.

- A schema with `oneOf` is valid if _exactly one_ of the subschemas is valid.
- A schema with `anyOf` is valid if _at least one_ of the subschemas is valid.
- A schema with `allOf` is valid if _all_ of the subschemas are valid.

## oneOf

```tsx
import Form from '@rjsf/core';
import { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  type: 'object',
  oneOf: [
    {
      properties: {
        lorem: {
          type: 'string',
        },
      },
      required: ['lorem'],
    },
    {
      properties: {
        ipsum: {
          type: 'string',
        },
      },
      required: ['ipsum'],
    },
  ],
};

export default function App() {
  return <Form schema={schema} validator={validator} />;
}
```

## anyOf

```tsx
import Form from '@rjsf/core';
import { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  type: 'object',
  anyOf: [
    {
      properties: {
        lorem: {
          type: 'string',
        },
      },
      required: ['lorem'],
    },
    {
      properties: {
        lorem: {
          type: 'string',
        },
        ipsum: {
          type: 'string',
        },
      },
    },
  ],
};

export default function App() {
  return <Form schema={schema} validator={validator} />;
}
```

## allOf

When `allOf` is specified in a schema, react-jsonschema-form uses the [@x0k/json-schema-merge](https://github.com/x0k/json-schema-merge/) library to merge the specified subschemas to create a combined subschema that is valid. For example, the below schema evaluates to a combined subschema of `{type: "boolean"}`:

```tsx
import Form from '@rjsf/core';
import { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  title: 'Field',
  allOf: [
    {
      type: ['string', 'boolean'],
    },
    {
      type: 'boolean',
    },
  ],
};

export default function App() {
  return <Form schema={schema} validator={validator} />;
}
```

A field with a `oneOf` or `anyOf` of its own beside one in an `allOf` entry, or in the `then` or `else` that applies, written on the field or on the parent object as `then: { properties: { p: { oneOf: [...] } } }`, or in a parent's `dependencies` schema, or the option of its `anyOf` or `oneOf` the data picks, or the option of the parent object's `anyOf` or `oneOf` shown beside the object's own properties, declaring the field's list, offers each of its own options merged with each of the other list's, since the data has to match both.
A property an object declares that the `anyOf` or `oneOf` option shown beside the object's own properties declares too renders once, among the object's, met with the option's declaration as a `then` declaring it is, and the option's `uiSchema` entry for it applies over the object's. A `const`, an `enum` or a list of constants the option gives it stays the option's where the options differ in it, since it tells the options apart there rather than fixing the value: the property stays editable, and typing a value another option pins switches to that option. Where every option pins it and one pins several values, it renders as a select offering every option's values, labelled by their titles or each option's `ui:enumNames`, and picking another option's switches to it. Where an option leaves it free, a select couldn't hold that option's values, so it stays an input. Where every option pins it alike, as a single option does, the pin applies, so an `enum` renders as a select. Where the shown option sets it to `false`, in its declaration or through a `then` or an `allOf` entry, it renders nothing while the data holds no value for it and no other option declares it; otherwise its input stays, so a value can be cleared, or typed to switch to the option that accepts it.
A branch's tuple, under `items` or `prefixItems`, is met with the field's own position by position, so each position keeps the constraints of both declarations, and a list both declare at a position is merged the same way.
Options equal but for their annotations count as one. Under `oneOf` an option both lists hold pairs only with itself, since data meeting it and another option fails the list holding both. Under `anyOf` an option built from every option another was built from, and more, is left out, since data meeting it meets that other too, which holds for any number of lists. So a list that repeats the field's own, as a `then` repeating a property's declaration to make it required does, leaves the field's list as it is, and one narrowing or relabelling it offers just the options it keeps.
A list an option of each list holds, such as an `anyOf` in each, is narrowed inside their pair as these lists are, a `then` or `else` option's annotations winning inside it too, and its options are labelled after both. Where the field's option names its definition by `$ref`, those inner options list and are labelled the other way round, the other option's first. An `allOf` entry's option that names its definition by a `$ref` the root resolves keeps them the field's way round.
Each pair keeps the constraints of both options, and a `then` or `else` option's `title`, `description`, `default` and other annotations win over those of the field's option, while the field's option's win over those of an `allOf` entry's, as an `allOf` keeps the first's, a `$ref`'s definition's included, but for `readOnly` and `writeOnly`, which either option sets, and `examples`, which both give. A pair whose options, read through their `$ref`s, name different `const`s, a `const` the other's `enum` leaves out, or `type`s no value meets both of, is left out, and where every pair is, the `then` or `else` list replaces the field's own, as it does under a `customMergeAllOf`. Beside an `allOf` entry's list, a pair of options giving a property different `const`s is left out only where an object has to hold the property, and where no data meets an option of each list, the field offers the first list and no value is valid.
Options naming different definitions by `$ref`, as a discriminated union often names them, are merged as options written inline are: the pair keeps the `$ref` of the field's option beside the keywords of the other's definition, so it renders the properties of both. Beside an `allOf` entry's list the pair keeps the `$ref` of the entry's option instead, beside the keywords of the field's, whose annotations win. Where that `$ref` resolves only inside a schema with an `$id` of its own, the pair keeps the field's `$ref` instead, and a property whose own `$ref` does too keeps the entry's `title` and other annotations.
Two options naming different `$ref`s for one property, for the extra keys, or for an array's items or one of its tuple positions keep both definitions there too.
Where an option of an `allOf` entry's list conflicts with the field's over something the data can go without, such as the `type` of a property neither requires or of the items of an array that can be empty, the pair renders the fields of both options, with the field's version of what they disagree on. A value there still fails validation. A `then`, `else` or `dependencies` option conflicting so is left out instead.
Where a `then` or `else` option that adds constraints to the field's option names a definition by `$ref` and the field's option names none, only the annotations written on it win: the definition's annotations, and those of the options of a list the definition holds, give way to the field's option's, as an `allOf` entry's do. A `$ref` option repeating the field's option but for its annotations relabels it by its definition's annotations, unless the field's option is written as the same `$ref`, see below.
A `LayoutMultiSchemaField` whose `ui:optionsSchemaSelector` reads the same value from two options, as from two merged options or two that don't pin it, hands its widget each option's index as its value, and writes the picked option's selector value into the data.
An entry of `uiSchema.oneOf` or `uiSchema.anyOf` describes the field's own option at its index, so each merged option takes the entry of the field's option it was built from.
A field whose lists sit only in `allOf` entries has no list of its own for the entries to describe, so each entry describes the merged option at its position, as it does each option of a `then` or `else` list that replaces the field's own, except that a constant option naming by `$ref` a definition the field's own list names takes the entry of that option, wherever it sits.
Each merged option is labelled with the names of the options it was built from, as "B, C": the field's own option by its entry's `ui:title`, and either option by the `ui:title` of the `ui:definitions` entry its `$ref` names, or else its `title`, an option written as a `$ref` taking its definition's `title` where none is written beside it.
Where one of them is named, an untitled one is named by its place in its list, as "A, Option 2".
Options equal but for their annotations only relabel each other, so they are named once, by the one whose annotations the option renders: a `then`, `else` or `dependencies` option over the option it is merged over, wherever either is written, and otherwise the first the merge took. So a `then` relabelling `A` as "New A" labels the option "New A", and an `allOf` entry's "A2" leaves it "A", unless the field's uiSchema entry gives `A` a `ui:title`, which names it alone.
One written with the same name only repeats the other, which keeps its name and place; one naming the same `$ref` as the field's option as written relabels it only by the annotations written beside it, so a bare one keeps the field's name. Once another list has merged with or relabelled the option, as an `allOf` entry's or a `dependencies` list does, a bare one relabels it by its definition's annotations, so a `title` written beside the field's `$ref` gives way to the definition's. An option repeating more than one option of a list it wins over keeps their names.
