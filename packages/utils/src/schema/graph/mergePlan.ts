import type { JSONSchema7, JSONSchema7Definition } from 'json-schema';

import { patternRegExp } from '../../additionalPropertiesUtils.ts';
import {
  ADDITIONAL_ITEMS_KEY,
  ADDITIONAL_PROPERTIES_KEY,
  ALL_OF_KEY,
  ANY_OF_KEY,
  CONST_KEY,
  DEPENDENCIES_KEY,
  DEPENDENT_REQUIRED_KEY,
  DEPENDENT_SCHEMAS_KEY,
  DISCRIMINATOR_PATH,
  ELSE_KEY,
  ENUM_KEY,
  IF_KEY,
  ITEMS_KEY,
  NOT_KEY,
  ONE_OF_KEY,
  PATTERN_PROPERTIES_KEY,
  PREFIX_ITEMS_KEY,
  PROPERTIES_KEY,
  REQUIRED_KEY,
  REF_KEY,
  RJSF_REF_KEY,
  THEN_KEY,
  UNEVALUATED_ITEMS_KEY,
  UNEVALUATED_PROPERTIES_KEY,
} from '../../constants.ts';
import deepEquals from '../../deepEquals.ts';
import guessType from '../../guessType.ts';
import isConstantOptionList from '../../isConstantOptionList.ts';
import isObject, { isSchemaObject } from '../../isObject.ts';
import isPlainObject from '../../isPlainObject.ts';
import logOnce from '../../logOnce.ts';
import { getByPath } from '../../pathUtils.ts';
import { MERGED_REFS_KEY } from '../../schemaMarkers.ts';
import setOwn from '../../setOwn.ts';
import toConstant from '../../toConstant.ts';
import type { CustomMergeAllOf, FormContextType, RJSFSchema, SchemaContext, StrictRJSFSchema } from '../../types.ts';
import { DEPENDENCY_KEYWORDS, DEPENDENT_SCHEMA_KEYWORDS } from '../schemaKeywords.ts';
import shallowAllOfMerge, {
  mergeBranchPair,
  ANNOTATION_KEYS,
  alongRefs,
  closeOver,
  forEachMet,
  isRefPair,
  mergedPair,
  mergeOptionLists,
  markedAs,
  sourcesOfOption,
  takesKey,
  withoutInPlaceKeys,
} from '../shallowAllOfMerge.ts';
import type { KeepsOpen, ResolveRef } from '../shallowAllOfMerge.ts';
import KeyedMemo from './keyedMemo.ts';
import type { NodeId, ObjectNode, SchemaGraph, SchemaNode } from './parseSchemaGraph.ts';
import { booleanSchema, schemaFrom } from './schemaFrom.ts';
import { writtenRef, WRITTEN_REF_KEY } from './staticRefs.ts';
import {
  declaredProperties,
  declaresNoKey,
  dependencyCondition,
  mayHoldDataRef,
  readsOnlyOwnValue,
  scopeOf,
  targetOf,
} from './validationTargets.ts';

/** The `$ref` targets entered on the way to a plan entry, from the nearest point the recursion rule restarts it at */
export type RefPath = readonly NodeId[];

/** Returns how often `target` occurs on `refPath` before its last entry, the ref path in effect where that entry was
 * entered
 *
 * @param refPath - The ref path, ending at the target just entered
 * @param target - The target to count
 * @returns - The number of occurrences
 */
export function occurrencesBeforeLast(refPath: RefPath, target: NodeId): number {
  let count = 0;
  for (let index = 0; index < refPath.length - 1; index += 1) {
    if (refPath[index] === target) {
      count += 1;
    }
  }
  return count;
}

/** A containment node a field is reached through, with the ref path of the plan entry that declares it */
export interface Seed {
  readonly node: NodeId;
  readonly refPath: RefPath;
  /** Where the node sits among the branches and `allOf` entries of the schemas declaring it, outermost first: the seeds
   * of a field are merged as those schemas were, see `Scope`
   */
  readonly scope?: Scope;
}

/** A path of steps from a field's own seeds to a seed declared inside a branch or an `allOf` entry. A `then`/`else` or
 * `dependencies` entry or the option of one the data picks (`b<node>`) is merged over the schema declaring it and an
 * `allOf` entry (`a<node>`) is conjoined with it, so the seeds of each step are merged first and then into the seeds
 * around them the same way. A chosen option (`o<node>`) is merged over the whole field wherever it sits, as the form
 * merges the option it renders. The patterns reading a declared property (`p`), and the `additionalProperties`
 * reading it (`x`), are conjoined after the seeds outside a step and the `allOf` entries (`u`), a branch's merged over
 * them as the branch is, while the key's title, default and other annotations are read tier by tier, see
 * `mergeSeeds()`.
 */
type Scope = readonly string[];

/** The step of the seeds `retrieveSchema()` adds to a property an object declares for the `anyOf`/`oneOf` option shown
 * beside the object's own field declaring it too, where the options' pins of the property differ (`bp<node>`): a branch
 * merged over the object's declaration, as a `then` declaring the property is, but for the option's pins (see
 * `pinsOf()`), which tell the options apart rather than pin the property, so a user can still type the value that picks
 * another option. Where the options agree, the seeds are scoped as a plain branch (`b<node>`), pins and all
 */
export const OPTION_PROPERTY_STEP = 'bp';
const UNDER_STEP = 'u';
const PATTERN_STEP = 'p';
const EXTRA_STEP = 'x';
const READ_BY_STEPS = [PATTERN_STEP, EXTRA_STEP];
const CONJOINED_FLAGS = ['readOnly', 'writeOnly'];

/** A seed expanded into the part it merges, with the scope it was declared in */
interface Expanded<S extends StrictRJSFSchema> {
  scope: Scope;
  part: Part<S>;
  node: NodeId;
}

/** How a plan entry joined the plan */
type PlanEdge = 'seed' | 'ref' | 'allOf' | 'then' | 'else' | 'dependency' | 'option';

/** One node merged at a field. A `ref` entry's `refPath` ends with the entry's own node. */
export interface PlanEntry {
  readonly node: NodeId;
  readonly edge: PlanEdge;
  readonly refPath: RefPath;
}

/** A condition a plan checked against its data, an `if` or the `properties[key]` of a dependency's `oneOf` option, by
 * the key the condition memo knows it by, and whether the data satisfied it
 */
export interface CheckedCondition<S extends StrictRJSFSchema = RJSFSchema> {
  readonly key: string;
  /** The key the decision is known by: an `if` is decided for each schema holding it, whose branches it selects, and
   * a fill may fix it for one whose branches take it back alone. Its check is the condition's, under `key`
   */
  readonly site: string;
  readonly condition: S;
  /** Whether the data satisfied it, `undefined` where the field holds no value, see `noValue` */
  readonly satisfied: boolean | undefined;
  /** Whether the `if` is one of a field that holds no value while it has no data, see `holdsNoValue()`. JSON Schema applies
   * neither branch to an absent value, so with no data such a field merges neither its `then` nor its `else`
   */
  readonly noValue?: boolean;
  /** Whether the field the `if` is one of lists its own values, see `DeclaredTypes.listed` */
  readonly listed?: boolean;
  /** Whether a `then`, `else` or dependency holds the `if`, which is then checked only while the data takes that one */
  readonly inBranch?: boolean;
  /** The `then` and the `else` an `if` selects between; `undefined` for the condition a `dependencies` `oneOf`
   * option is matched on
   */
  readonly branches?: Branches;
  /** The keys of the data whose values alone decide the condition, see `conditionReads()` for an `if` and
   * `readsOnlyOwnValue()` for a dependency's `oneOf` option; none where more may
   */
  readonly reads?: readonly string[];
  /** For the condition of a dependency's `oneOf` option, the property it is the option's declaration of: data holding
   * an object meets it where the object holds no such key or a value the declaration accepts, as the option's
   * `properties` reads it, no data meets it, and any other data doesn't, since only an object takes the dependency
   */
  readonly property?: string;
  /** For the condition of a dependency's `oneOf` option, the key of the entry offering it, however the option declares
   * that key, which `property` names only where its declaration reads that key's value alone
   */
  readonly entry?: string;
  /** For the condition of a dependency's `oneOf` option, the node holding that `oneOf`, which the conditions of its
   * other options share
   */
  readonly options?: NodeId;
  /** For the condition of the one option of a dependency's `oneOf` the plan merged, the chains it merged of that option,
   * its `then`/`else` and inner entries only where the data applied them
   */
  readonly merged?: readonly Keywords<S>[];
  /** For that condition, the node of the option the plan merged */
  readonly option?: NodeId;
}

/** Whether `condition` is that of the option of a draft-07 `dependencies` entry's `oneOf` the plan merged, see
 * `CheckedCondition.merged`
 */
export function mergedEntryOption<S extends StrictRJSFSchema>(
  condition: CheckedCondition<S>,
): condition is CheckedCondition<S> & Required<Pick<CheckedCondition<S>, 'entry' | 'merged'>> {
  return condition.entry !== undefined && condition.merged !== undefined;
}

/** The `then` and the `else` of an `if`, each `undefined` where there is none */
export type Branches = readonly [NodeId | undefined, NodeId | undefined];

/** The node providing a keyword of a schema reached through `$ref`s, and the ref path at that node */
interface Provider<S extends StrictRJSFSchema = RJSFSchema> {
  readonly node: ObjectNode<S>;
  readonly refPath: RefPath;
  /** A property of the node's `properties` the plan leaves out: the one a dependency's `oneOf` option is chosen by */
  readonly drops?: string;
  /** Where the node sits among the branches and `allOf` entries of the schemas declaring it, see `Seed.scope` */
  readonly scope?: Scope;
}

/** The keywords one chain of `$ref`s supplies to a plan, each with the node providing it: the target's keywords,
 * overridden by those beside the `$ref`
 */
export type Keywords<S extends StrictRJSFSchema = RJSFSchema> = ReadonlyMap<string | symbol, Provider<S>>;

/** An `anyOf`/`oneOf` a plan met, and the option `PlanPolicy.selectOption` chose from it, if it chose one */
export interface OptionChoice {
  readonly keyword: 'anyOf' | 'oneOf';
  /** The node holding the options */
  readonly provider: NodeId;
  /** The ref path the node holding the options was entered with */
  readonly refPath: RefPath;
  readonly options: readonly NodeId[];
  /** The list of options as the node holding it declares it */
  readonly list: unknown;
  /** Whether the schema offering the options has `dependencies`, the draft-07 keyword alone, or is an entry of one of
   * the `DEPENDENT_SCHEMA_KEYWORDS` offering an `anyOf` or a `oneOf` no option of which declares its key: the cases
   * `retrieveSchema()` merges an option */
  readonly dependencies: boolean;
  /** The key of the entry offering the list where it is a `dependencies` entry's, which only data holding that key merges */
  readonly entry?: string;
  /** The `discriminator.propertyName` of the node holding the options */
  readonly discriminator?: string;
  readonly selected?: number;
  /** What the field declares of its `type` where it offers the options, which an option planned alone is part of */
  readonly declared?: DeclaredTypes;
}

/** Whether the plan merged one of `choice`'s options into the field beside `dependencies` rather than offering it, see
 * `OptionChoice.dependencies`
 */
export function mergedBesideDependencies({ dependencies, selected }: OptionChoice): boolean {
  return dependencies && selected !== undefined;
}

/** What `PlanPolicy.selectOption` is asked to choose an option from */
export interface OptionRequest<S extends StrictRJSFSchema = RJSFSchema> extends Omit<
  OptionChoice,
  'selected' | 'declared'
> {
  readonly graph: SchemaGraph<S>;
  readonly data: unknown;
  /** The data the plan's `dependencies` qualify against and its `if`s are checked against, see `PlanInput.depData` */
  readonly depData: unknown;
}

/** The policies a view of the plan sets, which are not part of the recursion rule */
export interface PlanPolicy<S extends StrictRJSFSchema = RJSFSchema> {
  /** Which `allOf`s are merged: all of them (`true`, as the form renders them); none but the conjunctions keywords
   * beside a `$ref` read as (`false`); or, for the defaults view, those of a field whose seed resolves to a schema with an `if` (`'if'`), whose
   * defaults are those of the whole schema the field renders
   */
  readonly allOf: boolean | 'if';
  /** Whether an `if` applies its `then` or `else`; unless it is `false`, it does. When it does not, the `if`, `then` and
   * `else` stay on the merged schema as they stand.
   */
  readonly conditions?: boolean;
  /** Whether a `$ref` whose target is already on the ref path it is entered with is left unfollowed, which is how a
   * field the recursion rule collapsed keeps everything but its recursive edges
   */
  readonly cutRecursion?: boolean;
  /** Chooses the option merged into the field for each `anyOf`/`oneOf` met; none is merged when this is absent or it
   * returns undefined. The chosen option's ref path restarts, as the option `MultiSchemaField` renders does, unless
   * `optionsInheritRefPath` is set.
   */
  readonly selectOption?: (request: OptionRequest<S>) => number | undefined;
  /** Whether `selectOption` chooses only from a list `OptionChoice.dependencies` flags, leaving any other unchosen, so
   * it isn't asked about another list and a plan that meets no flagged list reads no data for its options
   */
  readonly dependencyOptionsOnly?: boolean;
  /** Whether a draft-07 `dependencies` entry's `anyOf`/`oneOf` stays under that keyword when no option applies, so a
   * schema resolved for validation retains the constraint a rendering resolves away
   */
  readonly keepsUnmatchedDependencyLists?: boolean;
  /** Whether the chosen option keeps the ref path of the node offering it instead of restarting it. A restart is
   * bounded by the data only where the data reaches the option, so an option the defaults choose without data keeps the
   * path and its recursion collapses like any other.
   */
  readonly optionsInheritRefPath?: boolean;
  /** The `allOf` and `if` policies a chosen option is expanded under, where they are not the field's own: a field the
   * defaults read whole, as `retrieveSchema()` resolves it, merges its own `allOf` and `if` but not those of an option
   * it is merged with, which `allOf: 'if'` merges only where the field's own keywords hold an `if`
   */
  readonly optionPolicy?: OptionPolicy;
  /** For an option planned alone, what the field offering it declares of its `type`, see `OptionChoice.declared` */
  readonly declared?: DeclaredTypes;
}

/** The `allOf` and `if` policies of `PlanPolicy.optionPolicy` */
export interface OptionPolicy {
  readonly allOf: boolean | 'if';
  readonly conditions: boolean;
}

/** A policy with its defaults filled in */
type ResolvedPolicy<S extends StrictRJSFSchema> = Required<
  Omit<PlanPolicy<S>, 'selectOption' | 'optionPolicy' | 'declared'>
> &
  Pick<PlanPolicy<S>, 'selectOption' | 'optionPolicy' | 'declared'>;

/** A field's merge plan: its ordered entries, their set, and the merged schema with its children's seeds */
export interface MergePlan<S extends StrictRJSFSchema = RJSFSchema> {
  readonly graph: SchemaGraph<S>;
  readonly seeds: readonly Seed[];
  readonly entries: readonly PlanEntry[];
  readonly set: ReadonlySet<NodeId>;
  /** The set as a string, equal for equal sets, which the set-equality guard compares */
  readonly setKey: string;
  /** The merged schema, with `RJSF_REF_KEY` naming the `$ref` the field's own node was resolved from */
  readonly schema: S;
  /** The chains of the plan in the order a child's seeds are merged in: a branch's before the keywords it is merged
   * into and marked as a branch's, a conjunction's members after them, so the first of a child's seeds that no branch
   * holds is the one whose keywords win among those, and a branch's are merged over them
   */
  readonly chains: readonly Keywords<S>[];
  readonly choices: readonly OptionChoice[];
  /** Each condition the plan checked, in the order it checked them */
  readonly checked: readonly CheckedCondition<S>[];
  /** Whether the plan was built from the data, which it is only where it checked a condition, qualified a dependency or
   * asked for an option; a plan that was not holds for any data
   */
  readonly readsData: boolean;
  /** Each read of the data the build made, in order, with what it read, see `holdsFor()` */
  readonly reads: readonly DataRead[];
}

/** A read of the data a plan's build made, and what it read. A read is made by one of the module's `*Read()`
 * functions, so it holds only what it reads with, never the builder or the data the plan was built for: a kept plan
 * keeps no data alive
 */
interface DataRead {
  readonly read: (data: unknown, depData: unknown) => unknown;
  readonly outcome: unknown;
}

/** Returns whether a build for `data` and `depData` would read them as `plan`'s build read the data it was made for,
 * and so make the same plan: each read is made only where those before it read the same, so they are replayed in order.
 * Every read of the data a build makes goes through `PlanBuilder.read()`, which is what makes this hold
 *
 * @param plan - The plan
 * @param data - The field's data
 * @param depData - The data its conditions are checked against
 * @returns - Whether the plan holds for that data
 */
export function holdsFor<S extends StrictRJSFSchema>(plan: MergePlan<S>, data: unknown, depData: unknown): boolean {
  return plan.reads.every(({ read, outcome }) => Object.is(read(data, depData), outcome));
}

/** Reads whether `condition` holds, see `checkCondition()` */
function conditionRead<S extends StrictRJSFSchema, F extends FormContextType>(
  context: SchemaContext<S, F>,
  graph: SchemaGraph<S>,
  condition: Omit<CheckedCondition<S>, 'satisfied' | 'branches'>,
): DataRead['read'] {
  return (_, depData) => checkCondition(context, graph, condition, depData);
}

/** Reads whether the data the dependencies qualify on holds a value at `key` */
function heldRead(key: string): DataRead['read'] {
  return (_, depData) => getByPath(depData, key) !== undefined;
}

/** Reads whether the data the dependencies qualify on is valid against `target` */
function validRead<S extends StrictRJSFSchema, F extends FormContextType>(
  context: SchemaContext<S, F>,
  target: S,
  rootSchema: S,
): DataRead['read'] {
  return (_, depData) => context.validator.isValid(target, depData, rootSchema);
}

/** Reads the option `selectOption` chooses for `request` */
function optionRead<S extends StrictRJSFSchema>(
  selectOption: NonNullable<PlanPolicy<S>['selectOption']>,
  request: Omit<OptionRequest<S>, 'data' | 'depData'>,
): DataRead['read'] {
  return (data, depData) => selectOption({ ...request, data, depData });
}

/** What `buildPlan()` plans a field from */
export interface PlanInput<S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType> {
  readonly context: SchemaContext<S, F>;
  readonly graph: SchemaGraph<S>;
  readonly seeds: readonly Seed[];
  /** The field's data, which an option choice reads */
  readonly data?: unknown;
  /** The data an `if` is checked against and `dependencies` qualify against, the field's data unless given: the
   * defaults view passes the defaults accumulated so far under the data, so a default decides a condition as the same
   * value in the data does
   */
  readonly depData?: unknown;
  readonly policy?: PlanPolicy<S>;
}

const conditionMemo = new KeyedMemo<boolean>();

/** The last check of a condition against the values it reads of an object, see `conditionReads()`, with a copy of
 * those values, which a caller may mutate in place
 */
const readsMemo = new KeyedMemo<{ readonly values: unknown; readonly holds: boolean }>();

/** The most array items and object values, at any depth, that the values a condition reads may hold to be copied and
 * compared: past it, copying and comparing them costs more than the validator's check they would spare (#4051)
 *
 * @testSeam Exported for utils' own tests
 */
export const COMPARED_MEMBERS = 50;

/** Stands in a copy `comparedCopy()` doesn't make */
const UNCOPIED = Symbol('uncopied');

/** Returns a copy of `value`, or `UNCOPIED` where it holds more than `limit` members at any depth, or anything but
 * arrays, plain objects and primitives, whose copy would not stand for them
 */
function comparedCopy(value: unknown, limit: number): unknown {
  let left = limit;
  const copyOf = (held: unknown): unknown => {
    if (typeof held !== 'object' || held === null) {
      return held;
    }
    if (!Array.isArray(held) && !isPlainObject(held)) {
      return UNCOPIED;
    }
    // Sized before its members are listed, which a large array would cost on every check
    left -= Array.isArray(held) ? held.length : Object.keys(held).length;
    if (left < 0) {
      return UNCOPIED;
    }
    const members = Object.entries(held);
    const copy: object = Array.isArray(held) ? new Array<unknown>(held.length) : {};
    for (const [key, member] of members) {
      const copied = copyOf(member);
      if (copied === UNCOPIED) {
        return UNCOPIED;
      }
      setOwn(copy, key, copied);
    }
    return copy;
  };
  return copyOf(value);
}

/** Returns whether the condition under `keys` holds for `values`, the values it reads of an object: what it held for
 * the last values it was checked on where they are equal to these, or else what `check` says
 */
function readsCheck(keys: unknown[], values: unknown[], check: () => boolean): boolean {
  // Compared before any copy is made: values deep-equal to a held copy are themselves within what `comparedCopy()`
  // copies, so a hit costs no copy
  const held = readsMemo.peek(keys);
  if (held !== undefined && deepEquals(held.values, values)) {
    return held.holds;
  }
  const holds = check();
  const copy = comparedCopy(values, COMPARED_MEMBERS + values.length);
  if (copy !== UNCOPIED) {
    readsMemo.set(keys, { values: copy, holds });
  }
  return holds;
}

/** Returns what `memo` holds under `keys` for `values`, or else what `check` says, which it then holds */
function latestCheck(memo: KeyedMemo<boolean>, keys: unknown[], values: unknown[], check: () => boolean): boolean {
  const memoized = memo.peekLatest(keys, values);
  if (memoized !== undefined) {
    return memoized;
  }
  const holds = check();
  memo.setLatest(keys, values, holds);
  return holds;
}

/** Stands in the values a condition reads for a key the data doesn't hold, which `required` tells from `undefined` */
const ABSENT = Symbol('absent');

const READS_ONLY_OWN_KEYS = new Set<string>([PROPERTIES_KEY, REQUIRED_KEY, 'type']);

const conditionReadsMemo = new WeakMap<object, { readonly keys?: readonly string[] }>();

/** Returns the answer `condition` gives every value, where it gives all the same one: `{}`, or a `$ref` whose
 * chain of aliases reaches `true`, `false` or `{}`. Such an `if` decides an empty field's branch too, and needs no
 * validator to say, nor a precompiled one to have a function for the schema it reads as.
 */
function constantAnswer<S extends StrictRJSFSchema>(
  graph: SchemaGraph<S>,
  condition: ObjectNode<S>,
): boolean | undefined {
  let target: SchemaNode<S> = condition;
  // A chain of aliases that loops resolves to an `InvalidNode`, which ends the walk
  while (target.kind === 'schema' && target.pureRef && target.ref !== undefined) {
    target = graph.node(target.ref);
  }
  if (target.kind === 'boolean') {
    return target.value;
  }
  return target.kind === 'schema' && Object.keys(target.raw).length === 0 ? true : undefined;
}

/** Returns the keys of an object whose values alone decide whether it satisfies `condition`: those its `properties`
 * and `required` name, where it holds no other keyword but `type`. An edit of another key then leaves the condition
 * as it was decided (#4051). None for a condition holding Ajv's `$data`, which reads a value beside the one it checks.
 * A custom keyword that reads another key through Ajv's `parentData` isn't seen
 *
 * @param condition - The `if` as the schema declares it
 * @returns - The keys, or undefined where the condition may read more of the data
 * @testSeam Exported for utils' own tests
 */
export function conditionReads<S extends StrictRJSFSchema>(condition: S): readonly string[] | undefined {
  let reads = conditionReadsMemo.get(condition);
  if (reads === undefined) {
    const { properties, required } = condition;
    const readsOwnKeys =
      Object.keys(condition).every((keyword) => READS_ONLY_OWN_KEYS.has(keyword)) &&
      (properties === undefined || (isObject(properties) && !mayHoldDataRef(properties))) &&
      (required === undefined || Array.isArray(required));
    reads = readsOwnKeys ? { keys: [...new Set([...Object.keys(properties ?? {}), ...(required ?? [])])] } : {};
    conditionReadsMemo.set(condition, reads);
  }
  return reads.keys;
}

/** Returns the keys the `properties` and `required` of the condition `id` name, through its `$ref`s, `allOf` entries,
 * `anyOf`/`oneOf` options and `not`, which a closing branch leaves in place so the user can change the data that took
 * it. With `declaredOnly`, only those its `properties` declare, which an `unevaluatedProperties: false` beside them
 * lets through, the `required` and `not` left out
 */
function conditionNames<S extends StrictRJSFSchema>(
  graph: SchemaGraph<S>,
  id: NodeId,
  declaredOnly = false,
  seen = new Set<NodeId>(),
): string[] {
  seen.add(id);
  return scopeOf<S>(graph, id, 'unconditional').flatMap(({ id: at, raw: { properties, required } }) => [
    ...Object.keys(isObject(properties) ? properties : {}),
    ...(Array.isArray(required) && !declaredOnly ? required : []),
    ...[...graph.subschemas(at, ANY_OF_KEY), ...graph.subschemas(at, ONE_OF_KEY)]
      .map(([, sub]) => sub)
      .concat((declaredOnly ? undefined : graph.child(at, NOT_KEY)) ?? [])
      .filter((sub) => !seen.has(sub))
      .flatMap((sub) => conditionNames(graph, sub, declaredOnly, seen)),
  ]);
}

/** The condition each `then`/`else` a plan took was taken by, by graph: a property's plan reads the keys the condition
 * of a parent's branch declaring it names under it, see `PlanBuilder.parentConditionNames()`
 */
const branchConditions = new WeakMap<object, Map<NodeId, NodeId>>();

/** How the conditions checked against dependency data a fill of the defaults copied for itself are decided, by the
 * copy: each the fill fixed, under its graph and site, as fixed, and each other, under the validator too, as the
 * validator first checked it
 */
const ownedDecisions = new WeakMap<object, KeyedMemo<boolean | undefined>>();

/** A condition a fill decides as `satisfied`, whatever the data, see `CheckedCondition.satisfied` */
export interface FixedCondition<S extends StrictRJSFSchema = RJSFSchema> {
  readonly graph: SchemaGraph<S>;
  /** See `CheckedCondition.site` */
  readonly site: string;
  readonly satisfied: boolean | undefined;
}

/** Returns a shallow copy of the object or array `depData`, against which each condition is checked once, and each of
 * `fixed` is decided as fixed. Only the caller holds the copy, and it must neither mutate it nor hand it out: nothing
 * can then change it between checks, so they are memoized by its identity. Other data is returned as it is, its checks
 * memoized by value already
 *
 * @param depData - The dependency data to copy
 * @param fixed - The conditions decided whatever the data
 * @returns - The copy, or `depData` where it is no object or array
 */
export function ownedDepData<S extends StrictRJSFSchema>(
  depData: unknown,
  fixed: readonly FixedCondition<S>[],
): unknown {
  let copy: object;
  if (Array.isArray(depData)) {
    copy = Array.from<unknown>(depData);
  } else if (isObject(depData)) {
    copy = { ...depData };
  } else {
    return depData;
  }
  // A condition decided as neither branch is checked against the copy, as one not fixed is
  const decisions = new KeyedMemo<boolean | undefined>();
  for (const { graph, site, satisfied } of fixed) {
    decisions.set([graph, site], satisfied);
  }
  ownedDecisions.set(copy, decisions);
  return copy;
}

/** Returns whether `data` satisfies `checked.condition`, a condition of `graph`. A check of data that
 * is no object is memoized for the last data it was made on. One of an object is memoized for the values the condition
 * reads of it last checked, see `CheckedCondition.reads`, compared with a copy of them where they hold no more than
 * `COMPARED_MEMBERS` members, and for a copy `ownedDepData()` made, which also decides the conditions fixed for it; any
 * other is checked on every call, since a caller may mutate it in place between checks
 *
 * @param context - The `SchemaContext` whose validator checks the condition
 * @param graph - The graph the condition is a node of
 * @param checked - The condition, with the keys its check and its decision are known by, see `CheckedCondition`
 * @param depData - The data to check it against; where there is none, or a `NaN`, see `CheckedCondition.noValue`
 * @returns - Whether the condition holds, `undefined` for neither, see `CheckedCondition.satisfied`
 */
export function checkCondition<S extends StrictRJSFSchema, F extends FormContextType>(
  context: SchemaContext<S, F>,
  graph: SchemaGraph<S>,
  { key, site, condition, noValue, reads, property }: Omit<CheckedCondition<S>, 'satisfied' | 'branches'>,
  depData: unknown,
): boolean | undefined {
  // A `NaN` holds no value, as the defaults that replace it read it, so it is checked as no data
  const data = Number.isNaN(depData) ? undefined : depData;
  if (data === undefined && noValue === true) {
    return undefined;
  }
  const isObjectData = typeof data === 'object' && data !== null && !Array.isArray(data);
  if (property !== undefined && !isObjectData) {
    return data === undefined;
  }
  const keys = [context.validator, graph, key];
  if (typeof data === 'object' && data !== null) {
    const isValid = () =>
      property === undefined
        ? context.validator.isValid(condition, data, graph.rawRoot)
        : !Object.hasOwn(data, property) ||
          context.validator.isValid(condition, Reflect.get(data, property), graph.rawRoot);
    const check =
      reads && isObject(data)
        ? () =>
            readsCheck(
              keys,
              reads.map((read) => (Object.hasOwn(data, read) ? data[read] : ABSENT)),
              isValid,
            )
        : isValid;
    const owned = ownedDecisions.get(data);
    return owned ? (owned.peek([graph, site]) ?? owned.get(keys, check)) : check();
  }
  // A field with no data that isn't one holding no value is checked as the empty object an object field holds:
  // `required` constrains only objects, so the missing data itself would hold every `if` that requires a key. A `null`
  // the field holds is checked as itself, as the validator checks the data
  return latestCheck(conditionMemo, keys, [data], () =>
    context.validator.isValid(condition, data === undefined ? {} : data, graph.rawRoot),
  );
}

/** Whether `types` allow `type`: an `integer` is a `number` */
function allowsType(types: readonly unknown[], type: string): boolean {
  return types.includes(type) || (type === 'integer' && types.includes('number'));
}

/** The plans, a plan whose build read nothing of the data stored for any data: that lets a field whose data is a new
 * object each time, as an object field's is on every edit, reuse its plan
 */
// oxlint-disable-next-line typescript/no-unnecessary-type-arguments -- the widest schema type, which `RJSFSchema` equals only while it stays an alias
const plans = new KeyedMemo<MergePlan<StrictRJSFSchema>>();

/** Merges an `allOf` schema into a single flat schema, delegating to the context's `customMergeAllOf` when it has one
 * and falling back to @x0k/json-schema-merge's shallow `allOf` merge otherwise, which merges an `allOf` holding a
 * `false` to that `false`. A `customMergeAllOf` may reject subschemas it considers irreconcilable, so this never
 * throws: it warns once and returns `unmerged`, by default the schema without its `allOf`.
 *
 * The entries are expected to have their `$ref`s resolved already. The shallow merge hoists an entry's `$ref` onto the
 * merged schema rather than following it, so an unresolved entry loses the referenced schema's properties and hands a
 * `customMergeAllOf` a `$ref` the form's own merge never sees.
 */
export function mergeAllOf<S extends StrictRJSFSchema, F extends FormContextType>(
  context: SchemaContext<S, F>,
  schema: S,
  unmerged?: S,
): S | JSONSchema7Definition {
  try {
    if (!context.customMergeAllOf) {
      return shallowAllOfMerge(schema);
    }
    const merged = context.customMergeAllOf(schema);
    const holders = ([] as unknown[]).concat(schema, schema[ALL_OF_KEY]);
    for (const keyword of [ANY_OF_KEY, ONE_OF_KEY]) {
      const list: unknown = getByPath(merged, keyword);
      const lists = holders.map((holder): unknown => getByPath(holder, keyword)).filter(Array.isArray);
      if (Array.isArray(list) && lists.length > 1) {
        const written = new Set(lists.flat());
        list.filter((option) => isObject(option) && !written.has(option)).forEach((option) => customBuilt.add(option));
      }
    }
    return merged;
  } catch (error) {
    logOnce('could not merge subschemas in allOf:\n', { error });
    return unmerged ?? withoutKeys(schema, ALL_OF_KEY);
  }
}

/** The keys of the seed lists, which are never changed once made, so a list a plan hands out is keyed once */
const seedKeys = new WeakMap<readonly Seed[], string>();

export function seedsKey(seeds: readonly Seed[]): string {
  let key = seedKeys.get(seeds);
  if (key === undefined) {
    key = seeds.map(({ node, refPath, scope }) => `${node}:${refPath.join('.')}@${scope?.join('.') ?? ''}`).join(';');
    seedKeys.set(seeds, key);
  }
  return key;
}

/** A node's merged schema so far and the chains its children are seeded from */
interface Part<S extends StrictRJSFSchema> {
  schema: S;
  chains: readonly Keywords<S>[];
}

/** Copies `schema` without `keys`. The copy is spread rather than rebuilt key by key so that it keeps the symbol
 * markers a resolved schema carries, such as the `RJSF_REF_KEY` `stubbableSchema()` relies on, which
 * `Object.entries()` would drop by not enumerating them.
 */
export function withoutKeys<S extends StrictRJSFSchema>(schema: S, ...keys: (string | symbol)[]): S {
  const copy = { ...schema };
  for (const key of keys) {
    Reflect.deleteProperty(copy, key);
  }
  return copy;
}

function symbolsOf(schemas: readonly object[]): Map<symbol, unknown> {
  const symbols = new Map<symbol, unknown>();
  for (const schema of schemas) {
    for (const symbol of Object.getOwnPropertySymbols(schema)) {
      if (!symbols.has(symbol)) {
        symbols.set(symbol, Reflect.get(schema, symbol));
      }
    }
  }
  return symbols;
}

const EMPTY_SCHEMA: StrictRJSFSchema = Object.freeze({});

/** The empty schema a field renders a boolean option as, one object for every call, so that the memos keyed on a
 * schema reuse what they hold for it rather than parsing and matching a new one each time
 */
export function emptySchema<S extends StrictRJSFSchema>(): S;
export function emptySchema(): StrictRJSFSchema {
  return EMPTY_SCHEMA;
}

const NO_VALUE_SCHEMA: StrictRJSFSchema = Object.freeze({ not: Object.freeze({}) });

/** The schema a field renders the `anyOf`/`oneOf` option `option` as: a schema object as it is, `false` as the
 * `{ not: {} }` `retrieveSchema()` reads it as, and any other as `emptySchema()`, one object each for every call
 *
 * @param option - The option, as listed
 * @returns - The option's schema object
 */
export function optionSchemaOf<S extends StrictRJSFSchema>(option: unknown): S;
export function optionSchemaOf(option: unknown): StrictRJSFSchema {
  if (isSchemaObject(option)) {
    return option;
  }
  return option === false ? NO_VALUE_SCHEMA : EMPTY_SCHEMA;
}

/** Returns `chain` with `step` put before the scope of each of its providers, see `Scope`, but for those of a chosen
 * option, which stay where they are
 */
function scopedChain<S extends StrictRJSFSchema>(chain: Keywords<S>, step: string): Keywords<S> {
  return new Map(
    [...chain].map(([key, provider]) => [
      key,
      provider.scope?.[0]?.startsWith('o') ? provider : { ...provider, scope: [step, ...(provider.scope ?? [])] },
    ]),
  );
}

function scopedPart<S extends StrictRJSFSchema>(part: Part<S>, step: string): Part<S> {
  return { ...part, chains: part.chains.map((chain) => scopedChain(chain, step)) };
}

/** Sets on `merged`, the merge of `others` into `own`, the schema `own`'s `additionalProperties` gives each property
 * or pattern `merged` holds as `true` that `own` doesn't declare. Such a key is still read by `own`'s
 * `additionalProperties`, which sees only `own`'s keys, so the `true` adds nothing to it: a property's field is the
 * `additionalProperties` schema, as it is for a property the others give a schema of their own. A pattern is left out,
 * and its keys read as extra keys, unless one of `others` closes its own keys with an `additionalProperties` or
 * `unevaluatedProperties` of `false`, past which the pattern lets its keys through. Where `own`'s is `false`, no value
 * of the key passes and the name is left out all the same. A name stays `true` where a key it holds can be one of
 * `own`'s properties or patterns, which `own`'s `additionalProperties` doesn't read, whatever that is: a property a
 * pattern of `own`'s matches, rendered by that pattern, and a pattern beside `own`'s patterns,
 * which keys they share depending on the key, so each key is read by its own seeds, see `childSeeds()`. A property
 * holding a schema is merged with `own`'s `additionalProperties`, unless a pattern of `own`'s matches its name
 */
function readByOwnExtra(own: object, others: readonly unknown[], merged: object): void {
  if (!Object.hasOwn(own, ADDITIONAL_PROPERTIES_KEY)) {
    return;
  }
  const ownExtra: unknown = Reflect.get(own, ADDITIONAL_PROPERTIES_KEY);
  const closes = others.some(
    (other) =>
      isObject(other) && (other[ADDITIONAL_PROPERTIES_KEY] === false || other[UNEVALUATED_PROPERTIES_KEY] === false),
  );
  const [ownNames, ownPatterns] = [PROPERTIES_KEY, PATTERN_PROPERTIES_KEY].map((keyword) => {
    const holders: unknown = Reflect.get(own, keyword);
    return isObject(holders) ? Object.keys(holders) : [];
  });
  const matches = (pattern: string, key: string) => patternRegExp(pattern).test(key);
  for (const keyword of [PROPERTIES_KEY, PATTERN_PROPERTIES_KEY]) {
    const mergedHolders: unknown = Reflect.get(merged, keyword);
    const isProperty = keyword === PROPERTIES_KEY;
    const ownReads = (name: string) =>
      isProperty
        ? ownPatterns.some((pattern) => matches(pattern, name))
        : ownPatterns.length > 0 || ownNames.some((key) => matches(name, key));
    // What `merged` holds at `name` once `own`'s `additionalProperties` reads it, undefined where the name is left out
    const readByOwn = (name: string, value: unknown): unknown => {
      if ((isProperty ? ownNames : ownPatterns).includes(name)) {
        return value;
      }
      if (value === true) {
        // A pattern of `own`'s reading a property's name takes the key past `own`'s `additionalProperties`, however
        // that reads other keys, so the name stays to render the key by that pattern
        if (isProperty && ownReads(name)) {
          return value;
        }
        if (ownExtra === false || (!isProperty && !closes)) {
          return undefined;
        }
        return ownReads(name) ? value : ownExtra;
      }
      if (!isProperty || !isObject(value) || !isObject(ownExtra) || ownReads(name)) {
        return value;
      }
      return mergeBranchPair(ownExtra, value, true);
    };
    let changed = false;
    const kept = Object.entries(isObject(mergedHolders) ? mergedHolders : {}).flatMap(([name, value]) => {
      const read = readByOwn(name, value);
      changed ||= read !== value;
      return read === undefined ? [] : [[name, read]];
    });
    // A new object, since the merge may have handed out another schema's own where `own` holds none
    if (changed && (kept.length > 0 || Object.hasOwn(own, keyword))) {
      Reflect.set(merged, keyword, Object.fromEntries(kept));
    } else if (changed) {
      Reflect.deleteProperty(merged, keyword);
    }
  }
}

/** Reads as `readByOwnExtra()` does the properties and patterns `merged`, the `mergeBranchPair()` of `branch` over
 * `own`, holds that `own` doesn't declare, there and in each subschema both declare at the same place, at any depth: a
 * property, a pattern, a dependency's key, the extra keys or the items
 */
function readBranchKeysByOwnExtra(own: unknown, branch: unknown, merged: unknown): void {
  if (!isObject(own) || !isObject(branch) || !isObject(merged)) {
    return;
  }
  for (const keyword of [PROPERTIES_KEY, PATTERN_PROPERTIES_KEY, ...DEPENDENT_SCHEMA_KEYWORDS]) {
    const [holders, others, mergedHolders] = [own, branch, merged].map((schema) => schema[keyword]);
    if (isObject(holders) && isObject(others) && isObject(mergedHolders)) {
      for (const key of Object.keys(others).filter((name) => Object.hasOwn(holders, name))) {
        readBranchKeysByOwnExtra(holders[key], others[key], mergedHolders[key]);
      }
    }
  }
  readByOwnExtra(own, [branch], merged);
  for (const keyword of [
    ADDITIONAL_PROPERTIES_KEY,
    UNEVALUATED_PROPERTIES_KEY,
    ITEMS_KEY,
    ADDITIONAL_ITEMS_KEY,
    UNEVALUATED_ITEMS_KEY,
  ]) {
    readBranchKeysByOwnExtra(own[keyword], branch[keyword], merged[keyword]);
  }
}

/** Merges `branch` into `part` as `mergeBranchPair()` meets the two, keeping the `RJSF_REF_KEY` of `part` when it has
 * one, so the merged schema is still named after the field's own `$ref`. A property or pattern only `branch` declares
 * is read as `readBranchKeysByOwnExtra()` reads it, unless `isOption` says `branch` is a chosen `anyOf`/`oneOf` option,
 * whose fields the form renders by the option alone. `nested` says `branch` is declared in a schema of its own, such
 * as a parent's `then`, rather than on the field itself
 */
function mergeOver<S extends StrictRJSFSchema>(
  part: Part<S>,
  branch: Part<S>,
  nested = false,
  isOption = false,
): Part<S> {
  const merged = mergeBranchPair(part.schema, branch.schema, nested);
  if (!isOption) {
    readBranchKeysByOwnExtra(part.schema, branch.schema, merged);
  }
  const schema = markedAs(schemaFrom(part.schema, merged), part.schema);
  const ownRef: unknown = Reflect.get(part.schema, RJSF_REF_KEY);
  if (ownRef !== undefined) {
    Reflect.set(schema, RJSF_REF_KEY, ownRef);
  }
  return { schema, chains: [...branch.chains, ...part.chains] };
}

/** Merges the branch declared at `node` into `part` as `mergeOver()` does, with the branch's chains scoped by `kind`
 * (`b` for a `then`/`else`, a `dependencies` entry or its option the data picks, `o` for a chosen option), so that a
 * child they seed is merged the same way
 */
function mergeBranch<S extends StrictRJSFSchema>(
  part: Part<S>,
  branch: Part<S>,
  kind: 'b' | 'o',
  node: NodeId,
): Part<S> {
  return mergeOver(part, scopedPart(branch, `${kind}${node}`), false, kind === 'o');
}

/** Returns the chosen branch of a dependency less its `properties[key]`, the property it was chosen by */
function withoutProperty<S extends StrictRJSFSchema>(chosen: Part<S>, key: string): Part<S> {
  const properties = { ...chosen.schema.properties };
  Reflect.deleteProperty(properties, key);
  const schema = { ...chosen.schema };
  Reflect.set(schema, PROPERTIES_KEY, properties);
  // A chain a nested dependency chose already drops the key its own option was chosen by, which stays dropped
  const chains = chosen.chains.map((chain) => {
    const declaring = chain.get(PROPERTIES_KEY);
    return declaring === undefined || declaring.drops !== undefined
      ? chain
      : new Map(chain).set(PROPERTIES_KEY, { ...declaring, drops: key });
  });
  return { schema, chains };
}

function withoutList<S extends StrictRJSFSchema>(part: Part<S>, keyword: 'anyOf' | 'oneOf', drop: boolean): Part<S> {
  return drop ? { ...part, schema: withoutKeys(part.schema, keyword) } : part;
}

function withRequired<S extends StrictRJSFSchema>(schema: S, required: readonly string[]): S {
  const existing = schema.required;
  return { ...schema, required: Array.isArray(existing) ? [...new Set([...existing, ...required])] : [...required] };
}

/** The policies plans are built under, by validator, graph and key */
const policies = new KeyedMemo<object>();

function isPolicy<S extends StrictRJSFSchema>(value: unknown): value is PlanPolicy<S> {
  return typeof value === 'object' && value !== null && 'allOf' in value;
}

/** Returns the policy `create` makes for `key`, made once per validator and graph: a plan is memoized under its policy
 * object, so a view asking for the same policy again must be handed the same object. A policy reads nothing of the
 * context but its validator and what the key names, which is what lets views called with a new context object each
 * time share one.
 *
 * @param validator - The validator the policy's option choice validates with
 * @param graph - The graph the policy plans in, whose node ids a key may name
 * @param key - Names the policy among the validator's, and the rest of the context it reads
 * @param create - Makes the policy the first time it is asked for
 * @returns - The policy
 */
export function cachedPolicy<S extends StrictRJSFSchema = RJSFSchema>(
  validator: object,
  graph: SchemaGraph<S>,
  key: string,
  create: () => PlanPolicy<S>,
): PlanPolicy<S> {
  const keys = [validator, graph, key];
  const cached = policies.peek(keys);
  if (isPolicy<S>(cached)) {
    return cached;
  }
  const policy = create();
  policies.set(keys, policy);
  return policy;
}

/** Returns the node a subschema reads as, whether it is a field's own or a `$ref` reaches it: its `conjunction`, where
 * it has one
 *
 * @param graph - The graph the subschema is in
 * @param target - The subschema
 * @returns - The node whose keywords the subschema contributes
 */
export function asTarget<S extends StrictRJSFSchema>(graph: SchemaGraph<S>, target: ObjectNode<S>): ObjectNode<S> {
  const conjunction = target.conjunction === undefined ? undefined : graph.node(target.conjunction);
  return conjunction?.kind === 'schema' ? conjunction : target;
}

/** Returns the `conjunction` the node `from` reads as, for a `$ref` with keywords beside it other than annotations,
 * and undefined for any other node
 *
 * @param graph - The graph holding the node
 * @param from - The node
 * @returns - The conjunction, if the node has one
 */
export function conjunctionOf<S extends StrictRJSFSchema>(
  graph: SchemaGraph<S>,
  from: NodeId,
): ObjectNode<S> | undefined {
  const node = graph.node(from);
  if (node.kind !== 'schema') {
    return undefined;
  }
  const conjunction = asTarget(graph, node);
  return conjunction === node ? undefined : conjunction;
}

/** The `type`s the nodes `ids` declare, each read with its `$ref`s, `allOf` members and `anyOf`/`oneOf` options,
 * whatever order `retrieveSchema()` merges them in: the merged `type` allows only what every one of them allows, and a
 * list of options only what one of its options allows, and whether they list the field's values. An `if` beside them
 * may be checked before the merge, see `holdsNoValue()`
 */
export interface DeclaredTypes {
  /** `undefined` where none declares a `type` */
  readonly types: readonly string[] | undefined;
  /** For a field naming no `type`, the types of the values its first `const` or `enum` allows, read where it is an
   * option
   */
  readonly guessed?: readonly string[];
  /** Whether a `const`, an `enum` or a list of options each listed by its own `const` or `enum` lists the field's
   * values, set only where one does
   */
  readonly listed?: true;
}

/** The types of `prior` that `named` allows too, `named` where `prior` is `undefined`. Either of `integer` and `number`
 * narrows the other to `integer`
 */
function narrowedTypes(prior: readonly string[] | undefined, named: readonly string[]): readonly string[] {
  return prior === undefined
    ? named
    : [
        ...prior.filter((entry) => allowsType(named, entry)),
        ...named.filter((entry) => !prior.includes(entry) && allowsType(prior, entry)),
      ];
}

/** `prior` narrowed by what `next` declares, see `DeclaredTypes`: the `type`s both allow, the first guess, and whether
 * either lists the values
 */
function joinedTypes(prior: DeclaredTypes, next: DeclaredTypes): DeclaredTypes {
  return {
    types: next.types === undefined ? prior.types : narrowedTypes(prior.types, next.types),
    guessed: prior.guessed ?? next.guessed,
    // One member listing the values limits the field to them
    listed: prior.listed ?? next.listed,
  };
}

/** What each node declares with its `$ref`s, `allOf` members and options, see `nodeTypes()`, per graph and node */
const nodeTypesMemo = new KeyedMemo<DeclaredTypes>();

/** What the node `id` declares, see `DeclaredTypes`, and the depth in `entered` of the shallowest node entered already
 * that the walk met, `Infinity` for none. Such a node is being read further up, so it adds nothing here, and a result
 * read without it is memoized only where that node is this one or below it: a revisit adds nothing to an
 * intersection, so each node is read once per graph, however many paths reach it
 */
function nodeTypes<S extends StrictRJSFSchema>(
  graph: SchemaGraph<S>,
  id: NodeId,
  entered: NodeId[],
): [DeclaredTypes, number] {
  const memoized = nodeTypesMemo.peek([graph, id]);
  const depth = entered.indexOf(id);
  const node = graph.node(id);
  if (memoized !== undefined || depth !== -1 || node.kind !== 'schema') {
    return [memoized ?? NO_TYPES, depth === -1 ? Infinity : depth];
  }
  let met = Infinity;
  const read = (next: NodeId) => {
    const [declared, reached] = nodeTypes(graph, next, entered);
    met = Math.min(met, reached);
    return declared;
  };
  entered.push(id);
  const target = asTarget(graph, node);
  const { type, const: constant, enum: values } = target.raw;
  const held = constant === undefined ? values : [constant];
  let own: DeclaredTypes = {
    ...(typeof type === 'string' || Array.isArray(type)
      ? { types: Array.isArray(type) ? type : [type] }
      : { types: undefined, guessed: Array.isArray(held) ? held.map(guessType) : undefined }),
    ...(Array.isArray(held) && { listed: true }),
  };
  for (const keyword of [ANY_OF_KEY, ONE_OF_KEY] as const) {
    // A list of options allows only what one of its options allows, and anything where one names no type. It lists
    // the field's values where each of its options lists its own
    const readOptions = graph.subschemas(target.id, keyword).map(([, option]) => read(option));
    const offered = readOptions.map(({ types, guessed }) => types ?? guessed);
    if (offered.length > 0 && offered.every((types) => types !== undefined)) {
      own = joinedTypes(own, { types: [...new Set(offered.flat())] });
    }
    if (readOptions.length > 0 && readOptions.every(({ listed }) => listed)) {
      own = { ...own, listed: true };
    }
  }
  for (const next of [target.ref, ...graph.subschemas(target.id, ALL_OF_KEY).map(([, member]) => member)]) {
    if (next !== undefined) {
      own = joinedTypes(own, read(next));
    }
  }
  entered.pop();
  if (met >= entered.length) {
    nodeTypesMemo.set([graph, id], own);
  }
  return [own, met];
}

/** What `declared` and the nodes `ids` declare together, see `DeclaredTypes` */
function declaredTypes<S extends StrictRJSFSchema>(
  graph: SchemaGraph<S>,
  ids: readonly NodeId[],
  declared: DeclaredTypes,
): DeclaredTypes {
  return ids.reduce((soFar, id) => joinedTypes(soFar, nodeTypes(graph, id, [])[0]), declared);
}

/** Whether a field of the `type`s `declared` holds no value while it has no data, so its `if`s pick neither branch
 * rather than being checked against `{}`, see `CheckedCondition.noValue`. That is a field whose `type`, or the types its
 * options allow between them, allow neither an object nor an array, or whose values are listed, see
 * `DeclaredTypes.listed`, which `{}` does not stand in for. Any other field is checked against `{}`, its defaults
 * filled in: one naming no `type` may get an object's or an array's shape from its branches, so a value it is given
 * must not swap the branch
 */
function holdsNoValue({ types, listed }: DeclaredTypes): boolean {
  return listed === true || types?.some((type) => type === 'object' || type === 'array') === false;
}

/** Returns the keywords of `schema` that pin a value: its `const`, `enum` and lists of constants, see
 * `OPTION_PROPERTY_STEP`
 *
 * @param schema - The schema to read
 * @returns - The keywords pinning a value, with their values
 */
export function pinsOf(schema: object): Record<string, unknown> {
  return Object.fromEntries(
    [CONST_KEY, ENUM_KEY, ANY_OF_KEY, ONE_OF_KEY]
      .filter((keyword) =>
        keyword === CONST_KEY || keyword === ENUM_KEY
          ? Object.hasOwn(schema, keyword)
          : isConstantOptionList(Reflect.get(schema, keyword)),
      )
      .map((keyword) => [keyword, Reflect.get(schema, keyword)]),
  );
}

/** Returns the values `pins`, as `pinsOf()` returns them, allow together, or undefined where there are none */
export function pinnedValues(pins: Record<string, unknown>): unknown[] | undefined {
  const allowed = Object.entries(pins).map(([keyword, pin]): unknown[] => {
    if (keyword === CONST_KEY) {
      return [pin];
    }
    if (isConstantOptionList(pin)) {
      return pin.map((option) => toConstant(option));
    }
    return Array.isArray(pin) ? pin : [];
  });
  return allowed.length === 0
    ? undefined
    : allowed.reduce((kept, values) => kept.filter((value) => values.some((other) => deepEquals(value, other))));
}

/** Whether two options' pins of a property, as `pinsOf()` returns them, allow the same values, whatever titles a list
 * of constants gives them or the order they're listed in, so the field renders the same select for either option
 */
export function samePins(pins: Record<string, unknown>, other: Record<string, unknown>): boolean {
  const [values, otherValues] = [pinnedValues(pins), pinnedValues(other)];
  if (!values || !otherValues) {
    return values === otherValues;
  }
  const within = (some: unknown[], all: unknown[]) =>
    some.every((value) => all.some((held) => deepEquals(value, held)));
  return within(values, otherValues) && within(otherValues, values);
}

/** Returns `part` without the pins an option shown beside an object declares for a property, see
 * `OPTION_PROPERTY_STEP`, keeping the type its values imply where no declaration of the field names one (`typed`), so
 * an object declaring the property with no type of its own still renders an input for it
 */
function unpinned<S extends StrictRJSFSchema>(part: Part<S>, typed: boolean): Part<S> {
  const pins = pinsOf(part.schema);
  const schema = withoutKeys(part.schema, ...Object.keys(pins));
  // Guessed from the values, since `getSchemaType()` reads any `enum` as a string's, leaving `null` out as
  // `getAdditionalPropertyType()` does, so a nullable pin still renders an input for its other values
  const listed = [ANY_OF_KEY, ONE_OF_KEY].flatMap((keyword) => {
    const list: unknown = pins[keyword];
    return isConstantOptionList<S>(list) ? list.map((option) => toConstant<S>(option)) : [];
  });
  const enumValues: unknown[] = Array.isArray(pins[ENUM_KEY]) ? pins[ENUM_KEY] : [];
  const values = Object.hasOwn(pins, CONST_KEY) ? [pins[CONST_KEY]] : [...enumValues, ...listed];
  const types = new Set(values.filter((value) => value !== null).map(guessType));
  return typed || types.size !== 1 ? { ...part, schema } : { ...part, schema: { ...schema, type: [...types][0] } };
}

/** Returns `seed`, or where its node is the `allOf` of a branch's subschema and the field's that `mergeBranchPair()`
 * built, see `isRefPair()`, the seeds of the two: the branch's scoped as a branch merged over the field's, as the seeds
 * of a field reached through the schemas declaring both are, so the pair is met the same way however it is reached
 */
function pairedSeeds<S extends StrictRJSFSchema>(graph: SchemaGraph<S>, seed: Seed): Seed[] {
  const node = graph.node(seed.node);
  const [branch, own] = node.kind === 'schema' && isRefPair(node.raw) ? graph.subschemas(seed.node, ALL_OF_KEY) : [];
  return own === undefined
    ? [seed]
    : [
        { ...seed, node: own[1] },
        { ...seed, node: branch[1], scope: [...(seed.scope ?? []), `b${seed.node}`] },
      ];
}

/** No `type` declared, which the `type`s of a field's seeds are read from, see `DeclaredTypes` */
const NO_TYPES: DeclaredTypes = { types: undefined };

/** The nodes of the seeds of a field but the options it shows, see `Scope`. An option is read as `expandOption()` reads
 * one: its `type` counts only for the `if`s it brings, since the field's own are checked whichever option it shows,
 * against the types its options allow between them, see `DeclaredTypes`
 */
function ownNodes(seeds: readonly Seed[]): NodeId[] {
  return seeds.filter(({ node, scope }) => !scope?.includes(`o${node}`)).map(({ node }) => node);
}

/** Returns the schema holding each of `keywords` as the node providing it holds it */
function keywordSchema<S extends StrictRJSFSchema>(template: S, keywords: Keywords<S>): S {
  return schemaFrom(
    template,
    Object.fromEntries([...keywords].map(([key, provider]) => [key, Reflect.get(provider.node.raw, key)])),
  );
}

/** Returns the keywords of `node` with the node providing each: the target's, overridden by the keywords beside its
 * `$ref`, along the whole chain of references, each target read as `asTarget()` reads it. `enter` is asked before each
 * target is followed, with the ref path extended by it; one it declines adds nothing.
 */
function flattenRef<S extends StrictRJSFSchema>(
  graph: SchemaGraph<S>,
  node: ObjectNode<S>,
  refPath: RefPath,
  enter: (target: NodeId, refPath: RefPath) => boolean,
): Map<string | symbol, Provider<S>> {
  const keywords = new Map<string | symbol, Provider<S>>();
  const target = node.ref === undefined ? undefined : graph.node(node.ref);
  if (target?.kind === 'invalid') {
    throw new Error(target.message, { cause: target.reason });
  }
  if (target !== undefined) {
    const path = [...refPath, target.id];
    if (enter(target.id, path) && target.kind === 'schema') {
      for (const [key, provider] of flattenRef(graph, asTarget(graph, target), path, enter)) {
        keywords.set(key, provider);
      }
    }
  }
  for (const [key, provider] of ownProviders(node, refPath)) {
    keywords.set(key, provider);
  }
  return keywords;
}

/** Whether the chain of references from `node` ends at a `false`, which allows no value whatever the keywords along
 * the chain declare. `flattenRef()` reads a boolean target as declaring no keyword, which is what a `true` means
 */
function refReachesFalse<S extends StrictRJSFSchema>(graph: SchemaGraph<S>, node: ObjectNode<S>): boolean {
  const seen = new Set<NodeId>();
  let current = node;
  while (current.ref !== undefined && !seen.has(current.ref)) {
    seen.add(current.ref);
    const target = graph.node(current.ref);
    if (target.kind !== 'schema') {
      return target.kind === 'boolean' && !target.value;
    }
    current = asTarget(graph, target);
  }
  return false;
}

/** Returns the keywords `node` declares itself, its `$ref` aside, each provided by the node under `refPath` */
function ownProviders<S extends StrictRJSFSchema>(
  node: ObjectNode<S>,
  refPath: RefPath,
): Map<string | symbol, Provider<S>> {
  const providers = new Map<string | symbol, Provider<S>>();
  for (const key of Reflect.ownKeys(node.raw)) {
    if (key !== REF_KEY && key !== WRITTEN_REF_KEY) {
      providers.set(key, { node, refPath });
    }
  }
  return providers;
}

/** Whether the schema the node `id` reads as declares `keyword` itself, along its chain of references, the members
 * of a `conjunction` counting as its own keywords, since they are the keywords written beside the `$ref`
 */
export function declaresKeyword<S extends StrictRJSFSchema>(
  graph: SchemaGraph<S>,
  id: NodeId,
  keyword: string,
): boolean {
  const node = graph.node(id);
  if (node.kind !== 'schema') {
    return false;
  }
  const conjunction = asTarget(graph, node);
  if (conjunction !== node) {
    return graph.subschemas(conjunction.id, ALL_OF_KEY).some(([, member]) => declaresKeyword(graph, member, keyword));
  }
  return Object.hasOwn(node.raw, keyword) || (node.ref !== undefined && declaresKeyword(graph, node.ref, keyword));
}

/** The definitions `refDefinition()` read, by graph, `customMergeAllOf` and node */
const definitions = new KeyedMemo<object>();

/** Returns the definition the `$ref` of the node `from` names, as the form reads it: the target with its own `$ref`s
 * followed, each one's annotations beside it over the target's, and any other keywords beside it merged with the
 * target as the `allOf` of both, by the `customMergeAllOf` a field's plan merges them with. A boolean definition reads
 * as the empty schema, and so does a node holding no `$ref`. The definition is made once per node and merge, and
 * shared, so a caller copies it rather than changing it.
 *
 * @param graph - The graph holding the node
 * @param from - The node holding the reference
 * @param [customMergeAllOf] - The merge of the context the form renders with, if it has one
 * @returns - The definition
 * @throws - An error for a reference that resolves to nothing or a chain of references that loops
 */
export function refDefinition<S extends StrictRJSFSchema = RJSFSchema>(
  graph: SchemaGraph<S>,
  from: NodeId,
  customMergeAllOf?: CustomMergeAllOf<S>,
): S {
  const node = graph.node(from);
  return node.kind === 'schema' && node.ref !== undefined
    ? definitionOf(graph, node.ref, customMergeAllOf)
    : schemaFrom(graph.rawRoot, {});
}

/** The options a `customMergeAllOf` returned under a keyword two or more of the lists it merged hold, other than one
 * of those lists' own options, which keep no record of what they were built from. The set is module-wide, so a
 * written option handed back unchanged is never marked, or it would read as built in every form
 */
const customBuilt = new WeakSet<object>();

/** Returns whether a merge of lists built the option `option`: one the form's merge rebuilt from two or more options,
 * see `sourcesOfOption()`, or one a `customMergeAllOf` returned for two or more lists under its keyword. A closed copy
 * of one written option, see `closeOver()`, stands for that option
 *
 * @param option - The option
 * @returns - Whether a merge of lists built it
 */
export function isMergeBuilt(option: object): boolean {
  return (sourcesOfOption(option)?.length ?? 0) > 1 || customBuilt.has(option);
}

/** The options of the lists several schemas hold under `keyword`, or where `isEmpty`, no option of one pairs with one of
 * another, since no data meets both, the first list's
 */
interface RebuiltList {
  readonly keyword: string;
  readonly options: readonly JSONSchema7Definition[];
  readonly isEmpty: boolean;
}

/** Returns the lists `schemas` hold under a keyword two or more of them hold one under, by keyword, each rebuilt as the
 * shallow merge rebuilds them, so that each option it builds keeps the options it was built from, see
 * `sourcesOfOption()`. A keyword under which the merge rejects every pair of options is left to it
 *
 * @param schemas - The schemas a plan conjoins, in the order they are merged
 * @param graph - The graph of the root, which resolves a `$ref` beside the lists
 * @param [enclosing] - The schemas an enclosing `allOf` conjoins beside them, which can close a property of a pair too
 * @param [closing] - Those of `enclosing` whose `unevaluatedProperties` can close a pair's own keys, see
 *        `mergeOptionLists()`; `schemas` after the first can too
 * @returns - The rebuilt list, for each such keyword
 */
function rebuiltLists<S extends StrictRJSFSchema>(
  schemas: readonly object[],
  graph: SchemaGraph<S>,
  enclosing: readonly object[] = [],
  closing: readonly object[] = [],
): RebuiltList[] {
  return [ANY_OF_KEY, ONE_OF_KEY].flatMap((keyword): RebuiltList[] => {
    const lists = schemas.flatMap((schema): JSONSchema7Definition[][] => {
      const list: unknown = Reflect.get(schema, keyword);
      return Array.isArray(list) ? [list] : [];
    });
    const [first, ...rest] = lists;
    if (first === undefined || rest.length === 0) {
      return [];
    }
    const [beside, resolve] = besideLists(graph, keyword, schemas, enclosing);
    const conflicts = (left: JSONSchema7Definition, right: JSONSchema7Definition) =>
      meetsNothing(left, right, resolve, beside);
    const options = mergeOptionLists(
      first,
      rest,
      beside,
      (left, right, ...args) => (conflicts(left, right) ? undefined : conjoinedPair(left, right, ...args)),
      true,
      resolve,
      [...schemas.slice(1), ...closing] as JSONSchema7[],
      keyword === ONE_OF_KEY,
    );
    if (options !== undefined) {
      return [{ keyword, options: options.map(({ option }) => option), isEmpty: false }];
    }
    // The merge also rejects a pair over a property data can leave out, so the written options say if no data meets one
    // of each list
    const meets = (picks: readonly JSONSchema7Definition[]): boolean =>
      picks.length === lists.length ||
      lists[picks.length].some((option) => !picks.some((pick) => conflicts(pick, option)) && meets([...picks, option]));
    return meets([]) ? [] : [{ keyword, options: first, isEmpty: true }];
  });
}

/** Returns whether no data meets both `left` and `right` whose constraints conflict, see `pairConflicts()`. A pair of
 * an option that is `false` isn't one: an `allOf` keeps it as the `false` it merges to
 */
function meetsNothing(
  left: JSONSchema7Definition,
  right: JSONSchema7Definition,
  resolve: ResolveRef | undefined,
  beside: readonly JSONSchema7[],
): boolean {
  return (
    [left, right].every((option) => alongRefs(option, resolve) !== false) && pairConflicts(left, right, resolve, beside)
  );
}

/** Returns the option two `allOf` members' `left` and `right` merge to, or undefined for a pair the merge rejects or, as
 * in the lists both hold, whose constraints no data meets
 */
function conjoinedPair(
  left: JSONSchema7Definition,
  right: JSONSchema7Definition,
  outside: readonly JSONSchema7[],
  unchecked: readonly JSONSchema7[],
  resolve?: ResolveRef,
): JSONSchema7Definition | undefined {
  return meetsNothing(left, right, resolve, [])
    ? undefined
    : mergedPair(left, right, outside, unchecked, resolve, conjoinedPair);
}

/** Returns the schemas beside the `keyword` lists of `schemas` that can close a property of a pair of their options:
 * `schemas` without their lists, then `enclosing` without theirs or those of their `allOf`, `then` and `else` subschemas,
 * since the enclosing merge pairs those options with these and reads each closer only where it pairs. With them, a
 * resolver of a `$ref` among them, see `mergeOptionLists()`
 *
 * @param graph - The graph of the root
 * @param keyword - The keyword holding the lists
 * @param schemas - The schemas holding the lists
 * @param enclosing - The schemas an enclosing `allOf` conjoins beside them
 * @returns - The schemas beside the lists, and the resolver
 */
function besideLists<S extends StrictRJSFSchema>(
  graph: SchemaGraph<S>,
  keyword: string,
  schemas: readonly object[],
  enclosing: readonly object[],
): [JSONSchema7[], ResolveRef] {
  const originals = new Map<object, object>();
  const withoutLists = (schema: object): object => {
    const allOf: unknown = Reflect.get(schema, ALL_OF_KEY);
    const branches = [THEN_KEY, ELSE_KEY].filter((key) => isObject(Reflect.get(schema, key)));
    if (!Object.hasOwn(schema, keyword) && !Array.isArray(allOf) && branches.length === 0) {
      return schema;
    }
    const copy = withoutKeys(schema as RJSFSchema, keyword);
    if (Array.isArray(allOf)) {
      Reflect.set(
        copy,
        ALL_OF_KEY,
        allOf.map((entry: unknown) => (isObject(entry) ? withoutLists(entry) : entry)),
      );
    }
    for (const key of branches) {
      Reflect.set(copy, key, withoutLists(Reflect.get(schema, key) as object));
    }
    originals.set(copy, schema);
    return copy;
  };
  // An option a merge built is a copy the graph never parsed, so its `$ref` is read where one it was built from sits
  const nodeOf = (schema: object): NodeId | undefined =>
    graph.byObject(originals.get(schema) ?? schema) ??
    sourcesOfOption(schema)
      ?.filter((source) => isObject(source) && source[REF_KEY] === Reflect.get(schema, REF_KEY))
      .map((source) => nodeOf(source as object))
      .find((id) => id !== undefined);
  const resolve = (schema: object) => {
    const id = nodeOf(schema);
    // A subschema of an option a merge built, such as a property two options declare, is a copy that records no source,
    // so its `$ref` is read against the root, as retrieval reads it
    const { graph: holder, node } =
      id === undefined ? graph.adopt({ [REF_KEY]: Reflect.get(schema, REF_KEY) } as S) : { graph, node: id };
    const { ref } = holder.node(node) as ObjectNode<S>;
    /* v8 ignore next -- a `$ref` the graph parsed records what it resolves to, an invalid node for nothing */
    const definition = ref === undefined ? undefined : holder.node(ref);
    if (definition?.kind === 'boolean') {
      return definition.value;
    }
    return definition?.kind === 'schema' ? (definition.raw as JSONSchema7) : undefined;
  };
  const beside = [
    ...schemas.map((schema) => withoutKeys(schema as RJSFSchema, keyword)),
    ...enclosing.map(withoutLists),
  ] as JSONSchema7[];
  return [beside, resolve];
}

/** Returns the option a field's `left` and a branch's `right` merge to: the data meets both, so the pair keeps both's
 * constraints, merged as an `allOf` pair is with the field's keys first, and the branch's annotations, so a `then`
 * still relabels the field's options. A pair no data can meet, which the merge rejects or whose `const`s differ, is
 * undefined, as is one holding `false`
 */
function branchPair(
  left: JSONSchema7Definition,
  right: JSONSchema7Definition,
  outside: readonly JSONSchema7[],
  unchecked: readonly JSONSchema7[],
  resolve?: ResolveRef,
): JSONSchema7Definition | undefined {
  if ([left, right].some((option) => alongRefs(option, resolve) === false) || pairConflicts(left, right, resolve)) {
    return undefined;
  }
  return mergedPair(left, right, outside, unchecked, resolve, branchPair, true);
}

/** Returns whether `left` and `right`, or two properties they both declare, name different `const`s, which the merge
 * would keep the first of, a `const` the other's `enum` leaves out, which it keeps beside it, `enum`s sharing no value or
 * `type`s no value meets both of, each read along its `$ref`s. Given the schemas `beside` the two, only a conflict no data escapes counts: two
 * properties conflict where an object has to hold them. `seen` holds the pairs compared so far, which recursive
 * definitions meet again: one that conflicts ends the whole comparison, so a pair met again adds nothing
 */
function pairConflicts(
  left: JSONSchema7Definition,
  right: JSONSchema7Definition,
  resolve?: ResolveRef,
  beside?: readonly JSONSchema7[],
  seen: (readonly [unknown, unknown])[] = [],
): boolean {
  if (seen.some(([one, other]) => one === left && other === right)) {
    return false;
  }
  seen.push([left, right]);
  const [parts, others] = [left, right].map((option) => alongRefs(option, resolve) || []);
  // Data leaving a property out, or that is no object, meets both declarations of it
  const demands = (key: string) =>
    beside === undefined ||
    ([...beside, ...parts, ...others].some(({ type }) => type === 'object') &&
      [...beside, ...parts, ...others].some(({ required }) => Array.isArray(required) && required.includes(key)));
  return parts.some(({ properties = {}, ...part }) =>
    others.some(
      (other) =>
        (part.const !== undefined && other.const !== undefined && !deepEquals(part.const, other.const)) ||
        outsideEnum(part.const, other.enum) ||
        outsideEnum(other.const, part.enum) ||
        // An `enum` an ajv `$data` reference gives is no list
        (part.enum !== undefined &&
          Array.isArray(other.enum) &&
          other.enum.every((value) => outsideEnum(value, part.enum))) ||
        (part.type !== undefined &&
          other.type !== undefined &&
          narrowedTypes([part.type].flat(), [other.type].flat()).length === 0) ||
        Object.entries(other.properties ?? {}).some(
          ([key, property]) =>
            Object.hasOwn(properties, key) &&
            demands(key) &&
            pairConflicts(properties[key], property, resolve, beside && [], seen),
        ),
    ),
  );
}

/** Returns whether `values` is an `enum` leaving out `value`, a `const` */
function outsideEnum(value: unknown, values: unknown): boolean {
  return value !== undefined && Array.isArray(values) && !values.some((one) => deepEquals(one, value));
}

/** Returns the `allOf` entries `schemas` hold themselves, which merging the schemas as the `allOf` of them leaves as they
 * stand: the shallow merge would flatten them into its result and hoist the `$ref` of an entry onto it, merging an
 * `allOf` that is not the one being merged and leaving a reference no reader of the result follows again
 */
function ownAllOf(schemas: readonly object[]): unknown[] {
  return schemas.flatMap((schema): unknown[] => {
    const entries: unknown = Reflect.get(schema, ALL_OF_KEY);
    return Array.isArray(entries) ? entries : [];
  });
}

/** Returns the `allOf` of `schema` merged into it as a field's plan merges one: by the `customMergeAllOf` given, or
 * else by the shallow merge
 *
 * @param schema - The schema holding the `allOf` to merge
 * @param [customMergeAllOf] - The merge of the context the form renders with, if it has one
 * @returns - The merged schema
 */
function mergedAllOf<S extends StrictRJSFSchema>(schema: S, customMergeAllOf?: CustomMergeAllOf<S>): S {
  return customMergeAllOf ? customMergeAllOf(schema) : schemaFrom(schema, shallowAllOfMerge(schema));
}

/** Returns the keywords `beside` a `$ref` merged with the `definition` it names as their `allOf` entry, as the form
 * merges them, by the same `customMergeAllOf`. Two that cannot be merged, such as a `type` beside the `$ref` that the
 * definition's `type` shares no value with, stay the `allOf` of both, which a validator reads the same way, rather than
 * failing every reader.
 *
 * @param template - A schema of the type to return, whose keywords are not copied
 * @param beside - The keywords beside the `$ref`
 * @param definition - The definition the `$ref` names
 * @param [customMergeAllOf] - The merge of the context the form renders with, if it has one
 * @returns - The merged schema, or the `allOf` of both where they cannot be merged
 */
export function conjoinDefinition<S extends StrictRJSFSchema>(
  template: S,
  beside: S,
  definition: S,
  customMergeAllOf?: CustomMergeAllOf<S>,
): S {
  const nested = ownAllOf([beside, definition]);
  try {
    const merged = schemaFrom(
      template,
      mergedAllOf(
        // A `$ref` applies its definition in place, so an `unevaluatedProperties` beside it sees the definition's keys
        schemaFrom(template, {
          ...withoutKeys(beside, ALL_OF_KEY),
          [ALL_OF_KEY]: [withoutInPlaceKeys(definition, ALL_OF_KEY)],
        }),
        customMergeAllOf,
      ),
    );
    return nested.length === 0 ? merged : schemaFrom(template, { ...merged, [ALL_OF_KEY]: nested });
  } catch (error) {
    logOnce('could not merge subschemas in allOf:\n', { error });
    return schemaFrom(template, { [ALL_OF_KEY]: [beside, definition] });
  }
}

/** Returns the schema the node `id` reads as, its own `$ref` followed as `refDefinition()` follows one */
function definitionOf<S extends StrictRJSFSchema>(
  graph: SchemaGraph<S>,
  id: NodeId,
  customMergeAllOf?: CustomMergeAllOf<S>,
): S {
  const keys = [graph, customMergeAllOf, id];
  const known = definitions.peek(keys);
  if (isSchemaObject<S>(known)) {
    return known;
  }
  const node = graph.node(id);
  if (node.kind === 'invalid') {
    throw new Error(node.message, { cause: node.reason });
  }
  if (node.kind === 'boolean' || node.ref === undefined) {
    return node.kind === 'boolean' ? booleanSchema(node, graph.rawRoot) : node.raw;
  }
  const target = definitionOf(graph, node.ref, customMergeAllOf);
  const beside = withoutKeys(node.raw, REF_KEY);
  const definition =
    node.conjunction === undefined
      ? schemaFrom(node.raw, { ...target, ...beside })
      : conjoinDefinition(node.raw, beside, target, customMergeAllOf);
  definitions.set(keys, definition);
  return definition;
}

/** Builds one field's plan. Entries are added in this order: the `$ref` override, the chosen option, the
 * `dependencies`, the `then` or `else`, and the `allOf` entries. The order decides which entry's keyword wins where two
 * declare it, and the order the merged `properties` render in. A node already in the plan is not added again and adds
 * nothing to the schema, so `X AND X` is `X`.
 */
class PlanBuilder<S extends StrictRJSFSchema, F extends FormContextType> {
  private readonly entries: PlanEntry[] = [];
  private readonly seen = new Set<NodeId>();
  private readonly choices: OptionChoice[] = [];
  private readonly checked: CheckedCondition<S>[] = [];
  private readonly context: SchemaContext<S, F>;
  private readonly graph: SchemaGraph<S>;
  /** Reads the data, see `read()`. The builder holds no data of its own, so its every read is recorded */
  private readonly readData: (read: DataRead['read']) => unknown;
  private readonly policy: ResolvedPolicy<S>;
  private mergeAllOf: boolean;
  private conditions: boolean;
  /** Whether the keywords of a seed hold an `if`, which `allOf: 'if'` merges the `allOf`s for */
  private seedHasCondition = false;
  private readsData = false;
  private readonly reads: DataRead[] = [];
  /** What the seeds, and the options being expanded, declare of the field's `type`, see `DeclaredTypes` */
  private declared: DeclaredTypes = NO_TYPES;
  /** Whether the field holds no value while it has no data, see `holdsNoValue()`, with the selected option being
   * expanded read as part of it: an option's `type` counts only for the `if`s the option brings, since the field's own
   * are checked whichever option it shows
   */
  private noValue = false;
  /** How many `then`, `else` and `dependencies` branches are being expanded: a branch has its `allOf` merged whatever
   * the policy, as `retrieveSchema()` retrieves a branch whole before merging it
   */
  private branchDepth = 0;
  /** The raw schemas each enclosing `allOf` conjoins beside the member being expanded, such as the `$ref` a conjunction
   * applies beside the keywords holding a list, which the member's merges of lists read as closing a property too
   */
  private enclosing: readonly object[] = [];
  /** The schemas among `enclosing` whose `unevaluatedProperties` sees none of the member's keys: each enclosing
   * `allOf`'s other members, but the keywords beside a conjunction's `$ref`, which see its definition's, see
   * `mergeOptionLists()`
   */
  private closing: readonly object[] = [];
  /** The `dependentRequired` and `dependentSchemas` entries the plan leaves unread, see `applyDependencies()`, by
   * keyword and key, and the `anyOf` and `oneOf` of the `dependentSchemas` entries it applies, see `keepList()`. They
   * are held apart from the parts being merged, which would let one schema's keyword replace another's: whichever
   * seed, option, branch or `allOf` entry declares one, it speaks of the one field. A key several of them gave an entry
   * for keeps what each demands, as a validator applies each: the keys of every list, and the `allOf` of the schemas
   */
  private readonly unread = new Map<string, Map<string, unknown>>();
  /** Whether the entry being expanded is one of `dependentSchemas`, whose lists a validator still has to be handed */
  private keepsLists = false;
  /** The schemas applied to the field beside its own whose `unevaluatedProperties` sees only their own subschemas: the
   * members of each `allOf` merged, each branch and dependency merged and each seed a parent's `allOf` entry or branch
   * declares, but none a chosen option brings, see `closeOver()`
   */
  private readonly closers: object[] = [];
  /** The keys the condition of the taken branch or dependency applying each closer names, see `keepsOpen()` */
  private readonly conditionKeys = new Map<object, readonly string[]>();
  /** For the closer at each position of `closers` a dependency's option list chose, the keys the list's other options
   * declare, which only that application of it keeps, since only that list's data can switch to them, see `keepsOpen()`
   */
  private readonly switching: (readonly string[] | undefined)[] = [];

  constructor(
    context: SchemaContext<S, F>,
    graph: SchemaGraph<S>,
    readData: (read: DataRead['read']) => unknown,
    policy: ResolvedPolicy<S>,
  ) {
    this.context = context;
    this.graph = graph;
    this.readData = readData;
    this.policy = policy;
    this.mergeAllOf = policy.allOf === true;
    this.conditions = policy.conditions;
  }

  build(given: readonly Seed[]): MergePlan<S> {
    const seeds = given.flatMap((seed) => pairedSeeds(this.graph, seed));
    // Decided before any seed is expanded, since it decides how each of them merges its `allOf`
    if (
      (this.policy.allOf === 'if' || this.policy.optionPolicy?.allOf === 'if') &&
      seeds.some((seed) => declaresKeyword(this.graph, seed.node, IF_KEY))
    ) {
      this.seedHasCondition = true;
      this.mergeAllOf ||= this.policy.allOf === 'if';
    }
    // Decided before any seed is expanded, so the `if` of one seed sees the `type` another declares
    const own = ownNodes(seeds);
    const declared = declaredTypes(this.graph, own, this.policy.declared ?? NO_TYPES);
    const expanded = seeds.flatMap((seed) => {
      this.declared = own.includes(seed.node) ? declared : declaredTypes(this.graph, [seed.node], declared);
      this.noValue = holdsNoValue(this.declared);
      const scope = seed.scope ?? [];
      const closers = this.closers.length;
      const part = this.expand(seed.node, seed.refPath, 'seed');
      // Conjoined last, a pattern or `additionalProperties` closes as it would where it was declared
      const declaredIn = READ_BY_STEPS.includes(scope[0]) ? scope.slice(1) : scope;
      if (scope.some((step) => step.startsWith('o'))) {
        this.dropClosers(closers);
      } else if (part !== undefined && declaredIn.length > 0) {
        const written = this.writtenAt(seed.node);
        if (declaredIn.some((step) => step.startsWith('b'))) {
          // The closers the seed's own expansion pushed, as its `allOf` members, apply only where the branch does too
          this.pushClosers(written, this.parentConditionNames(seed.node, declaredIn), closers);
        } else {
          this.pushClosers(written);
        }
      }
      if (part === undefined) {
        return [];
      }
      const scoped = scope.reduceRight((scopedSoFar, step) => scopedPart(scopedSoFar, step), part);
      return [{ scope, part: scoped, node: seed.node }];
    });
    const merged = this.mergeSeeds(expanded, 0);
    if (!this.context.customMergeAllOf) {
      // A list the plan chose an option of stays as the merge left it, since the fold tells the lists it chose from by
      // the list
      const keywords = [ANY_OF_KEY, ONE_OF_KEY].filter(
        (keyword) =>
          !this.choices.some(
            ({ list, selected }) => selected !== undefined && list === Reflect.get(merged.schema, keyword),
          ),
      );
      closeOver(merged.schema, this.closers, keywords, this.keepsOpen(), [...this.keptKeys()]);
    }
    const schema = this.unread.size > 0 ? markedAs({ ...merged.schema }, merged.schema) : merged.schema;
    this.unread.forEach((kept, keyword) => Reflect.set(schema, keyword, Object.fromEntries(kept)));
    return {
      graph: this.graph,
      seeds,
      entries: this.entries,
      set: this.seen,
      setKey: [...this.seen].sort((a, b) => a - b).join(','),
      schema,
      chains: merged.chains,
      choices: this.choices,
      checked: this.checked,
      readsData: this.readsData,
      reads: this.reads,
    };
  }

  /** Merges the expanded seeds at `depth` of their scopes, see `mergeLevel()`. Where patterns or an
   * `additionalProperties` read a declared property, their schemas are conjoined with the declarations, a branch's
   * merged over them as the branch is, while the annotations come tier by tier: the declarations of the key by name,
   * merged on their own, decide them over the patterns, and the patterns over the `additionalProperties`. `readOnly`
   * and `writeOnly` stay the whole merge's, set where any schema applying to the key sets them, unless a branch
   * declaring it unsets them, as a branch overrides
   */
  private mergeSeeds(expanded: readonly Expanded<S>[], depth: number): Part<S> {
    const tierOf = (item: Expanded<S>) => item.scope[depth];
    if (!expanded.some((item) => READ_BY_STEPS.includes(tierOf(item)))) {
      return this.mergeLevel(expanded, depth);
    }
    const replaced = (item: Expanded<S>, steps: readonly string[]) => ({
      ...item,
      scope: [...item.scope.slice(0, depth), ...steps, ...item.scope.slice(depth + 1)],
    });
    const stripped = (item: Expanded<S>) => replaced(item, []);
    const placed = expanded.map((item) => {
      if (!READ_BY_STEPS.includes(tierOf(item))) {
        return item;
      }
      return item.scope.some((step) => step.startsWith('b')) ? stripped(item) : replaced(item, [UNDER_STEP]);
    });
    const merged = this.mergeLevel(placed, depth);
    const tiers = [undefined, ...READ_BY_STEPS].flatMap((step) => {
      const items = expanded.filter((item) => (step ? tierOf(item) === step : !READ_BY_STEPS.includes(tierOf(item))));
      return items.length === 0 ? [] : [this.mergeLevel(step ? items.map(stripped) : items, depth).schema];
    });
    // A merge that failed keeps the declarations alone, whose annotations no reader's replace
    const schema = { ...merged.schema };
    for (const keyword of ANNOTATION_KEYS.filter(
      (annotation) => !CONJOINED_FLAGS.includes(annotation) && Object.hasOwn(schema, annotation),
    )) {
      for (const tier of [...tiers].reverse()) {
        if (Object.hasOwn(tier, keyword)) {
          Reflect.set(schema, keyword, Reflect.get(tier, keyword));
        }
      }
    }
    return { ...merged, schema };
  }

  /** Merges the expanded seeds at `depth` of their scopes, see `Scope`. Several seeds of one step are merged as the
   * `allOf` of them all, which is how a property is merged with the patterns its name matches, so a `customMergeAllOf`
   * is handed them as it is handed every other conjunction. The branches are merged over them last to first, as they
   * were merged over the schema declaring them, and the `allOf` entries are conjoined with the result, as the parent's
   * `allOf` is merged into it after its branches are, so a branch's keyword can't replace an entry's and a branch
   * closing the field leaves out the properties the entries add. Where there are no branches the entries are
   * conjoined with the seeds, or stand for them where no seed is outside a step.
   */
  private mergeLevel(expanded: readonly Expanded<S>[], depth: number): Part<S> {
    const own: Part<S>[] = [];
    const steps = new Map<string, Expanded<S>[]>();
    for (const item of expanded) {
      const step = item.scope[depth];
      if (step === undefined) {
        own.push(item.part);
      } else {
        steps.set(step, [...(steps.get(step) ?? []), item]);
      }
    }
    const over: [string, Part<S>, string[]][] = [];
    const entries: Part<S>[] = [];
    const under: Part<S>[] = [];
    for (const [step, items] of steps) {
      if (step === UNDER_STEP) {
        under.push(this.mergeSeeds(items, depth + 1));
      } else if (step.startsWith('a')) {
        entries.push(this.mergeSeeds(items, depth + 1));
      } else {
        const keys = items.flatMap(({ node }) => this.parentConditionNames(node, [step]));
        over.push([step, this.mergeSeeds(items, depth + 1), keys]);
      }
    }
    // A branch's `type` replaces the field's, so a pin's type is kept only where no declaration of the field names one
    const typed = [...own, ...entries, ...under, ...over.map(([, part]) => part)].some(
      ({ schema }) => schema.type !== undefined,
    );
    for (const entry of over) {
      if (entry[0].startsWith(OPTION_PROPERTY_STEP)) {
        entry[1] = unpinned(entry[1], typed);
      }
    }
    const empty = { schema: schemaFrom(this.graph.rawRoot, {}), chains: [] };
    const last = over.length > 0;
    const [first = over.pop()?.[1], ...rest] = last ? [...own, ...under] : [...own, ...entries, ...under];
    if (first === undefined) {
      return this.conjoin(empty, []);
    }
    let merged = rest.length === 0 ? first : this.conjoin(empty, [first, ...rest]);
    for (let index = over.length - 1; index >= 0; index -= 1) {
      const [step, branch, keys] = over[index];
      const field = merged;
      // A parent's `then`, `else` or `dependencies` schema declaring the field is met as one on the field is, the
      // `allOf` members of the field and of the branch's declaration, merged in already, closing a pair as they do there
      if (step.startsWith('b')) {
        this.conditionKeys.set(branch.schema, keys);
      }
      merged = step.startsWith('b')
        ? this.mergeBranchListsOver(
            field,
            branch,
            () => [
              branch.schema,
              ...[...field.chains, ...branch.chains].flatMap((chain) => this.allOfOthers(chain.get(ALL_OF_KEY))),
            ],
            [],
            true,
          )
        : mergeOver(field, branch, true, true);
    }
    return last && entries.length > 0 ? this.conjoin(empty, [merged, ...entries]) : merged;
  }

  private enter(node: NodeId, edge: PlanEdge, refPath: RefPath): boolean {
    if (this.seen.has(node)) {
      return false;
    }
    this.seen.add(node);
    this.entries.push({ node, edge, refPath });
    return true;
  }

  private flatten(node: ObjectNode<S>, refPath: RefPath): Map<string | symbol, Provider<S>> {
    return flattenRef(this.graph, node, refPath, (target, path) => {
      const cut = this.policy.cutRecursion && occurrencesBeforeLast(path, target) > 0;
      return !cut && this.enter(target, 'ref', path);
    });
  }

  private expand(id: NodeId, refPath: RefPath, edge: PlanEdge, dependencyKey?: string): Part<S> | undefined {
    if (!this.enter(id, edge, refPath)) {
      return undefined;
    }
    const node = this.graph.node(id);
    if (node.kind !== 'schema') {
      return { schema: booleanSchema(node, this.graph.rawRoot), chains: [] };
    }
    const keywords = this.flatten(asTarget(this.graph, node), refPath);
    if (edge === 'option') {
      this.declared = declaredTypes(this.graph, [id], this.declared);
      this.noValue = holdsNoValue(this.declared);
    }
    const schema = keywordSchema(node.raw, keywords);
    if (refReachesFalse(this.graph, asTarget(this.graph, node))) {
      // Read as the `{ not: {} }` a `false` met directly reads as, see `booleanSchema()`; it rejects what any other
      // `not` beside it would
      Reflect.set(schema, NOT_KEY, {});
    }
    const ref = writtenRef(node.raw);
    if (ref !== undefined) {
      Reflect.set(schema, RJSF_REF_KEY, ref);
      const refs: unknown = Reflect.get(node.raw, MERGED_REFS_KEY);
      if (refs !== undefined) {
        Reflect.set(schema, MERGED_REFS_KEY, refs);
      }
    }
    let part: Part<S> = { schema, chains: [keywords] };
    const oneOf = keywords.get(ONE_OF_KEY);
    // Only the entry's own lists are read as the lists beside `dependencies` are; an `allOf` member or a `then`/`else`
    // of the entry offers its `anyOf` and reads its `oneOf` as a dynamic dependency of the entry's key
    const entryKey = edge === 'dependency' ? dependencyKey : undefined;
    const unkeyedOneOf =
      entryKey !== undefined && oneOf !== undefined && declaresNoKey(this.graph, oneOf.node.id, entryKey);
    if (dependencyKey === undefined) {
      // Only draft-07's `dependencies` takes the choice of a list beside it from the field, which forms written for
      // it rely on: a list beside `dependentRequired` or `dependentSchemas` stays the field's to offer
      const dependencies = keywords.has(DEPENDENCIES_KEY);
      part = this.applyOption(part, ANY_OF_KEY, keywords.get(ANY_OF_KEY), dependencies);
      part = this.applyOption(part, ONE_OF_KEY, oneOf, dependencies);
    } else {
      // A keyed `oneOf` is chosen from by `applyExactlyOne()` rather than offered, so it is dropped before any option is
      // merged, which keeps a list the options offer themselves
      part = withoutList(part, ONE_OF_KEY, oneOf !== undefined && !unkeyedOneOf);
      if (entryKey !== undefined) {
        part = this.applyDependencyOptions(part, keywords.get(ANY_OF_KEY), unkeyedOneOf ? oneOf : undefined, entryKey);
      }
    }
    part = this.applyDependencies(part, keywords);
    // A dependency's `if` belongs to the entry its data qualified, so it is applied whatever the policy, as the entry's
    // `allOf` is merged
    if (this.conditions || dependencyKey !== undefined) {
      part = this.applyCondition(part, keywords, dependencyKey);
    }
    part = this.applyAllOf(part, keywords.get(ALL_OF_KEY), dependencyKey);
    return dependencyKey === undefined || unkeyedOneOf ? part : this.applyExactlyOne(part, dependencyKey, oneOf);
  }

  /** Returns the raw members of the `allOf` at `provider`, but `except`, whose `unevaluatedProperties` can close the
   * keys an option pair's own `additionalProperties` takes, see `closing`
   */
  private allOfOthers(provider: Provider<S> | undefined, except?: NodeId): object[] {
    if (provider === undefined) {
      return [];
    }
    return this.graph
      .subschemas(provider.node.id, ALL_OF_KEY)
      .flatMap(([, other], index) =>
        other === except || (index === 0 && provider.node.conjunctionOf !== undefined) ? [] : this.writtenAt(other),
      );
  }

  /** Returns the schema at `id` as written, and the definition its `$ref` names, which closes the object as the schema
   * itself does: as written, its `unevaluatedProperties` sees what its expansion drops, such as the property a
   * dependency's option is chosen by and the options of a list it chose from. shortcut: one `$ref` deep; follow a chain
   * if a definition that is itself a `$ref` needs to close it
   */
  private writtenAt(id: NodeId): object[] {
    const node = this.graph.node(id);
    if (node.kind !== 'schema') {
      return [];
    }
    const target = node.ref === undefined ? undefined : this.graph.node(node.ref);
    return target?.kind === 'schema' ? [node.raw, target.raw] : [node.raw];
  }

  /** Merges the `allOf` entries in. Inside a dependency, each entry's own `oneOf` is applied as the dependency's is,
   * since the entries are part of the dependency's schema
   */
  private applyAllOf(part: Part<S>, provider: Provider<S> | undefined, dependencyKey: string | undefined): Part<S> {
    if (
      provider === undefined ||
      (!this.mergeAllOf && this.branchDepth === 0 && provider.node.conjunctionOf === undefined)
    ) {
      return part;
    }
    this.pushClosers(this.allOfOthers(provider));
    const members = this.graph.subschemas(provider.node.id, ALL_OF_KEY);
    const outer = this.enclosing;
    const outerClosing = this.closing;
    const own = { ...part, schema: markedAs(withoutKeys(part.schema, ALL_OF_KEY), part.schema) };
    let entries: (Part<S> | undefined)[];
    try {
      entries = members.map(([, member]) => {
        this.enclosing = [
          ...outer,
          own.schema,
          ...members.flatMap(([, other]) => {
            const node = this.graph.node(other);
            return other !== member && node.kind === 'schema' ? [node.raw] : [];
          }),
        ];
        this.closing = [...outerClosing, ...this.allOfOthers(provider, member)];
        const expanded = this.expand(member, provider.refPath, 'allOf', dependencyKey);
        return expanded === undefined ? undefined : scopedPart(expanded, `a${member}`);
      });
    } finally {
      this.enclosing = outer;
      this.closing = outerClosing;
    }
    const [beside, ...rest] = entries;
    // A `$ref` applies its definition in place, so the keywords beside it, its conjunction's first entry, are the
    // object's own: an `unevaluatedProperties` among them sees the definition's keys
    return provider.node.conjunctionOf === undefined || beside === undefined
      ? this.conjoin(
          own,
          entries.filter((entry) => entry !== undefined),
        )
      : this.conjoin(
          {
            schema: markedAs(schemaFrom(own.schema, { ...beside.schema, ...own.schema }), beside.schema),
            chains: [...own.chains, ...beside.chains],
          },
          rest.filter((entry) => entry !== undefined),
        );
  }

  /** Merges `members` into `part` as `allOf` merges them, first wins, and re-applies the symbols the merge drops, the
   * part's own before its members'
   */
  private conjoin(part: Part<S>, members: readonly Part<S>[]): Part<S> {
    if (members.length === 0) {
      return part;
    }
    const schemas = [part.schema, ...members.map((member) => member.schema)];
    // An `allOf` a member still holds is one the policy left unmerged
    const nested = ownAllOf(schemas);
    const rebuilt = this.context.customMergeAllOf
      ? []
      : rebuiltLists(schemas, this.graph, this.enclosing, this.closing);
    const taken = rebuilt.map(({ keyword }) => keyword);
    // A merge that fails keeps the part's own lists rather than options built with the members it drops
    const unmerged = withoutKeys(part.schema, ALL_OF_KEY);
    const merged = this.mergeAll(
      {
        ...withoutKeys(part.schema, ALL_OF_KEY, ...taken),
        [ALL_OF_KEY]: schemas.slice(1).map((schema) => withoutInPlaceKeys(schema, ALL_OF_KEY, ...taken)),
      },
      unmerged,
    );
    if (merged !== unmerged && !this.context.customMergeAllOf) {
      readByOwnExtra(part.schema, schemas.slice(1), merged);
    }
    for (const { keyword, options, isEmpty } of merged === unmerged ? [] : rebuilt) {
      Reflect.set(merged, keyword, options);
      // An empty list is no valid schema, so the field keeps the first list to offer and takes no value
      if (isEmpty) {
        Reflect.set(merged, NOT_KEY, {});
      }
    }
    if (nested.length > 0) {
      Reflect.set(merged, ALL_OF_KEY, nested);
    }
    for (const [symbol, value] of symbolsOf(schemas)) {
      Reflect.set(merged, symbol, value);
    }
    return {
      schema: markedAs(merged, part.schema, schemas.slice(1)),
      chains: [...part.chains, ...members.flatMap((member) => member.chains)],
    };
  }

  /** Adds `written` to the closers: one a taken branch or dependency whose condition names `keeps` applies, as do the
   * closers pushed since there were `from` of them, or with no `keeps` one the plan applies whatever the data, or with
   * `switches` the option a dependency's list chose, see `keepsOpen()`
   */
  private pushClosers(
    written: readonly object[],
    keeps?: readonly string[],
    from = this.closers.length,
    switches?: readonly string[],
  ): void {
    this.closers.push(...written);
    this.switching.push(...written.map(() => switches));
    if (keeps) {
      for (const closer of this.closers.slice(from)) {
        this.conditionKeys.set(closer, [...(this.conditionKeys.get(closer) ?? []), ...keeps]);
      }
    }
  }

  /** Removes the closers pushed since there were `from` of them */
  private dropClosers(from: number): void {
    this.closers.length = from;
    this.switching.length = from;
  }

  /** Has each closer a taken branch or dependency applies leave in place every key the condition of any such closer
   * among the field's and `closers` names, so the user can change the data that took it, and two closing branches
   * don't each hide the key the other's condition names. A closer no condition applies, as an `allOf` entry, drops it.
   * A dependency option's closer keeps the keys of the options the data can switch it to as well, only where every
   * application of it is such an option's, so not where an `allOf` entry or a `then` names the same definition too, and
   * where two lists choose it, only the keys both can switch to.
   * shortcut: a schema the plan applies both ways, as a definition an `allOf` entry and a `then` both name, keeps it
   * too; upgrade if such a definition has to close a key some condition names
   */
  private keepsOpen(closers: readonly object[] = []): KeepsOpen {
    const named = new Set([...this.closers, ...closers].flatMap((closer) => this.conditionKeys.get(closer) ?? []));
    return (closer, key) => {
      const at = this.closers.flatMap((one, index) => (one === closer ? [index] : []));
      return (
        (named.has(key) && this.conditionKeys.has(closer)) ||
        (at.length > 0 && at.every((index) => !!this.switching[index]?.includes(key)))
      );
    };
  }

  /** Returns the keys some closer among the field's and `closers` keeps open, see `keepsOpen()` */
  private keptKeys(closers: readonly object[] = []): Set<string> {
    return new Set([
      ...[...this.closers, ...closers].flatMap((closer) => this.conditionKeys.get(closer) ?? []),
      ...this.switching.flatMap((switches) => switches ?? []),
    ]);
  }

  /** Returns the keys the condition of each parent's `then`/`else` in `scope` names under the property it declares as
   * `node`, or under each property the pattern it declares as `node` matches, which its closer leaves in place as the
   * field's own branch leaves those its condition names. shortcut: the branch's own declaration of the property is read,
   * not one it declares deeper; upgrade if a branch's `properties.p.properties.q` has to keep what its condition names
   * under `q`. shortcut: a seed doesn't carry the field's key, so a pattern keeps what the condition names under every
   * property it matches; upgrade if such a pattern has to close a key read under another property only
   */
  private parentConditionNames(node: NodeId, scope: Scope): string[] {
    return scope.flatMap((step) => {
      const branch = Number(step.slice(1));
      const condition = step.startsWith('b') ? branchConditions.get(this.graph)?.get(branch) : undefined;
      if (condition === undefined) {
        return [];
      }
      // A branch nested in this one, which the plan took to reach `node`, declares it as this one does
      const declaredAs = (keyword: string) =>
        scopeOf(this.graph, branch)
          .flatMap(({ id }) => this.graph.subschemas(id, keyword))
          .find(([, declared]) => declared === node)?.[0];
      const key = declaredAs(PROPERTIES_KEY);
      const pattern = declaredAs(PATTERN_PROPERTIES_KEY);
      return scopeOf(this.graph, condition, 'unconditional')
        .flatMap(({ id }) => this.graph.subschemas(id, PROPERTIES_KEY))
        .filter(([name]) => name === key || (pattern !== undefined && patternRegExp(pattern).test(name)))
        .flatMap(([, id]) => conditionNames(this.graph, id));
    });
  }

  /** Merges the `then`/`else` or `dependencies` schema declared at `node` into `part`, see `mergeBranch()`. The data
   * meets a list the branch holds and one the part holds under the same keyword alike, so the field offers each option
   * of the part's merged with each of the branch's, see `branchPair()`, where the branch's list would otherwise
   * replace the part's. A pair equal to one already kept is kept too, since the branch's annotations can make pairs
   * built from options differing only in theirs equal, which would leave one of them unoffered. A list the plan
   * chose an option of stays as the merge leaves it, since the fold tells the lists it chose from by the list.
   * shortcut: under a `customMergeAllOf` the branch's list replaces the part's, since that merge reads its first entry
   * as winning where the branch's annotations win; upgrade if such a field needs both lists offered. The members of
   * `allOf`, the part's own, which is merged after a `then` or `else`, can close a pair's own keys too
   */
  private mergeBranchOver(
    part: Part<S>,
    branch: Part<S>,
    node: NodeId,
    allOf: Provider<S> | undefined,
    keeps: readonly string[],
    from: number,
  ): Part<S> {
    // The closers the branch's own expansion pushed, as its `allOf` members, apply only where the branch does too
    this.pushClosers(this.writtenAt(node), keeps, from);
    // The branch as expanded closes the pairs its lists build, see `mergeListsOver()`
    this.conditionKeys.set(branch.schema, keeps);
    return this.mergeBranchListsOver(
      part,
      scopedPart(branch, `b${node}`),
      () => [branch.schema, ...this.allOfOthers(allOf), ...this.closing],
      this.enclosing,
    );
  }

  /** Returns `branch` merged over `part`, with the lists both hold merged too, see `mergeListsOver()`. `closers` gives
   * the schemas that can close a pair, read only where a pair is built. `nested` says `branch` is declared in a schema
   * of its own, such as a parent's `then`, rather than on `part` itself
   */
  private mergeBranchListsOver(
    part: Part<S>,
    branch: Part<S>,
    closers: () => readonly object[],
    enclosing: readonly object[] = [],
    nested = false,
  ): Part<S> {
    const merged = mergeOver(part, branch, nested);
    this.mergeListsOver(part.schema, branch.schema, merged.schema, closers, enclosing);
    return merged;
  }

  /** Sets on `merged`, the merge of `branch` over `own`, the options `mergeBranchOver()` offers for each list both hold
   * under a keyword, and does so for each subschema both declare, see `forEachMet()`, as a parent's `then` declaring a
   * property's list, which `mergeBranchPair()` leaves the branch's, is met alike
   */
  private mergeListsOver(
    own: object,
    branch: object,
    merged: object,
    closers: () => readonly object[],
    enclosing: readonly object[] = [],
  ): void {
    // A `customMergeAllOf` reads its first entry as winning, where a branch's annotations win, so its lists aren't paired
    for (const keyword of this.context.customMergeAllOf ? [] : [ANY_OF_KEY, ONE_OF_KEY]) {
      const ownList: unknown = Reflect.get(own, keyword);
      const other: unknown = Reflect.get(branch, keyword);
      if (
        Array.isArray(ownList) &&
        Array.isArray(other) &&
        !this.choices.some(({ list, selected }) => selected !== undefined && (list === ownList || list === other))
      ) {
        // Built only for a keyword both hold, since this runs for each property both declare
        const [beside, resolve] = besideLists(this.graph, keyword, [own, branch], enclosing);
        const listClosers = closers();
        const kept = [...this.keptKeys(listClosers)];
        const options = mergeOptionLists(
          ownList,
          [other],
          beside,
          branchPair,
          false,
          resolve,
          listClosers,
          keyword === ONE_OF_KEY,
          this.keepsOpen(listClosers),
          kept,
          kept.filter((key) => takesKey(merged, key)),
        );
        if (options !== undefined) {
          Reflect.set(
            merged,
            keyword,
            options.map(({ option }) => option),
          );
        }
      }
    }
    // shortcut: a subschema's own `allOf` entries close a pair as written, so a `$ref` among them isn't followed to a
    // closing definition, which the field's own plan, retrieving it again, follows; upgrade if this merge's result has to
    // close such a pair itself
    forEachMet(own, branch, merged, (subschema, declared, met) =>
      this.mergeListsOver(subschema, declared, met, () => [
        declared,
        ...ownAllOf([subschema, declared]).filter(isObject),
      ]),
    );
  }

  private mergeAll(schema: S, unmerged: S): S {
    const merged = mergeAllOf(this.context, schema, unmerged);
    return merged === unmerged || (isSchemaObject<S>(merged) && this.context.customMergeAllOf)
      ? (merged as S)
      : schemaFrom(schema, merged);
  }

  /** Reads the data with `read`, recording what it read, see `MergePlan.reads` */
  private read(read: DataRead['read']): unknown {
    const outcome = this.readData(read);
    this.reads.push({ read, outcome });
    return outcome;
  }

  /** Checks `condition`, see `CheckedCondition` */
  private holds(
    key: string,
    condition: S,
    site = key,
    branches?: CheckedCondition<S>['branches'],
    reads?: readonly string[],
    property?: string,
    entry?: string,
    options?: NodeId,
  ): boolean | undefined {
    this.readsData = true;
    const { listed } = this.declared;
    const inBranch = this.branchDepth > 0;
    const checked = {
      key,
      site,
      condition,
      noValue: this.noValue,
      listed,
      inBranch,
      branches,
      reads,
      property,
      entry,
      options,
    };
    const outcome = this.read(conditionRead(this.context, this.graph, checked));
    const satisfied = typeof outcome === 'boolean' ? outcome : undefined;
    this.checked.push({ ...checked, satisfied });
    return satisfied;
  }

  /** Applies the `then` or `else` the `if` chooses on the data the field's dependencies qualify on, `{}` standing in
   * for none unless the field holds no value, see `CheckedCondition.noValue`, which applies neither. Inside a
   * dependency, the branch's own `oneOf` is applied, as the dependency's are.
   */
  private applyCondition(
    part: Part<S>,
    keywords: ReadonlyMap<string | symbol, Provider<S>>,
    dependencyKey: string | undefined,
  ): Part<S> {
    const conditionProvider = keywords.get(IF_KEY);
    if (conditionProvider === undefined) {
      return part;
    }
    const condition = this.graph.child(conditionProvider.node.id, IF_KEY);
    const without = { ...part, schema: withoutInPlaceKeys(part.schema, IF_KEY, THEN_KEY, ELSE_KEY) };
    if (condition === undefined) {
      return without;
    }
    const conditionNode = this.graph.node(condition);
    const [thenNode, elseNode] = [THEN_KEY, ELSE_KEY].map((key) => {
      const provider = keywords.get(key);
      return provider && this.graph.child(provider.node.id, key);
    });
    const satisfied =
      conditionNode.kind !== 'schema'
        ? conditionNode.kind !== 'boolean' || conditionNode.value
        : (constantAnswer(this.graph, conditionNode) ??
          this.holds(
            `if:${condition}`,
            targetOf(this.graph, condition),
            `if:${conditionProvider.node.id}`,
            [thenNode, elseNode],
            conditionReads(conditionNode.raw),
          ));
    if (satisfied === undefined) {
      return without;
    }
    const branchKey = satisfied ? THEN_KEY : ELSE_KEY;
    const branchProvider = keywords.get(branchKey);
    const branchNode = satisfied ? thenNode : elseNode;
    const from = this.closers.length;
    const branchPart = this.branch(branchProvider, branchKey, dependencyKey);
    if (branchNode !== undefined) {
      const conditions = branchConditions.get(this.graph) ?? new Map<NodeId, NodeId>();
      branchConditions.set(this.graph, conditions.set(branchNode, condition));
    }
    return branchPart === undefined || branchNode === undefined
      ? without
      : this.mergeBranchOver(
          without,
          branchPart,
          branchNode,
          keywords.get(ALL_OF_KEY),
          conditionNames(this.graph, condition),
          from,
        );
  }

  private branch(
    provider: Provider<S> | undefined,
    key: 'then' | 'else',
    dependencyKey: string | undefined,
  ): Part<S> | undefined {
    if (provider === undefined) {
      return undefined;
    }
    const branch = this.graph.child(provider.node.id, key);
    return branch === undefined ? undefined : this.expandBranch(branch, provider.refPath, key, dependencyKey);
  }

  private expandBranch(id: NodeId, refPath: RefPath, edge: PlanEdge, dependencyKey?: string): Part<S> | undefined {
    this.branchDepth += 1;
    try {
      return this.expand(id, refPath, edge, dependencyKey);
    } finally {
      this.branchDepth -= 1;
    }
  }

  /** Applies each dependency whose key the dependency data has, which the node declaring it declares as a property or
   * declares no properties at all, its `$ref` followed and overridden by the keywords beside it. The dependencies are
   * the entries of each of the `DEPENDENCY_KEYWORDS`, a list where the keyword holds lists and a schema where it holds
   * schemas. A property a dependency applied before it declares counts as declared, so the first qualifying key in
   * order is applied until none is left. Judging these rather than the merged schema keeps a dependency from being
   * disqualified by a property a later merge adds.
   *
   * An entry of `dependentRequired` or `dependentSchemas` whose key the data has and nothing declares, which the form
   * doesn't read, is set aside as `unread` for the plan's schema to hold under its keyword as written: a validator that
   * knows the keyword still applies it, and the schema retrieved for the data stands in for the schema as written when
   * that data is validated. An entry whose key the data lacks fails no validation of that data and is left out. So is
   * every entry of draft-07's `dependencies`: code written for that keyword reads a retrieved schema as one that holds
   * none.
   */
  private applyDependencies(part: Part<S>, keywords: Keywords<S>): Part<S> {
    const providers = DEPENDENCY_KEYWORDS.flatMap((keyword) => {
      const provider = keywords.get(keyword);
      return provider === undefined ? [] : [{ keyword, provider }];
    });
    if (providers.length === 0) {
      return part;
    }
    this.readsData = true;
    let next: Part<S> = { ...part, schema: withoutInPlaceKeys(part.schema, ...DEPENDENCY_KEYWORDS) };
    const propertiesProvider = keywords.get(PROPERTIES_KEY);
    const ownProperties: unknown = propertiesProvider && Reflect.get(propertiesProvider.node.raw, PROPERTIES_KEY);
    const declared = isObject(ownProperties) ? new Set(Object.keys(ownProperties)) : undefined;
    const pending = providers.flatMap(({ keyword, provider }) => {
      const dependencies: unknown = provider.node.raw[keyword];
      return Object.entries(isObject(dependencies) ? dependencies : {}).flatMap(
        ([key, dependency]): [string, string[] | NodeId, RefPath, boolean?][] => {
          if (Array.isArray(dependency)) {
            const names = dependency.filter((entry): entry is string => typeof entry === 'string');
            return keyword === DEPENDENT_SCHEMAS_KEY ? [] : [[key, names, provider.refPath]];
          }
          const schema = this.graph.child(provider.node.id, keyword, key);
          return schema === undefined ? [] : [[key, schema, provider.refPath, keyword === DEPENDENT_SCHEMAS_KEY]];
        },
      );
    });
    const held = (key: string) => this.read(heldRead(key)) === true;
    const declares = (key: string) => declared === undefined || declared.has(key);
    const qualifies = ([key]: [string, ...unknown[]]) => declares(key) && held(key);
    for (let index = pending.findIndex(qualifies); index >= 0; index = pending.findIndex(qualifies)) {
      const [[key, dependency, refPath, keepsLists = false]] = pending.splice(index, 1);
      if (Array.isArray(dependency)) {
        next = { ...next, schema: markedAs(withRequired(next.schema, dependency), next.schema) };
      } else {
        const outer = this.keepsLists;
        this.keepsLists = keepsLists;
        const from = this.closers.length;
        let dependent: Part<S> | undefined;
        try {
          dependent = this.expandBranch(dependency, refPath, 'dependency', key);
        } finally {
          this.keepsLists = outer;
        }
        if (dependent !== undefined) {
          Object.keys(dependent.schema.properties ?? {}).forEach((name) => declared?.add(name));
          next = this.mergeBranchOver(next, dependent, dependency, undefined, [key], from);
        }
      }
    }
    for (const { keyword, provider } of providers) {
      const entries: unknown = keyword === DEPENDENCIES_KEY ? undefined : provider.node.raw[keyword];
      for (const [key, entry] of Object.entries(isObject(entries) ? entries : {})) {
        if (!declares(key) && held(key)) {
          this.keep(keyword, key, entry);
        }
      }
    }
    return next;
  }

  /** Sets `entry` aside as one of `unread`, beside what the key already keeps under `keyword` */
  private keep(keyword: string, key: string, entry: unknown): void {
    const kept = this.unread.get(keyword) ?? new Map<string, unknown>();
    const both = [kept.get(key), entry];
    const together = keyword === DEPENDENT_REQUIRED_KEY ? [...new Set(both.flat())] : { allOf: both };
    this.unread.set(keyword, kept.set(key, kept.has(key) ? together : entry));
  }

  /** Keeps the `keyword` list at `provider` for a validator, under the `dependentSchemas` entry of `key` it belongs
   * to: the merge holds at most the one option the plan chose of it, and none of a keyed `oneOf` the data matches no
   * option of or several, so the schema the plan builds would otherwise pass data the list rejects. A list of a
   * `dependencies` entry is left out, as that keyword is whole
   */
  private keepList(keyword: 'anyOf' | 'oneOf', provider: Provider<S> | undefined, key: string, unmatched = true): void {
    if (this.keepsLists && provider !== undefined) {
      this.keep(DEPENDENT_SCHEMAS_KEY, key, { [keyword]: Reflect.get(provider.node.raw, keyword) });
    } else if (unmatched && this.policy.keepsUnmatchedDependencyLists && provider !== undefined) {
      this.keep(DEPENDENCIES_KEY, key, { [keyword]: Reflect.get(provider.node.raw, keyword) });
    }
  }

  /** Applies a dependency's `anyOf`, and its `oneOf` where no option declares `key`, as the same lists beside
   * `dependencies` are, as the validator reads them: the option the data matches is merged in rather than offered. An
   * `anyOf` has no keyed reading, so its option is merged less a `properties[key]` it declares, as a keyed `oneOf`
   * option is, which would otherwise pin the key to the value it has. A list is dropped once an option of it is chosen,
   * before either option is merged, which keeps a list the options offer themselves; a list with no option to merge
   * stays, as it does beside `dependencies`
   */
  private applyDependencyOptions(
    part: Part<S>,
    anyOfList: Provider<S> | undefined,
    oneOfList: Provider<S> | undefined,
    key: string,
  ): Part<S> {
    const anyOf = this.chooseOption(ANY_OF_KEY, anyOfList, true, key);
    const oneOf = this.chooseOption(ONE_OF_KEY, oneOfList, true, key);
    // The first option stands in where the data matches none, so an option closes the field only where the data holds
    // it, and the data can switch to another option, so only where every other option closes it too, leaving the keys
    // they declare. A `false` option, which no data switches to, closes it, and one beside an `additionalProperties`,
    // which takes every key, doesn't. shortcut: the keys another option's `patternProperties` take aren't kept; upgrade
    // if a dependency's closing options have to keep those
    const closes = (option: NodeId) => {
      const node = this.graph.node(option);
      const written = this.writtenAt(option);
      return node.kind === 'boolean'
        ? !node.value
        : written.some((schema) => Reflect.get(schema, UNEVALUATED_PROPERTIES_KEY) === false) &&
            written.every((schema) => Reflect.get(schema, ADDITIONAL_PROPERTIES_KEY) == null);
    };
    for (const [chosen, list, keyword] of [
      [anyOf, anyOfList, ANY_OF_KEY],
      [oneOf, oneOfList, ONE_OF_KEY],
    ] as const) {
      const options = chosen && list ? this.graph.subschemas(list.node.id, keyword).map(([, option]) => option) : [];
      if (
        chosen !== undefined &&
        options.every(closes) &&
        this.read(validRead(this.context, targetOf(this.graph, chosen.id), this.graph.rawRoot)) === true
      ) {
        const switches = options
          .filter((option) => option !== chosen.id)
          .flatMap((option) => conditionNames(this.graph, option, true));
        this.pushClosers(this.writtenAt(chosen.id), [key], undefined, switches);
      }
    }
    let next = withoutList(part, ANY_OF_KEY, anyOf !== undefined);
    next = withoutList(next, ONE_OF_KEY, oneOf !== undefined);
    if (anyOf !== undefined) {
      const valid =
        this.policy.keepsUnmatchedDependencyLists &&
        this.read(validRead(this.context, targetOf(this.graph, anyOf.id), this.graph.rawRoot)) === true;
      this.keepList(ANY_OF_KEY, anyOfList, key, !valid);
      const keyed = declaredProperties(this.graph, anyOf.id, key).length > 0;
      next = mergeBranch(next, keyed ? withoutProperty(anyOf.option, key) : anyOf.option, 'b', anyOf.id);
    }
    if (oneOf === undefined) {
      return next;
    }
    const validCount =
      this.policy.keepsUnmatchedDependencyLists && oneOfList !== undefined
        ? this.graph
            .subschemas(oneOfList.node.id, ONE_OF_KEY)
            .filter(
              ([, option]) =>
                this.read(validRead(this.context, targetOf(this.graph, option), this.graph.rawRoot)) === true,
            ).length
        : 0;
    this.keepList(ONE_OF_KEY, oneOfList, key, validCount !== 1);
    return mergeBranch(next, oneOf.option, 'b', oneOf.id);
  }

  /** Applies the one option of a dependency's `oneOf` whose `properties[key]` the data satisfies, less that property;
   * with no such option or several, none is applied. The list has been dropped already, before the entry's own
   * options were merged
   */
  private applyExactlyOne(part: Part<S>, key: string, provider: Provider<S> | undefined): Part<S> {
    if (provider === undefined) {
      return part;
    }
    const valid = this.graph
      .subschemas(provider.node.id, ONE_OF_KEY)
      .map(([, option]) => {
        const condition = dependencyCondition(this.graph, option, key);
        const site = `dependency:${option}:${key}`;
        // Where the option's declaration of `key` reads only that key's value, the condition is the declaration,
        // checked against that value and reused for a value it has seen: a kept view's replay of the check (see
        // `holdsFor()`) and the build after it then ask the validator once between them. Elsewhere it is checked
        // against the whole object, see `dependencyCondition()`
        const ownValue = readsOnlyOwnValue(this.graph, option, key);
        const at = this.checked.length;
        const met =
          condition !== undefined &&
          this.holds(
            site,
            condition,
            site,
            undefined,
            ownValue ? [key] : undefined,
            ownValue ? key : undefined,
            key,
            provider.node.id,
          );
        return { option, at, met };
      })
      .filter(({ met }) => met);
    if (valid.length !== 1) {
      logOnce(`ignoring oneOf in dependencies of "${key}" because there isn't exactly one subschema that is valid`);
      this.keepList(ONE_OF_KEY, provider, key);
      return part;
    }
    const [{ option, at }] = valid;
    const from = this.closers.length;
    const chosen = this.expandBranch(option, provider.refPath, 'dependency');
    if (chosen === undefined) {
      return part;
    }
    this.checked[at] = { ...this.checked[at], merged: chosen.chains, option };
    return this.mergeBranchOver(part, withoutProperty(chosen, key), option, undefined, [key], from);
  }

  private applyOption(
    part: Part<S>,
    keyword: 'anyOf' | 'oneOf',
    provider: Provider<S> | undefined,
    dependencies: boolean,
  ): Part<S> {
    const chosen = this.chooseOption(keyword, provider, dependencies);
    return chosen === undefined ? part : mergeBranch(part, chosen.option, 'o', chosen.id);
  }

  private chooseOption(
    keyword: 'anyOf' | 'oneOf',
    provider: Provider<S> | undefined,
    dependencies: boolean,
    entry?: string,
  ): { option: Part<S>; id: NodeId } | undefined {
    if (provider === undefined || !Array.isArray(provider.node.raw[keyword])) {
      return undefined;
    }
    const options = this.graph.subschemas(provider.node.id, keyword).map(([, option]) => option);
    const propertyName = getByPath(provider.node.raw, DISCRIMINATOR_PATH);
    const request = {
      keyword,
      provider: provider.node.id,
      refPath: provider.refPath,
      options,
      list: Reflect.get(provider.node.raw, keyword),
      dependencies,
      entry,
      discriminator: typeof propertyName === 'string' ? propertyName : undefined,
    };
    const selectOption = dependencies || !this.policy.dependencyOptionsOnly ? this.policy.selectOption : undefined;
    this.readsData ||= selectOption !== undefined;
    const chosen = selectOption && this.read(optionRead(selectOption, { ...request, graph: this.graph }));
    const selected = typeof chosen === 'number' && chosen >= 0 && chosen < options.length ? chosen : undefined;
    this.choices.push({ ...request, selected, declared: this.declared });
    const optionRefPath = this.policy.optionsInheritRefPath ? provider.refPath : [];
    const option = selected === undefined ? undefined : this.expandOption(options[selected], optionRefPath);
    return option === undefined || selected === undefined ? undefined : { option, id: options[selected] };
  }

  private expandOption(id: NodeId, refPath: RefPath): Part<S> | undefined {
    const { optionPolicy } = this.policy;
    const outer = {
      mergeAllOf: this.mergeAllOf,
      conditions: this.conditions,
      noValue: this.noValue,
      declared: this.declared,
    };
    if (optionPolicy !== undefined) {
      // The option is merged into the field, so an `if` of its own counts as the field's
      this.mergeAllOf =
        optionPolicy.allOf === true ||
        (optionPolicy.allOf === 'if' && (this.seedHasCondition || declaresKeyword(this.graph, id, IF_KEY)));
      this.conditions = optionPolicy.conditions;
    }
    // An option the data matches none of is chosen too, so its closers aren't read as the field's
    const closers = this.closers.length;
    try {
      return this.expand(id, refPath, 'option');
    } finally {
      Object.assign(this, outer);
      this.dropClosers(closers);
    }
  }
}

/** Returns the chains of `seeds` read as they stand, each seed's keywords provided by the seed itself: nothing the
 * seeds reach through a `$ref` or a branch is read, which is what a field the recursion rule collapsed keeps of its
 * own
 *
 * @param graph - The graph the seeds are in
 * @param seeds - The seeds whose own keywords are wanted
 * @returns - One chain per object seed
 */
export function ownChains<S extends StrictRJSFSchema = RJSFSchema>(
  graph: SchemaGraph<S>,
  seeds: readonly Seed[],
): Keywords<S>[] {
  return seeds.flatMap(({ node: id, refPath }) => {
    const node = graph.node(id);
    return node.kind === 'schema' ? [ownProviders(node, refPath)] : [];
  });
}

/** Whether a plan read back from the memo, which holds the plans of every schema type, is one of `graph` */
function isPlanOf<S extends StrictRJSFSchema>(
  // oxlint-disable-next-line typescript/no-unnecessary-type-arguments -- the widest schema type, which `RJSFSchema` equals only while it stays an alias
  value: MergePlan<StrictRJSFSchema> | undefined,
  graph: SchemaGraph<S>,
): value is MergePlan<S> {
  return value?.graph === graph;
}

/** Builds the merge plan of the field `input.seeds` seed, memoized per seeds, data, policy and context: the same
 * inputs give the same plan object while the data is the last the plan was built for, and a plan whose build read
 * nothing of the data is the same object for any data. The `if`s and dependency conditions are checked against the
 * dependency data, see `checkCondition()`: a check is memoized per condition for the last data it was made on, so a
 * parent's lookahead and the child's own build do not check the same condition twice. Where that data is an object,
 * only a copy `ownedDepData()` made is memoized, by its identity, which is why its holder must not mutate it; another
 * object is checked again on every build.
 *
 * @param input - The graph, seeds, data, policy and context of the field
 * @returns - The field's merge plan
 * @throws - An error for a `$ref` the plan enters that resolves to nothing or a chain of references that loops
 */
export default function buildPlan<S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>(
  input: PlanInput<S, F>,
): MergePlan<S> {
  const { context, graph, seeds, data, policy } = input;
  const depData = input.depData === undefined ? data : input.depData;
  const resolved: ResolvedPolicy<S> = {
    allOf: policy?.allOf ?? true,
    conditions: policy?.conditions ?? true,
    cutRecursion: policy?.cutRecursion ?? false,
    selectOption: policy?.selectOption,
    optionsInheritRefPath: policy?.optionsInheritRefPath ?? false,
    dependencyOptionsOnly: policy?.dependencyOptionsOnly ?? false,
    keepsUnmatchedDependencyLists: policy?.keepsUnmatchedDependencyLists ?? false,
    optionPolicy: policy?.optionPolicy,
    declared: policy?.declared,
  };
  const keys = [
    context.validator,
    context.customMergeAllOf,
    graph,
    seedsKey(seeds),
    resolved.allOf,
    resolved.conditions,
    resolved.cutRecursion,
    resolved.selectOption,
    resolved.optionsInheritRefPath,
    resolved.dependencyOptionsOnly,
    resolved.keepsUnmatchedDependencyLists,
    resolved.optionPolicy?.allOf,
    resolved.optionPolicy?.conditions,
    // By content: each build of the plan offering an option reads its `type`s into a new object
    JSON.stringify(resolved.declared),
  ];
  const memoized = plans.peekAny(keys, [data, depData]);
  if (isPlanOf(memoized, graph)) {
    return memoized;
  }
  const plan = new PlanBuilder(context, graph, (read) => read(data, depData), resolved).build(seeds);
  if (plan.readsData) {
    plans.setLatest(keys, [data, depData], plan);
  } else {
    plans.set(keys, plan);
  }
  return plan;
}

/** The graph and chains a field's children are seeded from */
export interface Seeding<S extends StrictRJSFSchema = RJSFSchema> {
  readonly graph: SchemaGraph<S>;
  readonly chains: readonly Keywords<S>[];
}

function seedOf<S extends StrictRJSFSchema>(node: NodeId, { refPath, scope }: Provider<S>): Seed {
  return scope === undefined ? { node, refPath } : { node, refPath, scope };
}

/** Returns the seeds of the subschema `keyword` holds, or holds under `key`, in each chain providing the keyword
 *
 * @param seeding - The field's graph and chains
 * @param keyword - The keyword holding the child
 * @param [key] - The child's key in the map or list the keyword holds
 * @returns - The child's seeds, in merge order
 */
export function seedsAt<S extends StrictRJSFSchema = RJSFSchema>(
  { graph, chains }: Seeding<S>,
  keyword: string,
  key?: string,
): Seed[] {
  return chains.flatMap((chain) => {
    const provider = chain.get(keyword);
    const node =
      provider && (key === undefined || provider.drops !== key)
        ? graph.child(provider.node.id, keyword, key)
        : undefined;
    return provider === undefined || node === undefined ? [] : [seedOf(node, provider)];
  });
}

/** Whether one of `seeds` that declares `keyword`, see `declaresKeyword()`, lies in `option`, an option of an
 * `anyOf`/`oneOf` list a plan merged, or in a subschema reached through it, as the steps the seed is scoped by say,
 * see `Scope`
 *
 * @param field - The graph and the seeds of the field
 * @param keyword - The keyword
 * @param option - The node of the option
 * @returns - Whether the option declares the keyword for the field
 */
export function declaredInOption<S extends StrictRJSFSchema = RJSFSchema>(
  { graph, seeds }: { readonly graph: SchemaGraph<S>; readonly seeds: readonly Seed[] },
  keyword: string,
  option: NodeId,
): boolean {
  return seeds.some(
    ({ node, scope }) =>
      scope !== undefined &&
      (scope.includes(`o${option}`) || scope.includes(`b${option}`)) &&
      declaresKeyword<S>(graph, node, keyword),
  );
}

/** The tuple `chain` declares, under `prefixItems` or a list `items`: its keyword, the keyword of the items past it,
 * its length and the scope it is declared in
 */
function tupleOf<S extends StrictRJSFSchema>(chain: Keywords<S>) {
  for (const [keyword, restKey] of [
    [PREFIX_ITEMS_KEY, ITEMS_KEY],
    [ITEMS_KEY, ADDITIONAL_ITEMS_KEY],
  ]) {
    const provider = chain.get(keyword);
    const tuple: unknown = provider && Reflect.get(provider.node.raw, keyword);
    if (Array.isArray(tuple)) {
      return { keyword, restKey, length: tuple.length, scope: provider?.scope ?? [] };
    }
  }
  return undefined;
}

/** Returns the seeds of the one `items` schema of a chain declaring no tuple, which describes every item, so each
 * position of another's tuple and the items past them, as `mergeBranchPair()` meets it there, else those of its
 * `otherwise` keyword
 */
function singleSeeds<S extends StrictRJSFSchema>(
  graph: SchemaGraph<S>,
  chain: Keywords<S>,
  otherwise?: string,
): Seed[] {
  const keyword = isObject(Reflect.get(chain.get(ITEMS_KEY)?.node.raw ?? {}, ITEMS_KEY)) ? ITEMS_KEY : otherwise;
  return keyword === undefined ? [] : seedsAt({ graph, chains: [chain] }, keyword);
}

/** Returns the seeds of the items past a tuple: what each chain declares for the items past its own, or for every item
 * where it declares no tuple. An `additionalItems` schema beside no `items` describes no item, and `mergeBranchPair()`
 * meets it with the tuple's only where it is a branch's merged over a tuple, see `mergeLevel()`: one declared beside
 * the branch, not in an `allOf` entry conjoined after it, or anywhere for a chosen option, merged over the whole field
 *
 * @param seeding - The array field's graph and chains
 * @returns - The seeds of an item past the tuple, in merge order
 */
export function restSeeds<S extends StrictRJSFSchema = RJSFSchema>({ graph, chains }: Seeding<S>): Seed[] {
  const tuples = chains.flatMap((chain) => tupleOf(chain) ?? []);
  const overTuple = (scope: Scope) =>
    scope.some((step, depth) => {
      const option = step.startsWith('o');
      return (
        (option || step.startsWith('b')) &&
        tuples.some(
          ({ scope: other }) =>
            !other.includes(step) &&
            (option ||
              (scope.slice(0, depth).every((at, index) => other[index] === at) && !other[depth]?.startsWith('a'))),
        )
      );
    });
  return chains.flatMap((chain) => {
    const tuple = tupleOf(chain);
    const lone = chain.get(ITEMS_KEY) === undefined ? chain.get(ADDITIONAL_ITEMS_KEY) : undefined;
    return tuple
      ? seedsAt({ graph, chains: [chain] }, tuple.restKey)
      : singleSeeds(
          graph,
          chain,
          lone && isSchemaObject(Reflect.get(lone.node.raw, ADDITIONAL_ITEMS_KEY)) && overTuple(lone.scope ?? [])
            ? ADDITIONAL_ITEMS_KEY
            : undefined,
        );
  });
}

/** Returns the seeds of a tuple's item at `index`: under `prefixItems`, or under `items` in a chain that holds a list
 * there, and past a chain's tuple what it declares for the items past it, as `mergeListsOver()` fills that position:
 * a branch's `unevaluatedItems` where it declares neither, and the field's own where only a parent's branch, one the
 * field's seeds are scoped by, reaches the position. A chain declaring no tuple seeds it by its one `items` schema
 *
 * @param seeding - The array field's graph, chains and seeds
 * @param index - The item's index
 * @param [chains=seeding.chains] - The chains to seed it from, among the field's
 * @returns - The item's seeds, in merge order
 */
export function tupleSeeds<S extends StrictRJSFSchema = RJSFSchema>(
  seeding: Seeding<S> & { readonly seeds: readonly Seed[] },
  index: number,
  chains = seeding.chains,
): Seed[] {
  const parentSteps = new Set(seeding.seeds.flatMap(({ scope }) => scope ?? []).filter((step) => step.startsWith('b')));
  const tuples = seeding.chains.flatMap((chain) => tupleOf(chain) ?? []);
  // A parent's step is a branch merged over the field only beside a tuple declared outside it, as `mergeSeeds()` merges
  const isBranch = (scope: Scope) =>
    scope.some(
      (step) => step.startsWith('b') && (!parentSteps.has(step) || tuples.some((other) => !other.scope.includes(step))),
    );
  const outside = (scope: Scope, other: Scope) => other.some((step) => parentSteps.has(step) && !scope.includes(step));
  // A tuple on the field itself that reaches the position evaluates it, as `mergeListsOver()` merges it in first
  const reachedFromParent = (scope: Scope) => {
    const reaching = tuples.filter((other) => index < other.length);
    return reaching.length > 0 && reaching.every((other) => outside(scope, other.scope));
  };
  // A branch inside a chain's own declaration is merged into it before it is met, so its tuple evaluates the position
  const evaluatedInside = (scope: Scope) =>
    tuples.some(
      (other) =>
        index < other.length &&
        other.scope.length > scope.length &&
        scope.every((step, at) => other.scope[at] === step) &&
        !outside(scope, other.scope),
    );
  return chains.flatMap((chain) => {
    const tuple = tupleOf(chain);
    if (tuple === undefined) {
      return singleSeeds(seeding.graph, chain);
    }
    const own = { graph: seeding.graph, chains: [chain] };
    if (index < tuple.length) {
      return seedsAt(own, tuple.keyword, String(index));
    }
    const unevaluated =
      chain.get(tuple.restKey) === undefined &&
      !evaluatedInside(tuple.scope) &&
      (isBranch(tuple.scope) || reachedFromParent(tuple.scope));
    return seedsAt(own, unevaluated ? UNEVALUATED_ITEMS_KEY : tuple.restKey);
  });
}

/** Whether `chain` gives the key `key` of its object a schema: a property, a pattern it matches or a schema under
 * `additionalProperties`, as `childSeeds()` reads them
 */
export function givesKey<S extends StrictRJSFSchema>(graph: SchemaGraph<S>, chain: Keywords<S>, key: string): boolean {
  const seeding = { graph, chains: [chain] };
  return (
    seedsAt<S>(seeding, PROPERTIES_KEY, key).length > 0 ||
    patternSeeds<S>(graph, chain, key).length > 0 ||
    seedsAt<S>(seeding, ADDITIONAL_PROPERTIES_KEY).some(({ node }) => graph.node(node).kind !== 'boolean')
  );
}

/** Returns the seeds of the patterns of `chain`'s `patternProperties` that `key` matches */
function patternSeeds<S extends StrictRJSFSchema>(graph: SchemaGraph<S>, chain: Keywords<S>, key: string): Seed[] {
  const provider = chain.get(PATTERN_PROPERTIES_KEY);
  return provider === undefined
    ? []
    : graph
        .subschemas(provider.node.id, PATTERN_PROPERTIES_KEY)
        .filter(([pattern]) => patternRegExp(pattern).test(key))
        .map(([, node]) => seedOf(node, provider));
}

/** Returns the seeds of the child of an object field at `key`, a key no chain declares a property for, and the
 * containment edge it is reached through. Each chain applies to the key as a schema does: through the patterns of its
 * own that the key matches, else through its `keyword`, so the `additionalProperties` of a chain whose patterns don't
 * match the key applies beside the patterns of another that do. An `unevaluatedProperties` applies to none that a
 * pattern of any chain matches, since that pattern evaluates it
 *
 * @param seeding - The object field's graph and chains
 * @param key - The child's key
 * @param [keyword=ADDITIONAL_PROPERTIES_KEY] - The keyword describing a key a chain's patterns don't match
 * @returns - The child's seeds, in merge order, and its edge: `patternKey` where a pattern matches the key
 */
export function extraKeySeeds<S extends StrictRJSFSchema = RJSFSchema>(
  { graph, chains }: Seeding<S>,
  key: string,
  keyword: typeof ADDITIONAL_PROPERTIES_KEY | typeof UNEVALUATED_PROPERTIES_KEY = ADDITIONAL_PROPERTIES_KEY,
): { seeds: readonly Seed[]; edge: 'patternKey' | 'additionalKey' } {
  const patterns = chains.map((chain) => patternSeeds(graph, chain, key));
  const patterned = patterns.some((matched) => matched.length > 0);
  // A key a pattern of any chain evaluates is one no `unevaluatedProperties` applies to
  const seeds = chains.flatMap((chain, index) =>
    patterns[index].length > 0 || (patterned && keyword === UNEVALUATED_PROPERTIES_KEY)
      ? patterns[index]
      : seedsAt({ graph, chains: [chain] }, keyword),
  );
  return { seeds, edge: patterned ? 'patternKey' : 'additionalKey' };
}

/** Returns the seeds of the child of an object field at `key`, and the containment edge it is reached through: a
 * declared property, merged with each pattern matching its name and each `additionalProperties` reading it; else the
 * seeds `extraKeySeeds()` gives an extra key
 *
 * @param seeding - The object field's graph and chains
 * @param key - The child's key
 * @returns - The child's seeds, in merge order, and its edge; for a declared property, whether patterns are merged
 *            in, and whether patterns or an `additionalProperties` read it or a key above it
 */
export function childSeeds<S extends StrictRJSFSchema = RJSFSchema>(
  seeding: Seeding<S> & { readonly seeds?: readonly Seed[] },
  key: string,
):
  | { seeds: readonly Seed[]; edge: 'property'; patterned: boolean; readBy: boolean }
  | { seeds: readonly Seed[]; edge: 'patternKey' | 'additionalKey' } {
  const declared = seedsAt(seeding, PROPERTIES_KEY, key);
  if (declared.length === 0) {
    return extraKeySeeds(seeding, key);
  }
  // Each chain applies to the key as a schema does: through its declaration, else its patterns the key matches, else
  // its `additionalProperties`: the object's own reads a key only a branch or an `allOf` entry declares, and a
  // branch's or an entry's reads each key of the object it doesn't declare itself. A chosen option's
  // `additionalProperties` reads no key the option doesn't declare, and none reads a key only options declare, as the
  // form renders an option's fields by the option alone. A declaration of `true` adds nothing, so where all are, the key
  // is read by the rest alone, their boolean `additionalProperties` with them: the object's own `false` rejects no key a
  // branch describes
  const { graph, chains } = seeding;
  const isTrue = ({ node }: Seed) => {
    const declaration = graph.node(node);
    return declaration.kind === 'boolean' && declaration.value;
  };
  const trueOnly = declared.every(isTrue);
  // An option's step is the field's own only where every seed of the field lies in that option: a field the object
  // declares beside it, as where retrieval merges the option beside `dependencies`, is no field of the option's
  const ownSteps = (seeding.seeds ?? []).map(({ scope }) => scope ?? []);
  const isOptionStep = (step: string) =>
    step.startsWith('o') && !(ownSteps.length > 0 && ownSteps.every((scope) => scope.includes(step)));
  const optionsOnly = declared.every(({ scope }) => scope?.some(isOptionStep));
  const patterns = chains.map((chain) => patternSeeds(graph, chain, key));
  const extra = chains.flatMap((chain, at) => {
    const provider = chain.get(ADDITIONAL_PROPERTIES_KEY);
    const applies = !optionsOnly && !provider?.scope?.some(isOptionStep);
    return patterns[at].length > 0 || !applies || seedsAt({ graph, chains: [chain] }, PROPERTIES_KEY, key).length > 0
      ? []
      : seedsAt({ graph, chains: [chain] }, ADDITIONAL_PROPERTIES_KEY).filter(
          (seed) => trueOnly || graph.node(seed.node).kind !== 'boolean',
        );
  });
  const rest = [...patterns.flat(), ...extra];
  const patterned = rest.length > extra.length;
  if (trueOnly && rest.length > 0) {
    return { seeds: rest, edge: 'property', patterned, readBy: true };
  }
  // The order is decided where a pattern or `additionalProperties` reads a key, and its seeds carry their tier down, so
  // a key below it is read by that order too
  const readBy = rest.length > 0 || declared.some(({ scope }) => scope?.some((step) => READ_BY_STEPS.includes(step)));
  // A declaration by name decides the key's annotations over a pattern, and a pattern over an `additionalProperties`,
  // a branch's as well as the field's own, see `Scope`
  const tier =
    (step: string) =>
    (seed: Seed): Seed => ({ ...seed, scope: [step, ...(seed.scope ?? [])] });
  return {
    seeds: [...declared, ...patterns.flat().map(tier(PATTERN_STEP)), ...extra.map(tier(EXTRA_STEP))],
    edge: 'property',
    patterned,
    readBy,
  };
}
