import type { JSONSchema7Type } from 'json-schema';

import { CONST_KEY } from './constants.ts';
import getSchemaType from './getSchemaType.ts';
import isObject from './isObject.ts';
import type { RJSFSchema, StrictRJSFSchema } from './types.ts';

/** Checks whether the `const` of `schema` is an Ajv `$data` reference: an object holding a string `$data`, on a schema
 * that isn't an object or an array, whose `const` such an object could be as it stands. An untyped schema counts, as
 * `getSchemaType()` guesses no type from the reference. Only the schema's shape is read, so the answer is the same
 * whichever validator the form uses
 *
 * @param schema - The schema to check if the const is a `$data` reference
 * @returns - true if the schema's `const` is a `$data` reference, otherwise false
 */
export default function constIsDataReference<S extends StrictRJSFSchema = RJSFSchema>(schema: S): boolean {
  const schemaConst = schema[CONST_KEY] as JSONSchema7Type & { $data: string };
  if (!isObject(schemaConst) || typeof schemaConst.$data !== 'string') {
    return false;
  }
  const schemaType = getSchemaType<S>(schema);
  return schemaType !== 'object' && schemaType !== 'array';
}
