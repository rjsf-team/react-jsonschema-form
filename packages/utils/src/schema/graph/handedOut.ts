import { ANY_OF_KEY, ONE_OF_KEY, RJSF_PLAN_KEY } from '../../constants.ts';
import { mergedBesideDependencies, mergedEntryOption } from './mergePlan.ts';
import type { MergePlan } from './mergePlan.ts';

/** The plan each schema `retrieveSchema()` handed out was merged from, or the one `replaceEqualDeep()` copied was, which
 * says what it merged, see `planOfView()`
 */
export const viewPlans = new WeakMap<object, MergePlan | undefined>();

/** Records `plan` as the one `view`, a schema `retrieveSchema()` hands out, was merged from. Where it merged an option
 * beside `dependencies`, which only the data may have applied, `view` carries it under `RJSF_PLAN_KEY` too, so a copy
 * a caller spreads of it is filled as `view` is, see `carriedPlanOf()`
 *
 * @param view - The schema handed out
 * @param plan - The plan it was merged from
 */
export function recordPlan(view: object, plan: MergePlan): void {
  viewPlans.set(view, plan);
  if (plan.choices.some(mergedBesideDependencies) || plan.checked.some(mergedEntryOption)) {
    Reflect.set(view, RJSF_PLAN_KEY, plan);
  } else {
    // A view built from a copy a caller passed back in keeps the copy's plan through the spreads that built it
    Reflect.deleteProperty(view, RJSF_PLAN_KEY);
  }
}

/** Returns the plan `schema` carries under `RJSF_PLAN_KEY`, see `recordPlan()`
 *
 * @param schema - A schema `retrieveSchema()` handed out, or a copy of one
 * @returns - The plan, or undefined where it carries none
 */
export function carriedPlanOf(schema: object): MergePlan | undefined {
  return Reflect.get(schema, RJSF_PLAN_KEY) as MergePlan | undefined;
}

/** Returns whether the plans two schemas carry under `RJSF_PLAN_KEY` merged the same nodes of the same graph, so each
 * fills its defaults alike: a plan is built anew on every miss of the view cache, which an inline `customMergeAllOf`
 * makes every render, so comparing them by identity would share no such schema across renders
 *
 * @param a - One schema carrying a plan
 * @param b - The other
 * @returns - Whether their plans merged alike
 */
export function carriedPlansAlike(a: object, b: object): boolean {
  const [planA, planB] = [a, b].map((schema) => Reflect.get(schema, RJSF_PLAN_KEY) as MergePlan | undefined);
  // A caller may have set the key to `undefined` on one of them rather than deleting it
  return planA !== undefined && planB !== undefined && planA.graph === planB.graph && planA.setKey === planB.setKey;
}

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
