---
title: A select offers only the values its schema accepts
description: 'A select or radio buttons offered every value the field''s `enum` or constant options list, or a boolean''s Yes and No, and now leave out one that another list, the `const` or a `not` of the field rejects. Remove that keyword to keep the option.'
packages: ['@rjsf/core']
uses: [form, custom-widgets, markup]
schema: [enums, any-of-one-of]
affects: [experience, appearance, data]
related: [schema-with-anyof-and-oneof-reads-anyof-first, boolean-enum-values-labelled-yes-no]
---

## Detect

- In your schema: a field with an `enum` or constant `anyOf`/`oneOf` options beside a `const`, a `not` naming one of those values by `const` or `enum`, or a second list of constants that leaves one of them out. The keyword can be the field's own, or come from an `allOf` entry, a `$ref`, or the `then` or `else` of an `if`.
- In your schema: a `type: 'boolean'` field shown as a select or radio buttons with an `enum`, a `const` or a `not`, with an `if` or without.
- On the rendered page, in tests or snapshots: a select or radio buttons offer fewer options.
- In a custom widget: `options.enumOptions` holds fewer options.

## Change

A select and radio buttons offer each listed value that every list of constants, the `const` and the `not` of the field accept ([#6192](https://github.com/rjsf-team/react-jsonschema-form/issues/6192)). Before, they offered every value of the list the options are read from, and picking one the schema rejects failed validation.

```ts skip-check
{ type: 'string', enum: ['a', 'b', 'x'], not: { const: 'b' } } // offered a, b, x. Now a, x
{ type: 'string', enum: ['a', 'b', 'x'], const: 'a' } // offered a, b, x. Now a
{ type: 'string', enum: ['a', 'b', 'x'], oneOf: [{ const: 'a' }, { const: 'b' }] } // offered a, b, x. Now a, b
{ type: 'boolean', enum: [true], oneOf: [{ const: true, title: 'On' }, { const: false, title: 'Off' }] } // offered On, Off. Now On
{ type: 'boolean', not: { const: false } } // radio buttons offered Yes, No. Now Yes
```

A value the field holds stays offered while the form is shown, so the user can see it and change it, and it fails validation as before. A keyword that lists no values, such as `minLength` or `pattern`, leaves out no option. The field keeps the widget its lists gave it, so a boolean with two constant options is still a select where its `enum` allows one of them.

Where the field has an `if`, each option is checked against the branch its own value takes, so the select offers the options of every branch.

To keep offering a value, remove the keyword that rejects it, or list the value in each list:

```diff
-{ "type": "string", "enum": ["a", "b", "x"], "not": { "const": "b" } }
+{ "type": "string", "enum": ["a", "b", "x"] }
```

See [Enumerated values](https://rjsf-team.github.io/react-jsonschema-form/docs/json-schema/single#enumerated-values) for the rule.

## Verify

- Each select and group of radio buttons offers the options you expect, and every option it offers passes validation where no other keyword rejects it.
- A form opened on stored data that holds a rejected value still shows that value selected.
- Tests and snapshots that counted or matched the options are updated and pass.
