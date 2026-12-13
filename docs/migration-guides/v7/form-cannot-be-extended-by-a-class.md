---
title: A class can no longer extend Form
description: '`Form` was a class component that your own class could extend to override its methods, and is now a function component, so `class AppForm extends Form` throws as its file loads. Write a function component that renders `Form`, and move each override to a prop.'
packages: ['@rjsf/core']
uses: [form]
schema: []
affects: [code]
related: [form-ref-is-a-formref-handle, form-omit-extra-data-method-removed]
codemod: form-props
---

## Detect

- `extends Form` on a class in your code, where `Form` comes from `@rjsf/core`.
- The page or a test fails as it loads with `TypeError: Class extends value #<Object> is not a constructor or null`.
- The type checker reports `TS2507`, with a message that ends in `is not a constructor function type.`, on the class.

## Change

Write a function component under the same name that renders `Form` with the props it is given. They include `ref`, so the component's own `ref` still reaches the form:

```diff
-class AppForm extends Form {
-  focusOnError(error) {
-    openSection(error.property);
-  }
-}
+const openError = (error) => openSection(error.property);
+const AppForm = (props) => (
+  <Form {...props} focusOnFirstError={props.focusOnFirstError === true ? openError : props.focusOnFirstError} />
+);
```

In TypeScript, the name is also no longer a class type, so a ref typed with it fails the type check. `useRef<AppForm>(null)` reports `'AppForm' refers to a value, but is being used as a type here. Did you mean 'typeof AppForm'?` (TS2749), and `useRef<InstanceType<typeof AppForm>>(null)` reports a message with `does not satisfy the constraint 'abstract new (...args: any) => any'.` (TS2344). Type either as `FormRef<MyData>`, with `FormRef` imported from `@rjsf/core` and your form-data type in place of `MyData`.

Move each thing the class overrode to what does that job now:

| Your class overrides                        | Use                                                                                                                                                                                                                                                                                                                                                   |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `onChange`, to change or refuse an edit     | [`transformChange`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/form-props#transformchange), see [Refusing or rewriting an edit moves from onChange to transformChange](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/refuse-or-rewrite-edits-in-transform-change.md)                                                                                                                                                  |
| `onChange`, `onBlur`, `onFocus`             | The prop of that name, with a handler that does the class's work and calls the one in the props                                                                                                                                                                                                                                                       |
| `onSubmit`                                  | The `onSubmit` prop for work on valid data, and an element around the `Form` for work on every submit                                                                                                                                                                                                                                                 |
| `validate`                                  | [`customValidate`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/form-props#customvalidate) or [`transformErrors`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/form-props#transformerrors)                                                                                                                                                                                                        |
| `validateFormWithFormData`                  | `customValidate` or `transformErrors` for a check that blocks a submit, and [`onError`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/form-props#onerror) for work on a failed one. `validateForm()` called this method, and up to v6.11.0 so did every submit, while `Form` never calls one you put on the ref's handle                                                     |
| `focusOnError`                              | [`focusOnFirstError`](https://rjsf-team.github.io/react-jsonschema-form/docs/api-reference/form-props#focusonfirsterror) with your function, where the form sets that prop. Call `focusOnError(error)` on the form's ref for what `super.focusOnError(error)` did. Where your code calls `focusOnError()` on your component's ref, give that handle your function too, with `useImperativeHandle()` |
| `omitExtraData`                             | Coming from v6.11.0 or earlier, your own trimming in the `onSubmit` handler. For calls on a ref, see [The Form omitExtraData() instance method is removed](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/form-omit-extra-data-method-removed.md)                                                                                                                                                  |
| `render` or `renderErrors`                  | Markup around the `Form`, or a template such as [`ErrorListTemplate`](https://rjsf-team.github.io/react-jsonschema-form/docs/advanced-customization/custom-templates#errorlisttemplate)                                                                                                                                                                                                             |
| `reset`, `submit` or another ref method     | A ref of your own on the `Form`, and `useImperativeHandle()` for the handle your component's callers get                                                                                                                                                                                                                                              |
| `state`, `setState()` or a lifecycle method | [A ref to Form holds a FormRef handle](https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/form-ref-is-a-formref-handle.md) for the state, and an Effect or an event handler for the rest                                                                                                                                                                                                               |

A callback your component sets replaces the one its callers pass. Where they may pass it too, as they may `onSubmit`, `customValidate` or `transformErrors`, call theirs from yours and keep what it returns.

Three of the replacements in the table run at another time than the method did:

- An overridden `onChange` got `(newValue, path, newErrorSchema, id)` for the changed field, before the form applied the edit. The prop gets `(event, id)` once the edit is applied, with the whole form's data in `event.formData`, so read the field from there. It also runs on a `reset()` and, under `liveOmit` or `liveValidate` set to `onBlur`, on a blur that changes the data or the errors. The method ran on neither. Where the class passed a changed value on to the form's own `onChange`, use `transformChange`.
- An overridden `onSubmit` got every submit before validation, while the prop runs only once the data is valid. Put work for every submit on an element around the `Form`, in `onSubmitCapture`, which runs before the form's own handler. Where the class also stopped the event from reaching an outer form, call `stopPropagation()` in that element's `onSubmit`, since in `onSubmitCapture` it would keep the event from the `Form` too. Leave the work itself out of `onSubmit`, which a `submit()` on the ref right after an edit doesn't reach.
- Up to v6.11.0, a form with the `omitExtraData` prop trimmed its data with the overridden method. v6.11.1 already trimmed by the schema, as `Form` does now, so coming from it, keep the prop and drop the override. Coming from an earlier version, leave the prop out and trim in your `onSubmit` handler. Where validation has to see the trimmed data, trim in `transformChange`, and trim the data you pass the form too.

## Verify

- The file loads, and each page that renders the component shows the form.
- A `ref` on the component still reaches the methods your code calls.
- What the class did on an invalid submit still happens on one.
- The submitted data has the keys it had before.
