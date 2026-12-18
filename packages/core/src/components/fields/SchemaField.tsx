import { use, useCallback, useMemo, memo } from 'react';
import type { ReactElement } from 'react';
import {
  enumOptionsIsSelected,
  allowsNoValueUntyped,
  ANY_OF_KEY,
  besideOptionsId,
  expandRefCycle,
  fieldPathEndsWithIndex,
  fieldPathToList,
  getDeprecatedHandling,
  getDescribedControlAttributes,
  getDiscriminatorFieldFromSchema,
  getFieldClassNames,
  getFieldLabel,
  getFieldTypeForUiSchema,
  getFieldTypeForWidget,
  getRenderedOptionSchema,
  getSchemaOwnTypes,
  getSchemaType,
  getSelectFieldType,
  getTemplates,
  getUiOptions,
  getUnionTypes,
  getWidgetType,
  getXxxOfKey,
  GUESSED_TYPE_FLAG,
  hasOwnContentBesideOptions,
  hasSchemaMarker,
  hasWidget,
  isComponentType,
  isConstant,
  isDecidedByData,
  isConstantOptionList,
  isFormDataAvailable,
  isLabelledByTemplate,
  isSchemaObject,
  keepsOwnFields,
  logOnce,
  omitConsumedStyling,
  ONE_OF_KEY,
  optionsList,
  renderedOptionsUiSchema,
  rendersOwnFieldBesideOption,
  resolveDefaultWidget,
  resolveUiSchema,
  resolveWidget,
  RJSF_REF_CYCLE_KEY,
  selectOptionUiSchema,
  shouldRenderOptionalField,
  toConstant,
  UI_FIELD_KEY,
  UI_OPTIONS_KEY,
  UI_WIDGET_KEY,
  uiBooleanOption,
} from '@rjsf/utils';
import type {
  ErrorSchema,
  Field,
  FieldPath,
  FieldPresentation,
  FieldProps,
  FieldTemplateProps,
  FormContextType,
  GlobalUISchemaOptions,
  ObjectFieldPropertyRendering,
  Registry,
  RJSFSchema,
  SchemaUtilsType,
  StrictRJSFSchema,
  UIOptionsType,
  UiSchema,
  Widget,
} from '@rjsf/utils';

import fieldLabelForLog from '../../fieldLabelForLog.ts';
import hasOptionLabels from '../../hasOptionLabels.ts';
import { useShownOption } from '../../hooks/useOptionSelection.ts';
import useSendBlur from '../../hooks/useSendBlur.ts';
import useUiState from '../../hooks/useUiState.ts';
import type { SchemaTypeName } from '../schemaTypeName.ts';
import { retrievedOptionsOf, shownOption as pickShownOption } from '../uiState.ts';
import type { UiState } from '../uiState.ts';
import UiStateContext from '../UiStateContext.ts';
import { readBooleanOptions } from './BooleanField.tsx';
import FallbackField, { fallbackUiType } from './FallbackField.tsx';
import getFieldWidget, {
  booleanListsConstantOptions,
  fallbackValueUiSchema,
  getDeprecatedTemplateProps,
  getFallbackTypes,
  getFieldErrorProps,
  getSelectSchemaInfo,
  getTemplateParts,
  HELD_CONTAINER,
  allowsNoValue,
  allowsValueWithoutOwn,
  keepsOwnRejectedValue,
  namesSelectOrRadio,
  withoutAdditionalFlag,
  withoutBranchConstants,
  withoutDescribers,
  withoutOwnDrawing,
  withoutOwnParts,
  withoutUiWidget,
  withOptionDefinitions,
  withRenderedOptionEntries,
} from './fieldWidgetUtils.ts';
import type { SelectSchemaInfo } from './fieldWidgetUtils.ts';
import getOptionFieldUiSchema from './getOptionFieldUiSchema.ts';
import { isWrittenField, lookUpUiField, resolveNamedField, withoutNamedField } from './namedField.ts';
import type { NamedFieldResolution } from './namedField.ts';
import NamedFieldContext from './NamedFieldContext.ts';
import type { NamedFieldPath } from './NamedFieldContext.ts';
import OptionalControlsBesideContext from './OptionalControlsBesideContext.ts';
import OwnValueKeptContext from './OwnValueKeptContext.ts';
import PresentationContext, { useInheritedPresentation } from './PresentationContext.ts';
import { useSelectorsAbove } from './SelectorsAboveContext.ts';
import ShownOptionContext from './ShownOptionContext.ts';
import TemplateWarnEntryContext, { definitionRecordOf, useTemplateWarnEntry } from './TemplateWarnEntryContext.ts';
import type { DefinitionRecord, TemplateWarnEntry } from './TemplateWarnEntryContext.ts';
import { readListedOptions } from './useListedOptions.ts';
import useSchemaFieldPresentation from './useSchemaFieldPresentation.ts';
import type { ShownOptionField } from './useSchemaFieldPresentation.ts';
import WrittenSchemaContext from './WrittenSchemaContext.ts';

/** The map of component type to FieldName */
const COMPONENT_TYPES: Record<string, string> = {
  array: 'ArrayField',
  boolean: 'BooleanField',
  integer: 'NumberField',
  number: 'NumberField',
  object: 'ObjectField',
  string: 'StringField',
  null: 'NullField',
};

/** Returns the widget to default the `uiSchema` of a `oneOf`/`anyOf` select to when the field for its `type` wouldn't
 * render a select on its own. That is only ever BooleanField, which defaults to a checkbox, and a checkbox ignores
 * `enumOptions` and so drops the option labels. Defaulting the widget rather than the type keeps `schema.type` truthful
 * for custom fields, templates and widgets.
 *
 * @param selectSchemaInfo - The `SelectSchemaInfo` of the retrieved schema for the field
 * @param uiSchema - The resolved `uiSchema` for the field, which may label the options
 * @returns - The widget name, or undefined when the field's own default suits the select
 */
function inferSelectWidget<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(selectSchemaInfo: SelectSchemaInfo<S>, uiSchema: UiSchema<T, S, F>): string | undefined {
  const { schema, hasInferredType, xxxOfKey: keyword, constantOptions: options } = selectSchemaInfo;
  if (!keyword || !options || getSchemaType<S>(schema) !== 'boolean') {
    return undefined;
  }
  // An inferred boolean is a select, since nothing asked for a checkbox. A declared one keeps its checkbox unless a
  // label would be dropped, since a single option is how a checkbox that must be checked is spelled, and unlabelled
  // `true`/`false` options are exactly what a checkbox shows. A `null` option, which a nullable boolean can offer, is
  // one a checkbox has no state for, so it gets the select too. So does a type list naming `boolean` first among other
  // non-null types: `getFieldComponent()` renders it through StringField, and without a widget `getDisplayLabel()`
  // would still hide the label the way it does for a checkbox
  const needsSelect =
    hasInferredType ||
    (options.length > 1 &&
      (hasOptionLabels<T, S, F>(options, keyword, uiSchema) ||
        options.some((option) => toConstant<S>(option) === null) ||
        (Array.isArray(schema.type) && getSelectFieldType(schema.type) !== 'boolean')));
  return needsSelect ? 'select' : undefined;
}

/** Whether a `oneOf` that labels its options sits behind a non-empty `anyOf`, which `getXxxOfKey()`, and so every reader of
 * the options, reads first. Only a labelled `oneOf` counts, since one written only to validate loses nothing by not being
 * rendered
 *
 * @param schema - The retrieved schema of the field
 * @param keyword - The keyword the schema's options are read from, if it has any
 * @param uiSchema - The `uiSchema` for the field
 * @returns - True when the `anyOf` hides the labels of the `oneOf`
 */
function hidesLabelledOneOf<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(schema: S, keyword: SelectSchemaInfo<S>['xxxOfKey'], uiSchema: UiSchema<T, S, F>) {
  return (
    keyword === ANY_OF_KEY &&
    Array.isArray(schema[ONE_OF_KEY]) &&
    hasOptionLabels<T, S, F>(schema[ONE_OF_KEY], ONE_OF_KEY, uiSchema)
  );
}

/** What a warning says when an `anyOf` hides the labels of a `oneOf`, before its advice */
const HIDDEN_ONE_OF_WARNING =
  "has both an `anyOf` and a `oneOf`, and the `anyOf` is read first, so the `oneOf` isn't rendered and its titles " +
  "aren't shown.";

/** Whether a field's options come from its `enum`, which `optionsList()`, which every field's widget but `BooleanField`'s
 * is given the options by, reads first
 *
 * @param field - The field component rendered
 * @param schema - The retrieved schema of the field
 * @param fields - The registered fields
 * @returns - True when the field shows its `enum`
 */
function showsEnum<T, S extends StrictRJSFSchema, F extends FormContextType>(
  field: Field<T, S, F>,
  schema: S,
  fields: Registry<T, S, F>['fields'],
) {
  // An ajv `$data` `enum` lists no values to show
  return Array.isArray(schema.enum) && !(field === fields.BooleanField && booleanListsConstantOptions<S>(schema));
}

/** Whether a field's widget is known to list its options, which only a select and radios are. A checkbox, a hidden field
 * or a custom widget such as a toggle may show no option labels, and a field `getFieldWidget()` knows no widget of may
 * read the keywords itself, so warning about any of them would be noise
 *
 * @param field - The field component rendered
 * @param schema - The retrieved schema of the field
 * @param uiSchema - The `uiSchema` the field is rendered with
 * @param registry - The registry
 * @returns - True when the widget lists the options
 */
function widgetListsOptions<T, S extends StrictRJSFSchema, F extends FormContextType>(
  field: Field<T, S, F>,
  schema: S,
  uiSchema: UiSchema<T, S, F>,
  registry: Registry<T, S, F>,
) {
  const { widgets } = registry;
  const widget = getFieldWidget<T, S, F>(field, schema, uiSchema, registry);
  // A custom field registered for the type may render a widget `getWidget()` has none of, so it mustn't throw here
  const Widget =
    widget && hasWidget<T, S, F>(schema, widget, widgets) && resolveWidget<T, S, F>(schema, widget, widgets).Widget;
  return Widget === widgets.SelectWidget || Widget === widgets.RadioWidget;
}

/** Warns once when a field's widget lists options other than the ones its `uiSchema` or `anyOf`/`oneOf` names: the
 * `ui:enumNames` of constant options, which it applies only to `enum` values, or the titles of options behind an `enum`,
 * whether its `anyOf`/`oneOf` options or a `oneOf` behind them. A checkbox `BooleanField` defaulted to over several
 * options, with no select inferred or asked for, warns about the names too, because nothing labels them, which the names
 * were meant to do
 *
 * @param field - The field component rendered
 * @param selectSchemaInfo - The `SelectSchemaInfo` of the retrieved schema for the field
 * @param uiSchema - The `uiSchema` the field is rendered with, holding any widget `inferSelectWidget()` inferred
 * @param ownUiOptions - The ui options read from that `uiSchema`
 * @param registry - The registry
 * @param entry - Names the field in a warning: by its uiSchema entry for a `uiSchema` mistake, by its schema for one there
 */
function warnOfUnshownOptionLabels<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(
  field: Field<T, S, F>,
  selectSchemaInfo: SelectSchemaInfo<S>,
  uiSchema: UiSchema<T, S, F>,
  { enumNames, widget: namedWidget }: UIOptionsType<T, S, F>,
  registry: Registry<T, S, F>,
  entry: TemplateWarnEntry,
) {
  const { schema, xxxOfKey: keyword, constantOptions } = selectSchemaInfo;
  const options = keyword && schema[keyword];
  if (!options) {
    return;
  }
  const { fields } = registry;
  const enumShown = showsEnum<T, S, F>(field, schema, fields);
  if (constantOptions && !enumShown) {
    if (Object.keys(enumNames ?? {}).length === 0) {
      return;
    }
    const listsOptions = widgetListsOptions<T, S, F>(field, schema, uiSchema, registry);
    if (listsOptions || (field === fields.BooleanField && !namedWidget && constantOptions.length > 1)) {
      // A checkbox shows no option labels, and dropping the `anyOf`/`oneOf` wouldn't turn it into a widget that shows
      // the `enum`, so only a widget that lists the options is pointed at the `enum`, and only at one with values to
      // show
      const showsOverEnum = listsOptions && Boolean(schema.enum?.length);
      // Dropping the keyword shows the `enum` only when the other keyword wouldn't take its place with constants
      const nextKey = getXxxOfKey<S>({ ...schema, [keyword]: undefined });
      const enumBehind = !nextKey || !isConstantOptionList<S>(schema[nextKey], schema);
      const source = showsOverEnum
        ? `it shows its constant \`${keyword}\` options rather than its \`enum\``
        : `its options come from its constant \`${keyword}\``;
      const alternative = showsOverEnum && enumBehind ? `, or drop the \`${keyword}\` to show the \`enum\`` : '';
      logOnce(
        `${entry.label('enumNames')} sets ui:enumNames, which applies only to \`enum\` values, but ${source}, so it is ignored. ` +
          `Label those options with a \`title\` or a \`ui:title\` in \`uiSchema.${keyword}\`${alternative}.`,
      );
    }
    return;
  }
  if (!enumShown) {
    return;
  }
  const hidesOwnLabels = hasOptionLabels<T, S, F>(options, keyword, uiSchema);
  if (
    (!hidesOwnLabels && !hidesLabelledOneOf<T, S, F>(schema, keyword, uiSchema)) ||
    !widgetListsOptions<T, S, F>(field, schema, uiSchema, registry)
  ) {
    return;
  }
  const unnamedValues = new Set<unknown>();
  const shownOptions = optionsList<T, S, F>({ enum: schema.enum } as S, uiSchema, (value) => {
    // `optionsList()` calls the fallback for each value `ui:enumNames` doesn't name, and for no other
    unnamedValues.add(value);
    return undefined;
  });
  // Checked on the options the select lists, which the `anyOf`/`oneOf` beside the `enum` can narrow, and that are left
  // once `ui:enumOrder` has dropped any, since a value either leaves out isn't shown and needs no name
  const listed = readListedOptions<T, S, F>(schema, undefined, uiSchema, registry)?.filter((each) => each.listed);
  const isListed = (value: unknown) =>
    !listed || listed.some(({ option }) => enumOptionsIsSelected<S>(option.value, value, false));
  if (shownOptions?.some(({ value }) => unnamedValues.has(value) && isListed(value))) {
    const makeConstants = constantOptions ? '' : ` and make every \`${keyword}\` option a \`const\` schema`;
    logOnce(
      hidesOwnLabels
        ? `${entry.schemaLabel()} has an \`enum\` beside \`${keyword}\` options, so its options come from the \`enum\` ` +
            `and the \`${keyword}\` titles aren't shown. Label the \`enum\` values with ui:enumNames, or drop the ` +
            `\`enum\`${makeConstants}.`
        : `${entry.schemaLabel()} ${HIDDEN_ONE_OF_WARNING} Its options come from its \`enum\`, so label those values with ` +
            'ui:enumNames.',
    );
  }
}

/** Returns the `uiSchema` a field is rendered with: its resolved `uiSchema` with the widget inferred for its select, if
 * any, written back. An inferred widget is only a default, so a widget the caller named through either spelling is
 * written back unchanged. `ui:widget` is the key that carries it because that is where the inferred default has to
 * land, and spreading leaves an existing key where the caller put it, so the order `getUiOptions()` reduces in — and
 * with it `ui:widget` against `ui:options.widget` — is untouched either way.
 *
 * @param resolvedUiSchema - The field's `uiSchema`, as the field it names, if any, reads it
 * @param inferredWidget - The widget `inferSelectWidget()` inferred, if any
 * @param fields - The registered fields
 * @returns - The `uiSchema` the field is rendered with
 */
function withInferredWidget<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(
  resolvedUiSchema: UiSchema<T, S, F>,
  inferredWidget: string | undefined,
  fields: Registry<T, S, F>['fields'],
): UiSchema<T, S, F> {
  if (!inferredWidget) {
    return resolvedUiSchema;
  }
  const rawUiField = lookUpUiField<T, S, F>(resolvedUiSchema[UI_FIELD_KEY], fields);
  // `BooleanField` is the only field the widget is ever inferred for, and the only one that reads it, so another field
  // named through `ui:field` is handed the caller's `uiSchema` without a widget it never chose — which a field following
  // `BooleanField`'s lead would otherwise render in place of its own default. Whichever field renders in place of a
  // `ui:field` that names nothing keeps its select, as though none were given
  if (isComponentType(rawUiField) && rawUiField !== fields.BooleanField) {
    return resolvedUiSchema;
  }
  const callerWidget = resolvedUiSchema[UI_WIDGET_KEY] ?? resolvedUiSchema[UI_OPTIONS_KEY]?.widget;
  return { ...resolvedUiSchema, [UI_WIDGET_KEY]: callerWidget ?? inferredWidget };
}

/** Wraps `compute` so that, as a `useMemo()` would, it computes again only once an argument differs, by `Object.is()`,
 * from those of its last call, and otherwise hands back that call's result
 *
 * @param compute - The function to wrap
 * @returns - The wrapped function
 */
function memoizeLast<A extends unknown[], R>(compute: (...args: A) => R): (...args: A) => R {
  let last: { args: A; result: R } | undefined;
  return (...args) => {
    const previous = last;
    if (previous && args.every((arg, index) => Object.is(arg, previous.args[index]))) {
      return previous.result;
    }
    const result = compute(...args);
    last = { args, result };
    return result;
  };
}

/** What a field's widget and `deprecatedHandling` resolve to, and what they are resolved from */
interface FieldWidgetPlan<T, S extends StrictRJSFSchema, F extends FormContextType> {
  /** The `SelectSchemaInfo` of the retrieved schema */
  selectSchemaInfo: SelectSchemaInfo<S>;
  /** The field the `uiSchema` or the schema's `$id` names, as `resolveNamedField()` resolved it, unless the schema is a
   * `$ref` cycle, which `CyclicSchemaField` renders before any field is read */
  uiField: NamedFieldResolution<T, S, F> | undefined;
  /** The `uiSchema` the field is rendered with */
  uiSchema: UiSchema<T, S, F>;
  /** The field's own UI options */
  ownUiOptions: UIOptionsType<T, S, F>;
  /** The field's own UI options over the global ones */
  uiOptions: UIOptionsType<T, S, F>;
  /** How the field handles its schema being `deprecated` */
  deprecatedHandling: ReturnType<typeof getDeprecatedHandling>;
  /** Whether the field renders hidden */
  hidden: boolean;
  /** What `resolveUiSchema()` recorded when it merged a `ui:definitions` entry under the field's own, read before the
   * steps after it copy the uiSchema
   */
  definitionRecord: DefinitionRecord | undefined;
  /** Whether the resolver ordered the `uiSchema`'s entries for a select of constants */
  entriesOrdered: boolean;
  /** Whether the field holds an object or an array */
  holdsContainer: boolean;
}

/** Creates the function a field's widget and `deprecatedHandling` are resolved by, from the props its `SchemaField` is
 * handed. `useSchemaFieldPlan()` resolves its field through one, and `createIsSchemaFieldHidden()` through another for
 * a container laying out a field it has not rendered yet, so the two cannot take different steps. As `useMemo()`s would,
 * each step runs again only once its own inputs change, so the `uiSchema` keeps its identity as the form data changes,
 * and a `uiSchema` rebuilt on every render neither retrieves the schema again nor hands a typeless select a new `schema`.
 * The caller tells it whether the schema is a `$ref` cycle, which it neither retrieves nor resolves a named field for
 *
 * @returns - The resolver, `resolve`, which keeps each step's last result, so each field is resolved through one of its
 *            own, and its `resolveUiSchema()` step, `resolveOwnUiSchema`, for a caller that reads the resolved
 *            `uiSchema` ahead of the rest without resolving it a second time
 */
function createFieldWidgetResolver<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>() {
  const resolveOwnUiSchema = memoizeLast(resolveUiSchema<T, S, F>);
  // Kept apart from inferring the select type so that a `uiSchema` rebuilt on every render doesn't retrieve again
  const retrieveSchema = memoizeLast(
    (isRefCycle: boolean, schema: S, formData: T | undefined, schemaUtils: SchemaUtilsType<T, S, F>) =>
      isRefCycle ? schema : schemaUtils.retrieveSchema(schema, formData),
  );
  // Kept apart from the widget below, which alone reads the `uiSchema`, so a `uiSchema` rebuilt on every render doesn't
  // hand a typeless select a new `schema` each time
  const selectSchemaInfoOf = memoizeLast(getSelectSchemaInfo<S>);
  // Below a field named for this same path, nothing names one again. Keyed on the `$id` rather than the schema, which is
  // retrieved afresh as the data changes, so the `uiSchema` it hands back keeps its identity
  const resolveUiField = memoizeLast(
    (
      isRefCycle: boolean,
      namedAbove: boolean,
      ownUiSchema: UiSchema<T, S, F>,
      schemaId: string | undefined,
      fields: Registry<T, S, F>['fields'],
    ): NamedFieldResolution<T, S, F> | undefined => {
      if (isRefCycle) {
        return undefined;
      }
      return namedAbove
        ? { ignored: [], uiSchema: withoutNamedField<T, S, F>(ownUiSchema) }
        : resolveNamedField<T, S, F>(ownUiSchema, schemaId, fields);
    },
  );
  const inferWidget = memoizeLast(inferSelectWidget<T, S, F>);
  // Kept apart from the schema above so that the resolved `uiSchema` keeps its identity as the form data changes
  const writeBackWidget = memoizeLast(withInferredWidget<T, S, F>);
  const dropWidget = memoizeLast(withoutUiWidget<T, S, F>);
  const orderEntries = memoizeLast(withRenderedOptionEntries<T, S, F>);
  const mergeDefinitions = memoizeLast(withOptionDefinitions<T, S, F>);
  const readOwnUiOptions = memoizeLast((uiSchema: UiSchema<T, S, F>) => getUiOptions<T, S, F>(uiSchema));
  // What `getUiOptions(uiSchema, globalUiOptions)` returns, without reading the `uiSchema`'s keys a second time
  const overGlobalUiOptions = memoizeLast(
    (
      globalUiOptions: GlobalUISchemaOptions | undefined,
      ownUiOptions: UIOptionsType<T, S, F>,
    ): UIOptionsType<T, S, F> => ({
      ...globalUiOptions,
      ...ownUiOptions,
    }),
  );
  const resolve = (
    schema: S,
    rawUiSchema: UiSchema<T, S, F> | undefined,
    formData: T | undefined,
    registry: Registry<T, S, F>,
    isRefCycle: boolean,
    namedAbove: boolean,
    entriesOrderedAbove: boolean,
  ): FieldWidgetPlan<T, S, F> => {
    const { schemaUtils, globalUiOptions, fields } = registry;
    const ownUiSchema = resolveOwnUiSchema(schema, rawUiSchema, registry, entriesOrderedAbove);
    const retrieved = retrieveSchema(isRefCycle, schema, formData, schemaUtils);
    const selectSchemaInfo = selectSchemaInfoOf(retrieved);
    const uiField = resolveUiField(isRefCycle, namedAbove, ownUiSchema, selectSchemaInfo.schema.$id, fields);
    // A select of constants reads each option's entry by its position, where an option field orders them itself, and a
    // field named above for this path whose `SchemaField` ordered them was handed them ordered already. Told by that
    // `SchemaField` rather than by the entries' mark, which a field copying its `uiSchema` doesn't keep.
    const namedField = uiField?.namedField;
    const ordersEntries =
      entriesOrderedAbove ||
      namedField === fields.OneOfField ||
      namedField === fields.AnyOfField ||
      namedField === fields.LayoutMultiSchemaField;
    const entriesOrdered = selectSchemaInfo.constantOptions !== undefined && !ordersEntries;
    const resolvedUiSchema = entriesOrdered
      ? mergeDefinitions(
          orderEntries(uiField?.uiSchema ?? ownUiSchema, retrieved, registry.rootSchema),
          retrieved,
          registry,
        )
      : (uiField?.uiSchema ?? ownUiSchema);
    const widgetUiSchema = writeBackWidget(resolvedUiSchema, inferWidget(selectSchemaInfo, resolvedUiSchema), fields);
    const typeOfField = (value?: unknown) =>
      getFieldTypeForUiSchema<T, S, F>(
        withoutBranchConstants<T, S, F>(selectSchemaInfo.schema, schemaUtils, value),
        widgetUiSchema,
        registry.widgets,
        value,
      );
    // The value is a container kept in its own field, for which another type's widget means nothing, and `ArrayField`
    // would render it in place of the items. A field written for the schema reads its `uiSchema` as given
    const widgetIsAnotherTypes =
      !isWrittenField<T, S, F>(uiField?.namedField, fields) &&
      Array.isArray(selectSchemaInfo.schema.type) &&
      typeOfField(formData) !== typeOfField();
    const uiSchema = widgetIsAnotherTypes ? dropWidget(widgetUiSchema) : widgetUiSchema;
    const ownUiOptions = readOwnUiOptions(uiSchema);
    const uiOptions = overGlobalUiOptions(globalUiOptions, ownUiOptions);
    const deprecatedHandling = getDeprecatedHandling<T, S, F>(selectSchemaInfo.schema, uiOptions);
    const hidden = ownUiOptions.widget === 'hidden' || deprecatedHandling === 'hide';
    const definitionRecord = definitionRecordOf(ownUiSchema);
    return {
      selectSchemaInfo,
      uiField,
      uiSchema,
      ownUiOptions,
      uiOptions,
      deprecatedHandling,
      hidden,
      definitionRecord,
      entriesOrdered,
      holdsContainer: typeof formData === 'object' && formData !== null,
    };
  };
  return { resolve, resolveOwnUiSchema };
}

/** Creates the function a container tells by whether the `SchemaField` it hands `schema`, `uiSchema` and `formData`
 * renders hidden, for a field it lays out before rendering it, as `ObjectField` does for its `ObjectFieldTemplate`. The
 * field is resolved through `createFieldWidgetResolver()`, as `useSchemaFieldPlan()` resolves it, for a field nothing
 * above it names. A `$ref` cycle is resolved as the field it expands to, one level further: `CyclicSchemaField` renders
 * that field once the cycle is expanded, and nothing in place of its Expand button while that field renders hidden, so
 * the answer is the same either way. It models core's `SchemaField` and `CyclicSchemaField`, not a replacement
 * registered in `registry.fields`, which has to keep its `FieldTemplate`'s `hidden` in step itself
 *
 * @returns - The function, which keeps each step's last result, so a caller keeps one per field it checks
 */
export function createIsSchemaFieldHidden<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>() {
  const expandCycle = memoizeLast(expandRefCycle<S>);
  // The resolver only ever writes back the widget the `uiSchema` names through either spelling and never changes the
  // handling, so a field whose `uiSchema` and the global options name neither a hidden widget nor a `'hide'` is visible
  // without expanding or retrieving. Any other field is retrieved here as well as by its own `SchemaField`, deprecated
  // or not, so under a global `'hide'` this skips only a field whose `uiSchema` (its `ui:definitions` entry included)
  // sets another `deprecatedHandling`
  const mayHide = memoizeLast(
    (ownUiSchema: UiSchema<T, S, F>, globalUiOptions: GlobalUISchemaOptions | undefined) =>
      ownUiSchema[UI_WIDGET_KEY] === 'hidden' ||
      ownUiSchema[UI_OPTIONS_KEY]?.widget === 'hidden' ||
      getUiOptions<T, S, F>(ownUiSchema, globalUiOptions).deprecatedHandling === 'hide',
  );
  const { resolve: resolveFieldWidget, resolveOwnUiSchema } = createFieldWidgetResolver<T, S, F>();
  // An expansion keeps the `$ref` that picks the field's `ui:definitions` entry, so a cycle is shortcut before it is
  // expanded. Kept apart from the resolver's step, which resolves the expansion, so the two don't evict each other
  const resolveCycleUiSchema = memoizeLast(resolveUiSchema<T, S, F>);
  /** Tells whether the field renders hidden
   *
   * @param schema - The field's schema, as handed to its `SchemaField`
   * @param uiSchema - The field's uiSchema, as handed to its `SchemaField`
   * @param formData - The field's data
   * @param _fieldPath - The field's path, which whether it renders hidden doesn't depend on
   * @param registry - The registry
   * @returns - True when the field renders hidden
   */
  return (
    schema: S,
    uiSchema: UiSchema<T, S, F> | undefined,
    formData: T | undefined,
    _fieldPath: FieldPath,
    registry: Registry<T, S, F>,
  ): boolean => {
    const isRefCycle = hasSchemaMarker(schema, RJSF_REF_CYCLE_KEY);
    const ownUiSchema = isRefCycle
      ? resolveCycleUiSchema(schema, uiSchema, registry)
      : resolveOwnUiSchema(schema, uiSchema, registry, false);
    if (!mayHide(ownUiSchema, registry.globalUiOptions)) {
      return false;
    }
    const fieldSchema = isRefCycle ? expandCycle(schema, registry.schemaUtils.getRootSchema()) : schema;
    // An expansion carries no cycle flag, and nothing above the field names one for it
    return resolveFieldWidget(fieldSchema, uiSchema, formData, registry, false, false, false).hidden;
  };
}

/** Creates the function a container works out by what the `SchemaField` it hands `schema`, `uiSchema` and `formData`
 * renders its field as, for a field it lays out before rendering it. The field is resolved and planned as
 * `useSchemaFieldPlan()` does, for a field nothing above it names, and a `$ref` cycle as the field it expands to, as in
 * `createIsSchemaFieldHidden()`. A field that leaves its control to its `anyOf`/`oneOf` option renders the widget of the
 * option shown, and takes that option's field and type where it names none of its own. It models core's `SchemaField`,
 * not a replacement registered in `registry.fields`
 *
 * @returns - The function, which keeps each step's last result, so a caller keeps one per field it lays out
 */
export function createSchemaFieldRenderedAs<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>() {
  const expandCycle = memoizeLast(expandRefCycle<S>);
  const { resolve } = createFieldWidgetResolver<T, S, F>();
  // Keyed on the resolver's parts rather than its result, a new object with every change of the data
  const renderedAs = memoizeLast(
    (
      selectSchemaInfo: FieldWidgetPlan<T, S, F>['selectSchemaInfo'],
      uiField: FieldWidgetPlan<T, S, F>['uiField'],
      uiSchema: FieldWidgetPlan<T, S, F>['uiSchema'],
      ownUiOptions: FieldWidgetPlan<T, S, F>['ownUiOptions'],
      holdsContainer: boolean,
      registry: Registry<T, S, F>,
    ): { rendering: ObjectFieldPropertyRendering; rendersOption: boolean } => {
      const plan = planFieldComponent<T, S, F>({ selectSchemaInfo, uiField, ownUiOptions, holdsContainer }, registry);
      const widget = plan && getFieldWidget<T, S, F>(plan.FieldComponent, selectSchemaInfo.schema, uiSchema, registry);
      return {
        rendering: renderingOf<T, S, F>(plan, uiField, widget, ownUiOptions),
        rendersOption: plan?.isWithheld === true,
      };
    },
  );
  // A withheld field leaves its control to the option shown, so it is planned only for a field rendering one
  let planShownOption: ReturnType<typeof createShownOptionPlanner<T, S, F>> | undefined;
  // Keeps the options' identity while the data is unchanged, which the planner keys the option shown on
  const retrieveOptions = memoizeLast(retrievedOptionsOf<T, S, F>);
  // Matching the data against the options validates it, so it is not repeated while the options and data are unchanged
  const pickOption = memoizeLast(pickShownOption<T, S, F>);
  // The field's own name and type win, but an untyped `anyOf`/`oneOf` has only its option's to be keyed by
  const withOption = memoizeLast(
    (rendering: ObjectFieldPropertyRendering, option: ObjectFieldPropertyRendering): ObjectFieldPropertyRendering => ({
      field: rendering.field ?? option.field,
      widget: option.widget ?? rendering.widget,
      type: rendering.type ?? option.type,
    }),
  );
  /** Works out what the field renders as
   *
   * @param schema - The field's schema, as handed to its `SchemaField`
   * @param uiSchema - The field's uiSchema, as handed to its `SchemaField`
   * @param formData - The field's data
   * @param _fieldPath - The field's path, which what it renders as doesn't depend on
   * @param registry - The registry
   * @returns - The field named for it, the widget it renders and the type of the field rendered
   */
  return (
    schema: S,
    uiSchema: UiSchema<T, S, F> | undefined,
    formData: T | undefined,
    _fieldPath: FieldPath,
    registry: Registry<T, S, F>,
  ): ObjectFieldPropertyRendering => {
    const fieldSchema = hasSchemaMarker(schema, RJSF_REF_CYCLE_KEY)
      ? expandCycle(schema, registry.schemaUtils.getRootSchema())
      : schema;
    // An expansion carries no cycle flag, and nothing above the field names one for it
    const resolved = resolve(fieldSchema, uiSchema, formData, registry, false, false, false);
    const { selectSchemaInfo } = resolved;
    const { rendering, rendersOption } = renderedAs(
      selectSchemaInfo,
      resolved.uiField,
      resolved.uiSchema,
      resolved.ownUiOptions,
      resolved.holdsContainer,
      registry,
    );
    const { schema: shownSchema, xxxOfKey } = selectSchemaInfo;
    const options = rendersOption && retrieveOptions(registry.schemaUtils, shownSchema, formData);
    if (!options || xxxOfKey === undefined) {
      return rendering;
    }
    // shortcut: picks the option the data matches, not one the user selected that the data fits no better, since the
    // selection is the form's state, which a container laying the field out can't read; read it if a theme keys by it
    const index = pickOption(
      registry.schemaUtils,
      undefined,
      options,
      formData,
      getDiscriminatorFieldFromSchema<S>(shownSchema),
    );
    // shortcut: plans the outer option only, so an option that is itself an untyped anyOf/oneOf reports none of its own
    // option; recurse while the option is withheld if nested unions need keying
    planShownOption ??= createShownOptionPlanner<T, S, F>();
    const option = planShownOption(shownSchema, resolved.uiSchema, options[index], index, formData, registry, false);
    return option ? withOption(rendering, option.rendering) : rendering;
  };
}

const RenderNothing = () => null;

/** Whether the `anyOf`/`oneOf` of a schema listing several types leaves the choice of type to its options, so the
 * fallback UI renders no type selector around them. An option naming none takes the schema's whole list instead, which
 * gets it a selector of its own within the option, where choosing a type does change the field. An option that only
 * implies its type, by declaring `properties` say, names none, since it renders for whichever type it is handed. On an
 * object-first schema the `ObjectField` beside the options keeps its `properties` on screen for another type unless a
 * selector around them takes them off, so every option has to name its type there. A field naming the fallback field
 * keeps that selector regardless, since yielding to the options would leave no `ObjectField` beside them at all.
 *
 * @param schema - The retrieved schema of the field
 * @param schemaUtils - The form's `SchemaUtilsType`, which resolves an option given by a `$ref`
 * @param isNamedFallback - Whether a `ui:field` or a `$id` names the fallback field for the schema
 * @returns - True when the options leave no type selector to render around them
 */
function optionsTakeOverTypeSelector<T, S extends StrictRJSFSchema, F extends FormContextType>(
  schema: S,
  schemaUtils: Registry<T, S, F>['schemaUtils'],
  isNamedFallback: boolean,
): boolean {
  const options = getUnionTypes<S>(schema) && retrievedOptionsOf<T, S, F>(schemaUtils, schema, undefined);
  if (!options) {
    return false;
  }
  const namesType = (option: S) => option.type !== undefined;
  return rendersOwnFieldBesideOption<S>(schema)
    ? !isNamedFallback && options.every(namesType)
    : options.some(namesType);
}

/** Computes and returns which `Field` implementation to return in order to render the field represented by the
 * `schema`. The `uiOptions` are used to alter what potential `Field` implementation is actually returned. If no
 * appropriate `Field` implementation can be found then a wrapper around `UnsupportedFieldTemplate` is used.
 *
 * @param schema - The schema from which to obtain the type
 * @param uiOptions - The field's own UI Options that may affect the component decision
 * @param namedField - The field `resolveNamedField()` resolved, if one is named
 * @param namedFieldKey - The registry key that field was named by, if it was named by one
 * @param registry - The registry from which fields and templates are obtained
 * @param xxxOfKey - The keyword the `schema`'s options are read from, if it has any
 * @param isSelectSchema - Whether the `schema` is an `enum` or a `oneOf`/`anyOf` that represents a select
 * @param hasConstantOptions - Whether that select offers at least one option, see `isConstantSelect()`
 * @returns - The `Field` component that renders the actual field data, whether that component renders the `schema`'s
 *            `anyOf`/`oneOf` options itself, and whether the `schema` has options for `SchemaFieldRender` to render an
 *            option selector of. Both flags are decided here so that this function and `SchemaFieldRender` read the
 *            same answers, and `SchemaFieldRender` reads them together: when the fallback UI has the schema it renders
 *            those options itself, within the value field for the type it has pinned, so the selector it would render
 *            is left unrendered even though the schema calls for one. Also whether that component is a named field
 *            written for the schema, which `FallbackField` is not, the component that renders the field, even when it
 *            is withheld for the options, and the registry key that named it, which the field is planned by
 */
function getFieldComponent<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(
  schema: S,
  uiOptions: UIOptionsType<T, S, F>,
  namedField: Field<T, S, F> | undefined,
  namedFieldKey: string | undefined,
  registry: Registry<T, S, F>,
  xxxOfKey: typeof ANY_OF_KEY | typeof ONE_OF_KEY | undefined,
  isSelectSchema: boolean,
  hasConstantOptions: boolean,
  holdsContainer: boolean,
): {
  FieldComponent: Field<T, S, F>;
  fieldType: string | undefined;
  rendersNamedField: boolean;
  rendersOptionsItself: boolean;
  rendersOptionSelector: boolean;
  optionsGiveWayToField: boolean;
  yieldsToOptions: boolean;
  isWithheld: boolean;
  fieldKey: string | undefined;
  handsDownOwnParts: boolean;
} {
  const { widget } = uiOptions;
  const { fields, globalFormOptions } = registry;
  const isUnion = getUnionTypes<S>(schema) !== undefined;
  const offersOptions = xxxOfKey !== undefined && !isConstantOptionList<S>(schema[xxxOfKey], schema);
  // A list only the branch the data takes holds comes and goes as the field is typed into, so the field is picked, and an
  // option selector rendered, as without it: another field or no selector would take the focus from the input
  const withoutList = isSelectSchema
    ? { ...schema, enum: undefined, ...(xxxOfKey && !offersOptions && { [xxxOfKey]: undefined }) }
    : schema;
  const keepsFields =
    hasConstantOptions &&
    keepsOwnFields<T, S, F>(schema, registry.schemaUtils, holdsContainer ? HELD_CONTAINER : undefined);
  const unlisted = isUnion || offersOptions || keepsFields ? withoutList : schema;
  // One a `ui:widget` has typed into keeps its type's field, as `StringField` would store the `2` typed into a number's
  // `text` as a string
  const isTypedInto =
    typeof widget === 'string' && !namesSelectOrRadio(widget) && getWidgetType<S>(unlisted, widget) !== undefined;
  const isListedForData =
    keepsFields ||
    (unlisted !== schema &&
      !(isTypedInto
        ? registry.schemaUtils.isSelect(schema)
        : resolveDefaultWidget<T, S, F>(schema, undefined, registry.schemaUtils).enumOptions));
  const fieldSchema = isListedForData ? unlisted : schema;
  /** Whether the field lists its values whichever it holds, rather than only while its data takes a branch listing some */
  const isSelectField = isSelectSchema && !isListedForData;

  // A select's options pin its value, so a select whose declared type list names several non-null types is rendered
  // by StringField, which keeps each option's value as it is, and one naming a single non-null type by that type's
  // field. The first listed type's field would leave `null` blank, or cast every other option's value to its own type
  // the way NumberField turns `true` into `1`. Any other type list renders the field of another type it names when only
  // that type has the widget it renders with: a `textarea` on a `['null', 'number', 'string']` is rendered by
  // `StringField`, which keeps the `'007'` typed into it as it is rather than casting it to `7` the way `NumberField`
  // would. `getFieldTypeForWidget()` answers both, so `getDisplayLabel()` and the defaults agree with the field
  const widgetFieldType = getFieldTypeForWidget<S>(fieldSchema, widget, registry.widgets);
  const type = widgetFieldType ?? '';

  // Looked up as an own property, for the reason `lookUpUiField()` looks the `ui:field` up that way: a `type` such
  // as `constructor` or `toString` would otherwise resolve to something off `Object.prototype` rather than to no field
  let componentName = Object.hasOwn(COMPONENT_TYPES, type) ? COMPONENT_TYPES[type] : '';
  // ObjectField and ArrayField edit a value's contents rather than choosing between values, so a select over object or
  // array constants, spelled as an `enum` or a `oneOf`/`anyOf`, is rendered by the field that renders every other
  // select, while `schema.type` stays as declared. An empty list offers nothing to choose, so the object or array is
  // still edited through its own field
  // Where only the branches of an `if` list the options, the schema of a field with no data holds none of them, so a
  // type list is read as a select's here too, and an option selector is left out as it is once a value is picked. One
  // beside a field with no `type` is kept where its options name types, as no field renders it without them
  const branchesList =
    !isSelectSchema &&
    !isTypedInto &&
    (isUnion || (offersOptions && componentName !== '')) &&
    resolveDefaultWidget<T, S, F>(schema, undefined, registry.schemaUtils).enumOptions !== undefined;
  const isContainerSelect = (type === 'object' || type === 'array') && hasConstantOptions && !keepsFields;
  if (isContainerSelect || (branchesList && isUnion)) {
    componentName = 'StringField';
  }
  // A select or radios named for such a list offer the values a branch lists, which `NumberField` would cast: `'007'` to
  // `7`. An alias the form registers a widget of its own under keeps its type's field, see `getFieldTypeForWidget()`
  const picksListedValue =
    widget === 'SelectWidget' ||
    widget === 'RadioWidget' ||
    ((widget === 'select' || widget === 'radio') && !Object.hasOwn(registry.widgets, widget));
  if (componentName === 'NumberField' && picksListedValue && isUnion) {
    componentName = 'StringField';
  }
  // A schema that allows more than one type, or whose type was guessed from the form data of an `additionalProperties`
  // entry the schema puts no constraint on, has no one field that can render every type it accepts. `FallbackField`
  // renders a selector for choosing which of them to enter, so it takes over whenever that opt-in UI is enabled.
  // An `anyOf`/`oneOf` is kept, and the fallback UI wraps it: the value schema it builds pins the type but carries the
  // options along, so the option selector renders within the type selector rather than instead of it, and every member
  // of the union stays reachable from inside an option. Options naming types of their own are left out of that, see
  // `optionsTakeOverTypeSelector()`, and render through the field for the schema's type as with the opt-in off.
  // A select is left alone, since its options are constants that pin the value; an `enum` or `const` is left alone for
  // the same reason, as switching type would cast a value the user picked into one the schema rejects and leave a
  // select still offering values of the old type.
  // A `ui:widget` given as a component is left alone too, for the same reason a `ui:field` is: the caller wrote a
  // control for this very schema, unions included, so wrapping it in a type selector that pins the type and casts the
  // value on every switch would take away what it was written to do. A widget named by string is a theme's control for
  // one type, which is the choice the selector is there to make, so `getValueUiSchema()` carries it down instead.
  // A schema with a guessed type still gets the selector whatever the widget is: it lists no types for such a control
  // to handle, so the widget renders within it for the chosen one
  const hasGuessedType = hasSchemaMarker(schema, GUESSED_TYPE_FLAG);
  const isNamedWidget = !widget || typeof widget === 'string';
  // A select or radios named for a list offer the values of one branch too, which the value field for a pinned type,
  // whose schema holds no `if`, can't read. A schema no data decides has no branch to list any
  const offersListed = () =>
    isUnion &&
    namesSelectOrRadio(widget) &&
    (componentName === 'StringField' || componentName === 'BooleanField') &&
    isDecidedByData<S>(schema) &&
    readListedOptions<T, S, F>(
      schema,
      undefined,
      undefined,
      registry,
      undefined,
      // As `BooleanField` reads them, which a branch that can't be resolved doesn't keep from rendering
      componentName === 'BooleanField'
        ? (each, eachUiSchema) => readBooleanOptions<T, S, F>(each, eachUiSchema, registry)
        : undefined,
    ) !== undefined;
  const mayDivert =
    globalFormOptions.useFallbackUiForUnsupportedType && !isSelectField && !branchesList && !offersListed();
  const optionsTakeOverSelector =
    mayDivert &&
    optionsTakeOverTypeSelector<T, S, F>(schema, registry.schemaUtils, namedField === fields.FallbackField);
  // A `const` only the branch the data takes gives comes and goes as a list does, so only one the field holds with no
  // data pins its value
  const pinsValue = () => isConstant<S>(fieldSchema) && isConstant<S>(registry.schemaUtils.retrieveSchema(schema));
  const isDivertedToFallbackUi =
    mayDivert &&
    (isNamedWidget || hasGuessedType) &&
    !fieldSchema.enum &&
    !pinsValue() &&
    ((isUnion && !optionsTakeOverSelector) || hasGuessedType);
  if (isDivertedToFallbackUi) {
    componentName = 'FallbackField';
  }

  /** The one component every answer below is derived from, so that none of them can describe another: the named
   * field, or the field the type settled on a name for, or the fallback UI for a name no field is registered under — an
   * unrecognized `type`, or no type at all
   */
  const isRegisteredName = Object.hasOwn(fields, componentName);
  const FieldComponent = namedField ?? (isRegisteredName ? fields[componentName] : fields.FallbackField);
  let fieldKey = namedFieldKey;
  if (!namedField) {
    fieldKey = isRegisteredName ? componentName : 'FallbackField';
  }
  /** Whether the component is this very field, whatever named it — the type having no field of its own, the opt-in
   * diverting a union, or a `ui:field` or `$id`. What it renders depends on the opt-in; that it is not a field written
   * for the schema does not
   */
  const isFallbackField = FieldComponent === fields.FallbackField;
  /** `FallbackField` is the fallback UI only with the opt-in on; without it the component renders the unsupported field
   * template, which takes no `anyOf`/`oneOf` over
   */
  const rendersFallbackUi = isFallbackField && Boolean(globalFormOptions.useFallbackUiForUnsupportedType);
  /** A named field is the field `ui:fieldReplacesAnyOrOneOf` asks the options to give way to. When none resolves
   * there is nothing to give way to and the options are rendered, which is what lets the form be completed: without
   * them an object union loses the `properties` of every option.
   * One naming this field is not a field the options can give way to either: with the opt-in on what it would add is a
   * type selector, which is the choice the options already offer, and without it an unsupported-field box in their
   * place
   */
  const optionsGiveWayToField =
    namedField !== undefined && !isFallbackField && uiOptions.fieldReplacesAnyOrOneOf === true;
  /** An `anyOf`/`oneOf` that represents a select is rendered by the field for the schema's type as one control, rather
   * than by an option selector
   */
  const rendersOptionSelector =
    xxxOfKey !== undefined &&
    (isSelectSchema ? offersOptions && isListedForData : !branchesList) &&
    !optionsGiveWayToField;
  /** The types the schema says its value has, read only where the answer can matter — the two flags are what the one
   * reader below already requires, so they keep `getSchemaOwnTypes()` off the path of every ordinary union in every
   * form without the opt-in
   */
  const ownTypes = rendersFallbackUi && rendersOptionSelector ? getSchemaOwnTypes<S>(schema) : undefined;
  /** Whether the option selector is the only choice of type there is, because the schema names no type of its own for a
   * type selector to offer one of, or its options take that selector over. An option naming its own type overrides
   * whatever a type selector pinned, so such a selector would leave the screen as it was while `castToNewType()`
   * rewrote the value on every switch. What the schema names is read from the schema rather than from how the fallback
   * UI was reached, so that a named field gets the same answer as the schema's own type having no field of its own
   */
  const optionsSupplyTheTypes =
    rendersFallbackUi && rendersOptionSelector && (ownTypes === undefined || optionsTakeOverSelector);
  /** Whether the value field the fallback UI would render the options within holds nothing for them to describe. A
   * `null` is the whole of the value it describes, so `getValueSchema()` drops the options once that is the type in
   * effect; with `null` the only type the schema allows there is no selector to choose another, so the options are
   * dropped for good and the field that was to render them renders nothing at all
   */
  const optionsHaveNoValueToRenderWithin = ownTypes?.length === 1 && ownTypes[0] === 'null';
  /** Whether the fallback UI renders this schema's options itself, within the value field for the type it has pinned */
  const rendersOptionsItself = rendersFallbackUi && !optionsSupplyTheTypes && !optionsHaveNoValueToRenderWithin;

  // If the schema uses 'anyOf' or 'oneOf' and is not a pure select (all-constant options),
  // let the MultiSchemaField component handle the form display entirely.
  // ObjectField is excluded: it renders shared properties (defined at the parent schema
  // level) alongside the XxxOfField option selector.
  // All other field types — including primitives and arrays — have no shared renderable
  // properties, so the outer FieldComponent would only produce a spurious duplicate input.
  // A schema whose options the fallback UI renders is excluded alongside ObjectField, since returning nothing here
  // would drop its type selector and the options with it.
  // A named field is excluded too: a field written for this schema renders beside the options. This field is not,
  // whether it was named or reached by the schema's own type having no field, since what it would add is the type
  // selector the options replace.
  const yieldsToOptions =
    rendersOptionSelector && !rendersOptionsItself && (namedField === undefined || isFallbackField);
  /** A named field written for the schema, which never yields to the options */
  const rendersNamedField = namedField !== undefined && !isFallbackField;

  const isWithheld = yieldsToOptions && FieldComponent !== fields.ObjectField;
  /** A field the form's author supplies, through a `ui:field` or a `$id`, may render `SchemaField` under its own id
   * without drawing the parts it was planned to draw itself, as a wrapper adding markup around the field does, so it
   * hands those parts down to the field below rather than keeping them. The fallback UI and the option fields relay
   * the plan to a field below that way and draw those parts themselves, and `ObjectField` and `ArrayField`, which a
   * `ui:field` can name too, draw their heading and description themselves, which the option beside them compares its
   * own with
   */
  const handsDownOwnParts =
    rendersNamedField &&
    FieldComponent !== fields.AnyOfField &&
    FieldComponent !== fields.OneOfField &&
    FieldComponent !== fields.ObjectField &&
    FieldComponent !== fields.ArrayField;
  return {
    FieldComponent: isWithheld ? RenderNothing : FieldComponent,
    // A named field renders in place of the one the widget would pick
    fieldType: rendersNamedField ? getSchemaType<S>(schema) : widgetFieldType,
    rendersNamedField,
    // `yieldsToOptions` requires `!rendersOptionsItself`, so the flags read the same whether or not the field is withheld
    rendersOptionsItself,
    rendersOptionSelector,
    optionsGiveWayToField,
    yieldsToOptions,
    isWithheld,
    fieldKey,
    handsDownOwnParts,
  };
}

/** Plans the component that renders a field `createFieldWidgetResolver()` resolved, `SchemaField` named for its own data
 * counting as no field named, since it renders that data with none. Undefined for a `$ref` cycle, which names no field
 *
 * @param resolved - The field as `createFieldWidgetResolver()` resolved it
 * @param registry - The registry from which fields are obtained
 * @returns - What `getFieldComponent()` plans for the field, or undefined for a `$ref` cycle
 */
function planFieldComponent<T, S extends StrictRJSFSchema, F extends FormContextType>(
  {
    selectSchemaInfo,
    uiField,
    ownUiOptions,
    holdsContainer,
  }: Pick<FieldWidgetPlan<T, S, F>, 'selectSchemaInfo' | 'uiField' | 'ownUiOptions' | 'holdsContainer'>,
  registry: Registry<T, S, F>,
) {
  if (!uiField) {
    return undefined;
  }
  const { schema, xxxOfKey, isSelectSchema, hasConstantOptions } = selectSchemaInfo;
  const namedField = uiField.namedField === registry.fields.SchemaField ? undefined : uiField.namedField;
  return getFieldComponent<T, S, F>(
    schema,
    ownUiOptions,
    namedField,
    uiField.namedFieldKey,
    registry,
    xxxOfKey,
    isSelectSchema,
    hasConstantOptions,
    holdsContainer,
  );
}

/** What a field planned as `plan` renders as, for `createSchemaFieldRenderedAs()`
 *
 * @param plan - The field's plan, undefined for a `$ref` cycle
 * @param uiField - The field `createFieldWidgetResolver()` resolved it to
 * @param widget - The widget `getFieldWidget()` found for the planned field
 * @param ownUiOptions - The field's own `ui:options`
 * @returns - The field named for it, the widget it renders and the type of the field rendered
 */
function renderingOf<T, S extends StrictRJSFSchema, F extends FormContextType>(
  plan: ReturnType<typeof planFieldComponent<T, S, F>>,
  uiField: FieldWidgetPlan<T, S, F>['uiField'],
  widget: Widget<T, S, F> | string | undefined,
  ownUiOptions: FieldWidgetPlan<T, S, F>['ownUiOptions'],
): ObjectFieldPropertyRendering {
  // A field written for the schema is handed its `uiSchema` as given, so its own widget is the one it renders by
  const rendered = plan && (widget ?? (plan.rendersNamedField ? ownUiOptions.widget : undefined));
  return {
    field: uiField?.namedFieldKey,
    widget: typeof rendered === 'string' ? rendered : undefined,
    type: plan?.fieldType,
  };
}

/** Creates the function a field rendering its `anyOf`/`oneOf` options plans the option shown by, from the schema and
 * `uiSchema` `AnyOfField` hands the option's `SchemaField`, so the field's label is drawn for the control the option
 * renders (#5709). As `useMemo()`s would, each step runs again only once its own inputs change: the option keeps its
 * identity as the data changes, and so do the resolver's parts while the option retrieves the same, so a run of edits
 * plans the option's field and widget once
 *
 * @returns - The planner, which keeps each step's last result, so each field plans its option through one of its own.
 *            It returns the option's field, null where no option renders, or undefined for a `$ref` cycle. Its last
 *            parameter says whether the parent found that the field's own value is what leaves it allowing none, which
 *            keeps the option's control as it keeps the field's
 */
function createShownOptionPlanner<T, S extends StrictRJSFSchema, F extends FormContextType>() {
  const { resolve } = createFieldWidgetResolver<T, S, F>();
  const optionInput = memoizeLast(
    (schema: S, uiSchema: UiSchema<T, S, F>, option: S, index: number, registry: Registry<T, S, F>) => {
      const renderedOption = getRenderedOptionSchema<S>(schema, option);
      return {
        schema: renderedOption,
        uiSchema: getOptionFieldUiSchema<T, S, F>(
          schema,
          option,
          uiSchema,
          selectOptionUiSchema<T, S, F>(
            renderedOptionsUiSchema<T, S, F>(uiSchema, schema, registry.rootSchema),
            uiSchema,
            index,
          ),
          renderedOption,
          registry,
        ),
      };
    },
  );
  // Keyed on the resolver's parts rather than its result, a new object with every change of the data
  const planField = memoizeLast(
    (
      selectSchemaInfo: FieldWidgetPlan<T, S, F>['selectSchemaInfo'],
      uiField: FieldWidgetPlan<T, S, F>['uiField'],
      uiSchema: FieldWidgetPlan<T, S, F>['uiSchema'],
      ownUiOptions: FieldWidgetPlan<T, S, F>['ownUiOptions'],
      hidden: boolean,
      holdsContainer: boolean,
      registry: Registry<T, S, F>,
    ): ShownOptionField<T, S, F> | undefined => {
      const plan = planFieldComponent<T, S, F>({ selectSchemaInfo, uiField, ownUiOptions, holdsContainer }, registry);
      if (!plan) {
        return undefined;
      }
      const widget = getFieldWidget<T, S, F>(plan.FieldComponent, selectSchemaInfo.schema, uiSchema, registry);
      return {
        field: plan.FieldComponent,
        fieldKey: plan.fieldKey,
        rendering: renderingOf<T, S, F>(plan, uiField, widget, ownUiOptions),
        schema: selectSchemaInfo.schema,
        uiSchema,
        widget,
        hidden,
        rendersOptionSelector: plan.rendersOptionSelector && !plan.rendersOptionsItself,
      };
    },
  );
  return (
    schema: S,
    uiSchema: UiSchema<T, S, F>,
    option: S | undefined,
    index: number,
    formData: T | undefined,
    registry: Registry<T, S, F>,
    namedAbove: boolean,
    keptAbove = false,
    isItem?: () => boolean,
  ): ShownOptionField<T, S, F> | null | undefined => {
    if (!option) {
      return null;
    }
    const input = optionInput(schema, uiSchema, option, index, registry);
    const isRefCycle = hasSchemaMarker(input.schema, RJSF_REF_CYCLE_KEY);
    const resolved = resolve(input.schema, input.uiSchema, formData, registry, isRefCycle, namedAbove, false);
    const { selectSchemaInfo, uiField, uiSchema: optionUiSchema, ownUiOptions, hidden, holdsContainer } = resolved;
    // `AnyOfField` renders no `null` option, whatever field it names, and `SchemaField` nothing where
    // `rendersNoField()` holds
    if (input.schema.type === 'null') {
      return null;
    }
    const planned = planField(
      selectSchemaInfo,
      uiField,
      optionUiSchema,
      ownUiOptions,
      hidden,
      holdsContainer,
      registry,
    );
    // An option shown for a field that allows no value is merged with it, and the field renders only where its own
    // value is the cause, which is then the option's too
    const ownValueKept = keptAbove || allowsNoValue<S>(schema);
    return planned &&
      rendersNoField<T, S, F>(
        planned.schema,
        planned.field,
        registry,
        () => input.schema,
        formData,
        ownValueKept,
        isItem,
      )
      ? null
      : planned;
  };
}

/** Whether `SchemaField` renders nothing for the retrieved `schema` it would render with `field`: one declaring no
 * keyword, which allows any value, whatever the field; and one that allows no value, whatever spells it, unless the
 * field's own value is what leaves it allowing none. A field with a type of its own then renders its control, its error
 * beside it, for the user to correct the value, as `keepsOwnRejectedValue()` reads it, and is hidden otherwise, as
 * `omitExtraData()` drops its value. A field with no type of its own has no control to correct a value with, so only
 * its `ui:field`, the fallback UI or a form's own `FallbackField` renders, where its value is the cause: the built-in
 * `FallbackField` without the fallback UI only shows the unsupported-field message, which never fits such a field. An
 * array item always renders as its schema has it, as `omitExtraData()` keeps its value whatever it holds: its row
 * stays, and the user removes the row rather than the field hiding in it
 *
 * @param schema - The retrieved schema of the field
 * @param field - The field component planned for it
 * @param registry - The registry, whose `schemaUtils` and `globalFormOptions` are read
 * @param written - Returns the schema the field is handed, read only where `schema` allows none
 * @param formData - The field's own value
 * @param [keptAbove] - Whether the parent found that the field's own value is what leaves it allowing none
 * @param [isItem] - Returns whether the field is an array item, read only where `schema` allows none
 * @returns - True when the field renders nothing
 */
function rendersNoField<T, S extends StrictRJSFSchema, F extends FormContextType>(
  schema: S,
  field: Field<T, S, F>,
  registry: Registry<T, S, F>,
  written: () => S,
  formData: T | undefined,
  keptAbove = false,
  isItem?: () => boolean,
): boolean {
  if (Object.keys(schema).length === 0) {
    return true;
  }
  if (!allowsNoValue<S>(schema) || isItem?.() === true) {
    return false;
  }
  if (!allowsNoValueUntyped<S>(schema)) {
    return !keptAbove && !keepsOwnRejectedValue<T, S, F>(registry.schemaUtils, written(), formData);
  }
  if (field === FallbackField && !registry.globalFormOptions.useFallbackUiForUnsupportedType) {
    return true;
  }
  return !keptAbove && !allowsValueWithoutOwn<T, S, F>(registry.schemaUtils, written());
}

/** Whether a field planned as `plan` draws its Optional Data Controls beside the `anyOf`/`oneOf` options it renders
 * itself, keeping the selected option off screen until Add: its own `ObjectField` renders beside them, which a pure
 * union, an object with nothing of its own beside its options, doesn't. Whether the controls apply to the field at all
 * is `shouldRenderOptionalField()`'s to say
 *
 * @param plan - What `getFieldComponent()` planned for the field
 * @param fields - The registered fields
 * @param hasOwnContent - Whether the object has content of its own beside its options, see
 *        `hasOwnContentBesideOptions()`, asked only where that decides it
 * @returns - True when the field's `ObjectField` draws the controls beside its options
 */
function drawsControlsBesideOwnOptions<T, S extends StrictRJSFSchema, F extends FormContextType>(
  plan: ReturnType<typeof getFieldComponent<T, S, F>>,
  fields: Registry<T, S, F>['fields'],
  hasOwnContent: () => boolean,
): boolean {
  return (
    plan.rendersOptionSelector &&
    !plan.rendersOptionsItself &&
    !plan.isWithheld &&
    plan.FieldComponent === fields.ObjectField &&
    (!plan.yieldsToOptions || hasOwnContent())
  );
}

/** Whether an object field draws its Optional Data Controls beside its `anyOf`/`oneOf` options, for the
 * `ui:required` walk, which has to leave out the selected option they keep off screen. The field is planned as
 * `useSchemaFieldPlan()` plans it, through the same resolver, for a field nothing above it names. Where it doesn't render
 * the options itself, the field below it at the same path does, planned with no field named: the fallback UI's value
 * field, with the object's type pinned, or the field a named one renders its data through under
 * `ui:fieldReplacesAnyOrOneOf`. It models core's `SchemaField`, not a replacement registered in `registry.fields`
 *
 * @param registry - The registry the form renders with
 * @param schema - The object's schema, with the extra-key keywords of the option shown joined in
 * @param uiSchema - The object's uiSchema
 * @param formData - The object's form data
 * @param [isFieldBelow=false] - Whether this is the field below at the same path, planned with no field named
 * @returns - True when the object draws the controls beside its options
 */
export function schemaFieldDrawsControlsBesideOptions<T, S extends StrictRJSFSchema, F extends FormContextType>(
  registry: Registry<T, S, F>,
  schema: S,
  uiSchema: UiSchema<T, S, F>,
  formData: T | undefined,
  isFieldBelow = false,
): boolean {
  const resolved = createFieldWidgetResolver<T, S, F>().resolve(
    schema,
    uiSchema,
    formData,
    registry,
    false,
    isFieldBelow,
    false,
  );
  const plan = planFieldComponent<T, S, F>(resolved, registry);
  if (!plan) {
    return false;
  }
  if (plan.rendersOptionsItself || plan.optionsGiveWayToField) {
    return (
      !isFieldBelow &&
      schemaFieldDrawsControlsBesideOptions<T, S, F>(
        registry,
        plan.rendersOptionsItself ? { ...schema, type: getSchemaType<S>(schema) } : schema,
        uiSchema,
        formData,
        true,
      )
    );
  }
  return drawsControlsBesideOwnOptions<T, S, F>(plan, registry.fields, () =>
    hasOwnContentBesideOptions<T, S, F>(registry.schemaUtils, schema, resolved.uiSchema, formData),
  );
}

/** Whether the `SchemaField` handed `schema`, `uiSchema` and `formData` renders nothing for a field that allows no value,
 * by `rendersNoField()`, for a layout grid cell, which renders its `render` in place of such a field. The field is
 * resolved and planned as `useSchemaFieldPlan()` does, for a field nothing above it names
 *
 * @param registry - The registry the form renders with
 * @param schema - The field's schema, as handed to its `SchemaField`
 * @param uiSchema - The field's uiSchema
 * @param formData - The field's form data
 * @param keptAbove - Whether the parent found that the field's own value is what leaves it allowing none
 * @param isItem - Returns whether the field is an array item, read only where `schema` allows none
 * @returns - True when the field renders nothing
 */
export function schemaFieldRendersNoField<T, S extends StrictRJSFSchema, F extends FormContextType>(
  registry: Registry<T, S, F>,
  schema: S,
  uiSchema: UiSchema<T, S, F>,
  formData: T | undefined,
  keptAbove: boolean,
  isItem: () => boolean,
): boolean {
  const resolved = createFieldWidgetResolver<T, S, F>().resolve(
    schema,
    uiSchema,
    formData,
    registry,
    false,
    false,
    false,
  );
  const plan = planFieldComponent<T, S, F>(resolved, registry);
  return (
    plan !== undefined &&
    rendersNoField<T, S, F>(
      resolved.selectSchemaInfo.schema,
      plan.FieldComponent,
      registry,
      () => schema,
      formData,
      keptAbove,
      isItem,
    )
  );
}

/** The type the fallback UI's selector is on for the field for `schema`, where the fallback UI renders it
 *
 * @param registry - The registry from which fields are obtained
 * @param uiState - The form's option selections, cycle expansions and fallback UI types
 * @param fieldPath - The path of the field
 * @param schema - The field's schema
 * @param uiSchema - The field's uiSchema
 * @param formData - The field's form data
 * @param depth - The selector's depth among the type selectors at the path, from 1 for the outermost
 * @returns - The type the selector is on, or `undefined` where the fallback UI doesn't render the field
 */
export function schemaFieldFallbackType<T, S extends StrictRJSFSchema, F extends FormContextType>(
  registry: Registry<T, S, F>,
  uiState: Pick<UiState, 'fallbackType'>,
  fieldPath: FieldPath,
  schema: S,
  uiSchema: UiSchema<T, S, F>,
  formData: T | undefined,
  depth: number,
): SchemaTypeName | undefined {
  if (!registry.globalFormOptions.useFallbackUiForUnsupportedType) {
    return undefined;
  }
  const resolved = createFieldWidgetResolver<T, S, F>().resolve(
    schema,
    uiSchema,
    formData,
    registry,
    false,
    false,
    false,
  );
  return planFieldComponent<T, S, F>(resolved, registry)?.FieldComponent === registry.fields.FallbackField
    ? fallbackUiType<T, S, F>(registry, uiState, fieldPath, schema, uiSchema, formData, depth)
    : undefined;
}

/** Whether `ArrayField` renders the field for `schema` as one widget, for the `ui:required` walk, which turns down the
 * `[]` such a widget holds with nothing chosen. The field is planned as `useSchemaFieldPlan()` plans it, so a `ui:field`
 * naming `ArrayField` by key or component, or a `$id` naming a field, is read as the form renders it
 *
 * @param registry - The registry the form renders with
 * @param schema - The field's schema
 * @param uiSchema - The field's uiSchema
 * @param formData - The field's form data
 * @returns - True where `ArrayField` renders the field with a widget it shows
 */
export function schemaFieldRendersArrayWidget<T, S extends StrictRJSFSchema, F extends FormContextType>(
  registry: Registry<T, S, F>,
  schema: S,
  uiSchema: UiSchema<T, S, F>,
  formData: T | undefined,
): boolean {
  const { fields, globalFormOptions } = registry;
  const resolved = createFieldWidgetResolver<T, S, F>().resolve(
    schema,
    uiSchema,
    formData,
    registry,
    false,
    false,
    false,
  );
  const field = planFieldComponent<T, S, F>(resolved, registry)?.FieldComponent;
  const arraySchema = resolved.selectSchemaInfo.schema;
  // The walk pins only a type list to the type its selector is on, so the fallback UI rendering a typeless schema holding
  // an array, whose selector is then on `array`, is asked here as `ArrayField` rendering its value
  const rendersArray =
    field === fields.ArrayField ||
    (field === fields.FallbackField &&
      Boolean(globalFormOptions.useFallbackUiForUnsupportedType) &&
      Array.isArray(formData) &&
      getFallbackTypes<S>(arraySchema).includes('array'));
  // The fallback UI hands its array value the `ui:widget` only where that widget renders an array; anywhere else
  // `ArrayField` throws on such a widget, so dropping it changes no other answer
  const widgetUiSchema = fallbackValueUiSchema<T, S, F>(arraySchema, 'array', resolved.uiSchema, registry.widgets);
  // A hidden field, by its widget or its `deprecatedHandling`, leaves the user nothing to choose with
  return (
    !resolved.hidden &&
    rendersArray &&
    getFieldWidget<T, S, F>(fields.ArrayField, { ...arraySchema, type: 'array' }, widgetUiSchema, registry) !==
      undefined
  );
}

/** Gets the plan a field the form's author supplies hands the field below it rendering the same id: the label,
 * description and help it was planned to draw itself are left to that field, which draws them, so a wrapper drawing
 * none of them doesn't leave its description drawn nowhere and named by its control's `aria-describedby`. The parts its
 * template draws stay above, and so do errors it was planned to draw itself, which a component declaring them its own
 * promises to render under their id, so the field below takes them as drawn above and its control is described by
 * them. Its control is described by none of the ids of the parts handed down
 *
 * @param presentation - The plan of the field the author supplies
 * @returns - The plan the field below inherits
 */
function getPresentationHandedDown(presentation: FieldPresentation): FieldPresentation {
  const { label, description, help, errors } = presentation;
  const ownIds = new Set([label, description, help].filter((part) => part.by === 'self').map((part) => part.id));
  if (ownIds.size === 0) {
    return presentation;
  }
  return { ...presentation, ...withoutOwnParts(presentation), errors, ...withoutDescribers(presentation, ownIds) };
}

/** Gets the plan the field rendering a field component's options is handed when that component is not planned as it:
 * the parts the component draws itself are its own, such as a custom field's label or an object's heading, so the
 * options' selector draws none of them. A container's heading, which renders under the label id its plan gives it,
 * names the selector as a template's label would, and its description and errors describe it, marking it invalid while
 * they show. A custom field, or a layout grid, may render none of the ids its own parts take, so neither its label nor
 * the ids of the label, description and help it draws itself name or describe the selector, or the option below that
 * inherits this plan. The errors it declares drawing itself are rendered under their id, as a wrapper's are, so they
 * describe both as drawn above. Only the control's attributes reach the selector, which takes an id of its own
 *
 * @param presentation - The plan of the field component the options render beside
 * @param id - The id of the field
 * @param isContainer - Whether that component is core's `ObjectField` or `ArrayField`, which draw their heading under
 *   the plan's label id
 * @returns - The plan of the field rendering the options
 */
function getOptionsPresentation(presentation: FieldPresentation, id: string, isContainer: boolean): FieldPresentation {
  if (!isContainer) {
    const handedDown = getPresentationHandedDown(presentation);
    const { errors } = handedDown;
    return errors.by === 'self' ? { ...handedDown, errors: { ...errors, by: 'above' } } : handedDown;
  }
  const { label, errors, control, describedBy } = presentation;
  const parts = withoutOwnParts(presentation);
  if (control === undefined && label.by === 'self') {
    const attributes = getDescribedControlAttributes(describedBy, errors.messages);
    return { ...presentation, ...parts, label: { ...label, by: 'above' }, control: { id, attributes } };
  }
  return { ...presentation, ...parts };
}

/** Whether a field's label goes undrawn only because its template has no control for it to name, as an `anyOf`/`oneOf`
 * field's does while an optional data control keeps its option selector off screen
 *
 * @param plan - The field's plan
 * @returns - True when the field's label has text that `ui:label` shows but nothing draws for want of a control
 */
function isLabelUndrawnForLackOfControl({ label, control, showLabel }: FieldPresentation): boolean {
  return label.by === 'none' && control === undefined && showLabel && label.text !== '';
}

/** Whether the `anyOf`/`oneOf` option shown draws the label of the field above it, as an option with no title of its
 * own, or that field's, does
 *
 * @param option - The field the option shown renders with
 * @param title - The title of the field above, without its Deprecated marker
 * @param titledAsNamer - False where a `ui:field` gave the `SchemaField` it wraps a title over its own, which an option
 *   with no title doesn't draw, as it takes the label of the field that named it
 * @param translateString - The registry's `translateString`
 * @returns - True when the option draws that label
 */
function optionDrawsFieldLabel<T, S extends StrictRJSFSchema, F extends FormContextType>(
  option: ShownOptionField<T, S, F> | null | undefined,
  title: string,
  titledAsNamer: boolean,
  translateString: Registry<T, S, F>['translateString'],
) {
  if (!option || option.hidden) {
    return false;
  }
  // The option's own options alone, since its `ui:label` otherwise falls to the field above's, not `ui:globalOptions`
  const uiOptions = getUiOptions<T, S, F>(option.uiSchema);
  if (uiBooleanOption(uiOptions.label) === false) {
    return false;
  }
  const optionTitle = getFieldLabel<T, S, F>({ ...option.schema, deprecated: false }, uiOptions, translateString);
  return optionTitle ? optionTitle === title : titledAsNamer;
}

/** Resolves the field a `SchemaField` renders and plans who draws its parts, from the props it is handed and from the
 * fields above it rendering the same path or id. The array item holding a field plans it with the props it hands the
 * item's `SchemaField`, so the item's template is laid out by the plan the field's own template draws by
 *
 * @param props - The `FieldProps` the `SchemaField` is handed
 * @returns - The field `SchemaField` renders, the schema and `uiSchema` it renders it with, and its plan
 */
export function useSchemaFieldPlan<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(props: FieldProps<T, S, F>) {
  const {
    schema: _schema,
    fieldPath,
    id: fieldId,
    uiSchema: _uiSchema,
    formData,
    errorSchema,
    name,
    required = false,
    registry,
  } = props;
  const { schemaUtils, globalUiOptions } = registry;
  const namedFieldAbove = use(NamedFieldContext);
  const ownValueKept = use(OwnValueKeptContext) === fieldPath;
  const namedHere = namedFieldAbove?.fieldPath === fieldPath ? namedFieldAbove : undefined;
  const namedAbove = namedHere !== undefined;
  const framedAbove = namedHere?.framedAbove === true;
  const optionsRenderedAbove = namedHere?.optionsRendered === true;
  const entriesOrderedAbove = namedHere?.entriesOrdered === true;

  // A `$ref` cycle returns below without rendering a field of its own, so the resolver neither retrieves its schema nor
  // resolves the field it names. Those are resolved up here, ahead of that return, because the options memo depends on
  // them. The resolver is the field's own, since it keeps each step's last result as a `useMemo()` would, and its
  // result is memoized as well because the React Compiler (`react/preserve-manual-memoization`) takes what a call
  // returns for a value that may still be mutated, and so refuses the memos below that depend on it
  const resolveFieldWidget = useMemo(() => createFieldWidgetResolver<T, S, F>().resolve, []);
  const isRefCycle = hasSchemaMarker(_schema, RJSF_REF_CYCLE_KEY);
  const {
    selectSchemaInfo,
    uiField,
    uiSchema,
    ownUiOptions,
    uiOptions,
    deprecatedHandling,
    hidden,
    definitionRecord,
    entriesOrdered,
    holdsContainer: dataIsContainer,
  } = useMemo(
    () => resolveFieldWidget(_schema, _uiSchema, formData, registry, isRefCycle, namedAbove, entriesOrderedAbove),
    [resolveFieldWidget, _schema, _uiSchema, formData, registry, isRefCycle, namedAbove, entriesOrderedAbove],
  );
  const { schema, xxxOfKey } = selectSchemaInfo;
  // Memoized so a child reading it past a `memo` boundary isn't re-rendered by a new object each render
  const fieldUiSchema = useMemo<UiSchema<T, S, F>>(() => omitConsumedStyling<T, S, F>(uiSchema), [uiSchema]);
  // The field's own options pick the field, since `getDisplayLabel()` and the defaults read only its own `ui:widget`.
  // Memoized, since a union's plan retrieves its options, which a keystroke would otherwise repeat with no data, leaving
  // the `xxxOfOptions` retrieved below to diff against that rather than the previous data's and lose their identity
  const fieldToRender = useMemo(
    () =>
      planFieldComponent<T, S, F>(
        { selectSchemaInfo, uiField, ownUiOptions, holdsContainer: dataIsContainer },
        registry,
      ),
    [selectSchemaInfo, uiField, ownUiOptions, dataIsContainer, registry],
  );
  // The fallback UI renders the options itself, against the schema with its type pinned to the one its selector is on,
  // so rendering them here as well would show the same option selector twice — once for the union and once for the
  // type in effect — and only the inner one would follow the type the user chose. Below a named field, the
  // `SchemaField` that named it may have rendered them already
  const retrievesOptions =
    !optionsRenderedAbove &&
    fieldToRender !== undefined &&
    fieldToRender.rendersOptionSelector &&
    !fieldToRender.rendersOptionsItself;

  // ui:required is deliberately resolved from this field's own uiSchema only (no globalUiOptions fallback): unlike
  // most ui:options, it has to be seen by getUiRequiredErrorSchema() too, which resolves a field's own uiSchema
  // uiSchema, so a form-wide default here would make the required indicator and schema validation disagree
  const uiRequired = uiBooleanOption(ownUiOptions.required);
  const effectiveRequired = uiRequired ?? required;
  // `ui:hideError` is resolved as the field's own, then the one the field above resolved to, so a parent's reaches its
  // children (#5490)
  const hideError = uiBooleanOption(ownUiOptions.hideError) ?? props.hideError;
  const inheritedPresentation = useInheritedPresentation(fieldId);
  // The property name and the title a parent hands down label the field above, which a selected option or the fallback
  // UI's value renders the value of, so a field below with no title of its own isn't labelled by them a second time
  // where a label outside the field above already shows them: its template's, or one drawn above it, a container's
  // heading included. A label the field above draws itself, such as a selector's, names another control, so the field
  // below keeps them for its own title
  const labelledAbove = inheritedPresentation !== undefined && isLabelledByTemplate(inheritedPresentation.plan);
  const labelSources = {
    name: labelledAbove ? undefined : name,
    title: labelledAbove ? undefined : props.title,
    unresolvedSchema: props.schema,
  };
  const ownLabel = getFieldLabel<T, S, F>(schema, uiOptions, registry.translateString, labelSources);
  const title = schema.deprecated
    ? getFieldLabel<T, S, F>({ ...schema, deprecated: false }, uiOptions, registry.translateString, labelSources)
    : ownLabel;
  // A field below titled as the field above says what that field's label says, so it takes that label, Deprecated
  // marker included, and its heading is recognised as the same one rather than kept for differing by the marker. A
  // field below with no title of its own takes it too, rather than the property name, whatever draws it: a label the
  // field above draws itself, as a selector's, names the selector, not this control, and a template label with no
  // control to name, as while an optional field's option selector isn't on screen, isn't drawn, so it is the field
  // below's heading
  let label = ownLabel;
  const isUntitled = () =>
    !getFieldLabel<T, S, F>(schema, uiOptions, registry.translateString, { ...labelSources, name: undefined });
  if (inheritedPresentation && (inheritedPresentation.title === title || isUntitled())) {
    label = inheritedPresentation.plan.label.text;
  }
  // When the option selector is an optional data control AND it does not have form data, the control is not on screen
  // yet. This is decided here rather than with the `XxxOfField` below because the fallback UI renders that same selector
  // for the type it has pinned, within its value field, and where this field's template labels the value, the plan the
  // value field inherits has it draw no label of its own, which leaves this the only field either label can come from
  const isOptedOut =
    fieldToRender !== undefined &&
    fieldToRender.rendersOptionSelector &&
    shouldRenderOptionalField<T, S, F>(registry, schema, effectiveRequired, uiSchema, fieldPath) &&
    !isFormDataAvailable<T>(formData);
  const schemaDescription = props.schema.description || schema.description || '';
  // A description a field below declares of its own, as a selected option does, says more about it than the one the
  // field above left undrawn, so it wins over that, though not over its own `ui:description`. The fallback UI's value
  // carries its field's own description, which is not its own
  const ownSchemaDescription =
    inheritedPresentation && schemaDescription !== inheritedPresentation.schemaDescription ? schemaDescription : '';
  // The description of a field above with no control to draw its parts by is left undrawn there, as its label is, so a
  // field below with none of its own draws it under the heading it takes from that label
  const descriptionUndrawnAbove =
    inheritedPresentation &&
    isLabelUndrawnForLackOfControl(inheritedPresentation.plan) &&
    inheritedPresentation.plan.description.by === 'none'
      ? inheritedPresentation.plan.description.text
      : '';
  const fieldDescription =
    ownUiOptions.description || ownSchemaDescription || descriptionUndrawnAbove || schemaDescription;
  // `ui:label` is resolved as `hideError` is, the field's own and then the one the field above rendering this id resolved
  // to, and only then `ui:globalOptions`, since an option given a `uiSchema` of its own doesn't carry the field's
  const showLabel =
    uiBooleanOption(ownUiOptions.label) ??
    inheritedPresentation?.plan.showLabel ??
    uiBooleanOption(globalUiOptions?.label) ??
    true;
  // When the options render, the field component renders beside them under an id of its own, to avoid DOM id
  // duplication with the rendering of the same data address by the `XxxOfField`, numbered by the selectors above for
  // this id, so an option rendering options of its own doesn't take the id of the component beside its field's. The
  // `fieldPath` stays the truthful data address either way
  const selectorsAbove = useSelectorsAbove(fieldId);
  const fieldComponentId = retrievesOptions
    ? besideOptionsId(fieldId, selectorsAbove.anyOf + selectorsAbove.oneOf + 1)
    : fieldId;
  // `MultiSchemaField` renders the options it is handed. Memoized so a re-render that changed neither the schema nor
  // the data hands it the same array, which its callbacks key on
  const xxxOfOptions = useMemo(
    () => (retrievesOptions ? retrievedOptionsOf<T, S, F>(schemaUtils, schema, formData) : undefined),
    [retrievesOptions, schema, schemaUtils, formData],
  );

  // The option shown is the form's state, which `AnyOfField`/`OneOfField` read and write too. An object renders its own
  // field beside the option, whose extra keys are stubbed once, with the selected option: a key the option declares is
  // left to it, and any other is described by the object's extra-key keywords and the option's together
  const { uiState, isOwn: ownsUiState } = useUiState();
  const { list, selectedOption, selectOption, keepSelection, editOwnProperty, reportShown } = useShownOption<T, S, F>(
    uiState,
    registry,
    fieldPath,
    xxxOfOptions,
    formData,
    getDiscriminatorFieldFromSchema<S>(schema),
  );
  const shownOption = useMemo(
    () =>
      xxxOfOptions
        ? { fieldPath, options: xxxOfOptions, uiSchema, list, selectedOption, selectOption, reportShown }
        : undefined,
    [xxxOfOptions, uiSchema, list, selectedOption, selectOption, reportShown, fieldPath],
  );
  // The field below a named one is the field beside the options the `SchemaField` that named it renders. Read there
  // alone: the options are retrieved afresh with every change of the data, so a field reading them re-renders with
  // every keystroke in a field beside them, past its `memo`
  const fieldShownOption = optionsRenderedAbove ? use(ShownOptionContext) : shownOption;
  // An object below a named field stubs its extra keys with the option shown beside it there, as one rendering the
  // options does, so a key the option declares is left to the option rather than rendered twice
  const optionBeside = fieldShownOption?.selectedOption ?? -1;
  const optionShown = fieldShownOption?.options[optionBeside];
  const rendersFieldBesideShown = rendersOwnFieldBesideOption<S>(schema, optionShown);
  const fieldSchema = useMemo(
    () =>
      optionBeside >= 0 && rendersFieldBesideShown
        ? schemaUtils.retrieveSchema(_schema, formData, false, optionBeside)
        : schema,
    [optionBeside, rendersFieldBesideShown, schema, schemaUtils, _schema, formData],
  );
  // An object with nothing of its own to render beside its options, a pure union, is planned like a withheld field as
  // the field that renders its options, whose template labels it. `fieldSchema` carries the option shown, so an object
  // whose every option is closed stays a pure union however its own keywords read
  // So is a `type` list's object while the option shown holds another type, whether the list is on the schema or pinned
  // by the fallback UI's selector above: there is no object for its field to render, and an edit in it would replace the
  // option's value with one
  const optionHoldsNoObject = isSchemaObject<S>(optionShown) && !rendersFieldBesideShown;
  const isPureUnion =
    fieldToRender?.yieldsToOptions === true &&
    (optionHoldsNoObject || !hasOwnContentBesideOptions<T, S, F>(schemaUtils, fieldSchema, fieldUiSchema, formData));
  const plannedAsOptions = fieldToRender?.isWithheld === true || isPureUnion;
  // Kept only by a field rendering its options, so the many that render none don't hold a planner they never call
  const planShownOption = useMemo(
    () => (plannedAsOptions ? createShownOptionPlanner<T, S, F>() : undefined),
    [plannedAsOptions],
  );
  const shownOptionField = useMemo(
    () =>
      planShownOption && xxxOfKey !== undefined && fieldShownOption
        ? planShownOption(
            schema,
            // Below a named field the options render above, so the option shown and its uiSchema are read from there
            fieldShownOption.uiSchema as UiSchema<T, S, F>,
            fieldShownOption.options[optionBeside] as S | undefined,
            optionBeside,
            formData,
            registry,
            namedAbove,
            ownValueKept,
            () => fieldPathEndsWithIndex(fieldPath),
          )
        : undefined,
    [
      planShownOption,
      xxxOfKey,
      fieldShownOption,
      schema,
      optionBeside,
      formData,
      registry,
      namedAbove,
      ownValueKept,
      fieldPath,
    ],
  );
  // What the field that named this one hands it. This field renders under the id beside the options, so it inherits
  // none of that, though the option takes that field's label and draws its help
  const namerBelow = optionsRenderedAbove ? use(PresentationContext) : undefined;
  // Below a named field the options render beside that field rather than here, so this label has no control to name,
  // and the option draws it where it would only say the same
  const labelDrawnByOption =
    optionsRenderedAbove &&
    optionDrawsFieldLabel<T, S, F>(
      shownOptionField,
      title,
      isUntitled() || title === namerBelow?.title,
      registry.translateString,
    );
  // A field with no title has only the property name to say, where the label is already drawn above the field naming it
  const labelDrawnAbove = namerBelow?.plan.label.by === 'above' && isUntitled();
  const optionDescription =
    labelDrawnByOption && shownOptionField
      ? getUiOptions<T, S, F>(shownOptionField.uiSchema).description || shownOptionField.schema.description
      : undefined;
  const renderedComponent = fieldToRender?.FieldComponent;
  // The `SchemaField` that named the field takes its own errors out of the `errorSchema` it hands on, and passes them
  // to the field framed inside its template through the context, whatever the named field does with its `rawErrors`
  const ownErrors = framedAbove ? namedHere?.errors : errorSchema?.__errors;
  const { presentation, labelPlacement, drawnByField } = useSchemaFieldPresentation<T, S, F>({
    id: fieldId,
    // The parts the field draws itself render under its own id, unless it is planned as the field rendering the options
    componentId: plannedAsOptions ? undefined : fieldComponentId,
    registry,
    schema,
    uiSchema: fieldUiSchema,
    field: renderedComponent,
    fieldKey: fieldToRender?.fieldKey,
    xxxOfKey: plannedAsOptions ? xxxOfKey : undefined,
    // Its text rather than `showLabel`, which also hides the description, that the option doesn't draw for it
    label: labelDrawnByOption || labelDrawnAbove ? '' : label,
    showLabel,
    description: optionDescription === fieldDescription ? '' : fieldDescription,
    // The field that named this one draws its help unless it declares it its own, which leaves it to this field and to
    // an option inheriting its uiSchema alike; a wrapper can set a different one
    help:
      namerBelow?.plan.help.by !== 'none' && ownUiOptions.help === namerBelow?.plan.help.text
        ? undefined
        : ownUiOptions.help,
    errors: ownErrors,
    hideError,
    hidden: hidden || isOptedOut,
    concealed: hidden,
    required: effectiveRequired,
    inherited: inheritedPresentation?.plan,
    shownOptionField: optionsRenderedAbove ? null : shownOptionField,
    formData,
  });
  // The lock the form, its schema or its uiSchema puts on the field, planned here so an array item's buttons follow it.
  // `SchemaFieldRender` adds the states that only leave its control unusable, which still let an item be removed
  const disabled = Boolean(ownUiOptions.disabled ?? props.disabled);
  const readonly = Boolean(ownUiOptions.readonly ?? (props.readonly || props.schema.readOnly || schema.readOnly));
  return {
    namedFieldAbove,
    namedAbove,
    framedAbove,
    selectSchemaInfo,
    schema,
    xxxOfKey,
    uiField,
    uiSchema,
    fieldUiSchema,
    ownUiOptions,
    uiOptions,
    fieldToRender,
    deprecatedHandling,
    uiRequired,
    effectiveRequired,
    hideError,
    hidden,
    definitionRecord,
    entriesOrdered,
    // A label drawn above shows that field's title rather than this one, so a field below titled as this one says
    // something no label says yet, and keeps its heading
    title: presentation?.label.by === 'above' && inheritedPresentation ? inheritedPresentation.title : title,
    label,
    schemaDescription,
    fieldComponentId,
    plannedAsOptions,
    renderedComponent,
    presentation,
    labelPlacement,
    drawnByField,
    ownErrors,
    xxxOfOptions,
    uiState,
    ownsUiState,
    keepSelection,
    editOwnProperty,
    shownOption,
    fieldShownOption,
    fieldSchema,
    disabled,
    readonly,
  };
}

/** The `SchemaFieldRender` component is the work-horse of react-jsonschema-form, determining what kind of real field to
 * render based on the `schema`, `uiSchema` and all the other props. It also deals with rendering the `anyOf` and
 * `oneOf` fields.
 *
 * @param props - The `FieldProps` for this component
 */
function SchemaFieldRender<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(props: FieldProps<T, S, F>) {
  const {
    schema: _schema,
    fieldPath,
    id: fieldId,
    formData,
    errorSchema,
    name,
    onChange,
    onKeyRename,
    onKeyRenameBlur,
    onRemoveProperty,
    propertyNamesEnum,
    keyNotAllowed,
    required = false,
    registry,
  } = props;
  const { fields } = registry;
  const ownValueKeptAbove = use(OwnValueKeptContext);
  const { AnyOfField: _AnyOfField, OneOfField: _OneOfField, CyclicSchemaField } = fields;
  const {
    namedFieldAbove,
    namedAbove,
    framedAbove,
    selectSchemaInfo,
    schema,
    xxxOfKey,
    uiField,
    uiSchema,
    fieldUiSchema,
    ownUiOptions,
    uiOptions,
    fieldToRender,
    deprecatedHandling,
    uiRequired,
    effectiveRequired,
    hideError,
    hidden,
    definitionRecord,
    entriesOrdered,
    title,
    label,
    schemaDescription,
    fieldComponentId,
    plannedAsOptions,
    renderedComponent,
    presentation,
    drawnByField,
    ownErrors,
    xxxOfOptions,
    uiState,
    ownsUiState,
    keepSelection,
    editOwnProperty,
    shownOption,
    fieldShownOption,
    fieldSchema,
    disabled: plannedDisabled,
    readonly,
  } = useSchemaFieldPlan<T, S, F>(props);
  const hasOptions = xxxOfOptions !== undefined;
  // An object rendered beside the options draws its Optional Data Controls in its heading, so the option's field doesn't
  const controlsBesideAbove = use(OptionalControlsBesideContext);
  const controlsDrawnBeside =
    hasOptions &&
    fieldToRender !== undefined &&
    // Asked only of a field that isn't withheld, which `plannedAsOptions` then plans as the options for being a pure union
    drawsControlsBesideOwnOptions<T, S, F>(fieldToRender, fields, () => !plannedAsOptions) &&
    shouldRenderOptionalField<T, S, F>(registry, fieldSchema, effectiveRequired, fieldUiSchema, fieldPath);
  // Read off the schema rather than the value, so an array or object holding nothing yet is still one
  const holdsContainer = fieldToRender?.fieldType === 'array' || fieldToRender?.fieldType === 'object';
  const handleBlur = useSendBlur(fieldPath, props.onBlur, holdsContainer ? 'leaves' : 'field');
  const handleSelectorBlur = useSendBlur(fieldPath, props.onBlur, 'nothing');
  const { required: fieldUiRequired, initialValue: fieldInitialValue, emptyValue: fieldEmptyValue } = ownUiOptions;

  const rendersNamedField = fieldToRender?.rendersNamedField === true;
  // The selected option, and whatever renders this field's data below a field that is not named here, renders as a
  // field of its own; only the named field renders inside this one's template
  const ownNamedFieldPath = useMemo<NamedFieldPath | undefined>(
    () =>
      namedAbove || rendersNamedField ? { fieldPath, framedAbove: false, optionsRendered: false } : namedFieldAbove,
    [namedAbove, rendersNamedField, fieldPath, namedFieldAbove],
  );
  // Option entries a custom field here hands down are ordered against the options of the branch the value takes, so they
  // would label another branch's options wrong. A schema of its own still holding its `if` comes with entries in its own
  // order, unless they are the list the custom field was handed
  const optionEntries: unknown = xxxOfKey && props.uiSchema?.[xxxOfKey];
  const entriesFitBranch =
    xxxOfKey !== undefined &&
    optionEntries !== undefined &&
    namedAbove &&
    namedFieldAbove?.entriesOrdered &&
    // Read last, so only such a field renders again as the field above it changes
    (!('if' in _schema) ||
      optionEntries === (use(WrittenSchemaContext)?.fieldUiSchema as UiSchema<T, S, F> | undefined)?.[xxxOfKey]);
  const writtenSchema = useMemo(
    () =>
      entriesFitBranch
        ? undefined
        : { fieldPath, schema: _schema, uiSchema: props.uiSchema, fieldSchema, fieldUiSchema },
    [entriesFitBranch, fieldPath, _schema, props.uiSchema, fieldSchema, fieldUiSchema],
  );
  const namedFieldPath = useMemo<NamedFieldPath | undefined>(
    () =>
      rendersNamedField
        ? // The options beside the named field hand its errors to the selected option, as its `rawErrors` leave them out
          {
            fieldPath,
            framedAbove: true,
            optionsRendered: hasOptions,
            errors: hasOptions ? undefined : ownErrors,
            entriesOrdered,
          }
        : ownNamedFieldPath,
    [rendersNamedField, fieldPath, hasOptions, ownErrors, entriesOrdered, ownNamedFieldPath],
  );

  /** Intermediary `onChange` handler for field components that will inject the `id` of the current field into the
   * `onChange` chain if it is not already being provided from a deeper level in the hierarchy. An edit to a property
   * of the object's own that the options can disagree about, through a keyword naming it or one reading the object
   * whole, may be a choice between them, so the data it leaves is matched again. Any other edit holds the option shown,
   * as an edit inside the option does: every option says the same of the property, so the edit cannot be a choice
   * between them
   */
  const handleFieldComponentChange = useCallback(
    (newFormData: T | undefined, changedFieldPath: FieldPath, newErrorSchema?: ErrorSchema<T>, id?: string) => {
      if (hasOptions) {
        editOwnProperty(fieldPathToList(changedFieldPath)[fieldPathToList(fieldPath).length]);
      }
      onChange(newFormData, changedFieldPath, newErrorSchema, id || fieldId);
    },
    [fieldId, fieldPath, onChange, hasOptions, editOwnProperty],
  );
  const handleOptionFieldChange = useCallback(
    (newFormData: T | undefined, changedFieldPath: FieldPath, newErrorSchema?: ErrorSchema<T>, id?: string) => {
      keepSelection();
      onChange(newFormData, changedFieldPath, newErrorSchema, id);
    },
    [onChange, keepSelection],
  );

  // Outside a `Form` the outermost field's store is the one of the whole tree, so the fields below share its selections
  const withUiState = (node: ReactElement): ReactElement =>
    ownsUiState ? <UiStateContext value={uiState}>{node}</UiStateContext> : node;

  // What the field below rendering this same id inherits: the option field, the fallback UI's value field, or the field
  // a custom field wrapping `SchemaField` renders
  const handsDownOwnParts = fieldToRender?.handsDownOwnParts;
  // A theme declaring `FallbackField` drawing its own label has its value field draw it, so it draws none at this level
  const valueDrawsLabel = renderedComponent === fields.FallbackField && presentation?.label.by === 'self';
  const presentationBelow = useMemo(() => {
    if (!presentation) {
      return undefined;
    }
    const plan = handsDownOwnParts ? getPresentationHandedDown(presentation) : presentation;
    return {
      id: fieldId,
      plan: valueDrawsLabel ? { ...plan, label: withoutOwnDrawing(plan.label) } : plan,
      title,
      schemaDescription,
    };
  }, [fieldId, presentation, handsDownOwnParts, valueDrawsLabel, title, schemaDescription]);
  // A field the form's author supplies may spread its props, plan included, into a widget, which mustn't draw again the
  // parts that field draws itself (#5591)
  const fieldPresentation = useMemo(
    () => (handsDownOwnParts && presentation && drawnByField ? { ...presentation, drawnByField } : presentation),
    [handsDownOwnParts, presentation, drawnByField],
  );
  const isContainer = renderedComponent === fields.ObjectField || renderedComponent === fields.ArrayField;
  // Keyed on whether the options render rather than on their array, which is retrieved afresh with every change of the
  // data, so a keystroke beside the options hands the selector the same plan
  const rendersOptions = xxxOfOptions !== undefined;
  const optionsPresentation = useMemo(
    () =>
      rendersOptions && !plannedAsOptions && presentation
        ? getOptionsPresentation(presentation, fieldId, isContainer)
        : presentation,
    [rendersOptions, plannedAsOptions, presentation, fieldId, isContainer],
  );
  // The option below a custom field inherits the plan its options are handed, which describes it by none of the ids the
  // custom field may not render; below a container it inherits the field's own, whose heading it compares its own with
  const optionsBelow = useMemo(
    () =>
      presentationBelow && optionsPresentation && !isContainer && optionsPresentation !== presentation
        ? { ...presentationBelow, plan: optionsPresentation }
        : presentationBelow,
    [presentationBelow, optionsPresentation, isContainer, presentation],
  );

  // A field a named one frames takes its own errors from the context, as its `errorSchema` is handed on without them, so
  // they are put back for the options, which hand them to the selected option
  const optionsErrorSchema = useMemo(
    () => (framedAbove && ownErrors ? { ...errorSchema, __errors: ownErrors } : errorSchema),
    [framedAbove, ownErrors, errorSchema],
  );

  // Names the uiSchema entry rather than the field in a template-override warning, so an `items` or
  // `additionalProperties` mistake warns once, not once per row or extra key: an additional property's own key, and
  // the keys above a field nested beneath one, collapse like array indexes. Rendered as a shown `anyOf`/`oneOf`
  // option, the field renders at the option field's own path, so it takes the option entry rather than name the
  // entry above itself
  const templateEntry = useTemplateWarnEntry(schema, fieldPath, registry.globalFormOptions, definitionRecord);

  // Stop $ref cycles: `retrieveSchema()` hands out a property whose $ref leads back round a recursion with this flag,
  // which is when the field is left unresolved above. The check must come after all hook calls to satisfy React's
  // rules of hooks.
  if (!uiField || !fieldToRender) {
    return withUiState(<CyclicSchemaField {...props} />);
  }
  // A pure union's object has nothing of its own beside its options, so like a withheld field it renders nothing, rather
  // than leave each theme's `ObjectFieldTemplate` to tell that an object it is handed is one and drop its empty frame
  const FieldComponent = plannedAsOptions ? RenderNothing : fieldToRender.FieldComponent;

  const { FieldTemplate, DescriptionFieldTemplate, FieldHelpTemplate, FieldErrorTemplate } = getTemplates<T, S, F>(
    registry,
    uiOptions,
    templateEntry.label,
  );

  const disabled = plannedDisabled || deprecatedHandling === 'disable';
  if (
    uiRequired === false &&
    required &&
    // Checked field-only (no globalUiOptions), matching computeDefaults()'s own resolution of these options: a
    // global ui:emptyValue/ui:initialValue wouldn't actually be applied to this field's default, so it must not
    // silence a warning about the field staying genuinely empty.
    fieldInitialValue === undefined &&
    fieldEmptyValue === undefined &&
    // schema.default (the resolved schema, after retrieveSchema()) guarantees a value just as well as ui:initialValue
    // or ui:emptyValue would, so it must also silence the warning.
    schema.default === undefined
  ) {
    logOnce(
      `ui:required turns off required for schema-required field ${fieldLabelForLog(fieldId, fieldPath)} but neither ` +
        'ui:initialValue nor ui:emptyValue is set. The UI will show this field as optional, but schema validation ' +
        'will still fail if it is left empty.',
    );
  }
  const autofocus = Boolean(ownUiOptions.autofocus ?? props.autofocus);
  if (
    rendersNoField<T, S, F>(
      schema,
      FieldComponent,
      registry,
      () => _schema,
      formData,
      ownValueKeptAbove === fieldPath,
      () => fieldPathEndsWithIndex(fieldPath),
    )
  ) {
    return null;
  }
  // Falling back to the field for the schema is kept over throwing, but a caller who asked for their own field would
  // otherwise have no sign it was dropped.
  // The message describes the fallback the field renders, which its plan labels as it labels that field anywhere else.
  // A field's own `ui:field` is named by the uiSchema entry it sits in, as a template override is, so every item an
  // `items` entry reaches and every key an `additionalProperties` entry reaches shares one warning, while the same
  // mistake in two options' entries warns for each. A tuple's per-position entries and its `additionalItems` share it
  // too, since nothing here tells them apart
  for (const message of uiField.ignored) {
    logOnce(message(templateEntry.label));
  }
  if (xxxOfKey && !hidden) {
    // Named by the entry rather than the row, so a mistake in an `items` or `additionalProperties` entry warns once
    warnOfUnshownOptionLabels<T, S, F>(
      FieldComponent,
      selectSchemaInfo,
      uiSchema,
      ownUiOptions,
      registry,
      templateEntry,
    );
    // A field named for the schema may read the `oneOf` itself. Where the options come from an `enum`, moving labels to
    // the `anyOf` wouldn't show them either, so `warnOfUnshownOptionLabels()` has warned about naming the `enum` instead
    if (
      !rendersNamedField &&
      !showsEnum<T, S, F>(FieldComponent, schema, fields) &&
      hidesLabelledOneOf<T, S, F>(schema, xxxOfKey, uiSchema)
    ) {
      logOnce(
        `${templateEntry.schemaLabel()} ${HIDDEN_ONE_OF_WARNING} Move the labels to the \`anyOf\`, or merge the two lists.`,
      );
    }
  }

  let XxxOfField: Field<T, S, F> | undefined;
  if (xxxOfOptions) {
    XxxOfField = xxxOfKey === ANY_OF_KEY ? _AnyOfField : _OneOfField;
  }

  const { __errors: _errorSchemaErrors, ...fieldErrorSchema } = errorSchema ?? {};

  const fieldComponent = (
    <FieldComponent
      {...props}
      onChange={handleFieldComponentChange}
      onBlur={handleBlur}
      id={fieldComponentId}
      schema={fieldSchema}
      uiSchema={fieldUiSchema}
      {...(fieldUiRequired !== undefined ? { required: effectiveRequired } : {})}
      disabled={disabled}
      readonly={readonly}
      hideError={hideError}
      autofocus={autofocus}
      errorSchema={fieldErrorSchema as ErrorSchema}
      // The `XxxOfField` hands the field's own errors to the selected option and its selector
      {...getFieldErrorProps<T, S, F>(XxxOfField ? undefined : ownErrors)}
      presentation={fieldPresentation}
    />
  );
  // Always wrapped, since switching between a wrapped and a bare field component remounts it and everything below it.
  // A container's properties and items render under ids of their own, so they inherit nothing from it, and are handed
  // no plan whose every change would re-render each of them past its `memo`
  const field = (
    <NamedFieldContext value={namedFieldPath}>
      <ShownOptionContext value={fieldShownOption}>
        <PresentationContext value={isContainer ? undefined : presentationBelow}>
          <WrittenSchemaContext value={writtenSchema}>{fieldComponent}</WrittenSchemaContext>
        </PresentationContext>
      </ShownOptionContext>
    </NamedFieldContext>
  );

  const { description: templateDescription, help, errors: templateErrors } = getTemplateParts(presentation);
  const description = templateDescription?.text ?? '';

  // From its own errors and `ui:hideError`, as the deprecated `rawErrors` its template is handed are, rather than from
  // its plan, which beneath an `anyOf`/`oneOf` field takes the errors as the field above shows them where it does. Where
  // the option's `ui:hideError` differs from the field above's, the option's own wins here
  const hasErrors = !hideError && (ownErrors?.length ?? 0) > 0;

  const helpComponent = (
    <FieldHelpTemplate
      help={help}
      id={fieldId}
      schema={schema}
      uiSchema={uiSchema}
      hasErrors={hasErrors}
      registry={registry}
      presentation={presentation}
    />
  );
  // The field above a selected option draws its errors right after the option, so they don't vanish with no option
  const errorsComponent = templateErrors && (
    <FieldErrorTemplate
      errors={[...templateErrors]}
      errorSchema={errorSchema}
      id={fieldId}
      schema={schema}
      uiSchema={uiSchema}
      registry={registry}
    />
  );
  const fieldProps: Omit<FieldTemplateProps<T, S, F>, 'children'> = {
    description: templateDescription?.text ? (
      <DescriptionFieldTemplate
        id={templateDescription.id}
        description={templateDescription.text}
        hasErrors={hasErrors}
        schema={schema}
        uiSchema={uiSchema}
        registry={registry}
      />
    ) : undefined,
    rawDescription: description,
    help: helpComponent,
    rawHelp: help,
    errors: errorsComponent,
    ...getDeprecatedTemplateProps<T, S, F>(presentation, ownErrors, hideError),
    errorSchema,
    fieldPath,
    id: fieldId,
    label,
    keyName: name,
    hidden,
    onChange,
    onKeyRename,
    onKeyRenameBlur,
    onRemoveProperty,
    propertyNamesEnum,
    keyNotAllowed,
    required: effectiveRequired,
    disabled,
    readonly,
    hideError,
    hasErrors,
    presentation,
    classNames: getFieldClassNames<S>(schema, hasErrors, uiOptions.classNames, fieldToRender.fieldType),
    style: uiOptions.style,
    formData,
    // The named field above frames this one as a wrapper renders `SchemaField` for its own data, and its template has
    // drawn the input and remove button of an extra key already. The label and other parts are drawn as its plan says
    schema: framedAbove ? withoutAdditionalFlag<S>(schema) : schema,
    uiSchema,
    registry,
  };

  // The named-field context is provided whether or not a field is named here, since adding or removing a provider would
  // remount everything below it. A field rendering in place of this one at its path, the option shown or the field the
  // fallback UI renders for the type its selector is on, is merged with it, so where it allows no value and still
  // renders, its own value is the cause, which is then the inner field's too
  return withUiState(
    <TemplateWarnEntryContext value={templateEntry}>
      <FieldTemplate {...fieldProps}>
        <OwnValueKeptContext value={allowsNoValue<S>(schema) ? fieldPath : ownValueKeptAbove}>
          <>
            {field}
            {XxxOfField && (
              <NamedFieldContext value={ownNamedFieldPath}>
                <ShownOptionContext value={shownOption}>
                  <OptionalControlsBesideContext value={controlsDrawnBeside ? fieldPath : controlsBesideAbove}>
                    <PresentationContext value={optionsBelow}>
                      <XxxOfField
                        name={name}
                        disabled={disabled}
                        readonly={readonly}
                        hideError={hideError}
                        errorSchema={optionsErrorSchema}
                        formData={formData}
                        fieldPath={fieldPath}
                        id={fieldId}
                        onBlur={handleSelectorBlur}
                        onChange={handleOptionFieldChange}
                        onFocus={props.onFocus}
                        options={xxxOfOptions}
                        registry={registry}
                        required={effectiveRequired}
                        schema={schema}
                        uiSchema={uiSchema}
                        presentation={optionsPresentation}
                      />
                    </PresentationContext>
                  </OptionalControlsBesideContext>
                </ShownOptionContext>
              </NamedFieldContext>
            )}
          </>
        </OwnValueKeptContext>
      </FieldTemplate>
    </TemplateWarnEntryContext>,
  );
}

/** `SchemaFieldRender` in `memo`; field identity props are primitives, so the default shallow comparison suffices.
 *
 * The cast to `typeof SchemaFieldRender` preserves the generic type signature (<T, S, F>) for consumers,
 * since React.memo's return type erases generic parameters.
 */
const SchemaField = memo(SchemaFieldRender) as typeof SchemaFieldRender;

export default SchemaField;
