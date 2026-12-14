import { planOfView } from './schema/retrieveSchema.ts';
import type { RJSFSchema, StrictRJSFSchema } from './types.ts';

/** Returns the `then` and `else` of each `if` that `retrieveSchema()` resolved `retrieved` by, wherever the `if` is
 * written: the branch merged in and the one left out alike. It leaves out the `if` of a field that takes neither branch
 * while it has no data, which is one that lists its own values or whose `type` allows no object or array, unless
 * `withNoValue` is set
 *
 * @param retrieved - A schema `retrieveSchema()` returned
 * @param [withNoValue=false] - Whether to return the branches of such a field too
 * @returns - The branches as written, or an empty list for any other schema
 */
export default function getConditionBranches<S extends StrictRJSFSchema = RJSFSchema>(
  retrieved: S,
  withNoValue = false,
): S[] {
  const plan = planOfView(retrieved);
  return (plan?.checked ?? []).flatMap(({ noValue, branches = [] }) =>
    noValue && !withNoValue
      ? []
      : branches.flatMap((branch) => {
          const node = branch === undefined ? undefined : plan?.graph.node(branch);
          return node?.kind === 'schema' ? [node.raw as S] : [];
        }),
  );
}
