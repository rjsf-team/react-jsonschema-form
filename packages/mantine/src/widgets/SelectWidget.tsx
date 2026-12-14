import { useCallback, useMemo } from 'react';
import { defaultOptionsFilter, MultiSelect, Select } from '@mantine/core';
import type { ComboboxParsedItem, OptionsFilter } from '@mantine/core';
import {
  enumOptionSelectedValue,
  enumOptionValueDecoder,
  enumOptionsDomValues,
  getOptionValueFormat,
  groupEnumOptions,
  isEnumOptionsGroup,
  labelValue,
  logUnsupportedDefaultForEnum,
  SelectedOptionDescription,
  useSelectFocusHandlers,
  widgetAriaProps,
  widgetDrawsLabel,
} from '@rjsf/utils';
import type { FormContextType, IndexedEnumOptionType, RJSFSchema, StrictRJSFSchema, WidgetProps } from '@rjsf/utils';

import { cleanupOptions, getDescriptionProps, getWidgetError, useInputAriaProps, getRequiredProps } from '../utils.tsx';

/** Mantine's default filter keeps a group in the dropdown even when the search matched none of its options, which
 * leaves a bare heading behind, so the groups it emptied are dropped here.
 */
const optionsFilter: OptionsFilter = (input) =>
  (defaultOptionsFilter(input) as ComboboxParsedItem[]).filter((item) => !('group' in item) || item.items.length > 0);

/** The `SelectWidget` is a widget for rendering dropdowns.
 *  It is typically used with string properties constrained with enum options.
 *
 * @param props - The `WidgetProps` for this component
 */
export default function SelectWidget<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(props: WidgetProps<T, S, F>) {
  const {
    id,
    htmlName,
    value,
    placeholder,
    required,
    disabled,
    readonly,
    autofocus,
    label,
    multiple,
    schema,
    options,
    onChange,
  } = props;
  const hideLabel = !widgetDrawsLabel<T, S, F>(props);

  const { enumOptions, enumDisabled, emptyValue, optgroups } = options;
  const optionValueFormat = getOptionValueFormat(options);
  const domValues = useMemo(
    () => enumOptionsDomValues<S>(enumOptions, optionValueFormat),
    [enumOptions, optionValueFormat],
  );
  const themeProps = cleanupOptions(options, props);
  logUnsupportedDefaultForEnum<S>(id, schema, enumOptions, multiple);

  const handleChange = useCallback(
    (nextValue: string | string[] | null) => {
      if (!disabled && !readonly && onChange) {
        // `Select` reports a cleared value as `null`, which decodes as the empty string does
        onChange(enumOptionValueDecoder<S>(nextValue ?? '', enumOptions, optionValueFormat, emptyValue));
      }
    },
    [onChange, disabled, readonly, enumOptions, emptyValue, optionValueFormat],
  );

  // The focused element is the search input, whose value is the selected option's label rather than an encoded option
  // value
  const { handleFocus, handleBlur } = useSelectFocusHandlers<T, S, F>(props);

  const selectOptions = useMemo(() => {
    const toComboboxItem = (option: IndexedEnumOptionType<S>) => ({
      key: String(option.index),
      value: domValues[option.index],
      label: option.label,
      disabled: option.disabled,
    });
    return groupEnumOptions<S>(enumOptions, optgroups, enumDisabled).map((item) =>
      isEnumOptionsGroup<S>(item)
        ? { group: item.label, items: item.options.map(toComboboxItem) }
        : toComboboxItem(item),
    );
  }, [enumDisabled, enumOptions, optgroups, domValues]);

  // Mantine describes the input through its `InputWrapper` context rather than by an `aria-describedby` prop. An
  // `aria-label` in the options, spread onto the select as Mantine's own prop, names it as its caller's would
  const optionsAriaLabel = typeof options['aria-label'] === 'string' ? options['aria-label'] : undefined;
  const ariaDescribedByProps = useInputAriaProps<T, S, F>(
    multiple ? 'MultiSelect' : 'Select',
    props,
    widgetAriaProps<T, S, F>({ ...props, 'aria-label': props['aria-label'] || optionsAriaLabel }),
  );

  // Mantine writes the `error` it is given into the chevron's `data-error` as text, and the elements the messages are
  // rendered as have none of their own
  const widgetError = getWidgetError<T, S, F>(props);
  const error = Array.isArray(widgetError) ? Object.assign(widgetError, { toString: () => 'true' }) : widgetError;

  const sharedProps = {
    id,
    name: htmlName || id,
    label: labelValue(label || undefined, hideLabel, false),
    data: selectOptions,
    onChange: !readonly ? handleChange : undefined,
    onBlur: !readonly ? handleBlur : undefined,
    onFocus: !readonly ? handleFocus : undefined,
    autoFocus: autofocus,
    placeholder,
    disabled: disabled || readonly,
    ...getRequiredProps<T, S, F>(props),
    error,
    searchable: true,
    filter: optionsFilter,
    comboboxProps: { withinPortal: false },
    ...themeProps,
    ...ariaDescribedByProps,
    ...getDescriptionProps(props),
  };

  return (
    <>
      <SelectedOptionDescription {...props} />
      {multiple ? (
        <MultiSelect
          {...sharedProps}
          // Its search input, the element a user focuses, takes no `required`, which goes to the hidden input holding
          // the values, so it says it as a native select's attribute would
          aria-required={required || undefined}
          value={enumOptionSelectedValue(value, enumOptions, true, optionValueFormat, [])}
        />
      ) : (
        <Select
          // A select whose schema has a default offers no empty choice, as the other themes' leave out their placeholder
          // option, so the option selector of an `anyOf`/`oneOf` field holds an option unless the field's `ui:options`
          // set `allowDeselect` or `clearable`
          allowDeselect={schema.default === undefined}
          {...sharedProps}
          value={enumOptionSelectedValue(value, enumOptions, false, optionValueFormat, null)}
        />
      )}
    </>
  );
}
