import allowsNoValue from './allowsNoValue.ts';
import getSchemaType from './getSchemaType.ts';
import getXxxOfKey from './getXxxOfKey.ts';
import type { RJSFSchema, StrictRJSFSchema } from './types.ts';

/** Whether the retrieved `schema` allows no value, see `allowsNoValue()`, and gives `SchemaField` no type to render a
 * control for, which leaves the user nothing to fill in, so `SchemaField`, a layout grid cell, the `ui:required` walk
 * and `omitExtraData()` all read it as rendering nothing. A field's type is the one it names or its keywords imply, as
 * `getSchemaType()` reads them, or its `anyOf`/`oneOf` options, whose selector, or the select a list of constants
 * makes, is a control of its own
 *
 * @param schema - The retrieved schema of the field
 * @returns - True when the schema allows no value and has no type
 */
export default function allowsNoValueUntyped<S extends StrictRJSFSchema = RJSFSchema>(schema: S): boolean {
  return allowsNoValue<S>(schema) && getSchemaType<S>(schema) === undefined && getXxxOfKey<S>(schema) === undefined;
}
