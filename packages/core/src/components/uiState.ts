import {
  CONST_KEY,
  constrainsValue,
  deepEquals,
  DEFAULT_KEY,
  fieldPathFromList,
  fieldPathToList,
  getByPath,
  getDiscriminatorFieldFromSchema,
  getOptionSelectorSchema,
  getOptionSelectorValue,
  getPrefixLength,
  getRenderedOptionSchema,
  isValidOption,
  getXxxOfOptions,
  guessType,
  isConstantOptionList,
  isObject,
  isSchemaObject,
  optionPlace,
  PROPERTIES_KEY,
  REQUIRED_KEY,
  ROOT_FIELD_PATH,
  setByPath,
  toFieldPath,
} from '@rjsf/utils';
import type {
  FieldPath,
  FieldPathList,
  FormContextType,
  FormFieldState,
  SchemaUtilsType,
  StrictRJSFSchema,
} from '@rjsf/utils';

import { isPathPrefix } from './dataPaths.ts';
import type { ReportedOption } from './fields/ShownOptionContext.ts';
import { movedPath, movedPaths } from './keyMove.ts';
import type { KeyMove, MoveFate } from './keyMove.ts';
import type { SchemaTypeName } from './schemaTypeName.ts';

/** The option selected for a field's option list, and the field's data it holds for, see `useOptionSelection()` */
export interface OptionSelection {
  readonly index: number;
  /** Which pick of the user's the selection was made by, unique within the form: a field observes every pick by it,
   * since picking the selected option again shows it where the data showed another
   */
  readonly pick: number;
  /** The field's data as the form last rendered it under the selection, or as the last change since left it. Empty once
   * the form rendered other data, which the selection is then only the preference in matching
   */
  readonly holdsFor: readonly unknown[];
  /** The data the selection was picked or recorded for, empty once an edit changed its discriminator value: that value
   * keeps the selection where the option accepts it, so an edit elsewhere in the field doesn't switch it to an option
   * pinning the value, while an edit to the discriminator does
   */
  readonly madeFor: readonly unknown[];
  /** The property the options are told apart by, if any, which says whether an edit changed the value `madeFor` holds */
  readonly discriminator?: string;
  /** Whether an edit to a property of the object's own that the options can disagree about was made since the form
   * last rendered: the data it leaves is matched again
   */
  readonly isReleased: boolean;
  /** The option a custom field showed at `index` that the list doesn't hold there: one it offers beyond the list or in
   * place of one it hides, which the omit applies in place of the list's
   */
  readonly option?: unknown;
  /** The indexes of the listed options the custom field showing `option` doesn't offer, which the data is matched
   * without, as the field shows them
   */
  readonly hidden?: readonly number[];
}

/** The key a field's option list is stored under: the list's place in the root schema, which each option's place
 * (`getValidationTarget()`'s pointer) ends in, so a condition that swaps the list the field offers starts the choice
 * over and finds the old one again when it swaps back, and a schema that changes the list in place keeps it. A list
 * holding options at other places than their own index in it, as a merge handing back an option as written does, is
 * keyed by all of their places instead, an option a merge of lists built by those of the options it was built from,
 * see `optionPlace()`, so a pick made in it isn't read as an index into another list
 *
 * @param options - The options, each retrieved for the field's data
 * @param rootSchema - The root schema
 * @returns - The key, empty for a list with no place in the root
 */
export function optionListKey<S extends StrictRJSFSchema>(options: readonly S[], rootSchema: S): string {
  const places = options.map((option) => optionPlace<S>(option, rootSchema));
  const first = places.find((place) => place !== '');
  if (first === undefined) {
    return '';
  }
  const list = first.slice(0, first.lastIndexOf('/'));
  // A boolean option has no place, so it sits nowhere else
  return places.every((place, index) => place === '' || place === `${list}/${index}`) ? list : places.join(' ');
}

/** The option `selection` holds a field at for `formData`, see `shownOption()`, -1 for a cleared one where the
 * data holds no `discriminator` value, or one no option pins that the selected option matches the data with, see
 * `matchesOption()`, or no option does, or one the selection was made for, see `OptionSelection.madeFor`, that the
 * selected option matches. A value only one other option pins switches to that option where the selection was not made
 * for it; undefined where the data is matched again
 *
 * @param schemaUtils - The schema utilities to retrieve a selector written as a `$ref` with
 * @param selection - The stored selection, if any
 * @param options - The options, each retrieved for `formData`
 * @param formData - The field's data
 * @param [discriminator] - The property the options are told apart by, if any
 * @param [holds=false] - Whether an edit below the field is being made
 * @returns - The index of the option the selection holds, if it holds
 */
export function heldOption<T, S extends StrictRJSFSchema, F extends FormContextType>(
  schemaUtils: SchemaUtilsType<T, S, F>,
  selection: OptionSelection | undefined,
  options: readonly S[],
  formData: T | undefined,
  discriminator?: string,
  holds = false,
): number | undefined {
  if (
    selection === undefined ||
    selection.index >= options.length ||
    !((holds && !selection.isReleased && selection.holdsFor.length > 0) || isHeldFor(selection, formData))
  ) {
    return undefined;
  }
  if (discriminator === undefined) {
    return selection.index;
  }
  const value: unknown = getByPath(formData, discriminator);
  const pins = (option: S | undefined) => pinsValue<T, S, F>(schemaUtils, option, discriminator, value);
  if (value === undefined || pins(options[selection.index])) {
    return selection.index;
  }
  const matches = (option: S | undefined, isShown = false) =>
    matchesOption<T, S, F>(schemaUtils, option, formData, discriminator, isShown);
  const isMadeFor = selection.madeFor.some((data) => deepEquals(getByPath(data, discriminator), value));
  if (isMadeFor && matches(options[selection.index], true)) {
    return selection.index;
  }
  const pinning = options.findIndex(pins);
  if (pinning >= 0) {
    // Only an edit to the discriminator switches to the option pinning its value: data the selection was made for that
    // the option doesn't match is matched again
    return !isMadeFor && options.findLastIndex(pins) === pinning ? pinning : undefined;
  }
  // A value no option pins, as a user retyping one leaves it on the way, names another option only where that option
  // matches the data and the selected option doesn't, as a `pattern`, a `not` or a `false` tells them
  return matches(options[selection.index], true) ||
    !options.some((option, at) => at !== selection.index && matches(option))
    ? selection.index
    : undefined;
}

/** Whether `option` matches `formData` as `getFirstMatchingOption()` matches it: on the declarations of the
 * `discriminator` as written, which a precompiled validator holds functions for, where they can tell it from others,
 * else on the data's `discriminator` value alone where the option declares it. One that doesn't is matched on the data
 * as a whole, or, where it is the option shown and a field of its own is invalid, on the value alone, as matching
 * scores it, its `required`s left out. No option, as a cleared selection names, matches none
 *
 * @param schemaUtils - The schema utilities to match with
 * @param option - The option, retrieved for the field's data
 * @param formData - The field's data
 * @param discriminator - The property the options are told apart by
 * @param isShown - Whether the option is the one shown, whose half-filled field is no sign it rejects the value
 * @returns - Whether the option matches the data
 */
function matchesOption<T, S extends StrictRJSFSchema, F extends FormContextType>(
  schemaUtils: SchemaUtilsType<T, S, F>,
  option: S | undefined,
  formData: T | undefined,
  discriminator: string,
  isShown: boolean,
): boolean {
  if (option === undefined) {
    return false;
  }
  const value: unknown = getByPath(formData, discriminator);
  const selector = getOptionSelectorSchema<S>(option, discriminator, (written) => written);
  // A declaration constraining nothing but the type takes any value of it, which the option's other keywords, such as an
  // `anyOf` of `required`, needn't be asked about
  if (
    selector !== undefined &&
    !Object.keys(selector).some(constrainsValue) &&
    (selector.type === undefined ||
      [selector.type]
        .flat()
        .some((type) => type === guessType(value) || (type === 'integer' && Number.isInteger(value))))
  ) {
    return true;
  }
  // Tried before a `true` option, which matches anything, so the index says whether it matches
  const matchesData = (data: unknown) =>
    schemaUtils.getFirstMatchingOption(asFieldValue<T>(data), [option, true as unknown as S], discriminator) === 0;
  // An option declaring the discriminator is asked about its value alone, so a half-filled field of its own, which
  // another option doesn't declare, doesn't switch away from it mid-edit
  const valueAlone = setByPath({}, discriminator, value, true);
  if (selector) {
    return matchesData(valueAlone);
  }
  const matchesWhole = matchesData(formData);
  // A boolean option holds no field of its own to be half-filled
  if (matchesWhole || !isShown || typeof option === 'boolean') {
    return matchesWhole;
  }
  // One declaring none can still reject the value, through a `not`, `additionalProperties` or `propertyNames`. Where,
  // as matching scores it, without the `required`s and `dependencies` names the data leaves unmet, it rejects the data
  // without the value too, a field of its own is invalid, so it is asked whether it takes the value alone. A field
  // holding nothing, or what the form starts the option with, such as a list's `minItems` rows or a `default`, is not
  // half-filled, even where the option rejects it, so with nothing else filled in it switches as the value is rejected.
  // Once a field it declares is filled in, those are checked beside it, since one the option rejects, such as an
  // untouched `minItems` row, is still invalid as the edited field turns valid.
  // shortcut: one rejecting the value only beside another of its fields, as a `dependencies` entry or `maxProperties`
  // can, keeps the form while that field is invalid, and any field still holding a start it rejects, and switches as
  // they turn valid; telling that apart needs the validator's errors for the option, which a precompiled one doesn't give
  // shortcut: one rejecting `{}` or what the form starts it with, as `minProperties` can, is kept while only data beside
  // its fields is filled in, such as a `default` of a property the object declares beside its options; telling that
  // apart needs `holdsDeclaredKey()`, which `@rjsf/utils` keeps internal
  // shortcut: a `ui:initialValue` the option's field starts with reads as filled in, since the option's defaults are
  // computed without the uiSchema, which no caller of `heldOption()` holds
  const { [discriminator]: _, ...withoutValue } = formData as Record<string, unknown>;
  const start: unknown = schemaUtils.getDefaultFormState(option);
  const filled = Object.fromEntries(
    Object.entries(withoutValue).filter(
      ([key, field]) => !isEmptied(field) && !deepEquals(field, getByPath(start, [key])),
    ),
  );
  if (Object.keys(filled).length === 0) {
    return false;
  }
  const rootSchema = schemaUtils.getRootSchema();
  const validator = schemaUtils.getValidator();
  const meets = (data: unknown) => isValidOption<S, F>(validator, option, data, rootSchema, true);
  const holdsOwnField = Object.keys(option.properties ?? {}).some((key) => Object.hasOwn(filled, key));
  return !meets(holdsOwnField ? withoutValue : filled) && meets(valueAlone);
}

/** Whether `value` holds nothing a user filled in: a cleared list row holds `null`, a cleared nested field leaves its key
 * behind, and loaded data can hold an empty list or string
 *
 * @param value - A field's data
 * @returns - Whether it is `undefined`, `null`, `''`, or a list or object, not a `File` or `Date`, holding only those
 */
function isEmptied(value: unknown): boolean {
  return (
    value === undefined ||
    value === null ||
    value === '' ||
    ((Array.isArray(value) || isObject(value)) && Object.values(value).every(isEmptied))
  );
}

/** Whether `option`'s `discriminator` property pins `value`, read as `findSelectedOptionInXxxOf()` reads it. No option,
 * as a cleared selection names, pins none
 *
 * @param schemaUtils - The schema utilities to retrieve a selector written as a `$ref` with
 * @param option - The option, retrieved for the field's data
 * @param discriminator - The property the options are told apart by
 * @param value - The data's value for the property
 * @returns - Whether the option's selector holds the value by its `default`, `const` or `enum`
 */
export function pinsValue<T, S extends StrictRJSFSchema, F extends FormContextType>(
  schemaUtils: SchemaUtilsType<T, S, F>,
  option: S | undefined,
  discriminator: string,
  value: unknown,
): boolean {
  if (option === undefined) {
    return false;
  }
  const selector = getOptionSelectorSchema<S>(option, discriminator, (written) =>
    schemaUtils.retrieveSchema(written, asFieldValue<T>(value)),
  );
  if (selector === undefined) {
    return false;
  }
  const constValue: unknown = getByPath(selector, CONST_KEY);
  return (
    deepEquals(getByPath(selector, DEFAULT_KEY, constValue), value) ||
    (selector.enum?.some((entry) => deepEquals(entry, value)) ?? false)
  );
}

/** Whether `option`'s `discriminator` property pins a value, see `getOptionSelectorValue()`. One pinning none fits data
 * holding no value for it
 */
function pinsSomeValue<T, S extends StrictRJSFSchema, F extends FormContextType>(
  schemaUtils: SchemaUtilsType<T, S, F>,
  option: S,
  discriminator: string,
): boolean {
  const selector = getOptionSelectorSchema<S>(option, discriminator, (written) => schemaUtils.retrieveSchema(written));
  return getOptionSelectorValue<S>(selector) !== undefined;
}

/** The option the form shows for `data` among `schema`'s options at `fieldPath`, which no `SchemaField` renders: the
 * one the form's selection holds, as `useShownOption()` reads it, else the closest match for the data. With a
 * `discriminator`, the option `findSelectedOptionInXxxOf()` picks until a selection is made, and then the option shown
 * where it pins the data's value, see `pinsValue()`, so the cells follow the selector among options sharing the value
 * and an edit in them records the option they show, or, where no option pins it, the option `shownOption()` shows, as
 * `MultiSchemaField` shows it. Data holding no discriminator value, or one no other option names, shows the option a
 * selection holds for it, see `heldOption()`, so clearing and retyping a discriminator cell keeps the cells, and data
 * holding no value with none held shows the option matched where it pins no value, see `pinsSomeValue()`, as does
 * data holding a value no option pins, with none selected, where that option takes it, see `matchesOption()`, or, where
 * it declares no discriminator, takes the value alone. Undefined for options of constants, which a select renders, or
 * where a discriminated field shows an option not pinning a value another option pins
 */
export function shownSelection<T, S extends StrictRJSFSchema, F extends FormContextType>(
  schemaUtils: SchemaUtilsType<T, S, F>,
  schema: S,
  xxx: 'anyOf' | 'oneOf',
  data: T | undefined,
  fieldPath: FieldPath,
  uiState: UiStateReader,
  discriminator?: string,
): { options: S[]; list: string; index: number; isSwitch?: boolean } | undefined {
  const value: unknown = discriminator === undefined ? undefined : getByPath(data, discriminator);
  const options = retrievedOptionsOf<T, S, F>(schemaUtils, schema, data);
  if (!options) {
    return undefined;
  }
  const list = optionListKey<S>(options, schemaUtils.getRootSchema());
  const selection = uiState.selection(fieldPath, list);
  if (discriminator === undefined) {
    return { options, list, index: shownOption<T, S, F>(schemaUtils, selection, options, data) };
  }
  const held = heldOption<T, S, F>(schemaUtils, selection, options, data, discriminator);
  if (held !== undefined) {
    return held < 0 ? undefined : { options, list, index: held, isSwitch: held !== selection?.index };
  }
  if (value === undefined) {
    // As the selector shows it, so its cells render beside the selector and an edit in them records it
    const index = shownOption<T, S, F>(schemaUtils, selection, options, data, discriminator);
    return pinsSomeValue<T, S, F>(schemaUtils, options[index], discriminator) ? undefined : { options, list, index };
  }
  if (selection === undefined) {
    // The option the cells show before any pick, so an edit records it, as `SchemaField` records the option it shows
    const found = schemaUtils.findSelectedOptionInXxxOf(schema, discriminator, xxx, data);
    const at = options.findIndex((option) => deepEquals(option, found));
    if (at >= 0) {
      return { options, list, index: at };
    }
    // A value no option pins shows the option matched where it pins none and takes the value, as data holding none
    // does, so the data its cells leave reopens under it. One declaring no discriminator is also asked about the value
    // alone, as one declaring it is, so a field of its own left empty or half-typed doesn't hide its cells, while one
    // chosen by the `required` it keeps, declaring no `properties`, still shows for data filling them in
    const matched = shownOption<T, S, F>(schemaUtils, selection, options, data, discriminator);
    const option = options[matched];
    const rootSchema = schemaUtils.getRootSchema();
    const takesValue =
      matchesOption<T, S, F>(schemaUtils, option, data, discriminator, false) ||
      (getOptionSelectorSchema<S>(option, discriminator, (written) => written) === undefined &&
        isValidOption<S, F>(
          schemaUtils.getValidator(),
          option,
          setByPath({}, discriminator, value, true),
          rootSchema,
          true,
        ));
    return takesValue && !pinsSomeValue<T, S, F>(schemaUtils, option, discriminator)
      ? { options, list, index: matched }
      : undefined;
  }
  const index = shownOption<T, S, F>(schemaUtils, selection, options, data, discriminator);
  const pins = (option: S) => pinsValue<T, S, F>(schemaUtils, option, discriminator, value);
  return pins(options[index]) || !options.some(pins) ? { options, list, index } : undefined;
}

/** The option a field shows for `formData`. With no `selection`, the option `getClosestMatchingOption()` picks. A
 * selection holds for the data in its `holdsFor`, and, while `holds` says an edit is being made below the field, for
 * any data unless the selection is released. Other data, from outside the field or from an edit to a property of the
 * object's own that the options can disagree about, is matched again, with the selection preferred where it fits the
 * data as well as any other option. Data holding a value for the declared `discriminator` shows the selected option
 * where it pins that value, or no option pins it and the selected option matches the data, see `matchesOption()`, or
 * none does, or the selection was made for that value and the option matches it, and the option pinning it where only
 * one does and the selection was not made for it, and is matched again otherwise: the discriminator names the option,
 * so an edit to it is a switch, while a pick among options sharing the value, as a merge of lists builds them from one
 * option, stands as it does among undiscriminated options.
 *
 * @param schemaUtils - The schema utilities to match with
 * @param selection - The stored selection, if any
 * @param options - The options, each retrieved for `formData`
 * @param formData - The field's data
 * @param [discriminator] - The property the options are told apart by, if any
 * @param [holds=false] - Whether an edit below the field is being made, which keeps a selection it did not release
 *        whatever the data
 * @returns - The index of the option shown, -1 when there are none
 */
export function shownOption<T, S extends StrictRJSFSchema, F extends FormContextType>(
  schemaUtils: SchemaUtilsType<T, S, F>,
  selection: OptionSelection | undefined,
  options: readonly S[],
  formData: T | undefined,
  discriminator?: string,
  holds = false,
): number {
  if (options.length === 0) {
    return -1;
  }
  return (
    heldOption<T, S, F>(schemaUtils, selection, options, formData, discriminator, holds) ??
    schemaUtils.getClosestMatchingOption(formData, [...options], selection?.index ?? -1, discriminator)
  );
}

/** `options` with the option of a custom field's own that `selection` holds in place of the one it hides there, see
 * `OptionSelection.option`
 */
export function withOptionInPlace<S extends StrictRJSFSchema>(
  selection: OptionSelection | undefined,
  options: readonly S[],
): readonly S[] {
  return selection !== undefined &&
    isSchemaObject<S>(selection.option) &&
    selection.index >= 0 &&
    selection.index < options.length
    ? options.with(selection.index, selection.option)
    : options;
}

/** `shownOption()` among `options` as the custom field whose option of its own `selection` holds shows them: that
 * option in place of the one it hides at the selection's index and the others it hides left out, see
 * `OptionSelection.hidden`, so the data never matches one the field doesn't offer. One it offers past the list is
 * matched ahead of them where `withOwn` asks, and left out otherwise
 *
 * @returns - The index in `options` of the option shown, the selection's own index where its option of its own is,
 *   -1 when there are none
 */
export function shownListedOption<T, S extends StrictRJSFSchema, F extends FormContextType>(
  schemaUtils: SchemaUtilsType<T, S, F>,
  selection: OptionSelection | undefined,
  options: readonly S[],
  formData: T | undefined,
  discriminator?: string,
  holds = false,
  withOwn = false,
): number {
  const own = selection?.option;
  if (selection === undefined || selection.index < 0 || !isSchemaObject<S>(own)) {
    return shownOption<T, S, F>(schemaUtils, selection, options, formData, discriminator, holds);
  }
  const hidden = new Set(selection.hidden);
  // The index in `options` each option the field shows stands for
  const shownAt = [
    ...(selection.index >= options.length && withOwn ? [selection.index] : []),
    ...options.flatMap((_option, at) => (at === selection.index || !hidden.has(at) ? [at] : [])),
  ];
  const ownAt = shownAt.indexOf(selection.index);
  const shown = shownOption<T, S, F>(
    schemaUtils,
    // An option past the list left out is preferred as one past those matched, as `shownOption()` reads it
    { ...selection, index: ownAt < 0 ? shownAt.length : ownAt },
    shownAt.map((at) => (at === selection.index ? own : options[at])),
    formData,
    discriminator,
    holds,
  );
  return shown < 0 ? -1 : shownAt[shown];
}

/** The selection once an edit left `data` at its field, made for no data once the edit changed its discriminator
 * value, so the value it leaves names its option. One that holds for no data, or that the edit released, is left as it
 * is, so the data the edit leaves is matched again
 */
function heldAfterEdit(selection: OptionSelection, data: unknown): OptionSelection {
  if (selection.holdsFor.length === 0 || selection.isReleased) {
    return selection;
  }
  const { discriminator } = selection;
  const isValueKept =
    discriminator === undefined ||
    selection.holdsFor.some((held) => deepEquals(getByPath(held, discriminator), getByPath(data, discriminator)));
  return { ...selection, holdsFor: [data], madeFor: isValueKept ? selection.madeFor : [] };
}

const EMPTY_SCHEMA: StrictRJSFSchema = Object.freeze({});

/** The empty schema a field renders a boolean option as, one object for every render, so that retrieving it reuses the
 * memos keyed on the schema rather than parsing a new one each time
 */
function emptySchema<S extends StrictRJSFSchema>(): S;
function emptySchema(): StrictRJSFSchema {
  return EMPTY_SCHEMA;
}

/** `options`, each retrieved for `formData` */
function retrieveEach<T, S extends StrictRJSFSchema, F extends FormContextType>(
  schemaUtils: SchemaUtilsType<T, S, F>,
  options: readonly S[],
  formData: T | undefined,
): S[] {
  return options.map((option) =>
    schemaUtils.retrieveSchema(isSchemaObject<S>(option) ? option : emptySchema<S>(), formData),
  );
}

/** The options of a field whose retrieved schema is `view`, each retrieved for `formData`, constants included;
 * undefined where it offers none. An `AnyOfField` or `OneOfField` named through `ui:field` renders these
 */
export function retrievedOptionListOf<T, S extends StrictRJSFSchema, F extends FormContextType>(
  schemaUtils: SchemaUtilsType<T, S, F>,
  view: S,
  formData: T | undefined,
): S[] | undefined {
  const options = getXxxOfOptions<S>(view)?.options;
  return options && retrieveEach<T, S, F>(schemaUtils, options, formData);
}

/** The options of a field whose retrieved schema is `view`, each retrieved for `formData`; undefined where it offers
 * none, or only constants, which a select renders instead. `SchemaField` retrieves the options it renders with this,
 * where its `uiSchema` lets them render; the sanitize walk, which reads no `uiSchema`, takes them as rendered wherever
 * there are any
 */
export function retrievedOptionsOf<T, S extends StrictRJSFSchema, F extends FormContextType>(
  schemaUtils: SchemaUtilsType<T, S, F>,
  view: S,
  formData: T | undefined,
): S[] | undefined {
  const options = getXxxOfOptions<S>(view)?.options;
  return !options || isConstantOptionList<S>(options)
    ? undefined
    : retrieveEach<T, S, F>(schemaUtils, options, formData);
}

/** Whether `keyword` of an option, with `value`, can tell data apart by what it holds at `property`. `properties` and
 * `required` can only where they name the property; any other keyword that constrains the value, such as
 * `minProperties` or `not`, reads the object whole, and one that constrains nothing, `type` included since an edit to a
 * property leaves the data the object it was, reads nothing
 */
function keywordReads(keyword: string, value: unknown, property: string): boolean {
  if (keyword === PROPERTIES_KEY) {
    return !isObject(value) || Object.hasOwn(value, property);
  }
  if (keyword === REQUIRED_KEY) {
    return !Array.isArray(value) || value.includes(property);
  }
  return constrainsValue(keyword);
}

/** Whether `options` can disagree about the object's `property`: whether one of them has a keyword that can tell data
 * apart by what it holds there, so an edit to the property may be a choice between them. Undefined is an edit to the
 * object as a whole
 */
export function optionsMayDisagreeAbout<S extends StrictRJSFSchema>(
  options: readonly S[],
  property: string | number | undefined,
): boolean {
  return (
    typeof property !== 'string' ||
    options.some((option) => Object.entries(option).some(([keyword, value]) => keywordReads(keyword, value, property)))
  );
}

function isHeldFor(selection: OptionSelection, data: unknown): boolean {
  return selection.holdsFor.some((held) => deepEquals(held, data));
}

/** A value of the form's data, which a run-time path keeps `unknown`, in the type a field's `onChange` hands over and
 * the schema utilities take it as. The overload is the one trust point that the caller passes what the field at that
 * path holds, the promise a field's own `onChange` makes.
 */
export function asFieldValue<V>(value: unknown): V | undefined;
export function asFieldValue(value: unknown): unknown {
  return value;
}

/** The fields `uiState` shows, as the schema utilities' walks read them: the option each field shows and the cycles
 * the user expanded, and, given the answer, which objects draw their Optional Data Controls beside their options
 *
 * @param uiState - The form's option selections and cycle expansions
 * @param schemaUtils - The schema utilities the form renders with
 * @param [editedPath] - The path of the edit being made, whose field and the fields above it keep their selections, as
 *        they do when the form renders the edit
 * @param [drawsControlsBesideOptions] - Where the form's fields draw the controls, passed in by the caller so this
 *        module needn't import `SchemaField`, which imports it
 * @param [fallbackType] - The type the fallback UI shows at a field it renders, passed in for the same reason
 * @param [rendersArrayWidget] - Whether `ArrayField` renders a field as one widget, passed in for the same reason
 * @returns - The field state
 */
export function fieldStateOf<T, S extends StrictRJSFSchema, F extends FormContextType>(
  uiState: UiStateReader,
  schemaUtils: SchemaUtilsType<T, S, F>,
  editedPath?: FieldPathList,
  drawsControlsBesideOptions?: FormFieldState<S>['drawsControlsBesideOptions'],
  fallbackType?: FormFieldState<S>['fallbackType'],
  rendersArrayWidget?: FormFieldState<S>['rendersArrayWidget'],
): FormFieldState<S> {
  const rootSchema = schemaUtils.getRootSchema();
  const holds = (fieldPath: FieldPath) =>
    editedPath !== undefined && isPathPrefix(fieldPathToList(fieldPath), editedPath);
  /** The option of its own a custom field shows in place of the listed one at `index`, where it shows it: the stored
   * selection's, or before any pick or edit the one `UiState.shown()` records, which the data is matched preferring
   */
  const showingOwn = (fieldPath: FieldPath, list: string, options: S[], formData: unknown, discriminator?: string) => {
    const stored = uiState.selection(fieldPath, list);
    const own = stored ? undefined : uiState.shown(fieldPath, list);
    const selection: OptionSelection | undefined =
      stored ?? (own && { ...own, pick: 0, holdsFor: [], madeFor: [], isReleased: false });
    const option = selection?.option;
    if (!selection || !isSchemaObject<S>(option)) {
      return undefined;
    }
    const index = shownListedOption<T, S, F>(
      schemaUtils,
      selection,
      options,
      asFieldValue<T>(formData),
      discriminator,
      holds(fieldPath),
      true,
    );
    return index === selection.index ? { index, option } : undefined;
  };
  return {
    ...(drawsControlsBesideOptions && { drawsControlsBesideOptions }),
    ...(fallbackType && { fallbackType }),
    ...(rendersArrayWidget && { rendersArrayWidget }),
    selectedOption: (fieldPath, options, formData, discriminator) => {
      const list = optionListKey<S>(options, rootSchema);
      const stored = uiState.selection(fieldPath, list);
      // Before any pick or edit, an option of its own the custom field shows is read at its place among the listed
      // options, as the field renders it
      const own = stored ? undefined : showingOwn(fieldPath, list, options, formData, discriminator);
      return own && own.index < options.length
        ? own.index
        : shownListedOption<T, S, F>(
            schemaUtils,
            stored,
            options,
            asFieldValue<T>(formData),
            discriminator,
            holds(fieldPath),
          );
    },
    customOption: (fieldPath, options, formData, discriminator) =>
      showingOwn(fieldPath, optionListKey<S>(options, rootSchema), options, formData, discriminator)?.option,
    isExpanded: (fieldPath) => uiState.isExpanded(fieldPath),
  };
}

/** A walk of the fields the form renders for `formData`, shown or hidden: `reach()` gives the schema and data of the
 * field at a path, with no schema where the form renders none there, and `shownBy()` the options a field offers and the
 * one it shows. Under an `anyOf`/`oneOf`, the option followed is the one the field shows, the user's pick among them,
 * where `findFieldInSchema()` alone would take the one the data matches best. Each path prefix is walked once, however
 * many of the paths asked about share it
 */
function fieldWalk<T, S extends StrictRJSFSchema, F extends FormContextType>(
  uiState: UiStateReader,
  schemaUtils: SchemaUtilsType<T, S, F>,
  schema: S,
  formData: T | undefined,
) {
  const fieldState = fieldStateOf<T, S, F>(uiState, schemaUtils);
  // The schema and data found at each path prefix walked
  const reached = new Map<FieldPath, { parent: S | undefined; data: unknown }>();
  const shownBy = (at: FieldPath, field: S, data: unknown) => {
    const fieldData = asFieldValue<T>(data);
    const view = schemaUtils.retrieveSchema(field, fieldData);
    const xxxOf = getXxxOfOptions<S>(view);
    const options = xxxOf && retrievedOptionsOf<T, S, F>(schemaUtils, view, fieldData);
    const discriminator = getDiscriminatorFieldFromSchema<S>(view);
    const shown = options ? fieldState.selectedOption(at, options, data, discriminator) : -1;
    // A custom field's option of its own is the one its fields render in, in place of the listed one at `shown`
    const own = options && shown >= 0 ? fieldState.customOption?.(at, options, data, discriminator) : undefined;
    return { view, xxxOf, options, shown, own };
  };
  const reach = (path: FieldPathList) => {
    let parent: S | undefined = schema;
    let data: unknown = formData;
    let at = ROOT_FIELD_PATH;
    for (const key of path) {
      const next = toFieldPath(key, at);
      const known = reached.get(next);
      if (known) {
        ({ parent, data } = known);
      } else if (isSchemaObject<S>(parent)) {
        const fieldData = asFieldValue<T>(data);
        const { view, xxxOf, options, shown, own } = shownBy(at, parent, data);
        const option = own ?? options?.[shown];
        let holder = view;
        if (xxxOf && options) {
          // The shown option alone, which `findFieldInSchema()` then can't match the data against another for
          holder = { ...view, [xxxOf.key]: [option] };
          Reflect.deleteProperty(holder, 'discriminator');
        }
        const stubIn = (taker: S) => {
          const stub = taker.properties?.[key];
          return isSchemaObject<S>(stub) ? stub : undefined;
        };
        // A key `additionalProperties: true` lets in is no field to `findFieldInSchema()`, yet the form renders it, from
        // the stub retrieving puts in `properties` of the field taking the extra keys: the object's, which only knows
        // the shown option when told, or, where that option offers options in turn, the option's own (see
        // `getRenderedOptionSchema()`). Retrieved only for a key no field is found for, since each is a walk of its own
        // shortcut: options nested below it match the data, not the user's pick, as in `findFieldInSchema()`
        parent =
          schemaUtils.findFieldInSchema(holder, [key], fieldData).field ??
          (isSchemaObject<S>(option)
            ? ((own ? undefined : stubIn(schemaUtils.retrieveSchema(parent, fieldData, false, shown))) ??
              stubIn(schemaUtils.retrieveSchema(getRenderedOptionSchema<S>(view, option), fieldData)))
            : stubIn(view));
        data = getByPath(data, [key]);
        reached.set(next, { parent, data });
      } else {
        parent = undefined;
        break;
      }
      at = next;
    }
    return { at, parent, data };
  };
  return { reach, shownBy };
}

/** Whether the form still renders a field at a path for `formData`, shown or hidden, see `fieldWalk()`
 *
 * @param uiState - The form's option selections and cycle expansions
 * @param schemaUtils - The schema utilities the form renders with
 * @param schema - The retrieved root schema
 * @param formData - The form's data
 * @returns - Whether a field is rendered at a given path
 */
export function fieldsRendered<T, S extends StrictRJSFSchema, F extends FormContextType>(
  uiState: UiStateReader,
  schemaUtils: SchemaUtilsType<T, S, F>,
  schema: S,
  formData: T | undefined,
): (path: FieldPathList) => boolean {
  const { reach } = fieldWalk<T, S, F>(uiState, schemaUtils, schema, formData);
  return (path) => reach(path).parent !== undefined;
}

/** Whether the field at a path shows a tuple for `formData`, see `fieldWalk()`
 *
 * @param uiState - The option selections to read the data under
 * @param schemaUtils - The schema utilities the form renders with
 * @param schema - The root schema
 * @param formData - The data to read
 * @returns - Whether a tuple is shown at a given path
 */
export function tuplesShown<T, S extends StrictRJSFSchema, F extends FormContextType>(
  uiState: UiStateReader,
  schemaUtils: SchemaUtilsType<T, S, F>,
  schema: S,
  formData: T | undefined,
): (path: FieldPathList) => boolean {
  const { reach, shownBy } = fieldWalk<T, S, F>(uiState, schemaUtils, schema, formData);
  // An option offering options of its own renders them at the same path
  const showsTuple = (at: FieldPath, field: S, data: unknown): boolean => {
    const { view, options, shown, own } = shownBy(at, field, data);
    const option = own ?? options?.[shown];
    return (
      getPrefixLength<S>(view) > 0 ||
      (isSchemaObject<S>(option) && showsTuple(at, getRenderedOptionSchema<S>(view, option), data))
    );
  };
  return (path) => {
    const { at, parent, data } = reach(path);
    return isSchemaObject<S>(parent) && showsTuple(at, parent, data);
  };
}

/** Which option the field at a path shows for `formData`, see `fieldWalk()`: the key of the list it offers, see
 * `optionListKey()`, with the option's index in it, or nothing for a field offering none. Two readings of a path that
 * differ are of a field under another option, or offering another list
 *
 * @param uiState - The option selections to read the data under
 * @param schemaUtils - The schema utilities the form renders with
 * @param schema - The root schema
 * @param formData - The data to read
 * @returns - The option shown at a given path
 */
export function optionsShown<T, S extends StrictRJSFSchema, F extends FormContextType>(
  uiState: UiStateReader,
  schemaUtils: SchemaUtilsType<T, S, F>,
  schema: S,
  formData: T | undefined,
): (path: FieldPathList) => string | undefined {
  const { reach, shownBy } = fieldWalk<T, S, F>(uiState, schemaUtils, schema, formData);
  return (path) => {
    const { at, parent, data } = reach(path);
    if (!isSchemaObject<S>(parent)) {
      return undefined;
    }
    const { options, shown } = shownBy(at, parent, data);
    return options && `${optionListKey<S>(options, schemaUtils.getRootSchema())} ${shown}`;
  };
}

/** The entries, kept by path, that hold after a move at `container` that `transformChange` rewrote, key by key as
 * `fateOf` says of each: an entry of `moved` under a key holding what the move put there, or outside the container,
 * stays, one of `unmoved`, the entries before the move, under a key holding what it held before comes back, and any
 * other is dropped
 */
export function settledEntries<E>(
  moved: Iterable<E>,
  unmoved: Iterable<E>,
  pathOf: (entry: E) => FieldPath,
  container: FieldPath,
  fateOf: (key: string) => MoveFate,
): E[] {
  const containerSegments = fieldPathToList(container);
  const fateAt = (entry: E) => {
    const segments = fieldPathToList(pathOf(entry));
    return segments.length > containerSegments.length && isPathPrefix(containerSegments, segments)
      ? fateOf(String(segments[containerSegments.length]))
      : 'moved';
  };
  return [
    ...[...moved].filter((entry) => fateAt(entry) === 'moved'),
    ...[...unmoved].filter((entry) => fateAt(entry) === 'unmoved'),
  ];
}

/** Makes each of `selections` hold for the data `dataAt` gives at its field, or for none where the field holds other
 * data, as the form renders that data
 */
function holdForRendered(
  selections: Map<FieldPath, Map<string, OptionSelection>>,
  dataAt: (path: FieldPathList) => unknown,
) {
  for (const [at, lists] of selections) {
    const data = dataAt(fieldPathToList(at));
    for (const [list, selection] of lists) {
      const holdsFor = isHeldFor(selection, data) ? [data] : [];
      if (holdsFor.length !== selection.holdsFor.length || selection.isReleased) {
        lists.set(list, {
          ...selection,
          holdsFor,
          madeFor: holdsFor.length > 0 ? selection.madeFor : [],
          isReleased: false,
        });
      }
    }
  }
}

/** The type a fallback UI's selector was on, and the field that kept it: a token the field holds as long as it lives, so
 * a field mounting at the path later knows the type for another's, which an `<Activity>` hiding the field doesn't end
 */
export interface KeptFallbackType {
  readonly type: SchemaTypeName;
  /** The types the selector offered, so a schema that swaps them for others and back doesn't bring the type back */
  readonly typeList: string;
  readonly owner: object;
  /** The data the field last rendered, which a clear it sends is sent over */
  readonly lastFormData?: unknown;
  /** What a clear the field sent itself over `lastFormData` arrives back as, which keeps the type over that echo:
   * `null` in an array item, `''` in an `additionalProperties` entry. The field works it out from where it renders,
   * which the form's ui:required check can't always see from the schema. `undefined` when the field's last change was
   * no clear */
  readonly ownClear?: unknown;
}

/** The selections and expansions of a form at one moment, see `save()` */
export interface UiStateSnapshot {
  selections: Map<FieldPath, Map<string, OptionSelection>>;
  fallbackTypes: Map<FieldPath, Map<string, KeptFallbackType>>;
  expanded: Set<FieldPath>;
  shownOwn: Map<FieldPath, Map<string, () => ReportedOption>>;
  learned: LearnedOption | undefined;
}

/** The option of its own the custom field at `path` reports showing for `list` in `shownOwn`, see `UiState.show()` */
function shownIn(shownOwn: UiStateSnapshot['shownOwn'], path: FieldPath, list: string): ReportedOption | undefined {
  const own = shownOwn.get(path)?.get(list)?.();
  return isSchemaObject(own?.option) ? own : undefined;
}

/** The custom field whose option of its own in place of the listed one at `index` of `list` an edit learned, see
 * `takeLearned()`
 */
export interface LearnedOption {
  path: FieldPath;
  list: string;
  index: number;
  /** The field's data before that edit, or as a later change refilled it. Other data at the path is another item's, or
   * was set from outside the field
   */
  data: unknown;
}

/** `entries` under the paths they take once the keys of the array or object at `container` moved as `newKeyOf` says,
 * without the ones under a key that went
 */
function movedEntries<V>(entries: Map<FieldPath, V>, container: FieldPathList, newKeyOf: KeyMove): Map<FieldPath, V> {
  const moved = new Map<FieldPath, V>();
  for (const [path, value] of entries) {
    const to = movedPath(path, container, newKeyOf);
    if (to !== undefined) {
      moved.set(to, value);
    }
  }
  return moved;
}

/** A copy of `entries` whose inner maps can be written without changing the original's */
function copyOfLists<V>(entries: ReadonlyMap<FieldPath, ReadonlyMap<string, V>>): Map<FieldPath, Map<string, V>> {
  return new Map([...entries].map(([path, lists]) => [path, new Map(lists)]));
}

/** The state of a form that is about what it shows rather than the data: the option selected for each option list, by
 * the path of the field offering it and the list, the type each fallback UI's selector is on, by the same, and which
 * collapsed `$ref` cycles are expanded, by path. It lives as long as the form, so a field that unmounts and mounts
 * again finds its selection, and follows the moves of array items and object keys the form is told of, as the errors
 * do.
 */
export function createUiState() {
  // Read only through the methods below, never handed out, so the maps are written in place
  let selections = new Map<FieldPath, Map<string, OptionSelection>>();
  // The type each fallback UI's selector is on, by its field's path and its depth there: a field's value can offer a
  // type list of its own, whose selector sits at the same path
  let fallbackTypes = new Map<FieldPath, Map<string, KeptFallbackType>>();
  let expanded = new Set<FieldPath>();
  let picks = 0;
  // Reads the option each custom field shows, keyed as the selections are, see `show()`
  let shownOwn = new Map<FieldPath, Map<string, () => ReportedOption>>();
  // The field whose option of its own an edit's `keep()` just learned, see `takeLearned()`
  let learned: LearnedOption | undefined;
  let formDataAt: ((path: FieldPathList) => unknown) | undefined;
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((listener) => listener());
  const selectionAt = (path: FieldPath, list: string) => selections.get(path)?.get(list);
  const setIn = <V>(entries: Map<FieldPath, Map<string, V>>, path: FieldPath, list: string, value: V) => {
    const lists = entries.get(path);
    if (lists) {
      lists.set(list, value);
    } else {
      entries.set(path, new Map([[list, value]]));
    }
  };
  const setSelection = (path: FieldPath, list: string, selection: OptionSelection) =>
    setIn(selections, path, list, selection);
  /** Records the type the fallback UI's selector showed as React commits, where nothing may render, so it tells no
   * field
   */
  const keepFallbackType = (path: FieldPath, selector: string, kept: KeptFallbackType) =>
    setIn(fallbackTypes, path, selector, kept);
  return {
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    selection: selectionAt,
    /** Has the form's own data read for a learned option's note: a field can be handed other data, by a parent that fills
     * in its own or before an earlier change in the same event renders
     */
    readFormData: (dataAt: (path: FieldPathList) => unknown) => {
      formDataAt = dataAt;
    },
    /** Selects option `index` of `list` at `path`, holding for the data in `holdsFor`: what the form kept for the
     * switch, or nothing where the form's data is to be matched again with the selection preferred. `discriminator` is
     * the property the options are told apart by, if any, and `option` the one a custom field shows, with the `hidden`
     * listed options it doesn't offer, see `OptionSelection.option`
     */
    select: (
      path: FieldPath,
      list: string,
      index: number,
      holdsFor: readonly unknown[],
      discriminator?: string,
      option?: unknown,
      hidden?: readonly number[],
    ) => {
      // A custom field's own option no edit learned still shows data the form filled under the listed one it replaces
      // A selection a switch already made, which the field re-selects once the switch is answered, is not that option
      const current = selectionAt(path, list);
      const own = current?.option === undefined ? shownIn(shownOwn, path, list) : undefined;
      if (own && (current === undefined || current.index === own.index)) {
        learned = { path, list, index: own.index, data: formDataAt?.(fieldPathToList(path)) };
      }
      picks += 1;
      setSelection(path, list, {
        index,
        pick: picks,
        holdsFor,
        madeFor: holdsFor,
        discriminator,
        isReleased: false,
        option,
        hidden,
      });
      notify();
    },
    /** Records the option shown for `data` before an edit inside the field, unless the selection already holds for that
     * data at that option: the edit must not change which option the data is shown under. A selection that holds for
     * the data at another option, as one an edit to the discriminator switched away from does, is replaced while its
     * pick is still the `pick` the render showed, so a pick made since stands, and while its index is one of the `count`
     * options rendered, so an option a custom field offers beyond the schema's list stands too. A caller recording the
     * option such a field reports it shows leaves `count` out. `discriminator` is the property the options are told
     * apart by, if any, which a selection made without it learns, and `option` the one a custom field shows, with the
     * `hidden` listed options it doesn't offer, see `OptionSelection.option`
     */
    keep: (
      path: FieldPath,
      list: string,
      index: number,
      data: unknown,
      pick?: number,
      count = Infinity,
      discriminator?: string,
      option?: unknown,
      hidden?: readonly number[],
    ) => {
      const current = selectionAt(path, list);
      // An option past the `count` rendered stands with no report, but the option it carries is no longer shown
      const learnsOption =
        current !== undefined &&
        (current.option !== option || !deepEquals(current.hidden, hidden)) &&
        (current.index === index || (option === undefined && current.index >= count));
      if (
        current === undefined ||
        !isHeldFor(current, data) ||
        (current.pick === pick && current.index !== index && current.index < count)
      ) {
        setSelection(path, list, {
          index,
          pick: current?.pick ?? 0,
          holdsFor: [data],
          madeFor: [data],
          discriminator,
          isReleased: false,
          option,
          hidden,
        });
      } else if (learnsOption || (current.discriminator === undefined && discriminator !== undefined)) {
        // A selection made without naming the discriminator, or the option a custom field shows at its index, learns
        // them here, before the edit, and drops an option once the index shows the listed one again
        setSelection(path, list, {
          ...current,
          discriminator: current.discriminator ?? discriminator,
          ...(learnsOption && { option, hidden }),
        });
      }
      // The fills before showed the listed option at the index, which the edit switches from, see `takeLearned()`
      if (
        isSchemaObject(option) &&
        current?.option === undefined &&
        (current === undefined || current.index === index)
      ) {
        learned = { path, list, index, data: formDataAt ? formDataAt(fieldPathToList(path)) : data };
      }
    },
    /** The field whose option of its own in place of a listed one the edit being made learned, as `keep()` recorded it
     * before the edit, once: the form filled the field under the listed option until then, so the edit is sanitized as
     * a switch from it, whose fills it drops
     */
    takeLearned: () => {
      const taken = learned;
      learned = undefined;
      return taken;
    },
    /** Puts back what `takeLearned()` took for a change that didn't reach the field or that the form refused, so the next
     * edit inside the field takes it
     */
    learnAgain: (note: LearnedOption) => {
      learned = note;
    },
    /** Notes the data a change that left the noted field in place left it with, as `dataAt` reads it, given the data
     * noted before
     */
    refreshLearned: (dataAt: (path: FieldPathList, noted: unknown) => unknown) => {
      learned = learned && { ...learned, data: dataAt(fieldPathToList(learned.path), learned.data) };
    },
    /** Lets the data an edit to a property of the object's own that the options can disagree about leaves be matched
     * again, as data from outside the field is: the edit may be a choice between them. The data the selection holds for
     * still holds it, so an edit the form refuses leaves the option shown
     */
    release: (path: FieldPath, list: string) => {
      const current = selectionAt(path, list);
      if (current !== undefined && !current.isReleased) {
        setSelection(path, list, { ...current, isReleased: true });
      }
    },
    /** Puts back `selection`, read before a switch the form refused, or no selection where there was none */
    putBack: (path: FieldPath, list: string, selection: OptionSelection | undefined) => {
      if (selection) {
        setSelection(path, list, selection);
      } else {
        selections.get(path)?.delete(list);
      }
      notify();
    },
    /** Records, for every selection at or above the edited `path` that holds, the data the edit left there in place of
     * the data before. The data a released edit leaves is left to be matched
     */
    edited: (path: FieldPath, dataAt: (path: FieldPathList) => unknown) => {
      const segments = fieldPathToList(path);
      for (const [at, lists] of selections) {
        const atSegments = fieldPathToList(at);
        if (isPathPrefix(atSegments, segments)) {
          const data = dataAt(atSegments);
          for (const [list, selection] of lists) {
            lists.set(list, heldAfterEdit(selection, data));
          }
        }
      }
    },
    /** Records, for every selection that holds for the data `beforeAt` gives at its field, the data `dataAt` gives there
     * in its place: data the form changed under the options it shows, as omitting extra data changes it
     */
    followed: (beforeAt: (path: FieldPathList) => unknown, dataAt: (path: FieldPathList) => unknown) => {
      for (const [at, lists] of selections) {
        const segments = fieldPathToList(at);
        const before = beforeAt(segments);
        const data = dataAt(segments);
        for (const [list, selection] of lists) {
          if (isHeldFor(selection, before) && !isHeldFor(selection, data)) {
            lists.set(list, { ...selection, holdsFor: [data] });
          }
        }
      }
    },
    /** Records the data the form rendered at each selection's field: the one data the selection holds for from now on,
     * or none where the field showed other data, matched again. Called as React commits, where nothing may render, so
     * it changes no option a field shows for the data it rendered and tells no field
     */
    rendered: (dataAt: (path: FieldPathList) => unknown) => holdForRendered(selections, dataAt),
    /** The type the fallback UI's selector at depth `selector` of `path` was last on, its types and its field */
    fallbackType: (path: FieldPath, selector: string) => fallbackTypes.get(path)?.get(selector),
    /** Puts the fallback UI's selector at depth `selector` of `path` on the type `kept` holds, as the user picked it */
    selectFallbackType: (path: FieldPath, selector: string, kept: KeptFallbackType) => {
      keepFallbackType(path, selector, kept);
      notify();
    },
    keepFallbackType,
    /** Forgets the fallback UI types kept at the paths `isGone` says no field reaches any more, so a field the schema
     * brings back starts on the type its data starts it on for the readers that walk it before it renders. A field an
     * `<Activity>` hides is still reached, so it keeps its type
     */
    dropFallbackTypes: (isGone: (path: FieldPathList) => boolean) => {
      for (const at of fallbackTypes.keys()) {
        if (isGone(fieldPathToList(at))) {
          fallbackTypes.delete(at);
        }
      }
    },
    /** Puts the option selections back to the ones a baseline was taken under, as `reset()` does: a pick made since
     * belongs to the data the reset replaces. The selections are copied, so what the form records in them from here
     * on leaves the baseline's as they are for the next `reset()`
     */
    resetSelections: (baseline: BaselineSelections) => {
      selections = copyOfLists(baseline);
      notify();
    },
    /** The option of its own a custom field last committed showing in place of a listed one, if any, see `show()` */
    shown: (path: FieldPath, list: string) => shownIn(shownOwn, path, list),
    /** Registers `read`, which reads the option the custom field at `path` last committed showing, and returns its
     * removal: `customOption()` reads it where no selection was made, so the data the field shows before any pick or
     * edit is read under it. It is no pick, so the field's matching doesn't change
     */
    show: (path: FieldPath, list: string, read: () => ReportedOption) => {
      setIn(shownOwn, path, list, read);
      return () => {
        if (shownOwn.get(path)?.get(list) === read) {
          shownOwn.get(path)?.delete(list);
        }
      };
    },
    isExpanded: (path: FieldPath) => expanded.has(path),
    expand: (path: FieldPath) => {
      expanded.add(path);
      notify();
    },
    /** The selections, fallback UI types, expansions, shown options of their own and learned option as they are, for
     * `restore()` to put back
     */
    save: (): UiStateSnapshot => ({
      selections: copyOfLists(selections),
      fallbackTypes: copyOfLists(fallbackTypes),
      expanded: new Set(expanded),
      shownOwn: copyOfLists(shownOwn),
      learned,
    }),
    /** Puts back what `save()` returned, as a change the form refused leaves it */
    restore: (snapshot: UiStateSnapshot) => {
      ({ selections, fallbackTypes, expanded, shownOwn, learned } = snapshot);
      notify();
    },
    /** Settles a move at `container` that `transformChange` rewrote, key by key, as `fateOf` says of each: one the
     * form holds the moved item under keeps the moved state, one holding the item it held before the move takes back
     * the state from before, `unmoved`, and any other key loses its state, so its data is matched again
     */
    settleMove: (container: FieldPath, unmoved: UiStateSnapshot, fateOf: (key: string) => MoveFate) => {
      selections = new Map(settledEntries(selections, unmoved.selections, ([path]) => path, container, fateOf));
      fallbackTypes = new Map(
        settledEntries(fallbackTypes, unmoved.fallbackTypes, ([path]) => path, container, fateOf),
      );
      expanded = new Set(settledEntries(expanded, unmoved.expanded, (path) => path, container, fateOf));
      shownOwn = new Map(settledEntries(shownOwn, unmoved.shownOwn, ([path]) => path, container, fateOf));
      [learned] = settledEntries(
        learned ? [learned] : [],
        unmoved.learned ? [unmoved.learned] : [],
        ({ path }) => path,
        container,
        fateOf,
      );
      notify();
    },
    /** The path of every array or object holding a field whose state is kept by path, which `move()` can move */
    containers: (): ReadonlySet<FieldPath> => {
      const paths = new Set<FieldPath>();
      for (const at of [...selections.keys(), ...fallbackTypes.keys(), ...expanded, ...shownOwn.keys()]) {
        const segments = fieldPathToList(at);
        for (let end = segments.length - 1; end >= 0; end -= 1) {
          paths.add(fieldPathFromList(segments.slice(0, end)));
        }
      }
      return paths;
    },
    /** Moves the selections, fallback types, expansions, shown options of their own and learned option under the array
     * or object at `container` as its keys did
     */
    move: (container: FieldPath, newKeyOf: KeyMove) => {
      const containerSegments = fieldPathToList(container);
      selections = movedEntries(selections, containerSegments, newKeyOf);
      fallbackTypes = movedEntries(fallbackTypes, containerSegments, newKeyOf);
      expanded = movedPaths(expanded, containerSegments, newKeyOf);
      // A field reports its option from its new path only once it renders there, after the change is derived
      shownOwn = movedEntries(shownOwn, containerSegments, newKeyOf);
      const learnedPath = learned && movedPath(learned.path, containerSegments, newKeyOf);
      learned = learned && learnedPath !== undefined ? { ...learned, path: learnedPath } : undefined;
      notify();
    },
  };
}

export type UiState = ReturnType<typeof createUiState>;

/** What deriving data reads of a `UiState`: the option selected for a list, the option of its own a custom field shows
 * for it, and whether a cycle is expanded
 */
export type UiStateReader = Pick<UiState, 'selection' | 'isExpanded' | 'shown'>;

/** The option selections a baseline was taken under, by the path of the field and its option list */
export type BaselineSelections = ReadonlyMap<FieldPath, ReadonlyMap<string, OptionSelection>>;

/** What deriving a baseline reads, and the selections `reset()` puts back in the form along with the baseline's data */
export interface BaselineUiState extends UiStateReader {
  readonly selections: BaselineSelections;
}

function withSelections(uiState: UiState, selections: BaselineSelections): BaselineUiState {
  return {
    selection: (path, list) => selections.get(path)?.get(list),
    isExpanded: uiState.isExpanded,
    shown: uiState.shown,
    selections,
  };
}

/** `uiState` with no option selected, for the baseline the form mounted with: it was derived when the form showed the
 * options its own data matched, so the options the user picked since are the edited data's, not the baseline's
 */
export function withoutSelections(uiState: UiState): BaselineUiState {
  return withSelections(uiState, new Map());
}

/** `baselineUiState` with the selections of `uiState` that hold for the baseline's data at their field in place of its
 * own, for re-deriving the baseline: where the data the form shows is the baseline's, the baseline takes the option the
 * form shows it under, as the baseline of a clean form does
 *
 * @param uiState - The form's option selections and cycle expansions
 * @param baselineUiState - The selections the baseline was derived under
 * @param dataAt - The baseline's data at a field's path
 * @returns - The selections to re-derive the baseline under
 */
export function withSelectionsHeldFor(
  uiState: UiState,
  baselineUiState: UiStateReader,
  dataAt: (path: FieldPathList) => unknown,
): UiStateReader {
  return {
    selection: (path, list) => {
      const selection = uiState.selection(path, list);
      return selection && isHeldFor(selection, dataAt(fieldPathToList(path)))
        ? selection
        : baselineUiState.selection(path, list);
    },
    isExpanded: baselineUiState.isExpanded,
    shown: uiState.shown,
  };
}

/** The JSON copy of `data` the validator is handed: keys holding `undefined` dropped, array items holding it `null` */
export function jsonCopyOf(data: unknown): unknown {
  const serialized = JSON.stringify(data);
  return serialized === undefined ? undefined : JSON.parse(serialized);
}

/** `uiState` with each selection that holds for the data the form shows at its field holding for the validated copy of
 * that data as well, for matching the copy the validator is handed. A selection the data no longer holds is matched
 * again, as the render matches it, even where the data's copy equals the copy of the data it held for
 *
 * @param uiState - The form's option selections and cycle expansions
 * @param dataAt - The data the form shows at a field's path
 * @param copiesAt - The validated data at a field's path, with extra data omitted on a submit, `validateForm()` or a
 *        `liveOmit: 'onBlur'` blur that asks for it, which the ui:required walk reads, and its JSON copy, which writes an
 *        array item holding `undefined` as the `null` a copy of the item alone would not
 * @returns - The selections, each holding for its data and, where that is the form's, its validated copies
 */
export function withSelectionsHeldForValidated(
  uiState: UiStateReader,
  dataAt: (path: FieldPathList) => unknown,
  copiesAt: (path: FieldPathList) => readonly unknown[],
): UiStateReader {
  return {
    selection: (path, list) => {
      const selection = uiState.selection(path, list);
      if (selection === undefined) {
        return undefined;
      }
      const at = fieldPathToList(path);
      return isHeldFor(selection, dataAt(at))
        ? { ...selection, holdsFor: [...selection.holdsFor, ...copiesAt(at)] }
        : selection;
    },
    isExpanded: uiState.isExpanded,
    shown: uiState.shown,
  };
}

/** `uiState` with the options selected now and never the ones picked later, for the baseline `reset(saved)` derives
 * under the options the form shows at the reset, which a later `reset()` goes back to. Each holds for the reset's data,
 * as once the form renders it, so the snapshot keeps none of the data from before the reset
 *
 * @param uiState - The form's option selections and cycle expansions
 * @param dataAt - The reset's data at a field's path
 * @returns - The selections as of now, for the baseline
 */
export function withSelectionsAsOf(uiState: UiState, dataAt: (path: FieldPathList) => unknown): BaselineUiState {
  const { selections } = uiState.save();
  holdForRendered(selections, dataAt);
  return withSelections(uiState, selections);
}

/** The selections and expansions `snapshot` saved, read with the switch at `path` undone: the latest pick there, which
 * is the selection the switching field made just before it sent the switch, shows `oldIndex` again, or the option of
 * its own a custom field showed, holding for the data from before the switch. The snapshot itself is left as it is,
 * so the one a refused change restores can serve. No option list has to be named, so a list a custom field keys
 * differently, or one with no place in the root, is found all the same
 *
 * @param snapshot - The selections, expansions and shown options of their own saved before the switch's key move: a
 *        custom field switching away from an option of its own showed the data under it
 * @param path - The switched field's path
 * @param oldIndex - The option switched away from
 * @param oldData - The switched field's data before the switch
 * @param [learned] - The list whose option of its own a custom field's first edit learned, which that edit is a switch
 *        from the listed option it replaces at `oldIndex` for, see `UiState.takeLearned()`: another list at `path` may
 *        hold a later pick
 * @returns - The selections and expansions as the form showed them before the switch
 */
export function withSwitchUndone(
  { selections, expanded, shownOwn }: UiStateSnapshot,
  path: FieldPath,
  oldIndex: number,
  oldData: unknown,
  learned?: string,
): UiStateReader {
  const shown = (at: FieldPath, list: string) => shownIn(shownOwn, at, list);
  let latest: [string, OptionSelection] | undefined;
  for (const entry of selections.get(path) ?? []) {
    if (learned === undefined ? !latest || entry[1].pick > latest[1].pick : entry[0] === learned) {
      latest = entry;
    }
  }
  const own = latest && learned === undefined ? shown(path, latest[0]) : undefined;
  const undone = latest && {
    list: latest[0],
    selection: {
      ...latest[1],
      index: own?.index ?? oldIndex,
      holdsFor: [oldData],
      madeFor: [oldData],
      isReleased: false,
      option: own?.option,
      hidden: own?.hidden,
    },
  };
  return {
    selection: (at, list) =>
      undone && at === path && list === undone.list ? undone.selection : selections.get(at)?.get(list),
    isExpanded: (at) => expanded.has(at),
    shown,
  };
}
