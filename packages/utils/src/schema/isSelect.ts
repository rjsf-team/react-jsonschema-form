import { ANY_OF_KEY, ONE_OF_KEY } from '../constants.ts';
import isConstantSelect from '../isConstantSelect.ts';
import { isSchemaObject } from '../isObject.ts';
import { optionSourcesOf } from '../listsValues.ts';
import type { FormContextType, RJSFSchema, SchemaContext, StrictRJSFSchema } from '../types.ts';
import { withoutKeys } from './graph/mergePlan.ts';
import retrieveSchema from './retrieveSchema.ts';

/** Checks to see if the `schema` combination represents a select
 *
 * @param context - The `SchemaContext` that will be forwarded to all the APIs
 * @param theSchema - The schema for which check for a select flag is desired
 * @param [rootSchema] - The root schema, used to primarily to look up `$ref`s
 * @returns - True if schema contains a select, otherwise false
 */
export default function isSelect<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(context: SchemaContext<S, F>, theSchema: S, rootSchema?: S): boolean {
  const schema = retrieveSchema<T, S, F>(context, theSchema, rootSchema);
  const sources = optionSourcesOf<S>(schema);
  if (sources) {
    // An option rendered with its parent's keywords holds a list only the branch its data takes gives, so the schemas it
    // was built from say what it lists with no data. It takes no `anyOf`/`oneOf` from its parent
    const read = (each: S) => retrieveSchema<T, S, F>(context, each, rootSchema);
    return sources.schemas.some((schemas, index) =>
      schemas.some(
        (each) =>
          isSchemaObject<S>(each) &&
          isSelect<T, S, F>(
            context,
            index === 0 ? withoutKeys<S>(read(each), ANY_OF_KEY, ONE_OF_KEY) : each,
            rootSchema,
          ),
      ),
    );
  }
  return isConstantSelect<S>(schema, true);
}
