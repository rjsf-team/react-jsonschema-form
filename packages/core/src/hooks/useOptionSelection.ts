import { use, useCallback, useEffect, useInsertionEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { ALL_OF_KEY, deepEquals, isObject, REF_KEY } from '@rjsf/utils';
import type { FieldPath, FormContextType, Registry, RJSFSchema, StrictRJSFSchema } from '@rjsf/utils';

import ShownOptionContext from '../components/fields/ShownOptionContext.ts';
import type { ReportedOption } from '../components/fields/ShownOptionContext.ts';
import { heldOption, optionListKey, optionsMayDisagreeAbout, shownOption } from '../components/uiState.ts';
import type { UiState } from '../components/uiState.ts';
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
  /** Has `keepSelection()` record the index `read` gives, the option a custom field below shows, until the cleanup it
   * returns runs
   */
  reportShown: (read: () => ReportedOption) => () => void;
}

const noSubscription = () => () => undefined;

/** The keywords an option can declare or keep properties under that `declaresMoreThan()` doesn't follow */
const DECLARING_KEYWORDS = [
  'anyOf',
  'oneOf',
  'if',
  'then',
  'else',
  'dependencies',
  'dependentSchemas',
  'additionalProperties',
  'patternProperties',
  'unevaluatedProperties',
  'prefixItems',
  'additionalItems',
  'unevaluatedItems',
];

/** Whether `option` declares a property, at any depth, an array's `items` included, that `listed` doesn't, or holds a
 * keyword it can declare one under that `listed` doesn't hold equal: only then can it keep data the omit would drop
 * under `listed`, which, unlike a copy stored when the field reported it, the omit retrieves for the data it omits.
 * Where either side holds a `$ref` or an `allOf`, both are compared as `retrieve` gives them, so a copy written or
 * resolved differently from the listed option still compares equal
 */
function declaresMoreThan(
  retrieve: (schema: object) => unknown,
  given: unknown,
  givenListed: unknown,
  seen = new Set<string>(),
): boolean {
  const retrieved = (schema: unknown) => isObject(schema) && (REF_KEY in schema || ALL_OF_KEY in schema);
  const compared = retrieved(given) || retrieved(givenListed);
  if (compared) {
    // Equal sides, or a pair already being compared, end the walk, and with it a recursive `$ref`'s, even one each
    // side writes under a definition of its own. An object met again inside itself is written as a marker, so a schema a
    // dereferencer made circular can't throw, while one the two sides share is written out, so two pairs can't collide
    const ancestors: unknown[] = [];
    const pair = JSON.stringify([given, givenListed], function writeOnce(this: unknown, _key, value: unknown) {
      while (ancestors.length > 0 && ancestors.at(-1) !== this) {
        ancestors.pop();
      }
      if (typeof value === 'object' && value !== null) {
        if (ancestors.includes(value)) {
          return '[met]';
        }
        ancestors.push(value);
      }
      return value;
    });
    if (seen.has(pair) || deepEquals(given, givenListed)) {
      return false;
    }
    seen.add(pair);
  }
  const [option, listed] = [given, givenListed].map((schema) =>
    compared && isObject(schema) ? retrieve(schema) : schema,
  );
  // A list of schemas, such as a nested `oneOf`, holds alike where each entry declares no more than the listed one's, so
  // one written or resolved differently still compares equal
  const holdsAlike = (value: unknown, listedValue: unknown) =>
    deepEquals(value, listedValue) ||
    (Array.isArray(value) &&
      Array.isArray(listedValue) &&
      value.length === listedValue.length &&
      value.every(
        (entry, at) =>
          isObject(entry) && isObject(listedValue[at]) && !declaresMoreThan(retrieve, entry, listedValue[at], seen),
      ));
  // A tuple's `items` holds its item schemas in an array, which the walk below doesn't follow, and beside `prefixItems`
  // an `items` schema opens the items past the tuple, which the walk only reads for properties
  if (
    isObject(option) &&
    [...DECLARING_KEYWORDS, ...(Array.isArray(option.items) || 'prefixItems' in option ? ['items'] : [])].some(
      (keyword) => keyword in option && !(isObject(listed) && holdsAlike(option[keyword], listed[keyword])),
    )
  ) {
    return true;
  }
  const propertiesOf = (schema: unknown) => (isObject(schema) && isObject(schema.properties) ? schema.properties : {});
  const declared = propertiesOf(listed);
  return (
    Object.entries(propertiesOf(option)).some(
      ([key, property]) => !Object.hasOwn(declared, key) || declaresMoreThan(retrieve, property, declared[key], seen),
    ) ||
    (isObject(option) &&
      isObject(option.items) &&
      declaresMoreThan(retrieve, option.items, isObject(listed) && listed.items, seen))
  );
}

/** Where `SchemaField`'s `listed` options store a custom field's option at `index` of `options`: at the listed one it
 * equals, else at the one listed at its place where the field doesn't offer that one, as a relabelled copy of it is,
 * else past them, for one the field offers beyond them, with the option itself where the list doesn't hold it, see
 * `OptionSelection.option`, except a copy declaring nothing the listed one doesn't, which is read as that one. A
 * cleared selection, -1, is stored as it is
 */
function storedIndexOf(
  retrieve: (schema: object) => unknown,
  listed: readonly unknown[] | undefined,
  options: readonly unknown[] | undefined,
  index: number,
): ReportedOption {
  if (!listed || index < 0) {
    return { index };
  }
  const option = options?.[index];
  const at = listed.findIndex((other) => deepEquals(other, option));
  if (at >= 0) {
    return { index: at };
  }
  const isCopy = index < listed.length && !(options ?? []).some((offered) => deepEquals(offered, listed[index]));
  if (isCopy && !declaresMoreThan(retrieve, option, listed[index])) {
    return { index };
  }
  return { index: isCopy ? index : listed.length + index, option };
}

/** `storedIndexOf()`, with the listed options none of `options` is stored at beside an option of the field's own, see
 * `OptionSelection.hidden`
 */
function storedOptionOf(
  retrieve: (schema: object) => unknown,
  listed: readonly unknown[] | undefined,
  options: readonly unknown[] | undefined,
  index: number,
): ReportedOption {
  const stored = storedIndexOf(retrieve, listed, options, index);
  if (stored.option === undefined || !listed || !options) {
    return stored;
  }
  const offered = new Set(options.map((_option, at) => storedIndexOf(retrieve, listed, options, at).index));
  return { ...stored, hidden: listed.flatMap((_option, at) => (offered.has(at) ? [] : [at])) };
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
  reportAbove?: (read: () => ReportedOption) => () => void,
): ShownOptionState {
  const { schemaUtils } = registry;
  const rootSchema = schemaUtils.getRootSchema();
  const retrieve = useCallback((schema: object) => schemaUtils.retrieveSchema(schema as S), [schemaUtils]);
  const list = useMemo(
    () => options && (listKey ?? optionListKey<S>(options, rootSchema)),
    [options, listKey, rootSchema],
  );
  // Only the pick is subscribed to: the data a selection holds for changes as the form commits, without changing the
  // option shown for the data rendered, and a snapshot that changed in the commit would have the field render again
  const readPick = () => (list === undefined ? undefined : uiState.selection(fieldPath, list)?.pick);
  const pick = useSyncExternalStore(list === undefined ? noSubscription : uiState.subscribe, readPick, readPick);
  const { selectedOption, switched } = useMemo(() => {
    if (!options) {
      return { selectedOption: -1, switched: false };
    }
    const stored = list === undefined || pick === undefined ? undefined : uiState.selection(fieldPath, list);
    let selection = stored;
    if (stored && listed && stored.index >= 0) {
      const index = options.findIndex(
        (_option, at) => storedIndexOf(retrieve, listed, options, at).index === stored.index,
      );
      selection = index < 0 ? undefined : { ...stored, index };
    }
    const index = shownOption<T, S, F>(schemaUtils, selection, options, formData, discriminatorField);
    const switchedTo =
      selection !== undefined &&
      index !== selection.index &&
      heldOption<T, S, F>(schemaUtils, selection, options, formData, discriminatorField) === index;
    return { selectedOption: index, switched: switchedTo };
  }, [options, list, listed, pick, uiState, fieldPath, formData, schemaUtils, discriminatorField, retrieve]);
  // The option a value the discriminator names switched to is recorded as the render commits, as an edit inside the
  // field records it, so an edit made elsewhere since begins from the option shown. `SchemaField` records it for a
  // custom field's options, except a switch from one the field offers beyond them, which it doesn't read
  useEffect(() => {
    const from = list === undefined ? undefined : uiState.selection(fieldPath, list)?.index;
    if (switched && list !== undefined && (!listed || (from !== undefined && from >= listed.length))) {
      const count = (listed?.length ?? 0) + (options?.length ?? 0);
      const { index: at, option, hidden } = storedOptionOf(retrieve, listed, options, selectedOption);
      uiState.keep(fieldPath, list, at, formData, pick, count, discriminatorField, option, hidden);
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
    discriminatorField,
    retrieve,
  ]);
  // What the last committed render showed, which the handlers record: they run after it, and read it rather than close
  // over it so that a field's children keep the handlers they were given while the data changes
  const shown = useRef({ index: selectedOption, data: formData, options, pick });
  useInsertionEffect(() => {
    shown.current = { index: selectedOption, data: formData, options, pick };
  }, [selectedOption, formData, options, pick]);
  const shownBelow = useRef<() => ReportedOption>(undefined);
  // The form reads the option the field below reports too, for the data it shows before any pick or edit, see
  // `UiState.show()`
  const reportShown = useCallback(
    (read: () => ReportedOption) => {
      shownBelow.current = read;
      const unshow = list === undefined ? undefined : uiState.show(fieldPath, list, read);
      return () => {
        unshow?.();
        if (shownBelow.current === read) {
          shownBelow.current = undefined;
        }
      };
    },
    [uiState, fieldPath, list],
  );
  useInsertionEffect(() => {
    // The form reads it on every derivation, so the answer is kept while the options and index it was read for stand
    let last: { options: readonly S[] | undefined; index: number; reported: ReportedOption } | undefined;
    return reportAbove?.(() => {
      const { options: at, index } = shown.current;
      const kept = last;
      const reported =
        kept && kept.options === at && kept.index === index
          ? kept.reported
          : storedOptionOf(retrieve, listed, at, index);
      last = { options: at, index, reported };
      return reported;
    });
  }, [listed, reportAbove, retrieve]);
  const selectOption = useCallback(
    (index: number, holdsFor?: readonly unknown[]) => {
      if (list === undefined) {
        return;
      }
      const { options: shownOptions, data } = shown.current;
      const { index: at, option, hidden } = storedOptionOf(retrieve, listed, shownOptions, index);
      uiState.select(fieldPath, list, at, holdsFor ?? [data], discriminatorField, option, hidden);
    },
    [list, listed, uiState, fieldPath, discriminatorField, retrieve],
  );
  const keepSelection = useCallback(() => {
    if (list !== undefined) {
      const { current } = shown;
      const below = shownBelow.current?.();
      // A reported index is the option the field below shows, even one it offers beyond the schema's list
      uiState.keep(
        fieldPath,
        list,
        below?.index ?? current.index,
        current.data,
        current.pick,
        below === undefined ? current.options?.length : undefined,
        discriminatorField,
        below?.option,
        below?.hidden,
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
    () => ({ list, selectedOption, selectOption, keepSelection, editOwnProperty, reportShown }),
    [list, selectedOption, selectOption, keepSelection, editOwnProperty, reportShown],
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
  const { selectedOption, selectOption } = above ?? own;
  return useMemo(() => ({ selectedOption, selectOption }), [selectedOption, selectOption]);
}
