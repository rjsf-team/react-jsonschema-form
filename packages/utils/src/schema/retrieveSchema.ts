import {
  additionalPropertiesKeyword,
  additionalPropertiesKeywordName,
  allowsAdditionalProperties,
  conjoin,
  copyJoinedSchemas,
  getAdditionalPropertySchema,
  readsAbsentAsAllowed,
  withJoinedSchemas,
} from '../additionalPropertiesUtils.ts';
import {
  ADDITIONAL_PROPERTIES_KEY,
  ADDITIONAL_PROPERTY_FLAG,
  ALL_OF_KEY,
  ANY_OF_KEY,
  EXTRA_KEY_OPTION_KEY,
  EXTRA_KEYS_ELSEWHERE_FLAG,
  GUESSED_TYPE_FLAG,
  IF_KEY,
  ITEMS_KEY,
  ONE_OF_KEY,
  OPTION_VALUES_FLAG,
  PATTERN_PROPERTIES_KEY,
  PROPERTIES_KEY,
  REF_KEY,
  RJSF_PLAN_KEY,
  RJSF_REF_CYCLE_KEY,
  RJSF_REF_KEY,
  UNEVALUATED_ITEMS_KEY,
  UNEVALUATED_PROPERTIES_KEY,
} from '../constants.ts';
import constIsDataReference from '../constIsDataReference.ts';
import deepEquals from '../deepEquals.ts';
import getSchemaOwnTypes from '../getSchemaOwnTypes.ts';
import getSchemaType from '../getSchemaType.ts';
import getXxxOfOptions from '../getXxxOfOptions.ts';
import guessType from '../guessType.ts';
import hasSchemaMarker from '../hasSchemaMarker.ts';
import isConstantOptionList from '../isConstantOptionList.ts';
import isObject, { isSchemaObject } from '../isObject.ts';
import rendersOwnFieldBesideOption, { rendersOwnFieldBesideOwnOptions } from '../rendersOwnFieldBesideOption.ts';
import { DECLARED_ABOVE_KEY } from '../schemaMarkers.ts';
import setOwn from '../setOwn.ts';
import toConstant from '../toConstant.ts';
import type {
  CustomMergeAllOf,
  FormContextType,
  GenericObjectType,
  RJSFSchema,
  SchemaContext,
  StrictRJSFSchema,
  ValidatorType,
} from '../types.ts';
import { builtSources, firstMatchingOption } from './getFirstMatchingOption.ts';
import { carriedPlanOf, markHandedOut, isHandedOut, recordPlan, viewPlans } from './graph/handedOut.ts';
import KeyedMemo from './graph/keyedMemo.ts';
import buildPlan, {
  cachedPolicy,
  childSeeds,
  conjoinDefinition,
  extraKeySeeds,
  holdsFor,
  OPTION_PROPERTY_STEP,
  samePins,
  pinnedValues,
  pinsOf,
  conjunctionOf,
  refDefinition,
  seedsAt,
  restSeeds,
  tupleSeeds,
  withoutKeys,
} from './graph/mergePlan.ts';
import type { MergePlan, OptionRequest, PlanInput, PlanPolicy, Seed, Seeding } from './graph/mergePlan.ts';
import nodeOfSchema from './graph/nodeOfSchema.ts';
import parseSchemaGraph from './graph/parseSchemaGraph.ts';
import type { AdoptedSchema, NodeId, SchemaGraph } from './graph/parseSchemaGraph.ts';
import {
  childProvenance,
  copyProvenance,
  extendChain,
  extraKeyProvenance,
  provenanceOf,
  readProvenance,
  rootProvenance,
  stamp,
} from './graph/provenance.ts';
import type { GuardChain, Provenance } from './graph/provenance.ts';
import { childField, collapses, restartSeeds } from './graph/recursionRule.ts';
import type { ContainmentEdge, FieldPosition } from './graph/recursionRule.ts';
import { schemaFrom, schemaOfBoolean } from './graph/schemaFrom.ts';
import { writtenRef, WRITTEN_REF_KEY } from './graph/staticRefs.ts';
import { declaresProperties, pointerTo, scoringTarget, targetOf, withVariantId } from './graph/validationTargets.ts';
import {
  constrainsValue,
  DEPENDENCY_KEYWORDS,
  EXCLUDED_STUB_KEYWORDS,
  EXTRA_KEY_KEYWORDS,
  UNSTUBBABLE_KEYWORDS,
} from './schemaKeywords.ts';
import { ANNOTATION_KEYS } from './shallowAllOfMerge.ts';

/** Retrieves the schema of one field: the `schema` with its own `$ref`, `allOf`, `if`/`then`/`else`, `dependencies`
 * and patterns merged in for the `rawFormData`, and the extra keys of that data stubbed among its `properties`. The
 * schema is resolved one level at a time: a `$ref` under `properties`, `items` or an option is handed out as it stands,
 * for the caller to retrieve when it renders that subschema.
 *
 * Every subschema handed out carries where it came from, so retrieving it resolves it as the field it is. A recursive
 * `$ref` under `properties` is handed out flagged with `RJSF_REF_CYCLE_KEY`; `expandRefCycle()` expands such a field by
 * one level. Retrieving a schema this function returned gives the same schema back, and a schema
 * that carries nothing of the kind is resolved as a field of its own, from the top.
 *
 * A schema that is `false`, or a `$ref` to `false`, is read with a `not: {}`, which rejects every value, as a `then`,
 * an `else` or an `allOf` entry that is either is read.
 *
 * A `schema` the root does not hold is parsed once per content and kept for as long as the root, so one built from form
 * data keeps an entry for each distinct value until the root changes. Like the root, it must not be changed once handed
 * in: calls handed the same content share its result.
 *
 * @param context - The `SchemaContext` that will be forwarded to all the APIs
 * @param schema - The schema for which retrieving a schema is desired
 * @param [rootSchema={}] - The root schema that will be forwarded to all the APIs
 * @param [rawFormData] - The current formData, if any, to assist retrieving a schema
 * @param [resolveAnyOfOrOneOfRefs = false] - Optional flag indicating whether to resolve the `anyOf`/`oneOf` options
 *          too, each as `retrieveSchema()` resolves it
 * @param [selectedOption] - The index of the `anyOf`/`oneOf` option selected for the field, among the options of the
 *          keyword `getXxxOfKey()` reads. The extra keys of the data are then stubbed once for the field and that
 *          option together: a key the option declares is left to it, and any other key is described by both the
 *          field's and the option's extra-key keywords. Without it, the extra keys are stubbed for the field alone
 * @param [forValidation=false] - Whether the schema is resolved for validation, which keeps a draft-07
 *          `dependencies` entry's `anyOf`/`oneOf` under that keyword when no option applies
 * @returns - The schema having its conditions, additional properties, references and dependencies resolved
 */
export default function retrieveSchema<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(
  context: SchemaContext<S, F>,
  schema: S,
  rootSchema?: S,
  rawFormData?: T,
  resolveAnyOfOrOneOfRefs = false,
  selectedOption?: number,
  forValidation = false,
): S {
  if (!isObject(schema)) {
    // A field that is a boolean reaches here as one, though `S` can't say so
    const declared: unknown = schema;
    return schemaOfBoolean(declared !== false, schemaFrom(schema, {}));
  }
  const graph = parseSchemaGraph<S>(rootSchema ?? schemaFrom(schema, {}));
  return buildView<S, F>(
    context,
    graph,
    fieldOf<S>(graph, schema),
    rawFormData,
    resolveAnyOfOrOneOfRefs,
    undefined,
    selectedOption,
    undefined,
    forValidation,
  );
}

/** Returns the root `schema` was retrieved from, where `retrieveSchema()` handed `schema` out, as it stands, for the
 * root's own field, as a form validates its root resolved for its data. Its fields are those of the root, read for the
 * same data, so a validator naming the fields of its errors reads them in the root it checks against rather than in a
 * schema that changes with the data
 *
 * @param schema - The schema to check
 * @returns - The root, or undefined where `schema` isn't one handed out for a root's field
 */
export function retrievedRootOf<S extends StrictRJSFSchema = RJSFSchema>(schema: S): S | undefined {
  const provenance = provenanceOf<S>(schema);
  // A field with no parent is one `retrieveSchema()` was called for, which the root's field is where it is the root
  return provenance && !provenance.parent && isHandedOut(schema) && provenance.seeds[0].node === provenance.graph.root
    ? provenance.graph.rawRoot
    : undefined;
}

/** Whether `schema` merges subschemas of its own into itself for the data, as an `allOf`, an `if`'s `then` or `else`, or
 * an entry of one of the `DEPENDENCY_KEYWORDS` does
 */
export function mergesOwnSubschemas(schema: object): boolean {
  return [ALL_OF_KEY, IF_KEY, ...DEPENDENCY_KEYWORDS].some((keyword) => Object.hasOwn(schema, keyword));
}

/** Returns the schema a field offering options is asked whether it renders a field of its own beside them with (see
 * `rendersOwnFieldBesideOption()`): `field`, its options left out, with its `allOf`, `then`, `else` and `dependencies`
 * schemas merged for `formData`, since its `type` can come through any of them. A field naming one type already has
 * it, which none of them can change, so it is spared the merge and returned as it stands
 *
 * @param context - The `SchemaContext` to merge in
 * @param field - The field's schema without its `anyOf`/`oneOf`
 * @param rootSchema - The root schema
 * @param formData - The field's data
 * @returns - The schema to ask
 */
export function fieldTypeSchema<S extends StrictRJSFSchema, F extends FormContextType>(
  context: SchemaContext<S, F>,
  field: S,
  rootSchema: S,
  formData: unknown,
): S {
  return mergesOwnSubschemas(field) && typeof getSchemaType<S>(field) !== 'string'
    ? retrieveSchema<unknown, S, F>(context, field, rootSchema, formData)
    : field;
}

/** The keywords that merge a subschema in, hand one out, or stub the extra keys of the data */
const NON_LEAF_KEYWORDS: readonly string[] = [
  REF_KEY,
  ALL_OF_KEY,
  IF_KEY,
  ...DEPENDENCY_KEYWORDS,
  ANY_OF_KEY,
  ONE_OF_KEY,
  PROPERTIES_KEY,
  PATTERN_PROPERTIES_KEY,
  ADDITIONAL_PROPERTIES_KEY,
  UNEVALUATED_PROPERTIES_KEY,
  ITEMS_KEY,
  'prefixItems',
  'additionalItems',
];

/** Whether `schema` merges nothing and holds no subschemas, so that what it resolves to depends on nothing but itself
 *
 * @param schema - The schema to check
 * @returns - True when the schema holds none of the keywords that merge a subschema in, hand one out or stub the extra
 *          keys of the data
 */
export function isLeafSchema(schema: object): boolean {
  return !NON_LEAF_KEYWORDS.some((keyword) => Object.hasOwn(schema, keyword));
}

/** The keywords offering a field `anyOf`/`oneOf` options */
export const OPTION_KEYWORDS: readonly ('anyOf' | 'oneOf')[] = [ANY_OF_KEY, ONE_OF_KEY];

function handOut<S extends StrictRJSFSchema>(schema: S, provenance: Provenance<S>): S {
  const stamped = stamp(schema, provenance);
  // `recordPlan()` sets only the plan the view was merged from, not one a copy passed back in, or a schema written into
  // another root, carried through the spreads that built it
  Reflect.deleteProperty(stamped, RJSF_PLAN_KEY);
  markHandedOut(stamped);
  return stamped;
}

/** The subschema last handed out for a field as it stands, by the field's provenance */
const stubs = new WeakMap<object, { readonly value: unknown; readonly stub: object }>();

/** Returns `value`, the subschema of the field `provenance` describes, handed out as it stands. It depends on nothing
 * else, so the same object is handed out again while the field's subschema is the same, which spares the deep
 * comparison that would otherwise find a new copy equal on every render of its parent.
 */
function stubOf<S extends StrictRJSFSchema>(value: S, provenance: Provenance<S>): S {
  const cached = stubs.get(provenance);
  if (cached?.value === value && isSchemaObject<S>(cached.stub)) {
    return cached.stub;
  }
  const stub = handOut(value, provenance);
  stubs.set(provenance, { value, stub });
  return stub;
}

/** A view, the plan it was built from, and the checks that say whether it still holds for other data: one per property
 * whose own plan read its data, one per property built for its data, one for a selected option, which is retrieved for
 * the data, and one for an object taking extra keys, whose data held some or none. One whose extra keys or type are read
 * from the data is kept as what builds it for other data, the rest of it being the same
 */
interface MemoizedView {
  readonly view: object | ((data: unknown) => object);
  readonly plan: MergePlan;
  readonly holds: readonly ((data: unknown) => boolean)[];
}

/** Told the checks a view holds by, and whether it holds for any data its plan reads alike and its checks hold for:
 * how a view built for a property's data reports to the field holding it, see `buildView()`
 */
type OnBuilt = (holds: MemoizedView['holds'], kept: boolean) => void;

/** How many views a field keeps, one per way the data decides it. The rows of a list are mostly decided alike, but a
 * select retrieves its field once per option, and six independent `if`s can decide those 64 ways. A view dropped for
 * another is built again, and its whole list of options compared again, which is slow for a long list
 */
const KEPT_VIEWS = 64;

/** How many views a field keeps where checking one plans its properties, retrieves its option or matches the options of
 * its `dependencies` again for the data: with more, checking them costs more than building the view again does
 */
const KEPT_REPLANNED_VIEWS = 8;

/** The views each field was retrieved as last, by field, the plan a caller passed where it read data, context, whether
 * options are resolved, whether there is data, the option selected and what an absent `additionalProperties` means:
 * the one cache of retrieved views. A view is handed out again for data its plan reads as it read the data it was built
 * for (see `holdsFor()`), and for which each of its own checks holds: an object field's data is a new object on every
 * edit, and the rows of a list are mostly decided alike, so each is mostly a view kept. A property handed out as it
 * stands depends on its data only through whether it collapses, which is checked again against the data, so a caller
 * that mutates that data in place gets an answer for what the data holds now. A property built for its data, as one its
 * patterns are merged into is, holds where its own plan and checks hold for the value at its key, and a view whose
 * property is built for data it can't be kept for is not kept either.
 */
const views = new KeyedMemo<readonly MemoizedView[]>();

/** Returns the plan `view`, a schema `retrieveSchema()` handed out, was merged from: the nodes it merged, the options it
 * chose and the conditions it checked for the data it was retrieved for, which a walk of the data reads rather than
 * guessing at what retrieval merged
 *
 * @param view - The retrieved schema
 * @returns - Its plan, or undefined for a schema `retrieveSchema()` didn't build
 */
export function planOfView(view: object): MergePlan | undefined {
  return viewPlans.get(view);
}

/** The type each additional-property subschema names, its options resolved, by validator, `customMergeAllOf`, root and
 * subschema: it is read without the data, and the keys no pattern matches are all described by the one subschema, so
 * it is the same for every key and every edit
 */
const namedTypes = new KeyedMemo<string | undefined>();

/** Whether a field seeded by `seeds` merges nothing into its one subschema: a field that does, through a `$ref`, an
 * `allOf`, a condition, one of the `DEPENDENCY_KEYWORDS` or options, is the only kind the recursion rule can collapse
 */
function mergesNothing<S extends StrictRJSFSchema>(graph: SchemaGraph<S>, seeds: readonly Seed[]): boolean {
  const node = seeds.length === 1 ? graph.node(seeds[0].node) : undefined;
  return (
    node?.kind === 'schema' &&
    node.ref === undefined &&
    [ALL_OF_KEY, IF_KEY, ANY_OF_KEY, ONE_OF_KEY, ...DEPENDENCY_KEYWORDS].every(
      (keyword) => !Object.hasOwn(node.raw, keyword),
    )
  );
}

/** Retrieves the field `field` describes as `retrieveSchema()` retrieves a schema it handed out for that field: a schema
 * merged from declarations in several resources holds subschemas no graph holds, which retrieving it as a call root
 * would resolve against the root's base, where retrieving the field resolves each against its own resource
 *
 * @param context - The `SchemaContext` that will be forwarded to all the APIs
 * @param field - The provenance of the field
 * @param [data] - The field's data
 * @returns - The field's schema
 */
export function retrieveField<S extends StrictRJSFSchema, F extends FormContextType>(
  context: SchemaContext<S, F>,
  field: Provenance<S>,
  data?: unknown,
): S {
  return retrieveFieldFor<S, F>(context, parseSchemaGraph<S>(field.graph.rawRoot), field, data, data).schema;
}

/** `retrieveField()` with its conditions, `dependencies` and the options they bring decided by `depData`, with the plan
 * that decided them
 *
 * @param context - The `SchemaContext` that will be forwarded to all the APIs
 * @param root - The graph of the root the field is retrieved in
 * @param field - The provenance of the field
 * @param data - The field's data, whose extra keys are stubbed
 * @param depData - The data the field's conditions are checked against and its `dependencies` qualify against
 * @returns - The field's schema and the plan of the field it was merged from
 */
export function retrieveFieldFor<S extends StrictRJSFSchema, F extends FormContextType>(
  context: SchemaContext<S, F>,
  root: SchemaGraph<S>,
  field: Provenance<S>,
  data: unknown,
  depData: unknown,
): { schema: S; plan: MergePlan<S> } {
  const plan = planFieldFor<S, F>(context, root, field, data, depData);
  return { schema: buildView<S, F>(context, root, field, data, false, plan), plan };
}

/** The plan `retrieveFieldFor()` merges the field's schema from, for a caller that reads what the plan merged and not
 * the schema
 *
 * @param context - The `SchemaContext` that will be forwarded to all the APIs
 * @param root - The graph of the root the field is retrieved in
 * @param field - The provenance of the field
 * @param data - The field's data
 * @param depData - The data the field's conditions are checked against and its `dependencies` qualify against
 * @returns - The plan of the field
 */
function planFieldFor<S extends StrictRJSFSchema, F extends FormContextType>(
  context: SchemaContext<S, F>,
  root: SchemaGraph<S>,
  field: Provenance<S>,
  data: unknown,
  depData: unknown,
): MergePlan<S> {
  const { graph, seeds } = field;
  return buildPlan<S, F>({ context, graph, seeds, data, depData, policy: ownPolicy<S, F>(context, root, field) });
}

/** Returns the field `schema` is the schema of. An unstamped schema, or one stamped for another root, is a call root.
 * A copy of a handed-out schema, such as an option merged with what it inherits or a custom field's spread with a
 * keyword of its own, is planned from its own keywords, with the ref path and chain of the field it copies, and for an
 * option with what the field offering it declares of its `type`, see `Provenance.declared`. Restarting the ref path
 * would let a field that copies its schema at every level recurse without end. Only `expandRefCycle()` restarts them.
 *
 * @param graph - The graph of the current root
 * @param schema - The schema whose field is wanted
 * @returns - The provenance of the field
 */
export function fieldOf<S extends StrictRJSFSchema>(graph: SchemaGraph<S>, schema: S): Provenance<S> {
  const stamped = readProvenance<S>(schema, graph);
  if (stamped === undefined) {
    const adopted = graph.adopt(schema);
    return rootProvenance(adopted.graph, [{ node: adopted.node, refPath: [] }]);
  }
  if (isHandedOut(schema)) {
    return stamped;
  }
  const adopted = stamped.graph.adoptCopy(schema, stamped, stamped.seeds[0].node);
  const { chain, declared } = stamped;
  return copyProvenance(
    stamped,
    { seeds: [{ node: adopted.node, refPath: stamped.seeds[0].refPath }], chain, declared },
    adopted.graph,
  );
}

/** The node of the option `option` a plan's merged `keyword` list holds at `index`: the one a chain providing the list
 * holds there, which is the one parsed under the base of the resource that provider is in, since one object reached in
 * two resources is a node in each. An option no node holds, such as one of the cross product a merge makes of two
 * lists, is adopted, so that it is still handed out as an option of the field offering it, keeping the field's guard
 * chain: handed out as a schema of its own, a recursion through it would start afresh at every level. The merge makes
 * such an option anew for every plan, which the graph adopts once for what it holds, in the resource the lists merged
 * into it sit in, so that the `$ref`s it holds resolve where they were written. Where the field's declarations offer
 * lists under `keyword` in several resources it is adopted at the root's base, which is a known gap: that includes a
 * list the option the field chose replaced, so an option that option's own merge rebuilds in a resource of its own is
 * adopted at the root's base when the field offering the list it replaced sits in another.
 *
 * @param seeding - The graph and chains of the field offering the option
 * @param keyword - The keyword holding the list
 * @param index - The option's index in the list
 * @param option - The option
 * @returns - The option's node and the graph holding it
 */
export function optionNode<S extends StrictRJSFSchema>(
  seeding: Seeding<S>,
  keyword: string,
  index: number,
  option: S,
): AdoptedSchema<S> {
  const { graph, chains } = seeding;
  const provided = seedsAt(seeding, keyword, String(index)).find((seed) => {
    const node = graph.node(seed.node);
    return node.kind === 'schema' && node.raw === option;
  });
  const node = provided?.node ?? graph.byObject(option);
  if (node !== undefined) {
    return { graph, node };
  }
  const bases = new Set(chains.flatMap((chain) => chain.get(keyword)?.node.baseUri ?? []));
  return graph.adopt(option, bases.size === 1 ? [...bases][0] : undefined);
}

/** Returns the expansion of a field `retrieveSchema()` collapsed, flagging it with `RJSF_REF_CYCLE_KEY`: the field
 * resolved one level further, its seeds' ref paths and the guard chain its children are checked against restarted at
 * it, so its children collapse again at their next recurrence. The form expands the field at a path the user expanded
 * with this. A schema `retrieveSchema()` did not hand out is returned without the flag, as the call root it is.
 *
 * @param schema - The collapsed field's schema, as `retrieveSchema()` handed it out
 * @param rootSchema - The root schema it was handed out for
 * @returns - The schema to retrieve the expanded field from
 */
export function expandRefCycle<S extends StrictRJSFSchema = RJSFSchema>(schema: S, rootSchema: S): S {
  const stamped = readProvenance<S>(schema, parseSchemaGraph<S>(rootSchema));
  const expanded = withoutKeys(schema, RJSF_REF_CYCLE_KEY);
  return stamped === undefined
    ? expanded
    : handOut(expanded, childProvenance(stamped, { seeds: restartSeeds(stamped.seeds) }));
}

/** The policy views are planned with: every `allOf` is merged, and an option only of a list `OptionChoice.dependencies`
 * flags, beside `dependencies` or in a `dependencies` entry, the cases resolution merges the option the data matches
 * rather than leaving the choice to `MultiSchemaField`
 */
function renderPolicy<S extends StrictRJSFSchema, F extends FormContextType>(
  context: SchemaContext<S, F>,
  graph: SchemaGraph<S>,
  forValidation = false,
): PlanPolicy<S> {
  // A constant per setting, since this runs on every view retrieved
  return cachedPolicy<S>(
    context.validator,
    graph,
    `${RENDER_POLICY_KEYS[optionMatchKey(context)]}|${forValidation ? 'validation' : 'render'}`,
    () => {
      const matchContext = optionMatchContext(context);
      return {
        allOf: true,
        selectOption: (request) => dependencyOption(matchContext, request, request.depData),
        dependencyOptionsOnly: true,
        keepsUnmatchedDependencyLists: forValidation,
      };
    },
  );
}

/** The policy `field` itself is planned with: `renderPolicy()`, with what the field offering an option declares of its
 * `type`, see `Provenance.declared`
 */
function ownPolicy<S extends StrictRJSFSchema, F extends FormContextType>(
  context: SchemaContext<S, F>,
  graph: SchemaGraph<S>,
  { declared }: Provenance<S>,
  forValidation = false,
): PlanPolicy<S> {
  const policy = renderPolicy(context, graph, forValidation);
  return declared === undefined ? policy : { ...policy, declared };
}

/** The keys `renderPolicy()` caches its policy under, by `optionMatchKey()` */
const RENDER_POLICY_KEYS = { 'absent:true': 'render|absent:true', 'absent:false': 'render|absent:false' } as const;

/** The key naming, beside the validator, what `optionMatchContext()` keeps of a context, which a policy matching
 * `dependencies` options and `getClosestMatchingOption()`'s scores are cached under. A constant per setting, so asking
 * for it allocates nothing.
 *
 * @param context - The `SchemaContext` the policy is asked for in
 * @returns - The key of the context's `additionalPropertiesWhenAbsent`
 */
export function optionMatchKey<S extends StrictRJSFSchema, F extends FormContextType>(
  context: SchemaContext<S, F>,
): keyof typeof RENDER_POLICY_KEYS {
  return readsAbsentAsAllowed<S, F>(context) ? 'absent:true' : 'absent:false';
}

/** The part of a context a policy matches `dependencies` options with. A policy is cached across contexts, so it must
 * keep no more of the one it was made in than `optionMatchKey()` names beside the validator; a field kept here is named
 * there too.
 *
 * @param context - The `SchemaContext` the policy is asked for in
 * @returns - The context options are matched in
 */
export function optionMatchContext<S extends StrictRJSFSchema, F extends FormContextType>({
  validator,
  additionalPropertiesWhenAbsent,
}: SchemaContext<S, F>): SchemaContext<S, F> {
  return { validator, additionalPropertiesWhenAbsent };
}

/** Returns the option that `data` matches first of a list `OptionChoice.dependencies` flags: one beside
 * `dependencies`, or a `dependencies` entry's `anyOf`, or its `oneOf` no option of which declares the entry's key. That
 * option is merged into the schema rather than left to `MultiSchemaField` to choose; none for any other list
 *
 * @param context - The `SchemaContext` the options are matched in
 * @param request - The option list the plan met
 * @param data - The data the option is matched against
 * @returns - The index of the matching option, or undefined
 */
export function dependencyOption<S extends StrictRJSFSchema, F extends FormContextType>(
  context: SchemaContext<S, F>,
  { graph, options, dependencies, discriminator }: OptionRequest<S>,
  data: unknown,
): number | undefined {
  if (!dependencies || options.length === 0) {
    return undefined;
  }
  return firstMatchingOption<S, F>(
    context,
    data,
    options.map((node) => ({ graph, node })),
    discriminator,
  );
}

/** Returns the schema a validator checks `schema` with as the subschema it stands for: a `{ $ref }` naming its place in
 * `rootSchema`, which the validator resolves against the root it is handed, or, for a schema with no
 * place there, the schema itself under an `$id` derived from its own, which a validator reads a
 * `$ref` that is only a fragment against the root under, as it reads every one it is handed. A schema
 * `retrieveSchema()` handed out from one subschema stands for it, so it is checked as JSON Schema reads that subschema
 * rather than as the form merged it; one merged from several is checked as merged.
 *
 * @param schema - The schema to check data against
 * @param rootSchema - The root schema it belongs to
 * @returns - The schema to hand the validator
 */
export function getValidationTarget<S extends StrictRJSFSchema = RJSFSchema>(schema: S, rootSchema: S): S {
  const { graph, node } = nodeOfSchema<S>(schema, rootSchema);
  return pointerTo<S>(graph, node) ?? withVariantId<S>(schema);
}

/** Returns the schema `getFirstMatchingOption()` scores `schema` with as an `anyOf`/`oneOf` option: its place in
 * `rootSchema`, or a copy without the `required` lists and `dependencies` names in its scope where it states any, so
 * data that has yet to fill in a key the option requires still matches it. An option declaring no `properties` keeps its
 * `required`s, which are what it is chosen by. A precompiled validator holds a function for it wherever the root holds
 * the schema as an option.
 *
 * @param schema - The option to score data against
 * @param rootSchema - The root schema it belongs to
 * @returns - The schema to hand the validator
 */
export function getScoringTarget<S extends StrictRJSFSchema = RJSFSchema>(schema: S, rootSchema: S): S {
  const { graph, node } = nodeOfSchema<S>(schema, rootSchema);
  return scoringTarget<S>(graph, node);
}

/** Returns whether `data` meets `option`, an `anyOf`/`oneOf` option as `retrieveSchema()` hands it out, as
 * `getFirstMatchingOption()` checks it: an option a merge of lists built, or a closing `unevaluatedProperties: false`
 * closed, is checked against each written option it stands for, since a precompiled validator compiled those but not
 * the option, which has no place in `rootSchema`. Any other option is checked as `getValidationTarget()` names it, or
 * with `scoring` as `getScoringTarget()` does
 *
 * @param validator - The validator to check `data` with
 * @param option - The option
 * @param data - The data to check
 * @param rootSchema - The root schema the option belongs to
 * @param [scoring=false] - Whether the option is read as scored rather than as validated
 * @returns - Whether `data` meets the option
 */
export function isValidOption<S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>(
  validator: ValidatorType<S, F>,
  option: S,
  data: unknown,
  rootSchema: S,
  scoring = false,
): boolean {
  const adopted = nodeOfSchema<S>(option, rootSchema);
  const sources = builtSources<S>(adopted);
  if (sources === undefined) {
    const target = scoring ? getScoringTarget<S>(option, rootSchema) : getValidationTarget<S>(option, rootSchema);
    return validator.isValid(target, data, rootSchema);
  }
  // Each source is scored with its `required`s loosened where the merged option declares `properties`, as
  // `optionMatches()` scores it
  const looseRequired = sources.length > 1 && declaresProperties<S>(adopted.graph, adopted.node);
  return sources.every((source) =>
    typeof source === 'boolean'
      ? source
      : validator.isValid(
          scoring ? scoringTarget<S>(source.graph, source.node, looseRequired) : targetOf<S>(source.graph, source.node),
          data,
          rootSchema,
        ),
  );
}

/** Returns the node of `schema` that declares its own `$ref`, and the graph it is a node of
 *
 * @param rootGraph - The graph of the root schema
 * @param schema - A schema holding the `$ref`
 * @param ref - Its `$ref`
 * @returns - The graph and the id of the node declaring the `$ref`
 */
function ownRefNode<S extends StrictRJSFSchema>(rootGraph: SchemaGraph<S>, schema: S, ref: string) {
  const { graph, seeds } = fieldOf<S>(rootGraph, schema);
  // A stub merged from several declarations names the `$ref` of one of them, which is resolved from that one's node
  /* v8 ignore next -- a schema no seed declares the `$ref` of is adopted as a node of its own, which declares it */
  return { graph, id: (declaringSeed(graph, seeds, ref) ?? seeds[0]).node };
}

/** A schema's own `$ref` resolved, as `resolveOwnRef()` returns it, with the subschema the reference names */
interface ResolvedOwnRef<S extends StrictRJSFSchema = RJSFSchema> {
  /** The schema with its own `$ref` resolved, or the schema itself when it holds none */
  readonly resolved: S;
  /** The subschema the `$ref` names, as the root holds it: the same object for every reference to it, from the root or
   * from a schema adopted beside it, which is how option scoring counts a definition once. Undefined for a schema
   * with no `$ref` or one naming a boolean.
   */
  readonly target: object | undefined;
}

/** A schema's own `$ref` as `findOwnRef()` finds it: resolved, or, for a reference that resolves to nothing or a chain
 * of references that loops, the `error` `resolveOwnRef()` throws for it
 */
type OwnRef<S extends StrictRJSFSchema = RJSFSchema> = ResolvedOwnRef<S> | { readonly error: string };

/** The references `findOwnRef()` resolved, by graph, `customMergeAllOf` and the schema holding the reference, and
 * those `resolveMergedOwnRef()` resolved, by graph, `customMergeAllOf`, the node declaring the reference and the schema
 * holding it
 */
// oxlint-disable-next-line typescript/no-unnecessary-type-arguments -- the widest schema type, which `RJSFSchema` equals only while it stays an alias
const ownRefs = new KeyedMemo<ResolvedOwnRef<StrictRJSFSchema>>();

/** Returns a schema's own `$ref` resolved and marked with it, as a schema an option's `$ref` stands for is scored and
 * validated: the definition overridden by the keywords beside the reference where those only annotate, and otherwise
 * the `allOf` of them and of the definition merged, as the form reads it, by the `customMergeAllOf` the form renders
 * with, so that scoring, constant options and the `ui:definitions` walk read the keywords of both sides as the field
 * renders them. The reference is resolved through the schema graph, from where the schema sits in the root, as the form
 * resolves it. Only that reference is followed: the validator follows those below it against the root schema. The
 * result is made once per schema and merge, and shared, so that a memo keyed on it hits across calls, and a caller
 * copies it rather than changing it.
 *
 * A reference that resolves to nothing, or a chain of references that loops, is answered with the error resolving it
 * throws rather than thrown, for a reader such as option scoring, to which such an `allOf` entry says nothing.
 *
 * @param schema - The schema whose own `$ref` is to be resolved
 * @param rootSchema - The root schema the reference names a definition of
 * @param [customMergeAllOf] - The merge of the context the form renders with, if it has one
 * @returns - The schema with its own reference resolved and the subschema it names, or the error for a reference
 *          that cannot be resolved
 */
function findOwnRef<S extends StrictRJSFSchema = RJSFSchema>(
  schema: S,
  rootSchema: S,
  customMergeAllOf?: CustomMergeAllOf<S>,
): OwnRef<S> {
  const ref = schema[REF_KEY];
  if (typeof ref !== 'string') {
    return { resolved: schema, target: undefined };
  }
  const rootGraph = parseSchemaGraph<S>(rootSchema);
  const keys = [rootGraph, customMergeAllOf, schema];
  const known = ownRefs.peek(keys);
  if (known !== undefined && isSchemaObject<S>(known.resolved)) {
    return { resolved: known.resolved, target: known.target };
  }
  const { graph, id } = ownRefNode<S>(rootGraph, schema, ref);
  const found = ownRefAt<S>(graph, id, schema, customMergeAllOf);
  if (!('error' in found)) {
    ownRefs.set(keys, found);
  }
  return found;
}

/** Returns the own `$ref` of `schema` resolved from the node `id` declaring it, as `findOwnRef()` answers it */
function ownRefAt<S extends StrictRJSFSchema>(
  graph: SchemaGraph<S>,
  id: NodeId,
  schema: S,
  customMergeAllOf: CustomMergeAllOf<S> | undefined,
): OwnRef<S> {
  const node = graph.node(id);
  /* v8 ignore next -- the node declares the `$ref`, so it is a schema node holding the node the `$ref` resolves to */
  const target = node.kind === 'schema' && node.ref !== undefined ? graph.node(node.ref) : undefined;
  // The graph points a `$ref` whose chain ends at nothing or loops at an invalid node, which every resolution of the
  // reference would throw on
  if (target?.kind === 'invalid') {
    return { error: target.message };
  }
  const definition = refDefinition<S>(graph, id, customMergeAllOf);
  const siblings = withoutKeys(schema, REF_KEY, WRITTEN_REF_KEY);
  const name = writtenRef(schema);
  const resolved: S =
    conjunctionOf<S>(graph, id) === undefined
      ? { ...definition, ...siblings, [RJSF_REF_KEY]: name }
      : { ...conjoinDefinition(schema, siblings, definition, customMergeAllOf), [RJSF_REF_KEY]: name };
  return { resolved, target: target?.kind === 'schema' ? target.raw : undefined };
}

/** Returns a schema's own `$ref` as `findOwnRef()` resolves it, throwing for one it cannot resolve
 *
 * @param schema - The schema whose own `$ref` is to be resolved
 * @param rootSchema - The root schema the reference names a definition of
 * @param [customMergeAllOf] - The merge of the context the form renders with, if it has one
 * @returns - The schema with its own reference resolved and the subschema it names
 * @throws - An error for a reference that resolves to nothing or a chain of references that loops
 */
function requireOwnRef<S extends StrictRJSFSchema = RJSFSchema>(
  schema: S,
  rootSchema: S,
  customMergeAllOf?: CustomMergeAllOf<S>,
): ResolvedOwnRef<S> {
  return required<S>(findOwnRef<S>(schema, rootSchema, customMergeAllOf));
}

/** Returns a resolved own `$ref`, throwing the error of one that cannot be resolved */
function required<S extends StrictRJSFSchema>(own: OwnRef<S>): ResolvedOwnRef<S> {
  if ('error' in own) {
    throw new Error(own.error);
  }
  return own;
}

/** Returns a schema's own `$ref` resolved and marked with it, as `findOwnRef()` resolves it
 *
 * @param schema - The schema whose own `$ref` is to be resolved
 * @param rootSchema - The root schema the reference names a definition of
 * @param [customMergeAllOf] - The merge of the context the form renders with, if it has one
 * @returns - The schema with its own reference resolved, or the schema itself when it holds none
 * @throws - An error for a reference that resolves to nothing or a chain of references that loops
 */
export function resolveOwnRef<S extends StrictRJSFSchema = RJSFSchema>(
  schema: S,
  rootSchema: S,
  customMergeAllOf?: CustomMergeAllOf<S>,
): S {
  return requireOwnRef<S>(schema, rootSchema, customMergeAllOf).resolved;
}

/** Returns whether the own `$ref` of `schema` names a definition under `rootSchema`, so that `resolveOwnRef()` resolves
 * it rather than throwing: a schema written for another root can hold a reference that names nothing under this one
 *
 * @param schema - The schema whose own `$ref` is looked up
 * @param rootSchema - The root schema the reference is looked up in
 * @returns - False for a reference that resolves to nothing or a chain of references that loops, and true otherwise
 */
export function ownRefResolves<S extends StrictRJSFSchema = RJSFSchema>(schema: S, rootSchema: S): boolean {
  return !('error' in findOwnRef<S>(schema, rootSchema));
}

/** Returns the own `$ref` of `schema`, a schema merged from the subschemas `seeds` seed, resolved as `resolveOwnRef()`
 * resolves it, from the seed declaring it. The merge is an object no graph holds, which `resolveOwnRef()` would read as
 * a call root, its `$ref` resolved against the root, where one written in a resource of its own resolves against that
 * resource. A `$ref` none of the seeds declares is resolved as `resolveOwnRef()` resolves it.
 *
 * @param graph - The graph holding the seeds
 * @param seeds - The seeds of the field `schema` is the merged schema of
 * @param schema - The merged schema whose own `$ref` is to be resolved
 * @param [customMergeAllOf] - The merge of the context the form renders with, if it has one
 * @returns - The schema with its own reference resolved, or the schema itself when it holds none
 * @throws - An error for a reference that resolves to nothing or a chain of references that loops
 */
export function resolveMergedOwnRef<S extends StrictRJSFSchema = RJSFSchema>(
  graph: SchemaGraph<S>,
  seeds: readonly Seed[],
  schema: S,
  customMergeAllOf?: CustomMergeAllOf<S>,
): S {
  const ref = schema[REF_KEY];
  if (typeof ref !== 'string') {
    return schema;
  }
  const declaring = declaringSeed(graph, seeds, ref);
  if (declaring === undefined) {
    return resolveOwnRef<S>(schema, graph.rawRoot, customMergeAllOf);
  }
  const keys = [graph, customMergeAllOf, declaring.node, schema];
  const known = ownRefs.peek(keys);
  if (known !== undefined && isSchemaObject<S>(known.resolved)) {
    return known.resolved;
  }
  const found = required<S>(ownRefAt<S>(graph, declaring.node, schema, customMergeAllOf));
  ownRefs.set(keys, found);
  return found.resolved;
}

/** Returns the seed declaring `ref`, the own `$ref` of a schema merged from several declarations
 *
 * @param graph - The graph holding the seeds
 * @param seeds - The seeds of the field the schema is the merged schema of
 * @param ref - The `$ref` as the schema holds it
 * @returns - The seed whose subschema writes that `$ref`, if one does
 */
export function declaringSeed<S extends StrictRJSFSchema>(
  graph: SchemaGraph<S>,
  seeds: readonly Seed[],
  ref: string,
): Seed | undefined {
  return seeds.find(({ node }) => {
    const seed = graph.node(node);
    return seed.kind === 'schema' && seed.raw[REF_KEY] === ref;
  });
}

/** Whether an option's plan adds nothing to the plan of the field offering it, beyond the option's own `$ref` */
function addsNothing<S extends StrictRJSFSchema>(
  plan: MergePlan<S>,
  field: Provenance<S>,
  offered: ReadonlySet<NodeId>,
): boolean {
  const [seed] = field.seeds;
  const seedNode = field.graph.node(seed.node);
  return [...plan.set].every(
    (node) => offered.has(node) || (node === seed.node && seedNode.kind === 'schema' && seedNode.pureRef),
  );
}

function valueOf(data: unknown, key: string): unknown {
  return isObject(data) && Object.hasOwn(data, key) ? data[key] : undefined;
}

/** The check that a memoized view still holds for data whose `key` property collapses as it did when the view was
 * built. It is built outside `buildView()` because a closure created there would share that call's scope, and so keep
 * its data and merged schema alive for as long as the view is memoized.
 *
 * @param input - What the property's plan is built from, but its data
 * @param key - The property's name
 * @param position - Where the property sits, which decides whether its plan collapses
 * @param collapsed - Whether the property collapsed for the data the view was built for
 * @returns - The check, which takes the object's data
 */
function collapsesAsBefore<S extends StrictRJSFSchema, F extends FormContextType>(
  input: PlanInput<S, F>,
  key: string,
  position: FieldPosition,
  collapsed: boolean,
): (data: unknown) => boolean {
  return (data) => collapses(input.graph, buildPlan({ ...input, data: valueOf(data, key) }), position) === collapsed;
}

/** The check that a memoized view still holds for data that holds a value at `key`, or none, as the data the view was
 * built for did, which decides whether the field meets a `false` the shown option sets the property to (see
 * `optionPropertySeeds()`). Built outside `buildView()` for the reason `collapsesAsBefore()` is.
 *
 * @param key - The property's name
 * @param held - Whether the data the view was built for held a value at `key`
 * @returns - The check, which takes the object's data
 */
function holdsValueAsBefore(key: string, held: boolean): (data: unknown) => boolean {
  return (data) => (valueOf(data, key) !== undefined) === held;
}

/** The check that a memoized view still holds for data whose `key` property is built as the property view built for
 * the data the view was built for. Built outside `buildView()` for the reason `collapsesAsBefore()` is.
 *
 * @param plan - The property's plan for the data the view was built for
 * @param key - The property's name
 * @param propertyHolds - The property view's own checks
 * @returns - The check, which takes the object's data
 */
function propertyHoldsAsBefore<S extends StrictRJSFSchema>(
  plan: MergePlan<S>,
  key: string,
  propertyHolds: MemoizedView['holds'],
): (data: unknown) => boolean {
  return (data) => {
    const own = valueOf(data, key);
    return holdsFor(plan, own, own) && propertyHolds.every((holdsToo) => holdsToo(own));
  };
}

/** The check that a memoized view still holds for data its selected option is retrieved for as the same view, since
 * the option's extra-key keywords are joined in as it is retrieved for the data. Built outside `buildView()` for the
 * reason `collapsesAsBefore()` is.
 *
 * @param context - The context the option is retrieved in
 * @param selected - The selected option
 * @param rootSchema - The root schema
 * @param retrieved - The option's view for the data the view was built for
 * @returns - The check, which takes the field's data
 */
function optionAsBefore<S extends StrictRJSFSchema, F extends FormContextType>(
  context: SchemaContext<S, F>,
  selected: S,
  rootSchema: S,
  retrieved: S,
): (data: unknown) => boolean {
  return (data) => retrieveSchema<unknown, S, F>(context, selected, rootSchema, data) === retrieved;
}

/** The options of a select `schema` offers through `$ref`s, each with its own reference resolved: where every option
 * resolves to a constant, a select renders no field for them, so its readers take the constants as the view holds
 * them rather than retrieving each. A reference that names nothing is left for the field retrieving that option to
 * report
 *
 * @param schema - The view's merged schema
 * @param rootSchema - The root schema the references name definitions of
 * @returns - The keyword and the resolved options, or undefined where they are not such a select's
 */
function resolvedConstantOptions<S extends StrictRJSFSchema>(
  schema: S,
  rootSchema: S,
): { key: 'anyOf' | 'oneOf'; options: S[] } | undefined {
  const xxxOf = getXxxOfOptions<S>(schema);
  const refs = xxxOf?.options.filter((option) => isSchemaObject<S>(option) && typeof option[REF_KEY] === 'string');
  if (!xxxOf || !refs?.length || !refs.every((option) => ownRefResolves<S>(option, rootSchema))) {
    return undefined;
  }
  const options = xxxOf.options.map((option) =>
    isSchemaObject<S>(option) ? resolveOwnRef<S>(option, rootSchema) : option,
  );
  // A `$data` option is no constant, see `isConstant()`, but leaves the choice to the user as one does, as
  // `resolveConstantOptions()` reads it
  return isConstantOptionList<S>(
    options.filter((option) => !(isSchemaObject<S>(option) && constIsDataReference<S>(option))),
    schema,
  )
    ? { key: xxxOf.key, options }
    : undefined;
}

/** The check that a memoized view still holds for data whether it holds an extra key as the data the view was built for
 * did. Built outside `buildView()` for the reason `collapsesAsBefore()` is.
 *
 * @param holdsNoExtraKey - Whether data holds no extra key, see `holdsNoExtraKeyOf()`
 * @param heldNone - Whether the data the view was built for held none
 * @returns - The check, which takes the object's data
 */
function extraKeysAsBefore(holdsNoExtraKey: (data: unknown) => boolean, heldNone: boolean): (data: unknown) => boolean {
  return (data) => holdsNoExtraKey(data) === heldNone;
}

/** Returns what finishes a field's view for its data, from what `buildView()` merged: it stubs the extra keys the data
 * holds, and types an extra key by its data. Built outside `buildView()` for the reason `collapsesAsBefore()` is.
 *
 * @param context - The context the view is built in
 * @param field - The field
 * @param plan - The plan the view is built from
 * @param merged - The field's schema without the stubs
 * @param fieldSchema - `merged` with the option's extra-key keywords joined to its own
 * @param [holdsNoExtraKey] - For a field that stubs its extra keys, whether data holds none, see `holdsNoExtraKeyOf()`
 * @param [option] - The option selected beside the schema
 * @param [optionPath] - Where that option is listed, as `oneOf[0]`
 * @returns - The function, which takes the field's data and returns its view
 */
function viewFinisher<S extends StrictRJSFSchema, F extends FormContextType>(
  context: SchemaContext<S, F>,
  field: Provenance<S>,
  plan: MergePlan<S>,
  merged: S,
  fieldSchema: S,
  holdsNoExtraKey?: (data: unknown) => boolean,
  option?: S,
  optionPath?: string,
  forValidation = false,
): (data: unknown) => S {
  const { graph } = field;
  const describesExtraKeys = (schema: S) => EXTRA_KEY_KEYWORDS.some((keyword) => Object.hasOwn(schema, keyword));
  const optionDescribesKeys = option !== undefined && describesExtraKeys(option);
  // Where the field declares no extra-key keyword and the selected option does, only the option's describe the keys the
  // field renders
  const extraKeyOption = optionDescribesKeys && !describesExtraKeys(merged) ? optionPath : undefined;
  return (data) => {
    const stubbed =
      holdsNoExtraKey && !forValidation
        ? stubExistingAdditionalProperties<unknown, S, F>(context, merged, graph.rawRoot, data, option, extraKeyOption)
        : fieldSchema;
    if (holdsNoExtraKey && !optionDescribesKeys && !holdsNoExtraKey(data)) {
      const extraKeyword = additionalPropertiesKeywordName<S>(merged);
      // `stubExistingAdditionalProperties()` always sets the stubs' `properties`
      const keyStubs = stubbed.properties as GenericObjectType;
      for (const [key, stub] of Object.entries(keyStubs)) {
        const keySeeds =
          isSchemaObject<S>(stub) &&
          hasSchemaMarker(stub, ADDITIONAL_PROPERTY_FLAG) &&
          extraKeySeeds(plan, key, extraKeyword);
        // An extra key a parent's `then`, `else` or `dependencies` describes too is merged from its declarations, as a
        // property is, rather than from the parent's merge of them, which reads a `$ref` as written. It is handed out
        // with their provenance, as a property is, so it is merged only when it is retrieved
        if (keySeeds && keySeeds.seeds.some(({ scope }) => scope?.some((step) => step.startsWith('b')))) {
          // The data drives a field at an extra key, so its guard chain starts anew, see `childField()`
          const seeds = restartSeeds(keySeeds.seeds);
          setOwn(keyStubs, key, handOut(stub, childProvenance(field, { seeds, extraKey: true })));
        }
      }
    }
    // An extra key retrieved from its declarations is typed and flagged as its stub is
    const keyView = field.extraKey
      ? stubSchemaForSubSchema<S>(stubbed, data, additionalTypeOf<S, F>(context, graph.rawRoot))
      : stubbed;
    if (field.extraKey) {
      Reflect.set(keyView, ADDITIONAL_PROPERTY_FLAG, true);
    }
    const view = handOut(keyView, field);
    recordPlan(view, plan);
    return view;
  };
}

function buildView<S extends StrictRJSFSchema, F extends FormContextType>(
  context: SchemaContext<S, F>,
  root: SchemaGraph<S>,
  field: Provenance<S>,
  data: unknown,
  resolveOptions: boolean,
  planned?: MergePlan<S>,
  selectedOption?: number,
  onBuilt?: OnBuilt,
  forValidation = false,
): S {
  const { graph, seeds } = field;
  // An option is retrieved as part of the field offering it, so an empty field's option takes neither branch of its
  // `if`s, as the field does. Its properties are fields of their own, planned with their own types
  const policy = renderPolicy(context, root, forValidation);
  const planOf = (seedsToPlan: readonly Seed[], dataToPlan: unknown, planGraph = graph) =>
    buildPlan({ context, graph: planGraph, seeds: seedsToPlan, data: dataToPlan, policy });
  const seedNode = graph.node(seeds[0].node);
  // A field that merges nothing and holds no subschemas never calls `customMergeAllOf` and holds no condition an empty
  // field skips, so its view is kept whatever those are. That is checked only beside a `customMergeAllOf`, which a
  // caller may write inline and so pass anew on every render, since the check costs more than finding a kept view
  const simple =
    context.customMergeAllOf !== undefined &&
    seeds.length === 1 &&
    seedNode.kind === 'schema' &&
    isLeafSchema(seedNode.raw);
  // Keyed on what an absent `additionalProperties` means too, which decides whether the view stubs its extra keys. A
  // plan the caller made, whose conditions may have been decided by other data, decides the view itself. One that read
  // no data is the plan this call would build, so the view is shared with the calls that pass none
  const callerPlan = planned?.readsData ? planned : undefined;
  const viewKey = [
    field,
    callerPlan,
    context.validator,
    simple || context.customMergeAllOf,
    resolveOptions,
    simple || data === undefined,
    selectedOption,
    forValidation,
    readsAbsentAsAllowed<S, F>(context),
  ];
  const kept = views.peek(viewKey) ?? [];
  const memoized = kept.find(
    (entry) =>
      (callerPlan !== undefined || holdsFor(entry.plan, data, data)) && entry.holds.every((holdsToo) => holdsToo(data)),
  );
  if (memoized) {
    const { view, holds } = memoized;
    const rebuilt = typeof view === 'function';
    onBuilt?.(holds, !rebuilt);
    return (rebuilt ? view(data) : view) as S;
  }
  const plan =
    planned ?? buildPlan({ context, graph, seeds, data, policy: ownPolicy(context, root, field, forValidation) });
  const holds: ((dataToCheck: unknown) => boolean)[] = [];
  // Whether each property built for its data holds for other data its checks hold for
  let keepsProperties = true;
  if (field.optionOf !== undefined && seedNode.kind === 'schema' && addsNothing(plan, field, field.optionOf.set)) {
    // An option such as a `$ref` back to the schema offering it: merged in, it would render that schema again inside
    // itself, without end. It holds for any data its plan reads alike, as a view built in full does
    const asWritten = handOut(withoutKeys(seedNode.raw, REF_KEY), field);
    recordPlan(asWritten, plan);
    views.set(viewKey, [{ view: asWritten, plan, holds }, ...kept.slice(0, KEPT_VIEWS - 1)]);
    onBuilt?.(holds, true);
    return asWritten;
  }
  const merged = withoutKeys(plan.schema, RJSF_REF_CYCLE_KEY);
  // An option merged in is the one the data matches, so the choice it was is not offered again, unless the option
  // declares options of its own, and an empty list beside `dependencies` offers no choice to merge one from
  for (const { keyword, list, options, dependencies, selected } of plan.choices) {
    if (list === merged[keyword] && (selected !== undefined || (dependencies && options.length === 0))) {
      Reflect.deleteProperty(merged, keyword);
    }
  }
  let extended: GuardChain | undefined;
  const extendedChain = () => {
    extended ??= extendChain(graph, field.chain, plan.setKey);
    return extended;
  };
  const child = (seedsOfChild: readonly Seed[], edge: ContainmentEdge, inData: boolean, childGraph = graph) => {
    const next = childField(extendedChain, { seeds: seedsOfChild, edge, inData });
    return {
      next,
      provenance: childProvenance(field, { seeds: next.seeds, chain: next.chain }, childGraph),
    };
  };
  // A subschema already handed out was decided where it was handed out, and a stub for an extra key is a field of its
  // own
  const isDecided = (value: object) =>
    readProvenance(value, root) !== undefined || hasSchemaMarker(value, ADDITIONAL_PROPERTY_FLAG);
  const optionSeedsAt = optionPropertySeeds<S, F>(context, plan, merged, data, selectedOption, policy);
  const { properties } = merged;
  if (PROPERTIES_KEY in merged && !isObject(properties)) {
    // `properties` that holds no subschemas declares none
    Reflect.set(merged, PROPERTIES_KEY, {});
  } else if (isObject(properties)) {
    const entries = Object.entries(properties).map(([key, value]): [string, unknown] => {
      if (isObject(value) && isDecided(value)) {
        return [key, value];
      }
      const found = childSeeds(plan, key);
      if (found.edge !== 'property') {
        return [key, value];
      }
      // A property its patterns are merged into is not the subschema it was declared as, so it is handed out merged
      const { edge, patterned } = found;
      const shared = optionSeedsAt?.(key, (held) => holds.push(holdsValueAsBefore(key, held)));
      const keyGraph = shared?.graph ?? graph;
      const propertySeeds = shared ? [...found.seeds, ...shared.seeds] : found.seeds;
      // One an `additionalProperties` reads, or one below a key a pattern or `additionalProperties` reads, holds the
      // annotations of its own merge, where a declaration of the key decides them over those schemas. A declaration
      // of `true` decides nothing there, so the key is handed out as what reads it, as the defaults fill it
      const readBy = !patterned && found.readBy;
      const annotated = readBy && isSchemaObject<S>(value);
      // A `true` the option shown beside the object declares too is met with the option's declaration, which
      // `MultiSchemaField` leaves out of the option's field
      if (!patterned && !annotated && !((readBy || shared) && value === true)) {
        if (!isSchemaObject<S>(value)) {
          return [key, value];
        }
        if (!forValidation && mergesNothing(keyGraph, propertySeeds)) {
          return [key, stubOf(value, child(propertySeeds, edge, false, keyGraph).provenance)];
        }
      }
      const inData = isObject(data) && Object.hasOwn(data, key);
      const { next, provenance } = child(propertySeeds, edge, inData, keyGraph);
      const own = valueOf(data, key);
      const childPlan = planOf(next.seeds, own, keyGraph);
      const position: FieldPosition = { edge, view: 'render', dataDriven: next.dataDriven, chain: next.chain };
      const collapsed = collapses(keyGraph, childPlan, position);
      if (childPlan.readsData) {
        holds.push(
          collapsesAsBefore({ context, graph: keyGraph, seeds: next.seeds, policy }, key, position, collapsed),
        );
      }
      if (collapsed) {
        // A boolean property collapses as the empty schema it stands for
        const shown = isSchemaObject<S>(value) ? value : schemaFrom(graph.rawRoot, {});
        return [key, handOut({ ...shown, [RJSF_REF_CYCLE_KEY]: true }, provenance)];
      }
      if (!forValidation && !patterned && !annotated && isSchemaObject<S>(value)) {
        return [key, stubOf(value, provenance)];
      }
      // Built for the value at its key, so the view holds where the property would be built alike for the value there
      let propertyHolds: MemoizedView['holds'] = [];
      const propertyView = buildView(
        context,
        root,
        provenance,
        own,
        false,
        childPlan,
        undefined,
        (built, keptToo) => {
          propertyHolds = built;
          keepsProperties &&= keptToo;
        },
        forValidation,
      );
      holds.push(propertyHoldsAsBefore(childPlan, key, propertyHolds));
      if (annotated) {
        const declared = withoutKeys(value, ...ANNOTATION_KEYS);
        for (const keyword of ANNOTATION_KEYS) {
          if (Object.hasOwn(propertyView, keyword)) {
            Reflect.set(declared, keyword, Reflect.get(propertyView, keyword));
          }
        }
        return [key, stubOf(declared, provenance)];
      }
      return [key, propertyView];
    });
    Reflect.set(merged, PROPERTIES_KEY, Object.fromEntries(entries));
  }
  const item = (value: unknown, seedsOfItem: readonly Seed[], edge: ContainmentEdge) =>
    seedsOfItem.length === 0 || !isSchemaObject<S>(value) || isDecided(value)
      ? value
      : stubOf(value, child(seedsOfItem, edge, true).provenance);
  const tuple = (entries: unknown[]) =>
    entries.map((entry, index) => item(entry, tupleSeeds(plan, index), 'tupleItem'));
  // A view drops the row keywords that hold nothing, rather than holding them as undefined
  const setRows = (keyword: 'items' | 'additionalItems' | 'unevaluatedItems', value: unknown) => {
    if (value === undefined) {
      Reflect.deleteProperty(merged, keyword);
    } else {
      Reflect.set(merged, keyword, value);
    }
  };
  const { items, additionalItems, prefixItems, unevaluatedItems } = merged;
  // Past a tuple, a row is what each declaration says of the items past its own, under whichever keyword it says it
  const past = (value: unknown) => item(value, restSeeds(plan), 'item');
  if (Array.isArray(prefixItems)) {
    Reflect.set(merged, 'prefixItems', tuple(prefixItems));
    setRows(ITEMS_KEY, past(items));
  } else {
    setRows(ITEMS_KEY, Array.isArray(items) ? tuple(items) : item(items, seedsAt(plan, ITEMS_KEY), 'item'));
  }
  setRows(
    'additionalItems',
    Array.isArray(items) ? past(additionalItems) : item(additionalItems, seedsAt(plan, 'additionalItems'), 'item'),
  );
  setRows(UNEVALUATED_ITEMS_KEY, item(unevaluatedItems, seedsAt(plan, UNEVALUATED_ITEMS_KEY), 'item'));
  for (const keyword of OPTION_KEYWORDS) {
    const options = merged[keyword];
    if (Array.isArray(options)) {
      // `MultiSchemaField` renders the option as a schema of its own, so its ref path restarts. Where the field has
      // data, the option restarts the guard chain too, as a row or key the data holds does: the data bounds how often
      // that happens, and an option the user picks for a recursive field renders its own options rather than collapsing
      const optionChain = data === undefined ? extendedChain() : undefined;
      // Only an object renders a field of its own beside the option (see `rendersOwnFieldBesideOption()`), which stubs
      // the option's extra keys with its own; any other field leaves the option to stub them. An option naming no type
      // is rendered with the type of an object offering it (see `getRenderedOptionSchema()`), so it renders such a field
      // too, though its own schema names no object
      const stubsOwnExtraKeys = (option: S) =>
        !(
          rendersOwnFieldBesideOption<S>(merged, option) ||
          (merged.type === undefined && field.stubsOwnExtraKeys === false)
        );
      Reflect.set(
        merged,
        keyword,
        options.map((option, index) => {
          if (!isSchemaObject<S>(option) || isDecided(option)) {
            return option;
          }
          const adopted = optionNode(plan, keyword, index, option);
          const provenance = childProvenance(
            field,
            {
              seeds: [{ node: adopted.node, refPath: [] }],
              chain: optionChain,
              optionOf: { setKey: plan.setKey, set: plan.set },
              declared: plan.choices.find((choice) => choice.keyword === keyword)?.declared,
              stubsOwnExtraKeys: stubsOwnExtraKeys(option),
            },
            adopted.graph,
          );
          return resolveOptions
            ? buildView(context, root, provenance, data, false, undefined, undefined, undefined, forValidation)
            : stubOf(option, provenance);
        }),
      );
    }
  }
  const xxxOf = selectedOption === undefined ? undefined : getXxxOfOptions<S>(merged);
  const selected: unknown = selectedOption === undefined ? undefined : xxxOf?.options[selectedOption];
  let option: S | undefined;
  let keepsOption = true;
  if (isSchemaObject<S>(selected)) {
    keepsOption = false;
    const optionRoot = parseSchemaGraph<S>(graph.rawRoot);
    const retrievedOption = buildView<S, F>(
      context,
      optionRoot,
      fieldOf<S>(optionRoot, selected),
      data,
      false,
      undefined,
      undefined,
      (_, keptToo) => {
        keepsOption = keptToo;
      },
      forValidation,
    );
    // The option's extra-key keywords are joined in as it is retrieved for the data, so the view holds where the option
    // is retrieved as the same view, which it can be only where the option's view is kept
    holds.push(optionAsBefore(context, selected, graph.rawRoot, retrievedOption));
    option = retrievedOption;
  } else if (selected !== undefined) {
    option = schemaOfBoolean(Boolean(selected), graph.rawRoot);
  }
  const constants = resolvedConstantOptions<S>(merged, root.rawRoot);
  if (constants) {
    Reflect.set(merged, constants.key, constants.options);
  }
  // An option's own extra keys are stubbed with the field offering it, which knows which option is selected
  const fieldSchema = option === undefined ? merged : withOptionExtraKeys<S>(merged, option);
  // An `enum` only the branch the data takes lists pins no object whole, so its extra keys keep their fields, and so
  // their values, see `keepsOwnFields()`
  const isListedByBranch = merged.enum && plan.checked.some(({ branches, listed }) => branches && !listed);
  const takesExtraKeys =
    (field.stubsOwnExtraKeys ?? field.optionOf === undefined) &&
    allowsAdditionalProperties<S, F>(context, isListedByBranch ? { ...fieldSchema, enum: undefined } : fieldSchema);
  // An object taking extra keys whose data holds none stubs nothing, so its view holds for any data holding none:
  // under `additionalPropertiesWhenAbsent: 'allow'` that is most objects on most edits. One holding some is kept as what
  // stubs them, so a long list of constants isn't handed out again for each option's value
  const holdsNoExtraKey = takesExtraKeys ? holdsNoExtraKeyOf<S>(merged, fieldSchema, option) : undefined;
  const stubsExtraKeys = holdsNoExtraKey?.(data) === false;
  // The checks so far are those of the properties and the option
  const replans = holds.length > 0 || plan.choices.some(({ dependencies }) => dependencies);
  const keptViews = replans ? KEPT_REPLANNED_VIEWS : KEPT_VIEWS;
  if (holdsNoExtraKey) {
    holds.push(extraKeysAsBefore(holdsNoExtraKey, !stubsExtraKeys));
  }
  const finish = viewFinisher<S, F>(
    context,
    field,
    plan,
    merged,
    fieldSchema,
    holdsNoExtraKey,
    option,
    xxxOf && `${xxxOf.key}[${selectedOption}]`,
    forValidation,
  );
  const view = finish(data);
  const resolvedOptions = resolveOptions && OPTION_KEYWORDS.some((keyword) => Array.isArray(merged[keyword]));
  // A view whose options were resolved for the data holds for that data alone
  const reusable = keepsProperties && keepsOption && !resolvedOptions;
  // One whose extra keys were stubbed for the data, or an extra key's typed by it, is finished again for other data
  const keeps = reusable && !stubsExtraKeys && !(field.extraKey && fieldSchema.type === undefined);
  if (reusable) {
    views.set(viewKey, [{ view: keeps ? view : finish, plan, holds }, ...kept.slice(0, keptViews - 1)]);
  }
  onBuilt?.(holds, keeps);
  return view;
}

/** Returns the type an additional property described by `subSchema` holds, or `undefined` for a schema that leaves the
 * type to the value the property comes to hold. It is what `retrieveSchema()` stubs such a property with and what
 * `ObjectField` seeds a new one from, so the value the add button writes is one the field it renders can show.
 *
 * The types come from `getSchemaOwnTypes()`, so a schema that names its type says that one, a nullable `['integer',
 * 'null']` resolves to the type a value of it can have, a typeless `enum` takes the type of its values — where
 * `getSchemaType()` answers `string` for any of them, giving an `enum` of numbers a string it rejects — and a schema
 * that only implies its type, `properties` implying `object`, says what every other reader of it renders it as. The
 * non-`null` type comes first, as it does for a nullable type: a value of it is one the field can show, where `null`
 * leaves the user nothing to enter.
 *
 * An `anyOf`/`oneOf` of options that agree on a type has that type whichever option is chosen, each option read by
 * this same function so that an option's own typeless `enum` speaks for it too. Options that disagree, or that name no
 * type between them, say nothing here: choosing one is what would settle it. A schema whose options say nothing is
 * read through its `allOf` entries, the first of them to name a type answering for the merge.
 *
 * The schema is read as it stands: a `$ref` is not followed. `retrieveSchema()` with `resolveAnyOfOrOneOfRefs` resolves
 * a subschema and its options, which is how the form reads a key's subschema before asking this.
 *
 * @param subSchema - The schema describing the additional property, from `additionalProperties`, a matching pattern or
 *          `unevaluatedProperties`
 * @returns - The type the `subSchema` says the property holds, or undefined when only its value can say
 */
export function getAdditionalPropertyType<S extends StrictRJSFSchema = RJSFSchema>(subSchema: S): string | undefined {
  const ownTypes = getSchemaOwnTypes<S>(subSchema);
  if (ownTypes) {
    return ownTypes.find((ownType) => ownType !== 'null') ?? ownTypes[0];
  }
  const xxxOf = getXxxOfOptions<S>(subSchema);
  if (xxxOf) {
    const optionTypes = new Set(
      xxxOf.options.map((option) => (isObject(option) ? getAdditionalPropertyType<S>(option) : undefined)),
    );
    const [onlyType] = optionTypes;
    if (optionTypes.size === 1 && onlyType !== undefined) {
      return onlyType;
    }
  }
  const entries: unknown[] = Array.isArray(subSchema[ALL_OF_KEY]) ? subSchema[ALL_OF_KEY] : [];
  for (const entry of entries) {
    const entryType = isSchemaObject<S>(entry) ? getAdditionalPropertyType<S>(entry) : undefined;
    if (entryType !== undefined) {
      return entryType;
    }
  }
  return undefined;
}

/** Returns the copy of `subSchema` that a stub stands for one property with, without the keywords that identify the
 * subschema or hold others rather than describe the value. It is for the stub whose type the subschema only implies,
 * which is the form's own reading of what that one property holds rather than the subschema as it was written: a field
 * registered under an `$id` is for the schema that carries it, and routing every sibling property to such a field for a
 * type the schema never named would be the form's doing, not the schema's.
 *
 * The copy has to keep the symbol markers a resolved schema carries, `RJSF_REF_KEY` above all: `resolveUiSchema()`
 * reads that marker off the stub to apply the `ui:definitions` entry of the `$ref` the property was described through.
 * `withoutKeys()` keeps them.
 *
 * @param subSchema - The schema describing the additional property
 * @returns - The copy to build the stub from
 */
function stubbableSchema<S extends StrictRJSFSchema = RJSFSchema>(subSchema: S): S {
  return withoutKeys<S>(subSchema, ...UNSTUBBABLE_KEYWORDS);
}

/** Builds the stub schema for an additional property whose own schema names no type, keeping what that schema says
 * about the value and giving it the type of the data the property currently holds, so that it renders as a field for
 * that data. Dropping the rest would cost the value its `enum`, `format` or range, leaving a field that neither
 * constrains the value the way the schema does nor offers the other types the schema might allow. The
 * `EXCLUDED_STUB_KEYWORDS` of `schemaKeywords.ts` are not kept, and neither is a `default` of another type than the
 * data, which would re-seed a field of the data's type with a value it cannot hold.
 *
 * The stub is marked as guessed when the schema puts no constraint on the property at all, i.e. it is `true` or has
 * no keyword `constrainsValue()` accepts. That marker tells the fallback UI the property is free to hold any other type,
 * so a schema that constrains the value must not carry it, or the UI would offer types that schema rejects. Any other
 * keyword — an annotation, an identifier, a container such as `$defs`, or one `constrainsValue()` does not know —
 * leaves the property unconstrained, so an unfamiliar keyword never locks the type in place.
 *
 * @param formData - The form data held by the additional property
 * @param [subSchema] - The `additionalProperties` schema describing the property, unless it is simply `true`
 * @returns - The stub schema for the additional property
 */
function guessedTypeSchema<S extends StrictRJSFSchema = RJSFSchema>(formData: unknown, subSchema: S = {} as S): S {
  const type = guessType(formData);
  // The copy reads as a record of keywords while some are dropped and the type is set, which leaves a schema
  const schema = { ...subSchema } as GenericObjectType;
  let isConstrained = false;
  Object.entries(subSchema).forEach(([key, value]) => {
    if (constrainsValue(key)) {
      isConstrained = true;
    }
    const isForeignDefault = key === 'default' && guessType(value) !== type;
    if (EXCLUDED_STUB_KEYWORDS.has(key) || isForeignDefault) {
      delete schema[key];
    }
  });
  schema.type = type;
  if (!isConstrained) {
    Reflect.set(schema, GUESSED_TYPE_FLAG, true);
  }
  return schema as S;
}

/** Builds the stub for an additional property described by `subSchema`, whose `$ref`s are expected to be resolved
 * already. A schema naming its `type` is stubbed as it stands, so a nullable `['integer', 'null']` keeps both names for
 * the field that offers a choice between them, and so is one offering `anyOf`/`oneOf` options, since the option the
 * value matches is what renders it; options that agree on a type are given it, the way `ObjectField` seeds a new
 * property of this very schema with that type. A schema that neither names a type nor offers options is given the type
 * `getAdditionalPropertyType()` reads out of the keywords that imply one, and otherwise the type of the data the
 * property holds, keeping what it does say about the value, so the property renders as a field for that data rather
 * than one no type can render.
 *
 * A stub that stands for the subschema as its author wrote it keeps the keywords that identify it, as every other
 * reader of the subschema does, so a field registered under its `$id` renders the properties it describes: that is the
 * one naming its own type, and the one offering options, whose options this hands on for `MultiSchemaField` to choose
 * between whether or not they agree on a type to name beside them. `stubbableSchema()` strips the identifiers off the
 * stub left, the one the form gave the type that keywords describing the value only imply, for the reason given there,
 * as `guessedTypeSchema()` strips them off the one whose type is guessed from the data.
 *
 * @param subSchema - The schema describing the additional property, from `additionalProperties`, a matching pattern or
 *          `unevaluatedProperties`
 * @param formData - The form data held by the additional property
 * @param typeOf - Reads the type the subschema names, its options resolved
 * @returns - The stub schema for the additional property
 */
function stubSchemaForSubSchema<S extends StrictRJSFSchema = RJSFSchema>(
  subSchema: S,
  formData: unknown,
  typeOf: (subSchema: S) => string | undefined,
): S {
  if (subSchema.type !== undefined) {
    return { ...subSchema };
  }
  const type = typeOf(subSchema);
  const offersOptions = getXxxOfOptions<S>(subSchema) !== undefined;
  if (type === undefined) {
    return offersOptions ? { ...subSchema } : guessedTypeSchema<S>(formData, subSchema);
  }
  return { ...(offersOptions ? subSchema : stubbableSchema<S>(subSchema)), type };
}

/** Returns `schema` with the extra-key keywords of the `option` selected beside it joined to its own, which is how the
 * field the two render one property set for describes the keys neither declares: `additionalProperties` and
 * `unevaluatedProperties` become the `allOf` of the two, one side's where the other declares none or allows any key,
 * and `false` where either is, and the option's `patternProperties` join the schema's, a pattern both declare
 * becoming the `allOf` of its two subschemas. The schema's `unevaluatedProperties` says nothing about the keys an option
 * naming either keyword evaluates, so it is left out of the join beside one. The joined schema carries the two, so
 * `getAdditionalPropertySchema()` describes a key by each of them apart, as the stubs are described.
 *
 * An option that renders a field of its own beside options it offers in turn takes the extra keys of the two in that
 * field, so the schema is returned without its extra-key keywords, marked `EXTRA_KEYS_ELSEWHERE_FLAG`, and its field
 * takes none.
 *
 * @param schema - The object schema
 * @param option - The option selected beside it
 * @returns - The schema with the option's extra-key keywords joined to its own
 */
export function withOptionExtraKeys<S extends StrictRJSFSchema = RJSFSchema>(schema: S, option: S): S {
  if (rendersOwnFieldBesideOwnOptions<S>(option)) {
    // The option's own field takes the extra keys of the two, joined as `getRenderedOptionSchema()` renders it, so they
    // render once, in the field that knows which of its own options is selected
    const left = withoutKeys<S>(schema, ...EXTRA_KEY_KEYWORDS);
    Reflect.set(left, EXTRA_KEYS_ELSEWHERE_FLAG, true);
    return left;
  }
  return joinOptionExtraKeys<S>(schema, option);
}

/** Returns, for an object whose own field renders beside its `selectedOption`, the seeds of the option's declaration of
 * each property the object declares too, scoped as a branch merged over the object's (see `OPTION_PROPERTY_STEP`), with
 * the graph they're planned in: the object's, or one extending it with an option a merge of lists built or with the
 * values the options pin it to together. The
 * object's field renders such a property once, met with the option's declaration as a `then` declaring it is met, its
 * `$ref`s read where they're written, and `MultiSchemaField` leaves it out of the option's field.
 *
 * @param context - The context the view is built in
 * @param plan - The object's plan
 * @param merged - The object's merged schema, its options as the plan holds them
 * @param data - The object's data
 * @param selectedOption - The index of the option selected beside the object, if any
 * @param policy - The policy the object's children are planned with
 * @returns - The seeds of the option's declaration of a key, if the option declares it, or undefined for no such option
 */
function optionPropertySeeds<S extends StrictRJSFSchema, F extends FormContextType>(
  context: SchemaContext<S, F>,
  plan: MergePlan<S>,
  merged: S,
  data: unknown,
  selectedOption: number | undefined,
  policy: PlanPolicy<S>,
):
  | ((key: string, readsValue: (held: boolean) => void) => { graph: SchemaGraph<S>; seeds: Seed[] } | undefined)
  | undefined {
  const xxxOf = selectedOption === undefined ? undefined : getXxxOfOptions<S>(merged);
  const option: unknown = xxxOf?.options[selectedOption!];
  if (!xxxOf || !isSchemaObject<S>(option) || !rendersOwnFieldBesideOption<S>(merged, option)) {
    return undefined;
  }
  const { graph, node } = optionNode(plan, xxxOf.key, selectedOption!, option);
  const optionPlan = buildPlan({ context, graph, seeds: [{ node, refPath: [] }], data, policy });
  // The other options are read without the data, so whether they differ in a property's pins is the schema's to say
  // whatever other fields hold. The selected option's pins are read off the declaration the field is met with, so a
  // pin a branch of it adds for the data stays the option's too
  const unread: ({ graph: SchemaGraph<S>; plan: MergePlan<S> } | undefined)[] = [];
  const declaredAt = (index: number, key: string) => {
    const raw = xxxOf.options[index];
    if (!(index in unread) && isSchemaObject<S>(raw)) {
      const at = optionNode(plan, xxxOf.key, index, raw);
      const seeds = [{ node: at.node, refPath: [] }];
      unread[index] = {
        graph: at.graph,
        plan: buildPlan({ context, graph: at.graph, seeds, data: undefined, policy }),
      };
    }
    const at = unread[index];
    return { at, seeds: at ? declaredSeeds(at.graph, at.plan, key) : [] };
  };
  const pinsAt = (index: number, key: string) => {
    const { at, seeds } = declaredAt(index, key);
    return at && seeds.length > 0
      ? pinsOf(buildPlan({ context, graph: at.graph, seeds, data: undefined, policy }).schema)
      : {};
  };
  const objectDeclared = (key: string) => {
    const seeds = declaredSeeds(plan.graph, plan, key);
    return seeds.length > 0
      ? buildPlan({ context, graph: plan.graph, seeds, data: undefined, policy }).schema
      : undefined;
  };
  return (key, readsValue) => {
    // A `false` the option sets it to, by its declaration or as a `then` of it can for the data, leaves the field nothing
    // to render while the data holds no value for it and no other option declares it. A value the data holds keeps its
    // input so the user can clear it, and so does another option's declaration, as the value then tells the options
    // apart and typing it switches to the one accepting it (#5982)
    const keepsInput = () => {
      if (xxxOf.options.some((_, index) => index !== selectedOption && declaredAt(index, key).seeds.length > 0)) {
        return true;
      }
      const held = valueOf(data, key) !== undefined;
      readsValue(held);
      return held;
    };
    const seeds = declaredSeeds(graph, optionPlan, key);
    // Asked of `keepsInput()` only where the option sets a `false`, since it plans every other option and adds a check
    // on the value that rebuilds the view whenever the property goes between empty and filled
    const forbidding = declaredSeeds(graph, optionPlan, key, true);
    if (seeds.length === 0) {
      return forbidding.length === 0 || keepsInput()
        ? undefined
        : { graph, seeds: forbidding.map((seed) => ({ ...seed, scope: [`b${node}`, ...(seed.scope ?? [])] })) };
    }
    const declared =
      xxxOf.options.length > 1 ? buildPlan({ context, graph, seeds, data: undefined, policy }).schema : ({} as S);
    const pins = pinsOf(declared);
    const differ =
      Object.keys(pins).length > 0 &&
      xxxOf.options.some((_, index) => index !== selectedOption && !samePins(pinsAt(index, key), pins));
    const step = `${differ ? OPTION_PROPERTY_STEP : 'b'}${node}`;
    const scoped = (differ || forbidding.length === seeds.length || keepsInput() ? seeds : forbidding).map((seed) => ({
      ...seed,
      scope: [step, ...(seed.scope ?? [])],
    }));
    // Where every option pins the property and one of them to several values, the field offers all of them, so the
    // user still picks from a select and picking another option's value switches to it. A single `const` apiece stays
    // an editable discriminator (#5982). The other options are read without the data, so their pins don't change as
    // other fields do, and the selected one as the field meets it, so a pin a branch of it adds for the data counts.
    // Values of several types, which one field type can't hold, offer none
    const allPins = differ
      ? xxxOf.options.map((_, index) => (index === selectedOption ? pins : pinsAt(index, key)))
      : [];
    const lists = allPins.map(pinnedValues);
    if (!lists.every(Boolean) || !lists.some((values) => values!.length > 1)) {
      return { graph, seeds: scoped };
    }
    // A list of values the object gives the property itself keeps its titles and its order, which `ui:enumNames` follows
    const objectSchema = objectDeclared(key);
    if (objectSchema && pinnedValues(pinsOf(objectSchema)) !== undefined) {
      return { graph, seeds: scoped };
    }
    const offered = lists
      .flat()
      .filter((value, index, all) => all.findIndex((other) => deepEquals(value, other)) === index);
    if (new Set(offered.filter((value) => value !== null).map(guessType)).size > 1) {
      return { graph, seeds: scoped };
    }
    // A title a list of constants gives a value labels it in the union, which is then a list of constants itself; an
    // `enum` otherwise, which an option's `ui:enumNames` can label
    const titled = allPins
      .flatMap((optionPins) => [optionPins[ANY_OF_KEY], optionPins[ONE_OF_KEY]])
      .flatMap((list) => (isConstantOptionList<S>(list) ? list : []));
    const entries = offered.map((value) => {
      const title = titled.find((entry) => isSchemaObject<S>(entry) && deepEquals(toConstant<S>(entry), value))?.title;
      return title === undefined ? { const: value } : { const: value, title };
    });
    // A list either declaration holds of its own would be paired with a list of constants, so only an `enum` joins it
    const holdsList = [objectSchema, declared].some((schema) =>
      ([ANY_OF_KEY, ONE_OF_KEY] as const).some(
        (keyword) => schema?.[keyword] !== undefined && !isConstantOptionList(schema[keyword]),
      ),
    );
    const list = (
      !holdsList && entries.some((entry) => 'title' in entry) ? { oneOf: entries } : { enum: offered }
    ) as S;
    // Marked so the form labels its values by an option's `uiSchema` entry, which describes the option's own list
    Reflect.set(list, OPTION_VALUES_FLAG, true);
    const union = graph.adopt(list);
    return { graph: union.graph, seeds: [...scoped, { node: union.node, refPath: [], scope: [`b${union.node}`] }] };
  };
}

/** Returns the seeds of the declaration of the property `key` the option `plan` was built for makes, leaving out a `true`
 * or, unless `keepsFalse`, a `false`, which adds nothing the option's own validation doesn't, see
 * `optionPropertySeeds()`
 */
function declaredSeeds<S extends StrictRJSFSchema>(
  graph: SchemaGraph<S>,
  plan: MergePlan<S>,
  key: string,
  keepsFalse = false,
): Seed[] {
  const found = childSeeds(plan, key);
  return found.edge === 'property'
    ? found.seeds.filter((seed) => {
        const declared = graph.node(seed.node);
        return declared.kind === 'schema' || (keepsFalse && declared.kind === 'boolean' && !declared.value);
      })
    : [];
}

/** Returns `schema` with the extra-key keywords of the `option` selected beside it joined to its own, as
 * `withOptionExtraKeys()` describes, whatever the option offers
 *
 * @param schema - The object schema
 * @param option - The option selected beside it
 * @returns - The schema with the option's extra-key keywords joined to its own
 */
export function joinOptionExtraKeys<S extends StrictRJSFSchema = RJSFSchema>(schema: S, option: S): S {
  // The copy reads as a record of keywords while the option's are joined in
  const joined = { ...schema } as GenericObjectType;
  const optionEvaluatesRest = additionalPropertiesKeyword<S>(option) !== undefined;
  for (const keyword of [ADDITIONAL_PROPERTIES_KEY, UNEVALUATED_PROPERTIES_KEY]) {
    const own: unknown =
      keyword === UNEVALUATED_PROPERTIES_KEY && optionEvaluatesRest ? undefined : Reflect.get(schema, keyword);
    const value = conjoin(own, Reflect.get(option, keyword));
    if (value !== undefined) {
      joined[keyword] = value;
    }
  }
  const optionPatterns = option.patternProperties;
  if (optionPatterns !== undefined) {
    const patterns: GenericObjectType = { ...schema.patternProperties };
    for (const [pattern, subSchema] of Object.entries(optionPatterns)) {
      setOwn(patterns, pattern, conjoin(Object.hasOwn(patterns, pattern) ? patterns[pattern] : undefined, subSchema));
    }
    joined[PATTERN_PROPERTIES_KEY] = patterns;
  }
  return withJoinedSchemas<S>(schemaFrom(schema, joined), extraKeyKeywords<S>(schema), extraKeyKeywords<S>(option));
}

/** Returns the keywords of `schema` that describe the keys its `properties` don't name, with the schemas it joins
 * where it is a join itself, which describe a key apart
 */
function extraKeyKeywords<S extends StrictRJSFSchema>(schema: S): S {
  const keywords: GenericObjectType = {};
  for (const keyword of EXTRA_KEY_KEYWORDS) {
    keywords[keyword] = Reflect.get(schema, keyword);
  }
  copyJoinedSchemas(schema, keywords);
  return schemaFrom(schema, keywords);
}

/** Returns the keys of `data` that neither `joined`, the schema with the option's extra-key keywords joined to its
 * own, nor the `option` selected beside it declares, nor a field above `schema` declares: the extra keys
 * `stubExistingAdditionalProperties()` stubs
 *
 * @param schema - The schema the extra keys are stubbed for
 * @param joined - `schema` with the option's extra-key keywords joined to its own
 * @param option - The option selected beside the schema, if any
 * @param data - The data the keys are read from
 * @returns - The extra keys of the data
 */
export function extraKeysOf<S extends StrictRJSFSchema>(
  schema: S,
  joined: S,
  option: S | undefined,
  data: unknown,
): string[] {
  if (!isObject(data)) {
    return [];
  }
  const properties: object = joined.properties ?? {};
  const optionProperties: object = option?.properties ?? {};
  // A key a field above declares is that field's, though this one takes the extra keys in its place
  const declaredAbove: unknown = Reflect.get(schema, DECLARED_ABOVE_KEY);
  // `Object.hasOwn`, since `in` answers for the names on `Object.prototype` too, and a property called `constructor`
  // or `toString` left unstubbed is a value with no field to edit or remove it with
  return Object.keys(data).filter(
    (key) =>
      !Object.hasOwn(properties, key) &&
      !Object.hasOwn(optionProperties, key) &&
      !(Array.isArray(declaredAbove) && declaredAbove.includes(key)),
  );
}

/** Returns whether data holds none of the extra keys `extraKeysOf()` reads, built outside `buildView()` so that the
 * memoized view keeping it doesn't keep that call's whole scope, the data it was built for included
 *
 * @param schema - The schema the extra keys are stubbed for
 * @param joined - `schema` with the option's extra-key keywords joined to its own
 * @param option - The option selected beside the schema, if any
 * @returns - A check of whether the data it is handed holds no extra key
 */
function holdsNoExtraKeyOf<S extends StrictRJSFSchema>(
  schema: S,
  joined: S,
  option: S | undefined,
): (data: unknown) => boolean {
  return (data) => extraKeysOf<S>(schema, joined, option, data).length === 0;
}

/** Returns what `getAdditionalPropertyType()` reads out of a subschema, its options resolved against `rootSchema` */
function additionalTypeOf<S extends StrictRJSFSchema, F extends FormContextType>(
  context: SchemaContext<S, F>,
  rootSchema?: S,
): (subSchema: S) => string | undefined {
  return (subSchema) =>
    namedTypes.get([context.validator, context.customMergeAllOf, rootSchema, subSchema], () =>
      getAdditionalPropertyType<S>(retrieveSchema<unknown, S, F>(context, subSchema, rootSchema, undefined, true)),
    );
}

/** Stubs each key of `aFormData` that neither the schema's `properties` nor those of the `option` selected beside it
 * declare among the schema's `properties`, flagged with `ADDITIONAL_PROPERTY_FLAG`, and returns the schema with the
 * option's extra-key keywords joined to its own (see `withOptionExtraKeys()`). A key the option declares is left to the
 * option, which renders it. Any other key is described as `getAdditionalPropertySchema()` describes it for the joined
 * schema, by the schema's extra-key keywords and by the option's apart and the two conjoined: a key either forbids is
 * stubbed as `{ type: 'null' }`, a `$ref` or an `allOf` is resolved before the stub is built, and a subschema naming no
 * type is given the one `getAdditionalPropertyType()` reads out of it, its options resolved, or
 * else the type of the data the key holds.
 *
 * @param context - The `SchemaContext` that will be forwarded to all the APIs
 * @param theSchema - The schema for which the existing additional properties is desired
 * @param [rootSchema] - The root schema, used to primarily to look up `$ref`s
 * @param [aFormData] - The current formData, if any, to assist retrieving a schema
 * @param [option] - The option selected beside the schema, retrieved for the data
 * @param [extraKeyOption] - The option, as `anyOf[1]`, whose extra-key keywords alone describe the keys, recorded on
 *        each stub under `EXTRA_KEY_OPTION_KEY`
 * @returns - The updated schema with additional properties stubbed
 */
export function stubExistingAdditionalProperties<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(context: SchemaContext<S, F>, theSchema: S, rootSchema?: S, aFormData?: T, option?: S, extraKeyOption?: string): S {
  const joined = option === undefined ? theSchema : withOptionExtraKeys<S>(theSchema, option);
  // Clone the schema so that we don't ruin the consumer's original
  const schema = {
    ...joined,
    properties: { ...joined.properties },
  };
  const formData: GenericObjectType = aFormData && isObject(aFormData) ? aFormData : {};
  const extraKeys = extraKeysOf<S>(theSchema, joined, option, formData);
  const typeOf = additionalTypeOf<S, F>(context, rootSchema);
  for (const key of extraKeys) {
    const keySchema = getAdditionalPropertySchema<S>(joined, key);
    let stub: S;
    if (keySchema === false) {
      // The schema forbids the key, so the property has no subschema of its own to render it with and no value the
      // schema allows
      stub = { type: 'null' } as S;
    } else if (isSchemaObject<S>(keySchema)) {
      // A `$ref` and an `allOf` describe the property through other schemas, so they are resolved into the one schema
      // they describe before it is stubbed, and so is a pattern's subschema, which the patterns a key matches describe
      // it by as one. A subschema that describes the property itself is stubbed as it stands, and `SchemaField`
      // resolves the stub again to render it
      const described =
        REF_KEY in keySchema ||
        Array.isArray(keySchema[ALL_OF_KEY]) ||
        Object.values(joined[PATTERN_PROPERTIES_KEY] ?? {}).includes(keySchema)
          ? retrieveSchema<unknown, S, F>(context, keySchema, rootSchema, formData[key])
          : keySchema;
      stub = stubSchemaForSubSchema<S>(described, formData[key], typeOf);
      // A stub of a list retrieved for it stands for that retrieval, so the list it renders is traced to the one
      // written, as `renderedOptionsUiSchema()` traces it, where a copy would be planned afresh. So does one the data
      // decided, whose copy would lose the `if`s that list the values of the other branches. It is handed out as an
      // extra key, whose view is flagged and typed as the stub is; the view carries no `EXTRA_KEY_OPTION_KEY`, so a
      // stub needing one stays a copy
      const retrieval =
        described !== keySchema &&
        extraKeyOption === undefined &&
        (planOfView(described)?.readsData || getXxxOfOptions<S>(described))
          ? provenanceOf<S>(described)
          : undefined;
      if (retrieval) {
        // It stands for that retrieval, so it carries what that merged, which `handOut()` drops from the stub
        const plan = carriedPlanOf(described);
        stub = handOut(stub, extraKeyProvenance<S>(retrieval));
        if (plan !== undefined) {
          Reflect.set(stub, RJSF_PLAN_KEY, plan);
        }
      }
    } else {
      // A `true`: anything goes, so the property gets a field for the data it holds
      stub = guessedTypeSchema<S>(formData[key]);
    }
    Reflect.set(stub, ADDITIONAL_PROPERTY_FLAG, true);
    if (extraKeyOption !== undefined) {
      Reflect.set(stub, EXTRA_KEY_OPTION_KEY, extraKeyOption);
    }
    setOwn(schema.properties, key, stub);
  }
  return schema;
}
