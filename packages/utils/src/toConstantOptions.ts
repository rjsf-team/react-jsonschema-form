import isConstantOptionList from './isConstantOptionList.ts';
import toConstant from './toConstant.ts';
import type { EnumOptionsType, RJSFSchema, StrictRJSFSchema } from './types.ts';

/** Values each option of a select by its own constant, which is what the select stores. `optionsList()` values a
 * constant declaring the property a discriminator or `ui:optionsSchemaSelector` names by that property instead, which
 * the schema doesn't accept as the field's value
 *
 * @param options - The options `optionsList()` read
 * @returns - The options, each valued by its constant, or `undefined` when there is no list or one isn't a constant
 */
export default function toConstantOptions<S extends StrictRJSFSchema = RJSFSchema>(
  options: EnumOptionsType<S>[] | undefined,
) {
  // A list a selector reads can hold an option that isn't a constant, which `toConstant()` throws for
  return isConstantOptionList<S>(options?.flatMap(({ schema }) => schema ?? []))
    ? options?.map((option) => (option.schema ? { ...option, value: toConstant<S>(option.schema) } : option))
    : undefined;
}
