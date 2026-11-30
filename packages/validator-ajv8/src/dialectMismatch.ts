import { JSON_SCHEMA_DRAFT_2019_09, JSON_SCHEMA_DRAFT_2020_12, SCHEMA_KEY, getByPath } from '@rjsf/utils';

/** The subpath of this package's entry point for each JSON Schema draft it has one for, by the draft's `$schema` less
 * an empty fragment. Ajv exports the draft's class from the same subpath of `ajv/dist`
 */
const ENTRY_POINTS = new Map([
  ['http://json-schema.org/draft-07/schema', ''],
  [JSON_SCHEMA_DRAFT_2019_09, '/2019'],
  [JSON_SCHEMA_DRAFT_2020_12, '/2020'],
]);

/** Returns the error to report in place of the one Ajv throws for a schema whose `$schema` names a meta-schema the
 * instance doesn't hold, `no schema with key or ref "<$schema>"` from `validate()` in `ajv/lib/core.ts`: one that says
 * so and what to do about it, with Ajv's error as its `cause`. A schema that declares no `$schema` is not diagnosed.
 *
 * @param schema - The schema Ajv threw for
 * @param error - What Ajv threw
 * @param [remedy] - Returns what to do for a draft this package has an entry point for, given that entry point's
 *        subpath: import its validator, unless the caller says otherwise
 * @returns - The error to report, or `undefined` when `error` is any other error
 */
export default function dialectMismatch(
  schema: unknown,
  error: unknown,
  remedy = (subpath: string) => `Import the validator from "@rjsf/validator-ajv8${subpath}" instead.`,
): Error | undefined {
  const declared: unknown = getByPath(schema, [SCHEMA_KEY]);
  if (
    typeof declared !== 'string' ||
    !(error instanceof Error) ||
    error.message !== `no schema with key or ref "${declared}"`
  ) {
    return undefined;
  }
  const subpath = ENTRY_POINTS.get(declared.replace(/#$/, ''));
  return new Error(
    `This validator does not support the schema's "$schema", "${declared}". ${
      subpath === undefined ? 'Pass its meta-schema in the "additionalMetaSchemas" option.' : remedy(subpath)
    }`,
    { cause: error },
  );
}
