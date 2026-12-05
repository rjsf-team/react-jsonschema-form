import type { SubmitEvent } from 'react';
import {
  additionalKeyId,
  buttonId,
  callWithDeferredThrow,
  deepEquals,
  propertyToPath,
  ROOT_FIELD_PATH,
  replaceEqualDeep,
  fieldPathFromList,
  fieldPathToId,
  fieldPathToList,
  isObject,
  isPlainObject,
  logOnce,
  partId,
  setByPath,
} from '@rjsf/utils';
import type {
  ErrorSchema,
  FieldPath,
  FieldPathList,
  FormContextType,
  GenericObjectType,
  StrictRJSFSchema,
  RJSFValidationError,
  WarningId,
} from '@rjsf/utils';

import isDevelopment from '../isDevelopment.ts';
import { copyAlongPath, getAt, isPathPrefix } from './dataPaths.ts';
import type { FormProps, FormState } from './Form.tsx';
import type { FormRef } from './FormRef.ts';
import {
  applyBlur,
  applyChangeToData,
  applyChangeToErrorsOf,
  applyReset,
  applySubmit,
  applyValidation,
  deriveState,
  freezeFormData,
  isBlurValidated,
  isLiveValidated,
  omitExtraDataOf,
  seedOf,
  settledPaths,
  shareState,
  toEventFormData,
  toFormStatus,
  toIChangeEvent,
  validateFormData,
  withMarksSettled,
} from './formState.ts';
import type { BlurTouch, ExtraDataOmission, FieldBlur, FieldChange } from './formState.ts';
import type { RJSFFormStatus } from './IChangeEvent.ts';
import { keyMoveOf, moveFateOf, movesIn } from './keyMove.ts';
import type { AnnouncedMove, MoveOutcome } from './keyMove.ts';
import { asFieldValue, fieldStateOf, fieldsRendered, tuplesShown, withSwitchUndone } from './uiState.ts';

/** How an operation that calls the consumer's functions runs: a handle method runs it directly, so a throw reaches the
 * method's caller, while a field, which may report from an Effect inside React's commit phase, where a throw from the
 * consumer's `transformChange`, validation callbacks or `onChange` would unmount the form, runs it through
 * `callWithDeferredThrow()`
 */
type Deliver = (operation: () => void) => void;
const deliverToCaller: Deliver = (operation) => operation();

/** Whether a render of the `Form` reads a member that differs between `committed` and `shown`, directly or through
 * `deriveState()`: any but the touched marks, which only `getStatus()` and the events report. A commit that changes
 * none of them, such as a blur that only touches a field, re-renders nothing. The recorded clears count, since the fill
 * a prop change runs in `deriveState()` reads them. Every other member is compared, so one added to the state is never
 * missed
 */
function isRenderedChange(committed: object, shown: object, rendered: object): boolean {
  return Object.keys({ ...shown, ...committed }).some(
    (key) =>
      key !== 'touchedPaths' &&
      Reflect.get(committed, key) !== Reflect.get(shown, key) &&
      // The record of the prop a render took is that render's own, which the snapshot it read does not hold
      (key !== 'controlled' || Reflect.get(committed, key) !== Reflect.get(rendered, key)),
  );
}

/** How many of the latest values a form passed `formData` remembers holding, to tell one its parent stored late */
const REPORTED_LIMIT = 100;

/** Whether `element` takes focus, as a form control or an element with a `tabindex` does. A hidden input, an element
 * the `hidden` attribute hides, a disabled control and an `<a>` with no `href` report a `tabIndex` of 0 all the same,
 * yet `focus()` leaves them unfocused
 *
 * @param element - The element to check
 * @param view - The window of the form, whose `HTMLElement` an element the form holds is an instance of
 * @returns - True if `element` takes focus
 */
function isFocusable(element: Node | null | undefined, view: Window & typeof globalThis): element is HTMLElement {
  return (
    element instanceof view.HTMLElement &&
    element.tabIndex >= 0 &&
    !element.matches(':disabled, input[type="hidden"], [hidden], [hidden] *, a:not([href]):not([tabindex])')
  );
}

/** Focuses `element` where `isFocusable()` allows it, and tells whether focus took. An element that CSS hides, that is
 * `inert` or that sits in a closed `<details>` passes `isFocusable()` yet ignores `focus()`, which no selector can tell,
 * so whether it received focus is observed instead. Its own `focus` event counts, since an element whose focus handler
 * passes focus on, such as a radio group to its checked radio, took it even when focus ends where it already was. The
 * event is caught in the capture phase, ahead of any handler, because a browser skips `focusin` once a `focus` handler
 * has moved focus elsewhere
 *
 * @param element - The element to focus
 * @param view - The window of the form
 * @returns - True if `element` received focus
 */
function takesFocus(element: Node | null | undefined, view: Window & typeof globalThis): boolean {
  if (!isFocusable(element, view)) {
    return false;
  }
  const root = element.getRootNode();
  if (!(root instanceof view.Document || root instanceof view.ShadowRoot)) {
    return false;
  }
  let received = false;
  const onFocus = () => {
    received = true;
  };
  element.addEventListener('focus', onFocus, true);
  element.focus();
  element.removeEventListener('focus', onFocus, true);
  return received || root.activeElement === element;
}

/** The first of `elements` that `matches`, stopping there rather than copying the whole list to search it
 *
 * @param elements - The elements to search, in document order
 * @param matches - Whether an element is the one sought
 * @returns - The first matching element, if any
 */
function findElement<E extends Element>(elements: NodeListOf<E>, matches: (element: E) => boolean): E | undefined {
  for (const element of elements) {
    if (matches(element)) {
      return element;
    }
  }
  return undefined;
}

/** Focuses what an error leads to where neither the element carrying its field's id nor a form control named after the
 * field takes focus: the first element that takes focus inside a widget's wrapper carrying the id, such as a slider's
 * root around its thumb, but none inside a container unless `entersContainer` says to, since an object's or an array's
 * own error is about none of the controls in it. A container is a `<fieldset>`, or any element holding another field,
 * whose id starts with `childPrefix` and isn't one of this field's parts, or holding its own add button, as a theme's
 * `div` group does, empty or not, and a widget's group, holding only other parts, doesn't; and where no element carries
 * the id, the first native input or button standing in for one whose id is a part of the field's, as radio buttons' and
 * checkboxes' are, or, on the way into the field, the first control after the key input that renaming the field was
 * typed into whose id is a part of the field's or a field's inside it, such as an option selector, as under a custom
 * template that draws no group. A part's id, unlike any id that merely starts with the field's, can't be a sibling
 * field's, such as `root_when_year` beside `root_when`, which on the way in only the key input's place keeps out: one
 * rendered before it is passed over, and one after it is reached only when the field holds nothing that takes focus.
 * A field renamed onto a declared property has no key input, so only its parts are searched
 *
 * @param formElement - The form searched
 * @param exact - The element carrying the field's id, if any
 * @param elementId - The field's id
 * @param childPrefix - What the id of a field inside this one starts with: its id and the `idSeparator`
 * @param tried - The elements already tried, which aren't tried again
 * @param view - The window of the form
 * @param entersContainer - Whether a container is searched too, for focus on its way into the field after a rename of
 *   its key rather than an error about the container itself
 */
function focusForId(
  formElement: Element,
  exact: Element | undefined,
  elementId: string,
  childPrefix: string,
  tried: ReadonlySet<Node | null | undefined>,
  view: Window & typeof globalThis,
  entersContainer: boolean,
): void {
  const partPrefix = partId(elementId, '');
  const addId = buttonId(elementId, 'add');
  if (exact) {
    const isContainer = () =>
      exact instanceof view.HTMLFieldSetElement ||
      findElement(
        exact.querySelectorAll('[id]'),
        ({ id }) => id === addId || (id.startsWith(childPrefix) && !id.startsWith(partPrefix)),
      );
    if (entersContainer || !isContainer()) {
      findElement(exact.querySelectorAll('*'), (element) => !tried.has(element) && takesFocus(element, view));
    }
    return;
  }
  const elements = entersContainer ? formElement.querySelectorAll('[id]') : undefined;
  const keyId = additionalKeyId(elementId);
  const keyInput = elements && findElement(elements, ({ id }) => id === keyId);
  if (!elements || !keyInput) {
    findElement(
      formElement.querySelectorAll('input[id], button[id]'),
      // A container's add button stands in for none of its controls, so its own error doesn't focus it either
      (element) =>
        element.id.startsWith(partPrefix) &&
        (entersContainer || element.id !== addId) &&
        !tried.has(element) &&
        takesFocus(element, view),
    );
    return;
  }
  findElement(
    elements,
    (element) =>
      (element.id.startsWith(partPrefix) || element.id.startsWith(childPrefix)) &&
      // Comparing the key input with itself gives 0, so it is passed over too
      keyInput.compareDocumentPosition(element) === view.Node.DOCUMENT_POSITION_FOLLOWING &&
      !tried.has(element) &&
      takesFocus(element, view),
  );
}

/** The props v6's `Form` read and v7's doesn't */
const REMOVED_FORM_PROPS = [
  'extraErrorsBlockSubmit',
  'experimental_defaultFormStateBehavior',
  'experimental_customMergeAllOf',
  'experimental_componentUpdateStrategy',
  'removeEmptyOptionalObjects',
  '_internalFormWrapper',
];

/** Whether `value` is a native promise, from this realm or another, such as an iframe's `fetch()`. Only a promise keeps
 * the form pending: another thenable, such as a query builder, may run its request again on each `then()` call
 */
function isPromise(value: unknown): value is Promise<unknown> {
  return Object.prototype.toString.call(value) === '[object Promise]';
}

/** The model holds the form's state between renders and performs every operation on it. An operation starts from the
 * current state and reads the props once, as it starts, so that everything it computes and reports belongs to one
 * moment.
 */
export function createFormModel<T, S extends StrictRJSFSchema, F extends FormContextType>(
  initialProps: FormProps<T, S, F>,
  initial: FormState<T, S, F>,
  onPendingChange: (isPending: boolean) => void,
) {
  let formElement: HTMLElement | null = null;
  // What operations have made of the form: the store React subscribes to. A render derives what it shows from it and
  // the props, see `deriveState()`, and nothing a render derives is written back
  let published = initial;
  // The store's state as of its last commit that changed a member the `Form` renders from, which is what React reads,
  // so a commit that changed none of them returns React the snapshot it already rendered
  let shown = initial;
  const listeners = new Set<() => void>();
  // What the last commit rendered: its props, the state it showed, and the store's state that state was derived from.
  // Recorded after the commit, so an operation can start from what is on screen
  let committedProps = initialProps;
  let rendered = initial;
  let renderedFrom = initial;
  // The props the store's state was derived under, by the operation that made it
  let publishedProps = initialProps;
  // The state an operation starts from, for the store's and the committed props' present values
  let derivedCache: { props: FormProps<T, S, F>; from: FormState<T, S, F>; state: FormState<T, S, F> } | undefined;
  // The key move of the change a field is sending, see `FormDataAccess.sendMove()`, and what became of the last change
  // that carried one
  let announced: AnnouncedMove | undefined;
  let moved: { move: AnnouncedMove; outcome: MoveOutcome } | undefined;
  // The field whose blur is on its way to the form, what the blur touches and the id the widget reported it with, see
  // `FormDataAccess.sendBlur()`
  let blurring: (FieldBlur & { id: string }) | undefined;
  // The form's option selections and cycle expansions, which live as long as the form, see `createUiState()`
  const { uiState } = initial;
  // A form an `<Activity>` hides is detached as an unmounted one is, the way React asks of hidden content, and drops
  // what reaches it then: a draft a widget flushes from an Effect cleanup, a timer or a file read that finishes late,
  // or a call through a handle kept past the unmount. Reported through the `onChange` of the last render, it would be
  // stored as the data of whichever form replaced this one, or of a form the user cannot see. Detached until the first
  // attachment, since a form first rendered inside a hidden `<Activity>` runs no layout Effect until it is shown
  let isDetached = true;
  let isBothSeedsWarned = false;
  // Development only: the v6 props and calls the form has warned of, by message
  const warned = new Set<string>();
  // Development only: whether the last commit passed `formData`, and whether the form has warned of a change in that
  let wasFormDataPassed = initialProps.formData !== undefined;
  let isOwnershipWarned = false;
  let isEmptyTransformWarned = false;
  // Development only, once per form: a handle call the form dropped because it was detached. A field's change, blur or
  // focus is dropped silently, since a widget flushing a draft from its Effect cleanup is expected to arrive then
  let isDroppedCallWarned = false;
  // The submit event `submit()` last dispatched, which goes no further than this form
  let dispatchedSubmit: Event | undefined;
  // What a throw from the submit `submit()` is running became, for `submit()` to throw it to its own caller: the
  // submit runs inside the event it fires, where the browser would report the throw instead
  let submission: { error?: unknown; isThrown: boolean } | undefined;
  // The data `reset()` was last passed, which seeds every later `reset()` in place of the props' seed
  let resetSeed: { seed: T } | undefined;
  // Set while the form ignores another submit: while `onSubmit` runs, then while the promise it returned is pending.
  // Ignoring it, which TanStack Form leaves to the app's `disabled={!canSubmit}` button, is decided in the submit event,
  // before a render can show the state, such as for two `submit()` calls in one handler
  let pendingSubmit: object | undefined;
  // Every submit attempt the form has had, and how many of them came before the last `reset()`. Kept outside the state,
  // which nothing renders the count from, so counting an attempt commits and re-renders nothing
  let attempts = 0;
  let attemptsBeforeReset = 0;
  // How many times `reset()` has run, so a blur whose `onBlur` reset the form touches nothing in the state it left
  let resets = 0;
  // The status `getStatus()` last handed out, handed out again while the state and the count stand, so repeated reads
  // share the `dirtyFields` it built. Frozen in development, since one reader's mutation would show in every later read
  let lastStatus: { from: FormState<T, S, F>; status: RJSFFormStatus<T> } | undefined;
  const countSubmit = () => {
    attempts += 1;
  };
  const eventOf = (state: FormState<T, S, F>, status?: 'submitted') =>
    toIChangeEvent(state, attempts - attemptsBeforeReset, status);
  const releasePending = () => {
    pendingSubmit = undefined;
    onPendingChange(false);
  };
  // Each warning is limited to once per form rather than by `logOnce()`'s page-wide dedupe, so a form
  // remounted with a `key`, or the next one with the same name, warns again
  const formLabel = () => `Form "${committedProps.id ?? rendered.registry.globalFormOptions.idPrefix}"`;
  const warnOnce = (message: string, id: WarningId) => {
    if (warned.has(message)) {
      return;
    }
    logOnce(`${formLabel()}: ${message}`, { id, dedupe: false });
    warned.add(message);
  };
  const warnDroppedCall = (method: string) => {
    if (!isDevelopment || isDroppedCallWarned) {
      return;
    }
    logOnce(
      `${formLabel()}: \`${method}()\` was called on a form that is hidden by \`<Activity>\` or a \`<Suspense>\` fallback, or has unmounted, and was dropped. React asks that hidden content be treated as unmounted, so the form takes calls again once it is shown. See https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7.x%20upgrade%20guide#a-form-inside-a-hidden-activity`,
      { dedupe: false },
    );
    isDroppedCallWarned = true;
  };

  /** The form's current state, the one an operation starts from: the store's, under the props of the last commit, and
   * the state that commit rendered when the store has not changed since. Derived again only for an operation made
   * since that commit, and shared against what is on screen, so an unchanged member keeps the reference the fields
   * hold.
   */
  const current = (): FormState<T, S, F> => {
    if (published === renderedFrom) {
      return rendered;
    }
    // An operation's result is derived already, under the props it started from
    if (publishedProps === committedProps) {
      return published;
    }
    if (derivedCache?.props !== committedProps || derivedCache.from !== published) {
      const derived = deriveState(committedProps, published);
      derivedCache = {
        props: committedProps,
        from: published,
        state: derived === published ? published : shareState(rendered, derived),
      };
    }
    return derivedCache.state;
  };
  uiState.readFormData((path) => getAt<unknown>(current().formData, path));

  /** Stores the result of an operation, shared against the current state so an unchanged member keeps the reference
   * the fields hold, and publishes it when it changed. Returns what was stored.
   */
  const commit = (next: FormState<T, S, F>) => {
    const start = current();
    const committed = shareState(start, next);
    if (isDevelopment) {
      freezeFormData(committed.formData);
    }
    const reported = committed.controlled?.reported;
    if (reported && !Object.is(reported.at(-1), committed.formData)) {
      reported.push(committed.formData);
      if (reported.length > REPORTED_LIMIT) {
        reported.shift();
      }
    }
    if (committed !== start) {
      published = committed;
      publishedProps = committedProps;
      if (isRenderedChange(committed, shown, rendered)) {
        shown = committed;
      }
      listeners.forEach((listener) => listener());
    }
    return committed;
  };

  /** Runs `apply` on the current state and returns its result. A function of the consumer's that `apply` calls, such as
   * `customValidate`, may issue an operation of its own, which commits before `apply` returns; `apply` then runs once
   * more on top of that, so the result does not put back the data from before the nested operation.
   */
  const settled = <R>(apply: (base: FormState<T, S, F>) => R): R => {
    const before = published;
    const result = apply(current());
    return published === before ? result : apply(current());
  };

  /** The form's data without the fields the schema does not describe, when `omitExtraData` asks for it: what a submit
   * and `validateForm()` act on
   */
  const withExtraDataOmitted = (props: FormProps<T, S, F>) => {
    const { schemaUtils, schema, formData } = current();
    return props.omitExtraData === true
      ? schemaUtils.omitExtraData(schema, formData, fieldStateOf(uiState, schemaUtils))
      : formData;
  };

  /** The window of the form element, whose classes the element and what it holds are instances of: a form rendered
   * into another document, such as an iframe's, is no instance of this window's `HTMLFormElement`
   */
  const formWindow = () => formElement?.ownerDocument.defaultView;

  /** Attempts to focus on the field at `fieldPath`. Converts that path into the id the field renders under, as
   * `fieldPathToId()` does for every field. Then the input element with that id is attempted to be found in the form
   * element. If it is located, then it is focused.
   *
   * @param fieldPath - The `FieldPath` of the field on which to focus
   * @param [entersContainer=false] - Whether a container's controls are focused as well, see `focusForId()`
   */
  const focusField = (fieldPath: FieldPath, entersContainer = false) => {
    const { globalFormOptions } = current().registry;
    const elementId = fieldPathToId(fieldPath, globalFormOptions);
    const view = formWindow();
    if (!formElement || !view) {
      return;
    }
    // A focusable element carrying the id comes first, since one that isn't a form control, such as a slider's thumb, can
    // share the id's name with a hidden input; a group's wrapper carrying it isn't focusable, so its controls are found.
    // A form control named after the field is taken only where it takes focus, since a checkbox that isn't a form
    // control, such as shadcn's, keeps its value in a hidden input named after the field too. A wrapper that isn't
    // focusable and names no focusable form control, such as a slider's root around its thumb or a group of such
    // checkboxes, leads to the focusable element inside it, as `focusForId()` finds it. Each candidate counts only once
    // focus took, so one that ignores `focus()` hands over to the next, and is tried once, though `namedItem()` matches
    // the element carrying the id too and a group's named radios sit inside the wrapper `focusForId()` searches. A
    // field whose own control can't take focus, being disabled or hidden, leaves focus where it is rather than sending
    // it to another field. The search stays inside the form, which another form on the page rendering the same ids
    // would defeat through `getElementById()`, and compares ids as strings, so a property name holding a selector's
    // syntax needs no escaping
    const exact = findElement(formElement.querySelectorAll('[id]'), (element) => element.id === elementId);
    const named = formElement instanceof view.HTMLFormElement ? formElement.elements.namedItem(elementId) : null;
    const namedControls = named instanceof view.RadioNodeList ? Array.from(named) : [named];
    const candidates = new Set([exact, ...namedControls]);
    if (![...candidates].some((element) => takesFocus(element, view))) {
      focusForId(
        formElement,
        exact,
        elementId,
        `${elementId}${globalFormOptions.idSeparator}`,
        candidates,
        view,
        entersContainer,
      );
    }
  };

  /** Attempts to focus on the field associated with the `error`, using the `property` field to compute its path.
   *
   * @param error - The error on which to focus
   */
  const focusOnError = (error: RJSFValidationError) => {
    focusField(fieldPathFromList(propertyToPath(error.property)));
  };

  /** Validates the data `readFormData` returns for a submission or a programmatic validation, committing the errors it
   * reports and calling `onError` with them, or focusing the first one when `focusOnFirstError` asks for it. The data
   * itself is never installed. A detached form only answers: the errors have no form to show them, and
   * `onError` would be the last render's, as a change's `onChange` would be.
   *
   * @param props - The props the operation started with
   * @param readFormData - Returns the form data to validate; read again when the validation runs again, see `settled()`
   * @param [isFormsData=true] - Whether `readFormData` returns the form's own data, with extra data omitted or not
   * @returns - True if the form is valid, false otherwise.
   */
  const runValidation = (props: FormProps<T, S, F>, readFormData: () => T | undefined, isFormsData = true): boolean => {
    const { hasError, next } = settled((base) => {
      const formData = readFormData();
      return applyValidation(base, props, formData, isFormsData ? base.formData : formData);
    });
    if (isDetached) {
      return !hasError;
    }
    const { errors } = commit(next);
    if (!hasError) {
      return true;
    }
    const { focusOnFirstError, onError } = props;
    if (focusOnFirstError) {
      if (typeof focusOnFirstError === 'function') {
        focusOnFirstError(errors[0]);
      } else {
        focusOnError(errors[0]);
      }
    }
    if (onError) {
      onError(errors);
    } else {
      // oxlint-disable-next-line no-console
      console.error('Form validation failed', errors);
    }
    return false;
  };

  /** `change` applied to `base`, with the data the consumer's `transformChange` decides on: the change's own, `base`
   * itself for a refused one, or other data, written over the whole form with no key move after the change's own
   * error moves. The data is decided before anything validates it, so live validation, `customValidate` and
   * `transformErrors` run once, on the data the form keeps. Pure, as `settled()` asks: it may run again on a newer base.
   *
   * @returns - The next state, and for a rewritten change the state the change alone would have left
   */
  const applyEdit = (
    base: FormState<T, S, F>,
    change: FieldChange<T>,
    props: FormProps<T, S, F>,
  ): { next: FormState<T, S, F>; edited?: FormState<T, S, F> } => {
    const isValidated = isLiveValidated(props);
    const switched = applyChangeToData(base, change, props);
    // Applied after the switch, to the data it left, so a parent sending the switch whole can't put the fills back
    const { firstEdit } = change;
    const edited = firstEdit
      ? applyChangeToData(
          switched,
          { ...firstEdit, newValue: getAt<T>(switched.formData, fieldPathToList(firstEdit.fieldPath)) },
          props,
        )
      : switched;
    // A key move can leave data equal to the data before it, such as two equal items swapped, which the store hands
    // back as that data itself. `transformChange` gets a copy of it as `next`, so returning `previous` still refuses it
    const next =
      props.transformChange && change.newKeyOf && Object.is(edited.formData, base.formData)
        ? copyAlongPath(edited.formData, [])
        : edited.formData;
    if (isDevelopment && props.transformChange) {
      // A transform that mutates its arguments writes into data the form holds, which the fields compare by identity,
      // or into the edit's data after its defaults and sanitize were worked out, so in development a mutation throws
      freezeFormData(base.formData);
      freezeFormData(next);
    }
    const returned = props.transformChange ? props.transformChange(next, base.formData) : next;
    if (isDevelopment && returned === undefined && next !== undefined && !isEmptyTransformWarned) {
      logOnce(
        `${formLabel()}: \`transformChange\` returned \`undefined\` for an edit that left the form with data, so the form now holds no data. A function body that does not return on every path does this: return \`next\` to take an edit and \`previous\` to refuse it.`,
        { dedupe: false },
      );
      isEmptyTransformWarned = true;
    }
    if (Object.is(returned, next)) {
      return { next: applyChangeToErrorsOf(edited, base.formData, change, props, isValidated) };
    }
    if (Object.is(returned, base.formData)) {
      return { next: base };
    }
    // Shared against the edit's data first, so a copy that changes nothing of the edit, as `{ ...next }` with a field
    // already upper-cased is, takes it in one walk rather than deriving the whole form's data a second time. An edit
    // that left the data as it was, such as an option switch whose data fits both options, has `next` equal to
    // `previous`, so a copy of either takes it, and only `previous` itself refuses it. A string, number or boolean root
    // has no copy to tell apart, so such an edit's `next` is `previous` and is taken
    const transformed = replaceEqualDeep(edited.formData, returned);
    if (Object.is(transformed, edited.formData)) {
      return { next: applyChangeToErrorsOf(edited, base.formData, change, props, isValidated) };
    }
    // Otherwise a copy of the data before the edit refuses it as that data itself does: shared against it, a copy comes
    // back as it, and the refusal is what undoes the key moves the edit announced
    if (Object.is(replaceEqualDeep(base.formData, transformed), base.formData)) {
      return { next: base };
    }
    // No field made the rewrite, so the errors the fields raised, the root's included, are carried through it as the
    // edit left them. A switch a parent field forwarded is an edit at the switched field, which the rewrite holds as
    // the edit did
    const path = change.switchedFrom?.path ?? fieldPathToList(change.fieldPath);
    const rewrite: FieldChange<T> = {
      newValue: transformed,
      fieldPath: ROOT_FIELD_PATH,
      keepsOwnErrors: true,
      editedPath: path,
      isFieldEdit: change.isFieldEdit,
    };
    // Unvalidated, the change still moves its errors with the keys it moved and settles the fields' own errors, which
    // the rewrite then carries through its one validation
    let withEditErrors = applyChangeToErrorsOf(edited, base.formData, change, props, false);
    // The rewrite moves no key, so the marks the change moved are settled by what the rewrite kept under each key: the
    // clears before its pass, whose fills keep them, and the touched and revealed fields before the validation that
    // hides the errors of the fields they don't reveal
    const move = keyMoveOf(change);
    const fateUnder = (kept: unknown, container: FieldPath) => {
      const at = fieldPathToList(container);
      return moveFateOf(getAt(kept, at), getAt(edited.formData, at), getAt(base.formData, at));
    };
    if (move) {
      const fateOf = fateUnder(transformed, move.container);
      const clearedPaths = settledPaths(withEditErrors.clearedPaths, base.clearedPaths, move.container, fateOf);
      withEditErrors = { ...withEditErrors, clearedPaths };
    }
    let rewrittenData = applyChangeToData(withEditErrors, rewrite, props);
    if (move) {
      const fateOf = fateUnder(rewrittenData.formData, move.container);
      rewrittenData = withMarksSettled(rewrittenData, base, move.container, fateOf);
    }
    const rewritten = applyChangeToErrorsOf(rewrittenData, edited.formData, rewrite, props, isValidated);
    return { next: rewritten, edited };
  };

  /** Applies a change to the field at `fieldPath` with `applyEdit()`, commits the result and reports it through
   * `onChange`, all run the way `deliver` says. A change that throws, from `transformChange` or a validation callback,
   * commits nothing, so the key move it carried is refused.
   *
   * @param newValue - The new value at `fieldPath`
   * @param fieldPath - The `FieldPath` of the change at which to set the formData
   * @param [newErrorSchema] - The new `ErrorSchema` based on the field change
   * @param [id] - The id of the field that caused the change
   * @param [deliver] - How the change runs
   * @param [isFieldEdit] - Whether a field made the change, whose option selections hold for what it leaves; data set
   *        from outside, as `setFieldValue()` sets it, is matched again
   */
  const change = (
    newValue: T | undefined,
    fieldPath: FieldPath,
    newErrorSchema?: ErrorSchema<T>,
    id?: string,
    deliver: Deliver = deliverToCaller,
    isFieldEdit = false,
  ) => {
    if (isDetached) {
      return;
    }
    const props = committedProps;
    const path = fieldPathToList(fieldPath);
    const noted = uiState.takeLearned();
    const learned =
      noted && deepEquals(getAt<unknown>(current().formData, fieldPathToList(noted.path)), noted.data)
        ? noted
        : undefined;
    // A parent field that sends a switch's data at its own path while the switch is being sent, holding the value the
    // switch announced where the switch put it, sends the switch all the same, so it takes the switch as its own change
    // does and the switching field learns what became of it. Only a switch is taken this way: a key move a parent sends
    // another value for is its own change
    const isForwarded = (sent: AnnouncedMove) => {
      const at = fieldPathToList(sent.fieldPath);
      return isPathPrefix(path, at) && Object.is(getAt<unknown>(newValue, at.slice(path.length)), sent.value);
    };
    const move = announced?.fieldPath === fieldPath && Object.is(announced.value, newValue) ? announced : undefined;
    const forwarded = !move && announced?.switchedFrom && isForwarded(announced) ? announced : undefined;
    // Taken by the change it was announced for, so a second change at the path moves nothing again
    const taken = move ?? forwarded;
    if (taken) {
      announced = undefined;
      moved = { move: taken, outcome: { kind: 'refused' } };
    }
    const takenAt = taken && fieldPathToList(taken.fieldPath);
    // A change taken as the switch puts back each key the data held before it, as it held it, for the sanitize to judge
    // against the option switched away from. Keys the switch filled that the data didn't hold keep what it sent
    let value = newValue;
    let putBack: { fieldPath: FieldPath; at: FieldPathList; index: number; held: GenericObjectType } | undefined;
    if (takenAt && taken?.switchedFrom?.held && isPlainObject(taken.value)) {
      const { index, held } = taken.switchedFrom;
      putBack = { fieldPath: taken.fieldPath, at: takenAt, index, held };
      const at = putBack.at.slice(path.length);
      const withHeld = { ...taken.value, ...held };
      value = at.length === 0 ? asFieldValue<T>(withHeld) : setByPath(copyAlongPath(newValue, at), at, withHeld);
    }
    // The selections and expansions under keys the change moves, or under a property it removes, move before it is
    // applied, so the sanitize reads them where the change puts the data; a change the form refuses puts them back
    const fieldChange: FieldChange<T> = {
      newValue: value,
      fieldPath,
      newErrorSchema,
      newKeyOf: move?.newKeyOf,
      newOwnKeyOf: move?.newOwnKeyOf,
      sourceKeyOf: move?.sourceKeyOf,
      clearedKeys: move?.clearedKeys,
      dropsOwnErrors: move?.dropsOwnErrors,
      isAnnouncedMove: move !== undefined,
      isFieldEdit,
    };
    const uiMove = keyMoveOf(fieldChange);
    // A parent that sends a value whole announces none of the moves in it
    let uiMoves = uiMove ? [uiMove] : [];
    if (!uiMove && !taken && isFieldEdit) {
      const { schemaUtils, schema, formData } = current();
      uiMoves = movesIn(newValue, getAt<unknown>(formData, path), path, uiState.containers(), (at) =>
        tuplesShown<T, S, F>(uiState, schemaUtils, schema, formData)(at),
      );
    }
    // The first edit inside a custom field that learned it shows an option of its own is judged as a switch from the
    // listed option there, which the form filled its data under, see `UiState.takeLearned()`. Only an edit inside the
    // field, or a parent sending one at its own path, which changes the field's data: a parent that dropped the edit that
    // learned the option, or a change elsewhere, leaves the note to the next edit that reaches the field, while the field
    // still shows the option, and one the form refuses to the next edit
    // A change that moves the keys the field sits under only moves the note with it. A note whose data was replaced is no
    // longer of the field there
    const learnedAt = learned && isFieldEdit ? fieldPathToList(learned.path) : undefined;
    const movesLearned =
      learnedAt !== undefined &&
      uiMoves.some(({ container }) => {
        const containerPath = fieldPathToList(container);
        return containerPath.length < learnedAt.length && isPathPrefix(containerPath, learnedAt);
      });
    const editsLearned =
      learnedAt !== undefined &&
      !movesLearned &&
      (isPathPrefix(learnedAt, path) ||
        (isPathPrefix(path, learnedAt) &&
          !deepEquals(
            getAt<unknown>(newValue, learnedAt.slice(path.length)),
            getAt<unknown>(current().formData, learnedAt),
          )));
    const relearned = editsLearned ? learned : undefined;
    if (learned && !relearned && uiState.selection(learned.path, learned.list)?.option !== undefined) {
      uiState.learnAgain(learned);
    }
    // The field the note is of may be refilled by a change that leaves it where it is, or moves the note with it
    const staysNoted =
      learned !== undefined && !relearned && (isFieldEdit || !isPathPrefix(path, fieldPathToList(learned.path)));
    const switched =
      putBack ??
      (relearned && learnedAt ? { fieldPath: relearned.path, at: learnedAt, index: relearned.index } : undefined);
    deliver(() => {
      const before = current().formData;
      const unmoved = uiMoves.length > 0 ? uiState.save() : undefined;
      // The field tree before a switch is read under the selections from before it, which the move drops under the keys
      // the switch removes
      let applied = fieldChange;
      if (switched) {
        const oldData = getAt<unknown>(current().formData, switched.at);
        let held: object | undefined = putBack?.held;
        if (!putBack && isPlainObject(oldData)) {
          held = oldData;
        }
        if (held) {
          const shownBefore = withSwitchUndone(
            unmoved ?? uiState.save(),
            switched.fieldPath,
            switched.index,
            oldData,
            putBack ? undefined : relearned?.list,
          );
          const heldKeys = new Set(Object.keys(held));
          applied = {
            ...fieldChange,
            switchedFrom: { path: switched.at, heldKeys, uiState: shownBefore, judgesOnlyFills: !putBack },
          };
        }
        // A switch at or below a custom field whose own option no edit learned yet is also that first edit, which drops
        // what the listed option the field replaces filled
        const learnedData = learnedAt && getAt<unknown>(current().formData, learnedAt);
        if (putBack && relearned && learnedAt && learnedAt.length <= putBack.at.length && isPlainObject(learnedData)) {
          const firstEdit: FieldChange<T> = {
            newValue: asFieldValue<T>(learnedData),
            fieldPath: relearned.path,
            // Stands for the switch's edit, so it reveals no field the user didn't touch
            editedPath: learnedAt,
            isFieldEdit,
            switchedFrom: {
              path: learnedAt,
              heldKeys: new Set(Object.keys(learnedData)),
              uiState: withSwitchUndone(uiState.save(), relearned.path, relearned.index, learnedData, relearned.list),
              judgesOnlyFills: true,
            },
          };
          applied = { ...applied, firstEdit };
        }
      }
      uiMoves.forEach(({ container, newKeyOf }) => uiState.move(container, newKeyOf));
      // A change that throws, from `transformChange` or a validation callback, commits nothing, as a refused one does
      let edit: { isRefused: boolean; edited?: FormState<T, S, F> } = { isRefused: true };
      try {
        const committed = commit(
          settled((base) => {
            const { next, edited } = applyEdit(base, applied, props);
            // `applyEdit()` hands `base` itself back only for an edit `transformChange` refused
            edit = { isRefused: next === base, edited };
            return next;
          }),
        );
        if (isFieldEdit && !edit.isRefused) {
          uiState.edited(fieldPath, (at) => getAt(committed.formData, at));
        }
        // The switching field's selection holds for what the form stored there, as for its own change
        if (forwarded && !edit.isRefused) {
          uiState.edited(forwarded.fieldPath, (at) => getAt(committed.formData, at));
        }
        if (taken && takenAt) {
          const kept = getAt<unknown>(committed.formData, takenAt);
          let outcome: MoveOutcome = { kind: 'taken', kept };
          if (edit.isRefused) {
            outcome = { kind: 'refused' };
          } else if (edit.edited) {
            outcome = { kind: 'rewritten', kept, edited: getAt<unknown>(edit.edited.formData, takenAt) };
          }
          moved = { move: taken, outcome };
        }
        if (unmoved && edit.isRefused) {
          uiState.restore(unmoved);
        } else if (unmoved && edit.edited) {
          // A rewritten move put the items where the rewrite says, which `ArrayField` reads the same way for its rows
          const { edited } = edit;
          uiMoves.forEach(({ container }) => {
            const heldIn = (data: unknown) => getAt<unknown>(data, fieldPathToList(container));
            uiState.settleMove(
              container,
              unmoved,
              moveFateOf(heldIn(committed.formData), heldIn(edited.formData), heldIn(before)),
            );
          });
        }
        // What `transformChange` rewrote at the note's path may be another item's data
        if (staysNoted && !edit.isRefused) {
          const { edited } = edit;
          uiState.refreshLearned((at, notedData) => {
            const kept = getAt<unknown>(committed.formData, at);
            return !edited || deepEquals(kept, getAt<unknown>(edited.formData, at)) ? kept : notedData;
          });
        }
        props.onChange?.(eventOf(committed), id);
      } catch (error) {
        if (unmoved && edit.isRefused) {
          uiState.restore(unmoved);
        }
        throw error;
      } finally {
        if (relearned && edit.isRefused) {
          uiState.learnAgain(relearned);
        }
      }
    });
  };

  /** Keeps the options the form showed for `from`'s data through the extra data an operation omitted from it, as a
   * field's edit keeps them through the data it leaves
   */
  const followOmission = (from: FormState<T, S, F>, committed: FormState<T, S, F>) => {
    if (committed.formData !== from.formData) {
      uiState.followed(
        (at) => getAt(from.formData, at),
        (at) => getAt(committed.formData, at),
      );
    }
  };

  /** What a blurred field does to the form, after the `Form`'s `onBlur`: the field is touched, and any live validation
   * and live omit that the flags ask for on blur run, reported through `onChange` when they changed the data or the
   * errors an `IChangeEvent` carries. A touch alone is not reported; the next event and `getStatus()` carry it. Run
   * through `callWithDeferredThrow()` as a field's change is, since a field may report the blur from an Effect, where a
   * throw from a validation callback or `onChange` would unmount the form.
   *
   * @param id - The unique `id` of the field that was blurred
   * @param [blurred] - The field that was blurred and what its blur touches, when a `SchemaField` reported it
   * @param dataAtBlur - The form's data when the blur reached it, before the `Form`'s `onBlur` ran
   */
  const blur = (id: string, blurred: FieldBlur | undefined, dataAtBlur: T | undefined) => {
    const props = committedProps;
    const { omitExtraData, liveOmit } = props;
    if (isDetached || !(blurred || (omitExtraData === true && liveOmit === 'onBlur') || isBlurValidated(props))) {
      return;
    }
    const start = current();
    let from = start;
    const committed = commit(
      settled((base) => {
        from = base;
        return applyBlur(base, props, blurred && { ...blurred, dataAtBlur });
      }),
    );
    followOmission(from, committed);
    // Only the `IChangeEvent` members count; the validator's own results and the status are not among them
    if ((['formData', 'errors', 'errorSchema'] as const).some((key) => start[key] !== committed[key])) {
      props.onChange?.(eventOf(committed), id);
    }
  };

  /** Validates and submits the form's data, with extra data omitted when `omitExtraData` asks for it, and keeps the form
   * pending while a promise `onSubmit` returned is. While a submit is pending, it only counts the submit, as TanStack
   * Form counts every attempt, and keeps the event from submitting the page
   */
  const submitFromEvent = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    // The event `submit()` dispatched stands in for this form's own submit, so an enclosing form does not get it too
    if (event.nativeEvent === dispatchedSubmit) {
      event.stopPropagation();
    }
    // A detached form drops a submit event that still reaches it, such as one from a `<button form>` outside the
    // `<Activity>` that hides it, as it drops `submit()`
    if (isDetached || event.target !== event.currentTarget) {
      return;
    }
    countSubmit();
    if (pendingSubmit !== undefined) {
      return;
    }
    const props = committedProps;
    // oxlint-disable-next-line typescript/no-deprecated
    const { noValidate } = props;
    // One omission serves the validation and the commit; it is taken again only for data a nested operation changed
    let omission: { from: FormState<T, S, F>; omitted: ExtraDataOmission<T> } | undefined;
    const omitOnce = (base: FormState<T, S, F>) => {
      if (
        !omission ||
        omission.from.formData !== base.formData ||
        omission.from.baseline !== base.baseline ||
        omission.from.schemaUtils !== base.schemaUtils
      ) {
        omission = { from: base, omitted: omitExtraDataOf(base) };
      }
      return omission.omitted;
    };
    const isOmitted = props.omitExtraData === true;
    if (!noValidate && !runValidation(props, () => (isOmitted ? omitOnce(current()).formData : current().formData))) {
      return;
    }
    // There are no errors generated through schema validation, so only the user-provided ones are shown
    let from = current();
    const committed = commit(
      settled((base) => {
        from = base;
        return applySubmit(base, props, isOmitted ? omitOnce(base) : undefined);
      }),
    );
    followOmission(from, committed);
    // Held from before `onSubmit` runs, so a submit it starts before it returns its promise is ignored too
    pendingSubmit = event;
    let submitted: unknown;
    try {
      submitted = props.onSubmit?.(eventOf(committed, 'submitted'), event);
    } finally {
      // A `reset()` in `onSubmit` released this hold, and a submit it started since may hold the form now
      if (pendingSubmit === event) {
        pendingSubmit = undefined;
        if (isPromise(submitted)) {
          holdPending(submitted);
        }
      }
    }
  };

  /** Keeps the form pending until `submitted` settles. The form keeps the promise in its own state rather than awaiting
   * it in a transition, since React holds every transition in the app until all its async ones settle. The copy
   * `finally()` returns rejects with the promise's error and no one handles it, so a rejection is reported as an
   * unhandled rejection, as react-hook-form's and TanStack Form's `handleSubmit` rethrow it, and never reaches an Error
   * Boundary
   */
  const holdPending = (submitted: Promise<unknown>) => {
    pendingSubmit = submitted;
    onPendingChange(true);
    // oxlint-disable-next-line no-void
    void submitted.finally(() => {
      // A `reset()` released the form meanwhile, and a submit since may be pending
      if (pendingSubmit === submitted) {
        releasePending();
      }
    });
  };

  /** `submitFromEvent()`, with a throw from the submit `submit()` is running kept for `submit()` to throw */
  const handleSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    const running = submission;
    submission = undefined;
    try {
      submitFromEvent(event);
    } catch (error) {
      if (!running) {
        throw error;
      }
      running.error = error;
      running.isThrown = true;
    }
  };

  const handle: FormRef<T> = {
    getFormData: () => toEventFormData(current().formData),

    getStatus: () => {
      const state = current();
      const submitCount = attempts - attemptsBeforeReset;
      if (lastStatus?.from !== state || lastStatus.status.submitCount !== submitCount) {
        const status = toFormStatus(state, submitCount);
        if (isDevelopment) {
          Object.freeze(status);
        }
        lastStatus = { from: state, status };
      }
      return lastStatus.status;
    },

    /** Submits through the form element, see `FormRef.submit()`, whose submit event reaches `handleSubmit()`, which
     * submits the data the form holds. While the inputs show that data, the browser's constraint validation checks them
     * first, as for a submit button. While they have yet to show an edit, they describe data the form no longer holds,
     * so the submit event is dispatched without it, and schema validation alone checks the data
     */
    submit: () => {
      if (isDetached) {
        warnDroppedCall('submit');
        return;
      }
      // Returns before `requestSubmit()`, whose constraint validation would show its message and move focus for a
      // submit the form ignores
      if (pendingSubmit !== undefined) {
        countSubmit();
        return;
      }
      const view = formWindow();
      if (!view || !(formElement instanceof view.HTMLElement)) {
        return;
      }
      // Only a `<form>` has `requestSubmit()`, and only inputs that show the stored data describe it, so an element
      // another `tagName` renders, or a form with an edit React has yet to show, gets a submit event dispatched to it
      // instead, which `handleSubmit()` takes without the browser's constraint validation
      const running: { error?: unknown; isThrown: boolean } = { isThrown: false };
      submission = running;
      try {
        if (formElement instanceof view.HTMLFormElement && current().formData === rendered.formData) {
          formElement.requestSubmit();
        } else {
          dispatchedSubmit = new view.SubmitEvent('submit', { bubbles: true, cancelable: true });
          formElement.dispatchEvent(dispatchedSubmit);
        }
      } finally {
        // A submit the browser's constraint validation blocked fires no event to take it
        submission = undefined;
      }
      if (running.isThrown) {
        throw running.error;
      }
    },

    /** Resets the form, see `FormRef.reset()`: re-derives its data from the seed the way an initial render does, makes
     * it the baseline, clears every error and the submit count and tells `onChange`. Called with no seed, it puts the
     * option selections back to the baseline's too. `extraErrors` are the props' and stay.
     */
    reset: (seed?: T) => {
      if (isDetached) {
        warnDroppedCall('reset');
        return;
      }
      // Shape alone can't prove an event, which is enough for a warning that changes nothing
      if (isDevelopment && isObject(seed) && typeof seed.preventDefault === 'function') {
        warnOnce('`reset()` was passed an event.', 'reset-seeded-with-event');
      }
      const props = committedProps;
      const nextReset = seed !== undefined ? { seed } : resetSeed;
      const nextSeed = nextReset ? nextReset.seed : seedOf(props);
      const reset = settled((base) => applyReset(base, props, nextSeed, seed !== undefined));
      // Only once the seed derives: one that throws is not replayed by every later `reset()`, and leaves the options
      // selected and a pending submit pending
      if (seed === undefined) {
        uiState.resetSelections(reset.baselineUiState.selections);
      }
      const committed = commit(reset);
      resetSeed = nextReset;
      attemptsBeforeReset = attempts;
      resets += 1;
      // A promise that never settles would otherwise keep the form ignoring submits until it remounts
      if (pendingSubmit !== undefined) {
        releasePending();
      }
      props.onChange?.(eventOf(committed));
    },

    /** Sets the value of the field at `fieldPath`, see `FormRef.setFieldValue()`. The dotted form splits on `.`
     * only, so it cannot express an array index as a number or a property name containing a dot. Pass a
     * `FieldPathList` for either: an item of an array wants the numeric index, since that is what makes a cleared item
     * resolve to `null` rather than `undefined`.
     */
    setFieldValue: (fieldPath: string | FieldPathList, newValue?: unknown) => {
      if (isDetached) {
        warnDroppedCall('setFieldValue');
        return;
      }
      let path = fieldPath;
      if (typeof path === 'string') {
        // `''` is the documented spelling of the root; splitting it would name a property called `''` instead
        path = path === '' ? [] : path.split('.');
      }
      const targetFieldPath = fieldPathFromList(path);
      change(
        asFieldValue<T>(newValue),
        targetFieldPath,
        undefined,
        fieldPathToId(targetFieldPath, current().registry.globalFormOptions),
      );
    },

    validateForm: () => {
      const props = committedProps;
      return runValidation(props, () => withExtraDataOmitted(props));
    },

    validateFormWithFormData: (formData?: T) => runValidation(committedProps, () => formData, false),

    validate: (formData: T | undefined) => validateFormData(committedProps, current(), formData),

    focusOnError,
  };

  return {
    /** The callback ref of the form element. React detaches it, with `null`, while an `<Activity>` hides the form as
     * well as when the form unmounts, and attaches it again when the form is shown, so a handle kept past the unmount
     * does not hold the form's DOM
     */
    setFormElement: (element: HTMLElement | null) => {
      formElement = element;
    },
    focusField,
    /** Calls `send` with `fieldPath` as the path of the blur it sends and `touches` as what it touches, unless a field
     * this one holds has named the same blur already, see `FormDataAccess.sendBlur()`
     */
    sendBlur: (id: string, fieldPath: FieldPath, touches: BlurTouch, send: () => void, replaces = false) => {
      const previous = blurring;
      if (
        previous !== undefined &&
        !replaces &&
        previous.id === id &&
        isPathPrefix(fieldPathToList(fieldPath), fieldPathToList(previous.fieldPath))
      ) {
        send();
        return;
      }
      // A blur named by a field elsewhere, as one a parent's `onBlur` causes for another field before it sends its
      // own, is kept for the blur that named it, which reaches the form once this one has
      blurring = { fieldPath, touches, id };
      try {
        send();
      } finally {
        blurring = previous;
      }
    },
    sendMove: (move: AnnouncedMove, send: () => void) => {
      announced = move;
      try {
        send();
      } finally {
        if (announced === move) {
          announced = undefined;
        }
      }
      // `undefined` for a change that never reached the form at the move's path, which a custom parent field kept
      const outcome = moved?.move === move ? moved.outcome : undefined;
      moved = undefined;
      return outcome;
    },
    /** The latest value at `path`: an edit made since the form last rendered included */
    readField: <D>(path: FieldPath) => getAt<D>(current().formData, fieldPathToList(path)),
    readRenderedField: <D>(path: FieldPath) => getAt<D>(rendered.formData, fieldPathToList(path)),
    uiState,
    getSnapshot: () => shown,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    /** The setup of the layout Effect that attaches the form; what it returns is the cleanup. React runs that cleanup
     * when the form unmounts and when an `<Activity>` hides it, and React asks that hidden content be treated as
     * unmounted, so a hidden form drops what reaches it as an unmounted one does, until it is shown again.
     */
    attached: () => {
      isDetached = false;
      return () => {
        isDetached = true;
      };
    },
    /** Called from an insertion Effect of every commit of the form, the `Handoff` rendered first inside the form
     * element, with what it rendered: its props, the state it showed and the store's state that was derived from. React
     * runs every insertion Effect of a commit before any of its layout Effects, and before the layout cleanups of the
     * fields the commit removes, which come after it in the tree, so a command from either starts from that commit's
     * props; a layout Effect would run after those and leave them the previous commit's.
     * Only recorded, for the operations that start from it; nothing is published, since the render already shows it.
     */
    committed: (nextProps: FormProps<T, S, F>, derived: FormState<T, S, F>, from: FormState<T, S, F>) => {
      const isPropTaken = derived.controlled !== rendered.controlled;
      committedProps = nextProps;
      rendered = derived;
      renderedFrom = from;
      derivedCache = undefined;
      // What a render makes of `formData` depends on the values passed before it, so a store holding marks no render
      // read is brought along with each commit that took the prop. Derived later from the latest props alone, it would
      // put back an edit an earlier commit replaced, once the parent passes the value from before that edit again
      if (isPropTaken && published !== from) {
        published = current();
        publishedProps = nextProps;
      }
      // Only a commit of the store's latest snapshot: an operation made since the render began has left data the
      // selections already hold for, which a render of the data before it would release
      if (from === shown) {
        uiState.rendered((at) => getAt(derived.formData, at));
        // A field the schema no longer reaches has gone rather than been hidden, so its type selector's type goes too
        const rendersField = fieldsRendered<T, S, F>(
          uiState,
          derived.schemaUtils,
          derived.retrievedSchema,
          derived.formData,
        );
        uiState.dropFallbackTypes((at) => at.length > 0 && !rendersField(at));
      }
    },
    /** Warns, once, that both `formData` and `initialFormData` were passed, naming the one the form takes. Called
     * after the commit that passed them, in development only
     */
    warnIfBothSeedsPassed: (formData: T | undefined, initialFormData: T | undefined) => {
      if (isBothSeedsWarned || formData === undefined || initialFormData === undefined) {
        return;
      }
      logOnce(
        `${formLabel()}: \`formData\` and \`initialFormData\` were both passed. \`formData\` is the form's data and \`initialFormData\` is ignored. Pass one of them.`,
        { id: 'form-data-both-seeds', dedupe: false },
      );
      isBothSeedsWarned = true;
    },
    /** Warns, once each, of props written for v6 that the form now reads as off or not at all. Called after each
     * commit, in development only
     */
    warnIfV6Props: (props: FormProps<T, S, F>) => {
      // Widened, since the props' type has none of these
      const passed: Readonly<Record<string, unknown>> = { ...props };
      for (const name of ['liveValidate', 'liveOmit']) {
        if (typeof passed[name] === 'boolean') {
          warnOnce(`boolean \`${name}\` is read as off.`, 'live-validate-boolean');
        }
      }
      for (const name of REMOVED_FORM_PROPS) {
        if (passed[name] !== undefined) {
          warnOnce(`\`${name}\` is no longer read.`, 'removed-form-prop');
        }
      }
      if (props.uiSchema?.['ui:rootFieldId'] !== undefined) {
        warnOnce('`ui:rootFieldId` is no longer read.', 'ui-root-field-id-removed');
      }
    },
    /** Warns, once, that the form went from being passed `formData` to being passed none, or the reverse, as React
     * warns of an input that changes between controlled and uncontrolled. Called after each commit, in development only
     */
    warnIfOwnershipChanged: (formData: T | undefined) => {
      const isPassed = formData !== undefined;
      if (isPassed === wasFormDataPassed) {
        return;
      }
      wasFormDataPassed = isPassed;
      if (isOwnershipWarned) {
        return;
      }
      logOnce(
        `${formLabel()}: \`formData\` ${isPassed ? 'was passed after a render that passed none, and replaced the data the form owned' : 'became `undefined`, so the form owns the data it has from here on'}. Pass it on every render, rendering the form once the data has loaded, or pass \`initialFormData\` alone.`,
        { id: 'form-data-ownership-changed', dedupe: false },
      );
      isOwnershipWarned = true;
    },
    handle,
    handleSubmit,
    /** Cancels a click on the pending submit button, see `Form`, after calling the app's `onClick`, even when it
     * throws, since the browser would otherwise run its constraint validation for the submit the form ignores. The
     * click counts as a submit attempt unless the app's `onClick` made one itself, such as through `submit()`. A form
     * that is no longer pending takes the click, as it takes any submit then: one a `reset()` in that `onClick`
     * released, or whose promise settled before React rendered the button again. `isStatusPending` is whether the
     * button is pending in React's form status, which holds the form whatever the model holds
     */
    cancelPendingClick: <E extends { preventDefault: () => void }>(
      event: E,
      onClick: ((event: E) => void) | undefined,
      isStatusPending: boolean,
    ) => {
      const attemptsBefore = attempts;
      try {
        onClick?.(event);
      } finally {
        if (pendingSubmit !== undefined || isStatusPending) {
          event.preventDefault();
          if (!isDetached && attempts === attemptsBefore) {
            countSubmit();
          }
        }
      }
    },
    handleChange: (value: T | undefined, path: FieldPath, errors?: ErrorSchema<T>, id?: string) =>
      change(value, path, errors, id, callWithDeferredThrow, true),
    // A detached form drops a blur or a focus as it drops a change: its handlers are those of the last render
    handleBlur: (id: string, data: unknown) => {
      if (isDetached) {
        return;
      }
      const props = committedProps;
      const blurred = blurring;
      // Taken by this blur, so one that `onBlur` causes names its own field
      blurring = undefined;
      const dataAtBlur = blurred && current().formData;
      const resetsAtBlur = resets;
      // Before the blur reads the state, so it validates an edit `onBlur` makes instead of reverting it
      callWithDeferredThrow(() => props.onBlur?.(id, data));
      callWithDeferredThrow(() => blur(id, resets === resetsAtBlur ? blurred : undefined, dataAtBlur));
    },
    handleFocus: (id: string, data: unknown) => {
      if (isDetached) {
        return;
      }
      const props = committedProps;
      callWithDeferredThrow(() => props.onFocus?.(id, data));
    },
  };
}
