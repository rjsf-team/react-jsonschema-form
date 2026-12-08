import { use, useCallback, useEffect, useInsertionEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { deepEquals, isObject, logOnce } from '@rjsf/utils';
import type { FieldPath, FormContextType, Registry, RJSFSchema, StrictRJSFSchema } from '@rjsf/utils';

import ShownOptionContext from '../components/fields/ShownOptionContext.ts';
import type { ShownBelow } from '../components/fields/ShownOptionContext.ts';
import TemplateWarnEntryContext from '../components/fields/TemplateWarnEntryContext.ts';
import { heldOption, optionListKey, optionsMayDisagreeAbout, shownOption } from '../components/uiState.ts';
import type { UiState } from '../components/uiState.ts';
import { entryLabelForLog } from '../fieldLabelForLog.ts';
import isDevelopment from '../isDevelopment.ts';
import useUiState from './useUiState.ts';

/** The option an `anyOf`/`oneOf` field shows, and how to select another */
export interface OptionSelectionState {
  /** The index of the option shown, -1 when there are no options */
  selectedOption: number;
  /** Selects the option at `index`. It does not change the data: the field sends the data for the new option itself.
   * The selection holds for the data in `holdsFor`, by default the data shown, which the change the field sends next
   * replaces with what it leaves; a field that sends first passes what the form kept, or nothing for data to be matched
   * again with the option preferred
   */
  selectOption: (index: number, holdsFor?: readonly unknown[]) => void;
}

/** `OptionSelectionState`, and what `SchemaField` calls before an edit inside the field */
interface ShownOptionState extends OptionSelectionState {
  /** The key the selection is stored under, undefined where there are no options */
  list: string | undefined;
  /** The index each of a custom field's options is stored under, see `storedIndexesOf()`, undefined where the field
   * renders the schema's own options
   */
  storedIndexes: readonly number[] | undefined;
  /** Records the option shown before an edit inside the option, so the edit cannot change which option it is shown
   * under
   */
  keepSelection: () => void;
  /** Called before an edit to `property` of the object's own, beside its options: where the options can disagree
   * about it, such as through a `const` or a `required` naming it or a keyword reading the object whole like
   * `minProperties`, the data the edit leaves is matched again, as data from outside the field is; otherwise the option
   * shown is kept, as for an edit inside it. So is it for an edit to the declared discriminator, whose value names the
   * option itself, see `heldOption()`: a value only other options name switches to one of them, while one the option
   * shown pins too, or one no other option names, as a user clearing or retyping it leaves, keeps the option
   */
  editOwnProperty: (property: string | number | undefined) => void;
  /** Has `keepSelection()` record the option `read` gives, the one a custom field below shows, with the options it
   * offers, until the cleanup it returns runs
   */
  reportShown: (read: () => ShownBelow) => () => void;
}

const noSubscription = () => () => undefined;

/** The indexes among `SchemaField`'s `listed` options that a custom field's `options` are stored under. Each listed
 * option goes to at most one of the field's: first to the option that is the listed one itself, then to a copy of it,
 * then to a copy with another `title` or `description`, the one at the same place first where several fit, as options
 * told apart only by their titles do. Any other option, a second copy of a listed option included, is stored past
 * the list, as one the field adds to it
 */
export function storedIndexesOf(
  listed: readonly unknown[] | undefined,
  options: readonly unknown[] | undefined,
): readonly number[] | undefined {
  if (!listed || !options) {
    return undefined;
  }
  const unlabelled = (schema: unknown) => {
    if (!isObject(schema)) {
      return schema;
    }
    const { title: _title, description: _description, ...rest } = schema;
    return rest;
  };
  const stored = options.map(() => -1);
  const taken = new Set<number>();
  // Compared by value after identity: a deep copy drops the markers retrieval puts on a schema, and is the option all
  // the same
  const matches: ((other: unknown, option: unknown) => boolean)[] = [
    (other, option) => other === option,
    (other, option) => deepEquals(other, option),
    (other, option) => deepEquals(unlabelled(other), unlabelled(option)),
  ];
  for (const isMatch of matches) {
    options.forEach((option, index) => {
      if (stored[index] >= 0) {
        return;
      }
      const fits = (other: unknown, at: number) => !taken.has(at) && isMatch(other, option);
      const at = index < listed.length && fits(listed[index], index) ? index : listed.findIndex(fits);
      if (at >= 0) {
        stored[index] = at;
        taken.add(at);
      }
    });
  }
  return stored.map((at, index) => (at >= 0 ? at : listed.length + index));
}

/** The index the option at `index` of a custom field's options is stored under, given their `storedIndexesOf()`, or
 * `index` itself where the field renders the schema's own options. A cleared selection, -1, is stored as it is
 */
export function storedIndexAt(storedIndexes: readonly number[] | undefined, index: number): number {
  return index < 0 ? index : (storedIndexes?.[index] ?? index);
}

/** `useOptionSelection()` with `keepSelection()` and `editOwnProperty()`, which `SchemaField` calls from the
 * `onChange` it hands the option and the field's own children. `listKey` is the key of the list `SchemaField` stores
 * the selection under, and `listed` the options it renders, for a custom field at its path that passes options of its
 * own: the stored index is one of `listed`, or past them for an option the field offers beyond them, so a field hiding or
 * reordering options reads the option `SchemaField` shows. Such a field reports the option it shows through
 * `reportAbove`, `SchemaField`'s `reportShown()`, so an edit records that option rather than the one `SchemaField` would
 * show, which can differ where no option is selected and two tie.
 */
export function useShownOption<T, S extends StrictRJSFSchema, F extends FormContextType>(
  uiState: UiState,
  registry: Registry<T, S, F>,
  fieldPath: FieldPath,
  options: readonly S[] | undefined,
  formData: T | undefined,
  discriminatorField?: string,
  listKey?: string,
  listed?: readonly unknown[],
  reportAbove?: (read: () => ShownBelow) => () => void,
): ShownOptionState {
  const { schemaUtils } = registry;
  const rootSchema = schemaUtils.getRootSchema();
  const list = useMemo(
    () => options && (listKey ?? optionListKey<S>(options, rootSchema)),
    [options, listKey, rootSchema],
  );
  // Only the pick is subscribed to: the data a selection holds for changes as the form commits, without changing the
  // option shown for the data rendered, and a snapshot that changed in the commit would have the field render again
  const readPick = () => (list === undefined ? undefined : uiState.selection(fieldPath, list)?.pick);
  const pick = useSyncExternalStore(list === undefined ? noSubscription : uiState.subscribe, readPick, readPick);
  const storedIndexes = useMemo(() => storedIndexesOf(listed, options), [listed, options]);
  const { selectedOption, switched } = useMemo(() => {
    if (!options) {
      return { selectedOption: -1, switched: false };
    }
    const stored = list === undefined || pick === undefined ? undefined : uiState.selection(fieldPath, list);
    let selection = stored;
    if (stored && storedIndexes && stored.index >= 0) {
      const index = storedIndexes.indexOf(stored.index);
      selection = index < 0 ? undefined : { ...stored, index };
    }
    const index = shownOption<T, S, F>(schemaUtils, selection, options, formData, discriminatorField);
    const switchedTo =
      selection !== undefined &&
      index !== selection.index &&
      heldOption<T, S, F>(schemaUtils, selection, options, formData, discriminatorField) === index;
    return { selectedOption: index, switched: switchedTo };
  }, [options, list, storedIndexes, pick, uiState, fieldPath, formData, schemaUtils, discriminatorField]);
  // The option a value the discriminator names switched to is recorded as the render commits, as an edit inside the
  // field records it, so an edit made elsewhere since begins from the option shown. `SchemaField` records it for a
  // custom field's options, except a switch from one the field offers beyond them, which it doesn't read
  useEffect(() => {
    const from = list === undefined ? undefined : uiState.selection(fieldPath, list)?.index;
    if (switched && list !== undefined && (!listed || (from !== undefined && from >= listed.length))) {
      const count = (listed?.length ?? 0) + (options?.length ?? 0);
      const at = storedIndexAt(storedIndexes, selectedOption);
      const offers = listed && at >= listed.length ? storedIndexes : undefined;
      uiState.keep(fieldPath, list, at, formData, pick, count, discriminatorField, offers);
    }
  }, [
    switched,
    list,
    listed,
    uiState,
    fieldPath,
    selectedOption,
    formData,
    pick,
    options,
    storedIndexes,
    discriminatorField,
  ]);
  // An option the field shows that `SchemaField`'s list doesn't hold is recorded as the render commits too, so the
  // form leaves its data to the field before any pick or edit names it, as for data the form loaded
  const outside = listed && selectedOption >= 0 ? storedIndexAt(storedIndexes, selectedOption) : -1;
  const isOutside = listed !== undefined && outside >= listed.length;
  useEffect(() => {
    if (isOutside && list !== undefined) {
      uiState.keep(fieldPath, list, outside, formData, pick, undefined, discriminatorField, storedIndexes);
    }
  }, [isOutside, outside, list, uiState, fieldPath, formData, pick, discriminatorField, storedIndexes]);
  // What the last committed render showed, which the handlers record: they run after it, and read it rather than close
  // over it so that a field's children keep the handlers they were given while the data changes
  const shown = useRef({ index: selectedOption, data: formData, options, storedIndexes, pick });
  useInsertionEffect(() => {
    shown.current = { index: selectedOption, data: formData, options, storedIndexes, pick };
  }, [selectedOption, formData, options, storedIndexes, pick]);
  const shownBelow = useRef<() => ShownBelow>(undefined);
  const reportShown = useCallback((read: () => ShownBelow) => {
    shownBelow.current = read;
    return () => {
      if (shownBelow.current === read) {
        shownBelow.current = undefined;
      }
    };
  }, []);
  useInsertionEffect(
    () =>
      reportAbove?.(() => {
        const { storedIndexes: offers, index } = shown.current;
        return { at: storedIndexAt(offers, index), offers };
      }),
    [reportAbove],
  );
  const selectOption = useCallback(
    (index: number, holdsFor?: readonly unknown[]) => {
      if (list === undefined) {
        return;
      }
      const at = storedIndexAt(shown.current.storedIndexes, index);
      const offers = listed && at >= listed.length ? shown.current.storedIndexes : undefined;
      uiState.select(fieldPath, list, at, holdsFor ?? [shown.current.data], discriminatorField, offers);
    },
    [list, listed, uiState, fieldPath, discriminatorField],
  );
  const keepSelection = useCallback(() => {
    if (list !== undefined) {
      const { current } = shown;
      const below = shownBelow.current?.();
      const at = below?.at;
      // A reported index is the option the field below shows, even one it offers beyond the schema's list
      uiState.keep(
        fieldPath,
        list,
        at ?? current.index,
        current.data,
        current.pick,
        at === undefined ? current.options?.length : undefined,
        discriminatorField,
        at !== undefined && current.options !== undefined && at >= current.options.length ? below?.offers : undefined,
      );
    }
  }, [list, uiState, fieldPath, discriminatorField]);
  const editOwnProperty = useCallback(
    (property: string | number | undefined) => {
      const { options: shownOptions } = shown.current;
      const editsDiscriminator = property !== undefined && property === discriminatorField;
      if (!editsDiscriminator && shownOptions && optionsMayDisagreeAbout<S>(shownOptions, property)) {
        if (list !== undefined) {
          uiState.release(fieldPath, list);
        }
      } else {
        keepSelection();
      }
    },
    [list, uiState, fieldPath, keepSelection, discriminatorField],
  );
  return useMemo(
    () => ({ list, storedIndexes, selectedOption, selectOption, keepSelection, editOwnProperty, reportShown }),
    [list, storedIndexes, selectedOption, selectOption, keepSelection, editOwnProperty, reportShown],
  );
}

/** Reads and writes the option selected for the `anyOf`/`oneOf` options of the field at `fieldPath`. The selection is
 * the form's state, kept by the path of the field and the option list (the list's place in the root schema), so it
 * outlives the field's components and follows the moves the form is told of, of array items and of additional properties renamed or removed, and a condition that swaps the list
 * the field offers starts the choice over. `SchemaField` reads it to stub the extra keys of the data once, with the
 * selected option, and `AnyOfField`/`OneOfField` read and write it, as a custom field rendering the options has to.
 *
 * With no selection, the option is the one `getClosestMatchingOption()` picks for the data, an option whose discriminator
 * holds the data's value first. A selection holds for the data the form last rendered under it and the data the
 * form's own changes leave at the field, so neither an edit inside the option, an edit to a property of the object's
 * own that the options cannot disagree about, nor an edit `transformChange` refuses changes it. Other data, such as
 * `setFieldValue()`'s, the data passed to `reset(saved)`, a `transformChange` that rewrites a switch, or an edit to a
 * property of the object's own that they can disagree about, is matched again, with the selection preferred where it
 * fits the data as well as any other option, as `getClosestMatchingOption()` ranks a tie, and so is the data after it
 * until the user switches or makes an edit that holds the option then shown.
 * Data holding a value for the declared discriminator stays under the selected option where it pins that value, or
 * no option pins it and the selected option matches the data, see `matchesOption()`, or none does, or the selection
 * was picked or shown for that value and the option matches it, switches to the option pinning it where only one does
 * and an edit to the discriminator left it, and is matched again otherwise: the discriminator names the option, so an
 * edit to it switches, while a pick among options sharing the value, as a merge of lists builds them from one option,
 * holds. An edit to the discriminator the object holds itself keeps the selection rather than releasing it, so data
 * holding no value for it, as a user clearing it leaves, stays under the option shown.
 *
 * Outside a `Form` the selection is kept by the outermost `SchemaField`, or the calling component when there is none,
 * and nothing records the data a switch or an edit leaves, so the data rendered after one counts as arriving from
 * outside.
 *
 * @param registry - The `registry` of the field
 * @param fieldPath - The path of the field offering the options
 * @param options - The field's options, each retrieved for its data as `SchemaField` retrieves them, if it offers any:
 *   the ones the component renders, since an edit records the option read from them
 * @param formData - The field's data
 * @param [discriminatorField] - The property the options are told apart by, if any
 * @returns - The option shown and the function that selects one
 */
export default function useOptionSelection<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(
  registry: Registry<T, S, F>,
  fieldPath: FieldPath,
  options: readonly S[] | undefined,
  formData: T | undefined,
  discriminatorField?: string,
): OptionSelectionState {
  const shown = use(ShownOptionContext);
  const beside = shown?.fieldPath === fieldPath ? shown : undefined;
  // `SchemaField` has already worked out the option it shows from these very options, so `AnyOfField` reads it there.
  // Options of a custom field's own are the field's options all the same, so their selection is the one `SchemaField`
  // stubs the extra keys with
  const above = beside?.options === options ? beside : undefined;
  const own = useShownOption<T, S, F>(
    useUiState().uiState,
    registry,
    fieldPath,
    above ? undefined : options,
    formData,
    discriminatorField,
    beside?.list,
    above ? undefined : beside?.options,
    // A field showing none of the options has none to report, which `SchemaField` would record as a cleared selection
    above || !options?.length ? undefined : beside?.reportShown,
  );
  // The form can't describe an option the field adds to the schema's, so it leaves the field's data alone while the
  // field shows it, which is something the developer has to hear about
  const listedCount = above ? undefined : beside?.options.length;
  const unlisted =
    isDevelopment && listedCount !== undefined ? (own.storedIndexes?.findIndex((at) => at >= listedCount) ?? -1) : -1;
  // Named as the entry every row of a list or key of an `additionalProperties` entry renders from, so it is logged once
  const entry = use(TemplateWarnEntryContext);
  const extraKeyDepths = entry?.fieldPath === fieldPath ? entry.additionalDepths : undefined;
  useEffect(() => {
    if (unlisted >= 0) {
      logOnce(
        `Form: the \`anyOf\`/\`oneOf\` field ${entryLabelForLog(fieldPath, registry.globalFormOptions, extraKeyDepths)} renders an option at index ${unlisted} that its schema doesn't list. While the field shows it, the form fills no listed option's defaults into the field and omits nothing in it, and the schema can't validate it, so list the option in the schema. An option counts as listed when it is a listed option, a copy of one, or a copy with another \`title\` or \`description\` of its own, each listed option counting once; a copy changed anywhere else, such as in a property's \`title\`, counts as added.`,
      );
    }
  }, [unlisted, fieldPath, registry.globalFormOptions, extraKeyDepths]);
  const { selectedOption, selectOption } = above ?? own;
  return useMemo(() => ({ selectedOption, selectOption }), [selectedOption, selectOption]);
}
