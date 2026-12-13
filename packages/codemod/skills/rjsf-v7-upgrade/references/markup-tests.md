# Markup, stylesheets and tests

v7 changes elements, classes, ids, roles and accessible names a form renders. Code that finds them from outside, such as
a stylesheet, a test query or a snapshot, gets no type error or warning. Much of it fails without a sign: a CSS rule
matches nothing, and a test that something is absent passes whatever the form shows. So this loop searches first and
runs the tests after. It covers the entries whose `uses` lists `markup`, whatever their `schema` values. It comes after
every other change to the app, since each of those can change the markup too.

Never change what a test expects, or skip or loosen it, only to make it pass, and accept no snapshot change that no
entry explains.

## Loop

1. List the code that reads what a form renders, with the theme of the forms it is for:
   - stylesheets, and styles written in the code;
   - the queries, assertions and snapshots of the tests, those earlier steps added included;
   - end-to-end tests and image snapshots, also where they can't run here;
   - app code that looks up an element, as by `querySelector()` or an analytics script's selector.
2. Match the _Detect_ of each entry this loop covers that step 4 of the main skill kept against all of that code
   together, and apply its _Change_ where it matches. Aim a query at what the user sees, a role and a name, where the
   test's own style allows it. Where no entry names the class or id, find which element had it in the v6 snapshots or
   the v6 package, and aim at what v7 renders there. Then confirm that each new selector finds its element in a form that
   shows it, in a temporary test that renders the form and submits it with an invalid value. The app's own tests don't
   prove the selectors of a stylesheet, of app code or of an end-to-end test, nor a check that something is absent, such
   as `.has-error` not being found.
3. Run the tests with `CI=true`, which keeps Vitest and Jest from writing snapshots. Leave out the failures noted in
   step 1 of the main skill. For each other failure but a snapshot's:
   - a query that finds nothing, or more than one element: find the entry by the class, id, role or name it asks for,
     and fix the query;
   - a text, name or value the test expects that changed: change it only where an entry says v7 changes it;
   - anything else, such as a wrong value saved: it is no markup change. Take it back to the loop for that component,
     form or schema, and report it if none explains it.
4. Where snapshots fail, compare all of them at once, by kind of change. A large suite can differ in every snapshot
   through a few hundred kinds.
   - Copy the snapshot files, and the test files that hold inline snapshots, to a scratch directory. Let the test runner
     update them, copy the result there too, and put the first copies back.
   - In the copies alone, replace each generated name with one placeholder: the classes a styling library makes, such as
     `.css-1x2y3z`, and the ids React makes, such as `:r1:`, `«r1»` or `_r_1_`. Replace a field's path in an id or a
     `name` too, where both copies write it the same, but keep what follows it, since `root_color-0` becoming
     `root_color__0` is a change. Leave a path that changed itself, as `root_first name` does to `root_first-_20name`.
   - Diff the copies, and count each distinct change once: an element, or a class or an attribute and its value, that went
     or came. Count a class or an id together with the element it is on, so that one that moved shows.
5. Give each kind the entry that explains it: first the entries of this loop, then any other kept entry whose `affects`
   lists `appearance` or whose `affects` lists `experience`, then the rest, since a starting value, a number of items or
   an input's `name` may come from one that lists only `data`. Styles and classes of the theme's own UI library are
   explained by the entry that raises that library's version. A change that comes from an edit this upgrade made, such as
   to a custom widget, is explained by that edit. Read the form itself before explaining a control, label, error or
   accessible name that went away, or a `value` or number of items that changed: that is what a user would lose.
6. Put the updated version of each snapshot whose every change is explained in place. Leave the others as they were, so
   they still fail, and list each unexplained kind with one example and the snapshots that hold it. Update those once
   the user decides.
7. Run the tests once more. Only the failures noted in step 1 of the main skill, and the snapshots left for the user,
   may remain.

Where the app has no tests, or they can't run here, do steps 1 and 2.

## What the tests don't show

Report these, since only the user can check them:

- each stylesheet rule this loop changed, or that matches nothing now, with a page that shows what it styles;
- the end-to-end tests and image snapshots that didn't run;
- each changed `name` of an input where a form is posted natively or read through `FormData`, as
  `ids-change-native-form-field-names` describes, with the v6 and v7 names, since a server outside this repository may
  read it.
