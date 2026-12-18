import { useState } from 'react';
import {
  deepEquals,
  definitionDisputes,
  definitionRefs,
  JSON_SCHEMA_TYPES,
  ADDITIONAL_PROPERTY_FLAG,
  ALL_OF_KEY,
  ANY_OF_KEY,
  enumOptionsIsSelected,
  fieldPathEndsWithIndex,
  getByPath,
  getDescribedControlAttributes,
  getSchemaType,
  getSelectFieldType,
  getSchemaOwnTypes,
  getUiOptions,
  getUnionTypes,
  getXxxOfKey,
  getXxxOfOptions,
  guessType,
  hasSchemaMarker,
  hasWidget,
  isConstantOptionList,
  isConstantSelect,
  isCustomWidget,
  isDecidedByData,
  isObject,
  isSchemaObject,
  isTupleSchema,
  ITEMS_KEY,
  keepsOwnFields,
  mergeObjects,
  mergeOptionDefinitions,
  ONE_OF_KEY,
  OPTION_VALUES_FLAG,
  renderedOptionsUiSchema,
  resolveUiSchema,
  resolveDefaultWidget,
  resolveWidget,
  REF_KEY,
  selectOptionUiSchema,
  RJSF_REF_KEY,
  toConstant,
  UI_GLOBAL_OPTIONS_KEY,
  withOptionListEntries,
  UI_OPTIONS_KEY,
  UI_WIDGET_KEY,
  uiBooleanOption,
} from '@rjsf/utils';
import type {
  ContainerFieldTemplateProps,
  EnumOptionsType,
  Field,
  FieldPath,
  FieldPresentation,
  FieldProps,
  FieldTemplateProps,
  FormContextType,
  GlobalUISchemaOptions,
  PartPresentation,
  Registry,
  RJSFSchema,
  SchemaUtilsType,
  StrictRJSFSchema,
  UiSchema,
  UIOptionsType,
  Widget,
  WidgetProps,
} from '@rjsf/utils';

import type { SchemaTypeName } from '../schemaTypeName.ts';
import { getFirstOption, getSelectorField, resolveSelectorWidget } from './layoutMultiSchemaFieldSelector.ts';

/**
 * Get the types the type selection component offers for a schema: the ones the schema allows, or every JSON Schema
 * type for a schema that allows no particular one.
 * @param schema - The schema being rendered by the fallback UI.
 */
export function getFallbackTypes<S extends StrictRJSFSchema = RJSFSchema>(schema: S): SchemaTypeName[] {
  return getSchemaOwnTypes<S>(schema) ?? [...JSON_SCHEMA_TYPES];
}

/** How `ArrayField` renders an array: as one widget (`multiSelect`, `customWidget`, `files`), as a list of items
 * (`fixed`, `normal`), or as the unsupported-field template when the schema declares neither `items` nor `prefixItems`
 */
export type ArrayFieldMode = 'unsupported' | 'multiSelect' | 'customWidget' | 'fixed' | 'files' | 'normal';

/** Decides how `ArrayField` renders `schema`, which `SchemaField` also reads to plan the field, so the two can't tell
 * the array apart
 *
 * @param schema - The schema of the array
 * @param uiSchema - The uiSchema of the array
 * @param registry - The registry, whose `schemaUtils` and `globalFormOptions` are read
 * @returns - How the array renders
 */
export function getArrayFieldMode<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(schema: S, uiSchema: UiSchema<T, S, F> | undefined, registry: Registry<T, S, F>): ArrayFieldMode {
  const { schemaUtils, globalFormOptions } = registry;
  if (!declaresItems<S>(schema) && !globalFormOptions.useFallbackUiForUnsupportedType) {
    return 'unsupported';
  }
  const arraySchema = withFallbackItems<S>(schema);
  if (schemaUtils.isMultiSelect(arraySchema)) {
    return 'multiSelect';
  }
  if (isCustomWidget<T, S, F>(uiSchema)) {
    return 'customWidget';
  }
  if (isTupleSchema<S>(arraySchema)) {
    return 'fixed';
  }
  if (schemaUtils.isFilesArray(arraySchema, uiSchema)) {
    return 'files';
  }
  return 'normal';
}

/** Whether the retrieved `schema` allows no value, as `retrieveSchema()` reads every spelling of one: with a `not` that
 * any value meets, `{}` or `true`
 *
 * @param schema - The retrieved schema
 * @returns - True when no value is valid against it
 */
export function allowsNoValue<S extends StrictRJSFSchema>(schema: S): boolean {
  const { not } = schema;
  return not === true || (isObject(not) && Object.keys(not).length === 0);
}

/** Whether `written`, the schema a field is handed, allows some value once its own value is removed, which is when the
 * field's own value is what leaves it allowing none
 *
 * @param schemaUtils - The form's `SchemaUtilsType`
 * @param written - The schema the field is handed, as written
 * @returns - True when the schema retrieved without a value allows some
 */
export function allowsValueWithoutOwn<T, S extends StrictRJSFSchema, F extends FormContextType>(
  schemaUtils: SchemaUtilsType<T, S, F>,
  written: S,
): boolean {
  return !allowsNoValue<S>(schemaUtils.retrieveSchema(written));
}

/** Whether the own value of a typed field that allows no value, `formData`, is what leaves it allowing none, so the
 * field keeps its control for the user to correct the value: where `omitExtraData()` keeps the value, which it does
 * only where the field allows some value with none of its own `if` branches, `dependencies` entries or options applied.
 * The form hides any other such field, as `omitExtraData()` drops its value, so the two read one decision. A field with
 * no value keeps its control where its data decided its schema, as `getUiRequiredErrorSchema()` asks of it
 *
 * @param schemaUtils - The form's `SchemaUtilsType`
 * @param written - The schema the field is handed, as written
 * @param formData - The field's own value
 * @returns - True when the field keeps its control
 */
export function keepsOwnRejectedValue<T, S extends StrictRJSFSchema, F extends FormContextType>(
  schemaUtils: SchemaUtilsType<T, S, F>,
  written: S,
  formData: T | undefined,
): boolean {
  return formData === undefined
    ? isDecidedByData<S>(schemaUtils.retrieveSchema(written))
    : schemaUtils.omitExtraData(written, formData) !== undefined;
}

/** Whether a property declared as `declared` allows no value when it holds `value`. Only a property `false` or one
 * with a keyword that can make it allow none (`$ref`, `allOf`, `not`, `if`) is retrieved, so most properties cost
 * nothing
 *
 * @param schemaUtils - The form's `SchemaUtilsType`
 * @param declared - The property's schema, as its parent declares it
 * @param value - The value the property holds
 * @returns - True when no value is valid against the property's schema for that value
 */
export function propertyAllowsNoValue<T, S extends StrictRJSFSchema, F extends FormContextType>(
  schemaUtils: SchemaUtilsType<T, S, F>,
  declared: unknown,
  value: T | undefined,
): boolean {
  return (
    (declared === false ||
      (isSchemaObject<S>(declared) && [REF_KEY, ALL_OF_KEY, 'not', 'if'].some((keyword) => keyword in declared))) &&
    allowsNoValue<S>(schemaUtils.retrieveSchema(subschemaOf<S>(declared), value))
  );
}

/** Whether the value `data` holds at the property `key` of `parent` is what leaves the property's schema allowing no
 * value, so the property keeps rendering for the user to correct the value, as `omitExtraData()` keeps it: it allows
 * none for that value, and `parent` retrieved with the value removed declares a schema for it in its `properties` that
 * allows some. That counts a condition of `parent` reading the value, which the property's own field can't see, and not
 * one reading a sibling. A key the parent declares nothing for without its value is extra data whatever it holds, so it
 * counts neither
 *
 * @param schemaUtils - The form's `SchemaUtilsType`
 * @param parent - The parent's retrieved schema
 * @param data - The parent's data
 * @param key - The property's name
 * @param [parentFor] - Returns the parent's schema for other data, where `parent` is a copy rendered for the data, as
 *        an option an object shows is, which is retrieved again for the data without the value
 * @returns - True when the property's own value is what its schema rejects
 */
export function ownValueRejectedAt<T, S extends StrictRJSFSchema, F extends FormContextType>(
  schemaUtils: SchemaUtilsType<T, S, F>,
  parent: S,
  data: T | undefined,
  key: string,
  parentFor?: (data: T | undefined) => S,
): boolean {
  const declared: unknown = getByPath(parent.properties, key);
  if (!propertyAllowsNoValue<T, S, F>(schemaUtils, declared, getByPath<T>(data, key))) {
    return false;
  }
  const without = withoutKey<T>(data, key);
  const declaredWithout: unknown = getByPath(
    schemaUtils.retrieveSchema(parentFor ? parentFor(without) : parent, without).properties,
    key,
  );
  return declaredWithout !== undefined && allowsValueWithoutOwn<T, S, F>(schemaUtils, subschemaOf<S>(declaredWithout));
}

/** `data` without its own `key`, an object copied without it and any other value as it is */
function withoutKey<T>(data: T | undefined, key: string): T | undefined {
  if (!isObject(data)) {
    return data;
  }
  const copy = { ...data };
  Reflect.deleteProperty(copy, key);
  return copy;
}

/** The schema object a subschema `declared` where a schema may be a boolean renders with: a schema object as it is,
 * `false` as the `{ not: {} }` `retrieveSchema()` reads it as, and `true` or none as `{}`
 *
 * @param declared - The subschema, as declared
 * @returns - The schema object
 */
export function subschemaOf<S extends StrictRJSFSchema = RJSFSchema>(declared: unknown): S {
  if (isSchemaObject<S>(declared)) {
    return declared;
  }
  // `{}` and `{ not: {} }` are valid `S`es, whose every keyword is optional, but a generic `S` can't be built from them
  return (declared === false ? { not: {} } : {}) as S;
}

/** Whether the array `schema` declares its items, through `items` or `prefixItems` */
export function declaresItems<S extends StrictRJSFSchema = RJSFSchema>(schema: S) {
  return ITEMS_KEY in schema || 'prefixItems' in schema;
}

/** Gets the schema `ArrayField` renders an array with: one that declares no `items` takes an items schema with no type,
 * which the fallback UI renders through `FallbackField`. A `prefixItems` tuple without `items` keeps none, so that, as
 * a tuple `items` without `additionalItems`, it renders no item past its positions
 *
 * @param schema - The schema of the array
 * @returns - The schema, with an untyped `items` where it declares its items through neither keyword
 */
export function withFallbackItems<S extends StrictRJSFSchema = RJSFSchema>(schema: S): S {
  return declaresItems<S>(schema) ? schema : { ...schema, [ITEMS_KEY]: { type: undefined } };
}

/** The widget each widget-rendering mode of `ArrayField` falls back to when the `uiSchema` names none, which
 * `ArrayField` renders with and `getArrayFieldWidget()` plans with
 */
export const ARRAY_MODE_DEFAULT_WIDGETS: Readonly<Record<'multiSelect' | 'files', string>> = {
  multiSelect: 'select',
  files: 'files',
};

/** Returns `schema` without the constants a select over it offers */
function withoutConstants<S extends StrictRJSFSchema>(schema: S): S {
  const { key, options } = getXxxOfOptions<S>(schema) ?? {};
  return { ...schema, enum: undefined, ...(key && isConstantOptionList<S>(options, schema) && { [key]: undefined }) };
}

// Stands in for the data, whose identity would rebuild the field's schema on every keystroke, where only its being a
// container counts
export const HELD_CONTAINER = {};

/** Returns `schema` without the constants the data's branch lists where it is edited through its own fields or items, see
 * `keepsOwnFields()`, which render no select over them
 *
 * @param schema - The schema of the field, as `retrieveSchema()` returns it
 * @param schemaUtils - The form's `SchemaUtilsType`
 * @param [value] - The value the field holds
 * @returns - The schema the field renders by
 */
export function withoutBranchConstants<T, S extends StrictRJSFSchema, F extends FormContextType>(
  schema: S,
  schemaUtils: SchemaUtilsType<T, S, F>,
  value?: unknown,
): S {
  return keepsOwnFields<T, S, F>(schema, schemaUtils, value) ? withoutConstants<S>(schema) : schema;
}

/** Returns a type list's `schema` without the constants only the data's branch lists, since `SchemaField` picks the field
 * it is typed into without them, while `getWidget()` reads any list as that of a select `StringField` renders
 *
 * @param schema - The schema of the field, as `retrieveSchema()` returns it
 * @param schemaUtils - The form's `SchemaUtilsType`
 * @returns - The schema the field's type is read from
 */
export function withoutUnionBranchConstants<T, S extends StrictRJSFSchema, F extends FormContextType>(
  schema: S,
  schemaUtils: SchemaUtilsType<T, S, F>,
): S {
  return getUnionTypes<S>(schema) && isConstantSelect<S>(schema, true) && !schemaUtils.isSelect(schema)
    ? withoutConstants<S>(schema)
    : schema;
}

/** Resolves a widget the constants of the data's branch keep `getWidget()` from finding to its component
 *
 * @param schema - The schema of the field
 * @param widget - The widget the field renders
 * @param registry - The registry, whose `schemaUtils` and `widgets` are read
 * @returns - The widget, as its component where only the schema without those constants has it
 */
function findBranchWidget<T, S extends StrictRJSFSchema, F extends FormContextType>(
  schema: S,
  widget: Widget<T, S, F> | string,
  { schemaUtils, widgets }: Registry<T, S, F>,
): Widget<T, S, F> | string {
  const unlisted = withoutUnionBranchConstants<T, S, F>(schema, schemaUtils);
  return unlisted !== schema &&
    !hasWidget<T, S, F>(schema, widget, widgets) &&
    hasWidget<T, S, F>(unlisted, widget, widgets)
    ? resolveWidget<T, S, F>(unlisted, widget, widgets).Widget
    : widget;
}

/** Whether a `ui:widget` names a select or radios, by its alias or its registry key
 *
 * @param widget - The `ui:widget`, if any
 * @returns - True for the name of either
 */
export function namesSelectOrRadio(widget: unknown): boolean {
  return typeof widget === 'string' && ['select', 'radio', 'SelectWidget', 'RadioWidget'].includes(widget);
}

/** Gets the widget `StringField`, and `NumberField` through it, renders a string with: the field's own `ui:widget`, or
 * the default `resolveDefaultWidget()` picks for the schema, along with the `enumOptions` it computed on the way
 *
 * @param schema - The schema of the field
 * @param uiSchema - The uiSchema of the field
 * @param registry - The registry, whose `schemaUtils` and `widgets` are read
 * @param [uiOptions] - The field's ui options, where its caller has read them already
 * @returns - The widget and the `enumOptions`, if the schema is a select
 */
export function resolveStringFieldWidget<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(
  schema: S,
  uiSchema: UiSchema<T, S, F> | undefined,
  registry: Registry<T, S, F>,
  uiOptions: UIOptionsType<T, S, F> = getUiOptions<T, S, F>(uiSchema),
): { widget: Widget<T, S, F> | string; enumOptions: EnumOptionsType<S>[] | undefined } {
  const { defaultWidget, enumOptions } = resolveDefaultWidget<T, S, F>(
    schema,
    uiSchema,
    registry.schemaUtils,
    registry.widgets,
  );
  const { widget = defaultWidget } = uiOptions;
  return { widget: findBranchWidget<T, S, F>(schema, widget, registry), enumOptions };
}

/** `uiSchema` resolved for `written`, its option entries ordered against the options of `base` and the `ui:definitions`
 * entries of those options applied, as `SchemaField`'s single select orders them
 *
 * @param written - The schema the uiSchema was written for
 * @param uiSchema - The uiSchema as written
 * @param base - The schema whose options the entries are ordered against
 * @param registry - The registry
 * @returns - The uiSchema with its entries ordered against `base`'s options
 */
export function orderedOptionsUiSchema<T, S extends StrictRJSFSchema, F extends FormContextType>(
  written: S,
  uiSchema: UiSchema<T, S, F> | undefined,
  base: S,
  registry: Pick<Registry<T, S, F>, 'rootSchema' | 'uiSchemaDefinitions'>,
) {
  return withOptionDefinitions<T, S, F>(
    withRenderedOptionEntries<T, S, F>(
      resolveUiSchema<T, S, F>(written, uiSchema, registry),
      base,
      registry.rootSchema,
    ),
    base,
    registry,
  );
}

/** The options `getListedOptions()` lists, with the option of each value the field holds or has held kept, so a held
 * value its schema doesn't list can be seen and changed, and once changed the options after it don't move up, the next
 * one into the place that has the focus
 *
 * @param listedOptions - The options, each with whether it is listed
 * @param held - The values the field holds
 * @returns - The options offered, or `undefined` when there are none to list
 */
export function useKeptOptions<S extends StrictRJSFSchema = RJSFSchema>(
  listedOptions: { option: EnumOptionsType<S>; listed: boolean }[] | undefined,
  held: unknown[],
) {
  const [keptValues, setKeptValues] = useState<unknown[]>([]);
  const newlyKept = (listedOptions ?? [])
    .filter(({ option: { value }, listed }) => !listed && !enumOptionsIsSelected<S>(value, keptValues))
    .filter(({ option: { value } }) => enumOptionsIsSelected<S>(value, held))
    .map(({ option }) => option.value);
  if (newlyKept.length > 0) {
    setKeptValues([...keptValues, ...newlyKept]);
  }
  return listedOptions?.flatMap(({ option, listed }) =>
    listed || enumOptionsIsSelected<S>(option.value, keptValues) ? [option] : [],
  );
}

/** The keyword a field offering `schema`'s options reads its ids and uiSchema from. A field named on an empty list keeps
 * that list's, as there is no option to read them from
 *
 * @param schema - The schema the field renders
 * @returns - The keyword of the options, or of the list holding none
 */
export function optionsKeywordOf<S extends StrictRJSFSchema = RJSFSchema>(schema: S) {
  return getXxxOfKey<S>(schema) ?? (Array.isArray(schema[ANY_OF_KEY]) ? ANY_OF_KEY : ONE_OF_KEY);
}

/** Gets the widget `BooleanField` renders with: its `ui:widget`, or for none or a `null` one the widget declared for
 * `BooleanField`, or else a checkbox
 *
 * @param uiOptions - The field's ui options
 * @param registry - The registry, whose `presentation`, `schemaUtils` and `widgets` are read
 * @param schema - The schema of the field
 * @returns - The widget
 */
export function getBooleanFieldWidget<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(uiOptions: UIOptionsType<T, S, F>, registry: Registry<T, S, F>, schema: S): Widget<T, S, F> | string {
  const widget = uiOptions.widget ?? registry.presentation.fields.BooleanField?.widget ?? 'checkbox';
  return findBranchWidget<T, S, F>(schema, widget, registry);
}

/** Whether `BooleanField` lists a schema's constant `anyOf`/`oneOf` options. Unlike `optionsList()`, which reads an `enum`
 * first, it reads them before an `enum`, so they can title its values
 *
 * @param schema - The retrieved schema of the field
 * @returns - True when the options come from the constants rather than any `enum`
 */
export function booleanListsConstantOptions<S extends StrictRJSFSchema = RJSFSchema>(schema: S) {
  const keyword = getXxxOfKey<S>(schema);
  return keyword !== undefined && isConstantOptionList<S>(schema[keyword], schema);
}

/** Gets the single widget `ArrayField` renders an array with, or `undefined` when it renders a list of items or the
 * unsupported-field template
 *
 * @param schema - The schema of the array
 * @param uiSchema - The uiSchema of the array
 * @param registry - The registry
 * @returns - The widget, if the array renders as one
 */
function getArrayFieldWidget<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(
  schema: S,
  uiSchema: UiSchema<T, S, F> | undefined,
  registry: Registry<T, S, F>,
): Widget<T, S, F> | string | undefined {
  const mode = getArrayFieldMode<T, S, F>(schema, uiSchema, registry);
  if (mode !== 'multiSelect' && mode !== 'customWidget' && mode !== 'files') {
    return undefined;
  }
  const { widget = mode === 'customWidget' ? undefined : ARRAY_MODE_DEFAULT_WIDGETS[mode] } = getUiOptions<T, S, F>(
    uiSchema,
  );
  return widget;
}

/** Gets the widget `LayoutMultiSchemaField` renders its option selector with, from the schema's own `anyOf`/`oneOf`,
 * which the field renders the options of too, or `undefined` where it has no selector property, which the field throws
 * for
 *
 * @param schema - The schema of the field
 * @param uiSchema - The uiSchema of the field
 * @param registry - The registry
 * @returns - The widget, if the field has a selector property
 */
function getLayoutSelectorWidget<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(schema: S, uiSchema: UiSchema<T, S, F> | undefined, registry: Registry<T, S, F>): Widget<T, S, F> | undefined {
  const uiOptions = getUiOptions<T, S, F>(uiSchema, registry.globalUiOptions);
  const selectorField = getSelectorField<T, S, F>(schema, uiOptions);
  if (!selectorField) {
    return undefined;
  }
  const firstOption = getFirstOption<T, S, F>(schema, registry.schemaUtils, selectorField);
  return resolveSelectorWidget<T, S, F>(schema, firstOption, selectorField, uiOptions, registry.widgets).Widget;
}

/** Whether a widget is told to hide its label: unless its plan has it draw the label. A field with no label text has
 * none for anyone to draw, and there it says whether the widget draws the description, which a widget that keys its
 * description on `hideLabel` still has to draw
 *
 * @param presentation - The plan of the field the widget renders the value of
 * @returns - The `hideLabel` the widget receives
 */
function hidesWidgetLabel({ label, description }: FieldPresentation): boolean {
  if (label.by === 'none') {
    return description.by !== 'self';
  }
  return label.by !== 'self';
}

/** Whether a field shows its label, as the deprecated `getDisplayLabel()` decides. The one place core asks it, for the
 * deprecated props a field without a plan hands on and, while planning, whether the fallback UI labels a value other
 * than a boolean from outside
 *
 * @param registry - The registry's `schemaUtils` and `globalUiOptions`
 * @param schema - The field's schema
 * @param [uiSchema] - The field's uiSchema
 * @returns - True when the field shows its label
 */
export function displaysLabel<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(
  { schemaUtils, globalUiOptions }: Pick<Registry<T, S, F>, 'schemaUtils' | 'globalUiOptions'>,
  schema: S,
  uiSchema?: UiSchema<T, S, F>,
): boolean {
  // oxlint-disable-next-line typescript/no-deprecated -- kept through v7, and nothing in the plan answers it for those callers
  return schemaUtils.getDisplayLabel(schema, uiSchema, globalUiOptions);
}

/** Gets the `label` and deprecated `hideLabel` a field hands the widget it renders, for the widget to spread: the
 * field's label from its plan, whoever draws it, and whether the widget draws it, or, for a field rendered without a
 * plan, the field's own label and whether `displaysLabel()` shows it. The one place a field sets `hideLabel`
 *
 * @param presentation - The field's plan, if `SchemaField` built one
 * @param ownLabel - The label the field computes for itself, used without a plan
 * @param showsLabel - Whether the field shows its label without a plan, called only then
 * @returns - The `label` and `hideLabel` for the widget
 */
export function getWidgetLabelProps<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(
  presentation: FieldPresentation | undefined,
  ownLabel: string,
  showsLabel: () => boolean,
): Pick<WidgetProps<T, S, F>, 'label' | 'hideLabel'> {
  const hideLabel = presentation ? hidesWidgetLabel(presentation) : !showsLabel();
  // oxlint-disable-next-line typescript/no-deprecated -- set for a widget that doesn't read `presentation`
  return { label: presentation ? presentation.label.text : ownLabel, hideLabel };
}

/** Gets the deprecated `rawErrors` a field hands the widget it renders, for a widget that doesn't read `presentation`:
 * the field's own error messages, whatever `ui:hideError` says, so the widget can render them its own way. The one
 * place a field sets them
 *
 * @param rawErrors - The field's own error messages
 * @returns - The `rawErrors` for the widget
 */
export function getWidgetErrorProps<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(rawErrors: string[] | undefined): Pick<WidgetProps<T, S, F>, 'rawErrors'> {
  // oxlint-disable-next-line typescript/no-deprecated -- set for a widget that doesn't read `presentation`
  return { rawErrors };
}

/** Gets the deprecated `rawErrors` a field hands the field component it renders, for one that doesn't read
 * `presentation`: the field's own error messages, whatever `ui:hideError` says, so the component can render them its
 * own way. The one place a field component is handed them
 *
 * @param rawErrors - The field's own error messages
 * @returns - The `rawErrors` for the field component
 */
export function getFieldErrorProps<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(rawErrors: string[] | undefined): Pick<FieldProps<T, S, F>, 'rawErrors'> {
  // oxlint-disable-next-line typescript/no-deprecated -- set for a field component that doesn't read `presentation`
  return { rawErrors };
}

/** Gets the error props an array or object hands its container template: `hasErrors`, its own errors as `ui:hideError`
 * leaves them, as `SchemaField` works out its `FieldTemplate`'s, and the deprecated `rawErrors`, for one that doesn't
 * read `presentation`, the container's own error messages, whatever `ui:hideError` says, as a widget is handed them.
 * The one place a container template is handed them
 *
 * @param rawErrors - The container's own error messages
 * @param hideError - Whether the container hides its errors
 * @returns - The `hasErrors` and `rawErrors` for the container template
 */
export function getContainerErrorProps<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(
  rawErrors: string[] | undefined,
  hideError: boolean | undefined,
): Pick<ContainerFieldTemplateProps<T, S, F>, 'hasErrors' | 'rawErrors'> {
  // oxlint-disable-next-line typescript/no-deprecated -- set for a container template that doesn't read `presentation`
  return { hasErrors: !hideError && (rawErrors?.length ?? 0) > 0, rawErrors };
}

/** Gets the parts of a field's plan its template draws, from which the deprecated props a template that doesn't read
 * `presentation` renders from are derived, so it draws a part exactly where the plan says the template draws it
 *
 * @param presentation - The field's plan, if one was built
 * @returns - The description, help and error messages the template draws, if any
 */
export function getTemplateParts(presentation: FieldPresentation | undefined) {
  return {
    description: presentation?.description.by === 'template' ? presentation.description : undefined,
    help: presentation?.help.by === 'template' ? presentation.help.text : undefined,
    errors: presentation?.errors.by === 'template' ? presentation.errors.messages : undefined,
  };
}

/** Returns whether the object declares `key` in its own `properties`, rather than holding it as an extra key
 * `retrieveSchema()` stubbed in among them for the form data. A stub is told from a declared property by the flag it
 * carries. The name is read as an own property, since a key called `constructor` or `toString` would otherwise be
 * answered for by `Object.prototype`.
 *
 * @param schemaProperties - The `properties` of the resolved object schema
 * @param key - The property name to check
 * @returns - True when the object declares the name itself, rather than taking it as an additional property
 */
export function declaresProperty<S extends StrictRJSFSchema = RJSFSchema>(
  schemaProperties: NonNullable<S['properties']>,
  key: string,
) {
  return Object.hasOwn(schemaProperties, key) && !hasSchemaMarker(schemaProperties[key], ADDITIONAL_PROPERTY_FLAG);
}

/** Returns `schema` without the `ADDITIONAL_PROPERTY_FLAG` that has its template draw the input and remove button of
 * an extra key, for a field whose key is edited elsewhere or not at all
 *
 * @param schema - The field's schema, which may be a boolean subschema
 * @returns - The schema without `ADDITIONAL_PROPERTY_FLAG`, or `schema` itself where the flag is unset, as it is when
 *   absent, `undefined` or `false`
 */
export function withoutAdditionalFlag<S extends StrictRJSFSchema = RJSFSchema>(schema: S): S {
  if (!hasSchemaMarker(schema, ADDITIONAL_PROPERTY_FLAG)) {
    return schema;
  }
  const unflagged = { ...schema };
  Reflect.deleteProperty(unflagged, ADDITIONAL_PROPERTY_FLAG);
  return unflagged;
}

/** Returns the uiSchema of an `additionalProperties` entry, which has no Optional Data Controls: they say optional data
 * is absent, while an entry whose key is there is present and is taken away by its key, so their Remove could only leave
 * the empty value its key is kept with. Set in both spellings, since `getUiOptions()` reads the two in key order
 *
 * @param [rawUiSchema] - The uiSchema of the entry, as the caller supplied it, since `resolveUiSchema()` hasn't normalized
 *        it yet, so it can be any value
 * @returns - A copy of `uiSchema` turning the Optional Data Controls off for the entry
 */
export function withoutOptionalControls<T, S extends StrictRJSFSchema, F extends FormContextType>(
  rawUiSchema?: UiSchema<T, S, F>,
): UiSchema<T, S, F> {
  const uiSchema: UiSchema<T, S, F> = isObject(rawUiSchema) ? rawUiSchema : {};
  const options: UIOptionsType<T, S, F> = {
    ...(isObject(uiSchema[UI_OPTIONS_KEY]) ? uiSchema[UI_OPTIONS_KEY] : {}),
    enableOptionalDataFieldForType: [],
  };
  return { ...uiSchema, 'ui:enableOptionalDataFieldForType': [], [UI_OPTIONS_KEY]: options };
}

/** The value a container field stores for what its child at `fieldPath` sends. A cleared child sends `undefined`,
 * which would take its slot out of the data, so an array item is stored as `null`, which keeps its index and gives the
 * validator an item to check (https://github.com/tdegrunt/jsonschema/issues/206), and an `additionalProperties` entry
 * as `''`, which keeps its key and the key input with it. A field that announces a key move with its change, as an
 * option switch does, sends this value itself, so the change that reaches the form carries the value the move was
 * announced with. The overload is the one trust point that the stored value is of the type the child's `onChange`
 * hands over, as `FieldProps['onChange']` types a change at any depth
 *
 * @param value - The value the child sends
 * @param fieldPath - The `FieldPath` of the child
 * @param isAdditionalProperty - Whether the child is an `additionalProperties` entry of its object
 * @returns - The value the container stores
 */
export function storedValue<V>(value: V, fieldPath: FieldPath, isAdditionalProperty: boolean): V;
export function storedValue(value: unknown, fieldPath: FieldPath, isAdditionalProperty: boolean): unknown {
  if (value !== undefined) {
    return value;
  }
  if (fieldPathEndsWithIndex(fieldPath)) {
    return null;
  }
  return isAdditionalProperty ? '' : undefined;
}

/** `uiSchema` with the form's global UI options, for a `getDefaultFormState()` call on part of the schema, which reads
 * them off the uiSchema it is handed: a field's own entry does not carry the root's. They say where the Optional Data
 * Controls show an optional object without its fields, whose `null` fills the defaults leave out, so data a control adds
 * leaves such an object out as the data the form mounts with does
 *
 * @param uiSchema - The uiSchema of the part of the schema
 * @param globalUiOptions - The form's global UI options, from the `registry`
 * @returns - The uiSchema to compute the defaults with
 */
export function withGlobalUiOptions<T, S extends StrictRJSFSchema, F extends FormContextType>(
  uiSchema: UiSchema<T, S, F> | undefined,
  globalUiOptions: GlobalUISchemaOptions | undefined,
): UiSchema<T, S, F> | undefined {
  if (!globalUiOptions) {
    return uiSchema;
  }
  return uiSchema
    ? { ...uiSchema, [UI_GLOBAL_OPTIONS_KEY]: globalUiOptions }
    : { [UI_GLOBAL_OPTIONS_KEY]: globalUiOptions };
}

/** Whether a container rendered without a plan draws its own heading and description: unless `ui:label: false` turns
 * them off
 *
 * @param label - The container's `ui:label`
 * @returns - True when the container draws them
 */
export function showsOwnHeadingWithoutPlan(label: unknown): boolean {
  return uiBooleanOption(label) ?? true;
}

/** Gets the heading an object or array draws itself. Under its plan: none where the plan gives its label to someone
 * else, and otherwise the plan's label, except that the key input beside an `additionalProperties` entry already shows
 * its key, which labels the entry, so the entry is headed by the `ui:title` or the schema `title` naming such entries
 * where there is one. Without a plan: its own title, unless `ui:label: false` turns it off. Its template is handed
 * exactly this as its `title`, so a template reading only `title` draws that heading and lays out what it would put
 * beside it elsewhere where it is empty
 *
 * @param presentation - The container's plan, if `SchemaField` built one
 * @param schema - The container's schema
 * @param uiOptions - The container's ui options
 * @param ownTitle - The title the container draws without a plan
 * @returns - The heading the container draws, or the empty string for none
 */
export function getContainerHeading<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(presentation: FieldPresentation | undefined, schema: S, uiOptions: UIOptionsType<T, S, F>, ownTitle: string): string {
  if (!presentation) {
    return showsOwnHeadingWithoutPlan(uiOptions.label) ? ownTitle : '';
  }
  if (presentation.label.by !== 'self') {
    return '';
  }
  return (
    (hasSchemaMarker(schema, ADDITIONAL_PROPERTY_FLAG) && (uiOptions.title || schema.title)) || presentation.label.text
  );
}

/** Gets the deprecated `displayLabel` and `rawErrors` a field hands its template, for a template that doesn't read
 * `presentation`: whether its plan has the template draw the label, and the field's errors unless `ui:hideError` hides
 * them. The one place core sets them
 *
 * @param presentation - The field's plan, if one was built
 * @param errors - The field's own error messages
 * @param hideError - Whether `ui:hideError` hides the field's errors
 * @returns - The `displayLabel` and `rawErrors` for the template
 */
export function getDeprecatedTemplateProps<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(
  presentation: FieldPresentation | undefined,
  errors: string[] | undefined,
  hideError: boolean | undefined,
): Pick<FieldTemplateProps<T, S, F>, 'displayLabel' | 'rawErrors'> {
  const displayLabel = presentation?.label.by === 'template';
  const rawErrors = hideError ? undefined : errors;
  // oxlint-disable-next-line typescript/no-deprecated -- set for a template that doesn't read `presentation`
  return { displayLabel, rawErrors };
}

/** Gets the single widget the field component renders its value with, as the field itself picks it, so `SchemaField`
 * plans the field with the widget the field renders rather than predicting one. A component registered under one of
 * core's widget-rendering field keys is taken to pick its widget the way core's does; any other renders no single
 * widget `SchemaField` can know of
 *
 * @param field - The field component `SchemaField` renders
 * @param schema - The schema it renders
 * @param uiSchema - The uiSchema it renders
 * @param registry - The registry
 * @returns - The widget, if the field renders one
 */
export default function getFieldWidget<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(
  field: Field<T, S, F>,
  schema: S,
  uiSchema: UiSchema<T, S, F> | undefined,
  registry: Registry<T, S, F>,
): Widget<T, S, F> | string | undefined {
  const { fields } = registry;
  if (field === fields.StringField || field === fields.NumberField) {
    return resolveStringFieldWidget<T, S, F>(schema, uiSchema, registry).widget;
  }
  if (field === fields.BooleanField) {
    return getBooleanFieldWidget<T, S, F>(getUiOptions<T, S, F>(uiSchema), registry, schema);
  }
  if (field === fields.ArrayField) {
    return getArrayFieldWidget<T, S, F>(schema, uiSchema, registry);
  }
  if (field === fields.LayoutMultiSchemaField) {
    return getLayoutSelectorWidget<T, S, F>(schema, uiSchema, registry);
  }
  return undefined;
}

/** Gets a part of a field's plan with the field's own drawing of it taken away, so nothing draws a part the field was
 * planned to draw itself
 *
 * @param part - The part of the plan
 * @returns - The part, `none` where the field was to draw it
 */
export function withoutOwnDrawing<P extends PartPresentation>(part: P): P {
  return part.by === 'self' ? { ...part, by: 'none' } : part;
}

/** Gets a field's label, description, help and errors with the field's own drawing of each taken away
 *
 * @param presentation - The field's plan
 * @returns - The four parts, each `none` where the field was to draw it
 */
export function withoutOwnParts({ label, description, help, errors }: FieldPresentation) {
  return {
    label: withoutOwnDrawing(label),
    description: withoutOwnDrawing(description),
    help: withoutOwnDrawing(help),
    errors: withoutOwnDrawing(errors),
  };
}

/** Gets a plan's `describedBy` without the ids of parts it leaves to the field below, and its control described by the
 * parts still left, marked invalid while its errors show, so neither names a part nothing draws here
 *
 * @param presentation - The plan
 * @param ids - The ids of the parts left to the field below
 * @returns - The plan's `describedBy` and `control`
 */
export function withoutDescribers(
  presentation: FieldPresentation,
  ids: ReadonlySet<string>,
): Pick<FieldPresentation, 'describedBy' | 'control'> {
  const { describedBy, control, errors } = presentation;
  const shownDescribers = describedBy.filter((id) => !ids.has(id));
  if (!control) {
    return { describedBy: shownDescribers, control };
  }
  const { 'aria-describedby': _describedBy, 'aria-invalid': _invalid, ...attributes } = control.attributes;
  return {
    describedBy: shownDescribers,
    control: {
      ...control,
      attributes: { ...attributes, ...getDescribedControlAttributes(shownDescribers, errors.messages) },
    },
  };
}

/** What `SchemaField` needs to know about a retrieved schema that may be a select */
export interface SelectSchemaInfo<S extends StrictRJSFSchema> {
  /** The retrieved schema, with a `type` inferred from its constants when it is a typeless `oneOf`/`anyOf` select */
  schema: S;
  /** Whether the `type` was inferred rather than declared */
  hasInferredType: boolean;
  /** The keyword the schema's options are read from, if it has any */
  xxxOfKey: typeof ANY_OF_KEY | typeof ONE_OF_KEY | undefined;
  /** The non-empty constant options of that keyword, when they all are constants */
  constantOptions: S[] | undefined;
  /** Whether the schema is an `enum`, empty or not, or a `oneOf`/`anyOf` of constants, see `isConstantSelect()` */
  isSelectSchema: boolean;
  /** Whether that select offers at least one option */
  hasConstantOptions: boolean;
}

/** Works out whether a retrieved schema is a select, reading its options from the same keyword `isSelect()` and
 * `optionsList()` read. A `oneOf`/`anyOf` whose options are all constants renders as a select through the field for the
 * schema's `type`, but JSON Schema doesn't require that `type`, and without it neither a field nor a widget can be
 * resolved, so it is inferred from the constant values.
 *
 * @param retrievedSchema - The retrieved schema for the field
 * @returns - The `SelectSchemaInfo` for the schema
 */
export function getSelectSchemaInfo<S extends StrictRJSFSchema = RJSFSchema>(retrievedSchema: S): SelectSchemaInfo<S> {
  const xxxOfKey = getXxxOfKey<S>(retrievedSchema);
  const options = xxxOfKey && retrievedSchema[xxxOfKey];
  const constantOptions = isConstantOptionList<S>(options, retrievedSchema) ? options : undefined;
  let schema = retrievedSchema;
  if (constantOptions && getSchemaType<S>(retrievedSchema) === undefined) {
    // `toConstant()` throws for an option that isn't a constant, which is why only a list of them is mapped
    const types = [...new Set(constantOptions.map((option) => guessType(toConstant<S>(option))))];
    schema = { ...retrievedSchema, type: getSelectFieldType(types) };
  }
  return {
    schema,
    hasInferredType: schema !== retrievedSchema,
    xxxOfKey,
    constantOptions,
    // The schema is already retrieved, so it's checked directly rather than through `isSelect()`, which would resolve
    // it again. As for `isSelect()`, an empty `enum` still counts as a select, with nothing to choose. A list already
    // found to be all constants isn't scanned again, which a long one makes worth skipping
    isSelectSchema: constantOptions !== undefined || isConstantSelect<S>(schema, true),
    hasConstantOptions: constantOptions !== undefined || isConstantSelect<S>(schema),
  };
}

/** Returns `uiSchema` with its `anyOf`/`oneOf` entries in the order of the options `view` offers, as
 * `renderedOptionsUiSchema()` orders them, for `optionsList()`, which reads each option's entry by its position. An
 * `allOf` entry narrowing the field's list leaves fewer options than the entries describe
 *
 * @param uiSchema - The field's uiSchema
 * @param view - The field's schema as `retrieveSchema()` handed it out, not a copy, which can't be traced
 * @param rootSchema - The root schema
 * @returns - The uiSchema with its entries in rendered order, or `uiSchema` itself where they already are
 */
export function withRenderedOptionEntries<T, S extends StrictRJSFSchema, F extends FormContextType>(
  uiSchema: UiSchema<T, S, F>,
  view: S,
  rootSchema: S,
): UiSchema<T, S, F> {
  const keyword = getXxxOfKey<S>(view);
  const entries = keyword && renderedOptionsUiSchema<T, S, F>(uiSchema, view, rootSchema);
  return !keyword || !entries || entries === uiSchema[keyword] ? uiSchema : { ...uiSchema, [keyword]: entries };
}

/** Returns the `ui:definitions` key of an option's `$ref`, where `ui:definitions` has an entry for it
 *
 * @param option - The option, with its own `$ref` resolved, if one is
 * @param [uiSchemaDefinitions] - The form's `ui:definitions`
 * @returns - The key, or undefined
 */
export function optionDefinitionRef<S extends StrictRJSFSchema>(
  option: S,
  uiSchemaDefinitions: object | undefined,
): string | undefined {
  const ref: unknown = Reflect.get(option, RJSF_REF_KEY) ?? option.$ref;
  return typeof ref === 'string' && uiSchemaDefinitions && Object.hasOwn(uiSchemaDefinitions, ref) ? ref : undefined;
}

/** Returns the `ui:definitions` keys of an option that `ui:definitions` has an entry for, several for one merged from
 * options naming a `$ref` each, see `definitionRefs()`
 *
 * @param option - The option, with its own `$ref` resolved, if one is
 * @param [uiSchemaDefinitions] - The form's `ui:definitions`
 * @returns - The keys
 */
export function optionDefinitionRefs<S extends StrictRJSFSchema>(
  option: S,
  uiSchemaDefinitions: object | undefined,
): string[] {
  return definitionRefs(option).filter((ref) => uiSchemaDefinitions && Object.hasOwn(uiSchemaDefinitions, ref));
}

/** Returns `uiSchema` with the `ui:definitions` entry of each option `view` offers merged under that option's entry, as
 * `mergeOptionDefinitions()` merges it, for entries in the order of those options. `resolveUiSchema()` merges none for
 * a field whose schema as written offers two lists, as one with an `allOf` list beside its own does
 *
 * @param uiSchema - The field's uiSchema, its entries in the order of the options `view` offers
 * @param view - The field's schema as `retrieveSchema()` handed it out
 * @param registry - The registry containing `uiSchemaDefinitions`
 * @returns - The uiSchema with the definitions merged, or `uiSchema` itself where there are none to merge
 */
export function withOptionDefinitions<T, S extends StrictRJSFSchema, F extends FormContextType>(
  uiSchema: UiSchema<T, S, F>,
  view: S,
  registry: Pick<Registry<T, S, F>, 'rootSchema' | 'uiSchemaDefinitions'>,
): UiSchema<T, S, F> {
  const listed = getXxxOfOptions<S>(view);
  const given: unknown = listed && uiSchema[listed.key];
  const entries: UiSchema<T, S, F>[] = Array.isArray(given) ? given : [];
  const merged =
    listed &&
    mergeOptionDefinitions<T, S, F>(
      listed.options.map((option) => optionDefinitionRefs<S>(option, registry.uiSchemaDefinitions)),
      entries,
      registry,
      listed.options.map(definitionDisputes),
    );
  return !listed || merged === entries ? uiSchema : { ...uiSchema, [listed.key]: merged };
}

/** Returns `uiSchema` without a `ui:widget` in either of the spellings `getUiOptions()` reads, for a control that has no
 * implementation of it, since `getWidget()` throws rather than falling back
 *
 * @param uiSchema - The uiSchema to drop the widget from
 * @returns - The uiSchema without the widget
 */
export function withoutUiWidget<T, S extends StrictRJSFSchema, F extends FormContextType>(
  uiSchema: UiSchema<T, S, F>,
): UiSchema<T, S, F> {
  const { [UI_WIDGET_KEY]: _widget, ...rest } = uiSchema;
  const { widget: _optionWidget, ...options } = uiSchema[UI_OPTIONS_KEY] ?? {};
  return {
    // The rest of a generic `UiSchema<T, S, F>` is a type the checker can't relate back to it
    ...(rest as UiSchema<T, S, F>),
    [UI_OPTIONS_KEY]: options,
  };
}

/** Whether the fallback UI's value field keeps its `ui:widget` on `type`, which `withoutUiWidget()` otherwise drops, since
 * a widget named for one member of a union has no implementation for the others. Read both to render the value and to
 * plan the field around it, so the plan can't label one widget while another renders. Checked against the schema with
 * its type pinned, which is all of the value schema `getWidget()` reads
 *
 * @param schema - The schema the fallback UI renders
 * @param type - The type the value is on
 * @param widget - The field's own `ui:widget`, if any
 * @param widgets - The registered widgets
 * @returns - True when there is no widget to drop or one implements it for `type`
 */
export function fallbackValueKeepsWidget<T, S extends StrictRJSFSchema, F extends FormContextType>(
  schema: S,
  type: SchemaTypeName,
  widget: UIOptionsType<T, S, F>['widget'],
  widgets: Registry<T, S, F>['widgets'],
): boolean {
  return !widget || hasWidget<T, S, F>({ ...schema, type }, widget, widgets);
}

/** Gets the `uiSchema` the fallback UI's value field renders with on `type`, as far as its widget goes: `uiSchema`
 * without its `ui:widget` where `fallbackValueKeepsWidget()` finds no widget implementing it for that type
 *
 * @param schema - The schema the fallback UI renders
 * @param type - The type the value is on
 * @param uiSchema - The field's uiSchema
 * @param widgets - The registered widgets
 * @returns - `uiSchema`, without its `ui:widget` where it is dropped
 */
export function fallbackValueUiSchema<T, S extends StrictRJSFSchema, F extends FormContextType>(
  schema: S,
  type: SchemaTypeName,
  uiSchema: UiSchema<T, S, F>,
  widgets: Registry<T, S, F>['widgets'],
): UiSchema<T, S, F> {
  return fallbackValueKeepsWidget<T, S, F>(schema, type, getUiOptions<T, S, F>(uiSchema).widget, widgets)
    ? uiSchema
    : withoutUiWidget<T, S, F>(uiSchema);
}

/** What the `anyOf`/`oneOf` option shown beside an object's own field says of a property both declare, see
 * `sharedOptionProperties()`
 */
export interface SharedOptionProperty<T, S extends StrictRJSFSchema, F extends FormContextType> {
  /** The option's uiSchema entry for the property merged over the object's, where the option has one */
  readonly uiSchema?: UiSchema<T, S, F>;
  /** Whether the option requires the property */
  readonly required: boolean;
}

/** The uiSchemas `sharedOptionProperties()` merged, by the option's entry, or its declaration where it has none, with
 * the object's entry, the option's declaration and the field each was built for, since one entry object can serve
 * properties declaring different lists, and the field's values, which the labels are laid out on, can change with the
 * data while the rest stay
 */
const mergedEntries = new WeakMap<
  object,
  {
    own: unknown;
    declaration: unknown;
    resolver: unknown;
    field: unknown;
    data: unknown;
    laidOut: unknown;
    merged: object | undefined;
  }
>();

/** Returns what the `anyOf`/`oneOf` `option` shown beside an object's own field says of each property both declare,
 * which the object's field renders, met with the option's declaration of it (see `retrieveSchema()`), while
 * `MultiSchemaField` leaves it out of the option's field: the option's uiSchema entry for it, merged with its
 * `ui:definitions` entry as `MultiSchemaField` merges it and then over the object's entry, as a `then`'s annotations
 * win, and whether the option requires it. `ObjectField` and a `LayoutGridField` cell both read it. The merge is the
 * same object while the two entries, the option's declaration of the property and the field are, so a property's field
 * keeps its `memo`; one a `ui:definitions` entry joins is built anew, as the object's own schema changing renders the
 * property again anyway.
 *
 * @param schema - The object's schema, offering the options
 * @param uiSchema - The object's uiSchema
 * @param option - The option shown
 * @param index - The option's index in the list
 * @param registry - The registry containing `rootSchema`, `uiSchemaDefinitions` and `schemaUtils`
 * @param [formData] - The object's data, which a property's nested objects are retrieved with to lay labels out on
 * @returns - What the option says of each property both declare, or undefined where the object offers no options
 */
export function sharedOptionProperties<T, S extends StrictRJSFSchema, F extends FormContextType>(
  schema: S,
  uiSchema: UiSchema<T, S, F> | undefined,
  option: unknown,
  index: number,
  registry: Pick<Registry<T, S, F>, 'rootSchema' | 'uiSchemaDefinitions' | 'schemaUtils'>,
  formData?: unknown,
): ReadonlyMap<string, SharedOptionProperty<T, S, F>> | undefined {
  if (!isSchemaObject<S>(option) || !getXxxOfKey<S>(schema)) {
    return undefined;
  }
  const { rootSchema, uiSchemaDefinitions, schemaUtils } = registry;
  const written =
    selectOptionUiSchema<T, S, F>(renderedOptionsUiSchema<T, S, F>(uiSchema, schema, rootSchema), undefined, index) ??
    {};
  const [entry] = mergeOptionDefinitions<T, S, F>(
    [optionDefinitionRefs<S>(option, uiSchemaDefinitions)],
    [written],
    { rootSchema, uiSchemaDefinitions },
    [definitionDisputes(option)],
  );
  const shared = new Map<string, SharedOptionProperty<T, S, F>>();
  for (const key of Object.keys(option.properties ?? {})) {
    if (declaresProperty<S>(schema.properties ?? {}, key)) {
      const optionEntry = getByPath<UiSchema<T, S, F> | undefined>(entry, key);
      const declaration: unknown = option.properties?.[key];
      // Untyped code can give a non-object entry, which no `WeakMap` can key. Without an entry the titles of the
      // option's own constants can still label the field, so the merge is kept by the declaration
      const keptBy: unknown = optionEntry ?? declaration;
      shared.set(key, {
        uiSchema: isObject(keptBy)
          ? mergedEntry<T, S, F>(
              getByPath(uiSchema, key),
              isObject(optionEntry) ? optionEntry : undefined,
              declaration,
              schemaUtils,
              schema.properties?.[key],
              keptBy,
              isObject(formData) ? formData[key] : undefined,
            )
          : undefined,
        required: Array.isArray(option.required) && option.required.includes(key),
      });
    }
  }
  return shared;
}

/** Returns `optionEntry` merged over `own`, the same object while both are, see `sharedOptionProperties()`. Without
 * an `optionEntry`, it is undefined unless the option's declaration lays labels out on the field
 */
function mergedEntry<T, S extends StrictRJSFSchema, F extends FormContextType>(
  own: UiSchema<T, S, F> | undefined,
  optionEntry: UiSchema<T, S, F> | undefined,
  declaration: unknown,
  resolver: SchemaUtilsType<T, S, F>,
  field: unknown,
  keptBy: object,
  propertyData: unknown,
): UiSchema<T, S, F> | undefined {
  // Only nested objects are retrieved with the data, so a property declaring none keeps its merge as the data changes
  const data = isSchemaObject<S>(declaration) && isObject(declaration.properties) ? propertyData : undefined;
  const kept = mergedEntries.get(keptBy);
  const keeps =
    kept && kept.own === own && kept.declaration === declaration && kept.resolver === resolver && kept.field === field;
  if (keeps && kept.data === data) {
    return kept.merged as UiSchema<T, S, F> | undefined;
  }
  const laidOut = withNestedValueKeyedLabels<T, S, F>(optionEntry ?? {}, declaration, resolver, field, own, data);
  // The data decides only the labels laid out on nested fields, so where they come out the same the merge is kept, and
  // each nested field keeps its `memo` as the property's data changes
  if (keeps && deepEquals(kept.laidOut, laidOut)) {
    mergedEntries.set(keptBy, { ...kept, data });
    return kept.merged as UiSchema<T, S, F> | undefined;
  }
  const [labelled, paired] = laidOut;
  const merged =
    optionEntry || Object.keys(labelled).length > 0
      ? withOptionLists<T, S, F>(mergeObjects(own ?? {}, labelled) as UiSchema<T, S, F>, own, paired, declaration)
      : undefined;
  mergedEntries.set(keptBy, { own, declaration, resolver, field, data, laidOut, merged });
  return merged;
}

/** Returns `optionEntry` with its labels laid out by `withValueKeyedLabels()` on `field`, and on the field of each
 * property the option's `declaration` declares in turn, retrieved with `data` so a `then` choosing its values counts,
 * and the entry `withOptionLists()` pairs with the object's `own`, without the list entries laid out, which are no
 * entries of the option's own list
 */
function withNestedValueKeyedLabels<T, S extends StrictRJSFSchema, F extends FormContextType>(
  optionEntry: UiSchema<T, S, F>,
  declaration: unknown,
  resolver: SchemaUtilsType<T, S, F>,
  field: unknown,
  own: UiSchema<T, S, F> | undefined,
  data: unknown,
): [UiSchema<T, S, F>, UiSchema<T, S, F>] {
  const [labelled, laidOut] = withValueKeyedLabels<T, S, F>(
    optionEntry,
    declaration,
    resolver,
    field,
    own && getUiOptions<T, S, F>(own).enumNames,
  );
  let result = [labelled, laidOut ? { ...optionEntry, [ANY_OF_KEY]: undefined, [ONE_OF_KEY]: undefined } : optionEntry];
  const properties: unknown = isSchemaObject<S>(declaration) && declaration.properties;
  const offered: unknown =
    isObject(properties) && isSchemaObject<S>(field) && resolver.retrieveSchema(field, data as T).properties;
  for (const [key, child] of Object.entries(isObject(properties) ? properties : {})) {
    const optionChild: unknown = getByPath(optionEntry, key);
    const nested = withNestedValueKeyedLabels<T, S, F>(
      isObject(optionChild) ? (optionChild as UiSchema<T, S, F>) : {},
      child,
      resolver,
      isObject(offered) ? offered[key] : undefined,
      getByPath<UiSchema<T, S, F>>(own, key),
      isObject(data) ? data[key] : undefined,
    );
    if (Object.keys(nested[0]).length > 0) {
      result = result.map((entry, index) => ({ ...entry, [key]: nested[index] }));
    }
  }
  return result as [UiSchema<T, S, F>, UiSchema<T, S, F>];
}

/** Returns the name `names`, a `ui:enumNames` array or map, gives `value` at `index`. A map is keyed by strings, which
 * can't name an object or array value
 */
function nameIn(names: unknown, value: unknown, index: number): unknown {
  if (Array.isArray(names)) {
    return names[index];
  }
  return isObject(names) && (typeof value !== 'object' || value === null) ? names[String(value)] : undefined;
}

/** Returns `optionEntry` with its labels laid out on the values of every option the field offers, and whether its
 * list entries were, see `sharedOptionProperties()`. The field may offer them, the option's among others, in a list
 * `retrieveSchema()` marks with `OPTION_VALUES_FLAG`, where the option's entry, describing its own list, would label
 * the wrong positions, as it would on an `enum` the object gives the property, offered in place of the option's. Where
 * that list is a list of constants and no `enum`, the entries of the option's own list of constants and
 * its `ui:enumNames` become the entries of the constants holding their values; where it is an `enum`, its
 * `ui:enumNames` array, or a `ui:options.enumNames` one, names the values of the option's own `enum`, and otherwise the
 * `ui:title`s of its own list of constants' entries do. A value of an `enum` the object gives the property that the
 * option names neither way keeps the name `ownNames`, the object's `enumNames` array or map, gives it, and failing
 * that the title of the option's constant holding it
 */
function withValueKeyedLabels<T, S extends StrictRJSFSchema, F extends FormContextType>(
  optionEntry: UiSchema<T, S, F>,
  declaration: unknown,
  resolver: SchemaUtilsType<T, S, F>,
  field: unknown,
  ownNames: unknown,
): [UiSchema<T, S, F>, boolean] {
  const offered = isSchemaObject<S>(field) ? resolver.retrieveSchema(field) : undefined;
  if (!offered) {
    return [optionEntry, false];
  }
  // Resolved, so a declaration naming its values by `$ref` or in an `allOf` labels them too
  const resolved = isSchemaObject<S>(declaration) ? resolver.retrieveSchema(declaration) : undefined;
  const values: unknown = resolved?.enum;
  const constants = ([ANY_OF_KEY, ONE_OF_KEY] as const).flatMap((keyword): unknown[] =>
    isConstantOptionList<S>(resolved?.[keyword]) ? resolved[keyword] : [],
  );
  // An `enum` the object gives the property, which the field offers in place of the option's `enum` or constants, is
  // labelled by value too. It reads no list entries, so it is laid out even where it lists the constants' values as is
  const offersOtherEnum =
    Array.isArray(offered.enum) &&
    (Array.isArray(values) ? values.length > 0 && !deepEquals(values, offered.enum) : constants.length > 0);
  const flagged = hasSchemaMarker(offered, OPTION_VALUES_FLAG);
  // shortcut: where the option narrows an `enum` the object gives the property, the object's `ui:enumNames`, written
  // for its own list, still labels the option's values by position, here and where the option has no entry for the
  // property; fix by keying them by value onto the field's list wherever it isn't the object's own, see #6230
  if (!flagged && !offersOtherEnum) {
    return [optionEntry, false];
  }
  const options = optionEntry[UI_OPTIONS_KEY];
  const list: unknown = offered[ONE_OF_KEY];
  const entries: [unknown, unknown][] = ([ANY_OF_KEY, ONE_OF_KEY] as const).flatMap((keyword) => {
    const own: unknown = resolved?.[keyword];
    const written: unknown = optionEntry[keyword];
    return isConstantOptionList<S>(own) && Array.isArray(written)
      ? own.map((constant, index): [unknown, unknown] => [toConstant<S>(constant), written[index]])
      : [];
  });
  // A list of constants the field keeps beside an `enum` is no list it offers
  if (Array.isArray(offered.enum) || !isConstantOptionList<S>(list)) {
    // Each spelling stays where the option wrote it, so it overrides the object's entry as it would unmerged. It names
    // the values of the option's own `enum`, so without one it names none, and the titles of its constants still do
    // The object's names describe its own `enum`, which the flagged union of every option's values replaces
    const ownName = (value: unknown, index: number): unknown => (flagged ? undefined : nameIn(ownNames, value, index));
    // An `enum` reads no list entries, so the `ui:title`s the option gives its own constants name their values instead,
    // then the object's names, as a uiSchema label beats a schema title, and then the constants' own titles
    const titles = (offered.enum ?? []).map((value, index): unknown => {
      const entry = entries.find(([entered]) => deepEquals(entered, value))?.[1];
      const constant = constants.find((own) => deepEquals(toConstant<S>(own as S), value));
      return (
        (isObject(entry) ? getUiOptions<T, S, F>(entry as UiSchema<T, S, F>).title : undefined) ??
        ownName(value, index) ??
        (isObject(constant) ? constant.title : undefined)
      );
    });
    // A map is laid out too where the object's names fill the values it doesn't name, as a merge would replace them
    const keyed = (raw: unknown) => {
      if (!Array.isArray(values)) {
        return titles;
      }
      return Array.isArray(raw) || (!flagged && isObject(raw))
        ? (offered.enum ?? []).map(
            (value, index): unknown =>
              nameIn(
                raw,
                value,
                values.findIndex((own) => deepEquals(own, value)),
              ) ?? ownName(value, index),
          )
        : raw;
    };
    const namesByTitle =
      optionEntry['ui:enumNames'] === undefined &&
      options?.enumNames === undefined &&
      titles.some((title) => title !== undefined);
    return [
      {
        ...optionEntry,
        ...(namesByTitle && { 'ui:enumNames': titles }),
        ...(optionEntry['ui:enumNames'] !== undefined && { 'ui:enumNames': keyed(optionEntry['ui:enumNames']) }),
        ...(options?.enumNames !== undefined && {
          [UI_OPTIONS_KEY]: { ...options, enumNames: keyed(options.enumNames) },
        }),
      },
      false,
    ];
  }
  const rawNames: unknown = optionEntry['ui:enumNames'] ?? options?.enumNames;
  const names: [unknown, unknown][] = Array.isArray(values)
    ? values
        .map((value, index): [unknown, unknown] => [value, nameIn(rawNames, value, index)])
        .filter(([, name]) => name !== undefined)
    : [];
  const nameOf = (value: unknown) => names.find(([named]) => deepEquals(named, value))?.[1];
  const { 'ui:enumNames': _names, ...unnamed } = optionEntry;
  const { enumNames: _optionNames, ...otherOptions } = options ?? {};
  if (entries.length + names.length === 0) {
    return [optionEntry, false];
  }
  const { [UI_OPTIONS_KEY]: _options, [ANY_OF_KEY]: _anyOf, ...rest } = unnamed;
  const entry = {
    ...rest,
    ...(options && { [UI_OPTIONS_KEY]: otherOptions }),
    [ONE_OF_KEY]: list.map((constant) => {
      const value = toConstant<S>(constant);
      const name = nameOf(value);
      return (
        entries.find(([entered]) => deepEquals(entered, value))?.[1] ?? (name === undefined ? {} : { 'ui:title': name })
      );
    }),
  };
  return [entry as UiSchema<T, S, F>, true];
}

/** Returns `merged` with the `anyOf`/`oneOf` entries of `optionEntry`, which describe the list the option's
 * `declaration` writes, recorded beside the object's from `own` rather than merged over them, as the field pairs the two
 * lists, and those of each property the declaration declares in turn
 */
function withOptionLists<T, S extends StrictRJSFSchema, F extends FormContextType>(
  merged: UiSchema<T, S, F>,
  own: UiSchema<T, S, F> | undefined,
  optionEntry: UiSchema<T, S, F>,
  declaration: unknown,
): UiSchema<T, S, F> {
  const lists = ([ANY_OF_KEY, ONE_OF_KEY] as const).flatMap((keyword) => {
    const entries: unknown = optionEntry[keyword];
    const ownEntries: unknown = own?.[keyword];
    return Array.isArray(entries)
      ? [[keyword, withOptionListEntries<T, S, F>(Array.isArray(ownEntries) ? ownEntries : [], declaration, entries)]]
      : [];
  });
  // shortcut: a list under the declaration's `items`, `$ref` or `allOf` keeps the option's entries merged over the
  // object's, which reads them as the object's, and gets no labels laid out by `withNestedValueKeyedLabels()`; follow
  // those too once #6223 makes the walks read the option's entries
  const properties: unknown = isSchemaObject<S>(declaration) ? declaration.properties : undefined;
  const nested = Object.entries(isObject(properties) ? properties : {}).flatMap(([key, child]) => {
    const optionChild: unknown = getByPath(optionEntry, key);
    return isObject(optionChild)
      ? [
          [
            key,
            withOptionLists<T, S, F>(
              getByPath<UiSchema<T, S, F>>(merged, key) ?? {},
              getByPath<UiSchema<T, S, F>>(own, key),
              optionChild as UiSchema<T, S, F>,
              child,
            ),
          ],
        ]
      : [];
  });
  return lists.length + nested.length === 0
    ? merged
    : ({ ...merged, ...Object.fromEntries([...lists, ...nested]) } as UiSchema<T, S, F>);
}
