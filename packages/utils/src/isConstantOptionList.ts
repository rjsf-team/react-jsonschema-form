import getSchemaType from './getSchemaType.ts';
import isConstant from './isConstant.ts';
import isObject from './isObject.ts';
import type { RJSFSchema, StrictRJSFSchema } from './types.ts';

/** Checks whether `options` is a list of constant schemas, the shape of an `anyOf` or `oneOf` rendered as a select. An
 * empty list passes, since every one of its options is vacuously a constant; a list read through `getXxxOfKey()` is
 * never empty. An option stating no `type` is read with the type `getSchemaType()` gives `schema`, the field offering
 * the list, as it renders with it, so a `const` shaped as an Ajv `$data` reference on an `object` field is a constant,
 * see `constIsDataReference()`
 *
 * @param options - The `anyOf` or `oneOf` list, or anything else
 * @param [schema] - The schema offering the list
 * @returns - True if `options` is an array whose every entry is a constant schema object
 */
export default function isConstantOptionList<S extends StrictRJSFSchema = RJSFSchema>(
  options: unknown,
  schema?: S,
): options is S[] {
  // Guessed as well, since a field typed by its `properties` alone renders as an object too
  const type = schema && getSchemaType<S>(schema);
  return (
    Array.isArray(options) &&
    options.every(
      (option) =>
        isObject(option) &&
        isConstant<S>((option.type === undefined && type !== undefined ? { ...option, type } : option) as S),
    )
  );
}
