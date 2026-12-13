import { RJSF_PROVENANCE_KEY } from '../../constants.ts';
import type { RJSFSchema, StrictRJSFSchema } from '../../types.ts';
import { seedsKey } from './mergePlan.ts';
import type { DeclaredTypes, Seed } from './mergePlan.ts';
import type { NodeId, SchemaGraph } from './parseSchemaGraph.ts';

/** The plan sets of a field's ancestors since its chain last restarted, which the set-equality guard checks a field's
 * own plan set against. Interned per graph: one parent chain extended by one set is one chain.
 */
export interface GuardChain {
  readonly id: number;
  readonly parent?: GuardChain;
  /** The `setKey` of the plan this link adds */
  readonly setKey: string;
  /** Whether a plan with the set `setKey` is on the chain */
  has(setKey: string): boolean;
}

/** What a field's provenance records beyond its graph and its parent: its seeds and the guard chain of its ancestors */
interface ProvenanceFields {
  readonly seeds: readonly Seed[];
  readonly chain?: GuardChain;
  /** For an `anyOf`/`oneOf` option, the set and `setKey` of the plan of the field offering it: an option whose own plan
   * adds nothing to that set renders nothing beside the selector
   */
  readonly optionOf?: {
    readonly setKey: string;
    readonly set: ReadonlySet<NodeId>;
  };
  /** For an `anyOf`/`oneOf` option, and a copy of one, what the field offering it declares of its `type`: the option is
   * retrieved and its defaults computed as part of that field, so its `if`s are checked as the field's are, see
   * `PlanPolicy.declared`
   */
  readonly declared?: DeclaredTypes;
  /** For an `anyOf`/`oneOf` option, whether it stubs the extra keys of its data itself, which it does when the field
   * offering it renders no field of its own beside it to stub them with
   */
  readonly stubsOwnExtraKeys?: boolean;
  /** For an extra key its parent stubs, which each view of it is flagged as and typed as the stub is */
  readonly extraKey?: boolean;
  /** Option lists merged beside `dependencies` into the view this provenance stamps: `true` where a list beside
   * `dependencies` itself merged an option, or the sorted `dependencies` entry keys whose option lists merged one, so a
   * copy of the view keeps what retrieval merged for its data without re-planning with no data
   */
  readonly mergedDependencyOptions?: true | readonly string[];
}

/** A copy's provenance: the field it is the schema of, by the graph it was planned in and the seeds and chain the
 * recursion rule reads. Interned per graph, so an equal provenance is the same object.
 */
export interface Provenance<S extends StrictRJSFSchema = RJSFSchema> extends ProvenanceFields {
  readonly id: number;
  readonly graph: SchemaGraph<S>;
  readonly parent?: Provenance<S>;
}

/** The interned values of one graph: equal values are one object, which `replaceEqualDeep()` needs, since it compares
 * symbol-keyed values by identity
 */
interface InternTable {
  readonly chains: Map<string, GuardChain>;
  readonly provenances: Map<string, object>;
  /** The provenance of a field of one node, seeded as written, by that node: a schema a caller passes is one, whose
   * provenance is read on every call */
  readonly roots: Map<NodeId, object>;
}

const tables = new WeakMap<object, InternTable>();

/** The ids of chains and provenances, drawn from one counter for every graph: a graph extending the root interns
 * chains and provenances that came from the root beside its own, by id, so an id has to name one value across graphs
 */
let lastId = 0;

function takeId(): number {
  lastId += 1;
  return lastId;
}

/** The graph each interned provenance was planned in, which is how a value read back is known to be one */
// oxlint-disable-next-line typescript/no-unnecessary-type-arguments -- the widest schema type, which `RJSFSchema` equals only while it stays an alias
const provenanceGraphs = new WeakMap<object, SchemaGraph<StrictRJSFSchema>>();

function tableOf(graph: object): InternTable {
  let table = tables.get(graph);
  if (table === undefined) {
    table = { chains: new Map(), provenances: new Map(), roots: new Map() };
    tables.set(graph, table);
  }
  return table;
}

/** Returns `chain` extended by the plan set `setKey`, or a chain of that set alone when there is no `chain`
 *
 * @param graph - The graph the plans are of
 * @param chain - The chain to extend, if there is one
 * @param setKey - The `setKey` of the plan to add
 * @returns - The interned chain
 */
export function extendChain(graph: object, chain: GuardChain | undefined, setKey: string): GuardChain {
  const table = tableOf(graph);
  const key = `${chain?.id ?? ''}>${setKey}`;
  const interned = table.chains.get(key);
  if (interned !== undefined) {
    return interned;
  }
  const keys = new Set<string>([setKey]);
  for (let link = chain; link !== undefined; link = link.parent) {
    keys.add(link.setKey);
  }
  const extended: GuardChain = Object.freeze({
    id: takeId(),
    parent: chain,
    setKey,
    has: (candidate: string) => keys.has(candidate),
  });
  table.chains.set(key, extended);
  return extended;
}

/** Whether `value` is a provenance planned in `graph` or in a graph extending it with a schema from outside the root */
function isProvenanceOf<S extends StrictRJSFSchema>(value: unknown, graph: SchemaGraph<S>): value is Provenance<S> {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  for (let owner = provenanceGraphs.get(value); owner !== undefined; owner = owner.base) {
    if (owner === graph) {
      return true;
    }
  }
  return false;
}

function intern<S extends StrictRJSFSchema>(
  graph: SchemaGraph<S>,
  fields: ProvenanceFields,
  parent?: Provenance<S>,
): Provenance<S> {
  const table = tableOf(graph);
  const key = [
    parent?.id,
    seedsKey(fields.seeds),
    fields.chain?.id,
    fields.optionOf?.setKey,
    JSON.stringify(fields.declared),
    fields.stubsOwnExtraKeys,
    fields.extraKey,
    JSON.stringify(fields.mergedDependencyOptions),
  ].join('|');
  const interned = table.provenances.get(key);
  if (isProvenanceOf(interned, graph)) {
    return interned;
  }
  const provenance: Provenance<S> = {
    id: takeId(),
    graph,
    parent,
    seeds: Object.freeze(
      fields.seeds.map((seed) => Object.freeze({ ...seed, refPath: Object.freeze([...seed.refPath]) })),
    ),
    chain: fields.chain,
    optionOf: fields.optionOf,
    declared: fields.declared,
    stubsOwnExtraKeys: fields.stubsOwnExtraKeys,
    extraKey: fields.extraKey,
    mergedDependencyOptions: Array.isArray(fields.mergedDependencyOptions)
      ? Object.freeze([...fields.mergedDependencyOptions])
      : fields.mergedDependencyOptions,
  };
  // A printed schema shows its stamp through this rather than the whole graph the stamp points into, as the diff of a
  // failed comparison prints it
  Object.defineProperty(provenance, 'toJSON', { value: () => `provenance ${provenance.id}` });
  Object.freeze(provenance);
  provenanceGraphs.set(provenance, graph);
  table.provenances.set(key, provenance);
  return provenance;
}

/** Returns the provenance of a call root: a field with no parent, no chain and the given seeds
 *
 * @param graph - The graph the field is planned in
 * @param seeds - The field's seeds
 * @param [declared] - For an option, what the field offering it declares of its `type`, see `Provenance.declared`
 * @returns - The interned provenance
 */
export function rootProvenance<S extends StrictRJSFSchema = RJSFSchema>(
  graph: SchemaGraph<S>,
  seeds: readonly Seed[],
  declared?: DeclaredTypes,
): Provenance<S> {
  const [seed] = seeds;
  if (seeds.length !== 1 || seed.refPath.length > 0 || seed.scope !== undefined || declared !== undefined) {
    return intern(graph, { seeds, declared });
  }
  const { roots } = tableOf(graph);
  const known = roots.get(seed.node);
  if (isProvenanceOf(known, graph)) {
    return known;
  }
  const provenance = intern(graph, { seeds });
  roots.set(seed.node, provenance);
  return provenance;
}

/** Returns the provenance of a child of the field `parent` is the provenance of
 *
 * @param parent - The parent field's provenance
 * @param fields - The child's seeds, chain and flags
 * @param [graph=parent.graph] - The graph the child is planned in, when it is not the parent's
 * @returns - The interned provenance
 */
export function childProvenance<S extends StrictRJSFSchema = RJSFSchema>(
  parent: Provenance<S>,
  fields: ProvenanceFields,
  graph: SchemaGraph<S> = parent.graph,
): Provenance<S> {
  return intern(graph, fields, parent);
}

/** Returns a copy of `schema` carrying `provenance` under `RJSF_PROVENANCE_KEY`, which a spread of the copy keeps: a
 * `WeakMap` keyed by the copy would lose it on the spreads consumers make of their schema
 *
 * @param schema - The schema to copy
 * @param provenance - The provenance to stamp it with
 * @returns - The stamped copy
 */
export function stamp<S extends StrictRJSFSchema = RJSFSchema>(schema: S, provenance: Provenance<S>): S {
  return { ...schema, [RJSF_PROVENANCE_KEY]: provenance };
}

/** The provenance of the field each copy's field was copied from, see `copyProvenance()` */
const copiedFields = new WeakMap<object, Provenance>();

/** Returns the provenance of the field a copy of a schema handed out for `copied` is the schema of: a child of
 * `copied` holding `fields`, recorded as its copy, see `copiedFieldOf()`
 *
 * @param copied - The provenance of the field the copy was made of
 * @param fields - The copy's seeds, chain and flags
 * @param graph - The graph the copy is adopted in
 * @returns - The interned provenance
 */
export function copyProvenance<S extends StrictRJSFSchema = RJSFSchema>(
  copied: Provenance<S>,
  fields: ProvenanceFields,
  graph: SchemaGraph<S>,
): Provenance<S> {
  const copy = childProvenance(copied, fields, graph);
  copiedFields.set(copy, copied);
  return copy;
}

/** Returns the provenance of the field the copy `provenance` is the field of was copied from, or undefined where it is
 * no copy's. A copy's own node holds the lists it copied as they were handed out, so the lists as written are read
 * from that field
 *
 * @param provenance - The provenance
 * @returns - The provenance of the field copied, if any
 */
export function copiedFieldOf<S extends StrictRJSFSchema = RJSFSchema>(
  provenance: Provenance<S>,
): Provenance<S> | undefined {
  return copiedFields.get(provenance) as Provenance<S> | undefined;
}

/** Returns `provenance` for an extra key its parent stubs, see `ProvenanceFields.extraKey`
 *
 * @param provenance - The provenance of the key's subschema as retrieved
 * @returns - The interned provenance
 */
export function extraKeyProvenance<S extends StrictRJSFSchema = RJSFSchema>(provenance: Provenance<S>): Provenance<S> {
  return intern(provenance.graph, { ...provenance, extraKey: true }, provenance.parent);
}

/** Returns `provenance` carrying `mergedDependencyOptions` for a handed-out view, or stripped back to its base field
 * provenance when `mergedDependencyOptions` is `undefined`, preserving any `copiedFieldOf()` link
 *
 * @param provenance - The field's provenance
 * @param mergedDependencyOptions - What the view's plan merged beside `dependencies`, or `undefined` to strip it
 * @returns - The interned provenance
 */
export function viewProvenance<S extends StrictRJSFSchema = RJSFSchema>(
  provenance: Provenance<S>,
  mergedDependencyOptions: true | readonly string[] | undefined,
): Provenance<S> {
  if (mergedDependencyOptions === undefined && provenance.mergedDependencyOptions === undefined) {
    return provenance;
  }
  const stamped = intern(provenance.graph, { ...provenance, mergedDependencyOptions }, provenance.parent);
  const copied = copiedFieldOf<S>(provenance);
  if (copied !== undefined) {
    copiedFields.set(stamped, copied);
  }
  return stamped;
}

/** Returns the provenance `schema` was stamped with, whatever graph it was planned in
 *
 * @param schema - The schema to read the stamp off
 * @returns - The provenance, or undefined for an unstamped schema
 */
export function provenanceOf<S extends StrictRJSFSchema = RJSFSchema>(schema: unknown): Provenance<S> | undefined {
  const provenance: unknown =
    typeof schema === 'object' && schema !== null ? Reflect.get(schema, RJSF_PROVENANCE_KEY) : undefined;
  return isInterned<S>(provenance) ? provenance : undefined;
}

/** Whether `value` is a provenance interned for some graph, as `isProvenanceOf()` tells one for a given graph */
function isInterned<S extends StrictRJSFSchema>(value: unknown): value is Provenance<S> {
  return typeof value === 'object' && value !== null && provenanceGraphs.has(value);
}

/** Returns the provenance `schema` was stamped with, when it was planned in `graph` or in a graph extending it. A
 * stamp from another graph is one from an earlier root, so the schema is a call root of this one.
 *
 * @param schema - The schema to read the stamp off
 * @param graph - The graph of the current root
 * @returns - The provenance, or undefined for an unstamped schema or one stamped in another graph
 */
export function readProvenance<S extends StrictRJSFSchema = RJSFSchema>(
  schema: unknown,
  graph: SchemaGraph<S>,
): Provenance<S> | undefined {
  const provenance = provenanceOf<S>(schema);
  return isProvenanceOf(provenance, graph) ? provenance : undefined;
}
