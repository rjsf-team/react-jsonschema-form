import isObject from './isObject.ts';
import type { RJSFSchema, StrictRJSFSchema } from './types.ts';

/** Whether the retrieved `schema` allows no value, as `retrieveSchema()` reads every spelling of one: with a `not` that
 * any value meets, `{}` or `true`
 *
 * @param schema - The retrieved schema
 * @returns - True when no value is valid against it
 */
export default function allowsNoValue<S extends StrictRJSFSchema = RJSFSchema>(schema: S): boolean {
  const { not } = schema;
  return not === true || (isObject(not) && Object.keys(not).length === 0);
}
