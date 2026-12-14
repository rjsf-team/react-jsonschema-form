# Markup, stylesheets and tests

v7 changes elements, classes, ids, roles and accessible names a form renders. Code that finds them from outside, such as
a stylesheet, a test query or a snapshot, gets no type error or warning. Much of it fails without a sign: a CSS rule
matches nothing, and a test that something is absent passes whatever the form shows. So this loop searches first and
runs the tests after. It covers the entries whose `uses` lists `markup`, whatever their `schema` values.

Never change what a test expects, or skip or loosen it, only to make it pass, and accept no snapshot change that no
entry explains.

## Loop

1. List the code that reads what a form renders, with the theme of the forms it is for:
   - stylesheets, and styles written in the code;
   - the queries, assertions and snapshots of the tests, including those earlier steps added;
   - end-to-end tests and image snapshots, also where they can't run here;
   - app code that looks up an element, as by `querySelector()` or an analytics script's selector.

   Then see what the selectors the app's own tests don't prove find on v6: those of stylesheets, app code and end-to-end
   tests, and those of checks that something is absent, such as `.has-error` not being found. Write one temporary test
   for each form, and run it with v6's selectors in a git worktree of the commit noted in step 1 of the main skill, in a
   scratch directory with its own install, removed when done. The test:
   - renders the form with each of the elements, inside the app's own elements a selector names;
   - renders it in each state a selector names that the app puts it in, such as disabled or read-only;
   - opens each picker, list and menu, since some render only while open;
   - submits it with an error in every field, an additional property's included. Where the browser would stop the submit,
     set the `Form`'s `noHtml5Validate`, since its `noValidate` turns off RJSF's own validation too. Where the app's
     component passes it no such prop, set `noValidate` on the rendered `<form>` element instead, in this test alone;
   - saves the page's HTML, and the tag, id and text of each element a selector finds, in each of those states, with each
     one open, and before and after the submit, and what app code that reads an element returns.
     Search without what a test can't match, such as `::after` or `:hover`.

   A selector that finds nothing in any of them was dead before the upgrade, or is for the app's own markup. Put back
   what the codemod renamed in it, change nothing else, whatever an entry or the report says of it, and report it.

2. Match the _Detect_ of each entry this loop covers that step 4 of the main skill kept against all of that code
   together. Read the rest of an entry, and apply its _Change_, only where it matches. Work through the report's entries
   whose `transform` is `css-classes` with them, including the `fixed` ones whose `note` names a class v7 doesn't render
   or one it puts on another element.
   - Aim a query at what the user sees, a role and a name, where the test's own style allows it.
   - Where an entry's _Change_ can keep v6's markup, as `number-fields-render-text-input` can, ask the user which they
     want before changing a selector for it.
   - Where no entry names the class or id, find which element had it in v6's HTML, and aim at what v7 renders there.
   - Where this upgrade moved the app from `@rjsf/core` to `@rjsf/bootstrap3`, the Bootstrap classes still render, except
     `hidden`, which is the `hidden` attribute. Leave the selectors for the others alone, whatever the report says, and
     rename only the marker classes.
   - Then run the temporary tests on v7 and compare, with the new selectors and with those you left alone: one that still
     finds something may find another element, as `.wrap-if-additional-template .flex` does in `@rjsf/daisyui`. Each has
     to find the elements it found on v6, less only those an entry says are gone, and no others. Narrow one that finds
     more, inside `:where()` in a stylesheet so that the rule keeps its weight against others, or report it where v7
     gives the same class to more elements on purpose. Then delete the temporary tests.
3. Run the tests with `CI=true`, which keeps Vitest and Jest from writing snapshots. Leave out the failures noted in
   step 1 of the main skill. For each other failure but a snapshot's:
   - a query that finds nothing, or more than one element: find the entry by the class, id, role or name it asks for,
     and fix the query;
   - a text, name or value the test expects that changed: change it only where an entry says v7 changes it;
   - anything else, such as a wrong value saved: it is no markup change. Take it back to the loop for that component,
     form or schema, and report it if none explains it.
4. Where snapshots fail, compare all of them at once, by kind of change.
   - Copy the snapshot files, and the test files that hold inline snapshots, to a scratch directory. Let the test runner
     update them, copy the result there too, and put the first copies back.
   - In the copies alone, replace each generated name with one placeholder: the classes a styling library makes, such as
     `.css-1x2y3z`, and the ids React makes, such as `:r1:`, `«r1»` or `_r_1_`. Replace a field's path in an id or a
     `name` too, but only where both copies write it the same, unlike `root_first name`, which becomes
     `root_first-_20name`. Keep what follows the path, since `root_color-0` becoming `root_color__0` is a change.
   - Diff the copies, and count each distinct change once: an element, or a class or an attribute and its value, that went
     or came. Count a class or an id together with the element it is on, so that one that moved shows.
5. Give each kind the entry that explains it: first the entries of this loop, then any other kept entry whose `affects`
   lists `appearance` or whose `affects` lists `experience`, then the rest, since a starting value, a number of items or
   an input's `name` may come from one that lists only `data`. Search those in `all.md` for the class, attribute,
   id or text that changed, and read only the ones that name it. Styles and classes of the theme's own UI library are
   explained by the entry that raises that library's version. A change that comes from an edit this upgrade made, such as
   to a custom widget, is explained by that edit. Read the form itself before explaining a control, label, error or
   accessible name that went away, or a `value` or number of items that changed: that is what a user would lose.
6. Where every change in a snapshot is explained, put its updated version in the app's file. Leave the others as they
   were, so they still fail. List each unexplained kind with one example and the snapshots that hold it, and update
   those snapshots once the user decides.

In the test run that ends step 8 of the main skill, only the failures noted in its step 1 and the snapshots left for the
user may remain.

Where the app has no tests, or they can't run here, do steps 1 and 2 with a page in place of the temporary tests, for v6
in the same worktree. Where v6 can't run either, find what had a class or id in the source of the v6 package, and call no
selector dead that you couldn't check. List the selectors you couldn't confirm in the summary.

## What the tests don't show

Report these, since only the user can check them:

- each stylesheet rule this loop changed, or that matches nothing now, with a page that shows what it styles;
- the end-to-end tests and image snapshots that didn't run;
- each changed `name` of an input where a form is posted natively or read through `FormData`, as
  `ids-change-native-form-field-names` describes, with the v6 and v7 names, since a server outside this repository may
  read it.
