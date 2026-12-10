# @rjsf/codemod

Codemods for upgrading an app to react-jsonschema-form v7. The plan and its progress are in
[#6067](https://github.com/rjsf-team/react-jsonschema-form/issues/6067).

This package is not published yet: it is `private` until its transforms cover enough of the
[v7 upgrade guide](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7.x%20upgrade%20guide) to be worth running.

```sh
rjsf-codemod v7 src/                  # run every transform
rjsf-codemod v7 src/ --only form-props   # a finding another transform owns is left to it
rjsf-codemod v7 src/ --dry            # report only, change nothing
rjsf-codemod v7 src/ --form AppForm   # also treat <AppForm> as a Form
rjsf-codemod v7 src/ --theme mui      # the theme that renders the files
rjsf-codemod v7 src/ --strict         # exit 1 when a file couldn't be read, parsed or written
```

Every fix and flag goes into `rjsf-v7-report.json` in the directory it is run from, with its line in the file as it
was before the run. A `flagged` or `possible` entry whose code sets off a v7 run-time warning names that warning's ID, and the report's
`runtimeCheck` gives the `setWarningOptions()` line that makes those warnings throw, which the command prints too; add
it to a test setup file or a development entry point yourself. A directory's `node_modules`,
dot-directories and symlinked directories are skipped; pass a symlink's target to include it.

## Comparing what v6 and v7 compute for a schema

```sh
rjsf-codemod v7-diff cases.json
```

`cases.json` is an array of `{ "name", "schema", "formData"?, "v6Options"?, "v7Options"? }`: a root schema, the form
data to compute on (the starting data alone where it is left out), v6's `experimental_defaultFormStateBehavior` and
what v7's `SchemaContext` is given beside the validator. Each place the starting data, the resolved schema or the
validation errors differ, and each sample a version throws on, goes into `rjsf-v7-diff.json`.

## The upgrade skill

`skills/rjsf-v7-upgrade/` is an agent skill for what the codemod leaves: it runs the codemod, works through its report,
filters the upgrade guide to the app, and fixes the rest from type errors, run-time migration warnings and the guide's
entries. `SKILL.md` is the main file, and `references/` holds the loops it runs; `schema-audit.md` runs `v7-diff`. It reads the entries from the
published guide and copies none of them.

## How it is built

- `src/run.ts` walks the paths, runs the transforms over each file and builds the report. `src/cli.ts` is the command.
- `src/v7Diff.ts` is `v7-diff`. It installs v6.11.1, the last v6, and this package's v7 of `@rjsf/utils` and
  `@rjsf/validator-ajv8` in temporary directories of their own, since they want different React peers, and runs
  `src/v7DiffRunner.ts` in each. `test/v7Diff.test.ts` runs the comparison on the workspace's v7, and
  `RJSF_V7_DIFF_NPM=1 pnpm test` runs it end to end against npm.
- `src/v7/` holds the transforms. Each source transform is a `Transform` listed in `TRANSFORMS` in `src/v7/index.ts`,
  and `package-json`, which reads project files and not source, is listed beside them in `TRANSFORM_NAMES`. A source
  transform finds
  nodes with [jscodeshift](https://github.com/facebook/jscodeshift) and changes the source text at their offsets
  through `edits`, so everything it doesn't change keeps its formatting and comments. The file is parsed again after
  each transform, and one whose edits don't parse is reported and left as it was.
- A source transform only rewrites what it can trace to an `@rjsf/*` import in the same file, or to a component named with
  `--form`. What it recognises and can't rewrite safely it reports as `flagged`, and leaves alone. It reports as `possible`, and leaves alone, code that may be what the entry describes where this file can't tell: it matched a name only, it can't read a value, or the schema or another file decides. Its own output is left alone too, so a second run changes
  nothing.
- A uiSchema is told by its `ui:` keys, in a file that imports from `@rjsf`, so a uiSchema in a file that imports
  nothing from `@rjsf`, such as an untyped `uiSchema.js`, is left alone. A uiSchema check that depends on the field's
  schema reports `possible`, since schemas aren't read, as does one whose guide fix usually sits in another file, such
  as the Form's `templates`. One that depends on the theme runs only under it, or as `possible` where the theme isn't
  known.
- `imports` runs first, so the other transforms find what a v6 `lib/` or `dist/` path imported at the package root. It
  rewrites those paths by `src/v7/v6Layout.ts`: the name each v6.11.1 `lib/` file exported as `default`, and what v7
  exports from each entry point and theme dictionary. `pnpm run build-layout` writes it from that git tag and v7's
  source, and `test/layout.test.ts` fails once v7 stops exporting a name it lists. A path from an earlier 6.x release
  that 6.11.1 no longer had is flagged, not rewritten. A name `renames` rewrites, such as `IF_KEY` from
  `@rjsf/utils/lib/constants`, is imported from the package root for `renames` to read.
- `renames` runs next, so the transforms after it read v7's names. It rewrites what v7 renamed, moved or removed
  without changing what it does, and flags a removed export that has no one-for-one replacement.
- `package-json` reads the `package.json`, `.nvmrc`, `.node-version` and HTML files under the paths, and those beside
  the nearest `package.json` above each path and beside the workspace root above that, searching no higher than the
  directory it runs from or the git root, so a run on `src/` reads the app's own and the root's overrides. In a workspace, run it from
  the root, since a run from inside a package can't see the root's overrides. It isn't scoped by imports, and edits
  `package.json` in place without parsing it again. It raises each `@rjsf/*` range that allows no v7 to `^` and this
  package's own version, in the dependencies and in top-level `overrides`, `resolutions` and `pnpm.overrides` pins,
  and reports each raise as `fixed`. It leaves the packages v6 removed, which have no v7. It reports a pin it can't
  raise, nested or behind a glob or selector, a `catalog:` spec, whose range is in `pnpm-workspace.yaml`, a pin in
  that file's `overrides`, an `npm:` alias, a Yarn `patch:` and a pnpm or Bun `patchedDependencies` key naming a v6 version and a pnpm override under a v6 `@rjsf` parent as `possible`. It flags the React, `@types/react`, antd, MUI and
  Mantine ranges and the Node versions below what v7 needs, without raising them, since each is an upgrade of its own;
  the `@rjsf` peers v7 added or dropped; the `dist/` paths v7 doesn't publish; and a v6 UMD script.
- `flag` runs last and rewrites nothing. It reports the entries no transform can rewrite, so it sees the other
  transforms' output and still recognises v6 code under `--only flag`. Where one read matches two entries, it reports
  the narrower one.
- `src/v7/warnings.ts` maps each guide entry with a `warning:` key to the run-time warning IDs it names. A report call
  marks with `warns` the constructs that warning watches, and only those entries get the ID. `pnpm run build-warnings`
  writes the table from the entries, and `test/guide.test.ts` fails until it is run again after a `warning:` key
  changes.

## Tests come from the upgrade guide

A transform names the guide entries it covers in `guideFixtures`. `test/guide.test.ts` takes each of those entries'
` ```diff codemod ` blocks and checks that the transform turns the `-` side into the `+` side and leaves the `+` side
unchanged. The guide's blocks mostly leave out imports, so the test adds the ones in its `IMPLIED_IMPORTS` table. It
runs each block under the theme the entry's `packages` name, for the rewrites that depend on it.
