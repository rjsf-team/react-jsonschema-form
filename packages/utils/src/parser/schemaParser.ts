import { ID_KEY, REF_KEY } from '../constants.ts';
import deepEquals from '../deepEquals.ts';
import { schemaKey } from '../hashObject.ts';
import parseSchemaGraph from '../schema/graph/parseSchemaGraph.ts';
import { schemaFrom } from '../schema/graph/schemaFrom.ts';
import { validationTargets } from '../schema/graph/validationTargets.ts';
import readRootSchema from '../schema/readRootSchema.ts';
import type { RJSFSchema, StrictRJSFSchema } from '../types.ts';

/** The type of the map of schema key to schema */
export type SchemaMap<S extends StrictRJSFSchema = RJSFSchema> = Record<string, S>;

/** Returns every schema a form hands its validator for `rootSchema`, keyed by `schemaKey()`, the key a precompiled
 * validator looks its function up by, and carrying that key as its `$id`. The schemas are the root and the ones the
 * schema graph names at each place the root holds them: a `{ $ref }` for each `if`, each schema `then` and `else`
 * beside an `if`, each option and each discriminator property, a copy of an option without its `required` where
 * scoring has to drop one, the condition each `oneOf` option of a `dependencies` or `dependentSchemas` schema is
 * matched on, and `{}` where an option is a boolean. They depend on the content of the root alone, never on form data
 * nor on which objects the root shares, so the functions compiled from a root serve an equal copy of it. A root holding a
 * `$dynamicRef` or `$recursiveRef` is listed as the schema `schemaUtils.getRootSchema()` returns for it, under the key
 * of the root as written, and as a `$ref` to it under that schema's own key where the two differ, as a form names it
 * either way.
 *
 * @param rootSchema - The root schema to list the validated schemas of
 * @returns - The `SchemaMap` of the schemas
 * @throws - Error when two different schemas share a key
 */
export function getValidationSchemas<S extends StrictRJSFSchema = RJSFSchema>(rootSchema: S): SchemaMap<S> {
  const schemaMap: SchemaMap<S> = {};
  const readRoot = readRootSchema<S>(rootSchema);
  const add = (key: string, schema: S) => {
    const identified = { ...schema, [ID_KEY]: key };
    const existing = schemaMap[key];
    if (existing !== undefined && !deepEquals(existing, identified)) {
      throw new Error(
        `Two different schemas exist with the same key ${key}! What a bad coincidence. If possible, try adding an $id to one of the schemas`,
      );
    }
    schemaMap[key] = identified;
  };
  const rootKey = schemaKey<S>(rootSchema);
  const readKey = schemaKey<S>(readRoot);
  for (const schema of validationTargets(parseSchemaGraph<S>(readRoot))) {
    // The root is looked up by the schema it was compiled from, whatever that schema is read as
    add(schema === readRoot ? rootKey : schemaKey<S>(schema), schema);
  }
  if (readKey !== rootKey) {
    // A form hands its validator the root as it reads it, which the root's function validates
    add(readKey, schemaFrom(rootSchema, { [REF_KEY]: '#' }));
  }
  return schemaMap;
}
