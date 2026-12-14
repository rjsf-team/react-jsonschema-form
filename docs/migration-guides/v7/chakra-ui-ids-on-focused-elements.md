---
title: Chakra UI puts the field's id on the focused element and moves title and label ids
description: '`@rjsf/chakra-ui` now puts the field''s id on the element a user focuses instead of an id Ark generated, and moves the title id onto the heading''s text. Point selectors at `#root_color`, the option''s `optionId()` and `#root_color__label`.'
packages: ['@rjsf/chakra-ui']
uses: [markup]
schema: []
affects: [appearance, experience]
related: [label-and-title-ids-move-to-spans, widget-under-built-in-key-takes-its-declaration]
---

## Detect

- Ark-generated ids such as `select:root_color:trigger` or `checkbox:root_color-0:input` in your CSS or tests.
- `#root__title` (any `__title` id) in your CSS or tests, expecting the box around the heading.
- `label[for="root_color"]` for a select field in your CSS or tests.
- A `legend` selector reaching a checkboxes group's label.
- `#root_color-0` (any option's id) in your CSS or tests, expecting a radio option's `<label>`.
- Snapshots that hold `aria-describedby`, `aria-labelledby` or the ids Ark gives a field's label.

## Change

- The element a user focuses carries the field's id instead of an id Ark generated: the text input, the textarea, the number input's and the checkbox's `<input>`, the select's trigger and the slider's thumb. In a radio or checkboxes group, which carries the field's id itself, each `<input>` carries its [`optionId()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#optionid).

  ```diff
  - [id="select:root_color:trigger"]
  + #root_color
  - [id="checkbox:root_color-0:input"]
  + #root_color__0
  ```

- A radio option's id was on its `<label>` and is now on the `<input>` inside it:

  ```diff
  - #root_color-0
  + label:has(#root_color__0)
  ```

- `TitleField` puts the title id on a `<span>` around the title's text inside its `<h5>`, where it was on the box around the heading, its optional data control and its separator. A selector or style aimed at `#root__title` now reaches that `<span>`, and `h5:has(#root__title)` the heading. A `*` now follows the title of a required object or array, and of each object in an array unless it may be `null`.
- The select's label has no `for`:

  ```diff
  - label[for="root_color"]
  + #root_color__label
  ```

- A checkboxes group's label is drawn as a `<div>` styled as the fieldset's legend instead of as a `<legend>`, so a `legend` selector no longer reaches it.
- The `<fieldset>` around each field has an empty `aria-labelledby`, where it named a legend that never rendered.
- Ark builds the id of a field's label from the field's id, as in `field::root_name::label`, where it generated one such as `field::_r_1_::label`.
- A control's `aria-describedby` names only the error, description and help that render, where it named all three.

The same changes in `@rjsf/core`'s markup are in [Title and label ids move to a span](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/label-and-title-ids-move-to-spans.md). A widget of your own registered as `RatingWidget`, `AltDateWidget` or `AltDateTimeWidget` takes this theme's declaration for that key; see [A widget registered under a built-in key takes that key's presentation declaration](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/widget-under-built-in-key-takes-its-declaration.md).

## Verify

Your selectors reach the focused control by the field's id, and snapshots show the title id on the heading's text.
