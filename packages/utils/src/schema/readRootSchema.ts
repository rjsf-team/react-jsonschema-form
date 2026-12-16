import isObject from '../isObject.ts';
import type { RJSFSchema, StrictRJSFSchema } from '../types.ts';
import parseSchemaGraph from './graph/parseSchemaGraph.ts';
import withStaticRefs, { staticCounterpart, staticCounterparts } from './graph/staticRefs.ts';

/** Returns whether `rootSchema` is read as another schema than it is. A root can be anything a caller passes as one,
 * and only an object holds a reference
 */
function isReadAsAnother<S extends StrictRJSFSchema>(rootSchema: S): boolean {
  return isObject(rootSchema) && parseSchemaGraph<S>(rootSchema).holdsDynamicRef;
}

/** Returns the schema `createSchemaUtils()` reads `rootSchema` as: the root itself, or for a root holding a
 * `$dynamicRef` or `$recursiveRef` its draft defines, the schema `withStaticRefs()` makes of it, which means the same
 * with `$ref`s alone. Every call returns the same schema for a root.
 *
 * @param rootSchema - The root schema as written
 * @returns - The schema it is read as
 */
export default function readRootSchema<S extends StrictRJSFSchema = RJSFSchema>(rootSchema: S): S {
  return isReadAsAnother<S>(rootSchema) ? withStaticRefs<S>(rootSchema) : rootSchema;
}

/** Returns the schema read in place of `schema`, for a caller that walked `rootSchema` as written: the subschema
 * `readRootSchema()` holds where the root holds `schema`, and for a schema that is no part of that root, the schema read as one written at the root, see `staticCounterpart()`
 *
 * @param schema - The schema a caller hands over
 * @param rootSchema - The root schema as written
 * @returns - The schema to read
 */
export function readSchema<S extends StrictRJSFSchema = RJSFSchema>(schema: S, rootSchema: S): S {
  return isReadAsAnother<S>(rootSchema) ? staticCounterpart<S>(schema, rootSchema) : schema;
}

/** Returns the list read in place of `schemas`, such as the options a caller took from `rootSchema` as written: the
 * list `readRootSchema()` holds where the root holds it, or for a list the caller built, each schema as `readSchema()`
 * reads it
 *
 * @param schemas - The schemas a caller hands over
 * @param rootSchema - The root schema as written
 * @returns - The schemas to read, `schemas` itself where none is read as another
 */
export function readSchemas<S extends StrictRJSFSchema = RJSFSchema>(schemas: S[], rootSchema: S): S[] {
  return isReadAsAnother<S>(rootSchema) ? staticCounterparts<S>(schemas, rootSchema) : schemas;
}
