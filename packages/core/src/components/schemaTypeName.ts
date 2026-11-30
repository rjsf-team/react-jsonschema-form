import type { RJSFSchema } from '@rjsf/utils';

/** A type a JSON schema's `type` can name. Read off `RJSFSchema` because the published declarations can't import it from
 * `json-schema`, whose types only `@rjsf/utils` depends on
 */
export type SchemaTypeName = Exclude<RJSFSchema['type'], readonly unknown[] | undefined>;
