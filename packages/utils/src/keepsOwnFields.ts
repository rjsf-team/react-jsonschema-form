import getSchemaType from './getSchemaType.ts';
import getXxxOfOptions from './getXxxOfOptions.ts';
import isConstantOptionList from './isConstantOptionList.ts';
import isConstantSelect from './isConstantSelect.ts';
import isContainerValue from './isContainerValue.ts';
import { isSchemaObject } from './isObject.ts';
import optionsList from './optionsList.ts';
import type { FormContextType, RJSFSchema, SchemaUtilsType, StrictRJSFSchema } from './types.ts';

/** Returns `schema` without the constants a select over it offers, but with the `anyOf`/`oneOf` of options beside an `enum` */
export function withoutConstants<S extends StrictRJSFSchema>(schema: S): S {
  const { key, options } = getXxxOfOptions<S>(schema) ?? {};
  return { ...schema, enum: undefined, ...(key && isConstantOptionList<S>(options) && { [key]: undefined }) };
}

/** Checks whether an object or array holding constants that only the branch its data takes lists keeps the fields it
 * starts with, its own or those of the options beside it, since a select would take the focus from the one typed into.
 * One with no fields shows its value only in a select, as does a field of several types whose list holds no object or
 * array, or a value that is neither one nor `null`
 *
 * @param schema - The schema of the field, as `retrieveSchema()` returns it
 * @param schemaUtils - The `SchemaUtils` that resolves the schema with no data
 * @returns - True where the field is edited through its fields, though `schema` is a select
 */
export default function keepsOwnFields<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(schema: S, schemaUtils: Pick<SchemaUtilsType<T, S, F>, 'isSelect' | 'retrieveSchema'>): boolean {
  // A declared primitive type rules the schema out before its options are scanned
  const isPrimitive = typeof schema.type === 'string' && schema.type !== 'object' && schema.type !== 'array';
  if (isPrimitive || !isConstantSelect<S>(schema)) {
    return false;
  }
  const unlisted = withoutConstants<S>(schema);
  const type = getSchemaType<S>(unlisted);
  const options = getXxxOfOptions<S>(unlisted)?.options ?? [];
  const hasFields = (each: S) =>
    !!(each.additionalProperties || each.patternProperties || Object.keys(each.properties ?? {}).length);
  return (
    (type === 'array'
      ? 'items' in schema || 'prefixItems' in schema
      : type === 'object' &&
        (hasFields(schema) ||
          options.some((option) => isSchemaObject<S>(option) && hasFields(schemaUtils.retrieveSchema(option))))) &&
    !schemaUtils.isSelect(schema) &&
    optionsList<T, S, F>(schema)!.some(({ value }) => isContainerValue(value)) &&
    optionsList<T, S, F>(schema)!.every(({ value }) => value === null || isContainerValue(value))
  );
}
