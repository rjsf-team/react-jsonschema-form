---
title: An installed MUI X date picker needs version 9.15 or later
description: '`@rjsf/mui` requires an installed `@mui/x-date-pickers` to be 9.15 or a later 9.x version, even for root-only imports. Upgrade the picker package, or remove it if your app does not use it.'
packages: ['@rjsf/mui']
uses: [form]
schema: []
affects: [setup]
related: [mui-requires-material-9]
codemod: package-json
---

## Detect

- `@mui/x-date-pickers` below `9.15.0`, or outside version `9.x`, in your `package.json` next to `@rjsf/mui`.

## Change

Upgrade `@mui/x-date-pickers` to 9.15 or a later 9.x version. If your app does not use it, remove it instead. The peer is optional when absent; an installed copy must satisfy the version range even when you only import `@rjsf/mui`.

Apps without the picker package can keep the native date inputs. See [MUI date pickers](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/themes/mui/date-pickers) to opt into the new widgets.

## Verify

- The package manager reports no unmet `@mui/x-date-pickers` peer for `@rjsf/mui`.
