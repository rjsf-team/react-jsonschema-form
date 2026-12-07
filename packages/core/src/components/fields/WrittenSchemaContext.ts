'use client';

import { createContext, use } from 'react';
import type { FieldPath } from '@rjsf/utils';

/** The schema and uiSchema the `SchemaField` at `fieldPath` was handed, before its conditions are resolved for the
 * field's data and its entries ordered against the options of the branch that data takes
 */
export interface WrittenSchema {
  fieldPath: FieldPath;
  schema: object;
  uiSchema: object | undefined;
  /** The schema the `SchemaField` hands its field component, which tells that field from one a custom field renders
   * at the same path with a schema of its own */
  fieldSchema: object;
}

/** Set by every `SchemaField` around its field component, so a select can resolve the schema for each option's value
 * rather than only for the value the field holds
 */
const WrittenSchemaContext = createContext<WrittenSchema | undefined>(undefined);

/** The schema and uiSchema the `SchemaField` rendering the field at `fieldPath` with `schema` was handed, undefined for
 * a field a component that is not `SchemaField` renders at another path or with another schema
 */
export function useWrittenSchema(fieldPath: FieldPath, schema: object): WrittenSchema | undefined {
  const written = use(WrittenSchemaContext);
  return written?.fieldPath === fieldPath && written.fieldSchema === schema ? written : undefined;
}

export default WrittenSchemaContext;
