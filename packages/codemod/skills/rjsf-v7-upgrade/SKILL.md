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

Check that the git working tree is clean, so every change this upgrade makes can be reviewed as a diff. If it isn't,
ask the user to commit or stash first.

## 2. Run the codemod

From the workspace root, where the lockfile is, run the codemod over the source folders, not over `node_modules` or build output:

```sh
npx @rjsf/codemod@next v7 src/
```

Pass each package's source folder in a workspace. It rewrites files in place and writes `rjsf-v7-report.json` in the
directory it runs from. Read the whole report, field by field:

| Field          | What to do with it                                                                                                                                                                                                                                                                                           |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `version`      | `v7`.                                                                                                                                                                                                                                                                                                        |
| `dry`          | `true` when run with `--dry`, which changes no file. Run it again without `--dry`.                                                                                                                                                                                                                           |
| `transforms`   | The transforms that ran. Every one runs unless `--only` was passed.                                                                                                                                                                                                                                          |
| `themes`       | The theme assumed for the files under each `package.json`. Where `theme` is `null`, several themes are installed and the theme-dependent checks were reported as `possible`: run again with `--theme <name>` over the files each theme renders.                                                              |
| `entries`      | One per fix or finding. Work through them as the next fields say.                                                                                                                                                                                                                                            |
| `slug`         | The guide entry, `<id>` in the entry's URL above.                                                                                                                                                                                                                                                            |
| `transform`    | The transform that wrote the entry.                                                                                                                                                                                                                                                                          |
| `status`       | `fixed`: rewritten; check the diff against the entry's _Change_. `flagged`: recognised and left alone; read the entry and apply its _Change_ at `file` and `line`. `possible`: may be what the entry describes, where one file can't tell; read the entry's _Detect_ and decide, and leave it when it isn't. |
| `file`         | The file, relative to where the codemod ran.                                                                                                                                                                                                                                                                 |
| `line`         | The line before the run. A rewrite above it may have moved it, so search near it.                                                                                                                                                                                                                            |
| `note`         | What the codemod saw. A `fixed` note that says a rewrite keeps v6's behaviour, such as an added `extraErrorsAreWarnings`, is a default to raise in step 5.                                                                                                                                                   |
| `warning`      | The run-time warning IDs v7 logs where this finding holds. `references/runtime-warnings.md` confirms them by running the app's tests.                                                                                                                                                                        |
| `runtimeCheck` | The warning IDs the whole run found, and the snippet that makes them throw. `references/runtime-warnings.md` uses it.                                                                                                                                                                                        |
| `formHints`    | Exported components that render a `Form`, such as an app's own themed form. Run the codemod again with `--form <name>` for each, comma-separated, so the files that import them are covered. A second run changes nothing it already changed.                                                                |
| `errors`       | Files the codemod couldn't read, parse or write, and left as they were. Fix a parse error if it is the app's own, and work through those files by hand with the guide.                                                                                                                                       |

Keep a list of each entry the report names and whether it is done. The `flagged` and `possible` entries are the first
work; the guide finds the rest. Where `themes` and `formHints` both call for a second run, pass `--theme` and `--form`
in the same one. Each run overwrites `rjsf-v7-report.json` with only what that run saw, and a second run doesn't list
the first one's `fixed` entries, so add each report's entries to the list before running again.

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
_Change_ and _Verify_. They cover the build: ESM only, `rjsf.css`, Tailwind `@source`, the markdown template,
regenerating precompiled validators. Build the app once they are done.

Then raise each default the codemod kept as v6 had it, from the `fixed` notes in step 2. Tell the user what v7 does
by default and what the kept value does, and ask which they want. Leave the kept value unless they choose v7's.

## 6. Run-time warnings

Follow `references/runtime-warnings.md`. It turns on v7's migration warnings in the tests and fixes each one that fires.

## 7. The tracks

- Entries whose `uses` lists `typescript`: follow `references/types.md` first, since its fixes change the code the
  others read. Some of them raise no type error, so put each one no error matched with the entries below.
- Entries tagged with `schema` values: follow `references/schema-audit.md`, which finds the ones the app's schemas
  meet and reports them. Each one whose `affects` lists `code` also joins the entries below, since its _Detect_ may
  name code no schema shows.
- Every other entry: for each one, search for what its _Detect_ names, apply its _Change_ where you find it, and check
  its _Verify_. An entry whose _Detect_ finds nothing is done.

Run the typecheck after each track, and the tests once at the end.

## 8. Summary

End with:

- what changed, by entry;
- each warning accepted with `except`, and why;
- each screen or flow no test exercised, so its run-time warnings couldn't fire;
- each entry that applies and is left to the user, with what it needs from them.
