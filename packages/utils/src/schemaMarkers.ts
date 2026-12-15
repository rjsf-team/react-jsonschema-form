/** The markers the schemas `retrieveSchema()` and `getRenderedOptionSchema()` build carry for the form's own readers,
 * which the package's index exports none of, in a module of their own, importing nothing, so that `parseSchemaGraph()`
 * can list them among the markers a schema's content is keyed by without an import cycle
 */

/** The object schema and the option selected beside it that a schema joins the extra-key keywords of, which only
 * `withJoinedSchemas()` and `copyJoinedSchemas()` write
 */
export const JOINED_SCHEMAS_KEY = Symbol('__rjsf_joined_schemas');

/** The names of the properties the fields above declare, which `getRenderedOptionSchema()` hands an option taking the
 * extra keys of the field above in its place, so that it renders none of them a second time
 */
export const DECLARED_ABOVE_KEY = Symbol('__rjsf_declared_above');

/** The `$ref`s of the options a merged option was built from, where they name several and it holds one, those whose
 * annotations win first, so that the `ui:definitions` entry of each applies
 */
export const MERGED_REFS_KEY = Symbol('__rjsf_merged_refs');

/** Where the definitions two merged options name conflict and the field's is kept, see `Dispute` */
export const DISPUTED_KEY = Symbol('__rjsf_disputed');

/** A path in a uiSchema entry, whose numbers are indices of the entries an array gives per tuple position */
export type UiPath = readonly (string | number)[];

/** The paths in the `ui:definitions` entries of `refs` that describe a subschema a merged option left out for the one it
 * conflicts with, which those entries don't describe
 */
export interface Dispute {
  readonly refs: readonly string[];
  readonly paths: readonly UiPath[];
}

/** Marks the `allOf` of a branch's subschema and the field's, both naming another `$ref`, that `mergeBranchPair()`
 * builds, see `isRefPair()`
 */
export const REF_PAIR_KEY = Symbol('__rjsf_ref_pair');

/** The `OptionSources` of an option `getRenderedOptionSchema()` built, where the data decided either schema it met: the
 * option is built for the value held alone, so only those schemas say what it lists for another
 */
export const OPTION_SOURCES_KEY = Symbol('__rjsf_option_sources');
