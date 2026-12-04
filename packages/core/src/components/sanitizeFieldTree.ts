import {
  ADDITIONAL_PROPERTIES_KEY,
  ADDITIONAL_PROPERTY_FLAG,
  ALL_OF_KEY,
  ANY_OF_KEY,
  CONST_KEY,
  constrainsAlikeAsideDefault,
  deepEquals,
  DEFAULT_KEY,
  expandRefCycle,
  fieldPathFromList,
  fieldPathToList,
  getByPath,
  getDiscriminatorFieldFromSchema,
  getItemSchema,
  getItemsUiSchemaKey,
  getPrefixLength,
  getRenderedOptionSchema,
  getSchemaType,
  getStaticItemsUiSchema,
  getSchemaOwnTypes,
  getUiOptions,
  getXxxOfOptions,
  guessType,
  GUESSED_TYPE_FLAG,
  hasSchemaMarker,
  ID_KEY,
  isConstantOptionList,
  isObject,
  isCustomWidget,
  isPlainObject,
  isSchemaObject,
  isWholeValueSelect,
  ITEMS_KEY,
  keywordShape,
  mergeSchemas,
  ONE_OF_KEY,
  PATTERN_PROPERTIES_KEY,
  REF_KEY,
  renderedOptionsUiSchema,
  rendersOwnFieldBesideOption,
  resolveUiSchema,
  RJSF_REF_CYCLE_KEY,
  selectOptionUiSchema,
  setOwn,
  toConstant,
  formatChangeClears,
  typeChangeClears,
  UI_DEFINITIONS_KEY,
  UNEVALUATED_PROPERTIES_KEY,
  unsetByPath,
  withoutFieldOptions,
} from '@rjsf/utils';
import type {
  FieldFill,
  FieldPath,
  FieldPathList,
  FormContextType,
  FormFieldState,
  GenericObjectType,
  RegistryFieldsType,
  SchemaUtilsType,
  StrictRJSFSchema,
  UiSchema,
} from '@rjsf/utils';

import { copyAlongPath, getAt, isPathPrefix } from './dataPaths.ts';
import type { FieldEdit, SwitchedFrom } from './formState.ts';
import { clearsIn, emptyValue } from './keepClears.ts';
import { moveOfItems, pairItems } from './keyMove.ts';
import type { ContainerKeyMove, KeyMove } from './keyMove.ts';
import {
  asFieldValue,
  fieldStateOf,
  optionListKey,
  retrievedOptionsOf,
  shownListedOption,
  withOptionInPlace,
} from './uiState.ts';
import type { UiStateReader } from './uiState.ts';

/** The data the form fills `data` with on its first render, with the schema utilities and uiSchema `tree` is built
 * with, under the options `fieldState` says its fields show
 */
export type FirstRenderFill<T, S extends StrictRJSFSchema, F extends FormContextType> = (
  tree: FieldTree<T, S, F>,
  data: T | undefined,
  fieldState: FormFieldState<S>,
) => unknown;

/** What the tree diff needs that does not change as it descends */
interface TreeContext<T, S extends StrictRJSFSchema, F extends FormContextType> {
  /** The schema utilities the previous tree is built with */
  oldSchemaUtils: SchemaUtilsType<T, S, F>;
  /** The schema utilities the new tree is built with */
  schemaUtils: SchemaUtilsType<T, S, F>;
  uiState: UiStateReader;
  /** The selections and expansions the previous tree is read with: `uiState`, except below a key an option switch
   * put back, which is read as the form showed it before the switch
   */
  oldUiState: UiStateReader;
  /** The path of the change being made, if there is one: the value there is the user's, and the selections at or
   * above it hold
   */
  editedPath?: FieldPathList;
  /** Where the change moved the keys of the array or object at `editedPath`, if it moved any */
  newKeyOf?: KeyMove;
  /** For an option switch, the switched field, the option switched away from and the keys the switch put back */
  switchedFrom?: SwitchedFrom;
  /** The old data as the option switched away from fills it, where only the values it filled are judged against that
   * option, see `SwitchedFrom.judgesOnlyFills`
   */
  heldFill?: unknown;
  /** The length of the old path of the outermost array the form loaded that the walk is in the items of, and the fills
   * its rows share, see `heldFillWithout()`
   */
  heldRows?: { depth: number; fills: Map<string, unknown> };
  /** The data the previous tree is built for */
  oldData: unknown;
  /** The previous tree, which a fill of the previous data is made as */
  oldTree: FieldTree<T, S, F>;
  /** The new tree, whose uiSchema says what shows a value */
  newTree: FieldTree<T, S, F>;
  fillAsFirstRender: FirstRenderFill<T, S, F>;
  /** For a disabled or read-only form, the only values judged, see `JudgedClears` */
  judgedClears: JudgedClears | undefined;
  /** Where each array the walk dropped items of moved the items it kept, an inner array's before the array holding it */
  itemMoves: ContainerKeyMove[];
  /** Whether the settings the defaults are computed by changed, so a field whose schema and value didn't can still be
   * filled with another default, and none is skipped
   */
  isDefaultsChanged: boolean;
  /** Below a key a switch put back, the uiSchemas the option switched to renders the switched field's keys from, and
   * the depth of that field's path
   */
  switchedToUiSchemas?: { depth: number; uiSchemas: GenericObjectType[] };
}

/** The values a disabled or read-only form's sanitize judges, see `sanitizeFieldTree()`: each key holding `undefined`,
 * whoever left it, and each `null` item the form recorded as a clear
 */
export interface JudgedClears {
  /** The clears the form recorded */
  recorded: ReadonlySet<FieldPath>;
  /** The path of each judged value and of each array or object holding one, so the walk skips any other subtree */
  along: ReadonlySet<FieldPath>;
}

/** The values a disabled or read-only form's sanitize of `data` judges, see `JudgedClears`
 *
 * @param data - The data to sanitize
 * @param recorded - The clears the form recorded
 * @returns - The judged values, whose `along` is empty when there is nothing to judge
 */
export function judgedClearsIn(data: unknown, recorded: ReadonlySet<FieldPath>): JudgedClears {
  const along = new Set<FieldPath>();
  const addAlong = (path: FieldPathList) => {
    // Longest first: a path already added was added with every path holding it
    for (let end = path.length; end >= 0; end -= 1) {
      const at = fieldPathFromList(path.slice(0, end));
      if (along.has(at)) {
        return;
      }
      along.add(at);
    }
  };
  for (const clear of clearsIn(data, [])) {
    if (typeof clear[clear.length - 1] === 'string') {
      addAlong(clear);
    }
  }
  for (const clear of recorded) {
    addAlong(fieldPathToList(clear));
  }
  return { recorded, along };
}

/** The options a field of the previous tree showed, by each list's `optionListKey()`, at its path in the previous data,
 * linked to those of the fields above it
 */
interface ShownAbove {
  oldPath: FieldPathList;
  shown: ReadonlyMap<string, number>;
  above: ShownAbove | undefined;
  /** The field's schema in the previous tree */
  oldRaw: unknown;
  /** The field's layers in the previous tree, whose declarations of a child the fill merges, see `declarationsOf()` */
  oldLayers: readonly StrictRJSFSchema[];
  /** The form's old fill without any of this field's keys, shared by the keys judged against it, see `isOldFill()` */
  fillWithoutKeys?: { value: unknown };
}

const readsKeysAnswers = new WeakMap<ShownAbove, boolean>();
const declarations = new WeakMap<ShownAbove, readonly unknown[]>();

/** Every declaration of the field `link` describes in the previous tree, which the fill merges, where the field is
 * judged by the one `propertiesOf()` or `itemsLayerOf()` keeps: each of the field's own, and the child at its key of
 * each layer and declaration of the field above it
 */
function declarationsOf(link: ShownAbove): readonly unknown[] {
  let known = declarations.get(link);
  if (known === undefined) {
    const { above } = link;
    const key = link.oldPath.at(-1);
    const childOf = (schema: unknown): unknown[] => {
      if (!isObject(schema)) {
        return [];
      }
      if (typeof key === 'number') {
        return ITEMS_KEYWORDS.some((keyword) => Object.hasOwn(schema, keyword))
          ? [getItemSchema(schema as StrictRJSFSchema, key)]
          : [];
      }
      // The fill merges every pattern a key matches into it, declared or extra, and the key's retrieved schema has the
      // pattern's `$ref` resolved and its `if` evaluated away; taking every pattern's needs no regex
      const patterns = isObject(schema[PATTERN_PROPERTIES_KEY]) ? Object.values(schema[PATTERN_PROPERTIES_KEY]) : [];
      if (
        isObject(schema.properties) &&
        Object.hasOwn(schema.properties, key as string) &&
        !hasSchemaMarker(schema.properties[key as string], ADDITIONAL_PROPERTY_FLAG)
      ) {
        return [schema.properties[key as string], ...patterns];
      }
      return [schema[ADDITIONAL_PROPERTIES_KEY], schema[UNEVALUATED_PROPERTIES_KEY], ...patterns];
    };
    known = [link.oldRaw, ...(above ? [...above.oldLayers, ...declarationsOf(above)].flatMap(childOf) : [])];
    declarations.set(link, known);
  }
  return known;
}

/** Whether the field `link` describes, or one above it, holds an `if`, `dependencies`, `dependentRequired` or
 * `dependentSchemas`, which can read its keys' values. Worked out only once a key below it is judged against the form's fill
 */
function readsKeysAt(link: ShownAbove | undefined, rootSchema: object): boolean {
  if (!link) {
    return false;
  }
  let answer = readsKeysAnswers.get(link);
  if (answer === undefined) {
    answer =
      readsKeysAt(link.above, rootSchema) ||
      declarationsOf(link).some((declaration) => readsKeys(declaration, rootSchema));
    readsKeysAnswers.set(link, answer);
  }
  return answer;
}

const readsRowsAnswers = new WeakMap<ShownAbove, boolean>();

/** Whether a condition of the array `list` describes, or of a field above it, can read what the array's rows hold */
function readsRowsOf(list: ShownAbove, rootSchema: object): boolean {
  let answer = readsRowsAnswers.get(list);
  if (answer === undefined) {
    answer = declarationsOf(list).some((declaration) => readsKeys(declaration, rootSchema));
    for (let link = list.above; link && !answer; link = link.above) {
      const key = list.oldPath[link.oldPath.length];
      answer = declarationsOf(link).some((declaration) =>
        readsKeys(declaration, rootSchema, undefined, typeof key === 'string' ? key : undefined),
      );
    }
    readsRowsAnswers.set(list, answer);
  }
  return answer;
}

/** The keywords of an `if` that read an object's shape, or its keys' names, rather than what a key holds */
const SHAPE_KEYWORDS = new Set([
  'type',
  'title',
  'description',
  '$comment',
  'required',
  'minProperties',
  'maxProperties',
]);

/** Whether the condition `schema` can read what an object holds under `key`. One with any keyword not known to leave it
 * alone can
 */
function canReadKey(schema: unknown, key: string): boolean {
  if (!isObject(schema)) {
    return false;
  }
  return Object.entries(schema).some(([keyword, value]: [string, unknown]) => {
    if (keyword === 'properties') {
      return !isObject(value) || Object.hasOwn(value, key);
    }
    if (keyword === 'not') {
      return canReadKey(value, key);
    }
    if ([ALL_OF_KEY, ANY_OF_KEY, ONE_OF_KEY].includes(keyword)) {
      return !Array.isArray(value) || value.some((member) => canReadKey(member, key));
    }
    return !SHAPE_KEYWORDS.has(keyword);
  });
}

/** Whether `schema` holds an `if`, `dependencies`, `dependentRequired` or `dependentSchemas`, itself or through its
 * `$ref`s, its `allOf` and every option it offers, which can decide what the field's keys are filled with from the
 * values of the others. With `key`, whether an `if` it holds, in the branches of another too, can read what that key
 * holds: the rest read only whether a key is there
 */
function readsKeys(schema: unknown, rootSchema: object, seen = new Set<object>(), key?: string): boolean {
  if (!isObject(schema) || seen.has(schema)) {
    return false;
  }
  seen.add(schema);
  const { if: condition, then, else: otherwise, dependencies, dependentSchemas } = schema;
  if (
    key === undefined
      ? ['if', 'dependencies', 'dependentRequired', 'dependentSchemas'].some((keyword) => keyword in schema)
      : canReadKey(condition, key)
  ) {
    return true;
  }
  const branches =
    key === undefined
      ? []
      : [then, otherwise, ...[dependencies, dependentSchemas].filter(isObject).flatMap((held) => Object.values(held))];
  const members = [schema[ALL_OF_KEY], schema[ANY_OF_KEY], schema[ONE_OF_KEY], branches].filter(Array.isArray).flat();
  if (members.some((member) => readsKeys(member, rootSchema, seen, key))) {
    return true;
  }
  const ref: unknown = schema[REF_KEY];
  if (typeof ref !== 'string') {
    return false;
  }
  // shortcut: only a `$ref` pointing into the root schema is followed, any other, and any below an `$id` that can
  // rebase it, reads as reading keys, which keeps the fill per key; upgrade once utils exports a `$ref` resolver
  if (!ref.startsWith('#/') || holdsNestedId(rootSchema)) {
    return true;
  }
  let target: unknown;
  try {
    const tokens = ref
      .slice(2)
      .split('/')
      .map((token) => decodeURIComponent(token).replaceAll('~1', '/').replaceAll('~0', '~'));
    target = getByPath(rootSchema, tokens);
  } catch {
    // A malformed escape names no definition, as utils reads it
  }
  return target === undefined || readsKeys(target, rootSchema, seen, key);
}

const nestedIdAnswers = new WeakMap<object, boolean>();

/** Whether a schema below the root declares an `$id` (or a draft-04 `id`), which makes a `#/` pointer below it name its
 * own resource's definitions rather than the root's. Only subschemas are read, as `keywordShape()` tells them, so an
 * `id` in a `default`, `const`, `enum` or `examples` value is data, not a resource
 */
function holdsNestedId(rootSchema: object): boolean {
  const known = nestedIdAnswers.get(rootSchema);
  if (known !== undefined) {
    return known;
  }
  const seen = new Set<object>([rootSchema]);
  const below = (schema: object): boolean =>
    Object.entries(schema).some(([key, value]) => {
      const shape = keywordShape(key, value);
      if (shape === undefined) {
        return false;
      }
      return (shape === 'single' ? [value] : Object.values(value as object)).some((subschema) => {
        if (!isObject(subschema) || seen.has(subschema)) {
          return false;
        }
        seen.add(subschema);
        return typeof subschema[ID_KEY] === 'string' || typeof subschema.id === 'string' || below(subschema);
      });
    });
  const answer = below(rootSchema);
  nestedIdAnswers.set(rootSchema, answer);
  return answer;
}

/** A field tree's schema utilities, its data, and the root schema they retrieve for that data */
export interface FieldTree<T, S extends StrictRJSFSchema, F extends FormContextType> {
  schemaUtils: SchemaUtilsType<T, S, F>;
  formData?: T;
  retrievedSchema: S;
  /** The uiSchema the tree is rendered with */
  uiSchema?: UiSchema<T, S, F>;
  /** The fields the app registers for the tree to be rendered with, which the new tree is judged by */
  fields?: RegistryFieldsType<T, S, F>;
}

/** Whether `path` is the edited path or one of its ancestors */
function isEdited<T, S extends StrictRJSFSchema, F extends FormContextType>(
  { editedPath }: TreeContext<T, S, F>,
  path: FieldPathList,
): boolean {
  return editedPath !== undefined && isPathPrefix(path, editedPath);
}

/** Whether `value`, at `path`, is judged: any value is, and with `judgedClears` only a key holding `undefined`, or a
 * `null` item the form recorded as a clear, so a recorded path a later round re-indexed onto a value leaves that value
 * alone
 */
function judgesAt<T, S extends StrictRJSFSchema, F extends FormContextType>(
  { judgedClears }: TreeContext<T, S, F>,
  path: FieldPathList,
  value: unknown,
  isItem: boolean,
): boolean {
  return (
    judgedClears === undefined ||
    (value === emptyValue(isItem) && (!isItem || judgedClears.recorded.has(fieldPathFromList(path))))
  );
}

/** Whether the field `link` describes, or one above it that is below `depth`, shows an option */
function showsOptionBelow(link: ShownAbove | undefined, depth = 0): boolean {
  return (
    link !== undefined && link.oldPath.length > depth && (link.shown.size > 0 || showsOptionBelow(link.above, depth))
  );
}

/** Whether only what the option switched away from filled is judged, and `value`, at `oldPath` before the change, isn't
 * that, see `TreeContext.heldFill`. Where a condition at or above the field's holder reads its siblings, or an option
 * shown there can be picked by them, its fill is the one made beside them
 */
function isNoHeldFill<T, S extends StrictRJSFSchema, F extends FormContextType>(
  ctx: TreeContext<T, S, F>,
  oldPath: FieldPathList | undefined,
  value: unknown,
  holder: ShownAbove | undefined,
): boolean {
  if (ctx.heldFill === undefined || oldPath === undefined) {
    return ctx.heldFill !== undefined;
  }
  const readsSiblings =
    showsOptionBelow(holder, ctx.switchedToUiSchemas?.depth) || readsKeysAt(holder, ctx.oldSchemaUtils.getRootSchema());
  const fill = readsSiblings ? heldFillWithout(ctx, oldPath, holder) : ctx.heldFill;
  return !deepEquals(getByPath(fill, oldPath), value);
}

/** Where the value of each key of the array or object at `path` was before the change: under the key the change moved
 * to it, where `path` is the edited path, and otherwise under the key itself. An array written whole at the edited path
 * with no move announced, as `setFieldValue()` writes one, has each item that holds what an item of the array held
 * before paired with that item, the one at its own index first: equal data under the same item schema has the same
 * constraints, so a reorder set back keeps the constraints its rows had (#5451). A tuple's items are paired by index,
 * since each index has a schema of its own
 *
 * @param ctx - The diff's context
 * @param path - The path of the array or object
 * @param previous - What it held before the change
 * @param [written] - For an array, the items it holds now, and whether its items are a tuple
 * @returns - The key each key's value was under before the change, undefined for a value the change brought
 */
function previousKeys<T, S extends StrictRJSFSchema, F extends FormContextType>(
  ctx: TreeContext<T, S, F>,
  path: FieldPathList,
  previous: unknown,
  written?: { items: readonly unknown[]; isTuple: boolean },
): (key: string) => string | undefined {
  const { newKeyOf, editedPath } = ctx;
  if (path.length !== editedPath?.length || !isEdited(ctx, path)) {
    return (key) => key;
  }
  const oldKeyOf = new Map<string, string>();
  if (newKeyOf) {
    if (isObject(previous) || Array.isArray(previous)) {
      for (const oldKey of Object.keys(previous)) {
        const newKey = newKeyOf(oldKey);
        if (newKey !== undefined && !oldKeyOf.has(newKey)) {
          oldKeyOf.set(newKey, oldKey);
        }
      }
    }
    return (key) => oldKeyOf.get(key);
  }
  if (!written || written.isTuple || !Array.isArray(previous)) {
    return (key) => key;
  }
  for (const [index, oldIndex] of pairItems(written.items, previous)) {
    oldKeyOf.set(String(index), String(oldIndex));
  }
  return (key) => oldKeyOf.get(key) ?? key;
}

/** The value `container` holds under `key`, if any */
function valueAt(container: unknown, key: string | undefined): unknown {
  return key === undefined ? undefined : getByPath(container, key);
}

/** A value the diff removes from the data */
const DROP = Symbol('drop');

/** A value the diff leaves without a value, for the defaults to fill */
const UNSET = Symbol('unset');

/** The schemas a field renders, outermost first: the field's own, and the selected option's where it has options, which
 * renders at the same path, and so on for an option's own options. None for a collapsed `$ref` cycle that is not
 * expanded, which renders no field beneath its Expand button. Follows `SchemaField`, `MultiSchemaField` and
 * `CyclicSchemaField` as far as the schema decides them: no `uiSchema` is read, so a field whose `uiSchema` keeps its
 * options from rendering, as `ui:fieldReplacesAnyOrOneOf` does, is still taken to show one. `retrieved` is `raw` retrieved for `value`, when
 * the caller has it. `shown` maps each option list, by `optionListKey()`, to the option shown from it: an entry is
 * taken in place of the selection `uiState` holds, and a list without one is added with the option shown for `value`.
 */
function layersOf<T, S extends StrictRJSFSchema, F extends FormContextType>(
  ctx: TreeContext<T, S, F>,
  schemaUtils: SchemaUtilsType<T, S, F>,
  uiState: UiStateReader,
  raw: S,
  value: unknown,
  path: FieldPathList,
  shown: Map<string, number>,
  retrieved?: S,
): S[] {
  const rootSchema = schemaUtils.getRootSchema();
  const data = asFieldValue<T>(value);
  let schema = raw;
  if (hasSchemaMarker(schema, RJSF_REF_CYCLE_KEY)) {
    if (!uiState.isExpanded(fieldPathFromList(path))) {
      return [];
    }
    schema = expandRefCycle<S>(schema, rootSchema);
  }
  const view = retrieved ?? schemaUtils.retrieveSchema(schema, data);
  const options = retrievedOptionsOf<T, S, F>(schemaUtils, view, data);
  if (!options) {
    return [view];
  }
  const list = optionListKey<S>(options, rootSchema);
  const given = list === '' ? undefined : shown.get(list);
  const selection = uiState.selection(fieldPathFromList(path), list);
  const index =
    given !== undefined && given < options.length
      ? given
      : shownListedOption<T, S, F>(
          schemaUtils,
          selection,
          options,
          data,
          getDiscriminatorFieldFromSchema<S>(view),
          isEdited(ctx, path),
        );
  shown.set(list, index);
  if (index < 0) {
    return [view];
  }
  // A custom field's option of its own in place of one it hides is the one it renders there
  const option = withOptionInPlace<S>(selection, options)[index];
  const own = rendersOwnFieldBesideOption<S>(view, option)
    ? schemaUtils.retrieveSchema(schema, data, false, index)
    : view;
  const optionSchema = getRenderedOptionSchema<S>(view, option);
  return [own, ...layersOf(ctx, schemaUtils, uiState, optionSchema, value, path, shown)];
}

/** The innermost layer's `keyword`, which is the one the value is rendered under */
function keywordOf<S extends StrictRJSFSchema>(layers: readonly S[], keyword: string): unknown {
  for (let i = layers.length - 1; i >= 0; i -= 1) {
    if (Object.hasOwn(layers[i], keyword)) {
      return Reflect.get(layers[i], keyword);
    }
  }
  return undefined;
}

/** Whether a field is an extra key whose schema is guessed from its data, which constrains nothing */
function isGuessed<S extends StrictRJSFSchema>(layers: readonly S[]): boolean {
  return layers.some((layer) => hasSchemaMarker(layer, GUESSED_TYPE_FLAG));
}

/** Whether a field the old tree rendered a schema for is held by the new one only as a guessed extra key. A field with
 * no old layers, a collapsed `$ref` cycle, rendered nothing to compare with
 */
function turnsGuessed<S extends StrictRJSFSchema>(oldLayers: readonly S[], newLayers: readonly S[]): boolean {
  return oldLayers.length > 0 && isGuessed(newLayers) && !isGuessed(oldLayers);
}

/** A type guessed from an extra key's data describes the data rather than the schema, so it is no type. A list is read
 * by what it names, whatever its order or repeats */
function typeOf<S extends StrictRJSFSchema>(layers: readonly S[]): unknown {
  if (isGuessed(layers)) {
    return undefined;
  }
  const type = keywordOf(layers, 'type');
  return Array.isArray(type) ? [...new Set(type.map(String))].sort() : type;
}

/** Whether `value` is an array holding an object, at any depth of arrays */
function holdsObject(value: unknown): boolean {
  return Array.isArray(value) && value.some((item) => isPlainObject(item) || holdsObject(item));
}

/** Whether `value`, an array holding an object, is judged item by item rather than as a whole, as
 * `sanitizeDataForNewSchema()` judges it: the old filled default it equals as a whole can hold a value no `default`
 * reached, such as a required boolean's computed `false`. Only one holding the very `default` its old schema declares,
 * `oldFieldDefault`, is filled out anew whole, as a fresh mount fills it, and so is a multi-select's choice on either
 * side, which is one value */
function judgesByItem(value: unknown, oldFieldDefault: () => unknown, isMultiSelect: () => boolean): boolean {
  return holdsObject(value) && !isMultiSelect() && !deepEquals(value, oldFieldDefault());
}

/** Whether the defaults fill a field's object key by key, as `sanitizeDataForNewSchema()` reads it: the field's own
 * `type` read as `getSchemaType()` reads it, so a type list renders as the type it names first, or, for an untyped item
 * alone, whether it or its option declares `properties` other than the stubs `retrieveSchema()` adds for the data's
 * extra keys */
function fillsKeyByKey<S extends StrictRJSFSchema>(layers: readonly S[], isItem: boolean): boolean {
  const [own] = layers;
  if (own.type !== undefined) {
    return getSchemaType<S>(own) === 'object';
  }
  return (
    isItem &&
    [...propertiesOf(layers).values()].some((property) => !hasSchemaMarker(property, ADDITIONAL_PROPERTY_FLAG))
  );
}

/** The values a field offers: its `enum`, or the constants of options that are all constants */
function offeredValues<S extends StrictRJSFSchema>(layers: readonly S[]): unknown[] | undefined {
  const enumValues = keywordOf(layers, 'enum');
  if (Array.isArray(enumValues) && enumValues.length > 0) {
    const values: unknown[] = enumValues;
    return values;
  }
  const last = layers[layers.length - 1];
  const options = last && getXxxOfOptions<S>(last)?.options;
  if (!isConstantOptionList<S>(options)) {
    return undefined;
  }
  return options.map((option) => toConstant<S>(option));
}

/** What a field's value is judged by: the keywords whose change can make the value one the field no longer holds */
function constraintsOf<S extends StrictRJSFSchema>(layers: readonly S[], declaredDefault: unknown) {
  return {
    type: typeOf(layers),
    const: keywordOf(layers, CONST_KEY),
    values: offeredValues(layers),
    maxItems: keywordOf(layers, 'maxItems'),
    declaredDefault,
  };
}

/** Whether a guessed extra key's stub renders `value`: a scalar, or an object whose every key the stub takes as an
 * extra key of its own. Not an array, since the stub declares no `items`
 */
function guessedStubRenders<S extends StrictRJSFSchema>(value: unknown, layers: readonly S[]): boolean {
  if (Array.isArray(value)) {
    return false;
  }
  if (!isPlainObject(value)) {
    return true;
  }
  const properties = propertiesOf(layers);
  return Object.keys(value).every((key) => properties.has(key));
}

/** Re-judges a value whose field's constraints changed. A cleared property is dropped, for the defaults to fill. A value
 * equal to the default the old schema filled it with is that schema's, so it becomes the new schema's default; a value
 * of another type, or one the new `const` or `enum` rejects, is replaced as `sanitizeDataForNewSchema()` replaces it,
 * or dropped. A field the new schema only holds as an extra key whose schema is guessed from its data keeps a value
 * its stub renders, see `guessedStubRenders()`, unless the value equals what the old field's defaults fill in, such as
 * its `default`, its `const` or an empty object, which no data can tell apart from a value the user chose.
 *
 * @param isShown - Whether the new field shows the value after all, asked only of a string its `format` hides
 * @param acceptsNull - Whether the field's new schema holds `null`, asked only of a `null` item
 * @param isFilledByOldDefaults - Whether a value is what the defaults filled the old field with, asked only of a field
 *   that turns into a guessed extra key
 * @param oldFillOut - What becomes of a value the new default differs from where the old defaults filled it out from
 *   the old one, see `oldFillOutOf()`: `DROP` to leave it for the fill, a value to write in place, or `undefined`
 * @param isJudgedByItem - Whether the value is an array judged item by item, see `judgesByItem()`
 * @returns - The value to hold, `DROP` to remove it, `UNSET` to leave it without a value, or `undefined` to keep it and
 *   judge what it holds
 */
function judge<S extends StrictRJSFSchema>(
  oldLayers: readonly S[],
  newLayers: readonly S[],
  value: unknown,
  oldDefault: unknown,
  newDefault: unknown,
  isItem: boolean,
  isShown: () => boolean,
  acceptsNull: () => boolean,
  isFilledByOldDefaults: (value: unknown) => boolean,
  oldFillOut: (value: unknown) => unknown,
  isJudgedByItem: () => boolean,
): unknown {
  const before = constraintsOf(oldLayers, oldDefault);
  const now = constraintsOf(newLayers, newDefault);
  // A guessed stub reads as having no constraints, so an old schema that only implies its type, through `items` or
  // `properties`, would compare equal to it and keep a value the stub cannot render
  const becomesGuessed = turnsGuessed(oldLayers, newLayers);
  // A string a new date or time input can't show would be submitted without the user seeing it
  const isHidden =
    formatChangeClears(
      keywordOf(oldLayers, 'format'),
      keywordOf(newLayers, 'format'),
      value,
      newLayers[newLayers.length - 1].type,
    ) && !isShown();
  if (!becomesGuessed && deepEquals(before, now)) {
    return isHidden ? DROP : undefined;
  }
  // A clear is the user's for the field as it was, so once the field changes it gives way to the new field's defaults,
  // as a field that never held a value takes them. Dropping the key ends the clear the form recorded for it, and under
  // the default merge mode, whose fill reads no recorded clear, the key holding `undefined` is what kept it empty
  if (value === undefined && !isItem) {
    return DROP;
  }
  // A cleared item is `null`, whose row stays for the new default to fill. A `null` the item holds is a value, not a clear.
  // Only a `default` the row declares fills it, its own or an option's, not what the fill builds for one declaring none
  if (value === null && isItem && declaresDefault(newLayers) && !acceptsNull()) {
    return UNSET;
  }
  const isOldDefault = oldDefault !== undefined && deepEquals(oldDefault, value);
  // A guessed stub declares no `const` or `enum`, and its `default` seeds a new extra key rather than standing in for
  // the old field's, so what the old field's defaults filled in leaves with that field
  if (becomesGuessed) {
    return isOldDefault || !guessedStubRenders(value, newLayers) || isFilledByOldDefaults(value) ? DROP : undefined;
  }
  // An object the defaults fill key by key holds its old default only as far as each key does, since the fill can leave
  // some of the default's keys out, so its properties are judged one by one, as `sanitizeDataForNewSchema()` does
  // So is an array holding an object, item by item, see `judgesByItem()`
  const isFilledByKey = () =>
    !newLayers.some((layer) => isWholeValueSelect<S>(layer)) &&
    (isPlainObject(value) ? isPlainObject(newDefault) && fillsKeyByKey(newLayers, isItem) : isJudgedByItem());
  // A value equal to the new default is still judged by the rest, since a new `const` or `enum` can reject it. What the
  // old field's defaults filled out from the `default` it declared, to `minItems` or below it through a
  // `ui:initialValue`, is theirs too, though not what they compute for a field declaring none, as a required boolean's
  // `false`, nor what its own `ui:initialValue` replaced the default with
  const isNewDefault = newDefault === undefined || deepEquals(newDefault, value);
  if (!isNewDefault && !isFilledByKey()) {
    // A value holding the old default takes the new one as it is, but an array, which the fill fills out from it to
    // `minItems` and below its items, is filled out from it as what the old default filled out is: in place, as a
    // fresh mount fills it, or dropped for the fill. One that comes back as it is is kept, and judged by the rest
    if (isOldDefault && !Array.isArray(value)) {
      return structuredClone(newDefault);
    }
    const filledOut = oldDefault === undefined ? undefined : oldFillOut(value);
    if (filledOut === DROP) {
      return isItem ? UNSET : DROP;
    }
    if (filledOut !== undefined && !deepEquals(filledOut, value)) {
      return filledOut;
    }
  }
  // A `readOnly` property shows the default it is filled with, which the user can't change there, so another value
  // gives way to a new one replacing an old one, as `sanitizeDataForNewSchema()` clears it: read from the field's own
  // schema, for a scalar or a select's whole value. Where the old field declared none, the value is saved data
  const isWholeValue =
    typeof value !== 'object' || value === null || newLayers.some((layer) => isWholeValueSelect<S>(layer));
  if (
    !isNewDefault &&
    !isItem &&
    oldDefault !== undefined &&
    !deepEquals(oldDefault, newDefault) &&
    isWholeValue &&
    newLayers[0].readOnly === true
  ) {
    return DROP;
  }
  // A value is rejected by its type only where the new schema declares one that leaves out an old type and can't hold
  // the value itself, a property as an item, as `sanitizeDataForNewSchema()` reads it. One declaring none can still be
  // rendered as an object, by its `properties` or `additionalProperties`, which can't hold another value
  const rendersObject = newLayers.some((layer) => getSchemaType<S>(layer) === 'object');
  const heldType = now.type ?? (now.const === undefined && rendersObject ? 'object' : undefined);
  if (typeChangeClears(before.type, heldType, value, keywordOf(newLayers, 'nullable') === true)) {
    return DROP;
  }
  if (now.const !== undefined && !deepEquals(now.const, value)) {
    return deepEquals(before.const, value) ? now.const : DROP;
  }
  const { values } = now;
  if (values && !values.some((offered) => deepEquals(offered, value))) {
    if (isItem) {
      return DROP;
    }
    if (values.some((offered) => deepEquals(offered, newDefault))) {
      return structuredClone(newDefault);
    }
    return values.length === 1 ? values[0] : DROP;
  }
  // Last, so a hidden string a new `const` or `enum` replaces takes what replaces it
  return isHidden ? DROP : undefined;
}

/** The subschemas the properties of a field are rendered with, an option's over the field's own. A `true` property
 * holds any value, and a `false` one none, so it holds no property of the data
 */
function propertiesOf<S extends StrictRJSFSchema>(layers: readonly S[]): Map<string, S | true> {
  const properties = new Map<string, S | true>();
  for (const layer of layers) {
    for (const [key, property] of Object.entries(layer.properties ?? {})) {
      if (isSchemaObject<S>(property) || property === true) {
        properties.set(key, property);
      } else if (property === false) {
        properties.delete(key);
      }
    }
  }
  return properties;
}

/** The schema of a field that constrains nothing: an item at a position the old schema declared `true` or `false` at,
 * or a property either tree declares `true` */
const UNCONSTRAINED = {};

/** What a multi-select hands each of its values: nothing, since a value's position in the choice means nothing */
const UNHANDED: FieldFill = {};

/** The keywords that describe an array's items */
const ITEMS_KEYWORDS = ['items', 'prefixItems', 'additionalItems'];

/** The innermost layer declaring a field's items, whose `prefixItems`, `items` and `additionalItems` describe them
 * together, rather than one layer's `prefixItems` beside another's `items` */
function itemsLayerOf<S extends StrictRJSFSchema>(layers: readonly S[]): S | undefined {
  return layers.findLast((layer) => ITEMS_KEYWORDS.some((keyword) => Object.hasOwn(layer, keyword)));
}

/** The subschema the item at `index` is judged by, as `getItemSchema()` reads it: `true` where nothing constrains it,
 * and `false` where no item is allowed. The default draft-07 validator ignores `prefixItems`, but a schema declaring it
 * is written for a validator that reads it by position, as the Ajv 2020 class does, and as `ArrayField`
 * renders it, so its items are judged that way, as `sanitizeDataForNewSchema()` sanitizes them
 */
function itemOf<S extends StrictRJSFSchema>(itemsLayer: S | undefined, index: number): S | boolean {
  return itemsLayer ? getItemSchema<S>(itemsLayer, index) : true;
}

/** Whether both trees constrain the item `value` at a position alike, as `constrainsAlikeAsideDefault()` reads them:
 * a `default` decides no item's validity
 *
 * @param ctx - The diff's context
 * @param oldItem - The position's schema in the previous tree
 * @param newItem - The position's schema in the new tree
 * @param value - The item
 * @returns - Whether an item the new schema rejects there already failed the old one
 */
function constrainsItemAlike<T, S extends StrictRJSFSchema, F extends FormContextType>(
  ctx: TreeContext<T, S, F>,
  oldItem: S,
  newItem: S,
  value: unknown,
): boolean {
  const data = asFieldValue<T>(value);
  const oldSchema = ctx.oldSchemaUtils.retrieveSchema(oldItem, data);
  const newSchema = ctx.schemaUtils.retrieveSchema(newItem, data);
  return constrainsAlikeAsideDefault<S>(oldSchema, newSchema);
}

/** One field of both trees: its subschema and value on each side, and what the defaults hand it on each side */
interface FieldPair<S> {
  oldRaw: S | undefined;
  newRaw: S;
  oldValue: unknown;
  newValue: unknown;
  /** What the defaults hand the field on each side, see `FieldFill`, which they fill it and its children by. A caller
   * may make them, and `oldUiSchema`, getters: a field `walk()` finds unchanged never reads them, which spares each
   * unchanged child of a long list or a wide object making them (#3183)
   */
  readonly oldFill: FieldFill;
  readonly newFill: FieldFill;
  /** Whether the two fills are known to hand the field the same without filling anything: the root's, and those of
   * the children of a field whose own fills match and whose fills read it alike, see `fillsMatch()`
   */
  fillsAlike: () => boolean;
  /** Whether the field is an array item, whose `null` or `undefined` is a placeholder the item's schema judges */
  isItem: boolean;
  /** Whether it is an item of an array the form loaded, see `TreeContext.heldFill` */
  isHeldItem?: boolean;
  /** Whether the field is an item the new schema picks in a multi-select, which shows it */
  isChoice?: () => boolean;
  /** Whether the field was in the data before: a property holding a value, or an item of an array the data held */
  hasOld: boolean;
  /** `oldRaw` and `newRaw` retrieved for their values, when the caller has them */
  oldRetrieved?: S;
  newRetrieved?: S;
  /** Where `oldValue` sits in the old data, which a move or a pairing makes another path than the field's own, and
   * undefined for a field with no value of its own there to have come from
   */
  oldPath?: FieldPathList;
  /** The options the fields above this one showed in the previous tree */
  shownAbove?: ShownAbove;
  /** The uiSchema the previous tree renders `oldValue` with, where no other can, see `soleUiSchemaOf()` */
  readonly oldUiSchema?: GenericObjectType;
  /** The uiSchema the new tree renders `newValue` with, likewise, and unknown below a field of the app's own, see
   * `namesOwnField()`
   */
  readonly newUiSchema?: GenericObjectType;
}

/** The options the previous tree showed, as a fill of the previous data reads them: the one the diff laid out the
 * judged field and each field above it with, and otherwise the form's
 */
function oldFieldStateOf<T, S extends StrictRJSFSchema, F extends FormContextType>(
  ctx: TreeContext<T, S, F>,
  shownAbove: ShownAbove | undefined,
): FormFieldState<S> {
  const { oldSchemaUtils, oldUiState, editedPath } = ctx;
  const rootSchema = oldSchemaUtils.getRootSchema();
  const form = fieldStateOf(oldUiState, oldSchemaUtils, editedPath);
  const oldShown = new Map<string, ReadonlyMap<string, number>>();
  for (let link = shownAbove; link; link = link.above) {
    oldShown.set(fieldPathFromList(link.oldPath), link.shown);
  }
  return {
    ...form,
    selectedOption: (fieldPath, options, formData, discriminator) => {
      const list = optionListKey<S>(options, rootSchema);
      const shown = list === '' ? undefined : oldShown.get(fieldPath)?.get(list);
      return shown ?? form.selectedOption(fieldPath, options, formData, discriminator);
    },
  };
}

/** Whether `value` is what the defaults filled the old field at `oldPath` with. Two fills are asked, since neither sees
 * all of what decides it. The field's own fill starts from the option it showed and the default the defaults fill it
 * with. The form's fill, made as on its first render so a `ui:initialValue` counts, starts from the root and the
 * old data without the field's value, under the options the old tree showed, and sees the uiSchema, the `required`
 * and the defaults above the field.
 *
 * A field with no old path has only its own fill: there is no old data around it for the form's to read.
 *
 * The form's fill is made with the field's siblings in place, since a condition above the field can read them. Where
 * nothing at or above the object holding the field holds one, see `readsKeysAt()`, one fill without any of that
 * object's keys is made for all of them first, and a key it doesn't fill as it holds is not the old fill. Emptied of
 * every key, the object can be filled with more, so a key no old layer declares that it does fill so is judged by its
 * own fill
 *
 * Without its value the field holds no data, so the form's fill picks its own option by its `default`, as
 * `getDefaultFormState()` does for a field with no data whatever it is told it shows, and evaluates its
 * conditions without it, as for a field the user hasn't reached. What that fills in is what the defaults would put
 * there, so it drops as a default does, even when another option or branch filled it.
 */
function isOldFill<T, S extends StrictRJSFSchema, F extends FormContextType>(
  ctx: TreeContext<T, S, F>,
  oldLayers: readonly S[],
  oldDefault: unknown,
  oldPath: FieldPathList | undefined,
  shownAbove: ShownAbove | undefined,
  value: unknown,
): boolean {
  if (isOwnFill(ctx.oldSchemaUtils, oldLayers, oldDefault, value)) {
    return true;
  }
  if (oldPath === undefined) {
    return false;
  }
  const holder = shownAbove?.above;
  if (holder && !readsKeysAt(holder, ctx.oldSchemaUtils.getRootSchema())) {
    const shared = (holder.fillWithoutKeys ??= {
      value: oldFormFillWithout(
        ctx,
        Object.keys(getAt<object>(ctx.oldData, holder.oldPath)).map((key) => [...holder.oldPath, key]),
        holder,
      ),
    }).value;
    const matches = deepEquals(getByPath(shared, oldPath), value);
    // An object emptied of every key can be filled with more than one missing a key alone: the extra keys its `default`
    // seeds only into an empty object. So an extra key, which no old layer declares but as the data's, that the shared
    // fill fills as it holds is judged by its own fill
    const key = oldPath.at(-1);
    const isDeclared =
      typeof key === 'string' &&
      holder.oldLayers.some(
        (layer) =>
          Object.hasOwn(layer.properties ?? {}, key) &&
          !hasSchemaMarker(layer.properties?.[key], ADDITIONAL_PROPERTY_FLAG),
      );
    if (!matches || isDeclared) {
      return matches;
    }
  }
  return deepEquals(getByPath(oldFormFillWithout(ctx, [oldPath], shownAbove), oldPath), value);
}

/** The form's fill of the old data without the values at `oldPaths`, see `isOldFill()` */
function oldFormFillWithout<T, S extends StrictRJSFSchema, F extends FormContextType>(
  ctx: TreeContext<T, S, F>,
  oldPaths: readonly FieldPathList[],
  shownAbove: ShownAbove | undefined,
  fieldState = oldFieldStateOf(ctx, shownAbove),
): unknown {
  const copies = new WeakSet<object>();
  let withoutValues = ctx.oldData;
  for (const oldPath of oldPaths) {
    withoutValues = copyAlongPath(withoutValues, oldPath, copies);
    const holder: unknown = oldPath.length === 1 ? withoutValues : getByPath(withoutValues, oldPath.slice(0, -1));
    // The fill fills an `undefined` item but skips a hole, which deleting it would leave
    if (Array.isArray(holder)) {
      holder[Number(oldPath[oldPath.length - 1])] = undefined;
    } else {
      unsetByPath(withoutValues, oldPath);
    }
  }
  return ctx.fillAsFirstRender(ctx.oldTree, asFieldValue<T>(withoutValues), fieldState);
}

/** The paths in `data` that `path` leads to, with every array index from `depth` on standing for each of its array's */
function pathsOfRows(data: unknown, path: FieldPathList, depth: number): FieldPathList[] {
  const at = path.findIndex((key, index) => index >= depth && typeof key === 'number');
  if (at < 0) {
    return [path];
  }
  const rows = getAt<unknown>(data, path.slice(0, at));
  return Array.isArray(rows)
    ? rows.flatMap((_row, index) => pathsOfRows(data, [...path.slice(0, at), index, ...path.slice(at + 1)], at + 1))
    : [];
}

/** The form's fill of the old data without the value at `oldPath`, or with `isList` without what the items of the array
 * there hold. A fill costs the whole form, so the rows of an array the form loaded share one made without any row's,
 * unless a condition can read one row for another. Each row shows the option its data before the change does
 */
function heldFillWithout<T, S extends StrictRJSFSchema, F extends FormContextType>(
  ctx: TreeContext<T, S, F>,
  oldPath: FieldPathList,
  holder: ShownAbove | undefined,
  isList = false,
): unknown {
  const { heldRows, oldData } = ctx;
  const fillWithout = (paths: FieldPathList[], fieldState?: FormFieldState<S>) =>
    oldFormFillWithout(
      ctx,
      isList
        ? paths.flatMap((path) => {
            const list = getAt<unknown>(oldData, path);
            return (Array.isArray(list) ? list : []).flatMap((item: unknown, index): FieldPathList[] =>
              isPlainObject(item) ? Object.keys(item).map((key) => [...path, index, key]) : [[...path, index]],
            );
          })
        : paths,
      holder,
      fieldState,
    );
  const listLength = isList ? oldPath.length : oldPath.findLastIndex((key) => typeof key === 'number');
  if (!heldRows || listLength < heldRows.depth) {
    return fillWithout([oldPath]);
  }
  let list: ShownAbove | undefined;
  for (let link = holder; link && !list; link = link.above) {
    list = link.oldPath.length === listLength ? link : undefined;
  }
  if (!list || readsRowsOf(list, ctx.oldSchemaUtils.getRootSchema())) {
    return fillWithout([oldPath]);
  }
  const key = JSON.stringify([
    isList,
    oldPath.map((part, at) => (at >= heldRows.depth && typeof part === 'number' ? null : part)),
  ]);
  if (!heldRows.fills.has(key)) {
    const base = oldFieldStateOf(ctx, holder);
    const rowDataAt = (fieldPath: FieldPath, formData: unknown): unknown => {
      const at = fieldPathToList(fieldPath);
      const isRow =
        at.length > heldRows.depth &&
        at.length <= (holder?.oldPath.length ?? 0) &&
        at.every(
          (part, index) => part === oldPath[index] || (index >= heldRows.depth && typeof oldPath[index] === 'number'),
        );
      return isRow ? getAt<unknown>(oldData, at) : formData;
    };
    const fieldState: FormFieldState<S> = {
      ...base,
      selectedOption: (fieldPath, options, formData, discriminator) =>
        base.selectedOption(fieldPath, options, rowDataAt(fieldPath, formData), discriminator),
      customOption: (fieldPath, options, formData, discriminator) =>
        base.customOption?.(fieldPath, options, rowDataAt(fieldPath, formData), discriminator),
    };
    heldRows.fills.set(key, fillWithout(pathsOfRows(oldData, oldPath, heldRows.depth), fieldState));
  }
  return heldRows.fills.get(key);
}

/** Whether `value` is what the field's own fill fills it with, starting from the option it showed and, as its data,
 * the default the defaults fill it with
 */
function isOwnFill<T, S extends StrictRJSFSchema, F extends FormContextType>(
  oldSchemaUtils: SchemaUtilsType<T, S, F>,
  oldLayers: readonly S[],
  oldDefault: unknown,
  value: unknown,
): boolean {
  const ownFill = oldLayers.reduceRight<unknown>(
    (filled, layer) => oldSchemaUtils.getDefaultFormState(layer, asFieldValue<T>(filled)),
    oldDefault,
  );
  return deepEquals(ownFill, value);
}

/** The key the field `oldFillOutOf()` fills alone sits at in the object holding it */
const FILLED_KEY = 'field';

/** What becomes of `value` where it is what the old defaults filled the field out to from the default they filled it
 * with, as it is, padded to `minItems` or filled below through a `ui:initialValue`: the new default filled out in place
 * under the same uiSchema, as a fresh mount fills it, since the fill applies a `ui:initialValue` only on the first
 * render. `undefined` where it is no such value. The field is filled alone, as the property of an object, with the
 * `required` it had, or has for the new default, and the uiSchema the old one renders it with, see `soleUiSchemaOf()`,
 * or where the walk can't tell, each it can render it with and then none, see `uiSchemasOn()`, so the fill costs the
 * field rather than the form. A scalar is never filled out, and a value the uiSchema fills from the new default alike,
 * as one the field's own `ui:initialValue` filled, comes back as it is. A key a switch put back, a scalar included, is
 * judged against the option switched away from, and is filled out under the uiSchema the option switched to renders it
 * with, see `TreeContext.switchedToUiSchemas`, or `DROP`ped for the fill where that is unknown
 */
function oldFillOutOf<T, S extends StrictRJSFSchema, F extends FormContextType>(
  ctx: TreeContext<T, S, F>,
  oldRaw: S,
  newRaw: S,
  oldDefault: unknown,
  newDefault: unknown,
  isItem: boolean,
  wasRequired: boolean,
  isRequired: boolean,
  oldPath: FieldPathList | undefined,
  oldUiSchema: GenericObjectType | undefined,
  value: unknown,
): unknown {
  // Only a key a switch put back is walked with the old option's selections
  const isSwitchedAway = ctx.oldUiState !== ctx.uiState;
  if (!isSwitchedAway && (typeof value !== 'object' || value === null)) {
    return undefined;
  }
  const uiSchemaDefinitions = ctx.oldTree.uiSchema?.[UI_DEFINITIONS_KEY];
  // An array fills out each row its data holds, from the item's own `default` and by the array's `required`, whatever
  // `emptyObjectFields` says of writing a property, so an item is filled as the one row of an array property
  const data = isItem ? ({ [FILLED_KEY]: [undefined] } as T) : undefined;
  const at = isItem ? [FILLED_KEY, 0] : [FILLED_KEY];
  const fillOf = (
    schemaUtils: SchemaUtilsType<T, S, F>,
    raw: S,
    fieldDefault: unknown,
    required: boolean,
    uiSchema: UiSchema<T, S, F>,
  ) => {
    const field = { ...raw, [DEFAULT_KEY]: fieldDefault };
    const holder = {
      type: 'object',
      properties: { [FILLED_KEY]: isItem ? { type: 'array', items: field } : field },
      required: required ? [FILLED_KEY] : [],
    } as unknown as S;
    const filled = schemaUtils.getDefaultFormState(
      holder,
      data,
      false,
      false,
      { [FILLED_KEY]: isItem ? { items: uiSchema } : uiSchema } as UiSchema<T, S, F>,
      uiSchemaDefinitions,
    );
    return isObject(filled) ? getByPath(filled, at) : undefined;
  };
  // Where the walk can't tell which uiSchema rendered the field, it may be one holding no entry for it, so the plain
  // fill is tried after every entry the over-counted list holds
  const uiSchemas = oldUiSchema ? [oldUiSchema] : [...(oldPath === undefined ? [] : uiSchemasOn(ctx, oldPath)), {}];
  const uiSchema = uiSchemas.find((found) =>
    deepEquals(fillOf(ctx.oldSchemaUtils, oldRaw, oldDefault, wasRequired, found as UiSchema<T, S, F>), value),
  ) as UiSchema<T, S, F> | undefined;
  if (!uiSchema) {
    return undefined;
  }
  if (!isSwitchedAway) {
    return fillOf(ctx.schemaUtils, newRaw, newDefault, isRequired, uiSchema) ?? DROP;
  }
  // A key a switch put back is filled out anew under the uiSchema the option switched to renders it with, as a fresh
  // mount of that option fills it: the one that filled it where that option renders it alike, else its own. Only the
  // key's own are read, since an `additionalProperties` one renders no key the option declares. shortcut: an extra key
  // is refilled without its `additionalProperties` uiSchema; upgrade once the diff carries each field's resolved one
  const switchedTo = ctx.switchedToUiSchemas;
  if (switchedTo === undefined || oldPath === undefined) {
    return DROP;
  }
  const rendered = uiSchemasBelow(switchedTo.uiSchemas, oldPath.slice(switchedTo.depth), true);
  const renderedWith = rendered.find((found) => deepEquals(found, uiSchema)) ?? rendered[0] ?? {};
  return fillOf(ctx.schemaUtils, newRaw, newDefault, isRequired, renderedWith as UiSchema<T, S, F>) ?? DROP;
}

/** The schema the fill reads a field rendered with `layers` through, see `getFilledDefault()`: one layer as it is, and
 * several as one field, which the fill renders with an option's `default` merged over the field's own
 */
function fillSchemaOf<S extends StrictRJSFSchema>(layers: readonly S[]): S {
  if (layers.length === 1) {
    return layers[0];
  }
  const ownDefault = layers.reduce<object>(
    (merged, layer) =>
      Object.hasOwn(layer, DEFAULT_KEY) ? mergeSchemas(merged, { [DEFAULT_KEY]: layer[DEFAULT_KEY] }) : merged,
    {},
  );
  return { ...fieldSchemaOf(layers), ...ownDefault };
}

/** Whether `schema` can hold `value` by its type: one of the types it declares is the value's, or it declares none */
function holdsValueOfType<S extends StrictRJSFSchema>(schema: S, value: unknown): boolean {
  const types = getSchemaOwnTypes<S>(schema);
  if (value === undefined || types === undefined) {
    return true;
  }
  const type = guessType(value);
  return types.includes(type) || (type === 'number' && types.includes('integer'));
}

/** Whether a field rendered with `layers` declares a `default` the defaults fill an empty row of it with: one a layer
 * declares, or one of the options the innermost layer offers, as `sanitizeDataForNewSchema()` reads a cleared row
 */
function declaresDefault<S extends StrictRJSFSchema>(layers: readonly S[]): boolean {
  return (
    layers.some((layer) => Object.hasOwn(layer, DEFAULT_KEY)) ||
    (getXxxOfOptions<S>(layers[layers.length - 1])?.options.some(
      (option) => isObject(option) && Object.hasOwn(option, DEFAULT_KEY),
    ) ??
      false)
  );
}

/** Whether the defaults hand the field of `pair` the same on both sides, filling what `FieldPair.fillsAlike` can't
 * tell
 */
function fillsMatch<S>(pair: FieldPair<S>): boolean {
  if (pair.fillsAlike()) {
    return true;
  }
  // Read only now, as the fills may be getters, see `FieldPair.oldFill`
  const { oldFill, newFill } = pair;
  return (
    oldFill.isRequired === newFill.isRequired &&
    oldFill.isParentRequired === newFill.isParentRequired &&
    deepEquals(oldFill.inheritedDefault, newFill.inheritedDefault) &&
    deepEquals(oldFill.inheritedConst, newFill.inheritedConst)
  );
}

/** Whether nothing the subtree of a field is built from differs, so neither does the subtree: its schema, its value
 * and, as `fillsAgree` says, what the defaults hand it. Asked before a child's pair is built, as well as by `walk()`,
 * so an unchanged child of a long list or a wide object costs no pair (#3183)
 */
function isUnchanged<T, S extends StrictRJSFSchema, F extends FormContextType>(
  ctx: TreeContext<T, S, F>,
  edited: boolean,
  oldRaw: unknown,
  newRaw: unknown,
  oldValue: unknown,
  newValue: unknown,
  fillsAgree: () => boolean,
): boolean {
  return !edited && !ctx.isDefaultsChanged && oldRaw === newRaw && oldValue === newValue && fillsAgree();
}

/** The innermost of `layers` with the keywords its default is cut down by read from them all, as the fill reads the
 * field: each layer's `properties` and `required`, and the innermost `type` and extra-key keywords declared
 * (`additionalProperties`, `patternProperties`, `unevaluatedProperties`), which describe the keys it takes beside them
 */
function fieldSchemaOf<S extends StrictRJSFSchema>(layers: readonly S[]): S {
  if (layers.length === 1) {
    return layers[0];
  }
  const field: S = { ...layers[layers.length - 1] };
  for (const keyword of ['type', ADDITIONAL_PROPERTIES_KEY, PATTERN_PROPERTIES_KEY, UNEVALUATED_PROPERTIES_KEY]) {
    const value = keywordOf(layers, keyword);
    if (value !== undefined) {
      setOwn(field, keyword, value);
    }
  }
  // Merged as the fill merges an option into its field, a property both declare deep-merged, and a `false` one kept
  // rather than dropped as `propertiesOf()` drops it: the fill still writes the default of a key an option declares
  // `false`
  if (layers.some((layer) => layer.properties !== undefined)) {
    field.properties = layers.reduce<object>(
      (merged, layer) => mergeSchemas(merged, layer.properties ?? {}),
      {},
    ) as S['properties'];
  }
  const required = requiredOf(layers);
  if (required) {
    field.required = [...required];
  }
  return field;
}

/** The keys a field rendered with `layers` lists in `required`, each layer's, since an option adds to the field's.
 * Undefined where no layer lists any, which the defaults hand the field's properties apart from an empty list
 */
function requiredOf<S extends StrictRJSFSchema>(layers: readonly S[]): Set<string> | undefined {
  const lists = layers.flatMap((layer) => (Array.isArray(layer.required) ? [layer.required] : []));
  return lists.length === 0 ? undefined : new Set(lists.flat());
}

function walk<T, S extends StrictRJSFSchema, F extends FormContextType>(
  ctx: TreeContext<T, S, F>,
  pair: FieldPair<S>,
  path: FieldPathList,
): unknown {
  const { oldRaw, newRaw, oldValue, newValue, isItem, hasOld, oldRetrieved, newRetrieved, oldPath, shownAbove } = pair;
  const { judgedClears } = ctx;
  // Only the keys holding `undefined` and the recorded clears are judged, so a subtree holding neither keeps every value
  if (judgedClears && !judgedClears.along.has(fieldPathFromList(path))) {
    return newValue;
  }
  const keepsShape = judgedClears !== undefined;
  const edited = isEdited(ctx, path);
  // A property holding `undefined` is a clear, which is judged as the field around it changes
  const isClear = newValue === undefined && !isItem;
  if (oldRaw === undefined || (isClear ? edited : !hasOld)) {
    return newValue;
  }
  if (isUnchanged(ctx, edited, oldRaw, newRaw, oldValue, newValue, () => fillsMatch(pair))) {
    return newValue;
  }
  // An object or array holding more than the fill, or the edit, is judged below, as is an item of such an array, which
  // the form loaded whatever it holds
  const isKept = isNoHeldFill(ctx, oldPath, newValue, shownAbove) || pair.isHeldItem === true;
  if (isKept && !edited && !isPlainObject(newValue) && !Array.isArray(newValue)) {
    return newValue;
  }
  const { oldFill, newFill, oldUiSchema } = pair;
  // The old side shows the options the new side shows from the same lists: which option the data is shown under is
  // the selection's, or the match's, so a matching change changes no field's constraints. The keys a switch put back
  // are the exception: they are laid out on the old side under the option switched away from, and below them as the
  // form showed them before the switch, so each is judged against the fields that option rendered, as a field a
  // conditional changes is
  const shown = new Map<string, number>();
  const newLayers = layersOf(ctx, ctx.schemaUtils, ctx.uiState, newRaw, newValue, path, shown, newRetrieved);
  const oldLayers = layersOf(ctx, ctx.oldSchemaUtils, ctx.oldUiState, oldRaw, oldValue, path, shown, oldRetrieved);
  if (newLayers.length === 0) {
    return newValue;
  }
  const shownHere = oldPath === undefined ? shownAbove : { oldPath, shown, above: shownAbove, oldRaw, oldLayers };
  const { switchedFrom } = ctx;
  const isSwitched =
    switchedFrom !== undefined && path.length === switchedFrom.path.length && isPathPrefix(path, switchedFrom.path);
  // The schemas each side's fill reads the field through, which also hand its children what they inherit
  const oldFillSchema = fillSchemaOf(oldLayers);
  const newFillSchema = fillSchemaOf(newLayers);
  // The children's fills match where this field's do and its fills read it alike, which is only asked once a child's
  // own subschema and value match on both sides, and asked once for all of them
  let isAlikeBelow: boolean | undefined;
  const fillsAlikeBelow = () => {
    isAlikeBelow ??=
      !ctx.isDefaultsChanged &&
      fillsMatch(pair) &&
      (oldFillSchema === newFillSchema || deepEquals(oldFillSchema, newFillSchema));
    return isAlikeBelow;
  };
  // The new default's rows an array still holding its old filled default whole follows, see below
  let newRows: { filled: unknown[]; declaredLength: number } | undefined;
  // A multi-select's values are one choice, so no value takes its array's `default` at its position
  let newMultiSelect: boolean | undefined;
  const isNewMultiSelect = () => {
    newMultiSelect ??= ctx.schemaUtils.isMultiSelect(newFillSchema);
    return newMultiSelect;
  };
  let multiSelect: boolean | undefined;
  const isMultiSelect = () => {
    multiSelect ??= isNewMultiSelect() || ctx.oldSchemaUtils.isMultiSelect(oldFillSchema);
    return multiSelect;
  };
  let renderedUiSchema: { known: GenericObjectType | undefined } | undefined;
  const newRenderedUiSchema = () => {
    const isOwn = (uiSchema: GenericObjectType | undefined) => namesOwnField<T, S, F>(ctx.newTree, uiSchema, newLayers);
    if (!renderedUiSchema) {
      const uiSchema = isOwn(pair.newUiSchema)
        ? undefined
        : (shownOptionUiSchemaOf<T, S, F>(ctx.schemaUtils, newLayers, newValue, shown, pair.newUiSchema) ??
          pair.newUiSchema);
      renderedUiSchema = { known: isOwn(uiSchema) ? undefined : uiSchema };
    }
    return renderedUiSchema.known;
  };
  // The edited value and the values holding it are the user's
  if (!edited && !isKept && judgesAt(ctx, path, newValue, isItem)) {
    // A value is judged by the default of the option it shows. A clear is judged as the fill fills a field holding no
    // data, which picks its option by the field's own `default` and writes that option's, so it is read from the
    // field's own layer, options and all, for the fill to pick as it does, and so is a value whose shown option can't
    // hold the field's own `default`, which the fill would pick no option for. A property's value is judged by the
    // default the defaults write into it, see `FieldFill.isProperty`. A collapsed `$ref` cycle has no layers, so it is
    // read as the empty schema its fill schema is
    const judgedOf = (layers: readonly S[], fillSchema: S) =>
      layers.length > 0 && (isClear || !holdsValueOfType(fillSchema, layers[0].default)) ? layers[0] : fillSchema;
    const oldJudged = judgedOf(oldLayers, oldFillSchema);
    const newJudged = judgedOf(newLayers, newFillSchema);
    // The form's first fill writes a field's `ui:initialValue` in place of the default it inherits, so an item the
    // uiSchema gives one holds none of its array's default on either side, see `oldFillOutOf()` for the value it filled
    const isInitialItem =
      isItem &&
      oldUiSchema !== undefined &&
      getUiOptions<T, S, F>(oldUiSchema as UiSchema<T, S, F>).initialValue !== undefined;
    const ownItemFill = (fill: FieldFill): FieldFill => (isInitialItem ? { isRequired: fill.isRequired } : fill);
    const oldDefault = ctx.oldSchemaUtils.getFilledDefault(oldJudged, ownItemFill(oldFill));
    const newDefault = ctx.schemaUtils.getFilledDefault(newJudged, ownItemFill(newFill));
    // The default each side takes before the fill fills it out, which the old fills below fill out again as the form
    // fills it, under its uiSchema and through the option it shows
    const oldFieldDefault = () => ctx.oldSchemaUtils.getFieldDefault(oldFillSchema, oldFill);
    const newFieldDefault = () => ctx.schemaUtils.getFieldDefault(newFillSchema, newFill);
    const acceptsNull = () => ctx.schemaUtils.getValidator().isValid(newRaw, null, ctx.schemaUtils.getRootSchema());
    const judged = judge(
      oldLayers,
      newLayers,
      newValue,
      oldDefault,
      newDefault,
      isItem,
      () => pair.isChoice?.() === true || showsString(newRenderedUiSchema(), newValue, keywordOf(newLayers, 'format')),
      acceptsNull,
      (value) => isOldFill(ctx, oldLayers, oldFieldDefault(), oldPath, shownHere, value),
      // The field filled alone reads the uiSchema, which its own fill, through the option it showed, doesn't
      (value) =>
        oldFillOutOf(
          ctx,
          oldRaw,
          newRaw,
          oldFieldDefault(),
          newFieldDefault(),
          isItem,
          oldFill.isRequired === true,
          newFill.isRequired === true,
          oldPath,
          oldUiSchema,
          value,
        ) ?? (isOwnFill(ctx.oldSchemaUtils, oldLayers, oldFieldDefault(), value) ? DROP : undefined),
      () => judgesByItem(newValue, oldFieldDefault, isMultiSelect),
    );
    if (judged !== undefined) {
      return judged === UNSET ? undefined : judged;
    }
    // An array judged item by item that still holds its old filled default whole follows the new default's rows, as it
    // would taken whole, see its items below. Once the user changed a row, every row is theirs
    if (
      Array.isArray(newDefault) &&
      deepEquals(newValue, oldDefault) &&
      judgesByItem(newValue, oldFieldDefault, isMultiSelect)
    ) {
      const declared = newFieldDefault();
      newRows = { filled: newDefault, declaredLength: Array.isArray(declared) ? declared.length : 0 };
    }
  }
  if (newLayers.some((layer) => isWholeValueSelect<S>(layer))) {
    return newValue;
  }
  if (isPlainObject(newValue)) {
    const oldProperties = propertiesOf(oldLayers);
    const newProperties = propertiesOf(newLayers);
    const previousKeyOf = previousKeys(ctx, path, oldValue);
    // The keys a switch put back are judged under the option switched away from
    let heldSide:
      | {
          keys: ReadonlySet<string>;
          properties: Map<string, S | true>;
          fillSchema: S;
          shownHere?: ShownAbove;
          ctx: TreeContext<T, S, F>;
          optionUiSchema?: GenericObjectType;
        }
      | undefined;
    if (isSwitched && switchedFrom.heldKeys.size > 0) {
      // The option switched to renders the keys with its own entry of the switched field's uiSchema option list where
      // that list holds one, as `renderedOptionsUiSchema()` orders the list, and with the field's uiSchema otherwise, so
      // a key is filled out anew under the uiSchema that option renders it with
      const newOptions = retrievedOptionsOf<T, S, F>(ctx.schemaUtils, newLayers[0], asFieldValue<T>(newValue));
      const newIndex = newOptions
        ? shown.get(optionListKey<S>(newOptions, ctx.schemaUtils.getRootSchema()))
        : undefined;
      const xxxOfKey = getXxxOfOptions<S>(newLayers[0])?.key;
      const ownUiSchemas = (
        oldUiSchema
          ? [oldUiSchema]
          : uiSchemasOn(ctx, path.slice(0, -1)).flatMap((uiSchema) =>
              uiSchemasAt(uiSchema, path[path.length - 1], true),
            )
      ).filter((uiSchema): uiSchema is GenericObjectType => isObject(uiSchema));
      const switchedTo = ownUiSchemas.flatMap((uiSchema) => {
        const optionUiSchema =
          xxxOfKey && newIndex !== undefined
            ? selectOptionUiSchema(
                renderedOptionsUiSchema(uiSchema, newLayers[0], ctx.schemaUtils.getRootSchema()),
                uiSchema,
                newIndex,
              )
            : uiSchema;
        return optionUiSchema === uiSchema ? [uiSchema] : withOptionUiSchemas([optionUiSchema]);
      });
      // The form as it was before the switch: its selections, with the option switched away from at the switched field,
      // which holds there and above it as for an edit made there, so the fill of the old data reads it too. Every list
      // at the path is read from them afresh, since `shown` holds the options the new side shows
      const heldCtx: TreeContext<T, S, F> = {
        ...ctx,
        oldUiState: switchedFrom.uiState,
        newKeyOf: undefined,
        switchedFrom: undefined,
        switchedToUiSchemas: { depth: path.length, uiSchemas: switchedTo },
      };
      const heldShown = new Map<string, number>();
      const heldLayers = layersOf(
        heldCtx,
        ctx.oldSchemaUtils,
        switchedFrom.uiState,
        oldRaw,
        oldValue,
        path,
        heldShown,
        oldRetrieved,
      );
      const heldShownHere =
        oldPath === undefined
          ? shownAbove
          : { oldPath, shown: heldShown, above: shownAbove, oldRaw, oldLayers: heldLayers };
      if (switchedFrom.judgesOnlyFills && oldPath) {
        heldCtx.heldFill = oldFormFillWithout(
          heldCtx,
          [...switchedFrom.heldKeys].map((key) => [...oldPath, key]),
          heldShownHere,
        );
      }
      heldSide = {
        keys: switchedFrom.heldKeys,
        properties: propertiesOf(heldLayers),
        fillSchema: fillSchemaOf(heldLayers),
        shownHere: heldShownHere,
        ctx: heldCtx,
        optionUiSchema: shownOptionUiSchemaOf<T, S, F>(
          ctx.oldSchemaUtils,
          heldLayers,
          oldValue,
          heldShown,
          oldUiSchema,
        ),
      };
    }
    const oldOptionUiSchema = shownOptionUiSchemaOf<T, S, F>(
      ctx.oldSchemaUtils,
      oldLayers,
      oldValue,
      shown,
      oldUiSchema,
    );
    // The keys an object `const` of the option switched away from filled without either option declaring them, which
    // that `const` fills all at once, so the old fill without them is made once for all of them
    let undeclaredFill: { value: unknown } | undefined;
    const undeclaredFillOf = (from: NonNullable<typeof heldSide>, heldPath: FieldPathList) => {
      const filledUnder = switchedFrom?.filledUnder;
      undeclaredFill ??= {
        value: oldFormFillWithout(
          filledUnder ? { ...from.ctx, oldUiState: filledUnder } : from.ctx,
          [...from.keys]
            .filter((key) => !newProperties.has(key) && !from.properties.has(key))
            .map((key) => [...heldPath, key]),
          filledUnder ? shownAbove : from.shownHere,
        ),
      };
      return undeclaredFill.value;
    };
    let result: Record<string, unknown> = newValue;
    for (const key of Object.keys(newValue)) {
      const childPath = [...path, key];
      const newChild = newProperties.get(key);
      const from = heldSide?.keys.has(key) ? heldSide : undefined;
      const oldChild = (from?.properties ?? oldProperties).get(key);
      let next: unknown = newValue[key];
      // A `true` property holds the value whatever it is, so it constrains nothing on either side: a value the new one
      // holds is judged by its default alone, and one an old `true` held by what the new schema declares
      const newSchema = newChild === true ? (UNCONSTRAINED as S) : newChild;
      const isOldUnconstrained = oldChild === true || (newChild === true && oldChild !== undefined);
      const oldSchema = isOldUnconstrained ? (UNCONSTRAINED as S) : oldChild;
      if (newSchema !== undefined) {
        const previousKey = from ? key : previousKeyOf(key);
        const previousValue = valueAt(oldValue, previousKey);
        const fillsAlike = from ? () => false : fillsAlikeBelow;
        const isChildEdited = edited && isEdited(ctx, childPath);
        if (!isUnchanged(ctx, isChildEdited, oldSchema, newSchema, previousValue, newValue[key], fillsAlike)) {
          next = walk(
            from?.ctx ?? ctx,
            {
              oldRaw: oldSchema,
              newRaw: newSchema,
              oldValue: previousValue,
              newValue: newValue[key],
              get oldFill() {
                return ctx.oldSchemaUtils.childFillOf(from ? from.fillSchema : oldFillSchema, oldFill, key);
              },
              get newFill() {
                return ctx.schemaUtils.childFillOf(newFillSchema, newFill, key);
              },
              fillsAlike,
              isItem: false,
              hasOld: previousValue !== undefined,
              oldPath: oldPath && previousKey !== undefined ? [...oldPath, previousKey] : undefined,
              shownAbove: from ? from.shownHere : shownHere,
              // An extra key renders with the `additionalProperties` uiSchema, whatever entry its name has
              get oldUiSchema() {
                return previousKey === undefined || hasSchemaMarker(oldChild, ADDITIONAL_PROPERTY_FLAG)
                  ? undefined
                  : soleUiSchemaOf(
                      ctx.oldTree,
                      (from ? from.optionUiSchema : oldOptionUiSchema) ?? oldUiSchema,
                      oldChild,
                      (uiSchema) => uiSchema[previousKey],
                    );
              },
              get newUiSchema() {
                return soleUiSchemaOf(
                  ctx.newTree,
                  newRenderedUiSchema(),
                  newChild,
                  (uiSchema) =>
                    uiSchema[hasSchemaMarker(newChild, ADDITIONAL_PROPERTY_FLAG) ? ADDITIONAL_PROPERTIES_KEY : key],
                );
              },
            },
            childPath,
          );
        }
      } else if (
        newChild === undefined &&
        !isEdited(ctx, childPath) &&
        judgesAt(ctx, childPath, newValue[key], false) &&
        !isNoHeldFill(
          from?.ctx ?? ctx,
          oldPath && [...oldPath, key],
          newValue[key],
          from ? from.shownHere : shownHere,
        ) &&
        // A key the option switched away from fills without declaring it, as a key its object `const` names, renders
        // under neither option, so it drops where the old fill puts it back, as the keys that option declares do
        (oldChild !== undefined ||
          (from !== undefined &&
            oldPath !== undefined &&
            (newValue[key] === undefined ||
              deepEquals(getByPath(undeclaredFillOf(from, oldPath), [...oldPath, key]), newValue[key]))))
      ) {
        next = DROP;
      }
      if (next !== newValue[key]) {
        if (result === newValue) {
          result = { ...newValue };
        }
        if (next === DROP) {
          delete result[key];
        } else {
          setOwn(result, key, next);
        }
      }
    }
    // An object kept as a guessed extra key whose keys all dropped holds what an empty one does, which is dropped
    const isEmptied = result !== newValue && Object.keys(result).length === 0;
    return isEmptied && !edited && !keepsShape && turnsGuessed(oldLayers, newLayers) ? DROP : result;
  }
  if (Array.isArray(newValue)) {
    const newItemsLayer = itemsLayerOf(newLayers);
    const oldItemsLayer = itemsLayerOf(oldLayers);
    const prefixLength = newItemsLayer ? getPrefixLength<S>(newItemsLayer) : 0;
    const maxItems = keywordOf(newLayers, 'maxItems');
    const isNewBound = !edited && !isKept && !keepsShape && !deepEquals(keywordOf(oldLayers, 'maxItems'), maxItems);
    // No prefix item is dropped, so one at or past `maxItems` is past the items the array may hold. A new `maxItems`
    // cuts it off with the items after it; an unchanged one leaves the array as it is, for validation to report
    const limit = typeof maxItems === 'number' ? maxItems : Infinity;
    const bound = isNewBound ? limit : Infinity;
    // An item at a position the new schema allows none at, or a prefix item it rejects, clears the array, as
    // `sanitizeDataForNewSchema()` clears it, unless it is at or past `maxItems`, where sanitize stops
    let rejectsArray = false;
    // An item renders with the uiSchema key mirroring the keyword describing it, as `ArrayField` reads it, and a function
    // `items` is no entry to read
    const itemEntry =
      (layer: S | undefined, at: number) =>
      (uiSchema: GenericObjectType): unknown => {
        const key = layer ? getItemsUiSchemaKey<S>(layer, at) : ITEMS_KEY;
        const entry: unknown = uiSchema[key];
        return key !== 'additionalItems' && Array.isArray(entry) ? entry[at] : entry;
      };
    // An item kept as it was, or an array kept or removed whole, moves none of the items inside it
    const movesBefore = ctx.itemMoves.length;
    const previousKeyOf = previousKeys(ctx, path, oldValue, { items: newValue, isTuple: prefixLength > 0 });
    // The fill of an array's data without the array fills none of the items the form loaded, so what the option filled
    // in them is read from a fill of the items without their keys
    // An array the option filled whole stays its fill where the user edited an item of it
    const isLoaded = pair.isHeldItem === true || isNoHeldFill(ctx, oldPath, oldValue, shownAbove);
    const heldItems = isKept && isLoaded && oldPath && Array.isArray(oldValue) ? oldValue : undefined;
    const itemsCtx =
      heldItems && oldPath
        ? {
            ...ctx,
            heldFill: heldFillWithout(ctx, oldPath, shownHere, true),
            heldRows: ctx.heldRows ?? { depth: oldPath.length, fills: new Map<string, unknown>() },
          }
        : ctx;
    // Read slot by slot, so a hole a write past the array's end left keeps its place rather than being skipped
    const items = Array.from(newValue, (item: unknown, index) => {
      // A cleared array keeps none of its items, so the rest need no walk
      if (rejectsArray) {
        return item;
      }
      const previousIndex = previousKeyOf(String(index));
      const hasPrevious =
        Array.isArray(oldValue) && previousIndex !== undefined && Number(previousIndex) < oldValue.length;
      const fillIndex = hasPrevious ? Number(previousIndex) : index;
      // A row past the new declared default takes the new filled entry at its index, the padding to `minItems`, or leaves
      // past it, whatever its position declares, as `sanitizeDataForNewSchema()` reads it
      if (newRows && index >= prefixLength && fillIndex >= newRows.declaredLength) {
        return fillIndex < newRows.filled.length ? structuredClone(newRows.filled[fillIndex]) : DROP;
      }
      const newItem = itemOf(newItemsLayer, index);
      const oldItem = itemOf(oldItemsLayer, index);
      if (newItem === false) {
        // One the old schema allowed none at too is kept for validation to report, as is one of the array being
        // edited, which is the user's, and an unfilled prefix item, which stays a hole
        rejectsArray ||=
          !keepsShape &&
          !isKept &&
          oldItem !== false &&
          !edited &&
          index < limit &&
          !(item === undefined && index < prefixLength);
        return item;
      }
      if (newItem === true) {
        return item;
      }
      // An item no previous one moved to, such as a copy or a new row, is judged as holding what it holds now under
      // the old tree's item at its index, so a change that flips the constraints of the rows judges it as it judges them
      const oldItemValue = hasPrevious ? valueAt(oldValue, previousIndex) : item;
      if (
        isUnchanged(
          ctx,
          edited && isEdited(ctx, [...path, index]),
          oldItem,
          newItem,
          oldItemValue,
          item,
          fillsAlikeBelow,
        )
      ) {
        return item;
      }
      // A copy added to the array holds what the option switched away from filled in the row it copies
      let sourceIndex = hasPrevious ? Number(previousIndex) : -1;
      if (!hasPrevious && ctx.heldFill !== undefined && Array.isArray(oldValue)) {
        sourceIndex = oldValue.findIndex((old: unknown) => deepEquals(old, item));
      }
      const itemMovesBefore = ctx.itemMoves.length;
      const judged = walk(
        itemsCtx,
        {
          isHeldItem: heldItems !== undefined,
          // An old `true` or `false` constrained no item there, so the item is judged by the new schema alone, as
          // `sanitizeDataForNewSchema()` judges it
          oldRaw: typeof oldItem === 'boolean' ? (UNCONSTRAINED as S) : oldItem,
          newRaw: newItem,
          oldValue: oldItemValue,
          newValue: item,
          // An item inherits its array's default at its index. One a remove or move pairs with the index it held
          // before reads the default there on both sides, so a move by itself changes no item's default
          get oldFill() {
            return isMultiSelect() ? UNHANDED : ctx.oldSchemaUtils.childFillOf(oldFillSchema, oldFill, fillIndex);
          },
          get newFill() {
            return isMultiSelect() ? UNHANDED : ctx.schemaUtils.childFillOf(newFillSchema, newFill, fillIndex);
          },
          fillsAlike: fillsAlikeBelow,
          isItem: true,
          isChoice: isNewMultiSelect,
          hasOld: Array.isArray(oldValue),
          oldPath: oldPath && sourceIndex >= 0 ? [...oldPath, sourceIndex] : undefined,
          shownAbove: shownHere,
          get oldUiSchema() {
            return hasPrevious
              ? soleUiSchemaOf(ctx.oldTree, oldUiSchema, oldItem, itemEntry(oldItemsLayer, Number(previousIndex)))
              : undefined;
          },
          get newUiSchema() {
            const uiSchema = newRenderedUiSchema();
            // A custom widget renders the whole array, items and all, in any way
            return isCustomWidget(uiSchema)
              ? undefined
              : soleUiSchemaOf(ctx.newTree, uiSchema, newItem, itemEntry(newItemsLayer, index));
          },
        },
        [...path, index],
      );
      // A row the new items reject takes the new filled entry at its index, as the array taken whole would
      if (judged === DROP && newRows && index >= prefixLength && fillIndex < newRows.filled.length) {
        ctx.itemMoves.splice(itemMovesBefore);
        return structuredClone(newRows.filled[fillIndex]);
      }
      if (judged !== DROP || index >= prefixLength) {
        return judged;
      }
      // A prefix item dropped would move the items after it into positions describing others. An unfilled one stays a
      // hole, one of the array being edited stays as the user wrote it, and one whose position both trees constrain
      // alike, the defaults aside, already failed the old schema, so each stays for validation to report, as
      // `sanitizeDataForNewSchema()` keeps it
      if (
        edited ||
        keepsShape ||
        item === undefined ||
        index >= limit ||
        (typeof oldItem === 'object' && constrainsItemAlike(ctx, oldItem, newItem, item))
      ) {
        ctx.itemMoves.splice(itemMovesBefore);
        return item;
      }
      rejectsArray = true;
      return judged;
    });
    // A cleared array is removed, or kept as it is where it is an item of another array, as `sanitizeDataForNewSchema()`
    // keeps an inner array its sanitize clears
    if (rejectsArray) {
      ctx.itemMoves.splice(movesBefore);
      return isItem ? newValue : DROP;
    }
    // Rows the new default holds past the array's end are added, as the array taken whole would hold them
    const kept = [
      ...items.filter((item) => item !== DROP),
      ...(newRows?.filled.slice(newValue.length).map((row) => structuredClone(row)) ?? []),
    ];
    const bounded = kept.length > bound ? kept.slice(0, bound) : kept;
    if (kept.length < items.length) {
      // The items after a dropped one move down, and what the form keeps by path of them moves with them
      let next = 0;
      const newIndexes = items.map((item) => {
        if (item === DROP) {
          return undefined;
        }
        next += 1;
        return next - 1;
      });
      ctx.itemMoves.push({ container: fieldPathFromList(path), newKeyOf: moveOfItems((index) => newIndexes[index]) });
    }
    return bounded.length === newValue.length && bounded.every((item, index) => item === newValue[index])
      ? newValue
      : bounded;
  }
  return newValue;
}

/** The uiSchemas the old uiSchema can render the field at `path` with, walking only those along `path` and
 * over-counting them rather than resolving which one renders: every option's, an array's `items` and `additionalItems`
 * alike. Read only where `soleUiSchemaOf()` can't tell the field's own. shortcut: one a `ui:definitions` entry of an
 * ancestor's `$ref` holds is missed, so a value it filled out isn't dropped whole but judged key by key, keeping what
 * the `ui:initialValue` filled in; upgrade once the diff carries each field's resolved uiSchema
 */
function uiSchemasOn<T, S extends StrictRJSFSchema, F extends FormContextType>(
  ctx: TreeContext<T, S, F>,
  path: FieldPathList,
): GenericObjectType[] {
  return uiSchemasBelow(withOptionUiSchemas([ctx.oldTree.uiSchema]), path);
}

/** The uiSchemas the fill can render the value at `path` below a field rendered with `uiSchemas` with, as
 * `uiSchemasOn()` walks them, or with `isOwn` leaving out `additionalProperties`, see `uiSchemasAt()` */
function uiSchemasBelow(uiSchemas: GenericObjectType[], path: FieldPathList, isOwn = false): GenericObjectType[] {
  return path.reduce(
    (reached, key) => withOptionUiSchemas(reached.flatMap((uiSchema) => uiSchemasAt(uiSchema, key, isOwn))),
    uiSchemas,
  );
}

/** The uiSchemas the fill can render the value at `key` of a field rendered with `uiSchema` with, or with `isOwn` only
 * the one a declared `key` names. An item keeps its `prefixItems` and `additionalItems` ones, which are its own at a
 * position of a `prefixItems` tuple and past a tuple `items` */
function uiSchemasAt(uiSchema: GenericObjectType, key: string | number, isOwn = false): unknown[] {
  if (typeof key === 'number') {
    const prefixItems: unknown = uiSchema.prefixItems;
    return [
      getStaticItemsUiSchema(uiSchema, key),
      Array.isArray(prefixItems) ? prefixItems[key] : undefined,
      uiSchema.additionalItems,
    ];
  }
  return isOwn ? [uiSchema[key]] : [uiSchema[key], uiSchema.additionalProperties];
}

/** The uiSchema `tree` renders the field `raw` describes with, the entry `entry` reads from the one it
 * renders the field holding it with, `uiSchema`, resolved as the field resolves it: an entry the field has none of is
 * `{}`, and a `ui:definitions` one its `$ref` names is merged beneath it. `undefined` where `uiSchema` is unknown, or
 * offers `anyOf`/`oneOf` ones that could render the field instead, or the entry is no uiSchema, as a function `items`
 */
function soleUiSchemaOf<T, S extends StrictRJSFSchema, F extends FormContextType>(
  tree: FieldTree<T, S, F>,
  uiSchema: GenericObjectType | undefined,
  raw: S | boolean | undefined,
  entry: (uiSchema: GenericObjectType) => unknown,
): GenericObjectType | undefined {
  if (!uiSchema || ANY_OF_KEY in uiSchema || ONE_OF_KEY in uiSchema) {
    return undefined;
  }
  const reached = entry(uiSchema);
  if (reached !== undefined && !isObject(reached)) {
    return undefined;
  }
  return resolveUiSchema<T, S, F>((isObject(raw) ? raw : {}) as S, reached as UiSchema<T, S, F> | undefined, {
    rootSchema: tree.schemaUtils.getRootSchema(),
    uiSchemaDefinitions: tree.uiSchema?.[UI_DEFINITIONS_KEY],
  });
}

/** The types of a native input that shows any string */
const TEXT_INPUT_TYPES: unknown[] = ['text', 'search', 'email', 'tel', 'url', 'password'];

/** The `format` each stock date or time widget shows a string by, under the names `getWidget()` knows it by. The alternative
 * ones show any string that parses as a date, as a `date-time` input does
 */
const DATE_WIDGET_FORMATS = new Map(
  Object.entries({
    date: ['date', 'DateWidget'],
    time: ['time', 'iso-time', 'TimeWidget'],
    datetime: ['datetime', 'date-time', 'iso-date-time', 'DateTimeWidget'],
    'date-time': ['alt-date', 'AltDateWidget', 'alt-datetime', 'AltDateTimeWidget'],
  }).flatMap(([format, names]) => names.map((name) => [name, format])),
);

/** Whether a field with `layers`, rendered with `uiSchema`, is rendered by a field of the app's own, which can show its
 * value, and all it holds, in any way: one its `ui:field` gives, or one the app registers that its `ui:field` or `$id`
 * names, see `resolveNamedField()`
 */
function namesOwnField<T, S extends StrictRJSFSchema, F extends FormContextType>(
  { fields = {} }: FieldTree<T, S, F>,
  uiSchema: GenericObjectType | undefined,
  layers: readonly S[],
): boolean {
  const named: unknown[] = [getUiOptions(uiSchema).field, ...layers.map((layer) => layer[ID_KEY])];
  return named.some((field) => {
    const own = typeof field === 'string' && field ? getByPath(fields, field) : field;
    return Boolean(own);
  });
}

/** Whether the widget `uiSchema` names shows the string `value`, whatever the field's `format`, so that no value the user
 * can see is dropped: a date or time widget one in its own syntax, and every other any string. A `hidden` one shows no
 * value before or after, so the `format` hides none. `true` where the walk can't tell what renders the field, as at or
 * below a field of the app's own, which keeps the value
 */
function showsString(uiSchema: GenericObjectType | undefined, value: unknown, fieldFormat?: unknown): boolean {
  if (!uiSchema || ANY_OF_KEY in uiSchema || ONE_OF_KEY in uiSchema) {
    return true;
  }
  const { widget, inputType } = getUiOptions(uiSchema);
  const format = typeof widget === 'string' ? DATE_WIDGET_FORMATS.get(widget) : undefined;
  if (widget !== undefined && format === undefined) {
    return true;
  }
  // It takes the place of a native input's date or time type, which an alternative widget renders none of
  if (format !== 'date-time' && TEXT_INPUT_TYPES.includes(inputType)) {
    return true;
  }
  if (format === undefined) {
    return false;
  }
  // `DateTimeWidget` reads an `iso-date-time` as one
  const readAs = format === 'datetime' && fieldFormat === 'iso-date-time' ? fieldFormat : format;
  return !formatChangeClears(undefined, readAs, value);
}

/** Where `uiSchema`, the one the field with `layers` renders with, offers `anyOf`/`oneOf` ones, the one its shown
 * option renders every key of the field with, as `renderedOptionsUiSchema()` orders the list, so the field's own entry
 * for a key is never read, whether the field or the option declares it. shortcut: only one option level is read, since
 * `shown` keys inline lists alike; upgrade once the layers carry the option each one shows
 */
function shownOptionUiSchemaOf<T, S extends StrictRJSFSchema, F extends FormContextType>(
  schemaUtils: SchemaUtilsType<T, S, F>,
  layers: readonly S[],
  value: unknown,
  shown: ReadonlyMap<string, number>,
  uiSchema: GenericObjectType | undefined,
): GenericObjectType | undefined {
  const keyword = getXxxOfOptions<S>(layers[0])?.key;
  if (!uiSchema || !keyword || !(keyword in uiSchema) || layers.length !== 2) {
    return undefined;
  }
  const options = retrievedOptionsOf<T, S, F>(schemaUtils, layers[0], asFieldValue<T>(value));
  const index = options ? shown.get(optionListKey<S>(options, schemaUtils.getRootSchema())) : undefined;
  if (index === undefined) {
    return undefined;
  }
  // An option the list holds no entry for renders with the field's uiSchema, whose list it doesn't read, and one whose
  // entry is no uiSchema renders with none
  const optionUiSchema = withoutFieldOptions(
    selectOptionUiSchema(renderedOptionsUiSchema(uiSchema, layers[0], schemaUtils.getRootSchema()), uiSchema, index),
    uiSchema,
    keyword,
  );
  return isObject(optionUiSchema) ? optionUiSchema : {};
}

/** `uiSchemas` that are objects, in order, then the uiSchemas their `anyOf`/`oneOf` options hold, theirs included, so a
 * field's own uiSchema comes before its `additionalProperties` or `additionalItems` one
 */
function withOptionUiSchemas(uiSchemas: unknown[]): GenericObjectType[] {
  const found: GenericObjectType[] = [];
  const pending = [...uiSchemas];
  while (pending.length > 0) {
    const uiSchema = pending.shift();
    if (isObject(uiSchema) && !found.includes(uiSchema)) {
      found.push(uiSchema);
      for (const options of [uiSchema[ANY_OF_KEY], uiSchema[ONE_OF_KEY]]) {
        if (Array.isArray(options)) {
          pending.push(...options);
        }
      }
    }
  }
  return found;
}

/** The uiSchema `tree` renders its root with */
function rootUiSchemaOf<T, S extends StrictRJSFSchema, F extends FormContextType>(
  tree: FieldTree<T, S, F>,
): GenericObjectType | undefined {
  const rootSchema = tree.schemaUtils.getRootSchema();
  return resolveUiSchema<T, S, F>(rootSchema, tree.uiSchema, {
    rootSchema,
    uiSchemaDefinitions: tree.uiSchema?.[UI_DEFINITIONS_KEY],
  });
}

/** Sanitizes `data` for the field tree it builds, against the tree `previous` built: the diff of the two trees, field by
 * field, as each is rendered (the selected option, the expanded `$ref` cycles). A field that left the tree loses its
 * value, unless the object holds it as an extra key that constrains nothing and renders it. A field whose constraints
 * changed (`type`, `const`, `enum`, `maxItems`, or the default the defaults fill it with, see `getFilledDefault()`) has
 * its value judged again, see `judge()`: a value still holding the default the old schema filled it with takes the new
 * one, written in place, an array filled out as a fresh mount fills it. A field whose constraints did not change keeps
 * its value, so an edit elsewhere never re-judges it. The value of the field being edited, and of the fields holding
 * it, is the user's, and only what they hold is judged. Both trees show the option the new data is shown under, so an
 * option matched anew changes no field's constraints. A switch by the selector puts back each key the data held before
 * it, as it held it, and each is judged against the option switched away from, as a field a conditional changes is, so
 * the defaults and clears of the keys both options declare are read from the fills the diff holds at that path. With
 * `judgedClears`, as for a disabled or read-only form, only the keys holding `undefined` and the `null` items the form
 * recorded as clears are judged, by the same rule, so each gives way where it would in an enabled form and every value
 * the data holds, a `null` item the user didn't clear included, stays as it is. Dropping an item moves the items after
 * it down, which the result reports, so the recorded clears stay on their items.
 *
 * @param previous - The previous tree: the schema utilities it is built with, its data, and the root schema retrieved
 *        for that data
 * @param next - The new tree, likewise, whose data is the data to sanitize
 * @param uiState - The form's option selections and cycle expansions
 * @param fillAsFirstRender - How the form fills data on its first render, which a field's defaults are judged by
 * @param [edit] - The change being made, if any: its path, where it moved the keys of the array or object there, so
 *        each item or property is paired with its own previous value, and the option a switch there left with the keys
 *        it put back
 * @param [judgedClears] - For a disabled or read-only form, the only values judged, see `judgedClearsIn()`
 * @param [isDefaultsChanged=false] - Whether the `defaultFormStateBehavior` the defaults are computed by changed since
 *        `previous`, so every field is judged again, however little its schema and value changed
 * @returns - The sanitized data, sharing everything it left alone with `data`, and where each array it dropped items of
 *   moved the rest, an inner array's first, with the paths of the arrays holding it as they were before
 */
export default function sanitizeFieldTree<T, S extends StrictRJSFSchema, F extends FormContextType>(
  previous: FieldTree<T, S, F>,
  next: FieldTree<T, S, F>,
  uiState: UiStateReader,
  fillAsFirstRender: FirstRenderFill<T, S, F>,
  edit?: FieldEdit,
  judgedClears?: JudgedClears,
  isDefaultsChanged = false,
): { formData: T | undefined; itemMoves: ContainerKeyMove[] } {
  const itemMoves: ContainerKeyMove[] = [];
  const sanitized = walk(
    {
      oldSchemaUtils: previous.schemaUtils,
      schemaUtils: next.schemaUtils,
      uiState,
      oldUiState: uiState,
      editedPath: edit?.path,
      newKeyOf: edit?.newKeyOf,
      switchedFrom: edit?.switchedFrom,
      oldData: previous.formData,
      oldTree: previous,
      newTree: next,
      fillAsFirstRender,
      judgedClears,
      itemMoves,
      isDefaultsChanged,
    },
    {
      oldRaw: previous.schemaUtils.getRootSchema(),
      newRaw: next.schemaUtils.getRootSchema(),
      oldValue: previous.formData,
      newValue: next.formData,
      oldFill: {},
      newFill: {},
      fillsAlike: () => true,
      isItem: false,
      hasOld: true,
      oldPath: [],
      oldUiSchema: rootUiSchemaOf(previous),
      newUiSchema: rootUiSchemaOf(next),
      oldRetrieved: previous.retrievedSchema,
      newRetrieved: next.retrievedSchema,
    },
    [],
  );
  return { formData: sanitized === DROP ? undefined : asFieldValue<T>(sanitized), itemMoves };
}
