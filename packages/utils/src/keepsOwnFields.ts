import { REF_KEY } from './constants.ts';
import getConditionBranches from './getConditionBranches.ts';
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
  return { ...schema, enum: undefined, ...(key && isConstantOptionList<S>(options, schema) && { [key]: undefined }) };
}

/** Checks whether an object or array holding constants that only the branch its data takes lists keeps the fields it
 * starts with, its own or those of the options beside it, since a select would take the focus from the one typed into.
 * One with no fields while its data takes that branch, such as where only the other branch gives them, shows its value
 * only in a select, as does a field of several types whose list holds no object or array while it holds none either.
 * One it holds while the list holds no object or array is a value no listed constant is, whichever branch a field with no data takes, so its fields keep it, as they would be overwritten by typing
 *
 * @param schema - The schema of the field, as `retrieveSchema()` returns it
 * @param schemaUtils - The `SchemaUtils` that resolves the schema with no data
 * @param [value] - The value the field holds
 * @returns - True where the field is edited through its fields, though `schema` is a select
 */
export default function keepsOwnFields<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(schema: S, schemaUtils: Pick<SchemaUtilsType<T, S, F>, 'isSelect' | 'retrieveSchema'>, value?: unknown): boolean {
  // A declared primitive type rules the schema out before its options are scanned
  if (typeof schema.type === 'string' && schema.type !== 'object' && schema.type !== 'array') {
    return false;
  }
  // A `oneOf` of constants an `if` branch gives beside an `anyOf` of options is the field's select too, whose option is
  // chosen apart from it. Each branch is retrieved, as one can give it through a `$ref` or an `allOf`, and so is each
  // constant written as a `$ref`, which retrieval resolves only in the list it reads first, the `anyOf`
  const resolved = (list: unknown): unknown =>
    Array.isArray(list)
      ? (list as unknown[]).map((each) =>
          isSchemaObject<S>(each) && REF_KEY in each ? schemaUtils.retrieveSchema(each) : each,
        )
      : list;
  // The branches are checked first, so the field's own `oneOf` is resolved only where one gives such a list
  const oneOf =
    Array.isArray(schema.anyOf) &&
    !isConstantOptionList<S>(schema.anyOf, schema) &&
    Array.isArray(schema.oneOf) &&
    getConditionBranches<S>(schema).some((branch) =>
      isConstantOptionList<S>(resolved(schemaUtils.retrieveSchema(branch).oneOf), schema),
    )
      ? resolved(schema.oneOf)
      : undefined;
  const listed = isConstantOptionList<S>(oneOf, schema) ? { ...schema, anyOf: undefined, oneOf } : schema;
  if (!isConstantSelect<S>(listed)) {
    return false;
  }
  const unlisted = withoutConstants<S>(schema);
  const type = getSchemaType<S>(unlisted);
  const options = getXxxOfOptions<S>(unlisted)?.options ?? [];
  const hasFields = (each: S) =>
    type === 'array'
      ? 'items' in each || 'prefixItems' in each
      : type === 'object' &&
        !!(each.additionalProperties || each.patternProperties || Object.keys(each.properties ?? {}).length);
  const listsContainers = optionsList<T, S, F>(listed)!.some((option) => isContainerValue(option.value));
  // A list holding no object or array is no value an object or array it holds can be, whichever branch no data takes
  return (
    (hasFields(schema) ||
      options.some((option) => isSchemaObject<S>(option) && hasFields(schemaUtils.retrieveSchema(option)))) &&
    (isContainerValue(value) || listsContainers) &&
    (!listsContainers || !schemaUtils.isSelect(schema))
  );
}
