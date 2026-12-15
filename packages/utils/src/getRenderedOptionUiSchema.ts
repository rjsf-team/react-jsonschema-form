import { UI_OPTIONS_KEY } from './constants.ts';
import getUiOptions from './getUiOptions.ts';
import isObject from './isObject.ts';
import mergeObjects from './mergeObjects.ts';
import { takesParentExtraKeys } from './rendersOwnFieldBesideOption.ts';
import type { FormContextType, RJSFSchema, StrictRJSFSchema, UiSchema } from './types.ts';

/** Returns the uiSchema an `anyOf`/`oneOf` option of `parent` is rendered with, given the one `getOptionUiSchema()`
 * picked for it. An option whose field takes the extra keys of the parent's field in its place (see
 * `getRenderedOptionSchema()`) takes the parent's say over them too: the parent's `expandable` option and its
 * `additionalProperties` entry, beneath the option's own. Every reader of the option's uiSchema, the field rendering it,
 * the defaults `getDefaultFormState()` computes and `getUiRequiredErrorSchema()`'s walk, asks this, so that a key the
 * field renders with the parent's entry is seeded and required by it as well.
 *
 * @param parent - The schema holding the `anyOf`/`oneOf`
 * @param option - The option, with its own `$ref` resolved
 * @param uiSchema - The parent's uiSchema
 * @param optionUiSchema - The uiSchema `getOptionUiSchema()` picked for the option
 * @returns - `optionUiSchema`, with the parent's say over the extra keys beneath it where the option takes them
 */
export default function getRenderedOptionUiSchema<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(
  parent: S,
  option: S,
  uiSchema: UiSchema<T, S, F> | undefined,
  optionUiSchema: UiSchema<T, S, F> | undefined,
): UiSchema<T, S, F> | undefined {
  if (!uiSchema || !optionUiSchema || optionUiSchema === uiSchema || !takesParentExtraKeys<S>(parent, option)) {
    return optionUiSchema;
  }
  const { expandable } = getUiOptions<T, S, F>(uiSchema);
  const expands = expandable !== undefined && getUiOptions<T, S, F>(optionUiSchema).expandable === undefined;
  const describesKeys =
    uiSchema.additionalProperties !== undefined && optionUiSchema.additionalProperties === undefined;
  if (!expands && !describesKeys) {
    return optionUiSchema;
  }
  const rendered: UiSchema<T, S, F> = { ...optionUiSchema };
  if (expands) {
    rendered[UI_OPTIONS_KEY] = { ...optionUiSchema[UI_OPTIONS_KEY], expandable };
  }
  if (describesKeys) {
    rendered.additionalProperties = uiSchema.additionalProperties;
  }
  return rendered;
}

/** The entries `getSharedPropertyUiSchema()` merged, by the object's entry and then the option's */
const mergedSharedEntries = new WeakMap<object, WeakMap<object, object>>();

/** Returns the uiSchema entry of a property both an object and the `anyOf`/`oneOf` option shown beside it declare,
 * which the object's field renders met with the option's declaration (see `getRenderedOptionSchema()`): the option's
 * entry merged over the object's own, as the option's declaration is met over the object's. The same object is handed
 * back for the same two entries, so a memoized field rendering it isn't re-rendered by every edit beside it.
 *
 * @param own - The object's entry for the property
 * @param optionEntry - The shown option's entry for it
 * @returns - The entry the property renders with
 */
export function getSharedPropertyUiSchema<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(own: UiSchema<T, S, F> | undefined, optionEntry: UiSchema<T, S, F> | undefined): UiSchema<T, S, F> | undefined {
  if (!isObject(own) || !isObject(optionEntry) || own === optionEntry) {
    return optionEntry ?? own;
  }
  let byEntry = mergedSharedEntries.get(own);
  if (!byEntry) {
    byEntry = new WeakMap();
    mergedSharedEntries.set(own, byEntry);
  }
  let merged = byEntry.get(optionEntry);
  if (!merged) {
    merged = mergeObjects(own, optionEntry);
    byEntry.set(optionEntry, merged);
  }
  return merged as UiSchema<T, S, F>;
}
