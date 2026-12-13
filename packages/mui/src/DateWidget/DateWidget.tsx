import { useMemo, useState } from 'react';
import { DatePicker } from '@mui/x-date-pickers/DatePicker';
import type { DatePickerProps } from '@mui/x-date-pickers/DatePicker';
import { usePickerAdapter } from '@mui/x-date-pickers/hooks';
import type { DateValidationError, PickerValidDate } from '@mui/x-date-pickers/models';
import { DateWidget as CoreDateWidget } from '@rjsf/core';
import {
  getControlAttributes,
  getDateTimeLocalValue,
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

// Convert the calendar without moving the date into the host's timezone
function toGregorianDate(adapter: ReturnType<typeof usePickerAdapter>, value: PickerValidDate) {
  const timeZone = adapter.getTimezone(value);
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat('en-US', {
      calendar: 'gregory',
      numberingSystem: 'latn',
      timeZone: timeZone === 'system' || timeZone === 'default' ? undefined : timeZone,
      year: 'numeric',
      era: 'short',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(adapter.toJsDate(value));
  } catch {
    // Intl rejects some zone names Gregorian libraries use, such as Luxon's UTC+7; their own fields read that zone
    const month = String(adapter.getMonth(value) + 1).padStart(2, '0');
    const day = String(adapter.getDate(value)).padStart(2, '0');
    return `${String(adapter.getYear(value)).padStart(4, '0')}-${month}-${day}`;
  }
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)!.value;
  const year = part('era') === 'BC' ? 1 - Number(part('year')) : Number(part('year'));
  return `${String(year).padStart(4, '0')}-${part('month')}-${part('day')}`;
}

/**
 * Opt-in MUI X date picker that stores `YYYY-MM-DD` strings and reads the application's `LocalizationProvider`.
 * A truthy `inputType` renders the core `DateWidget` before any picker hook runs, so that route needs no provider
 */
export default function DateWidget<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(props: WidgetProps<T, S, F>) {
  if (props.options.inputType) {
    return <CoreDateWidget {...props} />;
  }
  return <DatePickerWidget {...props} />;
}

/**
 * Renders the MUI X date picker using the application's adapter, with Gregorian `YYYY-MM-DD` storage.
 * Shared hooks coordinate editing, Cancel and focus while date conversion stays in the adapter's timezone
 */
function DatePickerWidget<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(props: WidgetProps<T, S, F>) {
  const { id, htmlName, value, label, disabled, readonly, autofocus, onChange, onBlur, onFocus, options, schema } =
    props;
  const { format } = schema;
  const adapter = usePickerAdapter();
  // A date-only value is a local calendar date, not midnight UTC.
  // Keep this reference stable: the accepted-value effect depends on it,
  // and MUI rebuilds field sections when `value` changes identity
  const savedPickerValue = useMemo(() => {
    const day = typeof value === 'string' ? value : getDateTimeLocalValue({ format }, value).localValue;
    if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) {
      return null;
    }
    const date = adapter.date(`${day}T00:00:00`);
    if (!adapter.isValid(date)) {
      return null;
    }
    // Some adapters normalize impossible dates instead of rejecting them
    return toGregorianDate(adapter, date) === day ? date : null;
  }, [adapter, format, value]);
  const { fieldRef, pickerValue, acceptedValue, updateEdit, handleFieldEdit, handleOpen, handleCancel } =
    usePickerEditing({ value, savedPickerValue, emptyValue: options.emptyValue, onChange });
  const { boundaryRef, popupRef, handleFocus, handleBlur, handlePopupOpen, handleClose, handleExited } = usePickerFocus(
    { id, value, onFocus, onBlur },
  );
  const [validationError, setValidationError] = useState<DateValidationError>(null);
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

  const handleChange: NonNullable<DatePickerProps['onChange']> = (newValue, context) => {
    if (!updateEdit(newValue, context)) {
      return;
    }
    onChange(toGregorianDate(adapter, newValue));
  };

  return (
    <div id={id} ref={boundaryRef} onFocus={handleFocus} onBlur={handleBlur}>
      {/* Submit the saved value instead of MUI's formatted section text */}
      <input type='hidden' name={htmlName || id} value={toInputValue(value)} disabled={disabled} />
      <SavedPickerValueContext.Provider value={acceptedValue}>
        <DatePicker
          slots={{ actionBar: SavedValueActionBar }}
          onOpen={() => {
            handlePopupOpen();
            handleOpen();
          }}
          onClose={handleClose}
          onCancel={handleCancel}
          value={pickerValue}
          onChange={handleChange}
          onError={setValidationError}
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
