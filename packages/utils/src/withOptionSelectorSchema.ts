import { PROPERTIES_KEY } from './constants.ts';
import getDiscriminatorFieldFromSchema from './getDiscriminatorFieldFromSchema.ts';
import getOptionSelectorSchema from './getOptionSelectorSchema.ts';
import getUiOptions from './getUiOptions.ts';
import getXxxOfOptions from './getXxxOfOptions.ts';
import type { FormContextType, RJSFSchema, SchemaUtilsType, StrictRJSFSchema, UiSchema } from './types.ts';

/** Returns the `option` with its selector property read as `getOptionSelectorSchema()` reads it, so a selector written
 * as a `$ref` is retrieved, and `optionsList()`, which has no root schema to retrieve it with, labels the option by the
 * `title` it names
 *
 * @param option - The option, retrieved
 * @param selectorField - The name of the selector property
 * @param retrieve - Retrieves a selector written as a `$ref`
 * @returns - The option, with its selector retrieved
 */
export default function withOptionSelectorSchema<S extends StrictRJSFSchema = RJSFSchema>(
  option: S,
  selectorField: string,
  retrieve: (selector: S) => S,
): S {
  const written = option[PROPERTIES_KEY]?.[selectorField];
  const selector = getOptionSelectorSchema<S>(option, selectorField, retrieve);
  // The option keeps the identity `retrieveSchema()` gives it where its selector is read as written
  return selector === undefined || selector === written
    ? option
    : { ...option, [PROPERTIES_KEY]: { ...option[PROPERTIES_KEY], [selectorField]: selector } };
}

/** Returns `schema` with the selector property of each of its `anyOf`/`oneOf` options read as
 * `withOptionSelectorSchema()` reads it, for the selector its `discriminator` or the uiSchema's `ui:optionsSchemaSelector`
 * names, so `optionsList()` labels an option whose selector is written as a `$ref` by the `title` it names
 *
 * @param schema - The schema whose options are read
 * @param uiSchema - The uiSchema of the field, which may name the selector
 * @param schemaUtils - Retrieves a selector written as a `$ref`
 * @returns - The schema, with its options' selectors retrieved
 */
export function withOptionSelectorSchemas<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(
  schema: S,
  uiSchema: UiSchema<T, S, F> | undefined,
  schemaUtils: Pick<SchemaUtilsType<T, S, F>, 'retrieveSchema'>,
): S {
  const selectorField =
    getUiOptions<T, S, F>(uiSchema).optionsSchemaSelector ?? getDiscriminatorFieldFromSchema<S>(schema);
  const xxxOf = selectorField && getXxxOfOptions<S>(schema);
  if (!xxxOf) {
    return schema;
  }
  // Only the label reads the selector, so one `retrieveSchema()` can't resolve, such as a `$ref` to a schema only the
  // validator was given, is read as written rather than taking down the render
  const retrieveOrKeep = (selector: S) => {
    try {
      return schemaUtils.retrieveSchema(selector);
    } catch {
      return selector;
    }
  };
  const options = xxxOf.options.map((option) => withOptionSelectorSchema<S>(option, selectorField, retrieveOrKeep));
  return options.every((option, index) => option === xxxOf.options[index])
    ? schema
    : { ...schema, [xxxOf.key]: options };
}
