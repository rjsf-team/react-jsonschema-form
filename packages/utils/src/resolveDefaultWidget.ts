import getSchemaType from './getSchemaType.ts';
import { getWidgetType } from './getWidget.tsx';
import hasWidget from './hasWidget.ts';
import isConstantSelect from './isConstantSelect.ts';
import isContainerValue from './isContainerValue.ts';
import { withoutConstants } from './keepsOwnFields.ts';
import listsValues from './listsValues.ts';
import optionsList from './optionsList.ts';
import type {
  EnumOptionsType,
  FormContextType,
  RegistryWidgetsType,
  RJSFSchema,
  SchemaUtilsType,
  StrictRJSFSchema,
  UiSchema,
} from './types.ts';
import { withOptionSelectorSchemas } from './withOptionSelectorSchema.ts';

/** Computes the widget name a field falls back to when no `ui:widget` is specified, along with the `enumOptions`
 * (if any) that back a `select`-like fallback. The default is `select` when `schema` has enumerable options,
 * the schema's `format` when a widget is registered for it under that name or as an alias of the type the schema
 * resolves to, or `text` otherwise. Where only the branches of an `if` list the options, the default is `select` when
 * both its `then` and its `else` list some, or when the data's branch lists some and no text input holds them, as for
 * objects, arrays, a `type` list naming no type a text input holds and a field naming no `type`. The `enumOptions` are those of the data's branch,
 * which are none for a field with no data. A select's constants written as `$ref`s are listed from the retrieved schema,
 * which holds them resolved, and a selector property written as a `$ref` is retrieved, so the option is labelled by the
 * `title` it names. A schema that hasn't been through `retrieveSchema()` isn't supported: `isSelect()` retrieves it, and
 * so counts constants written as `$ref`s, but the options are listed from `schema` as it is, which finds none.
 *
 * @param schema - The schema for the field, as `retrieveSchema()` returns it
 * @param uiSchema - The uiSchema for the field
 * @param schemaUtils - The `SchemaUtilsType` used to detect whether `schema` has enumerable options
 * @param [registeredWidgets={}] - A registry of widget name to `Widget` implementation
 * @returns - The default widget name and the `enumOptions`, if any, computed along the way
 */
export default function resolveDefaultWidget<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(
  schema: S,
  uiSchema: UiSchema<T, S, F> | undefined,
  schemaUtils: SchemaUtilsType<T, S, F>,
  registeredWidgets: RegistryWidgetsType<T, S, F> = {},
): { defaultWidget: string; enumOptions: EnumOptionsType<S>[] | undefined } {
  const { format } = schema;
  // A selector written as a `$ref` is retrieved, so an option is labelled by the `title` it names
  const listed = isConstantSelect<S>(schema, true)
    ? optionsList<T, S, F>(withOptionSelectorSchemas<T, S, F>(schema, uiSchema, schemaUtils), uiSchema)
    : undefined;
  // Where only the branch the data takes lists the values, another can accept any, so the field is typed into. No text
  // input holds an object or an array, or a `type` list whose types have none without the list, so those are picked from
  // it. So are those of a field left with no `type`, which no field renders once a value typed into it takes a branch listing none
  const unlisted = listed ? withoutConstants<S>(schema) : schema;
  const isSelect =
    (listed &&
      (schema.type === undefined ||
        getWidgetType<S>(unlisted, 'text') === undefined ||
        listed.some(({ value }) => isContainerValue(value)))) ||
    listsValues<T, S, F>(schema, schemaUtils);
  const enumOptions = isSelect ? (listed ?? []) : undefined;
  let defaultWidget = enumOptions ? 'select' : 'text';
  // A `format` constrains only the string member of a `type` list, so unlike a `ui:widget` it takes no widget of
  // another type the list names: an `email` on a `['number', 'string']` keeps the number field's text input. A widget
  // registered under the format's own name is the caller's choice, and is used whatever the type
  const typed = enumOptions ? schema : unlisted;
  if (
    format &&
    hasWidget<T, S, F>(typed, format, registeredWidgets) &&
    (Object.hasOwn(registeredWidgets, format) || getWidgetType<S>(typed, format) === getSchemaType<S>(typed))
  ) {
    defaultWidget = format;
  }
  return { defaultWidget, enumOptions };
}
