import type { RJSFSchema, StrictRJSFSchema } from './types.ts';

/** Reports whether a widget that draws a number, such as a rating or a slider, writes its value as a string. The
 * schema's type decides, so a change turns a value of the wrong type into a valid one, and a type that allows a number
 * too writes one. With no type, the values its `enum` or `const` lists decide, where all or none of them are strings.
 * Otherwise there is only the value to go by, so it writes a number until it holds a string
 *
 * @param schema - The schema of the field
 * @param value - The widget's value
 * @returns - True if the widget writes a string
 */
export default function numericWidgetStoresString<S extends StrictRJSFSchema = RJSFSchema>(
  schema: S,
  value: unknown,
): boolean {
  if (schema.type === undefined) {
    const listed: unknown[] = schema.enum ?? (schema.const === undefined ? [] : [schema.const]);
    const strings = listed.filter((entry) => typeof entry === 'string').length;
    if (listed.length > 0 && (strings === 0 || strings === listed.length)) {
      return strings > 0;
    }
    return typeof value === 'string';
  }
  const types = [schema.type].flat();
  return types.includes('string') && !types.includes('number') && !types.includes('integer');
}
