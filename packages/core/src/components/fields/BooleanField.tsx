import { useCallback } from 'react';
import {
  fieldPathToName,
  getUiOptions,
  getXxxOfOptions,
  optionsList,
  resolveWidget,
  TranslatableString,
  withOptionSelectorSchema,
} from '@rjsf/utils';
import type {
  FieldProps,
  FormContextType,
  ErrorSchema,
  Registry,
  RJSFSchema,
  StrictRJSFSchema,
  UiSchema,
} from '@rjsf/utils';

import {
  booleanListsConstantOptions,
  getBooleanFieldWidget,
  getFieldSchemaInfo,
  getWidgetErrorProps,
  getWidgetLabelProps,
} from './fieldWidgetUtils.ts';
import { getSelectorField } from './layoutMultiSchemaFieldSelector.ts';
import useListedOptions from './useListedOptions.ts';

/** The options `BooleanField` offers for `schema`: its constants, or else its `enum`, or else `true` and `false`
 *
 * @param schema - The retrieved schema of the field
 * @param uiSchema - The uiSchema labelling the options
 * @param registry - The registry
 * @returns - The labelled options
 */
export function readBooleanOptions<T, S extends StrictRJSFSchema, F extends FormContextType>(
  schema: S,
  uiSchema: UiSchema<T, S, F> | undefined,
  { schemaUtils, translateString, globalUiOptions }: Registry<T, S, F>,
) {
  const yes = translateString(TranslatableString.YesLabel);
  const no = translateString(TranslatableString.NoLabel);
  // The label `optionsList()` falls back to for a value nothing else names; any other value is labelled with itself
  const yesNoLabel = (value: unknown) => {
    if (typeof value !== 'boolean') {
      return undefined;
    }
    return value ? yes : no;
  };
  // A selector written as a `$ref` is retrieved, so an option is labelled by the `title` it names. Only the label
  // reads it, so one `retrieveSchema()` can't resolve is read as written rather than taking down the render
  const retrieveOrKeep = (selector: S) => {
    try {
      return schemaUtils.retrieveSchema(selector);
    } catch {
      return selector;
    }
  };
  const selectorsRead = () => {
    const selectorField = getSelectorField<T, S, F>(schema, getUiOptions<T, S, F>(uiSchema, globalUiOptions));
    const xxxOf = selectorField && getXxxOfOptions<S>(schema);
    return xxxOf
      ? {
          ...schema,
          [xxxOf.key]: xxxOf.options.map((option) =>
            withOptionSelectorSchema<S>(option, selectorField, retrieveOrKeep),
          ),
        }
      : schema;
  };
  // Read from the keyword `SchemaField` picks the widget from, so the widget and the options come from one list
  return booleanListsConstantOptions<S>(schema)
    ? // Without the `enum`, which `optionsList()` would list instead
      optionsList<T, S, F>({ ...selectorsRead(), enum: undefined }, uiSchema, yesNoLabel)
    : optionsList<T, S, F>(
        { enum: Array.isArray(schema.enum) ? schema.enum : [true, false] } as S,
        uiSchema,
        yesNoLabel,
      );
}

/** The `BooleanField` component is used to render a field in the schema is boolean. It constructs `enumOptions` for the
 * two boolean values based on the various alternatives in the schema.
 *
 * @param props - The `FieldProps` for this template
 */
function BooleanField<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(props: FieldProps<T, S, F>) {
  const {
    schema,
    name,
    uiSchema,
    fieldPath,
    id: fieldId,
    formData,
    registry,
    required,
    disabled,
    readonly,
    hideError,
    autofocus,
    title,
    onChange,
    onFocus,
    onBlur,
    // oxlint-disable-next-line typescript/no-deprecated -- handed on to its widget, for one that doesn't read `presentation`
    rawErrors,
    presentation,
  } = props;
  const { title: schemaTitle } = schema;
  const { widgets, globalUiOptions } = registry;
  const uiOptions = getUiOptions<T, S, F>(uiSchema, globalUiOptions);
  const {
    widget: uiWidget,
    title: uiTitle,
    // Unlike the other fields, don't use `getDisplayLabel()` since it always returns false for the boolean type
    label: displayLabel = true,
    // Applied through the `enumOptions` it labels, and ignored by constant options, so a widget mustn't apply it again
    enumNames: _enumNames,
    placeholder,
    ...options
  } = uiOptions;
  const widget = getBooleanFieldWidget<T, S, F>(uiOptions, registry);
  const labelProps = getWidgetLabelProps<T, S, F>(
    presentation,
    uiTitle ?? schemaTitle ?? title ?? name,
    () => displayLabel,
  );
  const enumOptions =
    useListedOptions<T, S, F>(props, true, readBooleanOptions<T, S, F>) ??
    readBooleanOptions<T, S, F>(schema, uiSchema, registry);
  // Read for the schema `SchemaField` picked this field by: a string only the branch the data takes lists makes the
  // schema a select of strings, which has no checkbox
  const { fieldSchema } = getFieldSchemaInfo<T, S, F>(schema, uiWidget, registry);
  const { Widget } = resolveWidget<T, S, F>(fieldSchema, widget, widgets);
  const onWidgetChange = useCallback(
    (value: T | undefined, errorSchema?: ErrorSchema, id?: string) => onChange(value, fieldPath, errorSchema, id),
    [onChange, fieldPath],
  );

  return (
    <Widget
      options={{ ...options, enumOptions }}
      schema={schema}
      uiSchema={uiSchema}
      id={fieldId}
      name={name}
      onChange={onWidgetChange}
      onFocus={onFocus}
      onBlur={onBlur}
      {...labelProps}
      value={formData}
      // The plan's, which a checkbox the schema lets be `false` is not, so a widget written for any theme submits it
      // unchecked (#5388). Its control's own, since a label drawn above carries the marker of the field it labels
      required={presentation?.control ? presentation.control.attributes.required === true : required}
      disabled={disabled}
      readonly={readonly}
      hideError={hideError}
      registry={registry}
      autofocus={autofocus}
      placeholder={placeholder}
      {...getWidgetErrorProps<T, S, F>(rawErrors)}
      presentation={presentation}
      htmlName={fieldPathToName(fieldPath, registry.globalFormOptions)}
    />
  );
}

export default BooleanField;
