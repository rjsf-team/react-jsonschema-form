# react-jsonschema-form v7 upgrade guide for @rjsf/validator-ajv8

> Every v7 breaking change that applies to a user of `@rjsf/validator-ajv8`: the entries for `@rjsf/validator-ajv8` and for `*`, `@rjsf/core` and `@rjsf/utils`. 326 entries.

First list the `uses` and `schema` values your project doesn't have, leaving out any you can't rule out. An entry applies to you unless one of these holds: your package.json has none of its `packages` (`*` is every `@rjsf/*` package, and every user has `@rjsf/core` and `@rjsf/utils`); it doesn't list `form` (every user) and every one of its `uses` is on your list; or it lists `schema` values and every one of them is on your list (an empty `schema`, shown as `any`, never rules an entry out). The filtered page applies the same rule: everything in its filter bar starts selected, and deselecting a use or schema feature puts it on that list. Work through the sections in order. Each entry is listed under the heading of its first `affects` value, or under Deprecations when it has `deprecated: true`. An entry the codemod rewrites or reports has `codemod`, the name of the transform that does it; the codemod, `@rjsf/codemod`, isn't published yet. The index of every entry and combined file is https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/llms.txt.

## Installation and build

Update dependencies, peer versions, Node and React, and any CSS or subpath imports.

### Bootstrap 3 markup moved from core to @rjsf/bootstrap3

- packages: `@rjsf/core`, `@rjsf/bootstrap3`
- uses: `form`
- schema: `any`
- affects: `setup`, `appearance`
- related: [core-layout-needs-rjsf-css](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/core-layout-needs-rjsf-css.md), [core-marker-classes-carry-rjsf-prefix](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/core-marker-classes-carry-rjsf-prefix.md), [layout-grid-column-width-is-span](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/layout-grid-column-width-is-span.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/bootstrap-3-markup-moved-to-bootstrap3.md

`@rjsf/core` no longer renders any Bootstrap 3 class, and its default `classMap` is empty. To keep Bootstrap 3, import `Form` or `Theme` from the deprecated `@rjsf/bootstrap3` package.

#### Detect

- `import Form from '@rjsf/core'` in your code, with Bootstrap 3 CSS loaded on the page.
- The rendered page: forms that used to show Bootstrap 3 inputs, buttons with glyphicons and a grid now show the browser's own controls.

#### Change

`@rjsf/core`'s widgets and templates now render toolkit-independent HTML5 markup. No Bootstrap 3 class is rendered and core's default `classMap` is empty.

An app that keeps Bootstrap 3 moves to the deprecated `@rjsf/bootstrap3` package. It renders the markup `@rjsf/core` rendered through v6, with the `rjsf-` prefixed marker classes described in [core marker classes](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/core-marker-classes-carry-rjsf-prefix.md). It is removed in v8.

Add `@rjsf/bootstrap3` to your `package.json`, then change the import:

```diff
-import Form from '@rjsf/core';
+import Form from '@rjsf/bootstrap3';
```

If you build the form with `withTheme`, pass `@rjsf/bootstrap3`'s `Theme` export:

```diff
+import { Theme } from '@rjsf/bootstrap3';
-const Form = withTheme(MyTheme);
+const Form = withTheme(Theme);
```

A layout grid written for the Bootstrap 3 grid keeps its `className: 'row'` and `className: 'col-xs-4'` properties under `@rjsf/bootstrap3`. Under `@rjsf/core` it uses `span` instead, see [layout grid column width](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/layout-grid-column-width-is-span.md).

#### Verify

- The form shows Bootstrap 3 inputs, buttons and grid columns again.
- CSS or tests reading core's unprefixed marker classes still need the `rjsf-` prefix, see [core marker classes](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/core-marker-classes-carry-rjsf-prefix.md).

#### If you can't preserve it

`@rjsf/bootstrap3` is removed in v8. To leave Bootstrap 3 entirely, render `@rjsf/core` with its optional stylesheets, see [core layout stylesheet](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/core-layout-needs-rjsf-css.md), or move to another theme.

### compileSchemaValidators is imported from its own subpath

- packages: `@rjsf/validator-ajv8`, `@rjsf/validator-ata`
- uses: `custom-validator`
- schema: `any`
- affects: `setup`
- codemod: `imports`
- related: [deep-imports-removed](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/deep-imports-removed.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/compile-schema-validators-is-a-subpath.md

The `lib/compileSchemaValidators` paths of the AJV and ata validators no longer resolve. Import `compileSchemaValidators` from `@rjsf/validator-ajv8/compileSchemaValidators` or `@rjsf/validator-ata/compileSchemaValidators`.

#### Detect

- `@rjsf/validator-ajv8/lib/compileSchemaValidators` or `@rjsf/validator-ata/lib/compileSchemaValidators` in your precompile script, or one of its `dist/compileSchemaValidators` builds (`.cjs`, `.esm.js` or `.js`).
- Node throws `ERR_PACKAGE_PATH_NOT_EXPORTED` when the script runs.

#### Change

Each validator exports `compileSchemaValidators` from a subpath of its own:

```diff codemod
-import compileSchemaValidators from '@rjsf/validator-ajv8/lib/compileSchemaValidators';
+import compileSchemaValidators from '@rjsf/validator-ajv8/compileSchemaValidators';
```

For `@rjsf/validator-ata`, use `@rjsf/validator-ata/compileSchemaValidators`. Other `lib/` paths are gone too, see [imports from a package's lib folder no longer resolve](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/deep-imports-removed.md).

#### Verify

- The precompile script runs and writes the validator file as before.

### Core lays out arrays, extra keys and grids through an optional stylesheet

- packages: `@rjsf/core`
- uses: `form`, `tooling`
- schema: `any`
- affects: `setup`, `appearance`
- related: [bootstrap-3-markup-moved-to-bootstrap3](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/bootstrap-3-markup-moved-to-bootstrap3.md), [field-template-keeps-core-layout-classes](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/field-template-keeps-core-layout-classes.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/core-layout-needs-rjsf-css.md

Core no longer lays out array items, additional properties, the add button or `GridTemplate` with inline offsets and Bootstrap grid classes. Import `@rjsf/core/rjsf.css`, and `@rjsf/core/rjsf-theme.css` for a default look.

#### Detect

- `import Form from '@rjsf/core'` in your code, without Bootstrap 3 CSS.
- The rendered page: array item buttons, additional-property rows, the add button or layout grid columns are no longer placed beside or level with their fields.

#### Change

The inline pixel offsets tuned to Bootstrap 3 are gone. The array item, the additional-property row, the add button and the `GridTemplate` lay themselves out through the optional layout stylesheet, `@rjsf/core/rjsf.css`. `@rjsf/core/rjsf-theme.css` adds an optional default look on top of it. Without them a form renders with the browser's own controls.

Import them once, where your app loads its CSS:

```diff
 import Form from '@rjsf/core';
+import '@rjsf/core/rjsf.css';
+import '@rjsf/core/rjsf-theme.css';
```

Every rule in both files is a zero-specificity `:where(.rjsf …)` in `@layer rjsf`, with `--rjsf-*` custom properties, so your own CSS overrides it.

#### Verify

- Array item buttons and an additional property's key input and remove button sit level with the field's control.
- Layout grid columns sit side by side.
- Your own CSS still wins over the stylesheets' rules.
- A custom `FieldTemplate` lines up only when it keeps core's label and description markers, see [custom FieldTemplate layout](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/field-template-keeps-core-layout-classes.md).

### Imports from a package's lib folder no longer resolve

- packages: `*`
- uses: `tooling`, `utils-api`
- schema: `any`
- affects: `setup`, `code`
- codemod: `imports`
- related: [label-is-exported-as-fieldlabel](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/label-is-exported-as-fieldlabel.md), [compile-schema-validators-is-a-subpath](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/compile-schema-validators-is-a-subpath.md), [theme-components-have-no-import-path](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/theme-components-have-no-import-path.md), [utils-default-state-internals-not-exported](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/utils-default-state-internals-not-exported.md), [esm-only-packages](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/esm-only-packages.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/deep-imports-removed.md

Each package's `exports` now lists only its public entry points, so imports of `@rjsf/<package>/lib` or `lib/<file>.js` fail. Import the same names from the package root or a listed subpath.

#### Detect

- `@rjsf/<package>/lib` or `@rjsf/<package>/lib/<file>.js` in your code.
- Node throws `ERR_PACKAGE_PATH_NOT_EXPORTED` for one of those imports, or your bundler fails to resolve it.
- Type checker under `node16`, `nodenext` or `bundler` resolution: `Cannot find module '@rjsf/<package>/lib/<file>.js' or its corresponding type declarations.`
- A tool that reads `@rjsf/snapshot-tests/package.json`.

#### Change

An import of a path the package's `exports` doesn't list now fails in Node, in every bundler and in each TypeScript resolution that reads `exports`. A tool that ignores `exports`, such as webpack 4 or TypeScript's `node10` resolution, still finds the file, but nothing there is part of the public API.

These still resolve:

- each package's root, such as `@rjsf/core` or `@rjsf/utils`;
- `@rjsf/core/markdown`, `@rjsf/core/testing`, `@rjsf/core/rjsf.css` and `@rjsf/core/rjsf-theme.css`;
- `@rjsf/validator-ajv8/compileSchemaValidators` and `@rjsf/validator-ata/compileSchemaValidators`, see [compileSchemaValidators is imported from its own subpath](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/compile-schema-validators-is-a-subpath.md).

Most deep imports name something the package root exports too, so import it from there:

```diff codemod
-import SchemaField from '@rjsf/core/lib/components/fields/SchemaField.js';
-import getUiOptions from '@rjsf/utils/lib/getUiOptions.js';
+import { SchemaField } from '@rjsf/core';
+import { getUiOptions } from '@rjsf/utils';
```

`@rjsf/core` now exports `GridType`, `Operators`, `LAYOUT_GRID_OPTION`, `LAYOUT_GRID_UI_OPTION` and the `GridProps`, `GridSchemaType`, `LayoutGridSchemaType` and `LayoutGridFieldProps` types, which only `lib/components/fields/LayoutGridField.js` used to export. `@rjsf/utils` now exports `getMatchingPatternProperties()`, which only `lib/schema/retrieveSchema.js` used to export. `Label` from `lib/components/templates/FieldTemplate/Label.js` is exported as `FieldLabel`, see [core's Label is exported as FieldLabel](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/label-is-exported-as-fieldlabel.md). The root exports some other `@rjsf/core` components under their template or field names: `DescriptionField` as `DescriptionFieldTemplate`, `ErrorList` as `ErrorListTemplate`, `TitleField` as `TitleFieldTemplate`, `UnsupportedField` as `UnsupportedFieldTemplate`, and `AnyOfField` from `lib/components/fields/MultiSchemaField.js` as `MultiSchemaField`.

These have no import path any more:

- `@rjsf/core`'s `LayoutGridField` and `LayoutMultiSchemaField` helpers, such as `getSchemaDetailsForField()` and `computeEnumOptions()`.
- `@rjsf/core`'s `LOOKUP_REGEX`, which `LayoutGridField.js` exported beside `LAYOUT_GRID_OPTION`.
- `@rjsf/snapshot-tests/package.json`. A tool that needs it can read the file from `node_modules`.
- A theme's individual components, see [a theme's individual widgets and templates have no import path](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/theme-components-have-no-import-path.md).
- `@rjsf/utils`' default-state internals and `calculateIndexScore()`, see [getDefaultFormState internals and calculateIndexScore have no import path](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/utils-default-state-internals-not-exported.md).
- Every other module that a package's root doesn't export.

#### Verify

- No code imports an `@rjsf/*` path outside the list above.
- Your build, tests and type checker resolve every `@rjsf/*` import.

### Every RJSF package ships only ESM, and the dist builds are gone

- packages: `*`
- uses: `tooling`
- schema: `any`
- affects: `setup`
- codemod: `imports`
- related: [umd-bundles-removed](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/umd-bundles-removed.md), [deep-imports-removed](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/deep-imports-removed.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/esm-only-packages.md

Every `@rjsf/*` package now ships only per-file ESM in `lib/`, and the `dist/` CommonJS and bundled ESM builds are gone. Remove any alias, mapping or import that points at `dist/` and import the package root instead.

#### Detect

- `@rjsf/<package>/dist`, `dist/index.cjs` or `dist/<name>.esm.js` in your code, bundler config, Jest `moduleNameMapper` or other test config.
- Your build or test run fails to resolve one of those paths after the upgrade.

#### Change

Each package now publishes per-file modules and declarations in `lib/` only. The CommonJS build (`dist/index.cjs`), the bundled ESM build (`dist/<name>.esm.js`) and the `./dist` and `./dist/*.cjs` export paths are gone.

Point every alias, mapping and import at the package root. A `dist/<file>.cjs` path was the CommonJS copy of `lib/<file>.js`, so treat it as that deep import:

```diff codemod
-import Form from '@rjsf/core/dist/index.cjs';
+import Form from '@rjsf/core';
```

Delete any config entry that maps an `@rjsf/*` package to a `dist/` file. `import` from a bundler or from Node works as before. `require()` keeps working on every supported Node version, which loads ESM packages natively.

Deep imports through `lib/` don't resolve either, see [imports from a package's lib folder no longer resolve](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/deep-imports-removed.md). If you load a UMD bundle from a CDN, see [the UMD bundles are gone](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/umd-bundles-removed.md).

#### Verify

- No config or code refers to an `@rjsf/*` `dist/` path.
- Your build and test runs resolve every `@rjsf/*` import.

### Every RJSF package moves to 7 together

- packages: `*`
- uses: `form`
- schema: `any`
- affects: `setup`
- codemod: `package-json`
- related: [semantic-ui-theme-removed](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/semantic-ui-theme-removed.md), [primereact-theme-removed](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/primereact-theme-removed.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/every-rjsf-package-moves-to-7-together.md

Each `@rjsf/*` package now needs the other `@rjsf` packages it uses at 7, so a 6.x package beside a 7.x one is an unmet peer dependency. Raise every `@rjsf/*` range in your dependencies, overrides and pnpm catalogs to `^7.0.0` together.

#### Detect

- Your `package.json` lists an `@rjsf/*` package at a 6.x range in `dependencies`, `devDependencies`, `peerDependencies` or `optionalDependencies`.
- An `overrides`, `resolutions` or `pnpm.overrides` entry, or a catalog in `pnpm-workspace.yaml`, pins an `@rjsf/*` package to 6.x.
- Your package manager reports an unmet `@rjsf/*` peer dependency.

#### Change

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

#### Verify

- Your package manager installs with no unmet `@rjsf/*` peer dependency.
- Your lockfile resolves every `@rjsf/*` package to the same 7.x version.

### getTestRegistry moved to @rjsf/core/testing

- packages: `@rjsf/core`
- uses: `custom-fields`, `custom-widgets`, `custom-templates`
- schema: `any`
- affects: `setup`, `code`
- codemod: `imports`
- related: [form-get-registry-is-build-registry](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/form-get-registry-is-build-registry.md), [test-registry-is-frozen](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/test-registry-is-frozen.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/get-test-registry-moved-to-core-testing.md

The `getTestRegistry()` helper moved from `@rjsf/core` to the `@rjsf/core/testing` entry point, which needs `@rjsf/validator-ajv8`. Change the import and add `@rjsf/validator-ajv8` to your dev dependencies.

#### Detect

- `getTestRegistry` imported from `@rjsf/core` in your tests.
- Type checker: `Module '"@rjsf/core"' has no exported member 'getTestRegistry'. Did you mean to use 'import getTestRegistry from "@rjsf/core"' instead?` (TS2614).

#### Change

Update the import:

```diff codemod
-import { getTestRegistry } from '@rjsf/core';
+import { getTestRegistry } from '@rjsf/core/testing';
```

Add `@rjsf/validator-ajv8` to your dev dependencies:

```bash
npm install --save-dev @rjsf/validator-ajv8
```

`@rjsf/validator-ajv8` is now an optional peer dependency of `@rjsf/core` that only this entry point needs, so it no longer ships as a transitive dependency of the main entry. The arguments are unchanged: `getTestRegistry(schema, {}, templates)` still works. An optional `classMap` now follows `presentation`, layered over `@rjsf/core`'s as a `Form`'s is, so a theme can test a core template under its own class map.

The registry it returns is frozen, see [the registry from getTestRegistry is frozen](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/test-registry-is-frozen.md).

#### Verify

- The type checker no longer reports a missing `getTestRegistry` export.
- Your tests resolve `@rjsf/core/testing` and `@rjsf/validator-ajv8` and pass as before.

### Markdown renders only through a registered MarkdownTemplate

- packages: `@rjsf/core`
- uses: `ui-schema`
- schema: `any`
- affects: `setup`, `appearance`
- codemod: `ui-schema`
- related: [rich-description-test-ids-removed](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/rich-description-test-ids-removed.md), [file-info-is-plain-text](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/file-info-is-plain-text.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/markdown-needs-markdown-template.md

`@rjsf/core` no longer installs `markdown-to-jsx` and its default `MarkdownTemplate` renders plain text. Install `markdown-to-jsx` and register `MarkdownTemplate` from `@rjsf/core/markdown` to keep markdown.

#### Detect

- `ui:enableMarkdownInDescription` or `ui:enableMarkdownInHelp` in your `uiSchema` or `ui:globalOptions`.
- A custom `translateString` that returns markdown.

#### Change

`markdown-to-jsx` is now an optional peer dependency of `@rjsf/core`, so it is no longer installed with it. Markdown renders through the `MarkdownTemplate`, whose core default is plain text. `@rjsf/core/markdown` provides the `markdown-to-jsx` implementation.

Install `markdown-to-jsx` and register the template:

```diff
 import Form from '@rjsf/core';
+import MarkdownTemplate from '@rjsf/core/markdown';

 <Form
   schema={schema}
   validator={validator}
+  templates={{ MarkdownTemplate }}
   uiSchema={{ 'ui:enableMarkdownInDescription': true }}
 />;
```

`ui:enableMarkdownInDescription` and `ui:enableMarkdownInHelp` stay independent, default to `false`, and can still be set through `ui:globalOptions`. Translatable strings that allow markdown go through `RichDescription`, so they also need `ui:enableMarkdownInDescription`. A custom `translateString` that returns markdown keeps working once the template is registered and that option is on.

#### Verify

- Descriptions and help text that used markdown render formatted again.
- Raw HTML in markdown shows as text. It is never parsed.

### Node.js 22.18, 24.11 or 26 and later is required

- packages: `*`
- uses: `tooling`
- schema: `any`
- affects: `setup`
- codemod: `package-json`
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/node-22-18-or-later-required.md

Version 7 supports only Node `^22.18.0 || ^24.11.0 || >=26.0.0`, dropping Node 20, 23, 25 and 24 before 24.11.0. Move your install, build and test environments to a supported release.

#### Detect

- Your CI, Dockerfile, `.nvmrc`, `.node-version` or `engines` field pins Node 20, 23 or 25.
- You run on a Node 22 release before 22.18.0 or a Node 24 release before 24.11.0.

#### Change

Version 7 supports only the active Node.js LTS lines: `^22.18.0 || ^24.11.0 || >=26.0.0`. Node 20, Node 23, Node 25, and Node 24 releases before 24.11.0 are no longer supported, as they are not [maintained versions](https://nodejs.org/en/about/releases/). Node 22.18.0 is the floor because it is the first release to enable native TypeScript type stripping by default.

```diff
-20
+22.18.0
```

#### Verify

- `node --version` in every environment that installs, builds or tests with RJSF falls in the supported range.

### Precompiled validator code must be regenerated

- packages: `@rjsf/validator-ajv8`, `@rjsf/validator-ata`
- uses: `custom-validator`, `tooling`
- schema: `any`
- affects: `setup`, `code`
- codemod: `renames`
- related: [validator-ata-precompiled-documents-inline-their-refs](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/validator-ata-precompiled-documents-inline-their-refs.md), [custom-validator-is-valid-receives-refs](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-validator-is-valid-receives-refs.md), [compile-schema-validators-is-a-subpath](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/compile-schema-validators-is-a-subpath.md), [utils-exports-only-what-rjsf-packages-use](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/utils-exports-only-what-rjsf-packages-use.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/precompiled-validator-code-must-be-regenerated.md

Precompiled validators are now compiled for `$ref`s into the root schema, so code generated by 6.x throws `No precompiled validator function was found`. Run `compileSchemaValidators()` again, and call `getValidationSchemas()` where you called `schemaParser()`.

#### Detect

- In your build: a script calling `compileSchemaValidators(` or `compileSchemaValidatorsCode(`, and the validator module it writes, checked in or generated.
- In your code: `createPrecompiledValidator(` loading that module, or `schemaParser` imported from `@rjsf/utils`.
- Thrown error at runtime: `No precompiled validator function was found` from code generated by 6.x.

#### Change

The form hands the validator a `$ref` to where a condition or option sits in the root, in place of a copy of it (see [A ValidatorType of your own is handed $refs into the root schema and has to resolve them](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-validator-is-valid-receives-refs.md)), so the schemas a precompiled validator compiles are named by the schema graph. Regenerate precompiled validator code with `compileSchemaValidators()` or `compileSchemaValidatorsCode()`: code generated by an earlier version throws `No precompiled validator function was found`. Both are imported from the `compileSchemaValidators` subpath; see [compileSchemaValidators is imported from its own subpath](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/compile-schema-validators-is-a-subpath.md).

The new `getValidationSchemas(rootSchema)` lists what is compiled: the root, a `$ref` to each `if`, each `then` and `else` beside an `if` and each option, to the property each option declares under any `discriminator.propertyName` in the root, the copy of an option scoring derives where it drops a `required`, each dependency condition, and, where an option is a boolean, `{}`, the schema `SchemaField` retrieves it as, with `{ not: {} }`, the schema a `false` option reads as. The list depends on the root alone and grows with its size.

`schemaParser()`, its 6.x name, is gone; call `getValidationSchemas()` in its place. The other utilities `@rjsf/utils` stopped exporting are listed in [@rjsf/utils no longer exports utilities no other RJSF package uses](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/utils-exports-only-what-rjsf-packages-use.md).

```diff codemod
-import { schemaParser } from '@rjsf/utils';
-const schemaMap = schemaParser(rootSchema);
+import { getValidationSchemas } from '@rjsf/utils';
+const schemaMap = getValidationSchemas(rootSchema);
```

A schema a merge makes has no place in the root and is not compiled. An option made by merging two lists, such as the `oneOf`s of two `patternProperties` matching the same key, is scored against each option it was built from, each compiled; an option a `customMergeAllOf` rewrites throws `No precompiled validator function was found` when the form scores it, as in 6.11.0, and so does an option of a list both options of a merged pair declare below it, as for one of its properties. The error names the subschema when the schema it has no function for is a `$ref`.

A subschema the root holds in several places, as a schema module that reuses one object holds it, is compiled at each place, so code compiled from the module serves an equal copy of it, such as its JSON, and the other way round, as in 6.11.0.

#### Verify

The regenerated module loads and the form validates without `No precompiled validator function was found`. Schemas that failed to compile or failed in the form now work:

| Schema                                                                                                                                                                                                              | 6.11.0                                                                             | 7.0.0                                                                             |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `definitions.node` recursing through `u: { anyOf: [{ $ref: node }, { type: 'string' }] }`, used as `v: { oneOf: [{ $ref: node }, { type: 'number' }] }`                                                             | the compile throws `can't resolve reference #/definitions/node`                    | compiles; `v` matches `{ n: 'a', u: { n: 'b' } }` to option 0 and `5` to option 1 |
| a root with `dependencies: { a: ['b'] }` and `oneOf: [{ $ref: '#' }, { properties: { c } }]` ([#5452](https://github.com/rjsf-team/react-jsonschema-form/issues/5452) c)                                            | the compile overflows the stack                                                    | compiles                                                                          |
| an option with `properties: { id }` and `patternProperties: { '^s_': ..., '^s_n': ... }`, data `{ id: 'a', s_na: 'xx' }` ([#5454](https://github.com/rjsf-team/react-jsonschema-form/issues/5454))                  | scoring the retrieved options throws `No precompiled validator function was found` | option 0                                                                          |
| an option `{ $id: 'myOption', properties: { id }, additionalProperties: { type: 'string' } }`, data `{ id: 'a', extra: 'x' }` ([#5455](https://github.com/rjsf-team/react-jsonschema-form/issues/5455))             | the compile throws `schema with key or id "myOption" already exists`               | option 0                                                                          |
| `s: { allOf: [{ discriminator: { propertyName: 'kind' } }], oneOf: [A, B] }`, or `s: { discriminator, allOf: [{ oneOf: [A, B] }] }`, where `A` and `B` declare `kind` as `const` `'a'` and `'b'`, data `{ b: 'q' }` | scoring the options throws `No precompiled validator function was found`           | option 1                                                                          |

#### If you can't preserve it

An option your `customMergeAllOf` rewrites can't be precompiled, as in 6.11.0. Validate such a form with the validator that compiles at runtime.

### React 19.2 or later is required

- packages: `*`
- uses: `form`
- schema: `any`
- affects: `setup`
- codemod: `package-json`
- related: [react-dom-peer-of-core](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/react-dom-peer-of-core.md), [form-in-hidden-activity-drops-changes](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/form-in-hidden-activity-drops-changes.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/react-19-2-required.md

`@rjsf/core` now declares `react` `>=19.2` as its peer dependency, and versions below it are no longer supported. Upgrade `react` (and `react-dom`) to 19.2 or later.

#### Detect

- Your `package.json` has a `react` version older than 19.2.
- Your package manager reports an unmet `react` peer dependency of `@rjsf/core`.

#### Change

RJSF is no longer actively supporting React versions below 19.2. React 19 is officially supported on all the themes. `@rjsf/core` declares `react` `>=19.2` as its peer dependency, the release that added `<Activity>`, whose hidden content `Form` treats as unmounted (see [A form inside a hidden Activity](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/form-in-hidden-activity-drops-changes.md)).

```diff
-    "react": "^18.3.1",
+    "react": "^19.2.0",
```

#### Verify

- Your package manager installs without an unmet `react` peer dependency.

### react-dom is a peer dependency of @rjsf/core

- packages: `@rjsf/core`
- uses: `tooling`
- schema: `any`
- affects: `setup`
- codemod: `package-json`
- related: [react-19-2-required](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/react-19-2-required.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/react-dom-peer-of-core.md

`@rjsf/core` now declares `react-dom` `>=19.2` as a peer dependency, for the `useFormStatus()` hook its submit button reads. A project without `react-dom`, such as a test setup on another renderer, adds it at the version of `react`.

#### Detect

- Your project installs `@rjsf/core` without `react-dom`, such as a test setup on another React renderer.
- Your package manager reports a missing `react-dom` peer dependency of `@rjsf/core`.

#### Change

`@rjsf/core` declares `react-dom` `>=19.2` as a peer dependency, for the `useFormStatus()` hook its submit button reads (see [Submitting](https://rjsf-team.github.io/react-jsonschema-form/docs/usage/submitting)). A project that renders a `Form` in the browser already has `react-dom` at the version of its `react`, so it has nothing to change. Otherwise add `react-dom` at the version of `react`:

```diff
     "react": "^19.2.0",
+    "react-dom": "^19.2.0",
```

#### Verify

- Your package manager installs without a missing `react-dom` peer dependency.

### @types/react 19.2.18 or later is required

- packages: `@rjsf/core`
- uses: `typescript`
- schema: `any`
- affects: `setup`
- codemod: `package-json`
- related: [on-submit-event-is-a-submit-event](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/on-submit-event-is-a-submit-event.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/types-react-19-2-18-required.md

`@rjsf/core`'s published types import `SubmitEvent`, which `@types/react` added in 19.2.18, so earlier patches fail to compile against them. Upgrade `@types/react` to at least 19.2.18.

#### Detect

- Your TypeScript project has `@types/react` older than 19.2.18.
- The type checker reports that `react` has no exported member `SubmitEvent` in `@rjsf/core`'s types.

#### Change

`SubmitEvent` was added to `@types/react` in version 19.2.18; earlier 19.2.x patches don't have it and fail to compile against `@rjsf/core`'s published types. Raise your project's `@types/react`:

```diff
-    "@types/react": "^19.2.0",
+    "@types/react": "^19.2.18",
```

#### Verify

- The type checker no longer reports a missing `SubmitEvent` export.

### The UMD bundles are gone

- packages: `*`
- uses: `tooling`
- schema: `any`
- affects: `setup`
- codemod: `package-json`
- related: [esm-only-packages](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/esm-only-packages.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/umd-bundles-removed.md

The `dist/<name>.umd.js` bundles are no longer published, so a `<script>` tag that loads one from a CDN fails. Load the package from an ESM CDN such as esm.sh, or install it and use a bundler.

#### Detect

- A `<script>` tag in your HTML whose `src` points at an `@rjsf/*` `dist/<name>.umd.js` file on a CDN.
- The browser console reports a failed request for that file, or that the global it defined is undefined.

#### Change

Every package now ships only ESM, see [every RJSF package ships only ESM](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/esm-only-packages.md). Load it as a module from an ESM CDN:

```html
<script type="module">
  import Form from 'https://esm.sh/@rjsf/core';
</script>
```

Or install the packages and build your page with a bundler.

#### Verify

- No page loads a `.umd.js` file from an `@rjsf/*` package.
- The form renders and the console shows no failed module requests.

### getDefaultFormState internals and calculateIndexScore have no import path

- packages: `@rjsf/utils`
- uses: `utils-api`
- schema: `any`
- affects: `setup`, `code`
- codemod: `imports`
- related: [deep-imports-removed](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/deep-imports-removed.md), [standalone-schema-functions-deprecated](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/standalone-schema-functions-deprecated.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/utils-default-state-internals-not-exported.md

The `getDefaultFormState()` internals and `calculateIndexScore()` under `@rjsf/utils/lib` can no longer be imported. Call `schemaUtils.getDefaultFormState()`, and `schemaUtils.getClosestMatchingOption()` in place of `calculateIndexScore()`.

#### Detect

- `computeDefaults`, `getObjectDefaults`, `getArrayDefaults`, `getDefaultBasedOnSchemaType`, `AdditionalItemsHandling` or `calculateIndexScore` imported from `@rjsf/utils/lib` in your code.
- Your bundler fails to resolve that path, or Node throws `ERR_PACKAGE_PATH_NOT_EXPORTED`.

#### Change

Call the public method that wraps them, on `registry.schemaUtils` in a field, widget or template, or on the `SchemaUtilsType` that `createSchemaUtils()` returns elsewhere. For defaults, use `schemaUtils.getDefaultFormState()`. It returns the full default form state that the internals used to build piece by piece.

In place of `calculateIndexScore()`, call `schemaUtils.getClosestMatchingOption()`, which scores each option and returns the index of the best match. For the other paths that went away, see [imports from a package's lib folder no longer resolve](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/deep-imports-removed.md).

#### Verify

- No code imports from `@rjsf/utils/lib`.
- The defaults or option index your code computes match what it computed before.

## Deprecations

Still works in this version; goes in a later major version.

### constAsDefaults skipOneOf is deprecated

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `form-props`
- schema: `any-of-one-of`, `enums`, `defaults`
- affects: `code`, `data`
- deprecated: `true`
- codemod: `form-props`
- related: [list-of-choices-with-no-default-starts-empty](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/list-of-choices-with-no-default-starts-empty.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/const-as-defaults-skip-one-of-deprecated.md

`constAsDefaults: 'skipOneOf'` left a constant `oneOf` empty and is now deprecated, since a list of several constants with no `default` starts empty without it, under `anyOf` too. Remove the setting unless the form needs what it still leaves out.

#### Detect

- In your `Form` props or `getDefaultFormState()` calls: `defaultFormStateBehavior.constAsDefaults` set to `'skipOneOf'`.

#### Change

`constAsDefaults: 'skipOneOf'` left a constant `oneOf` empty. With the flag left unset, a list of several constants with no `default` now starts empty, under `anyOf` too (see [A list of choices with no default starts empty](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/list-of-choices-with-no-default-starts-empty.md)), so `'skipOneOf'` is deprecated ([#5944](https://github.com/rjsf-team/react-jsonschema-form/issues/5944)).

Remove it, unless the form relies on it leaving out a `oneOf` of one constant, or the `const` of a property inside a `oneOf` option. It still leaves those out for a field with a single primitive `type` or none, and for a select over object or array constants with a single `type` or none.

```diff
-<Form schema={schema} validator={validator} defaultFormStateBehavior={{ constAsDefaults: 'skipOneOf' }} />
+<Form schema={schema} validator={validator} />
```

#### Verify

- No `defaultFormStateBehavior` sets `constAsDefaults: 'skipOneOf'`, or the form needs it for a `oneOf` of one constant or a `const` inside a `oneOf` option.
- With the setting removed, a constant `oneOf` of several values with no `default` still starts empty.

### displayLabel, rawErrors, hideLabel and getDisplayLabel are deprecated for the field plan

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `custom-templates`, `custom-widgets`, `custom-fields`, `utils-api`
- schema: `any`
- affects: `code`
- deprecated: `true`
- codemod: `flag`
- related: [field-template-reads-the-presentation-plan](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/field-template-reads-the-presentation-plan.md), [widget-reads-the-presentation-plan](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/widget-reads-the-presentation-plan.md), [custom-field-draws-own-label-and-description](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-field-draws-own-label-and-description.md), [custom-widget-error-state-from-has-widget-errors](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-widget-error-state-from-has-widget-errors.md), [custom-templates-take-error-state-from-has-errors](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-templates-take-error-state-from-has-errors.md), [registry-requires-presentation-and-class-map](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/registry-requires-presentation-and-class-map.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/display-label-raw-errors-hide-label-deprecated.md

Each field now gets a `presentation` plan, so `displayLabel`, `rawErrors`, `hideLabel` and `getDisplayLabel()` are deprecated. Read the plan, or a helper such as `templateDrawsLabel()` that falls back to the old prop without one.

#### Detect

- `displayLabel`, `rawErrors` or `hideLabel` read from the props of a custom `FieldTemplate`, field or widget in your code.
- `rawErrors` read in a custom `ArrayFieldTemplate` or `ObjectFieldTemplate` in your code.
- `getDisplayLabel()` or `schemaUtils.getDisplayLabel()` imported from `@rjsf/utils` or called in your code.
- Your editor strikes these names through as `@deprecated`, or a `no-deprecated` lint rule reports them.

#### Change

`SchemaField` now plans each field before rendering it ([#5490](https://github.com/rjsf-team/react-jsonschema-form/issues/5490)). From the field and widget it renders, and the [`presentation`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/form-props#presentation) the registry merges from `@rjsf/core`, the theme and the `Form`, it decides who draws the field's label, description, help and errors, under which ids, and the attributes its control carries. The plan reaches the `FieldTemplate`, the field and its widget as a `presentation` prop, described in [`resolveFieldPresentation()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#resolvefieldpresentation), and the props templates and widgets already read are now derived from it. A registry built by hand needs that merged `presentation` too; see [A hand-built Registry needs presentation and classMap](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/registry-requires-presentation-and-class-map.md).

The deprecated names stay through v7 for a template or widget rendered without a plan, and the props are still handed over in full, for a component that renders the hidden errors its own way. Read the plan instead, or these helpers, which fall back to the old props only when there is no plan:

| You read                                                                                            | Read instead                                                                            |
| --------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `displayLabel` or `getDisplayLabel()` in a template                                                 | [`templateDrawsLabel()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#templatedrawslabel)   |
| `hideLabel` in a widget that draws its own label                                                    | [`widgetDrawsLabel()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#widgetdrawslabel)       |
| `rawErrors` for a widget's control error state                                                      | [`hasWidgetErrors()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#haswidgeterrors)         |
| `rawErrors` for the label or description a widget draws for its field                               | [`fieldShowsOwnErrors()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#fieldshowsownerrors) |
| `rawErrors` for the error state in a `FieldTemplate`, `ArrayFieldTemplate` or `ObjectFieldTemplate` | `hasErrors`                                                                             |
| `rawErrors` for the error state in a field                                                          | `presentation.errors.own`                                                               |
| `rawErrors` for the messages a widget or container template draws                                   | [`getErrorsToDraw()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#geterrorstodraw)         |
| `rawErrors` for the messages a field draws itself                                                   | `presentation.errors.messages`                                                          |

The `rawErrors` a field, an `ArrayFieldTemplate` or an `ObjectFieldTemplate` is handed carry the errors whatever `hideError` says ([#5325](https://github.com/rjsf-team/react-jsonschema-form/issues/5325)). The plan's `presentation.errors.messages` already has `ui:hideError` applied. A widget or container template draws those messages only where `presentation.errors.by` is `'self'`, since the template draws them under `'template'`, and `getErrorsToDraw()` gives it exactly those. A field reads `presentation.errors.messages` itself, because `getErrorsToDraw()` gives a field that draws its own errors none, so that a widget it spreads its plan into doesn't draw them again.

```diff
- const errors = hideError ? [] : (rawErrors ?? []);
+ const errors = getErrorsToDraw(props);
```

How a widget or template takes its error state from the plan is in [A custom widget or theme takes its error state from hasWidgetErrors](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-widget-error-state-from-has-widget-errors.md) and [Custom field, array and object templates take their error state from hasErrors](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-templates-take-error-state-from-has-errors.md). What a template, a widget and a custom field now draw is in [A custom FieldTemplate, ObjectFieldTemplate or ArrayFieldTemplate draws what the plan hands it](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/field-template-reads-the-presentation-plan.md), [A custom widget reads its label, description and required marker from the plan](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/widget-reads-the-presentation-plan.md) and [A custom field draws its own label and description](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-field-draws-own-label-and-description.md).

#### Verify

- Your editor shows no `@deprecated` strikethrough on those names.
- Your templates and widgets draw the same label and errors as before, and an error hidden by `ui:hideError` stays hidden.

### Standalone schema functions with a SchemaUtilsType method are deprecated

- packages: `@rjsf/utils`
- uses: `utils-api`
- schema: `any`
- affects: `code`
- deprecated: `true`
- codemod: `signatures`
- related: [schema-functions-take-schema-context](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/schema-functions-take-schema-context.md), [get-default-form-state-takes-a-props-object](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/get-default-form-state-takes-a-props-object.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/standalone-schema-functions-deprecated.md

`retrieveSchema()`, `getDefaultFormState()` and the other `@rjsf/utils` functions that take a `SchemaContext` and are also `SchemaUtilsType` methods still work and are now deprecated. Call the method on the `SchemaUtilsType` from `createSchemaUtils()` instead.

#### Detect

- An import from `@rjsf/utils` of any of these functions: `findFieldInSchema`, `findSelectedOptionInXxxOf`, `getClosestMatchingOption`, `getDefaultFormState`, `getFirstMatchingOption`, `getFromSchema`, `isFilesArray`, `isMultiSelect`, `isSelect`, `omitExtraData`, `retrieveSchema`, `sanitizeDataForNewSchema`.
- Your editor strikes the name through, and a lint rule such as `@typescript-eslint/no-deprecated` reports it, as in `` `retrieveSchema` is deprecated. Kept through v7: call `retrieveSchema()` on the `SchemaUtilsType` that `createSchemaUtils()` returns ``.

#### Change

Each function is a method of the same name on `SchemaUtilsType`. The `SchemaUtilsType` holds the `SchemaContext` and the root schema, so the method takes neither.

In a custom field, widget or template, call the method on `registry.schemaUtils`.

```diff
-import { retrieveSchema } from '@rjsf/utils';
-
 function MyField(props: FieldProps) {
   const { schema, formData, registry } = props;
-  const retrieved = retrieveSchema({ validator }, schema, registry.rootSchema, formData);
+  const retrieved = registry.schemaUtils.retrieveSchema(schema, formData);
```

Outside a form, create the `SchemaUtilsType` with `createSchemaUtils()`, once for each `SchemaContext` and root schema, and call its methods.

```diff
-import { getDefaultFormState, retrieveSchema } from '@rjsf/utils';
+import { createSchemaUtils } from '@rjsf/utils';

 const context = { validator, customMergeAllOf, defaultFormStateBehavior };
-const retrieved = retrieveSchema(context, schema, rootSchema, formData);
-const defaults = getDefaultFormState(context, { schema, formData, rootSchema, uiSchema });
+const schemaUtils = createSchemaUtils(context, rootSchema);
+const retrieved = schemaUtils.retrieveSchema(schema, formData);
+const defaults = schemaUtils.getDefaultFormState(schema, formData, false, undefined, uiSchema);
```

Where a `SchemaUtilsType` that `createSchemaUtils()` made from the same `SchemaContext` and root schema is already in scope, call its method.

```diff codemod
-import { createSchemaUtils, retrieveSchema } from '@rjsf/utils';
+import { createSchemaUtils } from '@rjsf/utils';

 const context = { validator };
 const schemaUtils = createSchemaUtils(context, rootSchema);
-const retrieved = retrieveSchema(context, schema, rootSchema, formData);
+const retrieved = schemaUtils.retrieveSchema(schema, formData);
```

Every method keeps the function's other parameters in the function's order. `getDefaultFormState()` is the exception: the function takes them as one props object, and the method takes them one by one, as `schema`, `formData`, `includeUndefinedValues`, `initialDefaultsGenerated`, `uiSchema`, `uiSchemaDefinitions` and `fieldState`.

A `computeSkipPopulate()` callback of `defaultFormStateBehavior.arrayMinItems` receives the `SchemaContext` in effect and no `SchemaUtilsType`. Create one from that context inside the callback.

```diff
-computeSkipPopulate: (context, schema, rootSchema) => !isSelect(context, schema.items, rootSchema),
+computeSkipPopulate: (context, schema, rootSchema) => !createSchemaUtils(context, rootSchema ?? schema).isSelect(schema.items),
```

The defaults always pass the callback its `rootSchema`, so the `?? schema` only satisfies the optional parameter's type.

Where a call left the root schema out, pass the schema itself to `createSchemaUtils()` as the root. `getDefaultFormState()` already read the schema as its root, so its result is unchanged. `retrieveSchema()`, `isSelect()`, `isMultiSelect()`, `isFilesArray()` and `omitExtraData()` read a missing root as `{}` and threw on a `$ref` into the schema, such as `#/definitions/a`, which the method now resolves against the schema.

A `SchemaUtilsType` takes the type arguments `T`, `S` and `F` once, and its `T` is never inferred from the data a method is passed. Pass a call's type arguments to `createSchemaUtils()`, as in `createSchemaUtils<MyData>(context, rootSchema)`. Without them a method that returns `T`, such as `getDefaultFormState()`, `omitExtraData()` or `sanitizeDataForNewSchema()`, returns `unknown`.

The [utility functions reference](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#createschemautils) describes `createSchemaUtils()`.

#### Verify

- No import of the listed functions from `@rjsf/utils` is left.
- Each converted call returns what the function returned, except one that left the root schema out and threw on a `$ref` into the schema, which now resolves it.
- A call moved to `registry.schemaUtils` runs under the form's `SchemaContext`. Where it passed a context without the form's `customMergeAllOf` or `defaultFormStateBehavior`, such as `{ validator }`, its result now follows them.
- A `SchemaUtilsType` is created where its `SchemaContext` or root schema changes, and reused in between.

## Code and APIs

Fix the imports, props, options and signatures your code uses, and update custom widgets, templates and fields.

### A date element's range and yearsRange are readonly tuples

- packages: `@rjsf/utils`
- uses: `custom-widgets`, `typescript`
- schema: `dates`
- affects: `code`
- related: [ui-options-types-the-options-widgets-read](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ui-options-types-the-options-widgets-read.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/alt-date-range-is-a-readonly-tuple.md

A date element's `range` and `options.yearsRange` are now `readonly [number, number]`, so passing them to a `[number, number]` parameter fails. Mark the parameter `readonly` or destructure the range.

#### Detect

- Your custom alt-date widget passes a date element's `range` or `options.yearsRange` to a parameter typed `[number, number]`, and the type checker rejects the call: `error TS4104: The type 'readonly [number, number]' is 'readonly' and cannot be assigned to the mutable type '[number, number]'.`

#### Change

Mark the parameter `readonly`, or destructure the range as `@rjsf/mantine`'s `AltDateWidget` does:

```diff
- function yearOptions(range: [number, number]) {
+ function yearOptions(range: readonly [number, number]) {
```

#### Verify

- The widget compiles. Nothing changes at runtime. The other typed options are listed in [ui:options types the options RJSF's widgets read](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ui-options-types-the-options-widgets-read.md).

### An unset AltDateWidget date part is undefined in every theme

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `custom-widgets`, `form-props`
- schema: `dates`
- affects: `code`
- related: [use-alt-date-widget-props-returns-buttons-disabled](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/use-alt-date-widget-props-returns-buttons-disabled.md), [custom-select-widget-applies-aria-props](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-select-widget-applies-aria-props.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/alt-date-unset-part-is-undefined.md

An unpicked `AltDateWidget` part reached `SelectWidget`, `onFocus` and `onBlur` as `-1`, or `''` in chakra-ui. It is now `undefined` in every theme, so test for `undefined` in your select, date widget and handlers.

#### Detect

- In your code, a replacement `SelectWidget`, a custom `AltDateWidget` that renders its own controls from `useAltDateWidgetProps()`'s `elements`, or an `onFocus`/`onBlur` handler that tells an unset date part by `''` or `-1`.

#### Change

`useAltDateWidgetProps()`'s `elements` give a part nobody has picked yet an `undefined` `value`, where the `DateObject` behind them holds `-1`, and `DateElement` hands the `SelectWidget` `undefined` for a `-1` it is given ([#5378](https://github.com/rjsf-team/react-jsonschema-form/issues/5378)).

Every theme's parts now report it to `onFocus` and `onBlur` as `undefined`, as `@rjsf/core`'s, `@rjsf/react-bootstrap`'s and `@rjsf/mantine`'s already did. `@rjsf/chakra-ui`'s reported `''` and the other themes' `-1`.

```diff
-if (value === -1 || value === '') {
+if (value === undefined) {
```

#### Verify

Focusing and leaving an unpicked part reports `undefined`, and your widget shows it as unset.

### AnyOfField and OneOfField expect their options already retrieved

- packages: `@rjsf/core`
- uses: `custom-fields`
- schema: `any-of-one-of`
- affects: `code`
- codemod: `flag`
- related: [custom-layout-multi-schema-field-renders-only-the-selector](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-layout-multi-schema-field-renders-only-the-selector.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/anyof-oneof-field-options-are-already-retrieved.md

`AnyOfField` and `OneOfField` used to retrieve their `options` schemas a second time; `SchemaField` now retrieves them and the fields don't. A custom field passing raw option schemas retrieves each one first.

#### Detect

- In your custom field: `AnyOfField` or `OneOfField` rendered with raw option schemas, such as `<AnyOfField {...props} options={schema.anyOf} />`.

#### Change

`SchemaField` retrieves each `anyOf`/`oneOf` option for the field's data and hands the retrieved schemas to `AnyOfField`/`OneOfField` as `options`. Retrieve them first. An option may be a boolean schema, which `SchemaField` retrieves as an empty one:

```diff
-return <AnyOfField {...props} options={schema.anyOf} />;
+const options = (schema.anyOf ?? []).map((option) =>
+  registry.schemaUtils.retrieveSchema(typeof option === 'object' ? option : {}, formData),
+);
+return <AnyOfField {...props} options={options} />;
```

A custom field that passes on the `options` prop it received from `SchemaField` is unaffected.

#### Verify

- The field lists resolved options and selects the one matching its data.

### A template that reorders items needs ui:orderable left on

- packages: `@rjsf/core`
- uses: `custom-templates`, `ui-schema`
- schema: `arrays`
- affects: `code`, `experience`
- related: [array-templates-disable-buttons-that-cannot-act](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/array-templates-disable-buttons-that-cannot-act.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/array-drag-and-drop-keeps-orderable-on.md

`ui:orderable: false` used to hide only core's arrows, and now also makes `onMoveUpItem` and `onMoveDownItem` do nothing. A drag-and-drop template leaves `ui:orderable` on and drops the arrows from its own `ArrayFieldItemButtonsTemplate`.

#### Detect

- Your uiSchema sets `ui:orderable: false` on an array whose template reorders items by calling `onMoveUpItem` or `onMoveDownItem`, as a drag-and-drop template does.
- On the rendered page: dragging an item no longer moves it.

#### Change

Leave `ui:orderable` on and leave the arrows out of your own `ArrayFieldItemButtonsTemplate` instead:

```diff
- uiSchema = { 'ui:orderable': false };
+ templates = { ArrayFieldItemButtonsTemplate: MyButtonsWithoutArrows };
```

#### Verify

- Dragging reorders the items, and no arrow buttons show.

### ArrayFieldItemTemplateProps.displayLabel says whether a label sits above the item's control

- packages: `@rjsf/core`
- uses: `custom-templates`
- schema: `arrays`
- affects: `code`, `appearance`
- codemod: `flag`
- related: [field-template-reads-the-presentation-plan](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/field-template-reads-the-presentation-plan.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/array-field-item-display-label-follows-plan.md

`ArrayFieldItemTemplateProps.displayLabel` now comes from the item's plan and is true only where a label sits above the item's control. Keep placing the item's buttons by it, and expect it to change for checkboxes, `null` items, custom fields and MUI.

#### Detect

- `displayLabel` read in a custom `ArrayFieldItemTemplate` in your code.
- On the rendered page, an array item's buttons sit at a different height than before.

#### Change

`ArrayFieldItemTemplateProps.displayLabel` now comes from the plan the item's `SchemaField` builds, where it was `getDisplayLabel()` of the item's schema and its own `uiSchema`. It says whether a label sits above the item's control: a label its template draws, which is the `displayLabel` the item's own `FieldTemplate` is handed (see [A custom FieldTemplate, ObjectFieldTemplate or ArrayFieldTemplate draws what the plan hands it](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/field-template-reads-the-presentation-plan.md)), or one its field or widget draws itself where its declaration places it `labelPlacement: 'above'`, as `@rjsf/fluentui-rc`, `@rjsf/chakra-ui` and `@rjsf/mantine` declare their widgets' labels. So the item's buttons are placed by the label above its control.

It is now `false` for:

- an item with no label text;
- a `null` item;
- a hidden item;
- a boolean under `ui:widget: 'checkbox'`;
- a custom field drawing its own label, whichever of `ui:field` or a `$id` names it, unless its declaration places that label above;
- in `@rjsf/mui`, whose text inputs and selects draw their label inside the input's outline, those inputs and selects.

It is now `true` for:

- a custom field declared `{ label: 'template' }`;
- a boolean whose titled `oneOf` constants render a select;
- an object `anyOf`/`oneOf`, whose selector its template labels;
- an item the fallback UI (`useFallbackUiForUnsupportedType`) renders with a choice of types, whose type selector comes first and is labelled for the type whatever the item's title, unless `ui:label` is `false` or the item is hidden, which hides the selector with it.

Keep reading `displayLabel` to align the item's buttons with its control, and don't recompute it from the item's schema.

#### Verify

Each array item's buttons line up with its control, beside a label above it where there is one.

### ArrayField no longer passes an errorSchema when items move

- packages: `@rjsf/core`
- uses: `custom-fields`
- schema: `arrays`
- affects: `code`, `data`
- related: [onchange-error-schema-is-the-field-own-errors](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/onchange-error-schema-is-the-field-own-errors.md), [custom-array-schema-field-raw-errors-are-the-item-errors](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-array-schema-field-raw-errors-are-the-item-errors.md), [custom-field-passes-form-data-to-array-object-field](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-field-passes-form-data-to-array-object-field.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/array-field-no-longer-passes-error-schema-on-item-moves.md

`ArrayField` used to pass a remapped `errorSchema` to `onChange` when it added, copied, removed or reordered items; the form now moves item errors itself. Pass changes on in the same call, and raise at the array path from a field of your own.

#### Detect

- In a custom field or template wrapping `ArrayField`: its `onChange` passed on later, from a debounce or after an `await`, or the third argument of that `onChange` read.
- In a custom field: `ArrayField` handed a sorted or filtered copy of the array.
- In your code: an array field written from scratch that adds, removes or reorders items.
- On the rendered page: item errors stay at the old index after an item moves.

#### Change

The form moves the errors it holds for the items itself when `ArrayField` adds, copies, removes or reorders them.

- A wrapper that passes `ArrayField`'s `onChange` on in the same call is unaffected. One that passes it on later sends a change the form no longer knows the move of, so the errors don't move with the items. One that listened for the remapped `errorSchema` no longer receives it. One that adds an error of its own raises at the array's path, and so replaces the errors the items' fields raised themselves.
- Handing `ArrayField` a sorted or filtered copy isn't supported: it adds, copies, removes and reorders by reading the form's value at its `fieldPath`, so those operations and the errors they move act on the form's indexes. Pass `formData` through unchanged; see [A custom field wrapping ArrayField or ObjectField passes formData through unchanged](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-field-passes-form-data-to-array-object-field.md).
- A custom array field written from scratch can't tell the form where an item went, so its items' errors don't move with them. Without live validation, the validator's errors of the items whose values changed are cleared. Validating again, with `liveValidate` or `validateForm()`, puts the validator's errors in place but not the errors the items' fields raised, which stay at the old indexes, and one left at a removed item's index keeps the form from submitting. Raise at the array's path with the change:

```diff
 const removeItem = (index: number) => {
   const newItems = items.filter((_, i) => i !== index);
-  onChange(newItems, fieldPath);
+  onChange(newItems, fieldPath, {});
 };
```

Pass `{}` to clear the items' raised errors, or an `errorSchema` holding them where their items went.

#### Verify

- After moving or removing an item, its errors follow it or are gone, and the form submits once the remaining items are valid.

### Array item button handlers take an optional SyntheticEvent on an HTML element

- packages: `@rjsf/utils`
- uses: `typescript`, `custom-templates`
- schema: `any`
- affects: `code`
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/array-item-button-handlers-take-synthetic-event.md

The array add, copy, move and remove handlers used to take `(event?: any)` and now take `(event?: SyntheticEvent<HTMLElement>)`. Pass them straight to a button's `onClick` or call them with no argument, and type a replacement handler the same way.

#### Detect

- In your code: a custom array template that calls or replaces `onAddClick` (`ArrayFieldTemplateProps`), or `onAddItem`, `onCopyItem`, `onMoveUpItem`, `onMoveDownItem` or `onRemoveItem` (`ArrayFieldItemButtonsTemplateProps`, held by `ArrayFieldItemTemplateProps.buttonsProps`).
- The type checker reports `Type '…' is not assignable to type '…'.` (TS2322) where your handler takes a narrower event such as `MouseEvent<HTMLButtonElement>`, or where you pass one an SVG element's event.
- In your code: one of these handlers called after an `await`.

#### Change

Pass these handlers straight to a button's `onClick`, or call them with no argument. A handler you write for one of these props has to accept any React event on an HTML element, and `undefined`:

```diff
-const onAddClick = (event: MouseEvent<HTMLButtonElement>) => { … };
+const onAddClick = (event?: SyntheticEvent<HTMLElement>) => { … };
```

An SVG element's event, such as the `MouseEvent<SVGSVGElement>` of an icon's own `onClick`, doesn't fit. Handle the click on the button around the icon instead.

#### Verify

- The type checker accepts your handlers.
- The `currentTarget` type says it is never `null`, but React clears it once dispatch ends. A handler that reads it after an `await` gets `null`, so read it first: `const target = event?.currentTarget; await confirm(); target?.blur();`.
- `onAddItem`, `onCopyItem`, `onMoveUpItem`, `onMoveDownItem` and `onRemoveItem` act on the index the item rendered with. If an item was added, moved or removed during an `await`, a call after it acts on the row now at that index.
- The handlers read whether the button can act, such as the form's `disabled`, from the render that handed them out. A call after an `await` still acts if the form was disabled or made read-only meanwhile, so call the handler before awaiting, or check the lock again before calling it.

### totalItems is removed from the array item templates

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `custom-templates`, `typescript`
- schema: `arrays`
- affects: `code`
- codemod: `flag`
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/array-item-templates-lose-total-items.md

`ArrayFieldItemTemplate` and `ArrayFieldItemButtonsTemplate` used to get the number of items as `totalItems`, and no longer do. Tell the last item by `buttonsProps.hasMoveDown`, or pass the count from a custom `ArrayFieldTemplate`.

#### Detect

- Your custom `ArrayFieldItemTemplate` or `ArrayFieldItemButtonsTemplate` reads `totalItems` from its props.
- The type checker reports `TS2339: Property 'totalItems' does not exist on type …` on a typed template, since neither `ArrayFieldItemTemplateProps` nor `ArrayFieldItemButtonsTemplateProps` declares it.
- Without types, `totalItems` is `undefined`, so a check such as `index === totalItems - 1` is never true.

#### Change

Both templates were handed the number of items in the array, so every item's template rendered again whenever an item was added or removed. They no longer get the prop.

A template that used it to tell the last item can read `buttonsProps.hasMoveDown` instead, which is `false` for the last item of an array whose items can be reordered, and for every fixed item of a tuple:

```diff
 function MyArrayFieldItemTemplate(props: ArrayFieldItemTemplateProps) {
-  const { children, index, totalItems } = props;
-  const isLast = index === totalItems - 1;
+  const { children, buttonsProps } = props;
+  const isLast = !buttonsProps.hasMoveDown;
```

Where the items can't be reordered (`ui:options` `orderable: false`), the array is a tuple, or the template needs the count itself, render the count from a custom `ArrayFieldTemplate`, whose `items` prop holds one element per item, for example through a React context the item template reads.

#### Verify

- No custom item template reads `totalItems`, and the type checker reports no error for it.
- The template marks the last item as before, after items are added, removed and moved.

### Array item handlers do nothing where the matching button can't act

- packages: `@rjsf/core`
- uses: `custom-templates`
- schema: `arrays`
- affects: `code`, `experience`
- related: [array-drag-and-drop-keeps-orderable-on](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/array-drag-and-drop-keeps-orderable-on.md), [disabled-array-item-disables-its-buttons](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/disabled-array-item-disables-its-buttons.md), [tuple-copy-shows-from-last-fixed-item](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/tuple-copy-shows-from-last-fixed-item.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/array-templates-disable-buttons-that-cannot-act.md

Array item handlers such as `onAddItem` and `onRemoveItem` used to act whatever a template drew, and now do nothing where the button can't act. A template with its own buttons gates them on `hasMoveUp` and the like and disables them on `disabled || readonly`.

#### Detect

- Your custom `ArrayFieldTemplate` renders its own add button, or your custom `ArrayFieldItemButtonsTemplate` renders its own buttons.
- Your code calls `onAddClick`, `onAddItem`, `onCopyItem`, `onRemoveItem`, `onMoveUpItem` or `onMoveDownItem` directly.
- On the rendered page: a button that stays on screen and does nothing when pressed.

#### Change

These handlers now do nothing where the button can't act, whatever the template draws ([#5677](https://github.com/rjsf-team/react-jsonschema-form/pull/5677)). That covers:

- the first item up and the last item down;
- moving or removing a fixed tuple item, and adding after or copying one that isn't the last;
- adding to an optional array without data, whose data its `optionalDataControl` starts;
- a disabled or read-only array or item (an item's own lock leaves `onAddItem`, as it leaves the add button);
- an option or limit that takes the button away, such as `ui:orderable: false`, `ui:removable: false`, `ui:copyable` left off or `maxItems`.

`maxItems` and the last item are checked against the items at the call, so a template can call `onRemoveItem()` and then `onAddItem()` in one handler at the limit, or `onAddItem()` and then `onMoveDownItem()` on the last item, and a second `onAddItem()` past the limit does nothing.

`buttonsProps.canAdd` tells whether `onAddItem` acts: it is false on a disabled or read-only array, and after a tuple's fixed item that isn't the last, even where the array's add button shows. The array's own `canAdd` still tells only that the array is addable and has room, since the add button shows, disabled, on a disabled or read-only array.

An `ArrayFieldTemplate` that renders its own add button disables it on `disabled || readonly`, as the built-in ones do:

```diff
-{canAdd && <button type='button' onClick={onAddClick}>Add</button>}
+{canAdd && (
+  <button type='button' onClick={onAddClick} disabled={disabled || readonly}>
+    Add
+  </button>
+)}
```

An `ArrayFieldItemButtonsTemplate` that renders its own buttons shows each only under its `hasMoveUp`, `hasMoveDown`, `hasCopy` or `hasRemove`, and disables it on `disabled || readonly`. Otherwise a button that can't act stays on screen and does nothing, where Remove on a disabled or read-only array used to remove the item.

#### Verify

- Your templates show no button that does nothing.
- A refused call still prevents the event's default, so a button that isn't `type='button'` doesn't submit the form.

### A rejected onSubmit promise is reported from the form's copy of it

- packages: `@rjsf/core`
- uses: `form-props`
- schema: `any`
- affects: `code`
- related: [async-on-submit-ignores-submits-until-settled](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/async-on-submit-ignores-submits-until-settled.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/async-on-submit-rejection-from-form-copy.md

A rejection from the promise `onSubmit` returns is now reported from the form's copy of it, so a handler that caught its own returned promise gets an unhandled rejection. Catch inside `onSubmit` and return a promise that resolves.

#### Detect

- Your `onSubmit` attaches a handler to the promise it returns, such as `const saving = save(data); saving.catch(log); return saving;`.
- The console shows an unhandled rejection after a failed submit.

#### Change

An `async` `onSubmit` that throws is still reported as one unhandled rejection, from the form's copy of the promise rather than from the promise itself. Only a handler that handled the promise it returned now gets an unhandled rejection it didn't before. Catch inside `onSubmit` and return a promise that resolves:

```diff
 onSubmit={(data) => {
-  const saving = save(data);
-  saving.catch(log);
-  return saving;
+  return save(data).catch(log);
 }}
```

#### Verify

- A failed save logs through your handler with no unhandled rejection.

### A typed handler no longer fits a bare FormProps

- packages: `@rjsf/core`
- uses: `typescript`
- schema: `any`
- affects: `code`
- related: [form-data-type-defaults-to-unknown](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/form-data-type-defaults-to-unknown.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/bare-formprops-rejects-typed-handlers.md

A bare `FormProps` now means `FormProps<unknown>`, so handlers or validators typed for your data no longer fit it. Type the props object or wrapper component as `FormProps<MyData>`.

#### Detect

- In your code: a props object or a wrapper component typed as bare `FormProps` that takes typed handlers, such as `customValidate: (formData: MyData | undefined, …)` or `onSubmit: (e: IChangeEvent<MyData>) => …`.
- The type checker reports `Type '…' is not assignable to type '…'.` (TS2322) on that handler.

#### Change

Values annotated without a type argument still fit a typed form, but the reverse does not hold: `FormProps` means `FormProps<unknown>`, and a handler typed for `MyData` doesn't fit it. Give `FormProps` your data type:

```diff
-function MyForm(props: FormProps) {
+function MyForm(props: FormProps<MyData>) {
   return <Form {...props} />;
 }
```

#### Verify

- The type checker accepts the typed handlers on the props object or wrapper.
- Nothing changes at runtime.

### A bare UiSchema no longer fits a form whose data has a narrow index signature

- packages: `@rjsf/utils`
- uses: `typescript`, `ui-schema`
- schema: `any`
- affects: `code`
- related: [ui-schema-entries-are-unknown](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ui-schema-entries-are-unknown.md), [form-data-type-defaults-to-unknown](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/form-data-type-defaults-to-unknown.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/bare-ui-schema-rejects-record-data.md

A bare `UiSchema` or `UiSchema<GenericObjectType>` no longer fits a form whose data, or array element, has a string index signature narrower than `unknown`, such as `Record<string, string>`. Annotate the uiSchema with the data it describes.

#### Detect

- In your code: a bare `UiSchema` or a `UiSchema<GenericObjectType>` passed as the `uiSchema` of a `Form` whose `formData` is a `Record<string, string>`, a `Record<string, string>[]` or similar.
- In your code: a `UiSchema<{ meta: any }>` used where a `UiSchema<{ meta: string }>`, or any other type for `meta`, is expected.
- The type checker reports `Type '…' is not assignable to type '…'.` (TS2322) on that `uiSchema`.

#### Change

Each key of that index signature holds a `UiSchema` for its value, which the `unknown` entries of an untyped `UiSchema` don't fit; see [Entries read from an untyped UiSchema are unknown](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ui-schema-entries-are-unknown.md). A `Record<string, unknown>` target is fine, since its entries are as open as the untyped one's. Annotate the uiSchema with the data it describes:

```diff
-const uiSchema: UiSchema = { notes: { 'ui:widget': 'textarea' } };
+const uiSchema: UiSchema<Record<string, string>> = { notes: { 'ui:widget': 'textarea' } };
```

#### Verify

- The type checker accepts the `uiSchema` on the form.
- Nothing changes at runtime.

### BaseInputTemplate puts multiple only on a file input

- packages: `@rjsf/core`, `@rjsf/bootstrap3`, `@rjsf/daisyui`, `@rjsf/react-bootstrap`, `@rjsf/shadcn`
- uses: `custom-widgets`
- schema: `any`
- affects: `code`, `experience`
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/base-input-template-multiple-only-on-file-input.md

Every theme's `BaseInputTemplate` now puts `multiple` on a `file` input only, so an `email` input no longer takes several addresses. Render the `<input>` yourself in a widget that needs `multiple`.

#### Detect

- Your custom widget renders the registry's `BaseInputTemplate` with `multiple`, such as an `email` input that takes a comma-separated list of addresses.
- On the rendered page, that input rejects a comma-separated list, and the `<input>` has no `multiple` attribute.

#### Change

`ArrayField` passes `multiple` to the widget of every multi-select, whatever widget `ui:widget` names, and a `BaseInputTemplate` can't tell that `multiple` from one a widget passes on purpose. So every theme's `BaseInputTemplate` now puts `multiple` on a `file` input only. Before, `core` and `daisyui` put it on any input, and `react-bootstrap` and `shadcn` put a `multiple` in `extraProps` on any input.

A widget that wants an `email` input to take several addresses renders the `<input>` itself. It then carries what the template did for it: the `name`, the `disabled`, `readonly` and `required` state, `ui:emptyValue` for a cleared input, the `onBlur` and `onFocus` that drive blur validation, and the ARIA attributes of `getControlAttributes()`:

```diff
-return <BaseInputTemplate {...props} type='email' multiple />;
+const { id, htmlName, value, disabled, readonly, required, autofocus, options, onChange, onBlur, onFocus } = props;
+return (
+  <input
+    id={id}
+    name={htmlName || id}
+    type='email'
+    multiple
+    value={toInputValue(value)}
+    disabled={disabled}
+    readOnly={readonly}
+    required={required}
+    autoFocus={autofocus}
+    onChange={(e) => onChange(e.target.value === '' ? options.emptyValue : e.target.value)}
+    onBlur={(e) => onBlur(id, e.target.value)}
+    onFocus={(e) => onFocus(id, e.target.value)}
+    {...getControlAttributes(props)}
+  />
+);
```

This leaves out the theme's styling, the examples list and the clear button. A widget that needs them renders them too.

#### Verify

- The input accepts a comma-separated list of addresses.
- Clearing the input stores `ui:emptyValue`, and leaving it runs blur validation.
- The input keeps its `name`, its disabled, read-only and required state, and its ARIA attributes.

### BaseInputTemplateProps rejects input attributes it does not declare

- packages: `@rjsf/core`, `@rjsf/utils`, `@rjsf/daisyui`, `@rjsf/mui`, `@rjsf/react-bootstrap`, `@rjsf/shadcn`
- uses: `typescript`, `custom-widgets`
- schema: `any`
- affects: `code`
- related: [field-and-widget-props-reject-undeclared-props](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/field-and-widget-props-reject-undeclared-props.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/base-input-template-props-reject-extra-attributes.md

`BaseInputTemplateProps` used to accept any attribute and now declares only `type`, `pattern` and `accept`. To pass others, annotate the registry's `BaseInputTemplate` with your theme's props type, such as `MuiBaseInputTemplateProps`.

#### Detect

- In your code: a widget that renders `registry.templates.BaseInputTemplate` with an attribute such as `maxLength`, `min` or `autoComplete`, or with a theme prop such as mui's `multiline` or an `extraProps`.
- The type checker reports TS2322 (`… is not assignable to type …`) on that JSX, naming the extra attribute.

#### Change

`BaseInputTemplateProps` declares the `type`, `pattern` and `accept` the widgets set on the input, so passing it another input attribute, such as `maxLength`, `min` or `autoComplete`, is a type error. A widget that passes a theme's own props to the registry's `BaseInputTemplate` reads it typed with them:

- `@rjsf/core`'s `CoreBaseInputTemplateProps` takes the `<input>` attributes. Use it for `@rjsf/daisyui` too, which renders core's template.
- `@rjsf/mui`'s `MuiBaseInputTemplateProps` takes the `TextField` props.
- `@rjsf/react-bootstrap`'s `BootstrapBaseInputTemplateProps` and `@rjsf/shadcn`'s `ShadcnBaseInputTemplateProps` take an `extraProps`, which also takes `data-*` attributes.

```diff
-const { BaseInputTemplate } = registry.templates;
+const BaseInputTemplate: SlotComponent<MuiBaseInputTemplateProps> = registry.templates.BaseInputTemplate;
 return <BaseInputTemplate {...props} multiline rows={3} />;
```

#### Verify

- The type checker accepts the JSX that renders `BaseInputTemplate` with your attributes.
- The annotation trusts the registered template rather than checking it: a `BaseInputTemplate` an app registers that ignores `multiline` still compiles, and renders a single-line input. Check the input renders with your attributes in the theme you use.

### An error thrown in onChange, onBlur or onFocus no longer reaches an error boundary

- packages: `@rjsf/core`
- uses: `form-props`
- schema: `any`
- affects: `code`
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/callback-errors-no-longer-reach-error-boundary.md

An error thrown by your `onChange`, `onBlur` or `onFocus` used to unmount the form and reach an error boundary, and now it does neither. Catch the error inside the callback if you need to act on it.

#### Detect

- An `onChange`, `onBlur` or `onFocus` passed to `Form` in your code that can throw.
- A React error boundary around `Form` in your code that you rely on to catch those errors.
- The rendered page: the form stays mounted after the callback throws, and the browser console reports an uncaught error.

#### Change

The form no longer unmounts when one of these callbacks throws, and the error doesn't reach an error boundary. An error thrown during a `FormRef` call, such as `setFieldValue()`, comes out of that call. An error caused by the user editing a field is reported as an uncaught error. Catch the error inside the callback:

```diff
 const onChange = (event) => {
-  save(event.formData);
+  try {
+    save(event.formData);
+  } catch (error) {
+    setSaveError(error);
+  }
 };
```

#### Verify

- An error from the callback is handled by your `catch` and no uncaught error shows in the console.
- A `try`/`catch` around a `FormRef` call catches an error its callback threw.

### Received form data and retrieved schemas are shared and must not be mutated

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `form-props`, `utils-api`
- schema: `any`
- affects: `code`, `data`
- related: [form-data-is-frozen-in-development](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/form-data-is-frozen-in-development.md), [root-schema-changed-in-place-is-not-reread](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/root-schema-changed-in-place-is-not-reread.md), [change-event-members-are-readonly](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/change-event-members-are-readonly.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/callback-form-data-and-retrieved-schemas-are-shared.md

The `formData` a `Form` callback hands you now shares unchanged subtrees with earlier values, and `retrieveSchema()` may return the same schema instance across calls. Copy before changing either.

#### Detect

- In your code: a schema returned by `retrieveSchema()` or `schemaUtils.retrieveSchema()` that you change in place, such as by assigning to its `properties`.
- In your `onChange`, `onBlur` or `onSubmit` handlers: in-place writes into the received `formData`.

#### Change

The `formData` you receive from `onChange`, `onBlur`, `onSubmit` and the other callbacks shares unchanged subtrees with the previous value, the `formData` you passed included, so mutating it in place corrupts your own state. Treat it as immutable; [Form data is deep-frozen in development](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/form-data-is-frozen-in-development.md) covers what to change.

Schemas returned by `retrieveSchema()` are shared the same way: it may return the same instance across calls. Copy one before changing it:

```diff
 const retrieved = schemaUtils.retrieveSchema(schema, formData);
-retrieved.title = 'Address';
+const titled = { ...retrieved, title: 'Address' };
```

The root schema is treated as immutable too; see [A root schema changed in place is not read again](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/root-schema-changed-in-place-is-not-reread.md).

#### Verify

- A schema you change is a copy, and later `retrieveSchema()` calls return the unchanged schema.

### An IChangeEvent or FormRef you build yourself needs the form status members

- packages: `@rjsf/core`
- uses: `typescript`, `form-ref`
- schema: `any`
- affects: `code`
- related: [change-event-members-are-readonly](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/change-event-members-are-readonly.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/change-event-and-form-ref-need-status-members.md

`IChangeEvent` has five new required members (`dirty`, `dirtyFields`, `touched`, `touchedFields`, `submitCount`) and `FormRef` a required `getStatus()`. Add them to any event or ref stand-in you build by hand.

#### Detect

- In your code or tests: an object typed `IChangeEvent` that you build yourself, such as in a wrapper component that calls an `onChange` prop or in a test fixture.
- In your tests: a stand-in for a `FormRef`, such as a test double for the ref handle.
- In the type checker: `TS2739: Type '…' is missing the following properties from type 'IChangeEvent<…>': dirty, dirtyFields, touched, touchedFields, submitCount`, or `TS2741: Property 'getStatus' is missing in type '…' but required in type 'FormRef<…>'.`

#### Change

The event now carries the form's status (see [Unsaved changes](https://rjsf-team.github.io/react-jsonschema-form/docs/usage/submitting#unsaved-changes) and [Touched fields](https://rjsf-team.github.io/react-jsonschema-form/docs/usage/submitting#touched-fields)), and `FormRef.getStatus()` returns the same five members. Code that only reads events or calls the handle is unaffected. Add the members to an object you build:

```diff
-const event: IChangeEvent<MyData> = { ...rest };
+const event: IChangeEvent<MyData> = {
+  ...rest,
+  dirty: false,
+  dirtyFields: {},
+  touched: false,
+  touchedFields: {},
+  submitCount: 0,
+};
```

A `FormRef` stand-in needs a `getStatus()` method that returns `{ dirty, dirtyFields, touched, touchedFields, submitCount }`.

#### Verify

- Your fixtures and wrappers compile.
- Code that reads the new members from a hand-built event gets the values you set.

### The change event no longer has an edit member

- packages: `@rjsf/core`
- uses: `form-props`, `typescript`
- schema: `any`
- affects: `code`
- codemod: `flag`
- related: [change-event-members-are-readonly](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/change-event-members-are-readonly.md), [form-data-type-defaults-to-unknown](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/form-data-type-defaults-to-unknown.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/change-event-edit-removed.md

The `edit` member of the event `onChange` and `onSubmit` receive is gone; it only restated whether you had passed data. Check your own `Form` props for that instead.

#### Detect

- In your `onChange` or `onSubmit` handlers: a read of `event.edit`.
- In the type checker: `TS2339: Property 'edit' does not exist on type 'IChangeEvent<...>'.`
- In plain JavaScript: `event.edit` is now `undefined`.

#### Change

`edit` only restated whether you had passed data to the `Form`. Read that from your own props or state:

```diff
-onChange={(event) => { if (event.edit) save(event.formData); }}
+onChange={(event) => { if (formData !== undefined) save(event.formData); }}
```

The other members keep their types, except `formData`, which is now `EventFormData<T>`; see [Form data defaults to unknown](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/form-data-type-defaults-to-unknown.md).

#### Verify

- No code reads `edit` from a change or submit event, and your handlers compile.

### IChangeEvent.formData and getFormData() include undefined for a scalar root

- packages: `@rjsf/core`
- uses: `typescript`
- schema: `any`
- affects: `code`
- related: [form-data-type-defaults-to-unknown](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/form-data-type-defaults-to-unknown.md), [change-event-members-are-readonly](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/change-event-members-are-readonly.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/change-event-form-data-undefined-for-scalar-root.md

`IChangeEvent.formData` and `FormRef.getFormData()` are now `EventFormData<T>`, which is `T | undefined` when the root is a string, number or boolean. Let the state you store that data in allow `undefined`.

#### Detect

- In your code: a form whose root schema is a string, number or boolean, whose `onChange` or `onSubmit` stores `formData`, or whose ref's `getFormData()` result is stored, in state typed without `undefined`.
- The type checker reports `Argument of type 'string | undefined' is not assignable to parameter of type 'SetStateAction<string>'.` (TS2345), or a similar TS2322, at that call.

#### Change

`IChangeEvent.formData` and `FormRef.getFormData()` are typed `EventFormData<T>`. That is `T` itself when the data is an object or array, since no change below the root replaces such a root with `undefined`, and `T | undefined` for a scalar, which is `undefined` once its field is cleared.

So `const [data, setData] = useState(initial)` with `onChange={({ formData }) => setData(formData)}` needs no annotation for an object form. For a scalar root the state has to allow `undefined`:

```diff
-const [theme, setTheme] = useState('light');
+const [theme, setTheme] = useState<string | undefined>('light');
 <Form schema={{ type: 'string' }} formData={theme} onChange={({ formData }) => setTheme(formData)} … />
```

A write at the root itself can empty an object root: `setFieldValue('', undefined)`, or a root-level custom field or widget calling `onChange(undefined, ROOT_FIELD_PATH)`. The type doesn't reflect that, and the event reaches `onChange` either way, so allow for `undefined` in the handler's state if your form does either.

#### Verify

- The type checker accepts storing `formData` from a scalar-root form.
- Code that reads the stored value handles `undefined`, and a cleared scalar field renders without error.
- If your form writes `undefined` at an object root, the handler's state allows `undefined` too.

### IChangeEvent and FormState no longer carry fieldPathId

- packages: `@rjsf/core`
- uses: `form-props`
- schema: `any`
- affects: `code`
- codemod: `field-path`
- related: [fieldpathid-prop-is-fieldpath-and-id](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/fieldpathid-prop-is-fieldpath-and-id.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/change-event-has-no-fieldpathid.md

The event your `onChange`, `onSubmit` or `onError` handler gets, and `FormState`, no longer have a `fieldPathId`. Use the `idPrefix` you pass to `Form` as the root id, and read `schemaUtils`, `formData` and `errorSchema` as before.

#### Detect

- In your handlers: `e.fieldPathId`, or `fieldPathId` destructured from an `IChangeEvent` or a `FormState`.
- The type checker reports `TS2339: Property 'fieldPathId' does not exist on type 'IChangeEvent<…>'`. In JavaScript the value is `undefined`.

#### Change

Derive what you used `fieldPathId` for some other way. The root form's DOM id is the `idPrefix` you pass to `Form` (`root` by default), and `e.schemaUtils`, `e.formData` and `e.errorSchema` are unchanged.

```diff
-const onSubmit = (e: IChangeEvent<MyData>) => focus(e.fieldPathId.$id);
+const onSubmit = (e: IChangeEvent<MyData>) => focus(idPrefix);
```

Fields and templates lost the prop too. See [Fields and templates receive fieldPath and id instead of a fieldPathId object](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/fieldpathid-prop-is-fieldpath-and-id.md).

#### Verify

- The type checker reports no `fieldPathId` error on the event or state.
- The handler gets the root id it expects.

### Change event members are read-only

- packages: `@rjsf/core`
- uses: `typescript`, `form-props`
- schema: `any`
- affects: `code`
- related: [change-event-edit-removed](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/change-event-edit-removed.md), [form-data-is-frozen-in-development](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/form-data-is-frozen-in-development.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/change-event-members-are-readonly.md

Every member of the `IChangeEvent` that `onChange` and `onSubmit` receive is now `readonly`, so assigning into the event fails to compile. Copy what you need out of the event into your own state instead.

#### Detect

- In your `onChange` or `onSubmit` handlers: an assignment to a member of the event, such as `event.formData = normalize(event.formData)`.
- In the type checker: `TS2540: Cannot assign to 'formData' because it is a read-only property.`

#### Change

`IChangeEvent` is now declared on its own instead of as a `Pick` of the `Form`'s internal state, and every member is `readonly`. Readonly modifiers don't affect assignability, so a handler that reads the event or passes it on compiles as before. Only code that assigns into the event breaks:

```diff
-onChange={(event) => { event.formData = normalize(event.formData); setData(event.formData); }}
+onChange={(event) => setData(normalize(event.formData))}
```

The modifier is shallow. It stops `event.formData = ...` and leaves a write inside `formData` compiling, so treat the whole event as immutable. Received form data must not be mutated at any depth; see [Form data is deep-frozen in development](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/form-data-is-frozen-in-development.md).

#### Verify

- Your handlers compile and copy data out of the event before changing it.
- Nothing writes inside `event.formData` or any other member of the event.

### Upgrading from 6.11.1, changes and submits are validated as in 6.11.0

- packages: `@rjsf/core`
- uses: `form-props`, `form-ref`
- schema: `any`
- affects: `code`, `data`
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/changes-validated-as-before-6-11-1.md

6.11.1 changed how Form applies and validates a change, and v7 reverts part of it. If you upgrade from 6.11.1, recheck throws from validation callbacks, changes made as props change, and widget errors under `noValidate`.

#### Detect

These apply only if you upgrade from 6.11.1 ([#5631](https://github.com/rjsf-team/react-jsonschema-form/pull/5631)). Look in your code for:

- A `customValidate` or `transformErrors` that can throw while you call `setFieldValue()`.
- A `focusOnFirstError` function that can throw, together with an `onError`.
- A change applied in the same event in which the parent sets new `schema`, `liveValidate` or `extraErrors`.
- A widget that calls `onChange` with an `errorSchema` while `noValidate` is set.

#### Change

- A throw from `customValidate` or `transformErrors` during `setFieldValue()` comes out of `setFieldValue()` again, instead of from a timeout. Wrap the call in `try`/`catch` to handle it.
- A throw from `focusOnFirstError` on submit comes out of the submit handler before `onError` is called, so `onError` isn't called for that submit. Catch the error inside `focusOnFirstError` if you need `onError`.
- A change made in the same event as the parent setting `schema`, `liveValidate` or `extraErrors` is applied and validated with the props from before that event. To apply it with the new props, make the change after they have rendered, such as from an effect.
- `noValidate` no longer hides a custom error a widget raised; it shows at once. To keep it hidden while validation is off, pass your `noValidate` flag to the widget, for example through `formContext`, and call `onChange` without an `errorSchema` while it's set.

```diff
-formRef.current.setFieldValue('name', value);
+try {
+  formRef.current.setFieldValue('name', value);
+} catch (error) {
+  report(error);
+}
```

#### Verify

- A `try`/`catch` around `setFieldValue()` catches validation throws.
- `onError` runs on a failed submit, with any `focusOnFirstError` error caught inside it.
- A change made after new props render is validated with those props.
- Widget errors stay hidden while your `noValidate` flag is set.

### A complete template set requires ArrayFieldItemCollapseTemplate

- packages: `@rjsf/utils`
- uses: `typescript`, `custom-templates`, `custom-theme`
- schema: `any`
- affects: `code`
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/complete-template-sets-require-array-item-collapse-template.md

A complete template set now needs `ArrayFieldItemCollapseTemplate`. Add the component from `@rjsf/core` to a set you build by hand.

#### Detect

Look for a hand-built `TemplatesType` or `Registry.templates`. For a set named `AppTemplates`, TypeScript reports `Property 'ArrayFieldItemCollapseTemplate' is missing in type 'AppTemplates' but required in type 'DeclaredTemplatesType<unknown, StrictRJSFSchema, object>'.` (TS2322).

#### Change

Add the default template from `@rjsf/core` to your set:

```diff
+import { ArrayFieldItemCollapseTemplate } from '@rjsf/core';
 import type { TemplatesType } from '@rjsf/utils';

-const templates: TemplatesType = appTemplates;
+const templates: TemplatesType = { ...appTemplates, ArrayFieldItemCollapseTemplate };
```

If you pass partial overrides to the `templates` prop of `Form`, core already supplies this template.

#### Verify

Your complete template set compiles with the new member.

### schema, uiSchema and registry props are read-only

- packages: `@rjsf/utils`
- uses: `typescript`, `custom-fields`, `custom-widgets`, `custom-templates`
- schema: `any`
- affects: `code`
- related: [registry-members-are-read-only](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/registry-members-are-read-only.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/component-props-are-read-only.md

`schema`, `uiSchema` and `registry` are now `readonly` on every field, widget and template props type and on `SubmitButtonProps`. Spread a copy into a local variable instead of assigning to the prop.

#### Detect

- `props.schema =`, `props.uiSchema =` or `props.registry =` in a custom field, widget, template or submit button.
- Type checker: `Cannot assign to 'schema' because it is a read-only property.` (or the same for `uiSchema` / `registry`).

#### Change

The props now carry `readonly` on `RJSFBaseProps`, which every field, widget and template props type extends, and on `SubmitButtonProps`. The form builds these values and passes them down. Writing into them never reached the form.

Spread a copy and use that instead:

```diff
-props.schema = { ...props.schema, title: 'Custom' };
+const schema = { ...props.schema, title: 'Custom' };
```

The props are read-only, not deeply immutable. The objects behind them are shared with the form, so mutating `props.schema.title` in place is still a bug even though it compiles. The registry's own members changed too, see [Registry members are read-only](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/registry-members-are-read-only.md).

#### Verify

- The type checker no longer reports a read-only assignment on these props.
- No custom component mutates a nested value such as `props.schema.title` in place.

### A custom AnyOfField or OneOfField reads the selection through useOptionSelection

- packages: `@rjsf/core`
- uses: `custom-fields`
- schema: `any-of-one-of`
- affects: `code`
- codemod: `flag`
- related: [selected-option-stays-while-you-type](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/selected-option-stays-while-you-type.md), [anyof-oneof-field-options-are-already-retrieved](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/anyof-oneof-field-options-are-already-retrieved.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-anyof-oneof-field-uses-option-selection.md

The selected option now lives in the form, and `SchemaField` stubs an object's extra keys with it. A custom `AnyOfField` or `OneOfField` that kept the index in its own state reads and writes it with `useOptionSelection()` instead.

#### Detect

- In your code: a component passed as `AnyOfField` or `OneOfField` in `fields=` that holds the selected option index in `useState`, a class `state` or a ref.
- On the rendered page: such a field shows one option while the extra keys of the object beside it render for another.

#### Change

`AnyOfField` and `OneOfField` read and write the selection with `useOptionSelection()`, which `@rjsf/core` exports, and `SchemaField` reads it to stub an object's extra keys with the selected option. A custom replacement that keeps the selection in its own state shows one option while the object beside it is stubbed for another. Read and write it through the hook; the `options` prop stays:

```tsx skip-check
import { useOptionSelection } from '@rjsf/core';

const { selectedOption, selectOption } = useOptionSelection(registry, fieldPath, options, formData, discriminator);
// on a pick: selectOption(index), then onChange(dataForTheNewOption, fieldPath)
```

The `options` it receives are already retrieved; see [AnyOfField and OneOfField expect their options already retrieved](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/anyof-oneof-field-options-are-already-retrieved.md).

#### Verify

- Your field shows the option the user picked after it unmounts and mounts again, as the built-in field does (see [An anyOf or oneOf field keeps the option the user selected](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/selected-option-stays-while-you-type.md)).
- The object's extra keys render for the option your field shows.

### A custom ArraySchemaField gets each item own errors as rawErrors

- packages: `@rjsf/core`
- uses: `custom-fields`
- schema: `arrays`
- affects: `code`, `experience`
- codemod: `flag`
- related: [array-field-no-longer-passes-error-schema-on-item-moves](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/array-field-no-longer-passes-error-schema-on-item-moves.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-array-schema-field-raw-errors-are-the-item-errors.md

`ArrayField` used to hand each item's field the array's errors as `rawErrors`; it now hands the item's own. Draw the array's errors in `ArrayFieldTemplate`, and don't draw `rawErrors` beside a `SchemaField` that already draws them.

#### Detect

- In your `fields`: a custom `ArraySchemaField` that reads the deprecated `rawErrors`.
- On the rendered page: array-level errors no longer show next to each item, or an item's errors show twice.

Nothing warns about the change.

#### Change

`ArrayField` hands the field it renders for each item, a custom `ArraySchemaField` or `SchemaField`, the item's own errors as `rawErrors`, where it used to hand every item the array's errors.

- One that drew `rawErrors` next to each item as the array's errors now draws that item's own there. Draw the array's errors in the `ArrayFieldTemplate`, which is handed them.
- One that drew `rawErrors` and also hands its `errorSchema` to a `SchemaField`, which draws the `__errors` it holds, now draws the item's errors twice. Draw only one of them:

```diff
 const CustomArraySchemaField = (props: FieldProps) => {
-  const { rawErrors, registry } = props;
-  const { SchemaField } = registry.fields;
-  return (
-    <>
-      <SchemaField {...props} />
-      {rawErrors?.map((error) => <p key={error}>{error}</p>)}
-    </>
-  );
+  const { SchemaField } = props.registry.fields;
+  return <SchemaField {...props} />;
 };
```

#### Verify

- Each item shows its own errors once, and the array's errors show where your `ArrayFieldTemplate` draws them.

### A BaseInputTemplate of your own must pass inputMode and pattern to the input

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `custom-templates`, `custom-theme`
- schema: `numbers`
- affects: `code`, `experience`
- codemod: `flag`
- related: [number-fields-render-text-input](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/number-fields-render-text-input.md), [number-input-title-tooltip-and-name](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/number-input-title-tooltip-and-name.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-base-input-template-forwards-input-mode-and-pattern.md

`InputPropsType` gained `inputMode` and `pattern`, which turn a numeric field into a text input with a numeric keyboard. A `BaseInputTemplate` that hands its input props to a component that drops unknown props must pass them explicitly.

#### Detect

- In your code: a `BaseInputTemplate` of your own that hands the result of `getBaseInputProps()` or `getInputProps()` to a component, such as a design-system input, that doesn't forward unknown props to the native `<input>`.
- On the rendered page: a `number`/`integer` field renders as a plain text input with no `inputmode` or `pattern`, and no numeric keyboard on mobile.

#### Change

`InputPropsType` has new optional `inputMode` and `pattern` members. A template that spreads the input props onto an `<input>` passes them on already. One that hands them to a component pulls them out and passes them where that component reaches the native input, as `@rjsf/mui` does through `slotProps.htmlInput`:

```diff
-const { step, min, max } = getBaseInputProps(props);
-<DesignInput step={step} min={min} max={max} />
+const { step, min, max, inputMode, pattern } = getBaseInputProps(props);
+<DesignInput step={step} min={min} max={max} inputProps={{ inputMode, pattern }} />
```

`DesignInput` and its `inputProps` stand in for your component's own way of reaching the native input.

#### Verify

- A numeric field in your template renders an `<input>` with `inputmode` and `pattern`, and a non-numeric value is refused on submit.

### A custom field draws its own label and description, and the plan wins over hideLabel

- packages: `@rjsf/core`
- uses: `custom-fields`
- schema: `any`
- affects: `code`, `appearance`
- codemod: `ui-schema`
- related: [display-label-raw-errors-hide-label-deprecated](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/display-label-raw-errors-hide-label-deprecated.md), [widget-reads-the-presentation-plan](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/widget-reads-the-presentation-plan.md), [mantine-field-error-template-shows-unshown-errors](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/mantine-field-error-template-shows-unshown-errors.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-field-draws-own-label-and-description.md

A field chosen by `ui:field` or a `$id` now draws its own label and description, and a widget it renders with its plan draws none of them. Declare what the template draws under its key in `presentation`, or `WIDGET_FIELD_PRESENTATION`.

#### Detect

- A custom field chosen by a schema `$id` matching a key of your `fields=`: it used to get the template's label.
- A custom field in your code that renders a widget such as `CheckboxWidget` with `{...props}` and relied on that widget to draw the label, description or errors.
- A custom field that renders a widget or template with `{...props}`, so its `presentation` goes along, and also sets `hideLabel`, `displayLabel` or `rawErrors` on it.
- A custom field that spreads its props into a built-in field such as `StringField`, or renders `SchemaField` under its own `id`, as a wrapper adding markup around the field does.
- On the rendered page, a custom field's label or description is missing or shows twice, or a label you hid with `hideLabel` shows again.

#### Change

Each field is now handed a `presentation` plan; see [displayLabel, rawErrors, hideLabel and getDisplayLabel are deprecated for the field plan](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/display-label-raw-errors-hide-label-deprecated.md). With a plan, the plan wins: `@rjsf/core`'s and every theme's templates and widgets ignore a `hideLabel`, `displayLabel` or `rawErrors` handed alongside one. A custom field that renders a widget with its plan and `hideLabel` to hide the widget's label hands it a plan whose label isn't the widget's instead.

A field given as `ui:field` or a `$id` draws its own label and description, as one given as `ui:field` already did; one chosen by a `$id` used to get the template's label. Declare the parts the template should draw for it under its registry key in the [`presentation`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/form-props#presentation) prop:

```tsx skip-check
<Form presentation={{ fields: { MyField: { label: 'template', description: 'template' } } }} />
```

Declare it per key. A template `label` declared through `fieldDefault` would also reach objects and arrays, which have no control for the template's label to name, so they would draw no heading.

A widget the field renders with its props, plan included, draws none of the label, description and errors the field draws itself ([#5591](https://github.com/rjsf-team/react-jsonschema-form/issues/5591)). A field that left its label, description or errors to a widget such as `CheckboxWidget` declares `WIDGET_FIELD_PRESENTATION` under its key, or draws them itself:

```tsx skip-check
import { WIDGET_FIELD_PRESENTATION } from '@rjsf/utils';

<Form fields={{ MyField }} presentation={{ fields: { MyField: WIDGET_FIELD_PRESENTATION } }} />;
```

A custom field is handed its own plan as `presentation`, so one that spreads its props into a field it renders itself, such as `StringField`, leaves `presentation` out of them. Otherwise that field takes the custom field's label and ids for its own:

```diff
- <StringField {...props} />
+ const { presentation, ...rest } = props;
+ <StringField {...rest} />
```

One that renders `SchemaField` under its own `id` leaves the label and description it was planned to draw to the field it renders, which draws them, while its template draws the help and errors once.

#### Verify

- Each custom field shows one label and one description, and its errors once, whichever of the field, its widget or the template draws them.
- An object or array still draws its heading.
- Under `@rjsf/mantine`, a field handing a widget `rawErrors` shows its errors once; see [Mantine shows the errors its widgets leave out through FieldErrorTemplate](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/mantine-field-error-template-shows-unshown-errors.md).

### A custom field wrapping ArrayField or ObjectField passes formData through unchanged

- packages: `@rjsf/core`
- uses: `custom-fields`
- schema: `any`
- affects: `code`
- warning: `form-data-not-passed-through`
- codemod: `flag`
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-field-passes-form-data-to-array-object-field.md

`ArrayField` and `ObjectField` now add, remove, rename and reorder by reading the form value at their `fieldPath`, so a transformed `formData` breaks them. Pass `formData` through unchanged, or render a part at its own `fieldPath` or through `SchemaField`.

#### Detect

- A custom field in your code that renders `ArrayField` or `ObjectField` with a sorted, filtered or otherwise copied `formData`.
- A custom field that hands one part of its data under its own `fieldPath`, such as `<ArrayField {...props} formData={props.formData.items} />`.
- In development, the console warns: ``ArrayField … was rendered with other `formData` than the form holds at its `fieldPath`.`` (or `ObjectField`), ending in `[form-data-not-passed-through]`.

#### Change

`ArrayField` and `ObjectField` add, remove, rename and reorder by reading the form's current value at their `fieldPath`, so that several edits in one event build on each other. A custom field that wraps one of them has to pass `formData` through unchanged. If it passes a transformed copy, such as a sorted list, those operations act on positions the form doesn't hold.

The same goes for a field that hands it part of its own data under its own `fieldPath`: the operations read the whole value at that path, so an add can replace it with an array of one new item and a remove does nothing. Render the part at its own `fieldPath`, or render the container for that part through `SchemaField`.

```diff
-<ArrayField {...props} formData={[...props.formData].sort(byName)} />
+<ArrayField {...props} />
```

#### Verify

- The development warning `form-data-not-passed-through` no longer appears. [`setWarningOptions()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#setwarningoptions) can make it throw.
- Adding, removing, renaming and reordering through your custom field change the items it shows.

### A custom field that renders FieldTemplate itself passes hasErrors

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `custom-fields`
- schema: `any`
- affects: `code`, `appearance`
- codemod: `flag`
- related: [custom-templates-take-error-state-from-has-errors](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-templates-take-error-state-from-has-errors.md), [layout-grid-discriminated-cell-renders-a-field-wrapper](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/layout-grid-discriminated-cell-renders-a-field-wrapper.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-field-rendering-field-template-passes-has-errors.md

The built-in templates now take their error state only from a required `hasErrors` prop, with no fallback to `rawErrors`. Pass `hasErrors` from a custom field that renders `FieldTemplate` itself.

#### Detect

- In your custom field: a theme `FieldTemplate` rendered directly, outside `SchemaField`.
- In the type checker: `Property 'hasErrors' is missing in type '{ schema: JSONSchema7; … }' but required in type '{ fieldPath: FieldPath; id: string; … }'.`, under a `TS2769` "No overload matches this call." on the `FieldTemplate` element.
- On the rendered page: such a field shows its messages with no red outline or invalid status, or, in `@rjsf/antd`, has its messages without the form item's error status.
- In your `ui:field` component: an inner `SchemaField` handed `ui:hideError: false` while the outer field hides errors.

#### Change

Pass `hasErrors` alongside the `errors` you hand the template. The built-in templates take their error state only from it, so a field passing `rawErrors` with `hasErrors={false}` keeps its messages but has no invalid styling. In `@rjsf/antd`, `hasErrors` also decides whether the messages are shown; a field passing just `rawErrors` still has them shown through v7, without the error status. v7 doesn't fall back to `rawErrors` as 6.x templates did. From plain JavaScript, a template rendered without `hasErrors` has no error state in any theme, and neither does the `WrapIfAdditionalTemplate` it hands its props to.

```diff
+const hasErrors = !hideError && (errorSchema?.[ERRORS_KEY]?.length ?? 0) > 0;
 <FieldTemplate
   {...templateProps}
   rawErrors={hideError ? undefined : errorSchema?.[ERRORS_KEY]}
+  hasErrors={hasErrors}
+  errorSchema={errorSchema}
 />
```

Pass `rawErrors` on the same terms `SchemaField` does, the full list while errors are shown and `undefined` while hidden, and pass `errorSchema` through unchanged.

A `ui:field` component that renders `SchemaField` for its own data and hands it `ui:hideError: false`, while its own hides the errors, now has those errors drawn by the inner field, styled in error with its control marked `aria-invalid`. In 6.x the inner field drew nothing, since only the outer field had them. To keep them hidden throughout, leave `ui:hideError` alone in the `uiSchema` you hand on, or set it to `true`.

#### Verify

- Your field compiles, and shows its messages with the theme's invalid styling while it has errors to show.
- An inner `SchemaField` shows errors only where you meant it to.

### A custom field that renders SchemaField for its own data gets the default field

- packages: `@rjsf/core`
- uses: `custom-fields`
- schema: `any`
- affects: `code`
- codemod: `flag`
- related: [named-custom-field-applies-once-per-data-path](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/named-custom-field-applies-once-per-data-path.md), [custom-field-fallbackfield-value-field-draws-label](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-field-fallbackfield-value-field-draws-label.md), [custom-field-draws-own-label-and-description](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-field-draws-own-label-and-description.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-field-rendering-schemafield-gets-default-field.md

A `SchemaField` a custom field renders for its own data path now renders the default field for the schema, whatever `ui:field` or `$id` its `uiSchema` names. Render another custom field's component directly instead.

#### Detect

- In your code: a custom field that renders `registry.fields.SchemaField` with its own `fieldPath`, expecting the `uiSchema` it passes, or the schema's `$id`, to select another custom field.
- A custom field that renders a `Form` inside itself.

#### Change

A custom field that renders `registry.fields.SchemaField` for its own data gets the default field for the schema, whatever the `uiSchema` it passes names. That field draws the label, description and help the custom field's plan hands down to it; see [A custom field draws its own label and description, and the plan wins over hideLabel](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-field-draws-own-label-and-description.md). The extra key's input and remove button and the `anyOf`/`oneOf` option selector stay with the field's own `SchemaField`, so each renders once.

To render another custom field for the same data, render that field's component directly:

```diff
-<registry.fields.SchemaField {...props} uiSchema={{ ...uiSchema, 'ui:field': 'OtherField' }} />
+<OtherField {...props} />
```

To render a different custom field for an option, name it on the option alone, rather than beside a field named for the union.

Each `Form` starts with no field named, so a `Form` rendered inside a custom field applies its own root `ui:field` or `$id`.

#### Verify

- The inner field renders the custom field you meant, or the default field where that's what you want.
- The extra key input, remove button and option selector each render once.

### A custom FieldTemplate or WrapIfAdditionalTemplate handles propertyNamesEnum

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `custom-templates`
- schema: `additional-properties`
- affects: `code`
- codemod: `flag`
- related: [property-names-enum-key-renders-as-a-dropdown](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/property-names-enum-key-renders-as-a-dropdown.md), [custom-templates-take-error-state-from-has-errors](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-templates-take-error-state-from-has-errors.md), [field-template-props-requires-key-name](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/field-template-props-requires-key-name.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-field-template-forwards-property-names-enum.md

The allowed key names of a `propertyNames.enum` now reach `WrapIfAdditionalTemplate` as a new `propertyNamesEnum` prop. Forward it from a custom `FieldTemplate` and render it with `AdditionalPropertyKeySelect` in a custom `WrapIfAdditionalTemplate`.

#### Detect

- In your code, a custom `FieldTemplate` that renders `WrapIfAdditionalTemplate` and lists the props it passes one by one instead of spreading them.
- In your code, a custom `WrapIfAdditionalTemplate` that always renders a text input for the key.
- In your schema, a `propertyNames` with an `enum`. On the rendered page, its keys still show a text input where the dropdown should be.

#### Change

`FieldTemplateProps` and `WrapIfAdditionalTemplateProps` have a new optional `propertyNamesEnum` prop.

A custom `FieldTemplate` that lists its props adds `propertyNamesEnum` to the list so the dropdown appears. It also forwards `keyName` so the key it renders is the real one (see [FieldTemplateProps requires keyName](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/field-template-props-requires-key-name.md)). The rest of the props such a template forwards, `hasErrors` among them, are covered in [Custom field, array and object templates take their error state from hasErrors](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-templates-take-error-state-from-has-errors.md).

```diff
 <WrapIfAdditionalTemplate
   {...otherForwardedProps}
+  keyName={keyName}
+  propertyNamesEnum={propertyNamesEnum}
 >
```

A custom `WrapIfAdditionalTemplate` hands the prop to the new `AdditionalPropertyKeySelect` component from `@rjsf/utils`, which renders the theme's own `SelectWidget`:

```tsx skip-check
{propertyNamesEnum ? (
  <AdditionalPropertyKeySelect
    id={additionalKeyId(id)}
    label={keyLabel}
    value={keyName}
    propertyNamesEnum={propertyNamesEnum}
    onKeyRename={onKeyRename}
    disabled={disabled}
    readonly={readonly}
    required={required}
    registry={registry}
  />
) : (
  <input type='text' id={additionalKeyId(id)} onBlur={onKeyRenameBlur} defaultValue={keyName} />
)}
```

#### Verify

- A key under a `propertyNames.enum` renders as a dropdown of the allowed names, and other keys keep the text input.
- A custom `ObjectFieldTemplate` that calls `registry.schemaUtils.canExpand()` hides its add button once every allowed name is taken, with no change of its own.

### Custom keys in ui:globalOptions need the Form's globalUiOptionsKeys and the GlobalUISchemaOptions type

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `custom-widgets`, `custom-templates`, `typescript`
- schema: `any`
- affects: `code`
- codemod: `ui-schema`
- related: [ui-global-options-hold-only-global-options](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ui-global-options-hold-only-global-options.md), [theme-global-options-use-theme-types](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/theme-global-options-use-theme-types.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-global-options-declare-global-ui-options-keys.md

A key of your own in `ui:globalOptions` used to reach every component, and is now dropped from `registry.globalUiOptions` unless declared. Type it through `GlobalUISchemaOptions<UserExtensions>` and name it in the Form's new `globalUiOptionsKeys` prop.

#### Detect

- Your own widgets, fields or templates read a key from `registry.globalUiOptions`, their `options`, or a root uiSchema's `ui:globalOptions` that isn't one of RJSF's twelve global options.
- The type checker reports `Object literal may only specify known properties, and 'density' does not exist in type 'GlobalUISchemaOptions<Record<never, never>>'.` for that key in a typed `ui:globalOptions` literal.
- On the rendered page: a component no longer sees the global value.
- In the console: a warning ending in `[global-ui-options-key-not-read]` for a `globalUiOptionsKeys` entry that names an option RJSF reads per field, or `definitions` or `globalOptions`.

#### Change

`GlobalUISchemaOptions` is closed to RJSF's twelve keys. Its `UserExtensions` parameter adds the keys your own components read, which may not reuse an option name RJSF reads for a field, or `definitions` or `globalOptions`, which only the root uiSchema's `ui:` keys set, as `ReservedUiOptionName` and `RESERVED_UI_OPTION_NAMES` list them. Declare the options against it, hand them to the uiSchema, which takes them as the plain type, and name their keys in the `Form`'s new [`globalUiOptionsKeys`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/form-props#globaluioptionskeys) prop:

```diff
 import { GlobalUISchemaOptions, UiSchema } from '@rjsf/utils';

-const globalOptions: GlobalUISchemaOptions = {
+const globalOptions: GlobalUISchemaOptions<{ density?: 'compact' | 'comfortable' }> = {
   label: false,
   density: 'compact',
 };
 const uiSchema: UiSchema = { 'ui:globalOptions': globalOptions };

-<Form schema={schema} uiSchema={uiSchema} validator={validator} />;
+<Form schema={schema} uiSchema={uiSchema} validator={validator} globalUiOptionsKeys={['density']} />;
```

Every field then hands the declared keys to its widget in its `options`, beneath the field's own, as it does RJSF's, and a template reads them with `getUiOptions(uiSchema, registry.globalUiOptions)`.

A custom component hands [`getUiOptions()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#getuioptions) the registry's `globalUiOptions`, which hold the extension keys the theme and the `Form` declare. One that reads a root uiSchema's `ui:globalOptions` itself passes them through `pickGlobalUiOptions()`, with those keys as its second argument, or it keeps only RJSF's twelve.

#### Verify

- The uiSchema compiles, and your components read the declared key from their `options` or `getUiOptions(uiSchema, registry.globalUiOptions)`.
- A key that is an option name RJSF reads per field, such as `widget`, or `definitions` or `globalOptions`, is not read from `ui:globalOptions`, and the console warns `globalUiOptionsKeys names <key>, an option RJSF reads per field, so it is not read from ui:globalOptions.` Rename such a key. [`setWarningOptions()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#setwarningoptions) can make the `global-ui-options-key-not-read` warning throw.

### A custom GridTemplate is handed a fieldId

- packages: `@rjsf/core`
- uses: `custom-templates`
- schema: `any`
- affects: `code`
- codemod: `flag`
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-grid-template-receives-field-id.md

`LayoutGridField` now passes every `GridTemplate` a `fieldId`, and a row's `span` no longer reaches it. Take `fieldId` off the props a custom `GridTemplate` spreads onto an element.

#### Detect

- In your code: a custom `GridTemplate` passed through `templates=` that spreads its props onto an element.
- In the console: React warns about an unknown `fieldId` prop on a DOM element.
- In your code: a `GridTemplate` that reads a `span` on a row.

#### Change

`LayoutGridField` hands every `GridTemplate` a `fieldId`, so a theme can name the column in the warnings it logs about a `span`. A column gets the id of the first field it holds; a row, or a column holding no field of its own, gets the id of the field whose layout grid holds it. Take it off before spreading:

```diff
 function GridTemplate(props: GridTemplateProps) {
-  const { children, column, ...rest } = props;
+  const { children, column, fieldId, ...rest } = props;
   return <div {...rest}>{children}</div>;
 }
```

To log the same `span` warnings as the built-in themes, hand `fieldId` to [`logGridSpanWarning()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#loggridspanwarning) along with the column's `span`.

A row's `span` only ever sized a column, so `LayoutGridField` now warns about it on a row and keeps it back from `GridTemplate`. Move such a `span` onto the row's columns.

#### Verify

- React logs no warning about `fieldId`.
- `LayoutGridField` logs no warning about a `span` on a row.

### A custom LayoutMultiSchemaField renders only the selector and gets no options prop

- packages: `@rjsf/core`
- uses: `custom-fields`
- schema: `any-of-one-of`
- affects: `code`
- codemod: `flag`
- related: [layout-grid-discriminated-cell-renders-a-field-wrapper](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/layout-grid-discriminated-cell-renders-a-field-wrapper.md), [anyof-oneof-field-options-are-already-retrieved](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/anyof-oneof-field-options-are-already-retrieved.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-layout-multi-schema-field-renders-only-the-selector.md

A field registered as `LayoutMultiSchemaField` now renders inside the `FieldTemplate` `SchemaField` renders, and grid cells no longer receive an `options` prop. Render only the selector, and read options from `schema.oneOf`/`schema.anyOf`.

#### Detect

- In your `fields`: a component registered as `LayoutMultiSchemaField` that renders its own `FieldTemplate`.
- In a custom `ui:field` inside a `oneOf`/`anyOf` layout grid cell without a discriminator: a read of the `options` or `baseType` prop.
- On the rendered page: such a cell shows two field wrappers, or a field with no options.
- In the console: a warning that a discriminated cell names another field, ending in `[layout-grid-cell-field-ignored]`.

#### Change

A field registered as `LayoutMultiSchemaField` is rendered within the `FieldTemplate` that `SchemaField` renders, so one that rendered its own now renders two. Render only the selector, and take `disabled`, `readonly`, `required`, `hideError` and `presentation` from its props, which `SchemaField` has resolved from the cell's `uiSchema`.

The grid names the field in the cell's `ui:field`, in place of any field the cell or its `ui:definitions` entry names, which a discriminated cell has never rendered and about which the console now warns once. It sets [`ui:fieldReplacesAnyOrOneOf`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/uiSchema#uifieldreplacesanyoroneof) beside it, so the options give way to the selector.

`LayoutMultiSchemaField` reads its options from the schema's `oneOf`/`anyOf` and no longer reads an `options` prop, which only the grid passed, or the undeclared `baseType`. The grid no longer passes `options` to any cell, so a custom `ui:field` that received them through `SchemaField` reads them from the schema:

```diff
-const { options } = props;
+const options = props.schema.oneOf ?? props.schema.anyOf ?? [];
```

Named outside a grid, `LayoutMultiSchemaField` no longer throws. Without `ui:fieldReplacesAnyOrOneOf: true` the options render beside it with a selector of their own, and with it nothing renders the selected option's properties.

#### Verify

- Each cell renders one wrapper around one selector, and your field lists the schema's options.
- The console shows no `layout-grid-cell-field-ignored` warning about another field named in a discriminated cell. [`setWarningOptions()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#setwarningoptions) can make it throw.

### ObjectField renders the schema it is handed without retrieving it again

- packages: `@rjsf/core`
- uses: `custom-fields`
- schema: `refs`, `defaults`, `additional-properties`
- affects: `code`
- codemod: `flag`
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-objectfield-schema-must-be-retrieved.md

`ObjectField` used to retrieve its schema again for the data, and now renders the schema it is handed as it stands. A custom field that hands it a schema it didn't get from `SchemaField` retrieves it first with `registry.schemaUtils.retrieveSchema()`.

#### Detect

- In your code: a custom field that renders `registry.fields.ObjectField` (or an imported `ObjectField`) with a `schema` other than the one it received, such as a definition looked up in the root schema.
- On the rendered page: properties that a `$ref`, `allOf` or `if`/`then`/`else` brings in, or extra keys of the data, render no field.

#### Change

`SchemaField` hands `ObjectField` the schema already retrieved, its extra keys stubbed with the selected option, so `ObjectField` no longer retrieves it again. Retrieve the schema yourself before you hand it over:

```diff
-<ObjectField {...props} schema={schema} />
+<ObjectField {...props} schema={registry.schemaUtils.retrieveSchema(schema, formData)} />
```

A custom field that passes on the `schema` prop it received is unaffected.

#### Verify

- The properties from the definition's `$ref`, `allOf` and conditions render.
- Extra keys of the data render as rows.

### A custom widget's own elements take their ids from partId()

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `custom-widgets`, `custom-templates`
- schema: `any`
- affects: `code`, `experience`
- related: [ids-cant-collide-or-split-an-id-list](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ids-cant-collide-or-split-an-id-list.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-part-ids-use-part-id.md

Focus-on-error now falls back to the first input or button whose id is a part id of the field, so a control with an id such as `${id}-0` is no longer focused. Build such ids with `partId(id, name)`, which also keeps them from taking another field's id.

#### Detect

- In your custom widgets or templates: an element beside the field's control, such as a popup or a second input, whose id appends a suffix of its own to the field's `id`, such as `${id}-0` or `${id}-picker`.
- On the rendered page: with focus-on-error on, submitting a form with an error in that field doesn't focus your widget when no element has the field's own id.

#### Change

Take the id of such an element from `partId(id, '<name>')`, which joins the field's id and the part's name with `__`. RJSF never writes `__` into a field's own id, so the part can't take another field's id.

```diff
+import { partId } from '@rjsf/utils';
-<input id={`${id}-0`} />
+<input id={partId(id, '0')} />
```

Where no element has a field's id, focus-on-error focuses the first input or button whose id is a part of the field's. A widget whose controls use ids such as `${id}-0` is no longer focused for its field's error. See [Some rendered ids change so they cannot collide or split an id list](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ids-cant-collide-or-split-an-id-list.md) for how RJSF builds its own ids.

#### Verify

- Submitting with an error in that field focuses your widget's first control.
- No element of your widget shares an id with another field.

### A SelectWidget or RadioWidget of your own applies the names rjsf hands it

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `custom-widgets`, `custom-fields`
- schema: `dates`, `enums`
- affects: `code`, `experience`
- codemod: `flag`
- related: [alt-date-parts-named-by-field-label](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/alt-date-parts-named-by-field-label.md), [presentation-declares-description-order](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/presentation-declares-description-order.md), [alt-date-unset-part-is-undefined](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/alt-date-unset-part-is-undefined.md), [widget-reads-the-presentation-plan](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/widget-reads-the-presentation-plan.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-select-widget-applies-aria-props.md

Date parts and unlabelled selects and radio groups now get their names through props a replacement widget must apply. Spread `widgetAriaProps(props)` on your select, and pass `label`, `placeholder` and `registry` to `getGroupAttributes()` in your radio widget.

#### Detect

- In your code, a `SelectWidget` or `RadioWidget` passed in `widgets` or a theme, replacing the theme's own.
- A custom `ui:field` that renders the registry's `SelectWidget` and hands it its `presentation`.
- On the rendered page, `AltDateWidget` parts or untitled selects with no accessible name.

#### Change

`DateElement` hands each date part's name and description to the registry's `SelectWidget` as its `aria-label` and `aria-describedby`. Every theme's `SelectWidget` gives them to the control a screen reader focuses through the new [`widgetAriaProps()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#widgetariaprops), which describes it by the caller's ids and, while it shows one, by the id of the selected option's description, listed where it is drawn among the field's description and help.

A replacement `SelectWidget` must do the same, or the date parts it renders are left unnamed and undescribed. No other widget is required to honor the two props:

```tsx
import { widgetAriaProps, WidgetProps } from '@rjsf/utils';

function MySelectWidget(props: WidgetProps) {
  return <select id={props.id} {...widgetAriaProps(props)}>{/* ... */}</select>;
}
```

`widgetAriaProps()` also names a select no label names by its `ui:placeholder`, else `TranslatableString.SelectPlaceholder` ("Select ..."). A replacement `SelectWidget` that draws its field's label itself, as [`widgetDrawsLabelText(props)`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#widgetdrawslabeltext) says, takes no such name, since that label names the select. One whose plan has it draw its label must draw it, or the select is left with no name.

So must a custom `ui:field` that hands its `presentation` on to the registry's `SelectWidget`, since that plan has the field draw the label: it draws one or passes the widget an `aria-label`.

[`getGroupAttributes()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#getgroupattributes) names a `radiogroup` no label names the same way, by its `ui:placeholder`, else `TranslatableString.RadioGroupName` ("Choose an option"), when the widget passes it its `label`, `placeholder` and `registry`, as every theme's `RadioWidget` does. A replacement `RadioWidget` should pass them too ([#5586](https://github.com/rjsf-team/react-jsonschema-form/issues/5586)).

A replacement `SelectWidget` also receives `undefined` for an unset date part; see [An unset AltDateWidget date part is undefined in every theme](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/alt-date-unset-part-is-undefined.md).

#### Verify

Run `controlNameTests(Form)` from `@rjsf/snapshot-tests` against your theme's `Form`. It checks that date parts, unlabelled selects and radio groups are named.

### A custom template entry has never as its props type

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `typescript`, `custom-templates`
- schema: `any`
- affects: `code`
- related: [templates-prop-checks-template-props](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/templates-prop-checks-template-props.md), [templates-read-from-props-are-slot-components](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/templates-read-from-props-are-slot-components.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-template-entries-have-never-props.md

A custom entry in `TemplatesType` used to be a `ComponentType<any>` and is now a `SlotComponent<never>`, alone or in a group. Narrow it with `isComponentType<P>()` before rendering it, and annotate the props of a template written inline.

#### Detect

- In your code: a custom template read from `registry.templates`, or from `getTemplates()` under a custom name, then rendered or passed on as a `ComponentType`.
- In your code: a custom template written inline, with no type on its `props`, in the `templates` prop of `Form` or another set of templates.
- The type checker reports `Property '…' does not exist on type 'never'.` (TS2339) inside an inline template, TS2345 where you pass a template read back on as a `ComponentType`, or `Type '…' is not assignable to type 'never'.` (TS2322) where you render it with props.

#### Change

Any component still fits a custom entry, alone or in a group, except a class whose constructor requires a second argument, and naming it in the `uiSchema` works as before. Reading one back gives a component whose props type is `never`. Name the template's props in the lookup:

```diff
+import { isComponentType } from '@rjsf/utils';
+
 const { MyTemplate } = registry.templates;
-return typeof MyTemplate === 'function' ? <MyTemplate {...props} /> : null;
+if (!isComponentType<MyTemplateProps>(MyTemplate)) {
+  return null;
+}
+return <MyTemplate {...props} />;
```

For an entry in a group, narrow the group first, since `isComponentType()` is false for it, then name the props on the member. A `typeof` check alone isn't enough to find the group, because what `memo()`, `forwardRef()` and `lazy()` return is an object too:

```tsx skip-check
const { MyGroup } = registry.templates;
if (typeof MyGroup !== 'object' || isComponentType(MyGroup)) {
  return null;
}
const { MyTemplate } = MyGroup;
if (!isComponentType<MyTemplateProps>(MyTemplate)) {
  return null;
}
return <MyTemplate {...props} />;
```

Keep reading the template from the registry: importing the component directly ignores a theme or `templates` prop that registers another one under its name.

A template written inline takes `never` from the same entry, so annotate its `props` parameter:

```diff
-<Form schema={schema} validator={validator} templates={{ MyTemplate: (props) => <div>{props.children}</div> }} />
+<Form schema={schema} validator={validator} templates={{ MyTemplate: (props: MyTemplateProps) => <div>{props.children}</div> }} />
```

#### Verify

- The type checker accepts your lookups and inline templates.
- Your custom templates still render where the `uiSchema` names them.

### Custom FieldTemplate and WrapIfAdditionalTemplate handle the keyNotAllowed prop

- packages: `@rjsf/core`
- uses: `custom-templates`
- schema: `additional-properties`
- affects: `code`
- codemod: `flag`
- related: [forbidden-extra-key-row-shows-error](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/forbidden-extra-key-row-shows-error.md), [custom-templates-take-error-state-from-has-errors](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-templates-take-error-state-from-has-errors.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-templates-forward-key-not-allowed.md

Every theme's `FieldTemplate` now hands `WrapIfAdditionalTemplate` a new `keyNotAllowed` prop. A custom `FieldTemplate` that forwards props one by one adds it, and a custom `WrapIfAdditionalTemplate` that spreads the rest onto an element leaves it out.

#### Detect

- Your custom `FieldTemplate` renders `WrapIfAdditionalTemplate` and lists the props it passes one by one.
- Your custom `WrapIfAdditionalTemplate` spreads the props it doesn't use onto a DOM element, and React warns in the console about an unknown `keyNotAllowed` prop on that element.

#### Change

A custom `FieldTemplate` adds `keyNotAllowed` to the props it forwards, or the forbidden key isn't marked:

```diff
 <WrapIfAdditionalTemplate
   hasErrors={hasErrors}
   keyName={keyName}
+  keyNotAllowed={keyNotAllowed}
   {...otherForwardedProps}
 >
```

The other props it forwards, `hasErrors` and `keyName`, are covered in [Custom field, array and object templates take their error state from hasErrors](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-templates-take-error-state-from-has-errors.md).

A custom `WrapIfAdditionalTemplate` that spreads the rest of its props leaves `keyNotAllowed` out:

```diff
-const { children, label, ...rest } = props;
+const { children, label, keyNotAllowed, ...rest } = props;
 return <div {...rest}>{children}</div>;
```

#### Verify

- A forbidden key's row shows `The key "%1" is not allowed here`.
- React logs no unknown-prop warning for `keyNotAllowed`.

### Custom field, array and object templates take their error state from hasErrors

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `custom-templates`
- schema: `any`
- affects: `code`
- codemod: `flag`
- related: [custom-widget-error-state-from-has-widget-errors](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-widget-error-state-from-has-widget-errors.md), [field-template-props-requires-key-name](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/field-template-props-requires-key-name.md), [custom-field-rendering-field-template-passes-has-errors](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-field-rendering-field-template-passes-has-errors.md), [layout-grid-discriminated-cell-renders-a-field-wrapper](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/layout-grid-discriminated-cell-renders-a-field-wrapper.md), [field-template-reads-the-presentation-plan](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/field-template-reads-the-presentation-plan.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-templates-take-error-state-from-has-errors.md

A template `rawErrors` is deprecated in favor of a `hasErrors` prop, and `WrapIfAdditionalTemplate` now requires `hasErrors`. Read `hasErrors` for error state, and add it to a `FieldTemplate` that forwards props one by one.

#### Detect

- In your custom `FieldTemplate`: props forwarded to `WrapIfAdditionalTemplate` one by one, without `hasErrors`.
- In the type checker: `Property 'hasErrors' is missing in type '{ schema: JSONSchema7; … }' but required in type 'Pick<FieldTemplateProps<unknown, JSONSchema7, object>, …>'.`, under a `TS2769` "No overload matches this call." on the `WrapIfAdditionalTemplate` element.
- In plain JavaScript: an extra key's wrapper has lost its `has-error` class.
- In your custom `FieldTemplate`, `ArrayFieldTemplate` or `ObjectFieldTemplate`: an error state read from `rawErrors`.
- In the console: React warns about an unknown `errorschema` attribute from a template that spreads its leftover props onto a DOM node.

#### Change

`WrapIfAdditionalTemplateProps` picks `hasErrors` as a required prop, and core's `WrapIfAdditionalTemplate` takes its `has-error` class from it alone. Add it to the list, beside `keyName` and `propertyNamesEnum`:

```diff
 <WrapIfAdditionalTemplate
   classNames={classNames}
   keyName={keyName}
+  hasErrors={hasErrors}
   ...
 >
```

A template's `rawErrors` is deprecated. Take the error state from its `hasErrors` prop, which holds whether the field has errors to show with `ui:hideError` applied. `SchemaField` withholds `rawErrors` from the `FieldTemplate` while the errors are hidden, as it always has, and now does so for a layout grid's discriminated cell too.

`ArrayFieldTemplate` and `ObjectFieldTemplate` are handed their own errors as `rawErrors` whatever `hideError` says, as a widget is, and that `rawErrors` is deprecated too. They take their error state from their own `hasErrors`, and the messages they draw from [`getErrorsToDraw()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#geterrorstodraw). That gives `presentation.errors.messages` only where `presentation.errors.by` is `'self'`, since the `FieldTemplate` draws them under `'template'`; see [A custom FieldTemplate draws what the plan hands it](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/field-template-reads-the-presentation-plan.md).

A `FieldTemplate` gains `errorSchema`, which `ArrayFieldTemplateProps` and `ObjectFieldTemplateProps` already declared. It carries every error whatever `hideError` says, so a template that renders the errors itself can reach the ones the directive withholds. A template that spreads its leftover props onto a DOM node destructures `errorSchema` out with the rest.

A discriminated layout grid cell's template is now handed `classNames` and `style`, so its wrapper carries `rjsf-field-error` while the field has errors to show; see [A discriminated layout grid cell renders inside a full field wrapper](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/layout-grid-discriminated-cell-renders-a-field-wrapper.md).

#### Verify

- Your templates compile, an extra key's wrapper carries `has-error` while it has errors to show, and nothing reads `rawErrors` for error state.
- React logs no unknown-attribute warning for `errorschema`.

### A ValidatorType of your own is handed $refs into the root schema and has to resolve them

- packages: `@rjsf/utils`
- uses: `custom-validator`
- schema: `any`
- affects: `code`
- codemod: `flag`
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-validator-is-valid-receives-refs.md

`isValid()` used to receive a copy of each condition or option, and now receives a `$ref` such as `{ $ref: '#/if' }` into the `rootSchema` passed beside it. Resolve that `$ref` against `rootSchema`, as `rootSchemaIdOf()` and `withRootIdRefPrefix()` do.

#### Detect

- In your code: a class or object implementing `ValidatorType` with an `isValid(schema, formData, rootSchema)` method, or code wrapping or logging the schema an `isValid()` call receives.
- At runtime: `isValid()` receives `{ $ref: '#/<pointer>' }`, such as `{ $ref: '#/if' }`. A validator that ignores `rootSchema` fails every condition and option, so an `if`/`then` never applies and options never match.

#### Change

The form checks a condition or an option by handing the validator a `$ref` to where it sits in the root schema, in place of a copy of it. The `rootSchema` passed beside it is what the `$ref` resolves against, so a subschema means what JSON Schema says it means wherever the form reads it.

`isValid(schema, formData, rootSchema)` is handed `{ $ref: '#/<pointer>' }` for each `if` a field's resolution checks, the property an `anyOf`/`oneOf` option names as its discriminator, an option scoring has no `required` to drop from, the option `MultiSchemaField` keeps after a parent declines a switch, and, inside `{ type: 'object', properties: { <key>: { $ref } } }`, the property a dependency's `oneOf` option is matched on. A property an option declares more than once where it applies whatever the data, as `allOf: [{ $ref: Base }, { properties: { petType: { const: 'cat' } } }]` does when `Base` declares `petType` too, is handed as an `allOf` of a `$ref` to each declaration.

With this schema, `retrieveSchema()` for the data `{ a: 'x' }` makes one call:

```ts
import { RJSFSchema } from '@rjsf/utils';

const schema: RJSFSchema = {
  type: 'object',
  properties: { a: { type: 'string' } },
  if: { properties: { a: { const: 'x' } }, required: ['a'] },
  then: { properties: { extra: { type: 'string' } } },
};
// before: isValid({ properties: { a: { const: 'x' } }, required: ['a'] }, { a: 'x' }, schema)
// after:  isValid({ $ref: '#/if' }, { a: 'x' }, schema)
```

Resolve the `$ref` against `rootSchema`. `@rjsf/validator-ajv8`, `@rjsf/validator-ata` and `@rjsf/validator-cfworker` register the root under its `$id` less any fragment, or under `ROOT_SCHEMA_PREFIX` when that leaves nothing, as `rootSchemaIdOf(rootSchema)` returns it, and prefix a local `$ref` with that id through `withRootIdRefPrefix(schema, rootSchema)`. A validator built on a JSON Schema engine can do the same:

```ts skip-check
import { rootSchemaIdOf, withRootIdRefPrefix } from '@rjsf/utils';

isValid(schema, formData, rootSchema) {
  // register `rootSchema` with your engine under rootSchemaIdOf(rootSchema), then:
  return engine.validate(withRootIdRefPrefix(schema, rootSchema), formData);
}
```

`@rjsf/validator-ajv8` uses the id as its `uriResolver` normalizes it, `http://example.com/a%20b.json` for `http://example.com/a b.json` and `http://example.com/a.json` for `http://example.com:80/a.json`, which is what Ajv looks a `$ref` up by. An Ajv-based validator of your own needs the same normalization.

#### Verify

- An `if`/`then` in your schema applies when the data matches it, and options are selected for matching data.
- A test of `isValid({ $ref: '#/if' }, data, rootSchema)` returns `true` for data the `if` accepts.

### A custom validator's isValid must leave the data unchanged

- packages: `@rjsf/utils`
- uses: `custom-validator`
- schema: `any`
- affects: `code`
- codemod: `flag`
- related: [validator-ajv8-isvalid-validates-a-copy](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/validator-ajv8-isvalid-validates-a-copy.md), [get-closest-matching-option-always-returns-an-option](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/get-closest-matching-option-always-returns-an-option.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-validator-isvalid-must-not-change-data.md

`getClosestMatchingOption()` now reuses a pick within one call without comparing the data again, so `ValidatorType.isValid()` must not change the data at any depth. A validator whose engine fills defaults, coerces or removes properties hands it a copy.

#### Detect

- In your code: a class or object implementing `ValidatorType` whose `isValid()` passes the data to an engine that fills in defaults, coerces values or removes properties while it validates.

#### Change

`getClosestMatchingOption()` reuses a pick it made for some data during the same call without comparing the data again, so `isValid()` must not change the data it is handed, at any depth. Hand the engine a copy inside `isValid()`:

```diff
 isValid(schema, formData, rootSchema) {
-  return engine.validate(schema, formData, rootSchema);
+  return engine.validate(schema, structuredClone(formData), rootSchema);
 }
```

`@rjsf/validator-ajv8` now does this itself; see [validator-ajv8 no longer writes defaults or coerced values into the data in isValid](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/validator-ajv8-isvalid-validates-a-copy.md). `@rjsf/validator-ata` already validated a copy, and `@rjsf/validator-cfworker` doesn't change the data.

#### Verify

- Data you pass to `isValid()` is the same after the call, at every depth.
- Forms with `anyOf`/`oneOf` options show the option the data matches.

### A custom widget or theme takes its error state from hasWidgetErrors

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `custom-widgets`, `custom-theme`
- schema: `any`
- affects: `code`, `appearance`
- codemod: `flag`
- related: [ui-hide-error-suppresses-theme-error-styling](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ui-hide-error-suppresses-theme-error-styling.md), [custom-templates-take-error-state-from-has-errors](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-templates-take-error-state-from-has-errors.md), [display-label-raw-errors-hide-label-deprecated](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/display-label-raw-errors-hide-label-deprecated.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-widget-error-state-from-has-widget-errors.md

Built-in widgets no longer style themselves invalid just because `rawErrors` is non-empty. Derive a custom widget error state from `hasWidgetErrors(props)` and draw messages from `getErrorsToDraw()`.

#### Detect

- In your custom widget or theme: an error state computed from `rawErrors.length`.
- On the rendered page: your widget shows a red outline under `ui:hideError`.

#### Change

`rawErrors` still holds every error while they are hidden. Derive the error state from the field's plan instead. [`hasWidgetErrors()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#haswidgeterrors) reads the `aria-invalid` the plan gives the widget's control, with `ui:hideError` applied, and falls back to `rawErrors` with `hideError` only for a widget rendered without a plan:

```diff
-const hasError = rawErrors.length > 0;
+const hasError = hasWidgetErrors(props);
```

A widget that draws its own messages reads them from [`getErrorsToDraw()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#geterrorstodraw). The deprecated members are in [displayLabel, rawErrors, hideLabel and getDisplayLabel are deprecated](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/display-label-raw-errors-hide-label-deprecated.md).

Because `hasWidgetErrors()` follows the plan's `aria-invalid`, an `anyOf`/`oneOf` option's control is styled invalid while the field above it draws the errors.

#### Verify

- Your widget is styled invalid when its field shows errors, and plain under `ui:hideError`.

### A custom WrapIfAdditionalTemplate takes its key value from keyName

- packages: `@rjsf/core`
- uses: `custom-templates`
- schema: `additional-properties`
- affects: `code`
- codemod: `flag`
- related: [field-template-props-requires-key-name](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/field-template-props-requires-key-name.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-wrap-if-additional-template-reads-key-name.md

A `WrapIfAdditionalTemplate` that fills its key input from `label` shows decorations such as `foo (deprecated)` and renames the key to them on blur. Use the new `keyName` prop as the input value and keep `label` for its label.

#### Detect

- In your code: a custom `WrapIfAdditionalTemplate` whose key input uses `label` as its `defaultValue`.
- On the rendered page: a `deprecated` additional property keyed `foo` shows `foo (deprecated)` in its key input and renames itself to that string on blur, or a key with a `ui:title` shows the title.

#### Change

Take the key input's value from `keyName`, and keep `label` for the input's own label:

```diff
 const keyLabel = translateString(TranslatableString.KeyLabel, [label]);
-<input type='text' id={additionalKeyId(id)} onBlur={onKeyRenameBlur} defaultValue={label} />;
+<input type='text' id={additionalKeyId(id)} onBlur={onKeyRenameBlur} defaultValue={keyName} />;
```

#### Verify

- The key input shows the real key, and blurring it without edits leaves the key unchanged.

### Under realValue, object, null, empty and colliding enum options get an index-prefixed DOM value

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `ui-schema`, `markup`
- schema: `enums`
- affects: `code`, `data`
- codemod: `ui-schema`
- related: [enum-option-value-encoder-removed](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/enum-option-value-encoder-removed.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/enum-option-dom-values-use-index-prefix.md

In the `realValue` format, options that stringify alike shared a DOM value, objects used a bare index and `null` an empty string. Each now encodes as `__rjsf_index:<i>`, so code that reads or sets these DOM values must expect the prefix.

#### Detect

- In your `uiSchema`, `ui:optionValueFormat: 'realValue'` on a field whose options include objects, arrays, `null`, `''`, a string starting with `__rjsf_index:`, or values whose `String()` is the same, such as `1` and `'1'` or `true` and `'true'`.
- In your tests or code, reading an option's DOM `value`, or setting one, such as `selectOptions(select, '0')`.

#### Change

Options whose `String()` is the same used to share a DOM value, so the second of them could not be picked and picking it wrote the first one's value ([#5315](https://github.com/rjsf-team/react-jsonschema-form/issues/5315)). Each of them now gets its prefixed index, such as `__rjsf_index:1`.

An object, array, `null` or empty string option, and a string starting with the prefix, also encodes as its index prefixed with `__rjsf_index:`. v6 encoded objects and arrays as the bare index and `null` as the empty string ([#5309](https://github.com/rjsf-team/react-jsonschema-form/issues/5309)).

Update code that parses these DOM values itself to expect the prefix, or decode them with `enumOptionValueDecoder()`:

```diff
-await user.selectOptions(select, '1');
+await user.selectOptions(select, '__rjsf_index:1');
```

#### Verify

- Every option, including the second of two that stringify alike, can be picked and writes its own value.
- Snapshots show the prefixed DOM values; update them.

### The enum option helpers match values the way enumOptionsDomValues encodes them

- packages: `@rjsf/utils`
- uses: `custom-widgets`, `utils-api`
- schema: `enums`
- affects: `code`, `data`
- codemod: `flag`
- related: [enum-option-value-encoder-removed](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/enum-option-value-encoder-removed.md), [enum-option-value-is-unknown](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/enum-option-value-is-unknown.md), [enum-option-dom-values-use-index-prefix](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/enum-option-dom-values-use-index-prefix.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/enum-option-helpers-match-options-by-encoded-value.md

The `@rjsf/utils` enum helpers used to compare values with `String()`, by reference or by bare index; they now match the encoding of `enumOptionsDomValues()` by value. Check custom widgets that call them and use `enumOptionsValueForIndex()` for a position.

#### Detect

- In your custom widget, a call to `enumOptionSelectedValue()`, `enumOptionsIsSelected()`, `enumOptionsIndexForValue()`, `enumOptionsSelectValue()` or `enumOptionValueDecoder()` from `@rjsf/utils`.
- In your schema, options whose values are objects, arrays, `null`, `''`, or numbers that equal another option's position.

#### Change

Use these helpers together with `enumOptionsDomValues()` (see [enumOptionValueEncoder() is removed in favor of enumOptionsDomValues()](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/enum-option-value-encoder-removed.md) and [Under realValue, object, null, empty and colliding enum options get an index-prefixed DOM value](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/enum-option-dom-values-use-index-prefix.md)). They return `unknown` values (see [An enum option value is typed unknown](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/enum-option-value-is-unknown.md)).

- `enumOptionSelectedValue()` in the `realValue` format encodes the selected value the way `enumOptionsDomValues()` encodes options, instead of with `String()`, so a selected object or `null` matches its option. It no longer reports no selection because the value equals the widget's `emptyValue`, so an option holding that `null` or `''` shows as selected. An entry of a multiple selection that matches no option is left out, as the `indexed` format already did.
- `enumOptionsIsSelected()` takes an optional third `multiple` argument. A single-select widget passes `false`, so an array `selected` is compared as the whole value of an array option such as `{ "const": [2] }`. Omitted, an array is still a list of selections. `enumOptionsIndexForValue()` prefers an option matching the whole value when not `multiple`. The radio widgets pass `false`.
- `enumOptionsSelectValue()` compares by deep equality and accepts a `null` option, so a selected object option lands in the options' order whether or not the data holds the option's own instance. It no longer adds a value that is already selected, and keeps a selected value that matches no option after the ones that do.
- `enumOptionValueDecoder()` in the `realValue` format decodes a string to the option `enumOptionsDomValues()` encodes as that string, and no longer falls back to the option at a bare index, which returned the wrong option when a number option's value equaled another option's position. A widget that holds an option's position resolves it with `enumOptionsValueForIndex()`:

```diff
-const value = enumOptionValueDecoder(String(index), enumOptions, 'realValue', emptyValue);
+const value = enumOptionsValueForIndex(index, enumOptions, emptyValue);
```

A single-select widget of your own that checks selection passes `false`:

```diff
-enumOptionsIsSelected(option.value, value);
+enumOptionsIsSelected(option.value, value, false);
```

#### Verify

- A selected object, array or `null` option shows as selected in your widget.
- A checkbox list keeps selections in option order with no duplicates.

### enumOptionValueEncoder() is removed in favor of enumOptionsDomValues()

- packages: `@rjsf/utils`
- uses: `custom-widgets`, `utils-api`
- schema: `enums`
- affects: `code`
- codemod: `flag`
- related: [enum-option-dom-values-use-index-prefix](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/enum-option-dom-values-use-index-prefix.md), [enum-option-value-is-unknown](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/enum-option-value-is-unknown.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/enum-option-value-encoder-removed.md

`enumOptionValueEncoder()` encoded one option at a time and is gone. Encode the whole list once with `enumOptionsDomValues(enumOptions, optionValueFormat)` and read each option's DOM value at its index.

#### Detect

- In your code, an import of `enumOptionValueEncoder` from `@rjsf/utils`, such as in a custom select, radio or checkboxes widget.
- The type checker reports `'"@rjsf/utils"' has no exported member named 'enumOptionValueEncoder'. Did you mean 'enumOptionValueDecoder'?` (TS2724)

#### Change

In the `realValue` format an option's DOM value now depends on the rest of the list, so one option can't be encoded alone ([#5315](https://github.com/rjsf-team/react-jsonschema-form/issues/5315)). The new [`enumOptionsDomValues()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#enumoptionsdomvaluess-extends-strictrjsfschema--rjsfschema) encodes the whole list in one pass, and `enumOptionValueDecoder()` and `enumOptionSelectedValue()` encode against the list the same way.

Encode the options once per render and read each option's value at its position:

```diff
+const domValues = enumOptionsDomValues(enumOptions, optionValueFormat);
 // ...
-value={enumOptionValueEncoder(option.value, index, optionValueFormat)}
+value={domValues[index]}
```

For options from `groupEnumOptions()`, read `domValues[option.index]`, since `index` is the option's position in the ungrouped list.

The DOM values themselves changed for some options; see [Under realValue, object, null, empty and colliding enum options get an index-prefixed DOM value](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/enum-option-dom-values-use-index-prefix.md).

#### Verify

- The type checker accepts your widget.
- Picking each option in your widget writes that option's value to the form data.

### An enum option value is typed unknown

- packages: `@rjsf/utils`
- uses: `typescript`, `custom-widgets`, `utils-api`
- schema: `any`
- affects: `code`
- related: [enum-value-type-includes-null-objects-and-arrays](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/enum-value-type-includes-null-objects-and-arrays.md), [enum-option-value-encoder-removed](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/enum-option-value-encoder-removed.md), [form-data-type-defaults-to-unknown](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/form-data-type-defaults-to-unknown.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/enum-option-value-is-unknown.md

An enum option `value`, the enum helpers and `UIOptionsType.emptyValue` are now typed `unknown` instead of `any`. Compare with `===` or `deepEquals()`, render labels, and encode DOM values with `enumOptionsDomValues()`.

#### Detect

- In a custom widget: `option.value`, `options.emptyValue` or a `ui:options` value used as a string, number or other narrower type.
- In your code: results of `enumOptionsSelectValue()`, `enumOptionsDeselectValue()`, `enumOptionsValueForIndex()` or `enumOptionSelectedValue()` used as a narrower type, or `enumOptionSelectedValue<S>(...)` called with explicit type arguments and an `emptyValue`.
- In the type checker: `TS18046: 'option.value' is of type 'unknown'.`, `TS2345: Argument of type 'unknown' is not assignable to parameter of type 'string | number'.` from `enumDisabled.includes(option.value)`, or `TS2322: Type 'unknown' is not assignable to type 'string | number | readonly string[] | undefined'.` from `value={option.value}`.

#### Change

An enum option's `value` can be any JSON value an `enum`, `const` or `examples` entry holds, so it is typed `unknown`. `enumOptionsSelectValue()`, `enumOptionsDeselectValue()` and `enumOptionsValueForIndex()` return `unknown` values. `enumOptionSelectedValue()` takes `value` as `unknown` and returns a `string` (a `string[]` when `multiple`) or its `emptyValue` (`undefined` when omitted). Its second type parameter is the type of `emptyValue` and defaults to `undefined`, so a call passing `<S>` with an `emptyValue`, as the v6 themes did, no longer compiles: drop the type arguments, or pass `<S, typeof emptyValue>`. `UIOptionsType.emptyValue` is `unknown`, as is every `ui:options` value read through the index signature. Nothing changes at runtime. The wider type defaults are in [Form data defaults to unknown](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/form-data-type-defaults-to-unknown.md).

- Compare values with `===`, or `deepEquals()` from `@rjsf/utils` for objects and arrays, instead of `includes()`. For `ui:enumDisabled`, use `enumOptionsIsDisabled()`, which also matches objects and arrays by deep equality.
- Render an option's `label`, not its value.
- An `unknown` value doesn't fit a `value` attribute, and `String()` turns objects into `"[object Object]"` and arrays into a comma-joined list. Encode the options with `enumOptionsDomValues()`, reading each DOM value at its index, and decode in the change handler with `enumOptionValueDecoder()`, as the built-in select widgets do. Both must use the format `getOptionValueFormat(options)` reads from `ui:optionValueFormat`. `enumOptionsDomValues()` replaces `enumOptionValueEncoder()`; see [enumOptionValueEncoder() is removed](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/enum-option-value-encoder-removed.md).

```diff
+import {
+  enumOptionSelectedValue,
+  enumOptionsDomValues,
+  enumOptionsIsDisabled,
+  enumOptionValueDecoder,
+  getOptionValueFormat,
+} from '@rjsf/utils';
+
+const { enumOptions = [], enumDisabled, emptyValue } = options;
+const optionValueFormat = getOptionValueFormat(options);
+const domValues = enumOptionsDomValues(enumOptions, optionValueFormat);
-<select value={value} onChange={(event) => onChange(event.target.value)}>
-  {enumOptions.map((option) => (
-    <option key={option.value} value={option.value} disabled={enumDisabled.includes(option.value)}>
-      {option.value}
-    </option>
-  ))}
-</select>
+<select
+  value={enumOptionSelectedValue(value, enumOptions, false, optionValueFormat, '')}
+  onChange={(event) => onChange(enumOptionValueDecoder(event.target.value, enumOptions, optionValueFormat, emptyValue))}
+>
+  {enumOptions.map((option, index) => (
+    <option
+      key={domValues[index]}
+      value={domValues[index]}
+      disabled={enumOptionsIsDisabled(option.value, enumDisabled)}
+    >
+      {option.label}
+    </option>
+  ))}
+</select>
```

#### Verify

- Your widget compiles without casts to `any`.
- Selecting an object or array option writes that value to the form data, and the select shows it as selected.

### EnumValue includes null, objects and arrays

- packages: `@rjsf/utils`
- uses: `typescript`, `custom-widgets`
- schema: `any`
- affects: `code`
- related: [enum-option-value-is-unknown](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/enum-option-value-is-unknown.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/enum-value-type-includes-null-objects-and-arrays.md

`EnumValue`, the entry type of `ui:enumOrder`, `ui:enumDisabled` and `optgroups`, was `string | number | boolean` and now also allows `null` and objects. Handle or narrow those where you read entries, and remove casts you added to list them.

#### Detect

- In a custom widget or helper: code that reads `options.enumDisabled`, `options.enumOrder` or `optgroups` entries as primitives, such as `value.toString()`.
- In the type checker: `TS18047: 'value' is possibly 'null'.`, or, after narrowing out `null`, an error such as `TS2339: Property 'toUpperCase' does not exist on type 'string | object'.`
- In your `uiSchema`: a cast such as `as unknown as EnumValue` added to list a `null`, object or array value.

#### Change

`EnumValue` is now `string | number | boolean | null | object` ([#5392](https://github.com/rjsf-team/react-jsonschema-form/issues/5392)). Code that writes those lists still compiles. Handle `null`, objects and arrays where you read one, or narrow it first:

```diff
- const disabled = options.enumDisabled?.map((value) => value.toString());
+ const disabled = options.enumDisabled?.map((value) => enumOptionValueLabel(value));
```

[`enumOptionValueLabel()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#enumoptionvaluelabel) spells an object or array out as JSON, where `String()` gives `[object Object]` or joins an array's items. Remove a cast you added to list one of the new value kinds.

#### Verify

- Your widget compiles without casts and shows a readable label for every kind of value.

### An array of item errors is keyed by index

- packages: `@rjsf/core`
- uses: `form-props`, `custom-templates`, `custom-fields`
- schema: `arrays`
- affects: `code`, `data`
- related: [typed-error-schema-matches-the-error-tree](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/typed-error-schema-matches-the-error-tree.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/error-schema-array-items-keyed-by-index.md

An array of item errors in `extraErrors`, a field raise or `customValidate` is now handled as an object keyed by index, and the `errorSchema` RJSF passes on keys items the same way. Read such a node by index instead of with `.map()` or `.length`.

#### Detect

- In your `onChange`, `onSubmit`, template or field code: the `errorSchema` node of an array field read as an array, such as `errorSchema.tags.map(...)` or `errorSchema.tags.length`.
- In your `extraErrors`, a field's raise or a `customValidate` result: an array holding the errors of an array field's items, which an untyped error schema still accepts.

#### Change

RJSF now handles an array of item errors as the object keyed by index, so its errors are listed, block the submit and reach `onError` ([#3827](https://github.com/rjsf-team/react-jsonschema-form/issues/3827)). The `errorSchema` passed to `onChange`, `onSubmit` and the templates keys those items by index as well.

Read the node by index:

```diff
-const tagMessages = errorSchema.tags?.map((item) => item?.__errors);
+const tagMessages = Object.values(errorSchema.tags ?? {}).map((item) => item?.__errors);
```

A typed error schema has to key the items by index too; see [A typed ErrorSchema matches the tree RJSF builds](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/typed-error-schema-matches-the-error-tree.md).

#### Verify

- Item errors you supply as an array show on the matching items, appear in the error list, block submit and reach `onError`.
- Code that reads an array field's error node finds the item errors under the keys `0`, `1` and so on.

### Form no longer takes an update strategy prop, and shouldRender is removed

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `form-props`, `utils-api`, `typescript`
- schema: `any`
- affects: `code`
- warning: `removed-form-prop`
- codemod: `form-props`
- related: [form-props-need-stable-references](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/form-props-need-stable-references.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/experimental-component-update-strategy-removed.md

`Form` and `SchemaField` now compare props shallowly, so `experimental_componentUpdateStrategy`, `shouldRender()`, `shallowEquals()` and `ComponentUpdateStrategy` are gone. Remove the prop, extend `PureComponent`, and use `shallowEqual` from `fast-equals`.

#### Detect

- In your code: `experimental_componentUpdateStrategy` passed to `<Form>` or read from `globalFormOptions`.
- In your imports from `@rjsf/utils`: `shouldRender`, `shallowEquals` or the `ComponentUpdateStrategy` type.
- In the type checker: `TS2305: Module '"@rjsf/utils"' has no exported member 'shouldRender'.`, and the same for `shallowEquals` and `ComponentUpdateStrategy`.
- In development, the console shows a warning ending in `[removed-form-prop]` for a form passed `experimental_componentUpdateStrategy`. [`setWarningOptions()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#setwarningoptions) can make it throw.

#### Change

`Form` and `SchemaField` now compare their props shallowly, as `React.memo` does, and keep the references of unchanged data across changes so that comparison is enough.

- Remove `experimental_componentUpdateStrategy` from `<Form>` and from any `globalFormOptions` read of it.
- Replace `shouldRender(this, nextProps, nextState)` in a class component's `shouldComponentUpdate` by extending `PureComponent`, which makes the same comparison.
- Replace `shallowEquals` with `shallowEqual` from `fast-equals`.

```diff
-import { shouldRender } from '@rjsf/utils';
-class MyField extends Component<FieldProps> {
-  shouldComponentUpdate(nextProps: FieldProps, nextState: unknown) {
-    return shouldRender(this, nextProps, nextState);
-  }
+class MyField extends PureComponent<FieldProps> {
```

#### Verify

- Your code compiles with none of the removed names.
- The form still re-renders when your props change. Props that hold functions need stable references; see [Form props that hold functions need stable references](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/form-props-need-stable-references.md).
- The `removed-form-prop` warning no longer names `experimental_componentUpdateStrategy`.

### The experimental_ and Experimental_ prefixes are dropped

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `form-props`, `typescript`, `utils-api`
- schema: `any`
- affects: `code`
- warning: `removed-form-prop`
- codemod: `renames`
- related: [schema-functions-take-schema-context](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/schema-functions-take-schema-context.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/experimental-prefix-dropped.md

The `experimental_defaultFormStateBehavior` and `experimental_customMergeAllOf` props and three `Experimental_` types from `@rjsf/utils` lost their prefix. Rename them in your props, imports and schema function calls.

#### Detect

- In your code: `experimental_defaultFormStateBehavior` or `experimental_customMergeAllOf` passed to a `Form`. The type checker reports `TS2322` with `Property 'experimental_defaultFormStateBehavior' does not exist on type 'IntrinsicAttributes & FormProps<…>'`.
- In your imports: `Experimental_DefaultFormStateBehavior`, `Experimental_ArrayMinItems` or `Experimental_CustomMergeAllOf` from `@rjsf/utils`. The type checker reports `TS2305: Module '"@rjsf/utils"' has no exported member 'Experimental_DefaultFormStateBehavior'`.
- In your calls to `@rjsf/utils` schema functions such as `getDefaultFormState`, `retrieveSchema` or `createSchemaUtils`: an `experimental_defaultFormStateBehavior` or `experimental_customMergeAllOf` argument.
- In development, the console shows a warning ending in `[removed-form-prop]` for a form passed `experimental_defaultFormStateBehavior` or `experimental_customMergeAllOf`. [`setWarningOptions()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#setwarningoptions) can make it throw.

#### Change

These features are no longer experimental, and the prefix has been dropped from their names:

| Old name                                                      | New name                             |
| ------------------------------------------------------------- | ------------------------------------ |
| `FormProps.experimental_defaultFormStateBehavior`             | `FormProps.defaultFormStateBehavior` |
| `FormProps.experimental_customMergeAllOf`                     | `FormProps.customMergeAllOf`         |
| `Experimental_DefaultFormStateBehavior` (type, `@rjsf/utils`) | `DefaultFormStateBehavior`           |
| `Experimental_ArrayMinItems` (type, `@rjsf/utils`)            | `ArrayMinItems`                      |
| `Experimental_CustomMergeAllOf` (type, `@rjsf/utils`)         | `CustomMergeAllOf`                   |

```diff codemod
-import type { Experimental_DefaultFormStateBehavior } from '@rjsf/utils';
+import type { DefaultFormStateBehavior } from '@rjsf/utils';

 <Form
   schema={schema}
   validator={validator}
-  experimental_defaultFormStateBehavior={behavior}
-  experimental_customMergeAllOf={mergeAllOf}
+  defaultFormStateBehavior={behavior}
+  customMergeAllOf={mergeAllOf}
 />
```

The matching parameters of the `@rjsf/utils` schema functions were renamed the same way and are now members of the `SchemaContext` those functions take; see [@rjsf/utils schema functions take a SchemaContext in place of the validator](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/schema-functions-take-schema-context.md).

#### Verify

Your code type-checks with no `experimental_` or `Experimental_` names left, and the form fills defaults and merges `allOf` as it did before.

The `removed-form-prop` warning no longer names `experimental_defaultFormStateBehavior` or `experimental_customMergeAllOf`.

### FieldProps and WidgetProps reject props they do not declare

- packages: `@rjsf/utils`
- uses: `typescript`, `custom-fields`, `custom-widgets`
- schema: `any`
- affects: `code`
- related: [base-input-template-props-reject-extra-attributes](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/base-input-template-props-reject-extra-attributes.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/field-and-widget-props-reject-undeclared-props.md

`FieldProps` and `WidgetProps` used to accept any extra prop as `any` and now accept only the props they declare. Declare a prop of your own by intersection, under a name RJSF doesn't already use.

#### Detect

- In your code: a custom field or widget that destructures a prop of its own from `FieldProps` or `WidgetProps`.
- In your code: JSX that passes a field or widget a prop its props type doesn't declare.
- The type checker reports `Property 'myProp' does not exist on type 'FieldProps<…>'.` for the read, or TS2322 (`… is not assignable to type …`) for the extra prop you pass.

#### Change

`FieldProps` and `WidgetProps` no longer accept props they don't declare. They declare the ones RJSF passes: on `FieldProps` the additional-property callbacks `onKeyRename`, `onKeyRenameBlur` and `onRemoveProperty`, `propertyNamesEnum`, an array item's `index` and a `oneOf`/`anyOf` field's `options`; on `WidgetProps` `errorSchema`, `time` and `autocomplete`. A field or widget that takes props of its own declares them, and passing one an undeclared prop is a type error:

```diff
-function MyField({ myProp }: FieldProps) {
+function MyField({ myProp }: FieldProps & { myProp?: string }) {
```

Give a prop of your own a name these props don't declare. The `&` intersects with a declared prop rather than replacing it, so `FieldProps & { options: MyConfig }` gives `options: S[] & MyConfig`, which can't be passed without a cast.

The registry's `BaseInputTemplate` has the same rule for input attributes, see [BaseInputTemplateProps rejects input attributes it does not declare](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/base-input-template-props-reject-extra-attributes.md).

#### Verify

- The type checker accepts your fields and widgets and the JSX that renders them.
- None of your own prop names collide with a declared prop.

### FieldTemplateProps requires keyName

- packages: `@rjsf/core`
- uses: `typescript`, `custom-fields`, `custom-templates`
- schema: `any`
- affects: `code`
- related: [custom-wrap-if-additional-template-reads-key-name](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-wrap-if-additional-template-reads-key-name.md), [custom-templates-take-error-state-from-has-errors](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-templates-take-error-state-from-has-errors.md), [custom-field-template-forwards-property-names-enum](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-field-template-forwards-property-names-enum.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/field-template-props-requires-key-name.md

`FieldTemplateProps` and `WrapIfAdditionalTemplateProps` have a new required `keyName`, the property name without the label decoration. Supply it wherever you build those props yourself.

#### Detect

- In your code: an object of `FieldTemplateProps` or `WrapIfAdditionalTemplateProps` you build yourself, such as in a custom field that renders a `FieldTemplate`.
- In your code: a custom `FieldTemplate` that lists the props it forwards to `WrapIfAdditionalTemplate` one by one.
- In the type checker: `Property 'keyName' is missing in type '{ schema: JSONSchema7; … }' but required in type '{ fieldPath: FieldPath; id: string; … }'.`, under a `TS2322` assignment error or a `TS2769` "No overload matches this call." on the JSX element.

#### Change

`keyName: string` is the name of the field's property in its parent object. It carries none of the decoration `label` may have, such as a `ui:title` or the `(deprecated)` marker the default `deprecatedHandling` appends, so an `additionalProperties` key is read and renamed from the real key. Rendering a `FieldTemplate` is unchanged. Supply it where you build the props:

```diff
 <FieldTemplate
   {...templateProps}
   label={label}
+  keyName={name}
 />
```

A `FieldTemplate` that forwards props one by one also forwards `hasErrors` ([Custom templates take their error state from hasErrors](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-templates-take-error-state-from-has-errors.md)) and `propertyNamesEnum` ([A custom FieldTemplate handles propertyNamesEnum](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-field-template-forwards-property-names-enum.md)).

#### Verify

- Your code compiles, and an additional property's key input shows and renames the real key.

### FieldTemplateProps.rawHelp can be a React element

- packages: `@rjsf/core`
- uses: `custom-templates`, `typescript`
- schema: `any`
- affects: `code`
- codemod: `flag`
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/field-template-raw-help-can-be-an-element.md

`rawHelp` used to be a `string` and `undefined` for an element `ui:help`; it is now `string | ReactElement`. Narrow it before using it as a string, and destructure it out before spreading props onto a DOM node.

#### Detect

- In your custom `FieldTemplate`: `rawHelp` used as a `string`, such as `rawHelp.length`, in a template literal, or passed to a `string`-typed prop.
- In the type checker: `TS2339: Property 'length' does not exist on type 'string | ReactElement<unknown, string | JSXElementConstructor<any>>'.`, or `TS2322: Type 'string | ReactElement<unknown, string | JSXElementConstructor<any>>' is not assignable to type 'string'.`
- In your custom `FieldTemplate`: leftover props spread onto a DOM node, which renders `rawhelp="[object Object]"` for an element `ui:help`.

#### Change

`rawHelp` carries whatever `ui:help` resolved to, so a `FieldTemplate` gating on `{rawHelp && help}` now renders an element help too. A string `ui:help` is unaffected. Narrow it where you need a string, to recover the old value exactly:

```diff
-const helpText = rawHelp;
+const helpText = typeof rawHelp === 'string' ? rawHelp : undefined;
```

Destructure `rawHelp` out of the props you spread onto a DOM node. React warns about the unrecognized prop either way, but an element renders as `rawhelp="[object Object]"`.

#### Verify

- Your template compiles, a field with an element `ui:help` shows it, and the DOM carries no `rawhelp` attribute.

### A custom FieldTemplate, ObjectFieldTemplate or ArrayFieldTemplate draws what the plan hands it

- packages: `@rjsf/core`
- uses: `custom-templates`
- schema: `any`
- affects: `code`, `appearance`
- codemod: `flag`
- related: [display-label-raw-errors-hide-label-deprecated](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/display-label-raw-errors-hide-label-deprecated.md), [array-field-item-display-label-follows-plan](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/array-field-item-display-label-follows-plan.md), [required-array-widget-needs-min-items](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/required-array-widget-needs-min-items.md), [any-of-one-of-field-labelled-once-by-its-template](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/any-of-one-of-field-labelled-once-by-its-template.md), [label-and-title-ids-move-to-spans](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/label-and-title-ids-move-to-spans.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/field-template-reads-the-presentation-plan.md

`displayLabel` is now true only where the template draws the label, and the description, help, errors and `*` follow the field's plan. Draw the label from `templateDrawsLabel()`, mark it from `templateMarksRequired()` and render what you are handed.

#### Detect

- A custom `FieldTemplate` in your code that tests `displayLabel` before rendering the label, `description` or `rawDescription`, or reads `ui:description` or `ui:help` from the `uiSchema` to decide what to render.
- A custom `FieldTemplate` that draws the `*` from `required`, or gives its label `htmlFor={id}`.
- A custom `ObjectFieldTemplate` or `ArrayFieldTemplate` that reads `required` for anything other than marking its heading.
- On the rendered page, descriptions your template used to show are missing under `@rjsf/mui`, `@rjsf/fluentui-rc`, `@rjsf/chakra-ui` or `@rjsf/mantine`, or a description, help text or error list shows twice.

#### Change

Each field now reaches its template with a `presentation` plan that says who draws its label, description, help and errors; see [displayLabel, rawErrors, hideLabel and getDisplayLabel are deprecated for the field plan](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/display-label-raw-errors-hide-label-deprecated.md).

`displayLabel` is now true only where the template draws the label. In a theme whose widgets draw their own label, as `@rjsf/mui`'s, `@rjsf/fluentui-rc`'s, `@rjsf/chakra-ui`'s and `@rjsf/mantine`'s do, it is false for nearly every field, so a custom `FieldTemplate` there should no longer gate the description on it. Decide whether to draw the label through [`templateDrawsLabel()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#templatedrawslabel), which reads the plan and falls back to `displayLabel` only for a template rendered without one.

`description` and `rawDescription`, `help` and `rawHelp`, and `errors` are handed to the template only where it draws them. Render them when they are present instead of deciding again from `displayLabel` or the `uiSchema`. `@rjsf/core`'s template checks [`templateDrawsDescription()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#templatedrawsdescription) before the description, which reads the plan and falls back to `displayLabel` without one.

`required` still says whether the field is required. A template drawing the label marks it from `presentation.label.requiredMarker`, as `@rjsf/core`'s does, or through [`templateMarksRequired()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#templatemarksrequired), which reads it and falls back to `required` without a plan. The plan leaves the `*` off:

- a checkbox, or a widget its theme declares `uncheckedIsFalse`, whose schema doesn't demand `true`, unless `ui:required: true` asks for it while it holds no value ([#5388](https://github.com/rjsf-team/react-jsonschema-form/issues/5388));
- an array rendered as one widget, such as a group of checkboxes or a multiple select, holding `[]` while its schema has no `minItems` of at least 1 ([#5573](https://github.com/rjsf-team/react-jsonschema-form/issues/5573), [#5744](https://github.com/rjsf-team/react-jsonschema-form/issues/5744)); see [A required checkbox group, multiple select, file input or array widget needs minItems to show as required](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/required-array-widget-needs-min-items.md);
- the selected option of a required `anyOf`/`oneOf` field, whose one `*` is on the field's own label; see [An anyOf or oneOf field is labelled once by its own template](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/any-of-one-of-field-labelled-once-by-its-template.md).

A template drawing the label gives it the `for` that [`templateLabelFor()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#templatelabelfor) gives, as `@rjsf/core`'s does. That is none where `presentation.control.attributes['aria-labelledby']` is set: that control, such as the wrapper of a group of radios or checkboxes, is one a `for` can't name, so it is named through the label's `presentation.label.id`. Put that id on the label's text; [Title and label ids move to a span](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/label-and-title-ids-move-to-spans.md) shows the markup `@rjsf/core` renders.

```diff
- {displayLabel && (
-   <label htmlFor={id}>
-     {label}
-     {required && '*'}
-   </label>
- )}
- {displayLabel && rawDescription ? description : null}
+ {templateDrawsLabel(props) && (
+   <label htmlFor={templateLabelFor(props)}>
+     <span id={presentation?.label.id}>{label}</span>
+     {templateMarksRequired(props) && '*'}
+   </label>
+ )}
+ {templateDrawsDescription(props) && description}
```

`ObjectFieldTemplate`'s and `ArrayFieldTemplate`'s `required` now says whether the heading they draw is marked, so it is `false` for an object or array that is the selected option of a required `anyOf`/`oneOf` field ([#5573](https://github.com/rjsf-team/react-jsonschema-form/issues/5573)). A template using it for anything else reads whether the field is required from the schema instead.

#### Verify

- Each field shows its description, help and errors once, in every theme you use the template with.
- Your template's `*` matches `@rjsf/core`'s: none on a checkbox whose schema doesn't demand `true`, or on an empty group of checkboxes with no `minItems`.
- A radio or checkboxes group's label has no `for`, and `getByRole('radiogroup', { name: 'Color' })` finds the group by the label's text.
- A class or `aria-required` your `ObjectFieldTemplate` or `ArrayFieldTemplate` sets for a required field still applies to an object or array that is a required field's selected option.

### Fields and templates receive fieldPath and id instead of a fieldPathId object

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `custom-fields`, `custom-templates`, `typescript`
- schema: `any`
- affects: `code`
- codemod: `field-path`
- related: [tofieldpathid-and-usedeepcomparememo-removed](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/tofieldpathid-and-usedeepcomparememo-removed.md), [change-event-has-no-fieldpathid](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/change-event-has-no-fieldpathid.md), [ids-cant-collide-or-split-an-id-list](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ids-cant-collide-or-split-an-id-list.md), [onchange-error-schema-is-the-field-own-errors](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/onchange-error-schema-is-the-field-own-errors.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/fieldpathid-prop-is-fieldpath-and-id.md

Fields and templates used to get a `fieldPathId` object, and a field's `onChange` took a path list. Read the `fieldPath` and `id` strings instead, pass `fieldPath` to `onChange` and pass string ids to helpers such as `titleId()`.

#### Detect

- In your custom fields and templates: `fieldPathId`, `fieldPathId.$id`, `fieldPathId.path` or `fieldPathId.name` read from props.
- In your code: a `childFieldPathId` prop passed to `ObjectField` or `ArrayField`.
- In your code: `titleId()`, `descriptionId()`, `helpId()`, `errorId()`, `examplesId()`, `buttonId()` or `optionalControlsId()` called with a `fieldPathId` object.
- In your custom fields: an `onChange(newValue, fieldPathId.path, …)` call, or any call to a `FieldProps['onChange']` whose second argument is an array of path segments.
- The type checker reports `TS2339: Property 'fieldPathId' does not exist on type 'FieldProps<unknown, JSONSchema7, object>'` (or the template's props type) on the props, and rejects a `FieldPathList` passed where a `FieldPath` is expected. In JavaScript `fieldPathId` is `undefined`, so reading `fieldPathId.$id` throws a `TypeError`.

#### Change

Field identity is now two primitive strings.

- `fieldPath` is a `FieldPath` such as `friends[0].firstName` and says where the data lives. It drives `onChange` writes. Property names are separated by `.`, array indexes are bracketed, and `\ . [ ]` inside a property name are backslash-escaped. The root form is the empty string, exported as `ROOT_FIELD_PATH`.
- `id` is the DOM id such as `root_friends_0_firstName` and says what the element is called. It drives `htmlFor`, focus and accessibility attributes. Some ids differ from v6, as [Some rendered ids change so they cannot collide or split an id list](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ids-cant-collide-or-split-an-id-list.md) describes.

`FieldProps` and `FieldTemplateProps` receive both. `ArrayFieldTemplate`, `ArrayFieldTitleTemplate`, `ArrayFieldDescriptionTemplate`, `ArrayFieldItemButtonsTemplate`, `CyclicSchemaExpandTemplate`, `FieldErrorTemplate`, `FieldHelpTemplate`, `ObjectFieldTemplate` and `UnsupportedFieldTemplate` receive `id` instead of `fieldPathId`. Widgets and the other templates, such as `TitleFieldTemplate`, `DescriptionFieldTemplate`, `WrapIfAdditionalTemplate` and `BaseInputTemplate`, never received `fieldPathId` and have nothing to change here. The id helpers accept only a `string` id:

```diff codemod
 import { titleId } from '@rjsf/utils';

-const { fieldPathId } = props;
-const label = <label htmlFor={fieldPathId.$id}>{title}</label>;
-const heading = <h2 id={titleId(fieldPathId)}>{title}</h2>;
+const { id } = props;
+const label = <label htmlFor={id}>{title}</label>;
+const heading = <h2 id={titleId(id)}>{title}</h2>;
```

`FieldProps['onChange']` takes the `FieldPath` string instead of a `FieldPathList`. Forward the `fieldPath` prop the field already holds, and its `id`:

```diff
-onChange(newValue, fieldPathId.path, ownErrors, fieldPathId.$id);
+onChange(newValue, fieldPath, ownErrors, id);
```

`ownErrors` stands for the errors the field itself raises, not the `errorSchema` prop it was given. See [The errorSchema passed to onChange holds only the field's own errors](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/onchange-error-schema-is-the-field-own-errors.md).

Drop the `childFieldPathId` prop you passed to `ObjectField` or `ArrayField`. The `fieldPath` the child gets already addresses its data.

`FieldPath` is a branded `string`, so the compiler rejects a plain string, such as a DOM id, where a `FieldPath` is expected. A `FieldPath` is still accepted wherever a `string` is. To build or take apart a path yourself, see [toFieldPathId(), the FieldPathId type and useDeepCompareMemo() are removed](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/tofieldpathid-and-usedeepcomparememo-removed.md).

#### Verify

- The type checker reports no `fieldPathId` or `childFieldPathId` error, and accepts every `onChange` call.
- Your fields' labels, titles and descriptions render the ids RJSF's own fields produce for them. Compare the rendered `id` and `htmlFor` attributes, or your DOM snapshots.
- An edit in a custom field updates the value at that field's place in `formData`.

### findSelectedOptionInXxxOf returns the closest option when the options have no discriminator

- packages: `@rjsf/utils`
- uses: `utils-api`
- schema: `any-of-one-of`
- affects: `code`
- codemod: `flag`
- related: [schema-functions-take-schema-context](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/schema-functions-take-schema-context.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/find-selected-option-returns-closest-option.md

For options with no discriminator, `findSelectedOptionInXxxOf()` used to return `undefined` unless the data held a declared `default` or `const`, and now returns the closest matching option. Check that option for what you want, or name a `discriminator`.

#### Detect

- Your code calls `schemaUtils.findSelectedOptionInXxxOf()` (or the standalone `findSelectedOptionInXxxOf()`) on `anyOf`/`oneOf` options that declare no `discriminator`.
- That code treats an `undefined` result as "no option is selected".

#### Change

`findSelectedOptionInXxxOf()` returned `undefined` for options with no discriminator unless the data held the value of a `default` or `const` one of them declared ([#5392](https://github.com/rjsf-team/react-jsonschema-form/issues/5392)). It now returns the option `getClosestMatchingOption()` picks for the data, as `MultiSchemaField` does, and no longer reads `fallbackField`. With no data that is the first option. A tie goes to the first option the data matches, or to the first option when it matches none.

Code that read `undefined` as "no option is selected" now gets an option, so look for what you want in that option:

```diff
 const option = schemaUtils.findSelectedOptionInXxxOf(schema, 'a', 'anyOf', formData);
-if (option) {
+if (option?.properties?.a) {
```

Options told apart by the value of a property should name that property as their `discriminator`, the only property read by value now.

The standalone function's signature also changed; see [@rjsf/utils schema functions take a SchemaContext in place of the validator](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/schema-functions-take-schema-context.md).

#### Verify

- Options with a `discriminator` read as before, so a value none of them holds still selects nothing.
- Your code takes the branch you expect for empty data, which now yields the first option.

### FormContextType is object, so formContext keys must be named

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `typescript`, `custom-fields`, `custom-widgets`, `custom-templates`, `ui-schema`
- schema: `any`
- affects: `code`
- related: [form-data-type-defaults-to-unknown](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/form-data-type-defaults-to-unknown.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/form-context-type-is-object.md

`FormContextType`, the constraint and default of every `F`, was `Record<string, any>` and is now `object`. Name the keys you read as optional, or take your context type as `F`.

#### Detect

- In your code: a component that reads a key of `formContext` or `registry.formContext` without naming the context type.
- In your uiSchema: a dynamic `items` callback that reads a key of its `formContext` argument.
- The type checker reports `Property 'locale' does not exist on type '{}'.` (TS2339) on that read.

#### Change

`FormContextType` is `object`, so any object, an `interface` included, can be a form context. A component generic over the context, or left on the default `object`, names the keys it reads, each optional, since `object` promises none:

```diff
-const { locale } = registry.formContext;
+const { locale }: { locale?: string } = registry.formContext;
```

A dynamic `uiSchema.items` callback gets the context as `F` too, so one that reads a key passes its context type to `UiSchema`:

```diff
-const uiSchema: UiSchema = {
+const uiSchema: UiSchema<unknown, RJSFSchema, { isAdmin?: boolean }> = {
   items: (_itemData, _index, formContext) => (formContext?.isAdmin ? adminItem : userItem),
 };
```

A key computed at runtime, such as a field's `id`, is read from a member typed as a record:

```diff
-const label = registry.formContext.labels[id];
+const { labels = {} }: { labels?: Record<string, string> } = registry.formContext;
+const label = labels[id];
```

A context that is itself keyed that way can't be annotated as a record, since `object` isn't assignable to one; the component takes it as `F`:

```diff
-function IdField({ id, registry }: FieldProps) {
+function IdField({ id, registry }: FieldProps<unknown, RJSFSchema, Record<string, string>>) {
   const label = registry.formContext[id];
```

A component that knows the context type takes it as `F`, as in `FieldProps<MyData, RJSFSchema, MyContext>`, and reads its keys directly. The annotations above compile only for a context that is generic or the default `object`; on a known context they fail unless the two types share a key.

Under `@rjsf/antd`, a component generic over the context, or on the default, can annotate with the exported `AntdFormContext` to read the theme's options, whose `rowGutter` is what antd's `Row` takes. A known context extends it, as in `interface MyContext extends AntdFormContext`, and its keys are read directly.

The defaults of the other generics changed too, see [Form data defaults to unknown](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/form-data-type-defaults-to-unknown.md).

#### Verify

- The type checker accepts every read of a context key.
- Nothing changes at runtime: `formContext` holds the same object you pass to `Form`.

### Form data is deep-frozen in development

- packages: `@rjsf/core`
- uses: `form-props`
- schema: `any`
- affects: `code`
- related: [callback-form-data-and-retrieved-schemas-are-shared](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/callback-form-data-and-retrieved-schemas-are-shared.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/form-data-is-frozen-in-development.md

In development, the `formData` passed to `onChange` and the object you pass the form as `initialFormData` or `formData` are now deep-frozen, so mutating them throws. Change a copy of the data instead of mutating it in place.

#### Detect

- Code that mutates `event.formData` in an `onChange` handler, for example `event.formData.name = 'x'`.
- Code that keeps mutating the object you passed as `initialFormData` or `formData`, such as v6's `this.state.data.address.city = 'x'`.
- The browser console or a test in development: a `TypeError` saying a property can't be assigned on a frozen or read-only object.

#### Change

In development the `formData` passed to `onChange` is deep-frozen, so mutating it throws instead of silently corrupting your state. Only plain objects and arrays are frozen. The object you pass the form, `initialFormData` or `formData`, is frozen too from the form's first edit, validation, submit or reset on, since the form's data shares it. All of it is frozen except the objects and arrays the form filled a default into, which it copied. Change a copy instead:

```diff
 const onChange = ({ formData }) => {
-  formData.address.city = 'x';
-  setData(formData);
+  setData({ ...formData, address: { ...formData.address, city: 'x' } });
 };
```

For retrieved schemas shared with callbacks, see [Callback form data and retrieved schemas are shared](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/callback-form-data-and-retrieved-schemas-are-shared.md).

#### Verify

- No `TypeError` about a frozen object in development.
- The data you store changes only through copies, and the form shows the values you set.

### Form data defaults to unknown and form context to FormContextType instead of any

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `typescript`
- schema: `any`
- affects: `code`
- related: [form-context-type-is-object](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/form-context-type-is-object.md), [bare-ui-schema-rejects-record-data](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/bare-ui-schema-rejects-record-data.md), [form-ref-needs-form-data-type](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/form-ref-needs-form-data-type.md), [bare-formprops-rejects-typed-handlers](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/bare-formprops-rejects-typed-handlers.md), [change-event-form-data-undefined-for-scalar-root](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/change-event-form-data-undefined-for-scalar-root.md), [validator-type-takes-schema-type-first](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/validator-type-takes-schema-type-first.md), [with-theme-returns-a-themed-form](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/with-theme-returns-a-themed-form.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/form-data-type-defaults-to-unknown.md

The form-data generic `T` now defaults to `unknown` and the form-context generic `F` to `FormContextType` instead of `any`. Pass your data type as the type argument, or narrow the value before reading it.

#### Detect

- The type checker reports `'formData' is of type 'unknown'.` (TS18046) where your code reads `formData` from an `IChangeEvent`, `FieldProps`, `WidgetProps`, a template's props or a `customValidate` callback written without a type argument.
- In your code: `IChangeEvent`, `FieldProps`, `WidgetProps`, `CustomValidator` or a `*TemplateProps` type used bare, with code that reads into the data.
- In your code: `SchemaUtilsType<T, S>` with two type arguments, written out by hand for a `Registry`'s `schemaUtils`.

#### Change

The RJSF generics are `<T, S, F>`: the form data, the schema and the form context. `T` and `F` used to default to `any`, so anything read out of `formData` was unchecked however far it travelled. They now default to `unknown` and `FormContextType`. `FormContextType` is `object`, so reading a key of an untyped `formContext` is a type error too; see [FormContextType is object, so formContext keys must be named](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/form-context-type-is-object.md).

The form data now arrives as `unknown`, so name its type or narrow it. Naming the type is preferred:

```diff
-const onChange = ({ formData }: IChangeEvent) => save(formData.name);
+const onChange = ({ formData }: IChangeEvent<MyData>) => save(formData.name);
```

Narrow it when the data really is unknown at that point:

```diff
-function MyField({ formData }: FieldProps) {
-  return <input value={formData} />;
+function MyField({ formData }: FieldProps) {
+  return <input value={typeof formData === 'string' ? formData : ''} />;
 }
```

A custom validator receives `unknown` for the same reason:

```diff
-const customValidate = ({ pass1, pass2 }, errors) => {
+const customValidate: CustomValidator<MyData> = (formData, errors) => {
+  const { pass1, pass2 } = formData ?? {};
   if (pass1 !== pass2) {
     errors.pass2?.addError("Passwords don't match");
   }
   return errors;
 };
```

`Registry.schemaUtils` is now `SchemaUtilsType<T, S, F>` rather than `SchemaUtilsType<T, S>`. If you wrote that type out by hand, add the third argument:

```diff
-const schemaUtils: SchemaUtilsType<MyData, RJSFSchema> = registry.schemaUtils;
+const schemaUtils: SchemaUtilsType<MyData, RJSFSchema, MyFormContext> = registry.schemaUtils;
```

#### Verify

The type checker reports no `is of type 'unknown'` error on form data. Nothing changes at runtime. These keep working without a change:

- `Form<MyData>`, `FieldProps<MyData>` and `IChangeEvent<MyData>` behave as before, apart from `IChangeEvent.formData`; see [IChangeEvent.formData and getFormData() include undefined for a scalar root](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/change-event-form-data-undefined-for-scalar-root.md).
- `Form` infers `T` from `formData` or `initialFormData` when you pass it, so `<Form formData={data} onChange={…} />` types the handler with no type argument. With no data passed, `T` comes from the other props, so a typed `onSubmit` still types the form.
- Values annotated without a type argument still fit a typed form and don't change what it infers: a `const uiSchema: UiSchema = …`, a `CustomValidator` or `ErrorTransformer`, a handler taking a bare `IChangeEvent`, and a widget, field or template written against the bare props (`function MyWidget(props: WidgetProps)`, class components included). Component slots check their props bivariantly, the way React checks event handlers.
- The exception is a bare `UiSchema` for data with a narrow string index signature such as `Record<string, string>`; see [A bare UiSchema no longer fits a form whose data has a narrow index signature](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/bare-ui-schema-rejects-record-data.md).
- The validators and the theme exports were retyped to keep working with a typed form; see [ValidatorType and customizeValidator() take the schema as their first type argument](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/validator-type-takes-schema-type-first.md) and [withTheme() returns a ThemedForm](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/with-theme-returns-a-themed-form.md).
- A ref needs its own type argument; see [A bare FormRef types the form data as unknown](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/form-ref-needs-form-data-type.md). A typed handler doesn't fit a bare `FormProps`; see [A typed handler no longer fits a bare FormProps](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/bare-formprops-rejects-typed-handlers.md).

### Form.getRegistry is now the buildRegistry export

- packages: `@rjsf/core`
- uses: `custom-fields`, `custom-widgets`, `custom-templates`
- schema: `any`
- affects: `code`
- codemod: `renames`
- related: [get-test-registry-moved-to-core-testing](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/get-test-registry-moved-to-core-testing.md), [get-default-registry-removed](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/get-default-registry-removed.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/form-get-registry-is-build-registry.md

The static `Form.getRegistry()` is removed and its logic is now the standalone `buildRegistry()` export of `@rjsf/core`. Call `buildRegistry(props, schema, schemaUtils)`, or use the `registry` prop inside a component.

#### Detect

- `Form.getRegistry(` in your code.
- Type checker: `Property 'getRegistry' does not exist on type '<T = unknown, S extends StrictRJSFSchema = StrictRJSFSchema, F extends FormContextType = object>(props: FormProps<T, S, F>) => Element'.` (TS2339) on that call.

#### Change

`getRegistry()` was a `static` on the `Form` class. It is now `buildRegistry()`, exported from `@rjsf/core`, and it takes the same arguments:

```diff codemod
-import Form from '@rjsf/core';
+import { buildRegistry } from '@rjsf/core';

-const registry = Form.getRegistry(props, schema, schemaUtils);
+const registry = buildRegistry(props, schema, schemaUtils);
```

Most code never needs it. Inside a field, widget or template, use the `registry` prop you already receive. It is the registry the `Form` rendered with, including its real `schemaUtils`.

To build a registry for a test, use `getTestRegistry()` from `@rjsf/core/testing`, see [getTestRegistry moved to @rjsf/core/testing](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/get-test-registry-moved-to-core-testing.md). For the core component dictionaries alone, use `generateTheme()`, see [getDefaultRegistry is removed](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/get-default-registry-removed.md).

#### Verify

- The type checker no longer reports `getRegistry` on `Form`.
- The registry your code builds holds the same fields, widgets and templates as before.

### The Form omitExtraData() instance method is removed

- packages: `@rjsf/core`
- uses: `form-ref`
- schema: `any`
- affects: `code`
- codemod: `form-props`
- related: [omit-extra-data-submit-keeps-the-omitted-data](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/omit-extra-data-submit-keeps-the-omitted-data.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/form-omit-extra-data-method-removed.md

The deprecated `Form.omitExtraData()` instance method has been removed. Call `SchemaUtils.omitExtraData(schema, formData)` instead, from `createSchemaUtils` or the `registry.schemaUtils` your components receive.

#### Detect

- Your code calls `omitExtraData()` on a ref to `Form`; the type checker reports `error TS2339: Property 'omitExtraData' does not exist on type 'FormRef<…>'.`

#### Change

The `Form.omitExtraData()` instance method, deprecated in a prior release, has been removed. Use `SchemaUtils.omitExtraData(schema, formData)` instead. Build one with `createSchemaUtils`, or use the `registry.schemaUtils` your fields, widgets and templates already receive:

```diff
-const trimmed = formRef.current.omitExtraData(formData);
+const schemaUtils = createSchemaUtils({ validator }, schema);
+const trimmed = schemaUtils.omitExtraData(schema, formData);
```

#### Verify

- The trimmed data matches what the method used to return.

### Form props that hold functions or components need stable references

- packages: `@rjsf/core`
- uses: `form-props`, `custom-widgets`, `custom-fields`, `custom-templates`
- schema: `any`
- affects: `code`, `data`
- related: [experimental-component-update-strategy-removed](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/experimental-component-update-strategy-removed.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/form-props-need-stable-references.md

`Form` now compares props shallowly, so a function, component or registry prop recreated on every render re-derives the form state each time, and a changed one takes effect at once. Memoize them or define them outside the render.

#### Detect

- In your code: any of `customValidate`, `transformErrors`, `translateString`, `nameGenerator`, `customMergeAllOf`, `validator`, `fields`, `widgets`, `templates`, `formContext`, or a `uiSchema` carrying components such as `ui:widget`, created inside the render function of the component that renders `<Form>`.
- With `liveValidate: 'onChange'`: the current data is re-validated each time the parent re-renders with a recreated `validator`, `customValidate`, `transformErrors` or `customMergeAllOf`.

#### Change

`Form` and `SchemaField` compare their props shallowly. A value recreated on every render re-derives the form's state on every render. Wrap it in `useCallback` or `useMemo`, or define it at module scope:

```diff
-const Editor = () => <Form schema={schema} validator={validator} transformErrors={(errors) => errors.filter(keep)} />;
+const transformErrors = (errors: RJSFValidationError[]) => errors.filter(keep);
+const Editor = () => <Form schema={schema} validator={validator} transformErrors={transformErrors} />;
```

A changed prop now takes effect at once, where v6 ignored it until another prop changed. With `liveValidate: 'onChange'`, a changed `validator`, `customValidate`, `transformErrors`, `customMergeAllOf` or `schema` also re-validates the current data. That re-validation, and the one `setFieldValue('', data)` triggers, validates with the schema resolved for the data whenever the schema utilities are unchanged (the same `schema`, `validator`, `defaultFormStateBehavior` and `customMergeAllOf`), the way an edit is validated. A replaced value shows the same live errors typing it would, and a miss that only the root schema reports (`if`/`then`, `oneOf`) shows on submit, as it does for typed data.

`uiSchema` and `formContext` take effect in rendering at once, but a change to either re-validates only on the next data change, blur or submit. That matters if `ui:required` depends on state outside the form.

#### Verify

- Re-rendering the parent with unchanged inputs doesn't re-derive the form's state or re-run live validation.
- Changing one of these props updates the form on that render.
- A `ui:required` that depends on outside state is re-checked once the user edits, blurs or submits.

### A ref to Form holds a FormRef handle, not the class instance

- packages: `@rjsf/core`
- uses: `form-ref`, `typescript`
- schema: `any`
- affects: `code`
- codemod: `form-props`
- related: [reset-goes-back-to-the-seed](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/reset-goes-back-to-the-seed.md), [form-ref-validate-takes-only-the-data](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/form-ref-validate-takes-only-the-data.md), [form-ref-needs-form-data-type](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/form-ref-needs-form-data-type.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/form-ref-is-a-formref-handle.md

Form is a function component, so its ref exposes `FormRef<T>` and no longer has `state`, `setState` or `formElement`, and `FormState` is gone. Type the ref as `FormRef<T>` and read data with `getFormData()` and errors from callback events.

#### Detect

- `useRef<Form<` or `createRef<Form<` in your code.
- `FormState` imported from `@rjsf/core` in your code.
- `.state.formData`, `.state.errorSchema`, `.state.errors`, `.state.schemaUtils`, `.state.registry`, `.setState(` or `.formElement` read through a `Form` ref in your code.
- Type checker: `Property 'state' does not exist on type 'FormRef<MyData>'.` (TS2339), or the same for `setState` or `formElement`, and `Module '"@rjsf/core"' has no exported member 'FormState'.` (TS2614).

#### Change

`Form` is now a function component. Its ref exposes `FormRef<T>` instead of a class instance. `FormState`, the class component's state type, is no longer exported. `IChangeEvent` is the public shape of what reaches your callbacks.

First, change the ref's type. Use your form-data type in place of `MyData`:

```diff codemod
-import Form from '@rjsf/core';
+import Form, { type FormRef } from '@rjsf/core';

-const formRef = useRef<Form<MyData>>(null);
+const formRef = useRef<FormRef<MyData>>(null);

 <Form ref={formRef} schema={schema} validator={validator} />
```

The same change applies to `createRef`. Then replace any access to class internals:

| If your code uses…                      | Change it to…                                                                                                                                      |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `formRef.current.state.formData`        | `formRef.current.getFormData()`                                                                                                                    |
| `.state.errorSchema` or `.state.errors` | Read `event.errorSchema` or `event.errors` in `onChange`/`onSubmit`.                                                                               |
| `.setState(...)`                        | Call `.setFieldValue(path, value)`, or `.setFieldValue('', data)` to replace the whole value.                                                      |
| `.state.schemaUtils`                    | Use `registry.schemaUtils` in a custom field, or create one with `createSchemaUtils({ validator }, schema)`.                                       |
| `.state.registry`                       | Use the `registry` prop in a custom field, widget or template. Outside Form, use `buildRegistry(props, schemaUtils.getRootSchema(), schemaUtils)`. |
| `.formElement`                          | Use `.reset()` if you need to reset the form. The handle does not expose the DOM element.                                                          |

For example, save the data using the handle and keep error information from events:

```diff
-const data = formRef.current.state.formData;
+const data = formRef.current.getFormData();

-const errors = formRef.current.state.errors;
+const onChange = (event) => setErrors(event.errors);
```

`submit()`, `setFieldValue()`, `validateForm()`, `validateFormWithFormData()` and `focusOnError()` keep their existing signatures. `reset()` takes an optional seed, see [reset() goes back to the seed](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/reset-goes-back-to-the-seed.md). `validate()` changed separately, see [FormRef.validate() takes only the data](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/form-ref-validate-takes-only-the-data.md).

#### Verify

- The type checker no longer reports TS2339 for `state`, `setState` or `formElement` on `FormRef`, or TS2614 for `FormState`.
- No code reads `.state`, `.setState` or `.formElement` through the ref.
- Data you save through the ref matches what the form shows.
- Error lists you kept from `.state.errors` now update from your `onChange` or `onSubmit` handler.

### A bare FormRef types the form data as unknown

- packages: `@rjsf/core`
- uses: `typescript`, `form-ref`
- schema: `any`
- affects: `code`
- related: [form-data-type-defaults-to-unknown](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/form-data-type-defaults-to-unknown.md), [form-ref-is-a-formref-handle](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/form-ref-is-a-formref-handle.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/form-ref-needs-form-data-type.md

A `FormRef` with no type argument now means `FormRef<unknown>` and can make `Form` infer `unknown` even when `formData` is typed. Give the ref your data type, as in `useRef<FormRef<MyData>>(null)`.

#### Detect

- In your code: `createRef<FormRef>()`, `useRef<FormRef>(null)` or a `RefObject<FormRef>` with no type argument.
- The type checker reports `'formData' is of type 'unknown'.` (TS18046) in the `onChange` or `onSubmit` handler of a form with a typed `formData`, or on the value `getFormData()` returns, because `Form` inferred `unknown` from the ref.

#### Change

A bare `FormRef` defaults to `unknown`, and it can make `Form` infer `unknown` for `T` even when `formData` is typed. Supply the form-data type explicitly:

```diff
-const formRef = useRef<FormRef>(null);
+const formRef = useRef<FormRef<MyData>>(null);
```

The same goes for `createRef<FormRef<MyData>>()`.

If your ref is still typed as the `Form` class, or reads other members through it, see [A ref to Form holds a FormRef handle, not the class instance](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/form-ref-is-a-formref-handle.md).

#### Verify

- The form's handlers and `formRef.current?.getFormData()` are typed with `MyData`, and the type checker reports no `unknown` error on them.
- Nothing changes at runtime.

### The ref's validate() takes only the data

- packages: `@rjsf/core`
- uses: `form-ref`
- schema: `any`
- affects: `code`
- codemod: `form-props`
- related: [form-ref-is-a-formref-handle](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/form-ref-is-a-formref-handle.md), [schema-functions-take-schema-context](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/schema-functions-take-schema-context.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/form-ref-validate-takes-only-the-data.md

`validate()` on a `Form` ref lost its `schema`, `altSchemaUtils` and `retrievedSchema` parameters. To validate against another schema, call that schema's validator with `validateFormData()` yourself.

#### Detect

- In your code, a call to `formRef.current.validate(data, ...)` that passes anything after the data.
- The type checker reports `Expected 1 arguments, but got 2.` (or `3`, `4`) on that call.

#### Change

`validate()` now takes only the data to validate: `validate(formData)`. Its `schema`, `altSchemaUtils` and `retrievedSchema` parameters are gone. The ref is typed `FormRef<T>`; see [A ref to Form holds a FormRef handle](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/form-ref-is-a-formref-handle.md).

To validate against another schema or validator, build the utilities for it and call its validator yourself, passing the form's `customValidate`, `transformErrors` and `uiSchema` as `validate()` did:

```diff
-const { errors } = formRef.current.validate(data, otherSchema, otherSchemaUtils);
+const { errors } = otherSchemaUtils
+  .getValidator()
+  .validateFormData(data, otherSchema, customValidate, transformErrors, uiSchema);
```

To hand `customValidate` the same defaults the form would, pass the trailing `getCustomValidateFormData` that [`validateFormData()` now takes](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-merge-all-of-applies-in-every-schema-function.md): `() => otherSchemaUtils.getDefaultFormState(otherSchema, data, true, undefined, uiSchema)`.

`validate()` also added the errors of `ui:required` fields on top. For those, merge `otherSchemaUtils.getUiRequiredErrorSchema(uiSchema, data)` into the result with `validationDataMerge()`.

#### Verify

- The type checker accepts every `validate()` call.
- Validating against the other schema reports the same errors, `ui:required` ones included, that the old call did.

### Form takes its data as initialFormData or formData

- packages: `@rjsf/core`
- uses: `form`
- schema: `any`
- affects: `code`
- warning: `form-data-both-seeds`
- codemod: `form-props`
- related: [form-data-shows-each-new-value-you-pass](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/form-data-shows-each-new-value-you-pass.md), [refuse-or-rewrite-edits-in-transform-change](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/refuse-or-rewrite-edits-in-transform-change.md), [defaults-are-filled-in-without-onchange](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/defaults-are-filled-in-without-onchange.md), [reset-goes-back-to-the-seed](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/reset-goes-back-to-the-seed.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/form-takes-initial-form-data-or-form-data.md

`Form` takes `initialFormData`, a seed it reads on mount and on `reset()`, or `formData`, the data it shows, as in v6, and a form passed both, which took `formData` silently, now warns in development. Pass one of the two, not both.

#### Detect

- A `formData=` or `initialFormData=` prop on `Form` or a themed form in your code.
- In development, the console shows a warning ending in `[form-data-both-seeds]` for a form passed both `formData` and `initialFormData`.

#### Change

`Form` takes its data through one of two props, as it did in v6 and as an `<input>` takes `value` or `defaultValue`:

- `initialFormData` is the seed, like `defaultValue`. The form reads it when it mounts and when `reset()` is called, and fills it in with the schema's defaults. On every other render the form ignores it. After mount, the data belongs to the form. Each edit is applied, validated and shown before `onChange` reports it, whatever your handler does with the event.
- `formData` is the form's data. The form shows what you pass when it mounts, filled in with the schema's defaults, and again whenever you pass another value. An edit is shown as it is made and reported through `onChange`. Pass back what the event reported and nothing changes. Pass another value and the form shows that one. Pass the value you passed before, or a copy of it, and the edit stays shown, see [A form passed formData shows each new value you pass](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/form-data-shows-each-new-value-you-pass.md).
- `getFormData()` on the form's ref reads the current value at any time.

Only `undefined` means "not passed". `null` shows the schema's defaults, as `undefined` does. `false`, `0` and `''` are values.

Pass one of the two props. A form passed both takes `formData` and ignores `initialFormData`, and in development logs the `form-data-both-seeds` warning, which [`setWarningOptions()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#setwarningoptions) can make throw.

```diff
-<Form schema={schema} validator={validator} initialFormData={record} formData={data} onChange={(e) => setData(e.formData)} />
+<Form schema={schema} validator={validator} formData={data} onChange={(e) => setData(e.formData)} />
```

A form that passes `formData` and stores nothing, reading the data on submit or through `getFormData()`, works as it is. `initialFormData` reads the same and says what the form does with it:

```diff
-<Form schema={schema} validator={validator} formData={record} onSubmit={save} />
+<Form schema={schema} validator={validator} initialFormData={record} onSubmit={save} />
```

These patterns need no change:

- Storing every edit as it is reported, as in `formData={data} onChange={(e) => setData(e.formData)}`.
- Writing `formData` inline, such as `formData={{}}`, without storing what `onChange` reports. A re-render no longer throws the user's edits away.
- Passing a `formData` that changes after mount: a record that loads, the next record, an outside edit. The form shows it in the render that passes it, and your change does not make it dirty.
- Computing a field from other fields in `onChange` and passing the result back as `formData`.

Other patterns have their own entries: storing an edit late, storing a rewritten copy or putting a record back by passing it again ([A form passed formData shows each new value you pass](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/form-data-shows-each-new-value-you-pass.md)), refusing an edit by not storing it ([Refusing or rewriting an edit moves from onChange to transformChange](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/refuse-or-rewrite-edits-in-transform-change.md)), an `onChange` expected on mount ([Form no longer calls onChange on mount for defaults or null fields](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/defaults-are-filled-in-without-onchange.md)) and calls to `reset()` ([reset() goes back to the seed](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/reset-goes-back-to-the-seed.md)).

#### Verify

- No form is passed both `formData` and `initialFormData`, and the `form-data-both-seeds` warning no longer appears.
- The form shows the same data on mount as before.

### Every node of FormValidation and ErrorSchema is optional

- packages: `@rjsf/utils`
- uses: `typescript`, `form-props`
- schema: `any`
- affects: `code`
- related: [typed-error-schema-matches-the-error-tree](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/typed-error-schema-matches-the-error-tree.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/form-validation-nodes-are-optional.md

Every node of a typed `FormValidation<T>` or `ErrorSchema<T>` is now optional, since the tree only holds the fields that have errors. Reach into nodes with `?.`, such as `errors.address?.city?.addError(...)`.

#### Detect

- In your `customValidate` function or other TypeScript code: a typed `FormValidation<T>` or `ErrorSchema<T>` node reached with `.`, such as `errors.address.city.addError(...)`.
- In the type checker: `TS18048: 'errors.address' is possibly 'undefined'.` on that line.

#### Change

`ErrorSchema<T>` and `FormValidation<T>` now describe the tree RJSF builds (see [A typed ErrorSchema matches the tree RJSF builds](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/typed-error-schema-matches-the-error-tree.md)). That tree only contains the fields that actually have errors, so every node is optional. `FormValidation<T>`, the tree a `customValidate` function receives, is the same tree with `addError()` on every node.

Reach into nodes with `?.`:

```diff
-errors.address.city.addError('unknown city');
+errors.address?.city?.addError('unknown city');
```

#### Verify

Your `customValidate` function type-checks, and the errors it adds still show on the fields they target.

### GenericObjectType holds unknown values

- packages: `@rjsf/utils`
- uses: `typescript`, `utils-api`
- schema: `any`
- affects: `code`
- related: [rjsf-schema-has-no-index-signature](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/rjsf-schema-has-no-index-signature.md), [generic-symbol-object-type-removed](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/generic-symbol-object-type-removed.md), [merge-objects-requires-object-first-argument](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/merge-objects-requires-object-first-argument.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/generic-object-type-values-are-unknown.md

`GenericObjectType` was `Record<string, any>` and is now `Record<string, unknown>`, and `mergeObjects()` and `mergeSchemas()` take any objects. Read schemas through `isSchemaObject()`, cast a merge result to `S`, and spread an `interface` value.

#### Detect

- In your code: values read from a `GenericObjectType`, or from a value `isObject()` narrows, used as a specific type.
- In your code: the result of `mergeObjects()` or `mergeSchemas()` assigned to `S` in a function generic over `S`.
- In your code: a value of an `interface` type put where a `GenericObjectType` is expected, such as `@rjsf/mui`'s `mui` option, or `@rjsf/core`'s `GridProps` and `LayoutGridSchemaType`, which build on it.
- The type checker reports TS18046 (`… is of type 'unknown'`), or TS2322 (`… is not assignable to type …`) for the merge result or the interface value.

#### Change

`GenericObjectType` was `Record<string, any>` and is now `Record<string, unknown>`. A value `isObject()` narrows has `unknown` values, so read a schema through `isSchemaObject()` instead. `mergeObjects()` and `mergeSchemas()` take any objects and return `GenericObjectType`, so in a function generic over `S`, cast what they return to `S`:

```diff
-if (isObject(schema)) { const { properties } = schema; … }
+if (isSchemaObject(schema)) { const { properties } = schema; … }
-const merged: S = mergeSchemas(a, b);
+const merged = mergeSchemas(a, b) as S;
```

Their first argument must be an object, see [mergeObjects and mergeSchemas throw when the first argument is null or undefined](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/merge-objects-requires-object-first-argument.md).

A value of an `interface` type no longer fits a `GenericObjectType`, such as the `mui` option, since an interface has no implicit index signature. Spread it, or declare its type with `type`:

```diff
-const uiSchema: UiSchema = { 'ui:options': { mui: slotProps } };
+const uiSchema: UiSchema = { 'ui:options': { mui: { ...slotProps } } };
```

`GenericSymbolObjectType` is gone, see [The GenericSymbolObjectType type is removed](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/generic-symbol-object-type-removed.md).

#### Verify

- The type checker accepts your reads, merges and option values.
- Nothing changes at runtime.

### The GenericSymbolObjectType type is removed

- packages: `@rjsf/utils`
- uses: `typescript`
- schema: `any`
- affects: `code`
- codemod: `renames`
- related: [generic-object-type-values-are-unknown](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/generic-object-type-values-are-unknown.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/generic-symbol-object-type-removed.md

`@rjsf/utils` no longer exports `GenericSymbolObjectType`, which was `GenericObjectType & Record<symbol, boolean | string>`. Declare that type yourself where you use it.

#### Detect

- In your code: an import of `GenericSymbolObjectType` from `@rjsf/utils`.
- The type checker reports `'"@rjsf/utils"' has no exported member named 'GenericSymbolObjectType'. Did you mean 'GenericObjectType'?` (TS2724).

#### Change

`GenericSymbolObjectType` was `GenericObjectType & Record<symbol, boolean | string>` and is removed. Declare it yourself if you use it:

```diff codemod
-import type { GenericSymbolObjectType } from '@rjsf/utils';
+import type { GenericObjectType } from '@rjsf/utils';
+
+type GenericSymbolObjectType = GenericObjectType & Record<symbol, boolean | string>;
```

`GenericObjectType` now holds `unknown` values, see [GenericObjectType holds unknown values](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/generic-object-type-values-are-unknown.md).

#### Verify

- The type checker finds no import of `GenericSymbolObjectType` from `@rjsf/utils`.

### getChangedFields() writes a deep path's dotted keys in brackets

- packages: `@rjsf/utils`
- uses: `utils-api`
- schema: `any`
- affects: `code`
- codemod: `flag`
- related: [error-property-writes-dotted-keys-in-brackets](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/error-property-writes-dotted-keys-in-brackets.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/get-changed-fields-deep-paths-bracket-dotted-keys.md

`getChangedFields(a, b, true)` wrote a key holding a `.` as is, so `has.dot.inner` also named nested keys; a key in a deep path that is empty or holds a `.`, `[` or `]` is now written as `['has.dot']`. Split such paths with `propertyToPath()`.

#### Detect

- Your code calls `getChangedFields(a, b, true)` and reads the paths it returns, on data with a key that is empty or holds a `.`, `[` or `]`.
- Your code splits those paths with `toPath()` or `split('.')`.

#### Change

A key in a deep path that is empty or holds a `.`, `[` or `]` is now written in brackets and single quotes, as [`pathToProperty()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#pathtoproperty) writes the `property` of a validation error, so the path can be told apart from one through nested keys:

```diff
 getChangedFields({ 'has.dot': { inner: 1 } }, { 'has.dot': { inner: 2 } }, true);
-// ['has.dot.inner']
+// ["['has.dot'].inner"]
```

Other paths, such as `items.0.qux`, are written as before, and without `deep` the result still names each top-level key as it is. `Form` already reads the paths the new way.

Split a deep path with [`propertyToPath()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#propertytopath), which reads a bracketed key whole. `toPath()` and `split('.')` split it at its `.` and keep its quotes:

```diff
-const segments = toPath(path);
+const segments = propertyToPath(path);
```

#### Verify

- Your code reads a changed key holding a `.` as one key, and a change under `has.dot` no longer reads as a change to `inner` under `dot` under `has`.

### getClosestMatchingOption returns a valid option index whenever there are options

- packages: `@rjsf/utils`
- uses: `utils-api`
- schema: `any-of-one-of`
- affects: `code`, `data`
- codemod: `flag`
- related: [selected-option-stays-while-you-type](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/selected-option-stays-while-you-type.md), [custom-validator-isvalid-must-not-change-data](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-validator-isvalid-must-not-change-data.md), [closest-matching-option-scores-option-conditions](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/closest-matching-option-scores-option-conditions.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/get-closest-matching-option-always-returns-an-option.md

`getClosestMatchingOption()` used to return `-1` or an out-of-range `selectedOption`, and now returns an option the data matches whenever one does and some option whenever there are options. Remove `-1` checks and expect the new tie-breaks.

#### Detect

- In your code: calls to `getClosestMatchingOption()` or `schemaUtils.getClosestMatchingOption()` whose result is compared with `-1`, or that pass a `selectedOption` past the end of the options.
- Tests that assert the index it returns for data that matches several options or none.

#### Change

`getClosestMatchingOption()` returns an option the data matches whenever one does, and some option whenever there are options. A tie among options the data matches goes to the one holding each key its scope requires and taking the most keys the data holds, named under its `properties` or allowed as extra keys. A tied `selectedOption` written in the list keeps the tie. One a merge of lists built, as a `then` list merged with the field's own builds its pairs or a `customMergeAllOf` merges two or more lists an `allOf` brings together, keeps it only where it ranks as well. Where no option matches the data, a tie goes to the `selectedOption` when there is one, and to the first candidate otherwise. A `selectedOption` past the options is ignored. A property holding an `anyOf`/`oneOf` of its own adds the score of the option picked among those, plus one where the data matches it, where it used to add that option's index.

```ts skip-check
const schemaUtils = createSchemaUtils(context, rootSchema);
schemaUtils.getClosestMatchingOption(undefined, [{ type: 'string' }, { type: 'number' }]);
// Before: -1. After: 0
schemaUtils.getClosestMatchingOption(undefined, [{ type: 'string' }, { type: 'number' }], 2);
// Before: 2, an index past the options. After: 0
```

Drop any branch for `-1` when the options aren't empty, and update tests that assert the old index.

Within one call, a pick is reused without looking at the data again, so a validator's `isValid()` must not change the data; see [A custom validator's isValid must leave the data unchanged](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-validator-isvalid-must-not-change-data.md).

#### Verify

- The index you get is always within the options you passed.
- Forms open on an option the data matches; see [An anyOf or oneOf field keeps the option the user selected](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/selected-option-stays-while-you-type.md).

### getDefaultFormState() takes a SchemaContext and a props object

- packages: `@rjsf/utils`
- uses: `utils-api`
- schema: `any`
- affects: `code`
- codemod: `signatures`
- related: [schema-functions-take-schema-context](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/schema-functions-take-schema-context.md), [standalone-schema-functions-deprecated](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/standalone-schema-functions-deprecated.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/get-default-form-state-takes-a-props-object.md

`getDefaultFormState()` took a validator and a long list of positional parameters. It now takes a `SchemaContext` and a `GetDefaultFormStateProps` object; move each argument into the matching prop.

#### Detect

- In your code, a call to `getDefaultFormState()` imported from `@rjsf/utils` with positional arguments after the `validator`.
- The type checker reports `Expected 2 arguments, but got 5.` (TS2554, with your argument count) on the call.

#### Change

`getDefaultFormState()` had the longest list of optional parameters, most of them easy to pass in the wrong order. It now takes a [`SchemaContext`](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/schema-functions-take-schema-context.md) followed by a `GetDefaultFormStateProps` object:

```diff codemod
 import { getDefaultFormState } from '@rjsf/utils';

-getDefaultFormState(validator, schema, formData, rootSchema, false, defaultFormStateBehavior, customMergeAllOf);
+getDefaultFormState({ validator, customMergeAllOf, defaultFormStateBehavior }, { schema, formData, rootSchema });
```

Its props are `schema`, `formData?`, `rootSchema?`, `includeUndefinedValues?` and `initialDefaultsGenerated?`, with the same meanings and defaults the positional parameters had, and `uiSchema?`, `uiSchemaDefinitions?` and `fieldState?`, which no positional parameter carried.

`SchemaUtilsType.getDefaultFormState()` is unchanged.

#### Verify

The type checker accepts the call, and it returns the same defaults as before.

### getDefaultRegistry is removed

- packages: `@rjsf/core`
- uses: `custom-fields`, `custom-widgets`, `custom-templates`
- schema: `any`
- affects: `code`
- codemod: `renames`
- related: [form-get-registry-is-build-registry](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/form-get-registry-is-build-registry.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/get-default-registry-removed.md

The `getDefaultRegistry()` export of `@rjsf/core` is removed. Use `generateTheme()` for the core fields, widgets and templates, or import the one component you need.

#### Detect

- `getDefaultRegistry` imported from `@rjsf/core` in your code.
- Type checker: `Module '"@rjsf/core"' has no exported member 'getDefaultRegistry'.` (TS2614)

#### Change

`getDefaultRegistry()` returned the core fields, widgets and templates with placeholder `rootSchema`, `formContext`, `translateString` and `globalFormOptions` values that `Form` overwrote anyway. Use `generateTheme()` for all three dictionaries:

```diff codemod
-import { getDefaultRegistry } from '@rjsf/core';
+import { generateTheme } from '@rjsf/core';

-const { fields, widgets, templates } = getDefaultRegistry();
+const { fields, widgets, templates } = generateTheme();
```

For one dictionary, read it from `generateTheme()` the same way:

```diff codemod
-import { getDefaultRegistry } from '@rjsf/core';
+import { generateTheme } from '@rjsf/core';

-const { StringField } = getDefaultRegistry().fields;
+const { StringField } = generateTheme().fields;
```

To reuse a single component, import it directly, as in `import { StringField } from '@rjsf/core'`, so the rest of the core components stay out of your bundle. To build a full registry, see [Form.getRegistry is now the buildRegistry export](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/form-get-registry-is-build-registry.md).

#### Verify

- The type checker no longer reports a missing `getDefaultRegistry` export.
- Your code renders the same core components as before.

### createSchemaUtils keeps the root schema as given, without rewriting its $refs against its $id

- packages: `@rjsf/utils`
- uses: `utils-api`, `custom-fields`, `custom-templates`
- schema: `refs`
- affects: `code`
- related: [ui-definitions-keyed-by-ref-as-written](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ui-definitions-keyed-by-ref-as-written.md), [make-all-references-absolute-removed](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/make-all-references-absolute-removed.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/get-root-schema-returns-the-schema-as-passed.md

`createSchemaUtils()` used to rewrite every `$ref` of a 2020-12 root against its `$id`, and now keeps the root as passed. Read each `$ref` as written, and retrieve it with `schemaUtils.retrieveSchema()` to get the schema it names.

#### Detect

- In your code: `schemaUtils.getRootSchema()` or `registry.rootSchema`, read on a draft 2020-12 root that has an `$id`.
- In your code or tests: a `$ref` compared with, or split from, an absolute URI such as `'https://example.com/root.json#/$defs/s'`.
- In your schema: a nested resource with its own `$id` whose `$defs` shadow the root's.

#### Change

`createSchemaUtils()` used to rewrite every `$ref` of a draft 2020-12 root against the root's `$id` and keep that copy as its root schema. It now keeps the root schema it is given, and each `$ref` is resolved once, against the `$id`s around it, where it is looked up ([#5529](https://github.com/rjsf-team/react-jsonschema-form/issues/5529)). `getRootSchema()`, and with it a form's `registry.rootSchema`, is the schema you passed:

```ts
import { createSchemaUtils, RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  $id: 'https://example.com/root.json',
  $defs: { s: { type: 'string' } },
  type: 'object',
  properties: { a: { $ref: '#/$defs/s' } },
};
const schemaUtils = createSchemaUtils({ validator }, schema);
schemaUtils.getRootSchema().properties?.a;
// Before: { $ref: 'https://example.com/root.json#/$defs/s' }
// After: { $ref: '#/$defs/s' }, since getRootSchema() returns `schema` itself
```

Read a `$ref` as written. To get the schema it names, retrieve it with `schemaUtils.retrieveSchema()` and leave the URI resolution to it.

A `$ref` the rewrite left as written, because a validator would resolve the rewritten one again to somewhere else, resolves against the resource it sits in wherever it is looked up. Under `$id: 'schemas/root.json'`, with `$defs: { x: { type: 'number' }, child: { $id: 'nested/child.json', $defs: { x: { type: 'string' } }, additionalProperties: { $ref: '#/$defs/x' } } }`: before, `schemaUtils.retrieveSchema()` of the `additionalProperties` that `getRootSchema()` holds gave the root's `{ type: 'number' }`. After, it gives the child's `{ type: 'string' }`.

`ui:definitions` keys follow the `$ref` as written too; see [A ui:definitions entry is keyed by the $ref as the schema writes it](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ui-definitions-keyed-by-ref-as-written.md). `makeAllReferencesAbsolute()` is gone; see [makeAllReferencesAbsolute is removed](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/make-all-references-absolute-removed.md).

#### Verify

- `getRootSchema()` is `===` the schema you passed.
- A nested resource's `$ref` retrieves that resource's definition.

### getUiOptions no longer returns a global required or the root's definitions and globalOptions

- packages: `@rjsf/utils`
- uses: `custom-widgets`, `custom-templates`, `utils-api`
- schema: `any`
- affects: `code`
- codemod: `flag`
- related: [ui-options-field-and-reserved-keys-move-out](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ui-options-field-and-reserved-keys-move-out.md), [ui-global-options-hold-only-global-options](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ui-global-options-hold-only-global-options.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/get-ui-options-returns-field-options-alone.md

`getUiOptions()` used to return a global `required` and the root's `ui:definitions` and `ui:globalOptions` as options, and now leaves all three out. Read them from `registry.uiSchemaDefinitions` and `registry.globalUiOptions`.

#### Detect

- In your widgets, fields or templates: reads of `options.required`, `options.definitions` or `options.globalOptions`.
- Calls to `getUiOptions()` whose result you read for those keys.
- Your root uiSchema sets `required` in `ui:globalOptions`.

#### Change

`getUiOptions(uiSchema, globalOptions)` leaves a `required` in `globalOptions` out, and no longer returns the root uiSchema's `ui:definitions` and `ui:globalOptions` keys as options ([#5527](https://github.com/rjsf-team/react-jsonschema-form/issues/5527)). A form-wide `required` was never read by the required marker or by validation, which take `ui:required` from the field's own uiSchema, but it reached the `options` of a boolean field's widget, of an array field's select, checkboxes or file widget, and of the `anyOf`/`oneOf` selector.

"Before" is what 6.11.0 gives:

- `schema: { type: 'object', properties: { flag: { type: 'boolean' } } }` with `uiSchema: { 'ui:globalOptions': { required: true } }`: the `CheckboxWidget`'s `options.required`. Before: `true`. After: `undefined`.
- `schema: { type: 'string' }` with `uiSchema: { 'ui:definitions': {} }`: the `TextWidget`'s `options.definitions`. Before: `{}`. After: `undefined`.

A field's own `ui:required` is still an option. Read the form's definitions and global options from the registry:

```diff
-const definitions = options.definitions;
-const globals = options.globalOptions;
+const definitions = registry.uiSchemaDefinitions;
+const globals = registry.globalUiOptions;
```

#### Verify

- Your components get definitions and globals from `registry`, and a widget's `options.required` reflects only the field's own `ui:required`.

### A custom GridTemplate declares the props it reads from ui:layoutGrid

- packages: `@rjsf/utils`
- uses: `typescript`, `custom-templates`
- schema: `any`
- affects: `code`
- related: [style-option-is-css-properties](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/style-option-is-css-properties.md), [custom-grid-template-receives-field-id](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-grid-template-receives-field-id.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/grid-template-props-declare-own-props.md

`GridTemplateProps`' other props were `any` and are now an open object whose undeclared keys don't read back, and the type is an alias. Declare your props by intersection, add `OpenProps` to an `Omit`, and cast a `style` with custom properties.

#### Detect

- In your code: a custom `GridTemplate` that destructures or reads a prop `GridTemplateProps` doesn't declare, such as `gap`.
- In your code: an `interface` that extends `GridTemplateProps`, or a `declare module '@rjsf/utils'` that augments it.
- In your code: an `Omit` of `GridTemplateProps`, or a `style` that sets a CSS custom property such as `'--my-gap'`.
- The type checker reports `Property 'gap' does not exist on type 'GridTemplateProps'.` (TS2339) on the read, TS2312 on the `interface`, or `Object literal may only specify known properties, and ''--my-gap'' does not exist in type 'Properties<string | number, string & {}>'.` (TS2353) on the custom property.

#### Change

The other props of `GridTemplateProps` were `any`. They are now any object, of which only the declared props read back. `GridTemplateProps` now also declares `className` and `style`. A custom `GridTemplate` that reads a prop of its own from `ui:layoutGrid` declares it, as the themes now do:

```diff
-function MyGridTemplate({ gap, ...rest }: GridTemplateProps) {
+function MyGridTemplate({ gap, ...rest }: GridTemplateProps & { gap?: number }) {
```

`GridTemplateProps` is a type alias, so neither an `interface` that extends it nor a `declare module '@rjsf/utils'` augmentation of it compiles. Build a props type of your own by intersection instead, and declare a prop an augmentation added on the template that reads it with an intersection such as `GridTemplateProps & { gap?: number }`:

```diff
-interface MyGridProps extends GridTemplateProps {
-  gap?: number;
-}
+type MyGridProps = GridTemplateProps & { gap?: number };
```

An `Omit` of `GridTemplateProps` keeps only its declared props, so it no longer takes the theme's other props. Intersect it with `OpenProps`, the open part of `GridTemplateProps`, to keep them:

```diff
-type MyRowProps = Omit<GridTemplateProps, 'style'> & { style?: MyStyle };
+type MyRowProps = OpenProps & Omit<GridTemplateProps, 'style'> & { style?: MyStyle };
```

`GridTemplateProps.style` is a `CSSProperties`, which has no key for a CSS custom property, so a `style` that sets one casts the object. See [The style template prop and ui:style option are CSSProperties](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/style-option-is-css-properties.md):

```diff
-const props: GridTemplateProps = { style: { '--my-gap': '8px' } };
+const props: GridTemplateProps = { style: { '--my-gap': '8px' } as CSSProperties };
```

A custom `GridTemplate` is also handed a `fieldId` it must take off before spreading, see [A custom GridTemplate is handed a fieldId](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-grid-template-receives-field-id.md).

#### Verify

- The type checker accepts your `GridTemplate` and the props types built from `GridTemplateProps`.
- Nothing changes at runtime: the template receives the same props from `ui:layoutGrid`.

### The private internalFormWrapper prop of Form is removed

- packages: `@rjsf/core`
- uses: `custom-theme`, `form-props`
- schema: `any`
- affects: `code`
- warning: `removed-form-prop`
- codemod: `form-props`
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/internal-form-wrapper-removed.md

The private `_internalFormWrapper` prop of `Form` and its `ThemeProps` entry are removed. Use the public `tagName` prop to render another element in place of the form element.

#### Detect

- `_internalFormWrapper` passed to `Form`, or set in the `ThemeProps` you pass to `withTheme()`, in your code.
- Type checker: `Object literal may only specify known properties, and '_internalFormWrapper' does not exist in type 'ThemeProps<…>'.` (TS2353) in `withTheme()`, or `Type '{ …; _internalFormWrapper: …; }' is not assignable to type 'IntrinsicAttributes & FormProps<…>'.` (TS2322) on `Form`.
- In development, the console shows a warning ending in `[removed-form-prop]` for a form passed `_internalFormWrapper` as a prop. [`setWarningOptions()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#setwarningoptions) can make it throw. One set in the `ThemeProps` you pass to `withTheme()` gives no warning.

#### Change

The prop existed so `@rjsf/semantic-ui` could wrap the `<form>` element in its own `Form` component, and no other theme used it. Remove it from the theme and pass `tagName` to the rendered form instead. `ThemeProps` has no `tagName` entry, so set it where you render the form:

```diff
 const MyForm = withTheme({
-  _internalFormWrapper: MyFormWrapper,
   widgets,
 });

-<MyForm schema={schema} validator={validator} />
+<MyForm schema={schema} validator={validator} tagName={MyFormWrapper} />
```

#### Verify

- The type checker no longer reports `_internalFormWrapper`.
- The rendered page shows your element in place of `<form>`, and submitting still calls `onSubmit`.
- The `removed-form-prop` warning no longer names `_internalFormWrapper`.

### isFormDataAvailable returns true for an empty object

- packages: `@rjsf/utils`
- uses: `utils-api`
- schema: `any`
- affects: `code`
- codemod: `flag`
- related: [optional-object-holding-empty-object-renders-open](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/optional-object-holding-empty-object-renders-open.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/is-form-data-available-true-for-empty-object.md

`isFormDataAvailable()` used to return `false` for `{}` and now returns `true`, so only `undefined` and `null` count as no data. To tell an empty object from a filled one, check `Object.keys(formData).length > 0` yourself.

#### Detect

- Your code calls `isFormDataAvailable()` from `@rjsf/utils` and relies on it returning `false` for `{}`.

#### Change

Check the keys yourself where you need to tell an empty object from a filled one:

```diff
-if (isFormDataAvailable(formData)) {
+if (isFormDataAvailable(formData) && Object.keys(formData).length > 0) {
```

#### Verify

- Your code takes the same branch for `{}` as before.
- The built-in Optional Data Controls follow the new result; see [An optional object holding an empty object renders open](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/optional-object-holding-empty-object-renders-open.md).

### The item an items uiSchema function takes can be undefined

- packages: `@rjsf/utils`
- uses: `typescript`, `ui-schema`
- schema: `any`
- affects: `code`
- codemod: `ui-schema`
- related: [ui-schema-entries-are-unknown](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ui-schema-entries-are-unknown.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/items-ui-schema-function-item-can-be-undefined.md

The item an `items` function in a typed `UiSchema` takes used to be typed as always present, and is now possibly `undefined`, as RJSF passes for a new row or a multi-select. Guard the item before reading from it.

#### Detect

- In your code: an `items` function in a `UiSchema` typed by your form data, whose parameter has no type, and which reads a property or calls a method on that parameter, destructures it, or passes it on where the element type is expected.
- The type checker reports, naming your parameter or property: `'item' is possibly 'undefined'.` (TS18048) on a read or call, `Property 'label' does not exist on type '{ label: string; } | undefined'.` (TS2339) on a destructured parameter, or `Argument of type 'string | undefined' is not assignable to parameter of type 'string'.` (TS2345) where the item is passed on.
- In your code: an `items` function whose parameter is annotated with the element type without `| undefined`. The type checker reports nothing for it.

#### Change

RJSF calls an `items` function with `undefined` for a row added with no default, and for an array rendered as one multi-select, which has no single item, as [the dynamic uiSchema examples](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/dynamic-ui-schema-examples#key-behaviors) describe. The function's parameter is now typed `ArrayElement<T> | undefined` to match. Guard the item before reading from it:

```diff
 const uiSchema: UiSchema<{ label: string }[]> = {
-  items: (item) => ({ label: { 'ui:title': item.label } }),
+  items: (item) => ({ label: { 'ui:title': item?.label ?? 'New item' } }),
 };
```

A parameter annotated with the element type alone, as `(item: { label: string }) => …`, still compiles, and still throws when RJSF passes `undefined`. Add `| undefined` to the annotation and guard the reads.

#### Verify

- The type checker accepts your `items` functions.
- Adding a row to the array renders it without error.
- An array rendered as one multi-select, such as `checkboxes`, renders without error.

### The junk option id constant is no longer exported from @rjsf/utils

- packages: `@rjsf/utils`
- uses: `utils-api`
- schema: `any`
- affects: `code`
- codemod: `renames`
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/junk-option-id-removed.md

`JUNK_OPTION_ID` is no longer exported from `@rjsf/utils`, since nothing in RJSF reads it. Remove the import, or write out its value `'_$junk_option_schema_id$_'` if your code still needs the string.

#### Detect

- In your code: `JUNK_OPTION_ID` imported from `@rjsf/utils`.
- Type checker: `Module '"@rjsf/utils"' has no exported member 'JUNK_OPTION_ID'.`

#### Change

`JUNK_OPTION_ID` is removed: nothing in RJSF reads it any more. Its value was `'_$junk_option_schema_id$_'`. If your code still needs that string, write it out:

```diff codemod
-import { JUNK_OPTION_ID } from '@rjsf/utils';
+const JUNK_OPTION_ID = '_$junk_option_schema_id$_';
 export const isJunk = (id: string) => id === JUNK_OPTION_ID;
```

#### Verify

The import is gone and the type checker reports no missing export.

### onKeyRename, onKeyRenameBlur and onRemoveProperty are optional

- packages: `@rjsf/utils`
- uses: `typescript`, `custom-templates`
- schema: `any`
- affects: `code`
- codemod: `flag`
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/key-rename-handlers-are-optional.md

`onKeyRename`, `onKeyRenameBlur` and `onRemoveProperty` on `FieldTemplateProps` and `WrapIfAdditionalTemplateProps` were required and are now optional. Call them with `?.`.

#### Detect

- In your code: a custom `FieldTemplate` or `WrapIfAdditionalTemplate` that calls `onKeyRename`, `onKeyRenameBlur` or `onRemoveProperty` directly.
- The type checker reports `Cannot invoke an object which is possibly 'undefined'.` (TS2722) on that call.

#### Change

The `onKeyRename`, `onKeyRenameBlur` and `onRemoveProperty` a `FieldTemplate` or `WrapIfAdditionalTemplate` receives are undefined for a field `ObjectField` doesn't render, such as the root or an array item, which they always were at runtime. Call them with `?.`:

```diff
-onKeyRename(newKey);
+onKeyRename?.(newKey);
```

#### Verify

- The type checker accepts the calls.
- Every property `ObjectField` renders gets these handlers, so they don't tell an additional property from a declared one. A template that used their presence to detect an additional property needs another check.

### Core's Label is exported as FieldLabel and takes its class as className

- packages: `@rjsf/core`
- uses: `custom-templates`
- schema: `any`
- affects: `code`, `appearance`
- codemod: `imports`
- related: [deep-imports-removed](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/deep-imports-removed.md), [field-template-keeps-core-layout-classes](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/field-template-keeps-core-layout-classes.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/label-is-exported-as-fieldlabel.md

`@rjsf/core` exports its `Label` as `FieldLabel`, which takes a `className` and no longer renders `control-label`. Import `FieldLabel` from `@rjsf/core` and pass `joinClassNames('rjsf-field-label', registry.classMap.fieldLabel)`.

#### Detect

- `@rjsf/core/lib/components/templates/FieldTemplate/Label` in an import in your code.
- Your bundler or type checker reports that path as unresolved or not exported from `@rjsf/core`.
- On the rendered page, a label your template draws with it has no `control-label` class.

#### Change

`@rjsf/core`'s `Label`, which only `lib/components/templates/FieldTemplate/Label.js` exported, is exported from `@rjsf/core` as `FieldLabel`, with its props type as `FieldLabelProps`. Deep imports into `lib/` no longer resolve, see [imports from a package's lib folder no longer resolve](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/deep-imports-removed.md).

`FieldLabel` takes a `className` and no longer renders `control-label` itself. Pass `joinClassNames('rjsf-field-label', registry.classMap.fieldLabel)`, as core's templates do, to give it the label marker and the theme's label class:

```diff
-import Label from '@rjsf/core/lib/components/templates/FieldTemplate/Label.js';
+import { FieldLabel } from '@rjsf/core';
+import { joinClassNames } from '@rjsf/utils';

-<Label label={label} required={required} id={id} />
+<FieldLabel
+  label={label}
+  required={required}
+  id={id}
+  className={joinClassNames('rjsf-field-label', registry.classMap.fieldLabel)}
+/>
```

A custom `FieldTemplate` that should line up with core's layout keeps the `rjsf-field-label` marker, see [a custom FieldTemplate keeps core's label and description markers to line up](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/field-template-keeps-core-layout-classes.md).

#### Verify

The import resolves from `@rjsf/core`, and the rendered `<label>` carries `rjsf-field-label` plus your theme's label class. A test or stylesheet that selected `.control-label` on it now matches only if your theme's `fieldLabel` class includes it.

### A custom selector widget or template in a discriminated grid cell loses ui:classNames and display-label cues

- packages: `@rjsf/core`
- uses: `custom-widgets`, `custom-templates`
- schema: `any-of-one-of`
- affects: `code`
- related: [layout-grid-discriminated-cell-renders-a-field-wrapper](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/layout-grid-discriminated-cell-renders-a-field-wrapper.md), [layout-multi-schema-field-selector-widget-uses-option-indexes](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/layout-multi-schema-field-selector-widget-uses-option-indexes.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/layout-grid-cell-custom-selector-widget-and-template.md

A discriminated grid cell now renders through `SchemaField`, so its selector widget no longer gets `ui:classNames`, `ui:style`, `ui:field` or `ui:fieldReplacesAnyOrOneOf`. Read your own `ui:options` key, and use `templateDrawsLabel()` for the label.

#### Detect

- In a custom selector widget used in a discriminated layout grid cell: reads of `options.classNames`, `options.style` or `getUiOptions(props.uiSchema)`.
- In a custom template for such a cell: a call to the deprecated `getDisplayLabel()`.
- On the rendered page: the selector loses the class or style you set on the cell, or a typeless cell draws no label and a `RadioWidget` selector's `aria-labelledby` names nothing.

#### Change

`ui:classNames` and `ui:style` on the cell are applied by the `FieldTemplate` wrapper and kept out of both the options and the `uiSchema` handed to the selector widget, the way `SchemaField` has always kept them from its children (see [#439](https://github.com/rjsf-team/react-jsonschema-form/issues/439)). If the widget should carry them, read them from `ui:options` under a name of your own:

```diff
 const uiSchema = {
-  shape: { 'ui:classNames': 'shape-picker' },
+  shape: { 'ui:options': { pickerClassName: 'shape-picker' } },
 };
-const className = options.classNames;
+const className = options.pickerClassName as string | undefined;
```

The grid sets `ui:field` and `ui:fieldReplacesAnyOrOneOf` on the cell. The field keeps both out of the `uiSchema` it hands the selector widget, so `getUiOptions(props.uiSchema)` there doesn't see them. The cell's `FieldTemplate`, `DescriptionFieldTemplate`, `FieldHelpTemplate` and `FieldErrorTemplate` still do.

A template that decides whether to draw the label with `getDisplayLabel()` draws none for a cell with no `type`, since that turns the label off for any `uiSchema` with a `ui:field`. Read `presentation.label.by`, or call `templateDrawsLabel()`, instead.

#### Verify

- The selector carries the class you set under your own key, and the cell's label is drawn and named by a `RadioWidget` selector's `aria-labelledby`.

### Fields, widgets and templates in a layout grid cell get the property name as name

- packages: `@rjsf/core`
- uses: `custom-fields`, `custom-widgets`, `custom-templates`
- schema: `any`
- affects: `code`
- related: [layout-grid-cell-labelled-by-property-name](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/layout-grid-cell-labelled-by-property-name.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/layout-grid-cell-name-prop-is-the-property-name.md

In a layout grid cell, the `name` of the field and widget and the `keyName` of `WrapIfAdditionalTemplate` used to be the dotted path; they are now the property name. Read `fieldPath` in a field or `FieldTemplate` for the full path.

#### Detect

- In a custom field (including one a cell names by `ui:field`), widget, `FieldTemplate` or `WrapIfAdditionalTemplate` rendered in a layout grid cell: code that reads a dotted path such as `person.address.city` from `name` or `keyName`.

#### Change

The cell's name is the `name` prop of its field and of its widget, and the `keyName` of its `WrapIfAdditionalTemplate`, so all of them now get the property name, `city`. A field or `FieldTemplate` reads the full path from `fieldPath`, which is unchanged:

```diff
-const path = props.name;
+const path = props.fieldPath;
```

A widget or `WrapIfAdditionalTemplate` is handed no `fieldPath`. One that needs the path takes it from the custom field or `FieldTemplate` that renders it. A cell with a `render` component still hands it the dotted path as `name`.

#### Verify

- Your components inside a grid find the full path, and code that wants the property name reads `name`.

### LayoutGridField cells no longer copy ui:globalOptions into their uiSchema

- packages: `@rjsf/core`
- uses: `ui-schema`, `custom-widgets`, `custom-templates`
- schema: `any`
- affects: `code`, `appearance`
- codemod: `flag`
- related: [ui-global-options-hold-only-global-options](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ui-global-options-hold-only-global-options.md), [get-ui-options-returns-field-options-alone](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/get-ui-options-returns-field-options-alone.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/layout-grid-cells-read-globals-from-registry.md

`LayoutGridField` used to copy the global options into each cell's uiSchema, and now copies none, so a cell's own option beats the global one. Components in a cell read `registry.globalUiOptions` or `getUiOptions(uiSchema, registry.globalUiOptions)`.

#### Detect

- Your custom field, widget or template inside a `ui:layoutGrid` cell reads a global from its `uiSchema['ui:globalOptions']` or `options.globalOptions`.
- A nested grid's uiSchema sets `ui:globalOptions`.
- A cell sets `ui:label: true` (or another option) under a global `label: false` (or other global) and expected the global to win.

#### Change

`LayoutGridField` no longer copies the globals into each cell's uiSchema, which gave a cell's components globals no field outside a grid got. A cell's `ui:options` hold its own options and the `ui:layoutGrid` entry's props, and the cell carries no `ui:globalOptions`, so its widget's `options` no longer hold a `globalOptions` key. Read globals from the registry, as a component outside a grid does:

```diff
-const label = uiSchema?.['ui:globalOptions']?.label;
+const { label } = getUiOptions(uiSchema, registry.globalUiOptions);
```

Only the root uiSchema's `ui:globalOptions` are read, so move one set on a nested grid's uiSchema to the root.

#### Verify

- A cell's own option, given as `ui:<name>` or in `ui:options`, now beats the global one: a cell with `ui:label: true` shows its label under a global `label: false`.
- Components in cells see the same globals as components outside a grid.

### A LayoutMultiSchemaField selector widget gets option indexes where options share or don't pin a selector value

- packages: `@rjsf/core`
- uses: `custom-widgets`, `ui-schema`, `form-props`
- schema: `any-of-one-of`
- affects: `code`, `experience`
- related: [layout-grid-cell-custom-selector-widget-and-template](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/layout-grid-cell-custom-selector-widget-and-template.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/layout-multi-schema-field-selector-widget-uses-option-indexes.md

A `LayoutMultiSchemaField` selector widget got selector values, and now gets each option's index where options share a value or one pins none. Have a custom selector widget call `onChange` with the option's index.

#### Detect

- In your schema and `uiSchema`: a `LayoutMultiSchemaField`, as a discriminated layout grid cell renders, whose `anyOf`/`oneOf` options include two that read the same `ui:optionsSchemaSelector` value, such as the options a merge of lists builds from one option, or one that doesn't pin the selector, such as `{ properties: { kind: { type: 'string' } } }` beside options with `kind: { const: ... }`.
- In your `widgets`: a selector `ui:widget` for such a field that reads `value` or `options.enumOptions[i].value` as a selector value, or calls `onChange` with one.
- With `ui:optionValueFormat: 'realValue'`: native form data or tests that read the value the select posts.
- On the rendered page, before: picking an option that shares its selector value with an earlier one showed and switched to the earlier one, and picking the option that pins no value cleared the selection ([#5930](https://github.com/rjsf-team/react-jsonschema-form/issues/5930), [#5962](https://github.com/rjsf-team/react-jsonschema-form/issues/5962)).

#### Change

The widget of such a field is handed each option's index as its value. A custom selector `ui:widget` gets the shown option's index as `value` and in `options.enumOptions`, and has to call `onChange` with an index, since any other value clears the selection. `value` is `undefined` while the data's selector value names none of the options and the layout grid renders no option's cells, as for a value no option pins or takes, or no value among options sharing one. With `ui:optionValueFormat: 'realValue'`, the select's options post indexes.

The form still writes the picked option's selector value into the data, `onFocus` and `onBlur` still get that value, and `ui:enumDisabled` and `ui:optgroups` still name selector values.

Have a custom selector widget on such a list report the option it means by its place in `options.enumOptions`, found by the option's `schema` with [`getOptionSelectorValue()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#getoptionselectorvalues-extends-strictrjsfschema--rjsfschema), as the form reads it:

```diff
-onChange('b');
+onChange(options.enumOptions.findIndex(({ schema }) => getOptionSelectorValue(getPropertySchema(schema, 'kind')) === 'b'));
```

See [`oneOf`, `anyOf`, and `allOf`](https://rjsf-team.github.io/react-jsonschema-form/docs/json-schema/oneof#allof) for the options a merge of lists builds.

#### Verify

- Picking each option shows that option, the one sharing an earlier option's selector value and the one pinning none included.
- A custom selector widget shows no option selected while `value` is `undefined`, and picking one there shows it.
- The data holds the picked option's selector value, and your `onFocus`/`onBlur` handlers, `ui:enumDisabled` and `ui:optgroups` still work with selector values.

### liveValidate and liveOmit no longer take a boolean

- packages: `@rjsf/core`
- uses: `form-props`
- schema: `any`
- affects: `code`
- warning: `live-validate-boolean`
- codemod: `form-props`
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/live-validate-live-omit-booleans-removed.md

The deprecated boolean values for the `liveValidate` and `liveOmit` Form props have been removed. Use `'onChange'` in place of `true`, and omit the prop or pass `undefined` in place of `false`.

#### Detect

- Your `Form` passes `liveValidate` or `liveOmit` as a boolean, including the bare `liveValidate` shorthand; the type checker reports `error TS2322: Type 'true' is not assignable to type '"onBlur" | "onChange" | undefined'.`, or the same with `'false'`.
- In development, the console shows a warning ending in `[live-validate-boolean]` for a form passed `liveValidate` or `liveOmit` as a boolean. [`setWarningOptions()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#setwarningoptions) can make it throw.

#### Change

The `boolean` options for `FormProps.liveValidate` and `FormProps.liveOmit`, deprecated in a prior release, have been removed. Use `'onChange'` in place of `true`, or omit the prop (or pass `undefined`) in place of `false`:

```diff codemod
-<Form liveValidate liveOmit={false} schema={schema} validator={validator} />
+<Form liveValidate='onChange' schema={schema} validator={validator} />
```

#### Verify

- The form still validates on each change where you used `true`.
- The `live-validate-boolean` warning no longer appears.

### localToUTC can return null

- packages: `@rjsf/utils`
- uses: `utils-api`, `typescript`
- schema: `dates`
- affects: `code`
- codemod: `flag`
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/local-to-utc-can-return-null.md

`localToUTC()` now takes `unknown` and is typed to return `string | null | undefined`, where it was inferred as `string | undefined`. Map `null` to the value you store, for example with `?? undefined`.

#### Detect

- Your code calls `localToUTC()` from `@rjsf/utils` and assigns the result to a `string | undefined`.
- The type checker reports `Type 'string | null | undefined' is not assignable to type 'string | undefined'.`

#### Change

`null` isn't a new result. `localToUTC()` has always returned it for a value `Date` can't read, since `toJSON()` gives `null` for an invalid date though its type says `string`. Map `null` to the value it should store:

```diff
-const utc: string | undefined = localToUTC(value);
+const utc: string | undefined = localToUTC(value) ?? undefined;
```

#### Verify

- Your code compiles.
- A value `Date` throws for, such as a bigint or a symbol, now gives `null` instead of throwing, so code that caught that error no longer sees it.

### A localizer gets quoted property names from a precompiled or ata validator

- packages: `@rjsf/validator-ajv8`, `@rjsf/validator-ata`
- uses: `custom-validator`, `markup`
- schema: `any`
- affects: `code`, `experience`
- codemod: `flag`
- related: [precompiled-validator-takes-an-options-object](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/precompiled-validator-takes-an-options-object.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/localizer-gets-quoted-property-names.md

A `localizer` for a precompiled or ata validator now gets property names in error params quoted, such as `'foo'`. Strip the quotes before looking a name up, and update snapshots of untitled messages.

#### Detect

- Your code passes a `localizer` to `createPrecompiledValidator()` from `@rjsf/validator-ajv8`, or to `customizeValidator()` or `createPrecompiledValidator()` from `@rjsf/validator-ata`.
- That localizer reads the `missingProperty`, `property` or (for `@rjsf/validator-ajv8`) `deps` params of an error.
- Your snapshots hold localized messages for properties with no title.

#### Change

Each property name in the `missingProperty` and `property` params now arrives quoted, such as `'foo'` where it was `foo`, as `customizeValidator()` from `@rjsf/validator-ajv8` already did. For `@rjsf/validator-ajv8`, each name in `deps` is quoted too. The quotes let these validators replace the name in a localized message with the property's `title` or `ui:title`.

A property with no title keeps its key, now quoted. With `ajv-i18n`'s Spanish messages a missing untitled `foo` reads `debe tener la propiedad requerida 'foo'` where it read `debe tener la propiedad requerida foo`. Update the snapshots that hold such messages.

A localizer that looks a property up by its param, such as in a map of labels, strips the quotes first:

```diff
-error.message = labels[error.params.missingProperty];
+error.message = labels[error.params.missingProperty.slice(1, -1)];
```

#### Verify

- Messages show the property's `title` or `ui:title` where it has one, and your label lookups find their entries.
- The localizer gets copies of the errors, and only the `message` it sets on each is kept, so other edits to the error have no effect.
- The errors `rawValidation()` returns keep their params unquoted.

### makeAllReferencesAbsolute is removed

- packages: `@rjsf/utils`
- uses: `utils-api`
- schema: `refs`
- affects: `code`
- codemod: `flag`
- related: [get-root-schema-returns-the-schema-as-passed](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/get-root-schema-returns-the-schema-as-passed.md), [deep-imports-removed](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/deep-imports-removed.md), [ui-definitions-keyed-by-ref-as-written](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ui-definitions-keyed-by-ref-as-written.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/make-all-references-absolute-removed.md

`makeAllReferencesAbsolute()`, which only a deep import of `@rjsf/utils` reached, is removed. Hand your schema to `Form` or `createSchemaUtils()` as it is, since each `$ref` now resolves against the `$id`s around it.

#### Detect

- In your code: `makeAllReferencesAbsolute`, imported through a deep path such as `@rjsf/utils/lib/findSchemaDefinition.js`, since the package root never exported it.
- Type checker: `Cannot find module '@rjsf/utils/lib/findSchemaDefinition.js' or its corresponding type declarations.`

#### Change

`makeAllReferencesAbsolute()` is removed, and paths under `lib/` no longer resolve (see [Imports from a package's lib folder no longer resolve](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/deep-imports-removed.md)). `createSchemaUtils()` keeps the root as given and resolves each `$ref` against the `$id`s around it where it is looked up (see [createSchemaUtils keeps the root schema as given, without rewriting its $refs against its $id](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/get-root-schema-returns-the-schema-as-passed.md)), so a schema it rewrote before it was handed to `Form` or `createSchemaUtils()` can be handed over as it is:

```diff
-import { makeAllReferencesAbsolute } from '@rjsf/utils/lib/findSchemaDefinition.js';
-const schema = makeAllReferencesAbsolute(rawSchema, rawSchema.$id);
-<Form schema={schema} validator={validator} />
+<Form schema={rawSchema} validator={validator} />
```

If you keyed `ui:definitions` entries by the rewritten absolute `$ref`s, rename them to the `$ref`s as written; see [A ui:definitions entry is keyed by the $ref as the schema writes it](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ui-definitions-keyed-by-ref-as-written.md).

#### Verify

- The import is gone and the type checker reports no missing module.
- The form renders the same fields from the unmodified schema.

### mergeObjects and mergeSchemas throw when the first argument is null or undefined

- packages: `@rjsf/utils`
- uses: `utils-api`
- schema: `any`
- affects: `code`
- codemod: `signatures`
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/merge-objects-requires-object-first-argument.md

`mergeObjects()` and `mergeSchemas()` used to treat an `undefined` or `null` first argument as `{}`, and now throw a `TypeError` when the second has keys. Pass `maybeObject ?? {}`.

#### Detect

- In your code: calls to `mergeObjects()` or `mergeSchemas()` from `@rjsf/utils` whose first argument can be `undefined` or `null`, such as one typed `any` or cast past the checker.
- A `TypeError` thrown from one of them at runtime.

#### Change

Their signatures always asked for an object, so this affects only code that called them with a value TypeScript didn't check. Pass `{}` instead:

```diff
-mergeObjects(maybeDefaults, overrides);
+mergeObjects(maybeDefaults ?? {}, overrides);
```

#### Verify

- The calls no longer throw.
- Where the left-hand value at a key is a primitive or an array and the right-hand one is an object, the right-hand object now replaces it, as a falsy left-hand value already did. Check results that relied on the old merge at such a key.

### A custom field named by ui:field or $id renders once per data path

- packages: `@rjsf/core`
- uses: `custom-fields`
- schema: `any-of-one-of`
- affects: `code`, `appearance`
- warning: `option-field-ignored`
- related: [custom-field-rendering-schemafield-gets-default-field](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-field-rendering-schemafield-gets-default-field.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/named-custom-field-applies-once-per-data-path.md

A custom field named by `$id` used to be skipped beside `anyOf`/`oneOf` and one named by `ui:field` rendered twice; both now render once per data path, and an option's own `ui:field` under it is ignored with a warning. Update tests and move option fields.

#### Detect

- Your schema names a registered custom field through `$id`, or your uiSchema sets `ui:field` on a field with `anyOf`/`oneOf` options, or on one of those options.
- The console warns that an option's `ui:field` is ignored because a field is already named for that path, ending in `[option-field-ignored]`.
- Tests or snapshots that expect a custom field twice, or not at all, beside an option selector.

#### Change

A field's own `ui:field` and the schema's `$id` name a custom field through one slot, read in that order, so a field named by `$id` renders the way one named by `ui:field` does ([#5391](https://github.com/rjsf-team/react-jsonschema-form/issues/5391)). A named field is applied once per data path ([#5377](https://github.com/rjsf-team/react-jsonschema-form/issues/5377)): a `SchemaField` rendered for the same data below it, and the selected `anyOf`/`oneOf` option, render as though no field were named.

"Before" is what 6.11.0 gives. With `fields={{ MyField }}` and `anyOf = { type: 'string', anyOf: [{ minLength: 2 }, { maxLength: 5 }] }`:

- `schema: { $id: 'MyField', ...anyOf }`. Before: `MyField` is not rendered; the option selector and the selected option's input render. After: `MyField` renders beside the option selector, above the selected option's input.
- `schema: { $id: 'MyField', ...anyOf }` with `uiSchema: { 'ui:fieldReplacesAnyOrOneOf': true }`. Before: `MyField` is not rendered; the option selector and the selected option's input render. After: `MyField` renders alone, in place of the options.
- `schema: anyOf` with `uiSchema: { 'ui:field': 'MyField' }`. Before: `MyField` renders twice, beside the option selector and again in place of the selected option's input. After: once beside the option selector, and the selected option renders its own input ([#5358](https://github.com/rjsf-team/react-jsonschema-form/issues/5358)). The field's own label is still left to `MyField`, as a `ui:field` always left it.
- `schema: anyOf` with `uiSchema: { 'ui:field': 'MyField', anyOf: [{ 'ui:field': 'OptionField' }, {}] }` and `OptionField` registered too. Before: `MyField` beside the option selector, and `OptionField` for the selected option. After: `MyField` beside the option selector, and the selected option's own input. The option renders at the data path `MyField` was named for, so its own `ui:field` is not applied, and the console warns once that it is ignored. A `ui:field` from a `ui:definitions` entry for the option's `$ref` is ignored the same way, and the warning names `uiSchema.anyOf[0]`, the entry the definition is copied into. An option naming `OptionField` by `$id` (`anyOf: [{ $id: 'OptionField', minLength: 2 }, { maxLength: 5 }]`) is ignored too, without a warning; 6.11.0 rendered it as `MyField` a second time.

To render a different custom field for an option, name it on the option alone and leave the union without a `ui:field`:

```diff
-uiSchema = { 'ui:field': 'MyField', anyOf: [{ 'ui:field': 'OptionField' }, {}] };
+uiSchema = { anyOf: [{ 'ui:field': 'OptionField' }, {}] };
```

#### Verify

- Each named custom field renders once.
- The console no longer warns about an ignored option `ui:field`. [`setWarningOptions()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#setwarningoptions) can make the `option-field-ignored` warning throw.
- Without a `ui:field` on the union, the option's own field renders, as before.

### A custom ObjectFieldTemplate calls registry.schemaUtils.canExpand

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `custom-templates`, `utils-api`
- schema: `any`
- affects: `code`
- codemod: `renames`
- related: [schema-utils-type-gains-can-expand](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/schema-utils-type-gains-can-expand.md), [utils-exports-only-what-rjsf-packages-use](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/utils-exports-only-what-rjsf-packages-use.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/object-field-template-calls-schema-utils-can-expand.md

`@rjsf/utils` no longer exports `canExpand()`, since whether an object takes extra keys now depends on the form's `SchemaContext`. Call `registry.schemaUtils.canExpand(schema, uiSchema, formData)` in your `ObjectFieldTemplate` instead.

#### Detect

- Your custom `ObjectFieldTemplate` imports `canExpand` from `@rjsf/utils` to decide whether to show its Add button.
- The type checker reports `Module '"@rjsf/utils"' has no exported member 'canExpand'.`

#### Change

Whether an object naming no `additionalProperties` takes extra keys is now a form setting, `additionalPropertiesWhenAbsent`, which travels in the `SchemaContext` ([#2137](https://github.com/rjsf-team/react-jsonschema-form/issues/2137)). Every theme's `ObjectFieldTemplate` now calls `registry.schemaUtils.canExpand()`, which passes the form's own `SchemaContext`, and `@rjsf/utils` no longer exports `canExpand()` itself (see [@rjsf/utils no longer exports utilities no other RJSF package uses](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/utils-exports-only-what-rjsf-packages-use.md)).

Do the same in your template:

```diff
-import { canExpand } from '@rjsf/utils';
-{canExpand(schema, uiSchema, formData) && <AddButton onClick={onAddProperty} />}
+{registry.schemaUtils.canExpand(schema, uiSchema, formData) && <AddButton onClick={onAddProperty} />}
```

#### Verify

- Your template compiles and shows the Add button on the same objects the built-in themes do.
- If you implement `SchemaUtilsType` yourself, it needs the new methods; see [SchemaUtilsType gains canExpand and allowsAdditionalProperties](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/schema-utils-type-gains-can-expand.md).

### ObjectFieldTemplatePropertyType is generic and types its content

- packages: `@rjsf/utils`
- uses: `typescript`, `custom-templates`
- schema: `any`
- affects: `code`
- codemod: `flag`
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/object-field-template-property-type-is-generic.md

`ObjectFieldTemplatePropertyType` is now generic over `<T, S, F>` and types `content` as `ReactElement<Pick<FieldProps<T, S, F>, 'schema' | 'uiSchema'>>`. Fix explicit type arguments and any code that read `content.props` as `any`.

#### Detect

- Your TypeScript code writes `ObjectFieldTemplatePropertyType` with explicit, non-default type arguments.
- Your `ObjectFieldTemplate` reads `content.props` of a property as `any`, and the type checker now reports any other prop, for example `error TS2339: Property 'onChange' does not exist on type 'Pick<FieldProps<…>, "schema" | "uiSchema">'.`

#### Change

`ObjectFieldTemplatePropertyType` in `@rjsf/utils` is now generic (`<T, S, F>`, defaulted like every other RJSF generic type), and its `content` field is typed as `ReactElement<Pick<FieldProps<T, S, F>, 'schema' | 'uiSchema'>>` instead of a bare `ReactElement`. `ObjectFieldTemplateProps['properties']` threads its own `<T, S, F>` through to it.

```diff
-const property: ObjectFieldTemplatePropertyType = props.properties[0];
-const schema = property.content.props.schema as MySchema;
+const property: ObjectFieldTemplatePropertyType<MyData, MySchema> = props.properties[0];
+const schema = property.content.props.schema;
```

#### Verify

- Your template compiles, reading only `schema` and `uiSchema` from `content.props`.

### A custom ObjectFieldTemplate spreads addButtonProps onto its AddButton

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `custom-templates`
- schema: `additional-properties`
- affects: `code`, `experience`
- related: [add-buttons-titled-add-item-or-after-their-object](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/add-buttons-titled-add-item-or-after-their-object.md), [object-field-template-calls-schema-utils-can-expand](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/object-field-template-calls-schema-utils-can-expand.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/object-field-template-spreads-add-button-props.md

An object's Add button is now titled after the object through the new `addButtonProps` prop of `ObjectFieldTemplateProps`, which a custom template doesn't pass on. Spread `addButtonProps` onto the template's `AddButton`.

#### Detect

- In your code, a custom `ObjectFieldTemplate` that renders an `AddButton` without `addButtonProps`.
- On the page, its Add button keeps the theme's default title where the default template's reads `Add` and the object's title, such as `Add Address`.
- In your code, a custom `AddButton` that ignores its `title` prop or has no title of its own.

#### Change

`ObjectFieldTemplateProps` has an `addButtonProps` prop, `{ title }`. It is undefined for an object with no title or name, or when `translateString` gives an empty `TranslatableString.AddNamedButton`. A custom `ObjectFieldTemplate` spreads it onto its `AddButton` to title it after the object:

```tsx skip-check
<AddButton id={buttonId(id, 'add')} onClick={onAddProperty} {...addButtonProps} registry={registry} />
```

A custom `AddButton` receives that title as its `title` prop, and should keep a default for when there is none, as the themes' do.

#### Verify

- The template's Add button is titled after its object, and an untitled object's keeps the default title.

### The onSubmit event is typed SubmitEvent instead of FormEvent

- packages: `@rjsf/core`
- uses: `typescript`
- schema: `any`
- affects: `code`
- related: [types-react-19-2-18-required](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/types-react-19-2-18-required.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/on-submit-event-is-a-submit-event.md

The `event` parameter of `onSubmit` is now typed `SubmitEvent<HTMLFormElement>` instead of the deprecated `FormEvent<any>`. Annotate your handler's event parameter as `SubmitEvent` from `react`.

#### Detect

- Your TypeScript `onSubmit` handler annotates its event parameter as `FormEvent` from `react`. The type checker still accepts it, but `FormEvent` is deprecated.

#### Change

The `event` parameter passed to `onSubmit` is now typed as `SubmitEvent<HTMLFormElement>` instead of the deprecated `FormEvent<any>`, both from `react`. `FormEvent` doesn't correspond to a real event type and is annotated `@deprecated` in `@types/react` in favor of `SubmitEvent`, `ChangeEvent`, `InputEvent`, or `SyntheticEvent`.

```diff
-import type { FormEvent } from 'react';
+import type { SubmitEvent } from 'react';

-function handleSubmit(data: IChangeEvent, event: FormEvent<any>) {
+function handleSubmit(data: IChangeEvent, event: SubmitEvent<HTMLFormElement>) {
```

`SubmitEvent` needs `@types/react` 19.2.18 or later; see [@types/react 19.2.18 or later is required](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/types-react-19-2-18-required.md).

#### Verify

- Your `onSubmit` handler compiles.

### The errorSchema a field passes to onChange is taken as its own errors

- packages: `@rjsf/core`
- uses: `custom-fields`, `custom-widgets`, `custom-templates`
- schema: `any`
- affects: `code`, `experience`
- codemod: `field-path`
- related: [field-raised-errors-kept-apart-from-validator-errors](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/field-raised-errors-kept-apart-from-validator-errors.md), [array-field-no-longer-passes-error-schema-on-item-moves](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/array-field-no-longer-passes-error-schema-on-item-moves.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/onchange-error-schema-is-the-field-own-errors.md

The `errorSchema` passed to `onChange` used to be compared against validator and `extraErrors` messages; it is now taken whole as the field's own raise. Pass only the errors the field computes, never its `errorSchema` prop.

#### Detect

- In your field, widget or template: its `errorSchema` prop, or a copy of it, passed as the third argument of `onChange`.
- On the rendered page: validator errors or `extraErrors` stay shown after the validator stops reporting them or the parent clears `extraErrors`.

#### Change

The form used to accept the `errorSchema` prop handed back, with the validator's errors and `extraErrors` in it, and worked out by comparing messages which entries were the field's own. An own error that read the same as an `extraErrors` message at the same path was taken for the parent's, and disappeared when the parent cleared `extraErrors`. Now a field that passes its `errorSchema` prop back claims every error in it, and they stay on display until the field raises again. A field that raises the messages it computes needs no change. Pass only what the field raises:

```diff
-onChange(newValue, fieldPath, errorSchema);
-onChange(newValue, fieldPath, { ...errorSchema, __errors: [...(errorSchema?.__errors ?? []), 'Bad value'] });
+onChange(newValue, fieldPath);
+onChange(newValue, fieldPath, { __errors: ['Bad value'] });
```

A raise takes the validator's errors at and below its path off the display until the form validates again, so raise at the narrowest path the error belongs to. A raise at an object's path removes the validator's errors of the properties below it. It also replaces the errors the fields below it raised themselves, since a raise is everything the field has to say about its path, so a raise at the root replaces those of every field in the form.

Some built-in controls change errors without an `errorSchema`:

- The optional data controls no longer pass the field's `errorSchema` back. Adding data passes none. Removing it passes an empty one, which clears the errors at and below the removed value, the validator's and the fields' own. Removing an additional property clears the errors at and below its key the same way.
- Renaming an additional property moves the errors under its key to the new name, where they stayed under the old one.
- Switching the option of a `oneOf` or `anyOf` drops the errors the fields raised under every key the old option declared or the data held, and at the field's own path. The validator's errors go only under keys the new option doesn't declare. Under a key it declares too they stay until the form validates again, as does one on the switched field itself. A property the schema declares beside its options keeps its errors.

#### Verify

- Clearing `extraErrors` removes those errors, and validator errors go once the value is valid.
- Your field's own errors show and clear as the field raises them.

### onChange runs before the inputs show the new value

- packages: `@rjsf/core`
- uses: `form-props`, `form-ref`
- schema: `any`
- affects: `code`
- related: [form-ref-needs-form-data-type](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/form-ref-needs-form-data-type.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/onchange-runs-before-the-inputs-update.md

`onChange` now runs before React updates the inputs, so the DOM still shows the old value. Read the value from `event.formData`, or from `getFormData()` outside `onChange`, and move code that needs the updated DOM into an Effect.

#### Detect

- An `onChange` handler in your code that reads input values from the DOM, such as `document.querySelector('#root_title').value`.
- An `onChange` handler that measures or focuses inputs and expects them to show the edit.
- A `FormRef` call, such as `setFieldValue()` or `reset()`, wrapped in `startTransition()`.

#### Change

`onChange` now runs before the inputs show the new value. Take the value from the event:

```diff
 const onChange = (event) => {
-  const title = document.querySelector('#root_title').value;
-  saveDraft({ title });
+  saveDraft(event.formData);
 };
```

Outside `onChange`, call `getFormData()` on the form ref (see [the FormRef type](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/form-ref-needs-form-data-type.md)). It returns the form's current value, including edits made earlier in the same tick. Code that needs the updated DOM itself belongs in an Effect.

Form stores edits synchronously, so a `FormRef` call wrapped in `startTransition()` still runs at once and doesn't become non-blocking. Remove the wrapper:

```diff
-startTransition(() => formRef.current?.setFieldValue('title', 'Draft'));
+formRef.current?.setFieldValue('title', 'Draft');
```

#### Verify

- What your `onChange` saves matches the value the user just entered, not the one before it.
- No `onChange` handler reads input values from the DOM.
- No `FormRef` call is wrapped in `startTransition()`.

### optionsList returns undefined instead of throwing for options that aren't constants

- packages: `@rjsf/utils`
- uses: `utils-api`
- schema: `any-of-one-of`
- affects: `code`, `experience`
- codemod: `flag`
- related: [property-names-like-proto-are-read-as-own-keys](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/property-names-like-proto-are-read-as-own-keys.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/options-list-returns-undefined-for-non-constant-options.md

`optionsList()` used to throw on an `anyOf`/`oneOf` that isn't made of constants, and `getRenderedOptionSchema()` now flags an object parent's option. Handle an `undefined` result and treat the flagged option as offering no extra keys.

#### Detect

- In your code, a call to `optionsList()` from `@rjsf/utils` on an `anyOf`/`oneOf` schema, especially inside a `try`/`catch`.
- In your code, a call to `getRenderedOptionSchema()` from `@rjsf/utils`, or tests that compare its result.
- On the rendered page, an untitled object or array option labelled `[object Object]`.

#### Change

`optionsList()` returns `undefined` instead of throwing when the `anyOf`/`oneOf` it reads isn't made of constants and no selector field names where the values are. Check for `undefined` in place of catching the error:

```diff
-let options;
-try {
-  options = optionsList(schema, uiSchema);
-} catch {
-  options = undefined;
-}
+const options = optionsList(schema, uiSchema);
```

An option with no title and an object or array value is labelled with its JSON instead of `[object Object]`.

`getRenderedOptionSchema()` marks the option of an object parent with a Symbol flag, beside the `required` list and type it already took. Its field then offers no extra key beside the parent's, even where the form reads an absent `additionalProperties` as allowing any key. Tests that compare its result with `toEqual` may need updating.

#### Verify

- Your code handles an `undefined` options list.
- Object and array options show readable labels.

### Type a set of templates as PartialTemplatesType instead of an Omit of TemplatesType

- packages: `@rjsf/utils`
- uses: `typescript`, `custom-templates`, `custom-theme`
- schema: `any`
- affects: `code`
- codemod: `flag`
- related: [templates-prop-checks-template-props](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/templates-prop-checks-template-props.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/partial-templates-type-for-template-sets.md

An `Omit` of `TemplatesType` with literal keys collapses to its index signature and checks none of the declared templates. Type the set as the new `PartialTemplatesType`, or build it from `DeclaredTemplatesType` and `CustomTemplateEntries`.

#### Detect

- In your code: a set of templates typed as `Omit<TemplatesType, …>` or `Partial<Omit<TemplatesType, …>>`.
- Nothing reports the `Omit` forms: they compile while checking none of the templates they hold.

#### Change

`TemplatesType` has a string index signature for custom entries, so an `Omit` of it with literal keys, such as `Omit<TemplatesType, 'ButtonTemplates'>`, collapses to that signature and checks none of the declared templates. Type a set of templates as the new `PartialTemplatesType`, the type of the `templates` prop of `Form`. It checks each declared template, takes any of the `ButtonTemplates` on their own, and takes custom entries:

```diff
-import { TemplatesType } from '@rjsf/utils';
+import { PartialTemplatesType } from '@rjsf/utils';

-const templates: Partial<Omit<TemplatesType, 'ButtonTemplates'>> = {
+const templates: PartialTemplatesType = {
   FieldTemplate: MyFieldTemplate,
   MyTemplate,
 };
```

A `PartialTemplatesType` doesn't fit where a `Partial<TemplatesType>` is expected, such as the return type of a theme's `generateTemplates()`, because its `ButtonTemplates` may leave buttons out. Type a value that goes there as `Partial<TemplatesType>`, which checks the declared templates too but needs every button in a `ButtonTemplates` it holds.

To leave out other templates, omit them from the new `DeclaredTemplatesType`, the part of `TemplatesType` without that signature. Add the new `CustomTemplateEntries`, the part with it, if the type holds custom entries too. That signature takes a key you omitted unchecked, so declare it again with the type you want. See [Typing a set of templates](https://rjsf-team.github.io/react-jsonschema-form/docs/advanced-customization/custom-templates#typing-a-set-of-templates).

#### Verify

- The type checker now reports a declared template in the set whose props don't match, and you fix it as in [The templates prop checks each declared template against its props](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/templates-prop-checks-template-props.md).
- Nothing changes at runtime.

### getUsedFormData, getFieldNames, toPathSchema and PathSchema are removed

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `form-ref`, `utils-api`, `typescript`
- schema: `any`
- affects: `code`
- codemod: `flag`
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/path-schema-helpers-removed.md

The deprecated `getUsedFormData`, `getFieldNames`, `toPathSchema` and `PathSchema` are removed from `Form`, `@rjsf/utils` and `SchemaUtils`. There is no direct replacement, so rewrite that code without them.

#### Detect

- Your code calls the `Form.getUsedFormData()` or `Form.getFieldNames()` instance methods through a ref.
- Your code imports `getUsedFormData`, `getFieldNames`, `toPathSchema` or the `PathSchema` type from `@rjsf/utils`, or calls `SchemaUtils.toPathSchema()`.
- The type checker reports an import as `error TS2305: Module '"@rjsf/utils"' has no exported member 'toPathSchema'.` and a method as `error TS2339: Property 'getFieldNames' does not exist on type 'FormRef<…>'.`

#### Change

These APIs, deprecated in prior releases, have been removed:

- The `Form.getUsedFormData()` and `Form.getFieldNames()` instance methods, and the underlying `getUsedFormData` and `getFieldNames` exports from `@rjsf/utils`.
- `toPathSchema()` exported from `@rjsf/utils`, and `SchemaUtils.toPathSchema()`.
- The `PathSchema` type exported from `@rjsf/utils`.

There is no direct replacement. Rewrite the code that used them without them.

#### Verify

- Your code compiles with no imports or calls of these names.

#### If you can't preserve it

No v7 API returns a path schema or the list of field names, so code that depended on them has to derive that from your own schema.

### createPrecompiledValidator() returns its validator class

- packages: `@rjsf/validator-ajv8`, `@rjsf/validator-ata`
- uses: `custom-validator`, `typescript`
- schema: `any`
- affects: `code`
- related: [precompiled-validator-takes-an-options-object](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/precompiled-validator-takes-an-options-object.md), [raw-validation-returns-validator-error-type](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/raw-validation-returns-validator-error-type.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/precompiled-validator-returns-its-class.md

`createPrecompiledValidator()` now returns `AJV8PrecompiledValidator` or `ATAPrecompiledValidator` where it returned `ValidatorType`. Annotate a variable you later reassign as `ValidatorType<S, F>`.

#### Detect

- Your code stores the result of `createPrecompiledValidator()` in a variable or state and later assigns it another validator, such as one from `customizeValidator()`.
- The type checker reports `TS2740: Type 'AJV8Validator<JSONSchema7, object>' is missing the following properties from type 'AJV8PrecompiledValidator<JSONSchema7, object>': rootSchema, validateFns, mainValidator, schemaContext, and 3 more` on that assignment.

#### Change

`createPrecompiledValidator()` returns its class, `AJV8PrecompiledValidator` from `@rjsf/validator-ajv8` or `ATAPrecompiledValidator` from `@rjsf/validator-ata`. A variable or state it initializes takes that class as its type. Annotate the variable as `ValidatorType<S, F>`, or pass it as the type argument of `useState<ValidatorType>()`:

```diff
-let validator = createPrecompiledValidator(validateFns, schema);
+let validator: ValidatorType = createPrecompiledValidator(validateFns, schema);
 validator = customizeValidator();
```

#### Verify

- The reassignment type-checks.
- The annotation types the `rawValidation()` errors as `unknown[]` again, where the class gives `ErrorObject[]`. See [rawValidation() returns the validator's error type](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/raw-validation-returns-validator-error-type.md) if you read them.

### createPrecompiledValidator() takes its localizer and suppressDuplicateFiltering in an options object

- packages: `@rjsf/validator-ajv8`, `@rjsf/validator-ata`
- uses: `custom-validator`
- schema: `any`
- affects: `code`
- codemod: `signatures`
- related: [precompiled-validator-returns-its-class](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/precompiled-validator-returns-its-class.md), [localizer-gets-quoted-property-names](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/localizer-gets-quoted-property-names.md), [schema-functions-take-schema-context](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/schema-functions-take-schema-context.md), [validator-type-takes-schema-type-first](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/validator-type-takes-schema-type-first.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/precompiled-validator-takes-an-options-object.md

`createPrecompiledValidator()` used to take `localizer` and `suppressDuplicateFiltering` as its third and fourth arguments. Pass them in an options object as the third argument instead, and drop a leftover data type argument.

#### Detect

- Your code calls `createPrecompiledValidator()` from `@rjsf/validator-ajv8` or `@rjsf/validator-ata` with a `localizer` or `suppressDuplicateFiltering` as its third or fourth argument, including `createPrecompiledValidator(validateFns, schema, undefined, 'all')`.
- Your code passes a data type argument, such as `createPrecompiledValidator<MyData>()`.
- The type checker reports `TS2554: Expected 2-3 arguments, but got 4` for a fourth argument, or `TS2559: Type '(e: any) => void' has no properties in common with type 'PrecompiledValidatorOptionsType<StrictRJSFSchema>'` for a `localizer` passed as the third.
- In untyped code that still passes them positionally, nothing reports it: a `localizer` third stops localizing, and a fourth argument is ignored. A `null` third throws a `TypeError`.

#### Change

The third argument is now an options object holding `localizer`, `suppressDuplicateFiltering` and `customMergeAllOf`, and there is no fourth. Drop a leftover data type argument too, since the first type argument is now the schema type, as [ValidatorType and customizeValidator take the schema type first](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/validator-type-takes-schema-type-first.md) describes:

```diff
-const validator = createPrecompiledValidator<MyData>(validateFns, schema, localize, suppressDuplicateFiltering);
+const validator = createPrecompiledValidator(validateFns, schema, { localizer: localize, suppressDuplicateFiltering });
```

For `customMergeAllOf`, see [schema functions take a SchemaContext](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/schema-functions-take-schema-context.md). For every option, see `createPrecompiledValidator()` in the [`@rjsf/validator-ajv8`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/validator-ajv8#createprecompiledvalidators-extends-strictrjsfschema--rjsfschema-f-extends-formcontexttype--formcontexttype) and [`@rjsf/validator-ata`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/validator-ata#createprecompiledvalidators-extends-strictrjsfschema--rjsfschema-f-extends-formcontexttype--formcontexttype) references.

#### Verify

- Localized error messages still appear, now with quoted property names as [a localizer gets quoted property names](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/localizer-gets-quoted-property-names.md) describes.
- Duplicate filtering behaves as before.

### createPrecompiledValidator() takes the form's customMergeAllOf

- packages: `@rjsf/validator-ajv8`, `@rjsf/validator-ata`
- uses: `custom-validator`, `form-props`
- schema: `defaults`
- affects: `code`, `data`
- related: [custom-merge-all-of-applies-in-every-schema-function](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-merge-all-of-applies-in-every-schema-function.md), [precompiled-validator-takes-an-options-object](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/precompiled-validator-takes-an-options-object.md), [precompiled-validator-code-must-be-regenerated](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/precompiled-validator-code-must-be-regenerated.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/precompiled-validator-takes-custom-merge-all-of.md

A precompiled validator checked its root schema with the default `allOf` merge, so a form with `customMergeAllOf` could fail that check. Pass `{ customMergeAllOf }` to `createPrecompiledValidator()` so it resolves the root schema as the form does.

#### Detect

- In your code, `createPrecompiledValidator()` from `@rjsf/validator-ajv8` or `@rjsf/validator-ata` used with a `Form` that sets `customMergeAllOf`.
- At runtime, the error "The schema associated with the precompiled validator differs from the rootSchema provided for validation", for a root schema with an `allOf`.

#### Change

A precompiled validator is tied to one root schema compiled once, so it takes the form's `customMergeAllOf` at construction instead of per call:

```diff
-const validator = createPrecompiledValidator(validateFns, schema);
+const validator = createPrecompiledValidator(validateFns, schema, { customMergeAllOf });
```

It uses it when it resolves its own root schema to check the schema it is handed, so the error no longer comes from `validateFormData()`, nor from a schema function scoring `oneOf`/`anyOf` options or resolving a condition against that root schema. The third argument is an options object; see [createPrecompiledValidator() takes its localizer in an options object](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/precompiled-validator-takes-an-options-object.md).

`compileSchemaValidators()` and `compileSchemaValidatorsCode()` take no `customMergeAllOf`: they compile the subschemas the root names, and a schema a merge makes is not compiled; see [Precompiled validator code must be regenerated](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/precompiled-validator-code-must-be-regenerated.md).

#### Verify

Under `liveValidate`, a form with `customMergeAllOf` and an `allOf` in its root schema validates without the "differs from the rootSchema" error.

### A theme that moves the description or help declares the order in presentation

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `custom-templates`, `custom-theme`, `custom-widgets`
- schema: `any`
- affects: `code`, `experience`
- related: [custom-select-widget-applies-aria-props](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-select-widget-applies-aria-props.md), [field-template-reads-the-presentation-plan](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/field-template-reads-the-presentation-plan.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/presentation-declares-description-order.md

Screen readers now announce a field's description ids in the order the field's plan lists them. A theme or form whose templates draw the description or help elsewhere declares `fieldTemplateOrder` or `selectedOptionDescription` in `presentation`.

#### Detect

- In your code, a `FieldTemplate` that draws the description below the control or the help above it.
- A `SelectWidget` of your own that draws the field's description itself, with its selected option's description before it.

#### Change

A control is described by the field's description, help and errors, and for a select by its selected option's description, in the order the plan lists them ([#5367](https://github.com/rjsf-team/react-jsonschema-form/issues/5367), [#5720](https://github.com/rjsf-team/react-jsonschema-form/issues/5720)). The plan assumes the description comes before the control and the help after it.

- A theme or form whose `FieldTemplate` draws the description below the select or the help above it declares the order in `fieldTemplateOrder` in its [`presentation`](https://rjsf-team.github.io/react-jsonschema-form/docs/advanced-customization/custom-themes#presentation).
- One whose `SelectWidget` draws the field's description itself, with its selected option's description before it, declares `selectedOptionDescription: 'beforeDescription'`.

```diff
 const presentation = {
+  fieldTemplateOrder: ['children', 'description', 'help'],
 };
```

#### Verify

A screen reader, or `toHaveAccessibleDescription()`, announces the description, help and option description in the order they appear on screen.

### rawValidation() takes no type argument and returns each validator's own error type

- packages: `@rjsf/utils`, `@rjsf/validator-ajv8`, `@rjsf/validator-ata`, `@rjsf/validator-cfworker`
- uses: `typescript`, `custom-validator`
- schema: `any`
- affects: `code`
- codemod: `signatures`
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/raw-validation-returns-validator-error-type.md

`rawValidation()` no longer takes a type argument: each validator returns its engine's error type, and a bare `ValidatorType` returns `unknown[]`. Drop the type argument and type a stored result as `RawValidationResult<E>`.

#### Detect

- In your code: `rawValidation<…>(…)` called with a type argument; the type checker reports `Expected 0 type arguments, but got 1.` (TS2558).
- In your code: a result of `rawValidation()` stored in state or a variable with a type you wrote out, such as `{ errors?: ErrorObject[] }`.
- In a custom validator: a `rawValidation()` with its own `Result` type parameter that hands back another validator's `rawValidation()`.

#### Change

Each validator returns the errors of its engine, from `customizeValidator()`, the default export and `createPrecompiledValidator()` alike: `ErrorObject` from Ajv for `@rjsf/validator-ajv8`, `ValidationError` from `ata-validator` for `@rjsf/validator-ata`, and `CFWorkerValidationError` for `@rjsf/validator-cfworker`. Each validator package exports its error type, so an app that doesn't depend on the engine itself can import it from there. To type a stored result, use `RawValidationResult` from `@rjsf/utils`:

```diff
-import type { ErrorObject } from 'ajv';
+import type { RawValidationResult } from '@rjsf/utils';
+import type { ErrorObject } from '@rjsf/validator-ajv8';

-const [result, setResult] = useState<{ errors?: ErrorObject[] }>();
-setResult(validator.rawValidation<ErrorObject>(schema, formData));
+const [result, setResult] = useState<RawValidationResult<ErrorObject>>();
+setResult(validator.rawValidation(schema, formData));
```

That diff needs `validator` to have a concrete type, as `customizeValidator()`, the default export and `createPrecompiledValidator()` give it. Code that holds it as `ValidatorType`, as `Form` and `Registry` do, has only `unknown[]` errors, so assert the engine you know you have: `setResult(validator.rawValidation(schema, formData) as RawValidationResult<ErrorObject>)`.

A custom validator that hands back another validator's `rawValidation()` drops its own `Result` type parameter, since that call's errors are no longer `Result[]`.

#### Verify

- The type checker accepts your `rawValidation()` calls and stored results.
- Nothing changes at runtime.

### Expanding a $ref cycle in a custom field uses expandRefCycle

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `custom-fields`, `markup`
- schema: `refs`
- affects: `code`, `experience`
- codemod: `flag`
- related: [sanitize-keeps-or-drops-values-by-field-tree](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/sanitize-keeps-or-drops-values-by-field-tree.md), [ui-required-and-omit-extra-data-read-option-on-screen](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ui-required-and-omit-extra-data-read-option-on-screen.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ref-cycle-expansion-uses-expand-ref-cycle.md

Which `$ref` cycles are expanded is now form state, and `retrieveSchema()` no longer reads `RJSF_REF_CYCLE_KEY: false` as an expansion. A custom field that wrote that flag calls `expandRefCycle(schema, rootSchema)` from `@rjsf/utils` instead.

#### Detect

- In your code: `{ ...schema, [RJSF_REF_CYCLE_KEY]: false }` or any write of `RJSF_REF_CYCLE_KEY` to expand a field.
- Tests that expand a recursive `$ref` field, remount the field, and expect the Expand button again.

#### Change

`CyclicSchemaField` reads which fields are expanded from the form and renders an expanded one from `expandRefCycle(schema, rootSchema)`, which `@rjsf/utils` exports. `retrieveSchema()` no longer reads `RJSF_REF_CYCLE_KEY: false` on a copy of a flagged schema as an expansion: the copy is resolved like any other copy of the field it was made from, keeping its `$ref` path, so its recursion collapses where the field's would.

```diff
-import { RJSF_REF_CYCLE_KEY } from '@rjsf/utils';
-const expanded = { ...schema, [RJSF_REF_CYCLE_KEY]: false };
+import { expandRefCycle } from '@rjsf/utils';
+const expanded = expandRefCycle(schema, registry.rootSchema);
```

An expansion now survives the field remounting. With `t: { $ref: node }` and `node = { type: 'object', properties: { name: { type: 'string' }, child: { $ref: node } } }`, click `#root_t_child__expand`, then render the form with `t: { 'ui:field': Nothing }` and again without it. Before: `#root_t_child__expand` again. After: `root_t_child_name` and `#root_t_child_child__expand`, as before the remount. Update tests that expected the collapsed field.

The expanded cycles also decide what sanitizing, `ui:required` and `omitExtraData` read; see [Form keeps or drops a value by comparing the field trees before and after a change](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/sanitize-keeps-or-drops-values-by-field-tree.md).

#### Verify

- Your custom field's expansion renders the next level of the cycle.
- No code writes `RJSF_REF_CYCLE_KEY`.

### Refusing or rewriting an edit moves from onChange to transformChange

- packages: `@rjsf/core`
- uses: `form-props`
- schema: `any`
- affects: `code`, `data`
- related: [form-takes-initial-form-data-or-form-data](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/form-takes-initial-form-data-or-form-data.md), [form-data-shows-each-new-value-you-pass](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/form-data-shows-each-new-value-you-pass.md), [transform-change-keeps-cleared-keys](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/transform-change-keeps-cleared-keys.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/refuse-or-rewrite-edits-in-transform-change.md

The form now applies an edit before `onChange` reports it, so not storing the event no longer refuses it, and a rewrite that undoes the edit leaves it shown. Move that logic into `transformChange(next, previous)`.

#### Detect

- An `onChange` in your code that returns early without storing the event, to refuse an edit.
- An `onChange` that stores a rewritten copy of `formData` that can undo the edit just made, such as a trimmed string, which drops the space just typed.
- A form passed `initialFormData` whose `onChange` rewrites `formData` or computes a field from other fields and passes the result back, which the form doesn't read after mount.

#### Change

By the time `onChange` runs, the form has already applied the edit, so not storing the event no longer refuses it, under either prop. `onChange` reports an edit and no longer decides it. That decision goes in [`transformChange`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/form-props#transformchange). A parent passing `formData` can still store a rewritten value, which the form then shows, unless the rewrite gives back the value passed before (see [A form passed formData shows each new value you pass](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/form-data-shows-each-new-value-you-pass.md)), but a refusal goes here. It is a pure function that receives the data the edit produced (`next`) and the data before it (`previous`), and returns the data the form should keep. The form calls it for every edit, from a field or from `setFieldValue()`, and for those alone, before it stores, validates and reports the result. What the form derives on its own (its defaults, the live omit a blur runs and a `reset()`) is stored without it, and only the last two are reported through `onChange`. The defaults are filled in on mount and again when the `schema`, a `ui:emptyValue`, `defaultFormStateBehavior` or `additionalPropertiesWhenAbsent` changes.

```diff
-const onChange = ({ formData }) => {
-  if ((formData.title ?? '').length > 80) return;
-  setData({ ...formData, code: formData.code?.toUpperCase() });
-};
+const transformChange = (next, previous) => {
+  if ((next?.title ?? '').length > 80) return previous;
+  return next?.code === undefined ? next : { ...next, code: next.code.toUpperCase() };
+};
+const onChange = ({ formData }) => setData(formData);
```

Return `next` to take the edit, `previous` to refuse it, or another value. Keep these rules in mind:

- It runs for every keystroke, so a rewrite has to hold for a value the user is still typing and for a field they cleared, which is `undefined`. Upper-casing holds. Trimming would remove a space as soon as it is typed.
- Return `next`'s unchanged subtrees as they are, so their fields don't render again.
- Keep the function pure. The form may call it more than once for the same edit, the way React may [call a component more than once](https://react.dev/reference/rules/components-and-hooks-must-be-pure).
- A decision that has to wait, such as a server check, can still undo an edit afterwards with `setFieldValue()`.

A form passed `formData` can keep computing a field from other fields in `onChange` and passing the result back. Under `initialFormData`, [compute it in `transformChange`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/form-props#compute-a-field-from-other-fields), and into `initialFormData` too, since the seed doesn't go through `transformChange`.

A `transformChange` that drops keys holding `undefined` loses the user's clears, see [A transformChange that drops a cleared key loses the clear](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/transform-change-keeps-cleared-keys.md).

#### Verify

- A refused edit no longer shows in the form, and a rewritten value shows as rewritten while the user types.
- When an edit switches a `oneOf`/`anyOf` option, the selector stays on the option the user picked unless you refuse the switch or rewrite that field's data. A rewrite elsewhere in the form keeps the choice. A rewrite at the field keeps it only while the rewritten data still fits the picked option, and otherwise moves the selector to the option that data fits.

### Registry members are read-only

- packages: `@rjsf/utils`
- uses: `typescript`, `custom-fields`, `custom-widgets`, `custom-templates`
- schema: `any`
- affects: `code`
- related: [component-props-are-read-only](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/component-props-are-read-only.md), [test-registry-is-frozen](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/test-registry-is-frozen.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/registry-members-are-read-only.md

Every member of the `Registry` type in `@rjsf/utils` is now `readonly`, so assigning into a received registry fails to compile. Build a modified copy with the changed member and pass that down instead.

#### Detect

- An assignment to a member of a registry your code received, such as `registry.globalUiOptions = ` or `registry.formContext = `.
- Type checker: `Cannot assign to 'globalUiOptions' because it is a read-only property.` (or the same for another member).

#### Change

The registry is what `Form` builds from its props and hands down to fields, widgets and templates. Nothing should write back into it, and the type now enforces that. Build a modified copy and pass that down:

```diff
-registry.globalUiOptions = { enableMarkdownInHelp: true };
+const registry = { ...baseRegistry, globalUiOptions: { enableMarkdownInHelp: true } };
```

Only the registry's own members are read-only. The component maps it holds are not deeply read-only, so `registry.widgets.MyWidget = ...` still compiles. Override widgets, fields and templates through the `Form` props or `withTheme()` instead of writing into the maps.

The `registry` prop itself is read-only too, see [schema, uiSchema and registry props are read-only](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/component-props-are-read-only.md). In tests, the registry from `getTestRegistry()` is also frozen at runtime, see [the registry from getTestRegistry is frozen](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/test-registry-is-frozen.md).

#### Verify

The type checker reports no read-only assignment on a registry, and the components that received your changed copy show the changed options.

### A hand-built Registry needs presentation and classMap

- packages: `@rjsf/utils`
- uses: `typescript`, `custom-fields`, `custom-widgets`, `custom-templates`
- schema: `any`
- affects: `code`
- related: [form-get-registry-is-build-registry](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/form-get-registry-is-build-registry.md), [get-test-registry-moved-to-core-testing](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/get-test-registry-moved-to-core-testing.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/registry-requires-presentation-and-class-map.md

The `Registry` type in `@rjsf/utils` has two new required members, `presentation` and `classMap`. Build the registry with `buildRegistry()` or `getTestRegistry()`, or add both members to your hand-built object.

#### Detect

- An object literal typed `Registry`, or passed as a `registry` prop, that your code or tests build by hand with no `presentation` or `classMap` key.
- Type checker: `Property 'presentation' is missing in type '{ fields: …; templates: …; widgets: …; … }' but required in type 'Registry<unknown, JSONSchema7, object>'.` (TS2741), or the same for `classMap`.

#### Change

The `Registry` type has two new required members:

- `presentation` is the `MergedThemePresentation` that declares which parts of a field each registered field and widget draws itself. It merges `@rjsf/core`'s declarations, the theme's and the `Form`'s [`presentation`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/form-props#presentation) prop.
- `classMap` is the `MergedClassMap` of class names for the elements `@rjsf/core` renders, one key per element. It merges `@rjsf/core`'s defaults, the theme's `classMap` and the `Form`'s [`classMap`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/form-props#classmap) prop. Core's components read their classes from it, beside the `rjsf-` markers they always render.

Build the registry with `buildRegistry()` from `@rjsf/core` (see [Form.getRegistry is now the buildRegistry export](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/form-get-registry-is-build-registry.md)) or `getTestRegistry()` from `@rjsf/core/testing` (see [getTestRegistry moved to @rjsf/core/testing](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/get-test-registry-moved-to-core-testing.md)), which fill both in. `getTestRegistry()` takes the presentation as a new last argument and an optional `classMap` after it.

Or add them yourself. For `classMap`, give every key of `ClassMap`, leaving a key without a class `undefined` rather than `''`, which renders an empty `class` attribute. Where nothing reads it, an empty object cast to `MergedClassMap` is enough:

```diff
-import type { Registry } from '@rjsf/utils';
+import { mergeThemePresentation } from '@rjsf/utils';
+import type { MergedClassMap, Registry } from '@rjsf/utils';

 const registry: Registry = {
   fields,
   templates,
   widgets,
+  presentation: mergeThemePresentation(),
+  classMap: {} as MergedClassMap,
   // ...
 };
```

#### Verify

The type checker accepts your registry literal. With every `classMap` key filled in, the rendered elements carry the classes you gave them and no empty `class` attribute.

### removeEmptyOptionalObjects and removeOptionalEmptyObjects() are removed

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `form-props`, `utils-api`
- schema: `any`
- affects: `code`, `data`
- warning: `removed-form-prop`
- codemod: `form-props`
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/remove-empty-optional-objects-removed.md

The no-op `removeEmptyOptionalObjects` Form prop and the `removeOptionalEmptyObjects()` export of `@rjsf/utils` are removed. Use `omitExtraData` instead, which now prunes empty optional objects.

#### Detect

- Your `Form` passes the `removeEmptyOptionalObjects` prop.
- Your code imports `removeOptionalEmptyObjects` from `@rjsf/utils`.
- The type checker reports the import as `error TS2305: Module '"@rjsf/utils"' has no exported member 'removeOptionalEmptyObjects'.` and the prop as `error TS2322: Type '{ removeEmptyOptionalObjects: true; … }' is not assignable to type 'IntrinsicAttributes & FormProps<…>'.` with `Property 'removeEmptyOptionalObjects' does not exist on type 'IntrinsicAttributes & FormProps<…>'.`
- In development, the console shows a warning ending in `[removed-form-prop]` for a form passed `removeEmptyOptionalObjects`. [`setWarningOptions()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#setwarningoptions) can make it throw.

#### Change

These APIs, deprecated in prior releases, have been removed:

- `FormProps.removeEmptyOptionalObjects`. This prop had already stopped doing anything; use `omitExtraData` instead, which now prunes empty optional objects as part of its filtering.
- `removeOptionalEmptyObjects()` exported from `@rjsf/utils`. Use `omitExtraData` instead, which has the equivalent pruning built in.

```diff
-<Form schema={schema} removeEmptyOptionalObjects validator={validator} />
+<Form schema={schema} omitExtraData validator={validator} />
```

#### Verify

- Submitted data drops empty optional objects.
- The `removed-form-prop` warning no longer names `removeEmptyOptionalObjects`.

### getOptionMatchingSimpleDiscriminator, isRootSchema, relaxOptionsForScoring and schemaHasNestedConditional are removed

- packages: `@rjsf/utils`
- uses: `utils-api`
- schema: `any`
- affects: `code`
- codemod: `renames`
- related: [should-render-optional-field-takes-a-field-path](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/should-render-optional-field-takes-a-field-path.md), [utils-exports-only-what-rjsf-packages-use](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/utils-exports-only-what-rjsf-packages-use.md), [sanitize-keeps-or-drops-values-by-field-tree](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/sanitize-keeps-or-drops-values-by-field-tree.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/removed-option-scoring-and-root-schema-utils.md

Four `@rjsf/utils` functions are removed. Match options with `getFirstMatchingOption()` or `getClosestMatchingOption()` and a `discriminatorField`, compare `fieldPath` with `ROOT_FIELD_PATH`, and drop calls to `schemaHasNestedConditional`.

#### Detect

- In your code, an import of `getOptionMatchingSimpleDiscriminator`, `isRootSchema`, `relaxOptionsForScoring` or `schemaHasNestedConditional` from `@rjsf/utils`.
- The type checker reports `Module '"@rjsf/utils"' has no exported member 'isRootSchema'.` (or the other names).

#### Change

Replace each call.

`getOptionMatchingSimpleDiscriminator()` read the discriminator only from an option's own `properties`, so options that are `$ref`s returned `undefined`. Call `getFirstMatchingOption()` or `getClosestMatchingOption()` with the `discriminatorField`; they read it through the option's `$ref`, its `allOf` entries and the rest of its scope.

`isRootSchema()` compared a schema's content with the root schema's, which mistook a nested field for the root. Compare the field's path instead:

```diff
-import { isRootSchema } from '@rjsf/utils';
+import { ROOT_FIELD_PATH } from '@rjsf/utils';

-const isRoot = isRootSchema(registry, schema);
+const isRoot = fieldPath === ROOT_FIELD_PATH;
```

`relaxOptionsForScoring()` is gone because `omitExtraData()` no longer scores options with their `additionalProperties: false` relaxed: it keeps what the option the form shows renders. To score options with it relaxed, hand `getClosestMatchingOption()` or `getFirstMatchingOption()` copies of them with `additionalProperties: true`. A precompiled validator holds only the schemas `getValidationSchemas()` lists, so it can't score such copies; validate them with a validator that compiles at runtime instead.

`schemaHasNestedConditional()` has no replacement. `Form` now compares the field trees before and after a change, which reach a `dependencies` or `if` at any depth (see [Sanitize keeps or drops values by field tree](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/sanitize-keeps-or-drops-values-by-field-tree.md)). Remove the call.

#### Verify

- The type checker reports no missing exports from `@rjsf/utils`.
- For `$ref` options with a `const` discriminator, such as `[{ $ref: '#/definitions/A' }, { $ref: '#/definitions/B' }]` with data `{ kind: 'b' }`, the matcher returns `1`.
- For other removed exports, see [@rjsf/utils no longer exports utilities no other RJSF package uses](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/utils-exports-only-what-rjsf-packages-use.md).

### retrieveSchema leaves a nested $ref unresolved

- packages: `@rjsf/utils`
- uses: `utils-api`, `custom-fields`
- schema: `refs`
- affects: `code`
- codemod: `flag`
- related: [retrieved-schemas-carry-rjsf-provenance-key](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/retrieved-schemas-carry-rjsf-provenance-key.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/retrieve-schema-leaves-nested-refs-unresolved.md

`retrieveSchema()` now returns a `$ref` under `properties`, `items` or an `anyOf`/`oneOf` option as written, where it used to resolve it in place. Call `retrieveSchema()` again on the nested subschema before reading its keywords.

#### Detect

- In your code: `retrieveSchema(` or `schemaUtils.retrieveSchema(`, followed by a read of `.properties.<key>`, `.items`, `.anyOf[…]` or `.oneOf[…]` on the result.
- At runtime: that nested subschema is `{ $ref: '…' }` where it used to be the definition, so code reading its `properties`, `type` or `enum` finds nothing.
- In your code or snapshots: a `$ref` key read on the retrieved schema of a definition whose `then` or `allOf` reaches a schema that merges the definition back in.

#### Change

`retrieveSchema()` merges the schema's own `$ref`, `allOf`, `if`/`then`/`else`, `dependencies` and the patterns its properties match, as before. A `$ref` nested under `properties`, `items` or an `anyOf`/`oneOf` option is no longer resolved in place. It is handed out as written:

```ts skip-check
const rootSchema = {
  definitions: { address: { type: 'object', properties: { city: { type: 'string' } } } },
  type: 'object',
  properties: { home: { $ref: '#/definitions/address' } },
};
const schemaUtils = createSchemaUtils(context, rootSchema);
const retrieved = schemaUtils.retrieveSchema(rootSchema);
// Before: retrieved.properties.home is the address definition, with its `properties`
// After: retrieved.properties.home is `{ $ref: '#/definitions/address' }`
const home = schemaUtils.retrieveSchema(retrieved.properties.home);
// home is the address definition, with its `properties`
```

Retrieve the nested subschema again before you read it:

```diff
 const retrieved = schemaUtils.retrieveSchema(schema, formData);
-const city = retrieved.properties.home.properties.city;
+const home = schemaUtils.retrieveSchema(retrieved.properties.home, formData?.home);
+const city = home.properties.city;
```

A schema that merges itself back in no longer leaves a literal `$ref` on the result. For `Pet` with `then: { $ref: Cat }` and `Cat = { allOf: [{ $ref: Pet }, ...] }`, the merged `Pet` used to have a `$ref` key and now has none. `RJSF_REF_KEY` and `RJSF_REF_CYCLE_KEY` are still added.

#### Verify

- Your code reads the definition's keywords from the second `retrieveSchema()` result.
- A form renders the same, since `SchemaField` and the other fields already retrieve each subschema they render.
- A snapshot of a self-merging definition's retrieved schema loses its `$ref` key.

### Retrieved schemas carry a provenance Symbol key, and retrieving one again gives it back unchanged

- packages: `@rjsf/utils`
- uses: `utils-api`
- schema: `any`
- affects: `code`
- related: [retrieve-schema-leaves-nested-refs-unresolved](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/retrieve-schema-leaves-nested-refs-unresolved.md), [ref-cycle-expansion-uses-expand-ref-cycle](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ref-cycle-expansion-uses-expand-ref-cycle.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/retrieved-schemas-carry-rjsf-provenance-key.md

Every subschema `retrieveSchema()` hands out now carries the enumerable Symbol key `RJSF_PROVENANCE_KEY`, and retrieving one again returns it unchanged. Drop that key before a `toEqual()` comparison, and call `expandRefCycle()` to unroll a recursion further.

#### Detect

- In your tests: `expect(retrieveSchema(…)).toEqual({ … })`, or `toEqual()` on any subschema taken from a `retrieveSchema()` result, now fails on an extra Symbol-keyed property.
- In your code: the result of `retrieveSchema()`, or a spread copy of it, passed back into `retrieveSchema()` to unroll one more level of a recursive `$ref`.

#### Change

Every subschema `retrieveSchema()` hands out carries a Symbol-keyed property, `RJSF_PROVENANCE_KEY`, recording where it came from. A spread copy keeps it. It is enumerable, so `toEqual()` sees it. Delete it from a copy before comparing:

```diff
+import { RJSF_PROVENANCE_KEY } from '@rjsf/utils';
+
-expect(createSchemaUtils(context, rootSchema).retrieveSchema(schema)).toEqual(expected);
+const retrieved = { ...createSchemaUtils(context, rootSchema).retrieveSchema(schema) };
+Reflect.deleteProperty(retrieved, RJSF_PROVENANCE_KEY);
+expect(retrieved).toEqual(expected);
```

Or register an equality tester that compares a stamped schema as the schema without the key, as RJSF's own test setup does:

```ts skip-check
import { RJSF_PROVENANCE_KEY } from '@rjsf/utils';

function withoutProvenance(value: unknown): unknown {
  if (typeof value !== 'object' || value === null || !Object.hasOwn(value, RJSF_PROVENANCE_KEY)) {
    return value;
  }
  const copy = { ...value };
  Reflect.deleteProperty(copy, RJSF_PROVENANCE_KEY);
  return copy;
}

expect.addEqualityTesters([
  function equalsWithoutProvenance(a, b, customTesters) {
    const unstampedA = withoutProvenance(a);
    const unstampedB = withoutProvenance(b);
    return unstampedA === a && unstampedB === b ? undefined : this.equals(unstampedA, unstampedB, customTesters);
  },
]);
```

Retrieving such a subschema resolves it as the field it is. A recursive `$ref` is therefore flagged with `RJSF_REF_CYCLE_KEY` at the same place however many times a schema is retrieved, and retrieving a schema that `retrieveSchema()` returned gives it back unchanged:

```ts skip-check
const schemaUtils = createSchemaUtils(context, rootSchema);
const once = schemaUtils.retrieveSchema(rootSchema, formData);
schemaUtils.retrieveSchema(once, formData);
// Before: one more level of every recursive `$ref` is unrolled, still flagged as a cycle
// After: equal to `once`
```

Code that retrieved a result again to unroll one more level of a recursion gets no further level. Call `expandRefCycle()` on the flagged field's schema instead; see [Expanding a $ref cycle in a custom field uses expandRefCycle](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ref-cycle-expansion-uses-expand-ref-cycle.md). A schema without the Symbol, such as one built in code, is resolved from the top, as before. `RJSF_REF_KEY` and `RJSF_REF_CYCLE_KEY` are still added.

#### Verify

- The `toEqual()` assertion passes once `RJSF_PROVENANCE_KEY` is left out of the comparison.
- Retrieving a retrieved schema returns a schema equal to it.

### RichDescription and RichHelp no longer carry test ids

- packages: `@rjsf/core`
- uses: `markup`
- schema: `any`
- affects: `code`
- codemod: `renames`
- related: [markdown-needs-markdown-template](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/markdown-needs-markdown-template.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/rich-description-test-ids-removed.md

`RichDescription.TEST_IDS` and `RichHelp.TEST_IDS` are removed because neither renders markdown itself. Use `MarkdownTemplate.TEST_IDS.markdown` from `@rjsf/core/markdown` instead.

#### Detect

- `RichDescription.TEST_IDS` or `RichHelp.TEST_IDS` in your tests.
- Type checker: `Property 'TEST_IDS' does not exist on type '<T = unknown, S extends StrictRJSFSchema = StrictRJSFSchema, F extends FormContextType = object>({ description, registry, uiSchema }: RichDescriptionProps<T, S, F>) => Element'.` (TS2339), and the same for `RichHelp`.

#### Change

Markdown now renders through the `MarkdownTemplate`, see [Markdown renders only through a registered MarkdownTemplate](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/markdown-needs-markdown-template.md). The test id lives on that renderer:

```diff codemod
-import { RichDescription } from '@rjsf/core';
+import MarkdownTemplate from '@rjsf/core/markdown';

-screen.getByTestId(RichDescription.TEST_IDS.markdown);
+screen.getByTestId(MarkdownTemplate.TEST_IDS.markdown);
```

#### Verify

- No test reads `TEST_IDS` from `RichDescription` or `RichHelp`.
- Tests that find markdown output register `MarkdownTemplate` from `@rjsf/core/markdown` on the form.

### RJSFMarkedSchema has no index signature and its markers are unknown

- packages: `@rjsf/utils`
- uses: `typescript`, `utils-api`
- schema: `any`
- affects: `code`
- related: [additional-property-flag-counts-only-when-truthy](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/additional-property-flag-counts-only-when-truthy.md), [rjsf-schema-custom-keywords-need-augmentation](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/rjsf-schema-custom-keywords-need-augmentation.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/rjsf-marked-schema-has-no-index-signature.md

`RJSFMarkedSchema` lost its index signature, and its marker values are now `unknown`. Declare your own keywords on `JSONSchema7`, read flags with `hasSchemaMarker()` and narrow other markers before use.

#### Detect

- The type checker reports `TS7053: Element implicitly has an 'any' type because expression of type '"x-custom"' can't be used to index type 'RJSFMarkedSchema'` where your code indexes an `RJSFMarkedSchema` with a key it doesn't declare, such as `marked['x-custom']`.
- The type checker reports `TS2322: Type 'unknown' is not assignable to type 'string | boolean'` where your code reads a marker into a typed variable, such as `const added: boolean | string = marked[ADDITIONAL_PROPERTY_FLAG]`.

#### Change

`RJSFMarkedSchema` is `StrictRJSFSchema & Record<symbol, unknown>`, where it was `JSONSchema7 & Record<string, any> & Record<symbol, boolean | string>`. A keyword of `JSONSchema7`, or one of the later-draft, OpenAPI and Ajv keywords `@rjsf/utils` declares, such as `marked.$defs`, still reads with its type. For a keyword of your own, such as `marked['x-custom']`, declare it on `JSONSchema7` by module augmentation, as [custom keywords need augmentation](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/rjsf-schema-custom-keywords-need-augmentation.md) shows for `RJSFSchema`.

A marker's value is `unknown`. Read a flag marker with [`hasSchemaMarker()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#hasschemamarker), which also returns `false` for a boolean subschema:

```diff
-const added: boolean | string = marked[ADDITIONAL_PROPERTY_FLAG];
+const added = hasSchemaMarker(marked, ADDITIONAL_PROPERTY_FLAG);
```

`hasSchemaMarker()` takes only the markers that hold a flag, and says whether one is set. Read the value of any other marker, such as the `$ref` that `RJSF_REF_KEY` holds, by indexing an `RJSFMarkedSchema`: `marked[RJSF_REF_KEY]` is `unknown`, so narrow it before use. On a schema of another type, `Reflect.get(schema, RJSF_REF_KEY)` behind an object check returns `any`, since the type doesn't declare the key, so give the result the type `unknown`. Write a marker with `Reflect.set()`.

#### Verify

- The type checker reports no TS7053 or TS2322 on your marker and keyword reads.
- Flag reads behave as described in [ADDITIONAL_PROPERTY_FLAG counts only when truthy](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/additional-property-flag-counts-only-when-truthy.md).

### Schema keywords of your own are declared by augmenting JSONSchema7

- packages: `@rjsf/utils`
- uses: `typescript`
- schema: `any`
- affects: `code`
- related: [rjsf-schema-has-no-index-signature](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/rjsf-schema-has-no-index-signature.md), [rjsf-marked-schema-has-no-index-signature](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/rjsf-marked-schema-has-no-index-signature.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/rjsf-schema-custom-keywords-need-augmentation.md

`RJSFSchema` was `JSONSchema7 & Record<string, any>` and is now `StrictRJSFSchema`, an interface extending `JSONSchema7` with the keywords RJSF reads, so others fail to type-check. Declare yours by augmenting `JSONSchema7` in `declare module 'json-schema'`.

#### Detect

- In your code: a schema typed `RJSFSchema` that uses a keyword draft 7 lacks and RJSF doesn't declare, such as `x-group`.
- In your code: a `discriminator` with a field other than `propertyName` and `mapping`, such as `defaultMapping`.
- In your code: an existing `declare module 'json-schema'` that augments `JSONSchema7` with one of the keywords listed below.
- The type checker reports TS2353 (`Object literal may only specify known properties`) on the keyword, or an error on your augmentation saying the property's declarations must have the same type.

#### Change

`RJSFSchema` is `StrictRJSFSchema`, an interface extending `JSONSchema7`, which `@rjsf/utils` augments with the keywords RJSF or its validators read beyond draft 7: `$anchor`, `$dynamicAnchor`, `$dynamicRef`, `$recursiveAnchor`, `$recursiveRef`, `$vocabulary`, `contentSchema`, `dependentRequired`, `dependentSchemas`, `minContains`, `maxContains`, `prefixItems`, `unevaluatedItems` and `unevaluatedProperties` from later drafts, OpenAPI's `discriminator` and `components`, Ajv's `nullable`, `formatMinimum`, `formatMaximum`, `formatExclusiveMinimum` and `formatExclusiveMaximum`, and ajv-errors' `errorMessage`. A schema with keywords of its own declares them the same way, so they type-check at every depth, a property's subschema included:

```diff
-const schema: RJSFSchema = { type: 'object', 'x-group': 'contact' };
+declare module 'json-schema' {
+  interface JSONSchema7 {
+    'x-group'?: string;
+  }
+}
+const schema: RJSFSchema = {
+  type: 'object',
+  'x-group': 'contact',
+  properties: { phone: { type: 'string', 'x-group': 'contact' } },
+};
```

If the `declare module` fails with TS2664, your project needs `@types/json-schema` of its own. If `type` and every other keyword then fail with TS2353, the file holding it needs an `import` or `export`. See [Keywords of your own](https://rjsf-team.github.io/react-jsonschema-form/docs/advanced-customization/typescript#keywords-of-your-own).

A type of your own, such as `RJSFSchema & { 'x-group'?: string }`, which `Form` infers as `S` or takes as its second type argument, declares a keyword on the root schema alone, since a subschema is a `JSONSchema7Definition`.

Since the augmentation is global, code that already augments `JSONSchema7` with one of the keywords above under another type no longer compiles: the checker reports that later declarations of that property must have the same type. Declare it with the type `@rjsf/utils` gives it.

OpenAPI's `discriminator` is the interface `JSONSchema7Discriminator`, which declares `propertyName` and `mapping`. A field of its own, such as `defaultMapping`, now fails with TS2353, so declare it by augmenting that interface:

```ts skip-check
declare module 'json-schema' {
  interface JSONSchema7Discriminator {
    defaultMapping?: string;
  }
}
```

The same augmentation types your keywords on an `RJSFMarkedSchema`, see [RJSFMarkedSchema has no index signature](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/rjsf-marked-schema-has-no-index-signature.md). Indexing a schema with a `string` key is covered in [RJSFSchema has no index signature](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/rjsf-schema-has-no-index-signature.md).

#### Verify

- The type checker accepts your schemas, including your keywords inside subschemas.
- Nothing changes at runtime: the validators see the same schema.

### RJSFSchema has no index signature

- packages: `@rjsf/utils`
- uses: `typescript`
- schema: `any`
- affects: `code`
- related: [rjsf-schema-custom-keywords-need-augmentation](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/rjsf-schema-custom-keywords-need-augmentation.md), [generic-object-type-values-are-unknown](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/generic-object-type-values-are-unknown.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/rjsf-schema-has-no-index-signature.md

`RJSFSchema` no longer carries a `Record<string, any>` index signature, so string-keyed reads and objects that relied on it fail. Index with `keyof RJSFSchema`, and type maps as `Record<string, RJSFSchema>` and marked schemas as `RJSFMarkedSchema`.

#### Detect

- In your code: `schema[key]` on an `RJSFSchema` where `key` is a `string`.
- In your code: an `RJSFSchema` passed where a `Record<string, unknown>` is expected.
- In your code: a `properties` or `$defs` map, or a schema carrying a marker such as `ADDITIONAL_PROPERTY_FLAG`, typed as `RJSFSchema`.
- The type checker reports TS7053 (`Element implicitly has an 'any' type because expression of type 'string' can't be used to index type …`), TS2345 for the `Record` argument, or TS2353 (`Object literal may only specify known properties`) for the map or marker.

#### Change

`RJSFSchema` has no index signature any more, so `schema[key]` with a `string` key and passing a schema as a `Record<string, unknown>` are type errors. Type the key as `keyof RJSFSchema`, and the parameter as `RJSFSchema`.

An object that was only accepted through that index signature now fails with TS2353. A `properties` or `$defs` map isn't a schema itself, so type it as `Record<string, RJSFSchema>`. A schema that carries a marker such as `ADDITIONAL_PROPERTY_FLAG` is an `RJSFMarkedSchema`:

```diff
-const properties: RJSFSchema = { name: { type: 'string' } };
+const properties: Record<string, RJSFSchema> = { name: { type: 'string' } };

-const schema: RJSFSchema = { type: 'string', [ADDITIONAL_PROPERTY_FLAG]: true };
+const schema: RJSFMarkedSchema = { type: 'string', [ADDITIONAL_PROPERTY_FLAG]: true };
```

A keyword of your own that the index signature used to accept is declared by augmentation, see [Schema keywords of your own are declared by augmenting JSONSchema7](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/rjsf-schema-custom-keywords-need-augmentation.md). Reading a schema out of a `GenericObjectType` is covered in [GenericObjectType holds unknown values](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/generic-object-type-values-are-unknown.md).

#### Verify

- The type checker accepts your schema reads, maps and marked schemas.
- Nothing changes at runtime.

### A root schema changed in place is not read again

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `form`, `custom-fields`, `utils-api`
- schema: `any`
- affects: `code`
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/root-schema-changed-in-place-is-not-reread.md

Each root schema object is now parsed once and cached, so a change made to it in place is no longer seen. Pass a new schema object to change the schema, and never mutate a schema you have handed to a schema utility.

#### Detect

- In your code: assignments into the object you pass as `schema`, such as `schema.properties.color.enum = …`, a `push` onto its arrays or a `delete` of its keys, followed by a re-render or a new `createSchemaUtils()`.
- In a custom field or your own code: a schema built and then changed after being handed to `retrieveSchema()`, `getDefaultFormState()`, `isSelect()` or `getClosestMatchingOption()`.
- In a custom field: a schema built from form data and handed to a schema utility.
- On the rendered page: the form keeps showing the schema as it stood when first rendered.

#### Change

The schema graph is parsed once per root schema object and kept while that object lives, and the plans and resolved schemas are kept against it. A change made to the root schema in place is therefore not seen, not even by a new `createSchemaUtils()` or by `Form` rendering it again. Before, the next `retrieveSchema()` read the schema as it then stood. To change a schema, pass a new object, as you would for any other React prop:

```ts skip-check
const schema = { type: 'object', properties: { color: { type: 'string', enum: ['red'] } } };
createSchemaUtils({ validator }, schema).retrieveSchema(schema);
schema.properties.color.enum = ['red', 'green'];
createSchemaUtils({ validator }, schema).retrieveSchema(schema).properties.color.enum;
// Before: ['red', 'green']
// After: ['red'], since `schema` is the object already parsed

const changed = { ...schema, properties: { color: { type: 'string', enum: ['red', 'green'] } } };
createSchemaUtils({ validator }, changed).retrieveSchema(changed).properties.color.enum;
// Before and after: ['red', 'green']
```

```diff
-schema.properties.color.enum.push('green');
-setSchema(schema);
+setSchema({
+  ...schema,
+  properties: { ...schema.properties, color: { ...schema.properties.color, enum: [...schema.properties.color.enum, 'green'] } },
+});
```

A schema you hand `retrieveSchema()` that the root does not hold, such as one a custom field builds from scratch, is parsed once per content and kept for as long as the root, and so is one you hand any other schema utility that resolves it, such as `getDefaultFormState()`, `isSelect()` or `getClosestMatchingOption()`. Calls handed the same content share its result, so do not change such a schema once handed in either. Build it from the schema and leave form data out of it: one built from form data keeps an entry for each distinct value until the root changes.

#### Verify

- After you replace the schema object, the form renders the new schema.
- Memory stays flat while the user edits a form whose custom field builds schemas.

### sanitizeDataForNewSchema removes discarded keys and leaves out objects the data doesn't hold

- packages: `@rjsf/utils`
- uses: `utils-api`
- schema: `any`
- affects: `code`, `data`
- codemod: `flag`
- related: [sanitize-keeps-or-drops-values-by-field-tree](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/sanitize-keeps-or-drops-values-by-field-tree.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/sanitize-data-for-new-schema-removes-discarded-keys.md

`sanitizeDataForNewSchema()` used to keep discarded keys as `undefined` and write `{}` for missing object properties, and now removes both. Use its result on its own, not spread over the old data, and fill optional objects with `getDefaultFormState()`.

#### Detect

- In your code: calls to `sanitizeDataForNewSchema()` or `schemaUtils.sanitizeDataForNewSchema()` whose result you read, spread over the old data, or assert in tests.

`Form` and its `anyOf`/`oneOf` switch already handle the new shape; see [Form keeps or drops a value by comparing the field trees before and after a change](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/sanitize-keeps-or-drops-values-by-field-tree.md).

#### Change

These placeholders it used to write are gone, at every level of the data:

- A key the old schema declares and the new one doesn't, or declares with another type that can't hold its value, is removed. Before, it was kept holding `undefined`.
- An object property the data doesn't hold, or holds as `null` where neither its type list nor `nullable: true` allows `null`, is left out. Before, it was written as `{}` wherever its schema declares `properties`, and a `null` was kept where it declares none.
- A key the new schema still declares but whose value it rejects, through its `const`, its `enum`, a `readOnly` `default` or a prefix item the array can't hold, is removed, so the defaults fill it in. An array keeps the items past its prefix that its new items allow, and drops the rest. Before, the key was set to `undefined`, which kept the defaults from reaching it.
- A key the data already holds as `undefined` keeps it where the old schema declares the same type, `const`, `enum` or constant options, `maxItems` and `default` for it, the `default` the object declares for it included. Otherwise it is removed too, unless a value replaces it, as a top-level clear is when `anyOf`/`oneOf` options are switched.

With `old = { type: 'object', properties: { x: { type: 'object', properties: { p: { type: 'string' } } } } }`, `newSchema` the same with `q` in place of `p`, and the data `{ x: { p: 'v' } }`:

```diff
-{ x: { p: undefined } }
+{ x: {} }
```

With `newSchema = { type: 'object', properties: { k: { type: 'string' }, opt: { type: 'object', properties: { x: { type: 'string' } } } } }` and the data `{ k: 'a' }`:

```diff
-{ k: 'a', opt: {} }
+{ k: 'a' }
```

If you spread the result over the old data to clear what it discarded, the spread no longer clears those keys. Use the result on its own:

```diff
-const next = { ...oldData, ...schemaUtils.sanitizeDataForNewSchema(newSchema, oldSchema, oldData) };
+const next = schemaUtils.sanitizeDataForNewSchema(newSchema, oldSchema, oldData);
```

If you need the objects for a schema's optional object properties, fill them in with `getDefaultFormState()`, as a mount does.

#### Verify

- In tests that assert the result, the expected value has no `undefined` keys or `{}` placeholders. `toEqual()` already treats a key holding `undefined` as absent, but it doesn't ignore a `{}`.
- Keys the new schema discards are gone from the data you build from the result.

### SchemaExamples must be rendered as an element

- packages: `@rjsf/core`
- uses: `custom-templates`
- schema: `any`
- affects: `code`
- codemod: `signatures`
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/schema-examples-is-a-memo-component.md

`@rjsf/core` exports `SchemaExamples` wrapped in `memo()`, so calling it as a function throws on first render. Render it as an element, `<SchemaExamples id={id} schema={schema} />`.

#### Detect

- `SchemaExamples(` called as a function in a custom template, such as `{SchemaExamples({ id, schema })}`.
- The call still type-checks, and the template throws `SchemaExamples is not a function` on its first render.

#### Change

`SchemaExamples` is wrapped in `memo()`, so that a keystroke in an input does not render its `<datalist>` of suggestions again. A memo component is an object, not a callable function. Render it as an element:

```diff
-{SchemaExamples({ id, schema })}
+<SchemaExamples id={id} schema={schema} />
```

#### Verify

The template renders without the `SchemaExamples is not a function` error, and an input whose schema has `examples` still shows its `<datalist>` suggestions.

### @rjsf/utils schema functions take a SchemaContext in place of the validator

- packages: `@rjsf/utils`, `@rjsf/core`
- uses: `utils-api`, `form-props`
- schema: `any`
- affects: `code`
- warning: `create-schema-utils-validator-arg`
- codemod: `signatures`
- related: [get-default-form-state-takes-a-props-object](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/get-default-form-state-takes-a-props-object.md), [schema-utils-type-adds-constrains-alike-and-get-filled-default](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/schema-utils-type-adds-constrains-alike-and-get-filled-default.md), [custom-merge-all-of-applies-in-every-schema-function](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-merge-all-of-applies-in-every-schema-function.md), [utils-default-state-internals-not-exported](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/utils-default-state-internals-not-exported.md), [standalone-schema-functions-deprecated](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/standalone-schema-functions-deprecated.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/schema-functions-take-schema-context.md

Schema functions such as `retrieveSchema()` and `createSchemaUtils()` took a `validator` plus separate `customMergeAllOf` and `defaultFormStateBehavior`. They now take one `SchemaContext` holding all three; build it and drop the separate arguments.

#### Detect

- In your code, a call to an `@rjsf/utils` schema function that passes a `validator` first: `findFieldInSchema()`, `findSelectedOptionInXxxOf()`, `getClosestMatchingOption()`, `getDisplayLabel()`, `getFirstMatchingOption()`, `getFromSchema()`, `isFilesArray()`, `isMultiSelect()`, `isSelect()`, `omitExtraData()`, `retrieveSchema()` or `sanitizeDataForNewSchema()`.
- A call to `createSchemaUtils()` or `doesSchemaUtilsDiffer()`. In development, a `createSchemaUtils()` call that passes a validator in place of the `SchemaContext` logs a warning ending in `[create-schema-utils-validator-arg]`.
- A `computeSkipPopulate` callback in `defaultFormStateBehavior.arrayMinItems` that uses its first argument as a validator.
- The type checker reports `Property 'validator' is missing in type 'ValidatorType<…>' but required in type 'SchemaContext<…>'.` (TS2741) on the first argument of each such call.

#### Change

The `validator`, the form's `customMergeAllOf` and its `defaultFormStateBehavior` now travel together in a `SchemaContext`:

```ts
import {
  CustomMergeAllOf,
  DefaultFormStateBehavior,
  FormContextType,
  RJSFSchema,
  StrictRJSFSchema,
  ValidatorType,
} from '@rjsf/utils';

interface SchemaContext<S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType> {
  readonly validator: ValidatorType<S, F>;
  readonly customMergeAllOf?: CustomMergeAllOf<S>;
  readonly defaultFormStateBehavior?: DefaultFormStateBehavior;
}
```

Every function that took a `validator` takes a `SchemaContext` in its place, and passes it along whole to every schema function it calls. The separate `customMergeAllOf` and `defaultFormStateBehavior` parameters are gone, and the parameters that followed them move up a position; every other parameter, `rootSchema` included, is unchanged:

```diff
-const resolvedSchema = retrieveSchema(validator, schema, rootSchema, formData, customMergeAllOf);
-const isSelectField = isSelect(validator, schema, rootSchema, customMergeAllOf);
+const context: SchemaContext = { validator, customMergeAllOf, defaultFormStateBehavior };
+const resolvedSchema = retrieveSchema(context, schema, rootSchema, formData);
+const isSelectField = isSelect(context, schema, rootSchema);
```

| Function                      | v6 parameters                                                                                       | v7 parameters                                                                              |
| ----------------------------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `findFieldInSchema()`         | `validator, rootSchema, schema, path, formData?, customMergeAllOf?`                                 | `context, rootSchema, schema, path, formData?`                                             |
| `findSelectedOptionInXxxOf()` | `validator, rootSchema, schema, fallbackField, xxx, formData?, customMergeAllOf?`                   | `context, rootSchema, schema, fallbackField, xxx, formData?`                               |
| `getClosestMatchingOption()`  | `validator, rootSchema, formData, options, selectedOption?, discriminatorField?, customMergeAllOf?` | `context, rootSchema, formData, options, selectedOption?, discriminatorField?, offeredBy?` |
| `getDisplayLabel()`           | `validator, schema, uiSchema?, rootSchema?, globalOptions?, customMergeAllOf?`                      | `context, schema, uiSchema?, rootSchema?, globalOptions?`                                  |
| `getFirstMatchingOption()`    | `validator, formData, options, rootSchema, discriminatorField?`                                     | `context, formData, options, rootSchema, discriminatorField?`                              |
| `getFromSchema()`             | `validator, rootSchema, schema, path, defaultValue, customMergeAllOf?`                              | `context, rootSchema, schema, path, defaultValue`                                          |
| `isFilesArray()`              | `validator, schema, uiSchema?, rootSchema?, customMergeAllOf?`                                      | `context, schema, uiSchema?, rootSchema?`                                                  |
| `isMultiSelect()`             | `validator, schema, rootSchema?, customMergeAllOf?`                                                 | `context, schema, rootSchema?`                                                             |
| `isSelect()`                  | `validator, theSchema, rootSchema?, customMergeAllOf?`                                              | `context, theSchema, rootSchema?`                                                          |
| `omitExtraData()`             | `validator, schema, rootSchema?, formData?, customMergeAllOf?`                                      | `context, schema, rootSchema?, formData?, fieldState?`                                     |
| `retrieveSchema()`            | `validator, schema, rootSchema?, rawFormData?, customMergeAllOf?, resolveAnyOfOrOneOfRefs?`         | `context, schema, rootSchema?, rawFormData?, resolveAnyOfOrOneOfRefs?, selectedOption?`    |
| `sanitizeDataForNewSchema()`  | `validator, rootSchema, newSchema?, oldSchema?, data?, customMergeAllOf?`                           | `context, rootSchema, newSchema?, oldSchema?, data?`                                       |

Double-check `retrieveSchema()`: a v6 call passing `resolveAnyOfOrOneOfRefs` passed `customMergeAllOf` (or `undefined`) before it, so drop that argument instead of only replacing the `validator`.

`createSchemaUtils()` and `SchemaUtilsType.doesSchemaUtilsDiffer()` take a `SchemaContext` and the `rootSchema`:

```diff codemod
 import { createSchemaUtils } from '@rjsf/utils';

-const schemaUtils = createSchemaUtils(validator, rootSchema, defaultFormStateBehavior, customMergeAllOf);
+const schemaUtils = createSchemaUtils({ validator, customMergeAllOf, defaultFormStateBehavior }, rootSchema);
```

[`setWarningOptions()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#setwarningoptions) can make the `create-schema-utils-validator-arg` warning throw.

`SchemaUtilsType`'s own methods supply the context and root schema themselves, so they are unchanged.

The `computeSkipPopulate()` callback of [`defaultFormStateBehavior.arrayMinItems`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/form-props#arrayminitemscomputeskippopulate) receives the `SchemaContext` in effect in place of the `validator`, so any schema function it calls can be handed the form's `customMergeAllOf` too:

```diff
-computeSkipPopulate: (validator, schema, rootSchema) => !isSelect(validator, schema.items, rootSchema),
+computeSkipPopulate: (context, schema, rootSchema) => !createSchemaUtils(context, rootSchema ?? schema).isSelect(schema.items),
```

`getDefaultFormState()` takes a props object after the context; see [getDefaultFormState() takes a SchemaContext and a props object](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/get-default-form-state-takes-a-props-object.md). The `lib/schema/*` helpers such as `computeDefaults()` can no longer be imported; see [the entry on default-state internals](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/utils-default-state-internals-not-exported.md).

#### Verify

- The type checker accepts every call.
- A `customMergeAllOf` you pass in the context applies through the whole call chain.

### SchemaUtilsType gains constrainsAlike(), childFillOf(), getFieldDefault() and getFilledDefault()

- packages: `@rjsf/utils`
- uses: `typescript`, `utils-api`
- schema: `any`
- affects: `code`
- related: [schema-functions-take-schema-context](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/schema-functions-take-schema-context.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/schema-utils-type-adds-constrains-alike-and-get-filled-default.md

`SchemaUtilsType` has four new required methods and `doesSchemaUtilsDiffer()` takes a `SchemaContext`. An implementation of your own, such as a class or a hand-built mock, must add them.

#### Detect

- In your code, a class or object that implements `SchemaUtilsType` from `@rjsf/utils`, such as a test mock.
- The type checker reports `Type '{ … }' is missing the following properties from type 'SchemaUtilsType<…>': constrainsAlike, childFillOf, getFilledDefault, getFieldDefault` (TS2739) on it, or `Property 'getFieldDefault' is missing in type '{ … }' but required in type 'SchemaUtilsType<…>'.` (TS2741) when only one is missing.

#### Change

`SchemaUtilsType` gains four methods, which read a field's defaults under the form's own `defaultFormStateBehavior` from a `FieldFill`, what the defaults hand the field:

- `constrainsAlike(oldSchema, newSchema, oldFill, newFill)`
- `childFillOf(schema, fill, key)`
- `getFieldDefault(schema, fill)`
- `getFilledDefault(schema, fill)`

Its `doesSchemaUtilsDiffer()` takes a [`SchemaContext`](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/schema-functions-take-schema-context.md) and the `rootSchema`: `doesSchemaUtilsDiffer(context, rootSchema)`.

Add the four methods to your implementation. The simplest way is to delegate to an instance from `createSchemaUtils()`:

```diff
+const real = createSchemaUtils(context, rootSchema);
 const schemaUtils: SchemaUtilsType = {
   ...
+  constrainsAlike: real.constrainsAlike.bind(real),
+  childFillOf: real.childFillOf.bind(real),
+  getFieldDefault: real.getFieldDefault.bind(real),
+  getFilledDefault: real.getFilledDefault.bind(real),
 };
```

#### Verify

The type checker accepts your implementation.

### SchemaUtilsType gains canExpand and allowsAdditionalProperties

- packages: `@rjsf/utils`
- uses: `typescript`, `utils-api`
- schema: `any`
- affects: `code`
- related: [object-field-template-calls-schema-utils-can-expand](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/object-field-template-calls-schema-utils-can-expand.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/schema-utils-type-gains-can-expand.md

`SchemaUtilsType` has two new methods, `canExpand(schema, uiSchema, formData)` and `allowsAdditionalProperties(schema)`. Add them to any `SchemaUtilsType` you write yourself rather than get from `createSchemaUtils()`.

#### Detect

- Your code has a class or object typed as `SchemaUtilsType` that you wrote yourself, rather than one `createSchemaUtils()` returns.
- The type checker reports `Type 'MySchemaUtils' is missing the following properties from type 'SchemaUtilsType<...>': allowsAdditionalProperties, canExpand` (the exact list and type arguments depend on your code).

#### Change

Add both methods. They answer with the form's own `SchemaContext`, which now carries the `additionalPropertiesWhenAbsent` setting, so delegate to an instance from `createSchemaUtils()` if you can:

```diff
 class MySchemaUtils implements SchemaUtilsType {
+  canExpand(schema, uiSchema, formData) {
+    return this.inner.canExpand(schema, uiSchema, formData);
+  }
+  allowsAdditionalProperties(schema) {
+    return this.inner.allowsAdditionalProperties(schema);
+  }
 }
```

#### Verify

- Your implementation compiles.
- Templates that call `registry.schemaUtils.canExpand()`, as every theme's `ObjectFieldTemplate` now does, show their Add button where you expect; see [A custom ObjectFieldTemplate calls registry.schemaUtils.canExpand](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/object-field-template-calls-schema-utils-can-expand.md).

### SchemaUtilsType gains getFieldTitleLookup()

- packages: `@rjsf/utils`
- uses: `typescript`, `utils-api`
- schema: `any`
- affects: `code`
- related: [schema-utils-type-adds-constrains-alike-and-get-filled-default](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/schema-utils-type-adds-constrains-alike-and-get-filled-default.md), [schema-utils-type-gains-can-expand](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/schema-utils-type-gains-can-expand.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/schema-utils-type-gains-get-field-title-lookup.md

`SchemaUtilsType` has a new required method, `getFieldTitleLookup(formData, uiSchema, formContext, fieldState)`. Add it to any `SchemaUtilsType` you write yourself rather than get from `createSchemaUtils()`.

#### Detect

- In your code, a class or object that implements `SchemaUtilsType` from `@rjsf/utils`, such as a test mock.
- The type checker reports `Property 'getFieldTitleLookup' is missing in type '{ … }' but required in type 'SchemaUtilsType<…>'.` (TS2741) on it.

#### Change

`SchemaUtilsType` gains `getFieldTitleLookup(formData, uiSchema, formContext, fieldState)`, which returns the function `Form` hands its validator to title each error by the label its field shows.

Add the method to your implementation. The simplest way is to delegate to an instance from `createSchemaUtils()`:

```diff
+const real = createSchemaUtils(context, rootSchema);
 const schemaUtils: SchemaUtilsType = {
   ...
+  getFieldTitleLookup: real.getFieldTitleLookup.bind(real),
 };
```

#### Verify

The type checker accepts your implementation, and the errors `Form` reports are titled by the labels their fields show.

### shouldRenderOptionalField takes the field path as a required fifth argument

- packages: `@rjsf/utils`
- uses: `custom-fields`, `utils-api`
- schema: `any`
- affects: `code`
- codemod: `signatures`
- related: [removed-option-scoring-and-root-schema-utils](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/removed-option-scoring-and-root-schema-utils.md), [root-field-has-no-optional-data-controls](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/root-field-has-no-optional-data-controls.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/should-render-optional-field-takes-a-field-path.md

`shouldRenderOptionalField()` now takes a required `fieldPath` fifth argument, and its `uiSchema` argument is no longer optional. Pass the `fieldPath` from your field's props.

#### Detect

- In your code, a call to `shouldRenderOptionalField()` from `@rjsf/utils`.
- The type checker reports `Expected 5 arguments, but got 4.` or `Expected 5 arguments, but got 3.`
- In JavaScript, nothing reports it: the root field renders behind an Add button, since a missing `fieldPath` isn't the root's.

#### Change

Pass the field's `fieldPath` from its props, and pass `uiSchema` even when it's `undefined`:

```diff
-shouldRenderOptionalField(registry, schema, required, uiSchema);
+shouldRenderOptionalField(registry, schema, required, uiSchema, fieldPath);
```

#### Verify

- It returns `false` for the root field (see [The root field never renders the Optional Data Controls](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/root-field-has-no-optional-data-controls.md)).
- It no longer mistakes a nested field for the root. The option a root `anyOf`/`oneOf` selects no longer gets the controls, and a nested object or array that a recursive `$ref: '#'` describes now does.

### The style template prop and ui:style option are CSSProperties

- packages: `@rjsf/utils`
- uses: `typescript`, `ui-schema`, `custom-templates`
- schema: `any`
- affects: `code`
- related: [grid-template-props-declare-own-props](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/grid-template-props-declare-own-props.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/style-option-is-css-properties.md

`style` on `FieldTemplateProps`, in `ui:options` and as `ui:style` used to be typed as a `<style>` element's props and is now `CSSProperties`. Move keys that aren't CSS properties, such as `media` or `nonce`, elsewhere.

#### Detect

- In your code: a `style` passed to a `FieldTemplate`, or set in `ui:options` or as `ui:style`, holding keys of a `<style>` element such as `media` or `nonce`.
- The type checker reports `Object literal may only specify known properties, and 'media' does not exist in type 'Properties<string | number, string & {}>'.` (TS2353) on that key.

#### Change

`style` was typed `StyleHTMLAttributes<any>`, the props of a `<style>` element, so it accepted keys that aren't CSS. It now takes the same `CSSProperties` a `style` prop does. Move anything that isn't a CSS property elsewhere:

```diff
-const uiSchema: UiSchema = { 'ui:style': { media: 'print', color: 'red' } };
+const uiSchema: UiSchema = { 'ui:style': { color: 'red' } };
```

#### Verify

- The type checker accepts your `style` values.
- Nothing changes at runtime.
- For the props of a custom `GridTemplate`, see [A custom GridTemplate declares the props it reads from ui:layoutGrid](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/grid-template-props-declare-own-props.md).

### Undeclared ui:submitButtonOptions props are unknown

- packages: `@rjsf/utils`
- uses: `typescript`, `custom-templates`, `ui-schema`
- schema: `any`
- affects: `code`
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/submit-button-options-props-are-unknown.md

The undeclared keys of `ui:submitButtonOptions.props` were `any` and no longer read back, while `getSubmitButtonOptions()` always returns `props`. Check a key with `in` and narrow its value, and annotate inline handlers for undeclared keys.

#### Detect

- In your code: a custom `SubmitButton` that reads a prop other than `disabled`, `className`, `onClick` or `onClickCapture` from `getSubmitButtonOptions(uiSchema).props`.
- In your uiSchema: an inline handler under `ui:submitButtonOptions.props` for a key other than `onClick` or `onClickCapture`, such as `onMouseEnter`, with no type on its parameter.
- The type checker reports `Property 'variant' does not exist on type …` (TS2339) for the read, or `Parameter 'event' implicitly has an 'any' type.` (TS7006) for the handler.

#### Change

The undeclared keys of `UISchemaSubmitButtonOptions.props` were `any`. `props` is now any object, of which only the declared props read back: it declares `disabled`, `className`, `onClick` and `onClickCapture`. A custom `SubmitButton` that reads a prop of its own checks for it, then narrows its `unknown` value. `getSubmitButtonOptions()` always returns `props`, the default ones when the uiSchema's are missing or aren't an object. Its return type is `SubmitButtonOptions`; annotated as `UISchemaSubmitButtonOptions`, its `props` are optional again:

```diff
-const variant = getSubmitButtonOptions(uiSchema).props?.variant;
+const { props } = getSubmitButtonOptions(uiSchema);
+const variant = 'variant' in props && typeof props.variant === 'string' ? props.variant : undefined;
```

A handler written inline for an undeclared key of `ui:submitButtonOptions.props` gets no type for its parameter from `UiSchema`, so annotate the parameter. `onClick` and `onClickCapture` are declared, so theirs still comes from the type:

```diff
-const uiSchema: UiSchema = { 'ui:submitButtonOptions': { props: { onMouseEnter: (event) => track(event) } } };
+const uiSchema: UiSchema = {
+  'ui:submitButtonOptions': { props: { onMouseEnter: (event: MouseEvent<HTMLElement>) => track(event) } },
+};
```

#### Verify

- The type checker accepts your `SubmitButton` and the uiSchema that sets its props.
- The button still renders with the props you set, since nothing changes at runtime.

### The templates prop checks each declared template against its props

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `typescript`, `custom-templates`, `custom-theme`
- schema: `any`
- affects: `code`
- related: [custom-template-entries-have-never-props](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-template-entries-have-never-props.md), [partial-templates-type-for-template-sets](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/partial-templates-type-for-template-sets.md), [templates-read-from-props-are-slot-components](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/templates-read-from-props-are-slot-components.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/templates-prop-checks-template-props.md

The `templates` prop of `Form`, and a theme's `templates` passed to `withTheme()`, now check a declared template such as `FieldTemplate` against its own props. Type the template's `props` as that template's, such as `FieldTemplateProps`.

#### Detect

- In your code: `templates={…}` on `Form`, or a theme passed to `withTheme()` whose `templates` hold a declared template such as `FieldTemplate` or `ArrayFieldTemplate` written for other props.
- The type checker reports `Type '…' is not assignable to type '…'.` (TS2322) on that template's key.

#### Change

These used to accept any component for a declared template. Each one is now checked against its own props, so a template written for other props no longer compiles. Type its `props` as the template's:

```diff
-function MyFieldTemplate(props: MyProps) {
+function MyFieldTemplate(props: FieldTemplateProps) {
```

A custom template written inline in the prop needs a type on its `props` too; see [A custom template entry has never as its props type](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-template-entries-have-never-props.md).

#### Verify

- The type checker accepts the `templates` you pass.
- Nothing changes at runtime.
- To type a set of templates held in a variable, see [Type a set of templates as PartialTemplatesType](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/partial-templates-type-for-template-sets.md).

### A template read from the templates prop is a SlotComponent

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `typescript`, `custom-templates`
- schema: `any`
- affects: `code`
- related: [templates-prop-checks-template-props](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/templates-prop-checks-template-props.md), [custom-template-entries-have-never-props](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-template-entries-have-never-props.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/templates-read-from-props-are-slot-components.md

A declared template read from `props.templates` used to be a `ComponentType<any>` and is now that template's `SlotComponent`, such as `SlotComponent<FieldTemplateProps>`. Pass it only its own props, and narrow it with `isComponentType()` before passing it on.

#### Detect

- In your code: a component that wraps `Form` and reads a declared template such as `props.templates?.FieldTemplate`.
- The type checker reports `Type '…' is not assignable to type '…'.` (TS2322) where you render it with props the template doesn't take, such as `<FieldTemplate {...fieldProps} extra='x' />`.
- The type checker reports TS2345 where a `typeof` check narrows it and you pass it on as a React `ComponentType`.

#### Change

Render the template with only its own props. A React `ComponentType` annotation doesn't take a `SlotComponent`, so name its props with `isComponentType()` instead of a `typeof` check:

```diff
+import { isComponentType } from '@rjsf/utils';
+
 const { FieldTemplate } = props.templates ?? {};
-if (typeof FieldTemplate === 'function') {
+if (isComponentType<FieldTemplateProps>(FieldTemplate)) {
   wrap(FieldTemplate); // wrap(component: ComponentType<FieldTemplateProps>)
 }
```

#### Verify

- The type checker accepts the wrapper.
- The wrapped template still renders as before, since nothing changes at runtime.

### The registry from getTestRegistry is frozen

- packages: `@rjsf/core`
- uses: `custom-fields`, `custom-widgets`, `custom-templates`
- schema: `any`
- affects: `code`
- codemod: `flag`
- related: [get-test-registry-moved-to-core-testing](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/get-test-registry-moved-to-core-testing.md), [registry-members-are-read-only](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/registry-members-are-read-only.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/test-registry-is-frozen.md

The registry `getTestRegistry()` returns is frozen at runtime, with its `fields`, `templates` and `widgets` maps, `ButtonTemplates` and presentation, so a test that mutates it throws. Build a copy with your changes or pass them as arguments.

#### Detect

- A test that assigns into the result of `getTestRegistry()`, or into its `fields`, `templates`, `widgets` or `templates.ButtonTemplates`, such as `registry.widgets.MyWidget = MyWidget`.
- The test throws a `TypeError` such as `Cannot assign to read only property` or `Cannot add property MyWidget, object is not extensible`.

#### Change

`getTestRegistry()` from `@rjsf/core/testing` (see [getTestRegistry moved to @rjsf/core/testing](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/get-test-registry-moved-to-core-testing.md)) freezes the registry it returns, along with its `fields`, `templates` and `widgets` maps, the nested `ButtonTemplates` and the presentation. A mutation now throws instead of silently affecting later assertions.

Pass your fields, templates and widgets to `getTestRegistry()` as arguments, or spread the frozen registry into a new object:

```diff
 const registry = getTestRegistry(schema);
-registry.widgets.MyWidget = MyWidget;
+const testRegistry = { ...registry, widgets: { ...registry.widgets, MyWidget } };
```

The freeze is shallow by design. Objects you own, such as `formContext`, `rootSchema` and the validator's internal caches, stay unfrozen. The registry type is read-only as well, see [Registry members are read-only](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/registry-members-are-read-only.md).

#### Verify

The tests that used to mutate the registry pass, and no test throws on assigning into it.

### toFieldPathId(), the FieldPathId type and useDeepCompareMemo() are removed

- packages: `@rjsf/utils`
- uses: `utils-api`, `typescript`
- schema: `any`
- affects: `code`
- codemod: `field-path`
- related: [fieldpathid-prop-is-fieldpath-and-id](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/fieldpathid-prop-is-fieldpath-and-id.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/tofieldpathid-and-usedeepcomparememo-removed.md

`@rjsf/utils` no longer exports `toFieldPathId`, the `FieldPathId` type or the `useDeepCompareMemo` hook. Build paths with `toFieldPath()`, derive ids and names from the `FieldPath`, and use React's `useMemo()` instead of the hook.

#### Detect

- In your code: `toFieldPathId`, `FieldPathId` or `useDeepCompareMemo` imported from `@rjsf/utils`.
- The type checker reports `TS2724: '"@rjsf/utils"' has no exported member named 'toFieldPathId'. Did you mean 'toFieldPath'?`, the same with `'FieldPathId'` and `'FieldPath'`, or `TS2305: Module '"@rjsf/utils"' has no exported member 'useDeepCompareMemo'`.

#### Change

Build paths with `toFieldPath(segment, parentPath?)` and derive what you need from the `FieldPath` it returns:

| Was                                    | Now                                               |
| -------------------------------------- | ------------------------------------------------- |
| `toFieldPathId(name, options, parent)` | `toFieldPath(name, parentFieldPath)`              |
| `fieldPathId.$id`                      | `id` prop, or `fieldPathToId(fieldPath, options)` |
| `fieldPathId.path`                     | `fieldPathToList(fieldPath)`                      |
| `fieldPathId.name`                     | `fieldPathToName(fieldPath, options, isMulti)`    |

Type a value you held as `FieldPathId` as `FieldPath` for the data address or `string` for the DOM id. `FieldPath` is a branded `string`, so a plain string such as a DOM id is rejected where a `FieldPath` is expected, and a `FieldPath` is accepted wherever a `string` is. The props that replace `fieldPathId` are covered in [Fields and templates receive fieldPath and id instead of a fieldPathId object](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/fieldpathid-prop-is-fieldpath-and-id.md).

`useDeepCompareMemo()` existed to hand out a stable `fieldPathId` object across renders. With two primitive strings there is nothing to stabilize. A custom field or widget that used it for its own props can use `useMemo()`, or compare the values it cares about directly:

```diff
-import { useDeepCompareMemo } from '@rjsf/utils';
-const options = useDeepCompareMemo(props.options);
+import { useMemo } from 'react';
+const { enumOptions } = props.options;
+const options = useMemo(() => ({ enumOptions }), [enumOptions]);
```

#### Verify

- The type checker reports no missing export, and no plain `string` passed where a `FieldPath` is expected.
- A component that used `useDeepCompareMemo()` re-renders only when the values it depends on change.

### TranslatableString.InvalidObjectField is removed

- packages: `@rjsf/utils`
- uses: `typescript`, `form-props`
- schema: `any`
- affects: `code`
- codemod: `renames`
- related: [file-info-is-plain-text](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/file-info-is-plain-text.md), [translate-string-table-needs-new-keys](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/translate-string-table-needs-new-keys.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/translatable-string-invalid-object-field-removed.md

`TranslatableString.InvalidObjectField` named the error an incomplete `ui:order` used to render, and is removed since the object now renders. Drop that case from a custom `translateString`, which no longer compiles with it.

#### Detect

- In a custom `translateString` or a translation table, a reference to `TranslatableString.InvalidObjectField`.
- The type checker reports `Property 'InvalidObjectField' does not exist on type` followed by the type of `TranslatableString`.

#### Change

An incomplete `ui:order` no longer renders an error, so no string names it. Remove the case:

```diff
 switch (key) {
-  case TranslatableString.InvalidObjectField:
-    return translated.invalidObjectField;
   default:
     return englishStringTranslator(key, params);
 }
```

#### Verify

- The custom `translateString` compiles.

### TranslatableString is an as const object instead of an enum

- packages: `@rjsf/utils`
- uses: `typescript`
- schema: `any`
- affects: `code`
- codemod: `renames`
- related: [translate-string-table-needs-new-keys](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/translate-string-table-needs-new-keys.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/translatable-string-is-a-const-object.md

`TranslatableString` used to be an `enum`, and is now an `as const` object with a union type of the same name, so a member used as a type stops compiling. Write `typeof TranslatableString.Member` there.

#### Detect

- The type checker reports `'TranslatableString' only refers to a type, but is being used as a namespace here.` (TS2702) at a member used in a type position, such as `TranslatableString.ArrayItemTitle` in a type annotation.

#### Change

`TranslatableString` from `@rjsf/utils` is an `as const` object with a union type of the same name. Its values and member access, such as `TranslatableString.ArrayItemTitle`, are unchanged, so code that only reads them keeps working. Code that uses a member as a type names its type with `typeof`:

```diff codemod
 import { TranslatableString } from '@rjsf/utils';

-const key: TranslatableString.ArrayItemTitle = TranslatableString.ArrayItemTitle;
+const key: typeof TranslatableString.ArrayItemTitle = TranslatableString.ArrayItemTitle;
```

The union type itself is still written by name, so `TranslatableString` as a type needs no change. `GridType` and `Operators`, which `@rjsf/core` now exports, are `as const` objects the same way, so use `typeof GridType.ROW` for a member of those as a type.

#### Verify

- The code compiles, and comparisons such as `stringToTranslate === TranslatableString.ArrayItemTitle` still work.

### A typed ErrorSchema matches the tree RJSF builds

- packages: `@rjsf/utils`
- uses: `typescript`, `form-props`
- schema: `any`
- affects: `code`
- related: [form-validation-nodes-are-optional](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/form-validation-nodes-are-optional.md), [error-schema-array-items-keyed-by-index](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/error-schema-array-items-keyed-by-index.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/typed-error-schema-matches-the-error-tree.md

`ErrorSchema<T>` and `FormValidation<T>` used to resolve to the wrong shape for leaves, arrays and `any`, so typed error schemas needed casts. Drop the casts, annotate the value as `ErrorSchema<T>` and key array items by index.

#### Detect

- In your code: a cast on an error schema, such as `as unknown as ErrorSchema`, added to get past the old types.
- In your code: an `ErrorSchema<T>` literal that holds an array for the items of an array field, such as `{ tags: [{ __errors: [...] }] }`. The type checker reports `TS2322: Type '{ __errors: string[]; }[]' is not assignable to type 'ErrorTree<string[], FieldErrors>'`.

#### Change

`ErrorSchema<T>` and `FormValidation<T>` now describe the tree that `toErrorSchema()` and `createErrorHandler()` build. They used to resolve to the wrong shape for anything but a plain object: a leaf field's node resolved to that field's own type, an array's node to an array, and `ErrorSchema<any>` to an index signature no concrete error schema was assignable to. A typed error schema never type-checked.

Drop the casts. The value type-checks on its own now:

```diff
-const extraErrors = { name: { __errors: ['too short'] } } as unknown as ErrorSchema;
+const extraErrors: ErrorSchema<FormData> = { name: { __errors: ['too short'] } };
```

Key the items of an array field by index. An array field's node is never an array, which the old numeric index signature let through:

```diff
-const extraErrors: ErrorSchema<FormData> = { tags: [{ __errors: ['not allowed'] }] };
+const extraErrors: ErrorSchema<FormData> = { tags: { 0: { __errors: ['not allowed'] } } };
```

At runtime RJSF also handles an array of item errors as the index-keyed object; see [An array of item errors is keyed by index](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/error-schema-array-items-keyed-by-index.md). Every node is optional, so reaching into one needs `?.`; see [Every node of FormValidation and ErrorSchema is optional](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/form-validation-nodes-are-optional.md).

This is the shape a typed error schema accepts, with a node per field, keyed by index for arrays, and no children below a leaf:

```ts
import { ErrorSchema } from '@rjsf/utils';

type FormData = { name: string; address?: { city: string }; tags: string[] };

const errors: ErrorSchema<FormData> = {
  __errors: ['form-level problem'],
  name: { __errors: ['too short'] },
  address: { city: { __errors: ['unknown city'] } },
  tags: { 0: { __errors: ['not allowed'] } },
};
```

A field whose type is a union, which a `oneOf`/`anyOf` property gives you, accepts the children of every member it can hold, since which one is present depends on the current value:

```ts
import { ErrorSchema } from '@rjsf/utils';

type FormData = { thing: string | { city: string } };

const errors: ErrorSchema<FormData> = { thing: { city: { __errors: ['unknown city'] } } };
```

The type of the data a node describes decides which children it accepts:

| Field's type                                | Children of its error node                                       |
| ------------------------------------------- | ---------------------------------------------------------------- |
| An object                                   | A node per property                                              |
| An array                                    | A node per index, keyed as `0`, `1`, …                           |
| A tuple                                     | A node per position, each of that position's own type            |
| A tuple with a rest element                 | A node per declared position, then a node per index for the rest |
| A primitive (`string`, `number`, `boolean`) | None; a leaf holds only `__errors`                               |
| `Date` or `File`                            | None; an object holding no form fields                           |
| A union                                     | The children of every member                                     |
| `any` or `unknown`                          | Unconstrained                                                    |

An optional property is described by the type it holds, so `address?: { city: string }` gets the same node as `address: { city: string }`. Any other class instance used as a field value (a `Money` or `LatLng` value object, say) is treated as an object, so its properties are accepted as children even though nothing produces errors for them.

If you leave `T` at its default (`unknown`) and never annotate an error schema, nothing changes for you.

#### Verify

- Your error schema literals type-check without casts.
- A field typed as a union of an array and an object with its own `length` field, such as `{ length: number } | string[]`, still accepts an array as its node, since that `length` field can hold errors.
- An array field's node rejects an array through a `length` key that can hold nothing, so that key shows through: `keyof` of such a node includes `length`, editors offer it in autocompletion, and `Required<>` of the node asks for a `length` no value can supply.

### A typed ui:options no longer accepts field or the other root-only keys

- packages: `@rjsf/utils`
- uses: `typescript`, `ui-schema`
- schema: `any`
- affects: `code`
- codemod: `ui-schema`
- related: [ui-options-field-and-reserved-keys-move-out](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ui-options-field-and-reserved-keys-move-out.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/typed-ui-options-rejects-field-keys.md

A typed `ui:options` used to accept `field`, `fieldReplacesAnyOrOneOf`, `definitions` and `globalOptions`, and now rejects them. Move the keys out, and drop the first two from a `getUiOptions()` result you pass on.

#### Detect

- The type checker reports `Type 'string' is not assignable to type 'undefined'.` (or `Type 'true'` or `Type '{}'` for the value given) at a `field`, `fieldReplacesAnyOrOneOf`, `definitions` or `globalOptions` key inside a typed `ui:options`.
- The type checker reports `Type 'UIOptionsType<…>' is not assignable to type 'UIOptionsType<…> & NotInUiOptions'.`, with `Types of property 'field' are incompatible.`, at `'ui:options': getUiOptions(uiSchema)` or another `getUiOptions()` result handed to `ui:options`, which can hold a `field` and a `fieldReplacesAnyOrOneOf`.

#### Change

For a literal, move the keys out of `ui:options`, as [Move field, fieldReplacesAnyOrOneOf, definitions and globalOptions out of ui:options](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ui-options-field-and-reserved-keys-move-out.md) shows. For a `getUiOptions()` result, leave those two out:

```diff
- 'ui:options': getUiOptions(uiSchema),
+ const { field, fieldReplacesAnyOrOneOf, ...options } = getUiOptions(uiSchema);
+ 'ui:options': options,
```

#### Verify

- The uiSchema compiles.

### A ui:definitions entry is keyed by the $ref as the schema writes it

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `ui-schema`
- schema: `refs`
- affects: `code`, `appearance`
- codemod: `ui-schema`
- related: [get-root-schema-returns-the-schema-as-passed](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/get-root-schema-returns-the-schema-as-passed.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ui-definitions-keyed-by-ref-as-written.md

A `ui:definitions` entry used to match only the absolute `$ref` built from a 2020-12 root's `$id`, and now matches the `$ref` as the schema writes it. Rename absolute keys such as `https://example.com/root.json#/$defs/s` to `#/$defs/s`.

#### Detect

- In your `uiSchema`: a `'ui:definitions'` key that starts with your root schema's `$id`, such as `'https://example.com/root.json#/$defs/s'`.
- On the rendered page: the field that entry targets loses its `ui:*` settings, for example a textarea renders as a text input.

#### Change

`createSchemaUtils()` no longer rewrites the root's `$ref`s against its `$id` (see [createSchemaUtils keeps the root schema as given, without rewriting its $refs against its $id](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/get-root-schema-returns-the-schema-as-passed.md)), so a `ui:definitions` entry is keyed by the `$ref` as the schema writes it. With a root of `$schema` 2020-12, `$id: 'https://example.com/root.json'`, `$defs: { s: { type: 'string' } }` and `properties: { a: { $ref: '#/$defs/s' } }`, `'ui:definitions': { '#/$defs/s': { 'ui:widget': 'textarea' } }` renders `root_a` as a textarea. Before, it rendered a text input, and only an entry keyed `https://example.com/root.json#/$defs/s` applied. Rename such keys to the `$ref` as written:

```diff
 const uiSchema = {
   'ui:definitions': {
-    'https://example.com/root.json#/$defs/s': { 'ui:widget': 'textarea' },
+    '#/$defs/s': { 'ui:widget': 'textarea' },
   },
 };
```

#### Verify

The field renders with the entry's settings; in the example `root_a` is a `<textarea>`.

### ui:globalOptions only sets the twelve options RJSF reads globally

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `ui-schema`
- schema: `any`
- affects: `code`, `appearance`, `experience`
- warning: `global-option-not-read`
- codemod: `ui-schema`
- related: [custom-global-options-declare-global-ui-options-keys](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-global-options-declare-global-ui-options-keys.md), [layout-grid-cells-read-globals-from-registry](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/layout-grid-cells-read-globals-from-registry.md), [theme-global-options-use-theme-types](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/theme-global-options-use-theme-types.md), [get-ui-options-returns-field-options-alone](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/get-ui-options-returns-field-options-alone.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ui-global-options-hold-only-global-options.md

`ui:globalOptions` used to pass any option, such as `readonly`, `widget` or `classNames`, to every field, and now keeps only twelve global options and warns about the rest. Move each other option to the Form prop or field uiSchema the table names.

#### Detect

- Your root uiSchema's `ui:globalOptions` sets a key other than `addable`, `copyable`, `orderable`, `removable`, `label`, `allowClearTextInputs`, `duplicateKeySuffixSeparator`, `enableMarkdownInDescription`, `enableMarkdownInHelp`, `enableOptionalDataFieldForType`, `optionValueFormat` and `deprecatedHandling`.
- The console warns `ui:globalOptions.<key> is not read: RJSF reads <key> per field only. [global-option-not-read]`, once per key.
- The type checker reports `Object literal may only specify known properties, and 'readonly' does not exist in type 'GlobalUISchemaOptions<Record<never, never>>'.` for such a key in a typed `ui:globalOptions` literal.

#### Change

RJSF reads twelve options from the root uiSchema's `ui:globalOptions`, as fallbacks for a field that sets none of its own: the ones listed above ([#5607](https://github.com/rjsf-team/react-jsonschema-form/issues/5607)). They are the `GlobalUISchemaOptionsKeys` type. Every other option is read per field only: the `Form` builds its registry's `globalUiOptions` with [`pickGlobalUiOptions()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#pickglobaluioptions), which keeps those twelve and the extension keys the form declares, and nothing else. `GlobalUISchemaOptions` is closed to those twelve keys, so a literal with any other key no longer compiles.

Move each option RJSF no longer reads globally:

| Set in `ui:globalOptions`                                                                                                           | Set instead                                                                                                                                                                                |
| ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `widget`, `field`                                                                                                                   | the field's own `ui:widget` or `ui:field`, or a replacement for the registered implementation through the `Form`'s `widgets` or `fields`, such as `widgets={{ TextWidget: MyTextWidget }}` |
| A template override, such as `FieldTemplate`                                                                                        | the `Form`'s `templates`                                                                                                                                                                   |
| `readonly`, `disabled`                                                                                                              | the `Form`'s `readonly` and `disabled` props                                                                                                                                               |
| `hideError`                                                                                                                         | `ui:hideError` at the root of the uiSchema, which reaches every field below it                                                                                                             |
| `help`, `title`, `description`, `placeholder`, `classNames`, `inputType`, an array's `itemLabel` and any other option a field reads | the field's own uiSchema                                                                                                                                                                   |

```diff
-uiSchema = { 'ui:globalOptions': { readonly: true, hideError: true } };
-<Form schema={schema} uiSchema={uiSchema} validator={validator} />;
+uiSchema = { 'ui:hideError': true };
+<Form schema={schema} uiSchema={uiSchema} validator={validator} readonly />;
```

Keys your own components read need declaring; see [Custom keys in ui:globalOptions need the Form's globalUiOptionsKeys and the GlobalUISchemaOptions type](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-global-options-declare-global-ui-options-keys.md).

#### Verify

- The console no longer warns about `ui:globalOptions` keys. [`setWarningOptions()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#setwarningoptions) can make the `global-option-not-read` warning throw.
- `StringField`, and `NumberField` through it, now hand their widget the global options beneath the field's own, as `ArrayField` and `BooleanField` already did. A global `allowClearTextInputs` or `optionValueFormat` now reaches every string and number widget; check that this is what you want.

### Move field, fieldReplacesAnyOrOneOf, definitions and globalOptions out of ui:options

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `ui-schema`
- schema: `any`
- affects: `code`, `appearance`
- warning: `ui-options-key-ignored`
- codemod: `ui-schema`
- related: [typed-ui-options-rejects-field-keys](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/typed-ui-options-rejects-field-keys.md), [get-ui-options-returns-field-options-alone](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/get-ui-options-returns-field-options-alone.md), [custom-field-draws-own-label-and-description](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-field-draws-own-label-and-description.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ui-options-field-and-reserved-keys-move-out.md

`field`, `fieldReplacesAnyOrOneOf`, `definitions` and `globalOptions` in `ui:options` used to apply, and are now ignored with a console warning. Use `ui:field` and `ui:fieldReplacesAnyOrOneOf`, and set the other two on the root uiSchema.

#### Detect

- Your uiSchemas, and the `children` entries of a `ui:layoutGrid`, set `field`, `fieldReplacesAnyOrOneOf`, `definitions` or `globalOptions` inside `ui:options`.
- A custom widget that reads an option by one of those names.
- The console warns about one of these keys, ending in `[ui-options-key-ignored]`. It names the key but not the field, and logs once per key, so search your uiSchemas rather than waiting on the console.

#### Change

These keys in `ui:options` are ignored, as [the exceptions to the equivalence](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/uiSchema#exceptions-to-the-equivalence) list them. "Before" is what 6.11.0 gives:

- `uiSchema: { 'ui:options': { field: 'MyField' } }`. Before: `MyField` renders. After: the field for the schema's type renders.
- `schema: anyOf` with `uiSchema: { 'ui:field': 'MyField', 'ui:options': { fieldReplacesAnyOrOneOf: true } }`. Before: `MyField` renders alone, in place of the options. After: `MyField` renders beside the option selector.
- `uiSchema: { 'ui:options': { definitions: {} } }`: a widget's `options.definitions`. Before: `{}`. After: `undefined`.

Move the keys out of `ui:options`:

```diff codemod
 const uiSchema: UiSchema = {
-  'ui:options': { field: 'MyField', fieldReplacesAnyOrOneOf: true },
+  'ui:field': 'MyField',
+  'ui:fieldReplacesAnyOrOneOf': true,
 };
```

A layout grid's `children` entry passes its extra properties as the cell's `ui:options`, so a `field` there moves to `ui:field` in the cell's own `uiSchema` entry.

`ui:definitions` and `ui:globalOptions` belong on the root uiSchema. A custom widget that took an option of one of these names through `ui:options` needs another name for it, since `ui:field` names a field and `getUiOptions()` doesn't return `ui:definitions` or `ui:globalOptions`.

#### Verify

- The console no longer warns about these keys. [`setWarningOptions()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#setwarningoptions) can make the `ui-options-key-ignored` warning throw.
- A custom field named by `ui:options.field` got the template's label and description, and one named by `ui:field` gets neither. To keep them, declare them under the field's registry key, as [A custom field draws its own label and description, and the plan wins over hideLabel](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-field-draws-own-label-and-description.md) describes, and register a field given as a component so that it has one.
- A custom field named by `ui:field` isn't handed the select `SchemaField` now infers for a boolean with labelled `oneOf`/`anyOf` options, so one that renders `BooleanField` shows the checkbox 6.11.0 showed. Set `ui:widget: 'select'` to get the select.

### ui:options types the options RJSF's widgets read

- packages: `@rjsf/utils`
- uses: `custom-widgets`, `typescript`, `ui-schema`
- schema: `any`
- affects: `code`
- related: [ui-schema-variable-needs-annotation-for-typed-options](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ui-schema-variable-needs-annotation-for-typed-options.md), [alt-date-range-is-a-readonly-tuple](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/alt-date-range-is-a-readonly-tuple.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ui-options-types-the-options-widgets-read.md

Eight options RJSF's widgets read, such as `format` and `yearsRange`, used to be `any` and now have fixed types in `UiSchema` and `UIOptionsType`. Rename a custom option that reuses one of those names with another type.

#### Detect

- Your custom widget reads an option named `accept`, `expandable`, `format`, `hideClearButton`, `hideNowButton`, `shape`, `stars` or `yearsRange` with a type of its own, such as `ui:format: { ... }`. The type checker rejects the uiSchema value, and reading `options.format` gives the type below.

`UiSchema` and `UIOptionsType` declare these options in both the `ui:options` and `ui:<name>` spellings:

| Option                             | Type                        |
| ---------------------------------- | --------------------------- |
| `accept`                           | `string`                    |
| `expandable`                       | `boolean`                   |
| `format`                           | `'DMY' \| 'MDY' \| 'YMD'`   |
| `hideClearButton`, `hideNowButton` | `boolean`                   |
| `shape`                            | `'star' \| 'heart'`         |
| `stars`                            | `number`                    |
| `yearsRange`                       | `readonly [number, number]` |

#### Change

Rename your option, in the uiSchema and in the widget that reads it:

```diff
- 'ui:options': { format: { currency: 'USD' } },
+ 'ui:options': { moneyFormat: { currency: 'USD' } },
```

#### Verify

- The uiSchema and the widget compile. Nothing changes at runtime.
- An unannotated uiSchema variable that sets `yearsRange` or `shape` may also fail; see [An unannotated uiSchema variable no longer fits the typed options](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ui-schema-variable-needs-annotation-for-typed-options.md).
- A custom alt-date widget that passes `yearsRange` on may also fail; see [A date element's range and yearsRange are readonly tuples](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/alt-date-range-is-a-readonly-tuple.md).

### The ui:rootFieldId uiSchema key is removed

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `ui-schema`
- schema: `any`
- affects: `code`, `experience`
- warning: `ui-root-field-id-removed`
- codemod: `ui-schema`
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ui-root-field-id-removed.md

The deprecated `ui:rootFieldId` uiSchema key has been removed. Pass the `idPrefix` prop to `Form` instead.

#### Detect

- Your uiSchema sets `ui:rootFieldId`. The type checker accepts the key, even on a typed `UiSchema`, but the rendered ids no longer use it.
- In development, the console shows a warning ending in `[ui-root-field-id-removed]` for a form whose uiSchema sets `ui:rootFieldId`. [`setWarningOptions()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#setwarningoptions) can make it throw.

#### Change

`UiSchema['ui:rootFieldId']`, deprecated in a prior release, has been removed. Use the `Form.idPrefix` prop instead:

```diff
-<Form schema={schema} uiSchema={{ 'ui:rootFieldId': 'myform' }} validator={validator} />
+<Form schema={schema} idPrefix='myform' validator={validator} />
```

#### Verify

- The rendered field ids start with your prefix.
- The `ui-root-field-id-removed` warning no longer appears.

### UiSchemaDefinitions drops its form data type parameter

- packages: `@rjsf/utils`
- uses: `typescript`, `ui-schema`
- schema: `refs`
- affects: `code`
- codemod: `signatures`
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ui-schema-definitions-drops-form-data-type.md

`UiSchemaDefinitions` no longer takes the form data type and types every entry as `UiSchema<unknown, S, F>`. Drop the form data argument from every `UiSchemaDefinitions<...>` you write.

#### Detect

- Your TypeScript code writes `UiSchemaDefinitions<...>` with a form data type as its first argument.
- A three-argument `UiSchemaDefinitions<MyFormData, RJSFSchema, MyContext>` fails with `TS2707: Generic type 'UiSchemaDefinitions' requires between 0 and 2 type arguments`.
- A one- or two-argument `UiSchemaDefinitions<MyFormData>` or `UiSchemaDefinitions<MyFormData, RJSFSchema>` binds `MyFormData` to the schema type `S`. It may compile, or fail with `TS2559: Type 'MyFormData' has no properties in common with type 'StrictRJSFSchema'`, which doesn't mention the dropped parameter.

#### Change

`UiSchemaDefinitions<S, F>` types every entry as `UiSchema<unknown, S, F>`, and `UiSchema`'s own `ui:definitions` key uses the same type. A definition applies to whichever field references it, so typing it by the root form's data rejected the nested keys of the field it describes. Drop the form data argument in every case:

```diff
-const definitions: UiSchemaDefinitions<MyFormData, RJSFSchema, MyContext> = { ... };
+const definitions: UiSchemaDefinitions<RJSFSchema, MyContext> = { ... };
```

#### Verify

- The definitions compile, and their entries accept the keys of the fields that reference them.

### Entries read from an untyped UiSchema are unknown

- packages: `@rjsf/utils`
- uses: `typescript`, `ui-schema`, `custom-fields`, `custom-widgets`
- schema: `any`
- affects: `code`
- related: [bare-ui-schema-rejects-record-data](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/bare-ui-schema-rejects-record-data.md), [undeclared-ui-options-are-unknown](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/undeclared-ui-options-are-unknown.md), [items-ui-schema-function-item-can-be-undefined](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/items-ui-schema-function-item-can-be-undefined.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ui-schema-entries-are-unknown.md

An entry read from an untyped `UiSchema`, from a field typed `any` or from `additionalProperties` used to be `any` and is now `unknown`. Cast the uiSchema to one typed by the data it describes, or narrow the entry before reading it.

#### Detect

- In your code: an entry read, spread or destructured from a bare `UiSchema`, a `UiSchema<GenericObjectType>`, a `UiSchema<Record<string, unknown>>` or the field typed `any` of a typed one, such as `meta` in `UiSchema<{ meta: any }>`.
- The type checker reports `'…' is of type 'unknown'.` (TS18046) on the read, or `Spread types may only be created from object types.` (TS2698) on a spread.
- In your code: a function inside `additionalProperties` of a `UiSchema` with no type argument, or whose `T` has no index signature, such as an `items` function or an inline `ui:field`, whose parameter has no type.
- In a generic custom field: the rest of a `UiSchema<T, S, F>` spread into a new object that should be a `UiSchema<T, S, F>`.

#### Change

An untyped `UiSchema` still accepts any nesting, but an entry read back from it is `unknown`, since nothing says what it holds. Cast the uiSchema you read to one typed by the data it describes, and narrow the value. Keep `WidgetProps`' own type argument, which is the widget's value type: the widget's `uiSchema` is typed by that value, so it needs a cast rather than an annotation to read it as another type. The cast checks nothing, so a wrong one compiles:

```diff
 function MyWidget({ uiSchema }: WidgetProps<string>) {
-  return <span>{uiSchema?.custom['ui:options'].hint}</span>;
+  // the uiSchema is typed by the widget's value, which says nothing about the `custom` entry read from it
+  const ui = uiSchema as UiSchema<{ custom?: string }> | undefined;
+  const hint = ui?.custom?.['ui:options']?.hint;
+  return <span>{typeof hint === 'string' ? hint : null}</span>;
 }
```

A child read by a key known only at runtime, as a custom object field reads one by its property name, has no data type to annotate with. Cast the entry, or read it with `getByPath<UiSchema | undefined>()`, as `ObjectField` does:

```diff
 function MyObjectField({ uiSchema, name }: FieldProps) {
-  const options = getUiOptions(uiSchema?.[name]);
+  // `name` is known only at runtime, so nothing types the entry under it
+  const options = getUiOptions(uiSchema?.[name] as UiSchema | undefined);
   return <span>{options.title}</span>;
 }
```

For a spread, annotate the uiSchema the entry comes from with the data it describes:

```diff
-const base: UiSchema = { field: { 'ui:widget': 'textarea' } };
+const base: UiSchema<{ field?: string }> = { field: { 'ui:widget': 'textarea' } };
 const uiSchema = { field: { ...base.field, 'ui:help': 'Shown below' } };
```

An entry read from a `UiSchema<Record<string, unknown>>` is `unknown`, so check it with `isObject()` before reading its keys.

In a `UiSchema` with no type argument, or whose `T` has no index signature, `additionalProperties` describes data of an unknown type, so a function written inside it, such as an `items` function or an inline `ui:field`, gets `unknown` for that data. Annotate its parameter, allowing `undefined` for an `items` function's item, which a new row or a multi-select passes:

```diff
 const uiSchema: UiSchema = {
   additionalProperties: {
-    items: (item) => ({ 'ui:title': item.label }),
+    items: (item: { label: string } | undefined) => ({ 'ui:title': item?.label ?? 'New item' }),
   },
 };
```

Spreading the rest of a generic `UiSchema<T, S, F>` into a new object no longer gives back a `UiSchema<T, S, F>`, since the checker can't relate that rest to the type it came from. Cast the rest, which leaves the keys beside it checked:

```diff
 const { 'ui:title': _title, ...rest } = uiSchema;
-return { ...rest, 'ui:options': {} };
+return { ...(rest as UiSchema<T, S, F>), 'ui:options': {} };
```

#### Verify

- The type checker accepts your reads, spreads and functions.
- Nothing changes at runtime, so the uiSchema applies as before.
- Options read from `ui:options` that `UIOptionsType` doesn't declare are `unknown` as well; see [A ui option RJSF does not declare reads as unknown](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/undeclared-ui-options-are-unknown.md).

### A field named classNames, anyOf or oneOf takes no per-field uiSchema entry

- packages: `@rjsf/utils`
- uses: `typescript`
- schema: `any`
- affects: `code`
- related: [ui-schema-rejects-field-names-not-in-form-data](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ui-schema-rejects-field-names-not-in-form-data.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ui-schema-field-named-classnames-anyof-oneof.md

A typed uiSchema now intersects a field's entry with the declared `classNames`, `anyOf` or `oneOf` key, so a field with one of those names can't take an entry. Rename the field or configure it through `ui:options` on the parent.

#### Detect

- Your form data has a field named `classNames`, `anyOf` or `oneOf`, and your typed uiSchema gives it an entry. The type checker rejects that entry, since a string or a list has nothing in common with a uiSchema.

#### Change

Rename the field, or configure it through `ui:options` on the parent.

```diff
- const uiSchema: UiSchema<FormData> = { classNames: { 'ui:widget': 'textarea' } };
+ const uiSchema: UiSchema<FormData> = { cssClasses: { 'ui:widget': 'textarea' } };
```

This exposes a runtime limitation that already existed. `SchemaField` consumes and deletes `classNames` from every uiSchema it receives, and `anyOf`/`oneOf` are read as positional lists wherever the schema has that keyword, so such a field's uiSchema was never reliably delivered.

#### Verify

- The uiSchema compiles and the renamed field gets its entry at runtime.
- A field named `items`, `additionalItems` or `additionalProperties` is fine: those keys hold a uiSchema, so the intersection accepts the per-field entry. See [A typed UiSchema rejects field names the form data lacks](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ui-schema-rejects-field-names-not-in-form-data.md).

### uiSchema oneOf and anyOf entries describe a field's own options where an allOf entry merges a list with them

- packages: `@rjsf/core`
- uses: `ui-schema`
- schema: `any-of-one-of`, `defaults`
- affects: `code`, `experience`
- related: [then-else-option-list-merges-with-field-options](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/then-else-option-list-merges-with-field-options.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ui-schema-option-entries-describe-own-options-with-all-of.md

Where an `allOf` entry's `oneOf`/`anyOf` list is merged with a field's own, `uiSchema.oneOf[i]` described the merged option at `i`, and now describes the field's own option at `i`. Write one entry per own option.

#### Detect

- In your schema: a field with a `oneOf` or `anyOf` of its own and an `allOf` entry holding a list under the same keyword, whose options `retrieveSchema()` merges pairwise.
- In your `uiSchema`: `oneOf`/`anyOf` entries for such a field, one per merged option.
- On the rendered page: the selector labels each merged option after two options, as "A, C", and a title, widget, `ui:initialValue` or `ui:required` you set shows on other options than before.

#### Change

Before, `uiSchema.oneOf[i]` described the merged option at `i`, its title, widgets, `ui:initialValue`s and `ui:required` alike, and each merged option was labelled after one option only.

Now `uiSchema.oneOf[i]` describes the field's own option at `i`, which each option built from it reads, and each merged option is labelled after both, as "A, C" ([#5930](https://github.com/rjsf-team/react-jsonschema-form/issues/5930)). Entries past the field's own options are ignored.

A field whose lists sit only in `allOf` entries has no list of its own, so each entry describes the merged option at its position, and entries written for the options before narrowing have to be rewritten for the options left (see [An option both lists hold is offered alone](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/option-both-lists-hold-is-offered-alone.md)).

```ts
import { RJSFSchema, UiSchema } from '@rjsf/utils';

const schema: RJSFSchema = {
  type: 'object',
  oneOf: [
    { title: 'A', properties: { a: { type: 'string' } } },
    { title: 'B', properties: { b: { type: 'string' } } },
  ],
  allOf: [
    {
      oneOf: [
        { title: 'C', properties: { c: { type: 'string' } } },
        { title: 'D', properties: { d: { type: 'string' } } },
      ],
    },
  ],
};
const uiSchema: UiSchema = { oneOf: [{ 'ui:title': 'u0' }, { 'ui:title': 'u1' }, { 'ui:title': 'u2' }, { 'ui:title': 'u3' }] };
// Before: Form offers 'u0', 'u1', 'u2' and 'u3'. After: 'u0, C', 'u0, D', 'u1, C' and 'u1, D', u2 and u3 ignored
```

Write one entry per option of the field's own list, and give an `allOf` option's label as its `title`:

```diff
 const uiSchema: UiSchema = {
   oneOf: [
-    { 'ui:title': 'u0' },
-    { 'ui:title': 'u1' },
-    { 'ui:title': 'u2' },
-    { 'ui:title': 'u3' },
+    { 'ui:title': 'uA' },
+    { 'ui:title': 'uB' },
   ],
 };
```

See [`oneOf`, `anyOf`, and `allOf`](https://rjsf-team.github.io/react-jsonschema-form/docs/json-schema/oneof#allof) for how merged options are built and labelled.

#### Verify

- Each merged option shows the title, widgets, `ui:initialValue`s and `ui:required` of the entry for the field's own option it was built from.

### A uiSchema for Record data rejects ui: keys

- packages: `@rjsf/utils`
- uses: `typescript`, `ui-schema`
- schema: `additional-properties`
- affects: `code`
- related: [ui-schema-rejects-field-names-not-in-form-data](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ui-schema-rejects-field-names-not-in-form-data.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ui-schema-record-data-rejects-ui-keys.md

A uiSchema for data typed `Record<string, V>`, where `V` can't hold every value, now reads every key as a data entry and rejects `ui:` keys with TS2322. Give the form or that object the wider `Record<string, unknown>` type.

#### Detect

- Your form data, or an object inside it, is typed `Record<string, V>` with a `V` that can't hold every value, such as `Record<string, string>`.
- Its uiSchema sets a `ui:` key such as `ui:order`, and the type checker reports `TS2322: Type '{ 'ui:order': string[]; }' is not assignable to type 'UiSchema<Record<string, string>, JSONSchema7, object>'` there.
- `Form` infers `T` from `initialFormData`, so `<Form initialFormData={data} uiSchema={{ 'ui:order': ['a'] }} />` with `data: Record<string, string>` fails without naming the type.

#### Change

Give the form the wider type, or do the same for that object in a larger `T`:

```diff
- <Form initialFormData={data} uiSchema={{ 'ui:order': ['a'] }} />
+ <Form<Record<string, unknown>> initialFormData={data} uiSchema={{ 'ui:order': ['a'] }} />
```

#### Verify

- The `ui:` keys compile again. Other `ui:` keys are still accepted at every level of a typed uiSchema; see [A typed UiSchema rejects field names the form data lacks](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ui-schema-rejects-field-names-not-in-form-data.md).

### A deep uiSchema for a recursive form data type can exhaust the type checker

- packages: `@rjsf/utils`
- uses: `typescript`
- schema: `refs`
- affects: `code`
- related: [ui-schema-rejects-field-names-not-in-form-data](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ui-schema-rejects-field-names-not-in-form-data.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ui-schema-recursive-type-exceeds-stack-depth.md

Typed uiSchema entries now recurse with the form data, so a deeply nested literal for a self-referential type can fail with `Excessive stack depth comparing types`. Annotate the deep sub-entry as plain `UiSchema`.

#### Detect

- Your form data type refers to itself, such as `type TreeNode = { children: TreeNode[] }`.
- One typed uiSchema literal nests far into it, and the type checker reports `TS2321: Excessive stack depth comparing types '…' and '…'`.

#### Change

Annotate the deep sub-entry as plain `UiSchema` to stop the recursion there:

```diff
- const childUi = { children: { items: { 'ui:title': 'Node' } } };
+ const childUi: UiSchema = { children: { items: { 'ui:title': 'Node' } } };
```

#### Verify

- The uiSchema compiles. Entries above the annotated one are still checked against the data type; see [A typed UiSchema rejects field names the form data lacks](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ui-schema-rejects-field-names-not-in-form-data.md).

### A typed UiSchema rejects field names the form data lacks

- packages: `@rjsf/utils`
- uses: `typescript`
- schema: `any`
- affects: `code`
- related: [ui-schema-record-data-rejects-ui-keys](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ui-schema-record-data-rejects-ui-keys.md), [ui-schema-field-named-classnames-anyof-oneof](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ui-schema-field-named-classnames-anyof-oneof.md), [ui-schema-recursive-type-exceeds-stack-depth](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ui-schema-recursive-type-exceeds-stack-depth.md), [ui-schema-entries-are-unknown](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ui-schema-entries-are-unknown.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ui-schema-rejects-field-names-not-in-form-data.md

`UiSchema<T>` used to accept any string key and now only accepts the fields of `T`, plus typed `additionalProperties`, `additionalItems`, `anyOf`, `oneOf` and `classNames`. Declare missing fields in `T` or fix the misplaced entries.

#### Detect

- Your code types a uiSchema as `UiSchema<T>`, or passes a uiSchema literal to a `Form` with typed `formData`. `FormProps` infers `T` from `formData`, so the check applies without naming the type anywhere.
- The type checker reports an entry whose name is not a field of `T`, such as a property a `dependencies` subschema adds, or an `additionalProperties` key when `T` has no index signature.
- The type checker reports an object where a positional list is expected, such as `oneOf: { 'ui:title': '...' }`. That object was already ignored at runtime with a console warning.
- The type checker rejects a uiSchema typed by an `interface` you declared. An interface has no index signature, and `UiSchema` requires one for its `ui:` keys. The `ui:${string}` signature predates v7, but field name checking makes this easier to hit.

#### Change

`UiSchema<T>` used to intersect `GenericObjectType` (`Record<string, any>`). Its per-field entries are now a mapped type over `T`:

```ts
import { UiSchema } from '@rjsf/utils';

type FormData = { firstName: string; address: { city: string } };

const uiSchema: UiSchema<FormData> = {
  firstName: { 'ui:widget': 'textarea' },
  address: { city: { 'ui:placeholder': 'City' } },
  // @ts-expect-error `lastName` is not a field of FormData
  lastName: { 'ui:widget': 'text' },
};
```

For a field that is absent from `T`, declare it in `T`, as an optional property where it isn't always there, or nest its entry under the `additionalProperties` key. An index signature of `unknown` values (`{ [key: string]: unknown }` on the relevant object) also compiles, but it turns off checking of that object's entries, declared fields included, so a typo such as `name: { 'ui:wigdet': 'textarea' }` is no longer caught.

Keys the old index signature accepted silently now have types:

- `additionalProperties` holds a uiSchema for the data the index signature of `T` holds, or for `unknown` data when `T` has none.
- `additionalItems` holds a uiSchema for the array's element type.
- `anyOf` and `oneOf` are positional lists, one uiSchema per subschema.
- The legacy unprefixed `classNames` is a string. `ui:classNames` is the prefixed spelling of the same thing.

```diff
- oneOf: { 'ui:title': 'Choice' },
+ oneOf: [{ 'ui:title': 'First choice' }, { 'ui:title': 'Second choice' }],
```

For an interface, use a `type` alias, or annotate the literal with `UiSchema<T>` directly:

```diff
- interface MyUiSchema { firstName: UiSchema }
+ type MyUiSchema = { firstName: UiSchema };
```

#### Verify

- The uiSchema compiles, and a misspelled field name is reported.
- Untyped uiSchemas are unchanged. `UiSchema` with no type argument, or with `any` form data, accepts the same keys as before, arbitrary nesting included. Reading entries back from one gives `unknown`; see [Entries read from an untyped UiSchema are unknown](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ui-schema-entries-are-unknown.md).
- Any `ui:` key is still accepted at every level, so theme and application directives keep working. The exception is Record data, covered in [A uiSchema for Record data rejects ui: keys](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ui-schema-record-data-rejects-ui-keys.md).
- A union-typed field accepts the keys of every branch, since which branch is present depends on the current value.
- A field named `classNames`, `anyOf` or `oneOf` can't take an entry; see [A field named classNames, anyOf or oneOf takes no per-field uiSchema entry](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ui-schema-field-named-classnames-anyof-oneof.md).
- A deep uiSchema for a recursive data type can exhaust the checker; see [A deep uiSchema for a recursive form data type can exhaust the type checker](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ui-schema-recursive-type-exceeds-stack-depth.md).

### An unannotated uiSchema variable no longer fits the typed options

- packages: `@rjsf/utils`
- uses: `typescript`, `ui-schema`
- schema: `any`
- affects: `code`
- related: [ui-options-types-the-options-widgets-read](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ui-options-types-the-options-widgets-read.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ui-schema-variable-needs-annotation-for-typed-options.md

`yearsRange` and `shape` now have narrow types, so a uiSchema in an unannotated variable, which infers `number[]` and `string`, no longer fits. Annotate the variable as `UiSchema` or mark those values `as const`.

#### Detect

- Your TypeScript code holds a uiSchema in a variable with no type annotation, and sets `yearsRange` or `shape` in it. Inference widens `yearsRange: [2000, 2030]` to `number[]` and `shape: 'heart'` to `string`, and the type checker rejects the variable where it is passed as a uiSchema.

#### Change

Annotate the variable, or mark those values `as const`:

```diff
- const uiSchema = { 'ui:options': { yearsRange: [2000, 2030] } };
+ const uiSchema: UiSchema = { 'ui:options': { yearsRange: [2000, 2030] } };
```

Don't mark the whole uiSchema `as const`. That also makes arrays such as `ui:order` and `ui:enumNames` read-only, which don't fit.

#### Verify

- The uiSchema compiles. Nothing changes at runtime. The option types are listed in [ui:options types the options RJSF's widgets read](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ui-options-types-the-options-widgets-read.md).

### A ui option RJSF does not declare reads as unknown

- packages: `@rjsf/utils`
- uses: `typescript`, `custom-widgets`, `custom-templates`, `custom-fields`
- schema: `any`
- affects: `code`
- related: [ui-options-types-the-options-widgets-read](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ui-options-types-the-options-widgets-read.md), [ui-schema-entries-are-unknown](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ui-schema-entries-are-unknown.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/undeclared-ui-options-are-unknown.md

An option `UIOptionsType` doesn't declare, read from `ui:options`, a `ui:` key or a widget's `options`, was `any` and is now `unknown`. Check its type before use.

#### Detect

- In your code: a custom widget, field, template or theme that reads an option of its own from `options`, `ui:options` or a uiSchema's `ui:` key and uses it as a specific type.
- The type checker reports `'size' is of type 'unknown'.` (TS18046), or that `unknown` is not assignable to the type you use it as.

#### Change

An option a theme or custom component reads from `ui:options` that RJSF doesn't declare is `unknown`, so check its type before use:

```diff
-const { size = 'md' } = props.options;
+const size = typeof props.options.size === 'string' ? props.options.size : 'md';
```

The options RJSF's own widgets read are declared with their types, see [ui:options types the options RJSF's widgets read](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ui-options-types-the-options-widgets-read.md). Entries read from an untyped uiSchema are `unknown` too, see [Entries read from an untyped UiSchema are unknown](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ui-schema-entries-are-unknown.md).

#### Verify

- The type checker accepts each read of your own options.
- A value of the wrong type falls back to your default instead of reaching your component.

### UseAltDateWidgetResult has a required buttonsDisabled

- packages: `@rjsf/utils`
- uses: `typescript`, `utils-api`
- schema: `any`
- affects: `code`
- related: [alt-date-unset-part-is-undefined](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/alt-date-unset-part-is-undefined.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/use-alt-date-widget-props-returns-buttons-disabled.md

`useAltDateWidgetProps()` now returns `buttonsDisabled`, a required member of `UseAltDateWidgetResult`. A hand-built result, such as a mocked return of the hook, has to include it.

#### Detect

- In your TypeScript, an object typed `UseAltDateWidgetResult` built by hand, such as a mocked return of `useAltDateWidgetProps()`.
- The type checker reports `Property 'buttonsDisabled' is missing in type '{ … }' but required in type 'UseAltDateWidgetResult'.` (TS2741) on it.

#### Change

`useAltDateWidgetProps()` returns `buttonsDisabled`, true when the widget is disabled or read-only, for its clear and now buttons ([#5378](https://github.com/rjsf-team/react-jsonschema-form/issues/5378)). Add it to hand-built results:

```diff
 const result: UseAltDateWidgetResult = {
   elements,
   handleChange,
   handleClear,
   handleSetNow,
+  buttonsDisabled: false,
 };
```

#### Verify

The type checker accepts every `UseAltDateWidgetResult` you build.

### @rjsf/utils no longer exports utilities no other RJSF package uses

- packages: `@rjsf/utils`
- uses: `utils-api`
- schema: `any`
- affects: `code`
- codemod: `renames`
- related: [schema-functions-take-schema-context](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/schema-functions-take-schema-context.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/utils-exports-only-what-rjsf-packages-use.md

`@rjsf/utils` used to export helpers such as `canExpand`, `getTemplate`, `getWidget` and `getInputProps`, and now exports only what another RJSF package uses. Replace each import with the API the table names.

#### Detect

An import from `@rjsf/utils`, in your code, of any of:

- `canExpand`, `ariaDescribedByIds`, `dataURItoBlob`, `dateRangeOptions`, `getDateElementProps`, `parseDateString`, `toDateString`, `pad`, `findSchemaDefinition`, `getInputProps`, `getTemplate`, `getWidget`, `hashForSchema`, `hashString`, `sortedJSONStringify`, `mergeDefaultsWithFormData`, `replaceStringParameters`, `schemaParser`, `withIdRefPrefix`, `isValueEmpty`.
- `DEFINITIONS_KEY`, `DEPENDENCIES_KEY`, `ENUM_KEY`, `IF_KEY`, `DISCRIMINATOR_PATH`, `FORM_CONTEXT_NAME`, `NAME_KEY`, `RJSF_PREFIX_KEY`.

The type checker reports `Module '"@rjsf/utils"' has no exported member 'canExpand'.` (with the name you import), and the bundler or runtime fails to resolve it.

#### Change

`@rjsf/utils` now exports only what another RJSF package uses. The ones RJSF still needs are unchanged, just no longer exported; the rest are deleted. Replace each import:

| Export                                                                                                 | Use instead                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `canExpand()`                                                                                          | `registry.schemaUtils.canExpand(schema, uiSchema, formData)`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `ariaDescribedByIds()`                                                                                 | `getControlDescribedBy({ id, presentation })`, or `widgetAriaProps()` for a widget; for `ariaDescribedByIds(id, true)`, which also named the examples list, pass `[examplesId(id)]` as `getControlDescribedBy()`'s second argument                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `dataURItoBlob()`                                                                                      | `useFileWidgetProps()` in a file widget, which gives each file's `name`, `size` and `type`; elsewhere, split the URL at `;base64,`: the part before holds the type up to its first `;` and the file name in a URI-encoded `name=` parameter, and `new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], { type })` builds the blob. `fetch(dataURL)` keeps the `name=` parameter in the blob's `type` and is blocked by a `connect-src` policy that doesn't allow `data:`                                                                                                                                                                                                                          |
| `dateRangeOptions()`, `getDateElementProps()`, `parseDateString()`, `toDateString()`, `pad()`          | `useAltDateWidgetProps()` and `DateElement`, which build the date parts; outside a widget, the UTC getters of `new Date(value)` for `parseDateString()`, adding 1 to `getUTCMonth()` for its 1-based month (it gave `-1` for every part of an empty value, threw `Unable to parse date <value>` for a string `new Date()` can't parse, where the getters give `NaN`, and gave `0` for the hour, minute and second when `includeTime` was `false`, where the getters give the parsed ones), `new Date(Date.UTC(year, month - 1, day, hour, minute, second)).toJSON()` for `toDateString()`, followed by `.slice(0, 10)` for `toDateString(date, false)`, and `String(value).padStart(width, '0')` for `pad()`   |
| `findSchemaDefinition()`                                                                               | `registry.schemaUtils.retrieveSchema({ $ref })` in a field or widget. Without a `registry`, or for a `$ref` into another root, `createSchemaUtils({ validator }, rootSchema).retrieveSchema({ $ref })`. Both need a validator, and both resolve more than the definition: an `allOf` in it is merged and its `if`/`then`/`else` and `dependencies` are resolved against no data, and the result carries RJSF's `Symbol` markers. A `$ref` inside the definition is left as it is, and a `$ref` the root doesn't define throws, as before.                                                                                                                                                                      |
| `getInputProps()`                                                                                      | `getBaseInputProps()`, which takes a `BaseInputTemplate`'s props: outside a template, pass it `{ schema, type, options, registry }`, where `registry` needs only `translateString`, and pass `getInputProps()`'s fourth argument as its second, `plainNativeInput`, which also decides whether a `number`/`integer` field gets a text input with a numeric `inputMode` and `pattern`. It returns more than `getInputProps()` did: a `title` naming that numeric `pattern`, an `accept`, `inputMode` or `pattern` passed in its props in place of the derived one, and `multiple` set to `undefined` for any input but a file input, so it overrides a `multiple` spread before it, such as on an `email` input |
| `getTemplate()`                                                                                        | `getTemplates(registry, uiOptions)`, destructuring the template you need. It resolves only the names the registry holds: an override in `ui:options` under a name the registry has no template for, which `getTemplate()` returned, is left out, so read such a template from `uiOptions` yourself and name its props with `isComponentType<P>()`                                                                                                                                                                                                                                                                                                                                                              |
| `getWidget()`                                                                                          | `resolveWidget(schema, widget, registry.widgets)`, destructuring its `Widget`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `hashForSchema()`                                                                                      | `hashObject()`, which hashes the schema the same way                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `hashString()`, `sortedJSONStringify()`                                                                | Nothing: copy their 6.x implementation. `hashObject(x)` is `hashString(sortedJSONStringify(x))`, so it neither returns the JSON nor hashes a string as `hashString()` did: `hashObject('abc')` hashes `"abc"`, quotes included                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `mergeDefaultsWithFormData()`                                                                          | `getDefaultFormState()`, or `mergeObjects()` for plain objects, which replaces an array where `mergeDefaultsWithFormData()` merged its items and has nothing in place of its `mergeExtraArrayDefaults`, `defaultSupercedesUndefined` and `overrideFormDataWithDefaults` arguments, so an `undefined` value always overwrites its default                                                                                                                                                                                                                                                                                                                                                                       |
| `replaceStringParameters()`                                                                            | `englishStringTranslator()` for a `TranslatableString`; for a string of your own, replace `%1`, `%2`, … yourself                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `schemaParser()`                                                                                       | `getValidationSchemas()`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `withIdRefPrefix()`                                                                                    | `withRootIdRefPrefix(schema, {})`, which prefixes a local `#` `$ref` with `ROOT_SCHEMA_PREFIX` and leaves a relative one as written, as 6.x did. Passing the real root instead gives a root with an `$id` that `$id` as the prefix, resolves relative `$ref`s against it and re-spells those inside a nested `$id`, so a validator holding the root under `ROOT_SCHEMA_PREFIX` can't resolve them. Unlike 6.x, it takes only a schema object, not an array or a primitive                                                                                                                                                                                                                                      |
| `DEFINITIONS_KEY`, `DEPENDENCIES_KEY`, `ENUM_KEY`, `IF_KEY`, `DISCRIMINATOR_PATH`, `FORM_CONTEXT_NAME` | The string or path they hold: `'definitions'`, `'dependencies'`, `'enum'`, `'if'`, `['discriminator', 'propertyName']`, `'formContext'`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `isValueEmpty()`, `NAME_KEY`, `RJSF_PREFIX_KEY`                                                        | Nothing: they served RJSF's own code                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |

`retrieveSchema()` and `getDefaultFormState()` take a `SchemaContext` first; see [`@rjsf/utils` schema functions take a `SchemaContext`](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/schema-functions-take-schema-context.md).

#### Verify

No import from `@rjsf/utils` fails to resolve, and the type checker reports no missing export.

### RJSFValidationError.params is optional with unknown values

- packages: `@rjsf/utils`
- uses: `typescript`, `form-props`, `custom-validator`
- schema: `any`
- affects: `code`
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/validation-error-params-are-unknown.md

`RJSFValidationError.params` used to be `any` and is now an optional `Record<string, unknown>`. Narrow each value before using it, and spread an interface-typed value you set as `params` or declare it with `type`.

#### Detect

- In your code: `error.params` read in a `transformErrors`, an error list template or a custom validator.
- The type checker reports `'error.params' is possibly 'undefined'.` (TS18048), or `Type 'unknown' is not assignable to type '…'.` (TS2322) where you use one of its values.
- In a custom validator: `params` set to a value typed with an `interface`, which the type checker rejects with TS2322 because an interface has no index signature.

#### Change

`params` can be missing and its values are `unknown`, so narrow a value before using it:

```diff
-const missing: string = error.params.missingProperty;
+const missing = error.params?.missingProperty;
+if (typeof missing === 'string') { … }
```

For an interface-typed value, spread it as `params: { ...params }`, or declare its type with `type` instead of `interface`.

#### Verify

- The type checker accepts your reads and writes of `params`.
- Code that reads `params` handles an error that has none.

### The default validator is a client module

- packages: `@rjsf/validator-ajv8`, `@rjsf/validator-ata`, `@rjsf/validator-cfworker`
- uses: `utils-api`, `tooling`
- schema: `any`
- affects: `code`, `setup`
- codemod: `flag`
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/validator-default-export-is-a-client-module.md

The default export of each validator package now comes from a `'use client'` module, so in server code it is a client reference and calling it throws. Validate on the server with a validator of your own from `customizeValidator()`.

#### Detect

- In your code: the default export of `@rjsf/validator-ajv8`, `@rjsf/validator-ata` or `@rjsf/validator-cfworker` imported into server code, meaning a module React Server Components loads outside a `'use client'` boundary, such as a server component, a Server Action, a Next.js Route Handler (`route.ts`) or `generateMetadata`.
- In that server code: a call to one of the validator's methods, or the validator passed to a `@rjsf/utils` function such as `getDefaultFormState()`.
- At runtime on the server: those calls throw where they used to validate.

#### Change

The default export now comes from a `'use client'` module, so a React Server Component can pass it to `Form`. In server code it is a client reference, so its methods can't be called there. Everywhere else, a client component rendered on the server included, it works as before.

To validate on the server, make a validator of your own with `customizeValidator()`:

```diff
 'use server';
-import validator from '@rjsf/validator-ajv8';
+import { customizeValidator } from '@rjsf/validator-ajv8';
+
+const validator = customizeValidator();
```

Passing the default `validator` from a server component to `Form` needs no change. See [Server components](https://rjsf-team.github.io/react-jsonschema-form/docs/quickstart#server-components).

#### Verify

- Server code that validates data, or calls a `@rjsf/utils` function with a validator, runs without throwing.
- A server component that renders `Form` with the default `validator` still renders and validates in the browser.

### ValidatorType and customizeValidator() take the schema as their first type argument

- packages: `@rjsf/utils`, `@rjsf/validator-ajv8`, `@rjsf/validator-ata`, `@rjsf/validator-cfworker`
- uses: `custom-validator`, `typescript`
- schema: `any`
- affects: `code`
- codemod: `signatures`
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/validator-type-takes-schema-type-first.md

`ValidatorType` and `customizeValidator()` used to take the form data type first, and now take `<S, F>` with the data type on `validateFormData<T>()`. Drop the form data type argument.

#### Detect

- Your code passes a form data type to `customizeValidator<MyData>()` or `ValidatorType<MyData>`.
- The type checker reports one of these, depending on `MyData`:
  - `TS2559: Type 'MyData' has no properties in common with type 'StrictRJSFSchema'` at the declaration, when `MyData` shares no keys with `JSONSchema7`.
  - `TS2344: Type 'MyData' does not satisfy the constraint 'StrictRJSFSchema'` at the declaration, when a shared key has a conflicting type.
  - `TS2322: Type 'StrictRJSFSchema' is not assignable to type 'MyData'` on the `schema` prop of a `Form` that infers its types from the validator, or `TS2741: Property '…' is missing in type 'StrictRJSFSchema' but required in type 'MyData'` when `MyData` also has a required key that `JSONSchema7` lacks. This happens when the declaration compiles with the schema typed as `MyData`, such as for a `title: string`.
- A `Form<MyData>` may report nothing, since the validator's methods are checked bivariantly. Search your code for the type argument.

#### Change

`ValidatorType<S, F>` puts the form data type on `validateFormData<T>()`, since a validator checks data of any shape against a schema. The default export of `@rjsf/validator-ajv8`, `@rjsf/validator-ata` and `@rjsf/validator-cfworker` fits every `Form`, and `customizeValidator()` takes only `<S, F>`. In every case, drop the type argument:

```diff
-const validator = customizeValidator<MyData>();
+const validator = customizeValidator();

 <Form<MyData> schema={schema} validator={validator} />
```

#### Verify

- No `customizeValidator<…>()` or `ValidatorType<…>` in your code names a form data type.
- The type checker reports none of the errors above.

### A widget component's defaultProps.options no longer reach its options

- packages: `@rjsf/core`
- uses: `custom-widgets`
- schema: `any`
- affects: `code`
- codemod: `flag`
- related: [widget-type-is-a-slot-component](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/widget-type-is-a-slot-component.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/widget-default-props-options-not-merged.md

A widget no longer gets its component's `defaultProps.options` merged into the `options` it renders with. Apply the defaults inside the widget instead, for example with destructuring defaults.

#### Detect

- Your custom widget sets `defaultProps` with an `options` entry, usually on a `forwardRef` or `memo` component.

#### Change

A widget no longer gets its component's (deprecated) `defaultProps.options` merged into the `options` it renders with. React 19 removed `defaultProps` support for function components, so this merging was already broken for function widgets there and only ever worked for `forwardRef`/`memo`-wrapped ones.

Apply the defaults inside the widget itself, such as with destructuring defaults:

```diff
 const ColorWidget = forwardRef<HTMLInputElement, WidgetProps>(function ColorWidget({ options, ...props }, ref) {
-  const { color } = options;
+  const { color = 'red' } = options;
   // ...
 });
-ColorWidget.defaultProps = { options: { color: 'red' } };
```

See [Custom widget options](https://rjsf-team.github.io/react-jsonschema-form/docs/advanced-customization/custom-widgets-fields#custom-widget-options).

#### Verify

- A widget rendered without that option set in the uiSchema still uses your default.

### A custom widget reads its label, description and required marker from the plan

- packages: `@rjsf/core`
- uses: `custom-widgets`
- schema: `any`
- affects: `code`, `appearance`, `experience`
- codemod: `flag`
- related: [display-label-raw-errors-hide-label-deprecated](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/display-label-raw-errors-hide-label-deprecated.md), [widget-under-built-in-key-takes-its-declaration](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/widget-under-built-in-key-takes-its-declaration.md), [any-of-one-of-field-labelled-once-by-its-template](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/any-of-one-of-field-labelled-once-by-its-template.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/widget-reads-the-presentation-plan.md

`hideLabel` now only says the template or a field above draws the widget's label, and the `*` a widget draws follows the plan. Use `getWidgetDescription()`, `widgetDrawsLabel()` and `templateMarksRequired()` instead.

#### Detect

- `hideLabel` read in a custom widget in your code to decide whether to draw its own label or description.
- A custom widget for `@rjsf/mui`, `@rjsf/chakra-ui`, `@rjsf/fluentui-rc` or `@rjsf/mantine` that passes `required={required}` to a component that draws its label, such as a MUI `TextField`, a Chakra `Field.Root`, a Fluent `Field` or a Mantine input.
- A custom `SelectWidget` in your code that reads `aria-describedby` from its props, used by `AltDateWidget`'s date parts.
- On the rendered page, a widget's description or label shows twice or not at all, or a required `anyOf`/`oneOf` field shows a second `*` beneath its option selector.

#### Change

Each widget is now handed its field's `presentation` plan; see [displayLabel, rawErrors, hideLabel and getDisplayLabel are deprecated for the field plan](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/display-label-raw-errors-hide-label-deprecated.md).

`hideLabel` tells a widget that the template, or a field above rendering the same id, draws its label. It no longer says whether the widget draws a description. A widget that keyed its own description on `hideLabel` takes it from [`getWidgetDescription()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#getwidgetdescription), which returns the `text` and `id` to draw, or `undefined` where the widget draws none. One that draws its own label asks [`widgetDrawsLabel()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#widgetdrawslabel), which falls back to `hideLabel` only for a widget rendered without a plan.

```diff
+ const widgetDescription = getWidgetDescription(props);
- {!hideLabel && <label htmlFor={id}>{label}</label>}
- {!hideLabel && schema.description && <p>{schema.description}</p>}
+ {widgetDrawsLabel(props) && <label htmlFor={id}>{label}</label>}
+ {widgetDescription && <p id={widgetDescription.id}>{widgetDescription.text}</p>}
```

A required `anyOf`/`oneOf` field shows one `*`, on the field's own label ([#5573](https://github.com/rjsf-team/react-jsonschema-form/issues/5573)). In `@rjsf/mui`, `@rjsf/chakra-ui`, `@rjsf/fluentui-rc` and `@rjsf/mantine`, a custom widget that hands `required` to a component drawing its label marks that label from [`templateMarksRequired()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#templatemarksrequired). Otherwise it shows a second `*` beneath the selector, and none when it is the selector drawing the field's label.

```diff
- <TextField label={label} required={required} />
+ <TextField label={label} required={templateMarksRequired(props)} />
```

A `SelectWidget` of your own describes an `AltDateWidget`'s parts only by reading its props through [`widgetAriaProps()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#widgetariaprops), since `DateElement` hands it a plan of its own instead of an `aria-describedby`.

```diff
- <select aria-describedby={props['aria-describedby']} …>
+ <select {...widgetAriaProps(props)} …>
```

A widget you register under a built-in key such as `RadioWidget` or `AltDateWidget` also takes that key's declaration; see [A widget registered under a built-in key takes that key's presentation declaration](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/widget-under-built-in-key-takes-its-declaration.md).

#### Verify

- Each field shows one label and one description, whichever of the template or your widget draws them.
- Under a required `anyOf`/`oneOf` field, your widget's label shows a `*` only where it draws the field's label.
- Every id in an `AltDateWidget` part's `aria-describedby` exists in the page.

### The Widget type is a SlotComponent and has no MergedWidget member

- packages: `@rjsf/utils`
- uses: `typescript`, `custom-widgets`
- schema: `any`
- affects: `code`
- codemod: `flag`
- related: [widget-default-props-options-not-merged](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/widget-default-props-options-not-merged.md), [templates-read-from-props-are-slot-components](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/templates-read-from-props-are-slot-components.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/widget-type-is-a-slot-component.md

The `Widget` type is now `SlotComponent<WidgetProps>` and no longer has the `MergedWidget` property. Drop references to `Widget['MergedWidget']` and annotate a value typed `Widget` as `Widget` instead of a React `ComponentType`.

#### Detect

- Your TypeScript code reads `Widget['MergedWidget']`; the type checker reports that `MergedWidget` doesn't exist on the type.
- Your code assigns a value typed `Widget` to a React `ComponentType` or `FunctionComponent` annotation, and the type checker reports it.

#### Change

The `Widget<T, S, F>` type in `@rjsf/utils` is now `SlotComponent<WidgetProps<T, S, F>>`, the slot type `Field` and every `TemplatesType` entry share: any function or class component taking those props, including one annotated as a React `ComponentType` or `FunctionComponent`.

It no longer carries the optional `MergedWidget` property, which `getWidget()` used to stamp onto a widget component to cache the wrapper it created for merging `defaultProps.options`. That caching is gone along with the merging (see [A widget component's defaultProps.options no longer reach its options](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/widget-default-props-options-not-merged.md)). Remove any reference to `Widget['MergedWidget']`.

A `SlotComponent` doesn't satisfy a `ComponentType` annotation, so annotate such a value as `Widget`:

```diff
-const MyWidget: ComponentType<WidgetProps> = registry.widgets.TextWidget;
+const MyWidget: Widget = registry.widgets.TextWidget;
```

#### Verify

- Your code compiles without `MergedWidget` references.
- Passing your own `ComponentType` into `widgets` is unaffected.

### A widget registered under a built-in key such as RadioWidget or RatingWidget takes that key's presentation declaration

- packages: `@rjsf/core`, `@rjsf/antd`, `@rjsf/chakra-ui`, `@rjsf/fluentui-rc`, `@rjsf/mantine`, `@rjsf/mui`
- uses: `custom-widgets`
- schema: `any`
- affects: `code`, `experience`, `appearance`
- codemod: `flag`
- related: [label-and-title-ids-move-to-spans](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/label-and-title-ids-move-to-spans.md), [widget-reads-the-presentation-plan](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/widget-reads-the-presentation-plan.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/widget-under-built-in-key-takes-its-declaration.md

A widget of yours registered as `RadioWidget`, `CheckboxesWidget`, `RatingWidget`, an alt-date key or antd's `RangeWidget` now takes that key's label declaration. Spread `getControlAttributes()`, or declare `labelledBy` or `label` under the key.

#### Detect

- `RadioWidget`, `CheckboxesWidget`, `RatingWidget`, `AltDateWidget` or `AltDateTimeWidget` as a key of the `widgets` you pass to `<Form>` or `withTheme`.
- `RangeWidget` as a key of the `widgets` you pass under `@rjsf/antd`, or a wrapper of antd's `Slider` registered under a key of your own or passed to `ui:widget` as a component.
- On the rendered page, that widget's control has no accessible name, or its field shows two labels or two descriptions.

#### Change

`@rjsf/core` declares how the template labels each built-in widget, and a widget of your own registered under the same key takes that declaration with the key. Change the declaration under the key in the [`presentation`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/form-props#presentation) prop to match what your widget does.

`RadioWidget`, `CheckboxesWidget`, `RatingWidget`, `AltDateWidget` and `AltDateTimeWidget` are declared so that the template draws their label with no `for` (see [Title and label ids move to a span](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/label-and-title-ids-move-to-spans.md)). A widget of your own under one of those keys is named only through the `aria-labelledby` it spreads from [`getControlAttributes()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#getcontrolattributes) or [`getGroupAttributes()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#getgroupattributes).

- One that renders a single control under its `id` and spreads neither is declared `labelledBy: 'for'` under its key, to keep the label's `for`:

  ```tsx skip-check
  <Form widgets={{ CheckboxesWidget: MyCheckboxes }} presentation={{ widgets: { CheckboxesWidget: { labelledBy: 'for' } } }} />
  ```

- One that draws its own label, such as a date picker registered as `AltDateWidget`, is declared `label: 'self'` under its key, so the template draws no second label:

  ```tsx skip-check
  <Form widgets={{ AltDateWidget: MyDatePicker }} presentation={{ widgets: { AltDateWidget: { label: 'self' } } }} />
  ```

Some themes add declarations of their own:

- `@rjsf/antd` declares its `RangeWidget` `labelledBy: 'aria-labelledby'`, since a `for` reaches only the slider's root and not its handle, so a widget of your own registered as `RangeWidget` under antd takes that declaration too. A wrapper of antd's slider registered under a key of your own, or the slider itself registered under one while `RangeWidget` holds another widget, takes no declaration, so declare that key `labelledBy: 'aria-labelledby'` for its handle to be named. One passed to `ui:widget` as a component has no key to declare, so register it under one.

  ```tsx skip-check
  <Form widgets={{ MySlider }} presentation={{ widgets: { MySlider: { labelledBy: 'aria-labelledby' } } }} />
  ```

- `@rjsf/mantine` declares `@rjsf/core`'s `RatingWidget` `label: 'template'` and `description: 'template'`, since it draws neither. A widget of your own registered as `RatingWidget` that draws its own label is declared `label: 'self'` under that key, and one that draws its own description `description: 'self'`.
- `@rjsf/chakra-ui`, `@rjsf/fluentui-rc` and `@rjsf/mui` declare `RatingWidget`, `AltDateWidget` and `AltDateTimeWidget` `label: 'template'`, since none of them draws a label. A widget of your own registered under one of those keys that draws its own label, such as a MUI `Rating` registered as `RatingWidget` or a date picker registered as `AltDateWidget`, is declared `label: 'self'` under its key.

  ```tsx skip-check
  <Form widgets={{ RatingWidget: MyRating }} presentation={{ widgets: { RatingWidget: { label: 'self', description: 'self' } } }} />
  ```

Without the declaration such a widget shows its label or description twice. Where it draws its label only while `widgetDrawsLabel()` is true and spreads no `aria-labelledby` from `getControlAttributes()` or `getGroupAttributes()`, its control is left with no name.

#### Verify

- Your widget's control has one accessible name, from the field's label, such as `getByRole('slider', { name: 'Volume' })` finding antd's slider handle.
- The field shows one label and one description.

### A widget's value and the value its handlers take are unknown

- packages: `@rjsf/utils`
- uses: `typescript`, `custom-widgets`, `custom-fields`
- schema: `any`
- affects: `code`
- related: [alt-date-widgets-read-only-string-dates](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/alt-date-widgets-read-only-string-dates.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/widget-value-is-unknown.md

A widget's `value`, the values `onChange`, `onBlur` and `onFocus` take, and the file and alt-date hook values were `any` or loose unions and are now `unknown`. Narrow the value before use, or pass it through `toInputValue()`.

#### Detect

- In your code: a custom widget or `BaseInputTemplate` that uses `value` from `WidgetProps` or `BaseInputTemplateProps` as a string, number or array.
- In your code: a component that uses the `value` from `useFileWidgetProps()`, or passes typed values to its `onChange`.
- In your code: a component that uses `DateElementProps.value`, or calls `select` or `handleChange` from `useAltDateWidgetProps()` with a typed value.
- In your code: an `onBlur` or `onFocus` handler passed to a widget or field whose value parameter has a type other than `unknown`.
- The type checker reports `'value' is of type 'unknown'.` (TS18046), or that a handler's type is not assignable to the prop.

#### Change

`WidgetProps.value` and `BaseInputTemplateProps.value` were `any` and are now `unknown`. A `ui:widget` can point any widget at data of any type, and some fields hand their widgets a value that isn't the field's data, such as the option index `MultiSchemaField` gives its selector. Narrow the value before use. [`toInputValue()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#toinputvalue) turns it into what an input's `value` prop takes:

```diff
-const MyWidget = ({ value, onChange }: WidgetProps) => <input value={value ?? ''} onChange={(e) => onChange(e.target.value)} />;
+const MyWidget = ({ value, onChange }: WidgetProps) => (
+  <input value={toInputValue(value)} onChange={(e) => onChange(e.target.value)} />
+);
```

The value `WidgetProps.onChange` and `FieldProps.onChange` take was `any` or `T | undefined` and is now `unknown`, as is the one `onBlur` and `onFocus` take on both. Whatever a widget passes to `onChange` is `unknown` to it, since the field it reports to decides what the value means. A field's `onChange` takes an `unknown` value too, since a change reported from inside the field carries the value at the deeper `FieldPath` it names. A handler you pass as the `onChange` of a widget or a field can still declare the type it expects. One you pass as `onBlur` or `onFocus` has to take an `unknown` value.

The `value` of `useFileWidgetProps()` was `string | string[] | undefined | null`, and the value its `onChange` takes was `string | null | (string | null)[]`. Both are now `unknown`.

`DateElementProps.value` was `any` and is now `number | undefined`. The value `select` and `handleChange` take in `useAltDateWidgetProps()` was `string` and is now `unknown`.

#### Verify

- The type checker accepts your widgets, fields and templates, with every use of `value` narrowed first.
- Your `onBlur` and `onFocus` handlers take an `unknown` value.
- Nothing changes at runtime for these types. The alt-date widgets read only strings, see [The alt-date and alt-datetime widgets show a number or Date value as empty](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/alt-date-widgets-read-only-string-dates.md).

### withTheme() returns a function component, which useState calls as an initializer

- packages: `@rjsf/core`
- uses: `custom-theme`
- schema: `any`
- affects: `code`
- codemod: `form-props`
- related: [with-theme-returns-a-themed-form](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/with-theme-returns-a-themed-form.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/with-theme-returns-a-function-component.md

`withTheme()` now returns a plain function component instead of a `forwardRef` object, so `useState(withTheme(theme))` calls it as an initializer and throws. Wrap it in a lazy initializer, `useState(() => withTheme(theme))`.

#### Detect

- Your code passes the result of `withTheme()` straight to `useState()` or a state setter, such as `useState(withTheme(theme))` or `setFormComponent(withTheme(theme))`.
- The page throws when that `useState()` or setter call runs.

#### Change

`withTheme()` now returns a plain function component instead of a `forwardRef`-wrapped one, now that React 19 supports passing `ref` as a regular prop to function components. React treats a bare function passed to `useState()` or a setter as a lazy initializer or updater and calls it immediately with no arguments, which throws. A `forwardRef` object isn't a function, so this pattern happened to work before.

Wrap it in a lazy initializer:

```diff codemod
 import { withTheme } from '@rjsf/core';

-const [ThemedForm, setThemedForm] = useState(withTheme(theme));
+const [ThemedForm, setThemedForm] = useState(() => withTheme(theme));
-setThemedForm(withTheme(otherTheme));
+setThemedForm(() => withTheme(otherTheme));
```

Its return type changed too; see [withTheme() returns a ThemedForm](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/with-theme-returns-a-themed-form.md).

#### Verify

- The themed form renders and switching themes doesn't throw.

### withTheme() returns a ThemedForm

- packages: `@rjsf/core`
- uses: `custom-theme`, `typescript`
- schema: `any`
- affects: `code`
- codemod: `flag`
- related: [with-theme-returns-a-function-component](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/with-theme-returns-a-function-component.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/with-theme-returns-a-themed-form.md

`withTheme()` now returns `ThemedForm<T, S, F>`, a generic function component, where it returned `ComponentType<FormProps<T, S, F>>`. Drop a `ComponentType` annotation of its result and stop setting statics such as `displayName` on it.

#### Detect

- Your code annotates what `withTheme()` returns as `ComponentType<FormProps<…>>`.
- The type checker reports `TS2339: Property 'displayName' does not exist on type 'ThemedForm<unknown, JSONSchema7, object>'` where your code sets or reads a static such as `displayName` on the result of `withTheme()`.

#### Change

`withTheme()` returns the new `ThemedForm<T, S, F>`, a function component that is generic over the form data like `Form`. A theme's default `Form` export infers `T` from `formData` or takes it as `<Form<MyData> />`. The `Theme`, `Templates` and `Widgets` exports keep each component's own generic type, so `withTheme<MyData>(Theme)` and `{ ...Templates, FieldTemplate: MyFieldTemplate }` typecheck for any `T`. `generateForm<T, S, F>()` and `generateTheme<T, S, F>()` still exist for pinning the types up front. For the runtime side, see [withTheme() returns a function component](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/with-theme-returns-a-function-component.md).

An existing `ComponentType<FormProps<…>>` annotation of the return value still compiles, but it fixes `T` again. Drop it to keep the per-use inference:

```diff
-const ThemedForm: ComponentType<FormProps<MyData>> = withTheme(Theme);
+const ThemedForm = withTheme(Theme);
```

Since `ThemedForm` is a plain generic function type, setting or reading component statics such as `displayName` on the return value no longer type-checks. Remove those uses.

#### Verify

- Each use of the themed form infers its form data type from `formData` or its type argument.
- The type checker reports no errors on statics of the themed form.

## Form data

Check the defaults, the anyOf/oneOf option picked, and the data and errors your form now submits and validates.

### A null option stores null

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `form`, `utils-api`
- schema: `any-of-one-of`, `type-lists`, `defaults`
- affects: `data`
- related: [switch-from-null-option-restores-default](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/switch-from-null-option-restores-default.md), [get-default-form-state-fills-null-fields](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/get-default-form-state-fills-null-fields.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/a-null-option-stores-null.md

Picking an `anyOf`/`oneOf` option of `type: 'null'` or `enum: [null]` set the property to `undefined`, and now sets it to `null`; a required one also starts at `null`. Remove the `null` as you submit to send no value.

#### Detect

- In your schema: a property whose `oneOf` or `anyOf` offers an option of `type: 'null'` or `enum: [null]`, the usual way to write a nullable field, or of `const: null` or `type: ['null']` beside an own `type` that leaves `null` out.
- In your code: what reads the submitted data, such as `onSubmit` or `onChange`, and expects no value for such a property.
- In your schema: a `dependencies`, `dependentRequired` or `dependentSchemas` entry for such a property.

```json
{
  "type": "object",
  "required": ["nickname"],
  "properties": {
    "nickname": {
      "oneOf": [
        { "title": "Text", "type": "string" },
        { "title": "None", "type": "null" }
      ]
    }
  }
}
```

#### Change

Picking the option set the property to `undefined`, so a required one couldn't be submitted. It now sets it to `null`, as an option written as `const: null` or `type: ['null']` and an array item did ([#5944](https://github.com/rjsf-team/react-jsonschema-form/issues/5944)). A property whose own `type` leaves `null` out, such as `"type": "object"` beside the options, and has no `nullable: true`, gets `undefined` however the option is written, where one written as `const: null` or `type: ['null']` stored a `null` that failed validation.

A required property with no data that opens on such an option held nothing and failed validation until the user switched options and back. `getDefaultFormState()` and the form's starting data now hold `null` for it, unless that would add an optional object to the data. An optional property still starts absent.

Code that reads the data gets `null` where it got no value, and a `dependencies`, `dependentRequired` or `dependentSchemas` entry for the property now applies once the option is picked, as it does for any value. To send no value instead, remove it as you submit:

```diff
-onSubmit={({ formData }) => save(formData)}
+onSubmit={({ formData: { nickname, ...rest } }) => save(nickname === null ? rest : { ...rest, nickname })}
```

#### Verify

- Picking the `null` option submits `null`, and a required property with it passes validation.
- A required property that opens on the `null` option starts at `null`.
- The dependencies of the property apply once the option is picked.

### Under constAsDefaults always, a const from allOf takes precedence over the data

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `form-props`
- schema: `defaults`, `enums`
- affects: `data`
- codemod: `flag`
- related: [all-of-one-value-options-keep-the-data](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/all-of-one-value-options-keep-the-data.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/all-of-const-takes-precedence-under-const-as-defaults-always.md

Under `constAsDefaults: 'always'`, an object `const` or `anyOf`/`oneOf` constants in an `allOf` now replace the data, as the field's own do. Name every key to keep in the `const`, or add the value to the options.

#### Detect

- In your code, a `Form` whose `defaultFormStateBehavior` sets `constAsDefaults: 'always'`, or a `getDefaultFormState()` call with that setting.
- In your schema, an object field whose `allOf`, or an `if`/`then` left unmerged under `emptyObjectFields: 'skipEmptyDefaults'`, holds an object `const`.
- In your schema, a key only an object's `allOf` declares, whose `anyOf`/`oneOf` are constants.

#### Change

`getDefaultFormState()` now reads these from the field's merged schema, so they apply as the field's own `const` or options do:

- An object `const` from the `allOf` takes precedence over the data, and the data keeps only the keys the `const` names. With `{ type: 'object', properties: { w: { type: 'object', allOf: [{ const: { a: 1 } }] } } }` and `{ w: { a: 2, b: 'x' } }`, the result used to be `{ w: { a: 2, b: 'x' } }` and is now `{ w: { a: 2 } }`. Name every key the data should keep in the `const`.
- A value of a key only the `allOf` declares, which none of its `anyOf`/`oneOf` constants offer, takes the first option's `const`. With `{ type: 'object', properties: { o: { type: 'object', allOf: [{ properties: { k: { anyOf: [{ const: 'a' }, { const: 'b' }] } } }] } } }` and `{ o: { k: 'z' } }`, the result used to be `{ o: { k: 'z' } }` and is now `{ o: { k: 'a' } }`. Add the value to the key's options to keep it ([#5769](https://github.com/rjsf-team/react-jsonschema-form/issues/5769)).

#### Verify

- Form data under such a field holds only the keys and values the `allOf`'s `const` and options allow.

### The allOf defaults behavior and customMergeAllOf apply to each field as the schema declares it

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `form-props`
- schema: `defaults`, `refs`, `any-of-one-of`
- affects: `data`
- related: [defaults-fill-more-then-dependency-and-ref-option-shapes](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/defaults-fill-more-then-dependency-and-ref-option-shapes.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/all-of-defaults-behavior-reaches-more-shapes.md

The `allOf` defaults behavior now reaches an extra key's `$ref`, a nested `dependencies` and a chosen option, and a `customMergeAllOf` no longer changes which defaults a field gets. Set `allOf: 'populateDefaults'` where you relied on the old fill.

#### Detect

- In your `Form` props: `defaultFormStateBehavior={{ allOf: … }}`, or none (the default is `allOf: 'skipDefaults'`), or `customMergeAllOf=`.
- In your schema: `additionalProperties: { $ref: A }` or a `patternProperties` entry, where `A` is `{ allOf: [ … ] }` with defaults inside.
- In your schema: below the root, an `allOf` holding a `dependencies` entry, or an entry with a default and a later entry with an `anyOf`/`oneOf` that declares the same key.
- In your `Form` props: a `customMergeAllOf` that also flattens nested `allOf`s, such as `createDeepAllOfMerge` from `@x0k/json-schema-merge`, or one that rewrites `anyOf`/`oneOf` options.
- In your form data: those fields start with different values.

#### Change

Each field's defaults are computed from the field as the schema declares it. These defaults change:

- An `allOf` behind the `$ref` of an extra key of the data follows the `allOf` defaults behavior, as one behind a property's `$ref` does. With `A = { allOf: [{ type: 'object', properties: { a: { type: 'string', default: 'a' } } }] }`, `{ type: 'object', additionalProperties: { $ref: A } }` and the data `{ k: {} }`, under the default `allOf: 'skipDefaults'`: before `{ k: { a: 'a' } }`, and `a` showed in the form, after `{ k: {} }`. A key a `patternProperties` pattern matches changes the same way. Before, only an `additionalProperties` of the root schema was filled: under a property, `p: { type: 'object', additionalProperties: { $ref: A } }` with `{ p: { k: {} } }` gave `{ p: { k: {} } }` before and after. The keywords beside a `$ref` are no such `allOf`: under 2019-09 and 2020-12, with `M = { $ref: O, properties: { b: { default: 'b' } } }` used as `additionalProperties: { $ref: M }`, the defaults are `{ k: { b: 'b', a: 'a' } }` before and after.
- Under `allOf: 'populateDefaults'`, a `dependencies` entry inside an `allOf` is filled when a default qualifies it, as one beside `properties` is. With `p: { allOf: [{ dependencies: { a: { properties: { c: { type: 'string', default: 'c' } } } } }, { type: 'object', properties: { a: { type: 'string', default: 'x' } } }] }` and no data: before `{ p: { a: 'x' } }`, after `{ p: { a: 'x', c: 'c' } }`, and the form's `c` input shows `c`. The same `allOf` at the root already gave `c`.
- Under `allOf: 'populateDefaults'`, the option an `allOf` entry chooses gives its defaults over an earlier entry's, nested as at the root. With `o: { type: 'object', allOf: [{ properties: { c: { type: 'string', default: 'm0' } } }, { oneOf: [{ properties: { c: { type: 'string', default: 'opt' } } }, { properties: { z: { type: 'number' } } }] }] }`: before `{ o: { c: 'm0' } }`, after `{ o: { c: 'opt' } }`. The same object at the root already gave `{ c: 'opt' }`, and the form renders `c` from the chosen option. A field's schemas are merged in a fixed order (its own, its `$ref`, its `allOf`, the `then`/`else`, `dependencies`, patterns, then the option), and a later one's `default` wins, as a matching `then`'s already does. Where the option declares no default for the key, the earlier entry's still applies. In such shapes the option's keys can also come first in the defaults object; the values are the same.
- Under `allOf: 'skipDefaults'`, a deep `customMergeAllOf` no longer fills a property's `allOf` defaults. A merger that also flattens the `allOf` of the properties inside the `allOf` it merges no longer exempts those properties from `skipDefaults`. With `animalInfo: { properties: { animal: { default: 'Cat' } }, allOf: [{ if: { properties: { animal: { const: 'Cat' } } }, then: { properties: { food: { default: 'meat' } } } }] }` and an `allOf` beside it at the root: before `{ animalInfo: { animal: 'Cat', food: 'meat' } }`, after `{ animalInfo: { animal: 'Cat' } }`, as without that merger.
- `getDefaultFormState()` scores a field's options as the schema declares them, so a parent's `customMergeAllOf` no longer reaches the option its children choose for their defaults.

To keep the `allOf` defaults of an extra key or of a property's `allOf`, set `allOf: 'populateDefaults'`, which gives `{ k: { a: 'a' } }` in the first example and fills `food` in the `animalInfo` one:

```diff
-<Form schema={schema} validator={validator} customMergeAllOf={merge} />
+<Form
+  schema={schema}
+  validator={validator}
+  customMergeAllOf={merge}
+  defaultFormStateBehavior={{ allOf: 'populateDefaults' }}
+/>
```

To keep an earlier `allOf` entry's default over a chosen option's, drop the `default` from the option. If a merger's rewrite of the options made the right option win, write the options in the schema the way the merger produced them.

#### Verify

- Under `skipDefaults` an extra key's and a property's `allOf` defaults are absent, with or without the merger; under `populateDefaults` they are present.
- Under `populateDefaults`, an option an `allOf` entry chooses gives its `default` over an earlier entry's, as in the `o` example.

### A property whose allOf narrows its options to one value keeps the value its data gives

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `form`, `form-props`
- schema: `defaults`, `enums`
- affects: `data`
- related: [all-of-defaults-behavior-reaches-more-shapes](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/all-of-defaults-behavior-reaches-more-shapes.md), [all-of-const-takes-precedence-under-const-as-defaults-always](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/all-of-const-takes-precedence-under-const-as-defaults-always.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/all-of-one-value-options-keep-the-data.md

A property whose `allOf` narrows its options to one value now keeps its data under `allOf: 'skipDefaults'`, and takes its default for a value its own options lack under the other settings. Declare a `const` to force the value.

#### Detect

- In your schema, a field whose `allOf` holds a single-value `enum`, or `anyOf`/`oneOf` constants narrowed to one, such as `w: { allOf: [{ enum: ['a'] }], default: 'a' }`.
- In your form data, a value for that field other than the one value.

#### Change

`getDefaultFormState()` now reads the options from the field's merged schema.

Under the default `allOf: 'skipDefaults'`, such a property keeps the value its data gives it, as a property declaring that one value and `allOf: 'populateDefaults'` already did. With `{ type: 'object', properties: { w: { allOf: [{ enum: ['a'] }], default: 'a' } } }` and `{ w: 'b' }`, the result used to be `{ w: 'a' }` and is now `{ w: 'b' }`. A value the property's own options leave out still takes the default: with `w: { enum: ['a', 'b'], allOf: [{ enum: ['a'] }], default: 'a' }`, `{ w: 'c' }` gives `{ w: 'a' }`.

Under `allOf: 'populateDefaults'`, and for a root schema under either setting, a value the field's own `enum` or options leave out now takes the field's default where its `allOf` narrows them to one value. With the second schema above, `{ w: 'c' }` under `populateDefaults` used to give `{ w: 'c' }` and now gives `{ w: 'a' }`, and the schema of `w` as the root with `'c'` used to give `'c'` and now gives `'a'`. A value the field's own options take, such as `'b'`, is kept.

To have the one value replace the data, declare it as a `const` and set `constAsDefaults: 'always'`:

```diff
-w: { allOf: [{ enum: ['a'] }], default: 'a' }
+w: { const: 'a', default: 'a' }
```

To keep a value the default now replaces, add it to the field's own options ([#5769](https://github.com/rjsf-team/react-jsonschema-form/issues/5769)).

#### Verify

- A form loaded with a value its narrowed `allOf` doesn't allow shows the value you expect: the data's under `skipDefaults`, the default's where the field's own options leave it out.
- With a `const` and `constAsDefaults: 'always'`, the field shows the one value.

### An allOf entry's unevaluatedProperties false closes the keys the entry doesn't declare

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `form`, `utils-api`
- schema: `additional-properties`, `defaults`
- affects: `data`, `appearance`
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/all-of-unevaluated-properties-closes-other-keys.md

An `allOf` entry's `unevaluatedProperties: false` was ignored, so the form rendered properties the validator rejects; it now reads as the `additionalProperties` it equals, leaving them out. Move the keyword to the schema holding the `allOf` to keep them.

#### Detect

- In your schema: an `allOf` entry that holds `unevaluatedProperties: false` or a schema, beside no `additionalProperties` of its own. A `then` or `else` the data takes, a `dependencies` schema the data applies, and a parent's `allOf` entry, `then` or `else` declaring the property that holds `unevaluatedProperties: false`, are read the same way.
- On the rendered page: properties the other entries or the schema itself declare no longer render.
- In your tests or stored values: the form data such a form starts with, or a `retrieveSchema()` or `getDefaultFormState()` result for it.

#### Change

An entry's `unevaluatedProperties` sees only the keys that entry declares, so a validator rejects every other key, but the form still rendered the properties the other entries and the schema itself declare ([#5958](https://github.com/rjsf-team/react-jsonschema-form/issues/5958)). The form and `retrieveSchema()` now read such an entry as the `additionalProperties` it equals. With the schema in the diff below, the form rendered `own` and `a` and now renders only `a`, and `retrieveSchema()` returns `additionalProperties: false` in place of `unevaluatedProperties: false`.

- Where the keyword holds a schema, a property of another entry that the schema can't be met by is left out the same way.
- An entry holding `unevaluatedProperties: false` beside an `anyOf`, `oneOf`, `if` or schema `dependencies` of its own keeps the keyword. The properties, the `patternProperties` and the `additionalProperties` of the schema and the other entries that none of those declare are left out the same way.
- Each `anyOf`/`oneOf` option the form builds by merging the field's own list with an entry's, or with a `then`'s or `else`'s, is read the same way. A key that an entry beside it, or that `then` or `else`, rejects is left out of the option, along with an `additionalProperties: true` the option holds.
- Where the keyword is `false`, every option of the field is read the same way, merged or not. So are the field's own properties beside a `then`, `else`, `dependencies` schema or parent's declaration of the property holding it.
- A property the `if` of a taken `then` or `else` reads, and the key of a `dependencies` schema the data applies, stay where any such branch or schema closes them, so the user can change the data that took it. That holds for a parent's `then` or `else` closing a property too, for the keys its `if` reads under that property, and where two closing branches each read a key the other rejects. Where only `additionalProperties` takes such a key, it stays, and so do every extra key and the add button. A pattern taking such a key stays too. An `allOf` entry, which applies whatever the data, still leaves them out.
- An option of a `dependencies` schema's `anyOf`, or of a `oneOf` none of whose options declares the dependency's key, closes the object only where every option of that list closes it too, and leaves in place the keys the other options declare, since the data can switch to them. A `then`, `else`, other dependency or `allOf` entry that closes the object still leaves those keys out.
- A property left out, or merged to `false`, no longer takes its `default`, so the starting data changes with it. With `"default": "x"` on `own` below, the form started with `{ "own": "x" }` and now starts with `{}`, and so does what `getDefaultFormState()` returns.

Update the tests and stored values that expect the earlier starting data. To keep the other properties, move the keyword to the schema holding the `allOf`, where it sees every entry's keys:

```diff
 {
   "type": "object",
   "properties": { "own": { "type": "string" } },
-  "allOf": [{ "properties": { "a": { "type": "string" } }, "unevaluatedProperties": false }]
+  "unevaluatedProperties": false,
+  "allOf": [{ "properties": { "a": { "type": "string" } } }]
 }
```

#### Verify

- The form renders the properties the validator accepts, and none it rejects.
- The starting data holds no `default` of a property the entry closes.

### The alt-date and alt-datetime widgets show a number or Date value as empty

- packages: `@rjsf/core`
- uses: `ui-schema`
- schema: `dates`
- affects: `data`
- related: [widget-value-is-unknown](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/widget-value-is-unknown.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/alt-date-widgets-read-only-string-dates.md

`useAltDateWidgetProps()` reads only a string now, so the alt-date and alt-datetime widgets of every theme show a number or `Date` as empty. Store the date as the string the widget writes, such as `date.toISOString()` or `YYYY-MM-DD`.

#### Detect

- In your uiSchema: a field with `ui:widget` set to `alt-date` or `alt-datetime`.
- In your form data: that field holds a number or a `Date` object.
- On the rendered page: that widget's selects show nothing selected.

#### Change

`useAltDateWidgetProps()` reads only a string, so the alt-date and alt-datetime widgets of every theme show a number or `Date` as empty. They write strings, so a field holding either couldn't keep it. Pass the date as the string the widget writes: a date-time such as `date.toISOString()` for `alt-datetime`, or a `YYYY-MM-DD` date for `alt-date`.

```diff
-const formData = { start: new Date(2024, 0, 31) };
+const formData = { start: new Date(2024, 0, 31).toISOString() };
```

#### Verify

- The widget shows the stored date in its year, month and day selects.
- The value your form submits is the same string type you passed in.

### AltDateWidget uses the default years for a yearsRange reaching before 100

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `ui-schema`
- schema: `dates`
- affects: `data`, `experience`
- codemod: `ui-schema`
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/alt-date-years-range-before-100-uses-default-years.md

An `AltDateWidget` given a `yearsRange` reaching before 100 or after 9999 used to offer it as given, and now shows the default years from 1900. Start the range at 100 or later.

#### Detect

- Your uiSchema gives an `AltDateWidget` or `AltDateTimeWidget` a `yearsRange` whose years reach before 100 or after 9999, such as `[50, 2030]`. A relative range counts, once it is counted back from the current year.
- On the rendered page, the year select offers 1900 to two years from now, or a stored year such as 1500 shows as blank.

#### Change

`useAltDateWidgetProps()`, and so the `AltDateWidget` of `@rjsf/core` (which most themes fall back to), `@rjsf/antd`, `@rjsf/chakra-ui` and `@rjsf/mantine`, show the default years, 1900 to two years from now, for such a range. They used to offer it as given, but wrote a year before 100 as 19xx, since `Date.UTC()` reads 0-99 that way. A range such as `[50, 2030]` now loses all its own years. Start the range at 100 or later to keep them:

```diff
- 'ui:options': { yearsRange: [50, 2030] },
+ 'ui:options': { yearsRange: [100, 2030] },
```

#### Verify

- The year select offers the range you set.
- A stored year inside your range shows selected.

#### If you can't preserve it

Years before 100 can't be offered. A stored year before 100 shows as blank.

### A default an ancestor declares picks the anyOf or oneOf option

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `form`, `utils-api`
- schema: `any-of-one-of`, `defaults`
- affects: `data`
- related: [switch-from-null-option-restores-default](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/switch-from-null-option-restores-default.md), [constant-options-start-from-an-ancestor-default-constant](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/constant-options-start-from-an-ancestor-default-constant.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ancestor-default-picks-the-option.md

A field with `anyOf`/`oneOf` options whose value only an enclosing object's `default` gives started from the option matching no data, usually the first; it now starts from the option the value matches. Change the `default`, or give the field one.

#### Detect

- In your schema: a field with `anyOf` or `oneOf` options and no `default` of its own, inside an object whose `default` gives it a value that the field's `type` can hold, its own `type` or one an `allOf` or an `if` gives it.
- In your schema: an object field with `anyOf` or `oneOf` options and a `const` of its own.
- In your form data: no value for that field.
- In your tests or stored values: the form data such a form starts with, or a `getDefaultFormState()` result for it.

#### Change

Under the default `nestedDefaultsPrecedence: 'descendantWins'`, such a field started from the option that matches no data, usually the first, and a value that option doesn't hold was dropped. It now starts from the option the value matches, as it does with the value as its own `default`, in the form data or in an array's `default` ([#5944](https://github.com/rjsf-team/react-jsonschema-form/issues/5944)). With this schema and no `formData`, the form started as `{ "pet": { "kind": "cat" } }` and now starts as `{ "pet": { "kind": "dog" } }`:

```json
{
  "type": "object",
  "default": { "pet": { "kind": "dog" } },
  "properties": {
    "pet": {
      "oneOf": [
        { "type": "object", "properties": { "kind": { "const": "cat" } } },
        { "type": "object", "properties": { "kind": { "const": "dog" } } }
      ]
    }
  }
}
```

The option's own defaults still win over the ancestor's, key by key, and an option's default for a key the ancestor leaves out is now filled in beside them.

An object field's own `const` picks the option the same way, over a `default` of the field's own. `{ "type": "object", "const": { "kind": "dog" }, "oneOf": [...] }` with the options above started as `{ "kind": "cat" }`, which the `const` rejects, and now starts as `{ "kind": "dog" }`.

Where a `ui:initialValue` takes the place of either, the option its value matches is the one picked.

Update the tests and stored values that expect the earlier starting data. To start from another option, change the `default`, or give the field one of its own:

```diff
-"default": { "pet": { "kind": "dog" } },
+"default": { "pet": { "kind": "cat" } },
```

#### Verify

- The form starts on the option the ancestor's `default`, the field's `const` or its `ui:initialValue` matches, with that value kept.
- Keys the option's own defaults give are filled in beside the ancestor's.

### Under ancestorWins an ancestor's default wins only where the property's type can hold it

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `form-props`
- schema: `defaults`
- affects: `data`
- codemod: `flag`
- related: [sanitize-keeps-or-drops-values-by-field-tree](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/sanitize-keeps-or-drops-values-by-field-tree.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ancestor-wins-default-applies-where-the-property-type-holds-it.md

Under `nestedDefaultsPrecedence: 'ancestorWins'`, a falsy ancestor default used to lose and one of the wrong type used to win; now an ancestor wins exactly where the property's type can hold its value. Check forms that use this setting.

#### Detect

- In your code, a `Form` whose `defaultFormStateBehavior` sets `nestedDefaultsPrecedence: 'ancestorWins'`, or a `getDefaultFormState()` call with that setting.
- In your schema, a parent `default` that sets a value for a property that has a `default` of its own.

#### Change

`getDefaultFormState()` now lets an ancestor's default win only where the property's types can hold it, falsy or not. An ancestor's `0`, `false`, `''`, or a `null` the property's type allows now wins over the property's own `default`, where the property's `default` used to win. An ancestor's value of a type the property can't hold gives way to the property's `default`:

```tsx
import { RJSFSchema } from '@rjsf/utils';

const schema: RJSFSchema = {
  type: 'object',
  default: { v: 5 },
  properties: { v: { type: 'string', default: 'x' } },
};
// v6: { v: 5 }
// v7: { v: 'x' }
```

If a form relied on the old result, change the ancestor's default to a value of the property's type, or remove the property's own `default` ([#5624](https://github.com/rjsf-team/react-jsonschema-form/issues/5624)).

#### Verify

- A falsy ancestor default shows in the field on first render.
- An ancestor default of the wrong type no longer reaches the field.

### The items of an array's default ignore an additionalItems beside items

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `form`
- schema: `arrays`, `defaults`
- affects: `data`
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/array-default-items-ignore-additional-items.md

An array whose `items` is one schema filled its `default`'s items with its `additionalItems` defaults too, and now fills them from `items` alone, as an added row is. State the value in the `default`'s item, or declare its default in `items`.

#### Detect

- In your schema, an array with a `default`, an `items` that is a single schema, and an `additionalItems` beside it whose properties have defaults.

#### Change

`additionalItems` describes only the items past a tuple's positions. The items of the `default` used to take its defaults anyway, and are now filled from `items` alone, as a row the user adds is. With this schema, the form started as `[{ "z": 9 }]` and held `[{ "z": 9, "q": 1 }]` once the array was in the data. It now starts as `[{ "q": 1 }]` and keeps it. Under `defaultFormStateBehavior.arrayMinItems.populate: 'never'` it started as `[{ "z": 9 }]` and now starts as `[{}]`, as it held once the array was in the data:

```json
{
  "type": "array",
  "default": [{}],
  "items": { "type": "object", "properties": { "q": { "type": "number", "default": 1 } } },
  "additionalItems": { "type": "object", "properties": { "z": { "type": "number", "default": 9 } } }
}
```

To keep the value, state it in the item of the `default`, or declare its default in `items`:

```diff
- "default": [{}],
+ "default": [{ "z": 9 }],
```

#### Verify

- The array starts with the item values you expect, and keeps them once it is in the data.

### A key a branch declares takes the object's additionalProperties

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `form-props`, `utils-api`
- schema: `defaults`, `additional-properties`
- affects: `data`, `experience`
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/branch-declared-key-takes-additional-properties.md

A key a `then`, `else`, `dependencies` or `dependentSchemas` schema, or `properties` beside a `$ref`, declared ignored the object's `additionalProperties`, and now takes its title, default, readOnly and nested fields. Declare these on the key itself.

#### Detect

- An object with an `additionalProperties` schema, and a `then`, `else`, `dependencies` or `dependentSchemas` schema of that object declaring a key under `properties`, with a schema of its own or as `true`, that the object doesn't declare itself.
- A `$ref` naming an object with an `additionalProperties` schema, with `properties` beside the `$ref` declaring a key the named object doesn't declare.
- A `then`, `else`, `dependencies` or `dependentSchemas` schema with an `additionalProperties` schema of its own, and keys the object declares that this schema doesn't.
- The `additionalProperties` schema holds a `default`, a `title`, `readOnly: true`, a `type`, or `properties` with defaults of their own.

#### Change

The validator checks such a key against both the schema declaring it and the object's `additionalProperties`. A `$ref` beside other keywords is read as the `allOf` of the two, so the named object's `additionalProperties` reads a key the `properties` beside it declare. The form now reads the key the same way, as it already did where an `allOf` entry declares the key or a `patternProperties` entry matches it. A key the branch names as `true` takes the `additionalProperties` schema whole, as `true` adds nothing to it. A key only an `anyOf`/`oneOf` option declares is still read by the option alone. The key's field takes the `additionalProperties` schema's `title`, `default` and `readOnly`, and the fields and defaults it declares. A declaration of the key by name, in the object's `properties`, an `allOf` entry or a branch, decides its `title` and `default` over a `patternProperties` entry matching it, and a pattern decides them over an `additionalProperties` schema. Where two declarations by name differ, a branch's wins over the object's. The field is read-only where any schema applying to the key says `readOnly: true`, unless a branch declaring the key says `readOnly: false`.

```ts
import type { RJSFSchema } from '@rjsf/utils';

const schema: RJSFSchema = {
  type: 'object',
  properties: { a: { type: 'string' } },
  additionalProperties: { type: 'object', properties: { q: { type: 'string', default: 'd' } } },
  if: { properties: { a: { const: 'x' } }, required: ['a'] },
  then: { properties: { e: { type: 'object', properties: { r: { type: 'string' } } } } },
};
// formData { a: 'x' }
// Before: renders e.r only and submits { a: 'x' }
// After: renders e.r and e.q, and submits { a: 'x', e: { q: 'd' } }
```

A `default` of the `additionalProperties` schema that the branch's schema for the key rejects, such as `default: ''` beside a key the branch declares with `format: 'email'`, now fills the key and fails validation on submit.

A branch's own `additionalProperties` schema applies the same way to each key the branch doesn't declare, the keys the object declares in its own `properties` included, as the validator applies it. Their own `title` and `default` still win, while the schema's `type`, `readOnly`, fields and defaults apply. A key the object declares as `true` takes the schema whole and renders by it, as one declared as `{}` does. Where its `type` differs from the key's, no value meets both, and the field takes the branch's type and `default`:

```ts
import type { RJSFSchema } from '@rjsf/utils';

const schema: RJSFSchema = {
  type: 'object',
  properties: { a: { type: 'string' }, k: { type: 'number' } },
  if: { properties: { a: { const: 'x' } }, required: ['a'] },
  then: { additionalProperties: { type: 'string', default: 'dd' } },
};
// formData { a: 'x' }
// Before: k starts empty and the form submits { a: 'x' }
// After: k is filled with 'dd', and the submit fails validation
```

Giving the key its own `title` or `default` in the branch keeps only the label and the value it starts with, and a `readOnly: false` there keeps the field editable. The fields and defaults the `additionalProperties` schema declares below the key still apply. To bring back the old field, declare the key in the object's own `properties`, which the object's `additionalProperties` doesn't read, or move the nested defaults off the `additionalProperties` schema. For a branch's own `additionalProperties`, declare each key the object declares in the branch's `properties` too, or make the schema accept the key's values.

#### Verify

- The key's label, value and read-only state are what you expect, with the data the branch applies to.
- A submit of an untouched form passes validation, with no default filled that the key's own schema rejects.
- `getDefaultFormState()` and `omitExtraData()` results in your tests include the keys the `additionalProperties` schema declares below the key.

### A branch redeclaration keeps the field's own constraints

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `form`, `utils-api`
- schema: `defaults`, `any-of-one-of`
- affects: `data`, `appearance`
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/branch-redeclaration-keeps-own-constraints.md

A `dependencies`/`dependentSchemas` entry, `then`/`else` or chosen `anyOf`/`oneOf` option redeclaring a field or property replaced its own `allOf`, `not` and `dependentRequired`; now both apply. Update expectations relying on the branch alone.

#### Detect

- In your schema: a `dependencies` or `dependentSchemas` entry, a `then` or `else`, or a chosen `anyOf`/`oneOf` option redeclares a field or property that declares `allOf`, `not`, `dependentRequired` or `dependencies` itself.
- On the rendered page: properties of the field's or property's own `allOf` entries render beside those of the branch or chosen option, where only those of the branch or option rendered before.
- In your tests or stored values: the form data, validation errors, `retrieveSchema()` results or `getDefaultFormState()` results of such a schema.

#### Change

Before, the value of the branch or chosen option replaced the field's or property's own value for those keywords. Now both apply. The two `allOf` lists are kept beside each other, so the properties both declare render. Their defaults fill where `defaultFormStateBehavior` sets `allOf: 'populateDefaults'`, as other nested `allOf` defaults do. Both `not` schemas and both `dependentRequired` lists apply. Nested dependency declarations apply too: two `dependencies` lists combine, two schemas, `dependentSchemas` entries included, keep these constraints of both, and a key written as a list on one side and a schema on the other keeps both.

With this schema and the form data `{ "k": "1", "p": {} }`, the form rendered only `p.d`. It now renders `p.c` and `p.d`, and under `allOf: 'populateDefaults'` fills `p.c` with `1`:

```json
{
  "type": "object",
  "properties": {
    "k": { "type": "string" },
    "p": { "type": "object", "allOf": [{ "properties": { "c": { "type": "number", "default": 1 } } }] }
  },
  "dependencies": {
    "k": { "properties": { "p": { "allOf": [{ "properties": { "d": { "type": "number" } } }] } } }
  }
}
```

Update the snapshots, stored values and validation expectations that relied on the branch alone. To keep only the branch's schema, remove the overlapping entries from the field or property, or move the entries you want into the branch.

#### Verify

- The form renders the fields of every `allOf` entry that applies, and fills the defaults your `allOf` defaults behavior selects.
- Live validation and submission apply the `allOf`, `not` and `dependentRequired` constraints from both the field or property and the branch or chosen option, plus the nested dependency constraints described above.
- A multi-select whose items and branch each declare a `not` lists every option both accept.
- `retrieveSchema()` and `getDefaultFormState()` return the schemas and data your tests expect.

#### If you can't preserve it

There is no option that keeps the earlier rendering while leaving both schemas in place. Submitting already applied both constraints, because it validates the schema as written. Live validation checks the retrieved schema, so it applies both only from this release on.

### A cleared field takes the default of the field that replaces it

- packages: `@rjsf/core`
- uses: `form`
- schema: `defaults`, `any-of-one-of`, `enums`
- affects: `data`
- related: [refuse-or-rewrite-edits-in-transform-change](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/refuse-or-rewrite-edits-in-transform-change.md), [transform-change-keeps-cleared-keys](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/transform-change-keeps-cleared-keys.md), [set-field-value-fills-in-defaults](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/set-field-value-fills-in-defaults.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/cleared-field-takes-a-changed-fields-default.md

A field the user cleared now takes the new default when its schema changes, and a constant `anyOf`/`oneOf` with a `default` now stays cleared under `useDefaultIfFormDataUndefined`. Restore the old result from `transformChange` if you relied on it.

#### Detect

- In your schema, a field whose `type`, `const`, `enum` (or the constants of its `anyOf`/`oneOf`), `maxItems` or `default` changes through an `if`/`then`, an option switch or a new `schema` prop.
- In your schema, an `anyOf`/`oneOf` of constants with a `default`, used under `mergeDefaultsIntoFormData: 'useDefaultIfFormDataUndefined'`.
- On the rendered page, a field the user cleared that now fills in, or stays empty, after one of those changes.

#### Change

Two cases of a field the user cleared behave differently now, and neither can be turned off:

- When a field's `type`, `const`, `enum` (or the constants of its `anyOf`/`oneOf`), `maxItems` or `default` changes, a clear of it gives way to the new field's default under every `mergeDefaultsIntoFormData`. The field used to stay empty. A `disabled` or `readonly` form keeps and gives way to its clears the same way, and so does any other key holding `undefined`. Every value stays as it is, including a `null` item the user didn't clear.
- Under `mergeDefaultsIntoFormData: 'useDefaultIfFormDataUndefined'`, an `anyOf`/`oneOf` field of constants with a `default` stays cleared, as any other field does. Its default used to come back.

If your form relied on the old result, restore it from [`transformChange`](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/refuse-or-rewrite-edits-in-transform-change.md), which gets the data an edit settled on. Write `undefined` back for a field that has to stay empty, or the `default` for one that has to take it again:

```tsx skip-check
const transformChange = (next) => (next?.kind === 'other' ? { ...next, detail: undefined } : next);
```

A new `schema` prop runs no `transformChange`, so a field that has to stay empty through one needs its data set after the change, with `setFieldValue()`.

#### Verify

- After an `if`/`then` switch, an option switch or a new `schema` prop, cleared fields show the result your form expects.
- A `transformChange` that writes `undefined` back keeps the key, see [A transformChange that drops a cleared key loses the clear](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/transform-change-keeps-cleared-keys.md).

#### If you can't preserve it

Neither case has an option to turn it off. The only way back to the old result is to set the data yourself, from `transformChange` for edits or with `setFieldValue()` after a new `schema` prop.

### getClosestMatchingOption scores the extra keys an option's additionalProperties takes

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `form`, `utils-api`
- schema: `any-of-one-of`, `additional-properties`
- affects: `data`
- related: [get-closest-matching-option-always-returns-an-option](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/get-closest-matching-option-always-returns-an-option.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/closest-matching-option-scores-extra-keys.md

`getClosestMatchingOption()` scored keys an option takes only through `additionalProperties` or `patternProperties` as nothing, and now scores them as a field does, so defaults can come from another option. Update expected picks, or add a `discriminator`.

#### Detect

- In your schema, `anyOf` or `oneOf` options whose own `additionalProperties` (or `unevaluatedProperties`) is `true` or a schema, or that have a `patternProperties` of their own.
- Data for them holding keys the option's `properties` don't name, when no option matches the data, so the options are scored.
- In your code or tests, a call to `getClosestMatchingOption()` or `getDefaultFormState()` with such options.

#### Change

`getClosestMatchingOption()` now scores those keys as it scores the options a field shows. Before, it scored them as nothing, so `getDefaultFormState()`, and a `Form` filling its first render or a field from its `default`, could fill from a different option than the one the field shows. `reset()` or an edit elsewhere then added or dropped its defaults ([#5832](https://github.com/rjsf-team/react-jsonschema-form/issues/5832)).

```ts skip-check
const options: RJSFSchema[] = [{ required: ['p'], additionalProperties: {} }, { properties: { p: { type: 'null' } } }];
createSchemaUtils(context, rootSchema).getClosestMatchingOption({ m: 'b' }, options);
// Before: 1. After: 0, the option a field shows for { m: 'b' }

const schema: RJSFSchema = {
  type: 'object',
  properties: {
    v: {
      default: { t: 2 },
      oneOf: [{ additionalProperties: false }, { properties: { q: { default: 'b' } }, additionalProperties: true }],
    },
  },
};
schemaUtils.getDefaultFormState(schema);
// Before: { v: { t: 2 } }. After: { v: { q: 'b', t: 2 } }, the defaults of the option the field shows
```

If your code or tests expect the old pick or the old data, update them to the new values. To make the pick independent of the data's extra keys, give the options a `discriminator` whose `propertyName` each option pins with a `const`. A value of the discriminator decides the option before any option is scored.

#### Verify

- The form's first render, `reset()` and the field show the same option and its defaults.
- Whether the data matches an option is unchanged: a key an option takes only through `additionalProperties` is still not a key it declares.
- An option `retrieveSchema()` handed out scores the keys its own `additionalProperties` or `patternProperties` takes too, including one beside an object rendering its own field, which renders the extra keys of the option it shows.
- Under `additionalPropertiesWhenAbsent: 'allow'`, options you copy or build in code that name neither `additionalProperties` nor `unevaluatedProperties` score the data's extra keys as nothing. Pass the field offering them as `getClosestMatchingOption()`'s `offeredBy` to have them read as that field reads them; see [`getClosestMatchingOption()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#getclosestmatchingoptiont--unknown-s-extends-strictrjsfschema--rjsfschema-f-extends-formcontexttype--formcontexttype).

### getClosestMatchingOption scores an option's if and dependencies for the data

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `form`, `utils-api`
- schema: `any-of-one-of`, `defaults`
- affects: `data`
- related: [get-closest-matching-option-always-returns-an-option](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/get-closest-matching-option-always-returns-an-option.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/closest-matching-option-scores-option-conditions.md

`getClosestMatchingOption()` scored an option holding an `if` or `dependencies` without the branch that applies, and now scores it with that branch, so a form opens on the option `reset()` shows. Update expected picks and defaults.

#### Detect

- In your schema: an `anyOf` or `oneOf` option that holds an `if` or `dependencies`, itself or in an `allOf` entry ([#5990](https://github.com/rjsf-team/react-jsonschema-form/issues/5990)).
- In your code or tests: a call to `getClosestMatchingOption()` or `getDefaultFormState()` with such options, or a test that asserts the option a form opens on or the defaults it fills.
- On the rendered page, before: the form opened on another option than the one it shows after `reset()` for the same data.

#### Change

An option passed as written was scored without the branch that applies to the data, while the option selector scored it with that branch. It is now scored with the branch, so a form opens on the option it shows after `reset()`, and `getDefaultFormState()` fills that option's defaults.

With these options and the data `{ "kind": "a", "n": 1 }`, the form opened on B, whose own `properties` name both keys. Both options now describe both keys, so it opens on the first, A:

```json
[
  {
    "title": "A",
    "properties": { "kind": { "type": "string" } },
    "if": { "properties": { "kind": { "const": "a" } }, "required": ["kind"] },
    "then": { "properties": { "n": { "type": "number" } } }
  },
  { "title": "B", "properties": { "kind": { "type": "string" }, "n": { "type": "number" } } }
]
```

Update tests that expect the old pick or its defaults. To open on another option, list it first, or tell the options apart by a `const` property or a `discriminator`.

#### Verify

- The form's first render and `reset()` show the same option for the same data, with that option's defaults.

### A value outside a constant oneOf or anyOf takes the field's default

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `form`
- schema: `any-of-one-of`, `defaults`, `enums`
- affects: `data`
- related: [constant-options-start-from-an-ancestor-default-constant](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/constant-options-start-from-an-ancestor-default-constant.md), [constant-options-start-from-a-default-outside-them](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/constant-options-start-from-a-default-outside-them.md), [defaults-drop-object-data-a-non-object-schema-holds](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/defaults-drop-object-data-a-non-object-schema-holds.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/constant-options-replace-a-value-outside-them-with-the-default.md

A constant `oneOf`/`anyOf` used to keep a value none of its constants is, where an `enum` replaced it with the `default`; both now replace it. Add the value to the options to keep it.

#### Detect

- In your schema: a field whose `oneOf` or `anyOf` lists constants, with a `default` of its own or one an ancestor's `default` gives it.
- In your form data or stored values: a value for that field that none of the constants is.

#### Change

An `enum` field already replaced such a value with its `default`, while a constant `oneOf`/`anyOf` kept it, on the field itself or through an `allOf` ([#5895](https://github.com/rjsf-team/react-jsonschema-form/issues/5895)). Both now replace it. With this schema and `formData` of `"blue"`, `getDefaultFormState()` and the form's starting data were `"blue"` and are now `"red"`:

```json
{ "type": "string", "default": "red", "oneOf": [{ "const": "red" }, { "const": "green" }] }
```

The same goes for a property with no `default` of its own whose object's `default` gives it one. With `{ "type": "object", "default": { "c": "green" }, "properties": { "c": { "type": "string", "oneOf": [{ "const": "red" }, { "const": "green" }] } } }` and `formData` of `{ "c": "blue" }`, the result was `{ "c": "blue" }` and is now `{ "c": "green" }`.

A field with no `default` of its own or inherited keeps a value that is no object, as it does for an `enum`, unless it has a `ui:initialValue`, which replaces the value on the first pass. Object data a select over object constants doesn't offer is left out instead, for a constant `oneOf`/`anyOf` as for an `enum`, as [Defaults drop object data held by a field whose schema doesn't allow an object](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/defaults-drop-object-data-a-non-object-schema-holds.md) describes. A `null` value, and a value in an array's `items` or a tuple's entries, keep it too, as they do for an `enum`.

A `NaN` takes the `default` too, the constant it names rather than the first one, as for an `enum`. With `{ "type": "number", "default": 4, "oneOf": [{ "const": 3 }, { "const": 4 }] }` and `formData` of `NaN`, the result was `3` and is now `4`.

To keep such a value, add it to the options:

```diff
-"oneOf": [{ "const": "red" }, { "const": "green" }]
+"oneOf": [{ "const": "red" }, { "const": "green" }, { "const": "blue" }]
```

#### Verify

- A form seeded with a value outside the constants starts with the value you expect: the `default`, or the value itself where you added it to the options.

### A constant oneOf or anyOf starts from a default outside its constants

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `form`, `form-props`
- schema: `any-of-one-of`, `defaults`, `enums`
- affects: `data`
- related: [constant-options-replace-a-value-outside-them-with-the-default](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/constant-options-replace-a-value-outside-them-with-the-default.md), [constant-options-start-from-an-ancestor-default-constant](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/constant-options-start-from-an-ancestor-default-constant.md), [list-of-choices-with-no-default-starts-empty](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/list-of-choices-with-no-default-starts-empty.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/constant-options-start-from-a-default-outside-them.md

A constant `oneOf`/`anyOf` whose `default` names none of its constants started from the first constant; it now starts from the `default` as it is, as an `enum` does. Make the first constant the `default` to keep it.

#### Detect

- In your schema: a field whose `oneOf` or `anyOf` lists constants, with a `default` that names none of them, its own or one its object's `default` gives it (a `null` included).
- In your form data: no value for that field, or one the defaults replace: a `NaN`, or a `null` at the root or under `mergeDefaultsIntoFormData: 'useDefaultIfFormDataUndefined'`.

#### Change

Such a field started from the first constant, and now starts from the `default` as it is, as an `enum` does, and as a value outside the constants in the form data is replaced by it ([#5895](https://github.com/rjsf-team/react-jsonschema-form/issues/5895)). With this schema and no `formData`, `getDefaultFormState()` and the form's starting data were `"red"` and are now `"blue"`:

```json
{ "type": "string", "default": "blue", "oneOf": [{ "const": "red" }, { "const": "green" }] }
```

The same goes for a `default` of `null`, for a list an `allOf` brings in, and for a select over object constants. Under `constAsDefaults: 'always'` the first constant still wins, as it wins over a value in the form data. Under `allOf: 'skipDefaults'`, a field with an `allOf` whose one constant sits in an option of its own `anyOf`, such as `"anyOf": [{ "oneOf": [{ "const": 3 }] }]`, still starts from that constant.

A field whose `type` doesn't allow `null` takes an ancestor's `null` too, as an `enum` does, where it took its first constant. With this schema and no `formData`, the result was `{ "c": "red" }` and is now `{ "c": null }`, which fails validation as the `enum` field's does:

```json
{
  "type": "object",
  "default": { "c": null },
  "properties": { "c": { "type": "string", "oneOf": [{ "const": "red" }, { "const": "green" }] } }
}
```

To start from the first constant again, make it the `default`:

```diff
-{ "type": "string", "default": "blue", "oneOf": [{ "const": "red" }, { "const": "green" }] }
+{ "type": "string", "default": "red", "oneOf": [{ "const": "red" }, { "const": "green" }] }
```

For an ancestor's `null`, give the field a `default` of its own. It wins over the ancestor's whatever `nestedDefaultsPrecedence` says, since the field's `type` can't hold the `null`:

```diff
-"c": { "type": "string", "oneOf": [{ "const": "red" }, { "const": "green" }] }
+"c": { "type": "string", "default": "red", "oneOf": [{ "const": "red" }, { "const": "green" }] }
```

#### Verify

- The field starts from the value you expect when the form has no data for it.
- No field starts at a `null` its `type` rejects.

### A constant oneOf or anyOf starts from the constant its object's default names

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `form`
- schema: `any-of-one-of`, `defaults`, `enums`
- affects: `data`
- related: [constant-options-replace-a-value-outside-them-with-the-default](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/constant-options-replace-a-value-outside-them-with-the-default.md), [constant-options-start-from-a-default-outside-them](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/constant-options-start-from-a-default-outside-them.md), [ancestor-default-picks-the-option](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ancestor-default-picks-the-option.md), [list-of-choices-with-no-default-starts-empty](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/list-of-choices-with-no-default-starts-empty.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/constant-options-start-from-an-ancestor-default-constant.md

A property with constant `oneOf`/`anyOf` options and no `default` of its own started from the first constant, even where its object's `default` named another; it now starts from the named one. Give the property a `default` to keep the first.

#### Detect

- In your schema: a property whose `oneOf` or `anyOf` lists constants, with no `default` of its own, inside an object whose `default` names one of those constants for it.
- In your form data: no value for that property.

#### Change

Such a property started from the first constant, and now starts from the one its object's `default` names, as an `enum` does ([#5895](https://github.com/rjsf-team/react-jsonschema-form/issues/5895)). With this schema and no `formData`, the result was `{ "n": 3 }` and is now `{ "n": 4 }`:

```json
{
  "type": "object",
  "default": { "n": 4 },
  "properties": { "n": { "type": "number", "oneOf": [{ "const": 3 }, { "const": 4 }] } }
}
```

An inherited `default` that names none of the constants is taken as it is, as [A constant oneOf or anyOf starts from a default outside its constants](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/constant-options-start-from-a-default-outside-them.md) describes.

To start from the first constant again, give the property that constant as its `default`:

```diff
-"n": { "type": "number", "oneOf": [{ "const": 3 }, { "const": 4 }] }
+"n": { "type": "number", "default": 3, "oneOf": [{ "const": 3 }, { "const": 4 }] }
```

#### Verify

- The property starts from the constant you expect when the form has no data for it.

### A form's customMergeAllOf and defaultFormStateBehavior apply where they used to be dropped

- packages: `@rjsf/core`, `@rjsf/utils`, `@rjsf/validator-ajv8`, `@rjsf/validator-ata`
- uses: `form-props`, `custom-validator`
- schema: `defaults`
- affects: `data`, `code`
- related: [precompiled-validator-takes-custom-merge-all-of](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/precompiled-validator-takes-custom-merge-all-of.md), [schema-functions-take-schema-context](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/schema-functions-take-schema-context.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-merge-all-of-applies-in-every-schema-function.md

Four places ignored a form's `customMergeAllOf` or `defaultFormStateBehavior`, including the defaults handed to `customValidate`. They now apply them; recheck results, and pass `getCustomValidateFormData` when you call `validateFormData()` directly.

#### Detect

- In your code, a `Form` that sets `customMergeAllOf` or `defaultFormStateBehavior`, especially with `omitExtraData`, a `customValidate`, or `allOf` in its schema.
- A direct call to a validator's `validateFormData()` with a `customValidate`.

#### Change

The schema functions used to copy these settings one by one into every function they called, and several calls left one out ([#4383](https://github.com/rjsf-team/react-jsonschema-form/pull/4383), [#4385](https://github.com/rjsf-team/react-jsonschema-form/issues/4385)). Four places that dropped a setting now apply it:

- `SchemaUtilsType.omitExtraData()` never passed the form's `customMergeAllOf` on, so the `allOf`s it merged were always merged the default way.
- An `allOf` reached through a `$ref` option of a `oneOf` inside `dependencies` was always merged the default way.
- The defaults handed to `customValidate` were computed with neither the `customMergeAllOf` nor the `defaultFormStateBehavior` of the form.
- The precompiled validators of `@rjsf/validator-ajv8` and `@rjsf/validator-ata` resolved their root schema with the default `allOf` merge, so under `liveValidate` a form with a `customMergeAllOf` and an `allOf` in its root schema failed with "The schema associated with the precompiled validator differs from the rootSchema provided for validation". They now resolve it with the `customMergeAllOf` they were constructed with; see [createPrecompiledValidator() takes the form's customMergeAllOf](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/precompiled-validator-takes-custom-merge-all-of.md).

`validateFormData()` takes one new optional trailing parameter, `getCustomValidateFormData`: a function returning the form data to hand `customValidate`, with the defaults already applied. `Form` supplies it from its own `SchemaUtils`. Left out, the validator computes the defaults itself exactly as it did in v6, so a direct caller keeps v6 behaviour. To get the form's settings, pass it:

```diff
 validator.validateFormData(formData, schema, customValidate, transformErrors, uiSchema);
+validator.validateFormData(formData, schema, customValidate, transformErrors, uiSchema, () => schemaUtils.getDefaultFormState(schema, formData, true, undefined, uiSchema));
```

#### Verify

- Extra data omitted from a form with `customMergeAllOf` matches the merged schema you expect.
- `customValidate` receives defaults that follow your `defaultFormStateBehavior`.

### A string is dropped where a new date or time format can't show it

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `form`, `ui-schema`, `custom-widgets`, `utils-api`
- schema: `dates`, `any-of-one-of`, `defaults`
- affects: `data`
- related: [sanitize-keeps-or-drops-values-by-field-tree](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/sanitize-keeps-or-drops-values-by-field-tree.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/date-or-time-format-drops-a-string-its-input-cannot-show.md

A string a branch, an option or a new `schema` gave a date or time `format` was kept and submitted unseen; it is now dropped where its input can't show it. Name a `ui:widget` that shows the string to keep it.

#### Detect

- In your schema: a string field that an `if-then-else` branch, an `anyOf`/`oneOf` option or a new `schema` prop gives a `format` of `date`, `time`, `iso-time`, `date-time`, `datetime` or `iso-date-time` it didn't have.
- In your form data: a string such a field holds that its date or time input can't show, such as `'abcd'`.
- In your code: a theme picker, or a field or widget registered under a stock name such as `DateWidget`, that shows such strings.

#### Change

A string is dropped where a branch, an option or a new `schema` prop gives its field a date or time `format` (see [`formatChangeClears()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#formatchangeclears)) whose input can't show it, rather than submitted unseen ([#5944](https://github.com/rjsf-team/react-jsonschema-form/issues/5944)). With `oneOf` options declaring `p: { type: 'string' }` and `p: { type: 'string', format: 'date' }` and the data `{ p: 'abcd' }`, select the second. Before: `{ p: 'abcd' }`. After: `{}`.

A field keeps the string where its `uiSchema` names a `ui:widget` that shows the string, as every one but a date or time one does, or a text `ui:inputType`, or where a field of your own renders it, itself or as part of what holds it. That doesn't hold on a switch between options of a field that holds a string itself or an array, since the switch reads no `uiSchema`.

What an input shows is what core's does. A theme's picker that shows more, or a field or widget you register under a stock name, such as `DateWidget`, is taken to show no more than that. If it shows any string, give it in the `uiSchema`, as a component or under another name:

```diff
 const uiSchema = {
-  p: { 'ui:widget': 'DateWidget' },
+  p: { 'ui:widget': MyDatePicker },
 };
```

#### Verify

- A string the date or time input can't show is gone from the data once the `format` applies, unless a widget you name shows it.

### A default decides an if as the same value in the form data does

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `form`, `utils-api`
- schema: `defaults`, `any-of-one-of`
- affects: `data`
- related: [defaults-fill-more-then-dependency-and-ref-option-shapes](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/defaults-fill-more-then-dependency-and-ref-option-shapes.md), [field-holding-no-value-shows-neither-if-branch](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/field-holding-no-value-shows-neither-if-branch.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/default-decides-an-if-as-form-data-does.md

An `if-then-else` or `dependencies` `oneOf` branch was picked from the form data alone, and is now picked with the computed defaults filled in, so the form starts as it was after its first change. Update tests and stored starting data, or pass `formData`.

#### Detect

- In your schema, an `if`, or a `dependencies` `oneOf`, that reads a property with a `default`.
- In your tests or stored values, the form data such a form starts with, or a `getDefaultFormState()` result for it.

#### Change

The branch of an `if-then-else` was picked from the form data alone. The form started with the defaults of the branch that empty data selects, and moved to those the `default` selects on its first change. It is now picked from the form data with the computed defaults filled in, in `Form` and in `getDefaultFormState()`, so the form starts with what it used to hold after its first change:

- An `if` that lists the defaulted property in `required` left its `then` defaults out, and now fills them in.
- An `if` without `required` that the `default` does not match filled its `then` defaults in, and now fills those of its `else`.
- With one `allOf` entry per `enum` value, the first entry that defaults a property won, and the entry the `default` matches now does.
- A `dependencies` entry's `oneOf`, and a `oneOf` beside `dependencies`, was matched against the form data with only the top-level defaults the data leaves out. A nested `default` under a property the data holds, such as `{}`, didn't count. The option that nested `default` matches now gives its defaults.

With this schema, the form started as `{ "animal": "Cat", "food": "grass" }` and now starts as `{ "animal": "Cat", "food": "meat" }`:

```json
{
  "type": "object",
  "properties": { "animal": { "type": "string", "enum": ["Cat", "Fish"], "default": "Cat" } },
  "allOf": [
    {
      "if": { "properties": { "animal": { "const": "Fish" } } },
      "then": { "properties": { "food": { "type": "string", "default": "grass" } } }
    },
    {
      "if": { "properties": { "animal": { "const": "Cat" } } },
      "then": { "properties": { "food": { "type": "string", "default": "meat" } } }
    }
  ]
}
```

Update the tests and stored values that expect the earlier starting data. A value the form data holds still wins over a default, so to start a form with another value, pass it in `formData`:

```diff
- <Form schema={schema} validator={validator} />
+ <Form schema={schema} validator={validator} formData={{ food: 'grass' }} />
```

#### Verify

- The form starts with the defaults of the branch its `default` selects, and its first change doesn't swap them.
- A schema whose branch takes back the `default` that selects it, such as an `else` defaulting a property to the value its `if` tests for and a `then` defaulting it to another, has no starting data its own defaults select. Its branch is still picked from the form data alone. The other `if`s of the same schema pick theirs with the defaults filled in, including one that reads the default that branch fills.
- Where a `dependencies` entry, or the option of a `oneOf` beside or inside `dependencies`, also changes with that branch, every branch of the schema is picked from the form data alone. See [`allOf`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/form-props#allof) under `defaultFormStateBehavior` for each case.

### Form no longer calls onChange on mount for defaults or null fields

- packages: `@rjsf/core`
- uses: `form-props`
- schema: `defaults`
- affects: `data`, `code`
- related: [get-default-form-state-fills-null-fields](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/get-default-form-state-fills-null-fields.md), [form-takes-initial-form-data-or-form-data](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/form-takes-initial-form-data-or-form-data.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/defaults-are-filled-in-without-onchange.md

The form now fills in schema defaults and `type: 'null'` values without calling `onChange`, on mount or when its schema or default options change. Read `getFormData()` or the `onSubmit` event when you need the data with its defaults.

#### Detect

- An `onChange` in your code that you expect to run when the form mounts, to receive the schema's defaults or a `type: 'null'` field's `null`.
- A copy of the data kept only from `onChange`, which you read before the user edits anything.
- A `type: 'null'` property in your schema that a `LayoutGridField` layout leaves out, or that sits under a `ui:field` that doesn't render it.

#### Change

The form fills its seed in with the schema's defaults on mount, and again when the `schema`, a `ui:emptyValue`, `defaultFormStateBehavior` or `additionalPropertiesWhenAbsent` changes. It no longer calls `onChange` for that. v6 called `onChange` for those defaults from its constructor, and the field of a `type: 'null'` schema called `onChange(null)` as it mounted.

If you keep a copy of the data from `onChange`, that copy has no defaults until the first edit, which holds for the `formData` you pass too: the form shows it with the defaults filled in, and reports them with the first edit. Read `getFormData()` when you need the value with its defaults, or take it from the `onSubmit` event:

```diff
-const onChange = ({ formData }) => setData(formData);
-const save = () => api.save(data);
+const save = () => api.save(formRef.current.getFormData());
```

#### Verify

- Data you read before the first edit includes the schema's defaults.
- A missing `type: 'null'` value is filled in as `null` like any other default, whatever `emptyObjectFields` says, so the submitted data is unchanged wherever that field rendered.
- A `type: 'null'` property left out of a `LayoutGridField` layout, or under a `ui:field` that doesn't render it, is now submitted as `null` where it was absent.
- An object holding a `type: 'null'` field that you set to `undefined`, with `setFieldValue()` or `transformChange`, now stays `undefined`. The field used to put its `null` back and re-create the object with its defaults.

### Defaults drop object data held by a field whose schema doesn't allow an object

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `form`, `utils-api`
- schema: `defaults`, `enums`
- affects: `data`
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/defaults-drop-object-data-a-non-object-schema-holds.md

`getDefaultFormState()` used to keep object data under a field whose type leaves out `object`, or a select's unmatched object; it now drops it and fills the field's defaults. Add the value to the options or give the field a `default`.

#### Detect

- In your form data, an object under a field whose schema `type` leaves out `object`, such as `{ type: 'string' }` or `{ type: 'array' }`, at any depth.
- In your schema, a select over object constants, or a `type: 'string'` select whose `enum` holds objects, where the data holds an object none of the constants match.
- In your code, a direct call to `getDefaultFormState()` that relied on such data passing through.

#### Change

`getDefaultFormState()` now drops that object data and gives the field its defaults, as if the data lacked it. Object data means a plain object with no primitive value of its own, so a `Date`, or an object whose `valueOf()` gives an epoch, is kept. The items of array data keep it.

Inside object data, a select whose data is none of its constants takes its `default`, and with no `default` its key is left out:

```tsx
import { RJSFSchema } from '@rjsf/utils';

const schema: RJSFSchema = {
  type: 'object',
  properties: { p: { type: 'object', enum: [{ a: 1 }, { a: 2 }] } },
};
// formData { p: { a: 3 } }
// v6: { p: { a: 3 } }
// v7: {}
```

To keep such a value, add it to the options. To replace it, give the select a `default` ([#5522](https://github.com/rjsf-team/react-jsonschema-form/issues/5522)).

#### Verify

- Fields whose data didn't fit their type start from their defaults.
- A select over object constants shows a value from its options, or no key at all.

### Defaults now fill then branches, dependency chains and anyOf or oneOf options written as a $ref

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `form`
- schema: `defaults`, `any-of-one-of`, `refs`
- affects: `data`
- related: [recursive-ref-defaults-stop-at-the-cycle](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/recursive-ref-defaults-stop-at-the-cycle.md), [all-of-defaults-behavior-reaches-more-shapes](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/all-of-defaults-behavior-reaches-more-shapes.md), [dependency-oneof-option-matched-through-allof](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/dependency-oneof-option-matched-through-allof.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/defaults-fill-more-then-dependency-and-ref-option-shapes.md

Defaults now come from a `then` branch on an untyped property, from a whole `dependencies` chain in one call, and from a `$ref` option merged with its field's `default`. Check the form's initial data and drop any repeated `getDefaultFormState()` calls.

#### Detect

- In your schema: a property with no `type` of its own whose `if`/`then` branch holds a `$ref` with a `default`, or a `$ref` to a schema with an object `default`, such as `p: { if: …, then: { $ref: …, default: … } }`.
- In your schema: `dependencies` where a default of one property qualifies a dependency that adds another property with a default, and so on.
- In your schema: a field with a `default` whose `anyOf`/`oneOf` options are `$ref`s, such as `{ default: …, anyOf: [{ $ref: … }] }`.
- In your schema: root `dependencies` keyed by a property that has a `default`, and a `Form` given `formData` without that property.
- In your code: a loop or a second `getDefaultFormState()` call that only exists to fill a chain of dependencies.

#### Change

Each field's schema is merged from its `$ref`, its `allOf` (under `allOf: 'populateDefaults'`, or where the field has an `if`), its `then`/`else` and its `dependencies`, as the form renders the field. The `dependencies` are applied again until the defaults bring no new key that qualifies another one. These defaults change:

- A `then` gives a property without a `type` the default its branch declares, as the form renders it. With `p: { if: {}, then: { $ref: S, default: 'sib' } }` and `S = { type: 'string', default: 'def' }`: before `{}`, after `{ p: 'sib' }`. With `p: { if: {}, then: { $ref: O, required: ['a'] } }` and `O = { type: 'object', properties: { a, b }, default: { a: 'da', b: 'db' } }`: before `{}`, after `{ p: { a: 'da', b: 'db' } }`.
- A chain of `dependencies` is filled in one call. With `k0` having a default and each `k(i-1)` a dependency adding `k(i)` with a default, nine keys long: before, the first call gave `{ k0, k1 }` and each further call added one key. After, the first call gives `k0` to `k8`.
- An `anyOf`/`oneOf` option written as a `$ref` is merged with its field's `default` as an option written in place is. With `O = { type: 'object', properties: { a: { type: 'number' }, b: { type: 'number' } } }`, `o: { default: { a: 1 }, anyOf: [{ $ref: O }] }` and the data `{ o: { b: 2 } }`: before `{ o: { b: 2 } }`, after `{ o: { a: 1, b: 2 } }`, which the option written in place already gave.
- With `S = { type: 'string', default: 'child' }` and `s: { default: 'parent', anyOf: [{ $ref: S }] }` under `nestedDefaultsPrecedence: 'ancestorWins'`: before `{ s: 'parent' }`, after `{ s: 'child' }`, as for `S` written in place.
- An option `{ $ref: s, default: 'beside' }`, with `s = { type: 'string', default: 'target' }`, gives `'beside'` where it gave `'target'`.
- A root `dependencies` entry counts a default as its property's value whatever else the form data holds, as a nested one already did. With `properties: { animal: { default: 'Cat' }, other: { type: 'string' } }` and `dependencies: { animal: { properties: { food: { default: 'meat' } } } }`, for the form data `{ other: 'x' }`: before `{ animal: 'Cat', other: 'x' }`, after `{ animal: 'Cat', other: 'x', food: 'meat' }`.

Remove any loop or repeated `getDefaultFormState()` call that existed only to fill a dependency chain. If a property should start empty, remove the `default` from its branch or option. A dependency's `oneOf` options are also matched in more places; see [A dependency's oneOf option is matched by the property it declares in an allOf, $ref, then, else or dependencies](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/dependency-oneof-option-matched-through-allof.md).

#### Verify

- The form's initial data holds the branch, option and dependency defaults listed above.
- One `getDefaultFormState()` call fills every key of a dependency chain.

### A dependencies anyOf merges the matching option and shows no selector

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `form`
- schema: `any-of-one-of`, `defaults`
- affects: `data`, `appearance`
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/dependency-anyof-merges-without-selector.md

An `anyOf` directly under a `dependencies` entry used to stay on the field with an option selector, and now merges the option the data matches with no selector. To keep the selector, wrap the `anyOf` in an `allOf` member of the entry.

#### Detect

- Your schema has an `anyOf` directly under a `dependencies` entry.
- On the rendered page: the option selector for it is gone, and fields only another option declares don't render.

#### Change

An `anyOf` under `dependencies` is merged as an `anyOf` beside `dependencies` is: the option the data matches is merged in, where the list used to stay on the field and render an option selector. An option that declares the dependency's key is merged less that property, as the option of a dynamic dependency is, so the key's own field keeps every value it offers and changing it brings in the option the new value matches. With no selector, the form offers no way to reach an option the data doesn't match: where none matches, the first is merged, so the fields only another option declares don't render until the data matches it.

This applies only to the `dependencies` entry's own `anyOf` and `oneOf`. An `anyOf` that an `allOf` member or a `then`/`else` of the entry holds still renders an option selector, and a `oneOf` there is still read as part of the dynamic dependency. So to let the user pick the option, wrap the `anyOf` in an `allOf` member of the entry, which keeps the selector, keeps the options' properties beside the key's in the data, and still applies only when the key has a value:

```json
{
  "type": "object",
  "properties": { "a": { "type": "string" } },
  "dependencies": {
    "a": {
      "allOf": [
        {
          "anyOf": [
            { "title": "With B", "properties": { "b": { "type": "string" } } },
            { "title": "With C", "properties": { "c": { "type": "number" } } }
          ]
        }
      ]
    }
  }
}
```

Or make each option declare the dependency's key, so the key's value picks it.

#### Verify

- With the `allOf` wrapper, the option selector renders once the key has a value.
- With options that declare the key, changing the key's value brings in the matching option.

### A dependency's oneOf option is matched by the property it declares in an allOf, $ref, then, else or dependencies

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `form`
- schema: `defaults`, `any-of-one-of`
- affects: `data`, `appearance`
- related: [option-scoring-reads-options-as-json-schema](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/option-scoring-reads-options-as-json-schema.md), [defaults-fill-more-then-dependency-and-ref-option-shapes](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/defaults-fill-more-then-dependency-and-ref-option-shapes.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/dependency-oneof-option-matched-through-allof.md

A dependency's `oneOf` option used to match only on its own `properties` or its `$ref` target's, and now also on an `allOf`, `then`/`else` or `dependencies` inside it. Make the options' declarations of the property disjoint so exactly one matches each value.

#### Detect

- In your schema: `dependencies: { <key>: { oneOf: [ … ] } }` whose options declare `<key>` inside an `allOf` entry, a `then`/`else`, a `$ref` target or a nested `dependencies` schema, such as `{ allOf: [{ properties: { <key>: … } }], … }`.
- Console warning: `ignoring oneOf in dependencies` now appears for a schema where it didn't, or disappears for one where it did.
- On the rendered page: the dependent fields appear or disappear for the same value.

#### Change

A `dependencies` schema's `oneOf` option is applied when the property the dependency names fits what the option declares for it. That declaration is now found in the same scope option scoring reads (see [getFirstMatchingOption and getClosestMatchingOption match an option as JSON Schema reads it](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/option-scoring-reads-options-as-json-schema.md)): the option's own `properties`, or those of its `$ref` target, its `allOf` entries, its `then`/`else` and its `dependencies` schemas. Before, only its own `properties` or its `$ref` target's counted, so an option declaring the property only in an `allOf` entry never applied:

```ts skip-check
const schema: RJSFSchema = {
  type: 'object',
  properties: { k: { type: 'string', enum: ['a', 'b'] } },
  dependencies: {
    k: {
      oneOf: [
        { allOf: [{ properties: { k: { enum: ['a'] } } }], properties: { ka: { type: 'string', default: 'A' } } },
        { allOf: [{ properties: { k: { enum: ['b'] } } }], properties: { kb: { type: 'string', default: 'B' } } },
      ],
    },
  },
};
createSchemaUtils(context, schema).getDefaultFormState(schema, { k: 'b' });
// before: { k: 'b' }, the form shows `k` alone and warns "ignoring oneOf in dependencies"
// after:  { k: 'b', kb: 'B' }, the form shows `k` and `kb`
```

The same reading can make a second option apply where one did, and the dependency then applies neither, since exactly one option has to match:

```ts skip-check
const schema: RJSFSchema = {
  type: 'object',
  properties: { k: { type: 'string', enum: ['a', 'b'] } },
  dependencies: {
    k: {
      oneOf: [
        { allOf: [{ properties: { k: { enum: ['a', 'b'] } } }], properties: { ka: { type: 'string', default: 'A' } } },
        { properties: { k: { enum: ['b'] }, kb: { type: 'string', default: 'B' } } },
      ],
    },
  },
};
createSchemaUtils(context, schema).getDefaultFormState(schema, { k: 'b' });
// before: { k: 'b', kb: 'B' }, the form shows `k` and `kb`
// after:  { k: 'b' }, the form shows `k` alone and warns "ignoring oneOf in dependencies"
```

Make the options' declarations of the property disjoint so exactly one matches each value. In the second schema, that means narrowing the first option's `enum` to `['a']`:

```diff
-        { allOf: [{ properties: { k: { enum: ['a', 'b'] } } }], properties: { ka: { type: 'string', default: 'A' } } },
+        { allOf: [{ properties: { k: { enum: ['a'] } } }], properties: { ka: { type: 'string', default: 'A' } } },
```

#### Verify

- For each value of the property, one option's fields render.
- No `ignoring oneOf in dependencies` warning is logged.

### dependentRequired and dependentSchemas are read as dependencies

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `form`, `utils-api`
- schema: `defaults`
- affects: `data`, `appearance`
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/dependent-required-and-dependent-schemas-read-as-dependencies.md

The form ignored `dependentRequired` and `dependentSchemas`, and now reads them as `dependencies`: their fields render, take defaults and are marked required. Update tests and stored values, or leave the keywords out of the schema to keep the earlier form.

#### Detect

- In your schema: `dependentRequired` or `dependentSchemas`, the two keywords JSON Schema 2019-09 split `dependencies` into.
- On the rendered page: once the object holds an entry's key, the properties a `dependentSchemas` entry declares render, and the fields either keyword requires are marked required.
- On a submit: the browser's own validation stops one that went through before, at a field that now carries the `required` attribute.
- In your tests or stored values: the form data such a form starts with or submits, or a `retrieveSchema()`, `getDefaultFormState()` or `omitExtraData()` result for such a schema.

#### Change

The form read neither keyword, whichever validator it was given ([#2241](https://github.com/rjsf-team/react-jsonschema-form/issues/2241)): a field that a `dependentSchemas` entry declares never rendered and took no default, and a field that a `dependentRequired` entry lists was not marked required. The form now reads a `dependentRequired` entry as a `dependencies` entry that lists keys, and a `dependentSchemas` entry as one that holds a schema. Once the object holds the entry's key, the listed fields are marked required, the properties of the entry's schema render, and their defaults are filled into the form data.

With the schema below, typing a value for `a` rendered no other field and left the form data at `{ "a": "x" }`. It now renders `b`, marked required, and gives `{ "a": "x", "b": "B" }`:

```json
{
  "type": "object",
  "properties": { "a": { "type": "string" } },
  "dependentSchemas": {
    "a": { "properties": { "b": { "type": "string", "default": "B" } }, "required": ["b"] }
  }
}
```

- `retrieveSchema()` returns the schema with the entries that apply merged in and left out of the two keywords, where it returned both keywords as written. `getDefaultFormState()` fills those defaults, and `omitExtraData()` keeps the data of the properties such an entry declares.
- An entry keyed by a property that the `properties` of the schema holding it don't declare, where that schema has any, is still not read, as under `dependencies`. The schema holding it is the object, or an `allOf` entry, a `then`/`else`, an option or another entry merged into it, and a property that an entry applied before it declares counts as declared. `retrieveSchema()` leaves it under its keyword while the data holds its key, so a 2019-09 or 2020-12 validator applies it as before.
- An `anyOf` or `oneOf` that the object holds beside either keyword is unchanged. It still renders its option selector, where one beside `dependencies` is merged for the data with no selector.
- The default `@rjsf/validator-ajv8` validator is a draft-07 Ajv, which ignores both keywords, so a submit still reports no error for a dependent field that is left out. Live validation checks the schema with the root's entries merged in, so it reports a field such an entry requires.

Update the tests and stored values that expect the earlier fields and starting data. To have validation apply the keywords as the form does, import the validator from `@rjsf/validator-ajv8/2019` or `@rjsf/validator-ajv8/2020`, as [JSON Schema versions](https://rjsf-team.github.io/react-jsonschema-form/docs/json-schema/versions#rjsfvalidator-ajv8) describes:

```diff
- import validator from '@rjsf/validator-ajv8';
+ import validator from '@rjsf/validator-ajv8/2020';
```

To keep the form as it was, leave the two keywords out of the schema that `Form` is given. `Form` validates with that same schema, so under a 2019-09 or 2020-12 validator this stops validation from applying them too, and a submit of `{ "a": "x" }`, which such a validator rejected with `must have required property 'b'`, then goes through:

```diff
 {
   "type": "object",
   "properties": { "a": { "type": "string" } },
-  "dependentSchemas": {
-    "a": { "properties": { "b": { "type": "string", "default": "B" } }, "required": ["b"] }
-  }
 }
```

See [Dependencies](https://rjsf-team.github.io/react-jsonschema-form/docs/json-schema/dependencies#dependentrequired-and-dependentschemas) for how the form reads the two keywords.

#### Verify

- Once the object holds an entry's key, the dependent fields render with their defaults and are marked required.
- A submit that leaves a required dependent field empty is stopped by the browser's own validation, and under a 2019-09 or 2020-12 validator by the validator too.

### Draft-04 boolean exclusiveMinimum and exclusiveMaximum misread beside an option's bounds

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `form`
- schema: `numbers`, `any-of-one-of`
- affects: `data`
- related: [non-object-option-inherits-field-keywords](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/non-object-option-inherits-field-keywords.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/draft-04-boolean-exclusive-bounds-unsupported-in-options.md

Bounds merged from a field and its `anyOf`/`oneOf` option are read as draft-06, so the draft-04 boolean `exclusiveMaximum: true` can make a bound exclusive that neither schema did. Use the numeric form, `exclusiveMaximum: 5`.

#### Detect

- Your schema, written for draft-04 or OpenAPI 3.0, uses `exclusiveMinimum: true` or `exclusiveMaximum: true` on a field with `anyOf`/`oneOf` options or on one of its options.
- On the rendered page or in validation, a number field's bound is exclusive where you meant it inclusive.

#### Change

An option now inherits its field's bounds and keeps the stricter of the two (see [A non-object field's anyOf or oneOf option renders with its parent's keywords](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/non-object-option-inherits-field-keywords.md)). The bounds are read as draft-06 and later define them, where `exclusiveMinimum` and `exclusiveMaximum` are numbers of their own. The draft-04 boolean form is not supported. Beside a numeric bound from the other schema it can make a bound exclusive that neither schema did: a field's `maximum: 3` and an option's `{ maximum: 5, exclusiveMaximum: true }` render as less than 3.

Use the numeric form:

```diff
-{ "maximum": 5, "exclusiveMaximum": true }
+{ "exclusiveMaximum": 5 }
```

#### Verify

- With a field's `maximum: 3` and an option's `exclusiveMaximum: 5`, the field accepts 3.
- No `exclusiveMinimum` or `exclusiveMaximum` in your schemas holds a boolean.

### An error's property writes dotted keys in brackets

- packages: `@rjsf/utils`, `@rjsf/validator-ajv8`, `@rjsf/validator-ata`, `@rjsf/validator-cfworker`
- uses: `form-props`, `custom-validator`, `utils-api`
- schema: `any`
- affects: `data`, `code`
- related: [validator-cfworker-files-missing-dependency-on-missing-property](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/validator-cfworker-files-missing-dependency-on-missing-property.md), [get-changed-fields-deep-paths-bracket-dotted-keys](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/get-changed-fields-deep-paths-bracket-dotted-keys.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/error-property-writes-dotted-keys-in-brackets.md

An error's `property` wrote a key holding a `.` as is, so `a.b` also named `b` under `a`; a key that is empty or holds a `.`, `[` or `]` is now written as `['a.b']`. Compare against the new spelling and split it with `propertyToPath()`.

#### Detect

- Your schema has a property key that is empty or holds a `.`, `[` or `]`, such as `'a.b'`.
- Your code reads the `property` of a validation error from `@rjsf/validator-ajv8`, `@rjsf/validator-ata` or `@rjsf/validator-cfworker`, or from `toErrorList()`: in `transformErrors`, in the `errors` that `Form` hands `onError` and `onChange`, and in tests or snapshots that hold them.
- Your code splits a `property` with `toPath()` or `split('.')`.

#### Change

A key in the path that is empty or holds a `.`, `[` or `]` is now written in brackets and single quotes, as [`pathToProperty()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#pathtoproperty) writes it, so the path can be told apart from one through nested keys. A `property` of `a.b` named both the key `a.b` and the key `b` under `a`, so `Form` could file the error on the wrong field:

```diff
 validator.validateFormData({}, { type: 'object', required: ['a.b'], properties: { 'a.b': { type: 'string' } } });
-// property: 'a.b'
+// property: "['a.b']"
```

A nested key changes the same way, `.x.a.b` to `.x['a.b']`, and an empty key at the root from `.` to `['']`. Other paths, such as `.items.0.qux`, are written as before.

Compare against the new spelling, and split a `property` with [`propertyToPath()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#propertytopath), which reads a bracketed key whole. `toPath()` and `split('.')` split it at its `.` and keep its quotes:

```diff
-const segments = toPath(error.property);
+const segments = propertyToPath(error.property);
```

#### Verify

- An error under a key holding a `.`, `[` or `]` shows on that key's own field.
- Your code finds the errors it matched by `property`, and your snapshots hold the bracketed spelling.

### An error is named by the label its field shows

- packages: `@rjsf/validator-ajv8`, `@rjsf/validator-ata`, `@rjsf/validator-cfworker`
- uses: `form`, `custom-validator`
- schema: `any`
- affects: `data`, `experience`
- related: [missing-property-ignores-ui-schema-title-without-ui-prefix](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/missing-property-ignores-ui-schema-title-without-ui-prefix.md), [validator-cfworker-files-missing-dependency-on-missing-property](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/validator-cfworker-files-missing-dependency-on-missing-property.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/errors-named-by-the-label-their-field-shows.md

Each validator named an error by a title off the schema holding the failed keyword, and now by the label the form shows its field with. Update the `title`, `stack` and messages your code, tests and snapshots expect.

#### Detect

- Code or tests that read the `title` or `stack` of an error, in `transformErrors`, in the `errors` that `Form` hands `onError` and `onChange`, or in snapshots.
- The message of a `required` or dependency error, which names the missing property by its title, as the error list and the field's errors show it.
- A `ValidatorType` of your own that wraps another validator and forwards `validateFormData()`'s arguments one by one.
- A schema with a title the change moves: an `allOf`, `anyOf` or `oneOf` option, a `then` or a `$ref` target with its own `title`; a root object or array with a `title`; an `additionalProperties` or `patternProperties` schema with a `title`, or a uiSchema giving such a key a `ui:title`; an array whose items have no `title`.

#### Change

Each validator now names an error, and a property its message names, by the label the form shows that field with: its `ui:title`, then the `title` the schema declares it with, then the `title` its `$ref`, `allOf` or `then` gives it, read for the data, as [`getFieldTitle()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#getfieldtitle) says. In 6.x each read a title off the schema holding the keyword that failed, or off the uiSchema along that schema's path:

- `@rjsf/validator-ajv8` and `@rjsf/validator-ata` named an error inside an `allOf`, `anyOf` or `oneOf` option or a `then` by that branch's `title`, and an error under a `$ref` by its target's `title` over the one beside the `$ref`. Given `{ title: 'Field', allOf: [{ title: 'Branch', type: 'string' }] }`, an error is now titled `'Field'`, where it was `'Branch'`.
- All three named an error at the root by the root's `title`. A root the form renders as an object or an array, whose title heads the form's fields rather than labelling one, now leaves its errors untitled: given `{ type: 'object', title: 'Form', minProperties: 2 }`, `@rjsf/validator-ajv8`'s error has the `stack` `must NOT have fewer than 2 properties`, where it had `'Form' must NOT have fewer than 2 properties`. A root the form renders as one labelled field, such as a string, a number, a boolean, a multi-select or one select of whole objects, is still named by its title.
- An error on a key `additionalProperties` or `patternProperties` describes is untitled, since the form labels that field by its key. A `ui:title` the uiSchema gave that key named it, and with `@rjsf/validator-ajv8` and `@rjsf/validator-ata` so did the `title` of the `additionalProperties` or `patternProperties` schema itself: given `{ type: 'object', additionalProperties: { type: 'string', title: 'Extra' } }`, an error on `foo` was titled `'Extra'`.
- An array item with no title of its own is named by the title its array hands it, the array's `title` and the item's position, such as `'Tags-1'`, where it was untitled.

The three validators name the same error alike, and as the form labels it: `Form` hands its validator the titles it reads with its own `customMergeAllOf`, `additionalPropertiesWhenAbsent`, `widgets` and `formContext`, under the `anyOf`/`oneOf` option each field shows.
A validator you call yourself knows none of those, so it reads the default `allOf` merge, or the `customMergeAllOf` a precompiled validator was created with, the option the data matches best and a function-form `uiSchema.items` called without a `formContext`, unless you pass `validateFormData()` the titles as its last argument, as [`createFieldTitleLookup()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#createfieldtitlelookup) says.
A `ValidatorType` of your own that wraps another and forwards `validateFormData()`'s arguments one by one must pass that last argument, `getFieldTitle`, on too. Left out, its forms keep the titles a validator called on its own reads, with no type error, since the parameter is optional.

Update the snapshots and assertions that hold the old titles.

#### Verify

- Each error's `title`, and the title its `stack` and a `required` or dependency message quote, match the label the form shows the field with.
- Your snapshots and assertions pass with the new titles, and `transformErrors` code that matched on a title still finds its errors.

### extraErrors block submission by default

- packages: `@rjsf/core`
- uses: `form-props`
- schema: `any`
- affects: `data`, `code`
- warning: `removed-form-prop`
- codemod: `form-props`
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/extra-errors-block-submit-by-default.md

`extraErrorsBlockSubmit` is replaced by `extraErrorsAreWarnings`, and `extraErrors` now block submit by default like validation errors. Set `extraErrorsAreWarnings` for the old non-blocking behaviour, and drop `extraErrorsBlockSubmit`.

#### Detect

- In your code: `extraErrorsBlockSubmit` on a `Form`. The type checker reports `TS2322` with `Property 'extraErrorsBlockSubmit' does not exist on type 'IntrinsicAttributes & FormProps<…>'`.
- In your code: `extraErrors` on a `Form` without `extraErrorsBlockSubmit`, which used to show the errors without blocking submit.
- In your code: `extraErrors` set from a failed server response and left in place afterward.
- In development, the console shows a warning ending in `[removed-form-prop]` for a form passed `extraErrorsBlockSubmit`. [`setWarningOptions()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#setwarningoptions) can make it throw.

#### Change

`FormProps.extraErrorsBlockSubmit` has been replaced with `FormProps.extraErrorsAreWarnings`, and the default is inverted: `extraErrors` now block form submission by default, the same as JSON Schema validation errors.

If you relied on the old default, where `extraErrors` showed but didn't block, set `extraErrorsAreWarnings`:

```diff codemod
-<Form schema={schema} validator={validator} extraErrors={extraErrors} />
+<Form schema={schema} validator={validator} extraErrors={extraErrors} extraErrorsAreWarnings />
```

If you set `extraErrorsBlockSubmit` to get blocking behaviour, remove it, since that is now the default:

```diff
-<Form schema={schema} validator={validator} extraErrors={extraErrors} extraErrorsBlockSubmit />
+<Form schema={schema} validator={validator} extraErrors={extraErrors} />
```

The v7 codemod, once published, writes `extraErrorsAreWarnings={false}` in its place instead of removing it, so that a second run doesn't read the bare `extraErrors` as a form that wants the old default. `={false}` is the default spelled out, so you can drop it once the upgrade is done.

Every submit re-merges whatever `extraErrors` currently holds. If you set it from a failed server response and leave it populated, resubmitting re-blocks on those stale errors and calls `onError` again. Clear `extraErrors` (back to `{}`, for example) when the user edits the form or before they resubmit, as you would a schema validation error.

#### Verify

- With `extraErrorsAreWarnings`, the form submits while showing `extraErrors`.
- Without it, `extraErrors` block submit and `onError` receives them.
- After a server error, editing the form and resubmitting reaches `onSubmit` once the server accepts the data.
- The `removed-form-prop` warning no longer names `extraErrorsBlockSubmit`.

### A field holding no value shows neither branch of its if

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `form`, `utils-api`
- schema: `defaults`, `any-of-one-of`
- affects: `data`, `appearance`
- related: [array-items-if-then-enum-no-longer-multi-select](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/array-items-if-then-enum-no-longer-multi-select.md), [if-checks-a-null-value-as-null](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/if-checks-a-null-value-as-null.md), [default-decides-an-if-as-form-data-does](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/default-decides-an-if-as-form-data-does.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/field-holding-no-value-shows-neither-if-branch.md

The `if` of a field with no form data was checked against `{}`, so a branch's `const`, `default` or `title` applied; now neither branch applies until its defaults give it a value. Give the field the `default` or `title` you want it to start with.

#### Detect

- In your schema: a field whose `if-then-else`, on the field or in its `allOf`, has a `then` or `else` that gives it a `const`, a `default` or a presentation keyword such as a `title`, `description` or `enum`.
- In your form data: no value for that field, or a value the defaults replace such as a `NaN`.
- In your tests or stored values: the form data such a form starts with, a `getDefaultFormState()` result for it, or a `retrieveSchema()` result with no form data.
- On the rendered page: a branch's `title` or `description` no longer shows on an empty field, and a multi-select whose `items` have an `if` and list object constants offers options it left out.

#### Change

The `if` of such a field was checked against `{}`. A field holding no value now shows neither branch, as JSON Schema applies neither to an absent value, and its `if` is checked once its defaults give it a value: against its `default`, or the value the branch that `default` picks fills in ([#5895](https://github.com/rjsf-team/react-jsonschema-form/issues/5895)).

A field holds no value where its `type`, or the types its `oneOf` or `anyOf` options allow, holds neither an object nor an array, or where a `const`, an `enum` or a list of options each listed by its own `const` or `enum` lists its values, an object's or an array's included. Any other field, one with no `type` included, is still checked against `{}`, filled in with its defaults. An `if` of `true`, `false`, `{}` or a `$ref` to one gives every value the same answer, so it still picks its branch for a field holding no value, as before.

At the root, and for a property with the `if-then-else` in its `allOf` under `allOf: 'populateDefaults'`, a field with no `default` started from the branch `{}` picked. This started as `3` and now starts empty:

```json
{ "type": "number", "if": { "maximum": 10 }, "then": { "const": 3 } }
```

So do `"if": { "type": "object" }`, `{ "title": "any" }`, `{ "not": { "const": 3 } }` and `{ "minimum": 10 }` with `"then": { "const": 3 }`, and `"if": { "type": "number" }`, `{ "const": 3 }` and `{ "not": { "minimum": 10 } }` with `"else": { "const": 3 }`. `"if": true` or `{}` with that `then`, and `"if": false` with that `else`, still start as `3`.

- With no form data, `retrieveSchema()`, and so the field `Form` renders, merges neither branch, so neither branch's `title`, `description` or `enum` shows. `{ "type": "string", "if": { "minLength": 1 }, "then": { "title": "Then" }, "else": { "title": "Else" } }` showed `Then`, and with `"if": { "const": "a" }` showed `Else`. Both now show neither.
- A `NaN` the field holds is read as no value there too. `{ "type": "number", "if": { "not": { "minimum": 10 } }, "then": { "title": "Small", "default": 1 }, "else": { "title": "Big", "default": 99 } }` holding `NaN` showed `Small` and now shows neither, as its defaults, which take neither branch's `default`, already read it.
- An `anyOf`/`oneOf` option is checked as part of the field offering it, so the option selector's labels and the option `Form` renders follow the same rule. `{ "type": "string", "oneOf": [{ "if": { "minLength": 3 }, "then": { "title": "Long", "const": "abc" } }, { "title": "Other" }] }` with no form data labelled its first option `Long` and now labels it `Option 1`, as the option stands. With `"abcd"` it still labels it `Long`. Its defaults follow the rule too: with `"then": { "title": "Long", "default": "abcd" }`, switching to `Other` and back fills in `abcd` no more than starting on the option does. An option of a field whose `type` allows an object is still checked against `{}`, unless a `const`, an `enum` or a list of options each listed by its own `const` or `enum` lists the values of the field or the option. Its `if` is then checked against the value the field's defaults fill it with, such as the `{}` an object listed by the option's `const` is filled with under `constAsDefaults: 'never'`.
- A field with a `default` is checked against it, then against the value the branch it picks fills in. At the root, `{ "type": "number", "default": 5, "if": { "maximum": 3 }, "then": { "const": 3 } }` started as `3` and now starts as `5`. `{ "type": "number", "default": 5, "if": { "minimum": 7 }, "else": { "const": 10 } }` started as `5`, which its `else` rejects, and now starts as `10`, at the root and on a property, with no `type` or with `"type": ["number", "object"]` too. So does a property `{ "type": "number", "default": 5, "if": { "maximum": 7 }, "then": { "const": 10 } }`. `{ "type": ["number", "null"], "default": null, "if": { "type": "null" }, "then": { "const": null }, "else": { "const": 3 } }` at the root started as `3` and now starts as `null`.
- A property with no `type`, or with one allowing an object, whose values no `const`, `enum` or list of options each listed by its own `const` or `enum` lists, is checked against `{}` as the root is. `{ "default": 5, "if": { "maximum": 3 }, "then": { "const": 3 } }` on a property started as `5` and now starts as `3`, as it does at the root, except under `emptyObjectFields: 'skipEmptyDefaults'`. A property with no `type` inheriting `10` from its object's `default`, with `"if": { "maximum": 3 }, "then": { "const": { "a": 1 } }`, started as `10` and now starts as `{ "a": 1 }`.
- A field whose values a `const`, an `enum` or a list of options each listed by its own `const` or `enum` lists holds no value too, an object's or an array's included. `{ "type": "object", "enum": [{ "k": "a" }, { "k": "b" }], "if": { "properties": { "k": { "const": "a" } } }, "then": { "const": { "k": "a" } } }` on a required property started as `{}` and now starts with no value, and a multi-select whose `items` are such a field offers every option the `items` accept, where it offered only those of the branch `{}` picked. An object or array listed by its `const` alone, or by its option's, still starts from the branch the value its defaults fill it with picks: its `const`, or `{}` or `[]` under `constAsDefaults: 'never'`.

Update the tests and stored values that expect the earlier starting data. To start such a field from a value, give it that value as its `default`, and to show a `title` while it is empty, give the field that `title`:

```diff
-"n": { "type": "number", "if": { "minimum": 10 }, "then": { "const": 10 } }
+"n": { "type": "number", "default": 10, "if": { "minimum": 10 }, "then": { "const": 10 } }
```

See [`allOf`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/form-props#allof) under `defaultFormStateBehavior` for how an `if` is checked.

#### Verify

- An empty field starts with the `default` and shows the `title` you gave it, and takes a branch's once it holds a value that branch's `if` accepts.
- The option selector labels an option with an `if` by the option as it stands until the field holds a value.
- A multi-select whose `items` have an `if` and list their values with a `const`, an `enum` or constant options offers the options you expect.

### A form passed formData shows each new value you pass

- packages: `@rjsf/core`
- uses: `form`
- schema: `any`
- affects: `data`, `code`
- warning: `form-data-ownership-changed`
- related: [form-takes-initial-form-data-or-form-data](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/form-takes-initial-form-data-or-form-data.md), [refuse-or-rewrite-edits-in-transform-change](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/refuse-or-rewrite-edits-in-transform-change.md), [reset-goes-back-to-the-seed](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/reset-goes-back-to-the-seed.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/form-data-shows-each-new-value-you-pass.md

v6 read `formData` again whenever any prop changed, and v7 reads it only when you pass a value other than the one you passed before. Refuse an edit in `transformChange`, and put a record back with `reset()` or a `key` instead of passing it again.

#### Detect

- A form passed `formData` whose `onChange` returns without storing the event, to refuse an edit.
- An `onChange` that stores a rewritten copy of `formData` that can undo the edit just made, such as a trimmed string.
- A Cancel or Revert button that puts the record back by passing it as `formData` again, while the form is still passed that record.
- An `onChange` that stores an edit late, after an `await` or a server round trip, or that stores the server's response.
- A `formData` that is `undefined` on some renders, such as a `record` that is `undefined` until it loads. In development, the console shows a warning ending in `[form-data-ownership-changed]`.

#### Change

A form passed `formData` shows every edit as it is made, whether or not `onChange` stores it, as in v6. What it reads from the prop is news: a value other than the one you passed before. The value you passed before, or a copy with the same content, leaves the form as it is. Four kinds of v6 code show the difference:

- Code that refuses an edit by not storing it no longer puts the form back, where v6 did at the next prop change. Refuse it in `transformChange`, see [Refusing or rewriting an edit moves from onChange to transformChange](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/refuse-or-rewrite-edits-in-transform-change.md).
- Code that stores a rewritten copy of an edit has the copy shown, except where the rewrite undoes the edit, as trimming a space just typed does. That is the value you passed before, so the edit stays shown, and is submitted. Rewrite it in `transformChange` instead.
- Code that puts a record back by passing it again, as a Cancel button does with the record the form mounted with, changes nothing when that record is still the value you pass. Call `reset()` on the form's ref, or remount the form under a `key`.
- Code that stores an edit late keeps the edits made since when what it stores is the value `onChange` reported, or a copy of it, a JSON copy included. The form remembers the latest 100 values it reported since you last passed its current data, and one of those changes nothing. A value that differs in anything, such as a server's response with an `id` or an `updatedAt` added, or a field it normalized, is a new value, which replaces the edits made since, as in v6. Until you have caught up, a value of your own that equals an earlier edit is taken for that edit.

Put a record back with `reset()`:

```diff
 <Form ref={formRef} schema={schema} validator={validator} formData={record} onSubmit={save} />
-<button onClick={() => setRecord({ ...record })}>Cancel</button>
+<button onClick={() => formRef.current?.reset()}>Cancel</button>
```

Store each edit as `onChange` reports it and save from that state, or pass `initialFormData` and let the form own the data:

```diff
-const onChange = async ({ formData }) => setData(await api.save(formData));
+const onChange = ({ formData }) => setData(formData);
+const onSubmit = ({ formData }) => api.save(formData);
```

A render that passes `formData={undefined}` leaves the form the data it has, and the form owns that data until a render passes `formData` again. In development the form warns once when it changes between the two, as React does for an input that changes between controlled and uncontrolled. The warning's ID is `form-data-ownership-changed`. v6 code such as `formData={record}` with a `record` that is `undefined` until it loads gets it. Render the form once the record has loaded:

```diff
-<Form schema={schema} validator={validator} formData={record} onChange={save} />
+{record && <Form schema={schema} validator={validator} formData={record} onChange={save} />}
```

#### Verify

- An edit your code refuses or rewrites shows as `transformChange` leaves it.
- A Cancel button puts the record back.
- Edits made while a late store is pending stay shown once it lands, unless what it stores differs from the value `onChange` reported.
- The `form-data-ownership-changed` warning no longer appears. [`setWarningOptions()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#setwarningoptions) can make it throw.

### A form inside a hidden Activity drops late changes and ref calls

- packages: `@rjsf/core`
- uses: `form`, `form-ref`
- schema: `any`
- affects: `data`, `code`
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/form-in-hidden-activity-drops-changes.md

A `Form` hidden by `<Activity>` or a `<Suspense>` fallback now acts as unmounted: it keeps its data but drops late changes and ref calls. Make those calls while the form is shown, or keep the pending value outside the form.

#### Detect

- `Form` rendered inside a React `<Activity>` or a `<Suspense>` that can hide it, in your code.
- A `setFieldValue()`, `reset()` or `submit()` made from a timer, a request callback or a ref handle you kept, in your code.
- In development, the console warns: ``Form: `setFieldValue()` was called on a form that is hidden by `<Activity>` or a `<Suspense>` fallback, or has unmounted, and was dropped.`` (or the same for `reset()` / `submit()`).

#### Change

React asks components to [treat content hidden by `<Activity>` as unmounted](https://react.dev/reference/react/Activity): it cleans up the hidden content's Effects and expects nothing in there to keep acting. `Form` does what React asks. While hidden, it keeps its data, but drops anything that reaches it:

- a draft a widget flushes from an Effect cleanup;
- a timer or a file read that finishes late;
- a `setFieldValue()`, `reset()` or `submit()` through its ref.

A `validateForm()` returns its result without calling `onError`. In development, the form warns once about the first `setFieldValue()`, `reset()` or `submit()` it drops this way through a handle you kept. React clears the ref while the form is hidden, so `ref.current` is `null` then, and `ref.current?.setFieldValue()` skips the call without reaching the form.

Everything works again once the form is shown. A form shown again by an `<Activity>` gets its ref back after its fields' layout Effects have run, so an `onChange` a widget reports from one finds `ref.current` still `null`. React also cleans up the Effects of content a `<Suspense>` fallback replaces after it has been shown, so a form inside one drops the same things while the fallback shows. A form that has unmounted drops the same things, as in v6.

Make ref calls while the form is shown. A value that arrives while it is hidden, such as a request result, belongs in your own state; apply it with `setFieldValue()` once the form is visible again.

#### Verify

- The development warning about a dropped call no longer appears.
- Values that arrive while the form is hidden show up after it is shown again.

### FormRef.reset passed as an event handler resets the form to the event

- packages: `@rjsf/core`
- uses: `form-ref`
- schema: `any`
- affects: `data`, `code`
- warning: `reset-seeded-with-event`
- codemod: `form-props`
- related: [reset-goes-back-to-the-seed](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/reset-goes-back-to-the-seed.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/form-ref-reset-as-event-handler-seeds-event.md

`FormRef.reset(seed?)` now makes its argument the form's seed, so passing `reset` straight as an event handler resets the form to the click event. Wrap it so it gets no argument: `onClick={() => formRef.current?.reset()}`.

#### Detect

- Your code passes `formRef.current?.reset`, or another `FormRef`'s `reset`, directly as an `onClick` or other event handler.
- After a click, the form shows an event object's fields or empty values instead of its data.
- In development, the console shows a warning ending in `[reset-seeded-with-event]` for a `reset()` that was passed an event. [`setWarningOptions()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#setwarningoptions) can make it throw.

#### Change

`FormRef.reset(seed?)` now reads its argument, as `reset(values)` does in react-hook-form and TanStack Form: given data, it makes that data the form's seed and baseline (see [reset() goes back to the seed](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/reset-goes-back-to-the-seed.md)). So `reset` passed straight as an event handler receives the event as its seed, and a click resets the form to the click event.

Wrap it, so it is called with no argument:

```diff codemod
 <>
   <Form ref={formRef} schema={schema} validator={validator} />
-  <button type='button' onClick={formRef.current?.reset}>
+  <button type='button' onClick={() => formRef.current?.reset()}>
     Reset
   </button>
 </>
```

#### Verify

- Clicking the button returns the form to its seed data.
- The `reset-seeded-with-event` warning no longer appears.

### getDefaultFormState fills a missing null-typed value as null

- packages: `@rjsf/utils`
- uses: `utils-api`, `typescript`
- schema: `defaults`
- affects: `data`, `code`
- related: [defaults-are-filled-in-without-onchange](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/defaults-are-filled-in-without-onchange.md), [a-null-option-stores-null](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/a-null-option-stores-null.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/get-default-form-state-fills-null-fields.md

`getDefaultFormState()` now fills in a missing `type: 'null'` value as `null`, and its return type includes `null`. Handle the `null` in the result and in your types.

#### Detect

- Calls to `getDefaultFormState()` or `schemaUtils.getDefaultFormState()` in your code, on a schema with a `type: 'null'` property.
- Code that assigns the result to a type that excludes `null`.

#### Change

`getDefaultFormState()` now fills in a missing `type: 'null'` value as `null`, the same as the form does (see [Form no longer calls onChange on mount for defaults or null fields](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/defaults-are-filled-in-without-onchange.md)). The exception is an `anyOf`/`oneOf` option that is rendered, unless [its field is required](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/a-null-option-stores-null.md). Its return type now includes `null`, so narrow the result before you use it:

```diff
-const defaults: MyData = schemaUtils.getDefaultFormState(schema, formData);
+const defaults = schemaUtils.getDefaultFormState(schema, formData) ?? {};
```

#### Verify

- The type checker accepts each use of the result.
- Code that tests for a missing `type: 'null'` key now expects the key to hold `null`.

### getDefaultFormState gives an empty object for a root that merges itself back in, and resolves refs without a rootSchema

- packages: `@rjsf/utils`
- uses: `utils-api`
- schema: `refs`, `defaults`
- affects: `data`
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/get-default-form-state-self-merging-root-gives-empty-object.md

`getDefaultFormState()` now returns `{}` where it returned `undefined` for a root that merges itself back in, and without a `rootSchema` it resolves `$ref`s against the schema whatever the data. Update checks for `undefined` and drop workarounds for the throw.

#### Detect

- In your code: `getDefaultFormState(` with no `rootSchema`, or `rootSchema: undefined`, on a schema with local `$ref`s.
- Thrown error, before the upgrade: `Could not find a definition for #/definitions/a.` from such a call.
- In your schema: a definition that merges a schema which merges it back in, such as `Pet` with `then: { $ref: Cat }` and `Cat = { allOf: [{ $ref: Pet }, … ] }`, taken as the root through `{ $ref: Cat }`.
- In your code or tests: a check that `getDefaultFormState()` returned `undefined` for such a root with no data.

#### Change

Without a `rootSchema`, the schema is its own root whatever the data. Before, a `$ref` resolved against the schema only while the form data was empty. With `{ definitions: { a: { type: 'string', default: 'x' } }, properties: { p: { $ref: '#/definitions/a' }, q: { type: 'string' } } }`: before, every call threw `Could not find a definition for #/definitions/a.`. After, it gives `{ p: 'x' }`, and `{ p: 'x', q: '1' }` for the data `{ q: '1' }`. A `$ref` in a `dependencies` entry that the data qualifies resolves too, where it threw. Remove any `try`/`catch` you added only to survive that throw.

A definition that merges a schema which merges it back in, taken as the root schema with no data, gives `{}` where it gave `undefined`. With `Pet = { type: 'object', properties: { petType: { type: 'string' } }, if: { properties: { petType: { const: 'cat' } } }, then: { $ref: Cat } }`, `Cat = { allOf: [{ $ref: Pet }, { type: 'object', properties: { hunts: { type: 'boolean' } } }] }` and a root `$ref` to `Cat`: before `undefined`, after `{}`. Update a check or test that expects `undefined`:

```diff
-expect(createSchemaUtils(context, schema).getDefaultFormState(schema)).toBeUndefined();
+expect(createSchemaUtils(context, schema).getDefaultFormState(schema)).toEqual({});
```

#### Verify

- A call without `rootSchema` returns defaults with the `$ref` targets filled.
- A self-merging root with no data gives `{}`.

### antd and mantine leave out a property hidden by deprecatedHandling or ui:definitions

- packages: `@rjsf/core`, `@rjsf/antd`, `@rjsf/mantine`
- uses: `ui-schema`, `markup`, `form-props`
- schema: `any`
- affects: `data`, `appearance`
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/hidden-property-left-out-in-antd-and-mantine.md

A property hidden by `deprecatedHandling: 'hide'` or a `ui:definitions` entry used to render inside a hidden wrapper in antd and mantine, and is now left out of the DOM, so native form posts lose it. Read its value from the form data.

#### Detect

- Your `@rjsf/antd` or `@rjsf/mantine` form hides properties through `deprecated` under `deprecatedHandling: 'hide'`, or through a `ui:definitions` entry's `ui:widget: 'hidden'`.
- Tests that query such a property's input, or code that reads it through a native submit or `new FormData(form)`.

#### Change

`ObjectField` marks a property `hidden` for its `ObjectFieldTemplate` whenever the property's field renders hidden, not only for the property's own `ui:widget: 'hidden'` ([#5507](https://github.com/rjsf-team/react-jsonschema-form/issues/5507)). The antd and mantine `ObjectFieldTemplate`s leave out every `hidden` property. Before: such a property's field rendered inside its theme's hidden wrapper (antd's `rjsf-field-hidden` `div`, mantine's `display: none` `Box`), in a column or grid cell of its own. After: it doesn't render, and the other properties share the row as they do beside a property with its own `ui:widget: 'hidden'`.

The property's value stays in the form data, but its input is no longer in the DOM. A test that looked the input up reads the value from the form instead:

```diff
- expect(container.querySelector('#root_b')).toHaveValue('legacy');
+ expect(formRef.current?.getFormData()).toMatchObject({ b: 'legacy' });
```

Code that posts the form natively takes the value from `onSubmit`'s data instead.

#### Verify

- Hidden properties take no column or grid cell.
- Your submitted data still holds their values.

### Changed ids change the names a native form submits

- packages: `@rjsf/core`, `@rjsf/antd`, `@rjsf/chakra-ui`, `@rjsf/mantine`, `@rjsf/mui`
- uses: `form-props`
- schema: `any`
- affects: `data`
- related: [ids-cant-collide-or-split-an-id-list](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ids-cant-collide-or-split-an-id-list.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ids-change-native-form-field-names.md

A control's `name` is its id, so every control whose id changed in v7 posts under the new id and reading the v6 name returns `null`. Read the v7 names from `FormData` and on your server, or set a `nameGenerator`.

#### Detect

- In your code or tests: `FormData.get(…)`, `form.elements.namedItem(…)` or a `[name=…]` selector using a v6 id for a field whose property name the escaping changes, such as `root_first name`.
- The same for an `AltDateWidget` date part, a nested `anyOf`/`oneOf` option selector, or the key input of an additional property in `@rjsf/antd`, `@rjsf/chakra-ui`, `@rjsf/mantine` or `@rjsf/mui` (`root_foo-key` in v6).
- On your server: code reading those names from a native form post.
- Your `Form` sets no `nameGenerator`.

#### Change

Every field's control takes its id as its `name`, unless the form sets a `nameGenerator`. A field whose property name holds whitespace or punctuation, begins or ends with `_`, holds `__` or `-_`, ends with `-`, or is `''` posts under its new id, so `FormData.get('root_first name')`, or server code reading the v6 name, gets `null`. A date part, a nested option selector and the key input in the themes listed above post under their new ids too. [Some rendered ids change so they cannot collide or split an id list](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ids-cant-collide-or-split-an-id-list.md) lists the new ids.

```diff
-formData.get('root_first name');
-formData.get('root_when_year');
+formData.get('root_first-_20name');
+formData.get('root_when__year');
```

#### Verify

- A native submit of a form with those fields posts every value under the name your code or server reads.
- No lookup by `name` returns `null` for a field that is on the page.

### Keywords beside a $ref are merged with its target as an allOf

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `form`
- schema: `refs`, `defaults`
- affects: `data`, `appearance`
- related: [recursive-ref-defaults-stop-at-the-cycle](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/recursive-ref-defaults-stop-at-the-cycle.md), [option-scoring-reads-options-as-json-schema](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/option-scoring-reads-options-as-json-schema.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/keywords-beside-a-ref-merge-as-an-allof.md

Keywords beside a `$ref` used to override its target keyword by keyword, and are now merged with the target as an `allOf` under every draft. Expect the target's fields, `required` and defaults to apply too, or write the field without the `$ref`.

#### Detect

- In your schema: an object holding `$ref` and also `properties`, `required`, `items`, `type`, `enum` or another keyword that asserts something, such as `cat: { $ref: Pet, properties: { meow: … } }`, including one reached through another `$ref`.
- In your schema: `{ $ref: …, default: … }` where the target declares a `default` too, inside a recursive definition, an alias definition, a draft-07 tuple `items`, `additionalItems` or an `anyOf`/`oneOf` option.
- On the rendered page: such a field now also renders the fields of the schema the `$ref` names, and that schema's `required` applies.
- In your form data: the defaults and the output of `omitExtraData`/`liveOmit` now include the target's properties.

#### Change

A `$ref` with keywords beside it is read as JSON Schema reads it, under every draft, in the form, the defaults, option scoring and `omitExtraData()`: as the `allOf` of those keywords and of the schema the `$ref` names. Before, the keywords beside a field's own `$ref` overrode the schema it names keyword by keyword under every draft, and under draft-07 and earlier a `$ref` reached through another `$ref` dropped the keywords beside it.

With `Pet = { type: 'object', properties: { name: { type: 'string', default: 'n' } }, required: ['name'] }` and `cat: { $ref: Pet, properties: { meow: { type: 'string', default: 'm' } } }`:

- the form renders `root_cat_meow` beside `root_cat_name`, where it rendered `root_cat_meow` alone, and `Pet`'s `required` applies to `cat`;
- the defaults are `{ cat: { meow: 'm', name: 'n' } }`, where they were `{ cat: { meow: 'm' } }`. The keywords beside a `$ref` are no `allOf` the schema declares, so they are filled whatever the `allOf` defaults behavior;
- `omitExtraData()`, which the `omitExtraData` and `liveOmit` props run, keeps `{ cat: { name: 'x', meow: 'y' } }` of the data `{ cat: { name: 'x', meow: 'y', z: 1 } }`, where it kept `{ cat: { meow: 'y' } }`.

The same holds where another `$ref` reaches such a `$ref`, as `v: { $ref: M }` reaches `M = { $ref: O, properties: { b: { type: 'string', default: 'b' } } }` with `O = { properties: { a: { type: 'string', default: 'a' } } }`. Under draft-07 the form renders `root_v_b` beside `root_v_a`, where it rendered `root_v_a` alone, and the defaults are `{ v: { b: 'b', a: 'a' } }`, where they were `{ v: { a: 'a' } }`. With the options `[{ type: 'object', properties: { a: { type: 'string' } } }, { $ref: M }]` and no selected option, `getClosestMatchingOption()` picks the second option for `{ b: 'y' }`, where with `@rjsf/validator-ajv8` and `@rjsf/validator-cfworker` it matched no option and returned the selected option, `-1` (`@rjsf/validator-ata` already picked the second). It picks the first for `{ a: 'y' }`, as before. The rest of option scoring is in [getFirstMatchingOption and getClosestMatchingOption match an option as JSON Schema reads it](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/option-scoring-reads-options-as-json-schema.md).

The keywords beside a recursive `$ref` apply at every level, as they do in the form. With `node = { properties: { name: { default: 'n' }, child: { $ref: node, properties: { own: { default: 'o' } } } } }` and a root `$ref` to `node`, the defaults were `{ name: 'n', child: { name: 'n', child: { own: 'o' } } }` and are `{ name: 'n', child: { own: 'o', name: 'n', child: { own: 'o' } } }`. Where that recursion stops is in [Defaults of a recursive $ref stop where the form shows Expand Cycle](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/recursive-ref-defaults-stop-at-the-cycle.md).

The keywords beside the `$ref` come first in the merge, so a field renders them first, and where both sides declare an annotation, theirs wins. A `customMergeAllOf` merges the two as it merges an `allOf`, in the form, the defaults, option scoring and `omitExtraData()` alike.

Annotations are read as before: a `$ref` whose only other keywords are `title`, `description`, `default`, `examples`, `readOnly`, `writeOnly`, `deprecated`, `$comment`, `$id`, `$anchor`, `$defs`, `definitions` and `$schema` reads as the schema it names, with the annotations beside it over its own. So `{ $ref: Status, default: 'active' }` defaults to `'active'` whatever `Status` declares. A `$ref` beside nothing but `$defs` now fills its target's defaults: with `$defs: { a: { $defs: { n: { type: 'number', default: 7 } }, $ref: '#/$defs/a/$defs/n' } }` and `properties: { l: { $ref: '#/$defs/a' } }`, the defaults are `{ l: 7 }` where they were `{}`.

A `default` beside a `$ref` overrides the referenced schema's wherever it stands, as it already did on a property, an array's `items` or the root. `{ properties: { status: { $ref: Status, default: 'active' } } }` with `Status = { type: 'string', default: 'draft' }` gives `{ status: 'active' }` before and after. With `s = { type: 'string', default: 'target' }`:

- In a recursion, `node = { properties: { v: { $ref: s, default: 'beside' }, child: { $ref: node } } }` and a root `$ref` to `node`: before `{ v: 'beside', child: { v: 'target' } }`, after `{ v: 'beside', child: { v: 'beside' } }`.
- Along a chain of aliases, with `alias = { $ref: s, default: 'alias' }` and `inner: { $ref: alias }`: before `{ inner: 'target' }`, after `{ inner: 'alias' }`.
- `computeDefaults()` on `{ $ref: s, default: 'beside' }`: before `'target'`, after `'beside'`.
- In a draft-07 tuple position, `arr: { type: 'array', items: [{ $ref: s, default: 'beside' }, { $ref: s }] }`: before `{ arr: ['target', 'target'] }`, after `{ arr: ['beside', 'target'] }`, and the form's first input shows `beside`.
- In `additionalItems`, `arr: { type: 'array', minItems: 2, items: [{ type: 'string' }], additionalItems: { $ref: s, default: 'beside' } }`: before `{ arr: [undefined, 'target'] }`, after `{ arr: [undefined, 'beside'] }`.

If you relied on the keywords beside a `$ref` replacing the target's, write the field without the `$ref`, or move what should not apply out of the target:

```diff
-cat: { $ref: '#/definitions/Pet', properties: { meow: { type: 'string' } } },
+cat: { type: 'object', properties: { meow: { type: 'string' } } },
```

If the target's `default` is the one you want, remove the `default` beside the `$ref`.

#### Verify

- The field renders the fields beside the `$ref` first, then the target's, and the target's `required` is enforced on submit.
- The defaults and the data `omitExtraData` keeps hold both sides' keys.
- Each field's initial value is the `default` written beside its `$ref`, at every depth.

### A list of choices with no default starts empty

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `form`, `form-props`, `utils-api`
- schema: `any-of-one-of`, `enums`, `defaults`
- affects: `data`, `experience`
- related: [const-as-defaults-skip-one-of-deprecated](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/const-as-defaults-skip-one-of-deprecated.md), [typeless-constant-options-render-a-select](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/typeless-constant-options-render-a-select.md), [constant-options-start-from-a-default-outside-them](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/constant-options-start-from-a-default-outside-them.md), [constant-options-start-from-an-ancestor-default-constant](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/constant-options-start-from-an-ancestor-default-constant.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/list-of-choices-with-no-default-starts-empty.md

A `oneOf`/`anyOf` of two or more constants with no `default` started on its first constant, and now starts empty, as an `enum` does; a required boolean starts at `false`. Give the field a `default`, or set `constAsDefaults: 'always'`.

#### Detect

- In your schema: a field whose `oneOf` or `anyOf` options are two or more constants, the titled way to write an `enum`, with no `default`, its own or one an ancestor's `default` gives it. That includes boolean, object and array constants, a list an `allOf` brings in, and such a field at the root, as an array item, a tuple position or an additional property.
- In your schema: a required boolean whose listed values leave out `false`, such as `{ "type": "boolean", "enum": [true] }`.
- In your form data: no value for that field, a `NaN`, or a `null` at the root or under `mergeDefaultsIntoFormData: 'useDefaultIfFormDataUndefined'`.
- On the rendered page: a select, radio group or checkbox that started on its first option now starts empty.

#### Change

Such a `oneOf` or `anyOf` started on its first constant, so an optional select nobody touched submitted the first option. It now starts empty, as an `enum` does, on the select's empty option ([#5944](https://github.com/rjsf-team/react-jsonschema-form/issues/5944)). With this schema and no `formData`, `getDefaultFormState()` and the form's starting data were `{ "color": "red" }` and are now `{}`:

```json
{
  "type": "object",
  "properties": {
    "color": {
      "type": "string",
      "oneOf": [
        { "const": "red", "title": "Red" },
        { "const": "green", "title": "Green" }
      ]
    }
  }
}
```

- The options are counted rather than their values, so a constant listed twice, such as `true` under two titles, is a list of two and starts empty too.
- Whatever control renders the list starts empty: a checkbox over boolean constants without titles starts unticked, and a radio group with none checked.
- A required field then fails validation until the user picks an option, and an array padded to its `minItems` gets empty rows, as for `enum` items.
- A `NaN` in the form data of such a field, or a `null` at the root or under `mergeDefaultsIntoFormData: 'useDefaultIfFormDataUndefined'`, which the first constant replaced, is now handled as for an `enum`. A required boolean whose listed values include `false` takes `false` in its place, as below, and any other field keeps it as it is.
- A `oneOf` or `anyOf` whose one option is a `const`, such as `[{ "const": "a" }]`, leaves nothing to choose and still starts on that constant. One whose one option is an `enum`, such as `[{ "enum": ["a"] }]`, still starts empty, as an `enum` does.
- A field's own `const` still fills, and so does the `const` of a property inside the option a field shows, such as a `kind` that tells object options apart. An `enum` still starts empty, however many values it lists.

A required boolean with such a list is left unpicked too, and then starts at `false`, as any required boolean does under [`requiredBooleanDefault`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/form-props#requiredbooleandefault), whatever control renders it. A required `{ "type": "boolean", "oneOf": [{ "const": true, "title": "Yes" }, { "const": false, "title": "No" }] }` started at `true` and now starts at `false`, its select on "No", or its checkbox unticked where the constants have no `title`. An optional one starts empty. To leave a required one unanswered until the user picks, set `requiredBooleanDefault` to `'skip'`.

A required boolean whose listed values leave out `false` is left empty instead, so validation reports it missing until the user picks. Its listed values are those of its `enum`, its `const`, either of them brought in by an `allOf` or by the branch its `if` takes, its list of constants, or, where its `oneOf`/`anyOf` options aren't all constants, the `enum`, `const` or list of constants of the option it starts on. A required `{ "type": "boolean", "enum": [true] }` started at `false` and now starts empty. So does a required `{ "type": ["boolean", "null"], "oneOf": [{ "const": true, "title": "Yes" }, { "const": null, "title": "N/A" }] }`, which started at `true`, and a required `{ "type": "boolean", "anyOf": [{ "enum": [true] }, { "title": "Any" }] }`, which starts on its first option and started at `false`. To keep the old data, make it the field's `default`, as `"default": false` for the `enum` and `"default": true` for the list. No `requiredBooleanDefault` value brings it back, since `'skip'` leaves every required boolean empty.

To start from a value again, make it the field's `default`:

```diff
 "color": {
   "type": "string",
+  "default": "red",
   "oneOf": [
```

To start every constant `oneOf` and `anyOf` of a form from its first constant, set [`constAsDefaults`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/form-props#constasdefaults) to `'always'`, which also lets a `const` replace a value the form data holds:

```diff
-<Form schema={schema} validator={validator} />
+<Form schema={schema} validator={validator} defaultFormStateBehavior={{ constAsDefaults: 'always' }} />
```

#### Verify

- An optional list of choices nobody touched is absent from the submitted data.
- Every required field the user can't change, such as a hidden (`ui:widget: 'hidden'`), `readOnly` or disabled one, has a `default`. It used to submit its first constant without the user seeing it. It now starts empty, and every submit fails with "must have required property", which the user has no way to fix.
- A required boolean starts at the value you expect, or empty where its listed values leave out `false`.

### Live validation and liveOmit run once per edit

- packages: `@rjsf/core`
- uses: `form-ref`, `form-props`
- schema: `any`
- affects: `data`, `experience`
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/live-validation-runs-for-every-edit.md

Live validation and `liveOmit` now run for every edit, where v6 validated a run of queued edits once. Make edits that belong together as one `setFieldValue()` call that replaces the whole value.

#### Detect

- Several `setFieldValue()` calls in one event in your code, on a form that sets `liveValidate` or `liveOmit`.
- Errors that show for a moment between those edits, or data that `liveOmit` drops after the first edit, on the rendered page.

#### Change

Live validation and `liveOmit` now run for every edit, where the v6 class validated a run of queued edits once. Several edits in one event still build on each other: each one reads the form's current value, so a second `setFieldValue()` keeps the first one's change. When the edits are one operation, replace the whole value in one call, so they are validated together:

```diff
-formRef.current.setFieldValue('city', 'Paris');
-formRef.current.setFieldValue('country', 'France');
+const data = formRef.current.getFormData();
+formRef.current.setFieldValue('', { ...data, city: 'Paris', country: 'France' });
```

#### Verify

- The combined edit is validated once, with no error from the state between the edits.
- The resulting data keeps every field the edits set.

### A non-object field's anyOf or oneOf option renders with its parent's keywords

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `form`
- schema: `any-of-one-of`, `arrays`, `type-lists`
- affects: `data`, `appearance`
- related: [any-of-one-of-field-labelled-once-by-its-template](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/any-of-one-of-field-labelled-once-by-its-template.md), [draft-04-boolean-exclusive-bounds-unsupported-in-options](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/draft-04-boolean-exclusive-bounds-unsupported-in-options.md), [option-switch-keeps-a-scalar-the-new-option-holds](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/option-switch-keeps-a-scalar-the-new-option-holds.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/non-object-option-inherits-field-keywords.md

The option of a non-object field used to inherit only `type` and `required`, and now inherits every value keyword such as `format`, `enum`, `items` and bounds. Check how those fields render, switch and default, and remove keywords you only meant for the field.

#### Detect

- Your schema has a field that is not an object, such as a string or an array, with `anyOf`/`oneOf` options and keywords beside them such as `format`, `enum`, `examples`, `readOnly`, `items`, `maxItems` or `minimum`.
- Your schema has a `type` list naming `object`, such as `['object', 'string']` or a nullable `['object', 'null']`, with an option of another type.
- On the rendered page, such a field now renders a different widget, such as a date input or a multi-select.

#### Change

A field with `anyOf`/`oneOf` options is rendered entirely by its selected option, unless it is an object, whose own `ObjectField` renders its properties beside the option. A `type` list naming `object` counts as an object only while the option shown can hold one, so an option of another type, a `null` option included, renders the whole field wherever `object` sits in the list ([#5725](https://github.com/rjsf-team/react-jsonschema-form/issues/5725)).

The option used to inherit only the field's `required` list and `type` ([#5359](https://github.com/rjsf-team/react-jsonschema-form/issues/5359)). It now inherits every keyword of the field that describes its value. So this schema, which rendered "Unsupported field schema ... Missing items definition.", now renders a multi-select, and a `format: 'date'` string with options now renders a date input:

```json
{
  "type": "array",
  "items": { "type": "string", "enum": ["a", "b"] },
  "uniqueItems": true,
  "oneOf": [{ "minItems": 1 }, { "maxItems": 1 }]
}
```

Where both the field and the option declare a keyword, the merge works like this:

- A bound both declare, such as `maxItems`, `maxLength` or `minimum`, keeps the stricter of the two: an option's `maxItems: 5` beside the field's `maxItems: 3` stops Add at three items, and switching to that option trims the array to three.
- An option's `true` subschema, such as `items: true`, leaves the field's subschema in place, a tuple included. A field's `false` subschema stays in place of the option's.
- An option's `items` schema beside the field's tuple applies to each of its positions and to the items past it, since it describes every item, and so does the field's `items` schema beside an option's tuple.
- An `enum` the option declares is its own list as it stands, since its `ui:enumNames` are read by position against it. A value the field's `enum` doesn't list stays, and validation rejects it.
- Two `required` lists ask for every name either does.
- A `not` of both is kept, and a conditional (`if`, `then` and `else` together) the option declares holds beside the field's. Two `pattern`s both hold, and a whole-number `multipleOf` is a multiple of both.
- A `type`, a `const` or a `format` both declare is the option's. An object `default` within a subschema is laid over the field's key by key.
- A subschema either declares through a `$ref`, such as `items: { "$ref": "#/$defs/short" }`, keeps the `$ref` beside the other's keywords, and the field meets the two once the `$ref` is resolved. Where both declare one, the two are kept as the entries of an `allOf`.

These are the rules a `then`, `else` or `dependencies` schema is met with its field by; see [A keyword in a then or else is met with the field's own](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/then-else-keywords-meet-the-fields-own.md).

The field's `title`, `description`, `deprecated` and `default` stay with the field. Its own template labels it whichever option is selected; see [An anyOf or oneOf field is labelled once by its own template](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/any-of-one-of-field-labelled-once-by-its-template.md).

Remove a keyword from the field, or move it into the options, where you didn't mean every option to have it. Bounds use the draft-06 numeric form; see [Draft-04 boolean exclusiveMinimum and exclusiveMaximum](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/draft-04-boolean-exclusive-bounds-unsupported-in-options.md).

#### Verify

- Switching options checks the value against the option as it renders, inherited keywords included, so an array whose options only limit its length keeps its items where it used to be cleared.
- A string, number or boolean is kept by a switch to an option that holds it, and dropped otherwise, as [An option switch keeps a scalar the new option holds](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/option-switch-keeps-a-scalar-the-new-option-holds.md) describes.
- A tuple keeps its items, each sanitized against the schema the selected option declares at its position, unless the selected option changes the type of a prefix position to one that can't hold its item, which clears the array. An item past them is dropped.
- An array the selected option has a `const` for is replaced with that `const` when it doesn't equal it, and one an option's `enum` of whole arrays doesn't list is cleared, unless the option switched away from declared the same `const` or `enum`.
- Where both options render the items alike, with the same uiSchema and a field per item, and the switch keeps the array's length, an item field's own errors stay with the item. An option that is a select over whole arrays, or one holding options of its own, drops them on a switch.
- `ui:required` is checked against the option as it renders: a `ui:required` field within the field's `items` is checked where an option's `items: true` leaves them in place, and one the field's `false` subschema forbids is not.
- Defaults are computed from the option as it renders. An option's `minItems: 1` beside the field's `minItems: 2` starts the form with two items, each holding the defaults of the field's `items`, whether the option is written in place or as a `$ref`, and a tuple's options add to the defaults of its positions.
- An option written as a `$ref` is followed only to the schema it names, so an `allOf` within it is still left to the `allOf` defaults behavior. One that inherits nothing from the field, such as the option of a typeless field, takes the field's `default` only when there is no data. One that inherits something takes the field's `default` beneath its data and its own `default`.
- A non-object field declaring both `anyOf` and `oneOf` renders only the `anyOf` option unless the `anyOf` is empty, so its defaults are that option's alone, where they used to include those of the selected `oneOf` option. An object field still adds both.
- An object that names no `type` but has `properties` now passes `object` on to options that name no type either, so they render as a typed object's options do where they rendered "Unsupported field schema ... Unknown field type undefined."

### A numeric field can hold a string in formData while it is edited

- packages: `@rjsf/core`, `@rjsf/bootstrap3`, `@rjsf/chakra-ui`, `@rjsf/daisyui`, `@rjsf/fluentui-rc`, `@rjsf/mui`, `@rjsf/react-bootstrap`, `@rjsf/shadcn`
- uses: `form-props`, `form-ref`
- schema: `numbers`
- affects: `data`, `code`
- related: [number-fields-render-text-input](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/number-fields-render-text-input.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/number-field-form-data-can-hold-a-string.md

A native number input reported an unparseable value as empty; the text input now leaves strings such as `1.2.3` or `-` in `formData`. Check the type before using a numeric field value from `onChange`, `getFormData()` or live errors.

#### Detect

- In your `onChange` handler, a `getFormData()` call or code reacting to `liveValidate` errors: arithmetic or formatting on a `number`/`integer` field's value without a `typeof` check.
- On the rendered page: typing `1.2.3` or a lone `-` into a numeric field puts that string into `formData`.

#### Change

`asNumber()` keeps the raw string when `Number()` can't parse it, so a half-typed `1.2.3` or a lone `-` stays in the field's slot while it is edited. RJSF's validation reports it as a type error, and the `pattern` blocks submitting it. Expect a string there:

```diff
-const onChange = ({ formData }: IChangeEvent<MyData>) => setTotal(formData.price * 2);
+const onChange = ({ formData }: IChangeEvent<MyData>) => {
+  if (typeof formData?.price === 'number') setTotal(formData.price * 2);
+};
```

A native number input, through `ui:options.inputType: 'number'` or the `updown` widget, reports an unparseable value as empty.

#### Verify

- Typing `-` into the field doesn't break your handler, and the field shows RJSF's type error until the value parses.

### An object const leaves out the defaults of keys it doesn't name

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `form`, `form-props`, `utils-api`
- schema: `defaults`, `enums`
- affects: `data`
- related: [object-const-wins-over-defaults-beneath-it](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/object-const-wins-over-defaults-beneath-it.md), [optional-object-filled-only-by-const-starts-behind-add](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/optional-object-filled-only-by-const-starts-behind-add.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/object-const-leaves-out-keys-it-doesnt-name.md

A key an object `const` doesn't name used to start with its `default`, giving data the `const` rejects; it now starts without it unless the data or the object's `ui:initialValue` holds it. Pass the key's value in `formData` to start with it.

#### Detect

- In your schema, an object `const`, on the field or an ancestor, beside a key it doesn't name that has a `default`: a declared property's, an `allOf` entry's, an `additionalProperties` default, a `default` of the object itself or of an object between it and the `const`, or the `false`, empty object or `minItems` items the form fills in for a boolean, object or array key it requires.
- In your tests or stored values, the starting data of such a form.
- In your code, a call to `getDefaultFormState()` with `includeUndefinedValues` on such an object, for a key it doesn't name with or without a default.

#### Change

An object `const` is the object's whole value. A key it doesn't name used to start with its default all the same, so the form started with data the `const` rejects. Such a key now starts without it, whoever declares the key and wherever its default comes from. With this schema, the form started as `{ "p": { "k": "a", "other": "O" } }` and now starts as `{ "p": { "k": "a" } }`:

```json
{
  "type": "object",
  "properties": {
    "p": {
      "type": "object",
      "const": { "k": "a" },
      "properties": { "k": { "type": "string" }, "other": { "type": "string", "default": "O" } }
    }
  }
}
```

A key the form data or the object's own `ui:initialValue` holds a value for is still kept. A `ui:initialValue` set on an ancestor of the object doesn't keep it; set it on the object itself. Where the object already differs from the `const` through those, the `const` rejects it either way, so its other keys start with their defaults as beside no `const`. That includes a key only an `anyOf`/`oneOf` option of the object declares, which 6.11.1 left out even then beside the object's own `const`.

To start the form with the key's default, pass it in `formData`:

```diff
- <Form schema={schema} validator={validator} />
+ <Form schema={schema} validator={validator} formData={{ p: { k: 'a', other: 'O' } }} />
```

#### Verify

- An object under a `const` starts with only the keys the `const` names, unless its data or its own `ui:initialValue` holds a value for others.
- `constAsDefaults: 'never'` still turns the `const` off, so every key starts with its default.
- A call to `getDefaultFormState()` with `includeUndefinedValues` no longer lists a key the `const` doesn't name, with or without a default, as `undefined`, which the `const` rejects as well.
- Under the Optional Data Controls, an optional object whose only other value was the default of a key its `const` doesn't name now starts behind its Add button.

### An object const wins over the defaults beneath it

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `form`, `form-props`
- schema: `defaults`, `enums`
- affects: `data`
- related: [optional-object-filled-only-by-const-starts-behind-add](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/optional-object-filled-only-by-const-starts-behind-add.md), [all-of-const-takes-precedence-under-const-as-defaults-always](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/all-of-const-takes-precedence-under-const-as-defaults-always.md), [object-const-leaves-out-keys-it-doesnt-name](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/object-const-leaves-out-keys-it-doesnt-name.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/object-const-wins-over-defaults-beneath-it.md

A key's own `default` used to win over an object `const` above it, starting the form with data the `const` rejects; the `const` now wins at any depth. Pass the key's value in `formData`, or set `constAsDefaults: 'never'`, to start with the default.

#### Detect

- In your schema, an object `const` whose keys have a `default` of their own: a declared property's, an `additionalProperties` or `patternProperties` default, or one nested deeper.
- In your tests or stored values, the starting data of such a form.

#### Change

Under the default `nestedDefaultsPrecedence: 'descendantWins'`, the key's own default won over the parent's `const`, so the form started with data the `const` rejects. The `const` now wins at any depth, whatever `nestedDefaultsPrecedence` says. A nested object also starts with the keys an ancestor's `const` names for it that it declares no property for. With this schema, the form started as `{ "a": 2 }` and now starts as `{ "a": 1 }`:

```json
{ "type": "object", "const": { "a": 1 }, "properties": { "a": { "type": "number", "default": 2 } } }
```

A key whose `type` can't hold the `const`'s value still starts with its own default.

Under `emptyObjectFields: 'populateRequiredDefaults'` or `'skipDefaults'`, a key that a `const` two or more levels up names is now set as well, required or not, as a key its parent's `const` names already was. With this schema, the form started as `{ "p": {} }` and now starts as `{ "p": { "a": 1 } }`:

```json
{
  "type": "object",
  "const": { "p": { "a": 1 } },
  "properties": { "p": { "type": "object", "properties": { "a": { "type": "number" } } } }
}
```

The value an ancestor's `const` gives a nested field also takes the place of the field's own defaults where they were built from its parts. A tuple whose `const` value is shorter than its `items` no longer gets the item defaults past it. With this schema, the form started as `{ "t": [1, 5] }` and now starts as `{ "t": [1] }`, as it already did with the `const` on `t` itself:

```json
{
  "type": "object",
  "const": { "t": [1] },
  "properties": {
    "t": { "type": "array", "items": [{ "type": "number" }, { "type": "number", "default": 5 }] }
  }
}
```

A nested object with `anyOf` or `oneOf` starts in the option the `const`'s value matches, without the defaults of keys only that option declares, unless the object already differs from the `const` through its data or its `ui:initialValue`. With this schema, the form started as `{ "o": { "kind": "x", "p": 1 } }` and now starts as `{ "o": { "kind": "y" } }`:

```json
{
  "type": "object",
  "const": { "o": { "kind": "y" } },
  "properties": {
    "o": {
      "type": "object",
      "oneOf": [
        { "properties": { "kind": { "const": "x" }, "p": { "type": "number", "default": 1 } } },
        { "properties": { "kind": { "const": "y" }, "q": { "type": "number", "default": 2 } } }
      ]
    }
  }
}
```

To start the form with the key's default, pass it in `formData`, or set [`constAsDefaults`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/form-props#constasdefaults) to `'never'`:

```diff
- <Form schema={schema} validator={validator} />
+ <Form schema={schema} validator={validator} formData={{ a: 2 }} />
```

#### Verify

- The form starts with the values the `const` names, at every depth.
- `constAsDefaults: 'never'` still turns the `const` off, and form data still wins over it.

### omitExtraData drops a declared key a false pattern matches

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `form-props`, `utils-api`
- schema: `additional-properties`
- affects: `data`
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/omit-extra-data-drops-keys-a-false-pattern-matches.md

`omitExtraData()` kept the data of a key its object declares under `properties` where a `patternProperties` entry of `false` matches the key too, and now drops it, as no value of the key passes validation. Update expected data.

#### Detect

- An object whose `patternProperties` holds a pattern mapped to `false`.
- A key of its `properties` that the pattern matches.

#### Change

A key that a `false` pattern matches fails validation whatever its value, even where `properties` declares it, as both keywords apply to the key. `retrieveSchema()` already reads such a key as one no value meets, and `omitExtraData()` now drops its data, as it drops a property declared `false` or `{ not: {} }`. Before, it kept the data.

```ts
import { createSchemaUtils } from '@rjsf/utils';
import type { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  type: 'object',
  properties: { a: { type: 'string' }, x_1: { type: 'string' } },
  patternProperties: { '^x_': false },
};
createSchemaUtils({ validator }, schema).omitExtraData(schema, { a: 'k', x_1: 'v' });
// Before: { a: 'k', x_1: 'v' }
// After: { a: 'k' }
```

To keep the key, narrow the pattern so it doesn't match it, or remove the key from `properties` if it isn't meant to hold data.

#### Verify

- The keys the `false` pattern doesn't match are kept as before.

### omitExtraData drops the keys an untyped option property renders no field for

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `form-props`, `utils-api`
- schema: `any-of-one-of`
- affects: `data`
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/omit-extra-data-drops-keys-no-untyped-option-property-renders.md

`omitExtraData()` kept the keys of an object property that an `anyOf`/`oneOf` option redeclares with no type, such as `{}` or `true`, though no field renders them, and now drops them. Update expected data.

#### Detect

- An object with an `anyOf`/`oneOf` option that redeclares one of the object's object properties.
- The option's schema for that property names no type: `{}`, `true`, a list's `items` alone, or only annotations such as `description`.
- Data holding keys in that property that the object's own schema for it doesn't declare.

#### Change

The form renders the property through the object's own field, and renders nothing, or an unsupported field, for the option's schema of it. `omitExtraData()` now keeps what the object's field keeps of it, as it already did for a list property. Before, the option's schema kept the whole value, so the keys no field renders were kept.

```ts
import { createSchemaUtils } from '@rjsf/utils';
import type { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  type: 'object',
  properties: { o: { type: 'object', properties: { a: { type: 'number' } } } },
  oneOf: [{ properties: { o: {}, tag: { type: 'string' } } }],
};
createSchemaUtils({ validator }, schema).omitExtraData(schema, { o: { a: 1, b: 2 }, tag: 't' });
// Before: { o: { a: 1, b: 2 }, tag: 't' }
// After: { o: { a: 1 }, tag: 't' }
```

To keep the keys, declare them in the object's schema for the property, or give the option's schema a type and `properties` that declare them.

#### Verify

- The keys the object's schema for the property declares are kept as before.
- An option property with a type keeps the keys its own `properties` declare.

### omitExtraData keeps the whole value of an option holding an object const

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `form-props`, `utils-api`
- schema: `any-of-one-of`
- affects: `data`
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/omit-extra-data-keeps-a-const-option-value-whole.md

`omitExtraData()` dropped the keys of an `anyOf`/`oneOf` option's object `const` that the field beside it doesn't declare, and now keeps the value whole. Update expected data.

#### Detect

- `Form` with the `omitExtraData` prop, or a call to `omitExtraData()` or `SchemaUtils.omitExtraData()`.
- An object with `anyOf` or `oneOf` options where an option holds a `const` that is an object.
- Data matching that `const`, holding keys the object beside the options doesn't declare.

#### Change

An option holding an object `const` accepts that value whole, so `omitExtraData()` keeps the value whole where the field shows the option. Before, it dropped the keys the object beside the options doesn't declare, which left a value the `const` rejects.

```ts
import { createSchemaUtils } from '@rjsf/utils';
import type { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  type: 'object',
  properties: { k: { type: 'string' } },
  oneOf: [{ const: { k: 'a', x: 1 } }, { properties: { b: { type: 'string' } }, required: ['b'] }],
};
createSchemaUtils({ validator }, schema).omitExtraData(schema, { k: 'a', x: 1 });
// Before: { k: 'a' }
// After: { k: 'a', x: 1 }
```

Update tests and submit handlers that expect the keys to be gone.

#### Verify

- The omitted data still validates against the option the field shows.

### omitExtraData keeps an optional object whose required key comes from a merged schema

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `form-props`, `utils-api`
- schema: `any-of-one-of`, `defaults`
- affects: `data`
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/omit-extra-data-keeps-objects-a-merged-required-names.md

`omitExtraData()` dropped an optional object holding only empty values unless its own `required` named one, and now keeps it where an `allOf` entry, `then`/`else`, `dependencies`/`dependentSchemas` entry or the shown option requires one. Update expected data.

#### Detect

- `Form` with the `omitExtraData` prop, or a call to `omitExtraData()` or `SchemaUtils.omitExtraData()`.
- An optional object property whose `required` comes from an `allOf` entry, a `then`/`else`, a `dependencies` or `dependentSchemas` entry, or the `anyOf`/`oneOf` option the field shows, rather than from the object itself.
- Data where that object holds only empty values, such as `{ inner: { c: '' } }`.

#### Change

`omitExtraData()` reads the `required` of an object as the field renders it, with its `allOf` entries, the `then`/`else` and `dependencies` entries the data applies, and its shown option merged in. An optional object holding only empty values is kept when that `required` names one of them, as it already was when the object's own `required` did. Before, a `required` from any of those merged schemas was not read, so the object was dropped.

```ts
import { createSchemaUtils } from '@rjsf/utils';
import type { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  type: 'object',
  properties: {
    inner: { type: 'object', properties: { c: { type: 'string' } }, allOf: [{ required: ['c'] }] },
  },
};
createSchemaUtils({ validator }, schema).omitExtraData(schema, { inner: { c: '' } });
// Before: {}
// After: { inner: { c: '' } }
```

Update tests and submit handlers that expect the object to be gone.

#### Verify

- An optional object of empty values whose own `required` names none of them, and no merged schema's does, is still dropped.
- The kept object validates as it did before the omit.

### omitExtraData without a fieldState picks the option a field shows for the data

- packages: `@rjsf/utils`
- uses: `utils-api`
- schema: `any-of-one-of`, `additional-properties`
- affects: `data`
- codemod: `signatures`
- related: [ui-required-and-omit-extra-data-read-option-on-screen](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ui-required-and-omit-extra-data-read-option-on-screen.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/omit-extra-data-picks-the-option-a-field-shows.md

Called without a `fieldState`, `omitExtraData()` picked an `anyOf`/`oneOf` option with its `additionalProperties: false` relaxed, and now picks the one a field shows for the data. Update expected data, or pass a `fieldState`.

#### Detect

- In your code or tests, a call to `omitExtraData()` or `SchemaUtils.omitExtraData()` without its `fieldState` argument. `Form` always passes one, so its `omitExtraData` and `liveOmit` props aren't affected.
- In your schema, `anyOf` or `oneOf` options where one sets `additionalProperties: false`, and data holding a key that option forbids.

#### Change

Without a `fieldState`, `omitExtraData()` picks the option a field mounting on the data shows: the one `getClosestMatchingOption()` picks among the options as the field retrieves them for the data. Where that retrieval rebuilds the list, as an `allOf` or a `then` holding options of its own does, that can be another option than its pick among the options as written. Before, it scored the options with their `additionalProperties: false` relaxed, so a key the option forbids didn't count against it, and it could keep the data of an option the form wouldn't show.

```ts
import { createSchemaUtils } from '@rjsf/utils';
import type { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  type: 'object',
  oneOf: [
    { properties: { a: { type: 'string' }, b: { type: 'string' } }, additionalProperties: false },
    { properties: { a: { type: 'string' }, d: { type: 'string' } }, required: ['d'] },
  ],
};
createSchemaUtils({ validator }, schema).omitExtraData(schema, { a: 'x', b: 'y', d: 'w', z: 1 });
// Before: { a: 'x', b: 'y' }, the first option's keys
// After: { a: 'x', d: 'w' }, the keys of the second option, which the data matches and a field shows
```

Update tests that expect the old data. To omit by the option the user picked, pass the form's `fieldState`, as `Form` does.

#### Verify

- `omitExtraData()` keeps the keys of the option `getClosestMatchingOption()` returns for the same data and options.
- With a `fieldState`, the option it says the field shows decides, as before.

### omitExtraData drops the keys a pattern's schema for an untyped property doesn't declare

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `form-props`, `utils-api`
- schema: `additional-properties`
- affects: `data`
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/omit-extra-data-prunes-an-untyped-property-a-pattern-types.md

`omitExtraData()` kept the whole value of a property declared with no type, such as `{}`, where a `patternProperties` entry matching it declares an object, though only its fields render, and now drops the keys it doesn't declare. Update expected data.

#### Detect

- An object property declared with no type: `{}`, `true`, or only annotations such as `description`.
- A `patternProperties` entry of the same object matching the property's name, whose schema is an object with `properties`.
- Data holding keys in that property that the pattern's schema doesn't declare.

#### Change

The form renders the property by the merge of its declaration and the pattern, so only the fields the pattern's object declares. `omitExtraData()` now keeps what that field keeps, as it does for a property declared with a type. Before, the untyped declaration kept the whole value, so the keys no field renders were kept.

```ts
import { createSchemaUtils } from '@rjsf/utils';
import type { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  type: 'object',
  properties: {
    p: {
      type: 'object',
      properties: { q: {} },
      patternProperties: { '^q': { type: 'object', properties: { r: { type: 'string' } } } },
    },
  },
};
createSchemaUtils({ validator }, schema).omitExtraData(schema, { p: { q: { r: 'x', z: 'y' } } });
// Before: { p: { q: { r: 'x', z: 'y' } } }
// After: { p: { q: { r: 'x' } } }
```

To keep the keys, declare them in the pattern's schema, or give the property a schema of its own that declares them.

#### Verify

- The keys the pattern's schema declares are kept as before.
- A property declared with a type keeps the keys its own `properties` declare.

### omitExtraData prunes an object property only a branch declares

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `form-props`, `utils-api`
- schema: `defaults`, `additional-properties`
- affects: `data`
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/omit-extra-data-prunes-objects-only-a-branch-declares.md

`omitExtraData()` kept the whole value of a property only a `then`, `else` or `dependencies` schema declares as an object, where its parent takes extra keys or declares it untyped, and now drops the keys that object doesn't declare. Update expected data.

#### Detect

- A property that only a `then`, an `else` or a `dependencies` schema declares as an object, where either:
  - the object holding it takes extra keys, such as with `additionalProperties: true`, and doesn't declare the property itself; or
  - the object holding it declares the property with no type, such as `{}` or `true`.
- Data that holds keys in that property's value which the branch's object doesn't name in its `properties`.

#### Change

The form renders such a property through the object the branch declares, with a field for each key its `properties` name and none for the others. `omitExtraData()` now keeps what those fields render, as it does for a property the parent declares itself. Before, it kept the property's whole value, as an extra key of the parent.

```ts
import { createSchemaUtils } from '@rjsf/utils';
import type { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  type: 'object',
  additionalProperties: true,
  properties: { k: { type: 'string' } },
  if: { properties: { k: { const: 'a' } } },
  then: { properties: { c: { type: 'object', properties: { a: { type: 'string' } } } } },
};
createSchemaUtils({ validator }, schema).omitExtraData(schema, { k: 'a', c: { a: 'x', z: 1 } });
// Before: { k: 'a', c: { a: 'x', z: 1 } }
// After: { k: 'a', c: { a: 'x' } }
```

The same happens where the parent declares `c: {}` and takes no extra keys. A key the branch's object lists in `required` is kept.

To keep the keys, declare them in the branch's object, or give that object `additionalProperties: true`.

#### Verify

- The keys the branch's object declares are kept as before.
- A property only a branch declares as an array, or under a parent that takes no extra keys, was pruned before too and is unchanged.

### A submit with omitExtraData keeps the trimmed data as the form data

- packages: `@rjsf/core`
- uses: `form-props`
- schema: `additional-properties`
- affects: `data`
- codemod: `form-props`
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/omit-extra-data-submit-keeps-the-omitted-data.md

With `omitExtraData`, a submit now passes the data with its extra fields removed to `onSubmit` and also keeps that trimmed data as the form's data. Stop expecting the extra fields to remain in the form after a submit.

#### Detect

- `omitExtraData` passed to `Form` in your code.
- Code or tests that read the form's data after a submit, for example through `getFormData()` or the next `onChange`, and expect fields outside the schema to still be there.

#### Change

A submit with `omitExtraData` keeps the trimmed data as the form's data, the same data `onSubmit` receives. If you need the extra fields after a submit, keep your own copy of them before submitting and merge them back where you use them.

#### Verify

- After a submit, the form's data equals the `formData` `onSubmit` received.
- Tests that read the data after a submit expect the extra fields to be gone.

### An option both lists hold is offered alone

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `form`, `ui-schema`, `utils-api`
- schema: `any-of-one-of`, `defaults`
- affects: `data`, `code`, `experience`
- related: [then-else-option-list-merges-with-field-options](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/then-else-option-list-merges-with-field-options.md), [ui-schema-option-entries-describe-own-options-with-all-of](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ui-schema-option-entries-describe-own-options-with-all-of.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/option-both-lists-hold-is-offered-alone.md

An option a field's own `oneOf`/`anyOf` and an `allOf`, `then` or `else` list both hold used to be merged with every other option, and now is offered alone. Rewrite option indexes for the options left, or list a merged option yourself.

#### Detect

- In your schema: a field with a `oneOf` or `anyOf` of its own beside an `allOf` entry, a `then` or an `else` whose list under the same keyword holds an option equal to one of the field's but for its annotations, without a `customMergeAllOf`.
- In your schema: a field whose lists sit only in `allOf` entries, with an option two of them hold.
- In your schema: options of the field's list and of an `allOf` entry's, `then`'s or `else`'s list that each hold an `anyOf` or `oneOf` sharing an option.
- In your `uiSchema` or stored data: `oneOf`/`anyOf` entries past the field's own options, or a stored `selectedOption` index, for such a field.
- In your code or tests: `retrieveSchema()` or `getDefaultFormState()` results for such a field, or assertions on the options its selector shows.
- On the rendered page: the selector offers fewer options than before, and a repeated list offers its options once.

#### Change

Before, `retrieveSchema()` merged that option with each option of the other list, and each of the other list's options with it, as 6.x did for an `allOf`: `oneOf: [A, B]` beside `allOf: [{ oneOf: [A, B] }]` gave `[A, A×B, B×A, B]`.

Now, under `oneOf`, an option both lists hold pairs only with itself, since data meeting it and another option fails the list holding both. Under `anyOf`, an option built from every option another was built from, and more, is left out, since data meeting it meets that other too. With three or more lists this keeps each option the data needs from every list ([#5953](https://github.com/rjsf-team/react-jsonschema-form/issues/5953)).

So a repeated list is offered as written, `[A, B]`, a list narrowed to `[A]` offers `[A]`, and an option index such as a stored `selectedOption` or a `uiSchema.anyOf` entry past the field's own options points at a different option or none. `getDefaultFormState()` starts a field with no value whose list an `allOf` entry narrows at the first option the entry leaves, where it started at the first of the field's own list, which the form may no longer offer. A list of constants narrowed to several starts unpicked, and one narrowed to a single constant fills it, as a list of one does, so an optional `oneOf: [a, b]` narrowed to `[b]` now starts at `b`. A list of object constants narrowed to one still starts empty.

A list an option of each list holds, such as an `anyOf` in each, is narrowed the same way inside the pair they build, so `anyOf: [P, Q]` and `anyOf: [P, S]` offer `[P, Q×S]` where they offered four options, and `omitExtraData` keeps only the keys of the one shown. Those options are built by a merge, as the outer pairs are, so a pick among them that ties with another where the data is matched again, as after `reset()` or `setFieldValue()`, stands only where it ranks as well, see [`getClosestMatchingOption()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#getclosestmatchingoptiont--unknown-s-extends-strictrjsfschema--rjsfschema-f-extends-formcontexttype--formcontexttype): with `anyOf: [P, Q]` and `anyOf: [S, T]`, a pick of `Q, S` for data holding only `S`'s key goes to `P, S` where `Q` requires a key ([#5979](https://github.com/rjsf-team/react-jsonschema-form/issues/5979)).

A field whose lists sit only in `allOf` entries is narrowed the same way. It has no list of its own, so its `uiSchema.oneOf`/`anyOf` entries describe the options left by position and have to be rewritten for them.

```ts skip-check
const A: RJSFSchema = { title: 'A', properties: { a: { type: 'string' } } };
const B: RJSFSchema = { title: 'B', properties: { b: { type: 'string' } } };
const C: RJSFSchema = { title: 'C', properties: { c: { type: 'string' } } };
const schema: RJSFSchema = { type: 'object', anyOf: [A, B], allOf: [{ anyOf: [A, C] }] };
createSchemaUtils(context, schema).retrieveSchema(schema).anyOf.map((option) => Object.keys(option.properties));
// Before: [['a'], ['a', 'c'], ['b', 'a'], ['b', 'c']]. After: [['a'], ['b', 'c']]
```

To keep offering an option merged with another, give the merged option its own entry in one of the lists:

```diff
-const schema: RJSFSchema = { type: 'object', anyOf: [A, B], allOf: [{ anyOf: [A, C] }] };
+const schema: RJSFSchema = { type: 'object', anyOf: [A, B, { allOf: [A, C] }], allOf: [{ anyOf: [A, C] }] };
```

See [`oneOf`, `anyOf`, and `allOf`](https://rjsf-team.github.io/react-jsonschema-form/docs/json-schema/oneof#allof) for how merged options are built and labelled.

#### Verify

- The selector offers the options you expect, and each `uiSchema.oneOf`/`anyOf` entry and stored option index names the option you meant.
- A field with no value opens on the option you expect, and a narrowed list of constants starts empty or filled as described above.

### getFirstMatchingOption and getClosestMatchingOption match an option as JSON Schema reads it

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `form`, `utils-api`
- schema: `any-of-one-of`, `refs`
- affects: `data`, `code`
- related: [keywords-beside-a-ref-merge-as-an-allof](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/keywords-beside-a-ref-merge-as-an-allof.md), [dependency-oneof-option-matched-through-allof](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/dependency-oneof-option-matched-through-allof.md), [removed-option-scoring-and-root-schema-utils](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/removed-option-scoring-and-root-schema-utils.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/option-scoring-reads-options-as-json-schema.md

Option matching now reads an option's `$ref`, `allOf`, `then`/`else` and `dependencies`, and drops their `required` when they declare `properties`, so existing data can select another option. Check the option your data selects and reorder options to fit.

#### Detect

- In your schema: `anyOf`/`oneOf` options that are `{ $ref: … }` or `{ allOf: [ … ] }`, or that declare `required` or properties through a `$ref`, `allOf`, `then`/`else` or `dependencies`.
- In your code: `getFirstMatchingOption(`, `getClosestMatchingOption(` or `omitExtraData(`, or a `transformChange` prop that rewrites an option switch.
- On the rendered page: a different option is selected for existing form data.

#### Change

`getFirstMatchingOption()` and `getClosestMatchingOption()` match an option as JSON Schema reads it, and check in JavaScript that the data holds a key the option declares: a key named by its `properties` or `patternProperties`, or by those of its `$ref` target, its `allOf` entries, its `then`/`else` and its `dependencies` schemas. Where something in that scope declares `properties`, scoring drops every `required` in the scope, and every `dependencies` entry listing names, so a user who has yet to fill in a required key is still matched to the option. Before, it dropped only the option's own `required`, and only when the option itself declared `properties`.

An option whose scope declares no `properties`, as in the "at least one of" pattern, is matched by its `required` as before:

```ts skip-check
const rootSchema: RJSFSchema = {
  type: 'object',
  properties: { email: { type: 'string' }, phone: { type: 'string' } },
  oneOf: [{ title: 'By email', required: ['email'] }, { title: 'By phone', required: ['phone'] }],
};
createSchemaUtils(context, rootSchema).getFirstMatchingOption({ phone: '1' }, rootSchema.oneOf);
// before and after: 1
```

An option written as a `$ref`, or composed with `allOf`, is now matched as one written out in place is:

```ts skip-check
const rootSchema: RJSFSchema = {
  definitions: {
    A: { type: 'object', properties: { a: { type: 'number' } } },
    B: { type: 'object', properties: { b: { type: 'number' } } },
    Base: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
  },
};
const schemaUtils = createSchemaUtils(context, rootSchema);
schemaUtils.getFirstMatchingOption({ b: 1 }, [{ $ref: '#/definitions/A' }, { $ref: '#/definitions/B' }]);
// before: 0, the first option matching any object; after: 1
schemaUtils.getFirstMatchingOption({ kind: 'x' }, [
  { type: 'object', properties: { kind: { const: 'y' } } },
  { allOf: [{ $ref: '#/definitions/Base' }], properties: { kind: { const: 'x' } } },
]);
// before: 0, since Base's `required` failed the second option; after: 1
```

`getClosestMatchingOption()` and `omitExtraData()` resolve only an option's own `$ref` and leave the ones below it to the validator. `getClosestMatchingOption()` scores a property written as a `$ref` as the definition it names, as far as the form data reaches, whether or not the `$ref` is recursive, resolving each `$ref` it follows in the resource of the declaration holding it.

Where an option's own `then` overrides a keyword when the form renders it, scoring now holds the data to both, as validating the whole form on submit already did. When `transformChange` rewrites an option switch, `MultiSchemaField` checks the data against the option it keeps, read the same way.

`getOptionMatchingSimpleDiscriminator()` and `relaxOptionsForScoring()` are removed, since option scoring no longer calls them; see [getOptionMatchingSimpleDiscriminator, isRootSchema, relaxOptionsForScoring and schemaHasNestedConditional are removed](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/removed-option-scoring-and-root-schema-utils.md) for what to call instead. Keywords written beside an option's `$ref` are matched too; see [Keywords beside a $ref are merged with its target as an allOf](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/keywords-beside-a-ref-merge-as-an-allof.md).

If an option order relied on the old matching to pick an earlier option, reorder the options or make each option's declared keys tell them apart.

#### Verify

- Existing data selects the option that the same option written out in place would select.
- A user who has not yet filled a required key of an option's `allOf` or `$ref` target stays on that option.

### A switch between options keeps a scalar the new option holds

- packages: `@rjsf/core`
- uses: `form`, `form-props`
- schema: `any-of-one-of`, `defaults`
- affects: `data`
- related: [sanitize-keeps-or-drops-values-by-field-tree](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/sanitize-keeps-or-drops-values-by-field-tree.md), [option-switch-keeps-keys-the-new-option-takes](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/option-switch-keeps-keys-the-new-option-takes.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/option-switch-keeps-a-scalar-the-new-option-holds.md

Switching a string, number or boolean field's `anyOf`/`oneOf` option cleared its value, and now keeps a value the new option holds, as it keeps an array. Update tests and stored values that expect the value cleared or replaced.

#### Detect

- In your schema: a string, number or boolean field with `anyOf` or `oneOf` options that each describe the value, such as options that differ in `minLength`, `maximum` or `default`.
- In your tests: a switch between such options that expects the value cleared or replaced with the new option's `default`.

#### Change

A switch between options keeps a string, number or boolean the new option holds, as it keeps an array ([#5944](https://github.com/rjsf-team/react-jsonschema-form/issues/5944)). With `s: { type: 'string', anyOf: [{ title: 'Short', maxLength: 10 }, { title: 'Long', minLength: 2, default: 'long' }] }` and the data `{ s: 'abcd' }`, select `Long`. Before: `{ s: 'long' }`. After: `{ s: 'abcd' }`.

- A value the new option's type can't hold, or its `const` or `enum` leaves out, is dropped.
- A value that is still the old option's `default`, `const` or only `enum` value takes the new option's `default` or `const`. Where that option declares neither, the value stays if the option's `enum` or constant options list it, and is dropped otherwise.
- A `readOnly` option with a `default` or `const` takes it, as before.

Update the tests and stored values that expect the value cleared or replaced with the new option's `default`.

#### Verify

- After a switch, the field holds the value the user typed where the new option accepts it, and the new option's `default` where the value was the old option's.

### Switching an anyOf or oneOf option keeps the keys the new option takes

- packages: `@rjsf/core`
- uses: `form`
- schema: `any-of-one-of`, `additional-properties`
- affects: `data`
- related: [sanitize-keeps-or-drops-values-by-field-tree](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/sanitize-keeps-or-drops-values-by-field-tree.md), [selected-option-stays-while-you-type](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/selected-option-stays-while-you-type.md), [option-switch-keeps-a-scalar-the-new-option-holds](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/option-switch-keeps-a-scalar-the-new-option-holds.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/option-switch-keeps-keys-the-new-option-takes.md

Switching an `anyOf`/`oneOf` option now keeps or drops each key by the same field-tree diff as any other change, so saved data can reopen on the old option. Give the options a `const` property or a `discriminator`.

#### Detect

- Your schema has object `anyOf`/`oneOf` options told apart only by the properties they declare, or an option that declares no `properties`.
- Tests that switch options and assert the data afterwards.
- On the rendered page: data saved after a switch reopens, through `initialFormData`, `formData` or `reset()`, on the option the user switched away from.

#### Change

A switch through the option selector leaves each key the data held to the same diff that sanitizes any other change (see [Form keeps or drops a value by comparing the field trees before and after a change](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/sanitize-keeps-or-drops-values-by-field-tree.md)). It judges the key against the old option and the whole form's defaults, so a switch keeps and drops what a branch does.

- A key both options declare is judged the same way, so its clear stays where the defaults fill it alike under both options, a `default` the field or an outer `anyOf`/`oneOf` declares included ([#5824](https://github.com/rjsf-team/react-jsonschema-form/issues/5824)).
- The object's extra keys are described by the new option's `additionalProperties` joined to its own. An option with `additionalProperties: false` drops the property, and one whose extra keys have a schema of their own, as `{ type: 'string' }`, keeps a value that schema's constraints take, as a branch does.
- A switch to an option declaring no `properties` no longer clears the object. It keeps the object's own fields and extra keys, whether or not the object takes extra keys and whether or not such a property stays.

The kept key can make the data match the old option again. Data loaded through `initialFormData`, `formData` or `reset()` opens on the first option it matches, so with options told apart only by the properties they declare it can open on the old one. Give each option a `const` property, or the schema a `discriminator`, for the data to open on the option the user chose:

```diff
 oneOf: [
-  { title: 'Card', properties: { number: { type: 'string' } } },
-  { title: 'Bank', properties: { iban: { type: 'string' } } },
+  { title: 'Card', properties: { kind: { const: 'card' }, number: { type: 'string' } }, required: ['kind'] },
+  { title: 'Bank', properties: { kind: { const: 'bank' }, iban: { type: 'string' } }, required: ['kind'] },
 ]
```

#### Verify

- Saved data reopens on the option the user chose.
- Switching options drops only the keys the new option doesn't take.

### An optional object only an object const fills starts behind its Add button

- packages: `@rjsf/core`
- uses: `ui-schema`
- schema: `enums`, `defaults`
- affects: `data`, `appearance`
- related: [optional-data-controls-read-typeless-options-as-field-type](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/optional-data-controls-read-typeless-options-as-field-type.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/optional-object-filled-only-by-const-starts-behind-add.md

Under the Optional Data Controls, an optional object whose only value is an object `const` used to start filled with it, and now starts behind Add and out of the data. Give it a `default` holding the `const`, or list it in its parent's `required`.

#### Detect

- Your `enableOptionalDataFieldForType` names `object`.
- An optional object in your schema gets its only value from an object `const`: its own, an `allOf` member's or that of the `anyOf`/`oneOf` option it shows.
- The form's initial data, in tests or `onChange`, no longer holds that object. With this schema the form started as `{ "x": { "a": 2 } }` and now starts as `{}`:

```json
{
  "type": "object",
  "properties": { "x": { "type": "object", "const": { "a": 2 }, "properties": { "a": { "type": "number" } } } }
}
```

#### Change

The object now starts behind its Add button and stays out of the form data, as an object nothing fills does. The `const` fills it once the user adds it. To keep it filled from the start, give it a `default` holding the `const`, or list it in its parent's `required`:

```diff
- "x": { "type": "object", "const": { "a": 2 } }
+ "x": { "type": "object", "const": { "a": 2 }, "default": { "a": 2 } }
```

#### Verify

- The form starts with the object filled again.
- Anything else that gives the object a value still opens it: a `default` of its own or of one of its properties, or a default its parent hands it, for a key the `const` names, or a `ui:initialValue`.

### A property declared beside anyOf or oneOf and in an option is read from beside them

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `utils-api`, `ui-schema`
- schema: `any-of-one-of`
- affects: `data`, `code`
- related: [layout-grid-cell-beside-options-renders-the-field](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/layout-grid-cell-beside-options-renders-the-field.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/property-beside-options-read-from-beside.md

`findFieldInSchema()` and layout grid cells used to read a property declared both beside `anyOf`/`oneOf` and in an option from the option, and now read it from beside them. Declare it in one place, or add it to the `required` list beside the options.

#### Detect

- Your schema declares the same property in `properties` beside its `anyOf`/`oneOf` and again inside an option.
- You call `schemaUtils.findFieldInSchema()` for that property, or a `LayoutGridField` cell names it.

#### Change

Both used to read the property from the option and now read it from beside the options ([#5392](https://github.com/rjsf-team/react-jsonschema-form/issues/5392)). For `{ properties: { kind: { enum: ['a', 'b'] } }, oneOf: [{ properties: { kind: { const: 'a' } }, required: ['kind'] }, { properties: { kind: { const: 'b' } } }] }` with `{ kind: 'a' }`, `findFieldInSchema()` returned `{ const: 'a' }` as required. It now returns the `enum` as not required, and a grid cell renders the `enum`.

Declare the property in one place, or add it to the `required` list beside the options:

```diff
 {
   properties: { kind: { enum: ['a', 'b'] } },
+  required: ['kind'],
   oneOf: [
     { properties: { kind: { const: 'a' } }, required: ['kind'] },
     { properties: { kind: { const: 'b' } } },
   ],
 }
```

#### Verify

- `findFieldInSchema()` reports the property as required again, and the grid cell shows the required marker.
- A property that only an option declares is read as before.

### Property names that Object.prototype holds, such as toString, are read as own keys

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `utils-api`, `ui-schema`
- schema: `additional-properties`
- affects: `data`, `code`
- related: [options-list-returns-undefined-for-non-constant-options](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/options-list-returns-undefined-for-non-constant-options.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/property-names-like-proto-are-read-as-own-keys.md

The `@rjsf/utils` path and property helpers used to read inherited `Object.prototype` members and refuse `__proto__`; they now read and write own keys only. Check where a `ui:order` now places a `__proto__` key, and copy `setByPath()` results with spread.

#### Detect

- In your schema or data, a property named `__proto__`, or named like an `Object.prototype` member such as `toString` or `constructor`.
- In your `uiSchema`, a `ui:order` on an object that can hold a `__proto__` key. On the rendered page, that object now shows the key, which it used to leave out.
- In your code, a `setByPath()` call whose path comes from user input, such as a typed key or a dotted path from a URL, whose result you copy with `Object.assign()`, a `target[key] = source[key]` loop or a recursive merge.
- In your code, a `transformErrors` that points an error at `.__proto__`.

#### Change

These functions now match property names by own key ([#5561](https://github.com/rjsf-team/react-jsonschema-form/issues/5561)):

- `getPropertySchema()` returns `{}` for a property like `toString` that the schema doesn't declare, instead of the inherited function.
- `optionsList()` reads a selector property by own key, so an option that doesn't declare one named like `toString` is read by its constant.
- `orderProperties()` places a `__proto__` property, declared or held under `additionalProperties`, at the `ui:order` wildcard, where it used to be left out. An order without a wildcard renders it after the properties it lists. A name like `toString` that the order lists and the properties don't is dropped.
- `setByPath()` writes a `__proto__` segment, in any position, as an own key through [`setOwn()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#setown), where the write used to be dropped. The write never reaches the prototype setter, but your own copy of the result can.
- `toErrorSchema()` and `ErrorSchemaBuilder` write through `setByPath()`, so an error at a path through `__proto__` is filed under that key, and a `transformErrors` that points an error at `.__proto__` reaches that field.

List `__proto__` in an order, or add a `*`, to choose where such a key renders:

```diff
-'ui:order': ['name', 'email'],
+'ui:order': ['name', '*', 'email'],
```

Copy a `setByPath()` result built from user input with spread or `setOwn()`, or leave `__proto__` out of the path:

```diff
-Object.assign(target, result);
+target = { ...target, ...result };
```

#### Verify

- Objects holding a `__proto__` key show it where your `ui:order` places it.
- Your copies of `setByPath()` results don't change any object's prototype.
- Under `additionalProperties: false`, AJV doesn't count a declared `__proto__` property among the declared ones, so a value written to it fails validation as an additional property.

### Defaults of a recursive $ref stop where the form shows Expand Cycle

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `form`, `utils-api`
- schema: `refs`, `defaults`
- affects: `data`
- related: [expand-cycle-reveals-one-level-per-click](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/expand-cycle-reveals-one-level-per-click.md), [defaults-fill-more-then-dependency-and-ref-option-shapes](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/defaults-fill-more-then-dependency-and-ref-option-shapes.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/recursive-ref-defaults-stop-at-the-cycle.md

`getDefaultFormState()` now fills a recursive `$ref` once past where the form shows Expand Cycle, and some recursions get defaults one level shallower. Update tests and data that expect defaults at the old depth, or put deeper values in the form data.

#### Detect

- In your schema: a definition that refers back to itself through a property, an array's `items`, `additionalProperties` or a `patternProperties` entry, with defaults below it.
- In your schema: a recursion reached through a percent-escaped `$ref` such as `'#/definitions/%41'`, or through a chain of definitions that are only `{ $ref: … }` (aliases).
- In your tests or code: `getDefaultFormState()` results, or the form's initial data, compared at a given depth of such a recursion, or `getDefaultFormState()` called again on its own result.

#### Change

`getDefaultFormState()` reads the same schema graph as `retrieveSchema()`. A recursive `$ref` stops where the form shows an Expand Cycle button. Its defaults are filled one level further, once, as if that button had been clicked. The form stops in the same places; see [Expand Cycle reveals one level per click, and some recursions collapse at a different depth](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/expand-cycle-reveals-one-level-per-click.md).

These defaults change:

- An array whose `minItems` sits in an `allOf` is filled to the depth the same array with `minItems` beside its `items` is. With `pl = { properties: { a: { default: 'x' }, child: { $ref: pl } } }` and `arr: { type: 'array', items: { $ref: pl }, allOf: [{ minItems: 1 }] }` under `allOf: 'populateDefaults'`: before `{ arr: [{ a: 'x', child: { a: 'x', child: { a: 'x' } } }] }`, after `{ arr: [{ a: 'x', child: { a: 'x' } }] }`.
- Extra keys of the data are filled down to where the schema stops recursing. With `map = { type: 'object', properties: { name: { default: 'm' } }, additionalProperties: { $ref: map } }`, a root `$ref` to `map` and the data `{ k: { j: { i: {} } } }`: before `{ name: 'm', k: { name: 'm', j: { name: 'm', i: { name: 'm' } } } }`, after `{ name: 'm', k: { name: 'm', j: { i: {} } } }`. The data below is kept as it is, and the form still renders every level.
- Keys a `patternProperties` pattern matches stop the same way. With `node = { type: 'object', properties: { n: { default: 'n' } }, patternProperties: { '^c': { $ref: node } } }`, a root `$ref` to `node` and the data `{ c1: { c2: { c3: { c4: {} } } } }`: before `{ n: 'n', c1: { n: 'n', c2: { n: 'n', c3: { n: 'n', c4: { n: 'n' } } } } }`, after `{ n: 'n', c1: { n: 'n', c2: { c3: { c4: {} } } } }`.
- The keys a `default` object names no longer grow on every call. With the same `map` and `default: { k: {} }`, the first call gives `{ name: 'm', k: { name: 'm' } }`, as before. Before, each further call on that result added one more level. After, every call gives the same result.
- A `$ref` spelled `#/definitions/%41` is the same recursion as `#/definitions/A`. With `A = { properties: { name: { default: 'n' }, child: { $ref: '#/definitions/%41' } } }` and a root `$ref` to `A`: before `{ name: 'n', child: { name: 'n', child: { name: 'n' } } }`, after `{ name: 'n', child: { name: 'n' } }`.
- A chain of aliases stops at its first alias the same way. With `node = { properties: { n: { default: 'n' }, c: { $ref: A1 } } }`, `A1 = { $ref: A2 }`, `A2 = { $ref: node }` and a root `$ref` to `node`: before `{ n: 'n', c: { n: 'n', c: { n: 'n' } } }`, after `{ n: 'n', c: { n: 'n' } }`.

Update tests that expect the old depth. If deeper levels need their defaults, put them in the form data you pass.

#### Verify

- `getDefaultFormState()` gives the results above for those shapes.
- Calling `getDefaultFormState()` on its own result for a recursive `additionalProperties` schema returns an equal object.
- Clicking Expand Cycle fills the next level's defaults.

### An $id under an unknown keyword such as components or x- keys no longer names a schema

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `form`
- schema: `refs`
- affects: `data`, `setup`
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ref-to-id-under-unknown-keyword-throws.md

An `$id` under a container RJSF doesn't walk, such as `components` or an `x-*` key, used to be found as an embedded schema and is now plain data, so a `$ref` to it throws. Move those schemas under `$defs` or `definitions`.

#### Detect

- Your schema declares an `$id` inside a container that is not a schema keyword, such as an OpenAPI-style `components` block or an `x-*` vendor key.
- A `$ref` somewhere in the schema points at that `$id`.
- The form throws `Could not find a definition for ...` when it renders, though validation passes.

#### Change

Embedded schemas are found by `$id` through the schema's structure: only the keywords that hold a schema, an array of schemas or a map of names to schemas are walked. Under any other container an `$id` is data. It is no longer found as an embedded schema, and it no longer changes what the `$ref`s beside and below it resolve against, also where a `$ref` reaches the schema holding it.

Move those schemas under `$defs` (draft 2020-12) or `definitions` (draft 7) so the walk reaches them:

```diff
 {
   "$id": "https://e.com/root.json",
-  "components": {
-    "Pet": { "$id": "pet.json", "type": "object" }
-  },
+  "$defs": {
+    "Pet": { "$id": "pet.json", "type": "object" }
+  },
   "properties": { "pet": { "$ref": "pet.json" } }
 }
```

#### Verify

- The form renders without `Could not find a definition for ...`.
- The usual OpenAPI layout, with `components` at the root and `#/components/...` refs, keeps working: a schema such a `$ref` reaches is still read as a schema, and its own `$ref`s resolve against the resource holding the container.
- AJV collects `$id`s by walking every key, so it still finds an `$id` kept under `components` or `x-*`. A passing validation run does not show the schema renders.

### A required checkbox group, multiple select, file input or array widget needs minItems to show as required

- packages: `@rjsf/core`
- uses: `form`, `markup`, `custom-widgets`
- schema: `arrays`
- affects: `data`, `experience`
- related: [field-template-reads-the-presentation-plan](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/field-template-reads-the-presentation-plan.md), [translate-string-table-needs-new-keys](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/translate-string-table-needs-new-keys.md), [any-of-one-of-field-labelled-once-by-its-template](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/any-of-one-of-field-labelled-once-by-its-template.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/required-array-widget-needs-min-items.md

A required array rendered as one widget now shows a `*` and is `required` only with a `minItems` of at least 1 or `ui:required: true`, since `required` alone accepts `[]`. Add `minItems: 1` to keep forcing a choice.

#### Detect

- A property listed in `required` in your schema whose array renders as one widget, with no `minItems` of at least 1: a group of checkboxes (`ui:widget: 'checkboxes'`), a `<select multiple>` (an array of `enum` values), a file input (items of `format: 'data-url'`) or a custom array widget.
- On the rendered page, that field lost its `*`, its control is no longer `required`, and submitting it empty now calls `onSubmit` with `[]`.
- A test that finds a required group by name, such as `getByRole('group', { name: 'Colors' })`.
- A custom checkboxes widget in your code that calls `getGroupAttributes()`, or `@rjsf/daisyui`'s `getGroupAndOptionProps()`.
- A custom array widget in your code that assumes it is required.

#### Change

A required array rendered as one widget is required, by its `*` and the `required` its widget is handed, only where its schema demands an item with a `minItems` of at least 1, or where `ui:required: true` asks for it ([#5573](https://github.com/rjsf-team/react-jsonschema-form/issues/5573), [#5744](https://github.com/rjsf-team/react-jsonschema-form/issues/5744)). `getDefaultFormState()` seeds a required array with `[]`, which `required` alone accepts. The form already submitted `[]` for a group with nothing checked, and a `<select multiple>`'s native `required` had the browser block that submit, so the form called neither `onSubmit` nor `onError`. Add `minItems: 1` to keep the `*` and `required`, which also has the form report an empty selection:

```diff
  colors: {
    type: 'array',
    items: { type: 'string', enum: ['red', 'green'] },
    uniqueItems: true,
+   minItems: 1,
  },
```

- A required group's accessible name then ends in "required" (`TranslatableString.RequiredGroupCue`), so a test finding it by name expects that. A custom `translateString` handles the new key; see [A translateString that maps every key needs the new TranslatableString keys](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/translate-string-table-needs-new-keys.md).

  ```diff
  - getByRole('group', { name: 'Colors' });
  + getByRole('group', { name: 'Colors required' });
  ```

- A custom checkboxes widget calling [`getGroupAttributes()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#getgroupattributes) passes the `registry` and renders the `requiredCue` it returns, or its name stays as it was. So does one calling `@rjsf/daisyui`'s `getGroupAndOptionProps()`, which takes the `registry` and returns the `requiredCue` alike, while `getGroupProps()` returns no cue.
- A custom array widget reads its `required` prop instead of assuming one.
- Only `minItems` and `ui:required` are read. A required group with no `minItems` shows no `*` or cue even where a `contains` rejects `[]`, so the form blocks that submit; give such a group `minItems: 1` or `ui:required: true`.
- An array holding no value, as `emptyObjectFields: 'skipEmptyDefaults'` leaves it, stays required and keeps its `*` and cue, since the form rejects that.
- An `anyOf`/`oneOf` field follows the option shown: a required field shows no `*` while that option holds the `[]` of such a group or the `false` of a checkbox whose schema accepts it.
- An array rendered as a list of items keeps its `*`.

#### Verify

- With `minItems: 1`, the field shows its `*`, a group's name ends in "required", and submitting it empty calls `onError` with a `minItems` error.
- Without it, the field shows no `*` and submitting it empty calls `onSubmit` with `[]`.

### reset() goes back to the seed it was last given

- packages: `@rjsf/core`
- uses: `form-ref`
- schema: `any`
- affects: `data`
- related: [form-ref-reset-as-event-handler-seeds-event](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/form-ref-reset-as-event-handler-seeds-event.md), [form-takes-initial-form-data-or-form-data](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/form-takes-initial-form-data-or-form-data.md), [form-data-shows-each-new-value-you-pass](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/form-data-shows-each-new-value-you-pass.md), [form-ref-is-a-formref-handle](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/form-ref-is-a-formref-handle.md), [reset-shows-the-option-a-mount-on-the-seed-shows](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/reset-shows-the-option-a-mount-on-the-seed-shows.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/reset-goes-back-to-the-seed.md

`reset(saved)` now makes `saved` the seed for that and every later `reset()`, until the form remounts. Check which seed your `reset()` calls go back to, and pass the original record as `initialFormData` if you store every edit in `formData`.

#### Detect

- `.reset(` called on a `Form` ref in your code, with or without an argument.
- `reset` passed as an event handler, such as `onClick={formRef.current.reset}`, in your code.
- A form that passes `formData={data}` and stores every edit in `data` through `onChange`, and also calls `reset()`.

#### Change

`reset()` with no argument works as in v6 until you first pass it a seed. It reads the seed from the current props (`formData` if you pass it, otherwise `initialFormData`) and fills it in with the defaults. It clears the submit count and every error except `extraErrors`, and reports the result through `onChange`.

`reset(saved)` makes `saved` the seed instead, for this and every later `reset()`. Those later calls go back to `saved` rather than the props' seed, even after the props pass another one. To read the props' seed again, remount the form under a `key` (see [Making the saved data the baseline](https://rjsf-team.github.io/react-jsonschema-form/docs/usage/submitting#making-the-saved-data-the-baseline)). A `reset` passed as an event handler now receives the event as its seed: see [reset passed as an event handler](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/form-ref-reset-as-event-handler-seeds-event.md).

Mind which seed you pass. If you pass `formData={data}` and store every edit in `data`, the seed is the latest edit, so `reset()` clears the errors and leaves the data as it is. To reset to the original record, pass the record as `initialFormData` (see [Form takes its data as initialFormData or formData](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/form-takes-initial-form-data-or-form-data.md)) and keep your copy of the edits in a separate state:

```diff
-<Form formData={data} onChange={(e) => setData(e.formData)} ref={formRef} />
+<Form initialFormData={record} onChange={(e) => setDraft(e.formData)} ref={formRef} />
```

Or remount the form under a `key`.

#### Verify

- `reset()` with no argument shows the props' seed filled in with defaults, with the submit count and errors cleared and `extraErrors` kept.
- After `reset(saved)`, a later `reset()` returns to `saved`, and a remount under a new `key` returns to the props' seed.
- A form that stores every edit resets to the original record once the record is passed as `initialFormData`.

### reset() shows the anyOf or oneOf option a mount on the seed shows

- packages: `@rjsf/core`
- uses: `form-ref`
- schema: `any-of-one-of`
- affects: `data`
- related: [reset-goes-back-to-the-seed](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/reset-goes-back-to-the-seed.md), [selected-option-stays-while-you-type](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/selected-option-stays-while-you-type.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/reset-shows-the-option-a-mount-on-the-seed-shows.md

`reset()` left an `anyOf`/`oneOf` field on the option the user picked where the seed fits several options, and now shows the option a form mounting on the seed shows. Update tests that expect the picked option after a `reset()`.

#### Detect

- `.reset()` called with no argument on a `Form` ref, on a form whose schema has `anyOf` or `oneOf`.
- Tests that select an option, call `reset()` and then assert which option or which inputs show.
- On the rendered page: a selector that stayed on the option the user picked through a reset now goes back to the option the form opened on.

#### Change

`reset()` with no argument puts each `anyOf`/`oneOf` field back on the option a form mounting on the seed shows. v6 did the same where the seed's data, with the defaults filled in, fits one option better than the others. Where the data can't tell the options apart, v6 left the field on the option the user had picked:

```ts
const schema = {
  oneOf: [
    { title: 'A', type: 'object', properties: { a: { type: 'string' } } },
    { title: 'B', type: 'object', properties: { b: { type: 'string' } } },
  ],
};
// The form mounts on A. Select B, then call reset()
```

v6 stayed on B. v7 goes back to A, as both do where `a` and `b` each have a `default`. The same goes for a form passed `formData` that stores every edit: its data stays, and each field shows the option that data matches.

An option the user picked stays picked through `reset(saved)` where the saved data still fits it, and a later `reset()` returns to it. See [Making the saved data the baseline](https://rjsf-team.github.io/react-jsonschema-form/docs/usage/submitting#making-the-saved-data-the-baseline).

No code has to change. If a test expects the picked option after a `reset()`, expect the option a form mounting on the seed shows.

#### Verify

- After the user picks an option and `reset()` runs, the form shows the option and the data a form mounting on the seed shows.
- After `reset(saved)`, a later `reset()` shows the options the form showed when `reset(saved)` ran.

#### If you can't preserve it

No setting keeps the pick through `reset()`. For a field to come back on a given option, the seed has to hold data that option alone matches, such as a property each option gives its own `const`, or a declared [`discriminator`](https://rjsf-team.github.io/react-jsonschema-form/docs/json-schema/oneof).

### The root keeps a value outside its enum, and a NaN

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `form`
- schema: `defaults`, `enums`, `numbers`
- affects: `data`
- related: [constant-options-replace-a-value-outside-them-with-the-default](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/constant-options-replace-a-value-outside-them-with-the-default.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/root-keeps-a-value-outside-its-enum-and-nan.md

A root field with no `default` dropped form data its `enum` doesn't offer, and a `NaN`, where a property kept them; the root now keeps them too. Give the root a `default` to replace such a value.

#### Detect

- In your schema: a root field that isn't an object, with no `default` of its own or through an `allOf`.
- In your form data: a value its `enum` doesn't offer, or a `NaN`.

#### Change

Such a value was dropped at the root, where a property kept it, and is now kept as a property keeps it ([#5895](https://github.com/rjsf-team/react-jsonschema-form/issues/5895)). With `{ "type": "string", "enum": ["red", "green"] }` and `formData` of `"blue"`, the result was `undefined` and is now `"blue"`. With `{ "type": "number" }` and `formData` of `NaN`, it was `undefined` and is now `NaN`.

To replace such a value, give the root field a `default`:

```diff
-{ "type": "string", "enum": ["red", "green"] }
+{ "type": "string", "default": "red", "enum": ["red", "green"] }
```

#### Verify

- A root field seeded with a value outside its `enum` starts with the value you expect.

### Form keeps or drops a value by comparing the field trees before and after a change

- packages: `@rjsf/core`
- uses: `form`
- schema: `defaults`, `any-of-one-of`, `additional-properties`, `arrays`, `refs`
- affects: `data`
- related: [option-switch-keeps-keys-the-new-option-takes](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/option-switch-keeps-keys-the-new-option-takes.md), [sanitize-data-for-new-schema-removes-discarded-keys](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/sanitize-data-for-new-schema-removes-discarded-keys.md), [selected-option-stays-while-you-type](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/selected-option-stays-while-you-type.md), [ui-required-and-omit-extra-data-read-option-on-screen](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ui-required-and-omit-extra-data-read-option-on-screen.md), [option-switch-keeps-a-scalar-the-new-option-holds](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/option-switch-keeps-a-scalar-the-new-option-holds.md), [date-or-time-format-drops-a-string-its-input-cannot-show](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/date-or-time-format-drops-a-string-its-input-cannot-show.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/sanitize-keeps-or-drops-values-by-field-tree.md

`Form` now sanitizes its data by comparing the field tree before a change with the one after, field by field, so values that used to linger or vanish now follow one rule. Update tests that assert which values survive a schema or data change.

#### Detect

- Your schema has `if`/`then`/`else`, `dependencies`, `allOf`, `anyOf`/`oneOf` or `$ref` that change which fields render or what they accept as the data changes.
- Your app changes the `schema` prop of a mounted form, or `defaultFormStateBehavior`.
- Tests that assert which values remain after such a change.

#### Change

`Form` sanitizes its data by comparing the field tree the data builds before a change with the one it builds after, field by field, as each is rendered: with the option the form selects and the `$ref` cycles the user expanded.

A field that left the tree loses its value, unless the object still holds it as an extra key that constrains nothing, as under `additionalProperties: true`, and that extra key renders it: a scalar, or an object whose keys the extra key takes as its own, stays and renders as an extra key. An array, whose items such an extra key renders none of, is dropped. So is a value equal to what the form fills the old field with from data without it, such as its `default`, its `const`, an empty object or its `ui:initialValue` or `ui:emptyValue`, even one the user chose.

A kept value is judged by the extra key alone, so a limit the new branch puts on the object's keys, such as `propertyNames` or `maxProperties`, can reject it, which validation reports. For the form to drop the value instead, give that branch `additionalProperties: false`, with the keys it keeps declared in its own `properties`.

A field whose constraints changed has its value judged again. The constraints are its `type`, `const`, `enum` or constant options, `maxItems`, and the `default` the defaults fill it with, from its own schema or any ancestor's `default` object as `defaultFormStateBehavior` reads them (see [`getFilledDefault()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#getfilleddefaults-extends-strictrjsfschema--rjsfschema-f-extends-formcontexttype--formcontexttype)).

- A value is dropped for a changed `type` only where the new one leaves out a type the old one named, a `number` counting as naming `integer`, and can't hold the value, a property's as an item's ([#5944](https://github.com/rjsf-team/react-jsonschema-form/issues/5944)).
- A value still holding the old `default` takes the new one, written in place. An array holding it, or any value the old `default` was filled out from, to `minItems` or through a `ui:initialValue` below the field, is filled out from the new one in place, as a fresh mount fills it, since the form applies a `ui:initialValue` only on mount. A value the `default` plays no part in, such as one the field's own `ui:initialValue` filled in or one whose every item an `items` `ui:initialValue` filled, is kept.
- A property declared `readOnly` holding a scalar or a select's value is removed, unless a new `default` replaces an old one. A value of another type, or one the new `const` or `enum` rejects, is replaced or dropped as `sanitizeDataForNewSchema()` does it.
- A field the old schema gave no `default` keeps its value when a `default` first applies to it, a `readOnly` one included, since nothing tells saved data apart from a value its `ui:initialValue` or `ui:emptyValue` filled in.
- An object the defaults fill key by key, one whose own `type` renders as `object` and whose new `default` is an object too, is judged a key at a time, against the object `default` it holds a key of. That excludes a select over whole objects and an object with a `true` property. A key the new `default` no longer names keeps its value.
- An array holding an object is judged an item at a time too, since the old filled `default` it equals as a whole can hold a value no `default` reached, such as a required boolean's `false`. With `list: { type: 'array', default: [{ a: 'x' }], items: { type: 'object', required: ['f'], properties: { a: { type: 'string' }, f: { type: 'boolean' } } } }` and the data `{ list: [{ a: 'x', f: false }] }`, `f` gaining `default: true` keeps `f: false`. Only an array holding the very `default` its old schema declares is filled out from the new one whole, rows and all.
- An array still holding its old filled `default` as a whole follows the new one's rows: `[{ a: 'x', f: false }, { a: 'w', f: false }]` becomes `[{ a: 'y', f: false }]` where the `default` `[{ a: 'x' }, { a: 'w' }]` becomes `[{ a: 'y' }]`, and `[{ a: 'y', f: false }, { f: false }]` under `minItems: 2`, the padding a fresh mount fills. A row the new items reject takes the new `default`'s entry at its index, and a longer new `default` adds its rows past the array's end: `[{ a: 'y', f: false }]` becomes `[{ a: 'x', f: false }, { a: 'w', f: false }]` the other way round. Once the user added or changed a row, every row stays. A multi-select's values are one choice, so none takes its array's `default` at its position.
- An array's items are judged by the schema their position declares: a `prefixItems` or tuple `items` entry, and past them `items`, or `additionalItems` beside a tuple. A position the old schema declared `true`, `false` or nothing at judges the item by the new schema alone.
- Where an item reaches a position the new schema closes with `false`, or the new schema rejects a prefix item, whose removal would move the items after it, the whole array is removed instead, for the defaults to fill, as `sanitizeDataForNewSchema()` clears it. The array keeps its items where the old schema closed that position with `false` too, and where both schemas declare a schema for a rejected prefix item's position and constrain it alike, its `default` aside, so the item already failed the old one. It also keeps them where the item is an unfilled prefix item or is at or past the new `maxItems`, where the user is editing the array or a field in it, and where the array is an item of another array.

A field whose constraints did not change keeps its value, whatever else the change did.

Changing `defaultFormStateBehavior` alone changes no schema, but it can change the default a field is filled with, so every field is judged again: with `default: { v: 'x' }` on the root and `v: { type: 'string', default: 'q' }`, a form that filled `v` with `'q'` gives `{ v: 'x' }` once `nestedDefaultsPrecedence` becomes `'ancestorWins'`.

No code has to change. Update tests; "before" is what 6.11.0 gives:

- A condition inside the selected option replaces its old default ([#5465](https://github.com/rjsf-team/react-jsonschema-form/issues/5465)). With `cfgFor = (name) => ({ type: 'object', default: { name }, properties: { name: { type: 'string' } } })`, `thing: { oneOf: [X, Y] }` where `X` is `{ type: 'object', properties: { mode: { enum: ['a', 'b'], default: 'a' } }, dependencies: { mode: { oneOf: [{ properties: { mode: { const: 'a' }, cfg: cfgFor('a') } }, { properties: { mode: { const: 'b' }, cfg: cfgFor('b') } }] } } }`, and the data `{ thing: { mode: 'a', cfg: { name: 'a' } } }`, select `b` for `mode`. Before: `cfg: { name: 'a' }`. After: `cfg: { name: 'b' }`.
- A default declared by a branch that requires the key is replaced too. With `cfg` declared plainly and `allOf: [{ if: { properties: { mode: { const: 'a' } }, required: ['mode', 'cfg'] }, then: { properties: { cfg: cfgFor('a') } } }, ...the same for 'b']`, select `b` for `mode` with the data `{ mode: 'a', cfg: { name: 'a' } }`. Before: `cfg: { name: 'a' }`. After: `cfg: { name: 'b' }`.
- An array or object write is sanitized like any other edit. With `list: { type: 'array', items: { type: 'string' } }`, `color: { enum: ['r', 'g'] }` and `allOf: [{ if: { properties: { list: { minItems: 2 } } }, then: { properties: { color: { enum: ['r'] } } } }]`, add a row to `list` with the data `{ color: 'g', list: ['x'] }`. Before: `color: 'g'` until the next edit replaced it. After: `color: 'r'` as the row is added.
- A schema change of a form that owns its data is sanitized as it arrives, unless the form is `disabled` or `readonly`, whose data no edit sanitizes either. With `color: { $ref: '#/definitions/Color' }`, `Color` narrowed from `enum: ['a', 'b']` to `enum: ['a']`, and `initialFormData` `{ color: 'b' }`. Before: `color: 'b'`, kept until an edit sanitized and, with no conditional in the schema, for good. After: `color: 'a'` at once. Whether 6.11.0 ever replaced the value turned on a conditional elsewhere in the schema; the form now applies the rule an edit follows to the schema change itself.
- A value the new `type` holds is kept ([#5944](https://github.com/rjsf-team/react-jsonschema-form/issues/5944)). With `s: { type: 'string' }`, `i: { type: 'integer' }`, `mode: { type: 'string' }` and `if: { properties: { mode: { const: 'wide' } }, required: ['mode'] }, then: { properties: { s: { type: ['string', 'null'] }, i: { type: 'number' } } }`, type `wide` into `mode` with the data `{ s: 'a', i: 3 }`. Before: `{ mode: 'wide' }`, as on a switch between `anyOf`/`oneOf` options declaring those types. After: `{ mode: 'wide', s: 'a', i: 3 }`. To clear a field with the branch or the option, set it to `undefined` in `transformChange`.
- A value `setFieldValue('', data)` sets is taken as written, and no edit judges it unless the edit changes that field's constraints. With `mode: { enum: ['basic', 'advanced'] }`, `color: { type: 'string' }`, `note: { type: 'string' }` and `allOf: [{ if: { properties: { mode: { const: 'advanced' } } }, then: { properties: { color: { enum: ['r', 'c'] } } }, else: { properties: { color: { enum: ['r'] } } } }]`, set `{ mode: 'basic', color: 'c' }` and type into `note`: `color: 'c'` stays, which validation reports. An array `setFieldValue()` writes whole at its own path pairs each item that holds what an item of the array held with that item, so a reorder set back keeps the constraints its rows had.
- An extra key holding the old branch's `additionalProperties` default takes the new one, as a declared property does. With `mode: { enum: ['a', 'b'], default: 'a' }` and `dependencies: { mode: { oneOf: [{ properties: { mode: { const: 'a' } }, additionalProperties: tagFor('a') }, { properties: { mode: { const: 'b' } }, additionalProperties: tagFor('b') }] } }`, where `tagFor = (tag) => ({ type: 'object', default: { tag }, properties: { tag: { type: 'string' } } })`, and the data `{ mode: 'a', extra: { tag: 'a' } }`, select `b` for `mode`. Before: the form threw `Cannot use 'in' operator to search for 'tag' in a` as it rendered. After: `extra: { tag: 'b' }`.

Switching an `anyOf`/`oneOf` option follows the same diff; see [Switching an anyOf or oneOf option keeps the keys the new option takes](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/option-switch-keeps-keys-the-new-option-takes.md) and [A switch between options keeps a scalar the new option holds](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/option-switch-keeps-a-scalar-the-new-option-holds.md). A string a new date or time `format` can't show is dropped; see [A string is dropped where a new date or time format can't show it](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/date-or-time-format-drops-a-string-its-input-cannot-show.md). Code that calls `sanitizeDataForNewSchema()` itself sees a different result shape; see [sanitizeDataForNewSchema removes discarded keys and leaves out objects the data doesn't hold](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/sanitize-data-for-new-schema-removes-discarded-keys.md).

#### Verify

- Values for fields that left the form are gone from the submitted data, and values for fields whose constraints didn't change remain.
- A value you want dropped when a branch limits the object's keys is dropped once that branch has `additionalProperties: false`.

### A schema change keeps form data the new schema still allows

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `form`, `utils-api`
- schema: `any-of-one-of`, `enums`, `arrays`, `defaults`
- affects: `data`
- related: [sanitize-data-for-new-schema-removes-discarded-keys](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/sanitize-data-for-new-schema-removes-discarded-keys.md), [sanitize-keeps-or-drops-values-by-field-tree](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/sanitize-keeps-or-drops-values-by-field-tree.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/schema-change-keeps-data-the-new-schema-still-allows.md

`sanitizeDataForNewSchema()` used to drop some values on a schema switch that the new schema still accepts, and keep some it rejects. It now compares by value and by the allowed constants; check forms that switch schema or option.

#### Detect

- In your form, a switch of schema, of `anyOf`/`oneOf` option, or of a conditional branch.
- In your form data at that point, a value whose type was guessed (see `GUESSED_TYPE_FLAG`), a `readOnly` object or array default, an array item picked from object constants, or a value an option's `enum` allows.
- In your code, a direct call to `sanitizeDataForNewSchema()`.

#### Change

`sanitizeDataForNewSchema()` keeps more of the data the new schema allows. Check that each of these is what your form wants:

- A property whose old and new types both carry `GUESSED_TYPE_FLAG` is not treated as changing schema, so switching its type through the fallback UI keeps the value. A new schema that declares a type of its own is still the type the data must satisfy.
- A `default` or `const` is compared with the data by value, so a `readOnly` object or array holding its default keeps it, and an untouched object default is swapped for the new schema's.
- An array item picked from object constants is kept when the new items schema still offers it.
- An `anyOf`/`oneOf` with an option that is neither a `const` nor an `enum` no longer counts as a list of allowed values, so a value only that option accepts is kept.
- An option's `enum` counts every one of its values as allowed, where one with more than one value used to add none. A value it allows is kept, and one no option allows is cleared.
- Array items are no longer filtered against the items `enum` on every pass. With the previous form data passed, as `Form` passes it, the filter is skipped when the old and new items schemas match.

For the keys it removes, see [sanitizeDataForNewSchema removes discarded keys and leaves out objects the data doesn't hold](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/sanitize-data-for-new-schema-removes-discarded-keys.md).

#### Verify

- After a switch, values the new schema accepts are still in the form data, and values no option allows are gone.

### A schema with both anyOf and oneOf reads anyOf first everywhere

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `form`, `markup`
- schema: `any-of-one-of`
- affects: `data`, `appearance`, `experience`
- related: [typeless-constant-options-render-a-select](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/typeless-constant-options-render-a-select.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/schema-with-anyof-and-oneof-reads-anyof-first.md

Parts of RJSF read `oneOf` before `anyOf` on a schema with both, so it could render one list and decide from the other. Everything now reads `anyOf` first; give both keywords the same options or drop one.

#### Detect

- In your schema: a node with both `anyOf` and `oneOf`.
- In your tests or CSS: an option selector id ending in `__oneof_select` on such a node.
- In your `uiSchema`: option labels or per-option settings under `oneOf` for such a node.
- On the rendered page: the error `schema cannot be inferred as a constant` during render.

#### Change

`optionsList()` and the option selector read `anyOf` before `oneOf`. `isSelect()`, `sanitizeDataForNewSchema()`, `BooleanField`, the `LayoutGridField` path (`findFieldInSchema()`, `LayoutMultiSchemaField`), the defaults `getDefaultFormState()` computes, the `ui:required` check, `retrieveSchema()`'s option resolution and `getClosestMatchingOption()`'s scoring of nested properties read `oneOf` first ([#5309](https://github.com/rjsf-team/react-jsonschema-form/issues/5309)). They now all read `anyOf` first through the new `getXxxOfKey()` utility, and an empty `anyOf: []` gives way to a non-empty `oneOf`.

As a result:

- A constant default comes from the `anyOf` options on screen, and a `ui:required` field inside the rendered `anyOf` option is reported.
- The selector's `id` suffix is `__anyof_select`, where it used to be `__oneof_select` whenever a `oneOf` was present.
- Its options take their labels and per-option `uiSchema` from `uiSchema.anyOf`, where they came from `uiSchema.oneOf`.
- A schema with constant options under both keywords renders the `anyOf` options. One whose `anyOf` options aren't all constants renders that `anyOf`'s option selector, where it used to render a select of the `oneOf` constants.

Give the two keywords the same options, or drop the redundant one:

```diff
 {
   "anyOf": [{ "const": "a" }, { "const": "b" }],
-  "oneOf": [{ "const": "a" }, { "const": "b" }]
 }
```

A schema with only one of the two keywords is unaffected.

#### Verify

- The node renders one list of options, its defaults and `ui:required` checks follow that list, and your selectors match `__anyof_select`.

### A select of constants read through a selector stores the constant

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `form`, `utils-api`
- schema: `any-of-one-of`
- affects: `data`, `code`
- codemod: `signatures`
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/select-of-object-constants-stores-the-constant.md

A select or multi-select of constants under a `discriminator` or `ui:optionsSchemaSelector` stored the value of that property, and now stores the option's constant, as `optionsList()` now values it. Name the constant in `ui:enumDisabled` and `ui:optgroups`.

#### Detect

- In your schema: an array with `uniqueItems: true` whose `items` are a `oneOf` or `anyOf` of constants, where an option is a `const` that declares the property a `discriminator` names.
- In your schema: a `string`, `number` or `integer` field with such a `oneOf` or `anyOf`.
- In your schema: a `boolean` field whose `oneOf` options are constants.
- In your uiSchema: `ui:optionsSchemaSelector` on such a field, on the `items` of such an array, or on the array itself where its uiSchema has no `items`. A `boolean` field read only this, and no `discriminator`.
- In your uiSchema: a `ui:enumDisabled` or `ui:optgroups` entry for such a field that names the value of that property, such as `'a'`.
- In your code: what reads the data of such a field, or the `value` of an entry of `options.enumOptions` in a custom widget, and expects the value of that property.
- In your code: a custom field that renders a select for such a field from the `enumOptions` of `resolveDefaultWidget()` or from `optionsList()`. Calls for a field with no selector are unchanged.
- In saved data: such a field holding the value of that property.

```json
{
  "type": "array",
  "uniqueItems": true,
  "items": {
    "discriminator": { "propertyName": "k" },
    "oneOf": [
      { "title": "A", "const": { "k": "a" }, "properties": { "k": { "const": "a" } } },
      { "title": "B", "const": { "k": "b" }, "properties": { "k": { "const": "b" } } }
    ]
  }
}
```

#### Change

Picking an option added the value of the property the selector names, `'a'` above, which the schema rejects, so the form couldn't be submitted. It now adds the option's constant, `{ "k": "a" }` ([#6086](https://github.com/rjsf-team/react-jsonschema-form/issues/6086)). A select of string, number or boolean constants stores the constant the same way, such as `true` where it stored the value of the property. A field whose own schema is such a `oneOf` or `anyOf` of object constants [renders a select](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/typeless-constant-options-render-a-select.md) in v7, which stores the constant too.

`ui:enumDisabled` and `ui:optgroups` match an option by the value it stores, so name the constant:

```diff
 items: {
   'ui:optionsSchemaSelector': 'k',
-  'ui:enumDisabled': ['a'],
+  'ui:enumDisabled': [{ k: 'a' }],
 }
```

`ui:enumOrder` does not order options read through a selector, which keep their schema order.

Saved data holding the value of the property matches no option, so the select shows it as unselected. Replace it with the option's constant before passing it as `formData`.

`resolveDefaultWidget()` and `optionsList()` value such an option by its constant too, so a custom field that renders a select from them stores it. An option with no title is labelled with the value of its selector property, as before.

#### Verify

- Picking an option submits its constant, and the form passes validation.
- The options a `ui:enumDisabled` names are disabled, and the options a `ui:optgroups` names are in their groups.
- A custom widget reads the constant from `options.enumOptions`.
- Saved data shows its option as selected.
- A custom field built from `optionsList()` or `resolveDefaultWidget()` stores the option's constant.

### setFieldValue fills in the defaults of the value it writes

- packages: `@rjsf/core`
- uses: `form-ref`, `form-props`
- schema: `defaults`
- affects: `data`
- codemod: `form-props`
- related: [cleared-field-takes-a-changed-fields-default](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/cleared-field-takes-a-changed-fields-default.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/set-field-value-fills-in-defaults.md

Under `useDefaultIfFormDataUndefined`, `setFieldValue(path, undefined)` at a field with a `default` now fills the default in, as `setFieldValue('', data)` did. Keep `mergeDefaultsIntoFormData` at `useFormDataIfPresent` to leave a field empty from code.

#### Detect

- `mergeDefaultsIntoFormData: 'useDefaultIfFormDataUndefined'` in your `defaultFormStateBehavior`.
- Calls to `setFieldValue(path, undefined)` in your code at a field whose schema has a `default`, where you expect the field to stay empty.
- An `undefined` in your seed that you expect to stay empty when a default arrives later.

#### Change

Under `mergeDefaultsIntoFormData: 'useDefaultIfFormDataUndefined'`, `setFieldValue(path, undefined)` at a field with a `default` used to leave the field empty, while `setFieldValue('', data)` filled the same field's `default` back in. Both now fill it in, as the form does for any data it holds. Only the fields the user cleared stay empty. An `undefined` that `setFieldValue()` or the seed put there also takes a default that arrives later, such as one a new `schema` prop gives an object holding the field.

A form that has to leave a field empty from code can keep `mergeDefaultsIntoFormData` at its default, `'useFormDataIfPresent'`, under which a field set to `undefined` stays `undefined`:

```diff
-<Form defaultFormStateBehavior={{ mergeDefaultsIntoFormData: 'useDefaultIfFormDataUndefined' }} />
+<Form defaultFormStateBehavior={{ mergeDefaultsIntoFormData: 'useFormDataIfPresent' }} />
```

#### Verify

- A field you set to `undefined` from code shows its `default`, or stays empty under `'useFormDataIfPresent'`.
- Fields the user cleared still stay empty.

### A submit in the same handler as an edit skips browser validation

- packages: `@rjsf/core`
- uses: `form-ref`
- schema: `any`
- affects: `data`, `experience`
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/submit-after-edit-skips-browser-validation.md

`submit()` now submits an edit made in the same handler, but the browser constraint validation still sees the old inputs, so only schema validation runs. Put the constraints in the schema, or check a value first with `validateFormWithFormData(nextData)`.

#### Detect

- A handler in your code that calls `setFieldValue()` and then `submit()` on a `Form` ref.
- That form relies on the browser's constraint validation (`required`, `pattern` and the rest on the inputs) to block the submit.

#### Change

`submit()` submits the form's current value, including an edit made in the same handler, and calls `onSubmit` or `onError` before it returns:

```tsx skip-check
formRef.current?.setFieldValue('status', 'final');
formRef.current?.submit(); // submits { status: 'final' }
```

There is one limit. The browser's constraint validation checks the DOM, and React has yet to show such an edit in the inputs. So a submit in the same handler as an edit is checked by schema validation alone. A submit made while the inputs show the current value, such as a submit button's, is checked by both.

Make sure the schema states every rule that must block that submit. To check a value without storing or submitting it, call `validateFormWithFormData(nextData)`:

```diff
+const next = { ...formRef.current.getFormData(), status: 'final' };
+if (formRef.current.validateFormWithFormData(next)) {
   formRef.current.setFieldValue('status', 'final');
   formRef.current.submit();
+}
```

#### Verify

- `onSubmit` or `onError` has run by the time `submit()` returns, with the edited value.
- A value that breaks a rule only the browser checked is caught by your schema or by `validateFormWithFormData()`.

### Switching from a null option back to an object option restores the field's default

- packages: `@rjsf/core`
- uses: `form`
- schema: `any-of-one-of`, `defaults`
- affects: `data`
- related: [selected-option-stays-while-you-type](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/selected-option-stays-while-you-type.md), [sanitize-keeps-or-drops-values-by-field-tree](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/sanitize-keeps-or-drops-values-by-field-tree.md), [ancestor-default-picks-the-option](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ancestor-default-picks-the-option.md), [a-null-option-stores-null](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/a-null-option-stores-null.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/switch-from-null-option-restores-default.md

Switching from a `null` option to an object option used to give only the option's own defaults, and now gives the field's defaults with that option, so a declared `default` comes back. Update tests that expect the old data.

#### Detect

- Your schema has a `oneOf`/`anyOf` with a `type: 'null'` option beside an object option, and the field or an ancestor declares a `default` for it.
- Tests that select the `null` option, then the object option, and assert the data.

#### Change

A field that held nothing, as after a `null` option, and switches to an option whose defaults are an object gets the defaults of the field with that option alone, so a `default` the field declares comes back with the option's own ([#5368](https://github.com/rjsf-team/react-jsonschema-form/issues/5368)). Those defaults hold no key set to `undefined`, so a `default` an ancestor declares for the field fills the keys they leave, as the form fills any other.

No code has to change. Update tests; "before" is what 6.11.0 gives:

- With `{ type: 'object', oneOf: [{ title: 'Obj', type: 'object', required: ['kind'], properties: { kind: { const: 'obj' }, note: { type: 'string', default: 'from-option' }, extra: { type: 'string' } } }, { title: 'None', type: 'null' }], default: { kind: 'obj', extra: 'from-root' } }`, select `None`, then `Obj`. Before: `{ note: 'from-option' }`. After: `{ kind: 'obj', note: 'from-option', extra: 'from-root' }`, the data the form mounted with.
- With the same `oneOf` as `properties.w.properties.p` and the `default` declared on the root as `{ w: { p: { kind: 'obj', extra: 'from-root' } } }`, the round trip gave `{ w: { p: { note: 'from-option' } } }` and now gives `{ w: { p: { kind: 'obj', note: 'from-option', extra: 'from-root' } } }`. The form mounted with `{ w: { p: { kind: 'obj', extra: 'from-root' } } }` and now mounts with the data the round trip gives, since [the ancestor's `default` picks the option](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ancestor-default-picks-the-option.md).

#### Verify

- In the nested example, the form mounts with `{ w: { p: { kind: 'obj', note: 'from-option', extra: 'from-root' } } }`, the data the round trip gives.
- An object property of the option still gets the empty object a switch from another object option gives it: with `meta: { type: 'object', properties: { a: { type: 'string' } } }` in `Obj`, the switch from `None` writes `meta: {}`, as before.

### A keyword in a then or else is met with the field's own

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `form`, `utils-api`
- schema: `enums`, `arrays`, `any-of-one-of`
- affects: `data`, `experience`
- related: [then-else-tuple-meets-field-tuple-by-position](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/then-else-tuple-meets-field-tuple-by-position.md), [then-else-option-list-merges-with-field-options](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/then-else-option-list-merges-with-field-options.md), [branch-redeclaration-keeps-own-constraints](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/branch-redeclaration-keeps-own-constraints.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/then-else-keywords-meet-the-fields-own.md

A constraint in a `then`, `else`, `dependencies` schema or merged option replaced the field's own. Now both hold, as in an `allOf`; the branch's annotations, `type`, `enum`, `const` and `format` still win. Move a bound a branch loosens into each branch.

#### Detect

- In your schema: a field declaring a bound, such as `minimum`, `maximum`, `minLength`, `maxLength`, `minItems`, `maxItems`, `multipleOf` or `pattern`, that a `then`, `else` or `dependencies` schema declares again with a looser value, on the field or on a parent object, as `then: { properties: { seats: { maximum: 500 } } }` for a field declaring `maximum: 10`.
- In your schema: a field declaring a `uniqueItems`, a `contains` or a `propertyNames` that a branch declares again, or a `dependencies` key the field writes as a list of names and the branch as a schema, or the other way round.
- In your schema: an array field declaring a tuple where a branch declares one `items` schema, or one `items` schema where a branch declares a tuple, or a tuple under `items` where a branch declares `prefixItems`.
- In your schema: an object with `dependencies` and an `anyOf` or `oneOf` whose matching option declares a tuple for a property that declares its own.
- In your code or tests: `retrieveSchema()` or `getDefaultFormState()` results for such a field.
- On the rendered page: such a field keeps the stricter limit, or renders the field's own tuple positions.

#### Change

Before, a keyword the branch declared replaced the one the field declared, so the form rendered and validated live against the branch's alone, though a validator given the schema applies both. Now the two are met keyword by keyword, as two entries of an `allOf` are:

- A bound keeps the stricter value. Two `pattern`s both hold, the branch's in an `allOf`, so an error names the pattern it fails as written. A whole-number `multipleOf` is a multiple of both, which live validation names in its error: `multipleOf: 2` on the field and `multipleOf: 3` in the branch report `must be multiple of 6` live, where a submit reports `must be multiple of 3`. `uniqueItems` holds where either asks for it. A decimal `multipleOf`, or one whose least multiple with the field's is too large to divide by exactly, is the branch's, since such a multiple rejects values a validator's division accepts.
- A `not`, an `allOf` and the `dependentRequired` lists of both are kept, as they are where [a branch redeclares them](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/branch-redeclaration-keeps-own-constraints.md), and so are those beneath any keyword both declare, such as a `contains`. Two `contains` that differ both hold, the branch's in an `allOf` with its own `minContains` and `maxContains`. A `dependencies` key one writes as a list of names and the other as a schema is met into one schema that requires those names too.
- One `items` schema is met with each position of the other side's tuple and describes the items past it. A tuple under `items` and one under `prefixItems` are met into one `prefixItems` tuple.
- A tuple an option merged beside `dependencies` declares is met with the field's own position by position, as [a `then`'s is](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/then-else-tuple-meets-field-tuple-by-position.md).

A branch still changes what it is declared to change. Its `title`, `description`, `default`, `examples`, `readOnly` and `writeOnly` win, as do the keywords naming the kind of value or the values outright: its `type`, `enum`, `const` and `format`. An object `default` is laid over the field's key by key, so `default: { x: 1 }` on the field and `default: { y: 2 }` in the branch fill `{ x: 1, y: 2 }`, as before. An object `const` is no longer merged that way: the branch's `const: { y: 2 }` is the whole value, where v6 built `{ x: 1, y: 2 }`, a value neither schema names. A property it adds is rendered where the field's `additionalProperties` is `false`. Its `anyOf` or `oneOf` is [merged with the field's](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/then-else-option-list-merges-with-field-options.md) as before.

With this schema and the form data `{ plan: 'pro' }`, `seats` took up to 500 and offered no error at 200, which the validator rejected on submit. It now keeps `maximum: 10`:

```ts
import { RJSFSchema } from '@rjsf/utils';

const schema: RJSFSchema = {
  type: 'object',
  properties: {
    plan: { type: 'string', enum: ['free', 'pro'] },
    seats: { type: 'integer', minimum: 1, maximum: 10 },
  },
  if: { properties: { plan: { const: 'pro' } }, required: ['plan'] },
  then: { properties: { seats: { maximum: 500 } } },
};
```

To let a branch loosen a keyword, move it off the field and into each branch, which is also what makes the validator accept the value:

```diff
   properties: {
     plan: { type: 'string', enum: ['free', 'pro'] },
-    seats: { type: 'integer', minimum: 1, maximum: 10 },
+    seats: { type: 'integer', minimum: 1 },
   },
   if: { properties: { plan: { const: 'pro' } }, required: ['plan'] },
   then: { properties: { seats: { maximum: 500 } } },
+  else: { properties: { seats: { maximum: 10 } } },
```

#### Verify

- Under each branch the field shows the limit you expect, and a value the form accepts passes validation on submit.
- A `transformErrors` that reads `params.multipleOf` of a field both declare a `multipleOf` for gets the multiple of both while live validation runs.
- A field a branch relabels keeps the branch's `title`, `description` and `default`.
- An array field whose branch declares one `items` schema keeps its own tuple positions, each with the branch's constraints.
- `retrieveSchema()` results hold the keywords of both the field and the branch.

### A then or else list beside a field's own oneOf or anyOf is merged with it

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `form`, `ui-schema`, `utils-api`
- schema: `any-of-one-of`, `defaults`
- affects: `data`, `code`, `experience`
- related: [ui-schema-option-entries-describe-own-options-with-all-of](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ui-schema-option-entries-describe-own-options-with-all-of.md), [option-both-lists-hold-is-offered-alone](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/option-both-lists-hold-is-offered-alone.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/then-else-option-list-merges-with-field-options.md

The `oneOf`/`anyOf` list of the `then` or `else` that applies used to replace the field's own, and now each own option is merged with each branch option. Rewrite `uiSchema.oneOf` entries for the own options, or move the own list into the `else`.

#### Detect

- In your schema: a field with a `oneOf` or `anyOf` of its own and an `if` whose `then` or `else` holds a list under the same keyword, without a `customMergeAllOf`: an `if` on the field, or one on the parent object declaring the field's list, as `then: { properties: { p: { oneOf: [C, D] } } }`.
- In your schema: a parent's `dependencies` schema declaring such a field's list, or the option of its own `anyOf` or `oneOf` the data picks, and a parent's branch declaring the list of a pattern or additional property, or of an array's `items` or `additionalItems` or a position of its tuple `items` or `prefixItems`, as `then: { properties: { arr: { items: { oneOf: [C, D] } } } }`.
- In your `uiSchema`: `oneOf`/`anyOf` entries for such a field, written for the branch's options.
- In your code or tests: `retrieveSchema()` results for such a field, or assertions on the options or labels its selector shows.
- On the rendered page: the selector offers more options than before, labelled after two options each, as "A, C".

#### Change

Before, the list of the `then` or `else` that applies replaced the field's own: `retrieveSchema()` returned the branch's options, `Form` offered them alone, and `uiSchema.oneOf[i]` described the branch's option at `i`.

Now the data has to match both lists, so the field offers each of its own options merged with each of the branch's, its own options first. Each pair keeps both options' constraints and takes the branch option's `title`, `description`, `default` and other annotations. Only those written on a branch's option that adds constraints to the field's option win: where it names a definition by `$ref`, the definition's annotations, and those of the options of a list the definition holds, give way to the field's option's. A `$ref` option repeating the field's option but for its annotations relabels it by its definition's annotations, unless the field's option is written as the same `$ref`, whose annotations written beside it stay. A pair whose options name different `$ref`s or `const`s, or `type`s no value meets both of, is left out ([#5930](https://github.com/rjsf-team/react-jsonschema-form/issues/5930), [#5953](https://github.com/rjsf-team/react-jsonschema-form/issues/5953)). `uiSchema.oneOf[i]` describes the field's own option at `i`, which each pair built from it reads, and each pair is labelled after both options, as "A, C".

A field a parent's `allOf` entry declares is conjoined with the branch's declaration after the branch is merged, as the parent's `allOf` is merged into it after its branches. So a list only the entry declares comes second, as "C, A", and a branch closing the field with `additionalProperties: false` closes it, so the properties the entry adds are left out. An option the branch adds to a list only the entry declares is left out where it differs from the entry's options only in its annotations, as a `default`, since the entry's list read after it takes it for an option the branch left out.

An option both lists hold, equal but for its annotations, is offered alone, so a branch narrowing the field's list to some of its options, or relabelling them, offers just those. An option that only names a definition by `$ref` is read as that definition, so one written inline beside it in the other list repeats it. See [An option both lists hold is offered alone](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/option-both-lists-hold-is-offered-alone.md).

```ts skip-check
const schema: RJSFSchema = {
  type: 'object',
  oneOf: [
    { title: 'A', properties: { a: { type: 'string' } } },
    { title: 'B', properties: { b: { type: 'string' } } },
  ],
  if: { properties: { x: { const: 1 } } },
  then: {
    oneOf: [
      { title: 'C', properties: { c: { type: 'string' } } },
      { title: 'D', properties: { d: { type: 'number' } } },
    ],
  },
};
createSchemaUtils(context, schema).retrieveSchema(schema, { x: 1 }).oneOf.map((option) => option.title);
// Before: ['C', 'D']. After: ['C', 'D', 'C', 'D'], A×C, A×D, B×C and B×D, which Form labels 'A, C', 'A, D', 'B, C' and 'B, D'
```

Write the `uiSchema.oneOf`/`anyOf` entries for the field's own options, and give a branch option's label as its `title`:

```diff
 const uiSchema: UiSchema = {
   oneOf: [
-    { 'ui:title': 'uC' },
-    { 'ui:title': 'uD' },
+    { 'ui:title': 'uA' },
+    { 'ui:title': 'uB' },
   ],
 };
```

To keep offering the branch's options alone, move the field's own list into the `else`, so only one list applies at a time:

```diff
 const schema: RJSFSchema = {
   type: 'object',
-  oneOf: [A, B],
   if: { properties: { x: { const: 1 } } },
   then: { oneOf: [C, D] },
+  else: { oneOf: [A, B] },
 };
```

For an `if` on the parent object, move `properties.p.oneOf` into the parent's `else` the same way, as `else: { properties: { p: { oneOf: [A, B] } } }`. A parent's `dependencies: { x: S }` has no `else`, so write it as `if: { required: ['x'] }, then: S` and do the same.

See [`oneOf`, `anyOf`, and `allOf`](https://rjsf-team.github.io/react-jsonschema-form/docs/json-schema/oneof#allof) for how merged options are built and labelled.

#### Verify

- The selector offers the options you expect, labelled from your `uiSchema` entries and the branch options' `title`s.

### A tuple in a then or else is met with the field's tuple position by position

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `form`, `utils-api`, `ui-schema`
- schema: `arrays`, `defaults`
- affects: `data`, `appearance`
- related: [then-else-option-list-merges-with-field-options](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/then-else-option-list-merges-with-field-options.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/then-else-tuple-meets-field-tuple-by-position.md

A tuple a `then`, `else` or `dependencies` schema declares replaced the array's own, and now each position takes both, or the other side's rest past its end. Close a shorter branch tuple with `additionalItems: false` (`items: false` beside `prefixItems`).

#### Detect

- In your schema: an array field with a tuple, `items` as a list or `prefixItems`, and a `then`, `else` or `dependencies` schema declaring a shorter tuple for it under the same keyword, on the field or on a parent object, as `then: { properties: { p: { items: [{ title: 'Short name' }] } } }`.
- In your schema: such a field with `additionalItems`, or `items` beside `prefixItems`, whose branch declares a longer tuple than the field's own, on the field or on a parent object, as `then: { items: [{}, { title: 'Width' }] }` for a field with one position.
- In your schema: an array field with a tuple whose `additionalItems`, or `items` beside `prefixItems`, a branch declares too, with a `true` or `false` on either side, as `then: { additionalItems: { minimum: 5 } }` for a field declaring `additionalItems: false`; the same with `unevaluatedItems` where the branch is on a parent object; a branch declaring `additionalItems: false` with no `items` beside it; a branch tuple with a `false` position; a field whose `items`, one schema or a list, a branch declares as `true`; or a field declaring `items: false` whose branch declares `items` too.
- In your code or tests: `retrieveSchema()` results for any array field whose branch declares a tuple under the same keyword, whatever its length, since each position now keeps the field's own constraints; `getDefaultFormState()` results holding the default of a field the bullets above describe; or assertions on the rows such a field renders.
- In your uiSchema: a `uiSchema.additionalItems` entry on such a field whose branch also declares `additionalItems`.
- On the rendered page: the field renders its own positions past a shorter branch tuple, where it rendered only the branch's, and renders a position only a longer branch tuple declares with the type of the field's `additionalItems`.

#### Change

Before, the branch's tuple replaced the field's own, so the form rendered and filled only the branch's positions, though the validator accepted items at the field's positions past them. Now the two tuples are met position by position. Each position keeps the constraints of both, and a position only the field declares also takes the branch's `additionalItems`, or its `items` beside `prefixItems`, where the branch declares one, or else its `unevaluatedItems`. A position only a branch declares likewise takes the field's `additionalItems`, or its `items` beside `prefixItems`, whether the branch is on the field or on a parent, so it renders with that schema's type and is filled with its `default`. Where the field declares neither, the position takes the field's `unevaluatedItems` where only a parent's branch declares it, as `then: { properties: { p: … } }`, and not where a branch on the field itself does, alone or beside a parent's.

With this schema and the form data `{ mode: 'short' }`, `p` rendered one row, Short name, and `getDefaultFormState()` filled `p: [undefined]`. It now renders Short name and Age, and fills `p: [undefined, undefined]`:

```ts
import { RJSFSchema } from '@rjsf/utils';

const schema: RJSFSchema = {
  type: 'object',
  properties: {
    mode: { type: 'string', enum: ['short', 'long'] },
    p: { type: 'array', items: [{ type: 'string', title: 'Name' }, { type: 'number', title: 'Age' }] },
  },
  if: { properties: { mode: { const: 'short' } }, required: ['mode'] },
  then: { properties: { p: { items: [{ type: 'string', title: 'Short name' }] } } },
};
```

The items past the tuple are met the same way. Before, where either side declared `true` or `false` for them under `additionalItems`, or `items` beside `prefixItems`, what the branch declared replaced what the field declared. Now they take both. A `false` on either side allows no item past the tuple, so a branch's `additionalItems`, or `items` beside `prefixItems`, can't reopen a tuple the field closes with the same keyword, and a `true` leaves the other side's schema in place. A branch's `additionalItems: false` with no `items` beside it is the exception: a validator ignores it there, so it no longer closes the field's tuple, and the form offers to add the items the field's own `additionalItems` describes. A field's `items` and a branch's are met alike where either is `true` or `false`, so a branch's `items: true` leaves the field's item schema or tuple in place. The same holds for `unevaluatedItems` where the branch is on a parent object, as `then: { properties: { p: … } }`. A `false` at a position of the met tuple ends the tuple there, and the field is closed past it. With this schema the form offered to add items, which the validator rejected. It now offers none:

```ts
import { RJSFSchema } from '@rjsf/utils';

const schema: RJSFSchema = {
  type: 'array',
  items: [{ type: 'string' }],
  additionalItems: false,
  if: true,
  then: { additionalItems: { minimum: 5 } },
};
```

To keep a shorter tuple, close the branch's tuple with `additionalItems: false`, or with `items: false` or `unevaluatedItems: false` beside `prefixItems`. The validator then rejects an item past it as well:

```diff
-  then: { properties: { p: { items: [{ type: 'string', title: 'Short name' }] } } },
+  then: { properties: { p: { items: [{ type: 'string', title: 'Short name' }], additionalItems: false } } },
```

A branch that also declares `additionalItems` can't be closed this way. The rows past its tuple were additional items and are now positions of the field's tuple, so they read `uiSchema.items` at their index where they read `uiSchema.additionalItems`, and they no longer offer Remove. Move the entry to each of those positions:

```ts
import { RJSFSchema } from '@rjsf/utils';

const schema: RJSFSchema = {
  type: 'array',
  items: [
    { type: 'string', title: 'Unit', enum: ['size', 'text'] },
    { type: 'string', title: 'First' },
    { type: 'string', title: 'Second' },
  ],
  if: { items: [{ const: 'size' }] },
  then: { items: [{}], additionalItems: { enum: ['S', 'M', 'L'] } },
};
```

```diff
-const uiSchema = { additionalItems: { 'ui:widget': 'radio' } };
+const uiSchema = { items: [{}, { 'ui:widget': 'radio' }, { 'ui:widget': 'radio' }] };
```

A branch's longer tuple changes the form too. With this schema, the branch's second position was retrieved as `{ title: 'Width' }` and `getDefaultFormState()` filled `[undefined, undefined]`. It is now retrieved as `{ type: 'number', default: 3, title: 'Width' }` and renders as a number field, and `getDefaultFormState()` fills `[undefined, 3]`. The validator already rejected anything but a number there:

```ts
import { RJSFSchema } from '@rjsf/utils';

const schema: RJSFSchema = {
  type: 'array',
  items: [{ type: 'string', title: 'Label' }],
  additionalItems: { type: 'number', default: 3 },
  if: true,
  then: { items: [{}, { title: 'Width' }] },
};
```

#### Verify

- The field renders the rows you expect under each branch, and `getDefaultFormState()` fills that many items.
- Each row keeps the constraints the field declares for its position beside those the branch adds.
- A row only a longer branch tuple declares renders with the type of the field's `additionalItems`, and a form with no data for it fills that schema's `default`.
- A field whose tuple either side closes offers no Add button, and an added item keeps the constraints the field declares for the items past its tuple.
- The rows past the branch's tuple take the uiSchema you set for their positions, and offer no Remove button.

### TimeWidget appends the local UTC offset to a time value

- packages: `@rjsf/core`, `@rjsf/daisyui`, `@rjsf/mantine`
- uses: `form`
- schema: `dates`
- affects: `data`
- related: [validator-ajv8-time-format-requires-timezone-offset](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/validator-ajv8-time-format-requires-timezone-offset.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/time-widget-appends-utc-offset.md

The `TimeWidget` of core, daisyui and mantine now appends the browser offset to a `format: "time"` value when it changes, giving `14:30:00-04:00` in place of `14:30:00`. Make the code that reads the value accept an offset, or switch the field to `iso-time`.

#### Detect

- In your schema: `format: "time"` on a string field.
- In `onChange`/`onSubmit` data, your backend or test assertions: a time value such as `14:30:00-04:00` where it used to be `14:30:00`.

#### Change

`@rjsf/core`'s `TimeWidget` (used for `format: "time"` by every theme without its own) and the `TimeWidget`s of `@rjsf/daisyui` and `@rjsf/mantine` now append the browser's local UTC offset to the value whenever it changes. The stored value then satisfies the JSON Schema `time` format, which `@rjsf/validator-ajv8` now enforces (see [validator-ajv8 rejects a time value without a timezone offset](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/validator-ajv8-time-format-requires-timezone-offset.md)). The offset is stripped back off for display in the time input. `format: "date-time"` and `alt-datetime` already emitted `Z`-suffixed UTC strings and are unaffected.

When the widget resaves a stored value, it reads the wall-clock time in the browser's current offset. A value that already carried a different offset ends up naming a different instant.

Make the code that reads the value accept an offset, for example by parsing it as an RFC 3339 `full-time`.

To keep values without an offset, change the field's schema to `format: "iso-time"`. The same widget renders it and adds no offset. A stored value that carries one anyway is still stripped for display.

```diff
 "startsAt": {
   "type": "string",
-  "format": "time"
+  "format": "iso-time"
 }
```

#### Verify

- Picking a time in a `format: "time"` field yields a value ending in your browser's offset (`Z` or `+HH:MM`/`-HH:MM`), and the input still shows only the time.
- A field switched to `format: "iso-time"` yields the time with no offset.

### A transformChange that drops a cleared key loses the clear

- packages: `@rjsf/core`
- uses: `form-props`
- schema: `defaults`
- affects: `data`, `code`
- related: [refuse-or-rewrite-edits-in-transform-change](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/refuse-or-rewrite-edits-in-transform-change.md), [cleared-field-takes-a-changed-fields-default](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/cleared-field-takes-a-changed-fields-default.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/transform-change-keeps-cleared-keys.md

Under `useDefaultIfFormDataUndefined`, a clear now holds only while the key is there holding `undefined`, and a missing key no longer counts as cleared. Pass the `undefined` through in `transformChange`, and copy with `structuredClone()`.

#### Detect

- `mergeDefaultsIntoFormData: 'useDefaultIfFormDataUndefined'` in your `defaultFormStateBehavior`.
- A `transformChange` in your code that removes keys holding `undefined`, for example by destructuring them away.
- A `transformChange` that copies with `JSON.parse(JSON.stringify(next))`.
- On the rendered page, a field the user cleared that fills its default back in.

#### Change

A clear holds only while the key is there holding `undefined`. A missing key used to count as cleared too. Pass the `undefined` through to keep it:

```diff
-const transformChange = ({ code, ...rest }) => (code ? { ...rest, code: code.toUpperCase() } : rest);
+const transformChange = (next) => (next.code === undefined ? next : { ...next, code: next.code.toUpperCase() });
```

`JSON.parse(JSON.stringify(next))` drops every `undefined`. Copy with `structuredClone()` instead:

```diff
-const copy = JSON.parse(JSON.stringify(next));
+const copy = structuredClone(next);
```

#### Verify

- A field the user cleared stays empty after the next edit elsewhere in the form.
- See [Refusing or rewriting an edit moves from onChange to transformChange](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/refuse-or-rewrite-edits-in-transform-change.md) for the other rules `transformChange` has to follow.

### A typeless falsy const writes its value with constAsDefaults never

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `form-props`
- schema: `enums`, `defaults`, `type-lists`
- affects: `data`, `appearance`
- related: [typeless-constant-options-render-a-select](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/typeless-constant-options-render-a-select.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/typeless-falsy-const-writes-data-with-const-as-defaults-never.md

A typeless `{ "const": null }` used to render as unsupported and now renders `NullField`; with `constAsDefaults: never` it and a required typeless `{ "const": false }` now write their value on mount. Drop the property if the key must stay absent.

#### Detect

- In your `Form` props: `defaultFormStateBehavior.constAsDefaults` set to `'never'`.
- In your schema: a property with no `type` and `"const": null`, or a required one with `"const": false`.
- In your data: that key now holds `null` or `false` on mount where it was absent.

#### Change

`getSchemaType()` returned `undefined` for a typeless schema whose `const` was falsy (`0`, `false`, `''` or `null`), which rendered those as unsupported fields. A typeless `{ "const": null }` now resolves to `null` and renders through `NullField`, like an explicit `{ "type": "null" }`.

At the default `constAsDefaults` nothing changes in the data, since such a property already contributed its constant as its default. With `'never'`, a typeless `{ "const": null }` and a required typeless `{ "const": false }` now write `null` and `false` on mount. The first is the `null` default the form fills in for a `type: 'null'` value, and the second the required-boolean default. Each matches what the explicit `type` spelling already did. Required `{ "const": 0 }` and `{ "const": "" }` are unaffected.

If your form relied on those keys staying absent, drop the property from the schema:

```diff
 "properties": {
-  "placeholder": { "const": null },
   "name": { "type": "string" }
 }
```

#### Verify

- The data on mount holds exactly the keys you expect, and the typeless and explicitly typed spellings agree.

### ui:emptyValue fills a blank field on first render and after a reset

- packages: `@rjsf/core`
- uses: `ui-schema`
- schema: `any`
- affects: `data`
- related: [defaults-are-filled-in-without-onchange](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/defaults-are-filled-in-without-onchange.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ui-empty-value-fills-blank-fields-on-mount.md

`ui:emptyValue` used to apply only when a user cleared a field; it now fills any blank field on first render and after a reset. Expect the key in `formData` from the start, or remove the `ui:emptyValue`.

#### Detect

- In your `uiSchema`: `ui:emptyValue` on a field that has no `formData` and no schema `default`.
- In your `onSubmit` data or tests: that field's key now appears with the `ui:emptyValue` value before the user has touched it.

#### Change

`ui:emptyValue` now applies whenever the field is blank: on initial render, after a form reset, and when cleared. `getDefaultFormState()` reads the `uiSchema` while computing defaults to pick it up. A field you set it on is filled with that value instead of staying `undefined` and being left out of `formData` until the user clears it once. The form also fills its defaults in again when a `ui:emptyValue` changes; see [Form no longer calls onChange on mount for defaults](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/defaults-are-filled-in-without-onchange.md).

If your code relied on the key being absent, remove the `ui:emptyValue` or handle the value in your submit code. See [`ui:emptyValue`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/uiSchema#emptyvalue).

#### Verify

- A fresh or reset form reports the `ui:emptyValue` for each blank field that sets one, and your submit handling accepts it.

### ui:required and omitExtraData follow the anyOf or oneOf option on screen

- packages: `@rjsf/core`
- uses: `ui-schema`, `form-props`
- schema: `any-of-one-of`, `refs`
- affects: `data`, `experience`
- related: [selected-option-stays-while-you-type](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/selected-option-stays-while-you-type.md), [sanitize-keeps-or-drops-values-by-field-tree](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/sanitize-keeps-or-drops-values-by-field-tree.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ui-required-and-omit-extra-data-read-option-on-screen.md

The `ui:required` check and `omitExtraData` used to read the option the data matched best, and now read the option the field shows and the cycles the user expanded. Update tests that expect the old errors or the old omitted data.

#### Detect

- Your uiSchema sets `ui:required` on a field inside an `anyOf`/`oneOf` option or below a recursive `$ref`.
- Your form passes `omitExtraData` (with or without `liveOmit`), and its schema has `anyOf`/`oneOf` options.
- Tests that submit or live-validate such a form and assert the errors or the data.

#### Change

The `ui:required` check and omitting extra data read the option a field shows and the cycles the user expanded. `Form` passes them through a new optional `fieldState` argument of `getUiRequiredErrorSchema()` and `omitExtraData()`.

No code has to change. Update tests; "before" is what 6.11.0 gives:

- With `thing: { anyOf: [{ properties: { aField } }, { properties: { bField } }] }`, `ui:required` on `bField` and the data `{ thing: { aField: 'a' } }`, a field showing the second option now blocks the submit for the missing `bField`. The check used to read the first option, which the data matches best.
- With a recursive `node` whose `child` is `{ $ref: node }`, `ui:required` on `child.name` blocks the submit once the user expands `child`, and not before.
- Omitting keeps the data of the option shown. With `thing: { anyOf: [{ properties: { a } }, { properties: { b } }] }`, the data `{ thing: { b: 'v' } }` and the first option shown, submitting with `omitExtraData` drops `b`, which the option on screen has no field for. It kept `b` while the option was read from the data.
- An edit reads the option the field shows while it is made, so live omitting and live validation agree with the screen. With the root `oneOf: [{ title: 'A', properties: { a: { type: 'string' } } }, { title: 'B', properties: { a: { type: 'string', maxLength: 2 }, b: { type: 'string' } } }]`, `omitExtraData` and `liveOmit: 'onChange'`, select `B`, type `z` into `root_b` and `abc` into `root_a`. Before: the selector went to `A`, which the data now matches, and `b` was dropped with `root_b`. After: `B` stays on screen with `root_b`, and the data is `{ a: 'abc', b: 'z' }`. With `ui:required` on `b` and `liveValidate: 'onChange'` in place of the omit, the same steps report `.b must have required property 'b'` under `B`, where the form showed `A` and no error.

#### Verify

- A `ui:required` field in the option on screen blocks submit; one in a hidden option or a collapsed cycle doesn't.
- With `omitExtraData`, submitted data holds the keys of the option on screen.
- Omitting still prunes an optional object whose filtered content is all empty, and an `anyOf` over empty data still applies every branch, as before.

### An untyped field's object default no longer fills in keys its data lacks

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `form`
- schema: `defaults`, `type-lists`
- affects: `data`
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/untyped-field-object-default-no-longer-fills-data.md

A field with no `type` and an object `default` used to merge that default into its object data; once the form has generated its defaults, the data now stands as it is. Give the field `type: 'object'` and per-property defaults to keep the keys filled in.

#### Detect

- In your schema, a field with no `type` whose `default` is an object.
- In your form data, an object for that field that lacks some of the default's keys.

#### Change

Once the form has generated its defaults (`initialDefaultsGenerated`), `getDefaultFormState()` keeps an untyped field's object data as it stands, as it already did for a `type: 'object'` field. With `{ default: { a: 1 } }` and data `{ b: 2 }`, the result used to be `{ a: 1, b: 2 }` and is now `{ b: 2 }`. Object data the field can't take, such as one its `allOf` types as a string, still takes its defaults.

To keep filling those keys, give the field a type and declare them as properties with defaults ([#5523](https://github.com/rjsf-team/react-jsonschema-form/issues/5523)):

```diff
 const schema: RJSFSchema = {
-  default: { a: 1 },
+  type: 'object',
+  properties: { a: { type: 'number', default: 1 } },
 };
```

#### Verify

- The field's data shows the default's keys where you declared them as properties.

### validator-ajv8 no longer writes defaults or coerced values into the data in isValid

- packages: `@rjsf/validator-ajv8`
- uses: `custom-validator`
- schema: `any`
- affects: `data`, `code`
- related: [custom-validator-isvalid-must-not-change-data](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-validator-isvalid-must-not-change-data.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/validator-ajv8-isvalid-validates-a-copy.md

With Ajv's `useDefaults`, `coerceTypes`, `removeAdditional` or a `modifying` keyword, `isValid()` used to change the form's data and now validates a copy. Code that relied on that change applies it through `validateFormData()` or the form's own defaults.

#### Detect

- In your code: `customizeValidator()` with `ajvOptionsOverrides` setting `useDefaults`, `coerceTypes` or `removeAdditional`, or a custom keyword registered with `modifying: true`.
- Code or tests that expect the form's data, or the data passed to `isValid()`, to hold Ajv's defaults or coerced values, or to lose removed properties, after the form checked a condition or an option.

#### Change

`isValid()` validates a copy of the data under those options. Ajv used to write defaults and coerced values into the form's data, and delete properties from it, while the form checked a condition or an option. `validateFormData()` and `rawValidation()` still validate the data itself, so they still apply those changes.

```ts
import { RJSFSchema } from '@rjsf/utils';
import { customizeValidator } from '@rjsf/validator-ajv8';

const validator = customizeValidator({ ajvOptionsOverrides: { useDefaults: true } });
const schema: RJSFSchema = { type: 'object', properties: { flag: { type: 'string', default: 'on' } } };
const formData = {};
validator.isValid(schema, formData, schema);
// Before: formData is { flag: 'on' }. After: formData is {}, and isValid() still returns true
```

Where you relied on `isValid()` filling the data, call `validateFormData()` on it, or let the form's defaults (`default` in the schema) fill it.

#### Verify

- `isValid()` returns the same result as before and leaves the data you pass unchanged.
- Submitted data still holds what `validateFormData()` writes under `useDefaults` or `coerceTypes`.

### validator-ajv8 rejects a time value without a timezone offset

- packages: `@rjsf/validator-ajv8`
- uses: `form`
- schema: `dates`
- affects: `data`, `experience`, `setup`
- related: [time-widget-appends-utc-offset](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/time-widget-appends-utc-offset.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/validator-ajv8-time-format-requires-timezone-offset.md

`@rjsf/validator-ajv8` now uses `ajv-formats` 3, which fails a `format: "time"` value such as `14:30:00` that has no `Z` or `+HH:MM` offset. Backfill stored values with an offset, let the widget resave them, or switch the field to `iso-time`.

#### Detect

- In your schema: `format: "time"`, with saved `formData` for that field like `14:30:00` (no `Z`, no `+HH:MM`/`-HH:MM`).
- On the rendered page or in your tests: a format error on a time field loaded from that saved data, and submit blocked by it.
- In your lockfile: `ajv-formats` resolves to 3.x under `@rjsf/validator-ajv8` (it was 2.x).

#### Change

`@rjsf/validator-ajv8` now depends on `ajv-formats` 3.x. Per [RFC 3339](https://datatracker.ietf.org/doc/html/rfc3339#section-5.6), `ajv-formats` 3 requires a `time` value to include a timezone offset (`Z`, or `+HH:MM`/`-HH:MM`). The offset used to be optional for `time` alone. `date-time` already required one in `ajv-formats` 2.x and is unaffected.

Stored `time` values without an offset now fail validation. Pick one of these:

- Let the widget resave the value the next time a user edits the field. `TimeWidget` now appends the browser's local offset on change (see [TimeWidget appends the local UTC offset to a time value](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/time-widget-appends-utc-offset.md)). It reads the wall-clock value in the browser's current offset, so a value entered in another timezone ends up naming a different instant.
- Backfill the stored data with an explicit offset, for example treating legacy values as UTC and appending `Z`.
- Keep accepting offset-less values for a field by changing its schema to `format: "iso-time"` (or `format: "iso-date-time"` in place of `format: "date-time"`). `ajv-formats` 3 added these as formats whose timezone is optional. RJSF renders them with the same `TimeWidget`/`DateTimeWidget` (including the `DateTimeWidget`s of `@rjsf/antd` and `@rjsf/daisyui`) and adds no offset for them, so their values behave as `format: "time"`/`format: "date-time"` did before. A stored value that carries an offset anyway is still stripped for display.

```diff
 "startsAt": {
   "type": "string",
-  "format": "time"
+  "format": "iso-time"
 }
```

#### Verify

- The form loads the saved time values without a format error and submits them.
- With `iso-time`, the value a user picks is stored without an offset.

### validator-ajv8 fails every validation of a schema naming a draft it doesn't support

- packages: `@rjsf/validator-ajv8`
- uses: `form`
- schema: `any`
- affects: `data`, `setup`
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/validator-ajv8-unsupported-schema-draft-fails-every-validation.md

A schema with a `oneOf`, `anyOf` or `if` whose `$schema` names a draft its validator doesn't check used to submit, checked as the validator's draft, and now fails every validation. Import the validator from that draft's entry point, or correct `$schema`.

#### Detect

- In your schema: a root `$schema` naming a JSON Schema draft that your `@rjsf/validator-ajv8` validator doesn't check. Examples are `"$schema": "https://json-schema.org/draft/2020-12/schema"` with the default validator, which checks draft-07, and a draft-07 `$schema` with a validator built with `AjvClass: Ajv2020`.
- In your schema: a root `$schema` that misspells its draft's, with `http` for `https` or the reverse, such as `"$schema": "https://json-schema.org/draft-07/schema#"`. The validator doesn't hold a meta schema under that URL.
- On the rendered page or in your tests: such a form that holds a `oneOf`, an `anyOf` or an `if` used to submit. It now shows this error on every submit and, under live validation, on every change:

  ```text
  This validator does not support the schema's "$schema", "https://json-schema.org/draft/2020-12/schema". Import the validator from "@rjsf/validator-ajv8/2020" instead.
  ```

- In the browser console: the same text as a warning while such a form renders.
- In your code or tests: a match on `no schema with key or ref`, the text of the error such a schema reported when it held no `oneOf`, `anyOf` or `if`.

#### Change

Without a `oneOf`, an `anyOf` or an `if`, such a form reported `no schema with key or ref "https://json-schema.org/draft/2020-12/schema"` on every validation, so it could not be submitted. With one, the form asked the validator about its options or conditions first. The validator then checked the data as its own draft, without the keywords that draft doesn't know, such as `prefixItems` or `dependentRequired`, so the form submitted.

Every such schema now fails every validation, on a submit and under live validation, with one error. Its first sentence quotes the `$schema`, and the rest says what to change.

Where it ends with `Import the validator from "@rjsf/validator-ajv8/2020" instead.`, import the validator from the entry point it names: `@rjsf/validator-ajv8/2020` for 2020-12, `@rjsf/validator-ajv8/2019` for 2019-09, or the package root for draft-07. Each also exports a `customizeValidator()` that takes the same options:

```diff
-import validator from '@rjsf/validator-ajv8';
+import validator from '@rjsf/validator-ajv8/2020';
```

To keep the data checked as draft-07, as it was, name draft-07 in `$schema` or remove the keyword:

```diff
 {
-  "$schema": "https://json-schema.org/draft/2020-12/schema",
+  "$schema": "http://json-schema.org/draft-07/schema#",
   "type": "object",
   "oneOf": [{ "required": ["email"] }, { "required": ["phone"] }]
 }
```

Where it ends with `Import the validator from "@rjsf/validator-ajv8" and drop the "AjvClass" option.`, the validator was built with an `AjvClass`, which wins at every entry point. Remove the option, and import `customizeValidator()` from the entry point the error names where you don't already:

```diff
 import { customizeValidator } from '@rjsf/validator-ajv8';
-import { Ajv2020 } from 'ajv/dist/2020';

-const validator = customizeValidator({ AjvClass: Ajv2020, customFormats });
+const validator = customizeValidator({ customFormats });
```

Where it says `It misspells "http://json-schema.org/draft-07/schema".`, write `$schema` as the error spells it. Draft-07 starts with `http://`, and 2019-09 and 2020-12 start with `https://`. When one of the two sentences above follows, do that as well:

```diff
 {
-  "$schema": "https://json-schema.org/draft-07/schema#",
+  "$schema": "http://json-schema.org/draft-07/schema#",
   "type": "object",
   "oneOf": [{ "required": ["email"] }, { "required": ["phone"] }]
 }
```

Where it ends with `Pass its meta-schema in the "additionalMetaSchemas" option.`, no entry point checks the draft, such as draft-06. See [additionalMetaSchemas](https://rjsf-team.github.io/react-jsonschema-form/docs/usage/validation#additionalmetaschemas). [JSON Schema versions](https://rjsf-team.github.io/react-jsonschema-form/docs/json-schema/versions) lists which draft each validator checks.

Update code and tests that match `no schema with key or ref` to match the new text.

#### Verify

- The form submits, and neither the error list nor the console shows the message.
- With the entry point for the schema's draft, the keywords of that draft now report errors, so data that used to submit can fail on a `prefixItems` or a `dependentRequired` rule.

## Markup and styles

Update CSS rules, selectors and DOM snapshots that rely on class names, elements or nesting.

### An additionalProperties entry never renders the Optional Data Controls

- packages: `@rjsf/core`
- uses: `ui-schema`, `markup`
- schema: `additional-properties`
- affects: `appearance`, `experience`
- related: [root-field-has-no-optional-data-controls](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/root-field-has-no-optional-data-controls.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/additional-property-entry-has-no-optional-data-controls.md

`enableOptionalDataFieldForType` used to give `additionalProperties` entries Add and Remove controls, and no longer applies to them or the options they show. Update tests, snapshots and styles, and remove an entry with its own remove button.

#### Detect

- Your uiSchema sets `enableOptionalDataFieldForType`, in `ui:globalOptions`, on an `additionalProperties` entry or on an option it shows.
- Tests, snapshots or CSS that use an entry's `__optionalAdd` or `__optionalRemove` button, or its `rjsf-optional-object-field` or `rjsf-optional-array-field` class.

#### Change

The option no longer applies to an `additionalProperties` entry or the `anyOf`/`oneOf` options it shows, wherever it is set. Their Remove button could only store `''`, which blocked submit. An entry is now removed by its own remove button, or stays where a layout grid names its key, which leaves it none. Its object or array no longer has the `rjsf-optional-object-field` or `rjsf-optional-array-field` class.

No code has to change. Update tests, snapshots and styles, and remove an entry with its own remove button, where it has one, instead:

```diff
-await user.click(container.querySelector('[id$="__optionalRemove"]')!);
+await user.click(container.querySelector('.rjsf-object-property-remove')!);
```

#### Verify

- Entries render without optional controls, and an object or array declared inside an entry keeps its controls.

### ADDITIONAL_PROPERTY_FLAG counts only when set to a truthy value

- packages: `@rjsf/core`
- uses: `custom-fields`, `custom-templates`, `utils-api`
- schema: `additional-properties`
- affects: `appearance`, `code`, `experience`
- codemod: `renames`
- related: [rjsf-marked-schema-has-no-index-signature](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/rjsf-marked-schema-has-no-index-signature.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/additional-property-flag-counts-only-when-truthy.md

A schema with `ADDITIONAL_PROPERTY_FLAG` set to `false` or `undefined` used to draw a key input and remove button, and now renders as a plain declared field. Leave the flag out unless the field is an additional property, and read it with `hasSchemaMarker()`.

#### Detect

- Your code sets `ADDITIONAL_PROPERTY_FLAG` to `false` or `undefined` on a schema, such as `{ ...schema, [ADDITIONAL_PROPERTY_FLAG]: false }`.
- Your custom template tests `ADDITIONAL_PROPERTY_FLAG in schema`.
- On the rendered page, a field that used to show a key input and remove button no longer does, or is labelled by its `title` where it used to show its key.

#### Change

In 6.x, `WrapIfAdditionalTemplate`, in `@rjsf/core` and every theme, and the label `SchemaField` picked read `ADDITIONAL_PROPERTY_FLAG` by its presence, while the rest of RJSF read it by its value. A schema with the flag set to `undefined` or `false` drew a key input and remove button and was labelled by its key, but was otherwise a declared property. Those reads now take the flag's value too, so such a field renders as a plain declared field, with no key input or remove button, labelled by its `title` where it has one.

Setting the flag to `true` brings the key input back, but makes the field an additional property everywhere else as well. Set it to `true` only for a field that is an additional property; otherwise leave it out:

```diff
-const extra = { ...schema, [ADDITIONAL_PROPERTY_FLAG]: false };
+const extra = schema;
```

A custom template that tests `ADDITIONAL_PROPERTY_FLAG in schema` still draws a key input and remove button for a field whose flag is falsy, unlike the templates RJSF ships. Read the flag with [`hasSchemaMarker()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#hasschemamarker) to match them:

```diff
-const additional = ADDITIONAL_PROPERTY_FLAG in schema;
+const additional = hasSchemaMarker(schema, ADDITIONAL_PROPERTY_FLAG);
```

#### Verify

- A field without the flag renders with no key input or remove button and takes its label from `title`.
- If you set the flag to `true`, check the side effects. The field's uiSchema is read from `uiSchema.additionalProperties` instead of `uiSchema[key]`. Under `constAsDefaults: 'always'`, the computed defaults drop it where the object's `const` doesn't name its key. `omitExtraData` drops it, and `getDisplayLabel()` gives an object or array field a label.
- Your custom template shows a key input only for fields whose flag is truthy. On TypeScript, see [RJSFMarkedSchema has no index signature](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/rjsf-marked-schema-has-no-index-signature.md) for typed marker reads.

### An anyOf or oneOf field is labelled once by its own template whichever option is selected

- packages: `@rjsf/core`
- uses: `ui-schema`, `markup`
- schema: `any-of-one-of`
- affects: `appearance`, `experience`
- related: [field-template-reads-the-presentation-plan](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/field-template-reads-the-presentation-plan.md), [widget-reads-the-presentation-plan](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/widget-reads-the-presentation-plan.md), [label-and-title-ids-move-to-spans](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/label-and-title-ids-move-to-spans.md), [non-object-option-inherits-field-keywords](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/non-object-option-inherits-field-keywords.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/any-of-one-of-field-labelled-once-by-its-template.md

An `anyOf`/`oneOf` field's template now draws its label, description, help, errors and its one `*`, so the selected option draws no second label or marker. Update tests and snapshots, and give an option its own `uiSchema` or `title` to label it.

#### Detect

- `anyOf` or `oneOf` in your schema, and tests or snapshots that read those fields' labels, descriptions, `*` or errors.
- `ui:title` or `ui:description` set in your `uiSchema` on an `anyOf`/`oneOf` field whose options have no `uiSchema` of their own.
- On the rendered page, the selected option's control used to draw a second label beneath the field's ([#5358](https://github.com/rjsf-team/react-jsonschema-form/issues/5358)), or a required field showed a `*` on the option's label or heading.

#### Change

The field's template labels the field and draws its description, help and errors, whichever option is selected. The option's control no longer draws a second label, and the errors no longer disappear with a `null` option.

- An option's own title and description render beneath the field's only where they say something else, the description under [`optionDescriptionId()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#optiondescriptionid). For a field that isn't an object, which other keywords an option takes from it is in [A non-object field's anyOf or oneOf option renders with its parent's keywords](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/non-object-option-inherits-field-keywords.md).
- An option given no `uiSchema` of its own no longer takes the field's `ui:title` and `ui:description` in place of its own. Give the option its own `uiSchema`, or a `title` in its schema, to label it.
- An option with no title of its own takes the field's label instead of its property name. That is its control's label in a theme whose selector draws the field's label itself, as `@rjsf/mui`'s, `@rjsf/chakra-ui`'s, `@rjsf/fluentui-rc`'s and `@rjsf/mantine`'s do, and its heading while an optional data control keeps the selector off screen, with the field's description beneath that heading.
- An object with no properties of its own beside its options is labelled as the field rendering those options is. One with properties keeps drawing its heading, under the `XxxOf` ids it renders beside the options with.
- A required field shows one `*`, on the field's own label, whichever option is selected and whether its template or its selector draws that label ([#5573](https://github.com/rjsf-team/react-jsonschema-form/issues/5573)). The selected option's own label or heading stays unmarked, and its control stays `required`.

A form using the built-in templates and widgets needs nothing else. A custom template or widget that marks a label from `required` is covered in [A custom FieldTemplate, ObjectFieldTemplate or ArrayFieldTemplate draws what the plan hands it](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/field-template-reads-the-presentation-plan.md) and [A custom widget reads its label, description and required marker from the plan](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/widget-reads-the-presentation-plan.md), and whether the label keeps its `for` in [Title and label ids move to a span](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/label-and-title-ids-move-to-spans.md).

#### Verify

- An `anyOf`/`oneOf` field shows one label and one description, from the field, with the selected option's title beneath only where it differs.
- A required `anyOf`/`oneOf` field shows exactly one `*`, beside the field's label, and the option's input still carries `required`.
- Errors still show after you select a `null` option.

### Array items whose if gives them an enum no longer make the array a multi-select

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `form`, `utils-api`
- schema: `arrays`, `enums`, `defaults`
- affects: `appearance`, `data`
- related: [field-holding-no-value-shows-neither-if-branch](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/field-holding-no-value-shows-neither-if-branch.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/array-items-if-then-enum-no-longer-multi-select.md

An array whose `items` get an `enum` only from a `then` or `else` rendered checkboxes, and now renders a list of inputs, since its `items` are retrieved with no form data. Give `items` the `enum` itself to keep the checkboxes.

#### Detect

- In your schema: an array whose `items` have an `if` other than `true`, `false`, `{}` or a `$ref` to one, with a `then` or `else` that gives them an `enum`.
- On the rendered page: such an array renders a list of inputs where it rendered checkboxes or a multi-select.
- In your code: `isMultiSelect()` calls for such an array.

#### Change

An array's `items` are retrieved with no form data to decide its widget, and [a field holding no value shows neither branch of its if](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/field-holding-no-value-shows-neither-if-branch.md) ([#5895](https://github.com/rjsf-team/react-jsonschema-form/issues/5895)). So a `then` or `else` that gives the `items` an `enum` no longer makes the array a multi-select, whatever items it holds. `{ "type": "array", "uniqueItems": true, "items": { "type": "string", "if": { "minLength": 1 }, "then": { "enum": ["a", "b"] } } }` rendered checkboxes and now renders a list of text inputs. `isMultiSelect()` returns `false` for it, as `isSelect()` does for its `items`. Its `items` still show the `enum` for each item that meets the `if`.

To keep the checkboxes, give `items` the `enum` itself:

```diff
-"items": { "type": "string", "if": { "minLength": 1 }, "then": { "enum": ["a", "b"] } }
+"items": { "type": "string", "enum": ["a", "b"] }
```

#### Verify

- The array renders the checkboxes or multi-select you expect, and `isMultiSelect()` returns `true` for it.

### Core markup uses rjsf- prefixed marker classes and state attributes

- packages: `@rjsf/core`
- uses: `markup`
- schema: `any`
- affects: `appearance`
- codemod: `css-classes`
- related: [bootstrap-3-markup-moved-to-bootstrap3](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/bootstrap-3-markup-moved-to-bootstrap3.md), [daisyui-renders-core-components](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/daisyui-renders-core-components.md), [shadcn-renders-core-templates](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/shadcn-renders-core-templates.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/core-marker-classes-carry-rjsf-prefix.md

Core's marker classes now carry the `rjsf-` prefix, field state is a `data-invalid` or `data-disabled` attribute, and buttons are `rjsf-button` with an inline SVG. Update CSS selectors, test queries and snapshots to match.

#### Detect

- Selectors in your CSS or tests for `has-error`, `field-description`, `error-detail`, `errors`, `required`, `unsupported-field`, `field-radio-group`, `checkboxes`, `file-info`, `range-view`, `btn-now`, `btn-clear`, `btn-add`, `glyphicon`, or a `legend` heading a layout grid.
- Snapshot tests of forms rendered by `@rjsf/core`, or by a theme's components that fall back to core.
- CSS giving the `<form>` a `className` to keep `.rjsf` rules off it.

#### Change

Every marker class core renders carries the `rjsf-` prefix. Rename the unprefixed ones in your selectors:

```diff
-.field-description,
-.error-detail {
+.rjsf-field-description,
+.rjsf-error-detail {
```

The same applies to `rjsf-errors`, `rjsf-required`, `rjsf-unsupported-field`, `rjsf-field-radio-group`, `rjsf-checkboxes`, `rjsf-file-info`, `rjsf-range-view`, `rjsf-btn-now`, `rjsf-btn-clear` and the like. New markers such as `rjsf-field-label`, `rjsf-field-help`, `rjsf-checkbox` and `rjsf-radio` sit on the elements that carried only a Bootstrap class.

A field's state is now an attribute. `data-invalid` sits on the field's wrapper, label, description and help while it shows its own errors, and `data-disabled` sits on a disabled or read-only checkbox or radio option. The wrapper keeps its `rjsf-field-error` class, which every theme's wrapper carries.

```diff
-.has-error .control-label {
+[data-invalid].rjsf-field-label {
```

Buttons render as `<button class="rjsf-button rjsf-button-{kind}">` with an inline SVG icon in place of a glyphicon. A hidden field uses the `hidden` attribute.

The `<form>` keeps its `rjsf` class beside the `className` prop. A form given a `className` to keep `.rjsf` rules off it now takes them, `rjsf.css` and `rjsf-theme.css` included.

`TitleField` renders a `<div class="rjsf-title">` where it heads no `<fieldset>`, as in a layout grid's header. Aim a `legend` selector for that title at `.rjsf-title`.

The other themes fall back to core for a few components, which render the prefixed markers too: `UnsupportedField` in every theme, `FileWidget` and `ColorWidget` in most, and `AltDateWidget` in `@rjsf/daisyui`, `@rjsf/fluentui-rc`, `@rjsf/mui`, `@rjsf/react-bootstrap` and `@rjsf/shadcn`. `@rjsf/react-bootstrap` gives `AltDateWidget` Bootstrap 5 classes through its `classMap`, and `@rjsf/daisyui` and `@rjsf/shadcn` give it their own. Those two themes render most of core's templates through a class map of their own, see [daisyUI](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/daisyui-renders-core-components.md) and [shadcn](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/shadcn-renders-core-templates.md).

Update snapshots after renaming selectors.

#### Verify

- Error, description and help styles apply again on invalid fields.
- Test queries for buttons, errors and descriptions find their elements.
- Updated snapshots show only the `rjsf-` prefixed classes and the new attributes.

### A custom field rendering FallbackField without a plan gets its label from the value field

- packages: `@rjsf/core`
- uses: `custom-fields`, `markup`
- schema: `type-lists`
- affects: `appearance`, `code`, `experience`
- codemod: `flag`
- related: [custom-field-rendering-schemafield-gets-default-field](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-field-rendering-schemafield-gets-default-field.md), [named-custom-field-applies-once-per-data-path](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/named-custom-field-applies-once-per-data-path.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-field-fallbackfield-value-field-draws-label.md

A custom field that renders `FallbackField` without its `presentation` used to get no label, two labels or a crash depending on how it was named, and now always has the value field draw the label and description. Draw neither in the custom field.

#### Detect

- Your form sets [`useFallbackUiForUnsupportedType`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/form-props#usefallbackuiforunsupportedtype), and a custom field renders `registry.fields.FallbackField` without passing it a `presentation`.
- Tests or snapshots of that field's label and description, or duplicate labels or a duplicate description `id` on the rendered page.

#### Change

Such a custom field has the value field, below the type selector, draw the field's label and description, however the form reached the custom field ([#5389](https://github.com/rjsf-team/react-jsonschema-form/issues/5389)). Without a plan, `FallbackField` can't tell whether the custom field draws a label of its own, so it always has the value field draw one, which a custom field drawing none needs to give its value an accessible name.

"Before" is what 6.11.0 gives. With `schema: { type: 'object', properties: { val: { type: ['string', 'number'], title: 'Val', description: 'Desc' } } }` and a custom field `MyField` that draws no label or description of its own:

- `MyField` named by `ui:field`. Before: the page runs out of stack, since `FallbackField` rendered its value through `SchemaField` with the `uiSchema` that names `MyField`, which [is now applied once per data path](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/named-custom-field-applies-once-per-data-path.md). After: one label, `Val`, below the type selector, and one description.
- `MyField` named by the schema's `$id`. Before: two labels, `Val` and `Value`. After: one label, `Val`, below the type selector, and one description.
- `MyField` named by a `ui:field` that it removes from the `uiSchema` it passes on. Before: one label, `Value`, and no description. After: one label, `Val`, below the type selector, and one description.

A custom field that draws its own label and description gets both a second time on every one of those routes, the second description under the same `id` as its own. Leave the label and description to the value field:

```diff
 return (
   <>
-    <label>{schema.title}</label>
-    <p>{schema.description}</p>
     <registry.fields.FallbackField {...props} />
   </>
 );
```

#### Verify

- The field shows one label and one description, below the type selector.
- No two elements share the description `id`.

### DateElement no longer defaults its className to form-control

- packages: `@rjsf/utils`, `@rjsf/shadcn`, `@rjsf/fluentui-rc`
- uses: `custom-theme`, `custom-widgets`, `markup`
- schema: `dates`
- affects: `appearance`
- codemod: `flag`
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/date-element-has-no-default-class.md

`DateElement` in `@rjsf/utils` no longer defaults its `className` to `form-control`, so date selects rendered without one lose that class. A theme that wants it passes `className='form-control'`.

#### Detect

- `DateElement` from `@rjsf/utils` rendered in your theme or widget without a `className`, with a `SelectWidget` that renders the `className` it is handed.
- CSS, tests or snapshots expecting `form-control` on alt-date selects, including those of core's `AltDateWidget`.

#### Change

`DateElement` used to default its `className` to Bootstrap 3's `form-control`. It now has no default, so core's `AltDateWidget` no longer puts `form-control` on its date selects. `@rjsf/shadcn`'s alt-date selects lose a class the theme doesn't style. `@rjsf/fluentui-rc`'s `SelectWidget` adds `form-control` itself, so its date selects carry it once instead of twice.

A theme that wants the class passes it:

```diff
-<DateElement {...elemProps} />
+<DateElement {...elemProps} className='form-control' />
```

#### Verify

- Date selects carry the classes your theme passes, and snapshots show no `form-control` where none is passed.

### A custom FieldTemplate keeps core's label and description markers to line up

- packages: `@rjsf/core`, `@rjsf/shadcn`
- uses: `custom-templates`
- schema: `any`
- affects: `appearance`, `code`
- related: [core-layout-needs-rjsf-css](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/core-layout-needs-rjsf-css.md), [label-is-exported-as-fieldlabel](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/label-is-exported-as-fieldlabel.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/field-template-keeps-core-layout-classes.md

Core's `rjsf.css` now lines up array item buttons and additional-property rows with the control by finding the label and description markers. A custom `FieldTemplate` keeps `rjsf-field-label` and `rjsf-field-description` on its parts.

#### Detect

- A custom `FieldTemplate` in your code that renders its own label or description without the `rjsf-field-label` class or the `rjsf-field-description` class or `id`.
- The rendered page: inside an array item or an additional property, the item buttons or the key input and remove button sit above or below the field's control.

#### Change

An array item's buttons, and an additional property's key input and remove button, sit level with the field's control. `rjsf.css` lays the field's label, description and control out on the row's grid rows. It finds the label by core's `rjsf-field-label` class and the description by its `rjsf-field-description` class or `id`.

Keep those markers on your template's parts:

```diff
-<label htmlFor={id}>{label}</label>
+<label htmlFor={id} className='rjsf-field-label'>{label}</label>
```

Core's label component is now exported as `FieldLabel`, see [FieldLabel](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/label-is-exported-as-fieldlabel.md). See [Lining up a custom `FieldTemplate`](https://rjsf-team.github.io/react-jsonschema-form/docs/usage/themes#lining-up-a-custom-fieldtemplate) for the full layout.

#### Verify

- With `rjsf.css` loaded (see [core layout stylesheet](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/core-layout-needs-rjsf-css.md)), array item buttons and additional-property controls sit level with the field's control in your template.

### File information and built-in messages render as plain text

- packages: `@rjsf/core`
- uses: `markup`
- schema: `any`
- affects: `appearance`
- related: [markdown-needs-markdown-template](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/markdown-needs-markdown-template.md), [translatable-string-invalid-object-field-removed](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/translatable-string-invalid-object-field-removed.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/file-info-is-plain-text.md

`FileWidget` file information and the English `UnsupportedField*` and `FilesInfo` strings no longer use markdown, so the file name is no longer bold, and `InvalidObjectField` is removed. Update tests and CSS that expect the markup.

#### Detect

- Tests, snapshots or CSS that expect a bold (`strong`) file name in `FileWidget`'s file information, or raw HTML in it.
- Tests that expect markdown formatting in the `UnsupportedField*` or `FilesInfo` messages, or that expect the `InvalidObjectField` message.

#### Change

`FileWidget`'s file information used to render through `markdown-to-jsx` unconditionally, which made the file name bold and let raw HTML through. It now goes through `RichDescription` like every other translatable string. The English `UnsupportedField*` and `FilesInfo` strings no longer contain markdown syntax. `InvalidObjectField` is removed, since an incomplete `ui:order` now renders the object instead of an error; see [TranslatableString.InvalidObjectField is removed](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/translatable-string-invalid-object-field-removed.md).

Update the tests and CSS to expect plain text. To keep a bold file name, register a `MarkdownTemplate`, set `ui:enableMarkdownInDescription`, and supply a `translateString` that marks the name up, see [Markdown renders only through a registered MarkdownTemplate](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/markdown-needs-markdown-template.md). Raw HTML is never parsed.

#### Verify

- Snapshots of `FileWidget` and of the unsupported field messages show plain text.

### IconButton draws only its five built-in icons

- packages: `@rjsf/core`
- uses: `custom-templates`
- schema: `any`
- affects: `appearance`, `code`
- codemod: `flag`
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/icon-button-draws-five-icons.md

Core's `IconButton` now draws an inline SVG only for `plus`, `copy`, `arrow-up`, `arrow-down` and `remove`, and no icon for any other name. Pass any other icon as an element.

#### Detect

- `IconButton` from `@rjsf/core` rendered in your custom templates with an `icon` string other than `plus`, `copy`, `arrow-up`, `arrow-down` or `remove`, such as a glyphicon name.
- The rendered page: such a button shows no icon.

#### Change

`IconButton` used to render a glyphicon for any name. It now renders an inline SVG for its five built-in names and no icon for any other. Pass the icon you want as an element:

```diff
-<IconButton icon='star' {...props} />
+<IconButton icon={<StarIcon />} {...props} />
```

#### Verify

- Every custom button shows its icon.
- Buttons using the five built-in names show core's SVG icons.

### Some rendered ids change so they cannot collide or split an id list

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `markup`
- schema: `any`
- affects: `appearance`, `experience`
- related: [ids-change-native-form-field-names](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ids-change-native-form-field-names.md), [custom-part-ids-use-part-id](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-part-ids-use-part-id.md), [mantine-part-ids-renamed](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/mantine-part-ids-renamed.md), [mui-part-ids-renamed](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/mui-part-ids-renamed.md), [daisyui-time-input-id-renamed](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/daisyui-time-input-id-renamed.md), [mantine-markup-uses-rjsf-ids](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/mantine-markup-uses-rjsf-ids.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ids-cant-collide-or-split-an-id-list.md

Ids are now escaped CSS identifiers and an element's part ids join with `__`, so property names with spaces or punctuation, date parts, options and key inputs get new ids. Aim your selectors, tests and snapshots at the v7 ids.

#### Detect

- In your CSS, tests or snapshots: a selector or expected id from the v6 column of the table below.
- In your schema: a property name that holds a space or an ASCII character other than a letter, digit, `-` or `_` (such as `.`, `:`, `/`, `#`, `[` or `%`), begins or ends with `_`, holds `__` or `-_`, ends with `-`, or is `''`.
- In your `Form` props: an `idPrefix` or `idSeparator` holding anything but letters, digits, `-` and `_`, or holding `__`.

#### Change

Every id RJSF renders is built by `@rjsf/utils`. A field's own id comes from [`fieldPathToId()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#fieldpathtoid). The id of an element that is part of a field, such as its description, a date part or the key input of an additional property, comes from [`partId()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#partid), which joins the field's id and the part's name with `__`. `fieldPathToId()` never writes a `__` into a field's own id, so one field's part can't take another field's id. It writes no whitespace, so a field id stays one id in `aria-describedby`, `aria-labelledby` and `aria-controls` ([#5558](https://github.com/rjsf-team/react-jsonschema-form/issues/5558)). Every id is a CSS identifier as it stands, so `#${id}` selects the element in `querySelector()` and in a stylesheet with no escaping.

A property name is written into an id as it is, except for an escape: `-_` followed by the two uppercase hex digits of the character's code. A character is escaped when it is an ASCII character other than a letter, a digit, `-` or `_`; when it is an `_` that begins or ends the name, stands next to another `_` or follows a `-`; or when it is a `-` that ends the name. An empty name is written `-_FF`. Any other character, including an `_` or `-` inside a name and any non-ASCII letter, is written as it is. A name such as `firstName`, `first-name`, `snake_case_name` or `prénom` keeps its v6 id.

These ids change:

| Element                                                                                                                                                                                     | v6                                                                                                | v7                                                                                                                                                                   |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Field whose property name holds whitespace, such as `first name`                                                                                                                            | `root_first name`                                                                                 | `root_first-_20name`                                                                                                                                                 |
| Field whose property name holds another character a CSS identifier can't hold unescaped, such as `a.b`, `a:b` or `100%`                                                                     | `root_a.b`, `root_a:b`, `root_100%`                                                               | `root_a-_2Eb`, `root_a-_3Ab`, `root_100-_25`                                                                                                                         |
| Field whose property name begins or ends with `_`, holds `__` or `-_`, or ends with `-`, such as `_id`, `__typename` or `a-`                                                                | `root__id`, `root___typename`, `root_a-`                                                          | `root_-_5Fid`, `root_-_5F-_5Ftypename`, `root_a-_2D`                                                                                                                 |
| Field whose property name is `''`                                                                                                                                                           | `root_`                                                                                           | `root_-_FF`                                                                                                                                                          |
| Date part of an `AltDateWidget` ([#5504](https://github.com/rjsf-team/react-jsonschema-form/issues/5504))                                                                                   | `root_when_year`                                                                                  | `root_when__year`                                                                                                                                                    |
| Radio or checkboxes option, from `optionId()`                                                                                                                                               | `root_color-0`                                                                                    | `root_color__0`                                                                                                                                                      |
| Key input of an additional property, from the new `additionalKeyId()`                                                                                                                       | `root_foo-key`                                                                                    | `root_foo__key`                                                                                                                                                      |
| Expand button of a cyclic schema, from `expandButtonId()`                                                                                                                                   | `root_child-button`                                                                               | `root_child__expand`                                                                                                                                                 |
| Component rendered beside `anyOf`/`oneOf` options, from the new `besideOptionsId()`                                                                                                         | `root_pet_XxxOf`                                                                                  | `root_pet__XxxOf`, and `root_pet__XxxOf2` beside the options of an option that is itself an `anyOf`/`oneOf`                                                          |
| Option selector of an `anyOf`/`oneOf` option that is itself an `anyOf`/`oneOf`, from the new `optionSelectorId()` ([#5574](https://github.com/rjsf-team/react-jsonschema-form/issues/5574)) | `root_pet__anyof_select`, the same id as the selector above it                                    | `root_pet__anyof_select2`                                                                                                                                            |
| Type selector of the fallback UI for an unsupported type, from the new `fallbackTypeSelectorId()`                                                                                           | `root_x___internal_type_selector`, and `root.x.__internal_type_selector` under `idSeparator: '.'` | `root_x__internalTypeSelector`, `root_x__internalTypeSelector2` for an option offering types of its own, and `root.x__internalTypeSelector` under `idSeparator: '.'` |

Theme ids change too: see [Mantine's ids](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/mantine-part-ids-renamed.md), [MUI's ids](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/mui-part-ids-renamed.md) and [daisyUI's time input id](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/daisyui-time-input-id-renamed.md).

Aim each selector or test at the v7 id, which `#${id}` selects as it is:

```diff
-container.querySelector('[id="root_first name"]');
+container.querySelector('#root_first-_20name');
```

The `idPrefix` and `idSeparator` are written into ids as given. To keep ids CSS identifiers holding no `__`, give each only letters, digits, `-` and `_`, with no `__` in either or where they meet.

A property name holding the `idSeparator` still writes the id a path of several names would, as in v6: the name `a_b` and the path `a.b` (a property `b` of a property `a`) both write `root_a_b`. Choose an `idSeparator` no property name holds to tell those apart.

These ids are also the `name` a native form submits; see [Changed ids change the names a native form submits](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ids-change-native-form-field-names.md). A custom widget's own elements should take their ids from `partId()`; see [A custom widget's own elements take their ids from partId()](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-part-ids-use-part-id.md).

#### Verify

- Your selectors and tests find the elements, and snapshots show the v7 ids.
- No two elements on the page share an id, and `aria-describedby`, `aria-labelledby` and `aria-controls` name only ids that exist.

### An if checks a null value as null

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `form`, `utils-api`
- schema: `defaults`, `type-lists`
- affects: `appearance`, `data`
- related: [field-holding-no-value-shows-neither-if-branch](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/field-holding-no-value-shows-neither-if-branch.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/if-checks-a-null-value-as-null.md

`retrieveSchema()`, and so the field `Form` renders, checked an `if` against `{}` for `null` form data, and now checks it as `null`, as the validator does. Add the type it should match, such as `"type": "object"`, to the `if` to keep the earlier branch.

#### Detect

- In your schema: a field whose type allows `null`, with an `if-then-else` on the field or in its `allOf`.
- In your form data or `default`: a `null` for that field, from the user or the server.
- On the rendered page: such a field holding `null` shows another branch's `title` or `description`.

#### Change

A `null` the field holds, as its `default` or in its form data, is checked as `null`, as the validator checks it, where `retrieveSchema()`, and so the field `Form` renders, checked `null` form data as `{}` ([#5895](https://github.com/rjsf-team/react-jsonschema-form/issues/5895)).

- For `{ "type": ["number", "null"], "default": null, "if": { "type": "null" }, "then": { "const": null, "title": "Then" }, "else": { "const": 3, "title": "Else" } }`, on a property or at the root, `Form` showed `Else` while the data held `null`, and now shows `Then`.
- `{ "type": ["string", "null"], "if": { "const": null }, "then": { "title": "Null" }, "else": { "title": "Text" } }` with `null` showed `Text` and now shows `Null`.
- An `if` of only object keywords accepts `null`, so `{ "type": ["object", "null"], "if": { "required": ["a"] }, "then": …, "else": … }` with `null` picks the `then` where it picked the `else`.

To keep showing the earlier branch for `null`, say so in the `if`:

```diff
-"if": { "required": ["a"] },
+"if": { "type": "object", "required": ["a"] },
```

#### Verify

- A field holding `null` shows the branch its `if` picks for `null`, the one validation applies.

### A boolean with labelled constant options renders a select instead of a checkbox

- packages: `@rjsf/core`
- uses: `form`, `markup`
- schema: `enums`, `any-of-one-of`
- affects: `appearance`, `experience`
- related: [typeless-constant-options-render-a-select](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/typeless-constant-options-render-a-select.md), [boolean-enum-values-labelled-yes-no](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/boolean-enum-values-labelled-yes-no.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/labelled-boolean-constant-options-default-to-a-select.md

A `type: boolean` whose `oneOf`/`anyOf` has several constant options with a title, or a nullable boolean with a `null` constant, now defaults to a select. Set `ui:widget: checkbox` to keep the checkbox.

#### Detect

- In your schema: a `type: 'boolean'` whose `oneOf`/`anyOf` has more than one constant option, at least one labelled by its `title` or by a `ui:title` in the matching `uiSchema.oneOf`/`uiSchema.anyOf` entry.
- In your schema: a nullable boolean (`"type": ["boolean", "null"]`) whose options include a `null` constant, labelled or not.
- On the rendered page or in snapshots: a select where the field rendered a checkbox.

#### Change

A checkbox shows no option labels, so such a boolean now defaults to a select, the same widget its typeless spelling gets ([#5309](https://github.com/rjsf-team/react-jsonschema-form/issues/5309)):

```json
{
  "type": "boolean",
  "oneOf": [
    { "const": true, "title": "Yes" },
    { "const": false, "title": "No" }
  ]
}
```

A nullable boolean with a `null` constant gets the select too, since a checkbox has no state for `null`. A single option, the usual way to spell a checkbox that must be checked, and unlabelled `true`/`false` options keep the checkbox.

A custom field chosen by `ui:field` isn't handed that default: its `uiSchema` has no `ui:widget` unless the caller set one. `ui:field: 'BooleanField'` still gets the select, and so does a field registered under the schema's `$id`.

To keep the checkbox:

```diff
 const uiSchema = {
-  agree: {},
+  agree: { 'ui:widget': 'checkbox' },
 };
```

#### Verify

- The field renders the widget you chose, and updated snapshots show the select where you kept it.

### A layout grid cell naming a property beside anyOf or oneOf, or of options with no discriminator, renders the field

- packages: `@rjsf/core`
- uses: `ui-schema`
- schema: `any-of-one-of`
- affects: `appearance`
- related: [property-beside-options-read-from-beside](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/property-beside-options-read-from-beside.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/layout-grid-cell-beside-options-renders-the-field.md

A `{ name, render }` grid cell naming a property beside `anyOf`/`oneOf` or of non-discriminated options used to show `render`, and now renders the field. Set `name` to `''` to keep showing your component.

#### Detect

- Your `ui:layoutGrid` has a `{ name: 'a', render: Comp }` cell.
- In your schema, `a` is declared beside the `anyOf`/`oneOf`, or inside options that have no `discriminator`.
- On the rendered page, the cell now shows the field's input where it used to show `Comp`.

#### Change

The grid used to read such a cell only from the selected option, found no schema for it and showed `Comp` ([#5392](https://github.com/rjsf-team/react-jsonschema-form/issues/5392)). It now reads a property beside the options from there, and a property of the options from the option the form shows, so the cell renders the field and leaves `Comp` out, as [a cell naming a plain property does](https://rjsf-team.github.io/react-jsonschema-form/docs/usage/layout-grid).

To keep showing `Comp`, name no property:

```diff
-{ name: 'a', render: Comp }
+{ name: '', render: Comp }
```

#### Verify

- The cell shows `Comp` again, or the field if that is what you want.
- A `LayoutGridField` on the schema that holds non-discriminated options is the exception. While `MultiSchemaField` renders the options beside the grid, the option renders its own properties, so a cell naming one of them still renders nothing, or its `render`. For `{ properties: { x: { type: 'string' } }, anyOf: [{ properties: { a: { type: 'string' } } }, { properties: { b: { type: 'number' } } }] }` with `{ a: 'q' }`, a row of `x` and `a` renders `root_x`, then the option selector and the option's `root_a`.
- A property declared both beside the options and in an option is read from beside them; see [this entry](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/property-beside-options-read-from-beside.md).

### A layout grid column takes its width as span

- packages: `@rjsf/core`
- uses: `ui-schema`
- schema: `any`
- affects: `appearance`
- codemod: `ui-schema`
- related: [bootstrap-3-markup-moved-to-bootstrap3](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/bootstrap-3-markup-moved-to-bootstrap3.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/layout-grid-column-width-is-span.md

Core's `GridTemplate` now takes a column's width as `span` and adds `rjsf-grid-row` and `rjsf-grid-column` itself. Replace `className: 'col-xs-4'` with `span: 4` and drop `className: 'row'`.

#### Detect

- `ui:col` or `ui:columns` entries in your `uiSchema` with a Bootstrap 3 class such as `className: 'col-xs-4'`, or `ui:row` entries with `className: 'row'`, rendered by `@rjsf/core`.
- The rendered page: grid columns no longer take their widths.

#### Change

The `GridTemplate` takes a column's width as a `span` prop (`'ui:col': { span: 4 }`) in place of a `col-xs-4` class, and a `ui:columns` passes its `span` to each of its columns as it passed the class. It adds `rjsf-grid-row` and `rjsf-grid-column` itself:

```diff codemod
 const uiSchema: UiSchema = {
   'ui:field': 'LayoutGridField',
   'ui:layoutGrid': {
     'ui:row': {
-      className: 'row',
       children: [
-        { 'ui:col': { className: 'col-xs-4', children: ['first'] } },
+        { 'ui:col': { span: 4, children: ['first'] } },
       ],
     },
   },
 };
```

A layout grid that stays on Bootstrap 3 through `@rjsf/bootstrap3` keeps its `className: 'row'` and `className: 'col-xs-*'` properties, see [Bootstrap 3 moved](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/bootstrap-3-markup-moved-to-bootstrap3.md).

#### Verify

- With `@rjsf/core/rjsf.css` loaded, each column takes the width its `span` gives.

### A discriminated layout grid cell renders inside a full field wrapper

- packages: `@rjsf/core`
- uses: `ui-schema`, `markup`
- schema: `any-of-one-of`
- affects: `appearance`, `experience`
- related: [layout-grid-cell-custom-selector-widget-and-template](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/layout-grid-cell-custom-selector-widget-and-template.md), [custom-layout-multi-schema-field-renders-only-the-selector](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-layout-multi-schema-field-renders-only-the-selector.md), [layout-grid-cell-labelled-by-property-name](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/layout-grid-cell-labelled-by-property-name.md), [deep-imports-removed](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/deep-imports-removed.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/layout-grid-discriminated-cell-renders-a-field-wrapper.md

A discriminated `oneOf`/`anyOf` cell of a `LayoutGridField` used to render outside `SchemaField`, missing classes and most `ui:` keys. It now renders like every other cell; check your CSS and that cell's `uiSchema`.

#### Detect

- In your `uiSchema`: a `LayoutGridField` that lays out a discriminated `oneOf`/`anyOf`, whose option selector renders in a cell of its own.
- In your CSS: rules matching `.rjsf-field`, `.rjsf-field-<type>` or `.rjsf-field-error` that now also match that cell's wrapper.
- In that cell's `uiSchema` or schema: `ui:classNames`, `ui:style`, `ui:widget: 'hidden'`, `ui:description`, `ui:help`, `ui:disabled`, `ui:autofocus`, `deprecated`, a `$ref` with a `ui:definitions` entry, or no title.

#### Change

`LayoutMultiSchemaField` rendered that cell outside any `SchemaField` and built its `FieldTemplate`'s props itself, so each prop it left out was missing for that one field ([#5327](https://github.com/rjsf-team/react-jsonschema-form/issues/5327)). The grid now renders the cell through `SchemaField`, as it renders every other cell, and `LayoutMultiSchemaField` renders only the selector widget ([#5419](https://github.com/rjsf-team/react-jsonschema-form/issues/5419)). For a form that renders one of these cells:

- A rule matching `.rjsf-field`, `.rjsf-field-<type>` or `.rjsf-field-error` now matches the cell's wrapper. A rule meant to exclude these cells has to say so.
- `ui:classNames` and `ui:style` on the cell are applied by the `FieldTemplate` wrapper.
- The template is handed `hidden`, `formData`, `description`, `rawDescription`, `help` and `rawHelp`. A `ui:widget: 'hidden'` now hides the cell, where the widget used to render inside the full wrapper, and a `ui:description`, `schema.description` or `ui:help` on it now renders.
- `ui:disabled` and a `deprecated` schema are resolved as for any other field. `ui:disabled` disables the cell and its selector, and re-enables them when it is `false` on a form or grid that disables everything. A deprecated cell is hidden by `ui:deprecatedHandling: 'hide'`, disabled by `'disable'`, and under the `'label'` default gets the deprecation marker on its label, which its `FieldTemplate` and selector both receive.
- A cell with no title is labelled by its property name, as every other cell is, where it was unlabelled; see [An untitled nested layout grid cell is labelled by its property name](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/layout-grid-cell-labelled-by-property-name.md). The selector is still named by its text.
- A `$ref` cell takes its `ui:definitions` entry, so a definition shared with a field elsewhere now gives the cell its `ui:widget`, `ui:title` and the rest.
- `ui:autofocus` on the cell focuses its selector, where nothing took focus.
- A selector property with no `type`, and none its `const` or `enum` implies, takes the type of the first option that isn't a boolean schema, declared or inferred, where it took the selected option's. Its widget no longer depends on the data, and a selector with no option selected renders, where it threw. With no option to take a type from, as when every option is a boolean schema, it is typed as an object, and takes its default widget or `select`, `radio` or `hidden`.
- A cell whose `oneOf`/`anyOf` is empty renders the field its schema would without the keyword, where it threw.

Give the cell a `ui:title`, or set `ui:label: false` to hide the label:

```diff
 const uiSchema = {
-  shape: {},
+  shape: { 'ui:title': 'Shape' },
 };
```

The type class is `rjsf-field-undefined` for the usual discriminated schema, `{ discriminator, oneOf: [{ $ref }, ...] }`, which declares no top-level `type`. A later release may drop that class or derive it from the selected option, so key rules off `.rjsf-field`, which every field carries.

`computeEnumOptions()` and `getSelectedOption()` can no longer be imported; see [Imports from a package's lib folder no longer resolve](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/deep-imports-removed.md).

#### Verify

- The cell's wrapper carries `rjsf-field` and your `ui:classNames`, and the description, help, label, disabled state and focus you set show on it.
- Your field-wide CSS rules style the cell as you intend.

### A LayoutGridField with no layout, or a cell or condition naming no field, renders nothing

- packages: `@rjsf/core`
- uses: `ui-schema`
- schema: `any`
- affects: `appearance`, `code`
- warning: `layout-grid-renders-nothing`
- codemod: `ui-schema`
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/layout-grid-without-layout-or-field-renders-nothing.md

A `LayoutGridField` without a valid `ui:layoutGrid`, a cell naming no field, or a `ui:condition` with no `field` used to render every field or its children. Each now renders nothing and logs a warning; fix the layout.

#### Detect

- In the console: a warning naming a `LayoutGridField` with no layout, an empty or unresolved cell, or a condition with no `field`. Each ends in `[layout-grid-renders-nothing]`.
- In your `uiSchema`: `ui:field: 'LayoutGridField'` with a missing, misspelled or non-object `ui:layoutGrid`.
- In your `ui:layoutGrid`: a cell such as `{}`, `{ name: '' }` or `{ render: 'Misspelled' }`, or a `ui:condition` with no `field` or a `field` of `''`.
- On the rendered page: fields, a column of a `ui:columns`, or a condition's children are missing.

#### Change

A `LayoutGridField` with no `ui:layoutGrid` object rendered every field of its schema, as a plain object field does. It now renders nothing, as the [`ui:layoutGrid` reference](https://rjsf-team.github.io/react-jsonschema-form/docs/usage/layout-grid#uilayoutgrid) says, and logs a warning naming the field. A cell that names no field and whose `render` doesn't resolve rendered every field of the grid's schema again inside the grid, under the same ids. It now renders nothing too, logging a warning unless the cell is `null`. In a `ui:columns`, which renders a `GridTemplate` around each cell, its column is left empty.

A `ui:condition` with no `field` read no value, so a `none` condition such as `{ "ui:condition": { "operator": "none", "value": "x", "children": ["a"] } }` rendered its children. It is now never met, so it renders nothing and logs a warning.

To keep those fields, give the `LayoutGridField` its `ui:layoutGrid`, or drop its `ui:field` so it renders as a plain object field. Remove a cell that names no field, give it the `name` of the field it should render, or fix its `render`. Give a `ui:condition` the `field` it tests, or replace a condition that should always render with its children:

```diff
 {
-  "ui:condition": { "operator": "none", "value": "x", "children": ["a"] }
+  "ui:condition": { "field": "kind", "operator": "none", "value": "x", "children": ["a"] }
 }
```

#### Verify

- The console logs no layout grid warnings, and every field you meant to show renders once. [`setWarningOptions()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#setwarningoptions) can make the `layout-grid-renders-nothing` warnings throw.

### Number and integer fields render a text input instead of a native number input

- packages: `@rjsf/core`, `@rjsf/bootstrap3`, `@rjsf/chakra-ui`, `@rjsf/daisyui`, `@rjsf/fluentui-rc`, `@rjsf/mui`, `@rjsf/react-bootstrap`, `@rjsf/shadcn`
- uses: `form`, `markup`
- schema: `numbers`, `type-lists`
- affects: `appearance`, `experience`
- related: [number-pattern-blocks-submit-of-non-numeric-data](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/number-pattern-blocks-submit-of-non-numeric-data.md), [number-input-title-tooltip-and-name](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/number-input-title-tooltip-and-name.md), [number-field-form-data-can-hold-a-string](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/number-field-form-data-can-hold-a-string.md), [custom-base-input-template-forwards-input-mode-and-pattern](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-base-input-template-forwards-input-mode-and-pattern.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/number-fields-render-text-input.md

A `number`/`integer` field used to render `<input type="number">` with `min`, `max` and `step`; it now renders a text input with `inputMode` and `pattern`. Update selectors and snapshots, or set `ui:options.inputType: number` to keep the native input.

#### Detect

- In your CSS or tests: selectors such as `input[type="number"]` or `getByRole('spinbutton')` aimed at an RJSF `number`/`integer` field, or assertions on its `min`, `max`, `step`, `aria-valuemin` or `aria-valuemax`.
- In your DOM snapshots: `type="number"` replaced by `type="text"` with `inputmode` and `pattern`.
- On the rendered page: a numeric field has no spinner arrows, the scroll wheel no longer changes it, and on an iPhone or iPad its keyboard has no minus key.
- In a screen reader: a `{ "type": "integer", "minimum": 1, "maximum": 10 }` field is announced as a text field, where it was "spin button, 1 to 10".

#### Change

A `BaseInputTemplate` that renders a plain native `<input>` now renders a `number`/`integer` field as `<input type="text" inputMode="decimal|numeric" pattern="...">` ([#4038](https://github.com/rjsf-team/react-jsonschema-form/issues/4038)). That avoids the keystroke filtering, scroll-wheel and locale decimal-separator quirks of a native number input, which vary across browsers. The `pattern` blocks a non-numeric submission as `required` blocks an empty one, and accepts the exponent notation JavaScript renders very small and very large numbers with:

- a `number` accepts either sign of exponent (`1e-7`, `1e+21`);
- an `integer` accepts a trailing separator and zeros (`5.`, `5.00`) and the fractional mantissa of the exponent form (`String(2 ** 70)` is `1.1805916207174113e+21`), takes only a `+` exponent, and refuses a fraction such as `1.5`.

A `type` list counts as a numeric field when exactly one entry isn't `"null"`, so `["number", "null"]` and `["number"]` both get the numeric text input, where they used to get a plain text input carrying `min`/`max`/`step`. A list of more than one non-null type, such as `["number", "string"]`, keeps the plain text input. A schema with no `type` but a numeric `const` counts too.

The text input gets no `step`, `min` or `max`, so the browser no longer range- or step-checks before submit. RJSF's validation still enforces `minimum`, `maximum` and `multipleOf` and reports them as form errors. The input is a `textbox`, and `inputMode` is a keyboard hint that assistive technology doesn't see, so the range is no longer announced. RJSF adds no `role="spinbutton"` or `aria-valuemin`/`aria-valuemax`, since the role promises arrow-key stepping a text input lacks and those attributes aren't valid on a `textbox`. On iOS the numeric keyboards have no minus key, and RJSF doesn't switch `inputMode` by `minimum` because most fields have none and would lose the numeric keyboard.

To keep a native number input for a field, for its spinner, its minus key on iOS or its announced range, set `ui:options.inputType: 'number'` or use the `updown` widget. It still gets `step`, `min` and `max`, plus `step="any"` for a `number` with no `multipleOf` so it accepts decimals (the `updown` widget didn't get that `step` before):

```diff
 const uiSchema = {
-  age: {},
+  age: { 'ui:options': { inputType: 'number' } },
 };
```

To state a range without the native input, put it in `ui:description` or `ui:help`, which the input is linked to through `aria-describedby`. Select inputs in CSS and tests by `inputmode` (`input[inputmode="decimal"]`), by role `textbox`, or by your own field or id, and update snapshots.

`@rjsf/antd` and `@rjsf/mantine` render their own `InputNumber`/`NumberInput` and are unaffected, except that the plain input they fall back to when a widget supplies an `onChangeOverride` is still `type="number"`.

#### Verify

- Your selectors find the numeric fields, and updated snapshots show `type="text"` with `inputmode` and `pattern`.
- A value outside `minimum`/`maximum` shows RJSF's range error on submit.
- A field set to `inputType: 'number'` or `updown` still renders `type="number"`.

### An object or array field that renders as a select shows its label

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `markup`
- schema: `enums`, `arrays`
- affects: `appearance`
- related: [typeless-constant-options-render-a-select](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/typeless-constant-options-render-a-select.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/object-or-array-select-displays-its-label.md

An `object` or `array` field with an `enum` or `anyOf`/`oneOf` of constants used to hide its label; it renders as one select and now shows the label. Update tests and snapshots that cover it.

#### Detect

- In your schema, an `object` or `array` field whose `enum` or `anyOf`/`oneOf` is a non-empty list of constants.
- In your snapshots or tests, such a field gains a label. In your code, `getDisplayLabel()` now returns `true` for it.

#### Change

The field renders as one select for the whole value, so `getDisplayLabel()` treats it as one field with a label. Update the snapshots and tests. To hide the label, set `ui:label: false` in its `uiSchema`.

#### Verify

- The select shows the field's title as its label.

### An option selector stays a select under a text, updown or range ui:widget its options inherit

- packages: `@rjsf/core`
- uses: `ui-schema`
- schema: `any-of-one-of`
- affects: `appearance`, `experience`
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/option-selector-stays-select-under-inherited-widget.md

A `text`, `updown` or `range` `ui:widget` on a field with `anyOf`/`oneOf` options used to render on the option selector too, and the selector now stays a select. Give every option a `uiSchema` entry to keep the widget on the selector.

#### Detect

- Your uiSchema sets `ui:widget` to `text`, `updown` or `range` (or `TextWidget`, `UpDownWidget` or `RangeWidget`) on a field with non-constant `anyOf`/`oneOf` options.
- At least one option has no `uiSchema` entry of its own.
- On the rendered page or in tests, the option selector is now a select where it used to be that widget editing the option's index as a number.

#### Change

The selector now stays a select, and the widget renders only on an option that inherits it. To keep such a widget on the selector, give every option a `uiSchema` entry so none of them inherits it:

```diff
 const uiSchema = {
   'ui:widget': 'range',
+  anyOf: [{}, {}],
 };
```

See [Multiple types](https://rjsf-team.github.io/react-jsonschema-form/docs/json-schema/single#multiple-types) for details.

#### Verify

- The selector renders the widget you expect, and each option renders its own control.
- Any other widget, such as `radio`, stays on the selector as before.

### An anyOf or oneOf option naming no type takes its field's type for the Optional Data Controls

- packages: `@rjsf/core`
- uses: `ui-schema`
- schema: `any-of-one-of`, `arrays`
- affects: `appearance`, `data`
- related: [optional-object-holding-empty-object-renders-open](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/optional-object-holding-empty-object-renders-open.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/optional-data-controls-read-typeless-options-as-field-type.md

The Optional Data Controls used to read a field's type from its `anyOf`/`oneOf` options alone, and now give a typeless option the field's type, so such a field renders behind Add. Turn the controls off for that field to keep the old rendering.

#### Detect

- Your `enableOptionalDataFieldForType` names `object` or `array`.
- An optional field of that type has `anyOf`/`oneOf` options that name no type of their own, such as `{ "type": "object", "properties": { "a": { "type": "string" }, "b": { "type": "string" } }, "oneOf": [{ "required": ["a"] }, { "required": ["b"] }] }`.
- On the rendered page or in tests, that field now shows only an Add button where it showed its fields and the option selector ([#5360](https://github.com/rjsf-team/react-jsonschema-form/issues/5360)).

#### Change

An option naming no type now takes the field's own, as the option `MultiSchemaField` renders already did, so the field renders behind its Add button and nothing else until it is clicked.

To keep the old rendering, leave the field's type out of `enableOptionalDataFieldForType`, or set [`ui:enableOptionalDataFieldForType`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/uiSchema#enableoptionaldatafieldfortype) to `[]` in that field's uiSchema to turn the controls off for that field alone:

```diff
 const uiSchema = {
-  pick: {},
+  pick: { 'ui:enableOptionalDataFieldForType': [] },
 };
```

Marking the field `ui:required` would render it as before too, but it also keeps the form from submitting while the field is empty.

#### Verify

- An optional array whose `anyOf` options are `minItems`/`maxItems` bounds now hides the option selector until Add is clicked, unless its defaults fill it. The first option's `minItems: 1` does under the default `arrayMinItems`, which renders the array with its items and a Remove button.
- Options naming several types still get no controls, a `null` option beside another type included: `{ "type": ["object", "null"], "anyOf": [{ "required": ["a"] }, { "type": "null" }] }` renders as before.
- A `ui:required` property of such an object is not reported while the object has no value.
- While such an object has no value, none of its `type: 'null'` properties get their `null`s in the defaults.

### An optional object holding an empty object renders open under the Optional Data Controls

- packages: `@rjsf/core`
- uses: `ui-schema`
- schema: `additional-properties`, `any-of-one-of`
- affects: `appearance`, `data`
- related: [is-form-data-available-true-for-empty-object](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/is-form-data-available-true-for-empty-object.md), [optional-object-with-options-draws-one-add-control](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/optional-object-with-options-draws-one-add-control.md), [optional-data-controls-read-typeless-options-as-field-type](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/optional-data-controls-read-typeless-options-as-field-type.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/optional-object-holding-empty-object-renders-open.md

With `enableOptionalDataFieldForType` naming `object`, an optional object holding `{}` used to stay behind its Add button and now renders its fields and a Remove button. Leave the object out of the data instead of setting it to `{}` to keep it closed.

#### Detect

- Your `enableOptionalDataFieldForType` names `object`.
- Your form data, such as `initialFormData` or `formData`, sets an optional object to `{}`.
- On the rendered page or in tests, that object now shows its fields and a Remove button where it showed an Add button.

#### Change

An optional object holding `{}` counted as having no data, so it rendered behind its Add button, and an Add that stored `{}`, as one for an object with only `additionalProperties` does, changed nothing ([#5427](https://github.com/rjsf-team/react-jsonschema-form/issues/5427)). `{}` now counts as added data; see [isFormDataAvailable returns true for an empty object](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/is-form-data-available-true-for-empty-object.md).

To keep an optional object behind its Add button, leave it out of the data rather than setting it to `{}`:

```diff
- initialFormData={{ meta: {} }}
+ initialFormData={{}}
```

#### Verify

- An object holding `{}` reports its `ui:required` properties, and its `type: 'null'` properties get their `null`s in the defaults, as any added object's do.
- Add on an object with only `additionalProperties` now opens it.
- An `anyOf`/`oneOf` switch no longer writes `{}` for an optional object in the new option, array items included, that the old data held nothing for, so it stays behind its Add button, as when the form mounts on that option.
- [`omitExtraData`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/form-props#omitextradata) still drops an optional object holding `{}`, so with it set an added object that holds nothing goes back behind its Add button on submit, and under `liveOmit="onChange"` its Add still does nothing.
- An object with `anyOf`/`oneOf` options now draws one set of controls; see [An optional object with anyOf or oneOf options draws one set of Optional Data Controls](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/optional-object-with-options-draws-one-add-control.md).

### An optional object with anyOf or oneOf options draws one set of Optional Data Controls

- packages: `@rjsf/core`
- uses: `markup`, `custom-templates`
- schema: `any-of-one-of`
- affects: `appearance`, `code`
- related: [optional-object-holding-empty-object-renders-open](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/optional-object-holding-empty-object-renders-open.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/optional-object-with-options-draws-one-add-control.md

An optional object with `anyOf`/`oneOf` options used to draw a second Add button, `root_n__optionalAdd`, in its option, and now draws only its heading's. Select `root_n__XxxOf__optionalAdd` and expect a custom `MultiSchemaFieldTemplate` only after Add.

#### Detect

- Your `enableOptionalDataFieldForType` names `object`, and an optional object field has `anyOf`/`oneOf` options.
- Your tests or CSS select the option's Add button, such as `#root_n__optionalAdd`.
- Your custom `MultiSchemaFieldTemplate` draws something around its `selector` and `optionSchemaField`, such as a wrapper or a heading.

#### Change

The object renders one set of controls, its own, in its heading beside the options, `root_n__XxxOf__optionalAdd`. The selected option no longer draws a second set, `root_n__optionalAdd`. Point tests and CSS that selected the option's button at the heading's button instead.

An object with neither properties of its own nor room for more keys besides its options still draws the option's set, since nothing renders beside the options.

#### Verify

- Until Add, the selected option of an object with properties of its own or room for more keys renders nothing. It used to draw an empty frame titled after the option, or its fields where its own uiSchema turned the controls off, so typing in them added the object.
- With neither an option selector nor an option to show, the field renders no `MultiSchemaFieldTemplate`, so your custom wrapper or heading appears only after Add.
- Snapshots that held the empty option frame or the second Add button need updating.

### A prefixItems array renders as a tuple

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `form`, `ui-schema`, `utils-api`
- schema: `arrays`
- affects: `appearance`, `data`
- related: [tuple-copy-shows-from-last-fixed-item](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/tuple-copy-shows-from-last-fixed-item.md), [array-default-items-ignore-additional-items](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/array-default-items-ignore-additional-items.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/prefix-items-array-renders-as-a-tuple.md

An array declaring `prefixItems` rendered "Missing items definition" or a plain list; it now renders a field per position, read from `uiSchema.prefixItems`. Move the uiSchema of the positions out of `uiSchema.items`.

#### Detect

- In your schema: an array with `prefixItems`, or a field declaring only `items` whose `anyOf`/`oneOf` option declares `prefixItems`.
- In your uiSchema: a `uiSchema.items` on such an array.
- In your code: calls to `getItemUiSchemaForItem()`, `getStaticItemsUiSchema()`, `isFilesArray()` or `isMultiSelect()` on such an array.

#### Change

An array declaring `prefixItems` rendered the unsupported-field template ("Missing items definition") where it declared no `items`, and otherwise a plain list of `items` fields that gave the `prefixItems` positions no field of their own. It now renders a field for each `prefixItems` position, as a tuple `items` does. Its `items` describe the rows past them, as `additionalItems` does beside a tuple `items`: Add shows only where `items` is a schema, or with no `items` where its [`unevaluatedItems`](https://rjsf-team.github.io/react-jsonschema-form/docs/json-schema/arrays#the-unevaluateditems-keyword) is one, and only those rows can be moved or removed.

Its defaults fill each position as a tuple's do, so an empty array starts with one empty item per position. A `false` position, which allows no item, ends the array: the fields stop before it, the defaults (`minItems` padding included) fill only the positions before it, and no Add shows. An item the data already holds at or past it still renders, with a Remove button, so it can be removed.

An `items` listing `enum` values beside `prefixItems` with `uniqueItems` no longer renders a multi-select, and an `items` of `data-url` strings beside it no longer renders the files widget.

Under the default `allOf` merge, a single `items` in an `allOf` now also constrains each `prefixItems` position, and the `prefixItems` of several entries are met position by position, so a position renders with the keywords every entry gives it. A `customMergeAllOf` merges them as it chooses.

The uiSchema mirrors the schema keywords: a position reads its entry in `uiSchema.prefixItems`, and `uiSchema.items` applies only to the rows past the positions. Move what applied to the positions:

```diff
  const uiSchema = {
-   items: { 'ui:widget': 'textarea' },
+   prefixItems: [{ 'ui:widget': 'textarea' }, { 'ui:widget': 'textarea' }],
  };
```

The same applies to a field that declares only `items` when one of its `anyOf`/`oneOf` options declares `prefixItems`. The selected option renders as a tuple, its positions take the field's `items` schema but read `uiSchema.prefixItems`, and the field's `uiSchema.items` applies only to the rows past them. Add an entry per position:

```diff
  const schema = { type: 'array', items: { type: 'string' }, oneOf: [{ prefixItems: [{ minLength: 1 }] }] };
  const uiSchema = {
    items: { 'ui:widget': 'textarea' },
+   prefixItems: [{ 'ui:widget': 'textarea' }],
  };
```

To keep rendering a list, write the array with `items` alone. The default `@rjsf/validator-ajv8` validator is draft-07, which ignores `prefixItems`; see [Tuples with `prefixItems`](https://rjsf-team.github.io/react-jsonschema-form/docs/json-schema/arrays#tuples-with-prefixitems).

The `@rjsf/utils` functions change with it:

- `getDefaultFormState()` fills a `prefixItems` tuple position by position, with each position's `uiSchema.prefixItems` entry, and the items past it from the `items` beside it with `uiSchema.items`, as it fills a tuple `items` and its `additionalItems`. It read every item against `items` alone.
- `getItemUiSchemaForItem()` and `getStaticItemsUiSchema()` take an optional array `schema` last, which picks the uiSchema key the item reads: the `uiSchema.prefixItems` entry at a `prefixItems` position, and `uiSchema.additionalItems` past a tuple `items`. Without it they read `uiSchema.items` for every item, as before.
- `getRenderedOptionSchema()` meets a single `items` on one side, beside no `prefixItems`, into each `prefixItems` position on the other, and keeps it as the `items` past those positions, met with the other side's own `items` where it declares one.
- `isFilesArray()` and `isMultiSelect()` return `false` for a `prefixItems` tuple, whose `items` describe only the items past it, unless the uiSchema asks for the `files` widget.
- `omitExtraData()` reads a `prefixItems` tuple position by position, and the items past it by the `items` beside it, dropping them where it declares none. A `false` position ends the array: the elements at and past it are dropped.
- `retrieveSchema()` merges an `allOf` holding `prefixItems` position by position, as it merges a tuple `items`: a single `items` beside no `prefixItems` meets each position and the `items` past them, and a position only some entries declare meets the `items` beside the others. This applies to the default merge only.

#### Verify

- Each `prefixItems` position renders its own field, with the uiSchema its `uiSchema.prefixItems` entry gives it.
- Add, Move and Remove show only on the rows past the positions.

### An extra key renders as a dropdown when propertyNames has an enum

- packages: `@rjsf/core`
- uses: `markup`
- schema: `additional-properties`
- affects: `appearance`, `experience`
- related: [custom-field-template-forwards-property-names-enum](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-field-template-forwards-property-names-enum.md), [object-field-template-calls-schema-utils-can-expand](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/object-field-template-calls-schema-utils-can-expand.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/property-names-enum-key-renders-as-a-dropdown.md

An `additionalProperties` key used to be a free-text input; when `propertyNames` lists an `enum` it is now a dropdown of those names. Update tests and CSS that select the key input.

#### Detect

- In your schema, an object with `additionalProperties` or `patternProperties` whose `propertyNames` has an `enum` of key names:

```tsx
import { RJSFSchema } from '@rjsf/utils';

const schema: RJSFSchema = {
  type: 'object',
  additionalProperties: { type: 'boolean' },
  propertyNames: { enum: ['darkMode', 'betaBanner', 'offlineCache'] },
};
```

- In your tests or CSS, selectors that find the key's text input. In every theme the rendered page now shows a select there.

#### Change

Update tests and styles to work with the select. A name another key already holds is left out of its options, and the add button creates the new property under the first allowed name that is still free instead of `newKey`, so update tests that expect `newKey`.

#### Verify

- Each key shows as a dropdown of the allowed names that aren't taken.
- The add button disappears once every allowed name is taken, the way it does at the `maxProperties` limit. A custom `ObjectFieldTemplate` that calls `registry.schemaUtils.canExpand()` gets this on its own (see [A custom ObjectFieldTemplate calls registry.schemaUtils.canExpand](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/object-field-template-calls-schema-utils-can-expand.md)).
- A `propertyNames` without an `enum`, such as one with a `pattern`, still renders the free-text input.
- A custom `FieldTemplate` or `WrapIfAdditionalTemplate` may need changes for the dropdown to appear: see [A custom FieldTemplate or WrapIfAdditionalTemplate handles propertyNamesEnum](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-field-template-forwards-property-names-enum.md).

### RatingWidget stars run from minimum to maximum

- packages: `@rjsf/core`, `@rjsf/daisyui`
- uses: `ui-schema`
- schema: `numbers`
- affects: `appearance`, `data`
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/rating-widget-stars-run-from-minimum-to-maximum.md

`RatingWidget` read `maximum` as a star count, ignored `stars` and started at 0 without a `minimum`; it now draws values the schema allows, from 1 without a `minimum`, at most `stars` of them. Set the bounds to the values you want drawn.

#### Detect

- Your schema has a `number` or `integer` field rendered with `ui:widget: 'rating'`. One with no `minimum` or `exclusiveMinimum` now starts at 1, and one that sets `maximum`, `exclusiveMaximum`, `multipleOf`, `enum`, `const`, or `minimum` with a `stars` option draws different stars too.
- This applies to `@rjsf/core`'s `RatingWidget`, which every theme but daisyui renders, and to `@rjsf/daisyui`'s own copy.

#### Change

The widget now draws values the schema allows, or one star where no value it can draw meets the schema. `maximum` is the last value a star can have. Where the schema has no `minimum` or `exclusiveMinimum`, the stars start at 1, or at the first multiple of `multipleOf` that is no less, or at the highest value the schema allows where its upper bound is below that. The widget follows `exclusiveMinimum`, `exclusiveMaximum`, `multipleOf`, `enum` and `const` too. `stars`, still 5 by default and at most 5, is the most stars drawn. Fields like these draw different stars:

| Schema and options                   | Stars before  | Stars now     |
| ------------------------------------ | ------------- | ------------- |
| no bounds                            | 0, 1, 2, 3, 4 | 1, 2, 3, 4, 5 |
| `maximum: 5`                         | 0, 1, 2, 3, 4 | 1, 2, 3, 4, 5 |
| `maximum: 3`                         | 0, 1, 2       | 1, 2, 3       |
| `minimum: 3, maximum: 5`             | 3, 4, 5, 6, 7 | 3, 4, 5       |
| `maximum: 0`                         | 0, 1, 2, 3, 4 | 0             |
| `minimum: 1, maximum: 5`, `stars: 3` | 1, 2, 3, 4, 5 | 1, 2, 3       |
| `minimum: 1, exclusiveMaximum: 4`    | 1, 2, 3, 4, 5 | 1, 2, 3       |
| `minimum: 0, multipleOf: 2`          | 0, 1, 2, 3, 4 | 0, 2, 4, 6, 8 |
| `enum: [1, 2, 3]`                    | 0, 1, 2, 3, 4 | 1, 2, 3       |

Stored values stay as they are. A stored 3 now fills three stars rather than four, and a stored 0 fills none and can't be chosen unless a star is still drawn for it, as under a `minimum` of 0.

To keep the stars you had, set the bounds to the values you want drawn, and drop a `stars` option smaller than the range:

```diff
- { type: 'integer', maximum: 3 }
+ { type: 'integer', minimum: 0, maximum: 2 }
```

```diff
- 'ui:options': { stars: 3 },
```

For `maximum: 3`, lowering the bound also rejects a stored 3. To keep that value valid, set the `minimum` alone and cap the stars instead:

```diff
- { type: 'integer', maximum: 3 }
+ { type: 'integer', minimum: 0, maximum: 3 }
```

```diff
+ 'ui:options': { stars: 3 },
```

#### Verify

- The rendered rating draws the same star values as before, and stored values still validate.
- Where you keep the schema as it is, a stored value fills the stars its value now names (a stored 3 fills three), and a stored 0 fills none and can be chosen only where a star is still drawn for it, as under a `minimum` of 0.

### The root field never renders the Optional Data Controls

- packages: `@rjsf/core`
- uses: `ui-schema`, `markup`
- schema: `any-of-one-of`, `refs`
- affects: `appearance`, `experience`
- related: [additional-property-entry-has-no-optional-data-controls](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/additional-property-entry-has-no-optional-data-controls.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/root-field-has-no-optional-data-controls.md

With `enableOptionalDataFieldForType`, a root `anyOf`/`oneOf` used to sit behind an Add button and a nested recursive `$ref` got no controls; the root now has none and the nested field gets them. Update tests and snapshots.

#### Detect

- Your uiSchema sets `enableOptionalDataFieldForType`, and the root schema is an `anyOf`/`oneOf`, or nests an object or array through a recursive `$ref: '#'`.
- Tests or snapshots that click the root field's Add button, or expect a nested recursive field without one.

#### Change

The Optional Data Controls are no longer rendered for the root field. A root `anyOf`/`oneOf` used to show its selected option behind an Add button, and now shows it straight away. A nested object or array that a recursive `$ref: '#'` describes was mistaken for the root and got no controls, and now gets them like any other optional field.

No code has to change. Update the tests and snapshots.

#### Verify

- The root option renders without an Add click.
- Nested recursive objects and arrays show their Add button.

### Copy shows only from a tuple's last fixed item on

- packages: `@rjsf/core`
- uses: `markup`, `ui-schema`
- schema: `arrays`
- affects: `appearance`, `experience`
- related: [array-templates-disable-buttons-that-cannot-act](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/array-templates-disable-buttons-that-cannot-act.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/tuple-copy-shows-from-last-fixed-item.md

In an array with fixed `items` and `additionalItems`, Copy used to show on every fixed item, and now shows only from the last fixed item on, which drops some toolbars and renumbers `itemLabel` buttons. Update tests, snapshots and CSS.

#### Detect

- Your schema has an array with fixed `items` and `additionalItems`, with copy enabled.
- Tests, snapshots or CSS that rely on a fixed item's Copy button or toolbar, or on numbered button titles such as `Copy x (1)` under [`itemLabel`](https://rjsf-team.github.io/react-jsonschema-form/docs/json-schema/arrays#itemlabel-option).

#### Change

Core's Copy button no longer shows on a fixed item before the last ([#5677](https://github.com/rjsf-team/react-jsonschema-form/pull/5677)). A copy goes below its item, so a copy of an earlier fixed item pushed the fixed items after it into positions of another schema. Copy shows on the last fixed item and on the additional items after it.

A fixed item before the last whose only button was Copy now has none, so its `hasToolbar` is false and templates drop its toolbar, which changes its layout. Core's template leaves out the `rjsf-array-item-toolbox` element, and `@rjsf/bootstrap3`'s widens its content from `col-xs-9 col-md-10 col-xl-11` to `col-xs-12`, so its inputs no longer line up with those of the items that keep buttons.

Under `itemLabel`, items are named only when they have buttons, so the numbers that tell items of one name apart no longer count such an item. In a tuple of two fixed items with an additional one, all three named `x`, the Copy buttons were `Copy x (1)`, `Copy x (2)` and `Copy x (3)`. They are now `Copy x (1)` on the last fixed item and `Copy x (2)` on the additional one, whose Remove button is `Remove x (2)` too.

Find a fixed item's Copy button on the item that still shows it, by its new number:

```diff
-await user.click(screen.getByRole('button', { name: 'Copy x (3)' }));
+await user.click(screen.getByRole('button', { name: 'Copy x (2)' }));
```

#### Verify

- Snapshots and styles match the items' new toolbars.

### The rjsf-field type class on a type list names the field rendered

- packages: `@rjsf/core`
- uses: `markup`
- schema: `type-lists`
- affects: `appearance`
- related: [typeless-constant-options-render-a-select](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/typeless-constant-options-render-a-select.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/type-list-field-class-names-the-rendered-field.md

The `rjsf-field-<type>` class on a field whose `type` is a list used to name its first non-null type; it now names the field rendered. Update CSS rules and tests that match the old class.

#### Detect

- In your schema: a `type` list such as `["null", "number", "string"]` or `["null", "boolean", "string"]`.
- In your CSS, tests or DOM snapshots: an `rjsf-field-number` or `rjsf-field-boolean` class on such a field.

#### Change

The `rjsf-field-<type>` class names the field rendered instead of the type the list resolves to. A `textarea` on a `['null', 'number', 'string']` is `rjsf-field-string`, and a select over `['null', 'boolean', 'string']` is `rjsf-field-string`. Both used to be named for their first non-null type.

```diff
-.rjsf-field-number textarea { min-height: 4rem; }
+.rjsf-field-string textarea { min-height: 4rem; }
```

#### Verify

- Your rules and tests match the class on the rendered wrapper, and updated snapshots show `rjsf-field-string`.

### A type list renders the first type other than null that JSON Schema defines

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `form`, `utils-api`
- schema: `type-lists`
- affects: `appearance`, `data`, `code`
- related: [fallback-ui-renders-type-lists-with-a-type-selector](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/fallback-ui-renders-type-lists-with-a-type-selector.md), [typeless-constant-options-render-a-select](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/typeless-constant-options-render-a-select.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/type-list-starting-with-null-renders-its-first-other-type.md

A `type` list such as `['null', 'string', 'number']` used to render `NullField`, and an unknown type name could win; it now renders the first JSON Schema type other than `null`. Check those fields and drop `Array.isArray()` checks on `getSchemaType()`.

#### Detect

- In your schema, a `type` list of three or more entries that starts with `null`, such as `['null', 'string', 'number']`.
- In your schema, a `type` list naming a type JSON Schema doesn't define, such as `['foo', 'string']`.
- In your schema, a `type` list with a `ui:widget` that only a later listed type has, such as a `textarea` on `['number', 'string']`.
- In your code, an `Array.isArray()` check on the result of `getSchemaType()`.

#### Change

`getSchemaType()` resolves a list to its first type other than `null`, as it already did for a two-entry nullable list, and prefers a type JSON Schema defines. `['null', 'foo', 'string']` and `['foo', 'string']` both resolve to `string`, so the field renders `StringField` instead of `NullField` or the unsupported-field box.

`getDefaultFormState()` fills such a field in as that type. A required list whose first type other than `null` is `boolean` starts at `false`, and one whose first is `object` or `array` gets that type's computed defaults.

Without [useFallbackUiForUnsupportedType](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/form-props#usefallbackuiforunsupportedtype) there is still no type selector, so a list renders one field for that type. A `ui:widget` that only another listed `string`, `number`, `integer` or `boolean` type has renders that type's field instead, so a `textarea` on a `['number', 'string']` renders `StringField` where v6 threw. A `format` picks no other type's field. A list paired with an `anyOf` or `oneOf` still renders one type.

The return type of `getSchemaType()` narrows from `string | string[] | undefined` to `string | undefined`, since it never returned an array ([#5331](https://github.com/rjsf-team/react-jsonschema-form/issues/5331)):

```diff
 const type = getSchemaType(schema);
-const first = Array.isArray(type) ? type[0] : type;
+const first = type;
```

A typeless schema with a falsy `const` also changes type: see [A oneOf or anyOf of constants renders a select, with or without a type](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/typeless-constant-options-render-a-select.md).

#### Verify

- Such fields render an input for their first defined type other than `null`, and their initial data has that type.
- To let users switch among the listed types, see [The fallback UI renders type lists and unconstrained properties with a type selector](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/fallback-ui-renders-type-lists-with-a-type-selector.md).

### A oneOf or anyOf of constants renders a select, with or without a type

- packages: `@rjsf/core`
- uses: `form`
- schema: `any-of-one-of`, `enums`, `type-lists`
- affects: `appearance`, `data`
- related: [schema-with-anyof-and-oneof-reads-anyof-first](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/schema-with-anyof-and-oneof-reads-anyof-first.md), [labelled-boolean-constant-options-default-to-a-select](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/labelled-boolean-constant-options-default-to-a-select.md), [typeless-falsy-const-writes-data-with-const-as-defaults-never](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/typeless-falsy-const-writes-data-with-const-as-defaults-never.md), [type-list-field-class-names-the-rendered-field](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/type-list-field-class-names-the-rendered-field.md), [list-of-choices-with-no-default-starts-empty](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/list-of-choices-with-no-default-starts-empty.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/typeless-constant-options-render-a-select.md

A `oneOf`/`anyOf` made only of constants used to render as an unsupported field without a `type`, and object or array constants as an object or array editor. All of them now render a select; check the data it writes.

#### Detect

- In your schema: a `oneOf`/`anyOf` whose options are all `const` or single-value `enum`, with no `type`.
- In your schema: object or array constants, in a `oneOf`/`anyOf` or as an `enum` of a `type: 'object'`/`'array'`, such as `{ "type": "object", "enum": [{ "a": 1 }, { "a": 2 }] }`.
- In your schema: an `enum` or constant `oneOf`/`anyOf` whose `type` list names more than one non-`null` type.
- On the rendered page: a select where the form showed an unsupported field, an `ObjectField` with no control, or an `ArrayField` list editor.

#### Change

`SchemaField` now infers the `type` from the constant values, so the select these schemas describe renders ([#4666](https://github.com/rjsf-team/react-jsonschema-form/issues/4666)):

```json
{
  "oneOf": [
    { "const": "gpl", "title": "GPL" },
    { "const": "mit", "title": "MIT" }
  ]
}
```

Object and array constants render through a select whose options are labelled with their `title`, or with their JSON when they have none, whether the schema omits `type` or declares `object`/`array` ([#5317](https://github.com/rjsf-team/react-jsonschema-form/issues/5317)). They are given the type `object`/`array`, and a declared type is kept, so custom fields, templates and widgets see the type of the value they choose. `StringField` renders the select, as it renders every other select. A typed object or array with an empty `oneOf: []`/`anyOf: []` is still edited through `ObjectField`/`ArrayField`.

The data changes with it:

- `getDefaultFormState()` fills such a select as a whole, the way it fills a primitive select. A required `oneOf`/`anyOf` or `enum` select defaults to its own `default`, and is otherwise [left unfilled](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/list-of-choices-with-no-default-starts-empty.md), unless it is a `oneOf`/`anyOf` of one constant. A picked value is kept. An ancestor's `default` naming one of its constants picks that one, and `ui:initialValue`/`ui:emptyValue` apply as they do to a primitive select. Both used to get an empty `{}`/`[]` that no option allows, and a picked object could be blended with the select's `default`.
- `omitExtraData()`, `sanitizeDataForNewSchema()` and the `ui:required` check treat the value as one constant. `omitExtraData`/`liveOmit` keep the picked object or array whole instead of pruning it to nothing, and switching to a schema whose select doesn't offer it clears it. Picking one sanitizes the data a condition on it controls, as picking a primitive option does.
- An array select offers the `radio` alias as well as `select` and `hidden`, and no longer `checkboxes` or `files`. A multi-select array still has no `radio`.
- A select whose `type` list names more than one non-`null` type renders through `StringField`, which keeps each option's value. It used to render the field for the first listed type, which was `NullField` for a list starting with `null`, and a list starting with `number` cast every option to a number, so a `true` option wrote `1`.

If a widget alias stops applying, switch the field to `select`, `radio` or `hidden`:

```diff
 const uiSchema = {
-  tags: { 'ui:widget': 'checkboxes' },
+  tags: { 'ui:widget': 'radio' },
 };
```

#### Verify

- Each such field renders a select, labelled by its options' titles or JSON.
- The submitted data holds the picked constant whole, and a required select starts on its `default`, or empty where it has none, unless it is a `oneOf`/`anyOf` of one constant.
- Three narrower shapes have entries of their own: [a schema with both anyOf and oneOf](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/schema-with-anyof-and-oneof-reads-anyof-first.md), [a boolean with labelled constant options](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/labelled-boolean-constant-options-default-to-a-select.md) and [a typeless falsy const with constAsDefaults never](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/typeless-falsy-const-writes-data-with-const-as-defaults-never.md).

### ui:hideError now removes the theme error styling and reaches nested fields

- packages: `@rjsf/core`
- uses: `ui-schema`
- schema: `any`
- affects: `appearance`, `experience`
- related: [custom-widget-error-state-from-has-widget-errors](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-widget-error-state-from-has-widget-errors.md), [chakra-ui-checkboxes-invalid-only-with-visible-errors](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/chakra-ui-checkboxes-invalid-only-with-visible-errors.md), [mantine-field-error-template-shows-unshown-errors](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/mantine-field-error-template-shows-unshown-errors.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ui-hide-error-suppresses-theme-error-styling.md

Under `ui:hideError` the themes used to keep their red outline or invalid state, and mantine still showed the error text. Every theme now drops both, and the directive reaches child fields; check forms that hide errors.

#### Detect

- In your `uiSchema`: `ui:hideError`, at the root or on a field.
- On the rendered page: a field with hidden errors loses its red outline or invalid state, such as MUI's `Mui-error`, Bootstrap's `is-invalid`, Chakra's `invalid` flag, Fluent's `validationState` or shadcn's `border-destructive`.
- In `@rjsf/mantine`: the error text under such a field is gone.

#### Change

`ui:hideError` used to suppress only the messages RJSF renders, so a field with hidden errors kept a red outline with nothing explaining it ([#3684](https://github.com/rjsf-team/react-jsonschema-form/issues/3684)). `@rjsf/mantine` handed the messages to Mantine's own `error` prop, and its `AltDateWidget` and `RangeWidget` rendered an `Input.Error` each, so the text itself showed. Every theme's widgets now respect the directive. A form using `ui:hideError` loses that outline, and on Mantine the error text with it.

A field's `ui:hideError` is resolved as its own, then the one its parent resolved to, so a parent's directive reaches its children. `ui:globalOptions` holds no `hideError`, so a `ui:hideError` at the root of the `uiSchema` hides every field's errors. The directive also reaches components that were never handed it: the `oneOf`/`anyOf` selector `MultiSchemaField` renders, the widget `ArrayField` renders for a multi-select array or an array of files, and the `ArrayFieldTemplate` and `ObjectFieldTemplate`, whose `hideError` prop was declared but never set.

`rawErrors` still holds the full list while errors are hidden, so a custom widget can render them its own way. The form-level error list is unaffected; [`showErrorList`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/form-props#showerrorlist) controls it.

To keep a child's errors styled under a parent that hides them, set `ui:hideError: false` on the child:

```diff
 const uiSchema = {
   'ui:hideError': true,
+  email: { 'ui:hideError': false },
 };
```

#### Verify

- Fields under `ui:hideError` show neither messages nor invalid styling, and fields that opt back out show both.
- The error list still follows `showErrorList`.

### ui:label false hides the description in every theme, and an empty ui:title no longer hides a heading

- packages: `@rjsf/core`, `@rjsf/antd`
- uses: `ui-schema`
- schema: `any`
- affects: `appearance`
- codemod: `ui-schema`
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ui-label-false-and-empty-ui-title-change-what-shows.md

Under `@rjsf/antd`, `ui:label: false` now hides the description with the label, and an empty `ui:title` or `ui:description` on an object no longer hides the schema's. Set `ui:label: false` to hide both, or draw the part you keep yourself.

#### Detect

- `"ui:label": false` in your `uiSchema` under `@rjsf/antd`, on a field with a schema `description` or a `ui:description`.
- `"ui:title": ""` or `"ui:description": ""` on an object field in your `uiSchema`.
- On the rendered page or in a snapshot, an antd field's description is gone, or an object's schema `title` or `description` shows again.

#### Change

`ui:label: false` hides the description along with the label in every theme, as it already did outside `@rjsf/antd`.

An empty `ui:title` or `ui:description` on an object no longer hides its heading or description: the schema's `title` or `description` shows instead, as it already did for an array and for a field whose template draws its label. Set `ui:label: false` to hide both:

```diff
- "ui:title": "",
- "ui:description": "",
+ "ui:label": false,
```

#### Verify

- A field with `ui:label: false` shows neither label nor description, under `@rjsf/antd` too.
- The object renders with no heading and no description.

#### If you can't preserve it

`ui:label: false` hides the label or heading and the description together. To keep one of them, draw it yourself, such as in a custom `FieldTemplate` or widget for an antd field, or a custom `ObjectFieldTemplate` for an object.

### A widget component given to ui:widget without a registry key gets the theme's default label plan

- packages: `@rjsf/core`
- uses: `custom-widgets`
- schema: `any`
- affects: `appearance`, `experience`, `code`
- codemod: `ui-schema`
- related: [mantine-custom-widgets-draw-errors-by-their-key](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/mantine-custom-widgets-draw-errors-by-their-key.md), [widget-reads-the-presentation-plan](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/widget-reads-the-presentation-plan.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/unregistered-widget-component-takes-theme-default-label.md

An unregistered component passed to `ui:widget` now takes its label placement from the theme's `default` declaration, so it can render two labels or none. Register it under a key and declare it in `presentation`.

#### Detect

- In your `uiSchema`, `ui:widget` set to a component rather than a string, where that component is not in the `widgets` you pass.
- On the rendered page, such a field shows its label twice, or has no label.

#### Change

`SchemaField` no longer asks `getDisplayLabel()` whether a field's own widget draws its label. It looks the widget up by its alias, the key it is registered under or the component itself, and draws the label where that widget's declaration, from the theme or the `Form`'s [`presentation`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/form-props#presentation) prop, says ([#5389](https://github.com/rjsf-team/react-jsonschema-form/issues/5389)). A self-labelling widget registered under another key and declared `label: 'self'` draws one label however `ui:widget` names it.

A component registered under no key has no declaration of its own and is planned by the theme's `default`:

- Where that `default` leaves the label to the template, as in `@rjsf/core`, `@rjsf/antd`, `@rjsf/daisyui`, `@rjsf/react-bootstrap` and `@rjsf/shadcn`, a component that draws its own label anyway, ignoring both its `presentation` and `hideLabel`, renders a label twice.
- Where it has the widget draw the label, as in `@rjsf/chakra-ui`, `@rjsf/fluentui-rc`, `@rjsf/mantine` and `@rjsf/mui`, a component that draws no label renders none.

Register the component under a key and declare it in `presentation` to give it one label:

```diff
-const uiSchema = { rating: { 'ui:widget': StarsWidget } };
+const widgets = { StarsWidget };
+const presentation = { widgets: { StarsWidget: { label: 'self' } } };
+const uiSchema = { rating: { 'ui:widget': 'StarsWidget' } };
+<Form widgets={widgets} presentation={presentation} uiSchema={uiSchema} ... />;
```

How a widget reads its plan is in [A custom widget reads its label, description and required marker from the plan](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/widget-reads-the-presentation-plan.md).

#### Verify

Each field drawn by your component shows exactly one label, in every theme you use.

### A property under an untyped additionalProperties renders the field its constraints call for

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `form`
- schema: `additional-properties`
- affects: `appearance`, `data`
- related: [fallback-ui-renders-type-lists-with-a-type-selector](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/fallback-ui-renders-type-lists-with-a-type-selector.md), [schema-change-keeps-data-the-new-schema-still-allows](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/schema-change-keeps-data-the-new-schema-still-allows.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/untyped-additional-property-renders-its-constraints.md

A key under an `additionalProperties` or `patternProperties` subschema with no `type` used to render as free text or the unsupported field; it now renders a field honoring the subschema's `enum`, `format`, length or range. Check those keys and their data.

#### Detect

- In your schema, an `additionalProperties` or `patternProperties` subschema with no `type` that sets an `enum`, a `format`, a length or a range.
- In your schema, an object with `patternProperties` whose data holds keys none of the patterns match.
- In your code, tests that compare `retrieveSchema()` output for such a property.

#### Change

`retrieveSchema()` builds a stub for such a property that keeps the rest of the subschema instead of discarding it, so the property renders as a field that honors its constraint. This is not gated behind `useFallbackUiForUnsupportedType`, so it applies in every form. A value of a type the constraint doesn't allow is invisible in that field, as in any field whose schema names a type; check data that holds such values.

The stub leaves out subschema keywords such as `allOf`, a `default` of another type than the data, and the identifiers (`$id`, `$anchor`) and containers (`$defs`, `definitions`) of a stub whose type the subschema only implies or the data supplies. The stub takes the type of the data the property holds, and is marked with the new `GUESSED_TYPE_FLAG` symbol when the subschema asserts nothing about the value.

A key whose matching `patternProperties` subschema names no type is stubbed the same way, where it used to render as the unsupported field. A key that matches none of the patterns is stubbed from its data too. Only a schema that forbids such a key still stubs it as `{ type: 'null' }`: `additionalProperties: false`, `unevaluatedProperties: false` where no `additionalProperties` evaluates the key, or a matching pattern of `false`.

#### Verify

- Each such key renders the input its constraint calls for, such as a select for an `enum`.
- Existing values of those keys still display.

## Localization and accessibility

Recheck label and button text, accessible names, focus, keyboard use and when errors appear.

### Add buttons are titled Add Item, or after their object

- packages: `*`
- uses: `markup`, `form-props`
- schema: `additional-properties`, `arrays`
- affects: `experience`, `code`
- related: [object-field-template-spreads-add-button-props](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/object-field-template-spreads-add-button-props.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/add-buttons-titled-add-item-or-after-their-object.md

Add buttons were titled `Add` in core, bootstrap3 and daisyui; every theme now titles them `Add Item`, and an expandable object's after the object, such as `Add Address`. Update tests and translations that find or name the button by its title or text.

#### Detect

- In your tests, a query that finds an Add button by its title, its name or its text, such as `getByText('Add Item')` or `getByTitle('Add')`.
- In a custom `translateString`, a case for `TranslatableString.AddButton` or `TranslatableString.AddItemButton`.
- In `@rjsf/chakra-ui` and `@rjsf/shadcn`, an Add button that shows an icon where it showed `Add Item` as text.

#### Change

The Add button of an expandable object, one with `additionalProperties` or `patternProperties`, is titled after the object's title, or its name where it has no title, through the new `TranslatableString.AddNamedButton`, `Add %1`, such as `Add Address` ([#3596](https://github.com/rjsf-team/react-jsonschema-form/issues/3596)). An empty `ui:title` or `title` counts as none, so it falls through to the next one, as the object's heading does. It is titled so whether or not the object's heading is drawn, as under `ui:label: false`. An object with neither, such as an untitled root, keeps its theme's default title, as does every array's Add button.

Every theme's default title is now `Add Item`, through `TranslatableString.AddItemButton`. `@rjsf/core`, `@rjsf/bootstrap3` and `@rjsf/daisyui` titled the button `Add`, through `TranslatableString.AddButton`, which no template uses any more. `TranslatableString.AddButton` is deprecated and kept through v7. A custom template or `translateString` that reads it uses `AddItemButton` instead, or `AddNamedButton` for an object's button.

`@rjsf/chakra-ui` and `@rjsf/shadcn` render the Add button as an icon button, as their other buttons are, so it no longer shows `Add Item` as text. It is named by its title, which is also its `aria-label` in `@rjsf/chakra-ui`. A test that found it by its text finds it by its name instead:

```diff
-await user.click(screen.getByText('Add Item'));
+await user.click(screen.getByRole('button', { name: 'Add Item' }));
```

#### Verify

- Each Add button's title reads `Add Item`, or `Add` followed by its object's title or name.
- Your tests find each Add button by its new name.

### AltDateWidget date parts are named by the field's label and the part

- packages: `@rjsf/core`
- uses: `markup`
- schema: `dates`, `enums`
- affects: `experience`, `code`
- related: [custom-select-widget-applies-aria-props](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-select-widget-applies-aria-props.md), [translate-string-table-needs-new-keys](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/translate-string-table-needs-new-keys.md), [mantine-markup-uses-rjsf-ids](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/mantine-markup-uses-rjsf-ids.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/alt-date-parts-named-by-field-label.md

Each `AltDateWidget` select was named by its part alone, such as `year`. It is now named by the field's label and the part, such as `When, year`, and carries the part's id as its `name`; update queries.

#### Detect

- In your tests, a query for an `AltDateWidget` or `AltDateTimeWidget` part by its own name, such as `getByRole('combobox', { name: 'year' })`, or by the value it displays.
- A selector on a date part's `name` attribute, or code passing `name` to `DateElement`.
- A query by name for an untitled select, such as a root or array item select.
- Snapshot tests of forms with these widgets, in any theme.

#### Change

Each select an `AltDateWidget` (and `AltDateTimeWidget`) renders is a control of its own. `DateElement` gives it the date part's id, such as `root__year`, as both its id and its `name`; the `name` prop it used to take is ignored and deprecated.

Each part is named by the field's label and the part, such as `When, year`, in every theme, `@rjsf/mantine` included, even when the field hides its label, so the parts of two date fields stay distinct. Only a field with no label at all leaves the part alone, such as `year` ([#5355](https://github.com/rjsf-team/react-jsonschema-form/issues/5355)). Each part is also described by the field's description, help and errors, which no part was linked to before.

```diff
-screen.getByRole('combobox', { name: 'year' });
+screen.getByRole('combobox', { name: 'When, year' });
```

The parts' names and placeholders go through `translateString` as `TranslatableString.YearLabel`, `MonthLabel`, `DayLabel`, `HourLabel`, `MinuteLabel` and `SecondLabel`, and the way the label and the part are combined goes through `TranslatableString.DateElementAriaLabel` (`'%1, %2'`), so a locale can reorder them or change the separator ([#5357](https://github.com/rjsf-team/react-jsonschema-form/issues/5357)). Their English defaults are the lowercase part names the widgets displayed before. A table that maps every key needs them; see [A translateString that maps every key needs the new TranslatableString keys](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/translate-string-table-needs-new-keys.md).

A widget of your own that renders date or time parts can name them the same way with the new [`dateElementLabel()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#dateelementlabel) and [`dateElementAriaLabel()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#dateelementarialabel), as `@rjsf/mantine`'s `DateTimeWidget` names its time segments.

Theme `SelectWidget`s changed to carry these names:

- `@rjsf/mui`'s `SelectWidget` describes its combobox instead of the field's root, and an `aria-label` or `aria-describedby` set in an `htmlInput` given through `rjsfSlotProps` still wins over both.
- `@rjsf/fluentui-rc`'s `SelectWidget` no longer renders an empty `<label>` for a field with no label, which named the dropdown by nothing.
- `@rjsf/shadcn`'s single `SelectWidget` trigger is a `combobox`, which holds the option it displays as its value, so a date part named by its `aria-label` still announces its selected option.

A select no label names, such as an untitled root or array item select, is named by its `ui:placeholder`, else `TranslatableString.SelectPlaceholder` ("Select ..."), since a select shows its value instead of a name ([#5711](https://github.com/rjsf-team/react-jsonschema-form/issues/5711)).

#### Verify

- Each date part is found by `getByRole('combobox', { name: '<label>, <part>' })`.
- Snapshots gain the parts' `aria-label`, `aria-describedby`, ids and names; update them.
- If you replaced `SelectWidget`, check it applies these names; see [A SelectWidget or RadioWidget of your own applies the names rjsf hands it](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-select-widget-applies-aria-props.md).

### A form whose onSubmit returns a promise ignores another submit until it settles

- packages: `@rjsf/core`
- uses: `form-props`, `form-ref`
- schema: `any`
- affects: `experience`, `code`
- related: [async-on-submit-rejection-from-form-copy](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/async-on-submit-rejection-from-form-copy.md), [submit-button-aria-disabled-while-pending](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/submit-button-aria-disabled-while-pending.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/async-on-submit-ignores-submits-until-settled.md

When `onSubmit` returns a promise, the form now ignores every other submit until it settles. To accept a second submit while saving, start the save without returning its promise, and submit a next step only after `onSubmit` returns.

#### Detect

- Your `onSubmit` is `async` or returns a promise, and the form should accept another submit while it runs, such as one that queues saves.
- Your `onSubmit` calls `FormRef.submit()` before it returns.

#### Change

When `onSubmit` returns a promise, as every `async` function does, the form now ignores another submit until that promise settles, from a submit button, from Enter pressed in a field or from `FormRef.submit()` (see [Submitting](https://rjsf-team.github.io/react-jsonschema-form/docs/usage/submitting)).

A form that should take a second submit while the first is saving has to return before the save settles. Start the save without returning its promise, and handle its errors inside `save`:

```diff
-onSubmit={async (data) => { await save(data); }}
+onSubmit={(data) => { void save(data); }}
```

An `onSubmit` that returns nothing, or a value that isn't a promise, behaves as before, except that a `FormRef.submit()` it calls before it returns is ignored, since the form can't tell yet whether it will return a promise. The browser already ignored one that reached `requestSubmit()` while the submit event ran, so only a submit of an edit the inputs have yet to show is newly ignored. Submit the next step once `onSubmit` has returned instead.

#### Verify

- A second submit during a save reaches `onSubmit` only where you started the save without returning it.
- Multi-step flows that call `FormRef.submit()` do so after `onSubmit` returns.
- The submit button's look while pending is covered in [A submit button is aria-disabled while onSubmit is pending](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/submit-button-aria-disabled-while-pending.md).

### A boolean field labels its enum values and empty-titled constants differently

- packages: `@rjsf/core`
- uses: `form`, `markup`
- schema: `enums`
- affects: `experience`
- related: [ui-enum-order-orders-booleans-and-constant-options](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ui-enum-order-orders-booleans-and-constant-options.md), [labelled-boolean-constant-options-default-to-a-select](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/labelled-boolean-constant-options-default-to-a-select.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/boolean-enum-values-labelled-yes-no.md

A boolean `enum` other than an unnamed `[true, false]` used to label its values `true`/`false`, and an empty-titled constant read Yes or No. Now every unnamed value reads Yes/No and an empty title stays empty; name values with `ui:enumNames`.

#### Detect

- In your schema: `"type": "boolean"` with an `enum` such as `[true]` or `[true, false, null]`, and no `ui:enumNames` naming its values.
- In your schema: a boolean constant option with `"title": ""`.
- On the rendered page, in tests or snapshots: that field's options read Yes, No and `null` where they read `true`, `false` and `null`, or an empty label where they read Yes or No.
- In a custom widget: `options.enumOptions` labels are `Yes`/`No` instead of `true`/`false`.

#### Change

A `type: 'boolean'` field labels every `true` and `false` in its `enum` that `ui:enumNames` doesn't name with the translated Yes/No, as it already labelled untitled boolean constants ([#5319](https://github.com/rjsf-team/react-jsonschema-form/issues/5319)). Only an unnamed two-value `enum` of `true` and `false` read Yes/No before. The labels are in the `enumOptions` passed to whatever widget renders the field, so a select, radios or a custom widget reading `options.enumOptions` shows them.

A constant option whose `title` is `""` now has an empty label, since `BooleanField` reads its options through `optionsList()`, which keeps an empty title for every other type ([#4448](https://github.com/rjsf-team/react-jsonschema-form/issues/4448)). Drop the empty `title` to keep Yes or No.

To keep other labels, name the values:

```diff
 const uiSchema = {
   agree: {
+    'ui:enumNames': ['true', 'false', 'null'],
   },
 };
```

`ui:enumOrder` now applies to these options too; see [ui:enumOrder now orders boolean options](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ui-enum-order-orders-booleans-and-constant-options.md).

#### Verify

- The options read the labels you named, or Yes/No in the form's language.
- Tests and snapshots that matched `true`/`false` option text are updated and pass.

### A disabled or read-only array item disables its move, copy and remove buttons

- packages: `@rjsf/core`
- uses: `ui-schema`, `custom-templates`
- schema: `arrays`
- affects: `experience`, `code`
- related: [array-templates-disable-buttons-that-cannot-act](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/array-templates-disable-buttons-that-cannot-act.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/disabled-array-item-disables-its-buttons.md

An array item locked on its own, through its schema's `readOnly` or its uiSchema, used to keep working move, copy and remove buttons, and now has them disabled. To keep rows movable, put `readOnly` or `ui:readonly` on the item's properties instead.

#### Detect

- Your schema has `readOnly` in an array's `items` or `additionalItems` schema.
- Your uiSchema sets `ui:readonly` or `ui:disabled` on `items` or `additionalItems` (static or from the `items` function), or a `ui:definitions` entry for the items' `$ref` sets one, while the array itself stays editable.
- Your custom `ArrayFieldItemTemplate` reads `disabled` or `readonly`.
- On the rendered page: such items' move, copy and remove buttons are disabled.

#### Change

An array item that is disabled or read-only on its own, not through the array, now has its move, copy and remove buttons disabled too, the way its inputs are ([#2504](https://github.com/rjsf-team/react-jsonschema-form/issues/2504)). Before, only the inputs were locked, and the item could still be moved, copied and removed.

- A `readOnly` on the item's selected `anyOf`/`oneOf` option locks only the inputs.
- A deprecated item that `deprecatedHandling: 'disable'` disables keeps its buttons, so it can still be removed.
- An item's own `ui:disabled: false` or `ui:readonly: false` under a disabled or read-only array, or form, still enables only its inputs, and the buttons stay disabled.
- `ArrayFieldItemTemplate`'s `disabled` and `readonly` are the same as its buttons', so they are now `true` for such an item too, where they used to be only the array's.

The add button stays enabled, and the row it adds is locked as soon as it appears. That works when the items have a `default`. Without one the row can't be filled or removed and it fails validation, so set `'ui:options': { addable: false }` on the array.

To keep an object item's rows movable and removable while its values stay read-only, put `readOnly` on its properties instead of on the item:

```diff
 items: {
   type: 'object',
-  readOnly: true,
-  properties: { name: { type: 'string' } },
+  properties: { name: { type: 'string', readOnly: true } },
 },
```

Move a `ui:readonly` or `ui:disabled` from `items` onto its properties the same way, as `items: { name: { 'ui:readonly': true } }`. The item's lock reached every property, its `additionalProperties` and any nested array's buttons, so give each of them its own `readOnly` or `ui:readonly` to keep them locked. A property left without one becomes editable, and a nested array's add, move and remove buttons become enabled. The add button of an item with `additionalProperties` becomes enabled too, and no property's `readOnly` locks it, so remove it with `'ui:options': { expandable: false }` on `items`.

#### Verify

- Object items' rows move and remove while their values stay locked.
- Every property, extra key and nested array you want locked still is.

#### If you can't preserve it

A list of plain values, such as `items: { type: 'string', readOnly: true }` or `items: { 'ui:readonly': true }` on a list of strings, has no properties to move the lock onto, and `ui:readonly: false` on the items unlocks their inputs too. The same goes for `ui:disabled` on such a list. No setting keeps such rows movable and removable while their values stay read-only or disabled.

Render the buttons with a custom `ArrayFieldItemButtonsTemplate` that leaves out `readonly`, or `disabled` for `ui:disabled`. It then also enables them in a read-only or disabled array or form.

### An edit clears the validator errors of the fields it changed

- packages: `@rjsf/core`
- uses: `form`
- schema: `any`
- affects: `experience`
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/edit-clears-validator-errors-of-changed-fields.md

Without live validation, an edit now clears the validator's errors of the fields it changed in every form, where v6 did so only for a form passed `formData`. Update tests that expect those errors to stay after an edit.

#### Detect

- A form without `liveValidate` that isn't passed `formData`, in your code.
- Tests that submit or validate, edit a field with an error, and expect the error to stay on that field.

#### Change

Without live validation, editing a field clears the validator's errors for the fields that edit changed. v6 did this only for a form passed `formData`; it now holds for every form. Errors on fields the edit didn't touch stay. Update tests to expect the edited field's error to clear, and validate again to see it return.

#### Verify

- After an edit, the edited field shows no validator error until the next validation or submit.
- Errors that an item reorder, a property rename or an option switch moved stay with the values they moved with.

### Expand Cycle reveals one level per click, and some recursions collapse at a different depth

- packages: `@rjsf/core`, `@rjsf/utils`
- uses: `form`, `markup`
- schema: `refs`
- affects: `experience`, `data`
- related: [recursive-ref-defaults-stop-at-the-cycle](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/recursive-ref-defaults-stop-at-the-cycle.md), [ref-cycle-expansion-uses-expand-ref-cycle](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ref-cycle-expansion-uses-expand-ref-cycle.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/expand-cycle-reveals-one-level-per-click.md

Each Expand Cycle click now reveals one level of a recursive `$ref`, and some recursions start collapsed one level higher or lower. Update tests and snapshots to the new field ids and click once per level they need.

#### Detect

- In your tests: a click on an Expand Cycle button id such as `#root_child_child__expand`, followed by a query for the next button or the fields below it.
- In your tests or snapshots: the ids of the fields rendered below a recursion, or of its `…__expand` button.
- In your schema: a recursive definition reached through a percent-escaped `$ref` such as `'#/definitions/%41'`, through a definition that is only `{ $ref: … }` (an alias), or through an array's `items`.

#### Change

`@rjsf/utils` parses each root schema once into a graph of its subschemas, and the form stops a recursive `$ref` by one rule. A `$ref` is compared by the subschema it reaches, so two spellings of one target are one `$ref`. A field stops, with an Expand Cycle button, where the first `$ref` it enters is already on the way down to it, or where any `$ref` it enters already occurs twice on that way.

`expandRefCycle()` returns the schema of a flagged field resolved one level further, which `CyclicSchemaField` renders when its Expand Cycle button is clicked (see [Expanding a $ref cycle in a custom field uses expandRefCycle](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ref-cycle-expansion-uses-expand-ref-cycle.md)). One click now reveals one more level of the recursion, whatever the recursion goes through:

- `{ type: 'object', properties: { child: { $ref: '#' } } }`, after clicking `#root_child_child__expand`. Before: the next button is `#root_child_child_child_child__expand`. After: it is `#root_child_child_child__expand`.
- `pl = { type: 'object', properties: { a: { type: 'string' }, child: { $ref: pl } } }` with a root `$ref` to `pl`, after clicking `#root_child__expand`. Before: the next button is `#root_child_child_child__expand`. After: it is `#root_child_child__expand`.
- A recursion through a `then` or an `allOf`, which used to overflow the stack or run out of memory, now renders and reveals one level per click as well.

These recursions now stop at a different place:

- The first row of an array under a root `$ref` stops a recursive property where every other row does. With `node = { properties: { name, kids: { type: 'array', items: { $ref: node } }, best: { $ref: node } } }`, a root `$ref` to `node` and the data `{ kids: [{}] }`: before, `root_kids_0_best` rendered and `root_kids_0_best_best` was collapsed. After, `root_kids_0_best` is collapsed, as it already was for deeper rows and under a root that is not a `$ref`.
- A `$ref` spelled `#/definitions/%41` is the same target as `#/definitions/A`. With `A = { properties: { name, child: { $ref: '#/definitions/%41' } } }` and a root `$ref` to `A`: before, `root_child_child` was collapsed. After, `root_child` is collapsed, as it is when `child` is written `{ $ref: '#/definitions/A' }`.
- A recursion through a chain of aliases stops at the first alias, since each alias is compared by the definition it reaches. With `node = { type: 'object', properties: { n: { type: 'string' }, c: { $ref: A1 } } }`, `A1 = { $ref: A2 }`, `A2 = { $ref: node }` and a root `$ref` to `node`: before, `root_c_n` rendered and `root_c_c` was collapsed. After, `root_c` is collapsed.
- Each row of an array that the data holds renders the rows the data has below it, under any root. With `node = { properties: { v, kids: { $ref: list } } }`, `list = { type: 'array', items: { $ref: node } }`, a root that is `node` written out in place of a `$ref` to it, and the data `{ v: 'a', kids: [{ v: 'b', kids: [{ v: 'c', kids: [{ v: 'd' }] }] }] }`: before, `root_kids_0_kids` was collapsed, hiding `c` and `d`. After, every row renders, down to `root_kids_0_kids_0_kids_0_v`, as it already did under a root `$ref` to `node`.
- A row added to an array of a recursive definition gets the defaults the form's first row got. With `A = { properties: { v, b: { $ref: B } } }`, `B = { type: 'array', minItems: 1, items: { $ref: A } }` and a root `$ref` to `A`, after clicking `#root_b__add`: before, the new row was filled five levels deep, down to `root_b_1_b_0_b_0_b_0_b_0_v`. After, it is filled as `root_b_0` is, down to `root_b_1_b_0_b_0_v`.

Update tests to click once per level they need, and update snapshots and field-id selectors to the new depths, clicking Expand Cycle where a level now starts collapsed. The defaults of such a recursion stop at the same place; see [Defaults of a recursive $ref stop where the form shows Expand Cycle](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/recursive-ref-defaults-stop-at-the-cycle.md).

#### Verify

- After each click the next Expand Cycle button sits one level deeper, `…_child__expand` then `…_child_child__expand`.
- The fields render down to the depths listed above, and the Expand Cycle button appears where the recursion first comes back round.

### The fallback UI renders type lists and unconstrained properties with a type selector

- packages: `@rjsf/core`
- uses: `form-props`, `markup`
- schema: `type-lists`, `additional-properties`
- affects: `experience`, `appearance`
- codemod: `form-props`
- related: [type-list-starting-with-null-renders-its-first-other-type](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/type-list-starting-with-null-renders-its-first-other-type.md), [untyped-additional-property-renders-its-constraints](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/untyped-additional-property-renders-its-constraints.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/fallback-ui-renders-type-lists-with-a-type-selector.md

Under `useFallbackUiForUnsupportedType`, a `type` list and each `additionalProperties: true` key used to render one fixed type; they now render a type selector beside the field. Check those fields and update tests and snapshots.

#### Detect

- In your code, a `Form` that sets [useFallbackUiForUnsupportedType](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/form-props#usefallbackuiforunsupportedtype).
- In your schema, a `type` list with more than one type other than `null`, or an object with `additionalProperties: true`:

```tsx
import Form from '@rjsf/core';
import { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  type: 'object',
  properties: {
    // a selector offering exactly these three types
    multi: { type: ['string', 'number', 'boolean'] },
    // a selector offering every JSON Schema type, for each key added here
    anything: { type: 'object', additionalProperties: true },
  },
};

export default function App() {
  return <Form schema={schema} validator={validator} useFallbackUiForUnsupportedType />;
}
```

- On the rendered page, these fields now show a type selector. v6 rendered the first listed type, or the type the data held, with no way to switch.

#### Change

Both now render through `FallbackField`, which pairs a type selector with the field for the chosen type. Update tests and snapshots for the selector. Switching the type casts the current value where it can (a number to its string spelling, a string to the number it reads as) and starts from an empty value where it can't, such as an object, an array, or a number from text that reads as no number.

The selector now also offers `integer` and `null` beside the five types it offered in v6, and starts on the type the current form data has.

#### Verify

- Every other keyword still describes the value, so `properties`, `items`, `format` or `minimum` apply to whichever type is chosen.
- A schema pairing a type list with an `anyOf` or `oneOf` whose options name no type gets both selectors: the type selector wraps the option selector. A list with an option naming its own type gets no selector around it, and each option in it naming no type renders a type selector of its own. The exception is a list mixing the two on a schema whose first type is `object`, or one naming only its own types on such a schema whose `ui:field` or `$id` names the fallback field.
- A nullable type such as `['string', 'null']` still renders a plain `string` field, since [getSchemaType()](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#getschematype) resolves it to one type.
- A schema with an `enum`, a `const`, or an `anyOf`/`oneOf` of constants still renders its select or constant field with no type selector.
- A field whose `ui:widget` is a component renders that control alone, as one with a `ui:field` does. A `ui:widget` given as a string renders inside the selector and is dropped for a chosen type the theme has no widget for.
- A schema with no usable type of its own, such as an unrecognized `type` or an unconstrained `additionalProperties` entry, still gets a selector. A list naming an unrecognized type beside recognized ones offers only the recognized ones, so `['foo', 'null']` offers only `null`.
- With the prop off, a type list renders one field: see [A type list renders the first type other than null that JSON Schema defines](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/type-list-starting-with-null-renders-its-first-other-type.md). See [Multiple types](https://rjsf-team.github.io/react-jsonschema-form/docs/json-schema/single#multiple-types) for details.

### An error a field raises is kept apart from the validator errors

- packages: `@rjsf/core`
- uses: `custom-widgets`, `custom-fields`
- schema: `any`
- affects: `experience`, `code`
- codemod: `field-path`
- related: [onchange-error-schema-is-the-field-own-errors](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/onchange-error-schema-is-the-field-own-errors.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/field-raised-errors-kept-apart-from-validator-errors.md

An error a field raised through `onChange` used to replace the validator error at its path and vanish on the next validation. It is now kept apart, survives re-renders and validation, and blocks submit until the field clears it.

#### Detect

- In your field, widget or template: errors raised through the third argument of `onChange`, at a path where the validator also reports errors.
- On the rendered page: a raised error stays after the next validation, beside the validator's, and the form won't submit while it stands.
- In the `ErrorListTemplate`: a raised error listed after the validator's errors and `extraErrors`.

#### Change

The form keeps what a field raises to itself, whether or not the validator reported anything at that path. The raise still takes the validator's errors at its path off the display, so `onChange(value, fieldPath, { __errors: [] })` clears them as before. It follows that:

- A parent that passes `formData` and stores what `onChange` reports no longer loses the raise when it renders the edit back.
- The raise is still shown after the next validation, beside whatever the validator reports for the new value, where that validation used to replace it. It keeps the form from submitting for as long as it stands.
- In `errors`, and so in the `ErrorListTemplate`, the raise is listed after the validator's errors and `extraErrors`, where it used to take the place of the validator error it replaced.
- Raising an empty `errorSchema` now clears the field's earlier raise at that path too, where it used to clear only the validator's error.

Clear a raise when it no longer applies, by raising again or by calling `onChange` with no `errorSchema`. The latter clears the error at the field's own path only; errors it raised for paths below stay until it raises again, and raising `{}` takes all of them off:

```diff
-onChange(value, fieldPath);
+onChange(value, fieldPath, {});
```

#### Verify

- Every error your field raises goes away once its value is valid, and the form submits.

### Null, untitled, fallback, extra-key and layout grid fields draw their labels differently

- packages: `@rjsf/core`
- uses: `markup`
- schema: `any`
- affects: `experience`, `appearance`
- related: [label-and-title-ids-move-to-spans](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/label-and-title-ids-move-to-spans.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/fields-draw-their-labels-differently.md

`null`, untitled and fallback UI fields, titled array items, deprecated fields, `additionalProperties` keys and layout grid unions now label themselves differently. Update tests and snapshots, and hide a grid cell's new label with `ui:label: false`.

#### Detect

- `type: 'null'` in your schema, or a custom `UnsupportedFieldTemplate` in your code, and a test or snapshot holding a `<label>` for such a field that names no control.
- `useFallbackUiForUnsupportedType` set on your `<Form>`, and tests or snapshots of the fields it renders.
- An array whose `items` schema has a `title`, and tests that find its items by the numbered title, such as `Tags-1`.
- A field with `deprecated: true` whose widget draws its label.
- A required field with no `title`, such as an untitled array item, and a snapshot holding a `<label>` with only the `*`.
- `additionalProperties` in your schema with boolean entries or `ui:label: false` on the entries, and tests that find a key input with no name.
- A cell of your `ui:layoutGrid` naming a property whose schema has `type: 'object'` beside `oneOf` or `anyOf`.

#### Change

Update the tests and snapshots that match these labels:

- `null` fields, and a field rendered through `UnsupportedFieldTemplate`, draw their own title and description through `TitleFieldTemplate` and `DescriptionFieldTemplate`, where they drew a label naming no control. A custom `TitleFieldTemplate` or `DescriptionFieldTemplate` now renders for them too.
- The fallback UI labels its value from outside only where the value is a single control. An object, an array or a checkbox value draws its own heading or label, with the field's description beneath it, as before.
- Labels a widget draws take the field's label as the template's does. An array item whose `items` schema has a `title` is labelled by it instead of by the numbered title (`Tags-1`), and a deprecated field's label carries the `DeprecatedLabel` marker.
- An untitled field has no label, so a required array item with no title no longer renders a label holding only the required marker. The input is still `required`.
- An `additionalProperties` entry's key input is labelled wherever the entry's value is, whoever draws that label, so a checkbox entry's key is now labelled too. Where `ui:label: false` hides that label, the key input is named by it through `aria-label`. An object or array entry's heading shows its `ui:title`, or its schema `title`, where it has one, as before.
- A discriminated union a `LayoutGridField` lays out draws its label whatever its schema's `type`, as one with no `type` already did. One declaring `type: 'object'` beside its `oneOf` drew none and left its selector unnamed. Set `ui:label: false` on the cell to hide the label; the selector is still named by its text.

[Title and label ids move to a span](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/label-and-title-ids-move-to-spans.md) covers the ids these labels carry.

#### Verify

- A `null` field's title renders as a heading, with no `<label>`.
- An array item's widget is labelled with the `items` title, and a deprecated field's widget label shows the deprecated marker.
- Every `additionalProperties` key input has an accessible name, a boolean entry's included.
- A layout grid union's selector has an accessible name, and with `ui:label: false` no label shows above it.

### A row for a forbidden extra key shows an error from the first render

- packages: `@rjsf/core`
- uses: `markup`, `form-props`
- schema: `additional-properties`
- affects: `experience`
- related: [custom-templates-forward-key-not-allowed](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-templates-forward-key-not-allowed.md), [translate-string-table-needs-new-keys](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/translate-string-table-needs-new-keys.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/forbidden-extra-key-row-shows-error.md

An extra key the object's schema forbids used to render a row with no explanation until submit, and now says `The key "%1" is not allowed here` from the first render. Update snapshots, and map the new `TranslatableString.AdditionalPropertyKeyNotAllowed`.

#### Detect

- Your schema forbids some extra keys through `additionalProperties`, `unevaluatedProperties` or `patternProperties` on an object that takes others, such as one matching none of the `patternProperties` beside `additionalProperties: false`, and your data can hold such a key.
- Snapshots or tests of such a row.
- A `translateString` that maps every `TranslatableString` key.

#### Change

Such a row used to render with no input for its value and no word of why, until a submit reported `must NOT have additional properties` on the object ([#4630](https://github.com/rjsf-team/react-jsonschema-form/issues/4630)). It now says `The key "%1" is not allowed here` from the first render on and right after a rename, without waiting for validation, so a snapshot of such a row gains the error. The key input of a forbidden key is now `aria-invalid` and described by the row's errors. A key that only `propertyNames` forbids gets no such message.

Update snapshots. The message is the new `TranslatableString.AdditionalPropertyKeyNotAllowed`; a `translateString` that maps every key needs it, along with the other new keys listed in [A translateString that maps every key needs the new TranslatableString keys](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/translate-string-table-needs-new-keys.md).

#### Verify

- A forbidden key's row shows the message and its key input is `aria-invalid`.
- Your `translateString` returns a translation for `AdditionalPropertyKeyNotAllowed`.

### Title and label ids move to a span, and radio, checkbox, rating and date groups lose their label's for

- packages: `@rjsf/core`, `@rjsf/antd`, `@rjsf/bootstrap3`
- uses: `markup`
- schema: `any`
- affects: `experience`, `appearance`
- related: [field-template-reads-the-presentation-plan](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/field-template-reads-the-presentation-plan.md), [widget-under-built-in-key-takes-its-declaration](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/widget-under-built-in-key-takes-its-declaration.md), [any-of-one-of-field-labelled-once-by-its-template](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/any-of-one-of-field-labelled-once-by-its-template.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/label-and-title-ids-move-to-spans.md

`@rjsf/core` now puts title and label ids on a `<span>` around the text, and names a radio, checkboxes, rating or alt-date group through `aria-labelledby` with no `for` on its label. Point selectors at the `__title` and `__label` ids and update snapshots.

#### Detect

- `legend#root__title` (any `__title` id on a `<legend>`) in your CSS or tests, or a custom `TitleFieldTemplate` that puts its `id` on the `<legend>` or on an element holding more than the title's text.
- `label[for="root_color"]` (any field id) in your CSS or tests, for a field rendered by `RadioWidget`, `CheckboxesWidget`, `AltDateWidget` or `AltDateTimeWidget`, or for an `anyOf`/`oneOf` field.
- `input#root_rating` (any field id) in your CSS or tests, for a field rendered by `RatingWidget`.
- `#root_color__label` used to reach antd's `<label>` element.
- Assertions on `aria-describedby`, `aria-invalid` or `aria-labelledby` in your tests, or snapshots that hold them.

#### Change

`@rjsf/core`'s `TitleFieldTemplate` puts the [`titleId()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#titleid) it is handed on a `<span>` around the title's text instead of on its `<legend>`. An object's option selector is named by that id and would otherwise take the `*` and the optional data control's button into its name. A custom `TitleFieldTemplate` puts its `id` on the title's text alone:

```diff
- legend#root__title { … }
+ legend #root__title { … }
```

```diff
- <legend id={id}>
-   {title}
-   {required && '*'}
- </legend>
+ <legend>
+   <span id={id}>{title}</span>
+   {required && '*'}
+ </legend>
```

`@rjsf/core`'s `FieldTemplate` draws the label of a `RadioWidget` or `CheckboxesWidget` with no `for`, which named the group's wrapper `<div>`, an element a `for` can't label. The group is named by the label's [`fieldLabelId()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#fieldlabelid) through `aria-labelledby`. That id is on a `<span>` around the label's text, as a heading's id is, so a group named by it takes no `*`, and `label:has(#root_color__label)` matches the label itself:

```diff
- label[for="root_color"] { … }
+ #root_color__label { … }
```

- `RatingWidget` renders its stars as a `radiogroup` on the wrapper `<div>`, named the same way, where its label's `for` named its hidden `<input>`. The wrapper carries the field's id in that `<input>`'s place, so a selector aimed at `input#root_rating` aims at `#root_rating`.
- `AltDateWidget`, and so `AltDateTimeWidget`, wraps its list of date parts in a `group` `<div>` carrying the field's id, named the same way, around the `<ul>`, which keeps its list role. Its label's `for` named an id no date part carried, so a selector aimed at `label[for="root_when"]` aims at `#root_when__label`.
- An `anyOf`/`oneOf` field's label has no `for` while the option it shows renders no control at the field's id, such as an object, an array of items or a `null`, renders a group such as `AltDateWidget`'s, or renders options of its own, whose option shown may be an object. The field is then named by the label through `aria-labelledby`, as the option selector is whatever option is shown, so a selector aimed at `label[for="root_pet"]` aims at `#root_pet__label`. While it shows an option rendering a single control, such as a string's input or an array's multi-select or file input, the label keeps the `for`. While it shows no option, as after its selector's empty choice is picked, the label has no `for` whatever its options are, since nothing renders at the field's id.
- Where `AnyOfField` or `OneOfField` is declared `labelledBy: 'aria-labelledby'`, the label has no `for` whatever option shows, and a single control is named by it through `aria-labelledby`. An option given a `ui:field` counts as rendering a single control, so one wrapping an object keeps the `for`; to draw none, register the field under a key and declare `labelledBy: 'aria-labelledby'` for that key.

  ```tsx skip-check
  <Form presentation={{ fields: { OneOfField: { labelledBy: 'aria-labelledby' } } }} />
  ```

- Under `@rjsf/antd`, `#root_color__label` is likewise on a `<span>` around the label's text, which also carries the label's `title`, so `label:has(#root_color__label)` matches the label.

A control's `aria-describedby` names only elements that render, an `AltDateWidget`'s parts included. A control is `aria-invalid` while it has errors, except a radio, whose `radiogroup` is instead. The template's label carries `fieldLabelId()` on its text, and a group of radios or checkboxes is labelled by that label through `aria-labelledby`. Update snapshots and assertions to match.

A widget of your own registered under one of these keys takes the same declaration; see [A widget registered under a built-in key takes that key's presentation declaration](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/widget-under-built-in-key-takes-its-declaration.md).

#### Verify

- `#root__title` matches a `<span>` holding only the title's text, and an object's option selector's accessible name has no `*`.
- `getByRole('radiogroup', { name: 'Color' })` or `getByRole('group', { name: 'Colors' })` finds the group.
- `#root_pet__label` matches an `anyOf`/`oneOf` field's label text in every option.
- Every id in a control's `aria-describedby` exists in the page, and an invalid control has `aria-invalid="true"`.

### An untitled nested layout grid cell is labelled by its property name

- packages: `@rjsf/core`
- uses: `ui-schema`, `markup`
- schema: `any`
- affects: `experience`
- related: [layout-grid-cell-name-prop-is-the-property-name](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/layout-grid-cell-name-prop-is-the-property-name.md), [layout-grid-discriminated-cell-renders-a-field-wrapper](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/layout-grid-discriminated-cell-renders-a-field-wrapper.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/layout-grid-cell-labelled-by-property-name.md

A layout grid cell naming a nested field such as `person.address.city` used to be labelled with that dotted path when untitled; it is now labelled `city`. Give the cell a `ui:title` to keep or tell apart labels.

#### Detect

- In your `ui:layoutGrid`: a cell naming a nested field, such as `person.address.city`, or an array item, such as `person.list.0`, whose schema has no title.
- On the rendered page or in tests: that cell's label reads `city` or `list-0` where it read the dotted path.
- On the rendered page: two untitled cells with the same property name, such as `person.name` and `company.name`, are both labelled `name`.

#### Change

The grid now hands the cell's `SchemaField` the property name, so the cell is labelled as the same field is outside a grid. A cell that names an array item is named as `ArrayField` names it, `list-0`. Ids, `htmlName`, form data and errors come from the full path and don't change.

A grid shows cells side by side without the headings of the objects that hold them, so give a cell a `ui:title` to keep the old label or to tell two cells apart:

```diff
 {
   "ui:field": "LayoutGridField",
   "ui:layoutGrid": { "ui:row": [{ "ui:col": ["person.address.city"] }] },
+  "person": { "address": { "city": { "ui:title": "person.address.city" } } }
 }
```

#### Verify

- Each cell shows the label you mean, and your tests find it by that label.

### A missing property is named only by a ui:title where its field's uiSchema sits

- packages: `@rjsf/validator-ajv8`, `@rjsf/validator-ata`
- uses: `ui-schema`
- schema: `any`
- affects: `experience`, `data`
- related: [errors-named-by-the-label-their-field-shows](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/errors-named-by-the-label-their-field-shows.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/missing-property-ignores-ui-schema-title-without-ui-prefix.md

ajv8 and ata named a missing property by a uiSchema `title` written without `ui:`, and ajv8 by a `ui:title` under `uiSchema.definitions`; neither names it now. Write a `ui:title` where the field's uiSchema sits.

#### Detect

- Your uiSchema gives a property a `title` without the `ui:` prefix, such as `{ name: { title: 'Name' } }`, under `@rjsf/validator-ajv8` or `@rjsf/validator-ata`.
- Your uiSchema gives a property a `ui:title` under `uiSchema.definitions`, under `@rjsf/validator-ajv8`.
- A `required` or dependency message names such a property by its schema `title` or its key, where it used to name it by that uiSchema title.

#### Change

The form labels a field with neither of those, so the validators no longer name a missing property by them, as [An error is named by the label its field shows](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/errors-named-by-the-label-their-field-shows.md) describes. Write a `ui:title` where the field's uiSchema sits:

```diff
-const uiSchema = { name: { title: 'Name' }, definitions: { address: { city: { 'ui:title': 'City' } } } };
+const uiSchema = { name: { 'ui:title': 'Name' }, billing: { city: { 'ui:title': 'City' } } };
```

#### Verify

- A missing property's message names it by the `ui:title` the form labels its field with.
- The form shows that `ui:title` as the field's label too, which it didn't for a bare `title`.

### A key below a declared property keeps its own title under a branch's pattern

- packages: `@rjsf/core`
- uses: `form`
- schema: `additional-properties`, `defaults`
- affects: `experience`
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/nested-key-keeps-its-own-title-under-a-branch-pattern.md

A key below a property the object declares took the `title` a `then` or `dependencies` pattern or `additionalProperties` gives it, and now takes the property's own. Move the title you want onto the property's declaration.

#### Detect

- An object property declared in the object's own `properties`, with `properties` of its own.
- A `then`, `else`, `dependencies` or `dependentSchemas` schema of the object whose `patternProperties` entry matches the property's name, or whose `additionalProperties` reads the property, and which declares a key below it too.
- Both declarations of that key give it a `title`.

#### Change

The form now reads the key below the property by the property's own declaration first, as it already did for a pattern the object declares itself. The key's label is its own `title`. Its value still starts from its own `default`, as before.

```ts
import type { RJSFSchema } from '@rjsf/utils';

const schema: RJSFSchema = {
  type: 'object',
  properties: {
    a: { type: 'string' },
    k: { type: 'object', properties: { q: { type: 'string', title: 'Own q', default: 'od' } } },
  },
  if: { properties: { a: { const: 'x' } }, required: ['a'] },
  then: {
    patternProperties: {
      '^k': { type: 'object', properties: { q: { type: 'string', title: 'Pattern q', default: 'pd' } } },
    },
  },
};
// formData { a: 'x' }
// Before: the k.q field is labelled "Pattern q" and starts as 'od'
// After: the k.q field is labelled "Own q" and starts as 'od'
```

To keep the branch's label, give the key that `title` in the property's own declaration.

#### Verify

- The labels of the fields below the property are the ones you expect, with the data the branch applies to.

### Numeric inputs carry a title shown as a tooltip and used as a fallback name

- packages: `@rjsf/core`, `@rjsf/bootstrap3`, `@rjsf/chakra-ui`, `@rjsf/daisyui`, `@rjsf/fluentui-rc`, `@rjsf/mui`, `@rjsf/react-bootstrap`, `@rjsf/shadcn`
- uses: `markup`, `ui-schema`, `custom-templates`
- schema: `numbers`
- affects: `experience`, `code`
- related: [number-fields-render-text-input](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/number-fields-render-text-input.md), [custom-base-input-template-forwards-input-mode-and-pattern](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-base-input-template-forwards-input-mode-and-pattern.md), [translate-string-table-needs-new-keys](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/translate-string-table-needs-new-keys.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/number-input-title-tooltip-and-name.md

A `number`/`integer` input now has a `title` ("Enter a number" or "Enter a whole number") that the browser shows as a tooltip and uses to name an unlabelled field. Translate the strings, label such fields, and render the title in your own `BaseInputTemplate`.

#### Detect

- In your DOM snapshots: a new `title` attribute on numeric inputs.
- On the rendered page: hovering a `number`/`integer` field shows "Enter a number" or "Enter a whole number".
- In a screen reader or accessibility test: a numeric field with no label (`ui:options: { label: false }`, or a layout that hides it) is announced by that text where it was unnamed.
- In your code: a `BaseInputTemplate` of your own that renders a plain `<input>` without that `title`.

#### Change

The browser reports a failed `pattern` as a bare "Please match the requested format", so RJSF sets a `title` on the numeric input for the browser to append to that message. It is set whenever the `pattern` is, so the browser also shows it as a tooltip. Because `title` is the last fallback in accessible-name computation, an unlabelled numeric field is announced by it, with the same name for every such field on the page.

The strings go through `translateString` as `TranslatableString.NumberInputTitle` and `TranslatableString.IntegerInputTitle`; [the new TranslatableString keys](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/translate-string-table-needs-new-keys.md) lists them with the others to handle.

Give an unlabelled field a `ui:title` or an `aria-label` if the tooltip or the shared name matters, or your own `pattern` or `title`. Your own `pattern` replaces the derived one and takes the derived `title` with it, since that title describes a rule no longer in force. Pass it as the `pattern` prop of `BaseInputTemplate` from a widget in any theme, through `extraProps` in `shadcn` and `react-bootstrap`, or through `slotProps.htmlInput` in `mui`. Your own `title` reaches the input as a widget prop in `core` and `daisyui`, through `extraProps` in `shadcn` and `react-bootstrap`, or through `slotProps.htmlInput` in `mui`. The other themes render a fixed set of props, so it doesn't reach the input there.

A `BaseInputTemplate` of your own that renders a plain `<input>` takes the `title` from [`getBaseInputProps()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#getbaseinputprops), which returns it beside the input props. Put it before them:

```diff
-const inputProps = getInputProps(schema, type, options);
-<input id={id} {...inputProps} />
+const { title, ...inputProps } = getBaseInputProps(props);
+<input id={id} title={title} {...inputProps} />
```

#### Verify

- A numeric field shows the translated title as its tooltip, and the browser appends it to its pattern message.
- An unlabelled field is announced by the `ui:title` or `aria-label` you set.
- Updated snapshots show the new `title` attribute.

### A numeric field pattern can block a submit before RJSF validates it

- packages: `@rjsf/core`, `@rjsf/bootstrap3`, `@rjsf/chakra-ui`, `@rjsf/daisyui`, `@rjsf/fluentui-rc`, `@rjsf/mui`, `@rjsf/react-bootstrap`, `@rjsf/shadcn`
- uses: `form`
- schema: `numbers`
- affects: `experience`, `data`
- related: [number-fields-render-text-input](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/number-fields-render-text-input.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/number-pattern-blocks-submit-of-non-numeric-data.md

A non-numeric value in a `number`/`integer` field, such as legacy data like `"yo"`, now fails the input `pattern`, so the browser blocks the submit and `onSubmit`/`onError` never fire. Set `noHtml5Validate` to leave validation to RJSF.

#### Detect

- In your data: legacy or server values that aren't numbers loaded into a `number`/`integer` field.
- On the rendered page: submitting shows the browser's own "Please match the requested format" message on the field, and neither `onSubmit` nor `onError` runs.

#### Change

The numeric field is now a text input with a `pattern` (see [Number and integer fields render a text input](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/number-fields-render-text-input.md)), so native constraint validation blocks a submit whose value doesn't match, and the browser shows its message instead of an RJSF error. To make RJSF's validation the only validator, set `noHtml5Validate`:

```diff
-<Form schema={schema} validator={validator} />
+<Form schema={schema} validator={validator} noHtml5Validate />
```

#### Verify

- Submitting the bad value calls `onError` and shows RJSF's type error on the field.

### An anyOf or oneOf field keeps the option the user selected

- packages: `@rjsf/core`
- uses: `form`
- schema: `any-of-one-of`
- affects: `experience`, `data`
- related: [custom-anyof-oneof-field-uses-option-selection](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-anyof-oneof-field-uses-option-selection.md), [ui-required-and-omit-extra-data-read-option-on-screen](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ui-required-and-omit-extra-data-read-option-on-screen.md), [sanitize-keeps-or-drops-values-by-field-tree](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/sanitize-keeps-or-drops-values-by-field-tree.md), [get-closest-matching-option-always-returns-an-option](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/get-closest-matching-option-always-returns-an-option.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/selected-option-stays-while-you-type.md

The option an `anyOf`/`oneOf` field shows used to follow the data as the user typed, and now stays on the user's selection, kept by the form per field path. Update tests that expect the selector to jump to the option the data matches.

#### Detect

- Your schema has `anyOf` or `oneOf`, and your tests select an option, type into it and then assert which option or which inputs show.
- Tests that unmount and remount a field, reorder array items or rename extra keys and then check the option shown.
- On the rendered page: a selector that used to switch back to another option while the user typed now stays put.

#### Change

The option a field shows and which collapsed `$ref` cycles are expanded are now kept by the form, by field path, instead of by the `AnyOfField`/`OneOfField` and `CyclicSchemaField` components. They survive the field unmounting and mounting again, and follow array items and extra keys that the form moves, renames or removes.

With no selection, a field shows the option `getClosestMatchingOption()` picks for its data, as before. A selection, the user's or that pick once an edit is made inside the option, holds for the data the form last rendered under it and for whatever the form's own edits inside the option leave at the field. A switch or an edit that `transformChange` refuses keeps it too.

The field goes back to the option `getClosestMatchingOption()` picks, with the selection winning a tie, for other data:

- data from `setFieldValue()`, the data passed to `reset(saved)`, or a `transformChange` that rewrites a switch to data the chosen option doesn't fit;
- an edit to a property the object declares beside its options that the options can disagree about: one an option names under `properties` (such as a `const` that tells the options apart) or `required`, or any property where an option carries a keyword that reads the whole object, such as `minProperties`, `not` or `additionalProperties`.

An edit to the `discriminator` property the object itself declares is the exception. It keeps the option shown where the value it leaves, such as one the user cleared or is partway through typing, names no other option, or where the option shown pins that value too, and it switches where only other options name the value. An option the user picked, or the one shown when an edit began, stays for the value it was picked or shown for wherever it accepts that value, even one only other options name, so an edit elsewhere in the option doesn't switch it. That lasts until the discriminator itself is edited: a value retyped there names its option again, even the one the pick was made for.

An edit to a property every option is silent about, where each carries only `type`, annotations such as `title`, and `properties` and `required` that leave the property out, keeps the option shown. The pick doesn't replace the selection, and the selection is kept by field path, so it outlives the data it was made for, until a `reset()`: see [reset() shows the anyOf or oneOf option a mount on the seed shows](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/reset-shows-the-option-a-mount-on-the-seed-shows.md).

A field whose data holds a value for its schema's `discriminator.propertyName` shows the option that value names, as before: the discriminator is the selector, so an edit to it is a switch. Where several options pin the same value, as the options a merge of lists builds from one option do, the selection among them holds while its option pins the data's value, and with no selection the rest of the data picks between them. A value no option pins, such as one the user cleared or is partway through typing, keeps the option the selection holds, unless that option doesn't match the data and another does, as `getFirstMatchingOption()` matches them: by their declarations of the property, such as a `pattern`, a `not` or a `false`, or, where an option declares none, by the data as a whole, such as under `additionalProperties: false`.

Where an option declaring none of the property has a field of its own invalid mid-edit, so that it rejects the data with or without the value, it is asked about the value alone, as matching scores it, without its `required`s and `dependencies` names, so a half-filled field doesn't switch away from it. One with nothing of its own filled in but what the form starts it with, such as on a new form with a list's `minItems` rows or a `default`, or an empty value, such as a `null` or a list row typed into and cleared, switches as before. Once a field it declares is filled in, one still holding a start or an empty value it rejects, such as an untouched `minItems` row or a cleared one, counts as invalid beside it. One rejecting the value only beside another of its fields, as a `dependencies` entry or `maxProperties` can, switches once that field, and any start it rejects beside a filled field, turns valid ([#5999](https://github.com/rjsf-team/react-jsonschema-form/issues/5999)).

No code has to change. Update tests to the new behaviour; "before" is what 6.11.0 gives:

- With `o: { anyOf: [{ title: 'A', type: 'object', properties: { a: { type: 'string', default: 'd' } } }, { title: 'B', type: 'object', properties: { a: { type: 'string' }, b: { type: 'string' } } }] }`, select `B`, clear `root_o_a` and type `d`. Before: the selector went back to `A`, whose `default` the data now matched, and `root_o_b` disappeared. After: it stays on `B`, with `root_o_b`.
- With `{ type: 'object', properties: { name: { type: 'string' } }, oneOf: [{ title: 'A', properties: { a: { type: 'string' } } }, { title: 'B', properties: { a: { type: 'string', maxLength: 2 }, b: { type: 'string' } }, required: ['b'] }] }`, select `B`, type `z` into `root_b`, `abc` into `root_a` and then `n` into `root_name`. Before: the selector went to `A` at `abc`, which `B` rejects, and `root_b` disappeared; with `omitExtraData` and `liveOmit`, `b: 'z'` was dropped there. After: it stays on `B` through both edits, with `{ a: 'abc', b: 'z', name: 'n' }`.
- With `{ type: 'object', properties: { a: { type: 'string' }, b: { type: 'string' } }, oneOf: [{ title: 'A', required: ['a'] }, { title: 'B', required: ['b'] }] }` and `{}`, type `x` into `root_b`: the selector goes to `B`, before and after, since `B`'s `required` names `b`. So does `anyOf: [{ title: 'Few', maxProperties: 1 }, { title: 'Many', minProperties: 2 }]` with `{ a: 'x' }` when `y` is typed into `root_b`: `Many`, before and after.
- A condition that swaps the option list a field offers starts the choice over. With `kind: { enum: ['a', 'b'], default: 'a' }`, `if: { properties: { kind: { const: 'a' } } }`, `then: { properties: { x: { anyOf: [A1, A2] } } }` and `else: { properties: { x: { anyOf: [B1, B2] } } }`, select `A2`, then `b` for `kind`. Before: `B2`, the index carried over. After: `B1`, the option the data matches; selecting `a` again shows `A2` before and after.
- A field that mounts again shows the option selected before. With the `o` above, select `B`, then render the form with `o: { 'ui:field': Nothing, 'ui:fieldReplacesAnyOrOneOf': true }` and again without it. Before: `A`. After: `B`.
- Data that `setFieldValue()` sets and every option fits shows the selection, where it used to show the option an earlier call matched. With the root `oneOf: [{ title: 'A', type: 'object', properties: { a: { type: 'string' } } }, { title: 'B', type: 'object', properties: { b: { type: 'string' } } }]`, select `B` and type `y` into `root_b`. `setFieldValue('', { a: 'x' })` then shows `A` before and after, and `setFieldValue('', {})` showed `A` and now shows `B`.
- A selection outlives the array item it was made for. With `{ type: 'array', items: ...that oneOf }` and `[{}, {}]`, select `B` on the second item, then call `setFieldValue('', [{}])` and later `setFieldValue('', [{}, {}])`. Before: the new second item shows `A`. After: `B`, the selection made at that index, which the new item's data fits. An item the form removes or moves takes its selection with it.
- A field opens on the pick of `getClosestMatchingOption()`, which now returns an option the data matches whenever one does (see [getClosestMatchingOption returns a valid option index whenever there are options](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/get-closest-matching-option-always-returns-an-option.md)). So a field whose first option is `{ type: 'null', title: 'None' }` and whose data several other options match opens on one of those. With five definitions `A` to `E`, each `{ type: 'object', properties: { child: { oneOf: [{ type: 'null', title: 'None' }, ...a $ref to each of the four others] } } }`, the root `oneOf: [{ type: 'null', title: 'None' }, ...a $ref to each definition]` and the `formData` `{ child: { child: { child: null } } }`, the form used to open on `None` and render only the root selector. It now opens on `A` and renders a selector at each of the four levels.

The selection is also what sanitizing, `ui:required` and `omitExtraData` read; see [Form keeps or drops a value by comparing the field trees before and after a change](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/sanitize-keeps-or-drops-values-by-field-tree.md) and [ui:required and omitExtraData follow the anyOf or oneOf option on screen](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ui-required-and-omit-extra-data-read-option-on-screen.md). A custom `AnyOfField` or `OneOfField` has to keep it through `useOptionSelection()`; see [A custom AnyOfField or OneOfField reads the selection through useOptionSelection](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-anyof-oneof-field-uses-option-selection.md).

#### Verify

- Your tests that switch options and type into them pass against the option the user selected.
- A form whose data matches a non-null option opens on that option.

### A submit button is aria-disabled and cancels clicks while onSubmit is pending

- packages: `@rjsf/core`
- uses: `custom-templates`, `markup`
- schema: `any`
- affects: `experience`, `appearance`, `code`
- related: [async-on-submit-ignores-submits-until-settled](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/async-on-submit-ignores-submits-until-settled.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/submit-button-aria-disabled-while-pending.md

While a promise from `onSubmit` is pending, the submit button gets `pending`, `aria-disabled` and an `onClick` that cancels the click. Style `[aria-disabled='true']` or read the `pending` prop in a custom `SubmitButton` to show it.

#### Detect

- Your `onSubmit` returns a promise, and your tests or CSS select the submit button's attributes.
- Your custom `SubmitButton` spreads the props of `ui:submitButtonOptions`.
- Your `ui:submitButtonOptions` props set an `onClick`.

#### Change

While the promise `onSubmit` returned is pending, the submit button gets `pending` and `aria-disabled` (see [Submitting](https://rjsf-team.github.io/react-jsonschema-form/docs/usage/submitting)). A custom `SubmitButton` that spreads the props of `ui:submitButtonOptions` gets `aria-disabled`, and an `onClick` that cancels the click. An `onClick` those props set still runs first, with the click event, and the submit is ignored.

Style `[aria-disabled='true']`, or read the new `pending` prop, to show it:

```diff
+button[type='submit'][aria-disabled='true'] {
+  opacity: 0.6;
+}
```

#### Verify

- Tests that snapshot or query the submit button during a pending submit expect `aria-disabled="true"`.
- A click while pending runs your `onClick` and doesn't submit again.

### A translateString that maps every key needs the new TranslatableString keys

- packages: `@rjsf/core`, `@rjsf/utils`, `@rjsf/daisyui`, `@rjsf/mui`, `@rjsf/shadcn`
- uses: `form-props`
- schema: `any`
- affects: `experience`, `code`
- codemod: `form-props`
- related: [alt-date-parts-named-by-field-label](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/alt-date-parts-named-by-field-label.md), [daisyui-date-picker-trigger-and-popup-markup-changed](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/daisyui-date-picker-trigger-and-popup-markup-changed.md), [shadcn-select-names-its-combobox-and-fills-placeholders](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/shadcn-select-names-its-combobox-and-fills-placeholders.md), [translatable-string-is-a-const-object](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/translatable-string-is-a-const-object.md), [number-input-title-tooltip-and-name](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/number-input-title-tooltip-and-name.md), [forbidden-extra-key-row-shows-error](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/forbidden-extra-key-row-shows-error.md), [custom-select-widget-applies-aria-props](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-select-widget-applies-aria-props.md), [required-array-widget-needs-min-items](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/required-array-widget-needs-min-items.md), [markdown-needs-markdown-template](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/markdown-needs-markdown-template.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/translate-string-table-needs-new-keys.md

v7 adds 20 `TranslatableString` keys for date parts, pickers, selects, groups, array items, numeric inputs and forbidden keys. A custom `translateString` that maps every key must add them, or fall back to `englishStringTranslator()`.

#### Detect

- In your code, a `translateString` passed to `Form` that looks each key up in a table or `switch` of your own, with no fallback to `englishStringTranslator()` for keys it doesn't know.
- On the rendered page, an empty or `undefined` date part name, picker button, placeholder, group name or tooltip in a translated form.
- If your table is typed `Record<TranslatableString, string>`, the type checker reports the keys it is missing.

#### Change

These keys are new in v7. Each English default is what `englishStringTranslator()` returns, with `%1` and `%2` replaced by the parameters.

| Key                                                                            | English default                                      | Used for                                                                                                                                                                                                   |
| ------------------------------------------------------------------------------ | ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `YearLabel`, `MonthLabel`, `DayLabel`                                          | `year`, `month`, `day`                               | `AltDateWidget` part names and placeholders; see [AltDateWidget date parts are named by the field's label and the part](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/alt-date-parts-named-by-field-label.md)                                          |
| `HourLabel`, `MinuteLabel`, `SecondLabel`                                      | `hour`, `minute`, `second`                           | `AltDateTimeWidget` part names and placeholders                                                                                                                                                            |
| `DateElementAriaLabel`                                                         | `%1, %2`                                             | how a date part's name combines the field's label and the part                                                                                                                                             |
| `SelectPlaceholder`                                                            | `Select ...`                                         | the name and placeholder of a select no label names; see [shadcn's SelectWidget names its combobox and fills an empty placeholder](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/shadcn-select-names-its-combobox-and-fills-placeholders.md)           |
| `RadioGroupName`                                                               | `Choose an option`                                   | the name of a radio group no label names; see [A SelectWidget or RadioWidget of your own applies the names rjsf hands it](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/custom-select-widget-applies-aria-props.md)                                    |
| `RequiredGroupCue`                                                             | `required`                                           | the end of a required checkbox group's accessible name; see [A required checkbox group, multiple select, file input or array widget needs minItems](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/required-array-widget-needs-min-items.md)            |
| `DoneLabel`, `TimeLabel`                                                       | `Done`, `Time`                                       | `@rjsf/daisyui`'s date picker Done button and time input label; see [daisyUI's date pickers open from a combobox button into one popup element](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/daisyui-date-picker-trigger-and-popup-markup-changed.md) |
| `NumberInputTitle`, `IntegerInputTitle`                                        | `Enter a number`, `Enter a whole number`             | the title of a numeric input; see [Numeric inputs carry a title shown as a tooltip and used as a fallback name](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/number-input-title-tooltip-and-name.md)                                                  |
| `AdditionalPropertyKeyNotAllowed`                                              | `The key "%1" is not allowed here`                   | the error on a row for a forbidden extra key; see [A row for a forbidden extra key shows an error from the first render](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/forbidden-extra-key-row-shows-error.md)                                         |
| `CopyItemButton`, `MoveUpItemButton`, `MoveDownItemButton`, `RemoveItemButton` | `Copy %1`, `Move %1 up`, `Move %1 down`, `Remove %1` | the buttons of an array item named through `ui:options.itemLabel`; `RemoveItemButton` also names the remove button of a selected item in `@rjsf/shadcn`'s multiple select                                  |
| `ItemNameWithNumber`                                                           | `%1 (%2)`                                            | an array item named through `ui:options.itemLabel` that shares its name with another, and each thumb of a `@rjsf/mui` range of several values                                                              |

Add each to your table, or fall back to the English translator for keys you don't translate:

```diff
+import { englishStringTranslator } from '@rjsf/utils';
+
 function translateString(key: TranslatableString, params?: string[]) {
-  return myTranslator(key, params);
+  return key in myTable ? myTranslator(key, params) : englishStringTranslator(key, params);
 }
```

A `TranslatableString` key is its English text, so a table keyed by `TranslatableString.X` follows a changed default on its own, and one keyed by literal strings does not. The English `UnsupportedField*` and `FilesInfo` strings no longer use markdown syntax; see [Markdown is an opt-in template](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/markdown-needs-markdown-template.md). `InvalidObjectField` is removed, since an incomplete `ui:order` now renders the object instead of an error; see [TranslatableString.InvalidObjectField is removed](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/translatable-string-invalid-object-field-removed.md). `TranslatableString` is also an `as const` object now; see [TranslatableString is an as const object instead of an enum](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/translatable-string-is-a-const-object.md).

#### Verify

In a form rendered with your `translateString`, date parts, daisyUI's pickers, untitled selects and radio groups, required checkbox groups, numeric input tooltips, forbidden extra keys and array item buttons all show translated text.

### ui:enumOrder now orders boolean options and constant anyOf or oneOf options

- packages: `@rjsf/core`
- uses: `ui-schema`
- schema: `enums`, `any-of-one-of`
- affects: `experience`, `data`
- related: [boolean-enum-values-labelled-yes-no](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/boolean-enum-values-labelled-yes-no.md)
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/ui-enum-order-orders-booleans-and-constant-options.md

`ui:enumOrder` used to be ignored on a boolean without `ui:enumNames` and on a constant `anyOf`/`oneOf`; it now orders them and drops values it doesn't list. List every value or add `'*'`, or remove the order.

#### Detect

- In your `uiSchema`: `ui:enumOrder` on a `type: 'boolean'` field, a two-value boolean `enum`, or beside an `anyOf`/`oneOf` made entirely of constants.
- On the rendered page: options missing from that field, or a field with no options at all.

#### Change

`ui:enumOrder` now orders the options of an `anyOf` or `oneOf` made entirely of constants, as it orders `enum` values, where 6.x ignored it there ([#4298](https://github.com/rjsf-team/react-jsonschema-form/issues/4298)). It also orders a boolean's Yes/No options, those of a two-value `enum` and the implicit `true` and `false` of a plain `{ "type": "boolean" }`, where it used to ignore them unless `ui:enumNames` was set.

As for any `enum`, the order drops a value it doesn't list unless it has `'*'`. A `"ui:enumOrder": ["b"]` beside a constant `oneOf` of `a`, `b` and `c` now leaves only `b`. On a boolean, `"ui:enumOrder": [true]` leaves only Yes, and an empty `"ui:enumOrder": []` leaves no options.

Options keep their schema order when any of them is read through a discriminator or `ui:optionsSchemaSelector`.

List every value, add `'*'` to an order meant only to put one first, or remove an order that was never meant to apply:

```diff
 const uiSchema = {
-  agree: { 'ui:enumOrder': [true] },
+  agree: { 'ui:enumOrder': [true, '*'] },
 };
```

#### Verify

- Each field shows all its options in the order you meant.

### Each RJSF warning is logged only the first time it appears on the page

- packages: `@rjsf/core`, `@rjsf/utils`, `@rjsf/validator-ajv8`, `@rjsf/validator-ata`, `@rjsf/validator-cfworker`
- uses: `tooling`
- schema: `any`
- affects: `experience`
- source: https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/warnings-are-logged-once.md

RJSF's warnings now go through `logOnce()` and log only the first time on the page, until it reloads. If your tests assert on a warning, call `resetLogOnce()` before each test in your setup file.

#### Detect

- Your tests assert that RJSF logs a warning, through a `console.warn` spy or mock.
- You count on a warning repeating on every render.

#### Change

The warnings `@rjsf/utils`, `@rjsf/core` and the validators raise while rendering now go through [`logOnce()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#logonce), which logs each one only the first time it is seen on the page, so a warning is no longer repeated on every re-render ([#3051](https://github.com/rjsf-team/react-jsonschema-form/issues/3051)).

What has been logged is remembered until the page reloads. If your tests assert on an RJSF warning, call [`resetLogOnce()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#resetlogonce) before each test in your Vitest or Jest setup file:

```diff
+import { resetLogOnce } from '@rjsf/utils';
+
+beforeEach(resetLogOnce);
```

Under Vitest's default `globals: false`, also import `beforeEach` from `vitest`.

To find every problem a migration leaves rather than wait on the console, set `throwOn: ['migration']` with [`setWarningOptions()`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/utility-functions#setwarningoptions) in development or in your test setup. Each warning with a `migration` ID then throws an `RJSFWarningError` whose `id` is named in the upgrade guide entry that explains it. Only the warnings these entries name have an ID, so keep an eye on the console for the rest.

Fix the problems one ID at a time, by listing that ID in `throwOn` alone, or list one in `except` to acknowledge it and keep it logging. A throw while rendering tears the form down unless an error boundary catches it. One raised by an edit, such as adding an array item, throws out of that event handler and leaves the edit undone.

```ts
import { setWarningOptions } from '@rjsf/utils';

setWarningOptions({ throwOn: ['migration'], except: ['antd-span-twelfths'] });
```

#### Verify

- Each test that expects an RJSF warning sees it logged, whatever order the tests run in.

#### If you can't preserve it

A warning no longer repeats on each re-render within one page. Code that counted repeated warnings can only see the first one.
