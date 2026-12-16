import keepsOwnFields from '../keepsOwnFields.ts';
import type { FormContextType, SchemaContext, StrictRJSFSchema } from '../types.ts';
import isSelect from './isSelect.ts';
import retrieveSchema from './retrieveSchema.ts';

/** `keepsOwnFields()` for a caller holding the `SchemaContext` rather than the `SchemaUtils`
 *
 * @param context - The `SchemaContext` that will be forwarded to all the APIs
 * @param schema - The schema of the field, as `retrieveSchema()` returns it
 * @param [rootSchema] - The root schema, used to look up `$ref`s
 * @param [value] - The value the field holds
 * @returns - True where the field is edited through its fields, though `schema` is a select
 */
export default function keepsOwnFieldsIn<S extends StrictRJSFSchema, F extends FormContextType>(
  context: SchemaContext<S, F>,
  schema: S,
  rootSchema?: S,
  value?: unknown,
): boolean {
  return keepsOwnFields<unknown, S, F>(
    schema,
    {
      isSelect: (each) => isSelect<unknown, S, F>(context, each, rootSchema),
      retrieveSchema: (each) => retrieveSchema<unknown, S, F>(context, each, rootSchema),
    },
    value,
  );
}
