import type { FieldPathList, RJSFValidationError, ValidationData } from '@rjsf/utils';

import type { EventFormData, RJSFFormStatus } from './IChangeEvent.ts';

/** Public methods exposed by a Form ref.
 * Commands read and write Form's latest stored value, edits made earlier in the same tick included. Use event handlers
 * for user actions, or Effects for synchronization after prop changes: the form takes the props of a commit before any
 * layout Effect of that commit runs, and before the layout cleanup of any field the commit removes, so a command issued
 * from one, a widget's or a sibling's, starts from them. A sibling the commit removes is the exception: React runs its
 * cleanup before it reaches the form, so a command from it starts from the props of the commit before. A form
 * that has unmounted, or that an `<Activity>` hides, which React asks to
 * be treated alike, drops changes, `reset()` and `submit()`, and its validation methods return their result without
 * calling `onError`.
 */
export interface FormRef<T = unknown> {
  /** Reads the latest stored value. Treat the result as read-only. An edit can be visible here before the inputs
   * update.
   */
  getFormData(): EventFormData<T>;
  /** Submits the form through its element, before this returns: schema validation checks the stored value and
   * `onSubmit` or `onError` is called. When the inputs show the stored value, the browser's constraint validation
   * checks them first, as for a submit button, and an input it rejects blocks the submit. After an edit React has yet
   * to show, the inputs describe data the form no longer holds, so schema validation alone checks the value. An
   * element another `tagName` renders has no `requestSubmit()`, so it gets a submit event dispatched to it, which skips
   * the browser's constraint validation as well. An error `onSubmit`, `onError` or a validation callback throws comes
   * out of this call, as it does from the other methods. While a promise `onSubmit` returned is pending, it only
   * counts the submit in the status's `submitCount`. Called from `onSubmit` after a `reset()`, or before the
   * browser has finished the submit `onSubmit` or `onError` was called for, it skips the browser's constraint
   * validation too. Called from a submit's `onError`, it submits a changed value, but the value that failed only
   * once more, and only after a render has passed the form new props.
   */
  submit(): void;
  /** Reads the form's status: whether its latest stored value differs from the baseline, where, and how many submits
   * have reached the form. A prop change that re-derives the data, such as a new `schema` filling in a default, moves
   * the baseline with it and calls no `onChange`, so after one this can differ from the status the last `IChangeEvent`
   * carried. Every call returns the same object until the form's state changes, which a blur or new errors can do
   * while the status stays equal, so treat it as read-only and compare its members rather than the object; in
   * development it is frozen.
   */
  getStatus(): RJSFFormStatus<T>;
  /** Clears the validation errors and the submit count, and resets the data to `seed` with the schema's defaults filled
   * in, the way the initial render derives it, reporting the result through `onChange`. That data becomes the baseline
   * the form is clean against. Pass the data a save stored, from the handler or action that saved it, so the form is
   * clean again without remounting. `seed` replaces the props' seed for every later `reset()`. Called with nothing, it
   * seeds the form from the data the last `reset(seed)` passed, or else from the props' `formData`, or else
   * `initialFormData`. The option an `anyOf`/`oneOf` field shows goes back with the data: called with nothing, to
   * the one the last `reset(seed)` left it on, or else the one a form mounting on the seed shows, while `reset(seed)`
   * keeps the option the user picked where `seed`'s data still fits it. It also ends a pending submit, so the form
   * takes a submit again even if the promise `onSubmit` returned never settles.
   */
  reset(seed?: T): void;
  /** Sets the value of the field at `fieldPath`, either a dotted path or a `FieldPathList`. Use `''` or `[]` for the
   * root. Passing `undefined` clears the field.
   */
  setFieldValue(fieldPath: string | FieldPathList, newValue?: unknown): void;
  /** Validates the current value, applies omitExtraData when enabled, calls onError for invalid data, and returns
   * the result immediately.
   */
  validateForm(): boolean;
  /** Validates the given `formData` without making it the form's data, calling `onError` as a submission would.
   *
   * @returns - True if the form is valid, false otherwise.
   */
  validateFormWithFormData(formData?: T): boolean;
  /** Runs the validator over `formData` against the form's schema and returns the raw errors without touching form
   * state
   */
  validate(formData: T | undefined): ValidationData<T>;
  /** Moves focus to the field the given error belongs to */
  focusOnError(error: RJSFValidationError): void;
}
