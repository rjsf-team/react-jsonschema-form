import allowsNoValue from './allowsNoValue.ts';
import { ALL_OF_KEY, IF_KEY, NOT_KEY, REF_KEY } from './constants.ts';
import isObject, { isSchemaObject } from './isObject.ts';
import { getByPath } from './pathUtils.ts';
import { schemaOfBoolean } from './schema/graph/schemaFrom.ts';
import type { FormContextType, RJSFSchema, SchemaUtilsType, StrictRJSFSchema } from './types.ts';

/** The keywords that can leave a property allowing no value */
const REJECTING_KEYWORDS = [REF_KEY, ALL_OF_KEY, NOT_KEY, IF_KEY];

/** `data` without its own `key`, an object copied without it and any other value as it is */
function withoutKey<T>(data: T | undefined, key: string): T | undefined {
  if (!isObject(data)) {
    return data;
  }
  const copy = { ...data };
  Reflect.deleteProperty(copy, key);
  return copy;
}

/** Whether the value `data` holds at the property `key` of `parent` is what leaves the property's schema allowing no
 * value: it allows none for that value, and `parent` retrieved with the value removed declares a schema for it in its
 * `properties` that allows some. That counts a condition of `parent` reading the value, which the property's own field
 * can't see, and not one reading a sibling. A key the parent declares nothing for without its value, an extra key's
 * stub included, is extra data whatever it holds, so it counts neither. So `omitExtraData()` keeps the value for the validator to report, where the form keeps the
 * property's control for the user to correct it: `@rjsf/core` reads the same test from a copy of its own, since the
 * root exporting this one would make it public API. Only a property `false` or a keyword that can make it allow none
 * (`$ref`, `allOf`, `not`, `if`) is retrieved, so most properties cost nothing
 *
 * @param schemaUtils - The `SchemaUtilsType` that retrieves the schemas
 * @param parent - The parent's retrieved schema
 * @param data - The parent's data
 * @param key - The property's name
 * @returns - True when the property's own value is what its schema rejects
 */
export default function ownValueRejectedAt<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(schemaUtils: Pick<SchemaUtilsType<T, S, F>, 'retrieveSchema'>, parent: S, data: T | undefined, key: string): boolean {
  const subschemaOf = (subschema: unknown): S =>
    isSchemaObject<S>(subschema) ? subschema : schemaOfBoolean<S>(subschema !== false, parent);
  const declared: unknown = getByPath(parent.properties, key);
  const mayAllowNone =
    declared === false || (isSchemaObject<S>(declared) && REJECTING_KEYWORDS.some((keyword) => keyword in declared));
  if (!mayAllowNone || !allowsNoValue<S>(schemaUtils.retrieveSchema(subschemaOf(declared), getByPath<T>(data, key)))) {
    return false;
  }
  const declaredWithout: unknown = getByPath(
    schemaUtils.retrieveSchema(parent, withoutKey<T>(data, key)).properties,
    key,
  );
  return declaredWithout !== undefined && !allowsNoValue<S>(schemaUtils.retrieveSchema(subschemaOf(declaredWithout)));
}
