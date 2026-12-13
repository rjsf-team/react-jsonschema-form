import { useMemo } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import { DateElement, getGroupAttributes, TranslatableString, useAltDateWidgetProps } from '@rjsf/utils';
import type { FormContextType, RJSFSchema, StrictRJSFSchema, WidgetProps } from '@rjsf/utils';

import { getMuiProps } from '../util.ts';

/** The `AltDateWidget` is an alternative widget for rendering date properties, as a wrapping row of selects
 *
 * @param props - The `WidgetProps` for this component
 */
export default function AltDateWidget<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(props: WidgetProps<T, S, F>) {
  const {
    id,
    label,
    disabled = false,
    readonly = false,
    autofocus = false,
    options,
    registry,
    onBlur,
    onFocus,
    presentation,
  } = props;
  const { translateString } = registry;
  const { group } = getGroupAttributes<T, S, F>({ id, presentation }, 'group');
  const { elements, handleChange, handleClear, handleSetNow, buttonsDisabled } = useAltDateWidgetProps(props);
  const { mui } = options;
  const partOptions = useMemo(
    () => ({
      mui: {
        // The rest, such as an `id` or a `label`, is meant for one control, and would repeat on every part
        ...getMuiProps<T, S, F>({ mui }, ['size', 'variant']),
        rjsfSlotProps: {
          // Shows the part's name, its placeholder, while the select is empty
          select: { displayEmpty: true },
        },
      },
    }),
    [mui],
  );

  return (
    <Box id={id} {...group} sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1 }}>
      {elements.map((elemProps, i) => (
        <Box key={elemProps.type} sx={{ display: 'grid', minWidth: 100 }}>
          <DateElement<T, S, F>
            rootId={id}
            label={label}
            select={handleChange}
            {...elemProps}
            disabled={disabled}
            readonly={readonly}
            registry={registry}
            onBlur={onBlur}
            onFocus={onFocus}
            autofocus={autofocus && i === 0}
            presentation={presentation}
            elementOptions={partOptions}
          />
        </Box>
      ))}
      {!options.hideNowButton && (
        <Button className='rjsf-btn-now' onClick={handleSetNow} disabled={buttonsDisabled}>
          {translateString(TranslatableString.NowLabel)}
        </Button>
      )}
      {!options.hideClearButton && (
        <Button className='rjsf-btn-clear' onClick={handleClear} disabled={buttonsDisabled}>
          {translateString(TranslatableString.ClearLabel)}
        </Button>
      )}
    </Box>
  );
}
