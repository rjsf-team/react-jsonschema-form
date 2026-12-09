---
title: An error is named by the label its field shows
description: 'Each validator named an error by a title off the schema holding the failed keyword, and now by the label the form shows its field with. Update the `title`, `stack` and messages your code, tests and snapshots expect.'
packages: ['@rjsf/validator-ajv8', '@rjsf/validator-ata', '@rjsf/validator-cfworker']
uses: [form, custom-validator]
schema: []
affects: [data, experience]
related: [missing-property-ignores-ui-schema-title-without-ui-prefix, validator-cfworker-files-missing-dependency-on-missing-property]
---

## Detect

- Code or tests that read the `title` or `stack` of an error, in `transformErrors`, in the `errors` that `Form` hands `onError` and `onChange`, or in snapshots.
- The message of a `required` or dependency error, which names the missing property by its title, as the error list and the field's errors show it.
- A `ValidatorType` of your own that wraps another validator and forwards `validateFormData()`'s arguments one by one.
- A schema with a title the change moves: an `allOf`, `anyOf` or `oneOf` option, a `then` or a `$ref` target with its own `title`; a root object or array with a `title`; an `additionalProperties` or `patternProperties` schema with a `title`, or a uiSchema giving such a key a `ui:title`; an array whose items have no `title`.

## Change

Each validator now names an error, and a property its message names, by the label the form shows that field with: its `ui:title`, then the `title` the schema declares it with, then the `title` its `$ref`, `allOf` or `then` gives it, read for the data, as [`getFieldTitle()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#getfieldtitle) says. In 6.x each read a title off the schema holding the keyword that failed, or off the uiSchema along that schema's path:

- `@rjsf/validator-ajv8` and `@rjsf/validator-ata` named an error inside an `allOf`, `anyOf` or `oneOf` option or a `then` by that branch's `title`, and an error under a `$ref` by its target's `title` over the one beside the `$ref`. Given `{ title: 'Field', allOf: [{ title: 'Branch', type: 'string' }] }`, an error is now titled `'Field'`, where it was `'Branch'`.
- All three named an error at the root by the root's `title`. A root the form renders as an object or an array, whose title heads the form's fields rather than labelling one, now leaves its errors untitled: given `{ type: 'object', title: 'Form', minProperties: 2 }`, `@rjsf/validator-ajv8`'s error has the `stack` `must NOT have fewer than 2 properties`, where it had `'Form' must NOT have fewer than 2 properties`. A root the form renders as one labelled field, such as a string, a number, a boolean, a multi-select or one select of whole objects, is still named by its title.
- An error on a key `additionalProperties` or `patternProperties` describes is untitled, since the form labels that field by its key. A `ui:title` the uiSchema gave that key named it, and with `@rjsf/validator-ajv8` and `@rjsf/validator-ata` so did the `title` of the `additionalProperties` or `patternProperties` schema itself: given `{ type: 'object', additionalProperties: { type: 'string', title: 'Extra' } }`, an error on `foo` was titled `'Extra'`.
- An array item with no title of its own is named by the title its array hands it, the array's `title` and the item's position, such as `'Tags-1'`, where it was untitled.

The three validators name the same error alike, and as the form labels it: `Form` hands its validator the titles it reads with its own `customMergeAllOf`, `additionalPropertiesWhenAbsent`, `widgets` and `formContext`, under the `anyOf`/`oneOf` option each field shows.
A validator you call yourself knows none of those, so it reads the default `allOf` merge, or the `customMergeAllOf` a precompiled validator was created with, the option the data matches best and a function-form `uiSchema.items` called without a `formContext`, unless you pass `validateFormData()` the titles as its last argument, as [`createFieldTitleLookup()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#createfieldtitlelookup) says.
A `ValidatorType` of your own that wraps another and forwards `validateFormData()`'s arguments one by one must pass that last argument, `getFieldTitle`, on too. Left out, its forms keep the titles a validator called on its own reads, with no type error, since the parameter is optional.

Update the snapshots and assertions that hold the old titles.

## Verify

- Each error's `title`, and the title its `stack` and a `required` or dependency message quote, match the label the form shows the field with.
- Your snapshots and assertions pass with the new titles, and `transformErrors` code that matched on a title still finds its errors.
