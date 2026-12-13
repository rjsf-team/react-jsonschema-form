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

In TypeScript, the name is also no longer a type, so a ref typed with it, such as `useRef<AppForm>(null)`, reports `'AppForm' refers to a value, but is being used as a type here. Did you mean 'typeof AppForm'?` (TS2749). Type it as `FormRef<MyData>`, with `FormRef` imported from `@rjsf/core` and your form-data type in place of `MyData`.

Move each thing the class overrode to what does that job now:

| Your class overrides                        | Use                                                                                                                                                                                                                                                                                                                                                   |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `onChange`, to change or refuse an edit     | [`transformChange`](../../api-reference/form-props.md#transformchange), see [Refusing or rewriting an edit moves from onChange to transformChange](./refuse-or-rewrite-edits-in-transform-change.md)                                                                                                                                                  |
| `onChange`, `onBlur`, `onFocus`             | The prop of that name, with a handler that does the class's work and calls the one in the props                                                                                                                                                                                                                                                       |
| `onSubmit`                                  | The `onSubmit` prop for work on valid data, and an element around the `Form` for work on every submit                                                                                                                                                                                                                                                 |
| `validate`                                  | [`customValidate`](../../api-reference/form-props.md#customvalidate) or [`transformErrors`](../../api-reference/form-props.md#transformerrors)                                                                                                                                                                                                        |
| `focusOnError`                              | [`focusOnFirstError`](../../api-reference/form-props.md#focusonfirsterror) with your function, where the form sets that prop. Call `focusOnError(error)` on the form's ref for what `super.focusOnError(error)` did. Where your code calls `focusOnError()` on your component's ref, give that handle your function too, with `useImperativeHandle()` |
| `omitExtraData`                             | Coming from v6.11.0 or earlier, your own trimming in the `onSubmit` handler. For calls on a ref, see [The Form omitExtraData() instance method is removed](./form-omit-extra-data-method-removed.md)                                                                                                                                                  |
| `render` or `renderErrors`                  | Markup around the `Form`, or a template such as [`ErrorListTemplate`](../../advanced-customization/custom-templates.md#errorlisttemplate)                                                                                                                                                                                                             |
| `reset`, `submit` or another ref method     | A ref of your own on the `Form`, and `useImperativeHandle()` for the handle your component's callers get                                                                                                                                                                                                                                              |
| `state`, `setState()` or a lifecycle method | [A ref to Form holds a FormRef handle](./form-ref-is-a-formref-handle.md) for the state, and an Effect or an event handler for the rest                                                                                                                                                                                                               |

A callback your component sets replaces the one its callers pass. Where they may pass it too, as they may `onSubmit`, `customValidate` or `transformErrors`, call theirs from yours and keep what it returns.

Two of the replacements in the table run at another time than the method did:

- An overridden `onSubmit` got every submit before validation, while the prop runs only once the data is valid. Put work for every submit on an element around the `Form`: in `onSubmitCapture`, which runs before the form's own handler, or in `onSubmit` where the class stopped the event from reaching an outer form.
- Up to v6.11.0, a form with the `omitExtraData` prop trimmed its data with the overridden method. v6.11.1 already trimmed by the schema, as `Form` does now, so coming from it, keep the prop and drop the override. Coming from an earlier version, leave the prop out and trim in your `onSubmit` handler. Where validation has to see the trimmed data, trim in `transformChange`, and trim the data you pass the form too.

## Verify

- The file loads, and each page that renders the component shows the form.
- A `ref` on the component still reaches the methods your code calls.
- What the class did on an invalid submit still happens on one.
- The submitted data has the keys it had before.
