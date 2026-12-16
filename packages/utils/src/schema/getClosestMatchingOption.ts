import {
  allowsAdditionalProperties,
  getAdditionalPropertySchema,
  readsAbsentAsAllowed,
} from '../additionalPropertiesUtils.ts';
import {
  ADDITIONAL_PROPERTY_FLAG,
  ALL_OF_KEY,
  ANY_OF_KEY,
  ELSE_KEY,
  IF_KEY,
  ONE_OF_KEY,
  PROPERTIES_KEY,
  REF_KEY,
  REQUIRED_KEY,
  THEN_KEY,
} from '../constants.ts';
import getDiscriminatorFieldFromSchema from '../getDiscriminatorFieldFromSchema.ts';
import getXxxOfKey from '../getXxxOfKey.ts';
import guessType from '../guessType.ts';
import hasSchemaMarker from '../hasSchemaMarker.ts';
import isObject, { isSchemaObject } from '../isObject.ts';
import isPlainObject from '../isPlainObject.ts';
import { getByPath } from '../pathUtils.ts';
import rendersOwnFieldBesideOption from '../rendersOwnFieldBesideOption.ts';
import type { FormContextType, GenericObjectType, RJSFSchema, SchemaContext, StrictRJSFSchema } from '../types.ts';
import { optionMatches, optionNodeOf, simpleDiscriminatorMatch, takesOtherValue } from './getFirstMatchingOption.ts';
import type { OptionNode } from './getFirstMatchingOption.ts';
import { isHandedOut } from './graph/handedOut.ts';
import KeyedMemo from './graph/keyedMemo.ts';
import buildPlan, { isMergeBuilt, seedsAt, withoutKeys } from './graph/mergePlan.ts';
import type { MergePlan, Seed, Seeding } from './graph/mergePlan.ts';
import parseSchemaGraph from './graph/parseSchemaGraph.ts';
import type { NodeId, SchemaGraph } from './graph/parseSchemaGraph.ts';
import { childProvenance, readProvenance, rootProvenance } from './graph/provenance.ts';
import { declaredProperties, declaresUnconditionally, scopeOf } from './graph/validationTargets.ts';
import {
  extraKeysOf,
  fieldOf,
  fieldTypeSchema,
  optionMatchKey,
  optionNode,
  retrieveField,
  stubExistingAdditionalProperties,
} from './retrieveSchema.ts';
import { DEPENDENT_SCHEMA_KEYWORDS, EXTRA_KEY_KEYWORDS, holdsDependencies } from './schemaKeywords.ts';

/** Where a schema scoring reads is declared: the graph and the seeds of the field it is the schema of */
interface Where<S extends StrictRJSFSchema> {
  readonly graph: SchemaGraph<S>;
  readonly seeds: readonly Seed[];
}

/** A schema scoring reads, and the plan it is the merged schema of, whose chains say where each subschema it holds is
 * declared. A subschema merged from declarations in several resources is an object no graph holds, so reading it as a
 * call root would resolve its `$ref`s against the root's base rather than each against its own resource. A schema
 * `retrieveSchema()` handed out has no plan: each subschema it holds carries a stamp saying where it is declared.
 */
interface Scored<S extends StrictRJSFSchema> {
  readonly schema: S;
  readonly plan?: MergePlan<S>;
}

/** Returns where `schema` is declared, as `retrieveSchema()` reads it: a schema it handed out by its stamp, and any
 * other as a call root
 */
function whereOf<S extends StrictRJSFSchema>(schema: S, rootSchema: S): Where<S> {
  const { graph, seeds } = fieldOf<S>(parseSchemaGraph<S>(rootSchema), schema);
  return { graph, seeds };
}

/** Returns the plan scoring reads the field `where` names by: its `$ref`s followed and the keywords beside them
 * conjoined, as `resolveOwnRef()` reads them, but its `allOf`, `if` and options left as they stand, without data
 */
function planAt<S extends StrictRJSFSchema, F extends FormContextType>(
  context: SchemaContext<S, F>,
  where: Where<S>,
): MergePlan<S> {
  return buildPlan<S, F>({
    context,
    graph: where.graph,
    seeds: where.seeds,
    policy: { allOf: false, conditions: false },
  });
}

function scoredAt<S extends StrictRJSFSchema, F extends FormContextType>(
  context: SchemaContext<S, F>,
  where: Where<S>,
): Scored<S> {
  const plan = planAt<S, F>(context, where);
  return { schema: plan.schema, plan };
}

/** The seeds of each property of a scoring plan, by plan and key: a plan without data is made once per field, so the
 * seeds of its properties are kept with it, and a property's own plan is found again by the same seeds on every call
 */
const propertySeeds = new WeakMap<object, Map<string, readonly Seed[]>>();

/** Returns where the property `key` that a scored schema holds as `value` is declared: by its stamp, for a subschema
 * `retrieveSchema()` handed out, or else where the declarations of the parent's plan declare it
 */
function propertyWhere<S extends StrictRJSFSchema>(parent: Scored<S>, rootSchema: S, value: S, key: string): Where<S> {
  const { plan } = parent;
  if (plan !== undefined && readProvenance<S>(value, parseSchemaGraph<S>(rootSchema)) === undefined) {
    let byKey = propertySeeds.get(plan);
    if (byKey === undefined) {
      byKey = new Map();
      propertySeeds.set(plan, byKey);
    }
    let seeds = byKey.get(key);
    if (seeds === undefined) {
      seeds = seedsAt(plan, PROPERTIES_KEY, key);
      // A key the plan doesn't declare, such as an extra key stubbed for the data, isn't kept, so that the long-lived
      // plan doesn't collect every key name the data has held
      if (seeds.length > 0) {
        byKey.set(key, seeds);
      }
    }
    if (seeds.length > 0) {
      return { graph: plan.graph, seeds };
    }
  }
  return whereOf<S>(value, rootSchema);
}

/** Where a list of options is declared: the field offering it and the keyword holding it, which say where each option
 * of the list is declared
 */
interface Listing<S extends StrictRJSFSchema> {
  readonly seeding: Seeding<S>;
  readonly keyword: string;
  /** The schema offering the options, which decides whether an option stubs the extra keys an absent keyword takes */
  readonly offeredBy: S;
}

/** Returns the schema node the schema node `id` merges into, as an `allOf` entry, `then`, `else` or `dependencies`
 * schema merges into the schema holding it, or undefined for one that merges into none. The pointer only names the
 * candidates, since a property or definition can be named `then` or `else`; the graph's edges decide
 */
function mergedInto<S extends StrictRJSFSchema>(graph: SchemaGraph<S>, id: NodeId): NodeId | undefined {
  const tokens = graph.node(id).pointer.split('/');
  const holderAt = (depth: number) => {
    const holder = tokens.length > depth ? graph.byPointer(tokens.slice(0, -depth).join('/')) : undefined;
    return holder !== undefined && graph.node(holder).kind === 'schema' ? holder : undefined;
  };
  const holder = holderAt(1);
  if (holder !== undefined && [THEN_KEY, ELSE_KEY].some((keyword) => graph.child(holder, keyword) === id)) {
    return holder;
  }
  const listHolder = holderAt(2);
  return listHolder !== undefined &&
    [ALL_OF_KEY, ...DEPENDENT_SCHEMA_KEYWORDS].some((keyword) =>
      graph.subschemas(listHolder, keyword).some(([, child]) => child === id),
    )
    ? listHolder
    : undefined;
}

/** Returns the schema node holding `options` as its `anyOf`/`oneOf` list, with the keyword, found from where one of its
 * options is declared: an option object can sit in other lists too, and the graph names one place for it
 */
function listHolderOf<S extends StrictRJSFSchema>(
  graph: SchemaGraph<S>,
  options: readonly unknown[],
): { readonly id: NodeId; readonly keyword: string } | undefined {
  for (const [index, option] of options.entries()) {
    const declared = isObject(option) ? graph.byObject(option) : undefined;
    const at = declared === undefined ? null : /^(.*)\/(anyOf|oneOf)\/(\d+)$/.exec(graph.node(declared).pointer);
    const id = at === null || Number(at[3]) !== index ? undefined : graph.byPointer(at[1]);
    const holder = id === undefined ? undefined : graph.node(id);
    const list: unknown = holder?.kind === 'schema' && at !== null ? Reflect.get(holder.raw, at[2]) : undefined;
    if (
      id !== undefined &&
      at !== null &&
      Array.isArray(list) &&
      list.length === options.length &&
      list.every((entry, i) => entry === options[i])
    ) {
      return { id, keyword: at[2] };
    }
  }
  return undefined;
}

/** Returns the field the root declares `options` as the `anyOf`/`oneOf` list of, with the keyword holding them: the
 * schema holding the list, or the one it merges into where an `allOf` entry, `then`, `else` or `dependencies` schema
 * holds it. Undefined for a list the root holds nowhere, as one built in code, a copy or the options `retrieveSchema()`
 * handed out are. A list a `definitions` or `$defs` entry offers is read with the entry's own type, not one a `$ref`
 * naming it adds, since several fields can name it: a caller names the field as `offeredBy` to have it read as that one
 *
 * @param options - The options
 * @param rootSchema - The root schema
 * @returns - The field offering them and the keyword, if the root declares them
 */
function declaredListing<S extends StrictRJSFSchema>(
  options: readonly unknown[],
  rootSchema: S,
): { readonly offeredBy: S; readonly keyword: string } | undefined {
  const graph = parseSchemaGraph<S>(rootSchema);
  const holder = listHolderOf<S>(graph, options);
  if (holder === undefined) {
    return undefined;
  }
  const field = graph.node(fieldMergedInto<S>(graph, holder.id));
  /* v8 ignore next -- the holder and each node it merges into are object nodes */
  return field.kind === 'schema' ? { offeredBy: field.raw, keyword: holder.keyword } : undefined;
}

/** Returns the field schema node `id` merges into, through every `allOf` entry, `then`, `else` or `dependencies`
 * schema holding it, or `id` itself where it merges into none
 */
function fieldMergedInto<S extends StrictRJSFSchema>(graph: SchemaGraph<S>, id: NodeId): NodeId {
  let fieldId = id;
  for (let up = mergedInto<S>(graph, fieldId); up !== undefined; up = mergedInto<S>(graph, fieldId)) {
    fieldId = up;
  }
  return fieldId;
}

/** Returns the field a caller's `offeredBy` stands for: where the root holds it, the field it merges into, as the
 * field holding a list the root declares is found, so naming the `allOf` entry or `then` holding the list reads the
 * same as naming the field; any other schema, or one the root holds in two or more places, which could stand for any
 * of their fields, as it stands
 */
function offeringField<S extends StrictRJSFSchema>(offeredBy: S, rootSchema: S): S {
  const graph = parseSchemaGraph<S>(rootSchema);
  const id = graph.byObject(offeredBy);
  // A schema merging into one the root holds in two or more places could stand for any of their fields too
  let shared = false;
  for (let up = id; up !== undefined && !shared; up = mergedInto<S>(graph, up)) {
    shared = graph.isShared(up);
  }
  const field = id === undefined || shared ? undefined : graph.node(fieldMergedInto<S>(graph, id));
  return field?.kind === 'schema' ? field.raw : offeredBy;
}

/** Returns where the option `option`, at `index` of the list `listing` names, is declared: where a declaration of the
 * field holds it, or, for one a merge of lists rebuilt, where `optionNode()` adopted it
 *
 * @param listing - The field offering the options and the keyword holding them
 * @param index - The index of the option in the list
 * @param option - The option
 * @returns - Where the option is declared
 */
function listedAt<S extends StrictRJSFSchema>({ seeding, keyword }: Listing<S>, index: number, option: S): Where<S> {
  const { graph, node } = optionNode<S>(seeding, keyword, index, option);
  return { graph, seeds: [{ node, refPath: [] }] };
}

/** Returns the score of one property's `formValue` against the `value` schema describing it, as
 * `calculateIndexScore()` adds it up:
 * - If the `value` is a `$ref` and the formValue is neither `undefined` nor `null`, it is scored as the definition it
 *   names, with the keywords beside it, as though written in its place. A recursive `$ref` names a definition holding
 *   that same `$ref` one level down, so only the form data, consumed a key at a time, bounds the descent.
 * - If the `value` contains an `anyOf` or `oneOf` and the formValue is neither `undefined` nor `null`, it scores what the
 *   option `getClosestMatchingOption()` picks among them scores.
 * - If the type of the `value` is 'object', `calculateIndexScore()` is called recursively with the formValue and the
 *   `value` itself as the sub-schema, plus one when the formValue is an object too.
 * - If the type of the `value` matches the guessed-type of the `formValue`, the score is 1, UNLESS the value has a
 *   truthy `default` or a `const`. In those case, if the `default` or `const` and the `formValue` match, the score is
 *   incremented by another 1 otherwise it is decremented by 1. A missing formValue is not compared to a `const`.
 *
 * Each `$ref` is resolved, and each subschema of the `value` read, where the declaration holding it sits.
 *
 * @param context - The `SchemaContext` that will be forwarded to all the APIs
 * @param rootSchema - The root JSON schema of the entire form
 * @param scored - The schema of the property, and its plan where it has been read from one
 * @param where - Returns where the property is declared
 * @param formValue - The form data the property holds
 * @returns - The property's score
 */
function propertyScore<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(context: SchemaContext<S, F>, rootSchema: S, scored: Scored<S>, where: () => Where<S>, formValue: unknown): number {
  const value = scored.schema;
  if (typeof value[REF_KEY] === 'string') {
    if (formValue == null) {
      return 0;
    }
    return propertyScore<T, S, F>(context, rootSchema, scoredAt<S, F>(context, where()), where, formValue);
  }
  const xxxOfKey = getXxxOfKey<S>(value);
  if (xxxOfKey && formValue != null) {
    return bestOption<unknown, S, F>(
      context,
      rootSchema,
      formValue,
      getByPath<unknown[]>(value, xxxOfKey),
      -1,
      getDiscriminatorFieldFromSchema<S>(value),
      { seeding: scored.plan ?? planAt<S, F>(context, where()), keyword: xxxOfKey, offeredBy: value },
    ).score();
  }
  if (value.type === 'object') {
    // If the structure is matching then give it a little boost in score
    const structureBoost = typeof formValue === 'object' && formValue !== null ? 1 : 0;
    const planned = scored.plan ?? planAt<S, F>(context, where());
    return (
      structureBoost + scopeScore<T, S, F>(context, rootSchema, { schema: value, plan: planned }, formValue, new Set())
    );
  }
  if (value.type !== guessType(formValue)) {
    return 0;
  }
  if (value.default) {
    // Score a value that matches the default higher and any other value lower. Only a truthy default is
    // scored: the check doesn't require `readOnly`, so scoring `default: false` would penalize a user who ticks
    // the box, the same way a truthy default already penalizes one who clears it
    return formValue === value.default ? 2 : 0;
  }
  if (value.const !== undefined && formValue !== undefined) {
    // If the schema contains a const value score the value that matches the const higher and any non-matching
    // value lower. A missing value is skipped: `guessType(undefined)` is 'null', so it reaches here for a
    // `const: null` property and would otherwise be penalized for not being `null`
    return formValue === value.const ? 2 : 0;
  }
  // TODO eventually, deal with enums/arrays
  return 1;
}

/** Recursive function that calculates the score of a `formData` against the given `schema`. The computation is fairly
 * simple. Initially the total score is 0. First the keys of `formData` that the schema's own `additionalProperties`
 * takes are stubbed among its `properties`, as `scoredOption()` describes, so a schema taking extra keys the data holds
 * scores as one with `properties`, whether or not it declares any. When `schema.properties` object exists, then each
 * property's form value, read from `formData` with its `key`, is scored against the property's schema, as
 * `propertyScore()` describes, and the scores are added up. A schema without `properties` scores 1 when its `type` is
 * the guessed-type of `formData`.
 * The score of each `allOf` entry, read through its `$ref`, is added to the schema's own, so options sharing a base
 * through a `$ref` beside their own keywords or through an `allOf` are told apart by the properties each adds. An
 * entry that is a `$ref` scores 0 where the `formData` is `undefined` or `null`, as a property's `$ref` does. Where an
 * entry reaches a reference that resolves to nothing or loops, through its `$ref`, its `allOf` entries or its
 * properties, the form has nothing to merge the `allOf` with, so none of its entries adds to the score.
 *
 * @param context - The `SchemaContext` that will be forwarded to all the APIs
 * @param rootSchema - The root JSON schema of the entire form
 * @param schema - The schema for which the score is being calculated
 * @param formData - The form data associated with the schema, used to calculate the score
 * @returns - The score a schema against the formData
 * @testSeam Exported for utils' own tests
 */
export function calculateIndexScore<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(context: SchemaContext<S, F>, rootSchema: S, schema?: S, formData?: unknown): number {
  if (!schema) {
    return 0;
  }
  return scopeScore<T, S, F>(
    context,
    rootSchema,
    scoredOption<S, F>(context, schema, rootSchema, formData),
    formData,
    new Set(),
  );
}

/** Returns the `allOf` entries of a scored schema, each with where it is declared: those of the chains of its plan,
 * less the `allOf` a `$ref` with keywords beside it reads as, which the plan's schema holds merged, or those of a
 * schema `retrieveSchema()` handed out, each read where it sits
 */
function allOfEntries<S extends StrictRJSFSchema>(scored: Scored<S>, rootSchema: S): [S, Where<S>][] {
  const { plan, schema } = scored;
  if (plan === undefined) {
    const entries: unknown = schema[ALL_OF_KEY];
    return (Array.isArray(entries) ? entries : [])
      .filter(isSchemaObject<S>)
      .map((entry): [S, Where<S>] => [entry, whereOf<S>(entry, rootSchema)]);
  }
  const providers = new Set<NodeId>();
  return plan.chains.flatMap((chain): [S, Where<S>][] => {
    const provider = chain.get(ALL_OF_KEY);
    if (provider === undefined || provider.node.conjunctionOf !== undefined || providers.has(provider.node.id)) {
      return [];
    }
    providers.add(provider.node.id);
    return plan.graph.subschemas(provider.node.id, ALL_OF_KEY).flatMap(([, id]): [S, Where<S>][] => {
      const node = plan.graph.node(id);
      return node.kind === 'schema'
        ? [[node.raw, { graph: plan.graph, seeds: [{ node: id, refPath: provider.refPath }] }]]
        : [];
    });
  });
}

const brokenReach = new KeyedMemo<boolean>();

/** Returns whether the subschema at `node` reaches a `$ref` that resolves to nothing or loops where a merge of it would:
 * through its `$ref` and its `allOf` entries, at any depth, and through its properties, one level down from a subschema
 * it reaches that way, whose own `$ref` and `allOf` a merge resolves too. A property of a property is merged only once
 * the form renders it, so a broken `$ref` there leaves the option to be scored. Walked with an explicit stack, since a
 * chain of definitions can be deeper than the call stack allows
 *
 * @param graph - The graph the node is in
 * @param node - The subschema
 * @returns - Whether a reference a merge of it resolves names nothing
 */
function reachesBrokenRef<S extends StrictRJSFSchema>(graph: SchemaGraph<S>, node: NodeId): boolean {
  return brokenReach.get([graph, node], () => {
    // A subschema reached as a property is walked again where it is reached otherwise, to enter its properties then
    const seen = [new Set<NodeId>(), new Set<NodeId>()];
    const pending: [NodeId, boolean][] = [[node, false]];
    for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
      const [id, isProperty] = next;
      const visited = seen[isProperty ? 1 : 0];
      const found = visited.has(id) ? undefined : graph.node(id);
      visited.add(id);
      if (found?.kind === 'invalid') {
        return true;
      }
      if (found?.kind === 'schema') {
        if (found.ref !== undefined) {
          pending.push([found.ref, isProperty]);
        }
        graph.subschemas(id, ALL_OF_KEY).forEach(([, child]) => pending.push([child, isProperty]));
        if (!isProperty) {
          graph.subschemas(id, PROPERTIES_KEY).forEach(([, child]) => pending.push([child, true]));
        }
      }
    }
    return false;
  });
}

/** Returns whether `retrieveSchema()` retrieves the subschema at `node` without throwing: whether no `$ref` a merge of
 * it resolves names nothing or loops, see `reachesBrokenRef()`
 *
 * @param graph - The graph the node is in
 * @param node - The subschema
 * @returns - Whether the subschema can be retrieved
 */
export function retrievesWithoutThrowing<S extends StrictRJSFSchema>(graph: SchemaGraph<S>, node: NodeId): boolean {
  return !reachesBrokenRef<S>(graph, node);
}

/** Returns the score `calculateIndexScore()` describes, counting a definition at this level of the data once however
 * many `allOf` entries name it and whatever the plan of the scope merged already, as a field's plan merges `X AND X` as
 * `X`: a base two entries share adds its properties once, and a definition whose `allOf` leads back to itself is not
 * scored again. Each property and entry is read where it is declared.
 *
 * @param context - The `SchemaContext` that will be forwarded to all the APIs
 * @param rootSchema - The root JSON schema of the entire form
 * @param scored - The schema for which the score is being calculated, and its plan where it was read from one
 * @param formData - The form data associated with the schema
 * @param counted - The definitions already scored at this level of the data, which this adds to
 * @returns - The score
 */
function scopeScore<T, S extends StrictRJSFSchema, F extends FormContextType>(
  context: SchemaContext<S, F>,
  rootSchema: S,
  scored: Scored<S>,
  formData: unknown,
  counted: Set<object>,
): number {
  const { schema, plan } = scored;
  if (plan !== undefined) {
    for (const id of plan.set) {
      const node = plan.graph.node(id);
      if (node.kind === 'schema') {
        counted.add(node.raw);
      }
    }
  }
  const own = isObject(schema.properties)
    ? Object.entries(schema.properties).reduce(
        // An own-property read, so a schema property legally named `toString`, `constructor` or `valueOf` reads the
        // data's own value rather than the one every object inherits, which would never look like missing data
        (score, [key, value]) =>
          isSchemaObject<S>(value)
            ? score +
              propertyScore<T, S, F>(
                context,
                rootSchema,
                { schema: value },
                () => propertyWhere<S>(scored, rootSchema, value, key),
                getByPath<T>(formData, key),
              )
            : score,
        0,
      )
    : Number(typeof schema.type === 'string' && schema.type === guessType(formData));
  const entries = allOfEntries<S>(scored, rootSchema);
  // A reference naming nothing says nothing about the data: whatever resolves the option to render it reports the broken
  // reference on its own
  if (entries.some(([, where]) => reachesBrokenRef<S>(where.graph, where.seeds[0].node))) {
    return own;
  }
  return entries.reduce((total, [entry, where]) => {
    // An entry's `$ref` is followed only for data to score, as a property's own `$ref` is: a property typed `object` is
    // scored from a fresh plan for its value, so for a recursive definition reached through the entry, only the data,
    // consumed a key at a time, bounds the descent
    if (typeof entry[REF_KEY] === 'string' && formData == null) {
      return total;
    }
    const declaring = where.graph.node(where.seeds[0].node);
    const target =
      declaring.kind === 'schema' && declaring.ref !== undefined ? where.graph.node(declaring.ref) : undefined;
    if (target?.kind === 'schema') {
      if (counted.has(target.raw)) {
        return total;
      }
      counted.add(target.raw);
    }
    return total + scopeScore<T, S, F>(context, rootSchema, scoredAt<S, F>(context, where), formData, counted);
  }, own);
}

/** Whether the schema at `node`, or one that applies wherever it applies, holds an `if` or one of the
 * `DEPENDENCY_KEYWORDS`
 */
function isConditional<S extends StrictRJSFSchema>(graph: SchemaGraph<S>, node: NodeId): boolean {
  return scopeOf<S>(graph, node, 'unconditional').some(({ raw }) => IF_KEY in raw || holdsDependencies(raw));
}

/** Whether scoring reads `option` through the subschema it stands for, rather than as `retrieveSchema()` handed it out */
function isReadAsWritten(option: StrictRJSFSchema): boolean {
  return !isHandedOut(option) || typeof option[REF_KEY] === 'string';
}

/** Returns an option as scoring reads it: a schema `retrieveSchema()` handed out as it stands, and any other through
 * the plan of the subschema it stands for, where `where` says or else where `retrieveSchema()` would read it, with the
 * extra keys of `formData` it takes stubbed among its `properties`, as the option a field shows for that data holds
 * them. An option takes the keys its own `additionalProperties` or `patternProperties` takes, even handed out beside an
 * object rendering its own field, which renders the extra keys of the option it shows. Where `stubsOwnKeys`, it also
 * takes those an absent keyword takes, as `additionalPropertiesWhenAbsent` says. A key a declaration in its scope
 * names whatever the data, as its `allOf` entries can, is not stubbed, since scoring reads the `allOf` entries' own. An
 * option as written that holds an `if` or `dependencies`, itself or in an `allOf` entry, is read as `retrieveSchema()`
 * hands it out for the data, which applies those, as the field shows it.
 */
function scoredOption<S extends StrictRJSFSchema, F extends FormContextType>(
  context: SchemaContext<S, F>,
  option: S,
  rootSchema: S,
  formData: unknown,
  where?: Where<S>,
  stubsOwnKeys = false,
): Scored<S> {
  const { graph, seeds } = where ?? whereOf<S>(option, rootSchema);
  // A handed-out option is read as retrieval left it, which stubbed the keys an absent keyword takes where its field
  // leaves them to it
  const plan = isReadAsWritten(option) ? planAt<S, F>(context, { graph, seeds }) : undefined;
  const retrieved = () => {
    // An option object two resources share resolves the `$ref`s it holds where it is listed
    const field =
      where === undefined
        ? fieldOf<S>(parseSchemaGraph<S>(rootSchema), option)
        : rootProvenance<S>(where.graph, where.seeds);
    // An option leaving the data's extra keys to the field offering it is handed out with none stubbed
    const { chain, declared } = field;
    return retrieveField<S, F>(
      context,
      stubsOwnKeys
        ? field
        : childProvenance<S>(field, { seeds: field.seeds, chain, declared, stubsOwnExtraKeys: false }, field.graph),
      formData,
    );
  };
  // Retrieval throws on a reference that resolves to nothing, so such an option is never retrieved here
  const broken = seeds.some(({ node }) => reachesBrokenRef<S>(graph, node));
  // Nor are the `then`, `else` and `dependencies` schemas of such an option told apart by the data
  const declares = (key: string) =>
    seeds.some(({ node }) => declaresUnconditionally<S>(graph, node, key)) ||
    (broken && plan !== undefined && seeds.some(({ node }) => declaredProperties<S>(graph, node, key).length > 0));
  const schema = plan?.schema ?? option;
  const isRetrievable = !broken && plan !== undefined;
  // An option of a list no field is known to offer, as one built in code or a copy passed without its `offeredBy`,
  // reads an absent keyword as `'forbid'`, since only the field offering it says whether it stubs those keys itself;
  // so does a handed-out option, which is read as retrieval left it whatever `offeredBy` says
  const stubContext: SchemaContext<S, F> =
    (stubsOwnKeys && plan !== undefined) || !readsAbsentAsAllowed<S, F>(context)
      ? context
      : { ...context, additionalPropertiesWhenAbsent: 'forbid' };
  // What a `then`, `else` or `dependencies` schema declares for the data is the option's as the field shows it, so an
  // option holding one is scored as it is handed out
  if (isRetrievable && seeds.some(({ node }) => isConditional<S>(graph, node))) {
    return scoredOption<S, F>(context, retrieved(), rootSchema, formData);
  }
  // An `allOf` entry can name the extra-key keywords, which retrieval merges into the option the field shows, so the
  // keys it takes are read off that option. One reaching a reference that resolves to nothing has no merge to read them
  // off
  const merged =
    isObject(formData) && isRetrievable && plan.chains.some((chain) => chain.has(ALL_OF_KEY)) ? retrieved() : undefined;
  const keyed =
    merged === undefined
      ? schema
      : EXTRA_KEY_KEYWORDS.reduce<S>((copy, keyword) => {
          const value: unknown = Reflect.get(merged, keyword);
          return value === undefined ? withoutKeys<S>(copy, keyword) : { ...copy, [keyword]: value };
        }, schema);
  if (!isObject(formData) || !allowsAdditionalProperties<S, F>(stubContext, keyed)) {
    return { schema, plan };
  }
  const keys = extraKeysOf<S>(schema, schema, undefined, formData).filter((key) => !declares(key));
  // Data holding no extra key is left as it is, since the copy would hold an empty `properties`, which scores apart
  // from none
  if (keys.length === 0) {
    return { schema, plan };
  }
  const extraData = Object.fromEntries(keys.map((key) => [key, formData[key]]));
  return { schema: stubExistingAdditionalProperties<unknown, S, F>(stubContext, keyed, rootSchema, extraData), plan };
}

/** The option `bestOption()` picks, with the score it gets, computed once it is asked for */
interface BestOption {
  readonly index: number;
  readonly score: () => number;
}

/** A value worked out for some data, a pick `bestOption()` made among them, with a copy of the data */
interface KeptForData<V> {
  readonly value: V;
  readonly data: unknown;
  /** Whether the copy keeps an object of the data as it is */
  readonly keeps: boolean;
}

/** The options picked for data held in an object or array, by validator, merge, root, flags, where each option is
 * declared, the option objects themselves, since an option's view scores the data apart from the option it was
 * retrieved from, and the data itself, with a copy of what the data held. Scoring an option list reads the lists nested
 * below it for each candidate, so without this every level of a recursion through options multiplies the matching done
 * below it by the number of candidates (#4990). Nothing changes the data while a call scores it, since a validator must
 * not change the data it checks (see `ValidatorType.isValid()`), so a pick made or found to hold during the outermost
 * call is reused for the rest of it without comparing again. A caller may mutate the data in place between calls, at
 * any depth, so a later call reuses a pick only where the data still holds what the copy holds. The copy keeps any
 * object but an array or a plain object, such as a `Date` or a class instance, as it is, so it can't show that object
 * changing in place: a pick whose copy keeps one is reused only during the outermost call that made it. Other data
 * scores no nested list and is not kept.
 */
const picked = new KeyedMemo<KeptForData<BestOption>>();

/** Which options of a list stub the data's extra keys, see `ownKeyStubs()`, by the validator, merge and reading of absent
 * keywords of a context, the root, the field offering the list and its keyword, the options and the data the field is
 * retrieved for, with a copy of that data, as a pick keeps one
 */
const ownKeyLists = new KeyedMemo<KeptForData<readonly boolean[]>>();

/** The picks, and the answers `ownKeyStubs()` keeps, made or found to hold for their data during the outermost
 * `bestOption()` call running, undefined between calls
 */
let checkedPicks: WeakSet<object> | undefined;

/** Returns the index of the option of `options` closest to `formData`, as `getClosestMatchingOption()` describes,
 * with each option matched as `optionMatches()` matches it, and that option's score
 *
 * @param context - The `SchemaContext` that will be forwarded to all the APIs
 * @param rootSchema - The root JSON schema of the entire form
 * @param formData - The form data associated with the schema
 * @param options - The list of options that can be selected from, boolean ones included
 * @param selectedOption - The index of the currently selected option, -1 for none
 * @param [discriminatorField] - The name of the property the options are told apart by
 * @param [listing] - The field and keyword listing the options, where each is scored as declared, or else each is
 *        scored where `retrieveSchema()` would read it
 * @param [offeredBy] - The field offering the options, read in place of the one the root declares them in where no
 *        `listing` names it
 * @returns - The index of the closest option, and the score a list nested under a property contributes with it
 */
function bestOption<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>(
  context: SchemaContext<S, F>,
  rootSchema: S,
  formData: T | undefined,
  options: readonly unknown[],
  selectedOption: number,
  discriminatorField?: string,
  listing?: Listing<S>,
  offeredBy?: S,
): BestOption {
  const optionNodes = options.map((option) => optionNodeOf<S>(option, rootSchema));
  const declaredAt = (index: number, option: S) =>
    listing === undefined ? undefined : listedAt<S>(listing, index, option);
  const compute = (
    whereDeclared: (index: number, option: S) => Where<S> | undefined,
    stubsOwnKeys: readonly boolean[],
  ) =>
    scoreOptions<T, S, F>(
      context,
      rootSchema,
      formData,
      options,
      optionNodes,
      selectedOption,
      discriminatorField,
      whereDeclared,
      stubsOwnKeys,
    );
  if (typeof formData !== 'object' || formData === null) {
    // A field holding such data renders none of its own beside an option to leave extra keys to
    return compute(
      declaredAt,
      options.map(() => true),
    );
  }
  const isOutermost = checkedPicks === undefined;
  const checked = checkedPicks ?? new WeakSet<object>();
  checkedPicks = checked;
  try {
    // What an option scores depends on where it is declared as well as on the option, since one object can sit in two
    // resources, each resolving the `$ref`s it holds against its own
    const declared = options.map((option, index) =>
      isSchemaObject<S>(option) ? declaredAt(index, option) : undefined,
    );
    const isRetrieved = options.some((option, index) => {
      const node = optionNodes[index];
      if (!isSchemaObject<S>(option) || typeof node === 'boolean' || !isReadAsWritten(option)) {
        return false;
      }
      const { graph, seeds } = declared[index] ?? { graph: node.graph, seeds: [node] };
      return seeds.some((seed) => isConditional<S>(graph, seed.node));
    });
    // An object rendering its own field beside an option stubs the data's extra keys itself. Only an option scored as it
    // is retrieved, and one taking the keys an absent keyword takes, score apart for that
    const stubsOwnKeys =
      isObject(formData) && (readsAbsentAsAllowed<S, F>(context) || isRetrieved)
        ? ownKeyStubs<S, F>(context, rootSchema, formData, options, listing, offeredBy, checked)
        : options.map(() => false);
    const keys = [
      context.validator,
      context.customMergeAllOf,
      // Decides whether an option whose `properties` name nothing matches the extra keys of the data
      optionMatchKey(context),
      rootSchema,
      discriminatorField,
      selectedOption,
      ...stubsOwnKeys,
      ...declared.flatMap((where) =>
        where === undefined ? [undefined] : [where.graph, ...where.seeds.map((seed) => seed.node)],
      ),
      ...options,
      formData,
    ];
    return keptForData(picked, keys, formData, checked, () => compute((index) => declared[index], stubsOwnKeys));
  } finally {
    if (isOutermost) {
      checkedPicks = undefined;
    }
  }
}

/** Which of `options` stub the extra keys of `formData` themselves: each but one beside which an object renders its own
 * field, the field the list `listing` names, or else `offeredBy`, or else the one the root declares it in, retrieved for
 * the data. Kept as a pick is, see `picked`, since retrieving the field is what every pick asks for, a pick made before
 * included
 */
function ownKeyStubs<S extends StrictRJSFSchema, F extends FormContextType>(
  context: SchemaContext<S, F>,
  rootSchema: S,
  formData: object,
  options: readonly unknown[],
  listing: Listing<S> | undefined,
  offeredBy: S | undefined,
  checked: WeakSet<object>,
): readonly boolean[] {
  const keys = [
    context.validator,
    context.customMergeAllOf,
    optionMatchKey(context),
    rootSchema,
    listing?.offeredBy ?? offeredBy,
    listing?.keyword,
    ...options,
    formData,
  ];
  return keptForData(ownKeyLists, keys, formData, checked, () => {
    const offering =
      listing ??
      (offeredBy === undefined
        ? declaredListing<S>(options, rootSchema)
        : { offeredBy: offeringField<S>(offeredBy, rootSchema), keyword: undefined });
    const offeredAt = offering === undefined ? undefined : whereOf<S>(offering.offeredBy, rootSchema);
    // A field reaching a reference that resolves to nothing, which retrieving it throws on, reads as no field offering
    // them. A `$ref` beside the list is followed in the field's own resource, which a detached copy would lose
    const field =
      offering === undefined ||
      offeredAt === undefined ||
      offeredAt.seeds.some(({ node }) => reachesBrokenRef<S>(offeredAt.graph, node))
        ? undefined
        : fieldTypeSchema<S, F>(
            context,
            withoutKeys<S>(
              typeof offering.offeredBy[REF_KEY] === 'string'
                ? planAt<S, F>(context, offeredAt).schema
                : offering.offeredBy,
              // A field a caller names can hold the options under either keyword, or through its `$ref`
              ...(offering.keyword === undefined ? [ANY_OF_KEY, ONE_OF_KEY] : [offering.keyword]),
            ),
            rootSchema,
            formData,
          );
    return options.map((option) => field !== undefined && !rendersOwnFieldBesideOption<S>(field, option));
  });
}

/** Returns the value `memo` keeps under `keys` for `formData` where it was worked out, or found to hold, during the
 * outermost `bestOption()` call running, `checked`, or where the data still holds what its copy holds, as `picked`
 * describes; else the one `compute` works out, kept with a copy of the data
 */
function keptForData<V>(
  memo: KeyedMemo<KeptForData<V>>,
  keys: readonly unknown[],
  formData: unknown,
  checked: WeakSet<object>,
  compute: () => V,
): V {
  const stored = memo.peek(keys);
  if (stored && (checked.has(stored) || (!stored.keeps && holdsCopy(stored.data, formData)))) {
    checked.add(stored);
    return stored.value;
  }
  const copy = copyOfData(formData);
  const made = { value: compute(), data: copy.data, keeps: copy.keeps };
  memo.set(keys, made);
  checked.add(made);
  return made.value;
}

/** A copy of some data, see `copyOfData()` */
interface DataCopy {
  readonly data: unknown;
  /** Whether the copy keeps an object of the data as it is */
  readonly keeps: boolean;
}

/** A copy of `data` in which every array and plain object is copied, an object with no prototype keeping none, and any
 * other object is kept as it is, since it can't be copied without knowing what kind of object it is
 */
export function copyOfData(data: unknown): DataCopy {
  if (Array.isArray(data)) {
    const items: readonly unknown[] = data;
    const copies = items.map(copyOfData);
    return { data: copies.map((copy) => copy.data), keeps: copies.some((copy) => copy.keeps) };
  }
  if (isPlainObject(data)) {
    const copies = Object.entries(data).map(([key, value]): [string, DataCopy] => [key, copyOfData(value)]);
    // `fromEntries()` defines each key as the object's own, a `__proto__` included
    const copy = Object.fromEntries(copies.map(([key, entry]) => [key, entry.data]));
    if (Object.getPrototypeOf(data) === null) {
      Object.setPrototypeOf(copy, null);
    }
    return { data: copy, keeps: copies.some(([, entry]) => entry.keeps) };
  }
  return { data, keeps: typeof data === 'object' && data !== null };
}

/** Whether `data` still holds what `copy`, a `copyOfData()` copy, holds: arrays item by item, plain objects key by key
 * and by whether they have a prototype, and the objects the copy kept as they are, by identity. A validator reads a
 * name the schema lists through the object's prototype, as Ajv does, so an object with no prototype and a plain one
 * holding the same keys can match different options. A deep equality that compares constructors would never find a
 * copy equal to an object holding an object under an own `constructor` key, and score such data afresh at every level
 * of a recursion (#4990)
 */
function holdsCopy(copy: unknown, data: unknown): boolean {
  if (Array.isArray(copy)) {
    const items: readonly unknown[] = copy;
    if (!Array.isArray(data) || data.length !== items.length) {
      return false;
    }
    const dataItems: readonly unknown[] = data;
    // Every index, a hole included, which `every()` would pass over
    for (let index = 0; index < items.length; index += 1) {
      if (!holdsCopy(items[index], dataItems[index])) {
        return false;
      }
    }
    return true;
  }
  if (isPlainObject(copy)) {
    const keys = Object.keys(copy);
    return (
      isPlainObject(data) &&
      Object.getPrototypeOf(data) === Object.getPrototypeOf(copy) &&
      Object.keys(data).length === keys.length &&
      keys.every((key) => Object.hasOwn(data, key) && holdsCopy(copy[key], data[key]))
    );
  }
  return Object.is(copy, data);
}

/** Whether the option `option` stands for is one a merge of lists built, see `isMergeBuilt()` */
function builtByMerge<S extends StrictRJSFSchema>(option: OptionNode<S>): boolean {
  if (typeof option === 'boolean') {
    return false;
  }
  const declared = option.graph.node(option.node);
  return declared.kind === 'schema' && isObject(declared.raw) && isMergeBuilt(declared.raw);
}

/** Ranks a tied option first by whether `formData` holds each key the scope of `option` requires whatever the data, see
 * `scopeOf()`, then by how many of the data's keys it takes, there or in `schema`, the option as `scoredOption()`
 * reads it, whose `properties` stub each extra key it takes: what matching and scoring pass over, read without the
 * validator, whose check of a whole option grows with each recursive choice in it
 */
function tieRank<S extends StrictRJSFSchema>(
  formData: GenericObjectType,
  option: OptionNode<S>,
  schema: unknown,
): number {
  const held = Object.keys(formData).filter((key) => formData[key] !== undefined);
  // Holding every required key outranks any count of taken keys, which is at most `held.length`
  const whole = held.length + 1;
  // Only a `true` option ties: a `false` one matches no data
  if (typeof option === 'boolean') {
    return whole;
  }
  // A `then` that may not apply to the data declares nothing here, as it requires nothing
  const scope = scopeOf(option.graph, option.node, 'unconditional');
  const holdsRequired = scope.every(({ raw }) => {
    const required: unknown = raw[REQUIRED_KEY];
    return !Array.isArray(required) || required.every((key) => held.includes(key));
  });
  const takers = [schema, ...scope.map(({ raw }) => raw)].filter((each) => isSchemaObject<S>(each));
  // A stub for a key the option forbids holds no value, so it takes nothing
  const taken = held.filter((key) =>
    takers.some((taker) => {
      const properties = taker.properties ?? {};
      return (
        Object.hasOwn(properties, key) &&
        (!hasSchemaMarker(properties[key], ADDITIONAL_PROPERTY_FLAG) ||
          getAdditionalPropertySchema<S>(taker, key) !== false)
      );
    }),
  ).length;
  return (holdsRequired ? whole : 0) + taken;
}

/** Picks the option for `bestOption()`, see `getClosestMatchingOption()` */
function scoreOptions<T, S extends StrictRJSFSchema, F extends FormContextType>(
  context: SchemaContext<S, F>,
  rootSchema: S,
  formData: T | undefined,
  options: readonly unknown[],
  optionNodes: readonly OptionNode<S>[],
  selectedOption: number,
  discriminatorField: string | undefined,
  declaredAt: (index: number, option: S) => Where<S> | undefined,
  stubsOwnKeys: readonly boolean[],
): BestOption {
  // Kept so a tie ranks each option by the keys the copy it scored takes
  const scored: (Scored<S> | undefined)[] = [];
  const optionScore = (index: number) => {
    const option = options[index];
    if (!isSchemaObject<S>(option)) {
      return 0;
    }
    scored[index] = scoredOption<S, F>(
      context,
      option,
      rootSchema,
      formData,
      declaredAt(index, option),
      stubsOwnKeys[index],
    );
    return scopeScore<T, S, F>(context, rootSchema, scored[index], formData, new Set());
  };
  // The score a list of options nested under a property contributes: what the picked option scores, plus one where the
  // data matches it, as the option picked here without scoring does
  const scoreOfMatch = (index: number) => {
    let score: number | undefined;
    return () => {
      score ??= 1 + optionScore(index);
      return score;
    };
  };
  // Options sharing the data's discriminator value, such as those a merge of lists builds from one option, are matched
  // and scored by the whole option, the discriminator having matched each
  const shared = simpleDiscriminatorMatch(optionNodes, formData, discriminatorField);
  if (shared?.length === 1) {
    return { index: shared[0], score: scoreOfMatch(shared[0]) };
  }
  const pool = shared ?? [...optionNodes.keys()];
  const validIndexes =
    formData === undefined
      ? []
      : pool.filter((index) =>
          optionMatches<S, F>(context, formData, optionNodes[index], shared ? undefined : discriminatorField),
        );
  if (validIndexes.length === 0 && formData !== undefined) {
    // A `$data` option takes the value every other option rejects, see `takesOtherValue()`. Which of two or more names
    // the value would take the data around it, so the selected one keeps it
    const takes = (index: number) => takesOtherValue<S>(optionNodes, index, formData);
    const otherValue = pool.includes(selectedOption) && takes(selectedOption) ? selectedOption : pool.find(takes);
    if (otherValue !== undefined) {
      return { index: otherValue, score: scoreOfMatch(otherValue) };
    }
  }
  if (validIndexes.length === 1) {
    return { index: validIndexes[0], score: scoreOfMatch(validIndexes[0]) };
  }
  // With no option matching, every option is a candidate, or each sharing the discriminator value, and the pick is
  // always one of the candidates
  const candidates = validIndexes.length > 0 ? validIndexes : pool;
  // A tie keeps the selected option where it is a candidate
  const first = candidates.includes(selectedOption) ? selectedOption : candidates[0];
  let best = { index: first, score: optionScore(first) };
  let tied = [first];
  for (const index of candidates) {
    if (index !== first) {
      const score = optionScore(index);
      if (score > best.score) {
        best = { index, score };
        tied = [index];
      } else if (score === best.score) {
        tied.push(index);
      }
    }
  }
  // Matching and scoring both pass over a missing `required` key, and a typed value differing from a `default` scores
  // as a missing one, so options such as the pairs a `then` list merges with the field's own can tie where only one
  // holds every key it requires, or takes every key the data holds
  // The selected option is the first tied one where it ties. A pair a merge of lists built keeps a tie only where it
  // ranks as well, while a written option keeps it, as an explicit pick stands
  if (
    isObject(formData) &&
    validIndexes.length > 0 &&
    tied.length > 1 &&
    (tied[0] !== selectedOption || builtByMerge(optionNodes[selectedOption]))
  ) {
    const ranks = tied.map((index) => tieRank<S>(formData, optionNodes[index], scored[index]?.schema));
    best = { index: tied[ranks.indexOf(Math.max(...ranks))], score: best.score };
  }
  const score = (shared !== undefined || validIndexes.includes(best.index) ? 1 : 0) + best.score;
  return { index: best.index, score: () => score };
}

/** Returns the index of the option of `options` closest to `formData`, as `getClosestMatchingOption()` describes,
 * with each option matched as `optionMatches()` matches it, and scored where `listing` declares it, such
 * as where the merge rebuilding its list adopted it, or else where `retrieveSchema()` would read it
 *
 * @param context - The `SchemaContext` that will be forwarded to all the APIs
 * @param rootSchema - The root JSON schema of the entire form
 * @param formData - The form data associated with the schema
 * @param options - The list of options that can be selected from, boolean ones included
 * @param selectedOption - The index of the currently selected option, -1 for none
 * @param [discriminatorField] - The name of the property the options are told apart by
 * @param [listing] - The field offering the options and the keyword holding them
 * @param [offeredBy] - The field offering the options, where no `listing` names it
 * @returns - The index of the closest option, or the `selectedOption` when there is none to pick
 */
export function closestOption<S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>(
  context: SchemaContext<S, F>,
  rootSchema: S,
  formData: unknown,
  options: readonly unknown[],
  selectedOption: number,
  discriminatorField?: string,
  listing?: Listing<S>,
  offeredBy?: S,
): number {
  // Only a caller's own list can be empty: a nested one is read through `getXxxOfKey()`, which never returns one
  if (options.length === 0) {
    return selectedOption;
  }
  return bestOption<unknown, S, F>(
    context,
    rootSchema,
    formData,
    options,
    selectedOption,
    discriminatorField,
    listing,
    offeredBy,
  ).index;
}

/** Determines which of the given `options` provided most closely matches the `formData`. An option whose
 * discriminator property's `const` or `enum` holds the data's value wins outright where no later option's holds it too;
 * where several do, such as the options a merge of lists builds from one option, only those are matched, each as a
 * whole. Otherwise the index of the one option that matches the data, as `getFirstMatchingOption()` matches an option,
 * is returned when exactly one does. Where none does, an option whose `const` is an Ajv `$data` reference takes data
 * every other option rejects by its `type`, `const` or `enum`, see `takesOtherValue()`: the `selectedOption` where it
 * is one, else the first.
 *
 * Otherwise the options that match, or all of them (all those holding the discriminator value, where several do) when
 * none does, are the candidates: each is scored by how closely
 * its properties and type match the data, and the candidate with the best score is returned. A tie among options the
 * data matches goes to the one holding each key its scope requires and declaring the most keys the data holds. A tied
 * `selectedOption` written in the list keeps the tie, and one a merge of lists built, as a `then` list merged with the
 * field's own builds its pairs or a `customMergeAllOf` merges two or more lists an `allOf` brings together, keeps it
 * only where it ranks as well. Any other tie goes to the `selectedOption` when it is a candidate and to the first
 * candidate otherwise, so an option that does not match the data is never returned while one does.
 *
 * @param context - The `SchemaContext` that will be forwarded to all the APIs
 * @param rootSchema - The root JSON schema of the entire form
 * @param formData - The form data associated with the schema
 * @param options - The list of options that can be selected from
 * @param [selectedOption=-1] - The index of the currently selected option, defaulted to -1 if not specified
 * @param [discriminatorField] - The optional name of the field within the options object whose value is used to
 *          determine which option is selected
 * @param [offeredBy] - The schema of the field offering the options, as written where it offers them, a `$ref` and the
 *          keywords beside it included. Under `additionalPropertiesWhenAbsent: 'allow'` it says whether an option takes
 *          the data's extra keys an absent keyword takes, or the field takes them beside it; without it, that is read
 *          off the field the root declares the options in, and options it declares nowhere take none. It has no effect on
 *          the options `retrieveSchema()` hands out, which are read as retrieval left them, so copy a retrieved field's
 *          own options, or retrieve each, before passing them with it. An object the root holds in two or more places is
 *          read as it stands, so name the field itself where it merges into another
 * @returns - The index of the option that is the closest match to the `formData`, or the `selectedOption` when there
 *          are no options
 */
export default function getClosestMatchingOption<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(
  context: SchemaContext<S, F>,
  rootSchema: S,
  formData: T | undefined,
  options: S[],
  selectedOption = -1,
  discriminatorField?: string,
  offeredBy?: S,
): number {
  return closestOption<S, F>(
    context,
    rootSchema,
    formData,
    options,
    selectedOption,
    discriminatorField,
    undefined,
    offeredBy,
  );
}
