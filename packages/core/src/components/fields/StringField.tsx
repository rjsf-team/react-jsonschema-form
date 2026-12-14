import { useCallback, useMemo } from 'react';
import {
  fieldPathToName,
  getPresentationDeclaration,
  getUiOptions,
  isConstantSelect,
  optionsList,
  resolveWidget,
  uiBooleanOption,
} from '@rjsf/utils';
import type { FieldProps, FormContextType, RJSFSchema, StrictRJSFSchema, ErrorSchema } from '@rjsf/utils';

import {
  displaysLabel,
  getWidgetErrorProps,
  getWidgetLabelProps,
  namesSelectOrRadio,
  resolveStringFieldWidget,
} from './fieldWidgetUtils.ts';
import useListedOptions from './useListedOptions.ts';

/** The `StringField` component is used to render a schema field that represents a string type
 *
 * @param props - The `FieldProps` for this template
 */
function StringField<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>(
  props: FieldProps<T, S, F>,
) {
  const {
    schema,
    name,
    uiSchema,
    fieldPath,
    id: fieldId,
    formData,
    required,
    disabled = false,
    readonly = false,
    autofocus = false,
    onChange,
    onBlur,
    onFocus,
    registry,
    // oxlint-disable-next-line typescript/no-deprecated -- handed on to its widget, for one that doesn't read `presentation`
    rawErrors,
    presentation,
    hideError,
    title,
  } = props;
  const { title: schemaTitle } = schema;
  const { widgets, globalUiOptions } = registry;
  const uiOptions = getUiOptions<T, S, F>(uiSchema, globalUiOptions);
  const { widget, enumOptions: optionsOfValue } = resolveStringFieldWidget<T, S, F>(
    schema,
    uiSchema,
    registry,
    uiOptions,
  );
  // A `ui:widget` can list the values only the branches of an `if` do, where the field is typed into without one. An alias
  // of any other built-in shows no options, so a branch that can't be resolved needn't be read for it
  const namesWidget =
    uiOptions.widget !== undefined &&
    (typeof uiOptions.widget !== 'string' ||
      Object.hasOwn(widgets, uiOptions.widget) ||
      ['select', 'radio'].includes(uiOptions.widget));
  // Any other widget, such as `TextareaWidget` or the form's own, may show none of the options it is handed
  const mayIgnoreOptions = !namesSelectOrRadio(widget);
  const enumOptions =
    useListedOptions<T, S, F>(props, optionsOfValue !== undefined || namesWidget, undefined, mayIgnoreOptions) ??
    optionsOfValue ??
    // A custom field can name the widget in a `uiSchema` of its own, for which only the data's branch can be read
    (namesWidget && isConstantSelect<S>(schema, true) ? optionsList<T, S, F>(schema, uiSchema) : undefined);
  const { widget: _widget, placeholder = '', title: uiTitle, ...options } = uiOptions;
  const { Widget } = resolveWidget<T, S, F>(schema, widget, widgets);
  const labelOption = uiBooleanOption(uiOptions.label);
  // Read from the widget's declaration, so a theme's switch confirms the `const` too, while a widget the form registers
  // under the `checkbox` key, which declares nothing, is handed the string
  const confirmsConst = useMemo(
    () =>
      typeof schema.const === 'string' &&
      !!getPresentationDeclaration<T, S, F>(registry, { schema, field: StringField, fieldKey: 'StringField', widget })
        .uncheckedIsFalse,
    [registry, schema, widget],
  );
  // As `BooleanField` does, a checkbox confirming the `const` skips `getDisplayLabel()`, which leaves the label to it
  const labelProps = getWidgetLabelProps<T, S, F>(presentation, uiTitle ?? title ?? schemaTitle ?? name, () =>
    confirmsConst ? labelOption !== false : displaysLabel(registry, schema, uiSchema),
  );
  const toFormValue = useCallback(
    (value: unknown) => {
      if (!confirmsConst) {
        return value;
      }
      return value ? schema.const : uiOptions.emptyValue;
    },
    [confirmsConst, schema.const, uiOptions.emptyValue],
  );
  const onWidgetChange = useCallback(
    (value: T | undefined, errorSchema?: ErrorSchema, id?: string) =>
      onChange(toFormValue(value), fieldPath, errorSchema, id),
    [onChange, fieldPath, toFormValue],
  );
  const onWidgetBlur = useCallback(
    (id: string, value: unknown) => onBlur(id, toFormValue(value)),
    [onBlur, toFormValue],
  );
  const onWidgetFocus = useCallback(
    (id: string, value: unknown) => onFocus(id, toFormValue(value)),
    [onFocus, toFormValue],
  );
  return (
    <Widget
      options={{ ...options, enumOptions }}
      schema={schema}
      uiSchema={uiSchema}
      id={fieldId}
      name={name}
      {...labelProps}
      hideError={hideError}
      value={confirmsConst ? formData === schema.const : formData}
      onChange={onWidgetChange}
      onBlur={onWidgetBlur}
      onFocus={onWidgetFocus}
      required={required}
      disabled={disabled}
      readonly={readonly}
      autofocus={autofocus}
      registry={registry}
      placeholder={placeholder}
      {...getWidgetErrorProps<T, S, F>(rawErrors)}
      presentation={presentation}
      htmlName={fieldPathToName(fieldPath, registry.globalFormOptions)}
    />
  );
}

export default StringField;
