---
name: rjsf-v7-upgrade
description: Upgrade an app from react-jsonschema-form (RJSF, @rjsf/*) v6 to v7. Runs the @rjsf/codemod v7 codemod, works through its report, filters the v7 upgrade guide to the packages and features the app uses, and fixes what the codemod leaves, using type errors, run-time migration warnings and the guide's Detect, Change and Verify steps. Use when asked to upgrade, migrate or move to RJSF 7 or @rjsf 7.x.
---

# Upgrade react-jsonschema-form from v6 to v7

The v7 upgrade guide holds one entry per change, each with a `## Detect`, a `## Change` and a `## Verify` section.
This skill holds only the loops that work through it, and reads the entries from the published guide:

- `https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/llms.txt` lists every entry with its
  frontmatter and a link to its Markdown, says how to decide from that frontmatter whether an entry applies, and links
  `all.md`, every entry in full.
- `https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/<id>.md` is one entry.

Download `llms.txt` and `all.md` into a scratch directory once, and search those copies rather than fetching them
again. Where a step here and an entry disagree, the entry is right.

## 1. Start clean

Check that the git working tree is clean, so every change this upgrade makes can be reviewed as a diff. If it isn't, ask
the user to commit or stash first.

Check which `@rjsf/*` version the lockfile installs. The guide starts from the latest 6.x, so on a v6 prerelease or an
older 6.x, tell the user and suggest upgrading to the latest 6.x first, in its own commit, so that no later step takes a
change made during 6.x for one v7 made.

Then note the current commit: later steps read the app's v6 code from it. Run the tests while v6 is still installed,
and note which fail, so that no later step takes those for changes v7 made.

## 2. Run the codemod

Check the Node version with `node -v` first. The codemod needs Node `^22.18.0 || ^24.11.0 || >=26.0.0`, whatever
the app itself runs on, and stops on any other, so switch to one of those for every `npx` command here.

From the workspace root, where the lockfile is, run the codemod over the source folders, not over `node_modules` or build output:

```sh
npx @rjsf/codemod@next v7 src/ --css src/ --report <report file>
```

Pick a name for `<report file>` that no file here has yet, such as `rjsf-v7-report-` with the date and time and `.json`,
so an earlier upgrade's report isn't added to. Pass that same name on every run below, each from this directory and
one at a time: a run adds to the report there, and two at once lose the entries of one.

Pass each package's source folder in a workspace. `--css` takes the stylesheets, or the directories holding them, whose
`.css`, `.scss` and `.less` files may select core's v6 marker classes. Name all the app compiles together in one run,
comma-separated, and leave `--css` out where the app has none. Leave out too the stylesheets under a `package.json` that
lists several `@rjsf` themes, or where none lists core or a theme, and those compiled together from packages with
different themes: the theme tells core's classes from the app's own, so they wait for the `--theme` runs below. The
codemod rewrites files in place. Read the whole report, field by field:

| Field          | What to do with it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `version`      | `v7`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `cwd`          | The directory the runs were made in, which the paths in the report are relative to. A run from another one is refused.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `dry`          | `true` when run with `--dry`, which changes no file. Run it again without `--dry`, with another `--report` name, since a dry run and a real one can't share a report.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `transforms`   | The transforms that ran, in any of the runs. Every one runs unless `--only` was passed.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `forms`        | The `--form` names passed so far. Each run that adds to the report uses them all, so pass only new ones, but pass them all again on the first run with another `--report` name. A name matches any component called that, so where another directory has one that isn't a `Form`, give that directory its own run and its own `--report` name, without the name.                                                                                                                                                                                                                                                                                                |
| `themes`       | The theme assumed for the files under each `package.json`. Where `theme` is `null`, several themes are installed or, where `from` is `none`, no `package.json` names core or a theme, and the theme-dependent checks were reported as `possible`: run again with `--theme <name>` over the files each theme renders. The `null` stays in the report after those runs, beside an `option` for each theme passed.                                                                                                                                                                                                                                                 |
| `entries`      | One per fix or finding. Work through them as the next fields say.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `slug`         | The guide entry, `<id>` in the entry's URL above.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `transform`    | The transform that wrote the entry.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `status`       | `fixed`: rewritten; check the diff against the entry's _Change_. `flagged`: recognised and left alone; read the entry and apply its _Change_ at `file` and `line`. `possible`: may be what the entry describes, where one file can't tell; read the entry's _Detect_ and decide, and leave it when it isn't.                                                                                                                                                                                                                                                                                                                                                    |
| `file`         | The file, relative to `cwd`. A `fixed` or `once` entry keeps the old path of a file moved since.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `line`         | The line before the run that found it. A rewrite above it may have moved it, so search near it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `note`         | What the codemod saw. A `fixed` note that says a rewrite keeps v6's behaviour, such as an added `extraErrorsAreWarnings`, is a default to raise in step 5.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `warning`      | The run-time warning IDs v7 may log where this finding holds. `references/runtime-warnings.md` looks for them in the app's tests. A clean run never clears the entry: work through it by its `status` either way.                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `once`         | `true` on a finding the codemod's own rewrite brought about or hid, such as a comment directive left above another line. No later run finds it again, so it stays in the report: work through it by its `status`.                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `runtimeCheck` | The warning IDs the report's entries name, and the snippet that makes them throw. `references/runtime-warnings.md` uses it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `formHints`    | Exported components that are a `Form`, such as one `withTheme()` returns. `name` is the exported name, and `--form` needs the one each importing file writes in its JSX: look it up in the files that import `file`, directly or through a file that re-exports it. For `default` it is the default import's local name, and through a namespace it is dotted, as `Mui.Form`. A component of the app's own that passes its props to a `Form`, or a class that extends it, isn't listed, so search, and add the names. Run the codemod again with `--form <names>`, comma-separated. A second run changes nothing it already changed, and lists the hints again. |
| `errors`       | Files the codemod couldn't read, parse or write, and left as they were. `transforms` lists the ones that missed the file, and the error goes once later runs have made up for them. Fix a parse error if it is the app's own, and work through those files by hand with the guide.                                                                                                                                                                                                                                                                                                                                                                              |

Keep a list of each entry the report names and whether it is done. The `flagged` and `possible` entries are the first
work; the guide finds the rest. Leave to step 8 those about the app's own fields, widgets, templates and themes, and
those about how a form gets, changes, resets or submits its data: it settles all the entries of a component or a form at
once. Leave it those whose `transform` is `css-classes` too, since a selector can be checked only against a form v7
renders. Only a class that extends `Form` can't wait, since it throws as its file loads: once the `--form` runs are done,
follow `form-cannot-be-extended-by-a-class` before step 6, and ask the user about an override it doesn't cover. Where
`themes` and `formHints` both call for a second run, pass `--theme` and `--form` in the same one. A run keeps the
report's `fixed` entries, and replaces the `flagged` and `possible` ones of each file it reads, so pass `--theme` again
for files an earlier run gave one, or their findings are replaced by those of a run that knew less. Those of a file
moved or deleted go once a run reads the directory it was in, or the nearest one left above it, so after moving files,
run the codemod over the place they moved to as well. After restoring a file to its v6 code, pick another
`<report file>` for the runs from then on and keep the old report until the summary, or each of the file's fixes is
listed twice. Update the list from the report after each run.

Don't repeat the first run's `--css` in a later one. `--theme` also decides which classes are renamed, so with it pass
`--css` only the stylesheets for that theme's forms, or the run renames classes another theme still renders. Work
through by hand, with the guide, one several themes share, or one that names a class from another theme's stylesheet in
an `@extend` or a Less mixin call, which fails to compile once only one of the two is renamed. Leave `--css` out of a
later run with no `--theme`. Make these runs before keeping a rule for an old class name the app's own markup uses,
since a run renames that rule again.

## 3. Install

The codemod raises each `@rjsf/*` range in `package.json` to v7. Install with the project's package manager. The report
flags React, `@types/react`, antd, MUI, Mantine and Node versions below what v7 needs, without raising them: each is an
upgrade of its own, so ask the user before making it, and follow the entry that names it.

## 4. Pick the entries that apply

`llms.txt` starts with the rule for deciding from an entry's `packages`, `uses` and `schema` whether it applies, and
lists what each `uses` and `schema` value means. Read the `@rjsf/*` packages from every `package.json`, then search the
code and schemas for each `uses` and `schema` value. Rule out only the values the search shows the app doesn't have.
Then apply the rule to each entry's line in `llms.txt`, which lists its frontmatter, and keep the entries it leaves in.
Read a kept entry in full from `all.md` when you work on it, not the whole file. An entry listed in the report already
applies.

## 5. Setup and defaults

Work through the entries under `## Installation and build` in `llms.txt` first, in order, with each entry's _Detect_,
_Change_ and _Verify_. They cover the build: ESM only, `rjsf.css`, Tailwind's setup, the markdown template,
regenerating precompiled validators. Leave the build until the type errors are fixed, in step 6, and with it each
_Verify_ that needs the build, the type checker, the tests or a rendered form. Where an entry's `uses` lists `markup`,
leave the selectors, test queries and snapshots its _Change_ names to the last loop of step 8.

Then raise each default the codemod kept as v6 had it, from the `fixed` notes in step 2. Tell the user what v7 does by
default and what the kept value does, and ask which they want. Leave the kept value unless they choose v7's, and in
later steps leave each as they chose.

## 6. Type errors and the build

For the entries whose `uses` lists `typescript`, follow `references/types.md`. It comes before the steps below, since
its fixes change the code they read. Some of these entries raise no type error, so put each one no error matched with
the entries in step 8.

Then build the app, which many projects type-check first. An error left in bundling is one of step 5's entries or, in a
stylesheet, a class step 2 renamed. Once it builds, check each _Verify_ step 5 left, except one that needs the tests,
which waits for the run in step 7.

## 7. Run-time warnings

Follow `references/runtime-warnings.md`. It turns on v7's migration warnings in the tests and fixes each one that fires.
Where one is about the prop that gives a form its data, such as `form-data-ownership-changed`, decide who owns the data
as step 3 of `references/form-data.md` says before fixing it. Leave a failing query or snapshot alone, and update no
snapshot yet: the last loop of step 8 does both.

## 8. Every other entry

In the component and form loops, leave out the entries step 5 finished, and those `references/types.md` finished, except
for code in JavaScript or typed `any`, where the type checker reports nothing. In every loop and search here, where a
_Change_ edits the app's schemas or data, its `uiSchema` aside, ask the user about that edit, such as whether a box must
be checked, and make it only if they want it.

- Where the app has a field, widget, template or theme of its own, the entries whose `uses` lists `custom-fields`,
  `custom-widgets`, `custom-templates` or `custom-theme`: follow `references/custom-components.md`, which works by
  component and checks that each label, description and error is drawn once. Do these first, whatever their `schema`
  values.
- The entries whose `uses` lists `form-props` or `form-ref`, whatever their `schema` values, and those whose `uses`
  lists `form` and that have no `schema` values: follow `references/form-data.md`, which works by form and checks what
  each does on an edit, a reset and a submit. Do these next, since the schema audit compares what each form is passed.
- Entries tagged with `schema` values: follow `references/schema-audit.md`, which finds the ones the app's schemas meet
  and reports them. Each one whose `affects` lists `code` and that isn't done yet also joins the entries below, since its
  _Detect_ may name code no schema shows.
- Every other entry, each component entry that no component took, and, for the code outside the components and forms,
  each entry of either loop whose `uses` also lists a value beyond those loops' and `typescript`, such as `ui-schema` or
  `utils-api`. Search for what its _Detect_ names, apply its _Change_ where you find it, and check its _Verify_. An
  entry whose _Detect_ finds nothing is done. Leave to the loop below every snapshot and, for an entry whose `uses` lists
  `markup`, the stylesheets and test queries it names.
- The entries whose `uses` lists `markup`, whatever their `schema` values, for the stylesheets, tests and snapshots that
  read what a form renders: follow `references/markup-tests.md`. Do these last, since every change above can change the
  markup.

Run the typecheck, the tests and the build once at the end. Then ask whether to keep the line that makes the migration
warnings throw, which stops the v6 code coming back, or remove it.

## 9. Summary

Delete each report file, and the cases file and `rjsf-v7-diff.json` if step 8 wrote them, so they aren't committed
with the upgrade. Then end with:

- what changed, by entry;
- each warning accepted with `except`, and why;
- each kind of snapshot change no entry explains, with the snapshots left failing for it, and what
  `references/markup-tests.md` says to report;
- each screen or flow no test exercised, so its run-time warnings couldn't fire, and each component or form left
  unchecked;
- each entry that applies and is left to the user, with what it needs from them.
