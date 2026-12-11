# Run-time migration warnings

v7 recognises some v6 code at run time and logs a console warning ending in `[<id>]`. `setWarningOptions()` from
`@rjsf/utils` makes the `migration` ones throw an `RJSFWarningError` carrying that `id`, which turns them into test
failures. They catch what the codemod can't see: a uiSchema loaded from JSON or built at run time, a form behind a
wrapper component, the theme that renders a file.

A warning fires only on code that runs, and a throw inside render fails the test or unmounts the form.

## Loop

1. Find where the snippet goes, from the test runner's config:
   - Vitest: a file in `test.setupFiles`;
   - Jest: a file in `setupFilesAfterEnv`;
   - no tests: the development entry point, behind the app's development check; then open each screen that renders a
     form in place of step 2. Ask before adding it to any file that ships to production.

   Add a setup file to the config if there is none. The snippet is the report's `runtimeCheck.snippet`, or, when the
   report has no `runtimeCheck`:

   ```ts
   import { setWarningOptions } from '@rjsf/utils';

   setWarningOptions({ throwOn: ['migration'] });
   ```

2. Run the tests. Collect every `RJSFWarningError`, by its `id`, or by the `[id]` that ends its message where a
   test runner shows only the message. Where the tests fail on type errors instead, as under ts-jest, follow
   `types.md` first and run them again.
3. Route each `id` to its entry: the entry in `llms.txt` whose `warning` lists it. Where several list it, such as
   `removed-form-prop`, take the one whose _Detect_ names what the message names, such as the prop. Apply that entry's
   _Change_ where the test's stack trace points, and run the test again.
4. In a large suite, narrow to one warning at a time with `throwOn: ['<id>']`, and widen back to `migration` at the end.
5. Where the user decides to keep the v6 behaviour a warning reports, record it with `except`, as
   `setWarningOptions({ throwOn: ['migration'], except: ['<id>'] })`, and give the reason in the summary.
6. When the run is clean, ask whether to keep the line, which stops the v6 code coming back, or remove it.
