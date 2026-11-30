import { JSON_SCHEMA_DRAFT_2019_09, JSON_SCHEMA_DRAFT_2020_12, SCHEMA_KEY, getByPath } from '@rjsf/utils';
import type { Ajv } from 'ajv';

/** The subpath of this package's entry point for each JSON Schema draft it has one for, by the draft's `$schema` less
 * an empty fragment. Ajv exports the draft's class from the same subpath of `ajv/dist`
 */
const ENTRY_POINTS = new Map([
  ['http://json-schema.org/draft-07/schema', ''],
  [JSON_SCHEMA_DRAFT_2019_09, '/2019'],
  [JSON_SCHEMA_DRAFT_2020_12, '/2020'],
]);

/** Returns whether `ajv` holds a schema under `key`, as `validate()` in `ajv/lib/core.ts` looks a `$schema` up. One it
 * holds but can't compile counts as held: Ajv says why wherever it checks a schema against it
 */
function holds(ajv: Ajv, key: string): boolean {
  try {
    return ajv.getSchema(key) !== undefined;
  } catch {
    return true;
  }
}

/** Returns the error to report for a schema whose `$schema` names a meta-schema `ajv` doesn't hold, in place of the
 * `no schema with key or ref "<$schema>"` Ajv throws for it: one that says so and what to do about it. Ajv throws that
 * only while it adds a schema, so the instance is asked what that check asks, which also answers for a schema it
 * already holds unvalidated. A schema that declares no `$schema` is not diagnosed, and neither is any schema of an
 * instance told not to check schemas, with `validateSchema: false`.
 *
 * @param ajv - The instance the schema is validated with
 * @param schema - The schema to check the `$schema` of
 * @param [remedy] - Returns what to do for a draft this package has an entry point for, given that entry point's
 *        subpath: import its validator, unless the caller says otherwise
 * @returns - The error to report, or `undefined` when `ajv` holds the meta-schema `schema` names or checks none
 */
export default function dialectMismatch(
  ajv: Ajv,
  schema: unknown,
  remedy = (subpath: string) => `Import the validator from "@rjsf/validator-ajv8${subpath}" instead.`,
): Error | undefined {
  const declared: unknown = getByPath(schema, [SCHEMA_KEY]);
  if (!ajv.opts.validateSchema || typeof declared !== 'string' || declared === '' || holds(ajv, declared)) {
    return undefined;
  }
  const subpath = ENTRY_POINTS.get(declared.replace(/#$/, ''));
  return new Error(
    `This validator does not support the schema's "$schema", "${declared}". ${
      subpath === undefined ? 'Pass its meta-schema in the "additionalMetaSchemas" option.' : remedy(subpath)
    }`,
  );
}
