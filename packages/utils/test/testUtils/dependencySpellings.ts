import { isObject } from '../../src/index.ts';
import type { RJSFSchema } from '../../src/index.ts';
import looseSchema from '../schema/graph/looseSchema.ts';

function spell(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(spell);
  }
  if (!isObject(value)) {
    return value;
  }
  const { dependencies, ...rest } = value;
  const copy = Object.fromEntries(Object.entries(rest).map(([key, held]) => [key, spell(held)]));
  if (isObject(dependencies)) {
    const entries = Object.entries(dependencies);
    const lists = entries.filter(([, entry]) => Array.isArray(entry));
    if (lists.length > 0) {
      copy.dependentRequired = Object.fromEntries(lists);
    }
    if (lists.length < entries.length || entries.length === 0) {
      const schemas = entries.filter(([, entry]) => !Array.isArray(entry));
      copy.dependentSchemas = Object.fromEntries(schemas.map(([key, entry]) => [key, spell(entry)]));
    }
  }
  return copy;
}

/** Returns a copy of `schema` with every `dependencies` it holds, at any depth, written as draft 2019-09 splits it: the
 * lists of keys under `dependentRequired` and the schemas under `dependentSchemas`. Every object below `schema` is read
 * as a schema, so a fixture must hold no property, and no data, named `dependencies`.
 *
 * @param schema - A schema written with draft-07's `dependencies`
 * @returns - The same schema in the 2019-09 spelling
 */
function asDependentKeywords(schema: RJSFSchema): RJSFSchema {
  return looseSchema(Object(spell(schema)));
}

/** The two ways a schema writes a dependency, each with what turns a schema written with `dependencies` into it. A
 * test of `dependencies` run for each shows the form reads the 2019-09 keywords as it reads the draft-07 one.
 */
export const DEPENDENCY_SPELLINGS: [string, (schema: RJSFSchema) => RJSFSchema][] = [
  ['dependencies', (schema) => schema],
  ['dependentRequired and dependentSchemas', asDependentKeywords],
];
