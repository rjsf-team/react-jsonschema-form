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
  /** The schema and uiSchema the `SchemaField` hands its field component, which tell that field from one a custom
   * field renders at the same path with a schema or uiSchema of its own */
  fieldSchema: object;
  fieldUiSchema: object;
}

/** Set by every `SchemaField` around its field component, so a select can resolve the schema for each option's value
 * rather than only for the value the field holds
 */
const WrittenSchemaContext = createContext<WrittenSchema | undefined>(undefined);

/** The schema and uiSchema the `SchemaField` rendering the field at `fieldPath` with `schema` and `uiSchema` was
 * handed, undefined for a field a component that is not `SchemaField` renders at another path or with another schema
 * or uiSchema, and where a custom field handed that `SchemaField` option entries ordered for the value's branch
 */
export function useWrittenSchema(
  fieldPath: FieldPath,
  schema: object,
  uiSchema: object | undefined,
): WrittenSchema | undefined {
  const written = use(WrittenSchemaContext);
  return written?.fieldPath === fieldPath && written.fieldSchema === schema && written.fieldUiSchema === uiSchema
    ? written
    : undefined;
}

/** The option `MultiSchemaField` renders. Where its parent's keywords are merged in, `rendered` is a copy that is resolved
 * for the value held alone, so `forValue()` resolves and merges the two again for another value, and `isDecidedByData()`
 * says whether it can merge them otherwise for one, as an `if` in either does. `sources` holds the schemas merged, the
 * option first
 */
export interface RenderedOption {
  fieldPath: FieldPath;
  sources: object[];
  rendered: object;
  forValue: (value?: unknown) => object;
  isDecidedByData: () => boolean;
}

/** Set by `MultiSchemaField` around its option's field, for the same reason as `WrittenSchemaContext` */
export const RenderedOptionContext = createContext<RenderedOption | null>(null);

export default WrittenSchemaContext;
