import { ALL_OF_KEY, REF_KEY } from './constants.ts';
import { isSchemaObject } from './isObject.ts';
import { withoutKeys } from './schema/graph/mergePlan.ts';
import type { MergePlan } from './schema/graph/mergePlan.ts';
import type { NodeId } from './schema/graph/parseSchemaGraph.ts';
import { planOfView } from './schema/retrieveSchema.ts';
import { resolveUri } from './schemaUri.ts';
import type { RJSFSchema, StrictRJSFSchema } from './types.ts';

type SkippedFields = 'listed' | 'noValue' | false;

/** The branches `readableAt()` returned, by node, so that a branch is the same object each time it is returned */
const readableBranches = new WeakMap<object, unknown>();

/** Returns the schema as written, as `writtenAt()` does, or, where the `$ref` or `allOf` of the node `branch` leads to a
 * `$ref` naming a schema the root doesn't hold, which only the validator may have been given, the `allOf` of everything
 * else they lead to, so that the values written beside such a `$ref` can be read
 */
function readableAt<S extends StrictRJSFSchema>(plan: MergePlan<S>, branch: NodeId): S | boolean | undefined {
  const { graph } = plan;
  let holdsUnknown = false;
  const entered = new Set<NodeId>();
  const read = (id: NodeId | undefined, baseUri = ''): unknown => {
    if (id === undefined || entered.has(id)) {
      return {};
    }
    entered.add(id);
    const node = graph.node(id);
    if (node.kind === 'boolean') {
      return node.value;
    }
    if (node.kind === 'schema') {
      return {
        ...withoutKeys(node.raw, REF_KEY),
        [ALL_OF_KEY]: [read(node.ref, node.baseUri), ...graph.subschemas(id, ALL_OF_KEY).map(([, part]) => read(part))],
      };
    }
    if (node.reason !== 'unknown-resource') {
      // Absolute, since the copy holding it isn't in the resource the `$ref` is written in
      return { [REF_KEY]: resolveUri(baseUri, node.ref) };
    }
    holdsUnknown = true;
    return read(node.target);
  };
  const key = graph.node(branch);
  if (!readableBranches.has(key)) {
    const rebuilt = read(branch);
    readableBranches.set(key, holdsUnknown ? rebuilt : writtenAt(plan, branch));
  }
  return readableBranches.get(key) as S | boolean | undefined;
}

/** Returns the `then` and `else` of each `if` that `retrieveSchema()` resolved `retrieved` by, wherever the `if` is
 * written: the branch merged in and the one left out alike. It leaves out the `if` of a field that lists its own values,
 * which a branch can only narrow, unless `skip` says otherwise
 *
 * @param retrieved - A schema `retrieveSchema()` returned
 * @param [skip='listed'] - The fields whose `if`s to leave out: `'noValue'` also leaves out those that take neither branch
 * while they have no data, as their `type` allows no object or array, and `false` leaves out none
 * @returns - The branches as written, but without a `$ref` to a schema the root schema doesn't hold, or an empty list for
 *          any other schema
 */
export default function getConditionBranches<S extends StrictRJSFSchema = RJSFSchema>(
  retrieved: S,
  skip: SkippedFields = 'listed',
): S[] {
  return conditionBranches<S>(retrieved, false, skip)
    .flat()
    .filter((branch) => isSchemaObject<S>(branch));
}

/** Returns the `then` and `else` of each `if` `getConditionBranches()` reads, in pairs, a boolean or missing one included.
 * With `ownOnly`, it leaves out the `if`s a branch holds, which are read only while the data takes that branch, and
 * returns a branch only the validator can resolve as written. `skip` is that of `getConditionBranches()`
 */
export function conditionBranches<S extends StrictRJSFSchema>(
  retrieved: S,
  ownOnly = false,
  skip: SkippedFields = 'listed',
) {
  const plan = planOfView(retrieved) as MergePlan<S> | undefined;
  return plan
    ? plan.checked.flatMap(({ branches, inBranch, ...fields }) =>
        branches && !(skip && fields[skip]) && !(ownOnly && inBranch)
          ? [branches.map((id) => (id === undefined ? undefined : (ownOnly ? writtenAt : readableAt)(plan, id)))]
          : [],
      )
    : [];
}

/** Returns the schema as written that the node `id` of a plan's graph stands for */
export function writtenAt<S extends StrictRJSFSchema>({ graph }: MergePlan<S>, id: NodeId): S | boolean | undefined {
  const node = graph.node(id);
  if (node.kind === 'boolean') {
    return node.value;
  }
  /* v8 ignore next -- a `$ref` to nothing is a node of its own, which throws before a plan holds it */
  return node.kind === 'schema' ? node.raw : undefined;
}
