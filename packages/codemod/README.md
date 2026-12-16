# @rjsf/codemod

Upgrades an app from react-jsonschema-form v6 to v7, so less of the upgrade is done by hand.

The [v7 upgrade guide](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7.x%20upgrade%20guide)
lists every breaking change. This package's command reads your code and makes the changes the guide describes wherever
it can do so safely: imports, props, function signatures, uiSchema keys, `@rjsf/*` versions in `package.json` and, if you
ask, CSS class names. Where it finds v6 code it can't change safely, it leaves the code alone and lists it in a report,
with the guide entry that says what to do. An [agent skill](#the-upgrade-skill) then works through the rest with you.

## Running it

Run it on a Node version v7 supports, `^22.18.0 || ^24.11.0 || >=26.0.0`, whatever the app itself runs on: the command
stops on any other. It edits files in place, so commit or stash your changes first:

```sh
npx @rjsf/codemod@next v7 src/
```

Then review the diff and work through the report. These options change what a run does:

```sh
npx @rjsf/codemod@next v7 src/ --only form-props # a finding another transform owns is left to it
npx @rjsf/codemod@next v7 src/ --dry             # report only, change nothing
npx @rjsf/codemod@next v7 src/ --form AppForm    # also treat <AppForm> as a Form
npx @rjsf/codemod@next v7 src/ --theme mui       # the theme that renders the files
npx @rjsf/codemod@next v7 src/ --strict          # exit 1 when a file couldn't be read, parsed or written
npx @rjsf/codemod@next v7 src/ --css src/styles  # also rename core's marker classes in these stylesheets
npx @rjsf/codemod@next v7 src/ --report up.json  # add to the report an earlier run left in this file
```

A directory's `node_modules`, dot-directories and symlinked directories are skipped; pass a symlink's target to include
it.

## The report

Every change and finding goes into `rjsf-v7-report.json` in the directory the command runs from, with its line in the
file as it was before the run, the guide entry it belongs to and one of three statuses:

- `fixed`: the codemod made the change.
- `flagged`: it found v6 code it can't change safely, and left it for you.
- `possible`: the code may be what the entry describes, but the file alone can't tell, so it left it for you to check.

A `flagged` or `possible` entry names the ID of a v7 run-time warning where the codemod can tell the code sets it off; a
missing ID doesn't mean no warning fires. When a run leaves any such entry, the report's `runtimeCheck` gives the
`setWarningOptions()` line that makes v7's migration warnings throw, which the command prints too; add it to a test setup
file or a development entry point yourself.

## Running it more than once

Each run overwrites `rjsf-v7-report.json`. To run more than once, as with `--form` after the first run names a form,
pass the same `--report <file>` every time, from the same directory, since the report's paths are relative to it. The
first run creates the file, and each later one adds to it: every `fixed` entry stays, and the `flagged` and `possible`
ones give way to the new run's in each file and for each transform it covered. One marked `once` stays too: the rewrite
brought it about or hid it, so no later run finds it. An error stays until later runs have put the file through each
transform its `transforms` lists. The command stops before it changes a file where the report is from another
directory, where a dry run and a real one would share it, or where the file holds something else. Make the runs one at
a time: two at once lose the entries of one.

- Each run also uses the `--form` names of the ones before it. It doesn't reuse `--theme`, so pass that again for the
  files an earlier run gave one, or their theme-dependent findings are replaced by what a run without it can tell.
- A `--form` name matches any component of that name in the files a run reads. Where another directory has a different
  one, give that directory its own run and its own report, or the run rewrites that component's props too.
- Where a file was moved or deleted, its errors and its `flagged` and `possible` entries go once a run, with any
  `--only`, reads the directory it was in or, where that is gone too, the nearest one left above it. Run the codemod over
  the place it moved to as well, without `--only`, or the findings of the transforms left out are lost. Its `fixed` and
  `once` entries keep the old path. On macOS and Windows, a rename that changes only the case of a name isn't noticed,
  so its other entries stay under the old name too; ignore those.
- After restoring a file to its v6 code, start a report under another name, or each of its fixes is listed twice. A new
  report has no `--form` names yet, so pass them all again.

## Comparing what v6 and v7 compute for a schema

```sh
npx @rjsf/codemod@next v7-diff cases.json
```

`cases.json` is an array of `{ "name", "schema", "formData"?, "v6Options"?, "v7Options"? }`: a name no other case has, a
root schema, a list of the form data to compute on, each in turn (the starting data alone where it is left out), v6's
`experimental_defaultFormStateBehavior` and what v7's `SchemaContext` is given beside the validator. Each place the
starting data, a field's resolved schema or the validation errors differ, and each sample a version throws on, goes into
`rjsf-v7-diff.json`.

Both installs use every `.npmrc` at or above the directory the command runs from, no higher than the git root, the nearest
one's settings over the others'. They are copied into a temporary directory, so a relative path in one, such as
`cafile=./ca.pem`, doesn't work; make it absolute.

## The upgrade skill

`skills/rjsf-v7-upgrade/` is an agent skill for what the codemod leaves: it runs the codemod, works through its report,
filters the upgrade guide to the app, and fixes the rest from type errors, run-time migration warnings and the guide's
entries. `SKILL.md` is the main file, and `references/` holds the loops it runs; `schema-audit.md` runs `v7-diff`. It
reads the entries from the published guide and copies none of them. It ships in this package, under
`node_modules/@rjsf/codemod/skills/` where the package is installed.

In Claude Code, install it as a plugin, and run it with `/rjsf-upgrade:rjsf-v7-upgrade`:

```
/plugin install rjsf-upgrade --marketplace rjsf-team/react-jsonschema-form
```

In Codex, install the same plugin, and run it by naming it, e.g. `$rjsf-upgrade:rjsf-v7-upgrade`:

```
codex plugin marketplace add rjsf-team/react-jsonschema-form --sparse .claude-plugin
codex plugin add rjsf-upgrade@rjsf
```

Point any other agent at the installed files, or at
`https://unpkg.com/@rjsf/codemod@next/skills/rjsf-v7-upgrade/SKILL.md`.

The plugin is this package: `.claude-plugin/plugin.json` describes it, and `.claude-plugin/marketplace.json` at the root
of the repository lists it from npm. Codex reads both files too. `plugin.json` has no `version` on purpose. A release
doesn't update one there, and Claude Code keeps the copy it has while that version stays the same. Codex keeps its copy
until `codex plugin add rjsf-upgrade@rjsf` runs again, and keeps its copy of the marketplace file until
`codex plugin marketplace upgrade rjsf` runs.

## How it is built

- `src/run.ts` walks the paths, runs the transforms over each file and builds the report. `src/report.ts` defines the
  report and merges one run's into another's. `src/cli.ts` is the command.
- `src/v7Diff.ts` is `v7-diff`. It installs v6.11.1, the last v6, and this package's v7 of `@rjsf/utils` and
  `@rjsf/validator-ajv8` in temporary directories of their own, since they want different React peers, and runs
  `src/v7DiffRunner.ts` in each. `test/v7Diff.test.ts` runs the comparison on the workspace's v7, and
  `RJSF_V7_DIFF_NPM=1 pnpm test` runs it end to end against npm.
- `src/v7/` holds the transforms. Each source transform is a `Transform` listed in `TRANSFORMS` in `src/v7/index.ts`,
  and `package-json`, which reads project files, and `css-classes`, which reads the stylesheets `--css` names, are listed
  beside them in `TRANSFORM_NAMES`. A source
  transform finds
  nodes with [jscodeshift](https://github.com/facebook/jscodeshift) and changes the source text at their offsets
  through `edits`, so everything it doesn't change keeps its formatting and comments. The file is parsed again after
  each transform, and one whose edits don't parse is reported and left as it was.
- After the last source transform, a last pass removes the `@rjsf` imports the run stopped reading, such as `Form` once
  `useRef<Form>` is `useRef<FormRef<any>>`, and only those, so an import the file already left unused stays. It reports
  no entry: an import it removes went with the rewrite that stopped reading it.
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
  that file's `overrides`, an `npm:` alias, a Yarn `patch:` and a pnpm or Bun `patchedDependencies` key naming a v6 version and a pnpm override under a v6 `@rjsf` parent as `possible`. It reports an exact pin on a 6.x before 6.11.1, such as `6.3.0` or `6.0.0-beta.10`, as `possible` too, once a file, beside raising it, since the guide starts from 6.11.1. It flags the React, `@types/react`, antd, MUI and
  Mantine ranges and the Node versions below what v7 needs, without raising them, since each is an upgrade of its own;
  the `@rjsf` peers v7 added or dropped; the `dist/` paths v7 doesn't publish; and a v6 UMD script.
- `css-classes` runs only on the `.css`, `.scss` and `.less` files under the paths `--css` names, never on source,
  since in a JavaScript string `.error-detail` may be the app's own class. It parses each with
  [PostCSS](https://postcss.org/) and its SCSS and Less syntaxes, and reads only rule selectors, the at-rules that take a selector, such as `@extend`, and Less's
  mixin calls, lookups and `:extend`, so a path, a string, a comment or a Sass module's member is never renamed. Pass `--css` every stylesheet the app compiles together, since an `@extend` or a Less mixin call is renamed with the class it names, and fails to compile where that class's rule is left out. Pass `--theme` too where they come from several packages of a monorepo: each takes its theme from its own `package.json`, so one may keep a class another renames, unless an `@extend` or a Less mixin call in any of them names that class: then they all keep it, and report it as `possible`. Indented `.sass`
  has no maintained PostCSS parser, so a `.sass` file `--css` names is reported and left alone, as is one that doesn't
  parse, isn't UTF-8 or has a class to rename and can't be written, which a dry run checks too. The others keep the classes a skipped one names, and report them as `possible`,
  since an `@extend` or mixin call there or here may need the old name. It gives core's v6 marker classes the
  `rjsf-` prefix from its own table, and reports each as `fixed`. Under daisyui it also gives `.error-list`, `.description-field`, `.rjsf-field-error-template` and `.rjsf-field-help-template`, which only that theme rendered, the names v7 renders, notes where one moved to another element, flags and leaves alone a selector that names the part that moved, as `.rjsf-field-error-template ul`, since the new name wouldn't match the same element there, and reports the selectors of that theme's v6 markup whose classes v7 no longer renders together, as `.wrap-if-additional-template .flex` and `.radio + .label-text`, nested ones included. It reports all of these as `possible` where the theme isn't known. It reports `.form-control`, which v7 drops around some of that theme's widgets and keeps around others, as `possible` under daisyui alone, since Bootstrap has the class too. A name such as `.required` or `.errors` may be the
  app's own class as well as core's, which a stylesheet can't tell, so check each rename, and keep a rule for the old
  name where the app's own markup uses it. Where the same selector, a rule it is nested in or one nested in it also holds a Bootstrap 3 class v7 core dropped, such as `.control-label`, the note names it, since the selector of both still matches nothing, or, where the class is in a `:not()`, now matches what that kept out. `test/cssClasses.test.ts` checks the table against
  v7 core's source and `test/v6CoreClasses.json`, the classes v6.11.1's core wrote, which `pnpm run build-v6-classes`
  reads from that tag, since CI checks out none. It reports Bootstrap's `.checkbox`, `.radio` and their `-inline` forms,
  which v6 core rendered and v7 core prefixes, as `possible`, since a stylesheet may style Bootstrap's own, and leaves `.checkbox` and `.radio` alone under daisyui, which has its own. It flags `.has-error`, `.has-danger` and `.glyphicon`, which v7 replaced with an attribute and an inline SVG, and, under core, `.form-additional`, which v7 split in two. It flags `.rjsf-config-error` under every theme, since nothing in v7 renders it. It reports `.rjsf-array-item-add` and `.rjsf-object-property-expand` as `possible` under core and daisyui, which moved them from around the add button to the button, in an attribute selector for part of either name too, as `[class*="item-add"]`, and a
  `legend` selector as `possible` under core, the one theme that renders its title, since only one heading a layout grid changed. It reports `.list-inline` and `.list-inline-item` as `possible` under core and shadcn, whose list of date parts v7 renders without Bootstrap's classes, and under mui and fluentui-rc, whose date parts v7 renders in no list, since the app's own lists may use them. It keeps a class the stylesheet's theme
  still renders unprefixed, such as antd's `errors`, and `.has-error`, `.has-danger` and `.glyphicon` under bootstrap3, and reports them
  as `possible` where the theme isn't known. It keeps a class the theme never rendered in v6, such as `.required` under mui, and reports it as `possible`, since it is probably the app's own. It reports a class in the rules given to a Less mixin or function, as in `.tablet({ .errors {} })`, as `possible` and leaves it alone. It keeps a class a nested `&` builds or appends to, or may, as where its rule gives `&` to a variable or a function or calls any mixin, and one Sass or Less interpolation follows, since the app's own class may be built from it, and reports each as `possible`, as it does one a CSS module composes from another file, or composes at all where its file isn't named `.module`, or composes, extends or calls as a Less mixin without a rule of its own, and one Tailwind's `@apply`, or a call or `:extend` in the rules given to a Less mixin, names. It reports a class it can't rename in a Sass or Less variable, as in `$error: '.errors'` and `@error: .errors`, in a selector that interpolation may make from a word in the stylesheets, as in `@each $name in errors { .#{$name} {} }`, in a string in a Sass at-rule, a Less mixin's arguments or an interpolated selector, as in `@each $s in '.errors', '.required'`, `.m(~'.errors')` and `#{selector.unify(&, '.errors')}`, in an attribute selector the prefix stops matching, as in `[class~="errors"]` and `[class^="field-"]`, or in Tailwind's `@utility`, as `possible`. It keeps a class an `@extend` in any of the stylesheets may name through interpolation, as in `@extend #{$error}`, `@extend .#{$name}` or `@extend .btn-#{$kind}`, and one an `@extend`, a Less mixin call or an `:extend` writes out where interpolation may make its rule, as `.btn-#{$kind} {}` does `.btn-add`. It keeps one that a nested `&-add` in a mixin may build, since the mixin's caller may be `.btn`, and one a Less `:extend` names whose rule is in the rules given to a mixin. It leaves a CSS module alone, whose
  classes are its own components', and flags one whose `:global` selectors name a class or element it looks for.
- `flag` runs last and rewrites nothing. It reports the entries no transform can rewrite, so it sees the other
  transforms' output and still recognises v6 code under `--only flag`. Where one read matches two entries, it reports
  the narrower one.
- `src/v7/warnings.ts` maps each guide entry with a `warning:` key to the run-time warning IDs it names. A report call
  marks with `warns` the constructs that warning watches, and only those entries get the ID. One about a key only the
  root uiSchema has gets it only where the object is written as a `Form`'s `uiSchema` prop or under a `uiSchema` key,
  since one in a variable or on another component may be a field's. `pnpm run build-warnings` writes the table from the
  entries, and `test/guide.test.ts` fails until it is run again after a `warning:` key changes.

## Tests come from the upgrade guide

A transform names the guide entries it covers in `guideFixtures`. `test/guide.test.ts` takes each of those entries'
` ```diff codemod ` blocks and checks that the transform turns the `-` side into the `+` side and leaves the `+` side
unchanged. The guide's blocks mostly leave out imports, so the test adds the ones in its `IMPLIED_IMPORTS` table. It
runs each block under the theme the entry's `packages` name, for the rewrites that depend on it.
