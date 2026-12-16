import { CONST_KEY } from './constants.ts';
import constIsDataReference from './constIsDataReference.ts';
import type { RJSFSchema, StrictRJSFSchema } from './types.ts';

/** This function checks if the given `schema` matches a single constant value. This happens when either the schema has
 * an `enum` array with a single value or there is a `const` defined, other than an Ajv `$data` reference, which names
 * another value of the data, see `constIsDataReference()`.
 *
 * @param schema - The schema for a field
 * @returns - True if the `schema` has a single constant value, false otherwise
 */
export default function isConstant<S extends StrictRJSFSchema = RJSFSchema>(schema: S) {
  return (
    (Array.isArray(schema.enum) && schema.enum.length === 1) ||
    (CONST_KEY in schema && !constIsDataReference<S>(schema))
  );
}
