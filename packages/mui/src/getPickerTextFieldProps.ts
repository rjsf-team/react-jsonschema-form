import type { PickersTextFieldProps } from '@mui/x-date-pickers/PickersTextField';
import type { FormContextType, RJSFSchema, StrictRJSFSchema, UIOptionsType } from '@rjsf/utils';

import { getMuiProps, omitKeys, resolveSlotProps, withoutKeys } from './util.ts';

type TextFieldSlots = NonNullable<PickersTextFieldProps['slotProps']>;
type InputSlots = NonNullable<NonNullable<TextFieldSlots['input']>['slotProps']>;

// These props belong to the Form or MUI's section editor; presentation options must leave their wiring intact
const FIELD_KEYS = [
  'value',
  'defaultValue',
  'disabled',
  'readOnly',
  'required',
  'error',
  'id',
  'name',
  'label',
  'onChange',
  'onFocus',
  'onBlur',
  'onKeyDown',
  'onKeyUp',
  'onInput',
  'onPaste',
  'onClick',
  'onMouseDown',
  'inputRef',
  'sectionListRef',
  'elements',
  'contentEditable',
  'tabIndex',
  'aria-describedby',
  'aria-labelledby',
  'aria-invalid',
];
const HTML_INPUT_KEYS = [...FIELD_KEYS, 'type', 'aria-hidden'];

/** Merge theme presentation options beneath the picker-owned field and section props */
export default function getPickerTextFieldProps<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(options: UIOptionsType<T, S, F>, props: Partial<PickersTextFieldProps>): Partial<PickersTextFieldProps> {
  const {
    slotProps,
    rjsfSlotProps: _otherSlots,
    ...muiProps
  } = getMuiProps<T, S, F, Partial<PickersTextFieldProps> & { rjsfSlotProps?: unknown }>(options);
  const htmlInput = withoutKeys(slotProps?.htmlInput, HTML_INPUT_KEYS);
  const input = slotProps?.input;
  const inputSlots = input?.slotProps;
  const ownedInput = props.slotProps?.input;
  const ownedInputSlots = ownedInput?.slotProps;
  const helperText = props.helperText ?? muiProps.helperText;
  const describedBy =
    [ownedInput?.['aria-describedby'], !props.helperText && helperText && props.slotProps?.formHelperText?.id]
      .filter(Boolean)
      .join(' ') || undefined;

  // MUI resolves these slots as callbacks too, though its declarations only list object props
  return {
    ...omitKeys(muiProps, FIELD_KEYS),
    ...props,
    helperText,
    hiddenLabel: muiProps.hiddenLabel ?? props.hiddenLabel,
    slotProps: {
      ...slotProps,
      ...props.slotProps,
      root: (withoutKeys(slotProps?.root, FIELD_KEYS) ?? {}) as TextFieldSlots['root'],
      inputLabel: omitKeys(slotProps?.inputLabel, ['id', 'htmlFor']),
      htmlInput,
      formHelperText: { ...slotProps?.formHelperText, ...props.slotProps?.formHelperText },
      input: {
        ...omitKeys(input, FIELD_KEYS),
        ...ownedInput,
        'aria-describedby': describedBy,
        slotProps: {
          ...inputSlots,
          ...ownedInputSlots,
          root: (withoutKeys(inputSlots?.root, FIELD_KEYS) ?? {}) as InputSlots['root'],
          input: omitKeys(inputSlots?.input, FIELD_KEYS),
          htmlInput: (withoutKeys(inputSlots?.htmlInput, HTML_INPUT_KEYS) ?? {}) as InputSlots['htmlInput'],
          sectionContent: (ownerState) => ({
            ...omitKeys(resolveSlotProps(inputSlots?.sectionContent, ownerState), FIELD_KEYS),
            ...resolveSlotProps(ownedInputSlots?.sectionContent, ownerState),
            'aria-describedby': describedBy,
          }),
        },
      },
    },
  };
}
