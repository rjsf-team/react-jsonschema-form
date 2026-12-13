# Form data

In v7 a form applies an edit before `onChange` reports it, fills in the schema's defaults without calling `onChange`,
and reads `formData` again only when its content differs from what it was last passed. v6 code that refuses an edit in
`onChange`, waits there for the defaults, or passes a record again to undo edits now does something else, mostly with
no type error or run-time warning. What each handler has to do depends on who owns the form's data, so this loop works
by form, not by entry. It covers the entries whose `uses` lists `form-props` or `form-ref`, and those whose `uses`
lists `form` and that have no `schema` values.

## Loop

1. List the app's forms: each place that renders a `Form`, a themed form or a wrapper around one, with the names in the
   report's `forms`, and each class that extends `Form`. Where a page renders a wrapper, or one wrapper renders another,
   take them together as one form: follow each prop and handler down to the `Form`, and note which layer sets it and
   which wins where two do. A theme given to `withTheme()` sets none of these. Read the same files in the commit the
   upgrade started from for what the form did under v6. For each form, note:
   - which prop gives it data, where that value comes from, and when it changes after mount, as when a record loads;
   - what `onChange` does with an edit: store it at once or late, rewrite it, refuse it, compute another field from it;
   - each call on its ref, and what the user expects of it, above all what `reset()` goes back to;
   - whether `onSubmit` returns a promise, and what sets and clears `extraErrors`;
   - what reads the app's own copy of the data before the first edit or after a submit.
2. Read once each entry this loop covers that step 4 of the main skill kept, and match its _Detect_ against all the
   forms together, and against the code outside them it names, such as a server route that reads the names of the
   inputs. Leave out those `types.md` has finished, except for a form in JavaScript or one whose data is `any`, where
   the type checker reports nothing. A form takes the entries that match it and the report's entries for its file that
   are about the form. One whose _Detect_ names only what a schema holds is left to `schema-audit.md`.
3. Decide who owns each form's data before editing. Read `form-takes-initial-form-data-or-form-data` and
   `form-data-shows-each-new-value-you-pass` first, then `reset-goes-back-to-the-seed` where the form is reset:
   - Keep `formData` where the app stores each edit at once and passes it back, or passes another value after mount.
     Both work as they are.
   - Use `initialFormData` only where no render passes another record, or where the form gets a `key` that changes with
     the record. The form reads it on mount and on a reset, so without the `key` the next record never shows.
   - A form that stores each edit and passes it back has the latest edit as its seed, so `reset()` keeps the edits. One
     that has to go back to the record takes it as `initialFormData`, or is remounted under a `key`.
   - A wrapper several pages use decides for all of them. Change its data prop only where that suits each page, and
     otherwise let the page pass `formData` or `initialFormData` through it, never one from each.
   - Where the code doesn't show which of these the app means, such as a store after an `await` that may be there to
     show the server's answer, ask the user, about all such forms at once.
4. Edit one form at a time, and make each change in the layer that sets the prop, so a shared wrapper is fixed once.
   Where both layers have a handler, the wrapper's calls the page's. Apply all the form's entries together, in this
   order:
   - the prop that gives it data, and its `key`;
   - `transformChange`, which takes over each refusal, and each rewrite that can undo what was just typed, as
     `refuse-or-rewrite-edits-in-transform-change` says. It runs on every keystroke and has to return the key of a
     cleared field, holding `undefined`: without the key, the field's `default` comes back, whatever
     `mergeDefaultsIntoFormData` says. Under `initialFormData`, a field computed from others moves there too, and into
     the seed, which doesn't go through it;
   - `onChange`, which then only stores or reports the edit, with any field it computes under `formData`, and changes
     nothing it is handed in place;
   - each read of the app's own copy before the first edit, as `defaults-are-filled-in-without-onchange` says;
   - the ref calls, then `onSubmit` and `extraErrors`.
5. Check each form as below, then check each entry's _Verify_.

## Replace a class that extends `Form`

Do this before the type errors and the build, in step 6 of the main skill: `Form` is a function component in v7, so
`class AppForm extends Form` throws as its file loads. Write a function component under the same name that renders
`Form` with the props it is given, `ref` included, and move each thing the class overrode to what does that job in v7:

| The class overrides                         | Use                                                                                                          |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `onChange`, to change or refuse the edit    | `transformChange`                                                                                            |
| `onChange`, `onBlur`, `onFocus`, `onSubmit` | A handler of that name that does the class's work and calls the one in the props                             |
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

Ask the user about an override none of these fits. The codemod rewrites the pages that render the class only where its
name is passed with `--form`, so make that run first.

## Check what the form does

Do each of these that the form allows, in a test of the app's own form with the app's own state around it, and keep the
test. Test a wrapper through each page that passes it data or a handler, since the two together decide the result. Type
and click as a user would, and read the result from the inputs and from what reaches the app's save:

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

Take the expected result from what the app's code did under v6, as read in step 1, and from the entries' _Verify_. Where
that code leaves doubt, run the same test on v6: add a git worktree of the commit the upgrade started from in a scratch
directory, install there, and remove it when done. Where v6's result was itself a bug the app worked around, ask the
user which one they want.

Where the app has no tests, do the same by hand on a page. List a form that neither a test nor a page reached in the
summary as unchecked.

## Rules

- Don't move a form that works from `formData` to `initialFormData` for its own sake.
- Leave a default the user settled in step 5 of the main skill, such as `extraErrorsAreWarnings`, as they chose.
- Fix an error about a frozen object where the code writes to the data, by changing a copy of what it writes to. Don't
  deep-copy the whole data first to silence it.
- Change the form and its handlers, not the app's schemas or stored data. Where an entry's _Change_ edits those too,
  report it as `schema-audit.md` does, and make that edit only if the user asks.
