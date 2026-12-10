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
4. Write a cases file, a JSON array with one case per schema:

   ```json
   [{ "name": "signup", "schema": {}, "formData": [{}, { "plan": "pro" }], "v6Options": {}, "v7Options": {} }]
   ```

   - `schema`: the root schema, as the `Form` gets it, with its `definitions` or `$defs`.
   - `formData`: the data to compare on. Leave it out to compare the form's starting data alone. Add the app's test
     fixtures, its examples and the records the user can share, since stored data is where these changes show.
   - `v6Options`: the `experimental_defaultFormStateBehavior` the `Form` was passed under v6, from the code before the
     codemod ran. `v7Options`: what it is passed now, as `{ "defaultFormStateBehavior": {} }`, with any other
     `SchemaContext` key it sets, such as `additionalPropertiesWhenAbsent`.

5. Run `npx @rjsf/codemod@next v7-diff cases.json`, which changes nothing in the app. `rjsf-v7-diff.json` lists each
   difference as `{ name, sample, part, path, v6, v7 }`, where `part` is the starting data (`defaults`), the resolved
   schema (`retrieved`), an error only one version reports (`errors`), or what a version threw (`thrown`).
6. Explain each difference by an entry: one from step 3 whose _Change_ describes it, as a changed default, a different
   option or a property left out. Every schema with a `$ref` below its root shows one in `retrieved`, which v7 leaves
   for the field to resolve, as `retrieve-schema-leaves-nested-refs-unresolved` says. A difference no entry explains is
   reported as unexplained, with the case and path.
7. Report, for each schema: the entries that apply, the differences each explains, and what they mean for the data
   the app stores and the fields it renders. Change nothing unless the user asks. Apply the _Change_ of each entry they
   choose to the schema or data, then run the diff once more to confirm the differences left are the ones they want.

## What the diff doesn't show

- What a `Form` does on an edit or a submit, such as `omitExtraData`, and anything the `uiSchema` decides, such as
  `ui:emptyValue`. Those entries are found by step 3 alone.
- A validator other than `@rjsf/validator-ajv8`. The cases are validated with it whatever the app uses, so a difference
  in `errors` under another validator is checked with that validator's own entries.
