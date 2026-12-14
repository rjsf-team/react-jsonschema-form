import { ALL_OF_KEY, REF_KEY } from './constants.ts';
import { withoutKeys } from './schema/graph/mergePlan.ts';
import type { NodeId, ObjectNode, SchemaGraph } from './schema/graph/parseSchemaGraph.ts';
import { planOfView } from './schema/retrieveSchema.ts';
import { resolveUri } from './schemaUri.ts';
import type { RJSFSchema, StrictRJSFSchema } from './types.ts';

/** The branches `readableBranch()` returned, by node, so that a branch is the same object each time it is returned */
const readableBranches = new WeakMap<object, object>();

/** Returns the branch `branch` holds as written, or, where its `$ref` or `allOf` leads to a `$ref` naming a schema the
 * root doesn't hold, which only the validator may have been given, the `allOf` of everything else they lead to, so that
 * the values written beside such a `$ref` can be read
 */
function readableBranch(graph: SchemaGraph, branch: ObjectNode): object {
  let holdsUnknown = false;
  const entered = new Set<NodeId>();
  const read = (id: NodeId | undefined, baseUri = ''): unknown => {
    const node = id === undefined || entered.has(id) ? undefined : graph.node(id);
    if (!node) {
      return {};
    }
    entered.add(node.id);
    if (node.kind === 'boolean') {
      return node.value;
    }
    if (node.kind === 'schema') {
      return {
        ...withoutKeys(node.raw, REF_KEY),
        [ALL_OF_KEY]: [
          read(node.ref, node.baseUri),
          ...graph.subschemas(node.id, ALL_OF_KEY).map(([, part]) => read(part)),
        ],
      };
    }
    if (node.reason !== 'unknown-resource') {
      // Absolute, since the copy holding it isn't in the resource the `$ref` is written in
      return { [REF_KEY]: resolveUri(baseUri, node.ref) };
    }
    holdsUnknown = true;
    return read(node.target);
  };
  let readable = readableBranches.get(branch);
  if (!readable) {
    const rebuilt = read(branch.id) as object;
    readable = holdsUnknown ? rebuilt : branch.raw;
    readableBranches.set(branch, readable);
  }
  return readable;
}

/** Returns the `then` and `else` of each `if` that `retrieveSchema()` resolved `retrieved` by, wherever the `if` is
 * written: the branch merged in and the one left out alike. It leaves out the `if` of a field that takes neither branch
 * while it has no data, which is one that lists its own values or whose `type` allows no object or array, unless
 * `withNoValue` is set
 *
 * @param retrieved - A schema `retrieveSchema()` returned
 * @param [withNoValue=false] - Whether to return the branches of such a field too
 * @returns - The branches as written, but without a `$ref` to a schema the root schema doesn't hold, or an empty list for
 *          any other schema
 */
export default function getConditionBranches<S extends StrictRJSFSchema = RJSFSchema>(
  retrieved: S,
  withNoValue = false,
): S[] {
  const plan = planOfView(retrieved);
  return plan
    ? plan.checked.flatMap(({ noValue, branches = [] }) =>
        (noValue && !withNoValue ? [] : branches).flatMap((branch) => {
          const node = branch === undefined ? undefined : plan.graph.node(branch);
          return node?.kind === 'schema' ? [readableBranch(plan.graph, node) as S] : [];
        }),
      )
    : [];
}
