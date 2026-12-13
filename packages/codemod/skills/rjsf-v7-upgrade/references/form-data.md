# Form data

In v7 a form applies an edit before `onChange` reports it, fills in the schema's defaults without calling `onChange`,
and reads `formData` again only when its content differs from what it was last passed. v6 code that refuses an edit in
`onChange`, waits there for the defaults, or passes a record again to undo edits now does something else, mostly with
no type error or run-time warning. What each handler has to do depends on who owns the form's data, so this loop works
by form, not by entry. It covers the entries whose `uses` lists `form-props` or `form-ref`, and those whose `uses`
lists `form` and that have no `schema` values.

## Loop

1. List the app's forms: each place that renders a `Form`, a themed form or a wrapper around one, with the names in the
   report's `forms`. Where a page renders a wrapper, or one wrapper renders another, take them together as one form:
   follow each prop and handler down to the `Form`, and note which layer sets it and which wins where two do. A theme
   given to `withTheme()` sets none of these. For what the form did under v6, read the same files in the commit noted in
   step 1 of the main skill. For each form, note:
   - which prop gives it data, where that value comes from, and when it changes after mount, as when a record loads;
   - what `onChange` does with an edit: store it at once or late, rewrite it, refuse it, compute another field from it;
   - each call on its ref, and what the user expects of it, above all what `reset()` goes back to;
   - whether `onSubmit` returns a promise, and what sets and clears `extraErrors`;
   - what reads the app's own copy of the data before the first edit or after a submit.
2. Match the _Detect_ of each entry this loop covers that step 4 of the main skill kept against all the forms together,
   and read the rest of an entry only once a form takes it. Where its `uses` lists nothing beyond the values of this
   loop and the component loop, and `typescript`, match it against the code outside the forms too, such as a server
   route that reads the names of the inputs: the last search of the main skill's step 8 does that for the others. Leave
   an entry whose _Detect_ names only what a schema holds to `schema-audit.md`. A form takes the entries that match it
   and the report's entries for its file that are about the form.
3. Decide who owns each form's data before editing. Read `form-takes-initial-form-data-or-form-data` and
   `form-data-shows-each-new-value-you-pass` first, then `reset-goes-back-to-the-seed` where the form is reset:
   - Keep `formData` where it works: where the app stores each edit at once and passes it back, passes another value
     after mount, or stores nothing and reads the data on submit.
   - Use `initialFormData` only where no render passes another record, or where the form gets a `key` that changes with
     the record. The form reads it on mount and on a reset, so without the `key` the next record never shows.
   - A form that stores each edit and has to go back to the record on a reset takes one of the two changes
     `reset-goes-back-to-the-seed` gives: `initialFormData` only where the point above allows it, and otherwise a `key`.
     The handler that changes that `key` puts the record back in the app's state too, since the remounted form shows the
     `formData` it is passed, which is the latest edit.
   - A wrapper several pages use decides for all of them. Change its data prop only where that suits each page, and
     otherwise let the page pass `formData` or `initialFormData` through it, never one from each.
   - Where the code doesn't show which of these the app means, such as a store after an `await` that may be there to
     show the server's answer, ask the user, about all such forms at once.
4. Edit one form at a time, and make each change in the layer that sets the prop, so a shared wrapper is fixed once.
   Where both layers have a handler, the wrapper's calls the page's. Apply all the form's entries together, in this
   order:
   - the prop that gives it data, and its `key`;
   - `transformChange`, which takes over each refusal, each rewrite that can undo what was just typed and, under
     `initialFormData`, each field computed from others, as `refuse-or-rewrite-edits-in-transform-change` says. Read
     `transform-change-keeps-cleared-keys` before writing one, since no v6 code matches its _Detect_;
   - `onChange`, which then only stores or reports the edit, and under `formData` may still compute a field from others.
     Where it writes to the data it is handed, which is frozen in development, change a copy of the part it writes to,
     not a deep copy of the whole;
   - each read of the app's own copy before the first edit, as `defaults-are-filled-in-without-onchange` says;
   - the ref calls, then `onSubmit` and `extraErrors`.
5. Check each form as below, then check each entry's _Verify_.

## Replace a class that extends `Form`

`Form` is a function component in v7, so `class AppForm extends Form` throws as its file loads. Write a function
component under the same name that renders `Form` with the props it is given, `ref` included, and move each thing the
class overrode to what does that job in v7:

| The class overrides                         | Use                                                                                                          |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `onChange`, to change or refuse the edit    | `transformChange`                                                                                            |
| `onChange`, `onBlur`, `onFocus`             | A handler of that name that does the class's work and calls the one in the props                             |
| `onSubmit`                                  | The same for its work on valid data, and an element around the `Form` for its work on every submit, as below |
| `validate`                                  | `customValidate` or `transformErrors`                                                                        |
| `render` or `renderErrors`                  | Markup around the `Form`, or a template, such as `ErrorListTemplate`                                         |
| `omitExtraData`                             | What `form-omit-extra-data-method-removed` says for calls to it, and below for the form's own trimming       |
| `focusOnError`                              | `focusOnFirstError`, given the class's function, where that prop is set, and the next row for calls on a ref |
| `reset`, `submit` or another ref method     | A ref of its own on the `Form`, and `useImperativeHandle()` for the handle its callers get                   |
| `state`, `setState()` or a lifecycle method | What `form-ref-is-a-formref-handle` says for the state, and an Effect or an event handler for the rest       |

An overridden `onSubmit` got every submit before validation, while the prop runs only once the data is valid. Put what it
did on every submit on an element around the `Form`: in `onSubmitCapture`, which runs before the form's own handler, or
in `onSubmit` where it stopped the event from reaching an outer form.

Up to v6.11.0, a form with the `omitExtraData` prop trimmed its data with an overridden `omitExtraData`. v7 always trims
by the schema, so leave the prop out there and do the class's trimming in the `onSubmit` handler, or, where validation
has to see the trimmed data, in `transformChange` and on the data the form is given.

Ask the user about an override none of these fits.

## Check what the form does

Do each of these that the form allows, in a test of the app's own form with the app's own state around it, and keep the
test. Test a wrapper with each page that passes it data or a handler, since the two together decide the result; pages
that pass the same ones in the same way need one test between them. Type and click as a user would, and read the result
from the inputs and from what reaches the app's save:

| Do this                                                               | Look for                                                                                                                 |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Save without an edit, from each button or handler that saves          | The saved data has the schema's defaults.                                                                                |
| Type several characters, a space among them, in a field               | Each one shows at once. Where the app rewrites or refuses edits, the input and the saved data both hold what it decided. |
| Clear a field that has a `default`, then edit another                 | The cleared field stays empty.                                                                                           |
| Load the record after the form shows, then open another               | Each record shows, with no edit left from the one before and no `form-data-ownership-changed` warning.                   |
| Edit, then cancel or reset                                            | The form shows the record, not the edit.                                                                                 |
| Save, edit while the save is pending, and let it finish               | The edit is kept or replaced as it was under v6.                                                                         |
| Submit twice while a save is pending                                  | One save runs, unless the app queues them.                                                                               |
| Have the server reject a save, correct the field and submit again     | The second submit reaches the server.                                                                                    |
| Run each handler that calls several ref methods, such as edit, submit | The save gets the edited data, once, and a value that broke a rule only the browser checked is still refused.            |

Take the expected result from what the app's code did under v6, as read in step 1, and from the entries' _Verify_. The
table says what most apps want: where this app did something else under v6 and no entry says v7 changes it, keep what it
did, and report the difference rather than change it. Gather the checks that code leaves in doubt across all the forms,
and run those tests on v6 together: in one git worktree of the commit noted in step 1 of the main skill, in a scratch
directory with its own install, removed when done. Where v6's result was itself a bug the app worked around, ask the
user which one they want, about all such forms at once.

Where the app has no tests, do the same by hand on a page. List a form that neither a test nor a page reached in the
summary as unchecked.
