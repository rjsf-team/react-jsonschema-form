---
title: Every RJSF package moves to 7 together
description: "Each `@rjsf/*` package now needs the other `@rjsf` packages it uses at 7, so a 6.x package beside a 7.x one is an unmet peer dependency. Raise every `@rjsf/*` range in your dependencies, overrides and pnpm catalogs to `^7.0.0` together."
packages: ['*']
uses: [form]
schema: []
affects: [setup]
related: [semantic-ui-theme-removed, primereact-theme-removed]
codemod: package-json
---

## Detect

- Your `package.json` lists an `@rjsf/*` package at a 6.x range in `dependencies`, `devDependencies`, `peerDependencies` or `optionalDependencies`.
- An `overrides`, `resolutions` or `pnpm.overrides` entry, or a catalog in `pnpm-workspace.yaml`, pins an `@rjsf/*` package to 6.x.
- Your package manager reports an unmet `@rjsf/*` peer dependency.

## Change

Raise every `@rjsf/*` package to 7, wherever its range is written:

```diff
-    "@rjsf/core": "^6.0.0",
-    "@rjsf/utils": "^6.0.0",
-    "@rjsf/validator-ajv8": "^6.0.0",
+    "@rjsf/core": "^7.0.0",
+    "@rjsf/utils": "^7.0.0",
+    "@rjsf/validator-ajv8": "^7.0.0",
```

A dependency written as `catalog:` takes its range from `pnpm-workspace.yaml`, so raise it there. `@rjsf/semantic-ui` and `@rjsf/primereact` have no 7.x release; see [The Semantic UI theme is removed](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/semantic-ui-theme-removed.md) and [The PrimeReact theme is removed](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/primereact-theme-removed.md).

## Verify

- Your package manager installs with no unmet `@rjsf/*` peer dependency.
- Your lockfile resolves every `@rjsf/*` package to the same 7.x version.
