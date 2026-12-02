import { CONST_KEY, DEFAULT_KEY } from './constants.ts';
import { getByPath } from './pathUtils.ts';
import type { RJSFSchema, StrictRJSFSchema } from './types.ts';

/** Returns the value an `anyOf`/`oneOf` option's selector pins the option to, which its selector widget offers it by and
 * writes on a pick: the selector's `default`, else its `const`, else the only entry of its `enum`. One holding none of
 * these, or an `enum` of several entries, pins none, so the widget offers its options by index
 *
 * @param selector - The selector's schema, see `getOptionSelectorSchema()`
 * @returns - The value the selector pins, or undefined where it pins none
 */
export default function getOptionSelectorValue<S extends StrictRJSFSchema = RJSFSchema>(
  selector: S | undefined,
): unknown {
  const onlyEntry: unknown = selector?.enum?.length === 1 ? selector.enum[0] : undefined;
  const constValue: unknown = getByPath(selector, CONST_KEY, onlyEntry);
  return getByPath(selector, DEFAULT_KEY, constValue);
}
