import { ANY_OF_KEY, ONE_OF_KEY } from '../../constants.ts';
import type { MergePlan } from './mergePlan.ts';

/** The plan each schema `retrieveSchema()` handed out was merged from, or the one `replaceEqualDeep()` copied was, which
 * says what it merged, see `planOfView()`
 */
export const viewPlans = new WeakMap<object, MergePlan | undefined>();

/** The schemas `retrieveSchema()` handed out. A schema found here is one of them as it was handed out, or a copy
 * `replaceEqualDeep()` made of one, which is deep-equal to it, so it is resolved from its provenance alone; one that
 * only carries a provenance is a copy a caller made of one, possibly with keywords of its own, so it is resolved from
 * its keywords.
 */
const handedOut = new WeakSet<object>();

/** Records `schema` as one `retrieveSchema()` handed out
 *
 * @param schema - The schema handed out
 */
export function markHandedOut(schema: object): void {
  handedOut.add(schema);
  for (const keyword of [ONE_OF_KEY, ANY_OF_KEY]) {
    const list: unknown = Reflect.get(schema, keyword);
    if (Array.isArray(list)) {
      handedOutLists.add(list);
    }
  }
}

/** The `anyOf`/`oneOf` lists of the schemas `retrieveSchema()` handed out, which a copy spreading one keeps */
const handedOutLists = new WeakSet<object>();

/** Returns whether `list` is an `anyOf`/`oneOf` list of a schema `retrieveSchema()` handed out, as a copy of it that
 * keeps the list holds, rather than one a caller put in its place
 *
 * @param list - The list to check
 * @returns - Whether it was handed out
 */
export function isHandedOutList(list: unknown): boolean {
  return typeof list === 'object' && list !== null && handedOutLists.has(list);
}

/** Returns whether `schema` is one `retrieveSchema()` handed out, or a copy `replaceEqualDeep()` made of one
 *
 * @param schema - The schema to check
 * @returns - Whether it was handed out
 */
export function isHandedOut(schema: object): boolean {
  return handedOut.has(schema);
}
