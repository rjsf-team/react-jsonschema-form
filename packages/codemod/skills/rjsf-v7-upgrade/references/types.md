# Type errors

v7 changed many of the types an app names: generics, props, the `Registry`, the schema functions' arguments. The type
checker finds every place that breaks, and the fix depends on the app's own data types, so this loop works from its
errors. It covers the entries whose `uses` lists `typescript`.

## Loop

1. Run the project's typecheck: its `typecheck` or `lint` script where one runs `tsc`, else `tsc --noEmit` with the
   project's `tsconfig.json`. Where that file lists no files and only `references` others, as Vite's templates write
   it, run `tsc --noEmit -p` on each config it references. In a workspace, run it in each package that depends on
   `@rjsf/*`.
2. Keep the errors that name an `@rjsf/*` type, prop, function or import, or that sit in code using one. Leave the
   others: they were there before the upgrade, or come from another dependency's upgrade.
3. Group them by the symbol they name, such as `FormProps`, `fieldPathId` or `getDefaultFormState`, so one entry fixes
   a group at once.
4. Find each group's entry: search the copies of the guide from step 4 of the main skill for the symbol and the error's
   text, first among the entries whose `uses` lists `typescript`. An entry's _Detect_ quotes the error text where the
   type checker reports the change.
5. Apply the entry's _Change_ to every error in the group, and check its _Verify_.
6. Run the typecheck again, and repeat until no error from step 2 is left.

## Rules

- Never silence an error with `any`, a cast, `@ts-ignore` or `@ts-expect-error`. Each one hides a change the guide
  says to make.
- Where the fix depends on what the app's data is, such as the type argument for `FormProps<T>` or how to narrow an
  `unknown`, read how the app builds and uses that data. Ask the user when the code doesn't show it.
- An error with no entry that names its symbol may come from a change the guide covers under a broader name. Search
  the entries' _Detect_ for the error code, such as `TS2322`, and the type in it. If none fits, list it in the summary
  as unmatched, with the error.
