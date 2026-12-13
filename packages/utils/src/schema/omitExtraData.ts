import {
  absentKeywordAllows,
  additionalPropertiesKeyword,
  getMatchingPatternProperties,
  patternRegExp,
} from '../additionalPropertiesUtils.ts';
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
import getRenderedOptionSchema from '../getRenderedOptionSchema.ts';
import getSchemaType from '../getSchemaType.ts';
import getSchemaTypeForValue from '../getSchemaTypeForValue.ts';
import getXxxOfOptions from '../getXxxOfOptions.ts';
import hasSchemaMarker from '../hasSchemaMarker.ts';
import isContainerValue from '../isContainerValue.ts';
import isObject, { isSchemaObject } from '../isObject.ts';
import isWholeValueSelect from '../isWholeValueSelect.ts';
import { propertyToPath } from '../pathUtils.ts';
import rendersOwnFieldBesideOption from '../rendersOwnFieldBesideOption.ts';
import setOwn from '../setOwn.ts';
import type {
  FieldPathList,
  FormContextType,
  FormFieldState,
  GenericObjectType,
  RJSFSchema,
  RJSFValidationError,
  SchemaContext,
  StrictRJSFSchema,
} from '../types.ts';
import fieldShownOption, { rendersOptionsAsSelect, shownOrOutside } from './fieldShownOption.ts';
import { isPlacedInRoot, matchesAsWritten, optionNodeOf } from './getFirstMatchingOption.ts';
import { getOpenPrefixLength, getRestItemsKeyword } from './getItemSchema.ts';
import { isHandedOut } from './graph/handedOut.ts';
import type { MergePlan } from './graph/mergePlan.ts';
import nodeOfSchema from './graph/nodeOfSchema.ts';
import parseSchemaGraph from './graph/parseSchemaGraph.ts';
import type { NodeId, ObjectNode, SchemaGraph } from './graph/parseSchemaGraph.ts';
import { provenanceOf, readProvenance } from './graph/provenance.ts';
import { schemaFrom } from './graph/schemaFrom.ts';
import { declaresNoKey, declaresUnconditionally, pointerTo, scopeOf } from './graph/validationTargets.ts';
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

/** A value the walk of `omitExtraData()` reached at the place `path`, an object every field there keeps part of or a
 * value a field shows an option list for
 */
interface PlaceCheck<S extends StrictRJSFSchema> {
  readonly path: FieldPathList;
  readonly data: unknown;
  /** The fields of the object at the place, which are no option or entry beside a field of it */
  readonly fields: S[];
  /** The option lists shown at the place */
  readonly shown: ShownList<S>[];
}

/** Whether a value matches a schema */
type Matcher = (value: unknown) => boolean;

/** The object a place holds where it lost a key, with a check of each option of each `oneOf` the object applies
 * whatever the data
 */
interface Restorable<S extends StrictRJSFSchema> {
  readonly data: GenericObjectType;
  readonly lists: readonly (readonly Matcher[])[];
  /** The option lists shown at the place */
  readonly shown: readonly ShownList<S>[];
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

/** Whether `value` is an object or an array, which holds values by key */
function isContainer(value: unknown): value is GenericObjectType | unknown[] {
  return isObject(value) || Array.isArray(value);
}

/** Whether `kept`, what is kept of `data`, lacks a value `data` holds, at any depth */
function dropsAny(data: unknown, kept: unknown): boolean {
  if (data === kept || data === undefined) {
    return false;
  }
  if (!isContainer(data) || !isContainer(kept)) {
    return kept === undefined;
  }
  return Object.keys(data).some((key) => dropsAny(Reflect.get(data, key), valueAt(kept, [key])));
}

/** The errors of a value, each by a key naming the field it is on and the keyword of the schema that fails, read where
 * the keyword sits, or its message for an error no keyword reports, with the data path of its field: so an error the
 * data gains is told from one it already had, even of the same keyword on the same field, while how it fails, such as
 * the options a `oneOf` error finds the data matching, doesn't make it another
 */
type KeyedErrors = Map<string, FieldPathList>;

/** Returns `errors` as `KeyedErrors` */
function keyedErrors(errors: readonly RJSFValidationError[]): KeyedErrors {
  return new Map(
    errors.map(({ property, name, schemaPath, message }) => [
      JSON.stringify([property, name, schemaPath ?? message]),
      propertyToPath(property),
    ]),
  );
}

/** Returns the items of `items` that `test` holds of, and the rest */
function partition<I>(items: readonly I[], test: (item: I) => boolean): [I[], I[]] {
  const held: I[] = [];
  const rest: I[] = [];
  items.forEach((item) => (test(item) ? held : rest).push(item));
  return [held, rest];
}

/** A value to put at a path */
interface Step {
  readonly path: FieldPathList;
  readonly value: unknown;
}

/** Returns `kept`, what is kept of the array `loaded`, with every item `loaded` holds up to `index` that `kept` lost put
 * back, so it holds no gap
 */
function withItemsUpTo(loaded: unknown, kept: unknown[], index: number): unknown[] {
  return Array.from({ length: Math.max(kept.length, index + 1) }, (_, at) => {
    const item = valueAt(loaded, [at]);
    return at <= index && dropsAny(item, kept[at]) ? item : kept[at];
  });
}

/** Returns `value` with the value of each step of `trie` put at its path, copying each container on the way once */
function placedIn(value: unknown, trie: PathTrie<Step>): unknown {
  if (trie.restore !== undefined) {
    return trie.restore.value;
  }
  /* v8 ignore next -- a step is named only below a container the value holds */
  if (!isContainer(value)) {
    return value;
  }
  const copy = Array.isArray(value) ? [...value] : { ...value };
  for (const [key, below] of trie.below) {
    setOwn(copy, key, placedIn(Reflect.get(value, key), below));
  }
  return copy;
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
  }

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
    if (required || !isObject(kept)) {
      return kept;
    }
    const requiredKeys = requiredOfKept.get(kept) ?? [];
    for (const key of Object.keys(kept)) {
      if (requiredKeys.includes(key) || !isValueEmpty(kept[key])) {
        return kept;
      }
    }
    return undefined;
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
    if (data === undefined || fieldSchema === false) {
      return undefined;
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
      return undefined;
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
    const { not } = retrieved;
    if (not === true || (isObject(not) && Object.keys(not).length === 0)) {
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
    // The options of a select are its constants, which leave no branch to keep data by: an `enum` beside a list makes
    // it one, and a list of constants leaves a `oneOf` beside it to be read
    let written: readonly unknown[] | undefined = getXxxOfOptions<S>(retrieved)?.options;
    if (written && rendersOptionsAsSelect<S>(retrieved, written)) {
      const { oneOf } = retrieved;
      written =
        Array.isArray(oneOf) && oneOf !== written && !rendersOptionsAsSelect<S>(retrieved, oneOf) ? oneOf : undefined;
    }
    // A select holds one of its constants as a whole, so an `object` or `array` one has no contents to prune, nor has a
    // container `const`
    if (!written && (isWholeValueSelect<S>(retrieved) || isContainerValue(retrieved.const))) {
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
    // A list shown on a value of any type is recorded, so a value put back can't make an array match a hidden option
    const shownList = shownIndex >= 0 && !above?.entry ? written : undefined;
    if (isObject(data) || shownList) {
      const check = checkAt(place, data);
      if (!above && isObject(data)) {
        check.fields.push(field);
      }
      if (shownList) {
        check.shown.push({ retrieved, list: shownList, index: shownIndex });
      }
    }
    if (shownOption !== undefined && shownOption !== false) {
      optionIndex = shownIndex;
      option = retrieveSchema<unknown, S, F>(
        context,
        isSchemaObject<S>(shownOption) ? shownOption : schemaFrom(rootSchema, {}),
        rootSchema,
        data,
      );
      if (!rendersOwnFieldBesideOption<S>(retrieved, option)) {
        const ref = getValidationTarget<S>(option, rootSchema).$ref;
        return ref !== undefined && shownAbove.includes(ref)
          ? data
          : keepShownWhole(field, retrieved, option, data, place, [...shownAbove, ref], dropsEmpty, above);
      }
    }
    const type = Array.isArray(retrieved.type)
      ? getSchemaTypeForValue<S>(retrieved, data)
      : getSchemaType<S>(retrieved);
    if (type !== getSchemaType<S>(retrieved)) {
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
    const own = option
      ? retrieveSchema<unknown, S, F>(context, field, rootSchema, data, false, optionIndex)
      : retrieved;
    const isDeclared = declaredKeys(field, retrieved, option, data, above?.isDeclared);
    const closed = closes(field, retrieved, above);
    const allows = branchesAllow(field, retrieved, above);
    let ownKept: unknown = omitProperties(own, option, data, place, isDeclared, closed, allows, above?.rendersBeside);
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
    const besideLists = [retrieved.anyOf, retrieved.oneOf].flatMap((list) =>
      Array.isArray(list) && list !== written && !rendersOptionsAsSelect<S>(retrieved, list) ? [list] : [],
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
          }),
        )
      : ownKept;
    if (dropsEmpty && isObject(kept)) {
      requiredOfKept.set(kept, [...(own.required ?? []), ...(option?.required ?? [])]);
    }
    return kept;
  }

  /** Keeps what the field of the option `option`, which `field`, retrieved as `retrieved`, shows in place of a field of
   * its own, renders of `data`. The option's field renders from a copy of the object, so the keys it declares are the
   * object's, a field's above and the option's own, as for an option inside another option
   */
  function keepShownWhole(
    field: S,
    retrieved: S,
    option: S,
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
    return (planOfView(retrieved)?.choices ?? []).flatMap(({ keyword, list, dependencies, selected }) =>
      dependencies && selected !== undefined && Array.isArray(list) && list !== retrieved[keyword] ? [list] : [],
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
   * object beside an option renders is left to that field where the option's own renders no field for its value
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
    return keptProperties(own, data, place, takes, (key) => takes(key, undefined) && extra !== false);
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
   * the `required`, or no longer meeting the option. A key holding `undefined` is absent to both, as to the validator
   */
  function keptProperties(
    own: S,
    data: GenericObjectType,
    place: Place,
    takes: (key: string, property: unknown) => boolean,
    takesRequired: (key: string) => boolean,
  ): GenericObjectType {
    const required = own.required ?? [];
    const kept: GenericObjectType = {};
    for (const [key, property] of Object.entries(own.properties ?? {})) {
      if (Object.hasOwn(data, key) && takes(key, property)) {
        const value = omit(property, data[key], { parent: place, key }, required.includes(key));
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

  /** Keeps the items of `data` the array field of `arraySchema` renders: those a tuple's positions describe, up to a `false`
   * one, and those after them that its rest-items keyword describes; a list keeps every item, as its `items` keeps it
   */
  function omitItems(arraySchema: S, data: unknown[], place: Place): unknown[] {
    const { items, prefixItems } = arraySchema;
    const tuple = Array.isArray(prefixItems) ? prefixItems : items;
    if (!Array.isArray(tuple)) {
      return items === undefined ? data : data.map((item, i) => omit(items, item, { parent: place, key: i }, true));
    }
    const rest = arraySchema[getRestItemsKeyword<S>(arraySchema)];
    const openLength = getOpenPrefixLength<S>(arraySchema);
    const length = !rest || openLength < tuple.length ? Math.min(openLength, data.length) : data.length;
    return data
      .slice(0, length)
      .map((item, i) => omit(i < tuple.length ? tuple[i] : rest, item, { parent: place, key: i }, true));
  }

  /** The objects the walk reached, by their path: the data there, the fields declaring it there that no field above
   * renders a copy of, and the selections of option lists shown there
   */
  const checks = new Map<string, PlaceCheck<S>>();

  /** Returns the record of the place `place`, which holds `data` */
  function checkAt(place: Place, data: unknown): PlaceCheck<S> {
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
  function keptMeetingOneOf({ data, lists, shown }: Restorable<S>, kept: GenericObjectType): GenericObjectType {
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
      return (value) => context.validator.isValid(pointer, value, graph.rawRoot);
    }
    const option = graph.node(node);
    return option.kind === 'boolean' ? () => option.value : undefined;
  }

  /** Returns, for the subschema `node` of the root, the errors a value fails it with, see `keyedErrors()`. The root is
   * validated as itself, as the form does, and any other subschema, for which a precompiled validator holds only a
   * function checking it whole, by whether the value meets it, as one error on the whole value where it doesn't.
   * Undefined for a schema the root holds nowhere, which can't be checked as a subschema of it
   */
  function errorsAgainst(graph: SchemaGraph<S>, node: NodeId): ((value: unknown) => KeyedErrors) | undefined {
    if (node === graph.root) {
      return (value) =>
        keyedErrors(
          context.validator
            // The titles name no error here, so none are looked up
            .validateFormData(value, rootSchema, undefined, undefined, undefined, undefined, () => undefined).errors,
        );
    }
    const meets = optionMatcher(graph, node);
    return meets && ((value) => new Map(meets(value) ? [] : [['', []]]));
  }

  const omitted = omit(schema, formData, undefined, true);
  if (!dropsAny(formData, omitted)) {
    return dataOf<T>(omitted);
  }
  // Omitting extra data never adds an error the form would report: where the omitted data has an error the data as
  // loaded doesn't, dropped values are put back until it has none, the data as loaded at worst, short of a value that
  // makes the data at a place match an option the place doesn't show, which the form doesn't submit
  const { reportedErrors } = fieldState ?? {};
  const { graph, node } = nodeOfSchema<S>(schema, rootSchema);
  const errorsOf = reportedErrors ? (value: unknown) => keyedErrors(reportedErrors(value)) : errorsAgainst(graph, node);
  if (errorsOf === undefined) {
    return dataOf<T>(omitted);
  }
  const omittedErrors = errorsOf(omitted);
  if (omittedErrors.size === 0) {
    return dataOf<T>(omitted);
  }
  const loadedErrors = errorsOf(formData);
  const isAdded = (key: string) => !loadedErrors.has(key);
  if (![...omittedErrors.keys()].some(isAdded)) {
    return dataOf<T>(omitted);
  }

  /** Whether `value` makes the data at a place where it differs from `base` match an option of a list shown there that
   * the list doesn't show and that the omitted data there doesn't match
   */
  const matchesHidden = (value: unknown, base: unknown) =>
    [...checks.values()].some((check) => {
      const at = valueAt(value, check.path);
      return (
        at !== valueAt(base, check.path) &&
        check.shown.some((shownList) =>
          shownList.list.some((option, index) => {
            const optionNode = optionNodeOf<S>(option, rootSchema);
            // An option with no place in the root, as one a merge of lists built, is left unchecked
            return (
              index !== shownList.index &&
              isPlacedInRoot<S>(optionNode) &&
              matchesAsWritten<S, F>(context, at, optionNode) &&
              !matchesAsWritten<S, F>(context, valueAt(omitted, check.path), optionNode)
            );
          }),
        )
      );
    });

  let result = omitted;
  let errors = omittedErrors;
  // First the fewest keys of an object a `oneOf` checks that bring it back to matching one option (#6096)
  const trie: PathTrie<Restorable<S>> = { below: new Map() };
  for (const check of checks.values()) {
    const kept = valueAt(omitted, check.path);
    const { data } = check;
    const lists =
      isObject(data) && isObject(kept) && droppedKeys(data, kept).length > 0 ? oneOfListsOf(check.fields) : [];
    if (isObject(data) && lists.length > 0) {
      let at = trie;
      for (const key of check.path) {
        const below = at.below.get(key) ?? { below: new Map() };
        at.below.set(key, below);
        at = below;
      }
      at.restore = { data, lists, shown: check.shown };
    }
  }
  const restored = restoredIn(omitted, trie, keptMeetingOneOf);
  if (restored !== omitted && !matchesHidden(restored, omitted)) {
    result = restored;
    errors = errorsOf(restored);
  }

  /** Returns the `attempt`-th way to put back what the added error at the data path `path` fails on, in `value`: at
   * each place from the deepest on the path that `value` holds a container above and has something dropped at or
   * below, up to the root, each value dropped directly under the place alone, and then all of them. In an array, every
   * item up to the one tried is put back with it, so the array has no gaps. Undefined once there is none left
   */
  function stepFor(value: unknown, path: FieldPathList, attempt: number): Step | undefined {
    let left = attempt;
    for (let depth = path.length; depth >= 0; depth -= 1) {
      const place = path.slice(0, depth);
      const loaded = valueAt(formData, place);
      const kept = valueAt(value, place);
      if ((depth === 0 || isContainer(valueAt(value, path.slice(0, depth - 1)))) && dropsAny(loaded, kept)) {
        const children =
          isContainer(loaded) && isContainer(kept)
            ? Object.keys(loaded).filter((child) => dropsAny(Reflect.get(loaded, child), valueAt(kept, [child])))
            : [];
        if (left < children.length && children.length > 1) {
          const child = children[left];
          // What is kept of an array is an array
          return Array.isArray(kept)
            ? { path: place, value: withItemsUpTo(loaded, kept, Number(child)) }
            : { path: [...place, child], value: valueAt(loaded, [child]) };
        }
        left -= children.length > 1 ? children.length : 0;
        if (left === 0) {
          return { path: place, value: loaded };
        }
        left -= 1;
      }
    }
    return undefined;
  }

  // The values for every added error as deep as the deepest are put back together and validated once, and kept for
  // each error they clear;
  // an error whose value doesn't clear it, or makes the data match a hidden option, takes its next way the next round.
  // Each round keeps a value put back or moves an error to its next way, so this ends
  const attempts = new Map<string, number>();
  const nextAttempt = ({ key }: { key: string }) => attempts.set(key, (attempts.get(key) ?? 0) + 1);
  // Each container on the way to the steps is copied once, however many steps it holds
  const applied = (base: unknown, steps: readonly Step[]) => {
    if (steps.length === 0) {
      return base;
    }
    const stepTrie: PathTrie<Step> = { below: new Map() };
    for (const step of steps) {
      let at = stepTrie;
      for (const key of step.path) {
        const below = at.below.get(key) ?? { below: new Map() };
        at.below.set(key, below);
        at = below;
      }
      at.restore = step;
    }
    return placedIn(base, stepTrie);
  };
  for (;;) {
    const pending = [...errors].filter(([key]) => isAdded(key) && (attempts.get(key) ?? 0) >= 0);
    if (pending.length === 0) {
      return dataOf<T>(result);
    }
    // The deepest errors first, alone, so a value put back for one isn't kept for an error a value above it clears
    const deepest = Math.max(...pending.map(([, path]) => path.length));
    const added = pending.filter(([, path]) => path.length === deepest);
    const base = result;
    // One value per place a round, none at a place above or below another's
    let steps: (Step & { key: string })[] = [];
    const taken = new Set<string>();
    const above = new Set<string>();
    for (const [key, path] of added) {
      const step = stepFor(base, path, attempts.get(key) ?? 0);
      if (step === undefined) {
        attempts.set(key, -1);
      } else {
        const prefixes = step.path.map((_, at) => JSON.stringify(step.path.slice(0, at)));
        const own = JSON.stringify(step.path);
        if (!above.has(own) && !taken.has(own) && !prefixes.some((prefix) => taken.has(prefix))) {
          steps.push({ ...step, key });
          taken.add(own);
          prefixes.forEach((prefix) => above.add(prefix));
        }
      }
    }
    let candidate = applied(base, steps);
    if (matchesHidden(candidate, base)) {
      const [allowed, refused] = partition(steps, (step) => !matchesHidden(applied(base, [step]), base));
      refused.forEach(nextAttempt);
      steps = allowed;
      candidate = applied(base, steps);
    }
    const candidateErrors = errorsOf(candidate);
    const [clearing, failing] = partition(steps, ({ key }) => !candidateErrors.has(key));
    failing.forEach(nextAttempt);
    let kept = failing.length === 0 ? candidate : applied(base, clearing);
    if (kept !== base && matchesHidden(kept, base)) {
      kept = base;
      for (const step of clearing) {
        const next = applied(kept, [step]);
        if (matchesHidden(next, kept)) {
          nextAttempt(step);
        } else {
          kept = next;
        }
      }
    }
    if (kept !== base) {
      errors = kept === candidate ? candidateErrors : errorsOf(kept);
      result = kept;
    }
  }
}
