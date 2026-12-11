import { useCallback, useMemo } from 'react';
import {
  fieldPathToName,
  getListedOptions,
  getPresentationDeclaration,
  getUiOptions,
  resolveWidget,
  uiBooleanOption,
} from '@rjsf/utils';
import type { FieldProps, FormContextType, RJSFSchema, StrictRJSFSchema, ErrorSchema, UiSchema } from '@rjsf/utils';

import {
  displaysLabel,
  getWidgetErrorProps,
  getWidgetLabelProps,
  orderedOptionsUiSchema,
  resolveStringFieldWidget,
  useKeptOptions,
} from './fieldWidgetUtils.ts';
import { useWrittenSchema } from './WrittenSchemaContext.ts';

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
  const written = useWrittenSchema(fieldPath, schema, uiSchema);
  const writtenSchema = written?.schema as S | undefined;
  const writtenUiSchema = written?.uiSchema as UiSchema<T, S, F> | undefined;
  // Each option is offered by the branch its own value takes rather than the one the value held takes. The `if` is
  // dropped to read every option, since an object or array field's `if` is checked against `{}` with no data
  const branches = optionsOfValue !== undefined && writtenSchema !== undefined && 'if' in writtenSchema;
  const listedOptions = useMemo(() => {
    if (!branches) {
      return undefined;
    }
    const base = registry.schemaUtils.retrieveSchema({ ...writtenSchema, if: undefined });
    // The `uiSchema` handed down has its entries ordered against the options of the value's branch
    const baseUiSchema = orderedOptionsUiSchema<T, S, F>(writtenSchema, writtenUiSchema, base, registry);
    return getListedOptions<T, S, F>(writtenSchema, base, baseUiSchema, registry.schemaUtils);
  }, [branches, writtenSchema, writtenUiSchema, registry]);
  const enumOptions = useKeptOptions<S>(listedOptions, [formData]) ?? optionsOfValue;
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
