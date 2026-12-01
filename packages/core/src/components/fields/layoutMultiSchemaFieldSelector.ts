import {
  CONST_KEY,
  DEFAULT_KEY,
  deepEquals,
  getByPath,
  getDiscriminatorFieldFromSchema,
  getOptionSelectorSchema,
  getPropertySchema,
  getSchemaType,
  getUiOptions,
  getXxxOfOptions,
  isObject,
  optionsList,
  PROPERTIES_KEY,
  resolveWidget,
} from '@rjsf/utils';
import type {
  EnumOptionsType,
  FormContextType,
  Registry,
  RJSFSchema,
  SchemaUtilsType,
  StrictRJSFSchema,
  UiSchema,
  UIOptionsType,
  Widget,
} from '@rjsf/utils';

/** Gets the index of the selected option in the list of `options`, using the `selectorField` to search inside each
 * `option` for the `properties[selectorField].default` (or `const`, or only `enum` entry) that matches the given
 * `value`, or, where none does, the `enum` that holds it, as `pinsValue()` reads it. Options a merge of lists built from
 * the same option share its value, so where several hold it, `pick` chooses among their indices
 *
 * @param options - The list of schemas each representing a choice in the `oneOf`
 * @param selectorField - The name of the field that is common in all of the schemas that represents the selector field
 * @param value - The current value of the selector field from the data
 * @param [pick] - Chooses among the indices of several options holding `value`, the first of them when not given
 * @returns - The index of the selected option, or -1 when none matches
 */
export function getSelectedOptionIndex<S extends StrictRJSFSchema = RJSFSchema>(
  options: EnumOptionsType<S>[],
  selectorField: string,
  value: unknown,
  pick?: (indices: number[]) => number,
): number {
  const defaultValue = '!@#!@$@#$!@$#';
  const pinning = options.flatMap(({ schema: option }, index) => {
    const selector = getPropertySchema<S>(option, selectorField);
    // Pinned as `optionsList()` reads it, so options its widget entries give one value are all named by it
    const onlyEntry = selector.enum?.length === 1 ? selector.enum[0] : defaultValue;
    const result = getByPath(selector, DEFAULT_KEY, getByPath(selector, CONST_KEY, onlyEntry));
    return result === value ? [index] : [];
  });
  const holding =
    pinning.length > 0
      ? pinning
      : options.flatMap(({ schema: option }, index) =>
          getPropertySchema<S>(option, selectorField).enum?.some((entry) => deepEquals(entry, value)) ? [index] : [],
        );
  return holding.length > 1 && pick ? pick(holding) : (holding[0] ?? -1);
}

/** Returns the `option` with its selector property read as `getOptionSelectorSchema()` reads it, so a selector written
 * as a `$ref` is retrieved
 *
 * @param option - The option, retrieved
 * @param selectorField - The name of the selector property
 * @param retrieve - Retrieves a selector written as a `$ref`
 * @returns - The option, with its selector retrieved
 */
function withOptionSelectorSchema<S extends StrictRJSFSchema = RJSFSchema>(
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

/** Computes the `enumOptions` array from the schema.
 *
 * @param schema - The schema whose `oneOf`/`anyOf` holds the options
 * @param schemaUtils - The SchemaUtilsType object used to call retrieveSchema,
 * @param [uiSchema] - The optional uiSchema for the schema
 * @param [formData] - The optional formData associated with the schema
 * @returns - The list of enumOptions for the `schema`, empty when it offers no option, as an empty `oneOf`/`anyOf` does
 * @throws - Error when no enum options were computed from the options the schema offers
 */
export function computeEnumOptions<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(schema: S, schemaUtils: SchemaUtilsType<T, S, F>, uiSchema?: UiSchema<T, S, F>, formData?: T): EnumOptionsType<S>[] {
  const selectorField = getSelectorField<T, S, F>(schema, getUiOptions<T, S, F>(uiSchema));
  let tempSchema = schema;
  const xxxOf = getXxxOfOptions<S>(schema);
  if (xxxOf) {
    const realOptions = xxxOf.options.map((opt: S) => {
      const option = schemaUtils.retrieveSchema(opt, formData);
      if (!selectorField) {
        return option;
      }
      return withOptionSelectorSchema<S>(option, selectorField, (ref) =>
        schemaUtils.retrieveSchema(ref, getByPath(formData, selectorField)),
      );
    });
    tempSchema = { ...schema, [xxxOf.key]: realOptions };
  }
  const enumOptions = optionsList<T, S, F>(tempSchema, uiSchema);
  if (!enumOptions && xxxOf) {
    throw new Error(`No enumOptions were computed from the schema ${JSON.stringify(tempSchema)}`);
  }
  return enumOptions ?? [];
}

/** Gets the name of the property that selects the option: `ui:optionsSchemaSelector`, or else the discriminator
 *
 * @param schema - The schema of the field
 * @param uiOptions - The field's ui options
 * @returns - The name of the selector property, if there is one
 */
export function getSelectorField<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(schema: S, uiOptions: UIOptionsType<T, S, F>): string | undefined {
  return uiOptions.optionsSchemaSelector ?? getDiscriminatorFieldFromSchema<S>(schema);
}

/** Gets the first of the schema's options that isn't a boolean schema, which holds no selector property to type the
 * selector by, retrieved without the data. Both `SchemaField`'s plan and `LayoutMultiSchemaField` resolve the selector's
 * widget against it, so the two can't resolve different widgets. Its selector property is retrieved as
 * `computeEnumOptions()` retrieves it, so a selector written as a `$ref` is typed by its target
 *
 * @param schema - The schema of the field
 * @param schemaUtils - The SchemaUtilsType object used to call retrieveSchema
 * @param selectorField - The name of the selector property
 * @returns - The first option that isn't a boolean schema, retrieved, if the schema has one
 */
export function getFirstOption<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(schema: S, schemaUtils: SchemaUtilsType<T, S, F>, selectorField: string): S | undefined {
  const firstOption = getXxxOfOptions<S>(schema)?.options.find((option) => isObject(option));
  if (!firstOption) {
    return undefined;
  }
  return withOptionSelectorSchema<S>(schemaUtils.retrieveSchema(firstOption), selectorField, (ref) =>
    schemaUtils.retrieveSchema(ref),
  );
}

/** Gets the widget `LayoutMultiSchemaField` renders its option selector with, which `SchemaField` plans the field with
 * too: its `ui:widget`, or radios for a schema with a discriminator and a select for one without, resolved against the
 * selector property's schema in the first option. A selector property with no type of its own, nor one its `const` or
 * `enum` implies, takes the option's, declared or implied, so the widget never depends on the data and the plan needn't
 * read it. With no option to take one from it is typed as the object every option holding a selector is, which maps
 * every alias a selector takes
 *
 * @param schema - The schema of the field
 * @param firstOption - The first of the schema's options, from `getFirstOption()`
 * @param selectorField - The name of the selector property
 * @param uiOptions - The field's ui options, read with the registry's `globalUiOptions`, which never hold a `widget` or
 *   an `optionsSchemaSelector`, so only the field's own picks the widget
 * @param widgets - The registry's widgets
 * @returns - The widget, as `resolveWidget()` returns it
 */
export function resolveSelectorWidget<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(
  schema: S,
  firstOption: S | undefined,
  selectorField: string,
  uiOptions: UIOptionsType<T, S, F>,
  widgets: Registry<T, S, F>['widgets'],
): { Widget: Widget<T, S, F> } {
  // Named by alias, as every other field's default is, so a widget registered under the alias replaces it
  const widget = uiOptions.widget ?? (getDiscriminatorFieldFromSchema<S>(schema) ? 'radio' : 'select');
  const propertySchema = getPropertySchema<S>(firstOption, selectorField);
  const selectorSchema = getSchemaType<S>(propertySchema)
    ? propertySchema
    : { ...propertySchema, type: (firstOption && getSchemaType<S>(firstOption)) ?? 'object' };
  return resolveWidget<T, S, F>(selectorSchema, widget, widgets);
}
