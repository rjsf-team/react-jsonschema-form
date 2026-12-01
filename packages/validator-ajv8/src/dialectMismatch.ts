import { JSON_SCHEMA_DRAFT_2019_09, JSON_SCHEMA_DRAFT_2020_12, SCHEMA_KEY, getByPath } from '@rjsf/utils';
import type { Ajv } from 'ajv';

/** The subpath of this package's entry point for each JSON Schema draft it has one for, by the draft's `$schema` less
 * an empty fragment. Ajv exports the draft's class from the file of that name in `ajv/dist`, `ajv/dist/2020.js` for one
 */
const ENTRY_POINTS = new Map([
  ['http://json-schema.org/draft-07/schema', ''],
  [JSON_SCHEMA_DRAFT_2019_09, '/2019'],
  [JSON_SCHEMA_DRAFT_2020_12, '/2020'],
]);

/** What to do about a draft this package has an entry point for, given that entry point's subpath */
export type Remedy = (subpath: string) => string;

const importValidator = (subpath: string, rest = ' instead') =>
  `Import the validator from "@rjsf/validator-ajv8${subpath}"${rest}.`;

/** The remedy for a validator built with an `AjvClass` option: the option wins at every entry point, so importing the
 * validator from the one for the schema's draft is not enough, and not needed where it is already imported from there
 */
export const importValidatorWithoutAjvClass: Remedy = (subpath) =>
  importValidator(subpath, ' and drop the "AjvClass" option');

/** A `$schema` less the two parts a misspelled one most often differs in: the scheme, which draft-07 and the later
 * drafts don't share, and the empty fragment
 */
const sansScheme = (uri: string) => uri.replace(/^https?:|#$/g, '');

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
 * A `$schema` that differs from a draft's own only in `http` for `https` or in an empty fragment is still not
 * supported, as Ajv reads it, and the error says which `$schema` it misspells.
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
  remedy: Remedy = importValidator,
): Error | undefined {
  const declared: unknown = getByPath(schema, [SCHEMA_KEY]);
  if (!ajv.opts.validateSchema || typeof declared !== 'string' || declared === '' || holds(ajv, declared)) {
    return undefined;
  }
  let advice = ' Pass its meta-schema in the "additionalMetaSchemas" option.';
  for (const [id, subpath] of ENTRY_POINTS) {
    if (sansScheme(id) === sansScheme(declared)) {
      advice =
        (id === declared.replace(/#$/, '') ? '' : ` It misspells "${id}".`) +
        (holds(ajv, id) ? '' : ` ${remedy(subpath)}`);
    }
  }
  return new Error(`This validator does not support the schema's "$schema", "${declared}".${advice}`);
}
