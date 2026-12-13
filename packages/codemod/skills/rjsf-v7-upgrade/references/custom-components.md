# Custom components

v7 decides once per field who draws its label, description, required marker, help and errors, and hands the decision to
the template, the field and the widget as a `presentation` plan. A v6 component that decides for itself now draws some
of them twice or not at all, or leaves its control without an accessible name, mostly with no type error or run-time
warning. One component often meets several entries that depend on each other, so this loop works by component, not by
entry. It covers the entries whose `uses` lists `custom-fields`, `custom-widgets`, `custom-templates` or `custom-theme`.

## Loop

1. List the app's components. They are the values of `fields`, `widgets` and `templates`, on a `Form`, in `withTheme()`
   or in a theme object; a component given to `ui:field`, `ui:widget` or a `ui:` template key; and a field named by a
   schema's `$id` that is a key of `fields`. For each, note:
   - its kind, each key it is registered under, and whether that key is a built-in's, such as `RadioWidget`;
   - the themes it is used with;
   - which of the label, description, required marker, help and errors its JSX draws;
   - the RJSF components it renders itself, from `registry` or an import, and whether it passes their props one by one
     or spreads them.

   Compare each one copied from a v6 built-in with v7's version, in the `src` folder of the installed package. Where the
   app changed little, offer the user to use the built-in with that change instead of patching the copy, and ask about
   all of them at once. One they replace takes only the entries for the change it keeps.

2. For each kind the app has, read once the entries kept in step 4 of the main skill whose `uses` has that kind,
   leaving out those `types.md` has finished, and match each one's _Detect_ against all the components of that kind
   together. A component takes the entries that match it and the report's entries for its file. A `BaseInputTemplate`
   is registered as a template but handed a widget's props and plan, so match the `custom-widgets` entries against it
   too, even where step 4 ruled them out because the app has no widget of its own.
3. Decide who draws each part before editing. Read `display-label-raw-errors-hide-label-deprecated` first, which says
   which helper replaces each v6 prop, then the entry for the kind:
   - template: `field-template-reads-the-presentation-plan`;
   - widget or `BaseInputTemplate`: `widget-reads-the-presentation-plan`, then, for a widget,
     `widget-under-built-in-key-takes-its-declaration` under a built-in's key, or
     `unregistered-widget-component-takes-theme-default-label` with no key;
   - field: `custom-field-draws-own-label-and-description`;
   - theme: `presentation-declares-description-order`, and the entries for the widgets and templates in it.

   Prefer the helpers, which follow the plan in every theme. Declare a part in the `presentation` prop only where the
   component can't follow the plan, such as a third-party input that always draws its own label. Keep what the user saw
   under v6, and ask them where two ways to draw a part would look different.

4. Edit the templates first, since a `FieldTemplate` wraps every other component, then the fields, then the widgets.
   Apply all of a component's entries together:
   - one that passes props one by one needs each prop its entries add, such as those a `FieldTemplate` forwards to
     `WrapIfAdditionalTemplate`;
   - one that spreads its leftover props onto a DOM element takes those same props out first, or React warns about them.
5. Check each component as below, under each theme it is used with, then check each entry's _Verify_.

## Check that each part is drawn once

Render the same field with the component and with the theme's built-in, and expect the same counts, not 1: an `anyOf`
selector, for one, repeats the title in its options. In a test, with Testing Library:

```tsx
// `ignore` skips text a theme hides, such as the second copy of the label in a MUI outline
const drawn = (text: RegExp) =>
  screen.queryAllByText(text, { ignore: 'script, style, [aria-hidden="true"], [aria-hidden="true"] *' }).length;

function parts(props = {}) {
  const { unmount } = render(
    <Form
      schema={{
        type: 'object',
        properties: { probe: { type: 'string', title: 'Probe title', description: 'Probe description' } },
      }}
      validator={validator}
      showErrorList={false}
      extraErrors={{ probe: { __errors: ['Probe error'] } }}
      {...props}
    />,
  );
  const counts = {
    label: drawn(/^Probe title/),
    description: drawn(/Probe description/),
    error: drawn(/Probe error/),
    named: screen.queryAllByRole('textbox', { name: /Probe title/ }).length,
  };
  unmount();
  return counts;
}

const builtIn = parts();
expect(builtIn.named).toBeGreaterThan(0); // at 0, a control with no name passes too
expect(parts({ widgets: { MyWidget }, uiSchema: { probe: { 'ui:widget': 'MyWidget' } } })).toEqual(builtIn);
```

- Use the theme package's own `Form`, inside the providers the app gives it, so that `parts()` is the built-in. Change
  `type` and the role to the component's.
- For a template, pass `templates: { FieldTemplate: MyFieldTemplate }` and no `uiSchema`.
- For a field, pass `fields: { MyField }` and `'ui:field': 'MyField'`. One that only wraps a built-in field can count no
  label: `custom-field-draws-own-label-and-description` says what v6 drew for it, and how to declare its label and
  description the template's. Ask the user before adding a label the app didn't show.
- Keep `named`: a widget can draw one label that names nothing. Where the built-in's is 0, correct the role, or, for an
  input that has none, such as a date or a password, or a component whose role isn't the built-in's, count
  `screen.queryAllByLabelText(/Probe title/)` in its place.
- Run both sides again with `'ui:hideError': true`, where no error may show, and with an `anyOf` whose option holds the
  component, where the field above draws the description and errors.
- A component meant to draw less or more than the built-in differs there and nowhere else.

Where the app has no tests, render the same fields on a page, compare them by eye, and check the control's name in the
browser's accessibility panel. List a component that neither a test nor a page renders in the summary as unchecked.

## Rules

- Never remove a duplicate with CSS, or by emptying the schema's title or description. Make one part stop drawing it.
- A component that hands an RJSF one its `presentation` along with `hideLabel`, `displayLabel` or `rawErrors` follows
  `custom-field-draws-own-label-and-description`, whatever its own kind.
- Change the component and how it is registered, not the app's schemas or data. Where an entry's _Change_ edits those too,
  report it as `schema-audit.md` does, and make that edit only if the user asks.
