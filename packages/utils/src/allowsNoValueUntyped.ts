import getSchemaType from './getSchemaType.ts';
import getXxxOfKey from './getXxxOfKey.ts';
import isObject from './isObject.ts';
import type { RJSFSchema, StrictRJSFSchema } from './types.ts';

/** Whether the retrieved `schema` allows no value, as `retrieveSchema()` reads every spelling of one: with a `not: {}` */
export function allowsNoValue<S extends StrictRJSFSchema>({ not }: S): boolean {
  return isObject(not) && Object.keys(not).length === 0;
}

/** Whether the retrieved `schema` allows no value and gives `SchemaField` no type to render a control for, which leaves
 * the user nothing to fill in, so `SchemaField`, a layout grid cell and the `ui:required` walk all read it as rendering
 * nothing. `retrieveSchema()` reads every spelling of a schema that allows no value as one with a `not: {}`. A field's
 * type is the one it names or its keywords imply, as `getSchemaType()` reads them, or its `anyOf`/`oneOf` options, whose
 * selector, or the select a list of constants makes, is a control of its own
 *
 * @param schema - The retrieved schema of the field
 * @returns - True when the schema allows no value and has no type
 */
export default function allowsNoValueUntyped<S extends StrictRJSFSchema = RJSFSchema>(schema: S): boolean {
  return allowsNoValue<S>(schema) && getSchemaType<S>(schema) === undefined && getXxxOfKey<S>(schema) === undefined;
}
