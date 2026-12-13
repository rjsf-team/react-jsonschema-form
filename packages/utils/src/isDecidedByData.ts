import { planOfView } from './schema/retrieveSchema.ts';
import type { RJSFSchema, StrictRJSFSchema } from './types.ts';

/** Returns whether `retrieveSchema()` read the data to resolve `retrieved`: to check an `if`, wherever it is written, or
 * to apply `dependencies`. Where it read none, it resolves the schema alike for any data, but for its `properties`: the
 * extra keys of the data are added to them, and one a `patternProperties` matches is resolved for the data it holds
 *
 * @param retrieved - A schema `retrieveSchema()` returned
 * @returns - Whether the data decided it, or true for any other schema, of which nothing is known
 */
export default function isDecidedByData<S extends StrictRJSFSchema = RJSFSchema>(retrieved: S): boolean {
  return planOfView(retrieved)?.readsData !== false;
}
