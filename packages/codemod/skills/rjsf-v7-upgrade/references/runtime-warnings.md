# Run-time migration warnings

v7 recognises some v6 code at run time and logs a console warning ending in `[<id>]`. `setWarningOptions()` from
`@rjsf/utils` makes the `migration` ones throw an `RJSFWarningError` carrying that `id`, which turns them into test
failures. They catch what the codemod can't see: a uiSchema loaded from JSON or built at run time, a form behind a
wrapper component, the theme that renders a file.

A warning fires only on code that runs. Most are thrown while a form renders or in an effect right after, which fails
the test and, in a running app, unmounts everything up to the nearest error boundary, or the whole page where there is
none.

## Loop

In a workspace, run this loop in each package that depends on `@rjsf/*`, since a snippet in one package's test setup or
entry point doesn't reach another's.

1. Find where the snippet goes, from the test runner's config:
   - Vitest: a file in `test.setupFiles`;
   - Jest: a file in `setupFilesAfterEnv`;
   - no tests: the development entry point, behind the app's development check; then, in place of step 2, open each
     screen that renders a form, read the error from the console, and reload after each fix, since the throw may have
     blanked the page. Ask before adding it to any file that ships to production.

   Add a setup file to the config if there is none. The snippet is the report's `runtimeCheck.snippet`, or, when the
   report has no `runtimeCheck`:

   ```ts
   import { setWarningOptions } from '@rjsf/utils';

   setWarningOptions({ throwOn: ['migration'] });
   ```

2. Run the tests. Collect every `RJSFWarningError`, by its `id`, or by the `[id]` that ends its message where a
   test runner shows only the message. Where a test file fails on type errors instead, as under ts-jest where the
   typecheck leaves the tests out, fix them with `types.md` and run it again.
3. Route each `id` to its entry: the entry in `llms.txt` whose `warning` lists it. Where several list it, such as
   `removed-form-prop`, take the one whose _Detect_ names what the message names, such as the prop. The stack
   trace mostly shows RJSF's and React's own code, so find the code to change from the message: it names the prop, key
   or function, and often the form or field, as `Form "root"` does. Search for those from the component the failing
   test renders, apply the entry's _Change_ there, and run the test again.
4. In a large suite, narrow to one warning at a time with `throwOn: ['<id>']`, and widen back to `migration` at the end.
5. Where the user decides to keep the v6 behaviour a warning reports, record it with `except`, as
   `setWarningOptions({ throwOn: ['migration'], except: ['<id>'] })`, and give the reason in the summary.
6. When the run is clean, keep the line for now, since step 8 of the main skill adds tests that may set off a warning.
