---
title: A date element's range and yearsRange are readonly tuples
description: "A date element's `range` and `options.yearsRange` are now `readonly [number, number]`, so passing them to a `[number, number]` parameter fails. Mark the parameter `readonly` or destructure the range."
packages: ['@rjsf/utils']
uses: [custom-widgets, typescript]
schema: [dates]
affects: [code]
related: [ui-options-types-the-options-widgets-read]
---

## Detect

- Your custom alt-date widget passes a date element's `range` or `options.yearsRange` to a parameter typed `[number, number]`, and the type checker rejects the call: `error TS4104: The type 'readonly [number, number]' is 'readonly' and cannot be assigned to the mutable type '[number, number]'.`

## Change

Mark the parameter `readonly`, or destructure the range as `@rjsf/mantine`'s `AltDateWidget` does:

```diff
- function yearOptions(range: [number, number]) {
+ function yearOptions(range: readonly [number, number]) {
```

## Verify

- The widget compiles. Nothing changes at runtime. The other typed options are listed in [ui:options types the options RJSF's widgets read](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ui-options-types-the-options-widgets-read.md).
