import { useMemo, useState } from 'react';
import { DateTimePicker } from '@mui/x-date-pickers/DateTimePicker';
import type { DateTimePickerProps } from '@mui/x-date-pickers/DateTimePicker';
import { usePickerAdapter } from '@mui/x-date-pickers/hooks';
import type { DateTimeValidationError } from '@mui/x-date-pickers/models';
import { DateTimeWidget as CoreDateTimeWidget } from '@rjsf/core';
import {
  getControlAttributes,
  getDateTimeLocalValue,
  localToUTC,
  utcToLocal,
  hasWidgetErrors,
  labelValue,
  partId,
  templateMarksRequired,
  toInputValue,
  TranslatableString,
  widgetDrawsLabelText,
} from '@rjsf/utils';
import type { FormContextType, RJSFSchema, StrictRJSFSchema, WidgetProps } from '@rjsf/utils';

import getPickerTextFieldProps from '../getPickerTextFieldProps.ts';
import usePickerEditing, { SavedPickerValueContext, SavedValueActionBar } from '../usePickerEditing.tsx';
import usePickerFocus from '../usePickerFocus.ts';

/**
 * Opt-in MUI X date-time picker that stores UTC ISO strings and reads the application's `LocalizationProvider`.
 * A truthy `inputType` or `iso-date-time` renders the core `DateTimeWidget` before any picker hook runs
 */
export default function DateTimeWidget<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(props: WidgetProps<T, S, F>) {
  const { isIsoDateTime } = getDateTimeLocalValue(props.schema, props.value);
  if (props.options.inputType || isIsoDateTime) {
    return <CoreDateTimeWidget {...props} />;
  }
  return <DateTimePickerWidget {...props} />;
}

/**
 * Renders the MUI X date-time picker using the application's adapter, with UTC ISO string storage.
 * Shared hooks coordinate editing, Cancel and focus while date-time conversion preserves the selected instant
 */
function DateTimePickerWidget<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(props: WidgetProps<T, S, F>) {
  const { id, htmlName, value, label, disabled, readonly, autofocus, onChange, onBlur, onFocus, options } = props;
  const adapter = usePickerAdapter();
  // Check the core acceptance boundary without discarding the original offset.
  // Keep this reference stable: the accepted-value effect depends on it,
  // and MUI rebuilds field sections when `value` changes identity
  const savedPickerValue = useMemo(() => {
    if (utcToLocal(value) === '') {
      return null;
    }
    const normalizedValue = localToUTC(value === 0 ? new Date(0) : value);
    if (!normalizedValue) {
      return null;
    }
    const date = adapter.date(normalizedValue);
    return adapter.isValid(date) ? date : null;
  }, [adapter, value]);
  const { fieldRef, pickerValue, acceptedValue, updateEdit, handleFieldEdit, handleOpen, handleCancel } =
    usePickerEditing({ value, savedPickerValue, emptyValue: options.emptyValue, onChange });
  const { boundaryRef, popupRef, handleFocus, handleBlur, handlePopupOpen, handleClose, handleExited } = usePickerFocus(
    { id, value, onFocus, onBlur },
  );
  const [validationError, setValidationError] = useState<DateTimeValidationError>(null);
  const outOfRange = validationError === 'minDate' || validationError === 'maxDate';
  const controlAttributes = getControlAttributes<T, S, F>(props);
  const hideLabel = !widgetDrawsLabelText<T, S, F>(props);
  const { translateString } = props.registry;
  // Use the picker's range result so feedback follows its effective limits
  let rangeMessage: string | undefined;
  if (outOfRange) {
    rangeMessage = adapter.isEqual(pickerValue, savedPickerValue)
      ? translateString(TranslatableString.SavedDateOutOfRange)
      : translateString(TranslatableString.EditedDateOutOfRange);
  }
  const rangeMessageId = `${id}__range`;
  const describedBy =
    [controlAttributes['aria-describedby'], rangeMessage && rangeMessageId].filter(Boolean).join(' ') || undefined;
  // Keep picker errors on both the field and its focusable sections
  const invalid = Boolean(validationError) || controlAttributes['aria-invalid'];

  const handleChange: NonNullable<DateTimePickerProps['onChange']> = (newValue, context) => {
    if (!updateEdit(newValue, context)) {
      return;
    }
    const date = adapter.toJsDate(newValue);
    const savedValue = date.toISOString();
    onChange(savedValue);
  };

  return (
    <div id={id} ref={boundaryRef} onFocus={handleFocus} onBlur={handleBlur}>
      {/* Submit the saved value instead of MUI's formatted section text */}
      <input type='hidden' name={htmlName || id} value={toInputValue(value)} disabled={disabled} />
      <SavedPickerValueContext.Provider value={acceptedValue}>
        <DateTimePicker
          slots={{ actionBar: SavedValueActionBar }}
          value={pickerValue}
          onChange={handleChange}
          onError={setValidationError}
          onOpen={() => {
            handlePopupOpen();
            handleOpen();
          }}
          onClose={handleClose}
          onCancel={handleCancel}
          label={labelValue(label, hideLabel, undefined)}
          disabled={disabled}
          readOnly={readonly}
          autoFocus={autofocus}
          slotProps={{
            field: {
              fieldRef,
              clearable: true,
              onClear: () => handleFieldEdit(true),
              onInput: (event) => handleFieldEdit(event.nativeEvent.inputType?.startsWith('delete') ?? false, true),
              onPaste: () => handleFieldEdit(false),
              onKeyDown: (event) => {
                handleFieldEdit(event.key === 'Delete' || event.key === 'Backspace', true);
              },
            },
            desktopTransition: { onExited: handleExited },
            mobileTransition: { onExited: handleExited },
            popper: { ref: popupRef },
            dialog: { ref: popupRef },
            textField: getPickerTextFieldProps(options, {
              // Core focuses a descendant of the widget id; MUI keeps its hidden input's label target separate
              id: partId(id, 'picker-input'),
              // `undefined` rather than `false`, which would override a theme's own default
              hiddenLabel: hideLabel || undefined,
              required: templateMarksRequired<T, S, F>(props),
              error: hasWidgetErrors<T, S, F>(props) || outOfRange || undefined,
              helperText: rangeMessage,
              slotProps: {
                formHelperText: { id: rangeMessageId },
                input: {
                  ...controlAttributes,
                  'aria-describedby': describedBy,
                  'aria-invalid': invalid,
                  slotProps: {
                    sectionContent: {
                      'aria-describedby': describedBy,
                      'aria-invalid': invalid,
                    },
                  },
                },
              },
            }),
          }}
        />
      </SavedPickerValueContext.Provider>
    </div>
  );
}
