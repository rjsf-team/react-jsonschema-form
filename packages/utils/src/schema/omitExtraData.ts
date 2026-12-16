import {
  absentKeywordAllows,
  additionalPropertiesKeyword,
  getMatchingPatternProperties,
  patternRegExp,
} from '../additionalPropertiesUtils.ts';
import allowsNoValue from '../allowsNoValue.ts';
import allowsNoValueUntyped from '../allowsNoValueUntyped.ts';
import {
  ADDITIONAL_PROPERTIES_KEY,
  ADDITIONAL_PROPERTY_FLAG,
  ALL_OF_KEY,
  ANY_OF_KEY,
  DEPENDENCIES_KEY,
  DEPENDENT_REQUIRED_KEY,
  DEPENDENT_SCHEMAS_KEY,
  ELSE_KEY,
  GUESSED_TYPE_FLAG,
  IF_KEY,
  NOT_KEY,
  ONE_OF_KEY,
  PATTERN_PROPERTIES_KEY,
  REF_KEY,
  RJSF_REF_CYCLE_KEY,
  THEN_KEY,
  UNEVALUATED_PROPERTIES_KEY,
} from '../constants.ts';
import declaredWithoutOwnValue from '../declaredWithoutOwnValue.ts';
import getRenderedOptionSchema from '../getRenderedOptionSchema.ts';
import getSchemaType from '../getSchemaType.ts';
import getSchemaTypeForValue from '../getSchemaTypeForValue.ts';
import getXxxOfOptions from '../getXxxOfOptions.ts';
import hasSchemaMarker from '../hasSchemaMarker.ts';
import isContainerValue from '../isContainerValue.ts';
import isObject, { isSchemaObject } from '../isObject.ts';
import isWholeValueSelect from '../isWholeValueSelect.ts';
import { withoutConstants } from '../keepsOwnFields.ts';
import rendersOwnFieldBesideOption from '../rendersOwnFieldBesideOption.ts';
import setOwn from '../setOwn.ts';
import type {
  FieldPathList,
  FormContextType,
  FormFieldState,
  GenericObjectType,
  RJSFSchema,
  SchemaContext,
  StrictRJSFSchema,
} from '../types.ts';
import fieldShownOption, { rendersOptionsAsSelect, shownOrOutside } from './fieldShownOption.ts';
import { copyOfData } from './getClosestMatchingOption.ts';
import { isPlacedInRoot, matchesAsWritten, optionNodeOf } from './getFirstMatchingOption.ts';
import type { OptionNode } from './getFirstMatchingOption.ts';
import { getRestItemsKeyword } from './getItemSchema.ts';
import { isHandedOut } from './graph/handedOut.ts';
import buildPlan, { mergedBesideDependencies } from './graph/mergePlan.ts';
import type { MergePlan, PlanPolicy } from './graph/mergePlan.ts';
import nodeOfSchema from './graph/nodeOfSchema.ts';
import parseSchemaGraph from './graph/parseSchemaGraph.ts';
import type { NodeId, ObjectNode, SchemaGraph } from './graph/parseSchemaGraph.ts';
import { provenanceOf, readProvenance } from './graph/provenance.ts';
import { schemaFrom } from './graph/schemaFrom.ts';
import { declaresNoKey, declaresUnconditionally, pointerTo, scopeOf } from './graph/validationTargets.ts';
import keepsOwnFieldsIn from './keepsOwnFieldsIn.ts';
import retrieveSchema, {
  expandRefCycle,
  fieldOf,
  getValidationTarget,
  joinOptionExtraKeys,
  planOfView,
  stubExistingAdditionalProperties,
} from './retrieveSchema.ts';
import { DEPENDENT_SCHEMA_KEYWORDS, EXTRA_KEY_KEYWORDS } from './schemaKeywords.ts';

/** Returns true when a form value is considered empty: null/undefined/'', an empty array, or a plain
 * object whose every own value is itself empty (recursive). Scalars like `0` and `false` are not empty.
 *
 * @param value - The value to check
 * @returns - True if the value is considered empty, false otherwise
 * @testSeam Exported for utils' own tests
 */
export function isValueEmpty(value: unknown): boolean {
  if (value == null || value === '') {
    return true;
  }
  if (Array.isArray(value)) {
    return value.length === 0;
  }
  if (isObject(value)) {
    return Object.values(value).every(isValueEmpty);
  }
  return false;
}

/** The filtered data, in the type of the data it was filtered from */
function dataOf<T>(value: unknown): T | undefined;
function dataOf(value: unknown): unknown {
  return value;
}

/** Plans a field with none of the parts its data decides: no `if` applies a branch, and with no data no `dependencies`
 * entry qualifies and no option is chosen
 */
const UNCONDITIONAL: PlanPolicy = { allOf: true, conditions: false };

/** The branch the `if` of `schema` applies whatever the value: its `then` where every value meets the `if` (`true` or
 * `{}`), its `else` where none does (`false`)
 */
function constantBranch<S extends StrictRJSFSchema>({ if: condition, then, else: otherwise }: S): unknown {
  if (condition === true || (isObject(condition) && Object.keys(condition).length === 0)) {
    return then;
  }
  return condition === false ? otherwise : undefined;
}

/** Whether the field `graph` and `seeds` plan allows no value whatever it holds: read with none of its `if` branches,
 * `dependencies` entries or options applied, which are what the value it holds decides, but the branch of an `if` that
 * every value meets or none does, which no value decides. A branch already followed on the way, as one a `$ref` leads
 * back to, adds nothing, so it ends the walk
 *
 * @param context - The `SchemaContext` the field is planned with
 * @param field - The graph and seeds of the field
 * @param [followed] - The branches already followed
 * @returns - True when no value is valid against the field
 */
export function allowsNoValueOfAny<S extends StrictRJSFSchema, F extends FormContextType>(
  context: SchemaContext<S, F>,
  { graph, seeds }: Pick<MergePlan<S>, 'graph' | 'seeds'>,
  followed = new Set<object>(),
): boolean {
  const { schema: planned } = buildPlan<S, F>({ context, graph, seeds, policy: UNCONDITIONAL });
  const branch = constantBranch(planned);
  if (allowsNoValue<S>(planned) || branch === false) {
    return true;
  }
  if (!isSchemaObject<S>(branch) || followed.has(branch)) {
    return false;
  }
  followed.add(branch);
  return allowsNoValueOfAny<S, F>(context, fieldOf<S>(graph, branch), followed);
}

/** The keywords whose presence makes `retrieveSchema()` merge other schemas into a field or stub its data's extra keys */
const MERGING_KEYWORDS = new Set([
  REF_KEY,
  ALL_OF_KEY,
  ANY_OF_KEY,
  ONE_OF_KEY,
  IF_KEY,
  THEN_KEY,
  ELSE_KEY,
  NOT_KEY,
  DEPENDENCIES_KEY,
  DEPENDENT_SCHEMAS_KEY,
  DEPENDENT_REQUIRED_KEY,
  ADDITIONAL_PROPERTIES_KEY,
  PATTERN_PROPERTIES_KEY,
  UNEVALUATED_PROPERTIES_KEY,
]);

/** Whether `schema` holds any of `MERGING_KEYWORDS` */
function mergesAny(schema: object): boolean {
  for (const key in schema) {
    if (MERGING_KEYWORDS.has(key)) {
      return true;
    }
  }
  return false;
}

/** Whether the field of `property` renders no field for a value: a `true` or a schema that merges nothing in and that
 * `getSchemaType()` reads no type from, such as `{}`, a list's `items` alone or only annotations. `SchemaField` renders
 * it as unsupported, or nothing where an option leaves it as `{}`
 */
function rendersNoValueField(property: unknown): boolean {
  return property === true || (isObject(property) && !mergesAny(property) && getSchemaType(property) === undefined);
}

/** Where a field sits in the data: the key it has in its parent, which sits at `parent`; undefined at the root. The walk
 * spells a field's path out only where the option it shows is asked for
 */
type Place = { readonly parent: Place; readonly key: string | number } | undefined;

/** The path to `place` */
function pathOf(place: Place): FieldPathList {
  const path: FieldPathList = [];
  for (let at = place; at; at = at.parent) {
    path.unshift(at.key);
  }
  return path;
}

/** Whether `property` is no extra key `retrieveSchema()` stubbed */
function isNoExtraKey(_key: string, property: unknown): boolean {
  return !hasSchemaMarker(property, ADDITIONAL_PROPERTY_FLAG);
}

/** The types whose field renders fields of its own for the values in it */
const CONTAINER_TYPES = new Set(['object', 'array']);

/** Returns what two fields rendering the same value each kept of it, together: an object both kept takes the keys
 * either kept, and an array the items either kept
 */
function keptByEither(first: unknown, second: unknown): unknown {
  if (isObject(first) && isObject(second)) {
    const kept: GenericObjectType = { ...first };
    for (const [key, value] of Object.entries(second)) {
      setOwn(kept, key, Object.hasOwn(kept, key) ? keptByEither(kept[key], value) : value);
    }
    return kept;
  }
  if (Array.isArray(first) && Array.isArray(second)) {
    return Array.from({ length: Math.max(first.length, second.length) }, (_, i) => keptByEither(first[i], second[i]));
  }
  return first === undefined ? second : first;
}

/** An option list a field of an object shows, see `PlaceCheck` */
interface ShownList<S extends StrictRJSFSchema> {
  /** The field showing the list, retrieved for the data */
  readonly retrieved: S;
  readonly list: readonly unknown[];
  /** The option of the list it shows */
  readonly index: number;
}

/** An object or a list the walk of `omitExtraData()` reached at the place `path`, which every field there keeps part
 * of
 */
interface PlaceCheck<S extends StrictRJSFSchema> {
  readonly path: FieldPathList;
  readonly data: GenericObjectType | readonly unknown[];
  /** The fields of the object at the place, which are no option or entry beside a field of it; none for a list */
  readonly fields: S[];
  /** The option lists shown at the place */
  readonly shown: ShownList<S>[];
}

/** Whether a value matches a schema */
type Matcher = (value: unknown) => boolean;

/** A place whose object lost a key its data holds, see `PlaceCheck`, with a check of each option of each `oneOf` the
 * object applies whatever the data
 */
interface Restorable<S extends StrictRJSFSchema> {
  readonly data: GenericObjectType;
  readonly shown: readonly ShownList<S>[];
  readonly lists: readonly (readonly Matcher[])[];
}

/** The keys `data` holds a value at that `kept`, what is kept of it, doesn't hold */
function droppedKeys(data: GenericObjectType, kept: GenericObjectType): string[] {
  return Object.keys(data).filter((key) => !Object.hasOwn(kept, key) && data[key] !== undefined);
}

/** Returns what `value` holds at `path`, or undefined where it holds nothing there */
function valueAt(value: unknown, path: FieldPathList): unknown {
  let at = value;
  for (const key of path) {
    if (!(isObject(at) || Array.isArray(at)) || !Object.hasOwn(at, key)) {
      return undefined;
    }
    at = Reflect.get(at, key);
  }
  return at;
}

/** The places to restore keys at, by their path: the restore of the place reached by none of the keys, if any, and
 * the places below it, by the next key of their path
 */
interface PathTrie<P> {
  restore?: P;
  readonly below: Map<string | number, PathTrie<P>>;
}

/** Returns `value` with the object at each place of `trie` replaced by what `restore` makes of it, the places below an
 * object first, copying only the containers on the way to a place whose object `restore` changed, so the data the value
 * shares with the form's is left as it is and a value nothing changes in comes back as it is
 */
function restoredIn<P>(
  value: unknown,
  trie: PathTrie<P>,
  restore: (place: P, kept: GenericObjectType) => GenericObjectType,
): unknown {
  let copy: GenericObjectType | unknown[] | undefined;
  for (const [key, below] of trie.below) {
    /* v8 ignore next -- a place is listed only where the value holds an object, so each container on its way holds the next key */
    if ((isObject(value) || Array.isArray(value)) && Object.hasOwn(value, key)) {
      const child: unknown = Reflect.get(value, key);
      const next = restoredIn(child, below, restore);
      if (next !== child) {
        copy ??= Array.isArray(value) ? [...value] : { ...value };
        setOwn(copy, key, next);
      }
    }
  }
  const current = copy ?? value;
  return trie.restore !== undefined && isObject(current) ? restore(trie.restore, current) : current;
}

/** Returns the nodes holding a `oneOf` the dependency entry `entry` applies to the data: the entry, what its `$ref`
 * names and its `allOf` members, each followed the same way, as `scopeOf()` walks them for the merge plan, so an entry
 * wrapping its list in either reads the list as the validator applies it
 */
function oneOfHolders(graph: SchemaGraph, entry: NodeId): ObjectNode[] {
  return scopeOf(graph, entry, 'unconditional').filter(({ raw }) => Array.isArray(raw.oneOf));
}

/** Returns the options of every `oneOf` the dependency entry `entry` applies, see `oneOfHolders()` */
function entryOneOf(graph: SchemaGraph, entry: NodeId): NodeId[] {
  return oneOfHolders(graph, entry).flatMap(({ id }) => graph.subschemas(id, ONE_OF_KEY).map(([, option]) => option));
}

/** Whether the plan `plan` entered the dependency entry `entry` of `key` and chose no option of a `oneOf` it applies,
 * see `oneOfHolders()`, keyed on `key`: one whose options declare the key, of which it merges the one option the value
 * of the key matches, and none where it matches none of them or several
 */
function choseNoKeyedOption(plan: MergePlan, entry: ObjectNode, key: string): boolean {
  const { graph, set } = plan;
  return (
    set.has(entry.id) &&
    oneOfHolders(graph, entry.id).some(
      ({ id }) =>
        !declaresNoKey(graph, id, key) && !graph.subschemas(id, ONE_OF_KEY).some(([, option]) => set.has(option)),
    )
  );
}

/** Drops the data no field of the form renders. The walk reads the fields as the form renders them: each level is the
 * schema `retrieveSchema()` retrieves for the data there, with its `$ref`, `allOf`, `if`/`then`/`else` and
 * `dependencies` merged in and the data's extra keys stubbed where its extra-key keywords take them, and a field
 * offering `anyOf`/`oneOf` options is read through the option it shows. So a key is kept exactly where the form renders
 * a field for it. An optional object left holding only empty values (`null`, `undefined`, `''`, or an array or object
 * holding only such values) is dropped; required properties and scalar values are kept.
 *
 * @param context - The `SchemaContext` that will be forwarded to all the APIs
 * @param schema - The schema for which to filter the formData
 * @param [rootSchema] - The root schema, used primarily to look up `$ref`s
 * @param [formData] - The data for the `Form`
 * @param [fieldState] - The option each field shows, so a field offering `anyOf`/`oneOf` options keeps the data its
 *        shown option describes. Without it, the option a field holding no selection shows for the data: the one
 *        `getClosestMatchingOption()` picks among the options the field retrieved for the data hands out, each
 *        retrieved for the data, which can differ from its pick among the options as written where that retrieval
 *        rebuilds the list, as an `allOf` or a `then` holding options of its own does
 * @returns - The `formData` after omitting extra data, or `undefined` when `formData` is undefined
 */
export default function omitExtraData<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(
  context: SchemaContext<S, F>,
  schema: S,
  rootSchema: S = schemaFrom(schema, {}),
  formData?: T,
  fieldState?: FormFieldState<S>,
): T | undefined {
  /** What the object a rendered option's field is a copy of says of its keys: which it declares, and whether its
   * `additionalProperties: false` closes it to the others
   */
  interface Above {
    isDeclared: (key: string) => boolean;
    closed: boolean;
    /** Whether every `additionalProperties: false` a branch or entry brings in to the object takes a key */
    allows: (key: string) => boolean;
    /** The keys the field of the object beside an option renders, for the option's field */
    rendersBeside?: (key: string) => boolean;
    /** Whether the schema is an `allOf` entry retrieval leaves unmerged or a `dependencies` entry the walk applies, which
     * describes keys of the object beside its own field: it keeps only the keys it declares, and nothing where it
     * declares no object, as `true`, `{}` or `{ required: ['b'] }` don't
     */
    entry?: boolean;
    /** Whether the schema is an option the field of the value shows in place of its own, which holds a value of another
     * type whole, as the field holds it: the option keeps nothing of it, and the value is still valid for the field
     */
    inPlace?: boolean;
    /** The option as written, where the schema is the field of an option the object shows: the parts its value decides
     * are read from it, since the option handed to the field is retrieved for the value with them applied
     */
    writtenOption?: S;
  }

  const retriever = {
    retrieveSchema: (toRetrieve: S, data?: unknown) =>
      retrieveSchema<unknown, S, F>(context, toRetrieve, rootSchema, data),
  };

  /** The names the field that kept each object requires of it, for the objects an optional field kept */
  const requiredOfKept = new WeakMap<object, readonly string[]>();

  /** Keeps what the field of `fieldSchema` at `place` renders of `data`, which is dropped as a whole where nothing of
   * it is described, or where it is an optional object holding only empty values. `shownAbove` names the options
   * already shown at the place and the schemas the `dependencies` entries applied to its value apply, so a `$ref` loop
   * of options showing themselves, or of entries applying themselves, ends
   */
  function omit(
    fieldSchema: unknown,
    data: unknown,
    place: Place,
    required: boolean,
    shownAbove: readonly unknown[] = [],
  ): unknown {
    const kept = keep(fieldSchema, data, place, shownAbove, !required);
    return isEmptyOptional(kept, required) ? undefined : kept;
  }

  /** Whether `value` is an optional object holding only empty values, apart from those the field that kept it requires,
   * which `omit()` drops as holding nothing the user entered
   */
  function isEmptyOptional(value: unknown, required: boolean): boolean {
    if (required || !isObject(value)) {
      return false;
    }
    const requiredKeys = requiredOfKept.get(value) ?? [];
    return Object.keys(value).every((key) => !requiredKeys.includes(key) && isValueEmpty(value[key]));
  }

  /** `fieldSchema` expanded where the form collapses it as a recursive field: the data it holds is still the field's,
   * and the data is finite, so the walk always expands it
   */
  function expanded(fieldSchema: S): S {
    return hasSchemaMarker(fieldSchema, RJSF_REF_CYCLE_KEY) ? expandRefCycle<S>(fieldSchema, rootSchema) : fieldSchema;
  }

  /** Whether `fieldSchema` is a `$ref` naming a `false` definition, which the form retrieves as `{}` but no value meets */
  function namesFalse(fieldSchema: S): boolean {
    const { graph, node } = nodeOfSchema<S>(fieldSchema, rootSchema);
    const own = graph.node(node);
    const target = own.kind === 'schema' && own.ref !== undefined ? graph.node(own.ref) : undefined;
    return target?.kind === 'boolean' && !target.value;
  }

  /** Whether the field of `fieldSchema` allows no value whatever it holds, see `allowsNoValueOfAny()` */
  function allowsNoValueOfAnyField(fieldSchema: S): boolean {
    return allowsNoValueOfAny<S, F>(context, fieldOf<S>(parseSchemaGraph<S>(rootSchema), fieldSchema));
  }

  /** Whether the field of `fieldSchema` renders it as written, so retrieving it would hand it back unchanged: it has one
   * declaration, which merges nothing in and stubs no extra keys, and it is no option or extra key of a field above.
   * Most fields of a long list are such leaves and plain objects, which then skip building a plan per value
   */
  function rendersAsWritten(fieldSchema: S): boolean {
    if (
      mergesAny(fieldSchema) ||
      hasSchemaMarker(fieldSchema, RJSF_REF_CYCLE_KEY) ||
      hasSchemaMarker(fieldSchema, ADDITIONAL_PROPERTY_FLAG)
    ) {
      return false;
    }
    const provenance = provenanceOf<S>(fieldSchema);
    let declaration: unknown = fieldSchema;
    if (provenance) {
      const { seeds, optionOf, declared, stubsOwnExtraKeys, extraKey, graph } = provenance;
      if (!isHandedOut(fieldSchema) || seeds.length !== 1 || optionOf || declared || stubsOwnExtraKeys || extraKey) {
        return false;
      }
      const node = graph.node(seeds[0].node);
      /* v8 ignore next -- a field declared as a boolean is handed out as that boolean, so a handed-out object is planned from an object */
      declaration = node.kind === 'schema' ? node.raw : undefined;
    }
    return (
      isObject(declaration) &&
      (declaration === fieldSchema || !mergesAny(declaration)) &&
      !absentKeywordAllows<S, F>(context, fieldSchema)
    );
  }

  /** Keeps what the field of `fieldSchema` renders of `data` */
  function keep(
    fieldSchema: unknown,
    data: unknown,
    place: Place,
    shownAbove: readonly unknown[],
    dropsEmpty: boolean,
    above?: Above,
  ): unknown {
    if (data === undefined) {
      return undefined;
    }
    // An array item keeps its value whatever its schema allows: its row stays in the form for the user to remove, and
    // its field renders there with its error, see `SchemaField`
    const isItem = typeof place?.key === 'number';
    if (fieldSchema === false) {
      return isItem ? data : undefined;
    }
    // What a field rendering the whole value keeps, which an entry describing no object keeps none of
    const whole = above?.entry ? undefined : data;
    if (!isSchemaObject<S>(fieldSchema)) {
      return whole;
    }
    const asWritten = rendersAsWritten(fieldSchema);
    // A field rendered as written merges nothing in, so one of a primitive type renders its whole value
    if (asWritten && typeof fieldSchema.type === 'string' && !CONTAINER_TYPES.has(fieldSchema.type)) {
      return whole;
    }
    if (asWritten && !above && isPlainContainer(fieldSchema)) {
      return keepPlain(fieldSchema, data, place, dropsEmpty);
    }
    if (!asWritten && namesFalse(fieldSchema)) {
      return isItem ? data : undefined;
    }
    // An extra key that an extra-key keyword describing nothing takes is stubbed with the type its data has, and
    // takes that data whole, unless it is handed out with its own seeds, which can describe it where the merged
    // keywords it was stubbed from don't
    const guessed = hasSchemaMarker(fieldSchema, GUESSED_TYPE_FLAG);
    if (guessed && !provenanceOf(fieldSchema)) {
      return data;
    }
    const field = expanded(fieldSchema);
    const retrieved = asWritten ? field : retrieveSchema<unknown, S, F>(context, field, rootSchema, data);
    if (guessed && hasSchemaMarker(retrieved, GUESSED_TYPE_FLAG)) {
      return data;
    }
    // A field that allows no value is dropped, as the form hides it, unless its own value is the cause: it allows some
    // with none of its own `if` branches, `dependencies` entries or options applied. `SchemaField` asks this of a typed
    // field, which then keeps its control for the user to correct the value, so the value is kept for the validator to
    // report. One with no type of its own has no control to correct it with, so its value is dropped
    if (
      !isItem &&
      allowsNoValue<S>(retrieved) &&
      (allowsNoValueUntyped<S>(retrieved) || allowsNoValueOfAnyField(above?.writtenOption ?? field))
    ) {
      return undefined;
    }
    if (
      !asWritten &&
      !above &&
      !mergesAny(retrieved) &&
      isPlainContainer(retrieved) &&
      unmergedDependencies(retrieved, isObject(data) ? data : {}).length === 0 &&
      mergedLists(retrieved).length === 0
    ) {
      return keepPlain(retrieved, data, place, dropsEmpty);
    }
    // The schema the field is picked by, which lists no constants where the object or array keeps its own fields
    const picked = keepsOwnFieldsIn<S, F>(context, retrieved, rootSchema, data)
      ? withoutConstants<S>(retrieved)
      : retrieved;
    // The options of a select are its constants, which leave no branch to keep data by: an `enum` beside a list makes
    // it one, and a list of constants leaves a `oneOf` beside it to be read
    let written: readonly unknown[] | undefined = getXxxOfOptions<S>(picked)?.options;
    if (written && rendersOptionsAsSelect<S>(picked, written)) {
      const { oneOf } = retrieved;
      written =
        Array.isArray(oneOf) && oneOf !== written && !rendersOptionsAsSelect<S>(retrieved, oneOf) ? oneOf : undefined;
    }
    // A select holds one of its constants as a whole, so an `object` or `array` one has no contents to prune, nor has a
    // container `const`
    if (!written && (isWholeValueSelect<S>(picked) || isContainerValue(retrieved.const))) {
      return whole;
    }
    let option: S | undefined;
    let optionIndex = -1;
    // An index naming no option, as -1 does for none shown, and a `false` option render no field beside the object's
    // own, so the object keeps what its own field renders
    const shown = written
      ? shownOrOutside<S, F>(context, fieldState, pathOf(place), retrieved, written, rootSchema, data, written)
      : undefined;
    // An option a custom field shows outside the list describes data the schema doesn't, which is the field's to keep.
    // An entry is handed the field's whole value, so its list keeps all of it, as it does merged into the field
    if (shown?.isOutside) {
      return data;
    }
    const shownIndex = shown ? shown.index : -1;
    const shownOption: unknown = written?.[shownIndex];
    // The list shown on a list is recorded too, so no key put back below makes the list match an option not shown
    if (isObject(data) || Array.isArray(data)) {
      const check = checkAt(place, data);
      if (!above && isObject(data)) {
        check.fields.push(field);
      }
      if (written && shownIndex >= 0 && !above?.entry) {
        check.shown.push({ retrieved, list: written, index: shownIndex });
      }
    }
    // An option written as `true` is read as `{}`, as it is retrieved
    const optionSchema = shownOption === true ? schemaFrom(rootSchema, {}) : shownOption;
    const writtenOption = isSchemaObject<S>(optionSchema) ? optionSchema : undefined;
    if (writtenOption) {
      optionIndex = shownIndex;
      option = retrieveSchema<unknown, S, F>(context, writtenOption, rootSchema, data);
      if (!rendersOwnFieldBesideOption<S>(retrieved, option)) {
        const ref = getValidationTarget<S>(option, rootSchema).$ref;
        return ref !== undefined && shownAbove.includes(ref)
          ? data
          : keepShownWhole(
              field,
              retrieved,
              option,
              writtenOption,
              data,
              place,
              [...shownAbove, ref],
              dropsEmpty,
              above,
            );
      }
    }
    const type = Array.isArray(picked.type) ? getSchemaTypeForValue<S>(picked, data) : getSchemaType<S>(picked);
    if (type !== getSchemaType<S>(picked)) {
      return whole;
    }
    // A value of another type than the field's is dropped, unless the field is an option shown in place of the value's
    const ofOtherType = above?.inPlace ? whole : undefined;
    if (type === 'array') {
      return Array.isArray(data) ? omitItems(retrieved, data, place) : ofOtherType;
    }
    if (type !== 'object') {
      return whole;
    }
    if (!isObject(data)) {
      return ofOtherType;
    }
    // An object beside the option it shows renders its own field, its extra keys stubbed with the option's, and the
    // option's field, each keeping the keys it renders
    const retrievedOwn = option
      ? retrieveSchema<unknown, S, F>(context, field, rootSchema, data, false, optionIndex)
      : retrieved;
    const own = picked === retrieved ? retrievedOwn : withoutConstants<S>(retrievedOwn);
    const isDeclared = declaredKeys(field, retrieved, option, data, above?.isDeclared);
    const closed = closes(field, retrieved, above);
    const allows = branchesAllow(field, retrieved, above);
    let ownKept: unknown = omitProperties(
      own,
      option,
      data,
      place,
      isDeclared,
      closed,
      allows,
      above?.rendersBeside,
      above?.writtenOption,
    );
    // A `customMergeAllOf` can leave entries unmerged, each describing keys of the object on its own. A key only an
    // entry declares is no key of the object's `properties`, which an `additionalProperties: false` beside the entries
    // rejects, and the form renders no field for it
    const declaredBesideEntries = (key: string) => Object.hasOwn(own.properties ?? {}, key);
    for (const entry of Array.isArray(retrieved.allOf) ? retrieved.allOf : []) {
      ownKept = keptByEither(
        ownKept,
        keep(entry, data, place, shownAbove, false, { isDeclared: declaredBesideEntries, closed, allows, entry: true }),
      );
    }
    // A field renders one of its lists, its `anyOf` before its `oneOf`, and retrieval merges in the option of a list
    // beside `dependencies` the data matches first, and the data has to meet each list: the option of each other list
    // that a field showing it would show keeps the keys it declares, as an entry does, and the object's extra keys
    // its extra-key keywords take, as the object's field showing it would stub them: dropping one could leave the data
    // meeting another option of a `oneOf` too
    const besideLists = [picked.anyOf, picked.oneOf].flatMap((list) =>
      Array.isArray(list) && list !== written && !rendersOptionsAsSelect<S>(picked, list) ? [list] : [],
    );
    for (const list of [...besideLists, ...mergedLists(retrieved)]) {
      const besideOption: unknown =
        list[fieldShownOption<S, F>(context, undefined, [], retrieved, list, rootSchema, data, list)];
      if (isSchemaObject<S>(besideOption)) {
        const declaredBeside = (key: string) => isDeclared(key) || listsAlways(field, besideOption, data)(key);
        ownKept = keptByEither(
          ownKept,
          keep(besideOption, data, place, shownAbove, false, {
            isDeclared: declaredBeside,
            closed,
            allows,
            entry: true,
          }),
        );
        if (EXTRA_KEY_KEYWORDS.some((keyword) => Reflect.get(besideOption, keyword) !== undefined)) {
          const shownBeside = retrieveSchema<unknown, S, F>(context, besideOption, rootSchema, data);
          const stubbed = stubExistingAdditionalProperties<unknown, S, F>(
            context,
            retrieved,
            rootSchema,
            data,
            shownBeside,
          );
          ownKept = keptByEither(
            ownKept,
            omitProperties(stubbed, shownBeside, data, place, declaredBeside, closed, allows),
          );
        }
      }
    }
    // An entry applying what one applied to the value already applies adds nothing, so a schema applying itself again
    // through one ends (#6052). Entries applying one schema are walked once, and the walk of one applies none of the
    // others again, as this walk applies them
    const entries = new Map<unknown, unknown>();
    for (const [entry, applies] of unmergedDependencies(retrieved, data)) {
      if (!shownAbove.includes(applies) && !entries.has(applies)) {
        entries.set(applies, entry);
      }
    }
    const applying = [...shownAbove, ...entries.keys()];
    for (const entry of entries.values()) {
      ownKept = keptByEither(
        ownKept,
        keep(entry, data, place, applying, false, { isDeclared, closed, allows, entry: true }),
      );
    }
    // The option's field renders from a copy of the object holding what its branches add, so the keys it declares
    // are the object's and the option's
    const kept = option
      ? keptByEither(
          ownKept,
          keep(getRenderedOptionSchema<S>(retrieved, option), data, place, shownAbove, false, {
            isDeclared: (key) => isDeclared(key) || listsAlways(field, option, data)(key),
            closed,
            allows,
            rendersBeside: (key) => Object.hasOwn(own.properties ?? {}, key),
            writtenOption,
          }),
        )
      : ownKept;
    if (dropsEmpty && isObject(kept)) {
      requiredOfKept.set(kept, [...(own.required ?? []), ...(option?.required ?? [])]);
    }
    return kept;
  }

  /** Keeps what the field of the option `option`, which `field`, retrieved as `retrieved`, shows in place of a field of
   * its own, renders of `data`; `writtenOption` is the option as written. The option's field renders from a copy of the
   * object, so the keys it declares are the object's, a field's above and the option's own, as for an option inside
   * another option
   */
  function keepShownWhole(
    field: S,
    retrieved: S,
    option: S,
    writtenOption: S | undefined,
    data: unknown,
    place: Place,
    shownAbove: readonly unknown[],
    dropsEmpty: boolean,
    above: Above | undefined,
  ): unknown {
    const values = isObject(data) ? data : {};
    const declaredBeside = declaredKeys(field, retrieved, option, values, above?.isDeclared);
    const declaredByOption = listsAlways(field, option, values);
    return keep(getRenderedOptionSchema<S>(retrieved, option), data, place, shownAbove, dropsEmpty, {
      isDeclared: (key) => declaredBeside(key) || declaredByOption(key),
      closed: closes(field, retrieved, above),
      allows: branchesAllow(field, retrieved, above),
      entry: above?.entry,
      inPlace: true,
      writtenOption,
    });
  }

  /** Returns whether the object of `field`, retrieved as `retrieved`, or a field above, is closed by an
   * `additionalProperties: false` that applies whatever the data: the object's own, what its `$ref` names or an `allOf`
   * entry's, which rejects the keys only a `then`/`else` or a dependency declares (#5194). A `false` that only such a
   * branch brings in rejects no key the branch declares itself, and retrieval merged those into the object's
   * `properties`
   */
  function closes(field: S, retrieved: S, above: Above | undefined): boolean {
    if (above?.closed === true) {
      return true;
    }
    if (retrieved.additionalProperties !== false) {
      return false;
    }
    const { graph, node } = nodeOfSchema<S>(field, rootSchema);
    return scopeOf<S>(graph, node, 'unconditional').some(
      ({ raw }) => Reflect.get(raw, ADDITIONAL_PROPERTIES_KEY) === false,
    );
  }

  /** Returns whether each `additionalProperties: false` that a `then`/`else` or a `dependencies` entry the plan
   * `retrieved` was merged from brings in, or one a field above brings in, takes a key: one its own `properties`
   * name or its own `patternProperties` match, as a validator reads it
   */
  function branchesAllow(field: S, retrieved: S, above: Above | undefined): (key: string) => boolean {
    const plan = retrieved.additionalProperties === false ? planOfView(retrieved) : undefined;
    const closers: StrictRJSFSchema[] = [];
    if (plan) {
      const { graph, node } = nodeOfSchema<S>(field, rootSchema);
      // An option retrieval merges beside `dependencies` is one the form renders, which the data need not match
      const always = new Set([
        ...scopeOf<S>(graph, node, 'unconditional').map(({ id }) => id),
        ...plan.choices.flatMap(({ dependencies, options }) => (dependencies ? options : [])),
      ]);
      for (const id of plan.set) {
        const closer = plan.graph.node(id);
        if (closer.kind === 'schema' && !always.has(id) && closer.raw.additionalProperties === false) {
          closers.push(closer.raw);
        }
      }
    }
    return (key) =>
      (above?.allows(key) ?? true) &&
      closers.every(
        (closer) =>
          Object.hasOwn(closer.properties ?? {}, key) ||
          Object.keys(closer.patternProperties ?? {}).some((pattern) => patternRegExp(pattern).test(key)),
      );
  }

  /** Returns the lists beside `dependencies` whose option the data matches first the plan `retrieved` was merged from
   * merged in, which the field renders no selector for
   */
  function mergedLists(retrieved: S): unknown[][] {
    return (planOfView(retrieved)?.choices ?? []).flatMap((choice) =>
      mergedBesideDependencies(choice) && Array.isArray(choice.list) && choice.list !== retrieved[choice.keyword]
        ? [choice.list]
        : [],
    );
  }

  /** Returns the `dependencies` and `dependentSchemas` entries whose key `data` holds that the plan `retrieved` was
   * merged from left unmerged, each with what it applies: an entry of a schema the plan merged that the plan didn't
   * enter, as it doesn't where the schema holding the entry doesn't declare its key, and one it entered whose keyed
   * `oneOf` it chose no option of, as it doesn't where the data matches none of them or several. Every entry whose key
   * the data holds keeps the data it describes, as a form written for dependencies expects
   */
  function unmergedDependencies(retrieved: S, data: GenericObjectType): [entry: unknown, applies: unknown][] {
    const plan = planOfView(retrieved);
    if (!plan?.readsData) {
      return [];
    }
    const { graph, set } = plan;
    const unmerged: [unknown, unknown][] = [];
    for (const id of set) {
      const holder = graph.node(id);
      const raw = holder.kind === 'schema' ? holder.raw : {};
      for (const keyword of [DEPENDENCIES_KEY, DEPENDENT_SCHEMAS_KEY]) {
        // The data's keys are matched against the entries as written before the graph is asked for any entry
        const entries: unknown = Reflect.get(raw, keyword);
        for (const trigger of Object.keys(isObject(entries) ? entries : {})) {
          // A list of names and a boolean entry declare no key to keep
          const entry =
            Object.hasOwn(data, trigger) && data[trigger] !== undefined ? graph.child(id, keyword, trigger) : undefined;
          const entryNode = entry === undefined ? undefined : graph.node(entry);
          // A `dependentSchemas` entry the plan leaves unread is one the form doesn't read, which keeps no key
          const unread = keyword === DEPENDENCIES_KEY && entryNode !== undefined && !set.has(entryNode.id);
          if (entryNode?.kind === 'schema' && (unread || choseNoKeyedOption(plan, entryNode, trigger))) {
            // An entry that is a `$ref` alone applies what it names
            unmerged.push([
              entryNode.raw,
              entryNode.pureRef && entryNode.ref !== undefined ? entryNode.ref : entryNode.id,
            ]);
          }
        }
      }
    }
    return unmerged;
  }

  /** Returns the keys of `data` that a `dependencies` or `dependentSchemas` entry the plan `own` was merged from is
   * keyed on, where the keyed `oneOf` option the plan merged declares the key. Retrieval leaves such a key out of the
   * option it merges in, since the object usually declares it, so where the object doesn't, no field renders it, but
   * the option applying to the data declares it, and dropping it would drop the option's keys on the next change
   */
  function keyedOptionTriggers(own: S, data: GenericObjectType): string[] {
    const plan = planOfView(own);
    if (!plan?.readsData) {
      return [];
    }
    const { graph, set } = plan;
    return [...set].flatMap((id) =>
      DEPENDENT_SCHEMA_KEYWORDS.flatMap((keyword) =>
        graph
          .subschemas(id, keyword)
          .flatMap(([trigger, entry]) =>
            Object.hasOwn(data, trigger) &&
            data[trigger] !== undefined &&
            entryOneOf(graph, entry).some(
              (chosen) => set.has(chosen) && declaresUnconditionally(graph, chosen, trigger),
            )
              ? [trigger]
              : [],
          ),
      ),
    );
  }

  /** Returns whether the object of `field`, showing `option`, declares a key whatever the data: the object, what its
   * `$ref` names or its `allOf` entries, a `dependencies` or `dependentSchemas` entry the data triggers and the form
   * reads, an option of a list beside `dependencies`, which retrieval merges in as the validator reads it, the option,
   * or a field above, and not a `then` or `else` branch, as an `additionalProperties: false` beside them reads it
   * (#5194). An entry the form leaves unread is one `retrieved`, the field retrieved for the data, still holds under its
   * keyword, see `applyDependencies()` in the merge plan
   */
  function declaredKeys(
    field: S,
    retrieved: S,
    option: S | undefined,
    data: GenericObjectType,
    declaredAbove?: (key: string) => boolean,
  ): (key: string) => boolean {
    if (declaredAbove) {
      return declaredAbove;
    }
    let found: ReturnType<typeof nodeOfSchema<S>> | undefined;
    // The keyed `oneOf` option of an entry the plan merged in declares the keys it merged, as the entry does
    const merged = planOfView(retrieved)?.set;
    return (key) => {
      found ??= nodeOfSchema<S>(field, rootSchema);
      const { graph, node } = found;
      const declaresMerged = (entry: NodeId) =>
        declaresUnconditionally<S>(graph, entry, key) ||
        entryOneOf(graph, entry).some(
          (chosen) => merged?.has(chosen) === true && declaresUnconditionally<S>(graph, chosen, key),
        );
      return (
        declaresUnconditionally<S>(graph, node, key) ||
        scopeOf<S>(graph, node, 'unconditional').some(
          ({ id, raw }) =>
            DEPENDENT_SCHEMA_KEYWORDS.some((keyword) => {
              const unread: unknown = retrieved[keyword];
              return graph
                .subschemas(id, keyword)
                .some(
                  ([trigger, entry]) =>
                    Object.hasOwn(data, trigger) &&
                    data[trigger] !== undefined &&
                    !(isObject(unread) && Object.hasOwn(unread, trigger)) &&
                    declaresMerged(entry),
                );
            }) ||
            (Object.hasOwn(raw, DEPENDENCIES_KEY) &&
              [ANY_OF_KEY, ONE_OF_KEY].some((keyword) =>
                graph.subschemas(id, keyword).some(([, listed]) => declaresUnconditionally<S>(graph, listed, key)),
              )),
        ) ||
        (option !== undefined && Object.hasOwn(option.properties ?? {}, key) && listsAlways(field, option, data)(key))
      );
    };
  }

  /** Returns whether `option`, an option of a list the object of `field` offers, declares a key that an option of a
   * list the object offers whatever the data declares too: an option of a list only a `then` or `else` brings in
   * declares its keys no more than the branch does, as an `additionalProperties: false` beside it reads it (#5194)
   */
  function listsAlways(field: S, option: S, data: GenericObjectType): (key: string) => boolean {
    const declaredByOption = declaredKeys(option, option, undefined, data);
    return (key) => {
      const { graph, node } = nodeOfSchema<S>(field, rootSchema);
      return (
        declaredByOption(key) &&
        scopeOf<S>(graph, node, 'unconditional').some(({ id }) =>
          [ANY_OF_KEY, ONE_OF_KEY].some((keyword) =>
            graph.subschemas(id, keyword).some(([, listed]) => declaresUnconditionally<S>(graph, listed, key)),
          ),
        )
      );
    };
  }

  /** Keeps the keys of `data` the object field of `own` renders a field for and its extra-key keywords take, each as
   * its field keeps it. Those keywords are the object's joined with those of the `option` shown beside it, as
   * `retrieveSchema()` stubs the extra keys. Where they hold `additionalProperties: false`, a key is kept only where
   * `isDeclared` says the object declares it or a pattern takes it. A key that `rendersBeside` says the field of the
   * object beside an option renders is left to that field where the option's own renders no field for its value.
   * `writtenOption` is the option as written where `own` is the schema of an option the object shows
   */
  function omitProperties(
    own: S,
    option: S | undefined,
    data: GenericObjectType,
    place: Place,
    isDeclared: (key: string) => boolean,
    closed: boolean,
    allows: (key: string) => boolean,
    rendersBeside?: (key: string) => boolean,
    writtenOption?: S,
  ): GenericObjectType {
    // An option holding no extra-key keyword joins nothing to the object's
    const keywords =
      option && EXTRA_KEY_KEYWORDS.some((keyword) => Reflect.get(option, keyword) !== undefined)
        ? joinOptionExtraKeys<S>(own, option)
        : own;
    const extra = absentKeywordAllows<S, F>(context, keywords) ? true : additionalPropertiesKeyword<S>(keywords);
    const patterned = isObject(keywords.patternProperties) && Object.keys(keywords.patternProperties).length > 0;
    const byPattern = (key: string) =>
      patterned && Object.keys(getMatchingPatternProperties<S>(keywords, key)).length > 0;
    const patternForbids = (key: string) =>
      patterned && Object.values(getMatchingPatternProperties<S>(keywords, key)).includes(false);
    // A closed option rejects the keys it doesn't declare, whatever the object beside it declares in a branch
    const optionCloses = option !== undefined && additionalPropertiesKeyword<S>(option) === false;
    const takes = (key: string, property: unknown) =>
      !patternForbids(key) &&
      allows(key) &&
      !(rendersBeside?.(key) && rendersNoValueField(property)) &&
      (hasSchemaMarker(property, ADDITIONAL_PROPERTY_FLAG)
        ? byPattern(key) || (extra !== undefined && extra !== false)
        : (!closed && !optionCloses) || isDeclared(key) || byPattern(key));
    // A key the object only names in `required` is one no extra-key keyword rejects, or none of the form's fields
    // would validate
    return keptProperties(own, data, place, takes, (key) => takes(key, undefined) && extra !== false, writtenOption);
  }

  /** Whether `container`, which holds no keyword that merges or takes extra keys, is a container field whose contents
   * `keepPlain()` keeps: one of a single container type that no `const` or `enum` makes a select of whole values, and
   * whose absent `additionalProperties` takes no extra key
   */
  function isPlainContainer(container: S): boolean {
    return (
      (container.type === 'object' || container.type === 'array') &&
      container.const === undefined &&
      container.enum === undefined &&
      !absentKeywordAllows<S, F>(context, container)
    );
  }

  /** Keeps what the field of `container`, a plain container, see `isPlainContainer()`, renders of `data`: an object each
   * key its `properties` name, a list its items
   */
  function keepPlain(container: S, data: unknown, place: Place, dropsEmpty: boolean): unknown {
    if (container.type === 'array') {
      return Array.isArray(data) ? omitItems(container, data, place) : undefined;
    }
    if (!isObject(data)) {
      return undefined;
    }
    const kept = keptProperties(container, data, place, isNoExtraKey, () => true);
    if (dropsEmpty) {
      requiredOfKept.set(kept, container.required ?? []);
    }
    return kept;
  }

  /** Keeps the keys of `data` that the `properties` of `own` name and `takes` takes, each as its property's field keeps
   * it, and whole those its `required` alone names, or a merged keyed option alone declares (`keyedOptionTriggers()`),
   * that `takesRequired` takes: the object declares them all the same, and dropping one would leave the data failing
   * the `required`, or no longer meeting the option. A key holding `undefined` is absent to both, as to the validator.
   * `writtenOption` is the option as written where `own` is the schema of an option the object shows
   */
  function keptProperties(
    own: S,
    data: GenericObjectType,
    place: Place,
    takes: (key: string, property: unknown) => boolean,
    takesRequired: (key: string) => boolean,
    writtenOption?: S,
  ): GenericObjectType {
    const required = own.required ?? [];
    const kept: GenericObjectType = {};
    for (const [key, property] of Object.entries(own.properties ?? {})) {
      if (Object.hasOwn(data, key) && takes(key, property)) {
        const isRequired = required.includes(key);
        const propertyPlace = { parent: place, key };
        let value = omit(property, data[key], propertyPlace, isRequired);
        // A value a condition of the object reads to leave its property allowing none is kept where the form renders
        // the property's control, pruned as the property is declared without it, for the validator to report, where
        // dropping it would submit the form without it. An optional object holding only empty values holds nothing
        // to report, so it is dropped as `omit()` drops it elsewhere
        if (value === undefined && data[key] !== undefined && !isEmptyOptional(data[key], isRequired)) {
          const declared = declaredWithoutOwnValue(retriever, own, data, key, writtenOption);
          value = declared && omit(declared, data[key], propertyPlace, isRequired);
        }
        if (value !== undefined) {
          setOwn(kept, key, value);
        }
      }
    }
    for (const key of new Set([...required, ...keyedOptionTriggers(own, data)])) {
      if (
        Object.hasOwn(data, key) &&
        data[key] !== undefined &&
        !Object.hasOwn(own.properties ?? {}, key) &&
        takesRequired(key)
      ) {
        setOwn(kept, key, data[key]);
      }
    }
    return kept;
  }

  /** Keeps the items of `data` the array field of `arraySchema` renders: those a tuple's positions describe and those
   * after them that its rest-items keyword describes, a `false` one included, since the form renders a row for each for
   * the user to remove; a list keeps every item, as its `items` keeps it
   */
  function omitItems(arraySchema: S, data: unknown[], place: Place): unknown[] {
    const { items, prefixItems } = arraySchema;
    const tuple = Array.isArray(prefixItems) ? prefixItems : items;
    if (!Array.isArray(tuple)) {
      return items === undefined ? data : data.map((item, i) => omit(items, item, { parent: place, key: i }, true));
    }
    const rest = arraySchema[getRestItemsKeyword<S>(arraySchema)];
    const length = rest === undefined ? Math.min(tuple.length, data.length) : data.length;
    return data
      .slice(0, length)
      .map((item, i) => omit(i < tuple.length ? tuple[i] : rest, item, { parent: place, key: i }, true));
  }

  /** The objects the walk reached, by their path: the data there, the fields declaring it there that no field above
   * renders a copy of, and the selections of option lists shown there
   */
  const checks = new Map<string, PlaceCheck<S>>();

  /** Returns the record of the place `place`, which holds `data` */
  function checkAt(place: Place, data: GenericObjectType | readonly unknown[]): PlaceCheck<S> {
    const path = pathOf(place);
    const key = JSON.stringify(path);
    let check = checks.get(key);
    if (check === undefined) {
      check = { path, data, fields: [], shown: [] };
      checks.set(key, check);
    }
    return check;
  }

  /** Returns, for each `oneOf` the object of `fields` applies whatever the data, a check of each of its options. The
   * lists are read from the declarations of the object in the root, and each option is checked as the subschema of the
   * root it is, so a precompiled validator holds a function for it; a list with an option the root holds nowhere is left
   * out
   */
  function oneOfListsOf(fields: readonly S[]): Matcher[][] {
    const rootGraph = parseSchemaGraph<S>(rootSchema);
    return fields.flatMap((field) => {
      const { graph, seeds } = readProvenance<S>(field, rootGraph) ?? fieldOf<S>(rootGraph, field);
      const holders = new Set(seeds.flatMap(({ node }) => scopeOf<S>(graph, node, 'unconditional')));
      return [...holders].flatMap(({ id, raw }) => {
        if (!Array.isArray(raw.oneOf)) {
          return [];
        }
        const options = graph.subschemas(id, ONE_OF_KEY);
        const list = options.flatMap(([, option]) => optionMatcher(graph, option) ?? []);
        return list.length === options.length ? [list] : [];
      });
    });
  }

  /** Returns `kept`, what every field at the place of `check` kept of its data together, once optional objects left
   * empty are dropped, with keys of the data they dropped put back where the data meets each of `lists`, the `oneOf`s
   * the object applies whatever the data, and `kept` doesn't: a key one option rejects can be what keeps the data from
   * matching it, and dropping it leaves the data matching two options (#6096). A dropped key is put back only where it
   * brings the data closer to meeting each `oneOf` and to leaving each list shown at the place showing the option it
   * shows to a field holding no pick, so a key neither needs is still dropped; where no key does that alone, every
   * dropped key is, if that meets them
   */
  function keptMeetingOneOf({ data, shown, lists }: Restorable<S>, kept: GenericObjectType): GenericObjectType {
    const dropped = droppedKeys(data, kept);
    // How far `value` is from matching exactly one option of each list
    const missBy = (value: unknown) =>
      lists.reduce((sum, list) => sum + Math.abs(list.filter((matches) => matches(value)).length - 1), 0);
    // How far `value` is from that, and from each list shown at the place showing the option it shows
    const offBy = (value: unknown) =>
      missBy(value) +
      shown.filter(
        ({ retrieved, list, index }) =>
          fieldShownOption<S, F>(context, undefined, [], retrieved, list, rootSchema, value, list) !== index,
      ).length;
    if (missBy(kept) === 0) {
      return kept;
    }
    let restored = kept;
    let off = offBy(kept);
    for (const key of dropped) {
      const candidate = { ...restored };
      setOwn(candidate, key, data[key]);
      const candidateOff = offBy(candidate);
      if (candidateOff < off) {
        restored = candidate;
        off = candidateOff;
      }
      if (off === 0) {
        return restored;
      }
    }
    restored = { ...kept, ...Object.fromEntries(dropped.map((key) => [key, data[key]])) };
    return offBy(restored) === 0 ? restored : kept;
  }

  /** Returns whether data matches the option `option` of a list, checked as the subschema of the root it is, so a
   * precompiled validator holds a function for it. Undefined for an option with no place in the root, such as one of a
   * list a merge built for a property two declarations of it offer lists for, whose list is then not checked
   */
  function optionMatcher(graph: SchemaGraph<S>, node: NodeId): Matcher | undefined {
    const pointer = pointerTo<S>(graph, node);
    if (pointer !== undefined) {
      return (value) => context.validator.isValid(pointer, copyOfData(value).data, graph.rawRoot);
    }
    const option = graph.node(node);
    return option.kind === 'boolean' ? () => option.value : undefined;
  }

  const omitted = omit(schema, formData, undefined, true);
  // The places whose object lost a key it holds while applying a `oneOf` whatever the data
  const trie: PathTrie<Restorable<S>> = { below: new Map() };
  let anyRestorable = false;
  for (const { path, data, fields, shown } of checks.values()) {
    const kept = valueAt(omitted, path);
    const lists = isObject(data) && isObject(kept) && droppedKeys(data, kept).length > 0 ? oneOfListsOf(fields) : [];
    if (isObject(data) && lists.length > 0) {
      let at = trie;
      for (const key of path) {
        const below = at.below.get(key) ?? { below: new Map() };
        at.below.set(key, below);
        at = below;
      }
      at.restore = { data, shown, lists };
      anyRestorable = true;
    }
  }
  if (!anyRestorable) {
    return dataOf<T>(omitted);
  }
  // Keys a `oneOf` dropped are put back only where the omitted data has an error the form reports that the data as
  // loaded doesn't, and only where the result then has none, short of data of an option a field doesn't show. So the
  // form blocks no submit the omit alone lets through. Only the root is checked, as the form validates it: a precompiled validator holds no
  // function for an ordinary subschema
  const { reportedErrors } = fieldState ?? {};
  const { graph, node } = nodeOfSchema<S>(schema, rootSchema);
  if (!reportedErrors && node !== graph.root) {
    return dataOf<T>(omitted);
  }
  // The data is validated as a copy of its arrays and plain objects, so a validator that writes to them, such as with
  // Ajv's `useDefaults`, changes neither the caller's data nor the result. Any other value, such as a function, which
  // `structuredClone()` throws on, is handed over as it is
  const errorsOf = (value: unknown) =>
    new Set(
      (reportedErrors
        ? reportedErrors(copyOfData(value).data)
        : context.validator.validateFormData(
            copyOfData(value).data,
            rootSchema,
            undefined,
            undefined,
            undefined,
            undefined,
            // The titles name no error here, so none are looked up
            () => undefined,
          ).errors
      ).map(({ property, name, schemaPath, message }) => JSON.stringify([property, name, schemaPath ?? message])),
    );
  const omittedErrors = errorsOf(omitted);
  if (omittedErrors.size === 0) {
    return dataOf<T>(omitted);
  }
  const loadedErrors = errorsOf(formData);
  const addsNoError = (errors: ReadonlySet<string>) => [...errors].every((error) => loadedErrors.has(error));
  if (addsNoError(omittedErrors)) {
    return dataOf<T>(omitted);
  }
  const restored = restoredIn(omitted, trie, keptMeetingOneOf);
  // A restore is refused where it leaves the data at a place it changes matching an option a list there doesn't show
  // but not the one it shows: data of an option the form doesn't submit
  const showsNoOtherOption = [...checks.values()].every(({ path, shown }) => {
    const value = valueAt(restored, path);
    const matches = (option: OptionNode<S>) => matchesAsWritten<S, F>(context, copyOfData(value).data, option);
    return (
      value === valueAt(omitted, path) ||
      shown.every(({ list, index }) => {
        const options = list.map((option) => optionNodeOf<S>(option, rootSchema));
        // An option with no place in the root, as one a merge of lists built, is left unchecked
        return (
          matches(options[index]) ||
          !options.some((option, at) => at !== index && isPlacedInRoot<S>(option) && matches(option))
        );
      })
    );
  });
  return dataOf<T>(restored !== omitted && showsNoOtherOption && addsNoError(errorsOf(restored)) ? restored : omitted);
}
