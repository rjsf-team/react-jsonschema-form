import allowsNoValue from './allowsNoValue.ts';
import allowsNoValueUntyped from './allowsNoValueUntyped.ts';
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

/** The schema `parent`, retrieved with the value `data` holds at its property `key` removed, declares for the property
 * in its `properties`, where that value is what leaves the property's schema allowing no value and the property still
 * has a type for the form to render a control by. That counts a condition of `parent` reading the value, which the
 * property's own field can't see, and not one reading a sibling. A key the parent declares nothing for without its
 * value, an extra key's stub included, is extra data whatever it holds. A property that is `false` once the value
 * applies a branch has no type, so the form renders nothing for it by default and the user can't correct the value.
 * `omitExtraData()` keeps the value, pruned by the schema returned, for the validator to report. `@rjsf/core`'s
 * `ownValueRejectedAt()` asks the first half of this question to keep a `ui:field` or the fallback UI rendering; the
 * root exporting this one would make it public API. Only a property `false` or a keyword that can make it allow none
 * (`$ref`, `allOf`, `not`, `if`) is retrieved, so most properties cost nothing
 *
 * @param schemaUtils - The `SchemaUtilsType` that retrieves the schemas
 * @param parent - The parent's retrieved schema
 * @param data - The parent's data
 * @param key - The property's name
 * @param [writtenOption] - The option as written, where `parent` is the schema of an option the object shows
 * @returns - The schema the parent declares for the property without its value, or `undefined` where the value isn't
 *        what the property's schema rejects or the property renders no control
 */
export default function declaredWithoutOwnValue<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(
  schemaUtils: Pick<SchemaUtilsType<T, S, F>, 'retrieveSchema'>,
  parent: S,
  data: T | undefined,
  key: string,
  writtenOption?: S,
): S | undefined {
  const subschemaOf = (subschema: unknown): S =>
    isSchemaObject<S>(subschema) ? subschema : schemaOfBoolean<S>(subschema !== false, parent);
  const declared: unknown = getByPath(parent.properties, key);
  const mayAllowNone =
    declared === false || (isSchemaObject<S>(declared) && REJECTING_KEYWORDS.some((keyword) => keyword in declared));
  if (!mayAllowNone) {
    return undefined;
  }
  const withValue = schemaUtils.retrieveSchema(subschemaOf(declared), getByPath<T>(data, key));
  if (!allowsNoValue<S>(withValue) || allowsNoValueUntyped<S>(withValue)) {
    return undefined;
  }
  const without = withoutKey<T>(data, key);
  const declaredBy = (schema: S): unknown => getByPath(schemaUtils.retrieveSchema(schema, without).properties, key);
  // An option the object shows is handed to its field retrieved for the value, with its own conditions applied, so a
  // property the option declares is read from the option as written
  const declaredWithout = (writtenOption && declaredBy(writtenOption)) ?? declaredBy(parent);
  if (declaredWithout === undefined) {
    return undefined;
  }
  const declaration = subschemaOf(declaredWithout);
  return allowsNoValue<S>(schemaUtils.retrieveSchema(declaration)) ? undefined : declaration;
}
