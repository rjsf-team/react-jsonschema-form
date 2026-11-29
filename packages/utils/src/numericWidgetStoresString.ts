import toNumericValue from './toNumericValue.ts';
import type { RJSFSchema, StrictRJSFSchema } from './types.ts';

/** The values the schema's `const` or `enum` lists that a widget drawing a number can show: its numbers and numeric
 * strings. An `enum` that isn't an array, such as an Ajv `$data` reference, lists none
 *
 * @param schema - The schema of the field
 * @returns - The listed numbers and numeric strings, as they are written
 */
export function listedNumericValues(schema: StrictRJSFSchema): unknown[] {
  const listed: unknown = schema.const === undefined ? schema.enum : [schema.const];
  return Array.isArray(listed) ? listed.filter((entry) => toNumericValue(entry) !== undefined) : [];
}

/** Reports whether a widget that draws a number, such as a rating or a slider, writes its value as a string. The
 * schema's type decides, so a change turns a value of the wrong type into a valid one. With no type, or one that allows
 * both, the numbers and numeric strings its `enum` or `const` lists decide, where they are all of one kind. Otherwise a
 * type that allows both writes a number, and with no type there is only the value to go by, so it writes a number until
 * it holds a string
 *
 * @param schema - The schema of the field
 * @param value - The widget's value
 * @returns - True if the widget writes a string
 */
export default function numericWidgetStoresString<S extends StrictRJSFSchema = RJSFSchema>(
  schema: S,
  value: unknown,
): boolean {
  const types = schema.type === undefined ? [] : [schema.type].flat();
  const allowsString = types.includes('string');
  const allowsNumber = types.includes('number') || types.includes('integer');
  if (types.length > 0 && !(allowsString && allowsNumber)) {
    return allowsString;
  }
  const listed = listedNumericValues(schema);
  const listsString = listed.some((entry) => typeof entry === 'string');
  const listsNumber = listed.some((entry) => typeof entry === 'number');
  if (listsString !== listsNumber) {
    return listsString;
  }
  return types.length === 0 && typeof value === 'string';
}
