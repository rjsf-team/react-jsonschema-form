# Schema audit

The entries tagged with `schema` values change what a form computes from a schema: its starting data, the option it
picks, the fields it renders, the errors it reports. Nothing in the code shows them, so this loop reads the app's
schemas and compares what v6 and v7 compute for them.

## Loop

1. Find the schemas: `.json` files, schema objects in the code (often typed `RJSFSchema` or passed as a `Form`'s
   `schema`), and schemas the app fetches at run time. Ask the user for a copy of each fetched one, or where it comes
   from.
2. For each `schema` value in `llms.txt`, note the schemas that have what it describes.
3. For each entry kept in step 4 of the main skill whose `schema` values any of those schemas has, read its _Detect_
   against each of them, and list the schemas it matches.
4. Write a cases file, a JSON array with one case per schema, each with a `name` of its own:

   ```json
   [{ "name": "signup", "schema": {}, "formData": [{}, { "plan": "pro" }], "v6Options": {}, "v7Options": {} }]
   ```

   - `schema`: the root schema, as the `Form` gets it, with its `definitions` or `$defs`.
   - `formData`: the data to compare on. Leave it out to compare the form's starting data alone. Add the app's test
     fixtures, its examples and the records the user can share, since stored data is where these changes show.
   - `v6Options`: the `experimental_defaultFormStateBehavior` the `Form` was passed under v6, from the code before the
     codemod ran. `v7Options`: what it is passed now, as `{ "defaultFormStateBehavior": {} }`, with any other
     `SchemaContext` key it sets, such as `additionalPropertiesWhenAbsent`, but `validator` and `customMergeAllOf`.

5. Run `npx @rjsf/codemod@next v7-diff cases.json`, which changes nothing in the app. `rjsf-v7-diff.json` lists each
   difference as `{ name, sample, part, path, v6, v7 }`, where `part` is the starting data (`defaults`), the
   resolved schema of a field (`retrieved`), an error only one version reports (`errors`), or what a version threw
   (`thrown`). A missing `v6` or `v7` means that version has nothing there, and `"$undefined"` is an array item that is
   `undefined`. `retrieved` follows the starting data, so one under a field whose `defaults` also differ comes from
   that difference. If the command fails, it leaves no report: fix what it names and run it again.
6. Explain each difference by an entry: one from step 3 whose _Change_ describes it, as a changed default, a different
   option or a property left out. Where both versions threw the same message, the schema was broken before the upgrade
   and nothing was compared: report that, not a difference. A difference no entry explains is reported as unexplained,
   with the case and path.
7. Report, for each schema: the entries that apply, the differences each explains, and what they mean for the data
   the app stores and the fields it renders. Change nothing unless the user asks. Apply the _Change_ of each entry they
   choose to the schema or data, then run the diff once more to confirm the differences left are the ones they
   want. That run gives v6 the edited schema too, which the app never did, so a difference it adds comes from the edit.

## What the diff doesn't show

- What a `Form` does on an edit or a submit, such as `omitExtraData`, and anything the `uiSchema` decides, such as
  `ui:emptyValue`. Those entries are found by step 3 alone.
- The fields under an object or array the form data leaves out. Add form data that reaches them.
- The options of an `anyOf` or `oneOf`, and a tuple's `prefixItems`, whose schemas are compared as written.
- A `customMergeAllOf` (v6's `experimental_customMergeAllOf`), a function the cases file can't hold. Both versions merge
  each `allOf` the default way, so for a `Form` that sets one, don't take the result for a schema with an `allOf` as the
  app's: compare those forms in the app, and say so in the report.
- A validator other than `@rjsf/validator-ajv8`. The cases are validated with it whatever the app uses, so a difference
  in `errors` under another validator is checked with that validator's own entries. A schema whose `$schema` is 2019-09
  or 2020-12 is validated as that draft, also where the app's validator checks draft-07. v7 fails every validation
  there, which the diff can't show, so for each such schema read
  `validator-ajv8-unsupported-schema-draft-fails-every-validation` against the validator the app imports.
